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
  Color,
  DodecahedronGeometry,
  IcosahedronGeometry,
  OctahedronGeometry,
  Quaternion,
  Shape,
  TetrahedronGeometry,
  Vector3
} from "@iwsdk/core";
import { aim, gripRot } from "../builder.js";
import { box, ext, heartShape, lathe, paint, polyShape, rbox, rng, rod, rrectShape, starShape } from "../core.js";
import { blob, cbox, cyl, ellipsoid, extrude, helix, rboxN, roundShape, sphere, surface, sweep, torus } from "../geo.js";
import { colorMat, isToken, M, tint, tokenColor } from "../look.js";
const PI = Math.PI;
const TAU = PI * 2;
const GRIP = gripRot([0, 1, 0], [0, 0, 1]);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const num = (v, d = 0) => typeof v === "boolean" ? v ? 1 : 0 : Number.isFinite(Number(v)) ? Number(v) : d;
function vis(obj, name, on) {
  const o = obj.getObjectByName(name);
  if (o) o.visible = on;
}
function zcyl(r, h, seg = 16, rTop = r) {
  return cyl(r, h, seg, rTop).translate(0, -h / 2, 0).rotateX(PI / 2);
}
function xcyl(r, h, seg = 16, rTop = r) {
  return cyl(r, h, seg, rTop).translate(0, -h / 2, 0).rotateZ(-PI / 2);
}
function colorOf(look) {
  if (typeof look === "object") return look.color.clone();
  if (isToken(look)) return tokenColor(look);
  return new Color(look);
}
function flat(shape, t, curve = 6) {
  return ext(shape, t, 0, 1, curve, 30).rotateX(-PI / 2);
}
function circleShape(r, cx = 0, cy = 0) {
  const s = new Shape();
  s.absarc(cx, cy, r, 0, TAU, false);
  return s;
}
const SEG = {
  a: [[0, 1], [0.6, 1]],
  b: [[0.6, 1], [0.6, 0.5]],
  c: [[0.6, 0.5], [0.6, 0]],
  d: [[0, 0], [0.6, 0]],
  e: [[0, 0.5], [0, 0]],
  f: [[0, 1], [0, 0.5]],
  g: [[0, 0.5], [0.6, 0.5]]
};
const SEG7 = ["abcdef", "bc", "abdeg", "abcdg", "bcfg", "acdfg", "acdefg", "abc", "abcdefg", "abcdfg"];
const GLYPH = {
  A: [[[0, 0], [0.3, 1], [0.6, 0]], [[0.13, 0.4], [0.47, 0.4]]],
  C: [[[0.6, 0.86], [0.46, 1], [0.14, 1], [0, 0.86], [0, 0.14], [0.14, 0], [0.46, 0], [0.6, 0.14]]],
  D: [[[0, 0], [0, 1], [0.36, 1], [0.6, 0.76], [0.6, 0.24], [0.36, 0], [0, 0]]],
  E: [[[0.6, 1], [0, 1], [0, 0], [0.6, 0]], [[0, 0.5], [0.45, 0.5]]],
  J: [[[0.6, 1], [0.6, 0.16], [0.44, 0], [0.16, 0], [0, 0.2]]],
  K: [[[0, 0], [0, 1]], [[0.6, 1], [0, 0.36]], [[0.2, 0.58], [0.6, 0]]],
  N: [[[0, 0], [0, 1], [0.6, 0], [0.6, 1]]],
  O: [[[0.14, 0], [0.46, 0], [0.6, 0.14], [0.6, 0.86], [0.46, 1], [0.14, 1], [0, 0.86], [0, 0.14], [0.14, 0]]],
  Q: [[[0.14, 0], [0.46, 0], [0.6, 0.14], [0.6, 0.86], [0.46, 1], [0.14, 1], [0, 0.86], [0, 0.14], [0.14, 0]], [[0.34, 0.26], [0.68, -0.12]]],
  R: [[[0, 0], [0, 1], [0.6, 1], [0.6, 0.5], [0, 0.5]], [[0.24, 0.5], [0.6, 0]]],
  S: [[[0.6, 0.88], [0.48, 1], [0.12, 1], [0, 0.88], [0, 0.64], [0.12, 0.52], [0.48, 0.48], [0.6, 0.36], [0.6, 0.12], [0.48, 0], [0.12, 0], [0, 0.12]]],
  T: [[[0, 1], [0.6, 1]], [[0.3, 1], [0.3, 0]]],
  U: [[[0, 1], [0, 0.14], [0.14, 0], [0.46, 0], [0.6, 0.14], [0.6, 1]]],
  V: [[[0, 1], [0.3, 0], [0.6, 1]]],
  "-": [[[0.1, 0.5], [0.5, 0.5]]],
  B: [[[0, 0], [0, 1], [0.44, 1], [0.56, 0.88], [0.56, 0.64], [0.44, 0.52], [0, 0.52]], [[0.44, 0.52], [0.6, 0.4], [0.6, 0.12], [0.48, 0], [0, 0]]],
  F: [[[0.6, 1], [0, 1], [0, 0]], [[0, 0.52], [0.44, 0.52]]],
  G: [[[0.6, 0.86], [0.46, 1], [0.14, 1], [0, 0.86], [0, 0.14], [0.14, 0], [0.46, 0], [0.6, 0.14], [0.6, 0.44], [0.32, 0.44]]],
  H: [[[0, 0], [0, 1]], [[0.6, 0], [0.6, 1]], [[0, 0.52], [0.6, 0.52]]],
  I: [[[0.3, 0], [0.3, 1]], [[0.12, 1], [0.48, 1]], [[0.12, 0], [0.48, 0]]],
  L: [[[0, 1], [0, 0], [0.58, 0]]],
  M: [[[0, 0], [0, 1], [0.3, 0.5], [0.6, 1], [0.6, 0]]],
  P: [[[0, 0], [0, 1], [0.46, 1], [0.6, 0.86], [0.6, 0.62], [0.46, 0.48], [0, 0.48]]],
  W: [[[0, 1], [0.14, 0], [0.3, 0.6], [0.46, 0], [0.6, 1]]],
  X: [[[0, 1], [0.6, 0]], [[0, 0], [0.6, 1]]],
  Y: [[[0, 1], [0.3, 0.5], [0.6, 1]], [[0.3, 0.5], [0.3, 0]]]
};
const GLYPH7 = {};
for (let d = 0; d < 10; d++) GLYPH7[String(d)] = [...SEG7[d]].map((k) => SEG[k]);
const DIGITS = [
  [[[0.14, 0], [0.46, 0], [0.6, 0.14], [0.6, 0.86], [0.46, 1], [0.14, 1], [0, 0.86], [0, 0.14], [0.14, 0]]],
  [[[0.1, 0.78], [0.34, 1], [0.34, 0]], [[0.1, 0], [0.56, 0]]],
  [[[0, 0.8], [0.14, 1], [0.46, 1], [0.6, 0.86], [0.6, 0.66], [0, 0.02], [0.62, 0.02]]],
  [[[0.02, 1], [0.58, 1], [0.24, 0.6], [0.44, 0.6], [0.6, 0.46], [0.6, 0.14], [0.46, 0], [0.14, 0], [0, 0.14]]],
  [[[0.46, 0], [0.46, 1], [0, 0.3], [0.62, 0.3]]],
  [[[0.58, 1], [0.06, 1], [0.02, 0.56], [0.44, 0.6], [0.6, 0.44], [0.6, 0.14], [0.46, 0], [0.14, 0], [0, 0.14]]],
  [[[0.5, 1], [0.08, 0.6], [0, 0.4], [0, 0.14], [0.14, 0], [0.46, 0], [0.6, 0.14], [0.6, 0.4], [0.46, 0.54], [0.14, 0.54], [0.02, 0.44]]],
  [[[0, 1], [0.6, 1], [0.2, 0]]],
  [[[0.08, 0.52], [0.04, 0.58], [0.04, 0.9], [0.13, 1], [0.47, 1], [0.56, 0.9], [0.56, 0.58], [0.52, 0.52], [0.08, 0.52], [0, 0.44], [0, 0.1], [0.1, 0], [0.5, 0], [0.6, 0.1], [0.6, 0.44], [0.52, 0.52]]],
  []
];
DIGITS[9] = DIGITS[6].map((l) => l.map(([x, y]) => [0.6 - x, 1 - y]));
for (let d = 0; d < 10; d++) GLYPH[String(d)] = DIGITS[d];
function strokeText(b, text, h, look, t = h * 0.06, sw = h * 0.15, seg7 = false, advK = 0.85) {
  const adv = h * advK;
  const chars = [...text];
  const width = (chars.length - 1) * adv + h * 0.6;
  const x0 = -width / 2;
  chars.forEach((ch, k) => {
    const strokes = seg7 && GLYPH7[ch] || GLYPH[ch];
    if (!strokes) return;
    for (const line of strokes)
      for (let i = 1; i < line.length; i++) {
        const [ax, ay] = line[i - 1];
        const [bx, by] = line[i];
        const dx = (bx - ax) * h;
        const dy = (by - ay) * h;
        const len = Math.hypot(dx, dy);
        b.add(box(len + sw, sw, t), look, { p: [x0 + k * adv + (ax + bx) / 2 * h, ((ay + by) / 2 - 0.5) * h, 0], r: [0, 0, Math.atan2(dy, dx)] });
      }
  });
  return width;
}
const DIE_KINDS = ["d6", "foam", "d4", "d8", "d10", "d12", "d20"];
function d10Geo(a = 1.1) {
  const c = Math.cos(PI / 5);
  const d = a * (1 - c) / (1 + c);
  const v = (i) => {
    const ang = i * PI / 5;
    return [Math.cos(ang), i % 2 === 0 ? d : -d, Math.sin(ang)];
  };
  const T = [0, a, 0];
  const Bt = [0, -a, 0];
  const tris = [];
  for (let k = 0; k < 5; k++) {
    tris.push(T, v(2 * k), v(2 * k + 1), T, v(2 * k + 1), v(2 * k + 2));
    tris.push(Bt, v(2 * k + 1), v(2 * k + 2), Bt, v(2 * k + 2), v(2 * k + 3));
  }
  const pos = new Float32Array(tris.length * 3);
  tris.forEach((p, i) => pos.set(p, i * 3));
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  return g;
}
function outward(src) {
  const g = src.index ? src.toNonIndexed() : src;
  g.deleteAttribute("uv");
  g.deleteAttribute("normal");
  const p = g.getAttribute("position");
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  for (let t = 0; t < p.count; t += 3) {
    a.fromBufferAttribute(p, t);
    b.fromBufferAttribute(p, t + 1);
    c.fromBufferAttribute(p, t + 2);
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    const cen = a.clone().add(b).add(c);
    if (n.dot(cen) < 0) {
      p.setXYZ(t + 1, c.x, c.y, c.z);
      p.setXYZ(t + 2, b.x, b.y, b.z);
    }
  }
  g.computeVertexNormals();
  return g;
}
function softCube(s, r, k = 3) {
  const segs = 2 * k + 1;
  const g = new BoxGeometry(1, 1, 1, segs, segs, segs);
  g.deleteAttribute("uv");
  const h = s / 2;
  const R = Math.min(r, h - 1e-5);
  const remap = (v2) => {
    const i = Math.round((v2 + 0.5) * segs);
    if (i <= k) return -(h - R) - R * Math.cos(i / k * PI / 2);
    if (i >= segs - k) return h - R + R * Math.cos((segs - i) / k * PI / 2);
    return v2 < 0 ? -(h - R) : h - R;
  };
  const p = g.getAttribute("position");
  const n = g.getAttribute("normal");
  const v = new Vector3();
  const cc = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.set(remap(p.getX(i)), remap(p.getY(i)), remap(p.getZ(i)));
    cc.set(clamp(v.x, -(h - R), h - R), clamp(v.y, -(h - R), h - R), clamp(v.z, -(h - R), h - R));
    const d = v.clone().sub(cc);
    if (d.lengthSq() < 1e-14) d.set(n.getX(i), n.getY(i), n.getZ(i));
    d.normalize();
    p.setXYZ(i, cc.x + d.x * R, cc.y + d.y * R, cc.z + d.z * R);
    n.setXYZ(i, d.x, d.y, d.z);
  }
  return g;
}
function dieFaces(g) {
  const p = g.getAttribute("position");
  const faces = [];
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  for (let t = 0; t < p.count; t += 3) {
    a.fromBufferAttribute(p, t);
    b.fromBufferAttribute(p, t + 1);
    c.fromBufferAttribute(p, t + 2);
    const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    let f = faces.find((q) => q.n.dot(n) > 0.999);
    if (!f) faces.push(f = { n, pts: [] });
    for (const q of [a, b, c]) if (!f.pts.some((s) => s.distanceTo(q) < 1e-6)) f.pts.push(q.clone());
  }
  return faces.map((f) => {
    const cen = f.pts.reduce((s, q) => s.add(q), new Vector3()).multiplyScalar(1 / f.pts.length);
    const far = f.pts.reduce((m, q) => q.distanceTo(cen) > m.distanceTo(cen) + 1e-7 ? q : m, f.pts[0]);
    return { n: f.n, c: cen, up: far.clone().sub(cen).normalize() };
  });
}
function numberFaces(faces) {
  const N = faces.length;
  const out = new Array(N).fill(0);
  let k = 1;
  for (let i = 0; i < N; i++) {
    if (out[i]) continue;
    while (out.includes(k) && k <= N) k++;
    out[i] = k;
    const j = faces.findIndex((f, jj) => !out[jj] && f.n.dot(faces[i].n) < -0.999);
    if (j >= 0) out[j] = N + 1 - k;
    k++;
  }
  return out;
}
const PIPS = [
  [],
  [[0, 0]],
  [[-1, -1], [1, 1]],
  [[-1, -1], [0, 0], [1, 1]],
  [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]]
];
const D6 = [
  [1, [0, 1, 0], [0, 0, -1]],
  [6, [0, -1, 0], [0, 0, 1]],
  [2, [0, 0, 1], [0, 1, 0]],
  [5, [0, 0, -1], [0, 1, 0]],
  [3, [1, 0, 0], [0, 1, 0]],
  [4, [-1, 0, 0], [0, 1, 0]]
];
const _q = new Quaternion();
const SUITS = ["hearts", "diamonds", "clubs", "spades"];
const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
function suitGeos(suit, s, t) {
  if (suit === "hearts") return [flat(heartShape(s), t, 5).translate(0, 0, s * 0.52)];
  if (suit === "diamonds")
    return [
      flat(
        polyShape([
          [0, 0.5 * s],
          [0.36 * s, 0],
          [0, -0.5 * s],
          [-0.36 * s, 0]
        ]),
        t
      )
    ];
  const stem = flat(
    polyShape([
      [-0.24 * s, -0.5 * s],
      [0.24 * s, -0.5 * s],
      [0.04 * s, -0.08 * s],
      [-0.04 * s, -0.08 * s]
    ]),
    t
  );
  if (suit === "spades") return [flat(heartShape(s * 0.86), t, 5).rotateY(PI).translate(0, 0, -s * 0.46), stem];
  return [flat(circleShape(0.23 * s, 0, 0.24 * s), t, 8), flat(circleShape(0.23 * s, -0.24 * s, -0.08 * s), t, 8), flat(circleShape(0.23 * s, 0.24 * s, -0.08 * s), t, 8), stem];
}
const PIP_LAYOUT = {
  "2": [[0, -1], [0, 1]],
  "3": [[0, -1], [0, 0], [0, 1]],
  "4": [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  "5": [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  "6": [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
  "7": [[-1, -1], [1, -1], [0, -0.5], [-1, 0], [1, 0], [-1, 1], [1, 1]],
  "8": [[-1, -1], [1, -1], [0, -0.5], [-1, 0], [1, 0], [0, 0.5], [-1, 1], [1, 1]],
  "9": [[-1, -1], [1, -1], [-1, -1 / 3], [1, -1 / 3], [0, 0], [-1, 1 / 3], [1, 1 / 3], [-1, 1], [1, 1]],
  "10": [[-1, -1], [1, -1], [0, -2 / 3], [-1, -1 / 3], [1, -1 / 3], [-1, 1 / 3], [1, 1 / 3], [0, 2 / 3], [-1, 1], [1, 1]]
};
const CARD_DIM = { classic: [0.063, 0.088], casino: [0.063, 0.088], tarot: [0.07, 0.12], flashcard: [0.127, 0.076] };
const CARD_T = 4e-4;
function cardBack(c, style) {
  return c.m("back", style === "casino" ? "fabric.dark" : style === "tarot" ? "lacquer.black" : void 0);
}
const RANK_WORD = { A: "ACE", "2": "TWO", "3": "THREE", "4": "FOUR", "5": "FIVE", "6": "SIX", "7": "SEVEN", "8": "EIGHT", "9": "NINE", "10": "TEN", J: "PAGE", Q: "QUEEN", K: "KING" };
const ROMAN = { A: "I", "2": "II", "3": "III", "4": "IV", "5": "V", "6": "VI", "7": "VII", "8": "VIII", "9": "IX", "10": "X" };
const TAROT_SUIT = { hearts: "CUPS", diamonds: "PENTACLES", spades: "SWORDS", clubs: "WANDS" };
function tarotSuitGeos(suit, s, t) {
  const P = (pts) => flat(polyShape(pts.map(([x, y]) => [x * s, y * s])), t);
  if (suit === "hearts")
    return [[P([[-0.34, 0.5], [0.34, 0.5], [0.3, 0.2], [0.17, 0.03], [0.05, -0.02], [0.05, -0.34], [0.24, -0.44], [0.24, -0.5], [-0.24, -0.5], [-0.24, -0.44], [-0.05, -0.34], [-0.05, -0.02], [-0.17, 0.03], [-0.3, 0.2]]), false]];
  if (suit === "diamonds") return [[flat(circleShape(0.48 * s), t, 10), false], [flat(starShape(0.4 * s, 0.16 * s, 5), t * 1.6), true]];
  if (suit === "spades")
    return [
      [P([[0, 0.52], [0.07, 0.4], [0.07, -0.24], [-0.07, -0.24], [-0.07, 0.4]]), false],
      [P([[-0.26, -0.22], [0.26, -0.22], [0.26, -0.3], [-0.26, -0.3]]), true],
      [P([[-0.05, -0.3], [0.05, -0.3], [0.05, -0.5], [-0.05, -0.5]]), true]
    ];
  return [
    [P([[-0.05, 0.5], [0.05, 0.5], [0.07, -0.5], [-0.07, -0.5]]), false],
    [P([[0.05, 0.3], [0.24, 0.42], [0.06, 0.2]]), true],
    [P([[-0.05, 0.08], [-0.24, 0.2], [-0.06, -0.02]]), true]
  ];
}
function cardInto(b, c, style, suit, rank, lod = false) {
  const [W, H] = CARD_DIM[style];
  const T = CARD_T;
  const pt = 1e-4;
  const paper = c.m("paper");
  b.add(flat(rrectShape(W, H, Math.min(W, H) * 0.06), T, 4), paper, { p: [0, T / 2, 0] });
  const red = suit === "hearts" || suit === "diamonds";
  const ink = red ? c.m("red") : c.m("black");
  const top = (g, look, x, z, rot = 0, k = 0) => b.add(g, look, { p: [x, T + k * pt, z], r: [0, rot, 0] });
  const textAt = (text, h, look, x, z, rot = 0, k = 0, sw = h * 0.13) => strokeText(b.at({ p: [x, T + k * pt, z], r: [-PI / 2, 0, rot] }), text, h, look, pt, sw);
  const backLook = cardBack(c, style);
  if (style !== "flashcard") {
    const bw = W - 6e-3;
    const bh = H - 6e-3;
    const under = (j) => ({ p: [0, -(j + 1) * pt * 0.5, 0] });
    b.add(flat(rrectShape(bw, bh, 2e-3), pt), backLook, under(0));
    b.add(flat(rrectShape(bw * 0.9, bh * 0.93, 15e-4), pt), paper, under(1));
    const iw = bw * 0.86;
    const ih = bh * 0.9;
    b.add(flat(rrectShape(iw, ih, 12e-4), pt), backLook, under(2));
    const lat = style === "tarot" ? "metal.gold" : paper;
    const cols = lod ? 3 : 5;
    const rows = lod ? 5 : 7;
    const dx = iw / cols;
    const dz = ih / rows;
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < rows; j++) {
        const x = -iw / 2 + (i + 0.5) * dx;
        const z = -ih / 2 + (j + 0.5) * dz;
        if (style === "tarot" && Math.abs(x) < dx && Math.abs(z) < dz * 1.2) continue;
        b.add(flat(polyShape([[0, dz * 0.4], [dx * 0.4, 0], [0, -dz * 0.4], [-dx * 0.4, 0]]), pt), lat, { p: [x, -4 * pt * 0.5, z] });
      }
    if (style === "tarot") b.add(flat(starShape(W * 0.16, W * 0.065, 8), pt), "metal.gold", under(4));
  }
  if (style === "flashcard") {
    const blue = M(8366296, "paper");
    top(box(W - 6e-3, pt, 7e-4), c.m("red"), 0, -H / 2 + 0.017);
    for (let i = 1; i <= 8; i++) top(box(W - 6e-3, pt, 45e-5), blue, 0, -H / 2 + 0.017 + i * 635e-5);
    return;
  }
  if (style === "tarot") {
    top(flat(rrectShape(W - 6e-3, H - 6e-3, 2e-3), pt), "metal.gold", 0, 0, 0, 0);
    top(flat(rrectShape(W - 9e-3, H - 9e-3, 18e-4), pt), paper, 0, 0, 0, 1);
    const pw = W - 0.018;
    const ph = H * 0.64;
    top(flat(rrectShape(pw, ph, 2e-3), pt), "metal.gold", 0, 0, 0, 2);
    top(flat(rrectShape(pw - 16e-4, ph - 16e-4, 16e-4), pt), backLook, 0, 0, 0, 3);
    const lay = PIP_LAYOUT[rank];
    if (lay) {
      for (const [px, py] of lay) for (const [g, acc] of tarotSuitGeos(suit, 0.0105, pt)) top(g, acc ? "paint.accent" : "metal.gold", px * pw * 0.28, py * ph * 0.36, 0, acc ? 5 : 4);
    } else {
      top(flat(starShape(pw * 0.44, pw * 0.2, 12), pt), "metal.gold", 0, 0, 0, 4);
      for (const [g, acc] of tarotSuitGeos(suit, pw * 0.5, pt)) top(g, acc ? "metal.gold" : "paint.accent", 0, 0, 0, acc ? 6 : 5);
    }
    if (ROMAN[rank]) textAt(ROMAN[rank], 62e-4, c.m("black"), 0, -H / 2 + 0.0117, 0, 2);
    const title = `${RANK_WORD[rank]} OF ${TAROT_SUIT[suit]}`;
    const th = Math.min(42e-4, (W - 0.016) / ((title.length - 1) * 0.85 + 0.6));
    textAt(title, th, c.m("black"), 0, H / 2 - 0.0117, 0, 2, th * 0.14);
    return;
  }
  const ri = 85e-4;
  const cx = -W / 2 + 62e-4;
  const cz = -H / 2 + 85e-4;
  for (const s of lod ? [1] : [1, -1]) {
    const ten = rank === "10";
    textAt(rank, ri * (ten ? 0.78 : 1), ink, s * (cx + (ten ? 12e-4 : 0)), s * cz, s > 0 ? 0 : PI, 0, ri * 0.12);
    for (const g of suitGeos(suit, 62e-4, pt)) top(g, ink, s * cx, s * (cz + 95e-4), s > 0 ? 0 : PI);
  }
  if (rank === "A") {
    for (const g of suitGeos(suit, style === "casino" ? 0.03 : 0.024, pt)) top(g, ink, 0, 0);
  } else if (rank === "J" || rank === "Q" || rank === "K") courtInto(top, c, suit, rank, W - 0.024, H - 0.03, pt, ink, !!lod);
  else {
    const lay = PIP_LAYOUT[rank] ?? PIP_LAYOUT["2"];
    for (const [px, py] of lay) for (const g of suitGeos(suit, 0.0105, pt)) top(g, ink, px * 0.0135, py * H * 0.3, py > 0.01 ? PI : 0);
  }
}
function courtInto(top, c, suit, rank, fw, fh, pt, ink, lod = false) {
  const red = M(13117482, "paper");
  const blue = M(2377882, "paper");
  const gold = M(15250737, "paper");
  const skin = "skin.light";
  const hair = rank === "Q" ? "hair.auburn" : rank === "K" ? "hair.grey" : "hair.brown";
  const robeA = rank === "K" ? red : blue;
  const robeB = rank === "K" ? blue : red;
  const F = (pts) => flat(polyShape(pts), pt);
  top(flat(rrectShape(fw, fh, 15e-4), pt), ink, 0, 0, 0, 0);
  top(flat(rrectShape(fw - 1e-3, fh - 1e-3, 12e-4), pt), c.m("paper"), 0, 0, 0, 1);
  const hw = fw / 2 - 12e-4;
  const hh = fh / 2 - 12e-4;
  for (const s of [1, -1]) {
    const rot = s > 0 ? 0 : PI;
    const at = (g, look, k) => top(g, look, 0, 0, rot, k);
    at(F([[-hw, 0], [hw, 0], [hw, hh * 0.32], [hw * 0.42, hh * 0.5], [-hw * 0.42, hh * 0.5], [-hw, hh * 0.32]]), robeA, 2);
    at(F([[-hw, hh * 0.06], [-hw * 0.2, hh * 0.06], [-hw * 0.2, hh * 0.36], [-hw * 0.42, hh * 0.46], [-hw, hh * 0.3]]), robeB, 3);
    at(F([[-hw * 0.4, hh * 0.46], [hw * 0.4, hh * 0.46], [hw * 0.22, hh * 0.56], [-hw * 0.22, hh * 0.56]]), gold, 3);
    const fy = hh * 0.7;
    const fr = hw * 0.26;
    at(flat(rrectShape(fr * 2.5, fr * (rank === "Q" ? 3 : 2.2), fr * 0.9, 0, fy - fr * (rank === "Q" ? 0.6 : 0.2)), pt, 6), hair, 3);
    at(flat(rrectShape(fr * 1.7, fr * 2.1, fr * 0.8, 0, fy), pt, 6), skin, 4);
    if (rank === "J") at(F([[-fr * 1.3, fy + fr * 0.8], [fr * 1.4, fy + fr * 0.8], [fr * 1.9, fy + fr * 1.5], [-fr * 0.9, fy + fr * 1.6]]), robeB, 5);
    else {
      const cy = fy + fr * 0.85;
      const ch = rank === "K" ? fr * 1.25 : fr * 0.95;
      at(F([[-fr * 1.05, cy], [fr * 1.05, cy], [fr * 1.05, cy + ch], [fr * 0.52, cy + ch * 0.5], [0, cy + ch * 1.05], [-fr * 0.52, cy + ch * 0.5], [-fr * 1.05, cy + ch]]), gold, 5);
    }
    if (!lod) for (const e of [-1, 1]) at(flat(circleShape(fr * 0.13, e * fr * 0.36, fy + fr * 0.2), pt, 4), "ink", 5);
    if (!lod) at(F([[-fr * 0.3, fy - fr * 0.42], [fr * 0.3, fy - fr * 0.42], [fr * 0.3, fy - fr * 0.52], [-fr * 0.3, fy - fr * 0.52]]), red, 5);
    for (const g of suitGeos(suit, fw * 0.24, pt)) top(g, ink, s * hw * 0.5, -s * hh * 0.24, rot, 4);
  }
  top(box(fw - 1e-3, pt, 4e-4), ink, 0, 0, 0, 4);
}
const CHIP_KINDS = ["white1", "red5", "green25", "black100", "purple500"];
const CHIP = {
  white1: { body: 15855076, ins: 3108792, v: "1" },
  red5: { body: 12791850, ins: 15986662, v: "5" },
  green25: { body: 3115598, ins: 15986662, v: "25" },
  black100: { body: 2631724, ins: 15986662, v: "100" },
  purple500: { body: 7093660, ins: 16107594, v: "500" }
};
const CHIP_R = 0.02;
const CHIP_H = 33e-4;
const CHIP_GROUPS = [10, 5, 2, 2, 1];
function arcTile(r0, r1, a0, a1, h, n = 4) {
  const s = new Shape();
  const P = (r, a) => [Math.sin(a) * r, -Math.cos(a) * r];
  s.moveTo(...P(r1, a0));
  for (let i = 1; i <= n; i++) s.lineTo(...P(r1, a0 + (a1 - a0) * i / n));
  for (let i = n; i >= 0; i--) s.lineTo(...P(r0, a0 + (a1 - a0) * i / n));
  s.closePath();
  return flat(s, h, 1).translate(0, h / 2, 0);
}
function chipInto(b, body, ins, inlay, value, rot = 0, seg = 48, ink) {
  const R = CHIP_R;
  const H = CHIP_H;
  b.add(lathe([[0, 0], [R - 5e-4, 0], [R, 5e-4], [R, H - 5e-4], [R - 5e-4, H], [0, H]], seg, 40), body);
  const half = 36e-4 / R;
  for (let i = 0; i < 6; i++) {
    const a = rot + i / 6 * TAU;
    b.add(arcTile(R - 12e-4, R + 4e-5, a - half, a + half, H * 0.62, seg < 28 ? 2 : 4), ins, { p: [0, H * 0.19, 0] });
  }
  const lod = seg < 28;
  for (const [y, s] of [[H, 1], [0, -1]]) {
    b.add(cyl(0.0132, 16e-5, lod ? 16 : 32), inlay, { p: [0, y - 8e-5 + s * 4e-5, 0] });
    if (!lod) b.add(torus(0.0158, 45e-5, 4, 40).rotateX(PI / 2), ins, { p: [0, y, 0] });
  }
  if (value) {
    const h = value.length > 2 ? 56e-4 : value.length > 1 ? 66e-4 : 74e-4;
    const look = ink ?? body;
    strokeText(b.at({ p: [0, H + 2e-4, 0], r: [-PI / 2, 0, 0] }), value, h, look, 2e-4, h * 0.16);
    strokeText(b.at({ p: [0, -2e-4, 0], r: [PI / 2, 0, 0] }), value, h, look, 2e-4, h * 0.16);
  }
}
function chipColumn(n, seg, bodyC, insC, caps = true, phiStart = 0, phiLen = TAU, seed = 0) {
  const R = CHIP_R;
  const H = CHIP_H;
  const bv = 7e-4;
  const prof = caps ? [[0, 0]] : [];
  for (let j = 0; j < n; j++) prof.push([R - bv, j * H + (j ? 0 : 0)], [R, j * H + bv], [R, (j + 1) * H - bv]);
  prof.push([R - bv, n * H]);
  if (caps) prof.push([0, n * H]);
  const g = lathe(prof, seg, 30, phiStart, phiLen);
  const face = phiLen / seg;
  const per = Math.max(1, Math.round(PI / 3 / face));
  return paint(
    g,
    (x, y, z) => {
      const j = clamp(Math.floor(y / H), 0, n - 1);
      const yy = y - j * H;
      if (Math.hypot(x, z) < R - bv * 0.3 || yy < bv * 0.8 || yy > H - bv * 0.8) return bodyC;
      let a = Math.atan2(x, z) - phiStart;
      a = (a % TAU + TAU) % TAU;
      const k = Math.floor(a / face);
      const off = (j * 7 + seed * 3) * 5 % per;
      return (k + off) % per === 0 ? insC : bodyC;
    },
    true
  );
}
const tableGames = {
  dice: {
    desc: 'Dice: standard six-sided die (1.6 cm, rounded corners, sunken pips), giant foam die (30 cm) or polyhedral d4 / d8 / d10 / d12 / d20 with stroke numbers. The die is the part "die" (pivot at its centre); state value turns face N up (d4: face N rests down, the classic reading) so a roll result can be set or read; marks face1..N sit on the face centres with +Z along the face normal; anchors centre, top',
    category: "game",
    tags: ["dice", "die", "d6", "d20", "d4", "d8", "d10", "d12", "polyhedral", "rpg", "tabletop", "board game", "casino", "craps", "foam die", "roll", "random"],
    variants: DIE_KINDS,
    slots: { body: "plastic.white", pips: "ink" },
    anchors: ["die", "centre", "top", "face1"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    budget: "held",
    heroScale: 2,
    ao: false,
    states: {
      value: {
        desc: "face up (1..N; d4: the face resting down); clamped to the die",
        default: 1,
        range: [1, 20],
        apply: (obj, v) => {
          const die = obj.getObjectByName("die");
          const ud = die?.userData;
          if (!die || !ud?.normals?.length) return;
          const k = clamp(Math.round(num(v, 1)), 1, ud.normals.length) - 1;
          _q.setFromUnitVectors(new Vector3(...ud.normals[k]), new Vector3(0, ud.d4 ? -1 : 1, 0));
          die.quaternion.copy(_q);
        }
      }
    },
    gallery: {
      foam: { variant: "foam", state: { value: 5 } },
      d4: { variant: "d4", slots: { body: "plastic.primary", pips: "paint.white" } },
      d8: { variant: "d8", slots: { body: "plastic.secondary", pips: "paint.white" }, state: { value: 8 } },
      d10: { variant: "d10", slots: { body: "plastic.accent" }, state: { value: 7 } },
      d12: { variant: "d12", slots: { body: "lacquer.black", pips: "metal.gold" }, state: { value: 12 } },
      d20: { variant: "d20", slots: { body: "lacquer.red", pips: "paint.white" }, state: { value: 20 } },
      rolled6: { state: { value: 6 } }
    },
    build(c) {
      const kind = c.variant;
      const body = c.m("body", kind === "foam" ? "rubber.accent" : void 0);
      const mark = c.m("pips", kind === "foam" ? "paint.white" : void 0);
      if (kind === "d6" || kind === "foam") {
        const s = kind === "foam" ? 0.3 : 0.016;
        const die2 = c.b.part("die", { p: [0, s / 2, 0] });
        die2.add(softCube(s, s * (kind === "foam" ? 0.22 : 0.15), kind === "foam" ? 4 : 3), body);
        const normals2 = [];
        for (const [n, nv, upv] of D6) {
          normals2[n - 1] = nv;
          const N = new Vector3(...nv);
          const U = new Vector3(...upv);
          const R2 = new Vector3().crossVectors(U, N);
          const rot = aim(nv, upv);
          for (const [pu, pv] of PIPS[n]) {
            const off = s * (kind === "foam" ? 0.21 : 0.26);
            const pt = kind === "foam" ? s * 0.01 : s * 0.04;
            const p = N.clone().multiplyScalar(s / 2 - pt / 2 + (kind === "foam" ? 12e-5 : 12e-6)).addScaledVector(R2, pu * off).addScaledVector(U, pv * off);
            const pip = kind === "foam" ? zcyl(s * 0.06, pt, 24) : zcyl(s * 0.082, pt, 16);
            die2.add(pip, mark, { p: [p.x, p.y, p.z], r: rot });
          }
          die2.mark(`face${n}`, [nv[0] * s / 2, nv[1] * s / 2, nv[2] * s / 2], rot);
        }
        die2.p.g.userData.normals = normals2;
        c.b.mark("centre", [0, s / 2, 0]);
        c.b.mark("top", [0, s, 0]);
        return;
      }
      const R = kind === "d4" ? 0.0125 : kind === "d8" ? 0.0112 : kind === "d12" ? 0.0118 : kind === "d20" ? 0.012 : 92e-4;
      const geo = kind === "d4" ? new TetrahedronGeometry(R, 0) : kind === "d8" ? new OctahedronGeometry(R, 0) : kind === "d12" ? new DodecahedronGeometry(R, 0) : kind === "d20" ? new IcosahedronGeometry(R, 0) : d10Geo().scale(R, R, R);
      const g = outward(geo);
      const faces = dieFaces(g);
      const nums = numberFaces(faces);
      const inr = faces.reduce((m, f) => Math.min(m, f.c.dot(f.n)), Infinity);
      const die = c.b.part("die", { p: [0, inr, 0] });
      die.add(g, body);
      const normals = [];
      const gh = kind === "d4" ? R * 0.2 : kind === "d20" ? R * 0.3 : kind === "d8" ? R * 0.38 : kind === "d10" ? R * 0.42 : R * 0.4;
      const adv = faces.length >= 10 ? 0.74 : 0.85;
      if (kind === "d4") {
        const verts = faces.map((f) => f.n.clone().multiplyScalar(-3 * f.c.dot(f.n)));
        faces.forEach((f, i) => {
          verts.forEach((v, j) => {
            if (j === i) return;
            const up = v.clone().sub(f.c).normalize();
            const at = f.c.clone().lerp(v, 0.5);
            strokeText(die.at({ p: [at.x, at.y, at.z], r: aim([f.n.x, f.n.y, f.n.z], [up.x, up.y, up.z]) }), String(nums[j]), gh, mark, gh * 0.08, gh * 0.17);
          });
        });
      }
      faces.forEach((f, i) => {
        const n = nums[i];
        normals[n - 1] = [f.n.x, f.n.y, f.n.z];
        const rot = aim([f.n.x, f.n.y, f.n.z], [f.up.x, f.up.y, f.up.z]);
        die.mark(`face${n}`, [f.c.x, f.c.y, f.c.z], rot);
        if (kind === "d4") return;
        const tx = kind === "d10" ? f.c.clone().addScaledVector(f.up, -R * 0.2) : f.c;
        const fb = die.at({ p: [tx.x, tx.y, tx.z], r: rot });
        strokeText(fb, String(n), gh, mark, gh * 0.08, gh * 0.17, false, adv);
        if ((n === 6 || n === 9) && faces.length >= 8) fb.add(box(gh * 0.56, gh * 0.13, gh * 0.08), mark, { p: [0, -gh * 0.74, 0] });
      });
      die.p.g.userData.normals = normals;
      die.p.g.userData.d4 = kind === "d4";
      c.b.mark("centre", [0, inr, 0]);
      c.b.mark("top", [0, kind === "d4" ? inr * 4 : inr * 2, 0]);
    }
  },
  playingCards: {
    desc: 'Playing cards (poker size 6.3 x 8.8 cm; tarot 7 x 12 cm; blank flashcard 7.6 x 12.7 cm) with stroke-built indices and suit pips. params.form: a single card (params suit / rank; part "card" turns over with state flip), a fanned hand of 5 (part "hand"), a deck stack (state count 0..52; part "deck" plus the top card) or a tuck deck box (part "lid"; flip opens it). Variants are the print: classic (red back), casino (blue back, big aces), tarot (black and gold), flashcard (blank ruled index card). Anchors centre, top (top of the stack), grip',
    category: "game",
    tags: ["cards", "playing cards", "deck", "poker", "blackjack", "solitaire", "tarot", "flashcard", "card trick", "magic", "casino", "memory game", "hand of cards"],
    variants: ["classic", "casino", "tarot", "flashcard"],
    slots: { back: "paint.primary", paper: "paper.white", red: "lacquer.red", black: "ink" },
    anchors: ["centre", "top", "grip"],
    tool: { shape: "compact", forward: [0, 0, -1] },
    budget: "medium",
    heroScale: 2.5,
    ao: false,
    params: {
      form: "'card' (default) | 'hand' (fan of 5) | 'stack' (deck with count) | 'box' (tuck box)",
      suit: "'hearts' | 'diamonds' | 'clubs' | 'spades' (default spades)",
      rank: "'A', '2'..'10', 'J', 'Q', 'K' (default 'A'; the hand shows 10-J-Q-K-A of the suit)"
    },
    states: {
      flip: {
        desc: "turn over 0..1 (card: 0 face up, 1 back up; hand: 1 shows the backs; stack: 1 turns the top card face up; box: opens the lid)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const f = clamp(num(v), 0, 1);
          const card = obj.getObjectByName("card");
          if (card) {
            const ud = card.userData;
            card.rotation.z = f * PI;
            card.position.y = (ud.baseY ?? 0) + Math.sin(f * PI) * (ud.halfW ?? 0.03);
          }
          const hand = obj.getObjectByName("hand");
          if (hand) hand.rotation.z = f * PI;
          const lid = obj.getObjectByName("lid");
          if (lid) lid.rotation.x = -f * 2.2;
        }
      },
      count: {
        desc: "cards in the stack 0..52 (stack form)",
        default: 52,
        range: [0, 52],
        apply: (obj, v) => {
          const deck = obj.getObjectByName("deck");
          if (!deck) return;
          const n = clamp(Math.round(num(v, 52)), 0, 52);
          const per = deck.userData.per ?? 3e-4;
          deck.scale.y = Math.max(1e-3, (n - 1) / 51);
          deck.visible = n > 1;
          const hTop = Math.max(0, n - 1) * per;
          const card = obj.getObjectByName("card");
          if (card) {
            card.userData.baseY = hTop + CARD_T / 2;
            card.position.y = hTop + CARD_T / 2;
            card.visible = n > 0;
          }
          const top = obj.getObjectByName("top");
          if (top) top.position.y = n > 0 ? hTop + CARD_T : 0;
        }
      }
    },
    gallery: {
      flipped: { state: { flip: 1 } },
      hand: { params: { form: "hand", suit: "hearts" } },
      stack: { params: { form: "stack" }, state: { count: 30 } },
      box: { params: { form: "box" }, state: { flip: 1 } },
      casinoQueen: { variant: "casino", params: { suit: "diamonds", rank: "Q" } },
      seven: { params: { suit: "clubs", rank: "7" } },
      tarot: { variant: "tarot", params: { rank: "10", suit: "hearts" } },
      flashcard: { variant: "flashcard" }
    },
    build(c) {
      const style = c.variant;
      const [W, H] = CARD_DIM[style];
      const form = String(c.param("form", "card"));
      const sp = String(c.param("suit", "spades"));
      const suit = SUITS.includes(sp) ? sp : "spades";
      const rp = String(c.param("rank", "A"));
      const rank = RANKS.includes(rp) ? rp : "A";
      const b = c.b;
      if (form === "hand") {
        const hand = b.part("hand", { p: [0, 26e-4, 0] });
        const fan = hand.at({ r: [-PI / 2, 0, 0] });
        ["10", "J", "Q", "K", "A"].forEach((r, i) => {
          const ang = (2 - i) * 0.2;
          const f = fan.at({ p: [0, 0, i * 1e-3 - 2e-3], r: [0, 0, ang] }).at({ p: [0, H / 2 - 0.016, 0], r: [PI / 2, 0, 0] }).at({ p: [0, -CARD_T / 2, 0] });
          cardInto(f, c, style, suit, r, i < 4 ? "covered" : false);
        });
        fan.mark("grip", [0, -4e-3, 0], GRIP);
        b.mark("centre", [0, 26e-4, -(H / 2 - 0.016)]);
        b.mark("top", [0, 52e-4, -(H / 2 - 0.016)]);
        return;
      }
      if (form === "box") {
        const bw = W + 4e-3;
        const bh = H + 4e-3;
        const bd = 0.021;
        const wt = 6e-4;
        const backLook = cardBack(c, style);
        const solidH = bh - 0.01;
        b.add(rbox(bw, solidH, bd, 8e-4), backLook, { p: [0, solidH / 2, 0] });
        for (const s of [1, -1]) {
          b.add(box(bw, bh - solidH + 4e-4, wt), backLook, { p: [0, (bh + solidH) / 2 - 2e-4, s * (bd / 2 - wt / 2)] });
          b.add(box(wt, bh - solidH + 4e-4, bd - 2 * wt), backLook, { p: [s * (bw / 2 - wt / 2), (bh + solidH) / 2 - 2e-4, 0] });
          const f = b.at({ p: [0, bh / 2, s * bd / 2], r: [0, s > 0 ? 0 : PI, 0] });
          f.add(rbox(bw - 5e-3, bh - 5e-3, 3e-4, 1e-4), "paper.white");
          f.add(rbox(bw - 8e-3, bh - 8e-3, 5e-4, 1e-4), backLook);
          f.add(box(0.016, 0.016, 7e-4), "paper.white", { r: [0, 0, PI / 4] });
          f.add(box(0.01, 0.01, 9e-4), backLook, { r: [0, 0, PI / 4] });
          b.add(box(3e-4, bh - 8e-3, bd * 0.5), "paper.white", { p: [s * (bw / 2 + 5e-5), bh / 2, 0] });
        }
        b.add(rbox(bw - 2 * wt - 6e-4, 0.01, bd - 2 * wt - 6e-4, 6e-4), c.m("paper"), { p: [0, bh - 62e-4, 0] });
        const lid = b.part("lid", { p: [0, bh, -bd / 2] });
        lid.add(box(bw, wt, bd), backLook, { p: [0, wt / 2, bd / 2] });
        lid.add(box(bw - 6e-3, wt * 0.6, bd - 6e-3), "paper.white", { p: [0, wt + 5e-5, bd / 2] });
        lid.add(box(bw - 9e-3, wt * 0.8, bd - 9e-3), backLook, { p: [0, wt + 1e-4, bd / 2] });
        lid.add(xcyl(wt * 0.9, bw, 6), backLook, { p: [0, wt / 2, 0] });
        const tongue = rrectShape(bw - 6e-3, 0.014, 4e-3, 0, -5e-3);
        lid.add(ext(tongue, wt * 0.8, 0, 1, 4, 30), "paper.white", { p: [0, 0, bd - wt * 0.5] });
        b.mark("centre", [0, bh / 2, 0]);
        b.mark("top", [0, bh, 0]);
        b.mark("grip", [0, bh / 2, 0], GRIP);
        return;
      }
      if (form === "stack") {
        const per = 3e-4;
        const deckH = 51 * per;
        const deck = b.part("deck");
        deck.p.g.userData.per = per;
        const lineC = colorOf(c.slot("paper"));
        const dark = lineC.clone().multiplyScalar(0.84);
        const g = extrude(rrectShape(W, H, W * 0.06), deckH, { bevel: 0, steps: 17, curveSegs: 4 }).translate(0, 0, deckH / 2).rotateX(-PI / 2);
        deck.add(paint(g, (_x, y) => Math.floor(y / (per * 3)) % 2 ? dark : lineC, true), "vc.satin");
        const card2 = b.part("card", { p: [0, deckH + CARD_T / 2, 0] });
        card2.p.g.userData.baseY = deckH + CARD_T / 2;
        card2.p.g.userData.halfW = W / 2;
        cardInto(card2.at({ r: [0, 0, PI] }).at({ p: [0, -CARD_T / 2, 0] }), c, style, suit, rank);
        b.mark("top", [0, deckH + CARD_T, 0]);
        b.mark("centre", [0, deckH / 2, 0]);
        b.mark("grip", [0, deckH / 2, 0], GRIP);
        return;
      }
      const card = b.part("card", { p: [0, CARD_T / 2, 0] });
      card.p.g.userData.baseY = CARD_T / 2;
      card.p.g.userData.halfW = W / 2;
      cardInto(card.at({ p: [0, -CARD_T / 2, 0] }), c, style, suit, rank);
      b.mark("centre", [0, CARD_T / 2, 0]);
      b.mark("top", [0, CARD_T, 0]);
      b.mark("grip", [0, CARD_T, 0], GRIP);
    }
  },
  casinoChips: {
    desc: "Casino clay chips, 40 x 3.3 mm, with six edge inserts, an inlay ring and the value printed on both faces. Variants are the colour / value: white 1, red 5, green 25, black 100, purple 500. params.form: chip (default), stack (state count 0..20; the top anchor follows) or rack (100-chip tray, 5 rows of 20 in all five colours). Anchors top (stacking point), centre, slot0..4 (rack rows)",
    category: "game",
    tags: ["casino", "chip", "chips", "poker", "token", "bet", "roulette", "blackjack", "stack", "rack", "currency", "gambling"],
    variants: CHIP_KINDS,
    slots: { body: "paint.white", insert: "paint.secondary", inlay: "paper.white", rack: "plastic.dark" },
    anchors: ["top", "centre"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    budget: "medium",
    heroScale: 2.5,
    ao: false,
    params: { form: "'chip' (default) | 'stack' | 'rack'" },
    states: {
      count: {
        desc: "chips in the stack 0..20 (stack form)",
        default: 10,
        range: [0, 20],
        apply: (obj, v) => {
          if (!obj.getObjectByName("chips0")) return;
          let n = clamp(Math.round(num(v, 10)), 0, 20);
          let y = 0;
          CHIP_GROUPS.forEach((g, i) => {
            const part = obj.getObjectByName(`chips${i}`);
            const on = n >= g;
            if (on) n -= g;
            if (part) {
              part.visible = on;
              part.position.y = y;
            }
            if (on) y += g * CHIP_H;
          });
          const top = obj.getObjectByName("top");
          if (top) top.position.y = y;
          const cen = obj.getObjectByName("centre");
          if (cen) cen.position.y = y / 2;
        }
      }
    },
    gallery: {
      red5: { variant: "red5" },
      black100: { variant: "black100" },
      purple500: { variant: "purple500" },
      stack: { variant: "green25", params: { form: "stack" }, state: { count: 13 } },
      rack: { params: { form: "rack" } }
    },
    build(c) {
      const kind = CHIP_KINDS.includes(c.variant) ? c.variant : "white1";
      const spec = CHIP[kind];
      const body = c.m("body", M(spec.body, "satin"));
      const ins = c.m("insert", M(spec.ins, "satin"));
      const inlay = c.m("inlay");
      const form = String(c.param("form", "chip"));
      const b = c.b;
      const bodyC = body.color.clone();
      const insC = ins.color.clone();
      const light = bodyC.getHSL({ h: 0, s: 0, l: 0 }).l > 0.72;
      if (form === "stack") {
        let y = 0;
        CHIP_GROUPS.forEach((g, i) => {
          const part = b.part(`chips${i}`, { p: [0, y, 0] });
          part.add(chipColumn(g, 36, bodyC, insC, true, 0, TAU, i), "vc.satin", { r: [0, i * 0.37, 0] });
          const top = part.at({ p: [0, g * CHIP_H, 0], r: [0, i * 0.37, 0] });
          top.add(cyl(0.0132, 16e-5, 28), inlay, { p: [0, -4e-5, 0] });
          top.add(torus(0.0158, 45e-5, 4, 28).rotateX(PI / 2), ins);
          const h = spec.v.length > 2 ? 56e-4 : spec.v.length > 1 ? 66e-4 : 74e-4;
          strokeText(top.at({ p: [0, 2e-4, 0], r: [-PI / 2, 0, 0] }), spec.v, h, light ? ins : body, 2e-4, h * 0.16);
          y += g * CHIP_H;
        });
        b.mark("top", [0, 10 * CHIP_H, 0]);
        b.mark("centre", [0, 5 * CHIP_H, 0]);
        return;
      }
      if (form === "rack") {
        const pitch = 0.0436;
        const L = 20 * CHIP_H + 4e-3;
        const W = 5 * pitch + 0.012;
        const yc = CHIP_R + 35e-4;
        const rr = CHIP_R + 8e-4;
        const ridge = yc + 7e-3;
        const pts = [[-W / 2, 0], [W / 2, 0], [W / 2, ridge]];
        for (let i = 4; i >= 0; i--) {
          const x = (i - 2) * pitch;
          const a0 = Math.acos(Math.min(1, (pitch / 2 - 12e-4) / rr));
          for (let s = 0; s <= 10; s++) {
            const a = -a0 - (PI - 2 * a0) * s / 10;
            pts.push([x - Math.cos(a) * rr, yc + Math.sin(a) * rr]);
          }
          if (i > 0) pts.push([x - pitch / 2, ridge]);
        }
        pts.push([-W / 2, ridge]);
        const tray = c.m("rack");
        b.add(ext(polyShape(pts), L, 12e-4, 2, 4, 40), tray);
        const capH = yc + 0.0125;
        const cap = rrectShape(W + 24e-4, capH, 5e-3, 0, capH / 2);
        cap.holes.push(rrectShape(0.07, 75e-4, 37e-4, 0, capH - 68e-4));
        for (const s of [-1, 1]) b.add(ext(cap, 5e-3, 1e-3, 1, 4, 40), tray, { p: [0, 0, s * (L / 2 + 37e-4)] });
        CHIP_KINDS.forEach((k, i) => {
          const cs = CHIP[k];
          const x = (i - 2) * pitch;
          const span = 10 * PI / 9;
          const roll = chipColumn(20, 10, new Color(cs.body), new Color(cs.ins), true, PI - span / 2, span, i).translate(0, -10 * CHIP_H, 0).rotateX(PI / 2);
          b.add(roll, "vc.satin", { p: [x, yc - 8e-4, 0] });
          b.mark(`slot${i}`, [x, yc + CHIP_R, 0]);
        });
        b.mark("top", [0, yc + CHIP_R, 0]);
        b.mark("centre", [0, yc, 0]);
        return;
      }
      chipInto(b, body, ins, inlay, spec.v, 0, 48, light ? ins : void 0);
      b.mark("top", [0, CHIP_H, 0]);
      b.mark("centre", [0, CHIP_H / 2, 0]);
      b.mark("grip", [0, CHIP_H / 2, 0], GRIP);
    }
  }
};
const ROU_EURO = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const ROU_AMER = [0, 28, 9, 26, 30, 11, 7, 20, 32, 17, 5, 22, 34, 15, 3, 24, 36, 13, 1, 37, 27, 10, 25, 29, 12, 8, 19, 31, 18, 6, 21, 33, 16, 4, 23, 35, 14, 2];
const ROU_RED = /* @__PURE__ */ new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const ROU_C = { red: 11739690, black: 1842208, green: 2062912 };
const rouColor = (n) => n === 0 || n === 37 ? ROU_C.green : ROU_RED.has(n) ? ROU_C.red : ROU_C.black;
const rouLabel = (n) => n === 37 ? "00" : String(n);
const rouTrackY = (r) => -8e-3 + (r - 0.27) / 0.086 * 0.028;
function rouletteWheelInto(b, c, american, result) {
  const order = american ? ROU_AMER : ROU_EURO;
  const N = order.length;
  const wood = c.m("wood");
  b.add(lathe([[0.355, -0.03], [0.4, -0.03], [0.4, 0.05], [0.395, 0.06], [0.37, 0.06], [0.36, 0.045], [0.355, 0.02], [0.355, -0.03]], 48, 40), wood);
  b.add(lathe([[0, -0.03], [0.356, -0.03], [0.356, 0.02], [0.27, -8e-3], [0.262, -0.015], [0, -0.015]], 48, 30), "wood.light");
  b.add(torus(0.4, 35e-4, 6, 64).rotateX(PI / 2), c.m("trim"), { p: [0, 0.05, 0] });
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) / 8 * TAU;
    const r = 0.315;
    b.add(rbox(0.02, 8e-3, 9e-3, 25e-4), "metal.chrome", { p: [Math.sin(a) * r, rouTrackY(r) + 2e-3, Math.cos(a) * r], r: [0, a + PI / 2, -0.3] });
  }
  const rotor = b.part("rotor", { p: [0, -0.015, 0] });
  const byAngle = (x, z) => {
    let a = Math.atan2(x, z);
    if (a < 0) a += TAU;
    return order[Math.floor(a / (TAU / N)) % N];
  };
  const ring = (g) => paint(g, (x, _y, z) => rouColor(byAngle(x, z)), true);
  rotor.add(ring(lathe([[0.15, 0], [0.214, 0], [0.214, 0.03], [0.15, 0.03], [0.15, 0]], N * 2, 20)), "vc.gloss");
  rotor.add(ring(lathe([[0.214, 0], [0.259, 0], [0.259, 0.038], [0.214, 0.048], [0.214, 0]], N * 2, 20)), "vc.gloss");
  rotor.add(lathe([[0, 0], [0.152, 0], [0.152, 0.046], [0.12, 0.052], [0.07, 0.08], [0.035, 0.092], [0, 0.095]], 48, 35), wood);
  const chrome = "metal.chrome";
  for (let k2 = 0; k2 < N; k2++) {
    const a = k2 / N * TAU;
    rotor.add(box(3e-3, 0.014, 0.066), chrome, { p: [Math.sin(a) * 0.182, 0.036, Math.cos(a) * 0.182], r: [0, a, 0] });
    rotor.add(box(2e-3, 4e-3, 0.044), chrome, { p: [Math.sin(a) * 0.2365, 0.044, Math.cos(a) * 0.2365], r: [0, a, 0], s: 1 });
    const am = (k2 + 0.5) / N * TAU;
    const label = rouLabel(order[k2]);
    strokeText(rotor.at({ p: [Math.sin(am) * 0.237, 0.043, Math.cos(am) * 0.237], r: [0, am, 0] }).at({ r: [0.223, 0, 0] }).at({ r: [-PI / 2, 0, 0] }), label, 0.015, "paint.white", 12e-4, 24e-4, true);
    rotor.mark(`pocket${label}`, [Math.sin(am) * 0.182, 0.03, Math.cos(am) * 0.182]);
  }
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * TAU + PI / 4;
    rotor.add(rod([Math.sin(a) * 0.14, 0.05, Math.cos(a) * 0.14], [Math.sin(a) * 0.04, 0.088, Math.cos(a) * 0.04], 35e-4, 35e-4, 6), c.m("trim"));
  }
  rotor.add(lathe([[0, 0.088], [0.022, 0.088], [0.014, 0.1], [8e-3, 0.15], [0.013, 0.162], [9e-3, 0.172], [0, 0.176]], 16, 40), chrome);
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * TAU;
    const tip = [Math.sin(a) * 0.075, 0.162, Math.cos(a) * 0.075];
    rotor.add(sweep([[0, 0.15, 0], [Math.sin(a) * 0.04, 0.152, Math.cos(a) * 0.04], tip], 42e-4, { seg: 8, radial: 8 }), chrome);
    rotor.add(sphere(9e-3, 12, 8), chrome, { p: tip });
  }
  rotor.mark("handle", [0, 0.176, 0], GRIP);
  const ballR = 0.0115;
  const k = result === null ? -1 : order.indexOf(result);
  if (k >= 0) {
    const am = (k + 0.5) / N * TAU;
    rotor.part("ball", { p: [Math.sin(am) * 0.182, 0.03 + ballR, Math.cos(am) * 0.182] }).add(sphere(ballR, 14, 10), "ceramic.white");
  } else {
    const r = 0.34;
    b.part("ball", { p: [0, rouTrackY(r) + ballR * 1.05, r] }).add(sphere(ballR, 14, 10), "ceramic.white");
  }
}
const POOL_T = {
  pool: { L: 2.54, W: 1.27, R: 0.028575, rc: 0.064, rs: 0.068, rw: 0.16 },
  snooker: { L: 3.569, W: 1.778, R: 0.02625, rc: 0.054, rs: 0.058, rw: 0.18 },
  bar: { L: 1.98, W: 0.99, R: 0.028575, rc: 0.064, rs: 0.068, rw: 0.14 }
};
const POOL_COL = [15909166, 2052008, 13117482, 5909890, 15759906, 1931838, 8003364, 1776414];
const POOL_RACK = [1, 9, 2, 10, 8, 3, 11, 7, 14, 4, 5, 13, 15, 6, 12];
function poolBallInto(b, R, col, stripe) {
  if (!stripe) b.add(sphere(R, 16, 12), M(col, "gloss"));
  else {
    const c0 = new Color(col);
    const w = new Color(16184298);
    b.add(paint(sphere(R, 16, 12), (_x, y) => Math.abs(y) < R * 0.5 ? c0 : w, true), "vc.gloss");
  }
}
const CUE = {
  pool: { L: 1.47, rb: 0.0148, rj: 0.0106, rt: 65e-4 },
  snooker: { L: 1.45, rb: 0.0142, rj: 98e-4, rt: 49e-4 },
  short: { L: 1.22, rb: 0.0138, rj: 0.0102, rt: 64e-4 }
};
function cueInto(b, c, kind, lod = false) {
  const { L, rb, rj, rt } = CUE[kind];
  const J = kind === "snooker" ? L * 0.62 : L / 2;
  const fl = L - 0.3;
  const r = (y) => y <= J ? rb + (rj - rb) * (y / J) : y >= fl ? rt : rt + (rj - rt) * ((fl - y) / (fl - J));
  const seg = lod ? 10 : 16;
  const sec = (y0, y1, n, look, k = 1, edit) => {
    const pts = [[0, y0]];
    for (let i = 0; i <= n; i++) {
      const y = y0 + (y1 - y0) * i / n;
      pts.push([r(y) * k, y]);
    }
    pts.push([0, y1]);
    const g = lathe(pts, seg, 40);
    edit?.(g);
    b.add(g, look);
  };
  b.add(lathe([[0, 0], [rb * 0.88, 0], [rb * 0.98, 4e-3], [rb * 1.01, 0.014], [0, 0.014]], seg, 40), "rubber.black");
  const snooker = kind === "snooker";
  const wrap0 = 0.07;
  const wrap1 = kind === "short" ? 0.32 : 0.4;
  sec(0.014, wrap0, 2, c.m("butt"), 1, snooker ? (g) => {
    const pos = g.getAttribute("position");
    for (let i = 0; i < pos.count; i++) pos.setX(i, Math.min(pos.getX(i), rb * 0.78));
    g.computeVertexNormals();
  } : void 0);
  if (snooker) {
    sec(wrap0, J - 0.03, lod ? 2 : 14, "wood.light", 1, (g) => {
      if (!lod)
        tint(g, (x, y, z) => {
          const t = (y - wrap0) / (J - 0.03 - wrap0);
          const a = Math.atan2(x, z);
          const d = Math.abs((a + PI / 4 + TAU) % (PI / 2) - PI / 4);
          return y < 0.11 || d < 0.62 * Math.pow(Math.max(0, 1 - t / 0.8), 0.9) ? 0.32 : 1 - 0.08 * (0.5 + 0.5 * Math.sin(a * 3 + y * 40));
        });
      const pos = g.getAttribute("position");
      for (let i = 0; i < pos.count; i++) if (pos.getY(i) < 0.34) pos.setX(i, Math.min(pos.getX(i), rb * 0.78));
      g.computeVertexNormals();
    });
  } else {
    sec(wrap0, wrap1, lod ? 1 : 10, c.m("wrap"), 1.012, lod ? void 0 : (g) => tint(g, (_x, y) => Math.sin(y * 1100) > 0.55 ? 0.72 : 1));
    sec(wrap1, J - 0.03, lod ? 2 : 16, "wood.mid", 1, lod ? void 0 : (g) => tint(g, (x, y, z) => {
      const t = (y - wrap1) / (J - 0.03 - wrap1);
      const a = Math.atan2(x, z);
      const d = Math.abs((a + PI / 4 + TAU) % (PI / 2) - PI / 4);
      return d < 0.55 * Math.pow(Math.max(0, 1 - t), 0.8) ? 0.38 : 1;
    }));
  }
  sec(J - 0.03, J + 6e-3, 1, c.m("joint"), 1.03);
  sec(J + 6e-3, L - 0.024, lod ? 3 : 10, "wood.light", 1, lod ? void 0 : (g) => grainLines(g, 0.08));
  sec(L - 0.024, L - 6e-3, 1, snooker ? "metal.brass" : "plastic.white");
  b.add(lathe([[0, L - 62e-4], [rt * 0.98, L - 62e-4], [rt * 0.98, L - 2e-3], [rt * 0.75, L + 8e-4], [0, L + 12e-4]], seg, 40), c.m("tip"));
  return L;
}
function grainLines(g, s) {
  tint(g, (x, y, z) => 1 - s * (0.5 + 0.5 * Math.sin(Math.atan2(x, z) * 3 + y * 40 + Math.sin(y * 9) * 2)));
}
const tableGames2 = {
  rouletteWheel: {
    desc: 'Roulette table (2.65 x 1.2 m, felt at 0.8 m): an 80 cm mahogany wheel with 37 (european) or 38 (american, with 00) red / black / green numbered pockets, chrome frets and a turret handle on the spinning part "rotor" (state spin), ball part "ball" resting on the track or settled in the pocket given by params.result; beside it a green felt betting layout with numbered squares, dozens, columns and outside bets, padded leather rail and turned legs. wheelOnly: the bare wheel in its bowl on a low plinth (set it on any table). After a result the croupier dolly (part "dolly") stands on the winning number. Anchors handle (turret top), ball, pocketN (pocket00 on american, they turn with the rotor), betN (bet0 .. bet36, bet00), betRed, betBlack, betOdd, betEven, betLow, betHigh, betDozen1..3, betColumn1..3',
    category: "game",
    tags: ["roulette", "casino", "wheel", "gambling", "croupier", "betting", "table", "red", "black", "ball", "spin"],
    variants: ["european", "american", "wheelOnly"],
    slots: { felt: "fabric.secondary", wood: "wood.dark", rail: "leather", trim: "metal.brass" },
    anchors: ["handle", "ball", "pocket0", "rotor"],
    budget: "large",
    heroScale: 1,
    params: { result: 'pocket number 0-36 (37 or "00" = double zero) the ball settles in; omit to keep the ball on the track' },
    states: {
      spin: {
        desc: "rotor turn 0..1 (one full revolution; animate it past 1 for spinning)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const r = obj.getObjectByName("rotor");
          if (r) r.rotation.y = num(v) * TAU;
        }
      }
    },
    gallery: {
      american: { variant: "american", params: { result: 17 } },
      wheelOnly: { variant: "wheelOnly", params: { result: 0 }, state: { spin: 0.3 } },
      settled: { params: { result: 32 }, state: { spin: 0.1 } }
    },
    build(c) {
      const b = c.b;
      const american = c.variant === "american";
      const only = c.variant === "wheelOnly";
      const rp = c.param("result", null);
      const result = rp === null || rp === void 0 ? null : rp === "00" ? 37 : Math.round(num(rp, -1));
      const yT = 0.8;
      const WS = 0.95;
      const D = 1.2;
      const L = only ? WS : 2.65;
      const xw = -L / 2 + WS / 2;
      const wood = c.m("wood");
      const felt = c.overridden("felt") ? c.m("felt") : M(3112270, "cloth");
      const rail = c.m("rail");
      if (only) {
        const yW = 0.1;
        b.add(lathe([[0, 0], [0.41, 0], [0.42, 0.015], [0.405, 0.03], [0.37, 0.05], [0.36, 0.07], [0, 0.07]], 48, 40), wood);
        b.add(torus(0.415, 6e-3, 6, 48).rotateX(PI / 2), c.m("trim"), { p: [0, 0.016, 0] });
        rouletteWheelInto(b.at({ p: [0, yW, 0] }), c, american, result);
        b.mark("top", [0, yW, 0]);
        return;
      }
      const top = rrectShape(L, D, 0.05);
      top.holes.push(circleShape(0.39, xw, 0));
      b.add(ext(top, 0.07, 8e-3, 2, 32, 40).rotateX(-PI / 2), wood, { p: [0, yT - 0.035 - 8e-3, 0] });
      rouletteWheelInto(b.at({ p: [xw, yT, 0] }), c, american, result);
      const legs = [];
      const legH = yT - 0.085;
      const legG = () => lathe([[0, 0], [0.045, 0], [0.05, 0.025], [0.034, 0.06], [0.03, 0.42], [0.044, 0.5], [0.036, 0.58], [0.032, legH - 0.04], [0.04, legH], [0, legH]], 12, 40);
      if (!only) {
        const x0 = xw + WS / 2;
        const LL = L - WS;
        const xc = x0 + LL / 2;
        b.add(rbox(LL - 0.12, 8e-3, D - 0.22, 3e-3), felt, { p: [xc - 0.01, yT + 1e-3, 0] });
        const fy = yT + 5e-3;
        for (const sz of [-1, 1]) b.add(rbox(L - 0.02, 0.05, 0.11, 0.024), rail, { p: [0, yT + 0.02, sz * (D / 2 - 0.055)] });
        b.add(rbox(0.11, 0.05, D - 0.02, 0.024), rail, { p: [L / 2 - 0.055, yT + 0.02, 0] });
        b.add(rbox(LL + 0.02, 0.12, D - 0.1, 0.01), wood, { p: [xc, yT - 0.12, 0] });
        const cw = 0.1;
        const ch = 0.14;
        const gx = x0 + 0.08;
        const z0 = -0.34;
        const line = (len, x, z, along) => b.add(along === "x" ? box(len, 12e-4, 4e-3) : box(4e-3, 12e-4, len), "paint.white", { p: [x, fy + 2e-4, z] });
        const nx0 = gx + cw;
        const zN = z0 + 3 * ch;
        for (let r = 0; r <= 3; r++) line(14 * cw, gx + 7 * cw, z0 + r * ch, "x");
        line(12 * cw, nx0 + 6 * cw, zN + 0.09, "x");
        line(12 * cw, nx0 + 6 * cw, zN + 0.18, "x");
        for (let k = 0; k <= 14; k++) line(3 * ch, gx + k * cw, z0 + 1.5 * ch, "z");
        for (let k = 0; k <= 12; k += 4) line(0.09, nx0 + k * cw, zN + 0.045, "z");
        for (let k = 0; k <= 12; k += 2) line(0.09, nx0 + k * cw, zN + 0.135, "z");
        const txt = (s, h, look, x, z) => strokeText(b.at({ p: [x, fy + 8e-4, z], r: [-PI / 2, 0, 0] }), s, h, look, 12e-4, h * 0.14);
        const inlay = (n, x, z) => b.add(box(cw * 0.74, 12e-4, ch * 0.7), M(rouColor(n), "cloth"), { p: [x, fy + 3e-4, z] });
        for (let n = 1; n <= 36; n++) {
          const col = Math.floor((n - 1) / 3);
          const row = (n - 1) % 3;
          const x = nx0 + (col + 0.5) * cw;
          const z = z0 + (2.5 - row) * ch;
          inlay(n, x, z);
          txt(String(n), 0.042, "paint.white", x, z);
          b.mark(`bet${n}`, [x, fy, z]);
        }
        if (american) {
          for (const [n, zc] of [[0, z0 + 2.25 * ch], [37, z0 + 0.75 * ch]]) {
            b.add(box(cw * 0.74, 12e-4, ch * 1.2), M(ROU_C.green, "cloth"), { p: [gx + cw / 2, fy + 3e-4, zc] });
            txt(rouLabel(n), 0.042, "paint.white", gx + cw / 2, zc);
            b.mark(`bet${rouLabel(n)}`, [gx + cw / 2, fy, zc]);
          }
          line(cw, gx + cw / 2, z0 + 1.5 * ch, "x");
        } else {
          b.add(box(cw * 0.74, 12e-4, ch * 2.7), M(ROU_C.green, "cloth"), { p: [gx + cw / 2, fy + 3e-4, z0 + 1.5 * ch] });
          txt("0", 0.05, "paint.white", gx + cw / 2, z0 + 1.5 * ch);
          b.mark("bet0", [gx + cw / 2, fy, z0 + 1.5 * ch]);
        }
        for (let r = 0; r < 3; r++) {
          const x = nx0 + 12.5 * cw;
          const z = z0 + (2.5 - r) * ch;
          txt("2-1", 0.026, "paint.white", x, z);
          b.mark(`betColumn${r + 1}`, [x, fy, z]);
        }
        ["1-12", "13-24", "25-36"].forEach((s, i) => {
          const x = nx0 + (i * 4 + 2) * cw;
          txt(s, 0.034, "paint.white", x, zN + 0.045);
          b.mark(`betDozen${i + 1}`, [x, fy, zN + 0.045]);
        });
        const outside = [["1-18", "betLow"], ["EVEN", "betEven"], ["", "betRed"], ["", "betBlack"], ["ODD", "betOdd"], ["19-36", "betHigh"]];
        outside.forEach(([s, name], i) => {
          const x = nx0 + (i * 2 + 1) * cw;
          const z = zN + 0.135;
          if (s) txt(s, 0.032, "paint.white", x, z);
          else b.add(flat(polyShape([[0, 0.03], [0.07, 0], [0, -0.03], [-0.07, 0]]), 12e-4), M(name === "betRed" ? ROU_C.red : ROU_C.black, "cloth"), { p: [x, fy + 3e-4, z] });
          b.mark(name, [x, fy, z]);
        });
        if (result !== null && result >= 0 && result <= (american ? 37 : 36)) {
          let dx = gx + cw / 2;
          let dz = z0 + 1.5 * ch;
          if (result >= 1 && result <= 36) {
            dx = nx0 + (Math.floor((result - 1) / 3) + 0.5) * cw;
            dz = z0 + (2.5 - (result - 1) % 3) * ch;
          } else if (american) dz = result === 0 ? z0 + 2.25 * ch : z0 + 0.75 * ch;
          b.part("dolly", { p: [dx, fy, dz] }).add(lathe([[0, 0], [0.03, 0], [0.03, 0.01], [0.015, 0.02], [0.011, 0.062], [0.02, 0.072], [0.019, 0.082], [0, 0.088]], 16, 40), "metal.brass");
        }
        legs.push([x0 + LL / 2, D / 2 - 0.12], [x0 + LL / 2, -D / 2 + 0.12], [L / 2 - 0.12, D / 2 - 0.12], [L / 2 - 0.12, -D / 2 + 0.12]);
      }
      b.add(rbox(WS - 0.04, 0.12, D - 0.1, 0.01), wood, { p: [xw, yT - 0.12, 0] });
      legs.push([xw - WS / 2 + 0.12, D / 2 - 0.12], [xw - WS / 2 + 0.12, -D / 2 + 0.12]);
      for (const [x, z] of legs) b.add(legG(), wood, { p: [x, 0, z] });
      b.mark("top", [0.4, yT, 0]);
    }
  },
  poolTable: {
    desc: "Pool / billiards table: slate bed with green felt, felt-covered cushions, wooden rails with mother-of-pearl sights, 6 leather pocket cups, apron and turned legs; rail top at 0.8 m. Variants pool (8-ball, 2.54 x 1.27 m playing area, 15 balls racked in a wooden triangle at the foot spot plus the cue ball on the head spot), snooker (3.57 x 1.78 m, 15 reds, six colours on their spots, baulk line and D) and bar (1.98 x 0.99 m coin-op, coin mech on the foot apron). Balls are parts ball0 (cue) .. ball15 (snooker: 1-15 reds, 16-21 yellow, green, brown, blue, pink, black); state balls hides the set and the rack. Anchors pocket0..5 (from the back head corner, clockwise seen from above), headSpot, footSpot, rack, surface",
    category: "game",
    tags: ["pool", "billiards", "snooker", "table", "bar", "pub", "cue sports", "8-ball", "balls", "felt", "pocket"],
    variants: ["pool", "snooker", "bar"],
    slots: { felt: "fabric.secondary", wood: "wood.dark", pocket: "leather", sights: "ceramic.white" },
    anchors: ["pocket0", "pocket5", "headSpot", "footSpot", "rack", "surface"],
    budget: "large",
    heroScale: 1,
    states: {
      balls: {
        desc: "show the ball set and the triangle rack",
        default: true,
        apply: (obj, v) => {
          const on = !!v;
          for (let i = 0; i < 22; i++) vis(obj, `ball${i}`, on);
          vis(obj, "rack", on);
        }
      }
    },
    gallery: { snooker: { variant: "snooker" }, bar: { variant: "bar" }, empty: { state: { balls: false } } },
    build(c) {
      const b = c.b;
      const kind = ["pool", "snooker", "bar"].includes(c.variant) ? c.variant : "pool";
      const T = POOL_T[kind];
      const { L, W, R } = T;
      const yB = 0.758;
      const cw = 0.05;
      const yR = yB + 0.042;
      const OX = L / 2 + T.rw;
      const OZ = W / 2 + T.rw;
      const felt = c.overridden("felt") ? c.m("felt") : M(3112270, "cloth");
      const wood = c.m("wood");
      b.add(box(L + 2 * cw, 0.04, W + 2 * cw), "stone.dark", { p: [0, yB - 0.03, 0] });
      b.add(rbox(L + 2 * cw, 0.01, W + 2 * cw, 3e-3), felt, { p: [0, yB - 5e-3, 0] });
      b.add(box(L + 0.1, 0.16, W + 0.1), wood, { p: [0, yB - 0.13, 0] });
      const pk = [
        [-L / 2 - 0.018, -W / 2 - 0.018, T.rc],
        [0, -W / 2 - 0.03, T.rs],
        [L / 2 + 0.018, -W / 2 - 0.018, T.rc],
        [L / 2 + 0.018, W / 2 + 0.018, T.rc],
        [0, W / 2 + 0.03, T.rs],
        [-L / 2 - 0.018, W / 2 + 0.018, T.rc]
      ];
      const throat = M("rubber.black", void 0, true);
      const lipLook = kind === "snooker" ? "metal.brass" : kind === "bar" ? "rubber.black" : c.m("pocket");
      pk.forEach(([x, z, r], i) => {
        b.add(lathe([[r * 1.02, yB + 5e-4], [r * 0.98, yB - 0.03], [r * 0.8, yB - 0.075], [r * 0.4, yB - 0.09], [0, yB - 0.092]], 20, 40), throat, { p: [x, 0, z] });
        const out = Math.atan2(z, x);
        const span = i === 1 || i === 4 ? PI * 1.1 : PI * 1.45;
        const lip = torus(r + 0.012, kind === "snooker" ? 0.016 : 0.011, 6, 22, span).rotateX(PI / 2).rotateY(-(out - span / 2)).scale(1, kind === "snooker" ? 0.7 : 1, 1);
        b.add(lip, lipLook, { p: [x, yR - 6e-3, z] });
        b.add(lathe([[0, yB - 0.17], [r * 0.55, yB - 0.17], [r * 0.95, yB - 0.1], [r * 1.05, yB - 0.03], [r * 1.05, yB - 4e-3], [0, yB - 4e-3]], 20, 40), c.m("pocket"));
        b.mark(`pocket${i}`, [x, yB, z]);
      });
      const cushion = new Shape();
      cushion.moveTo(cw, 0);
      cushion.lineTo(cw, yR - yB);
      cushion.lineTo(6e-3, yR - yB);
      cushion.lineTo(0, 0.036);
      cushion.lineTo(0.022, 0);
      cushion.closePath();
      const gapC = T.rc + 0.03;
      const gapS = T.rs + 8e-3;
      const addCush = (x0, x1, z, side) => {
        const len = x1 - x0;
        b.add(ext(cushion, len, 2e-3, 1, 1, 40), felt, { p: [(x0 + x1) / 2, yB, z], r: [0, side > 0 ? -PI / 2 : PI / 2, 0] });
      };
      for (const s of [-1, 1]) {
        addCush(-L / 2 + gapC, -gapS, s * W / 2, s);
        addCush(gapS, L / 2 - gapC, s * W / 2, s);
        const len = W - 2 * gapC;
        b.add(ext(cushion, len, 2e-3, 1, 1, 40), felt, { p: [s * L / 2, yB, 0], r: [0, s > 0 ? 0 : PI, 0] });
      }
      const ia = L / 2 + cw - 4e-3;
      const ib = W / 2 + cw - 4e-3;
      const hole = [];
      const NS = 240;
      for (let i = 0; i < NS; i++) {
        const th = i / NS * TAU;
        const dx = Math.cos(th);
        const dz = Math.sin(th);
        let t = Math.min(ia / Math.max(1e-9, Math.abs(dx)), ib / Math.max(1e-9, Math.abs(dz)));
        for (const [px, pz, pr] of pk) {
          const rr = pr + 0.012;
          const bq = dx * px + dz * pz;
          const cq = px * px + pz * pz - rr * rr;
          const disc = bq * bq - cq;
          if (disc > 0) t = Math.max(t, bq + Math.sqrt(disc));
        }
        hole.push([dx * t, -dz * t]);
      }
      const railShape = rrectShape(2 * OX, 2 * OZ, 0.04);
      railShape.holes.push(polyShape(hole));
      b.add(ext(railShape, 0.046, 5e-3, 2, 8, 40).rotateX(-PI / 2), wood, { p: [0, yR - 0.028, 0] });
      const sights = c.m("sights");
      for (const s of [-1, 1]) {
        for (const k2 of [-3, -2, -1, 1, 2, 3]) b.add(cyl(6e-3, 2e-3, 12), sights, { p: [k2 * L / 8, yR - 3e-4, s * (W / 2 + cw + (T.rw - cw) / 2)] });
        for (const k2 of [-1, 0, 1]) b.add(cyl(6e-3, 2e-3, 12), sights, { p: [s * (L / 2 + cw + (T.rw - cw) / 2), yR - 3e-4, k2 * W / 4] });
      }
      const apH = 0.2;
      const apY = yR - 0.05 - apH / 2;
      for (const s of [-1, 1]) {
        b.add(rbox(2 * OX - 0.02, apH, 0.06, 0.012), wood, { p: [0, apY, s * (OZ - 0.04)] });
        b.add(rbox(0.06, apH, 2 * OZ - 0.02, 0.012), wood, { p: [s * (OX - 0.04), apY, 0] });
        for (const t of [-1, 1]) b.add(rbox(0.07, apH + 0.02, 0.07, 0.01), "metal.brass", { p: [s * (OX - 0.045), apY - 5e-3, t * (OZ - 0.045)] });
      }
      const legH = apY - apH / 2 + 0.01;
      const k = kind === "bar" ? 0.85 : kind === "snooker" ? 1.2 : 1;
      const leg = () => lathe(
        [[0, 0], [0.068 * k, 0], [0.072 * k, 0.03], [0.055 * k, 0.07], [0.048 * k, 0.2], [0.07 * k, 0.29], [0.074 * k, 0.35], [0.052 * k, 0.42], [0.056 * k, legH - 0.04], [0.068 * k, legH], [0, legH]],
        18,
        40
      );
      const lx = OX - 0.16;
      const lz = OZ - 0.16;
      if (kind !== "bar") {
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(leg(), wood, { p: [sx * lx, 0, sz * lz] });
        if (kind === "snooker") for (const sz of [-1, 1]) b.add(leg(), wood, { p: [0, 0, sz * lz] });
      } else {
        const cx = OX - 0.07;
        const cz = OZ - 0.07;
        const cTop = apY - apH / 2 + 0.02;
        b.add(rbox(2 * cx, cTop - 0.08, 2 * cz, 0.015), wood, { p: [0, 0.08 + (cTop - 0.08) / 2, 0] });
        b.add(rbox(2 * cx - 0.06, 0.08, 2 * cz - 0.06, 0.01), "plastic.dark", { p: [0, 0.04, 0] });
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(rbox(0.05, cTop - 0.1, 0.05, 0.01), "metal.chrome", { p: [sx * (cx - 5e-3), 0.08 + (cTop - 0.08) / 2, sz * (cz - 5e-3)] });
        const f = b.at({ p: [cx, cTop - 0.16, 0.14] });
        f.add(rbox(0.03, 0.16, 0.26, 6e-3), "metal.chrome", { p: [0.012, 0, 0] });
        f.add(rbox(0.012, 0.012, 0.16, 3e-3), "rubber.black", { p: [0.03, 0.05, 0] });
        f.add(rbox(0.04, 0.03, 0.2, 6e-3), "metal.chrome", { p: [0.045, -0.03, 0] });
        f.add(rbox(0.02, 0.02, 0.06, 6e-3), "rubber.black", { p: [0.075, -0.03, 0] });
        const w = b.at({ p: [cx, cTop - 0.22, -0.3] });
        w.add(rbox(0.02, 0.16, 0.42, 0.01), "metal.chrome", { p: [8e-3, 0, 0] });
        w.add(rbox(0.02, 0.12, 0.38, 8e-3), "rubber.black", { p: [0.012, 0, 0] });
        for (const zz of [-0.12, -0.06]) poolBallInto(w.at({ p: [4e-3, -0.02, zz] }), R, zz < -0.1 ? 13117482 : 2052008, false);
      }
      const headX = -L / 4;
      const footX = L / 4;
      const spot = (x, z = 0) => b.add(cyl(6e-3, 12e-4, 12), "paint.white", { p: [x, yB - 4e-4, z] });
      const ball = (i, x, z, col, stripe = false) => poolBallInto(b.part(`ball${i}`, { p: [x, yB + R, z] }), R, col, stripe);
      const rowDx = R * Math.sqrt(3) * 1.002;
      if (kind === "snooker") {
        const s = L / 3.569;
        const baulk = -L / 2 + 0.737 * s;
        const dR = 0.292 * s;
        b.add(box(3e-3, 12e-4, W), "paint.white", { p: [baulk, yB - 2e-4, 0] });
        b.add(torus(dR, 16e-4, 3, 32, PI).rotateX(PI / 2).rotateY(PI / 2), "paint.white", { p: [baulk, yB - 2e-4, 0] });
        const pinkX = L / 4;
        const black = L / 2 - 0.324 * s;
        for (const x of [0, pinkX, black]) spot(x);
        let n2 = 1;
        const apex = pinkX + 2 * R + 3e-3;
        for (let r = 0; r < 5; r++) for (let q = 0; q <= r; q++) ball(n2++, apex + r * rowDx, (q - r / 2) * 2 * R * 1.002, 11739178);
        const cols = [[baulk, dR, 15909166], [baulk, -dR, 1931838], [baulk, 0, 8014374], [0, 0, 2052008], [pinkX, 0, 15764136], [black, 0, 1776414]];
        cols.forEach(([x, z, col], i) => ball(16 + i, x, z, col));
        ball(0, baulk - 0.12, dR * 0.4, 16184298);
        b.mark("headSpot", [baulk, yB, 0]);
        b.mark("footSpot", [black, yB, 0]);
        b.mark("rack", [apex + 2 * rowDx, yB, 0]);
        b.mark("surface", [0, yB, 0]);
        return;
      }
      spot(headX);
      spot(footX);
      let n = 0;
      for (let r = 0; r < 5; r++)
        for (let q = 0; q <= r; q++) {
          const num2 = POOL_RACK[n++];
          ball(num2, footX + r * rowDx, (q - r / 2) * 2 * R * 1.002, POOL_COL[(num2 - 1) % 8], num2 > 8);
        }
      ball(0, headX, 0, 16184298);
      const gx = footX + 8 * Math.sqrt(3) * R / 3;
      const d = R + 0.012;
      const kk = 1 + 2 * d / (4.62 * R);
      const tri = [
        [-4.62 * R * kk, 0, 0],
        [2.309 * R * kk, 0, 4 * R * kk],
        [2.309 * R * kk, 0, -4 * R * kk]
      ];
      const rack = b.part("rack", { p: [gx, yB + 0.013, 0] });
      rack.add(sweep(tri, () => [0.012, 0.013], { closed: true, curve: "linear", seg: 60, radial: 8, up: [0, 1, 0] }), "wood.mid");
      b.mark("headSpot", [headX, yB, 0]);
      b.mark("footSpot", [footX, yB, 0]);
      b.mark("rack", [gx, yB, 0]);
      b.mark("surface", [0, yB, 0]);
    }
  },
  poolCue: {
    desc: "Cue sports gear: pool cue (1.47 m tapered maple shaft, white ferrule, leather tip, joint ring, dark forearm with inlaid points and a linen-wrapped butt with rubber bumper), snooker cue (1.45 m ash, slim 9.5 mm tip, brass ferrule, three-quarter joint), short cue (1.22 m for tight bar tables), bridge rest (long rest with a brass cross head), chalk cube (2.2 cm, blue with a cupped top) and a wall cue rack holding 6 cues and a chalk. Cues stand butt down; anchors gripBack (butt hand), gripFront (bridge hand), tip (+Z = strike direction, up the cue); rack: slot0..5, mount",
    category: "game",
    tags: ["cue", "pool cue", "snooker", "billiards", "stick", "chalk", "bridge", "rest", "cue rack", "bar", "strike"],
    variants: ["pool", "snooker", "short", "bridge", "chalk", "rack"],
    slots: { butt: "wood.dark", wrap: "fabric.dark", joint: "metal.chrome", tip: "leather", chalk: "paint.secondary" },
    anchors: ["gripBack", "gripFront", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0], grip: "gripBack", tip: "tip", twoHanded: "gripFront" },
    budget: "medium",
    heroScale: 1,
    gallery: { snooker: { variant: "snooker" }, short: { variant: "short" }, bridge: { variant: "bridge" }, chalk: { variant: "chalk" }, rack: { variant: "rack" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      if (v === "chalk") {
        const s = 0.022;
        const chalk = c.m("chalk");
        b.add(rbox(s * 0.985, s, s * 0.985, 9e-4), chalk, { p: [0, s / 2, 0] });
        b.add(rbox(s * 1.006, s * 0.8, s * 1.006, 4e-4), "paper.white", { p: [0, s * 0.4, 0] });
        for (let k = 0; k < 4; k++) {
          const a = k / 4 * TAU;
          const f = b.at({ p: [Math.sin(a) * s * 0.504, 0, Math.cos(a) * s * 0.504], r: [0, a, 0] });
          f.add(box(s * 0.84, s * 0.12, 3e-4), chalk, { p: [0, s * 0.14, 0] });
          f.add(flat(polyShape([[0, s * 0.18], [s * 0.15, 0], [0, -s * 0.18], [-s * 0.15, 0]]), 3e-4).rotateX(PI / 2), chalk, { p: [0, s * 0.48, 0] });
        }
        b.add(ellipsoid(s * 0.3, s * 0.035, s * 0.3, 18, 6), M(colorOf(c.slot("chalk")).multiplyScalar(0.7).getHex(), "matte"), { p: [0, s * 0.995, 0] });
        b.mark("top", [0, s, 0]);
        b.mark("grip", [0, s / 2, 0], GRIP);
        b.mark("gripBack", [0, s / 2, 0], GRIP);
        b.mark("gripFront", [0, s / 2, 0], GRIP);
        b.mark("tip", [0, s, 0], aim([0, 1, 0], [0, 0, 1]));
        return;
      }
      if (v === "rack") {
        const wood = c.m("butt", "wood.mid");
        const W = 0.62;
        for (const s of [-1, 1]) {
          b.add(rbox(0.05, 1.2, 0.045, 6e-3), wood, { p: [s * (W - 0.05) / 2, 0.6, 0.0225] });
          for (const y of [0.15, 0.6, 1.1]) b.add(zcyl(6e-3, 3e-3, 10), "metal.brass", { p: [s * (W - 0.05) / 2, y, 0.046] });
        }
        for (const y of [0.32, 0.9]) b.add(rbox(W - 0.1, 0.06, 0.015, 4e-3), wood, { p: [0, y, 75e-4] });
        b.add(rbox(W, 0.05, 0.13, 0.01), wood, { p: [0, 0.025, 0.065] });
        b.add(rbox(W, 0.05, 0.05, 0.01), wood, { p: [0, 1, 0.025] });
        b.add(extrude(roundShape([[-W / 2, 0], [W / 2, 0], [W / 2, 0.06], [0.08, 0.06], [0, 0.11], [-0.08, 0.06], [-W / 2, 0.06]], [0, 0, 0.01, 0.02, 0.05, 0.02, 0.01]), 0.02), wood, { p: [0, 1.2, 0.01] });
        for (let i = 0; i < 6; i++) {
          const x = (i - 2.5) * 0.09;
          b.add(cyl(0.018, 2e-3, 16), "rubber.black", { p: [x, 0.05, 0.075] });
          if (i < 5) b.add(rbox(0.05, 0.05, 0.07, 8e-3), wood, { p: [x + 0.045, 1, 0.08] });
          const kind2 = i === 5 ? "snooker" : i === 4 ? "short" : "pool";
          cueInto(b.at({ p: [x, 0.036, 0.075], r: [0, 0, 0] }), c, kind2, true);
          b.mark(`slot${i}`, [x, 0.05, 0.075]);
        }
        b.add(rbox(0.022, 0.016, 0.022, 12e-4), "paper.white", { p: [W / 2 - 0.035, 0.058, 0.09] });
        b.add(rbox(0.021, 6e-3, 0.021, 12e-4), c.m("chalk"), { p: [W / 2 - 0.035, 0.068, 0.09] });
        b.mark("mount", [0, 0.6, 0]);
        b.mark("gripBack", [0, 0.8, 0.075], GRIP);
        b.mark("gripFront", [0, 1.1, 0.075], GRIP);
        b.mark("tip", [0, 1.5, 0.075], aim([0, 1, 0], [0, 0, 1]));
        return;
      }
      if (v === "bridge") {
        const L2 = 1.52;
        b.add(lathe([[0, 0], [0.0145, 0], [0.0155, 0.012], [0, 0.012]], 16, 40), "rubber.black");
        b.add(lathe([[0, 0.012], [0.0148, 0.012], [0.0118, L2 - 0.05], [0.012, L2 - 0.012], [0, L2 - 0.012]], 16, 40), c.m("butt", "wood.mid"));
        b.add(lathe([[0, L2 - 0.06], [0.0128, L2 - 0.06], [0.0128, L2], [0, L2]], 16, 40), "metal.brass");
        const hy = L2 + 0.03;
        b.add(rbox(0.032, 0.04, 0.02, 6e-3), "metal.brass", { p: [0, L2 + 5e-3, 0] });
        const head = [
          [0.068, 0.062],
          [0.043, 0.062],
          [0.037, 0.042],
          [0.027, 0.042],
          [0.021, 0.062],
          [0.01, 0.062],
          [5e-3, 0.042],
          [-5e-3, 0.042],
          [-0.01, 0.062],
          [-0.021, 0.062],
          [-0.027, 0.042],
          [-0.037, 0.042],
          [-0.043, 0.062],
          [-0.068, 0.062],
          [-0.068, 0.036],
          [-0.028, 0],
          [0.028, 0],
          [0.068, 0.036]
        ];
        b.add(ext(polyShape(head), 8e-3, 12e-4, 1, 1, 30), "metal.brass", { p: [0, L2 + 0.018, 0] });
        b.mark("gripBack", [0, 0.25, 0], GRIP);
        b.mark("gripFront", [0, 0.7, 0], GRIP);
        b.mark("tip", [0, hy + 0.05, 0], aim([0, 1, 0], [0, 0, 1]));
        b.mark("grip", [0, 0.25, 0], GRIP);
        return;
      }
      const kind = v;
      const L = cueInto(b, c, kind);
      b.mark("gripBack", [0, 0.22, 0], GRIP);
      b.mark("gripFront", [0, L - 0.42, 0], GRIP);
      b.mark("grip", [0, 0.22, 0], GRIP);
      b.mark("tip", [0, L + 12e-4, 0], aim([0, 1, 0], [0, 0, 1]));
    }
  }
};
const TREB_COCK = -2.38;
const TREB_FIRE = 0.6;
const SIEGE_ARM = { torsion: [-1.2, 0.25], toy: [-1.2, 0.25], trebuchet: [TREB_COCK, TREB_FIRE], ballista: [0.95, 0.25] };
function beam(b, a, e, s, look) {
  const d = new Vector3(e[0] - a[0], e[1] - a[1], e[2] - a[2]);
  const len = d.length();
  const g = cbox(s, len, s, s * 0.18);
  g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize()));
  b.add(g, look, { p: [(a[0] + e[0]) / 2, (a[1] + e[1]) / 2, (a[2] + e[2]) / 2] });
}
function cartWheel(b, at, r, w, wood, iron) {
  b.add(xcyl(r * 0.94, w, 20), wood, { p: at });
  b.add(torus(r * 0.97, w * 0.42, 6, 24).rotateY(PI / 2).scale(1, 1, 1), iron, { p: at });
  b.add(xcyl(r * 0.22, w * 1.6, 12), wood, { p: at });
  b.add(xcyl(r * 0.08, w * 2, 8), iron, { p: at });
}
function skein(b, at, len, r, look) {
  const g = xcyl(r, len, 14);
  tint(g, (x, y, z) => Math.sin(Math.atan2(y - at[1], z - at[2]) * 3 + x * 60) > 0.2 ? 0.8 : 1);
  b.add(g, look, { p: at });
}
function torsionInto(b, c, toy) {
  const wood = c.m("wood", toy ? "wood.light" : void 0);
  const iron = c.m("iron");
  const rope = toy ? "rubber.accent" : c.m("rope");
  const bx = 0.55;
  const by = toy ? 0.09 : 0.42;
  for (const s of [-1, 1]) beam(b, [s * bx, by, -1.25], [s * bx, by, 1.25], 0.16, wood);
  for (const z of [-1.15, -0.2, 0.55, 1.15]) beam(b, [-bx - 0.08, by + 0.02, z], [bx + 0.08, by + 0.02, z], 0.13, wood);
  if (!toy) {
    for (const z of [-0.85, 0.85]) {
      b.add(xcyl(0.05, 2 * bx + 0.36, 8), iron, { p: [0, 0.32, z] });
      for (const s of [-1, 1]) cartWheel(b, [s * (bx + 0.16), 0.32, z], 0.32, 0.1, wood, iron);
      for (const s of [-1, 1]) b.add(rbox(0.1, 0.16, 0.16, 0.02), wood, { p: [s * bx, 0.36, z] });
    }
  } else for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(rbox(0.2, by, 0.2, 0.03), wood, { p: [sx * bx, by / 2, sz * 1.1] });
  const topY = 1.55;
  for (const s of [-1, 1]) {
    beam(b, [s * bx, by + 0.05, 0.75], [s * bx, topY, 0.06], 0.14, wood);
    beam(b, [s * bx, by + 0.05, -0.3], [s * bx, topY - 0.15, 0.04], 0.11, wood);
  }
  b.add(xcyl(0.085, 2 * bx + 0.2, 12), wood, { p: [0, topY - 0.05, 0.06] });
  b.add(rbox(0.52, 0.22, 0.17, 0.06), toy ? "fabric.primary" : "leather", { p: [0, topY - 0.05, -0.02] });
  if (!toy) for (const x of [-0.19, 0, 0.19]) b.add(torus(0.12, 0.014, 6, 16).rotateY(PI / 2).scale(1, 1.05, 0.82), rope, { p: [x, topY - 0.05, -0.02] });
  const pv = [0, by + 0.2, -0.2];
  if (toy) {
    b.add(xcyl(0.045, 2 * bx + 0.2, 10), "wood.light", { p: pv });
    for (let k = 0; k < 7; k++) b.add(torus(0.075 + k % 2 * 0.012, 0.018, 6, 14).rotateY(PI / 2), rope, { p: [-0.36 + k * 0.12, pv[1], pv[2]] });
  } else skein(b, pv, 2 * bx - 0.1, 0.1, rope);
  for (const s of [-1, 1]) {
    b.add(xcyl(0.13, 0.05, 16), iron, { p: [s * (bx + 0.1), pv[1], pv[2]] });
    b.add(rbox(0.04, 0.05, 0.42, 0.01), iron, { p: [s * (bx + 0.14), pv[1], pv[2]] });
  }
  const arm = b.part("arm", { p: pv });
  const AL = 1.8;
  arm.add(cbox(0.1, AL, 0.12, 0.02), wood, { p: [0, AL / 2, 0] });
  for (const y of [0.25, 0.9]) arm.add(rbox(0.13, 0.04, 0.15, 0.01), iron, { p: [0, y, 0] });
  const bowl = lathe([[0, -0.01], [0.15, -0.01], [0.21, 0.08], [0.2, 0.09], [0.14, 0.02], [0, 0.02]], 18, 40);
  arm.add(bowl, wood, { p: [0, AL + 0.02, 0.06], r: [PI / 2 - 0.3, 0, 0] });
  arm.mark("bucket", [0, AL + 0.08, 0.1]);
  arm.part("load", { p: [0, AL + 0.1, 0.12] }).add(blob(0.11, { seed: 4, amp: 0.15, detail: 2, smoothDeg: 60 }), "stone.dark");
  arm.add(torus(0.035, 0.01, 6, 12).rotateY(PI / 2), iron, { p: [0, 1.2, -0.07] });
  const wz = -1;
  const wy = by + 0.18;
  b.add(xcyl(0.08, 2 * bx - 0.04, 14), wood, { p: [0, wy, wz] });
  b.add(xcyl(0.035, 2 * bx + (toy ? 0.16 : 0.42), 10), iron, { p: [0, wy, wz] });
  for (const s of [-1, 1]) {
    beam(b, [s * bx, by, wz], [s * bx, wy + 0.08, wz], 0.1, wood);
    if (toy) continue;
    const rx = s * (bx + 0.085);
    b.add(xcyl(0.15, 0.05, 20), iron, { p: [rx, wy, wz] });
    for (let k = 0; k < 12; k++) {
      const a = k / 12 * TAU;
      b.add(box(0.05, 0.05, 0.05), iron, { p: [rx, wy + Math.sin(a) * 0.16, wz + Math.cos(a) * 0.16], r: [-a + PI / 4, 0, 0] });
    }
    b.add(rbox(0.04, 0.05, 0.3, 0.01), iron, { p: [rx, by + 0.17, wz - 0.25], r: [-0.55, 0, 0] });
    b.add(xcyl(0.025, 0.1, 8), iron, { p: [s * (bx + 0.06), by + 0.1, wz - 0.37] });
    const hx = s * (bx + 0.18);
    b.add(xcyl(0.09, 0.12, 12), wood, { p: [hx, wy, wz] });
    for (const a of [0.4, 0.4 + PI / 2]) b.add(cbox(0.06, 0.66, 0.06, 0.012), wood, { p: [hx, wy, wz], r: [a, 0, 0] });
  }
  b.mark("winch", toy ? [bx + 0.08, wy, wz] : [bx + 0.18, wy + Math.sin(0.4) * 0.33, wz + Math.cos(0.4) * 0.33], GRIP);
  const [ac] = SIEGE_ARM.torsion;
  const hook = [0, pv[1] + 1.2 * Math.cos(ac) + 0.07 * Math.sin(ac), pv[2] + 1.2 * Math.sin(ac) - 0.07 * Math.cos(ac)];
  b.part("rope").add(rod([0, wy + 0.07, wz], hook, toy ? 0.02 : 0.016, toy ? 0.02 : 0.016, 6), toy ? "paper.white" : rope);
  b.add(rod([0.12, by + 0.08, -1.15], [0.12, by + 0.32, -1.15], 0.018, 0.018, 8), iron);
  b.add(torus(0.035, 8e-3, 6, 12), iron, { p: [0.12, by + 0.36, -1.15] });
  b.mark("release", [0.12, by + 0.36, -1.15]);
  b.mark("aim", [0, topY + 0.1, 0.4], aim([0, 0.7, 0.7]));
}
function trebuchetInto(b, c) {
  const wood = c.m("wood");
  const iron = c.m("iron");
  const rope = c.m("rope");
  const ay = 3.6;
  for (const s of [-1, 1]) beam(b, [s * 1, 0.15, -3], [s * 1, 0.15, 2.2], 0.28, wood);
  for (const z of [-3, -1.4, 0, 1.4, 2.2]) beam(b, [-1.14, 0.2, z], [1.14, 0.2, z], 0.22, wood);
  b.add(rbox(0.5, 0.06, 2.6, 0.02), wood, { p: [0, 0.32, -1.75] });
  for (const s of [-1, 1]) {
    for (const z of [-1.4, 1.4]) beam(b, [s * 0.5, 0.3, z], [s * 0.5, ay + 0.1, 0], 0.22, wood);
    beam(b, [s * 0.5, 0.3, 0], [s * 0.5, ay, 0], 0.2, wood);
    beam(b, [s * 0.5, 1.5, -0.86], [s * 0.5, 1.5, 0.86], 0.14, wood);
    beam(b, [s * 1, 0.3, 0], [s * 0.5, 1.5, 0], 0.14, wood);
    b.add(rbox(0.26, 0.3, 0.3, 0.03), iron, { p: [s * 0.5, ay, 0] });
  }
  b.add(xcyl(0.07, 1.3, 12), iron, { p: [0, ay, 0] });
  const arm = b.part("arm", { p: [0, ay, 0] });
  const LA = 4.4;
  const SA = 1.1;
  arm.add(cbox(0.24, LA + SA, 0.28, 0.04), c.m("wood", "wood.dark"), { p: [0, (LA - SA) / 2, 0] });
  for (const y of [-0.8, 0.6, 2, 3.4]) arm.add(rbox(0.26, 0.06, 0.3, 0.02), iron, { p: [0, y, 0] });
  arm.add(xcyl(0.05, 0.4, 10), iron, { p: [0, -SA + 0.06, 0] });
  const cw = arm.part("cw", { p: [0, -SA + 0.06, 0] });
  for (const s of [-1, 1]) cw.add(rbox(0.06, 0.6, 0.1, 0.02), iron, { p: [s * 0.15, -0.3, 0] });
  const box_ = cw.part("cwBox", { p: [0, -0.55, 0] });
  box_.add(rbox(0.62, 0.8, 0.9, 0.04), wood, { p: [0, -0.4, 0] });
  for (const y of [-0.12, -0.68]) box_.add(rbox(0.66, 0.06, 0.94, 0.02), iron, { p: [0, y, 0] });
  box_.add(blob([0.25, 0.1, 0.38], { seed: 2, amp: 0.25, detail: 2 }), "stone.dark", { p: [0, -0.02, 0] });
  const sling = arm.part("sling", { p: [0, LA - 0.05, 0] });
  arm.add(rod([0, LA - 0.12, 0], [0, LA + 0.12, 0], 0.03, 0.02, 8), iron);
  sling.add(rod([0, 0, 0], [0.1, -1.1, 0], 0.022, 0.022, 6), rope);
  sling.add(rod([0, 0, 0], [-0.1, -1.1, 0], 0.022, 0.022, 6), rope);
  sling.add(ellipsoid(0.21, 0.09, 0.19, 12, 8), "leather", { p: [0, -1.18, 0] });
  sling.mark("bucket", [0, -1.12, 0]);
  sling.part("load", { p: [0, -1.06, 0] }).add(blob(0.14, { seed: 7, amp: 0.15, detail: 2, smoothDeg: 60 }), "stone.dark");
  const wz = -0.95;
  const wy = 1;
  b.add(xcyl(0.12, 0.8, 14), wood, { p: [0, wy, wz] });
  for (const s of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const a = k / 4 * TAU + 0.3;
      b.add(rod([s * 0.66, wy, wz], [s * 0.66, wy + Math.sin(a) * 0.45, wz + Math.cos(a) * 0.45], 0.03, 0.026, 6), wood);
    }
    b.add(xcyl(0.07, 0.12, 12), iron, { p: [s * 0.62, wy, wz] });
  }
  b.mark("winch", [0.66, wy + 0.45, wz], GRIP);
  beam(b, [0.32, 0.3, -2.95], [0.32, 0.82, -3.05], 0.07, wood);
  b.add(torus(0.05, 0.012, 6, 12).rotateY(PI / 2), iron, { p: [0.32, 0.86, -3.06] });
  b.mark("release", [0.32, 0.86, -3.06]);
  b.mark("aim", [0, ay + 1.2, 1], aim([0, 0.7, 0.7]));
}
function ballistaInto(b, c) {
  const wood = c.m("wood");
  const iron = c.m("iron");
  const rope = c.m("rope");
  const ty = 0.95;
  b.add(cyl(0.09, ty, 10), wood);
  for (let k = 0; k < 4; k++) {
    const a = k / 4 * TAU + PI / 4;
    beam(b, [Math.sin(a) * 0.7, 0.05, Math.cos(a) * 0.7], [Math.sin(a) * 0.06, 0.65, Math.cos(a) * 0.06], 0.09, wood);
  }
  b.add(cyl(0.24, 0.06, 18), iron, { p: [0, ty, 0] });
  for (const s of [-1, 1]) b.add(rbox(0.05, 0.26, 0.3, 0.012), wood, { p: [s * 0.165, ty + 0.06 + 0.13, 0] });
  b.add(xcyl(0.03, 0.42, 10), iron, { p: [0, ty + 0.16, 0] });
  for (const s of [-1, 1]) b.add(xcyl(0.05, 0.02, 10), iron, { p: [s * 0.2, ty + 0.16, 0] });
  const f = b.at({ p: [0, ty + 0.16, 0], r: [-0.12, 0, 0] });
  for (const s of [-1, 1]) f.add(rbox(0.06, 0.2, 0.36, 0.015), wood, { p: [s * 0.1, -0.06, 0] });
  f.add(rbox(0.18, 0.14, 2.3, 0.02), wood, { p: [0, 0.05, -0.2] });
  f.add(rbox(0.05, 0.02, 2, 6e-3), "wood.dark", { p: [0, 0.125, -0.15] });
  f.add(rbox(0.22, 0.12, 0.2, 0.02), iron, { p: [0, 0.16, -1.05] });
  f.mark("release", [0, 0.24, -1.05]);
  const fz = 0.75;
  for (const s of [-1, 1]) {
    f.add(rbox(0.16, 0.6, 0.18, 0.02), wood, { p: [s * 0.42, 0.05, fz] });
    const g = cyl(0.07, 0.62, 12).translate(0, -0.31, 0);
    tint(g, (x, y, z) => Math.sin(Math.atan2(x - s * 0.25, z - fz) * 3 + y * 60) > 0.2 ? 0.8 : 1);
    f.add(g, rope, { p: [s * 0.25, 0.05, fz] });
    for (const y of [-0.27, 0.37]) f.add(rbox(0.6, 0.08, 0.2, 0.02), wood, { p: [s * 0.22, y, fz] });
    f.add(cyl(0.1, 0.05, 14), iron, { p: [s * 0.25, 0.37 + 0.04, fz] });
  }
  f.add(rbox(0.2, 0.08, 0.3, 0.02), wood, { p: [0, 0.05, fz] });
  const [ac, af] = SIEGE_ARM.ballista;
  for (const s of [-1, 1]) {
    const a = f.part(s < 0 ? "armL" : "armR", { p: [s * 0.25, 0.05, fz] });
    a.p.g.userData.side = s;
    a.add(sweep([[0, 0, 0], [s * 0.42, 0, -0.03], [s * 0.74, 0, -0.13], [s * 0.88, 0, -0.1]], (t) => 0.065 - 0.035 * t, { seg: 14, radial: 8, caps: "round" }), wood);
    a.add(rbox(0.09, 0.12, 0.12, 0.015), iron, { p: [s * 0.08, 0, -0.01] });
    a.add(torus(0.03, 0.012, 6, 10).rotateX(PI / 2), iron, { p: [s * 0.85, 0, -0.14] });
  }
  const tipAt = (s, ang) => {
    const x = s * 0.85;
    const z = -0.14;
    const ca = Math.cos(-s * ang);
    const sa = Math.sin(-s * ang);
    return [s * 0.25 + x * ca + z * sa, 0.05, fz - x * sa + z * ca];
  };
  const sc = f.part("stringCocked");
  for (const s of [-1, 1]) sc.add(rod(tipAt(s, ac), [0, 0.15, -1], 0.014, 0.014, 6), rope);
  const sf = f.part("stringFired");
  sf.add(rod(tipAt(-1, af), [0, 0.15, fz + 0.12], 0.014, 0.014, 6), rope);
  sf.add(rod(tipAt(1, af), [0, 0.15, fz + 0.12], 0.014, 0.014, 6), rope);
  const bolt = f.part("load", { p: [0, 0.16, -0.2] });
  bolt.add(rod([0, 0.01, -0.75], [0, 0.01, 0.95], 0.03, 0.03, 8), "wood.light");
  bolt.add(lathe([[0, 0], [0.05, 0], [0.05, 0.03], [0, 0.22]], 8, 40).rotateX(PI / 2), iron, { p: [0, 0.01, 0.93] });
  for (let k = 0; k < 3; k++) bolt.add(box(6e-3, 0.1, 0.22), "paper.white", { p: [0, 0.01, -0.62], r: [0, 0, k * PI / 3 + PI / 6] });
  bolt.mark("bucket", [0, 0, 0]);
  f.add(xcyl(0.06, 0.34, 12), wood, { p: [0, 0.05, -1.25] });
  for (const s of [-1, 1]) {
    f.add(rbox(0.04, 0.2, 0.16, 0.01), wood, { p: [s * 0.13, 0.05, -1.25] });
    f.add(rod([s * 0.19, 0.05, -1.25], [s * 0.19, 0.27, -1.25], 0.016, 0.016, 6), iron);
    f.add(rod([s * 0.19, 0.27, -1.25], [s * 0.3, 0.27, -1.25], 0.018, 0.018, 6), wood);
  }
  f.mark("winch", [0.3, 0.27, -1.25], GRIP);
  f.mark("aim", [0, 0.16, 1.05]);
}
function trampDeform(obj, b) {
  var _a;
  for (const name of ["mat", "springs"]) {
    const part = obj.getObjectByName(name);
    if (!part) continue;
    const ud = part.userData;
    const { hx = 1, hz = 1, gap = 0.2, dip = 0.3 } = ud;
    part.traverse((o) => {
      const m = o;
      if (!m.isMesh || !m.geometry) return;
      const pa = m.geometry.getAttribute("position");
      const orig = m.userData.orig ?? (m.userData.orig = Float32Array.from(pa.array));
      for (let i = 0; i < pa.count; i++) {
        let x = orig[i * 3];
        let y = orig[i * 3 + 1];
        let z = orig[i * 3 + 2];
        if (ud.shape === "round") {
          const r = Math.hypot(x, z);
          const k = name === "mat" ? 1 : 1 - clamp((r - hx) / gap, 0, 1);
          const f = name === "mat" ? Math.max(0, 1 - (r / hx) ** 2) : 0;
          y -= b * (dip * 0.18 * k + dip * f);
          const s = 1 - 0.012 * b * k;
          x *= s;
          z *= s;
        } else {
          const ox = (Math.abs(x) - hx) / gap;
          const oz = (Math.abs(z) - hz) / gap;
          const k = name === "mat" ? 1 : 1 - clamp(Math.max(ox, oz), 0, 1);
          const f = name === "mat" ? Math.max(0, 1 - (x / hx) ** 2) * Math.max(0, 1 - (z / hz) ** 2) : 0;
          y -= b * (dip * 0.18 * k + dip * f);
          x *= 1 - 0.01 * b * k;
          z *= 1 - 0.015 * b * k;
        }
        pa.setXYZ(i, x, y, z);
      }
      pa.needsUpdate = true;
      m.geometry.computeVertexNormals();
      m.geometry.computeBoundingSphere();
    });
    if (name === "mat") {
      const mk = obj.getObjectByName("standOn");
      if (mk) mk.position.y = ((_a = mk.userData).y0 ?? (_a.y0 = mk.position.y)) - b * dip * 1.18;
    }
  }
}
const fairGames = {
  dunkTank: {
    desc: 'Carnival dunk tank: 1.6 x 1.1 m clear-walled water tank (1.3 m walls, water to 1.1 m) on a steel skid, red corner posts rising to a 2.45 m cage with a protective net in front of the seat, a padded backboard, rear ladder, and a hinged seat plank 0.65 m above the water (part "seat", state drop 0..1 swings it down; a splash crown appears on the water as it drops). Beside it a round red-and-white bullseye target on an arm (part "target" swings back when hit; linked to the seat latch). Anchors target (bullseye, +Z faces the thrower), seat (a character sits here, moves with the plank), surface (water), standOn (ladder top)',
    category: "game",
    tags: ["dunk tank", "carnival", "fair", "fairground", "midway", "water", "target", "throw", "clown", "splash", "booth"],
    slots: { frame: "paint.primary", target: "paint.white", plank: "wood.mid", net: "fabric.dark" },
    anchors: ["target", "seat", "surface"],
    budget: "large",
    heroScale: 1,
    states: {
      drop: {
        desc: "seat plank 0 latched .. 1 dropped (the target swings back and the splash shows)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const d = clamp(num(v), 0, 1);
          const seat = obj.getObjectByName("seat");
          if (seat) seat.rotation.x = d * PI * 0.47;
          const t = obj.getObjectByName("target");
          if (t) t.rotation.x = 1.15 * Math.min(1, d * 3);
          vis(obj, "splash", d > 0.45);
        }
      }
    },
    gallery: { dropped: { state: { drop: 1 } } },
    build(c) {
      const b = c.b;
      const frame = c.m("frame");
      const W = 1.6;
      const D = 1.1;
      const base = 0.12;
      const H = 1.3;
      const top = 2.45;
      b.add(rbox(W + 0.16, base, D + 0.16, 0.02), "metal.dark", { p: [0, base / 2, 0] });
      b.add(box(W, 0.03, D), "plastic.secondary", { p: [0, base + 0.015, 0] });
      const glass = "glass.clear";
      const t = 0.018;
      b.add(rbox(W, H, t, 4e-3), glass, { p: [0, base + H / 2, D / 2] });
      b.add(rbox(t, H, D, 4e-3), glass, { p: [W / 2, base + H / 2, 0] });
      b.add(rbox(t, H, D, 4e-3), glass, { p: [-W / 2, base + H / 2, 0] });
      b.add(rbox(W, H, t * 2, 4e-3), "plastic.secondary", { p: [0, base + H / 2, -D / 2] });
      const wl = 1.1;
      b.mesh("water", box(W - 0.04, wl - base - 0.03, D - 0.05), "liquid.water", { p: [0, (base + 0.03 + wl) / 2, 5e-3] });
      b.mark("surface", [0, wl, 0]);
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) b.add(rbox(0.07, top - base, 0.07, 0.01), frame, { p: [sx * W / 2, base + (top - base) / 2, sz * D / 2] });
      for (const y of [base + H, top - 0.03])
        for (const s of [-1, 1]) {
          b.add(rbox(W + 0.07, 0.06, 0.06, 0.01), frame, { p: [0, y, s * D / 2] });
          b.add(rbox(0.06, 0.06, D + 0.07, 0.01), frame, { p: [s * W / 2, y, 0] });
        }
      const ridge = 0.2;
      const half = D / 2 + 0.08;
      const slope = Math.atan2(ridge, half);
      const pl = Math.hypot(ridge, half);
      const NS = 8;
      for (const sz of [-1, 1])
        for (let i = 0; i < NS; i++)
          b.add(box((W + 0.14) / NS, 0.012, pl), i % 2 ? "paint.white" : frame, {
            p: [-(W + 0.14) / 2 + (i + 0.5) * (W + 0.14) / NS, top + 0.02 + ridge / 2, sz * half / 2],
            r: [sz * slope, 0, 0]
          });
      b.add(xcyl(0.025, W + 0.1, 10), frame, { p: [0, top + 0.03 + ridge, 0] });
      for (let i = 0; i < NS * 2; i++) {
        const w = (W + 0.14) / (NS * 2);
        const sc = new Shape();
        sc.moveTo(-w / 2, 0);
        sc.lineTo(w / 2, 0);
        sc.absarc(0, 0, w / 2, 0, -PI, true);
        b.add(ext(sc, 0.01, 0, 1, 5, 30), i % 2 ? "paint.white" : frame, { p: [-(W + 0.14) / 2 + (i + 0.5) * w, top + 0.02, half] });
      }
      const net = M(c.slot("net"), void 0, true);
      const ny0 = base + H + 0.06;
      const ny1 = top - 0.06;
      for (let i = 1; i < 14; i++) b.add(box(8e-3, ny1 - ny0, 8e-3), net, { p: [-W / 2 + i * W / 14, (ny0 + ny1) / 2, D / 2 + 0.01] });
      for (let j = 1; j < 9; j++) b.add(box(W, 8e-3, 8e-3), net, { p: [0, ny0 + (ny1 - ny0) * j / 9, D / 2 + 0.01] });
      const sy = wl + 0.65;
      b.add(rbox(1, 0.6, 0.08, 0.03), "fabric.secondary", { p: [0, sy + 0.36, -D / 2 + 0.06] });
      b.add(rbox(1.1, 0.06, 0.06, 0.01), frame, { p: [0, sy + 0.1, -D / 2 + 0.03] });
      for (const s of [-1, 1]) b.add(rbox(0.06, 0.06, D - 0.04, 0.01), frame, { p: [s * 0.55, sy - 0.06, 0] });
      b.add(rbox(1.16, 0.05, 0.05, 0.01), frame, { p: [0, sy - 0.06, -D / 2 + 0.1] });
      const seat = b.part("seat", { p: [0, sy, -D / 2 + 0.1] });
      seat.add(rbox(1, 0.05, 0.42, 0.012), c.m("plank"), { p: [0, -0.01, 0.23] });
      seat.add(xcyl(0.025, 1.04, 10), "metal.steel", { p: [0, -0.01, 0] });
      seat.mark("seat", [0, 0.015, 0.24]);
      const lz0 = -D / 2 - 0.5;
      const lz1 = -D / 2 - 0.12;
      const ly1 = sy - 0.06;
      for (const s of [-1, 1]) {
        b.add(rod([s * 0.24, 0, lz0], [s * 0.24, ly1, lz1], 0.022, 0.022, 8), "metal.steel");
        b.add(sweep([[s * 0.24, ly1, lz1], [s * 0.24, ly1 + 0.5, lz1 - 0.02], [s * 0.24, ly1 + 0.62, lz1 + 0.12], [s * 0.24, ly1 + 0.45, lz1 + 0.12]], 0.018, { seg: 14, radial: 8, caps: true }), "metal.steel");
      }
      for (let k = 1; k <= 6; k++) {
        const t2 = k / 7;
        b.add(rbox(0.46, 0.025, 0.09, 6e-3), "metal.steel", { p: [0, ly1 * t2, lz0 + (lz1 - lz0) * t2] });
      }
      b.add(rbox(0.52, 0.03, 0.12, 8e-3), "metal.dark", { p: [0, ly1, lz1 + 0.06] });
      b.mark("standOn", [0, ly1 + 0.015, lz1 + 0.06]);
      const tx = W / 2 + 0.55;
      b.add(rbox(0.5, 0.04, 0.5, 0.01), "metal.dark", { p: [tx, 0.02, 0.2] });
      b.add(rbox(0.08, 1.6, 0.08, 0.012), frame, { p: [tx, 0.82, 0.2] });
      b.add(rbox(0.06, 0.06, 0.4, 0.01), frame, { p: [tx, 1.6, 0.36] });
      b.add(rbox(tx - W / 2 - 0.1, 0.04, 0.04, 8e-3), "metal.steel", { p: [(tx + W / 2 + 0.1) / 2, 1.52, 0.2] });
      b.add(rbox(0.12, 0.1, 0.14, 0.012), "metal.dark", { p: [W / 2 + 0.06, 1.5, 0.2] });
      const tg = b.part("target", { p: [tx, 1.6, 0.55] });
      tg.add(rod([0, 0, 0], [0, -0.16, 0], 0.012, 0.012, 6), "metal.steel");
      const tc = [0, -0.38, 0];
      tg.add(zcyl(0.23, 0.03, 32), "paint.primary", { p: tc });
      tg.add(zcyl(0.17, 0.034, 32), c.m("target"), { p: tc });
      tg.add(zcyl(0.11, 0.038, 28), "paint.primary", { p: tc });
      tg.add(zcyl(0.055, 0.042, 24), c.m("target"), { p: tc });
      tg.add(torus(0.23, 0.012, 6, 32), "metal.steel", { p: tc });
      tg.add(rod([0, -0.16, 0], [0, -0.16 - 2e-3, 0], 0.03, 0.03, 8), "metal.steel");
      tg.add(rbox(0.04, 0.08, 0.03, 6e-3), "metal.steel", { p: [0, -0.18, 0] });
      tg.mark("target", [0, -0.38, 0.022]);
      const sp = b.part("splash", { p: [0, wl - 0.01, 0.05] });
      const foam = M(15660794, "gloss");
      sp.add(torus(0.36, 0.05, 6, 28).rotateX(PI / 2).scale(1, 1, 0.35), foam, { p: [0, 0.01, 0] });
      sp.add(cyl(0.34, 0.02, 28), foam, { p: [0, 0, 0] });
      const crown = lathe([[0.2, 0], [0.25, 0], [0.33, 0.2], [0.42, 0.36], [0.38, 0.33], [0.29, 0.18], [0.22, 0.04], [0.2, 0]], 24, 40);
      sp.add(crown, "liquid.water");
      for (let k = 0; k < 10; k++) {
        const a = k / 10 * TAU + 0.2;
        const tipR = 0.48 + k % 3 * 0.05;
        const tipY = 0.5 + k * 7 % 4 * 0.05;
        sp.add(rod([Math.sin(a) * 0.4, 0.33, Math.cos(a) * 0.4], [Math.sin(a) * tipR, tipY, Math.cos(a) * tipR], 0.018, 6e-3, 6), "liquid.water");
        sp.add(sphere(0.022, 8, 6), foam, { p: [Math.sin(a) * tipR, tipY, Math.cos(a) * tipR] });
      }
      sp.add(lathe([[0, 0], [0.12, 0], [0.08, 0.3], [0.05, 0.5], [0.07, 0.56], [0, 0.6]], 12, 40), foam);
    }
  },
  catapult: {
    desc: 'Siege engines: torsion catapult (2.5 m mangonel on cart wheels, rope skein, throwing arm with a bucket, padded stop bar, rear winch and release pin), trebuchet (5 m twin-tower frame, 5.5 m arm with a hanging counterweight box and a leather sling), ballista (giant crossbow on a trestle with torsion arms, bowstring and bolt) and a 30 cm tabletop toy catapult. Part "arm" (ballista: armL / armR) turns with state arm (0 cocked, 1 fired); state loaded shows the stone / bolt (part "load"); state counterweight scales the trebuchet weight box. Anchors bucket (load point, moves with the arm), winch (crank grip), release (trigger pin), aim (+Z = throw direction)',
    category: "game",
    tags: ["catapult", "trebuchet", "ballista", "mangonel", "siege", "castle", "medieval", "launcher", "projectile", "block smash", "toy"],
    variants: ["torsion", "trebuchet", "ballista", "toy"],
    slots: { wood: "wood.mid", iron: "metal.iron", rope: "straw" },
    anchors: ["bucket", "winch", "release", "aim"],
    budget: "large",
    heroScale: 1,
    states: {
      arm: {
        desc: "throwing arm 0 cocked .. 1 fired",
        default: 0,
        range: [0, 1],
        apply: (obj, v, api) => {
          const a = clamp(num(v), 0, 1);
          const kind = api.variant || "torsion";
          const [c0, c1] = SIEGE_ARM[kind] ?? SIEGE_ARM.torsion;
          const th = c0 + (c1 - c0) * a;
          const arm = obj.getObjectByName("arm");
          if (arm) arm.rotation.x = th;
          const cw = obj.getObjectByName("cw");
          if (cw) cw.rotation.x = -th;
          const sl = obj.getObjectByName("sling");
          if (sl) sl.rotation.x = -th - PI / 2 * (1 - a) * (1 - a);
          for (const n of ["armL", "armR"]) {
            const p = obj.getObjectByName(n);
            if (p) p.rotation.y = -p.userData.side * th;
          }
          vis(obj, "stringCocked", a < 0.5);
          vis(obj, "stringFired", a >= 0.5);
          vis(obj, "rope", a < 0.05);
          const load = obj.getObjectByName("load");
          if (load) load.visible = !!obj.userData.loadedFlag && (kind !== "ballista" || a < 0.5);
        }
      },
      loaded: {
        desc: "a stone (ballista: a bolt) sits in the bucket / sling",
        default: true,
        apply: (obj, v) => {
          obj.userData.loadedFlag = !!v;
          const load = obj.getObjectByName("load");
          const a = num(obj.userData.states?.arm ?? 0);
          if (load) load.visible = !!v && (obj.userData.variant !== "ballista" || a < 0.5);
        }
      },
      counterweight: {
        desc: "trebuchet weight setting 0..1 (box fill / height)",
        default: 0.6,
        range: [0, 1],
        apply: (obj, v) => {
          const bx = obj.getObjectByName("cwBox");
          if (bx) bx.scale.set(1, 0.55 + 0.75 * clamp(num(v), 0, 1), 1);
        }
      }
    },
    gallery: {
      fired: { state: { arm: 1, loaded: false } },
      trebuchet: { variant: "trebuchet" },
      trebuchetFired: { variant: "trebuchet", state: { arm: 1, loaded: false, counterweight: 1 } },
      ballista: { variant: "ballista" },
      toy: { variant: "toy" }
    },
    build(c) {
      const v = c.variant;
      if (v === "trebuchet") trebuchetInto(c.b, c);
      else if (v === "ballista") ballistaInto(c.b, c);
      else if (v === "toy") torsionInto(c.b.at({ s: 0.12 }), c, true);
      else torsionInto(c.b, c, false);
    }
  },
  trampoline: {
    desc: 'Trampolines: 4 m round backyard trampoline (black jump mat, 72 springs under a padded cover ring on a steel frame with W legs, 8 foam-sleeved poles and a net enclosure with a zip door at +Z), a rectangular park trampoline bed (4 x 2.2 m, padded deck, foam pit with cubes beside it at +X) or a 1 m fitness rebounder with a handle bar. State bounce 0..1 dips the mat (part "mat") and stretches the springs (part "springs"). Anchors standOn (mat centre, follows the dip), door (net opening; park: pit), handle (rebounder bar)',
    category: "sports",
    tags: ["trampoline", "jump", "bounce", "backyard", "garden", "trampoline park", "foam pit", "rebounder", "fitness", "springs", "net"],
    variants: ["backyard", "park", "rebounder"],
    slots: { mat: "rubber.black", pad: "fabric.secondary", frame: "metal.steel", net: "fabric.dark" },
    anchors: ["standOn", "mat", "springs"],
    budget: "large",
    heroScale: 1,
    states: {
      bounce: {
        desc: "mat dip 0 (rest) .. 1 (deepest, springs stretched)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => trampDeform(obj, clamp(num(v), 0, 1))
      }
    },
    gallery: { bounce: { state: { bounce: 1 } }, park: { variant: "park", state: { bounce: 0.6 } }, rebounder: { variant: "rebounder" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const frame = c.m("frame");
      const matL = c.m("mat");
      const pad = c.m("pad");
      if (v === "park") {
        const hx = 2;
        const hz = 1.1;
        const gap = 0.22;
        const y2 = 0.6;
        const deck = 0.7;
        b.add(rbox(2 * (hx + gap + deck) + 2.6, y2 - 0.06, 2 * (hz + gap + deck), 0.03), "paint.dark", { p: [1.3, (y2 - 0.06) / 2, 0] });
        for (const s of [-1, 1]) {
          b.add(rbox(2 * (hx + gap + deck), 0.12, deck, 0.05), pad, { p: [0, y2, s * (hz + gap + deck / 2)] });
          b.add(rbox(deck, 0.12, 2 * (hz + gap), 0.05), pad, { p: [s * (hx + gap + deck / 2), y2, 0] });
        }
        b.add(rbox(2 * (hx + gap), 0.04, 2 * (hz + gap), 0.01), "metal.dark", { p: [0, y2 - 0.08, 0] });
        const mat2 = b.part("mat", { p: [0, y2 - 0.02, 0] });
        Object.assign(mat2.p.g.userData, { shape: "rect", hx, hz, gap, dip: 0.32 });
        const mg = rboxN(2 * hx, 8e-3, 2 * hz, 3e-3, 24, 1, 14);
        mat2.add(mg, matL);
        const spr2 = b.part("springs", { p: [0, y2 - 0.02, 0] });
        Object.assign(spr2.p.g.userData, { shape: "rect", hx, hz, gap, dip: 0.32 });
        for (let i = 0; i <= 26; i++) {
          const x = -hx + i / 26 * 2 * hx;
          for (const s of [-1, 1]) spr2.add(rod([x, 0, s * (hz - 0.02)], [x, 0, s * (hz + gap + 0.02)], 8e-3, 8e-3, 5), frame);
        }
        for (let i = 0; i <= 14; i++) {
          const z = -hz + i / 14 * 2 * hz;
          for (const s of [-1, 1]) spr2.add(rod([s * (hx - 0.02), 0, z], [s * (hx + gap + 0.02), 0, z], 8e-3, 8e-3, 5), frame);
        }
        const px = hx + gap + deck + 1.3;
        b.add(rbox(2.4, 0.06, 2 * (hz + gap) + 0.2, 0.02), "fabric.dark", { p: [px, y2 - 0.1, 0] });
        b.add(rbox(0.3, 0.16, 2 * (hz + gap + deck), 0.05), pad, { p: [px + 1.3, y2 + 0.02, 0] });
        for (const s of [-1, 1]) b.add(rbox(2.6, 0.16, 0.3, 0.05), pad, { p: [px, y2 + 0.02, s * (hz + gap + deck - 0.15)] });
        const rnd = c.rnd;
        const cols = ["plastic.primary", "plastic.secondary", "plastic.accent", "plastic.white"];
        for (let i = 0; i < 90; i++) {
          const x = px - 1.05 + i % 9 * 0.26 + (rnd() - 0.5) * 0.06;
          const z = -hz - 0.05 + Math.floor(i / 9) * 0.27 + (rnd() - 0.5) * 0.06;
          b.add(rbox(0.24, 0.24, 0.24, 0.05), cols[i % 4], { p: [x, y2 - 0 + rnd() * 0.04, z], r: [rnd() * 0.5, rnd() * 1.5, rnd() * 0.5] });
        }
        b.mark("standOn", [0, y2 - 0.016, 0]);
        b.mark("door", [px, y2 + 0.1, 0]);
        return;
      }
      const reb = v === "rebounder";
      const Rf = reb ? 0.5 : 2;
      const Rm = reb ? 0.36 : 1.75;
      const y = reb ? 0.24 : 0.9;
      const tube = reb ? 0.016 : 0.024;
      b.add(torus(Rf, tube, 8, reb ? 40 : 72).rotateX(PI / 2), frame, { p: [0, y, 0] });
      const matPts = [[0, -3e-3]];
      for (let i = 1; i <= 10; i++) matPts.push([Rm * i / 10, -3e-3]);
      matPts.push([Rm, 3e-3]);
      for (let i = 9; i >= 1; i--) matPts.push([Rm * i / 10, 3e-3]);
      matPts.push([0, 3e-3]);
      const mat = b.part("mat", { p: [0, y - 0.02, 0] });
      Object.assign(mat.p.g.userData, { shape: "round", hx: Rm, gap: Rf - Rm, dip: reb ? 0.06 : 0.32 });
      mat.add(lathe(matPts, reb ? 32 : 48, 70), matL);
      const spr = b.part("springs", { p: [0, y - 0.02, 0] });
      Object.assign(spr.p.g.userData, { shape: "round", hx: Rm, gap: Rf - Rm, dip: reb ? 0.06 : 0.32 });
      const ns = reb ? 32 : 72;
      for (let i = 0; i < ns; i++) {
        const a = i / ns * TAU;
        const p0 = [Math.sin(a) * (Rm - 0.02), 0, Math.cos(a) * (Rm - 0.02)];
        const p1 = [Math.sin(a) * (Rf - tube * 0.5), 0.02, Math.cos(a) * (Rf - tube * 0.5)];
        spr.add(rod(p0, p1, reb ? 4e-3 : 8e-3, reb ? 4e-3 : 8e-3, 5), frame);
      }
      b.add(lathe([[Rm - 0.03, 0], [Rf + 0.06, 0], [Rf + 0.08, 0.025], [Rf + 0.06, 0.05], [Rm - 0.03, 0.05], [Rm - 0.05, 0.025], [Rm - 0.03, 0]], reb ? 40 : 72, 40), pad, { p: [0, y + 4e-3, 0] });
      b.mark("standOn", [0, y - 0.016, 0]);
      if (reb) {
        for (let k = 0; k < 6; k++) {
          const a = k / 6 * TAU + PI / 6;
          const top = [Math.sin(a) * Rf, y - 0.01, Math.cos(a) * Rf];
          const bot = [Math.sin(a) * (Rf + 0.05), 0.02, Math.cos(a) * (Rf + 0.05)];
          b.add(rod(bot, top, 0.016, 0.018, 10), frame);
          b.add(sphere(0.026, 10, 6).scale(1, 0.7, 1), "rubber.black", { p: [bot[0], 0.018, bot[2]] });
        }
        const hz = -Rf - 0.04;
        for (const s of [-1, 1]) b.add(rod([s * 0.2, y - 0.01, -Rf + 0.02], [s * 0.2, 1.15, hz - 0.12], 0.016, 0.016, 10), frame);
        b.add(xcyl(0.02, 0.62, 12), "rubber.grip", { p: [0, 1.16, hz - 0.12] });
        b.add(xcyl(0.016, 0.42, 10), frame, { p: [0, 1.15, hz - 0.12] });
        b.mark("handle", [0.25, 1.16, hz - 0.12], gripRot([1, 0, 0], [0, 0, 1]));
        b.mark("door", [0, y, Rf]);
        return;
      }
      for (let k = 0; k < 6; k++) {
        const a = k / 6 * TAU;
        const pts = [-0.14, -0.14, 0.14, 0.14].map((da, i) => {
          const aa = a + da;
          const yy = i === 0 || i === 3 ? y : 0.03;
          const rr = Rf + (i === 0 || i === 3 ? 0 : 0.12);
          return [Math.sin(aa) * rr, yy, Math.cos(aa) * rr];
        });
        b.add(sweep(pts, tube, { curve: "linear", seg: 3 * 6, radial: 8, caps: true }), frame);
      }
      const nTop = y + 1.8;
      const net = M(c.slot("net"), void 0, true);
      for (let k = 0; k < 8; k++) {
        const a = (k + 0.5) / 8 * TAU;
        const at = (r, yy) => [Math.sin(a) * r, yy, Math.cos(a) * r];
        b.add(rod(at(Rf + 0.02, y - 0.25), at(Rf + 0.06, y + 0.05), 0.02, 0.02, 8), frame);
        b.add(sweep([at(Rf + 0.06, y + 0.05), at(Rf + 0.1, y + 1), at(Rf + 0.02, nTop)], 0.03, { seg: 10, radial: 8, caps: "round" }), pad);
      }
      b.add(torus(Rf + 0.02, 0.012, 6, 72).rotateX(PI / 2), net, { p: [0, nTop - 0.02, 0] });
      const NV = 96;
      for (let i = 0; i < NV; i++) {
        const a = i / NV * TAU;
        if (Math.abs((a + PI) % TAU - PI) < 0.025) continue;
        b.add(box(6e-3, nTop - y - 0.08, 6e-3), net, { p: [Math.sin(a) * (Rf + 0.03), (nTop + y + 0.04) / 2 - 0.02, Math.cos(a) * (Rf + 0.03)], r: [0, a, 0] });
      }
      for (let j = 1; j < 14; j++) b.add(torus(Rf + 0.03, 4e-3, 3, 72).rotateX(PI / 2), net, { p: [0, y + 0.06 + j * (nTop - y - 0.08) / 14, 0] });
      for (const s of [-1, 1]) b.add(rod([s * 0.06, y + 0.06, Rf + 0.035], [s * 0.06, y + 1.3, Rf + 0.035], 8e-3, 8e-3, 6), "plastic.dark");
      b.mark("door", [0, y + 0.05, Rf + 0.04]);
    }
  }
};
const CLAY_IN = [[0, 0.0226], [0.02, 0.0212], [0.036, 0.0172], [0.0465, 92e-4], [0.0512, 18e-4], [0.0528, 0]];
const CLAY_OUT = [
  [0.0555, 9e-4],
  [0.0556, 42e-4],
  [0.0528, 96e-4],
  [0.0478, 0.0164],
  [0.0458, 0.0186],
  [0.0446, 0.0216],
  [0.0405, 0.0224],
  [0.0372, 0.0229],
  [0.0356, 0.0239],
  [0.0318, 0.0243],
  [0.0302, 0.0253],
  [0.0262, 0.0257],
  [0.0246, 0.0266],
  [0, 0.0269]
];
const CLAY_PROF = [...CLAY_IN, ...CLAY_OUT];
function clayDisc(b, look, seg = 36) {
  b.add(lathe(CLAY_PROF, seg, 25), look);
}
function clayBand(r0, r1) {
  const cut = (pts) => {
    const out2 = [];
    for (let i = 0; i < pts.length; i++) {
      const [r, y] = pts[i];
      if (r >= r0 - 1e-9 && r <= r1 + 1e-9) out2.push([r, y]);
      const n = pts[i + 1];
      if (!n) continue;
      for (const edge of [r0, r1]) {
        if (edge <= 0) continue;
        if ((r - edge) * (n[0] - edge) < 0) {
          const t = (edge - r) / (n[0] - r);
          out2.push([edge, y + (n[1] - y) * t]);
        }
      }
    }
    return out2;
  };
  const inn = cut(CLAY_IN);
  const out = cut(CLAY_OUT);
  return [...inn, ...out];
}
const TRAP_SPRING_L = 0.3;
const TRAP_CRANK = [Math.sin(2.99) * 0.09, -0.18, Math.cos(2.99) * 0.09];
function trapMachine(b, c, armed = true) {
  const frame = c.m("frame");
  const dark = "metal.dark";
  for (const s of [-1, 1]) b.add(rbox(0.05, 0.05, 0.75, 8e-3), frame, { p: [s * 0.25, 0.025, 0] });
  for (const z of [-0.33, 0.33]) b.add(rbox(0.55, 0.05, 0.05, 8e-3), frame, { p: [0, 0.025, z] });
  b.add(rbox(0.05, 0.05, 0.44, 8e-3), frame, { p: [0, 0.025, -0.575] });
  b.add(rbox(0.3, 0.05, 0.05, 8e-3), frame, { p: [0, 0.025, -0.77] });
  b.add(rbox(0.55, 0.012, 0.71, 3e-3), dark, { p: [0, 0.056, 0] });
  for (const x of [-0.25, 0.25]) for (const z of [-0.33, 0.33]) b.add(cyl(0.012, 8e-3, 6), "metal.steel", { p: [x, 0.062, z] });
  b.add(cyl(0.085, 0.016, 18), frame, { p: [0, 0.062, 0] });
  b.add(cyl(0.04, 0.34, 14), frame, { p: [0, 0.07, 0] });
  b.add(cyl(0.11, 0.08, 24), dark, { p: [0, 0.4, 0] });
  b.add(cyl(0.05, 0.05, 14), "metal.chrome", { p: [0, 0.48, 0] });
  b.add(rbox(0.04, 0.32, 0.04, 6e-3), frame, { p: [0, 0.21, -0.33] });
  b.add(rbox(0.06, 0.03, 0.06, 6e-3), frame, { p: [0, 0.37, -0.33] });
  b.add(torus(0.014, 4e-3, 6, 12), "metal.steel", { p: [0, 0.33, -0.305] });
  b.add(cyl(0.022, 0.37, 10), frame, { p: [0, 0.05, -0.68] });
  b.add(rbox(0.34, 0.03, 0.28, 0.01), dark, { p: [0, 0.43, -0.68] });
  b.add(rbox(0.32, 0.04, 0.26, 0.016), "rubber.black", { p: [0, 0.463, -0.68] });
  b.add(cyl(0.012, 0.09, 8).rotateZ(PI / 2), "metal.steel", { p: [0.07, 0.07, -0.47] });
  b.add(rbox(0.11, 0.014, 0.17, 4e-3), "rubber.black", { p: [0.13, 0.085, -0.42], r: [0.18, 0, 0] });
  b.add(rod([0.16, 0.09, -0.36], [0.06, 0.4, -0.07], 6e-3, 6e-3, 8), "metal.steel");
  b.add(rbox(0.05, 0.04, 0.05, 6e-3), dark, { p: [0.06, 0.41, -0.085] });
  b.add(rod([0.09, 0.42, -0.06], [0.09, 0.58, -0.28], 0.012, 0.012, 8), dark);
  b.add(sphere(0.025, 12, 8), "rubber.black", { p: [0.09, 0.59, -0.29] });
  b.mark("winch", [0.09, 0.59, -0.29], GRIP);
  const rot = armed ? 2.5 : 0.15;
  const arm = b.part("arm", { p: [0, 0.51, 0] });
  arm.add(rbox(0.05, 0.016, 0.62, 5e-3), "metal.steel", { p: [0, 0, 0.3] });
  arm.add(rbox(0.012, 0.03, 0.5, 3e-3), "rubber.black", { p: [0.03, 0.012, 0.3] });
  arm.add(cyl(0.068, 6e-3, 24), "metal.steel", { p: [-0.04, 6e-3, 0.5] });
  arm.add(torus(0.064, 5e-3, 6, 16, PI * 0.9).rotateX(PI / 2).rotateY(PI * 0.55), "metal.steel", { p: [-0.04, 0.015, 0.5] });
  arm.add(rbox(0.05, 0.012, 0.016, 3e-3), "metal.dark", { p: [-0.04, 0.018, 0.565] });
  arm.add(cyl(0.05, 0.03, 16), dark, { p: [0, -0.195, 0] });
  arm.add(rod([0, -0.18, 0], [TRAP_CRANK[0], TRAP_CRANK[1], TRAP_CRANK[2]], 0.012, 0.012, 8), dark);
  arm.add(cyl(8e-3, 0.04, 8), "metal.steel", { p: [TRAP_CRANK[0], -0.2, TRAP_CRANK[2]] });
  arm.mark("crankPin", TRAP_CRANK);
  const disc = arm.part("disc", { p: [-0.04, 0.012, 0.5] });
  clayDisc(disc, c.m("disc"), 18);
  const anchor = [0, 0.33, -0.3];
  const tip = new Vector3(...TRAP_CRANK).applyAxisAngle(new Vector3(0, 1, 0), rot).add(new Vector3(0, 0.51, 0));
  const d = tip.clone().sub(new Vector3(...anchor));
  const spring = b.part("spring", { p: anchor, r: aim([d.x, d.y, d.z]), s: [1, 1, d.length() / TRAP_SPRING_L] });
  const coil = helix(0.024, TRAP_SPRING_L - 0.04, 14).map(([x, y, z]) => [x, z, y + 0.02]);
  spring.add(sweep(coil, 42e-4, { seg: 126, radial: 5, caps: true }), "metal.steel");
  for (const z of [0.01, TRAP_SPRING_L - 0.01]) spring.add(torus(0.012, 38e-4, 5, 10).rotateY(PI / 2), "metal.steel", { p: [0, 0, z] });
  b.mark("launch", [0, 0.56, 0.62], aim([0, 0.26, 0.97]));
}
const GLOVES = {
  fielding: { pw: 0.13, ph: 0.1, t: 0.05, fl: [0.15, 0.165, 0.155, 0.135], fr: 0.017, tl: 0.12, cuff: 0.05, mitt: true },
  catcher: { pw: 0.2, ph: 0.15, t: 0.07, fl: [0.06, 0.07, 0.065, 0.055], fr: 0.024, tl: 0.09, cuff: 0.05, mitt: true },
  goalkeeper: { pw: 0.11, ph: 0.1, t: 0.035, fl: [0.085, 0.095, 0.09, 0.075], fr: 0.013, tl: 0.075, cuff: 0.08 },
  batting: { pw: 0.09, ph: 0.09, t: 0.026, fl: [0.075, 0.085, 0.08, 0.064], fr: 95e-4, tl: 0.064, cuff: 0.04 },
  cycling: { pw: 0.09, ph: 0.09, t: 0.028, fl: [0.026, 0.03, 0.028, 0.024], fr: 0.0105, tl: 0.026, cuff: 0.022, open: true },
  ski: { pw: 0.11, ph: 0.1, t: 0.048, fl: [0.08, 0.088, 0.084, 0.07], fr: 0.016, tl: 0.07, cuff: 0.13, cuffFlare: 1.35 }
};
function gloveInto(b, c, kind, side, suffix = "") {
  const g = GLOVES[kind];
  const body = c.m("body", kind === "goalkeeper" ? "plastic.primary" : kind === "batting" ? "paint.white" : kind === "cycling" ? "fabric.dark" : kind === "ski" ? "fabric.primary" : void 0);
  const palmL = c.m("palm", kind === "goalkeeper" ? "plastic.white" : kind === "batting" ? "leather" : kind === "cycling" ? "leather" : kind === "ski" ? "rubber.black" : void 0);
  const trim = c.m("trim", kind === "batting" ? "paint.primary" : kind === "ski" ? "rubber.black" : kind === "goalkeeper" ? "rubber.black" : void 0);
  const cuffTop = g.cuff;
  const py = cuffTop + g.ph / 2;
  const flare = g.cuffFlare ?? 1;
  b.add(sweep([[0, 0, 0], [0, cuffTop + 0.01, 0]], (t) => [g.pw * 0.46 * (flare + (1 - flare) * t), g.t * 0.5 * (flare + (1 - flare) * t)], { seg: 4, radial: 16, up: [1, 0, 0], caps: true }), kind === "fielding" || kind === "catcher" ? body : trim);
  b.add(torus(1, 6e-3, 6, 20).rotateX(PI / 2).scale(g.pw * 0.47 * flare, 1, g.t * 0.52 * flare), "rubber.black", { p: [0, 4e-3, 0] });
  if (kind === "catcher") {
    b.add(ellipsoid(g.pw / 2, g.ph * 0.62, g.t / 2, 22, 14), body, { p: [0, py + 0.02, 0] });
    b.add(torus(1, 0.022, 10, 32).scale(g.pw * 0.46, g.ph * 0.56, 1), body, { p: [0, py + 0.02, g.t * 0.32] });
    b.add(ellipsoid(g.pw * 0.3, g.ph * 0.34, 0.012, 16, 8), palmL, { p: [0, py + 0.03, g.t * 0.42] });
  } else {
    b.add(rbox(g.pw, g.ph + 0.01, g.t, g.t * 0.45), body, { p: [0, py, 0] });
    b.add(ellipsoid(g.pw * 0.42, g.ph * 0.46, 6e-3, 18, 8), palmL, { p: [0, py + g.ph * 0.04, g.t / 2 - 2e-3] });
  }
  b.mark(`hand${suffix}`, [0, 0.02, 0], gripRot([0, 1, 0], [0, 0, 1]));
  const yK = cuffTop + g.ph + (kind === "catcher" ? 0.02 : 0);
  const fingers = b.part(`fingers${suffix}`, { p: [0, yK - g.fr, 0] });
  const n = 4;
  const span = g.mitt ? g.pw * 0.9 : g.pw * 0.86;
  for (let i = 0; i < n; i++) {
    const x = -side * (span / 2 - span * ((i + 0.5) / n));
    const L = g.fl[i];
    const r = g.mitt ? g.fr * 1.25 : g.fr;
    const tipR = g.open ? r * 0.95 : r * 0.82;
    fingers.add(sweep([[x, 0, 0], [x * 1.04, L * 0.55, 4e-3], [x * 1.08, L, g.mitt ? 0 : 8e-3]], (t) => (r + (tipR - r) * t) * (g.mitt ? 1 : 1), { seg: 10, radial: 10, caps: [true, g.open ? true : "round"], up: [1, 0, 0] }), body);
    if (g.open) fingers.add(torus(r * 0.98, 16e-4, 4, 14).rotateX(PI / 2), trim, { p: [x * 1.08, L, 8e-3] });
    if (kind === "goalkeeper") fingers.add(sweep([[x, 5e-3, 0], [x * 1.04, L * 0.55, 4e-3], [x * 1.08, L * 0.95, 8e-3]], () => [r * 0.8, r * 0.6], { seg: 8, radial: 8, caps: "round", up: [1, 0, 0] }), palmL, { p: [0, 0, r * 0.45] });
  }
  if (g.mitt) {
    const lace = c.m("lace");
    for (let i = 0; i < n; i++) {
      const x = -side * (span / 2 - span * ((i + 0.5) / n));
      fingers.add(torus(g.fr * 1.25, 25e-4, 4, 12, PI).rotateY(PI / 2), lace, { p: [x * 1.08, g.fl[i] * 0.98, 0] });
      fingers.add(sweep([[x * 1.08, g.fl[i] * 0.6, -g.fr * 1.2], [x * 1.08, g.fl[i] * 0.98, -g.fr * 1.25 - 2e-3], [x * 1.08, g.fl[i] + g.fr * 1.1, 0]], 25e-4, { seg: 6, radial: 4 }), lace);
    }
    b.add(torus(1, 28e-4, 4, 32).rotateX(PI / 2).scale(g.pw * 0.5, 1, g.t * 0.52), lace, { p: [0, cuffTop + 5e-3, 0] });
  }
  const thumb = b.part(`thumb${suffix}`, { p: [side * g.pw * 0.42, cuffTop + g.ph * 0.3, 0] });
  thumb.p.g.userData.side = side;
  const tr = g.mitt ? g.fr * 1.4 : g.fr * 1.08;
  const tipT = [side * g.tl * 0.55, g.tl * 0.85, g.mitt ? 0 : 0.01];
  thumb.add(sweep([[0, 0, 0], [side * g.tl * 0.35, g.tl * 0.4, 4e-3], tipT], (t) => tr * (1 - 0.18 * t), { seg: 10, radial: 10, caps: [true, g.open ? true : "round"], up: [0, 0, 1] }), body);
  if (g.mitt) {
    const lace = c.m("lace");
    const ix = -side * (span / 2 - span * (3.5 / n));
    const topI = [ix * 1.06 - side * 0 - side * g.pw * 0.42, yK + g.fl[3] * 0.7 - (cuffTop + g.ph * 0.3), 0];
    for (let k = 0; k < 4; k++) {
      const t = (k + 0.5) / 4;
      const pa = [tipT[0] * (0.4 + 0.6 * t), tipT[1] * (0.4 + 0.6 * t), 0];
      const pb = [topI[0] * (0.5 + 0.5 * t), topI[1] * (0.3 + 0.7 * t), 0];
      thumb.add(sweep([pa, [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2, 6e-3], pb], () => [6e-3, 35e-4], { seg: 6, radial: 6, up: [0, 0, 1] }), body);
    }
    thumb.add(sweep([[tipT[0] * 0.5, tipT[1] * 0.5, 0], [(tipT[0] + topI[0]) / 2, (tipT[1] + topI[1]) / 2 + 0.01, 0], topI], 3e-3, { seg: 8, radial: 4 }), lace);
  }
  if (kind === "batting" || kind === "cycling" || kind === "goalkeeper" || kind === "ski") {
    const sy = cuffTop * (kind === "ski" ? 0.35 : 0.6);
    b.add(torus(1, 6e-3, 6, 24).rotateX(PI / 2).scale(g.pw * 0.49 * (kind === "ski" ? 1.2 : 1), 2.2, g.t * 0.56 * (kind === "ski" ? 1.2 : 1)), trim, { p: [0, sy, 0] });
    b.add(rbox(0.03, 0.022, 6e-3, 3e-3), trim, { p: [-side * g.pw * 0.3, sy, -g.t * 0.56 * (kind === "ski" ? 1.2 : 1)] });
  }
  if (kind === "cycling") for (let i = 0; i < 3; i++) b.add(rbox(g.pw * 0.25, g.ph * 0.18, 8e-3, 3e-3), palmL, { p: [(i - 1) * g.pw * 0.28, py - g.ph * 0.2, g.t / 2 + 2e-3] });
  b.mark(`pocket${suffix}`, [0, yK - (g.mitt ? 0 : g.ph * 0.4), g.t / 2 + (g.mitt ? 0.03 : 0.01)]);
}
const BOARDS = {
  shortboard: { L: 2.1, W: 0.5, T: 0.062, wp: 0.42, tailW: 0.55, noseExp: 0.75, nr: 0.11, tr: 0.04 },
  longboard: { L: 2.74, W: 0.57, T: 0.075, wp: 0.5, tailW: 0.6, noseExp: 0.42, nr: 0.08, tr: 0.03 },
  rescue: { L: 3, W: 0.56, T: 0.13, wp: 0.45, tailW: 0.5, noseExp: 0.55, nr: 0.1, tr: 0.02 },
  sup: { L: 3.2, W: 0.8, T: 0.12, wp: 0.48, tailW: 0.6, noseExp: 0.45, nr: 0.08, tr: 0.02 },
  bodyboard: { L: 1.05, W: 0.53, T: 0.058, wp: 0.42, tailW: 0.82, noseExp: 0.35, nr: 0.02, tr: 0, blunt: true }
};
function boardFns(s) {
  const half = (t) => {
    if (s.blunt) return s.W / 2 * (0.74 + 0.26 * Math.sin(PI * Math.pow(t, 1.3))) * Math.sqrt(Math.min(1, t / 0.035, (1 - t) / 0.03));
    let f = t <= s.wp ? s.tailW + (1 - s.tailW) * Math.pow(Math.sin(t / s.wp * PI / 2), 0.8) : Math.pow(Math.max(0, Math.cos((t - s.wp) / (1 - s.wp) * PI / 2)), s.noseExp);
    f *= Math.sqrt(Math.min(1, t / 0.012));
    return s.W / 2 * f;
  };
  const thick = (t) => s.T * (0.32 + 0.68 * Math.pow(Math.sin(PI * clamp(t * 0.95 + 0.02, 0, 1)), 0.6)) * Math.sqrt(Math.min(1, t / 0.012, (1 - t) / 0.01));
  const rocker = (t) => s.nr * Math.pow(Math.max(0, (t - 0.55) / 0.45), 2) + s.tr * Math.pow(Math.max(0, (0.35 - t) / 0.35), 2);
  const deckY = (t) => rocker(t) + thick(t);
  return { half, thick, rocker, deckY };
}
const fieldGames = {
  clayTrap: {
    desc: "Skeet / trap shooting set: spring trap machine (base frame, rotating head, main spring, throwing arm that swings round and launches a clay; state trap armed / fired), low concrete trap house with a throwing slot (machine inside), orange clay pigeon disc (11 cm; state shattered breaks it into shards) and a shooting station (rubber mat, numbered post with a shell tray and gun rest). Anchors launch (disc spawn point, +Z = throw direction), station (where the shooter stands), winch (cocking handle)",
    category: "sports",
    tags: ["skeet", "trap", "clay pigeon", "clay", "shooting", "range", "target", "launcher", "flying target", "shotgun"],
    variants: ["machine", "house", "disc", "station"],
    slots: { disc: "food.orange", frame: "paint.secondary", concrete: "stone.light", mat: "rubber.black" },
    anchors: ["launch", "station"],
    budget: "medium",
    heroScale: 1.2,
    states: {
      trap: {
        desc: "machine: 'armed' (arm cocked back with a clay on it) or 'fired' (arm swung through, clay gone)",
        default: "armed",
        values: ["armed", "fired"],
        apply: (obj, v) => {
          const fired = v === "fired";
          const arm = obj.getObjectByName("arm");
          if (arm) arm.rotation.y = fired ? 0.15 : 2.5;
          vis(obj, "disc", !fired);
          const spring = obj.getObjectByName("spring");
          const pin = obj.getObjectByName("crankPin");
          if (spring?.parent && pin) {
            pin.updateWorldMatrix(true, false);
            spring.parent.updateWorldMatrix(true, false);
            const d = spring.parent.worldToLocal(pin.getWorldPosition(new Vector3())).sub(spring.position);
            const s0 = spring.userData.s0 ?? spring.scale.x;
            spring.userData.s0 = s0;
            spring.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), d.clone().normalize());
            spring.scale.set(s0, s0, d.length() / TRAP_SPRING_L);
          }
        }
      },
      shattered: {
        desc: "disc: broken into shards on the ground",
        default: false,
        apply: (obj, v) => {
          const shards = obj.getObjectByName("shards");
          const clay = obj.getObjectByName("clay");
          if (!shards || !clay) return;
          clay.visible = !v;
          clay.scale.setScalar(v ? 1e-4 : 1);
          shards.visible = !!v;
          shards.scale.setScalar(v ? 1 : 1e-4);
        }
      }
    },
    gallery: { fired: { state: { trap: "fired" } }, house: { variant: "house" }, disc: { variant: "disc" }, shattered: { variant: "disc", state: { shattered: true } }, station: { variant: "station" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      if (v === "disc") {
        clayDisc(b.part("clay"), c.m("disc"));
        const sh = b.part("shards", { s: 1e-4 });
        sh.p.g.visible = false;
        const shardLook = M(c.slot("disc"), void 0, true);
        const rnd = rng(7);
        const pieces = [
          [0, 0.034, 0.3, 2.2],
          [0.03, 0.056, 2.5, 1.5],
          [0.03, 0.056, 4.1, 1.1],
          [0.034, 0.056, 5.3, 0.9],
          [0, 0.036, 2.6, 1.6],
          [0.036, 0.056, 0, 0.7]
        ];
        pieces.forEach(([r0, r1, a0, al], k) => {
          const n = Math.max(3, Math.round(al * 6));
          const g = lathe(clayBand(r0, r1), n, 25, a0, al).toNonIndexed();
          const pos = g.getAttribute("position");
          for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i);
            const z = pos.getZ(i);
            const r = Math.hypot(x, z);
            if (r < 1e-6) continue;
            let a = Math.atan2(x, z);
            const rel = ((a - a0) % TAU + TAU) % TAU;
            const edge = rel < 0.02 ? 1 : Math.abs(rel - al) < 0.02 ? -1 : 0;
            if (!edge) continue;
            a += edge * (0.09 * Math.sin(r * 410 + k * 2.3) + 0.05 * Math.sin(r * 1270 + k));
            pos.setXYZ(i, Math.sin(a) * r, pos.getY(i), Math.cos(a) * r);
          }
          g.computeVertexNormals();
          const flip = k % 3 === 1;
          const mid = a0 + al / 2;
          const rc = (r0 + r1) / 2;
          g.translate(-Math.sin(mid) * rc, 0, -Math.cos(mid) * rc);
          if (flip) g.rotateZ(PI);
          g.rotateX((rnd() - 0.5) * 0.3).rotateZ((rnd() - 0.5) * 0.3).rotateY(rnd() * TAU);
          g.computeBoundingBox();
          const off = 0.035 + rnd() * 0.035;
          const dir = mid + (rnd() - 0.5) * 0.6;
          g.translate(Math.sin(dir) * off, -g.boundingBox.min.y, Math.cos(dir) * off);
          sh.add(g, shardLook);
        });
        for (let k = 0; k < 9; k++) {
          const a = rnd() * TAU;
          const r = 0.02 + rnd() * 0.07;
          const sz = 3e-3 + rnd() * 4e-3;
          sh.add(blob([sz, sz * 0.45, sz * 0.8], { seed: k + 3, amp: 0.35, detail: 1 }), c.m("disc"), { p: [Math.sin(a) * r, sz * 0.4, Math.cos(a) * r], r: [0, rnd() * TAU, 0] });
        }
        b.mark("launch", [0, 0.013, 0], aim([0, 0.26, 0.97]));
        b.mark("station", [0, 0, -15]);
        b.mark("grip", [0, 0.013, 0], GRIP);
        return;
      }
      if (v === "station") {
        const con = c.m("concrete");
        const mat = c.m("mat");
        b.add(rbox(1.3, 0.06, 1.3, 0.015), con, { p: [0, 0.03, 0] });
        b.add(rbox(0.9, 0.016, 0.9, 6e-3), mat, { p: [0, 0.066, 0] });
        for (let i = 0; i < 9; i++) b.add(box(0.84, 4e-3, 0.022), mat, { p: [0, 0.075, -0.4 + i * 0.1] });
        strokeText(b.at({ p: [0, 0.0605, 0.54], r: [-PI / 2, 0, 0] }), "1", 0.13, "paint.white", 2e-3, 0.02);
        const nx = -0.56;
        const nz = 0.56;
        b.add(rbox(0.09, 0.82, 0.09, 0.01), "wood.mid", { p: [nx, 0.06 + 0.41, nz] });
        b.add(rbox(0.26, 0.26, 0.024, 6e-3), "paint.white", { p: [nx, 0.98, nz] });
        b.add(rbox(0.28, 0.02, 0.03, 4e-3), "wood.mid", { p: [nx, 0.85, nz] });
        for (const s2 of [1, -1]) strokeText(b.at({ p: [nx, 0.98, nz + s2 * 0.0125], r: [0, s2 > 0 ? 0 : PI, 0] }), "1", 0.17, "ink", 2e-3, 0.026);
        const gx = 0.53;
        b.add(rbox(0.16, 0.03, 0.5, 8e-3), "wood.mid", { p: [gx, 0.075, 0] });
        for (const z of [-0.18, 0.18]) b.add(rbox(0.06, 0.98, 0.06, 8e-3), "wood.mid", { p: [gx, 0.09 + 0.49, z] });
        b.add(rbox(0.1, 0.05, 0.46, 0.01), "wood.mid", { p: [gx, 1.08, 0] });
        b.add(rbox(0.11, 0.04, 0.44, 0.015), "rubber.black", { p: [gx, 1.12, 0] });
        for (const z of [-0.2, -0.067, 0.067, 0.2]) b.add(rbox(0.05, 0.08, 0.025, 8e-3), "rubber.black", { p: [gx, 1.16, z] });
        b.add(rbox(0.12, 0.06, 0.38, 8e-3), "rubber.black", { p: [gx, 0.12, 0] });
        b.add(rbox(0.22, 0.02, 0.36, 5e-3), "wood.mid", { p: [gx - 0.05, 0.82, 0] });
        for (const s2 of [1, -1]) b.add(rbox(0.22, 0.04, 0.015, 4e-3), "wood.mid", { p: [gx - 0.05, 0.85, s2 * 0.175] });
        b.add(rbox(0.015, 0.04, 0.36, 4e-3), "wood.mid", { p: [gx - 0.155, 0.85, 0] });
        b.add(rbox(0.11, 0.06, 0.14, 4e-3), "paper.kraft", { p: [gx - 0.04, 0.86, -0.08] });
        for (let k = 0; k < 4; k++)
          b.add(lathe([[0, 0], [0.0105, 0], [0.0105, 0.016], [98e-4, 0.018], [98e-4, 0.068], [0, 0.068]], 10, 40), k % 2 ? "paint.primary" : "paint.secondary", { p: [gx - 0.1, 0.84, 0.03 + k * 0.03], r: [0, 0, -PI / 2] });
        const mx = 0.36;
        const mz = 0.56;
        b.add(cyl(0.012, 1.02, 8), "metal.dark", { p: [mx, 0.06, mz] });
        b.add(rbox(0.09, 0.12, 0.06, 0.012), "plastic.dark", { p: [mx, 1.12, mz] });
        b.add(cyl(0.028, 0.02, 14).rotateX(PI / 2), "rubber.black", { p: [mx, 1.13, mz - 0.03] });
        b.add(sweep([[mx + 0.03, 1.08, mz + 0.02], [mx + 0.06, 0.6, mz + 0.05], [mx + 0.1, 0.07, mz + 0.06], [mx + 0.3, 0.065, mz + 0.06]], 6e-3, { seg: 16, radial: 6, caps: true }), "rubber.black");
        b.mark("station", [0, 0.074, 0]);
        b.mark("standOn", [0, 0.074, 0]);
        b.mark("launch", [0, 0.074, 15], aim([0, 0.26, 0.97]));
        b.mark("aim", [0, 1.5, 0.3]);
        return;
      }
      if (v === "house") {
        const con = c.m("concrete");
        const seam = "stone.dark";
        const W = 2.4;
        const D = 2;
        const H = 1;
        const wt = 0.2;
        b.add(rbox(W, 0.7, wt, 0.02), con, { p: [0, 0.35, D / 2 - wt / 2] });
        for (const s2 of [-1, 1]) {
          b.add(rbox(0.6, H, wt, 0.02), con, { p: [s2 * (W / 2 - 0.3), H / 2, D / 2 - wt / 2] });
          b.add(rbox(wt, H, D, 0.02), con, { p: [s2 * (W / 2 - wt / 2), H / 2, 0] });
        }
        b.add(rbox(W, H, wt, 0.02), con, { p: [0, H / 2, -D / 2 + wt / 2] });
        for (const x of [-0.6, 0, 0.6]) b.add(box(0.012, H - 0.04, 6e-3), seam, { p: [x, H / 2, -D / 2 - 1e-3] });
        for (const s2 of [-1, 1]) {
          for (const z of [-0.5, 0, 0.5]) b.add(box(6e-3, H - 0.04, 0.012), seam, { p: [s2 * (W / 2 + 1e-3), H / 2, z] });
          for (const z of [-0.75, -0.25, 0.25, 0.75]) for (const y of [0.3, 0.75]) b.add(zcyl(0.012, 6e-3, 6).rotateY(PI / 2), seam, { p: [s2 * (W / 2 + 1e-3), y, z] });
        }
        for (const x of [-0.9, -0.3, 0.3, 0.9]) for (const y of [0.3, 0.75]) if (Math.abs(x) > 0.5 || y < 0.5) b.add(zcyl(0.012, 6e-3, 6), seam, { p: [x, y, -D / 2 - 1e-3] });
        b.add(rbox(W + 0.2, 0.12, D + 0.2, 0.02), con, { p: [0, H + 0.06, 0], r: [-0.02, 0, 0] });
        b.add(rbox(W + 0.22, 0.03, 0.03, 8e-3), seam, { p: [0, H + 5e-3, D / 2 + 0.085] });
        b.add(lathe([[0.05, 0], [0.055, 0], [0.055, W + 0.2], [0.05, W + 0.2]], 10, 30, PI / 2, PI).rotateZ(-PI / 2).translate(-(W + 0.2) / 2, 0, 0), M("metal.steel", void 0, true), { p: [0, H + 0.06, -D / 2 - 0.16] });
        b.add(cyl(0.035, H + 0.06, 10), "metal.steel", { p: [W / 2 - 0.1, 0, -D / 2 - 0.16] });
        b.add(rod([W / 2 - 0.1, H + 0.04, -D / 2 - 0.16], [W / 2 - 0.1, H + 0.06, -D / 2 - 0.16], 0.04, 0.04, 10), "metal.steel");
        b.add(rbox(1.24, 0.04, 0.26, 8e-3), "metal.dark", { p: [0, 0.71, D / 2 - wt / 2] });
        b.add(rbox(0.9, 0.95, 0.04, 0.01), "metal.dark", { p: [0.5, 0.475, -D / 2 - 5e-3] });
        b.add(rbox(0.8, 0.88, 0.05, 0.01), "paint.secondary", { p: [0.5, 0.47, -D / 2 - 0.012] });
        b.add(rbox(0.12, 0.025, 0.04, 8e-3), "metal.chrome", { p: [0.82, 0.48, -D / 2 - 0.045] });
        b.add(rbox(1, 0.06, 0.3, 0.01), con, { p: [0.5, 0.03, -D / 2 - 0.15] });
        const bermS = polyShape([[0, 0], [1, 0], [0.18, 0.62], [0, 0.62]]);
        const grass = M(7311175, "matte");
        b.add(ext(bermS, W, 0, 1, 1, 30).rotateY(-PI / 2), grass, { p: [0, 0, D / 2] });
        for (const s2 of [-1, 1]) {
          b.add(ext(bermS, D, 0, 1, 1, 30).rotateY(s2 > 0 ? 0 : PI), grass, { p: [s2 * (W / 2), 0, 0] });
          b.add(lathe([[0, 0], [1, 0], [0.18, 0.62], [0, 0.62]], 6, 30, s2 > 0 ? 0 : -PI / 2, PI / 2), grass, { p: [s2 * (W / 2), 0, D / 2] });
          b.add(ext(polyShape([[0, 0], [1.04, 0], [0.2, 0.68], [0, 0.68]]), 0.16, 0.01, 1, 1, 30).rotateY(s2 > 0 ? 0 : PI), con, { p: [s2 * (W / 2), 0, -D / 2 + 0.08] });
        }
        b.add(rbox(W - 0.4, 0.02, D - 0.4, 4e-3), "stone.dark", { p: [0, 0.01, 0] });
        trapMachine(b.at({ p: [0, 0.02, 0.1], s: 0.95 }), c);
        b.mark("station", [0, 0, -16]);
        return;
      }
      trapMachine(b, c, c.state("trap") !== "fired");
      b.mark("station", [0, 0, -15]);
    }
  },
  sportsGlove: {
    desc: "Sports gloves, upright with the wrist opening at y = 0, fingers up and the palm facing +Z: baseball fielding mitt (30 cm, laced finger tips and heel, crossed web pocket), round catcher's mitt with padded rim, goalkeeper gloves pair (latex palms and finger strips, wrist straps), batting gloves pair, fingerless cycling gloves pair (padded palms) and ski gloves pair (puffy, flared gauntlet cuff). params.hand: left | right (mitts default left: worn by right-handed throwers) | pair (others default pair). Parts fingers / thumb (fingers2 / thumb2 on the second glove of a pair) close with state catch. Anchors hand (wrist attach), pocket (catch point), hand2 / pocket2",
    category: "sports",
    tags: ["glove", "gloves", "baseball", "mitt", "catcher", "goalkeeper", "keeper", "batting", "cycling", "ski", "catch", "sports shop"],
    variants: ["fielding", "catcher", "goalkeeper", "batting", "cycling", "ski"],
    slots: { body: "leather", palm: "wood.mid", trim: "leather", lace: "wood.dark" },
    anchors: ["hand", "pocket"],
    budget: "medium",
    heroScale: 1.5,
    params: { hand: "'left' | 'right' | 'pair' (default: left for mitts, pair for the rest)" },
    states: {
      catch: {
        desc: "close the fingers and thumb 0 open .. 1 closed (mitts snap shut on a ball)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const k = clamp(num(v), 0, 1);
          for (const sfx of ["", "2"]) {
            const f = obj.getObjectByName(`fingers${sfx}`);
            if (f) f.rotation.x = k * 1.15;
            const t = obj.getObjectByName(`thumb${sfx}`);
            if (t) t.rotation.y = -t.userData.side * k * 0.95;
          }
        }
      }
    },
    gallery: {
      closed: { state: { catch: 1 } },
      catcher: { variant: "catcher" },
      goalkeeper: { variant: "goalkeeper" },
      batting: { variant: "batting" },
      cycling: { variant: "cycling" },
      ski: { variant: "ski", state: { catch: 0.4 } }
    },
    build(c) {
      const kind = c.variant;
      const mitt = !!GLOVES[kind].mitt;
      const hand = String(c.param("hand", mitt ? "left" : "pair"));
      if (hand === "pair") {
        const dx = GLOVES[kind].pw * 0.75 + 0.02;
        gloveInto(c.b.at({ p: [-dx, 0, 0], r: [0, 0.12, 0] }), c, kind, -1);
        gloveInto(c.b.at({ p: [dx, 0, 0], r: [0, -0.12, 0] }), c, kind, 1, "2");
      } else gloveInto(c.b, c, kind, hand === "right" ? 1 : -1);
    }
  },
  surfboard: {
    desc: "Boardsports boards lying deck up, nose +Z, bottom at y = 0 (fins hang below, into the water): 2.1 m shortboard (thruster fins, wood stringer, leash cord coiled on the tail), 2.74 m longboard (single fin, round nose), 3 m red lifeguard rescue board (side hand loops, RESCUE on the deck), 3.2 m stand-up paddleboard (grooved deck pad, carry handle, paddle lying on deck) and a 1.05 m bodyboard (crescent tail, nose leash). State wet glosses the board and beads water on the deck. Anchors standOn (deck), lie (prone chest point), nose (+Z), leash (plug), handle0..N (rescue loops / SUP handle), grip (SUP paddle)",
    category: "sports",
    tags: ["surfboard", "surf", "longboard", "shortboard", "lifeguard", "rescue board", "paddleboard", "sup", "bodyboard", "boogie board", "beach", "water sports", "wave"],
    variants: ["shortboard", "longboard", "rescue", "sup", "bodyboard"],
    slots: { deck: "paint.white", bottom: "paint.secondary", accent: "paint.accent", fin: "plastic.dark" },
    anchors: ["standOn", "lie", "nose", "leash"],
    budget: "medium",
    heroScale: 1,
    states: {
      wet: {
        desc: "wet: glossier surface with water beads on the deck",
        default: false,
        apply: (obj, v) => {
          const board = obj.getObjectByName("board");
          board?.traverse((o) => {
            const m = o;
            if (!m.isMesh) return;
            const dry = m.userData.dry ?? (m.userData.dry = m.material);
            m.material = v ? colorMat(dry.color.getHex(), "lacquer") : dry;
          });
          vis(obj, "drops", !!v);
        }
      }
    },
    gallery: { longboard: { variant: "longboard" }, rescue: { variant: "rescue" }, sup: { variant: "sup" }, bodyboard: { variant: "bodyboard" }, wet: { state: { wet: true } } },
    build(c) {
      const b = c.b;
      const kind = c.variant;
      const S = BOARDS[kind];
      const { half, thick, rocker, deckY } = boardFns(S);
      const rescue = kind === "rescue";
      const deckC = colorOf(c.overridden("deck") ? c.slot("deck") : rescue ? "lacquer.red" : kind === "bodyboard" ? "paint.secondary" : kind === "sup" ? "paint.white" : c.slot("deck"));
      const botC = colorOf(c.overridden("bottom") ? c.slot("bottom") : rescue ? "paint.accent" : kind === "bodyboard" ? "plastic.white" : kind === "longboard" ? "paint.accent" : c.slot("bottom"));
      const accC = colorOf(rescue ? "paint.accent" : c.slot("accent"));
      const woodC = colorOf("wood.mid");
      const padC = colorOf(kind === "sup" ? "rubber.grip" : "plastic.dark");
      const brd = b.part("board");
      const z = (t) => (t - 0.5) * S.L;
      const g = surface(
        32,
        64,
        (u, v) => {
          const a = u * TAU;
          const t = v;
          const w = half(t);
          const th = thick(t);
          const ca = Math.cos(a);
          const sa = Math.sin(a);
          const x = w * Math.sign(ca) * Math.pow(Math.abs(ca), 0.55);
          const y = rocker(t) + th * 0.42 + (sa > 0 ? th * 0.58 * Math.pow(sa, 0.9) : -th * 0.42 * Math.pow(-sa, 1.6));
          return [x, y, z(t)];
        },
        { closedU: true }
      );
      const mid = (zz) => {
        const t = clamp(zz / S.L + 0.5, 0, 1);
        return rocker(t) + thick(t) * 0.45;
      };
      const gp = paint(
        g,
        (x, y, zz) => {
          const t = clamp(zz / S.L + 0.5, 0, 1);
          const top = y > mid(zz) + thick(t) * 0.12;
          if (!top) return y < mid(zz) - thick(t) * 0.2 ? botC : kind === "bodyboard" ? colorOf("paint.dark") : accC;
          if ((kind === "shortboard" || kind === "longboard") && Math.abs(x) < 45e-4) return woodC;
          if (kind === "sup" && t > 0.22 && t < 0.55 && Math.abs(x) < S.W * 0.36) return (Math.floor((zz + x) * 40) + Math.floor((zz - x) * 40)) % 2 ? padC : padC.clone().multiplyScalar(0.8);
          if (kind === "shortboard" && t > 0.15 && t < 0.24) return accC;
          if (kind === "longboard" && t > 0.8 && t < 0.83) return accC;
          return deckC;
        },
        true
      );
      brd.add(gp, "vc.gloss");
      const finL = c.m("fin");
      const finShape = roundShape([[0, 0], [0.11, 0], [0.06, -0.06], [-0.02, -0.115]], [0, 0.02, 0.03, 0.01]);
      const fin = (t, x, sc, toe = 0, cant = 0) => {
        const yb = rocker(t) + 4e-3;
        const f = extrude(finShape, 7e-3, { bevel: 2e-3, curveSegs: 6 }).rotateY(-PI / 2);
        b.add(f.scale(1, sc, sc), finL, { p: [x, yb, z(t) - 0.055 * sc], r: [0, toe, cant] });
      };
      if (kind === "shortboard") {
        fin(0.05, 0, 1);
        for (const s of [-1, 1]) fin(0.13, s * (half(0.13) - 0.035), 1, -s * 0.06, s * 0.1);
      } else if (kind === "longboard") fin(0.06, 0, 1.9);
      else if (kind === "sup") fin(0.05, 0, 1.6);
      else if (kind === "rescue") for (const s of [-1, 1]) fin(0.06, s * 0.1, 0.8);
      const tl = kind === "bodyboard" ? 0.97 : 0.035;
      const plugY = deckY(tl);
      b.add(cyl(0.012, 6e-3, 12), "plastic.dark", { p: [0, plugY - 3e-3, z(tl)] });
      b.mark("leash", [0, plugY, z(tl)]);
      if (kind === "shortboard" || kind === "bodyboard") {
        const dir = kind === "bodyboard" ? -1 : 1;
        const pts = [];
        const n = 60;
        for (let i = 0; i <= n; i++) {
          const q = i / n;
          const tt = tl + dir * q * 0.16;
          const a = q * 9 * TAU;
          pts.push([Math.sin(a) * 0.012 + q * 0.04, deckY(tt) + 0.012 + Math.cos(a) * 0.01, z(tt)]);
        }
        b.add(sweep(pts, 3e-3, { seg: 160, radial: 5 }), "plastic.dark");
        const ct = tl + dir * 0.21;
        b.add(torus(0.045, 8e-3, 6, 20).rotateX(PI / 2).scale(1, 1, 0.8), c.m("accent", "rubber.black"), { p: [0.04, deckY(ct) + 8e-3, z(ct)] });
        b.add(rod([0.04, deckY(tl + dir * 0.16) + 0.012, z(tl + dir * 0.16)], [0.04, deckY(ct) + 0.012, z(ct) - dir * 0.04], 4e-3, 4e-3, 5), "plastic.dark");
      }
      if (rescue) {
        const ty = deckY(0.5);
        strokeText(b.at({ p: [0, ty, 0.1], r: [0, -PI / 2, 0] }).at({ r: [-PI / 2, 0, 0] }), "RESCUE", 0.16, "paint.white", 8e-3, 0.028);
        let k = 0;
        for (const t of [0.3, 0.45, 0.6]) {
          for (const s of [-1, 1]) {
            const w = half(t);
            const yy = rocker(t) + thick(t) * 0.42;
            b.add(torus(0.05, 8e-3, 6, 12, PI).rotateZ(-s * PI / 2), "rubber.black", { p: [s * (w - 0.025), yy, z(t)] });
            b.mark(`handle${k++}`, [s * (w + 0.025), yy, z(t)]);
          }
        }
      }
      if (kind === "sup") {
        const ty = deckY(0.47);
        b.add(rbox(0.12, 0.012, 0.05, 5e-3), "rubber.black", { p: [0, ty, z(0.47)] });
        b.mark("handle0", [0, ty + 0.01, z(0.47)]);
        const pad = b.part("paddle", { p: [S.W * 0.22, deckY(0.6) - 4e-3, z(0.6)] });
        pad.add(rod([0, 0.016, -0.95], [0, 0.016, 0.62], 0.014, 0.014, 10), "metal.dark");
        pad.add(rbox(0.11, 0.022, 0.028, 0.01), "plastic.dark", { p: [0, 0.016, -0.96] });
        pad.add(extrude(roundShape([[-0.1, 0], [0.1, 0], [0.11, 0.42], [0, 0.46], [-0.11, 0.42]], [0.03, 0.03, 0.06, 0.08, 0.06]), 0.012, { bevel: 3e-3 }).rotateX(-PI / 2), "plastic.dark", { p: [0, 8e-3, 0.6] });
        pad.mark("grip", [0, 0.02, -0.93], gripRot([0, 0, 1], [0, 1, 0]));
      }
      const drops = brd.part("drops");
      for (let i = 0; i < 24; i++) {
        const t = 0.2 + i * 0.37 % 0.6;
        const x = (i * 0.61 % 1 - 0.5) * half(t) * 1.1;
        drops.add(sphere(6e-3 + i % 3 * 2e-3, 6, 4).scale(1, 0.4, 1), "liquid.water", { p: [x, deckY(t) - 5e-4 - Math.abs(x) * 0.02, z(t)] });
      }
      b.mark("standOn", [0, deckY(0.45), z(0.45)]);
      b.mark("lie", [0, deckY(0.55), z(0.55)]);
      b.mark("nose", [0, rocker(1) + thick(0.98) * 0.5, z(1)]);
    }
  }
};
const lib47 = { ...tableGames, ...tableGames2, ...fairGames, ...fieldGames };
export {
  lib47
};
