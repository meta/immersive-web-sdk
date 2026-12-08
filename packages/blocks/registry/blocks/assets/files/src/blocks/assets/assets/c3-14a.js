/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BufferAttribute, BufferGeometry, Color, RingGeometry, ShapeGeometry } from "@iwsdk/core";
import { gripRot } from "../builder.js";
import { box, heartShape, lathe, PI, rbox, rod, starShape, TAU } from "../core.js";
import { arc, blob, cbox, cyl, ellipsoid, extrude, faceted, roundShape, sphere, surface, sweep, torus } from "../geo.js";
import { doubleSided, M, tint } from "../look.js";
import { cloth } from "../parts/cloth.js";
import { button, knob, labelPlate, screenFace } from "../parts/controls.js";
import { gear } from "../parts/mech.js";
const faceZ = (g) => g.rotateX(PI / 2);
const faceUp = (g) => g.rotateX(-PI / 2);
const ring = (r0, r1, seg = 40) => new RingGeometry(r0, r1, seg, 1);
const decal = (s, seg = 12) => new ShapeGeometry(s, seg);
function pillow(s, cx, cy, d, nu = 80, nv = 14) {
  const pts = s.getSpacedPoints(nu);
  let area = 0;
  for (let i = 0; i < nu; i++) area += pts[i].x * pts[i + 1].y - pts[i + 1].x * pts[i].y;
  const e = 0;
  return surface(
    nu,
    nv,
    (u, v) => {
      const p = pts[Math.round(u * nu) % nu];
      const ph = (e + v * (1 - 2 * e)) * PI;
      const k = Math.sin(ph) ** 0.7;
      return [cx + (p.x - cx) * k, cy + (p.y - cy) * k, d * Math.cos(ph)];
    },
    { closedU: true, flip: area > 0 }
  );
}
function setLook(obj, name, look) {
  obj.getObjectByName(name)?.traverse((o) => {
    const m = o;
    if (m.isMesh) m.material = M(look);
  });
}
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const glow = (hex) => M(hex, "glow");
const WP = { on: 34004, done: 1222706 };
const LAMP = { off: 16718352, on: 1365036 };
const LED = { red: 16726832, amber: 16756255, green: 6160238, white: 15660287, yellow: 16769594 };
const GHOST = 2433312;
const SEGS = {
  "0": "abcdef",
  "1": "bc",
  "2": "abged",
  "3": "abgcd",
  "4": "fgbc",
  "5": "afgcd",
  "6": "afgedc",
  "7": "abc",
  "8": "abcdefg",
  "9": "abcdfg",
  "-": "g",
  _: "d",
  "=": "dg",
  A: "abcefg",
  b: "cdefg",
  C: "adef",
  c: "deg",
  d: "bcdeg",
  E: "adefg",
  F: "aefg",
  G: "acdef",
  H: "bcefg",
  h: "cefg",
  I: "bc",
  J: "bcde",
  L: "def",
  n: "ceg",
  o: "cdeg",
  O: "abcdef",
  P: "abefg",
  r: "eg",
  S: "afgcd",
  t: "defg",
  U: "bcdef",
  u: "cde",
  y: "bcdfg",
  N: "bcefi",
  X: "hi",
  "/": "h",
  "\\": "i",
  "|": "j"
};
const STROKES = "abcdefghij";
const centreOne = (t) => t.replace(/1/g, "|");
function strokeDef(si, W, T) {
  const sx = W / 2 - T / 2;
  const vl = 0.5 - T * 1.15;
  const hl = W - T * 0.95;
  const dx = W - 1.3 * T;
  const dy = 1 - 1.3 * T;
  const dl = Math.hypot(dx, dy) - T;
  const da = Math.atan2(dy, dx);
  switch (STROKES[si]) {
    case "a":
      return [0, 0.5 - T / 2, hl, 0];
    case "b":
      return [sx, 0.25, vl, PI / 2];
    case "c":
      return [sx, -0.25, vl, PI / 2];
    case "d":
      return [0, -0.5 + T / 2, hl, 0];
    case "e":
      return [-sx, -0.25, vl, PI / 2];
    case "f":
      return [-sx, 0.25, vl, PI / 2];
    case "g":
      return [0, 0, hl, 0];
    case "h":
      return [0, 0, dl, da];
    case "j":
      return [0, 0, 1 - T * 0.7, PI / 2];
    default:
      return [0, 0, dl, PI - da];
  }
}
function padText(text, n) {
  const a = [...text];
  while (a.length < n) a.unshift(" ");
  return a.slice(a.length - n);
}
function glyphGeo(cells, o = {}, text) {
  const W = o.w ?? 0.56;
  const T = o.t ?? 0.13;
  const D = o.depth ?? 3e-3;
  const k = o.shrink ?? 1;
  const list = o.diag ? [0, 1, 2, 3, 4, 5, 6, 7, 8] : [0, 1, 2, 3, 4, 5, 6];
  if (!o.ledOne) list.push(9);
  const chars = text === void 0 ? null : padText(o.ledOne ? text : centreOne(text), cells.length);
  const pos = [];
  const nor = [];
  const seg = [];
  const cen = [];
  cells.forEach(([x, y, z, h], ci) => {
    for (const si of list) {
      if (chars && !(SEGS[chars[ci]] ?? "").includes(STROKES[si])) continue;
      const [cx, cy, len, ang0] = strokeDef(si, W, T);
      const ang = ang0 + (o.rnd ? (o.rnd() - 0.5) * 0.12 : 0);
      const g = box(len * h * k, T * h * k, D).toNonIndexed();
      g.rotateZ(ang);
      const px = x + cx * h;
      const py = y + cy * h;
      g.translate(px, py, z);
      const p = g.getAttribute("position");
      const nn = g.getAttribute("normal");
      for (let i = 0; i < p.count; i++) {
        pos.push(p.getX(i), p.getY(i), p.getZ(i));
        nor.push(nn.getX(i), nn.getY(i), nn.getZ(i));
        seg.push(ci * 16 + si);
        cen.push(px, py, z);
      }
      g.dispose();
    }
  });
  const out = new BufferGeometry();
  out.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  out.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
  out.setAttribute("color", new BufferAttribute(new Float32Array(pos.length).fill(1), 3));
  if (!chars) {
    out.setAttribute("pos0", new BufferAttribute(new Float32Array(pos), 3));
    out.setAttribute("cen", new BufferAttribute(new Float32Array(cen), 3));
    out.setAttribute("seg", new BufferAttribute(new Float32Array(seg), 1));
  }
  return out;
}
function glyphs(b, name, cells, look, o = {}) {
  if (o.ghost) {
    const D = o.depth ?? 3e-3;
    const gc = cells.map(([x, y, z, h]) => [x, y, z - D * 0.3, h]);
    b.add(glyphGeo(gc, { ...o, depth: D * 0.5, shrink: 0.94, ledOne: true }), o.ghost);
  }
  const led = o.ledOne ?? !!o.ghost;
  const m = b.mesh(name, glyphGeo(cells, { ...o, ledOne: led }), look);
  m.userData.cells = cells.length;
  m.userData.ledOne = led;
  m.castShadow = false;
  if (o.init !== void 0) setGlyphs(m, name, o.init);
  return m;
}
function letters(b, cells, text, look, o = {}) {
  b.add(glyphGeo(cells, o, text), look);
}
function setGlyphs(obj, name, text) {
  obj.traverse((o) => {
    const m = o;
    if (!m.isMesh || m.name !== name || m.userData.cells === void 0) return;
    if (m.userData.glyphOwner !== m.uuid) {
      m.geometry = m.geometry.clone();
      m.userData.glyphOwner = m.uuid;
    }
    const g = m.geometry;
    const pos = g.getAttribute("position");
    const p0 = g.getAttribute("pos0");
    const cen = g.getAttribute("cen");
    const seg = g.getAttribute("seg");
    if (!p0 || !cen || !seg) return;
    const chars = padText(m.userData.ledOne ? text : centreOne(text), m.userData.cells);
    for (let i = 0; i < pos.count; i++) {
      const s = seg.getX(i);
      const ci = Math.floor(s / 16);
      const lit = (SEGS[chars[ci]] ?? "").includes(STROKES[s % 16]);
      if (lit) pos.setXYZ(i, p0.getX(i), p0.getY(i), p0.getZ(i));
      else pos.setXYZ(i, cen.getX(i), cen.getY(i), cen.getZ(i));
    }
    pos.needsUpdate = true;
    g.computeBoundingBox();
    g.computeBoundingSphere();
  });
}
function row(n, x, y, z, h, gap) {
  const out = [];
  for (let i = 0; i < n; i++) out.push([x + (i - (n - 1) / 2) * gap, y, z, h]);
  return out;
}
function colon(b, x, y, z, h, look) {
  for (const s of [-1, 1]) b.add(rbox(h * 0.13, h * 0.13, 3e-3, h * 0.04), look, { p: [x, y + s * h * 0.22, z] });
}
const scoreText = (v, variant) => {
  const t = String(Math.max(0, Math.round(Number(v))));
  return variant === "flip" ? t.padStart(2, "0") : t;
};
const mmss = (sec) => {
  const s = Math.max(0, Math.round(sec));
  return `${String(Math.floor(s / 60) % 100).padStart(2, "0")}${String(s % 60).padStart(2, "0")}`;
};
function bowling(s) {
  const frames = s.split(",").map((f) => f.trim()).slice(0, 10);
  const rolls = [];
  const starts = [];
  const marks = [];
  frames.forEach((f, fi) => {
    starts.push(rolls.length);
    const ch = [...f.toUpperCase()];
    let prev = 0;
    ch.forEach((c, k) => {
      let v = 0;
      if (c === "X") v = 10;
      else if (c === "/") v = 10 - prev;
      else if (c >= "0" && c <= "9") v = Number(c);
      rolls.push(v);
      prev = c === "X" || c === "/" ? 0 : v;
      if (fi < 9 && k > 1) rolls.pop();
    });
    marks.push(fi < 9 && ch[0] === "X" ? " X" : ch.join(""));
  });
  const totals = [];
  let sum = 0;
  for (let fi = 0; fi < frames.length; fi++) {
    const i = starts[fi];
    const r = (j) => rolls[i + j];
    let v;
    if (fi === 9) v = rolls.slice(i).reduce((a, x) => a + x, 0);
    else if (r(0) === 10) v = r(1) !== void 0 && r(2) !== void 0 ? 10 + r(1) + r(2) : null;
    else if (r(0) + (r(1) ?? 0) === 10 && r(1) !== void 0) v = r(2) !== void 0 ? 10 + r(2) : null;
    else v = r(1) !== void 0 ? r(0) + r(1) : null;
    if (v === null) {
      totals.push(null);
      break;
    }
    sum += v;
    totals.push(sum);
  }
  return { marks, totals };
}
function setBowling(obj, s, row2 = "", demo = "X,9/,72,X,X,8/,9-,X,7/,X9/") {
  const { marks, totals } = bowling(s || demo);
  let mk = "";
  let tt = "";
  for (let f = 0; f < 10; f++) {
    const n = f === 9 ? 3 : 2;
    mk += (marks[f] ?? "").padEnd(n, " ").slice(0, n);
    const t = totals[f];
    tt += (t === null || t === void 0 ? "" : String(t)).padStart(3, " ");
  }
  setGlyphs(obj, `frameMarks${row2}`, mk);
  setGlyphs(obj, `frameTotals${row2}`, tt);
  const last = [...totals].reverse().find((t) => t !== null && t !== void 0);
  setGlyphs(obj, `totalDigits${row2}`, last === void 0 || last === null ? "" : String(last));
}
function setTennis(obj, s) {
  const sets = (s || "6-4,3-6,2-1").split(",").slice(0, 3).map((x) => x.split("-"));
  const a = [0, 1, 2].map((i) => (sets[i]?.[0] ?? " ").trim().slice(-1) || " ").join("");
  const bb = [0, 1, 2].map((i) => (sets[i]?.[1] ?? " ").trim().slice(-1) || " ").join("");
  setGlyphs(obj, "setDigits", a + bb);
}
function pinShape(R, h) {
  const a = 0.75;
  const pts = arc(0, h, R, -PI / 2 + a, 3 * PI / 2 - a, 22);
  pts.push([0, 0]);
  return roundShape(pts, [...pts.map(() => 4e-3)], 3);
}
function bubbleShape(w, h, tail, r) {
  return roundShape(
    [
      [-w / 2, tail],
      [-tail * 0.55, tail],
      [0, 0],
      [tail * 0.75, tail],
      [w / 2, tail],
      [w / 2, tail + h],
      [-w / 2, tail + h]
    ],
    [r, tail * 0.2, tail * 0.12, tail * 0.2, r, r, r]
  );
}
function bubble(b, w, h, tail, face, rim) {
  const s = bubbleShape(w, h, tail, Math.min(0.03, h * 0.3));
  b.add(extrude(s, 0.016, { bevel: 3e-3, bevelSegs: 2, curveSegs: 8 }), face, { p: [0, 6e-3, 0] });
  const pts = s.getPoints(5);
  if (pts.length > 2 && pts[0].distanceTo(pts[pts.length - 1]) < 1e-5) pts.pop();
  b.add(sweep(pts.map((q) => [q.x, q.y + 6e-3, 0.0165]), 35e-4, { seg: 90, radial: 5, closed: true, curve: "linear" }), rim);
  return 0.019;
}
const ICONS = {
  burger(b) {
    b.add(lathe([[0, 0], [0.026, 0], [0.03, 4e-3], [0.03, 9e-3], [0, 0.01]], 12, 50), "food.bread");
    b.add(cyl(0.031, 8e-3, 12), M(5911584, "matte"), { p: [0, 0.01, 0] });
    b.add(rbox(0.046, 3e-3, 0.046, 1e-3), M(16762161, "satin"), { p: [0, 0.0195, 0], r: [0, PI / 4, 0] });
    b.add(lathe([[0, 0], [0.034, 0], [0.033, 3e-3], [0, 3e-3]], 14, 0), "food.greens", { p: [0, 0.021, 0] });
    b.add(lathe([[0, 0], [0.031, 0], [0.031, 5e-3], [0.025, 0.016], [0.012, 0.022], [0, 0.023]], 12, 50), "food.bread", { p: [0, 0.024, 0] });
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4;
      const r = 8e-3 + i % 3 * 6e-3;
      b.add(ellipsoid(28e-4, 16e-4, 16e-4, 6, 4), "paper.white", { p: [Math.cos(a) * r, 0.0465 - r * 0.45, Math.sin(a) * r], r: [0, a, 0.3] });
    }
  },
  fries(b) {
    for (let i = 0; i < 7; i++) {
      const x = -0.016 + i * 53e-4;
      b.add(cbox(55e-4, 0.034, 55e-4), M(16172356, "satin"), { p: [x, 0.04 + i % 3 * 4e-3, i % 2 * 6e-3 - 3e-3], r: [0, 0, (i - 3) * 0.08] });
    }
    const s = roundShape([[-0.018, 0], [0.018, 0], [0.025, 0.042], [-0.025, 0.042]], 3e-3);
    b.add(extrude(s, 0.022, { bevel: 2e-3 }), M(14168618, "satin"));
    b.add(rbox(0.04, 6e-3, 2e-3, 1e-3), "paint.white", { p: [0, 0.03, 0.0131] });
  },
  soda(b) {
    b.add(lathe([[0, 0], [0.016, 0], [0.021, 0.05], [0, 0.05]], 12, 40), "paint.primary");
    b.add(lathe([[0.0188, 0.02], [0.0198, 0.032]], 12, 0), "paint.white");
    b.add(cyl(0.0225, 5e-3, 12), "paint.white", { p: [0, 0.05, 0] });
    b.add(rod([0, 0.054, 0], [8e-3, 0.078, 2e-3], 25e-4), "paint.accent");
  },
  iceCream(b) {
    b.add(lathe([[0, 0], [0.017, 0.042], [0, 0.042]], 14, 40), "food.waffle");
    b.add(blob(0.019, { seed: 3, amp: 0.08, detail: 1 }), "food.strawberry", { p: [0, 0.053, 0] });
    b.add(blob(0.016, { seed: 5, amp: 0.08, detail: 1 }), "food.vanilla", { p: [0, 0.072, 0] });
    b.add(sphere(55e-4, 8, 6), "food.cherry", { p: [0, 0.09, 0] });
  },
  coffee(b) {
    b.add(lathe([[0, 0], [0.032, 0], [0.033, 3e-3], [0.02, 5e-3], [0, 5e-3]], 12, 40), "ceramic.white");
    b.add(lathe([[0, 0], [0.014, 0], [0.018, 6e-3], [0.02, 0.034], [0.018, 0.034], [0, 0.031]], 12, 40), "ceramic.white", { p: [0, 4e-3, 0] });
    b.add(cyl(0.0182, 2e-3, 12), "liquid.coffee", { p: [0, 0.033, 0] });
    b.add(torus(8e-3, 28e-4, 6, 12), "ceramic.white", { p: [0.022, 0.022, 0] });
  },
  cocktail(b) {
    b.add(cyl(0.018, 3e-3, 12), "glass.clear");
    b.add(rod([0, 3e-3, 0], [0, 0.03, 0], 22e-4), "glass.clear");
    b.add(lathe([[0, 0], [0.03, 0.028], [0, 0.028]], 12, 40), M(16740256, "gloss"), { p: [0, 0.03, 0] });
    b.add(torus(0.031, 15e-4, 4, 20).rotateX(PI / 2), "glass.clear", { p: [0, 0.059, 0] });
    b.add(cyl(0.012, 4e-3, 14).rotateZ(0.5), "food.lemon", { p: [0.026, 0.058, 0] });
    b.add(rod([-0.01, 0.05, 0], [-0.016, 0.08, 0], 1e-3), "wood.light");
    b.add(lathe([[0, 0], [0.016, 0], [0, 8e-3]], 8, 0), "paint.accent", { p: [-0.016, 0.079, 0], r: [0, 0, 0.2] });
  },
  sushi(b) {
    b.add(rbox(0.044, 0.018, 0.024, 7e-3), M(16250350, "matte"), { p: [0, 9e-3, 0] });
    b.add(rbox(0.05, 8e-3, 0.028, 35e-4), M(16747100, "satin"), { p: [0, 0.021, 0] });
    for (const x of [-0.012, 0, 0.012]) b.add(cbox(18e-4, 12e-4, 0.026), "paint.white", { p: [x, 0.0252, 0], r: [0, 0.4, 0] });
    b.add(rbox(0.01, 0.028, 0.03, 2e-3), M(1911327, "satin"), { p: [0, 0.013, 0] });
  },
  hotdog(b) {
    for (const z of [-8e-3, 8e-3]) b.add(sweep([[-0.03, 9e-3, z], [0.03, 9e-3, z]], 9e-3, { seg: 4, radial: 8, caps: "round" }), "food.bread");
    b.add(sweep([[-0.038, 0.016, 0], [0.038, 0.016, 0]], 65e-4, { seg: 4, radial: 8, caps: "round" }), M(11880492, "satin"));
    const pts = [];
    for (let i = 0; i <= 12; i++) pts.push([-0.028 + i * 47e-4, 0.0225, Math.sin(i * 1.4) * 3e-3]);
    b.add(sweep(pts, 17e-4, { seg: 24, radial: 5 }), M(16765471, "satin"));
  }
};
const ICON_NAMES = Object.keys(ICONS);
const ICON_DIM = {
  burger: [0.047, 0.068, 0.034],
  fries: [0.066, 0.052, 0.013],
  soda: [0.078, 0.045, 0.023],
  iceCream: [0.096, 0.04, 0.02],
  coffee: [0.039, 0.076, 0.033],
  cocktail: [0.088, 0.062, 0.031],
  sushi: [0.03, 0.05, 0.015],
  hotdog: [0.03, 0.082, 0.016]
};
function bubbleIcons(b, items, slot, yc, zf, ht, ticks) {
  items.forEach((it, i) => {
    const [h, w, d] = ICON_DIM[it] ?? [0.05, 0.05, 0.02];
    const k = Math.min(ht / h, slot * 0.8 / w, 0.055 / (2 * d), 2.6);
    const x = (i - (items.length - 1) / 2) * slot;
    b.add(faceZ(cyl(slot * 0.44, 2e-3, 28)), M(13883873, "satin"), { p: [x, yc, zf] });
    const y0 = yc - h * k / 2;
    const z = zf + 2e-3 + d * k;
    ICONS[it](b.at({ p: [x, y0, z], s: k }));
    b.mark(`slot${i}`, [x, y0, z]);
    if (ticks) tick(b.part(`check${i}`, { p: [x + slot * 0.3, yc + ht * 0.34, zf + 0.062], s: 1.5 }));
  });
}
function itemList(v, fallback) {
  const raw = typeof v === "string" ? v.split(",") : Array.isArray(v) ? v.map(String) : fallback;
  const out = raw.map((s) => s.trim()).filter((s) => s in ICONS);
  return out.length ? out.slice(0, 3) : fallback;
}
function tick(b) {
  b.add(faceZ(cyl(0.013, 4e-3, 24)), M(1226810, "gloss"));
  b.add(torus(0.013, 14e-4, 5, 24), "paint.white", { p: [0, 0, 4e-3] });
  b.add(rbox(42e-4, 9e-3, 2e-3, 9e-4), "paint.white", { p: [-38e-4, -12e-4, 45e-4], r: [0, 0, 0.75] });
  b.add(rbox(42e-4, 0.016, 2e-3, 9e-4), "paint.white", { p: [26e-4, 16e-4, 45e-4], r: [0, 0, -0.6] });
}
const FILL = { ok: 2278430, mid: 16751104, bad: 16720916 };
function patience(b, w, h, frame, icon) {
  const bz = Math.min(6e-3, h * 0.12);
  b.add(rbox(w + bz * 2, h + bz * 2, 0.016, Math.min(0.012, (h + bz * 2) * 0.4)), "plastic.dark", { p: [0, 0, -3e-3] });
  b.add(rbox(w, h, 0.016, Math.min(h * 0.4, 9e-3)), frame, { p: [0, 0, 2e-3] });
  const tw = icon ? w - h * 1.25 : w - h * 0.35;
  const tx = icon ? (w - tw) / 2 - h * 0.18 : 0;
  b.add(rbox(tw, h * 0.68, 6e-3, h * 0.15), "paint.dark", { p: [tx, 0, 95e-4] });
  const x0 = tx - tw / 2 + h * 0.07;
  const fw = tw - h * 0.14;
  const f = b.part("fill", { p: [x0, 0, 0.012] });
  f.mesh("fillBar", rbox(fw, h * 0.52, 6e-3, h * 0.12), glow(FILL.ok), { p: [fw / 2, 0, 5e-4] });
  if (icon) {
    const ix = -w / 2 + h * 0.55;
    b.add(faceZ(cyl(h * 0.36, 6e-3, 24)), "paint.white", { p: [ix, 0, 8e-3] });
    b.add(torus(h * 0.36, h * 0.05, 5, 24), "ink", { p: [ix, 0, 0.0145] });
    b.add(cbox(h * 0.05, h * 0.24, 2e-3), "ink", { p: [ix, h * 0.1, 0.0145] });
    b.add(cbox(h * 0.18, h * 0.05, 2e-3), "ink", { p: [ix + h * 0.08, 0, 0.0145] });
  }
}
function applyPatience(obj, v) {
  const f = obj.getObjectByName("fill");
  if (f) f.scale.x = Math.max(1e-3, clamp01(v));
  setLook(obj, "fillBar", glow(v > 0.5 ? FILL.ok : v > 0.25 ? FILL.mid : FILL.bad));
}
function applyMood(obj, mood, p) {
  const m = mood === "auto" ? p > 0.55 ? "happy" : p > 0.25 ? "neutral" : "angry" : mood;
  for (const k of ["happy", "neutral", "angry"]) {
    const o = obj.getObjectByName(`face:${k}`);
    if (o) o.visible = k === m;
  }
  if (obj.getObjectByName("emojiFace")) setLook(obj, "emojiFace", m === "angry" ? M(16742986, "gloss") : M(16763955, "gloss"));
}
function teddy(b, fur, light, accent, seed, heart) {
  const bl = (r, s) => blob(r, { seed: seed + s, amp: 0.05, detail: 1 });
  b.add(bl([0.075, 0.085, 0.066], 1), fur, { p: [0, 0.088, 0] });
  b.add(bl([0.048, 0.055, 0.02], 2), light, { p: [0, 0.08, 0.05] });
  b.add(bl(0.068, 3), fur, { p: [0, 0.205, 4e-3] });
  b.add(bl([0.032, 0.025, 0.024], 4), light, { p: [0, 0.19, 0.058] });
  b.add(ellipsoid(0.013, 9e-3, 8e-3, 10, 6), "ink", { p: [0, 0.201, 0.08] });
  for (const s of [-1, 1]) {
    b.add(sphere(85e-4, 10, 8), "ink", { p: [s * 0.026, 0.222, 0.057] });
    b.add(bl([0.026, 0.026, 0.016], 5), fur, { p: [s * 0.05, 0.262, -4e-3] });
    b.add(bl([0.015, 0.015, 6e-3], 6), light, { p: [s * 0.05, 0.262, 0.01] });
    b.add(bl([0.026, 0.052, 0.026], 7), fur, { p: [s * 0.078, 0.112, 0.022], r: [0.35, 0, s * 0.55] });
    b.add(bl([0.032, 0.03, 0.056], 8), fur, { p: [s * 0.046, 0.032, 0.05] });
    b.add(ellipsoid(0.022, 0.022, 6e-3, 10, 6), light, { p: [s * 0.046, 0.034, 0.104] });
    b.add(ellipsoid(0.022, 0.014, 0.012, 10, 6).rotateZ(s * 0.3), accent, { p: [s * 0.024, 0.152, 0.054] });
  }
  b.add(sphere(0.01, 10, 8), accent, { p: [0, 0.152, 0.06] });
  if (heart) b.add(extrude(heartShape(0.04), 6e-3, { bevel: 2e-3 }), M(15217742, "satin"), { p: [0, 0.06, 0.072], r: [-0.25, 0, 0] });
}
const BULLSEYE = [
  [1, "paint.white"],
  [0.8, "ink"],
  [0.6, M(3112920, "satin")],
  [0.4, M(14694958, "satin")],
  [0.2, M(16041008, "satin")]
];
function rings(b, x, y, z, R, set = BULLSEYE) {
  const radii = [];
  set.forEach(([f, look], i) => {
    const r1 = R * f;
    const r0 = i + 1 < set.length ? R * set[i + 1][0] : 0;
    b.add(r0 > 0 ? ring(r0, r1, 40) : new RingGeometry(1e-4, r1, 32, 1), look, { p: [x, y, z] });
    radii.push(+r1.toFixed(4));
  });
  return radii;
}
const SMALL_RINGS = [
  [1, "paint.white"],
  [0.66, M(14694958, "satin")],
  [0.33, "paint.white"]
];
function duckShape() {
  return roundShape(
    [
      [-0.13, 0.03],
      [-0.155, 0.1],
      [-0.1, 0.082],
      [-0.04, 0.1],
      [0.03, 0.1],
      [0.022, 0.15],
      [0.05, 0.19],
      [0.1, 0.196],
      [0.128, 0.172],
      [0.165, 0.155],
      [0.124, 0.138],
      [0.1, 0.12],
      [0.112, 0.08],
      [0.09, 0.02],
      [0, 0],
      [-0.09, 5e-3]
    ],
    0.018,
    4
  );
}
function banditShape() {
  const half = [[0.06, 0.44], [0.072, 0.38], [0.15, 0.372], [0.15, 0.348], [0.068, 0.345], [0.078, 0.29], [0.056, 0.245], [0.042, 0.232], [0.13, 0.208], [0.152, 0.16], [0.14, 0]];
  const pts = [...half, ...half.map(([x, y]) => [-x, y]).reverse()];
  return roundShape(pts, 0.01, 3);
}
function ellipseShape(rx, ry, cx = 0, cy = 0, n = 24) {
  const pts = [];
  for (let i = 0; i < n; i++) pts.push([cx + Math.cos(i / n * TAU) * rx, cy + Math.sin(i / n * TAU) * ry]);
  return roundShape(pts, 0, 1);
}
function targetFace(b, variant, face, wood) {
  const stem = 0.14;
  if (variant === "tinDuck") {
    const z = 0.012;
    b.add(extrude(duckShape(), 8e-3, { bevel: 2e-3 }), M(16106544, "gloss"), { p: [0, stem, z] });
    const zf = z + 61e-4;
    b.add(decal(roundShape([[0.124, 0.168], [0.163, 0.155], [0.124, 0.14]], 4e-3)), M(16742938, "gloss"), { p: [0, stem, zf] });
    b.add(decal(ellipseShape(0.055, 0.03, -0.03, 0.055)), M(14262812, "gloss"), { p: [0, stem, zf] });
    b.add(sphere(0.011, 10, 8).scale(1, 1, 0.4), "ink", { p: [0.085, stem + 0.165, zf] });
    const radii2 = rings(b, -0.03, stem + 0.055, zf + 6e-4, 0.024, SMALL_RINGS);
    return { y: stem + 0.055, z: zf, radii: radii2 };
  }
  if (variant === "bottle") {
    b.add(rbox(0.12, 0.012, 0.08, 4e-3), wood, { p: [0, stem, 0.03] });
    const y0 = stem + 6e-3;
    b.add(
      lathe([[0, 0], [0.032, 0], [0.034, 5e-3], [0.034, 0.12], [0.029, 0.142], [0.013, 0.172], [0.012, 0.2], [0, 0.2]], 24, 40),
      M(3045962, "gloss"),
      { p: [0, y0, 0.03] }
    );
    b.add(lathe([[0.0345, 0.04], [0.0345, 0.095]], 24, 0), "paper.white", { p: [0, y0, 0.03] });
    b.add(lathe([[0.0348, 0.06], [0.0348, 0.075]], 24, 0), M(14694958, "satin"), { p: [0, y0, 0.03] });
    b.add(cyl(0.0145, 0.012, 14), "metal.gold", { p: [0, y0 + 0.196, 0.03] });
    return { y: y0 + 0.07, z: 0.065, radii: [0.034] };
  }
  if (variant === "woodenCutout") {
    const z = 0.012;
    b.add(extrude(banditShape(), 0.012, { bevel: 2e-3 }), wood, { p: [0, stem - 0.01, z] });
    const zf = z + 81e-4;
    const y2 = stem - 0.01;
    b.add(decal(roundShape([[-0.062, 0.345], [0.062, 0.345], [0.07, 0.38], [0.058, 0.438], [-0.058, 0.438], [-0.07, 0.38]], 8e-3)), "paint.dark", { p: [0, y2, zf] });
    b.add(decal(roundShape([[-0.15, 0.35], [0.15, 0.35], [0.15, 0.366], [-0.15, 0.366]], 6e-3)), "paint.dark", { p: [0, y2, zf + 4e-4] });
    b.add(decal(ellipseShape(0.06, 0.05, 0, 0.29)), "skin.tan", { p: [0, y2, zf] });
    b.add(decal(roundShape([[-0.064, 0.285], [0.064, 0.285], [0, 0.235]], 0.01)), M(13119530, "satin"), { p: [0, y2, zf + 4e-4] });
    for (const s of [-1, 1]) b.add(sphere(7e-3, 8, 6).scale(1, 1, 0.4), "ink", { p: [s * 0.022, y2 + 0.308, zf + 1e-3] });
    const radii2 = rings(b, 0, y2 + 0.12, zf + 5e-4, 0.05, BULLSEYE);
    return { y: y2 + 0.12, z: zf, radii: radii2 };
  }
  if (variant === "carnivalAnimal") {
    const z = 0.012;
    const y2 = stem - 0.01;
    const cream = M(15986146, "satin");
    const pink = M(15899573, "satin");
    b.add(extrude(ellipseShape(0.1, 0.11, 0, 0.11), 0.012, { bevel: 2e-3 }), cream, { p: [0, y2, z - 6e-3] });
    b.add(extrude(ellipseShape(0.075, 0.068, 0, 0.27), 0.012, { bevel: 2e-3 }), cream, { p: [0, y2, z] });
    for (const s of [-1, 1]) {
      b.add(extrude(ellipseShape(0.026, 0.07, 0, 0.07), 0.012, { bevel: 2e-3 }), cream, { p: [s * 0.036, y2 + 0.31, z - 0.012], r: [0, 0, -s * 0.18] });
      b.add(decal(ellipseShape(0.013, 0.05, 0, 0.075)), pink, { p: [s * 0.036, y2 + 0.31, z - 0.012 + 81e-4], r: [0, 0, -s * 0.18] });
      b.add(sphere(9e-3, 8, 6).scale(1, 1, 0.4), "ink", { p: [s * 0.03, y2 + 0.285, z + 85e-4] });
      b.add(decal(ellipseShape(0.014, 9e-3)), pink, { p: [s * 0.048, y2 + 0.255, z + 82e-4] });
    }
    b.add(decal(ellipseShape(0.011, 8e-3)), pink, { p: [0, y2 + 0.262, z + 84e-4] });
    b.add(decal(roundShape([[-0.04, 0.2], [0, 0.185], [0.04, 0.2], [0.04, 0.17], [0, 0.185], [-0.04, 0.17]], 6e-3)), "paint.primary", { p: [0, y2, z + 84e-4] });
    const radii2 = rings(b, 0, y2 + 0.09, z + 26e-4, 0.045, SMALL_RINGS);
    return { y: y2 + 0.09, z: z + 26e-4, radii: radii2 };
  }
  const R = 0.15;
  const y = stem + R;
  b.add(faceZ(cyl(R + 0.01, 0.016, 40)), wood, { p: [0, y, 6e-3] });
  b.add(torus(R + 0.01, 6e-3, 8, 40), "metal.steel", { p: [0, y, 0.014] });
  const radii = rings(b, 0, y, 0.0225, R);
  void face;
  return { y, z: 0.0225, radii };
}
function miniDuck(b, s) {
  b.add(extrude(duckShape(), 8e-3, { bevel: 2e-3 }), M(16106544, "gloss"), { s: [s, s, 1] });
  const zf = 0.0101;
  b.add(decal(roundShape([[0.124, 0.168], [0.163, 0.155], [0.124, 0.14]], 4e-3)), M(16742938, "gloss"), { p: [0, 0, zf], s: [s, s, 1] });
  b.add(decal(ellipseShape(0.055, 0.03, -0.03, 0.055)), M(14262812, "gloss"), { p: [0, 0, zf], s: [s, s, 1] });
  b.add(sphere(0.011 * s, 10, 8).scale(1, 1, 0.4), "ink", { p: [0.085 * s, 0.165 * s, zf] });
  rings(b, -0.03 * s, 0.055 * s, zf + 6e-4, 0.024 * s, SMALL_RINGS);
}
const TRACK_N = 3;
const TRACK_X = 0.66;
function sprocket(b, r, look, hub) {
  gear(b, { teeth: 16, r, thickness: 0.014, look, hole: r * 0.74, name: "sprocket" });
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * TAU + 0.3;
    b.add(cbox(r * 0.66, r * 0.16, 0.01), look, { p: [Math.cos(a) * r * 0.42, Math.sin(a) * r * 0.42, 7e-3], r: [0, 0, a] });
  }
  b.add(faceZ(cyl(r * 0.24, 0.018, 16)), look, { p: [0, 0, -2e-3] });
  b.add(faceZ(cyl(r * 0.11, 4e-3, 12)), hub, { p: [0, 0, 0.016] });
}
const lib314a = {
  popUpTarget: {
    desc: 'Pop-up gallery target, 0.32 m steel base with a hinged flap that knocks flat backwards when hit: bullseye, tin duck, bottle, wooden bandit cut-out or carnival bunny. Flap part "flap" (rotation.x); ring radii (m from the face anchor, outer first) in flap.userData.ringRadii',
    category: "game",
    tags: ["target", "shooting gallery", "pop-up", "bullseye", "duck", "carnival", "archery", "knock down"],
    variants: ["bullseye", "tinDuck", "bottle", "woodenCutout", "carnivalAnimal"],
    slots: { base: "paint.dark", trim: "paint.accent", face: "paint.white", wood: "wood.light" },
    anchors: ["face", "hinge", "pivot"],
    heroScale: 1.4,
    states: {
      up: {
        desc: "1 = standing, 0 = knocked flat backwards (hit)",
        default: 1,
        range: [0, 1],
        apply: (obj, v) => {
          const f = obj.getObjectByName("flap");
          if (f) f.rotation.x = -(1 - clamp01(Number(v))) * PI * 0.5;
        }
      }
    },
    gallery: {
      tinDuck: { variant: "tinDuck" },
      bottle: { variant: "bottle" },
      woodenCutout: { variant: "woodenCutout" },
      carnivalAnimal: { variant: "carnivalAnimal" },
      down: { state: { up: 0.2 } }
    },
    build(c) {
      const b = c.b;
      const base = c.m("base");
      for (const x of [-0.13, 0.13]) for (const z of [-0.065, 0.065]) b.add(cyl(0.012, 6e-3, 12), "rubber.black", { p: [x, 0, z] });
      b.add(rbox(0.32, 0.05, 0.18, 8e-3), base, { p: [0, 0.031, 0] });
      b.add(rbox(0.3, 0.012, 4e-3, 18e-4), c.m("trim"), { p: [0, 0.033, 0.0905] });
      for (const x of [-0.12, 0.12]) b.add(sphere(6e-3, 8, 6).scale(1, 0.5, 1), "metal.steel", { p: [x, 0.056, 0.05] });
      const hy = 0.07;
      const hz = -0.04;
      for (const s of [-1, 1]) {
        b.add(rbox(0.014, 0.022, 0.03, 4e-3), "metal.steel", { p: [s * 0.072, 0.064, hz] });
        b.add(rod([s * 0.034, hy, hz], [s * 0.065, hy, hz], 0.0105, 0.0105, 14), "metal.steel");
      }
      b.add(rod([-0.066, hy, hz], [0.066, hy, hz], 5e-3, 5e-3, 8), "metal.chrome");
      b.mark("hinge", [0, hy, hz]);
      b.mark("pivot", [0, hy, hz]);
      const flap = b.part("flap", { p: [0, hy, hz] });
      flap.add(rod([-0.031, 0, 0], [0.031, 0, 0], 0.012, 0.012, 14), "metal.dark");
      flap.add(rbox(0.05, 0.15, 0.012, 4e-3), "metal.dark", { p: [0, 0.075, 0] });
      const f = targetFace(flap, c.variant, c.m("face"), c.m("wood"));
      flap.mark("face", [0, f.y, f.z + 1e-3]);
      flap.p.g.userData.ringRadii = f.radii;
    }
  },
  targetTrack: {
    desc: 'Moving shooting-gallery track, 1.8 m: two splayed steel stands, dark box rail with a chrome running strip, big spoked sprockets at both ends driving a linked chain loop, wood-slat fascia with red / yellow carnival scallops and bulbs, and three clamped carriages each carrying a 42 cm tin duck. Carriage parts "carriage", "carriage1", "carriage2" ride along X between pathStart / pathEnd and wrap round (state pos 0..1 = one carriage pitch per 1/3); mount0..mount2 on the carriages take any target',
    category: "game",
    tags: ["shooting gallery", "moving target", "track", "carnival", "rail", "conveyor", "duck"],
    slots: { frame: "metal.dark", fascia: "wood.mid", rail: "metal.dark", chain: "metal.chrome", carriage: "paint.secondary" },
    anchors: ["carriage", "pathStart", "pathEnd", "mount0", "mount1", "mount2"],
    heroScale: 1,
    states: {
      pos: {
        desc: "conveyor phase 0..1: carriages move left to right and wrap from pathEnd back to pathStart (animate it)",
        default: 0.15,
        range: [0, 1],
        apply: (obj, v) => {
          for (let i = 0; i < TRACK_N; i++) {
            const c = obj.getObjectByName(i ? `carriage${i}` : "carriage");
            if (c) c.position.x = -TRACK_X + 2 * TRACK_X * (((Number(v) + i / TRACK_N) % 1 + 1) % 1);
          }
        }
      }
    },
    gallery: { end: { state: { pos: 0.32 } } },
    build(c) {
      const b = c.b;
      const frame = c.m("frame");
      const rail = c.m("rail");
      const ry = 0.66;
      const rz = -0.04;
      const sr = 0.078;
      const sy = ry - 0.045;
      const sxp = 0.78;
      for (const s of [-1, 1]) {
        const x = s * 0.86;
        b.add(rbox(0.15, 0.03, 0.4, 8e-3), frame, { p: [x, 0.015, 0] });
        b.add(rbox(0.06, ry, 0.06, 0.01), frame, { p: [x, ry / 2 + 0.028, rz] });
        b.add(rbox(0.045, 0.24, 0.045, 8e-3).rotateX(0.62), frame, { p: [x, 0.13, 0.03] });
        b.add(rbox(0.045, 0.2, 0.045, 8e-3).rotateX(-0.62), frame, { p: [x, 0.11, -0.1] });
        b.add(rbox(0.08, 0.08, 0.08, 0.012), frame, { p: [x, ry, rz] });
        sprocket(b.at({ p: [s * sxp, sy, -3e-3] }), sr, "metal.dark", "metal.chrome");
        b.add(faceZ(cyl(0.014, 0.03, 12)), "metal.chrome", { p: [s * sxp, sy, -0.032] });
      }
      b.add(rbox(1.66, 0.05, 0.05, 8e-3), rail, { p: [0, ry, rz] });
      b.add(rbox(1.66, 8e-3, 0.026, 3e-3), "metal.chrome", { p: [0, ry + 0.029, rz] });
      const loop = [];
      const cr = sr + 4e-3;
      for (let i = 0; i < 64; i++) {
        const a = i / 64 * TAU;
        const sx = Math.cos(a) >= 0 ? sxp : -sxp;
        loop.push([sx + Math.cos(a) * cr, sy + Math.sin(a) * cr, 6e-3]);
      }
      const chain = c.m("chain");
      b.add(sweep(loop, 4e-3, { seg: 128, radial: 5, closed: true, curve: "linear" }), "metal.dark");
      const pitch = 0.03;
      for (const yy of [sy + cr, sy - cr]) {
        for (let x = -sxp + pitch / 2; x < sxp; x += pitch) b.add(cbox(0.022, 0.014, 0.012), chain, { p: [x, yy, 6e-3] });
      }
      for (const s of [-1, 1]) {
        for (let i = 1; i < 8; i++) {
          const a = PI / 2 - i / 8 * PI;
          b.add(cbox(0.014, 0.022, 0.012), chain, { p: [s * (sxp + Math.cos(a) * cr), sy + Math.sin(a) * cr, 6e-3], r: [0, 0, s * a] });
        }
      }
      const fy = 0.42;
      b.add(rbox(1.64, 0.17, 0.012, 4e-3), "paint.dark", { p: [0, fy, 0.03] });
      for (const dy of [-0.055, 0, 0.055]) b.add(rbox(1.62, 0.05, 0.02, 6e-3), c.m("fascia"), { p: [0, fy + dy, 0.046] });
      b.add(rbox(1.68, 0.026, 0.036, 8e-3), "metal.gold", { p: [0, fy + 0.095, 0.045] });
      b.add(rbox(1.68, 0.026, 0.036, 8e-3), "metal.gold", { p: [0, fy - 0.095, 0.045] });
      const nS = 18;
      const sw = 1.62 / nS;
      const scal = roundShape([...arc(0, 0, sw / 2, PI, TAU, 10), [sw / 2, 8e-3], [-sw / 2, 8e-3]], 0, 1);
      for (let i = 0; i < nS; i++) {
        b.add(extrude(scal, 5e-3, { bevel: 0 }), M(i % 2 ? 16171564 : 14168618, "satin"), { p: [-0.81 + sw * (i + 0.5), fy + 0.082, 0.0625] });
      }
      for (const s of [-1, 1]) {
        b.add(rbox(0.04, 0.22, 0.07, 8e-3), frame, { p: [s * 0.835, fy, 0.03] });
        for (let i = 0; i < 6; i++) {
          const bx = s * (0.12 + i * 0.13);
          b.add(faceZ(cyl(0.016, 6e-3, 12)), "metal.brass", { p: [bx, fy - 0.025, 0.056] });
          b.add(sphere(0.013, 10, 8), "glow.warm", { p: [bx, fy - 0.025, 0.07] });
        }
      }
      b.mark("pathStart", [-TRACK_X, ry + 0.033, rz]);
      b.mark("pathEnd", [TRACK_X, ry + 0.033, rz]);
      const cl = c.m("carriage");
      for (let i = 0; i < TRACK_N; i++) {
        const car = b.part(i ? `carriage${i}` : "carriage", { p: [0, ry, rz] });
        car.add(rbox(0.16, 0.012, 0.06, 4e-3), cl, { p: [0, 0.039, -2e-3] });
        car.add(rbox(0.16, 0.075, 0.01, 4e-3), cl, { p: [0, 8e-3, -0.031] });
        car.add(rbox(0.16, 0.01, 0.034, 3e-3), cl, { p: [0, 0.05, 0.045] });
        car.add(rbox(0.16, 0.05, 0.012, 5e-3), cl, { p: [0, 0.03, 0.067] });
        for (const x of [-0.05, 0.05]) {
          car.add(faceZ(cyl(0.014, 6e-3, 14)), "rubber.black", { p: [x, 0.03, 0.073] });
          car.add(faceZ(cyl(5e-3, 3e-3, 8)), "metal.chrome", { p: [x, 0.03, 0.079] });
        }
        car.add(rbox(0.035, 0.09, 0.014, 5e-3), "metal.dark", { p: [0, 0.09, 0] });
        car.add(rbox(0.07, 0.014, 0.04, 4e-3), "metal.dark", { p: [0, 0.052, 0] });
        miniDuck(car.at({ p: [0, 0.128, 7e-3] }), 1.3);
        car.mark(`mount${i}`, [0, 0.128, 7e-3]);
      }
    }
  },
  scoreboard: {
    desc: 'Physical scoreboard with segment digits: arena (2.4 m, home / away / clock / period), bowling 10-frame board (2.7 m, two player rows) with per-frame marks and running totals, pub darts 301 chalkboard, tennis set board, or table-top flip numbers (0.52 m, two cards a side and a dash plate). Arena / bowling / tennis boards have a recessed rear panel, service hatch and braced posts. States home, away, clock (s), period, frames / frames2 ("X,9/,72,..." per bowling player row, "6-4,3-6,2-1" for tennis sets)',
    category: "game",
    tags: ["score", "scoreboard", "bowling", "darts", "tennis", "arena", "flip", "points", "game"],
    variants: ["arena", "bowling", "chalk301", "tennis", "flip"],
    slots: { body: "paint.primary", panel: "plastic.dark", frame: "metal.dark", wood: "wood.mid" },
    anchors: ["display", "homeScore", "awayScore", "label"],
    heroScale: 1,
    states: {
      home: { desc: "home / player 1 score (darts: points remaining, tennis: points; flip cards show 2 digits)", default: 3, range: [0, 999], apply: (obj, v, api) => setGlyphs(obj, "homeDigits", scoreText(v, api.variant)) },
      away: { desc: "away / player 2 score", default: 1, range: [0, 999], apply: (obj, v, api) => setGlyphs(obj, "awayDigits", scoreText(v, api.variant)) },
      clock: { desc: "game clock in seconds (arena), shown mm:ss", default: 754, range: [0, 5999], apply: (obj, v) => setGlyphs(obj, "clockDigits", mmss(Number(v))) },
      period: { desc: "period / quarter (arena)", default: 2, range: [0, 9], apply: (obj, v) => setGlyphs(obj, "periodDigit", String(Math.round(Number(v)))) },
      frames: {
        desc: 'bowling player 1 rolls per frame "X,9/,72,..." (totals computed) or tennis sets "6-4,3-6,2-1"; empty = demo',
        default: "",
        apply: (obj, v, api) => {
          if (api.variant === "bowling") setBowling(obj, String(v));
          else if (api.variant === "tennis") setTennis(obj, String(v));
        }
      },
      frames2: {
        desc: "bowling player 2 rolls per frame (second row); empty = demo",
        default: "",
        apply: (obj, v, api) => {
          if (api.variant === "bowling") setBowling(obj, String(v), "2", "9/,X,81,7/,X,X,9-,8/,X,72");
        }
      }
    },
    gallery: {
      bowling: { variant: "bowling" },
      chalk301: { variant: "chalk301", state: { home: 141, away: 87 } },
      tennis: { variant: "tennis", state: { home: 40, away: 15 } },
      flip: { variant: "flip", state: { home: 12, away: 9 } }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      if (v === "chalk301") return chalkBoard(c.b, c.m("wood"), c.rnd);
      if (v === "flip") return flipBoard(b, c.m("body"), c.m("panel"));
      const L = v === "bowling" ? { W: 2.7, H: 1, Y: 1.9, px: 0.95, panel: M(989742, "satin") } : v === "tennis" ? { W: 1.4, H: 0.56, Y: 1.4, px: 0.5, panel: M(1194794, "satin") } : { W: 1.8, H: 0.95, Y: 1.95, px: 0.6, panel: c.m("panel") };
      const top = L.Y + L.H / 2;
      const bot = L.Y - L.H / 2;
      const pz = -0.125;
      for (const s of [-1, 1]) {
        b.add(rbox(0.32, 0.02, 0.32, 6e-3), c.m("frame"), { p: [s * L.px, 0.01, pz] });
        b.add(rbox(0.09, top - 0.08, 0.09, 0.012), c.m("frame"), { p: [s * L.px, (top - 0.08) / 2 + 0.02, pz] });
        b.add(rbox(0.13, 0.12, 0.012, 4e-3), "metal.steel", { p: [s * L.px, bot + 0.08, -0.084] });
        b.add(rbox(0.13, 0.12, 0.012, 4e-3), "metal.steel", { p: [s * L.px, top - 0.12, -0.084] });
        for (const yy of [bot + 0.08, top - 0.12]) for (const dx of [-0.045, 0.045]) b.add(sphere(8e-3, 8, 6).scale(1, 1, 0.5), "metal.chrome", { p: [s * L.px + dx, yy, -0.091] });
      }
      const by = Math.min(1, bot - 0.35);
      b.add(rbox(L.px * 2 - 0.09, 0.07, 0.05, 0.01), c.m("frame"), { p: [0, by, pz] });
      for (const s of [-1, 1]) {
        const a = [s * (L.px - 0.05), by - 0.25, pz];
        const z = [s * (L.px - 0.3), by - 0.03, pz];
        b.add(rod(a, z, 0.014, 0.014, 8), c.m("frame"));
      }
      b.add(rbox(L.W, L.H, 0.12, 0.02), c.m("body"), { p: [0, L.Y, 0] });
      b.add(rbox(L.W - 0.08, L.H - 0.08, 0.012, 6e-3), L.panel, { p: [0, L.Y, 0.062] });
      const back = M(5593698, "satin");
      b.add(rbox(L.W - 0.12, L.H - 0.12, 0.012, 6e-3), back, { p: [0, L.Y, -0.062] });
      for (const s of [-1, 1]) {
        b.add(rbox(L.W, 0.05, 0.03, 0.01), c.m("body"), { p: [0, L.Y + s * (L.H / 2 - 0.025), -0.07] });
        b.add(rbox(0.05, L.H - 0.1, 0.03, 0.01), c.m("body"), { p: [s * (L.W / 2 - 0.025), L.Y, -0.07] });
      }
      const hw = Math.min(0.5, L.px * 2 - 0.4);
      const hh = Math.min(0.36, L.H - 0.3);
      b.add(rbox(hw, hh, 0.012, 8e-3), M(7567746, "satin"), { p: [0, L.Y, -0.072] });
      b.add(rbox(0.1, 0.022, 0.016, 6e-3), "metal.chrome", { p: [hw * 0.3, L.Y, -0.08] });
      for (const yy of [L.Y - hh * 0.32, L.Y + hh * 0.32]) b.add(rod([-hw / 2 - 4e-3, yy, -0.079], [-hw / 2 - 4e-3, yy + 0.05, -0.079], 6e-3, 6e-3, 8), "metal.steel");
      for (let i = 0; i < 5; i++) b.add(rbox(hw * 0.5, 8e-3, 4e-3, 2e-3), "ink", { p: [-hw * 0.1, L.Y + hh * 0.38 - i * 0.022, -0.0785] });
      labelPlate(b.at({ p: [-hw * 0.12, L.Y - hh * 0.3, -0.0785], r: [0, PI, 0] }), { w: Math.min(0.2, hw * 0.4), h: 0.045, text: "SERVICE", bg: "#f2c230", fg: "#1e1f24", plate: false, name: "serviceLabel" });
      const zf = 0.068;
      const zg = zf + 16e-4;
      b.mark("display", [0, L.Y, zf]);
      const label = (name, text, x, y, w, h) => labelPlate(b.at({ p: [x, y, zf] }), { w, h, text, bg: "#11141a", fg: "#ffffff", plate: false, name });
      if (v === "bowling") {
        const x0 = -0.98;
        const fw = 0.2;
        const xe = x0 + fw * 10;
        const tw = 0.28;
        const line = M(14673909, "satin");
        const nums = [];
        let numText = "";
        for (let f = 0; f < 10; f++) {
          const cx = x0 + fw * (f + 0.5);
          if (f < 9) {
            nums.push([cx, L.Y + 0.425, zg, 0.05]);
            numText += String(f + 1);
          } else {
            nums.push([cx - 0.018, L.Y + 0.425, zg, 0.05], [cx + 0.018, L.Y + 0.425, zg, 0.05]);
            numText += "10";
          }
        }
        letters(b, nums, numText, M(10466257, "satin"), { depth: 2e-3 });
        letters(b, row(3, xe + tw / 2, L.Y + 0.425, zg, 0.05, 0.034), "tOt", M(10466257, "satin"), { depth: 2e-3 });
        for (const [ri, dy] of [["", 0], ["2", -0.43]]) {
          const yTop = L.Y + 0.39 + dy;
          const yMid = L.Y + 0.215 + dy;
          const yBot = L.Y + 0.04 + dy;
          label(ri ? "labelAway" : "label", ri ? "PLAYER 2" : "PLAYER 1", -1.15, L.Y + 0.215 + dy, 0.28, 0.1);
          b.add(cbox(fw * 10 + tw, 8e-3, 3e-3), line, { p: [x0 + (fw * 10 + tw) / 2, yTop, zg] });
          b.add(cbox(fw * 10, 6e-3, 3e-3), line, { p: [x0 + fw * 5, yMid, zg] });
          b.add(cbox(fw * 10 + tw, 8e-3, 3e-3), line, { p: [x0 + (fw * 10 + tw) / 2, yBot, zg] });
          for (let f = 0; f <= 10; f++) b.add(cbox(7e-3, yTop - yBot, 3e-3), line, { p: [x0 + fw * f, (yTop + yBot) / 2, zg] });
          b.add(cbox(7e-3, yTop - yBot, 3e-3), line, { p: [xe + tw, (yTop + yBot) / 2, zg] });
          const marks = [];
          for (let f = 0; f < 10; f++) {
            const cx = x0 + fw * (f + 0.5);
            const offs = f === 9 ? [-0.064, 0, 0.064] : [-0.048, 0.048];
            for (const o of offs) marks.push([cx + o, L.Y + 0.3 + dy, zg, 0.13]);
            const sep = f === 9 ? [-0.032, 0.032] : [0];
            for (const sx of sep) b.add(cbox(5e-3, yTop - yMid, 3e-3), line, { p: [cx + sx, (yTop + yMid) / 2, zg] });
          }
          glyphs(b, `frameMarks${ri}`, marks, glow(LED.amber), { diag: true, w: 0.44 });
          const totals = [];
          for (let f = 0; f < 10; f++) totals.push(...row(3, x0 + fw * (f + 0.5), L.Y + 0.125 + dy, zg, 0.12, 0.056));
          glyphs(b, `frameTotals${ri}`, totals, glow(LED.white), { w: 0.44 });
          glyphs(b, `totalDigits${ri}`, row(3, xe + tw / 2, L.Y + 0.215 + dy, zg, 0.22, 0.082), glow(LED.green), { w: 0.5, ghost: GHOST });
          b.mark(ri ? "awayScore" : "homeScore", [xe + tw / 2, L.Y + 0.215 + dy, zg]);
        }
      } else if (v === "tennis") {
        const r1 = L.Y + 0.06;
        const r2 = L.Y - 0.14;
        label("label", "HOME", -0.37, r1, 0.4, 0.12);
        label("labelAway", "AWAY", -0.37, r2, 0.4, 0.12);
        b.add(sphere(0.018, 12, 8).scale(1, 1, 0.5), "glow.ok", { p: [-0.62, r1, zf] });
        const sx = [0, 0.13, 0.26];
        letters(b, sx.map((x) => [x, L.Y + 0.2, zg, 0.06]), "123", M(13625560, "satin"), { depth: 2e-3 });
        letters(b, row(3, 0.5, L.Y + 0.2, zg, 0.06, 0.04), "PtS", M(13625560, "satin"), { depth: 2e-3 });
        const setCells = [...sx.map((x) => [x, r1, zg, 0.15]), ...sx.map((x) => [x, r2, zg, 0.15])];
        glyphs(b, "setDigits", setCells, glow(LED.yellow), { ghost: GHOST });
        glyphs(b, "homeDigits", row(2, 0.5, r1, zg, 0.15, 0.1), glow(LED.red), { ghost: GHOST });
        glyphs(b, "awayDigits", row(2, 0.5, r2, zg, 0.15, 0.1), glow(LED.red), { ghost: GHOST });
        b.add(cbox(1.3, 6e-3, 3e-3), M(13625560, "satin"), { p: [0, L.Y - 0.04, zg] });
        b.mark("homeScore", [0.5, r1, zg]);
        b.mark("awayScore", [0.5, r2, zg]);
      } else {
        label("label", "HOME", -0.55, L.Y + 0.3, 0.42, 0.11);
        label("labelAway", "AWAY", 0.55, L.Y + 0.3, 0.42, 0.11);
        const sy = L.Y - 0.05;
        glyphs(b, "homeDigits", row(2, -0.55, sy, zg, 0.34, 0.25), glow(LED.red), { ghost: GHOST });
        glyphs(b, "awayDigits", row(2, 0.55, sy, zg, 0.34, 0.25), glow(LED.red), { ghost: GHOST });
        const cy = L.Y + 0.17;
        const cc = row(4, 0, cy, zg, 0.2, 0.14);
        cc[0][0] -= 0.02;
        cc[1][0] -= 0.02;
        cc[2][0] += 0.02;
        cc[3][0] += 0.02;
        glyphs(b, "clockDigits", cc, glow(LED.amber), { ghost: GHOST });
        colon(b, 0, cy, zg, 0.2, glow(LED.amber));
        label("labelPeriod", "PERIOD", 0, L.Y - 0.08, 0.22, 0.06);
        glyphs(b, "periodDigit", [[0, L.Y - 0.24, zg, 0.15]], glow(LED.green), { ghost: GHOST });
        for (const s of [-1, 1]) {
          b.add(cyl(0.05, 0.02, 16), c.m("frame"), { p: [s * 0.8, top, 0] });
          b.add(lathe([[0, 0], [0.045, 0], [0.04, 0.03], [0.02, 0.05], [0, 0.055]], 16, 40), M(LED.red, "lit"), { p: [s * 0.8, top + 0.02, 0] });
        }
        b.mark("homeScore", [-0.55, sy, zg]);
        b.mark("awayScore", [0.55, sy, zg]);
      }
    }
  },
  countdownTimer: {
    desc: "Countdown timer display: wall / desk LED box (0.44 m, amber mm:ss, keyhole wall bracket + fold-out foot, alarm beacon on top), cartoon bomb (dynamite bundle + LCD timer + wires) or 1.6 m pole-mounted shot clock (2 big digits, weighted base). States seconds and alarm (true = digits turn from amber to bright red, lamp red, beacon flashes with rays)",
    category: "game",
    tags: ["timer", "countdown", "clock", "bomb", "shot clock", "round", "time limit"],
    variants: ["wall", "bomb", "shotClock"],
    slots: { body: "plastic.dark", trim: "paint.primary", metal: "metal.steel" },
    anchors: ["display", "label"],
    heroScale: 1.3,
    states: {
      seconds: {
        desc: "time left in seconds (wall / bomb show mm:ss, shot clock 0..99)",
        default: 60,
        range: [0, 5999],
        apply: (obj, v, api) => setGlyphs(obj, "clockDigits", api.variant === "shotClock" ? String(Math.min(99, Math.max(0, Math.round(Number(v))))) : mmss(Number(v)))
      },
      alarm: {
        desc: "time up: wall digits switch amber to bright red, lamp red, beacon lit with rays (false = green lamp, running)",
        default: false,
        apply: (obj, v) => {
          setLook(obj, "lamp", v ? "glow.bad" : "glow.ok");
          const d = obj.getObjectByName("clockDigits");
          if (d) d.material = M(v ? 16719380 : d.userData.on, "glow");
          if (obj.getObjectByName("clockColon")) setLook(obj, "clockColon", M(v ? 16719380 : LED.amber, "glow"));
          setLook(obj, "beacon", v ? M(16724e3, "glow") : M(13116956, "gloss"));
          const r = obj.getObjectByName("alarmRays");
          if (r) r.visible = !!v;
        }
      }
    },
    gallery: { bomb: { variant: "bomb", state: { seconds: 9 } }, shotClock: { variant: "shotClock", state: { seconds: 24 } }, alarm: { state: { seconds: 0, alarm: true } } },
    build(c) {
      const b = c.b;
      const digits = (cells, col, o = {}) => {
        const m = glyphs(b, "clockDigits", cells, glow(col), o);
        m.userData.on = col;
      };
      if (c.variant === "bomb") {
        const red = M(13119530, "satin");
        for (const [x, y] of [[0, 0.022], [0, 0.064], [0, 0.106]]) {
          for (const z of y === 0.064 ? [-0.022, 0.022] : [0]) {
            b.add(rod([-0.1, y, z], [0.1, y, z], 0.022, 0.022, 12), red, { p: [x, 0, 0] });
            for (const s of [-1, 1]) b.add(cyl(0.022, 4e-3, 12).rotateZ(PI / 2), "paper.kraft", { p: [s * 0.102, y, z] });
          }
        }
        for (const x of [-0.06, 0.06]) b.add(torus(0.05, 35e-4, 5, 24).rotateY(PI / 2).scale(4, 1.34, 0.98), "rubber.black", { p: [x, 0.064, 0] });
        b.add(rbox(0.11, 0.05, 0.02, 5e-3), c.m("body"), { p: [0, 0.064, 0.052] });
        screenFace(b.at({ p: [0, 0.066, 0.0625] }), { w: 0.08, h: 0.03, bezel: 4e-3, depth: 4e-3, screen: M(793100, "satin"), name: "display" });
        const zg2 = 0.0645;
        const cc2 = row(4, 0, 0.066, zg2, 0.022, 0.017);
        cc2[0][0] -= 3e-3;
        cc2[1][0] -= 3e-3;
        cc2[2][0] += 3e-3;
        cc2[3][0] += 3e-3;
        digits(cc2, LED.green, { depth: 15e-4 });
        colon(b, 0, 0.066, zg2, 0.022, glow(LED.green));
        b.mesh("lamp", sphere(7e-3, 10, 8), "glow.ok", { p: [0.045, 0.092, 0.05] });
        const wire = (pts, look) => b.add(sweep(pts, 25e-4, { seg: 16, radial: 5 }), look);
        wire([[-0.05, 0.08, 0.06], [-0.08, 0.13, 0.04], [-0.07, 0.128, 0]], M(14694958, "satin"));
        wire([[0.05, 0.08, 0.06], [0.07, 0.13, 0.03], [0.04, 0.128, 0]], M(3112920, "satin"));
        wire([[0, 0.09, 0.062], [0.015, 0.14, 0.03], [0, 0.129, -5e-3]], M(16041008, "satin"));
        b.mark("label", [0, 0.04, 0.062]);
        return;
      }
      if (c.variant === "shotClock") {
        const k = 1.3;
        const top = 1.6;
        b.add(lathe([[0, 0], [0.2, 0], [0.2, 0.025], [0.18, 0.035], [0.06, 0.05], [0, 0.05]], 28, 40), c.m("metal"));
        b.add(torus(0.17, 0.028, 8, 32).rotateX(PI / 2), "rubber.black", { p: [0, 0.058, 0] });
        b.add(cyl(0.045, 0.08, 16), "metal.dark", { p: [0, 0.05, 0] });
        const hy = top - 0.15 * k;
        b.add(rod([0, 0.05, 0], [0, hy - 0.15 * k, 0], 0.028, 0.028, 14), c.m("metal"));
        b.add(rbox(0.12, 0.08, 0.1, 0.01), "metal.dark", { p: [0, hy - 0.15 * k - 0.02, 0] });
        const h = b.at({ p: [0, hy, 0], s: k });
        h.add(rbox(0.36, 0.3, 0.14, 0.02), c.m("body"));
        h.add(rbox(0.366, 0.04, 0.146, 0.014), c.m("trim"), { p: [0, 0.132, 0] });
        h.mesh("lamp", rbox(0.3, 0.022, 0.012, 5e-3), "glow.ok", { p: [0, 0.132, 0.075] });
        h.add(rbox(0.31, 0.2, 0.01, 5e-3), M(723984, "satin"), { p: [0, -0.015, 0.071] });
        h.add(rbox(0.3, 0.24, 8e-3, 6e-3), M(2764083, "satin"), { p: [0, -0.01, -0.072] });
        for (const x of [-0.13, 0.13]) for (const y of [-0.12, 0.09]) h.add(sphere(6e-3, 8, 6).scale(1, 1, 0.5), c.m("metal"), { p: [x, y, -0.0765] });
        const m = glyphs(h, "clockDigits", row(2, 0, -0.015, 0.0775, 0.17, 0.125), glow(LED.red), { ghost: GHOST });
        m.userData.on = LED.red;
        labelPlate(h.at({ p: [0, -0.135, 0.0705] }), { w: 0.16, h: 0.028, text: "SHOT CLOCK", bg: "#1b1d23", fg: "#ffffff", plate: false });
        b.mark("display", [0, hy - 0.015 * k, 0.078 * k]);
        return;
      }
      b.add(rbox(0.44, 0.2, 0.06, 0.012), c.m("body"), { p: [0, 0.1, 0] });
      b.add(rbox(0.446, 0.034, 0.066, 0.012), c.m("trim"), { p: [0, 0.186, 0] });
      b.add(rbox(0.4, 0.13, 6e-3, 4e-3), M(723984, "satin"), { p: [0, 0.08, 0.031] });
      labelPlate(b.at({ p: [-0.08, 0.186, 0.0332] }), { w: 0.16, h: 0.022, text: "TIME LEFT", bg: "#e2523f", fg: "#ffffff", plate: false });
      b.mesh("lamp", sphere(0.01, 12, 8).scale(1, 1, 0.5), "glow.ok", { p: [0.17, 0.186, 0.033] });
      const zg = 0.0355;
      const cc = row(4, 0, 0.08, zg, 0.1, 0.075);
      cc[0][0] -= 0.012;
      cc[1][0] -= 0.012;
      cc[2][0] += 0.012;
      cc[3][0] += 0.012;
      digits(cc, LED.amber, { ghost: GHOST });
      colon(b.part("clockColon"), 0, 0.08, zg, 0.1, glow(LED.amber));
      for (const x of [-0.2, 0.2]) b.add(sphere(6e-3, 8, 6).scale(1, 1, 0.5), c.m("metal"), { p: [x, 0.03, 0.031] });
      b.add(cyl(0.03, 0.012, 16), "metal.dark", { p: [0.1, 0.203, 0] });
      b.mesh("beacon", lathe([[0, 0], [0.026, 0], [0.026, 0.03], [0.02, 0.042], [0, 0.046]], 24, 40), M(13116956, "gloss"), { p: [0.1, 0.215, 0] });
      const rays = b.part("alarmRays", { p: [0.1, 0.238, 0] });
      for (let i = 0; i < 7; i++) {
        const a = (i - 3) / 3 * 1.25;
        rays.add(cbox(0.035, 7e-3, 4e-3), M(16734778, "glow"), { p: [Math.sin(a) * 0.06, Math.cos(a) * 0.06 - 0.01, 0], r: [0, 0, PI / 2 - a] });
      }
      b.add(rbox(0.38, 0.14, 6e-3, 5e-3), M(1447964, "satin"), { p: [0, 0.095, -0.0305] });
      for (const x of [-0.17, 0.17]) for (const y of [0.04, 0.15]) b.add(sphere(5e-3, 8, 6).scale(1, 1, 0.5), c.m("metal"), { p: [x, y, -0.0335] });
      b.add(rbox(0.12, 0.05, 4e-3, 4e-3), c.m("metal"), { p: [0, 0.15, -0.0345] });
      for (const x of [-0.035, 0.035]) b.add(faceZ(cyl(8e-3, 2e-3, 12)).rotateY(PI), "ink", { p: [x, 0.155, -0.0365] });
      for (const s of [-1, 1]) {
        b.add(rbox(0.02, 0.02, 0.012, 4e-3), c.m("metal"), { p: [s * 0.15, 0.12, -0.036] });
        b.add(rod([s * 0.15, 0.12, -0.04], [s * 0.15, 6e-3, -0.11], 5e-3, 5e-3, 8), c.m("metal"));
      }
      b.add(rod([-0.15, 6e-3, -0.11], [0.15, 6e-3, -0.11], 6e-3, 6e-3, 8), "rubber.black");
      b.mark("display", [0, 0.08, 0.034]);
      b.mark("label", [-0.08, 0.185, 0.032]);
    }
  },
  quizScreen: {
    desc: 'Game-show quiz set: big question screen (default "QUESTION 1" + 2-line question in about 9 cm caps; setLabel names questionTitle / question / label..label3) with marquee bulbs, QUIZ TIME header on a welded bracket, grey back panel + rear truss and four large coloured answer tiles (A-D, 2 x 2, each about 45 % of the width), plus a contestant podium with four big buttons; variants set (both), screen, podium. States selected (-1..3) and result (none / right / wrong) light an answer frame',
    category: "game",
    tags: ["trivia", "quiz", "game show", "question", "answer", "podium", "buzzer", "screen"],
    variants: ["set", "screen", "podium"],
    slots: { frame: "paint.primary", body: "plastic.dark", podium: "paint.secondary", trim: "metal.gold" },
    anchors: ["display", "button0", "button1", "button2", "button3"],
    heroScale: 1,
    states: {
      selected: {
        desc: "selected answer 0..3 (-1 = none)",
        default: -1,
        range: [-1, 3],
        apply: (obj, v) => quizLight(obj, Math.round(Number(v)), String(obj.userData.states?.result ?? "none"))
      },
      result: {
        desc: "colour of the selected answer: none (cyan), right (green), wrong (red)",
        default: "none",
        values: ["none", "right", "wrong"],
        apply: (obj, v) => quizLight(obj, Math.round(Number(obj.userData.states?.selected ?? -1)), String(v))
      }
    },
    gallery: { screen: { variant: "screen", state: { selected: 2, result: "right" } }, podium: { variant: "podium" } },
    build(c) {
      const b = c.b;
      const ANS = [14827578, 3112920, 15906847, 3976789];
      const showScreen = c.variant !== "podium";
      const showPodium = c.variant !== "screen";
      if (showScreen) {
        const sw = 1.6;
        const sh = 0.9;
        const sy = 1.78;
        const postH = sy + sh / 2 + 0.1;
        for (const s of [-1, 1]) {
          b.add(rbox(0.4, 0.03, 0.5, 8e-3), c.m("body"), { p: [s * 0.95, 0.015, 0] });
          b.add(rbox(0.08, postH, 0.08, 0.01), c.m("body"), { p: [s * 0.95, postH / 2 + 0.03, -0.02] });
        }
        b.add(rbox(sw + 0.24, sh + 0.24, 0.08, 0.02), c.m("frame"), { p: [0, sy, -0.02] });
        const navy = "#14245a";
        screenFace(b.at({ p: [0, sy, 0.035] }), { w: sw, h: sh, bezel: 0.03, depth: 0.03, screen: M(1320026, "satin"), name: "display" });
        b.mark("display", [0, sy, 0.036]);
        labelPlate(b.at({ p: [0, sy + 0.33, 0.0366] }), { w: 1, h: 0.17, text: "QUESTION 1", bg: navy, fg: "#ffd84a", plate: false, name: "questionTitle" });
        b.add(cbox(1.4, 0.01, 2e-3), M(16767050, "glow"), { p: [0, sy + 0.235, 0.0368] });
        labelPlate(b.at({ p: [0, sy - 0.02, 0.0366] }), { w: 1.52, h: 0.42, text: "Which planet is\nthe largest?", bg: navy, fg: "#ffffff", plate: false, name: "question" });
        b.add(rbox(1.2, 0.04, 4e-3, 0.014), M(2899320, "satin"), { p: [0, sy - 0.35, 0.0375] });
        b.add(rbox(0.74, 0.03, 4e-3, 0.012), M(6283519, "glow"), { p: [-0.23, sy - 0.35, 0.0395] });
        const n = 14;
        for (let i = 0; i < n; i++) {
          const t = (i + 0.5) / n;
          for (const yy of [sy + sh / 2 + 0.07, sy - sh / 2 - 0.07]) b.add(sphere(0.022, 10, 8), "glow.warm", { p: [-sw / 2 + t * sw, yy, 0.025] });
        }
        for (let i = 0; i < 7; i++) for (const s of [-1, 1]) b.add(sphere(0.022, 10, 8), "glow.warm", { p: [s * (sw / 2 + 0.07), sy - sh / 2 + (i + 0.5) * (sh / 7), 0.025] });
        const top = sy + sh / 2 + 0.12;
        const hy = top + 0.2;
        labelPlate(b.at({ p: [0, hy, 0] }), { w: 0.9, h: 0.22, text: "QUIZ TIME", bg: "#f5c84a", fg: "#1e1f24", plate: c.m("trim"), t: 0.03 });
        const br = "metal.dark";
        b.add(rbox(0.86, 0.04, 0.05, 0.01), br, { p: [0, hy - 0.135, -0.025] });
        for (const x of [-0.3, 0.3]) {
          b.add(rbox(0.06, 0.29, 0.03, 8e-3), br, { p: [x, top + 0.115, -0.045] });
          b.add(rbox(0.1, 0.04, 0.05, 8e-3), br, { p: [x, top + 0.02, -0.03] });
          for (const s of [-1, 1]) b.add(rbox(0.012, 0.09, 0.05, 4e-3), br, { p: [x + s * 0.048, top + 0.075, -0.035], r: [0, 0, s * 0.5] });
          for (const yy of [top + 0.02, hy - 0.135]) b.add(faceZ(cyl(9e-3, 6e-3, 6)), "metal.chrome", { p: [x, yy, -5e-3] });
        }
        const rear = M(4869975, "satin");
        b.add(rbox(sw + 0.12, sh + 0.12, 0.012, 6e-3), rear, { p: [0, sy, -0.066] });
        const tz = -0.1;
        const tx = [-0.75, -0.25, 0.25, 0.75];
        const ty0 = sy - 0.4;
        const ty1 = sy + 0.4;
        const steel = "metal.steel";
        for (const y of [ty0, ty1]) b.add(rod([-0.77, y, tz], [0.77, y, tz], 0.016, 0.016, 8), steel);
        tx.forEach((x, i) => {
          b.add(rod([x, ty0, tz], [x, ty1, tz], 0.014, 0.014, 8), steel);
          if (i < 3) b.add(rod([x, i % 2 ? ty1 : ty0, tz], [tx[i + 1], i % 2 ? ty0 : ty1, tz], 0.011, 0.011, 6), steel);
          for (const y of [ty0, ty1]) b.add(cbox(0.04, 0.04, 0.036), "metal.dark", { p: [x, y, -0.087] });
        });
        const py = 0.78;
        b.add(rbox(1.84, 0.74, 0.06, 0.02), c.m("body"), { p: [0, py, -0.03] });
        b.add(rbox(1.74, 0.64, 0.01, 6e-3), rear, { p: [0, py, -0.064] });
        const ANSW = ["Mars", "Jupiter", "Saturn", "Venus"];
        const HEX = ["#e2403a", "#2f7fd8", "#e0a812", "#3cae55"];
        const TW = 0.84;
        const TH = 0.3;
        for (let i = 0; i < 4; i++) {
          const x = (i % 2 ? 1 : -1) * 0.445;
          const y = py + (i < 2 ? 0.175 : -0.175);
          b.mesh(`answerGlow${i}`, rbox(TW + 0.04, TH + 0.04, 0.012, 0.014), M(3817290, "satin"), { p: [x, y, 6e-3] });
          b.add(rbox(TW, TH, 0.016, 0.014), M(ANS[i], "gloss"), { p: [x, y, 0.012] });
          const bx = x - TW / 2 + 0.13;
          b.add(faceZ(cyl(0.1, 6e-3, 32)), "paint.white", { p: [bx, y, 0.017] });
          labelPlate(b.at({ p: [bx, y, 0.0232] }), { w: 0.13, h: 0.13, text: "ABCD"[i], bg: "#ffffff", fg: HEX[i], plate: false, name: `badge${i}` });
          labelPlate(b.at({ p: [x + 0.1, y, 0.0206] }), { w: 0.54, h: 0.22, text: ANSW[i], bg: "#ffffff", fg: "#1e1f24", plate: false, name: i === 0 ? "label" : `label${i}` });
          if (!showPodium) b.mark(`button${i}`, [x, y, 0.025]);
        }
      }
      if (showPodium) {
        const pz = showScreen ? 1.35 : 0;
        const p = b.at({ p: [0, 0, pz] });
        p.add(rbox(0.8, 0.06, 0.55, 0.012), c.m("body"), { p: [0, 0.03, 0] });
        p.add(rbox(0.72, 0.86, 0.46, 0.03), c.m("podium"), { p: [0, 0.49, 0] });
        p.add(rbox(0.74, 0.04, 0.48, 0.012), c.m("trim"), { p: [0, 0.3, 0] });
        p.add(rbox(0.84, 0.05, 0.58, 0.015), c.m("body"), { p: [0, 0.945, 0] });
        if (!showScreen) p.mark("display", [0, 0.62, 0.232]);
        labelPlate(p.at({ p: [0, 0.62, 0.231] }), { w: 0.5, h: 0.16, text: "PLAYER 1", bg: "#1e1f24", fg: "#ffffff", plate: c.m("trim"), name: showScreen ? "nameLabel" : "label" });
        for (let i = 0; i < 9; i++) p.add(sphere(0.014, 8, 6), "glow.warm", { p: [-0.32 + i * 0.08, 0.18, 0.232] });
        for (let i = 0; i < 4; i++) {
          const x = -0.27 + i * 0.18;
          const bt = p.at({ p: [x, 0.97, 0.03], r: [-PI / 2, 0, 0] });
          button(bt, { r: 0.05, look: M(ANS[i], "plastic"), base: "plastic.dark", name: `cap${i}` });
          p.mark(`button${i}`, [x, 0.97 + 0.05 * 1.05, 0.03]);
          labelPlate(p.at({ p: [x, 0.9715, 0.165], r: [-PI / 2, 0, 0] }), { w: 0.075, h: 0.075, text: "ABCD"[i], bg: ["#e2403a", "#2f7fd8", "#e0a812", "#3cae55"][i], fg: "#ffffff", plate: false, name: `key${i}` });
        }
      }
    }
  },
  arcadeButton: {
    desc: 'Big arcade push button, 14 cm puck: glossy dome cap in a black housing with a glowing ring; six colours, an emergency mushroom stop (yellow box) or a square cap. Faces up; cap part "button" presses down (state pressed), lit swaps the ring and cap glow',
    category: "game",
    tags: ["button", "arcade", "push", "simon says", "reset", "buzzer", "emergency stop", "start"],
    variants: ["red", "blue", "green", "yellow", "white", "purple", "mushroom", "square"],
    slots: { cap: "plastic.primary", housing: "plastic.dark", bezel: "metal.chrome" },
    anchors: ["press", "ring", "pivot"],
    heroScale: 1.5,
    states: {
      pressed: {
        desc: "cap travel 0..1",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          var _a;
          const p = obj.getObjectByName("button");
          if (p) p.position.y = ((_a = p.userData).y0 ?? (_a.y0 = p.position.y)) - 9e-3 * clamp01(Number(v));
        }
      },
      lit: {
        desc: "ring and cap lit (affordance / feedback)",
        default: true,
        apply: (obj, v) => {
          const r = obj.getObjectByName("ring");
          if (r) r.material = M(v ? r.userData.on : 2764083, v ? "glow" : "satin");
        }
      }
    },
    gallery: {
      blue: { variant: "blue" },
      green: { variant: "green" },
      yellow: { variant: "yellow", state: { pressed: 1 } },
      white: { variant: "white", state: { lit: false } },
      purple: { variant: "purple" },
      mushroom: { variant: "mushroom" },
      square: { variant: "square" }
    },
    build(c) {
      const b = c.b;
      const COLS = { red: 15020589, blue: 2781152, green: 3129167, yellow: 16764703, white: 15921906, purple: 9061849, square: 3129247 };
      if (c.variant === "mushroom") {
        const yel = M(16172315, "plastic");
        b.add(rbox(0.12, 0.07, 0.12, 0.012), yel, { p: [0, 0.035, 0] });
        b.add(rbox(0.112, 8e-3, 0.112, 3e-3), "ink", { p: [0, 4e-3, 0] });
        b.add(lathe([[0.038, 0], [0.058, 0], [0.06, 2e-3], [0.058, 5e-3], [0.038, 5e-3], [0.038, 0]], 48, 40), "ink", { p: [0, 0.069, 0] });
        const rm2 = b.mesh("ring", torus(0.05, 35e-4, 8, 48).rotateX(PI / 2), M(16734778, "glow"), { p: [0, 0.0745, 0] });
        rm2.userData.on = 16734778;
        b.add(cyl(0.034, 0.014, 32), c.m("bezel"), { p: [0, 0.069, 0] });
        const cap2 = b.part("button", { p: [0, 0.082, 0] });
        cap2.add(cyl(0.018, 0.02, 20), "metal.dark");
        cap2.add(lathe([[0, 0], [0.04, 0], [0.046, 2e-3], [0.048, 8e-3], [0.044, 0.02], [0.028, 0.032], [0, 0.036]], 56, 75), M(14163486, "plastic"), { p: [0, 0.018, 0] });
        cap2.mark("press", [0, 0.054, 0]);
        b.mark("pivot", [0, 0.082, 0]);
        return;
      }
      const col = COLS[c.variant] ?? COLS.red;
      const capLook = c.m("cap", M(col, "plastic"));
      b.add(lathe([[0, 0], [0.072, 0], [0.074, 4e-3], [0.07, 0.028], [0.062, 0.034], [0, 0.034]], 48, 40), c.m("housing"));
      b.add(lathe([[0.062, 0.034], [0.066, 0.037], [0.064, 0.041], [0.058, 0.042]], 48, 40), c.m("bezel"));
      const rm = b.mesh("ring", torus(0.054, 4e-3, 8, 48).rotateX(PI / 2), M(col, "glow"), { p: [0, 0.041, 0] });
      rm.userData.on = col;
      b.add(cyl(0.05, 4e-3, 40), "ink", { p: [0, 0.038, 0] });
      const cap = b.part("button", { p: [0, 0.042, 0] });
      const shade = (h, lo, hi) => (_x, y) => lo + (hi - lo) * Math.min(1, Math.max(0, y / h)) ** 1.4;
      if (c.variant === "square") {
        cap.add(tint(rbox(0.08, 0.026, 0.08, 0.01), shade(0.026, 0.62, 1)), capLook, { p: [0, 0.013, 0] });
        const light = new Color(col).lerp(new Color(16777215), 0.1).getHex();
        cap.add(tint(rbox(0.064, 4e-3, 0.064, 18e-4), (x, _y, z) => 0.78 + 0.3 * Math.min(1, Math.hypot(x, z) / 0.042)), M(light, "plastic"), { p: [0, 0.0256, 0] });
      } else {
        const lo = c.variant === "white" ? 0.58 : 0.66;
        cap.add(tint(lathe([[0, 0], [0.047, 0], [0.047, 0.012], [0.044, 0.02], [0.038, 0.027], [0.026, 0.032], [0.012, 0.0337], [0, 0.034]], 56, 60), shade(0.034, lo, 1.08)), capLook);
        if (c.variant === "white") cap.add(torus(0.0465, 12e-4, 4, 48).rotateX(PI / 2), M(12106948, "satin"), { p: [0, 0.011, 0] });
      }
      cap.mark("press", [0, 0.034, 0]);
      b.mark("pivot", [0, 0.042, 0]);
    }
  },
  controlLever: {
    desc: 'Lever / switch / dial controls with a saturated red / green status lamp: wall lever (0.36 m rounded bezel, hex corner bolts, dark recessed slot plate, U-clevis, ON / OFF lettering beside the slot; arm up = OFF, swings out and down to ON), big toggle switch box, rotary 3-position selector, or 1.3 m railway junction lever on a timber sleeper with a toothed steel quadrant and latch. State position 0..1 moves the named pivot part ("lever", "switch" or "knob")',
    category: "game",
    tags: ["lever", "switch", "toggle", "dial", "rotary", "control", "junction", "railway", "factory", "safe"],
    variants: ["wallLever", "toggle", "rotary", "junction"],
    slots: { plate: "paint.dark", metal: "metal.steel", grip: "rubber.accent", accent: "paint.accent" },
    anchors: ["grip", "pivot", "state"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1.2,
    states: {
      position: {
        desc: "control position 0..1 (lamp goes green above 0.5)",
        default: 0,
        range: [0, 1],
        apply: (obj, v, api) => {
          const t = clamp01(Number(v));
          const vv = api.variant;
          const part = obj.getObjectByName(vv === "toggle" ? "switch" : vv === "rotary" ? "knob" : "lever");
          if (part) {
            if (vv === "wallLever") part.rotation.x = 0.35 + t * (PI - 1.25);
            else if (vv === "toggle") part.rotation.x = -0.45 + 0.9 * t;
            else if (vv === "rotary") part.rotation.z = 0.9 - 1.8 * t;
            else part.rotation.x = -0.4 + 0.8 * t;
          }
          setLook(obj, "lamp", glow(t > 0.5 ? LAMP.on : LAMP.off));
        }
      }
    },
    gallery: {
      wallOn: { state: { position: 1 } },
      toggle: { variant: "toggle" },
      rotary: { variant: "rotary", state: { position: 0.5 } },
      junction: { variant: "junction", state: { position: 1 } }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const metal = c.m("metal");
      if (v === "junction") {
        const py2 = 0.26;
        b.add(tint(rbox(0.3, 0.15, 1.15, 0.012), (_x, y, z) => 0.82 + 0.18 * Math.min(1, y / 0.15) - 0.08 * Math.abs(Math.sin(z * 37))), "wood.dark", { p: [0, 0.075, 0] });
        for (const x of [-0.09, -0.02, 0.05, 0.11]) b.add(cbox(4e-3, 3e-3, 1.08 - Math.abs(x) * 0.6), M(2759698, "matte"), { p: [x, 0.1505, 0] });
        b.add(rbox(0.18, 0.05, 0.62, 8e-3), "metal.iron", { p: [0, 0.175, 0] });
        for (const x of [-0.065, 0.065]) for (const z of [-0.26, 0.26]) b.add(cyl(0.014, 0.012, 6), metal, { p: [x, 0.2, z] });
        for (const s of [-1, 1]) b.add(rbox(0.014, 0.12, 0.12, 4e-3), "metal.iron", { p: [s * 0.033, 0.245, 0] });
        const R = 0.36;
        const qp = [];
        const nT = 15;
        const a0 = PI / 2 + 0.55;
        const a1 = PI / 2 - 0.55;
        for (let i = 0; i <= nT * 2; i++) {
          const ang = a0 + (a1 - a0) * i / (nT * 2);
          const rr = i % 2 ? R - 0.01 : R;
          qp.push([Math.cos(ang) * rr, Math.sin(ang) * rr]);
        }
        for (let i = 0; i <= 10; i++) {
          const ang = a1 + (a0 - a1) * i / 10;
          qp.push([Math.cos(ang) * (R - 0.06), Math.sin(ang) * (R - 0.06)]);
        }
        const quad = extrude(roundShape(qp, 15e-4, 1), 0.012, { bevel: 15e-4 });
        const zE = Math.cos(a1) * (R - 0.035);
        const yE = py2 + Math.sin(a1) * (R - 0.035);
        for (const s of [-1, 1]) {
          b.add(quad.clone().rotateY(PI / 2), "metal.steel", { p: [s * 0.034, py2, 0] });
          for (const sz of [-1, 1]) b.add(rbox(0.014, yE - 0.2 + 0.01, 0.04, 4e-3), "metal.steel", { p: [s * 0.034, (yE + 0.2) / 2, sz * zE] });
        }
        for (const sz of [-1, 1]) b.add(rod([-0.045, yE, sz * zE], [0.045, yE, sz * zE], 7e-3, 7e-3, 8), metal);
        quad.dispose();
        b.add(rod([-0.055, py2, 0], [0.055, py2, 0], 0.016, 0.016, 14), metal);
        for (const s of [-1, 1]) b.add(cyl(0.022, 0.01, 6).rotateZ(PI / 2), "metal.dark", { p: [s * 0.05, py2, 0] });
        const arm2 = b.part("lever", { p: [0, py2, 0] });
        arm2.add(rbox(0.04, 0.95, 0.025, 8e-3), "metal.iron", { p: [0, 0.475, 0] });
        arm2.add(rbox(0.045, 0.12, 0.03, 8e-3), c.m("accent"), { p: [0, 0.6, 0] });
        arm2.add(rbox(0.1, 0.03, 0.05, 6e-3), metal, { p: [0, R + 0.02, 0] });
        for (const s of [-1, 1]) arm2.add(rbox(0.012, 0.07, 0.05, 3e-3), metal, { p: [s * 0.047, R - 0.01, 0] });
        arm2.add(rbox(0.04, 0.012, 0.012, 2e-3), "metal.dark", { p: [0, R - 0, 0] });
        arm2.add(rod([0, R + 0.035, 0.016], [0, 0.84, 0.016], 5e-3, 5e-3, 6), metal);
        arm2.add(rbox(0.035, 0.09, 0.02, 6e-3), metal, { p: [0, 0.89, 0.03] });
        arm2.add(rod([0, 0.9, 0], [0, 1, 0], 0.02, 0.02, 12), c.m("grip"));
        arm2.mark("grip", [0, 0.95, 0], gripRot([0, 1, 0], [0, 0, 1]));
        b.mark("pivot", [0, py2, 0]);
        b.add(cyl(0.03, 0.02, 14), metal, { p: [0.09, 0.15, 0.45] });
        b.mesh("lamp", sphere(0.024, 14, 10), "glow.bad", { p: [0.09, 0.19, 0.45] });
        b.mark("state", [0.09, 0.22, 0.45]);
        return;
      }
      if (v === "toggle" || v === "rotary") {
        b.add(rbox(0.16, 0.2, 0.06, 0.01), c.m("plate"), { p: [0, 0.1, 0.03] });
        b.add(rbox(0.13, 6e-3, 3e-3, 15e-4), c.m("accent"), { p: [0, 0.165, 0.0605] });
        b.add(faceZ(cyl(0.015, 4e-3, 16)), "metal.chrome", { p: [0.03, 0.185, 0.0595] });
        b.mesh("lamp", sphere(0.011, 12, 8).scale(1, 1, 0.6), "glow.bad", { p: [0.03, 0.185, 0.064] });
        b.mark("state", [0.03, 0.185, 0.068]);
        for (const [x, y] of [[-0.066, 0.014], [0.066, 0.014], [-0.068, 0.188], [0.068, 0.188]]) b.add(sphere(5e-3, 8, 6).scale(1, 1, 0.5), metal, { p: [x, y, 0.06] });
        const at = b.at({ p: [0, 0.085, 0.06] });
        if (v === "toggle") {
          at.add(rbox(0.07, 0.115, 8e-3, 6e-3), M(1382171, "satin"), { p: [0, 0, 2e-3] });
          at.add(rbox(0.05, 0.03, 0.012, 4e-3), "metal.chrome", { p: [0, 0, 8e-3] });
          at.add(rod([-0.03, 0, 0.012], [0.03, 0, 0.012], 9e-3, 9e-3, 14), "metal.chrome");
          const bat = at.part("switch", { p: [0, 0, 0.012], r: [-0.45, 0, 0] });
          bat.add(rod([0, 0, 0], [0, 0, 0.042], 65e-4, 5e-3, 12), metal);
          bat.add(rbox(0.036, 0.014, 0.026, 6e-3), M(14163486, "plastic"), { p: [0, 0, 0.05] });
          bat.mark("grip", [0, 0, 0.05], gripRot([0, 0, 1], [0, 1, 0]));
          letters(b, row(3, 0.058, 0.135, 0.0605, 0.016, 0.0125), "OFF", "paint.white", { depth: 1e-3, diag: true });
          letters(b, row(2, 0.058, 0.035, 0.0605, 0.016, 0.0125), "ON", "paint.white", { depth: 1e-3, diag: true });
          b.add(rbox(3e-3, 0.05, 15e-4, 1e-3), "paint.white", { p: [0.058, 0.085, 0.0605] });
        } else {
          at.add(faceZ(cyl(0.05, 4e-3, 32)), "paint.white");
          for (let i = 0; i < 3; i++) {
            const a = PI / 2 + 0.9 - i * 0.9;
            at.add(cbox(0.012, 4e-3, 2e-3), "ink", { p: [Math.cos(a) * 0.043, Math.sin(a) * 0.043, 45e-4], r: [0, 0, a] });
          }
          const nr = 0.064;
          letters(at, [0, 1, 2].map((i) => [Math.cos(PI / 2 + 0.9 - i * 0.9) * nr, Math.sin(PI / 2 + 0.9 - i * 0.9) * nr - 4e-3, 8e-4, 0.016]), "012", "paint.white", { depth: 1e-3 });
          at.add(faceZ(cyl(0.034, 3e-3, 32)), "metal.chrome", { p: [0, 0, 4e-3] });
          const k = knob(at.at({ p: [0, 0, 7e-3] }), { r: 0.03, look: M(9051164, "plastic"), pointer: "paint.white", name: "knob" });
          k.mark("grip", [0, 0, 0.03], gripRot([0, 0, 1], [0, 1, 0]));
        }
        b.mark("pivot", [0, 0.085, 0.06]);
        return;
      }
      const py = 0.18;
      b.add(rbox(0.24, 0.36, 0.018, 8e-3), "metal.brushed", { p: [0, 0.18, 9e-3] });
      b.add(rbox(0.22, 0.34, 0.01, 6e-3), c.m("plate"), { p: [0, 0.18, 0.021] });
      b.add(rbox(0.09, 0.15, 6e-3, 6e-3), M(1711136, "satin"), { p: [0, py, 0.0265] });
      b.add(rbox(0.07, 0.13, 4e-3, 4e-3), metal, { p: [0, py, 0.0295] });
      for (const [x, y] of [[-0.098, 0.03], [0.098, 0.03], [-0.098, 0.33], [0.098, 0.33]]) {
        b.add(faceZ(cyl(0.011, 2e-3, 16)), "metal.chrome", { p: [x, y, 0.026] });
        b.add(faceZ(cyl(8e-3, 5e-3, 6)), "metal.chrome", { p: [x, y, 0.027] });
      }
      b.add(rbox(0.19, 0.31, 4e-3, 4e-3), M(2764083, "satin"), { p: [0, 0.18, -1e-3] });
      for (const [x, y] of [[-0.098, 0.03], [0.098, 0.03], [-0.098, 0.33], [0.098, 0.33]]) b.add(faceZ(cyl(8e-3, 5e-3, 6)).rotateY(PI), "metal.steel", { p: [x, y, 0] });
      b.add(rbox(0.08, 0.075, 0.012, 4e-3), metal, { p: [0, py, 0.0375] });
      for (const s of [-1, 1]) b.add(rbox(0.02, 0.075, 0.05, 6e-3), metal, { p: [s * 0.03, py, 0.068] });
      b.add(rod([-0.044, py, 0.074], [0.044, py, 0.074], 0.01, 0.01, 12), "metal.chrome");
      for (const s of [-1, 1]) b.add(faceZ(cyl(0.013, 4e-3, 6)).rotateY(PI / 2), "metal.dark", { p: [s * 0.042, py, 0.074] });
      b.add(faceZ(cyl(0.02, 6e-3, 20)), "metal.chrome", { p: [-0.075, 0.29, 0.026] });
      b.mesh("lamp", sphere(0.014, 14, 10).scale(1, 1, 0.6), glow(LAMP.off), { p: [-0.075, 0.29, 0.032] });
      b.mark("state", [-0.075, 0.29, 0.04]);
      const lx = 0.074;
      letters(b, row(3, lx, 0.235, 0.0275, 0.026, 0.019), "OFF", "paint.white", { depth: 2e-3, diag: true });
      letters(b, row(2, lx, 0.125, 0.0275, 0.026, 0.019), "ON", "paint.white", { depth: 2e-3, diag: true });
      b.add(rbox(4e-3, 0.06, 2e-3, 1e-3), "paint.white", { p: [lx, py, 0.0275] });
      for (const [yy, rz] of [[0.208, PI / 4], [0.152, -PI / 4]]) b.add(extrude(roundShape([[-8e-3, 0], [8e-3, 0], [0, 0.011]], 1e-3, 1), 1e-3, { bevel: 0 }), "paint.white", { p: [lx, yy, 0.0275], r: [0, 0, rz > 0 ? 0 : PI] });
      const arm = b.part("lever", { p: [0, py, 0.074] });
      arm.add(rbox(0.036, 0.05, 0.034, 8e-3), metal, { p: [0, 8e-3, 0] });
      arm.add(rod([0, 0, 0], [0, 0.17, 0], 9e-3, 8e-3, 12), "metal.chrome");
      arm.add(sweep([[0, 0.15, 0], [0, 0.23, 0]], 0.015, { seg: 4, radial: 14, caps: "round" }), c.m("grip"));
      arm.mark("grip", [0, 0.19, 0], gripRot([0, 1, 0], [0, 0, 1]));
      b.mark("pivot", [0, py, 0.074]);
    }
  },
  infoSign: {
    desc: "Signpost / plaque / info point: museum plaque on a 6 cm stanchion with brass collars (1.1 m, tilted title + 2-line body label + audio button), floating info pin over a glowing floor ring, wooden trail signpost with three 20 cm arrow boards (dark plank, carved light face), or a wall room-name plate. Text via params.text / text2 (\\n for lines) or setLabel (names label, label2, label3)",
    category: "game",
    tags: ["sign", "plaque", "info", "museum", "label", "trail", "direction", "room", "signpost", "poi"],
    variants: ["museumPlaque", "infoPin", "trailSign", "roomName"],
    slots: { post: "metal.brushed", frame: "metal.brass", plate: "paint.white", wood: "wood.mid", badge: "plastic.secondary" },
    anchors: ["label", "press"],
    params: { text: "main label text (plaque title, room name, first trail board)", text2: "plaque body / second trail board", text3: "third board (trail sign)" },
    heroScale: 1,
    states: {
      bob: {
        desc: "info pin hover offset 0..1 (animate it)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          var _a;
          const p = obj.getObjectByName("pin");
          if (p) p.position.y = ((_a = p.userData).y0 ?? (_a.y0 = p.position.y)) + 0.05 * Number(v);
        }
      }
    },
    gallery: { infoPin: { variant: "infoPin" }, trailSign: { variant: "trailSign" }, roomName: { variant: "roomName" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      if (v === "infoPin") {
        b.add(lathe([[0, 0], [0.3, 0], [0.3, 8e-3], [0.29, 0.014], [0, 0.014]], 40, 40), "plastic.dark");
        b.mesh("ring", faceUp(ring(0.21, 0.26, 48)), "glow.interact", { p: [0, 0.0145, 0] });
        b.add(faceUp(ring(0.05, 0.07, 32)), "glow.interact", { p: [0, 0.0145, 0] });
        const pin = b.part("pin", { p: [0, 1, 0] });
        const badge = c.m("badge", M(3112920, "gloss"));
        pin.add(extrude(pinShape(0.11, 0.19), 0.03, { bevel: 8e-3 }), badge);
        for (const s of [-1, 1]) {
          pin.add(s > 0 ? faceZ(cyl(0.075, 4e-3, 32)) : faceZ(cyl(0.075, 4e-3, 32)).rotateY(PI), "paint.white", { p: [0, 0.19, s * 0.023] });
          pin.add(sphere(0.012, 10, 8).scale(1, 1, 0.4), badge, { p: [0, 0.235, s * 0.027] });
          pin.add(rbox(0.02, 0.065, 6e-3, 4e-3), badge, { p: [0, 0.172, s * 0.027] });
        }
        pin.mark("press", [0, 0.19, 0.03]);
        pin.mark("label", [0, 0.19, 0.028]);
        return;
      }
      if (v === "trailSign") {
        const wood = c.m("wood");
        b.add(blob([0.16, 0.08, 0.16], { seed: c.seed, amp: 0.15, detail: 1 }), "stone.dark", { p: [0, 0.01, 0] });
        b.add(rbox(0.09, 1.75, 0.09, 0.012), wood, { p: [0, 0.875, 0] });
        b.add(lathe([[0, 0], [0.075, 0], [0.075, 0.015], [0, 0.07]], 4, 0).rotateY(PI / 4), "wood.dark", { p: [0, 1.75, 0] });
        const boards = [
          [1.56, 1, 0.25, c.param("text", "Lake 1 km"), "label"],
          [1.33, -1, -0.35, c.param("text2", "Summit 3 km"), "label2"],
          [1.1, 1, -0.5, c.param("text3", "Visitors"), "label3"]
        ];
        for (const [y, dir, yaw, text, name] of boards) {
          const L = 0.62;
          const H = 0.2;
          const pts = [[0.045, -H / 2], [L - 0.1, -H / 2], [L, 0], [L - 0.1, H / 2], [0.045, H / 2]];
          const mir = (q) => dir > 0 ? q : q.map(([x, yy]) => [-x, yy]).reverse();
          const bb = b.at({ p: [0, y, 0], r: [0, yaw, 0] });
          bb.add(extrude(roundShape(mir(pts), 0.01), 0.026, { bevel: 4e-3 }), "wood.dark", { p: [0, 0, -0.013] });
          const k = 0.016;
          const inner = [[0.045 + k, -H / 2 + k], [L - 0.1 - k * 0.4, -H / 2 + k], [L - k * 2.2, 0], [L - 0.1 - k * 0.4, H / 2 - k], [0.045 + k, H / 2 - k]];
          const face = () => extrude(roundShape(mir(inner), 6e-3), 3e-3, { bevel: 1e-3 });
          bb.add(face(), "wood.light", { p: [0, 0, 0.0165] });
          bb.add(face(), "wood.light", { p: [0, 0, -0.0195] });
          labelPlate(bb.at({ p: [dir * 0.29, 0, 0.0206] }), { w: 0.4, h: 0.15, text, bg: "#e9d6ad", fg: "#2a1c10", plate: false, name });
          for (const s of [-1, 1]) bb.add(sphere(7e-3, 8, 6).scale(1, 1, 0.5), "metal.dark", { p: [dir * 0.07, s * 0.07, 0.0205] });
        }
        b.mark("press", [0, 1.33, 0.05]);
        return;
      }
      if (v === "roomName") {
        b.add(rbox(0.37, 0.15, 4e-3, 19e-4), c.m("post"), { p: [0, 0.06, 2e-3] });
        for (const x of [-0.177, 0.177]) for (const y of [-0.067, 0.067]) b.add(faceZ(cyl(4e-3, 2e-3, 8)), "metal.chrome", { p: [x, 0.06 + y, 4e-3] });
        b.add(rbox(0.34, 0.12, 0.012, 5e-3), c.m("post"), { p: [0, 0.06, 0.01] });
        b.add(rbox(0.3, 0.09, 4e-3, 3e-3), c.m("plate"), { p: [0.012, 0.06, 0.017] });
        labelPlate(b.at({ p: [0.03, 0.06, 0.0192] }), { w: 0.24, h: 0.07, text: c.param("text", "Meeting Room 2"), bg: "#ffffff", fg: "#1e1f24", plate: false });
        b.add(faceZ(cyl(0.028, 8e-3, 24)), "paint.primary", { p: [-0.125, 0.06, 0.016] });
        b.add(torus(0.03, 3e-3, 6, 24), "glow.interact", { p: [-0.125, 0.06, 0.02] });
        b.add(rbox(0.016, 0.026, 2e-3, 1e-3), "paint.white", { p: [-0.125, 0.057, 0.0245] });
        b.add(sphere(3e-3, 6, 4), "paint.white", { p: [-0.125, 0.075, 0.0245] });
        b.mark("press", [-0.125, 0.06, 0.024]);
        return;
      }
      b.add(lathe([[0, 0], [0.17, 0], [0.17, 0.014], [0.13, 0.034], [0.04, 0.046], [0, 0.046]], 32, 40), "metal.dark");
      b.add(rod([0, 0.04, 0], [0, 0.86, 0], 0.03, 0.03, 18), c.m("post"));
      for (const y of [0.046, 0.45, 0.84]) b.add(lathe([[0, 0], [0.038, 0], [0.04, 8e-3], [0.04, 0.018], [0.036, 0.026], [0, 0.026]], 20, 40), c.m("frame"), { p: [0, y, 0] });
      b.add(rbox(0.08, 0.06, 0.06, 0.012), c.m("frame"), { p: [0, 0.89, -0.01] });
      const pl = b.at({ p: [0, 0.96, 0], r: [-0.6, 0, 0] });
      pl.add(rbox(0.52, 0.36, 0.02, 6e-3), c.m("frame"), { p: [0, 0, -0.01] });
      pl.add(rbox(0.49, 0.33, 4e-3, 2e-3), M(1976890, "satin"), { p: [0, 0, 2e-3] });
      labelPlate(pl.at({ p: [0, 0.098, 41e-4] }), { w: 0.46, h: 0.1, text: c.param("text", "T. rex"), bg: "#f4efe2", fg: "#1e1f24", plate: false });
      labelPlate(pl.at({ p: [-0.04, -0.055, 41e-4] }), { w: 0.38, h: 0.18, text: c.param("text2", "Late Cretaceous\n68 million yrs"), bg: "#f4efe2", fg: "#3a3f4a", plate: false, name: "label2" });
      button(pl.at({ p: [0.2, -0.11, 4e-3] }), { r: 0.018, look: "paint.accent", base: "plastic.dark" });
      letters(pl, [[0.2, -0.05, 5e-3, 0.032]], "I", "paint.white", { depth: 1e-3 });
    }
  },
  waypointMarker: {
    desc: 'Waypoint marker: floating glowing down-arrow (0.34 m, one clean bevelled extrusion) over a glowing floor ring, or a flat floor arrow centred on a ring with three outlined chevrons ahead pointing +Z. Part "arrow" pivots at its centre ("pivot" anchor): animate state bob (hover) and spin (rotation.y) so the flat arrow reads from every side; state active false = reached: rings and chevrons turn green and a check mark replaces the arrow',
    category: "game",
    tags: ["waypoint", "arrow", "marker", "goal", "objective", "navigation", "here", "ring"],
    variants: ["down", "flat"],
    slots: { arrow: "paint.accent", band: "paint.white", base: "plastic.dark" },
    anchors: ["arrow", "ring", "pivot"],
    heroScale: 1,
    states: {
      bob: {
        desc: "arrow hover offset 0..1 (down variant; animate with a sine)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          var _a;
          const a = obj.getObjectByName("arrow");
          if (a && obj.userData.variant !== "flat") a.position.y = ((_a = a.userData).y0 ?? (_a.y0 = a.position.y)) + 0.08 * Number(v);
        }
      },
      spin: {
        desc: "arrow rotation about Y in radians (down variant; animate it)",
        default: 0.5,
        range: [0, 6.2832],
        apply: (obj, v) => {
          const a = obj.getObjectByName("arrow");
          if (a && obj.userData.variant !== "flat") a.rotation.y = Number(v);
        }
      },
      active: {
        desc: "true = cyan / yellow glow, pointing; false = reached: rings and chevrons turn green and a check mark shows",
        default: true,
        apply: (obj, v) => {
          const on = !!v;
          for (const n of ["ring", "ring2", "chevrons", "chevron2", "chevron3"]) if (obj.getObjectByName(n)) setLook(obj, n, glow(on ? WP.on : WP.done));
          const h = obj.getObjectByName("arrowHead");
          if (h) h.visible = on;
          const k = obj.getObjectByName("check");
          if (k) k.visible = !on;
        }
      }
    },
    gallery: { flat: { variant: "flat" }, reached: { state: { active: false } }, flatReached: { variant: "flat", state: { active: false } } },
    build(c) {
      const b = c.b;
      const checkShape = (k) => roundShape(
        [[-0.04, -0.1], [0.15, 0.12], [0.11, 0.16], [-0.04, -0.02], [-0.11, 0.05], [-0.15, 0.01]].map(([x, y]) => [x * k, (y + 0.02) * k]),
        [0.02 * k, 0.018 * k, 0.018 * k, 0.012 * k, 0.018 * k, 0.018 * k],
        8
      );
      const arrow = (len, w, head2, headW) => roundShape(
        [[-w / 2, 0], [w / 2, 0], [w / 2, len - head2], [headW / 2, len - head2], [0, len], [-headW / 2, len - head2], [-w / 2, len - head2]],
        [w * 0.25, w * 0.25, w * 0.15, w * 0.2, w * 0.18, w * 0.2, w * 0.15],
        8
      );
      const ex = { bevelSegs: 4, curveSegs: 24 };
      if (c.variant === "flat") {
        b.add(lathe([[0, 0], [0.2, 0], [0.2, 4e-3], [0, 4e-3]], 40, 40), c.m("base"));
        b.mesh("ring", faceUp(ring(0.15, 0.185, 48)), glow(WP.on), { p: [0, 45e-4, 0] });
        const ar = b.part("arrow", { p: [0, 0, 0] });
        b.mark("pivot", [0, 0.01, 0]);
        const head2 = ar.part("arrowHead");
        const shp = arrow(0.34, 0.1, 0.15, 0.27);
        const flatArrow = (depth, bevel) => faceUp(extrude(shp, depth, { bevel, ...ex }).translate(0, -0.17, 0)).rotateY(PI);
        head2.add(flatArrow(8e-3, 4e-3), c.m("arrow"), { p: [0, 9e-3, 0] });
        head2.add(flatArrow(2e-3, 9e-3), c.m("band"), { p: [0, 6e-3, 0] });
        const ck2 = ar.part("check", { p: [0, 0.01, 0] });
        ck2.add(faceUp(extrude(checkShape(1.1), 8e-3, { bevel: 4e-3, ...ex })).rotateY(PI), glow(WP.done));
        ck2.add(faceUp(extrude(checkShape(1.1), 2e-3, { bevel: 9e-3, ...ex })).rotateY(PI), "paint.white", { p: [0, -4e-3, 0] });
        const chev = (o) => roundShape([[-0.12 - o, -o * 0.6], [0, 0.085 - o * 1.4], [0.12 + o, -o * 0.6], [0.12 + o, 0.045 + o * 1.1], [0, 0.13 + o * 1.4], [-0.12 - o, 0.045 + o * 1.1]], [0.012, 0.02, 0.012, 0.01, 0.01, 0.01], 6);
        const cs = chev(0);
        const outline = () => faceUp(extrude(chev(0.012), 3e-3, { bevel: 1e-3, ...ex })).rotateY(PI);
        ["chevrons", "chevron2", "chevron3"].forEach((n, i) => {
          const z = 0.27 + i * 0.13;
          b.add(outline(), "ink", { p: [0, 1e-3, z] });
          b.mesh(n, faceUp(extrude(cs, 5e-3, { bevel: 2e-3, ...ex })).rotateY(PI), glow(WP.on), { p: [0, 8e-3, z] });
        });
        return;
      }
      b.add(lathe([[0, 0], [0.34, 0], [0.34, 8e-3], [0.33, 0.012], [0, 0.012]], 48, 40), c.m("base"));
      b.mesh("ring", faceUp(ring(0.24, 0.3, 56)), glow(WP.on), { p: [0, 0.0125, 0] });
      b.mesh("ring2", faceUp(ring(0.09, 0.11, 40)), glow(WP.on), { p: [0, 0.0125, 0] });
      const ay = 0.82;
      const arP = b.part("arrow", { p: [0, ay, 0] });
      b.mark("pivot", [0, ay + 0.17, 0]);
      const head = arP.part("arrowHead");
      const g = extrude(arrow(0.34, 0.11, 0.16, 0.28), 0.044, { bevel: 5e-3, ...ex });
      g.translate(0, 0, -0.022).rotateZ(PI).translate(0, 0.34, 0);
      head.add(g, M(16758784, "glow"));
      const ck = arP.part("check", { p: [0, 0.17, 0] });
      const gk = extrude(checkShape(1.25), 0.04, { bevel: 5e-3, ...ex });
      gk.translate(0, 0, -0.02);
      ck.add(gk, glow(WP.done));
    }
  },
  checkpointFlag: {
    desc: 'Checkpoint flag on a 57 cm weighted rubber base with a steel cone collar: pennant (1.85 m pole, 74 cm rippled two-tone triangle with a dark hoist band), rippled checkered race flag, or 3 m balloon-course pylon (braced tripod, marker ball, striped banner held flat between a top crossbar and a bottom batten). Anchor "top" at the finial',
    category: "game",
    tags: ["flag", "checkpoint", "goal", "finish", "race", "pennant", "checkered", "course", "marker"],
    variants: ["pennant", "checkered", "balloonCourse"],
    slots: { flag: "fabric.primary", flag2: "fabric.light", pole: "metal.steel", base: "rubber.black", accent: "paint.accent" },
    anchors: ["top"],
    heroScale: 1,
    gallery: { checkered: { variant: "checkered" }, balloonCourse: { variant: "balloonCourse" } },
    build(c) {
      const b = c.b;
      const pole = c.m("pole");
      if (c.variant === "balloonCourse") {
        const H = 2.9;
        for (let i = 0; i < 3; i++) {
          const a = i / 3 * TAU + 0.5;
          b.add(rod([Math.cos(a) * 0.45, 0.025, Math.sin(a) * 0.45], [Math.cos(a) * 0.04, 0.5, Math.sin(a) * 0.04], 0.033, 0.03, 12), "metal.dark");
          b.add(rbox(0.14, 0.04, 0.14, 0.01), c.m("base"), { p: [Math.cos(a) * 0.45, 0.02, Math.sin(a) * 0.45] });
        }
        b.add(cyl(0.06, 0.12, 16), "metal.dark", { p: [0, 0.43, 0] });
        b.add(rod([0, 0.5, 0], [0, H, 0], 0.028, 0.022, 12), pole);
        b.add(cyl(0.032, 0.03, 14), "metal.dark", { p: [0, H - 5e-3, 0] });
        b.add(rod([0, H + 0.025, 0], [0, H + 0.1, 0], 3e-3, 3e-3, 5), "ink");
        b.add(lathe([[0, 0], [0.012, 4e-3], [6e-3, 0.014], [0.03, 0.03], [0.12, 0.09], [0.17, 0.17], [0.18, 0.24], [0.15, 0.32], [0.08, 0.37], [0, 0.385]], 28, 80), M(16742938, "gloss"), { p: [0, H + 0.095, 0] });
        b.add(lathe([[0, 0], [0.12, 0.09], [0.17, 0.17], [0.18, 0.24], [0.15, 0.32], [0.08, 0.37], [0, 0.385]].map(([r, y]) => [r * 1.004, y]).slice(3, 5), 28, 0), "paint.white", { p: [0, H + 0.095, 0] });
        b.mark("top", [0, H + 0.38, 0]);
        const ty = H - 0.1;
        const by = ty - 1.42;
        b.add(rod([0, ty, 0], [0.78, ty, 0], 0.016, 0.016, 10), pole);
        b.add(rod([0, ty - 0.36, 0], [0.42, ty - 0.014, 0], 0.014, 0.014, 8), pole);
        b.add(sphere(0.024, 10, 8), c.m("accent"), { p: [0.79, ty, 0] });
        b.add(rod([0, by, 0], [0.74, by, 0], 0.012, 0.012, 8), pole);
        b.add(sphere(0.018, 8, 6), c.m("accent"), { p: [0.75, by, 0] });
        for (const x of [0.06, 0.39, 0.72]) b.add(torus(0.02, 4e-3, 5, 12).rotateY(PI / 2), "metal.chrome", { p: [x, ty, 0] });
        for (let k = 0; k < 6; k++) {
          const y = ty - 0.12 - k * 0.24;
          b.add(torus(0.03, 5e-3, 6, 14).rotateX(PI / 2), "metal.chrome", { p: [0, y, 0] });
          b.add(rod([0.03, y, 0], [0.058, y, 0], 4e-3, 4e-3, 5), "ink");
        }
        cloth(b.at({ p: [0.39, ty - 0.015, 0] }), { w: 0.66, h: 1.39, look: c.m("flag"), look2: c.m("flag2"), stripes: 5, bands: true, wave: 0.012, waves: 2, res: [10, 16], seed: c.seed, trim: c.m("accent") });
        return;
      }
      b.add(lathe([[0, 0], [0.28, 0], [0.285, 0.018], [0.265, 0.065], [0.11, 0.095], [0, 0.095]], 40, 40), c.m("base"));
      b.add(torus(0.262, 9e-3, 6, 48).rotateX(PI / 2), c.m("accent"), { p: [0, 0.058, 0] });
      b.add(lathe([[0, 0], [0.11, 0], [0.11, 0.012], [0.035, 0.2], [0.022, 0.22], [0, 0.22]], 24, 40), "metal.steel", { p: [0, 0.09, 0] });
      b.add(rod([0, 0.28, 0], [0, 1.82, 0], 0.017, 0.014, 12), pole);
      b.add(lathe([[0.016, 0], [0.026, 0], [0.03, 0.01], [0.027, 0.018], [0.027, 0.082], [0.03, 0.09], [0.026, 0.1], [0.016, 0.1]], 20, 50), c.m("accent"), { p: [0, 0.3, 0] });
      b.add(torus(0.028, 4e-3, 6, 20).rotateX(PI / 2), "metal.steel", { p: [0, 0.35, 0] });
      b.add(sphere(0.028, 14, 10), "metal.gold", { p: [0, 1.845, 0] });
      b.mark("top", [0, 1.873, 0]);
      const top = 1.78;
      const wave = (u, vv) => Math.sin(u * PI * 3 + vv * 0.6) * 0.016 * Math.min(1, u * 2.5);
      if (c.variant === "checkered") {
        const W = 0.62;
        const Hh2 = 0.44;
        const fn2 = (u, vv) => [0.018 + u * W * 0.97, top - vv * Hh2 - u * 0.025, wave(u, vv)];
        const nu = 24;
        const nv = 12;
        b.add(surface(nu, nv, fn2, { keep: (i, j) => (Math.floor(i / 3) + Math.floor(j / 2)) % 2 === 0 }), doubleSided("ink"));
        b.add(surface(nu, nv, fn2, { keep: (i, j) => (Math.floor(i / 3) + Math.floor(j / 2)) % 2 === 1 }), doubleSided("paint.white"));
        for (const y of [top - 0.01, top - Hh2 + 0.01]) b.add(torus(0.019, 4e-3, 6, 14).rotateX(PI / 2), "metal.chrome", { p: [0, y, 0] });
        return;
      }
      const L = 0.74;
      const Hh = 0.44;
      const fn = (u, vv) => {
        const half = Hh / 2 * (1 - u * 0.96);
        return [0.018 + u * L, top - Hh / 2 + (vv - 0.5) * 2 * half - u * 0.03, wave(u, vv)];
      };
      b.add(surface(28, 4, fn, { keep: (i) => i >= 3 }), doubleSided(c.m("flag")));
      b.add(surface(28, 4, fn, { keep: (i) => i < 3 }), doubleSided(c.m("flag2", "fabric.dark")));
      for (const y of [top - 0.02, top - Hh + 0.02]) b.add(torus(0.019, 4e-3, 6, 14).rotateX(PI / 2), "metal.chrome", { p: [0, y, 0] });
    }
  },
  collectible: {
    desc: 'Game collectible pickup (8-20 cm, upright, faces +Z): gold coin, faceted gem, cute star, heart, trophy or skeleton key. Content in part "spin" pivoting at the centre (state spin = rotation.y), "pivot" anchor at the centre',
    category: "game",
    tags: ["collectible", "pickup", "coin", "gem", "star", "heart", "trophy", "key", "reward", "loot"],
    variants: ["coin", "gem", "star", "heart", "trophy", "key"],
    slots: { gold: "metal.gold", gem: "glow.interact", accent: "ink" },
    anchors: ["pivot"],
    heroScale: 1.6,
    states: {
      spin: {
        desc: "rotation about the vertical axis (radians; animate it)",
        default: 0.35,
        range: [0, 6.2832],
        apply: (obj, v) => {
          const s = obj.getObjectByName("spin");
          if (s) s.rotation.y = Number(v);
        }
      }
    },
    gallery: { gem: { variant: "gem" }, star: { variant: "star" }, heart: { variant: "heart" }, trophy: { variant: "trophy" }, key: { variant: "key" } },
    build(c) {
      const b = c.b;
      const gold = c.m("gold");
      const v = c.variant;
      const cy = { coin: 0.042, gem: 0.04, star: 0.056, heart: 0.05, trophy: 0.1, key: 0.065 }[v] ?? 0.05;
      const s = b.part("spin", { p: [0, cy, 0] });
      b.mark("pivot", [0, cy, 0]);
      if (v === "coin") {
        s.add(lathe([[0, -3e-3], [0.029, -3e-3], [0.031, -48e-4], [0.039, -48e-4], [0.042, -2e-3], [0.042, 2e-3], [0.039, 48e-4], [0.031, 48e-4], [0.029, 3e-3], [0, 3e-3]], 48, 40).rotateX(PI / 2), gold);
        for (const z of [1, -1]) s.add(extrude(starShape(0.02, 9e-3), 3e-3, { bevel: 8e-4, bevelSegs: 3 }), gold, { p: [0, 0, z * 4e-3], r: [0, z > 0 ? 0 : PI, 0] });
        return;
      }
      if (v === "gem") {
        const g = faceted(lathe([[0, -0.04], [0.0435, 5e-4], [0.044, 6e-3], [0.03, 0.02], [0, 0.021]], 16, 0));
        tint(g, () => 1);
        const gp = g.getAttribute("position");
        const gc = g.getAttribute("color");
        for (let t = 0; t < gp.count; t += 3) {
          const mx = gp.getX(t) + gp.getX(t + 1) + gp.getX(t + 2);
          const my = gp.getY(t) + gp.getY(t + 1) + gp.getY(t + 2);
          const mz = gp.getZ(t) + gp.getZ(t + 1) + gp.getZ(t + 2);
          const k = Math.floor((Math.atan2(mz, mx) + PI) / TAU * 16 + 0.5);
          const f = my < 0 ? [1.25, 0.8, 1.05, 0.7][k % 4] : 1.08;
          for (let q = 0; q < 3; q++) gc.setXYZ(t + q, f, f, f);
        }
        s.add(g, c.m("gem", M(3655935, "gem")));
        return;
      }
      if (v === "star") {
        s.add(pillow(starShape(0.064, 0.032), 0, 0, 0.022), M(16765498, "gloss"));
        for (const x of [-0.011, 0.011]) s.add(ellipsoid(45e-4, 85e-4, 4e-3, 10, 8), c.m("accent"), { p: [x, 6e-3, 0.0195] });
        for (const x of [-0.0125, 95e-4]) s.add(sphere(16e-4, 6, 4), "paint.white", { p: [x, 95e-4, 0.0228] });
        return;
      }
      if (v === "heart") {
        s.add(pillow(heartShape(0.1), 0, 0.052, 0.018), M(16726876, "gloss"), { p: [0, -0.046, 0] });
        return;
      }
      if (v === "trophy") {
        s.add(rbox(0.09, 0.03, 0.07, 6e-3), "wood.dark", { p: [0, -0.085, 0] });
        s.add(rbox(0.05, 0.016, 2e-3, 8e-4), gold, { p: [0, -0.085, 0.0355] });
        s.add(lathe([[0, -0.07], [0.03, -0.07], [0.028, -0.062], [8e-3, -0.055], [6e-3, -0.02], [0.012, -0.01], [0.04, 0.02], [0.046, 0.078], [0.0445, 0.081], [0.042, 0.078], [0.039, 0.055], [0.03, 0.036], [0.016, 0.026], [0, 0.023]], 40, 60), gold);
        for (const sx of [-1, 1]) {
          const path = [[0.041, 0.07], [0.058, 0.073], [0.068, 0.06], [0.064, 0.042], [0.05, 0.03], [0.036, 0.024]].map(([x, y]) => [sx * x, y, 0]);
          s.add(sweep(path, 42e-4, { seg: 18, radial: 8, caps: "round" }), gold);
        }
        s.add(lathe([[0, 0], [0.016, 0], [0.016, 2e-3], [0, 2e-3]], 24, 40).rotateX(PI / 2).translate(0, 0, 0.0415), M(1845850, "gloss"), { p: [0, 0.048, 0] });
        s.add(extrude(starShape(0.012, 5e-3), 2e-3, { bevel: 6e-4 }), gold, { p: [0, 0.048, 0.0445], r: [0.1, 0, 0] });
        return;
      }
      s.add(torus(0.022, 6e-3, 8, 24), gold, { p: [0, 0.035, 0] });
      s.add(rod([0, 0.012, 0], [0, -0.06, 0], 45e-4, 45e-4, 10), gold);
      for (const y of [8e-3, -2e-3]) s.add(torus(55e-4, 2e-3, 5, 12).rotateX(PI / 2), gold, { p: [0, y, 0] });
      s.add(rbox(0.016, 9e-3, 5e-3, 15e-4), gold, { p: [9e-3, -0.052, 0] });
      s.add(rbox(0.012, 7e-3, 5e-3, 15e-4), gold, { p: [7e-3, -0.038, 0] });
    }
  },
  prizeAward: {
    desc: "Prizes: sitting teddy bear (0.3 m, flat-shaded plush with bow), giant prize plush (0.85 m, pink with heart), ribbon rosette, gold medal on a ribbon, or star badge. Upright, front +Z",
    category: "game",
    tags: ["prize", "plush", "teddy", "reward", "medal", "rosette", "ribbon", "badge", "award", "carnival"],
    variants: ["teddy", "giantPlush", "rosette", "medal", "starBadge"],
    slots: { fur: "paper.kraft", light: "fabric.light", ribbon: "fabric.primary", ribbon2: "fabric.secondary", gold: "metal.gold" },
    anchors: ["top"],
    heroScale: 1.2,
    gallery: { giantPlush: { variant: "giantPlush" }, rosette: { variant: "rosette" }, medal: { variant: "medal" }, starBadge: { variant: "starBadge" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const gold = c.m("gold");
      if (v === "teddy" || v === "giantPlush") {
        const giant = v === "giantPlush";
        const s = giant ? 2.8 : 1;
        teddy(b.at({ s }), giant ? c.m("fur", M(15902659, "cloth")) : c.m("fur"), c.m("light"), giant ? c.m("ribbon2") : c.m("ribbon"), c.seed, giant);
        b.mark("top", [0, 0.29 * s, 0]);
        return;
      }
      if (v === "rosette") {
        const cy2 = 0.13;
        for (const [r0, r1, z, look, n] of [[0.024, 0.062, -4e-3, c.m("ribbon"), 22], [0.022, 0.046, 0, c.m("light"), 18]]) {
          b.add(
            surface(n * 4, 2, (u, vv) => {
              const a = u * TAU;
              const r = r0 + (r1 - r0) * vv;
              return [Math.cos(a) * r, cy2 + Math.sin(a) * r, z + Math.sin(u * n * TAU) * 4e-3 * vv];
            }, { closedU: true }),
            doubleSided(look)
          );
        }
        for (const sx of [-1, 1]) {
          const sh = roundShape([[-0.016, 0], [0.016, 0], [0.016, -0.12], [0, -0.105], [-0.016, -0.12]], 2e-3);
          b.add(extrude(sh, 2e-3, { bevel: 5e-4 }), c.m("ribbon"), { p: [sx * 0.012, cy2, -8e-3], r: [0, 0, sx * 0.28] });
        }
        b.add(faceZ(cyl(0.025, 6e-3, 24)), gold, { p: [0, cy2, 0] });
        letters(b, [[0, cy2, 72e-4, 0.024]], "1", c.m("ribbon"), { depth: 2e-3 });
        b.mark("top", [0, cy2 + 0.062, 0]);
        return;
      }
      if (v === "medal") {
        const cy2 = 0.038;
        b.add(lathe([[0, -3e-3], [0.034, -3e-3], [0.036, 0], [0.034, 3e-3], [0.028, 3e-3], [0, 25e-4]], 32, 40).rotateX(PI / 2), gold, { p: [0, cy2, 0] });
        b.add(extrude(starShape(0.018, 8e-3), 2e-3, { bevel: 6e-4 }), gold, { p: [0, cy2, 3e-3] });
        b.add(torus(6e-3, 15e-4, 5, 12), gold, { p: [0, cy2 + 0.04, 0] });
        for (const sx of [-1, 1]) {
          const strip = b.at({ p: [sx * 4e-3, cy2 + 0.045, -2e-3], r: [0, 0, -sx * 0.32] });
          strip.add(rbox(0.012, 0.15, 15e-4, 6e-4), c.m("ribbon"), { p: [-sx * 0, 0.075, 0] });
          strip.add(rbox(6e-3, 0.15, 16e-4, 6e-4), c.m("light"), { p: [-sx * 9e-3, 0.075, 0] });
          strip.add(rbox(6e-3, 0.15, 16e-4, 6e-4), c.m("ribbon2"), { p: [sx * 9e-3, 0.075, 0] });
        }
        b.mark("top", [0, 0.2, 0]);
        return;
      }
      const cy = 0.04;
      b.add(extrude(starShape(0.038, 0.018), 4e-3, { bevel: 15e-4 }), gold, { p: [0, cy, 0] });
      for (let i = 0; i < 5; i++) {
        const a = PI / 2 + i * TAU / 5;
        b.add(sphere(45e-4, 10, 8), gold, { p: [Math.cos(a) * 0.039, cy + Math.sin(a) * 0.039, 0] });
      }
      b.add(faceZ(cyl(0.016, 3e-3, 24)), M(1976922, "satin"), { p: [0, cy, 25e-4] });
      b.add(extrude(starShape(0.01, 45e-4), 12e-4, { bevel: 3e-4 }), M(16777215, "gloss"), { p: [0, cy, 62e-4] });
      b.add(rod([-0.02, cy, -45e-4], [0.02, cy, -45e-4], 12e-4, 12e-4, 6), "metal.steel");
      b.mark("top", [0, cy + 0.04, 0]);
    }
  },
  patienceBar: {
    desc: 'Overhead patience / mood billboard for NPC customers, faces +Z, attaches at its bottom ("overhead"): bar (0.36 m, clock icon + 5 cm fill green > amber > red), 23 cm emoji face with a mini bar, or speech bubble with big order icons and a bar inside. States patience 0..1 and mood (auto from patience)',
    category: "game",
    tags: ["patience", "mood", "timer", "customer", "emoji", "speech bubble", "order", "billboard", "hud"],
    variants: ["bar", "emoji", "speech"],
    slots: { frame: "plastic.white", rim: "paint.accent" },
    anchors: ["overhead"],
    budget: "medium",
    params: { items: "speech variant: comma list of icons (burger, fries, soda, iceCream, coffee, cocktail, sushi, hotdog)" },
    heroScale: 1,
    states: {
      patience: {
        desc: "remaining patience 0..1",
        default: 0.7,
        range: [0, 1],
        apply: (obj, v) => {
          applyPatience(obj, Number(v));
          applyMood(obj, String(obj.userData.states?.mood ?? "auto"), Number(v));
        }
      },
      mood: {
        desc: "emoji expression; auto follows patience",
        default: "auto",
        values: ["auto", "happy", "neutral", "angry"],
        apply: (obj, v) => applyMood(obj, String(v), Number(obj.userData.states?.patience ?? 0.7))
      }
    },
    gallery: { low: { state: { patience: 0.2 } }, emoji: { variant: "emoji" }, angry: { variant: "emoji", state: { patience: 0.15 } }, speech: { variant: "speech", state: { patience: 0.4 } } },
    build(c) {
      const b = c.b;
      b.mark("overhead", [0, 0, 0]);
      const pointer = (y) => b.add(extrude(roundShape([[-0.02, y], [0.02, y], [0, 0]], 3e-3), 0.01, { bevel: 2e-3 }), c.m("frame"), { p: [0, 2e-3, 0] });
      if (c.variant === "emoji") {
        pointer(0.026);
        patience(b.at({ p: [0, 0.05, 0] }), 0.22, 0.05, c.m("frame"), false);
        const k = 1.75;
        const fy = 0.08 + 0.065 * k;
        const fe = b.at({ p: [0, fy, 0], s: k });
        fe.mesh("emojiFace", sphere(0.065, 32, 18).scale(1, 1, 0.19), M(16763955, "gloss"));
        fe.add(torus(0.065, 4e-3, 6, 48), c.m("rim"));
        const zf = 0.0122;
        const happy = fe.part("face:happy", { p: [0, 0, zf] });
        for (const s of [-1, 1]) happy.add(ellipsoid(7e-3, 0.011, 3e-3, 10, 6), "ink", { p: [s * 0.022, 0.016, 0] });
        happy.add(torus(0.028, 4e-3, 5, 16, PI).rotateZ(PI), "ink", { p: [0, -2e-3, 0] });
        const neutral = fe.part("face:neutral", { p: [0, 0, zf] });
        for (const s of [-1, 1]) neutral.add(ellipsoid(7e-3, 9e-3, 3e-3, 10, 6), "ink", { p: [s * 0.022, 0.014, 0] });
        neutral.add(rbox(0.036, 7e-3, 4e-3, 2e-3), "ink", { p: [0, -0.022, 0] });
        const angry = fe.part("face:angry", { p: [0, 0, zf] });
        for (const s of [-1, 1]) {
          angry.add(ellipsoid(7e-3, 8e-3, 3e-3, 10, 6), "ink", { p: [s * 0.022, 0.01, 0] });
          angry.add(rbox(0.026, 6e-3, 4e-3, 2e-3), "ink", { p: [s * 0.022, 0.03, -1e-3], r: [0, 0, -s * 0.45] });
        }
        angry.add(torus(0.024, 4e-3, 5, 16, PI), "ink", { p: [0, -0.034, 0] });
        return;
      }
      if (c.variant === "speech") {
        const items = itemList(c.param("items", void 0), ["coffee", "iceCream"]);
        const slot = 0.1;
        const w = slot * items.length + 0.06;
        const tail = 0.03;
        const h = 0.18;
        const zf = bubble(b, w, h, tail, c.m("frame"), c.m("rim"));
        patience(b.at({ p: [0, tail + 6e-3 + 0.026, zf + 0.0115] }), w - 0.06, 0.028, "plastic.grey", false);
        bubbleIcons(b, items, slot, tail + 6e-3 + 0.044 + 0.065, zf, 0.105, false);
        return;
      }
      pointer(0.03);
      patience(b.at({ p: [0, 0.08, 0] }), 0.36, 0.1, c.m("frame"), true);
    }
  },
  orderBubble: {
    desc: 'Customer order speech bubble (about 0.36 m wide for 3 items, one bubble colour with a thin accent rim) with 1-3 little 3D item icons centred on round slot badges inside the bubble: burger, fries, soda, iceCream, coffee, cocktail, sushi, hotdog (params.items or a preset variant). State served (0..3) puts saturated green tick badges (fixed depth, top right of each slot) on the first items; anchors slot0..N at the icons, "overhead" at the tail tip',
    category: "game",
    tags: ["order", "speech bubble", "customer", "restaurant", "food", "icon", "request", "ticket"],
    variants: ["burger", "iceCream", "cocktail", "sushi", "coffee", "hotdog"],
    slots: { bubble: "plastic.white", rim: "paint.accent" },
    anchors: ["overhead", "slot0"],
    budget: "medium",
    params: { items: `comma list of icons: ${ICON_NAMES.join(", ")}` },
    heroScale: 1.2,
    states: {
      served: {
        desc: "number of items already served (ticks), 0..3",
        default: 0,
        range: [0, 3],
        apply: (obj, v) => {
          for (let i = 0; i < 3; i++) {
            const t = obj.getObjectByName(`check${i}`);
            if (t) t.visible = i < Math.round(Number(v));
          }
        }
      }
    },
    gallery: {
      iceCream: { variant: "iceCream" },
      served: { state: { served: 3 } },
      cocktail: { variant: "cocktail", state: { served: 1 } },
      sushi: { variant: "sushi" },
      coffee: { variant: "coffee" },
      hotdog: { variant: "hotdog" }
    },
    build(c) {
      const b = c.b;
      const PRESET = {
        burger: ["burger", "fries", "soda"],
        iceCream: ["iceCream", "iceCream"],
        cocktail: ["cocktail", "cocktail"],
        sushi: ["sushi", "sushi", "soda"],
        coffee: ["coffee"],
        hotdog: ["hotdog", "soda"]
      };
      const items = itemList(c.param("items", void 0), PRESET[c.variant] ?? PRESET.burger);
      const slot = 0.1;
      const w = slot * items.length + 0.06;
      const tail = 0.035;
      const h = 0.15;
      const zf = bubble(b, w, h, tail, c.m("bubble"), c.m("rim"));
      b.mark("overhead", [0, 0, 0]);
      bubbleIcons(b, items, slot, tail + 6e-3 + h / 2, zf, 0.1, true);
    }
  }
};
function chalkBoard(b, wood, rnd) {
  const W = 0.62;
  const H = 0.82;
  const y0 = 0.05;
  const cy = y0 + H / 2;
  b.add(rbox(W, H, 0.03, 8e-3), wood, { p: [0, cy, 0.015] });
  b.add(rbox(W - 0.06, H - 0.06, 6e-3, 3e-3), M(2041378, "matte"), { p: [0, cy, 0.031] });
  b.add(rbox(W + 0.04, 0.03, 0.07, 8e-3), wood, { p: [0, y0 - 0.015 + 0.015, 0.035] });
  b.add(rbox(0.012, 0.05, 0.03, 4e-3), wood, { p: [-W / 2 + 0.05, y0 - 0.03 + 0.02, 0.02] });
  b.add(rbox(0.012, 0.05, 0.03, 4e-3), wood, { p: [W / 2 - 0.05, y0 - 0.03 + 0.02, 0.02] });
  b.add(rod([-0.1, y0 + 0.022, 0.045], [-0.03, y0 + 0.022, 0.05], 6e-3, 6e-3, 8), "paper.white");
  b.add(rbox(0.1, 0.022, 0.045, 4e-3), "wood.light", { p: [0.15, y0 + 0.026, 0.04] });
  b.add(rbox(0.1, 0.01, 0.045, 3e-3), M(4212816, "cloth"), { p: [0.15, y0 + 0.01 + 0, 0.04] });
  const chalk = M(15658724, "matte");
  const zg = 0.0355;
  const o = { rnd, depth: 2e-3 };
  letters(b, row(3, 0, cy + 0.33, zg, 0.06, 0.04), "301", chalk, o);
  labelPlate(b.at({ p: [-0.14, cy + 0.25, 0.0341] }), { w: 0.2, h: 0.05, text: "HOME", bg: "#1f2622", fg: "#eeeee4", plate: false, name: "label" });
  labelPlate(b.at({ p: [0.14, cy + 0.25, 0.0341] }), { w: 0.2, h: 0.05, text: "AWAY", bg: "#1f2622", fg: "#eeeee4", plate: false, name: "labelAway" });
  b.add(cbox(W - 0.12, 6e-3, 2e-3), chalk, { p: [0, cy + 0.215, zg], r: [0, 0, 0.01] });
  b.add(cbox(6e-3, H - 0.24, 2e-3), chalk, { p: [0, cy - 0.08, zg], r: [0, 0, -8e-3] });
  const prev = [[-0.14, ["301", "241", "181"]], [0.14, ["301", "260", "200"]]];
  for (const [x, vals] of prev) {
    vals.forEach((t, i) => {
      const y = cy + 0.16 - i * 0.07;
      letters(b, row(3, x, y, zg, 0.045, 0.03), t, chalk, o);
      b.add(cbox(0.11, 4e-3, 2e-3), chalk, { p: [x, y, zg + 12e-4], r: [0, 0, 0.12 + (rnd() - 0.5) * 0.1] });
    });
  }
  glyphs(b, "homeDigits", row(3, -0.14, cy - 0.15, zg, 0.09, 0.062), chalk, { rnd, depth: 2e-3 });
  glyphs(b, "awayDigits", row(3, 0.14, cy - 0.15, zg, 0.09, 0.062), chalk, { rnd, depth: 2e-3 });
  b.mark("display", [0, cy, zg]);
  b.mark("homeScore", [-0.14, cy - 0.15, zg]);
  b.mark("awayScore", [0.14, cy - 0.15, zg]);
}
function flipBoard(b, body, base) {
  b.add(rbox(0.52, 0.035, 0.18, 8e-3), base, { p: [0, 0.0175, 0] });
  const tilt = -0.18;
  const pnl = b.at({ p: [0, 0.035, -0.03], r: [tilt, 0, 0] });
  pnl.add(rbox(0.5, 0.27, 0.014, 6e-3), body, { p: [0, 0.135, 0] });
  pnl.add(rod([-0.23, 0.25, 0.012], [0.23, 0.25, 0.012], 4e-3, 4e-3, 8), "metal.chrome");
  const CARD = 0.088;
  const cells = { homeDigits: [], awayDigits: [] };
  [-0.125, 0.125].forEach((cx, side) => {
    for (const dx of [-0.047, 0.047]) {
      const x = cx + dx;
      pnl.add(rbox(CARD + 2e-3, 0.138, 25e-4, 4e-3), "paper.white", { p: [x, 0.165, 85e-4] });
      pnl.add(rbox(CARD, 0.14, 25e-4, 4e-3), "paint.white", { p: [x, 0.165, 0.0115] });
      pnl.add(cbox(CARD - 4e-3, 15e-4, 1e-3), "paint.dark", { p: [x, 0.165, 0.0132] });
      for (const s of [-1, 1]) pnl.add(torus(8e-3, 16e-4, 5, 12).rotateY(PI / 2), "metal.chrome", { p: [x + s * 0.025, 0.25, 0.012] });
      cells[side ? "awayDigits" : "homeDigits"].push([x, 0.165, 0.0137, 0.1]);
    }
  });
  pnl.add(rbox(0.05, 0.1, 4e-3, 4e-3), "paint.dark", { p: [0, 0.165, 9e-3] });
  pnl.add(rbox(0.03, 0.011, 3e-3, 3e-3), "paint.white", { p: [0, 0.165, 0.0115] });
  glyphs(pnl, "homeDigits", cells.homeDigits, "ink", { depth: 15e-4, t: 0.15 });
  glyphs(pnl, "awayDigits", cells.awayDigits, "ink", { depth: 15e-4, t: 0.15 });
  labelPlate(b.at({ p: [-0.125, 0.018, 0.0905] }), { w: 0.17, h: 0.026, text: "HOME", bg: "#ffffff", fg: "#1e1f24", plate: false, name: "label" });
  labelPlate(b.at({ p: [0.125, 0.018, 0.0905] }), { w: 0.17, h: 0.026, text: "GUEST", bg: "#ffffff", fg: "#1e1f24", plate: false, name: "labelAway" });
  pnl.mark("display", [0, 0.165, 0.014]);
  pnl.mark("homeScore", [-0.125, 0.165, 0.014]);
  pnl.mark("awayScore", [0.125, 0.165, 0.014]);
}
function quizLight(obj, sel, result) {
  for (let i = 0; i < 4; i++) {
    const on = i === sel;
    setLook(obj, `answerGlow${i}`, on ? result === "right" ? "glow.ok" : result === "wrong" ? "glow.bad" : "glow.interact" : M(3817290, "satin"));
  }
}
export {
  lib314a
};
