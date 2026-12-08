/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BufferAttribute, BufferGeometry, Shape, Vector3 } from "@iwsdk/core";
import { aim, basis, gripRot } from "../builder.js";
import { box, lathe, merge, rbox, rng, rod } from "../core.js";
import { cyl, ellipsoid, extrude, sphere, surface, sweep, torus } from "../geo.js";
import { colorMat, doubleSided, M } from "../look.js";
import { body } from "../parts/body.js";
import { labelPlate, screenFace, setLabel } from "../parts/controls.js";
import { wheel } from "../parts/mech.js";
const PI = Math.PI;
const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
function bx(b, w, h, d, look, p, r = 5e-3, rot) {
  b.add(rbox(w, h, d, Math.min(r, Math.min(w, h, d) * 0.45)), look, { p, r: rot });
}
function vis(obj, name, v) {
  obj.traverse((o) => {
    if (o.name === name) o.visible = v;
  });
}
function partLook(obj, name, look) {
  obj.traverse((o) => {
    if (o.name !== name) return;
    o.traverse((q) => {
      const m = q;
      if (m.isMesh) m.material = M(look);
    });
  });
}
function white(g) {
  if (!g.getAttribute("color")) g.setAttribute("color", new BufferAttribute(new Float32Array(g.getAttribute("position").count * 3).fill(1), 3));
  return g;
}
function rAt(pts, y) {
  if (y <= pts[0][1]) return pts[0][0];
  for (let i = 1; i < pts.length; i++) if (y <= pts[i][1]) return lerp(pts[i - 1][0], pts[i][0], (y - pts[i - 1][1]) / Math.max(1e-9, pts[i][1] - pts[i - 1][1]));
  return pts[pts.length - 1][0];
}
function fillGeo(pts, level, seg, inset = 2e-4, meniscus = true) {
  const y0 = pts[0][1];
  const y1 = pts[pts.length - 1][1];
  const yt = lerp(y0, y1, clamp(level));
  const out = [[0, y0]];
  for (const [r, y] of pts) {
    if (y >= yt) break;
    if (r - inset > 1e-5) out.push([r - inset, y]);
  }
  const rt = Math.max(1e-4, rAt(pts, yt) - inset);
  if (meniscus && rt > 12e-4 && yt - y0 > 4e-3) {
    const m = Math.min(22e-4, rt * 0.24);
    out.push([rt, yt], [rt, yt + m * 0.25], [rt * 0.93, yt - m * 0.3], [rt * 0.72, yt - m * 0.72], [rt * 0.38, yt - m * 0.94], [0, yt - m]);
  } else out.push([rt, yt], [0, yt]);
  return white(lathe(out, seg, 70));
}
const LIQ = {
  clear: 13625586,
  red: 14235198,
  pink: 15883426,
  orange: 15764004,
  yellow: 15912750,
  green: 4177762,
  blue: 3112934,
  purple: 8538326,
  amber: 12087326,
  blood: 9049120
};
const LIQ_NAMES = Object.keys(LIQ);
const liqLook = (c) => c === "clear" ? "liquid.water" : colorMat(LIQ[c] ?? LIQ.blue, "water");
function fillMesh(b, name, pts, level, look, seg = 14) {
  const m = b.mesh(name, fillGeo(pts, level, seg), look);
  m.userData.fill = { pts, seg };
  m.visible = level > 2e-3;
  m.castShadow = false;
  b.mark(name === "liquid" ? "surface" : `surface:${name}`, [0, lerp(pts[0][1], pts[pts.length - 1][1], level), 0]);
  return m;
}
function setFill(obj, v) {
  obj.traverse((o) => {
    const m = o;
    const d = m.userData?.fill;
    if (!m.isMesh || !d) return;
    m.geometry.dispose();
    m.geometry = fillGeo(d.pts, v, d.seg);
    m.visible = v > 2e-3;
    const s = m.parent?.getObjectByName(m.name === "liquid" ? "surface" : `surface:${m.name}`);
    if (s) s.position.y = m.position.y + lerp(d.pts[0][1], d.pts[d.pts.length - 1][1], clamp(v));
  });
}
function setLiqColor(obj, c) {
  obj.traverse((o) => {
    const m = o;
    if (m.isMesh && (m.userData?.fill || m.userData?.drop) && o.name.startsWith("liquid")) m.material = M(liqLook(c));
  });
}
const COLOR_STATE = (def) => ({
  desc: `liquid colour (${LIQ_NAMES.join(" / ")})`,
  default: def,
  values: LIQ_NAMES,
  apply: (obj, v) => setLiqColor(obj, String(v))
});
const FILL_STATE = (def, extra) => ({
  desc: "liquid level 0..1",
  default: def,
  range: [0, 1],
  apply: (obj, v) => {
    setFill(obj, clamp(Number(v)));
    extra?.(obj, clamp(Number(v)));
  }
});
function spoutBend(g, h, o) {
  const p = g.getAttribute("position");
  const wa = o.width ?? 0.7;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const t = clamp((y - (h - o.len)) / o.len);
    const a = Math.atan2(x, z);
    if (t <= 0 || Math.abs(a) >= wa) continue;
    const f = t * t * (3 - 2 * t) * Math.cos(a / wa * (PI / 2)) ** 2;
    const rr = Math.hypot(x, z);
    const k = rr > 1e-6 ? (rr + o.out * f) / rr : 1;
    p.setXYZ(i, x * k, y + o.up * f, z * k);
  }
  g.computeVertexNormals();
  return g;
}
function tubeShell(b, look, o) {
  const { r, h, wall: w } = o;
  const ri = r - w;
  const lip = o.lip ?? w * 0.9;
  const outer = [];
  const inner = [];
  if (o.bottom === "round") {
    for (let i = 0; i <= 6; i++) {
      const a = i / 6 * (PI / 2);
      outer.push([r * Math.sin(a), r - r * Math.cos(a)]);
      inner.push([ri * Math.sin(a), r - ri * Math.cos(a)]);
    }
  } else if (o.bottom === "cone") {
    const cl = o.cone ?? r * 2.4;
    outer.push([0, 0], [r * 0.18, 4e-4], [r * 0.9, cl * 0.92], [r, cl]);
    inner.push([0, w * 1.6], [ri * 0.9, cl * 0.92 + w * 0.3], [ri, cl + w * 0.3]);
  } else {
    outer.push([0, 0], [r * 0.94, 0], [r, w * 0.8]);
    inner.push([0, w * 1.8], [ri * 0.95, w * 1.8], [ri, w * 2.6]);
  }
  outer.push([r, h - lip * 1.6], [r + lip, h - lip * 0.5], [r + lip * 0.6, h], [ri, h]);
  inner.push([ri, h]);
  const g = lathe(outer, o.seg ?? 16, 40);
  if (o.spout) spoutBend(g, h, o.spout);
  b.add(g, look);
  return inner;
}
function hollowTube(b, look, outer, wall, seg = 14) {
  const wf = typeof wall === "number" ? () => wall : wall;
  const inner = outer.map(([r, y]) => [Math.max(2e-4, r - wf(y)), y]);
  b.add(lathe(outer.map(([r, y]) => [r, y]), seg, 40), look);
  return inner;
}
function band(rf, y0, y1, a0, a1, off = 3e-4, vseg = 0) {
  const seg = Math.max(2, Math.round((a1 - a0) / TAU * 40));
  const g = lathe([[rf(y0) + off, y0], [rf(y1) + off, y1]], seg, 0, a0, a1 - a0);
  if (vseg) {
    const step = TAU / vseg;
    const p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      const y = p.getY(i);
      const a = Math.atan2(x, z);
      const k = (a % step + step) % step - step / 2;
      const rr = rf(y) * (Math.cos(step / 2) / Math.cos(k)) + off;
      p.setXYZ(i, Math.sin(a) * rr, y, Math.cos(a) * rr);
    }
    g.computeVertexNormals();
  }
  return g;
}
function ticks(b, rf, y0, y1, n, look, major = 5, vseg = 16, wide = 0.3) {
  const mat = doubleSided(look);
  const th = Math.max(9e-4, rf(y0) * 0.05);
  for (let i = 0; i <= n; i++) {
    const y = lerp(y0, y1, i / n);
    const w = i % major === 0 ? wide : wide * 0.5;
    b.add(band(rf, y, y + th, -w / 2, w / 2, 3e-4, vseg), mat);
  }
}
function cork(r, h) {
  return lathe([[0, 0], [r * 0.82, 0], [r, h * 0.82], [r * 0.96, h], [0, h * 1.03]], 14, 40);
}
function screwCap(r, h) {
  const g = lathe([[0, 0], [r * 0.7, 0], [r, 0], [r, h * 0.9], [r * 0.94, h], [0, h]], 24, 40);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y > 5e-4 && y < h * 0.85 && Math.hypot(p.getX(i), p.getZ(i)) > r * 0.95) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      const f = 1 + 0.035 * Math.max(0, Math.cos(a * 12));
      p.setXYZ(i, p.getX(i) * f, y, p.getZ(i) * f);
    }
  }
  g.computeVertexNormals();
  return g;
}
function poly(pts) {
  const s = new Shape();
  pts.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y));
  s.closePath();
  return s;
}
const TUBES = {
  plain: { r: 8e-3, h: 0.15, bottom: "round" },
  stoppered: { r: 8e-3, h: 0.15, bottom: "round" },
  boiling: { r: 0.0125, h: 0.2, bottom: "round" },
  centrifuge: { r: 85e-4, h: 0.118, bottom: "cone" }
};
const CYLS = {
  ml10: { h: 0.13, r: 68e-4, n: 20, major: 2, foot: 0.0165 },
  ml100: { h: 0.25, r: 0.0145, n: 20, major: 2, foot: 0.036 },
  ml500: { h: 0.36, r: 0.029, n: 25, major: 5, foot: 0.06 }
};
const glassA = {
  testTube: {
    desc: "Grabbable test tube, 15 cm x 1.6 cm clear glass with a rounded bottom and a flared lip; stoppered (cork), boiling tube (20 cm x 2.5 cm) and conical centrifuge tube (12 cm, screw cap, graduations) variants; fill, liquid colour, bubbling and precipitate states. Fits testTubeRack slots",
    category: "lab",
    tags: ["test tube", "tube", "glass", "chemistry", "sample", "lab", "potion", "centrifuge", "boiling tube"],
    variants: ["plain", "stoppered", "boiling", "centrifuge"],
    slots: { glass: "glass.clear", cap: "plastic.secondary" },
    anchors: ["grip", "mouth", "spout", "surface", "inside"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.6,
    states: {
      fill: FILL_STATE(0.5, (obj, v) => {
        const fl = obj.userData.tube;
        if (!fl) return;
        const yt = lerp(fl.floor, fl.top, v);
        obj.traverse((o) => {
          if (o.userData.bub !== void 0) o.position.y = lerp(fl.floor + 4e-3, yt - 15e-4, o.userData.bub);
        });
        obj.userData.tubeFill = v;
        vis(obj, "bubbleSet", v > 0.04 && !!obj.userData.bubbling);
      }),
      color: COLOR_STATE("blue"),
      bubbling: {
        desc: "bubbles rising through the liquid (heating / reaction)",
        default: false,
        apply: (obj, v) => {
          obj.userData.bubbling = !!v;
          vis(obj, "bubbleSet", !!v && (obj.userData.tubeFill ?? 0.5) > 0.04);
        }
      },
      precipitate: {
        desc: "solid sediment settled in the bottom",
        default: false,
        apply: (obj, v) => vis(obj, "precipitate", !!v)
      },
      stand: {
        desc: "turned wooden single-tube foot the round-bottomed tube stands in (hide it in a rack or a hand; the centrifuge tube has its own skirt)",
        default: true,
        apply: (obj, v) => vis(obj, "stand", !!v)
      }
    },
    gallery: {
      stoppered: { variant: "stoppered", state: { color: "green", fill: 0.65 } },
      boiling: { variant: "boiling", state: { color: "orange", bubbling: true, fill: 0.55 } },
      centrifuge: { variant: "centrifuge", state: { color: "yellow", precipitate: true, fill: 0.7 } }
    },
    build(c) {
      const b = c.b;
      const t = TUBES[c.variant] ?? TUBES.plain;
      const { r, h } = t;
      const w = r > 0.01 ? 11e-4 : 8e-4;
      const glass = c.m("glass");
      const inner = tubeShell(b, glass, { r, h, wall: w, bottom: t.bottom, seg: 18, cone: r * 2.6 });
      b.add(torus(r + w * 0.55, w * 0.7, 5, 22).rotateX(PI / 2), "glass.tinted", { p: [0, h - w * 0.6, 0] });
      const top = c.variant === "centrifuge" ? h * 0.8 : h * 0.82;
      const pts = inner.filter(([, y]) => y < top).concat([[rAt(inner, top), top]]);
      fillMesh(b, "liquid", pts, 0.5, liqLook("blue"), 16);
      c.b.p.g.userData.tube = { floor: pts[0][1], top };
      const bs = b.part("bubbleSet");
      const rnd = rng(c.seed + 7);
      const ri = r - w;
      for (let i = 0; i < 7; i++) {
        const a = rnd() * TAU;
        const br = ri * (0.16 + rnd() * 0.12);
        const rr = i < 2 ? ri * 0.3 : ri - br * 1.15;
        const f = i < 2 ? 1 : 0.1 + i / 7 * 0.8;
        const bb = bs.part(`bubble${i}`, { p: [Math.sin(a) * rr, 0, Math.cos(a) * rr] });
        bb.add(sphere(br, 8, 6), "paint.white");
        bb.p.g.userData.bub = f;
      }
      bs.p.g.visible = false;
      const pr = b.part("precipitate");
      pr.add(fillGeo(inner, t.bottom === "cone" ? 0.1 : 0.07, 14, 4e-4, false), "paint.white");
      pr.p.g.visible = false;
      if (t.bottom === "round") {
        const st = b.part("stand");
        const ci = r + 5e-4;
        st.add(lathe([[ci, 0], [0.021, 0], [0.0222, 25e-4], [0.0215, 55e-4], [0.0165, 8e-3], [ci + 45e-4, 0.0125], [ci + 32e-4, 0.0168], [ci + 8e-4, 0.0172], [ci, 0.016], [ci, 0]], 24, 40), "wood.light");
        st.add(torus(0.0192, 11e-4, 5, 24).rotateX(PI / 2), "wood.dark", { p: [0, 62e-4, 0] });
      }
      if (c.variant === "stoppered") {
        b.add(cork(r * 1.12, 0.022), "paper.kraft", { p: [0, h - 0.012, 0] });
      } else if (c.variant === "centrifuge") {
        b.add(screwCap(r + w * 1.6, 0.014), c.m("cap"), { p: [0, h - 9e-3, 0] });
        const cl = r * 2.6;
        b.add(lathe([[r * 0.86, 0], [r * 0.9, 6e-4], [r * 0.88, cl * 0.42], [r * 0.6, cl * 0.56]], 18, 40), glass);
        b.add(torus(r * 0.88, 6e-4, 4, 18).rotateX(PI / 2), "glass.tinted", { p: [0, 6e-4, 0] });
        ticks(b, () => r, cl + 6e-3, h * 0.8, 12, "paint.white", 4, 18, 0.5);
        b.add(band(() => r, h * 0.5, h * 0.7, 0.42, 1.75, 35e-5, 18), doubleSided("paint.white"));
      }
      b.mark("inside", [0, pts[0][1], 0]);
      b.mark("grip", [0, h * 0.68, 0], gripRot([0, 1, 0], [0, 0, 1]));
      b.mark("mouth", [0, h, r], aim([0, 0.35, 1]));
      b.mark("spout", [0, h, r], aim([0, 0.35, 1]));
    }
  },
  petriDish: {
    desc: "Petri dish, 9 cm clear glass base with a loose lid (lid state lifts it open on its back edge), cream agar layer and colonies that grow with the culture state; variants culture (mixed coloured colonies), agar (fresh plate), empty and sample (soil sample specks and moulds)",
    category: "lab",
    tags: ["petri dish", "agar", "culture", "bacteria", "biology", "microscope", "lab", "sample", "plant doctor"],
    variants: ["culture", "agar", "empty", "sample"],
    slots: { glass: "glass.clear", agar: "food.vanilla" },
    anchors: ["inside", "lid"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 2,
    states: {
      lid: {
        desc: "lid opening 0..1 (0 = closed, 0.5 = standing on its back edge, 1 = turned over and lying upside down behind the dish)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          var _a;
          const l = obj.getObjectByName("lid");
          if (!l) return;
          const a = PI * clamp(Number(v));
          (_a = l.userData).y0 ?? (_a.y0 = l.position.y);
          const y0 = l.userData.y0;
          const hl = l.userData.hl ?? 95e-4;
          l.rotation.x = -a;
          l.position.y = y0 + Math.max(0, -hl * Math.cos(a) - y0);
        }
      },
      culture: {
        desc: "colony growth 0..1 (culture and sample variants)",
        default: 0.6,
        range: [0, 1],
        apply: (obj, v) => growColonies(obj, clamp(Number(v)))
      }
    },
    gallery: {
      open: { state: { lid: 1, culture: 1 } },
      agar: { variant: "agar" },
      sample: { variant: "sample", state: { lid: 1 } }
    },
    build(c) {
      const b = c.b;
      const R = 0.045;
      const hb = 0.014;
      const w = 12e-4;
      const glass = c.m("glass");
      b.add(lathe([[0, 0], [R - 1e-3, 0], [R, 1e-3], [R, hb], [R - w * 0.5, hb + 4e-4], [R - w, hb]], 32, 40), glass);
      b.add(torus(R - 12e-4, 7e-4, 4, 32).rotateX(PI / 2), "glass.tinted", { p: [0, 7e-4, 0] });
      b.add(torus(R - w * 0.5, 6e-4, 3, 32).rotateX(PI / 2), "glass.tinted", { p: [0, hb, 0] });
      const R2 = 0.0476;
      const hl = 95e-4;
      const yb = hb + w - hl;
      const lid = b.part("lid", { p: [0, yb, -R2] });
      lid.p.g.userData.hl = hl;
      lid.add(lathe([[R2 - w, 0], [R2 - w * 0.5, -3e-4], [R2, 0], [R2, hl - 1e-3], [R2 - 1e-3, hl], [0, hl]], 32, 40), glass, { p: [0, 0, R2] });
      lid.add(torus(R2 - w * 0.5, 7e-4, 4, 32).rotateX(PI / 2), "glass.tinted", { p: [0, 2e-4, R2] });
      lid.add(torus(R2 - 12e-4, 6e-4, 4, 32).rotateX(PI / 2), "glass.tinted", { p: [0, hl - 6e-4, R2] });
      const agarTop = w + 55e-4;
      if (c.variant !== "empty") {
        b.add(lathe([[0, 3e-4], [R - w - 4e-4, 3e-4], [R - w - 4e-4, agarTop + 3e-4], [R - w - 14e-4, agarTop], [0, agarTop]], 30, 40), c.m("agar"));
      }
      if (c.variant === "culture" || c.variant === "sample") {
        const looks = c.variant === "sample" ? ["cotton", "foliage.light", "food.waffle"] : ["food.lemon", "cotton", "food.strawberry"];
        ["colonyA", "colonyB", "colonyC"].forEach((n, i) => {
          const m = b.mesh(n, white(sphere(1e-4, 3, 2)), looks[i]);
          m.userData.colony = { seed: c.seed, y: agarTop, R: R - w - 4e-3 };
          m.castShadow = false;
        });
      }
      if (c.variant === "sample") {
        const rnd = rng(c.seed + 3);
        const g = [];
        for (let i = 0; i < 26; i++) {
          const a = rnd() * TAU;
          const rr = Math.sqrt(rnd()) * 0.016;
          const s = 7e-4 + rnd() * 12e-4;
          g.push(ellipsoid(s, s * 0.6, s * 0.8, 7, 4).translate(Math.sin(a) * rr - 6e-3, agarTop + s * 0.1, Math.cos(a) * rr + 4e-3));
        }
        b.add(merge(g, true), "soil");
      }
      b.mark("inside", [0, c.variant === "empty" ? w : agarTop, 0]);
    }
  },
  pipette: {
    desc: "Pipette family lying on the bench (tip +Z, resting on its bulb / body with the tip just clear): glass Pasteur dropper with a red rubber bulb (15 cm), adjustable micropipette (24 cm: plunger button, volume window facing up, tip ejector, disposable tip), glass volumetric pipette (30 cm, bulb, calibration ring) with a rubber pipette filler, or a one-piece plastic transfer pipette (16 cm, squeeze bulb, moulded graduations); fill and liquid colour states, squeeze presses the bulb / plunger and leaves a bead of liquid at the tip",
    category: "lab",
    tags: ["pipette", "dropper", "micropipette", "pasteur", "volumetric", "transfer pipette", "titration", "chemistry", "lab", "mixing"],
    variants: ["pasteur", "micro", "volumetric", "transfer"],
    slots: { glass: "glass.clear", bulb: "rubber.accent", body: "plastic.white", accent: "plastic.secondary" },
    anchors: ["grip", "plunger", "tip"],
    tool: { shape: "stick", forward: [0, 0, 1] },
    heroScale: 1.6,
    states: {
      fill: FILL_STATE(0.6),
      color: COLOR_STATE("blue"),
      squeeze: {
        desc: "bulb squeezed / plunger pressed: a bead of liquid at the tip",
        default: false,
        apply: (obj, v, api) => {
          var _a;
          const on = !!v;
          const bulb = obj.getObjectByName("bulb");
          if (bulb) bulb.scale.set(on ? 0.72 : 1, on ? 0.94 : 1, on ? 0.72 : 1);
          const pl = obj.getObjectByName("plunger");
          if (pl && api.variant === "micro") {
            (_a = pl.userData).p0 ?? (_a.p0 = pl.position.clone());
            pl.position.copy(pl.userData.p0).add(new Vector3(0, on ? -7e-3 : 0, 0).applyQuaternion(pl.quaternion));
          }
          vis(obj, "drop", on);
        }
      }
    },
    gallery: {
      micro: { variant: "micro", state: { color: "pink", fill: 0.5 } },
      volumetric: { variant: "volumetric", state: { color: "green", fill: 0.8 } },
      squeeze: { variant: "transfer", state: { squeeze: true, color: "purple", fill: 0.35 } }
    },
    build(c) {
      const glass = c.m("glass");
      const lq = liqLook("blue");
      const LAY = { pasteur: [9e-4, 0.0447], micro: [4e-4, 0.0801], volumetric: [29e-4, 0.0517], transfer: [2e-3, 0.0398] };
      const [ly, la] = LAY[c.variant] ?? LAY.pasteur;
      const b = c.b.at({ p: [0, ly, 0], r: [-PI / 2 + la, 0, 0] });
      let tipR = 1e-3;
      if (c.variant === "micro") {
        const tin = hollowTube(b, "glass.clear", [[5e-4, 0], [8e-4, 4e-3], [26e-4, 0.042], [33e-4, 0.05], [34e-4, 0.056]], 3e-4, 14);
        b.add(torus(34e-4, 45e-5, 4, 14).rotateX(PI / 2), "glass.tinted", { p: [0, 0.0555, 0] });
        fillMesh(b, "liquid", tin.filter(([, y]) => y < 0.04).concat([[rAt(tin, 0.04), 0.04]]), 0.6, lq, 12);
        const body2 = c.m("body");
        b.add(lathe([[0, 0.046], [24e-4, 0.046], [27e-4, 0.056], [45e-4, 0.095], [58e-4, 0.108], [6e-3, 0.112], [0, 0.112]], 14, 40), body2);
        b.add(lathe([[0, 0.1], [68e-4, 0.1], [72e-4, 0.104], [72e-4, 0.124], [0, 0.124]], 16, 40), "plastic.grey");
        b.add(lathe([[0, 0.12], [0.0105, 0.12], [0.012, 0.128], [0.0128, 0.15], [0.0124, 0.19], [0.0112, 0.208], [85e-4, 0.216], [0, 0.216]], 18, 40).scale(1, 1, 0.82), body2);
        b.add(sweep([[0, 0.205, 6e-3], [0, 0.203, 0.018], [0, 0.192, 0.024]], (t) => 42e-4 - 1e-3 * t, { seg: 8, radial: 8, caps: [true, "round"] }), body2);
        bx(b, 85e-4, 0.024, 3e-3, "lacquer.black", [0, 0.17, 98e-4], 1e-3);
        const lab = labelPlate(b.at({ p: [0, 0.17, 0.01165] }), { w: 62e-4, h: 0.019, text: "1\n0\n0", bg: "#10141a", fg: "#7fffb0", plate: false, name: "volume" });
        lab.castShadow = false;
        b.add(cyl(28e-4, 0.012, 10), "plastic.grey", { p: [55e-4, 0.212, -2e-3] });
        b.add(sweep([[52e-4, 0.214, -4e-3], [3e-3, 0.2, -98e-4], [0, 0.17, -0.0106], [0, 0.14, -0.0102], [0, 0.126, -78e-4], [0, 0.118, -68e-4]], () => [29e-4, 11e-4], { seg: 22, radial: 12, caps: "round", up: [1, 0, 0] }), c.m("accent"));
        const pl = b.part("plunger", { p: [0, 0.214, 0] });
        pl.add(cyl(26e-4, 0.02, 10), "plastic.grey");
        pl.add(lathe([[0, 0], [72e-4, 0], [78e-4, 4e-3], [7e-3, 65e-4], [0, 72e-4]], 18, 40), c.m("accent"), { p: [0, 0.018, 0] });
        pl.mark("plunger", [0, 0.0252, 0]);
        tipR = 6e-4;
        b.mark("grip", [0, 0.165, 0], gripRot([0, -1, 0], [0, 0, 1]));
      } else if (c.variant === "volumetric") {
        const outer = [[12e-4, 0], [16e-4, 0.03], [34e-4, 0.07], [35e-4, 0.1], [56e-4, 0.106], [94e-4, 0.12], [99e-4, 0.15], [68e-4, 0.167], [36e-4, 0.175], [35e-4, 0.28]];
        const tin = hollowTube(b, glass, outer, (y) => y < 0.06 ? 5e-4 : 7e-4, 18);
        fillMesh(b, "liquid", tin.filter(([, y]) => y < 0.24).concat([[rAt(tin, 0.24), 0.24]]), 0.6, lq, 14);
        b.add(torus(365e-5, 28e-5, 4, 18).rotateX(PI / 2), "paint.white", { p: [0, 0.24, 0] });
        b.add(lathe([[36e-4, 0.252], [375e-5, 0.2525], [375e-5, 0.2585], [36e-4, 0.259]], 16, 40), "paint.secondary");
        b.add(torus(12e-4, 25e-5, 4, 10).rotateX(PI / 2), "glass.tinted", { p: [0, 3e-4, 0] });
        b.add(lathe([[0, 0.268], [47e-4, 0.268], [62e-4, 0.29], [62e-4, 0.296], [0, 0.296]], 14, 40), c.m("bulb"));
        const bulb = b.part("bulb", { p: [0, 0.292, 0] });
        bulb.add(sphere(0.019, 18, 14), c.m("bulb"), { p: [0, 0.019, 0] });
        bulb.add(cyl(35e-4, 4e-3, 10), c.m("bulb"), { p: [0, 0.0372, 0] });
        bulb.mark("plunger", [0, 0.041, 0]);
        tipR = 12e-4;
        b.mark("grip", [0, 0.2, 0], gripRot([0, -1, 0], [0, 0, 1]));
      } else if (c.variant === "transfer") {
        const outer = [[8e-4, 0], [11e-4, 6e-3], [26e-4, 0.02], [28e-4, 0.03], [28e-4, 0.112], [34e-4, 0.118]];
        const tin = hollowTube(b, glass, outer, 5e-4, 16);
        b.add(torus(8e-4, 25e-5, 4, 10).rotateX(PI / 2), "glass.tinted", { p: [0, 3e-4, 0] });
        fillMesh(b, "liquid", tin.filter(([, y]) => y < 0.105).concat([[rAt(tin, 0.105), 0.105]]), 0.6, lq, 12);
        ticks(b, (y) => rAt(outer, y), 0.035, 0.095, 6, "paint.white", 2, 16, 0.9);
        const bulb = b.part("bulb", { p: [0, 0.116, 0] });
        const prof = [[34e-4, 0]];
        for (let i = 1; i <= 12; i++) {
          const t = i / 12;
          prof.push([34e-4 + (76e-4 - 34e-4) * Math.sin(Math.min(1, t * 1.6) * (PI / 2)) * Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.62) / 0.38) ** 2)), t * 0.042]);
        }
        prof.push([0, 0.0425]);
        bulb.add(lathe(prof, 20, 80), glass);
        bulb.mark("plunger", [0, 0.0425, 0]);
        tipR = 8e-4;
        b.mark("grip", [0, 0.13, 0], gripRot([0, -1, 0], [0, 0, 1]));
      } else {
        const outer = [[9e-4, 0], [1e-3, 0.05], [13e-4, 0.062], [34e-4, 0.072], [36e-4, 0.078], [36e-4, 0.124]];
        const tin = hollowTube(b, glass, outer, (y) => y < 0.065 ? 4e-4 : 6e-4, 16);
        b.add(torus(9e-4, 25e-5, 4, 10).rotateX(PI / 2), "glass.tinted", { p: [0, 3e-4, 0] });
        fillMesh(b, "liquid", tin.filter(([, y]) => y < 0.108).concat([[rAt(tin, 0.108), 0.108]]), 0.6, lq, 12);
        const bulb = b.part("bulb", { p: [0, 0.116, 0] });
        const prof = [[0, 0], [45e-4, 0], [49e-4, 2e-3], [49e-4, 8e-3], [44e-4, 0.011], [52e-4, 0.0135], [63e-4, 0.017], [7e-3, 0.021], [72e-4, 0.025], [69e-4, 0.0295], [6e-3, 0.0335], [43e-4, 0.0365], [22e-4, 0.0381], [0, 0.0386]];
        bulb.add(lathe(prof, 22, 80), c.m("bulb"));
        bulb.mark("plunger", [0, 0.0385, 0]);
        tipR = 9e-4;
        b.mark("grip", [0, 0.1, 0], gripRot([0, -1, 0], [0, 0, 1]));
      }
      b.mark("tip", [0, 0, 0], aim([0, -1, 0], [0, 0, 1]));
      const tip = b.point([0, -12e-4, 0]);
      const d = c.b.part("drop", { p: [0, 0, tip[2] + tipR * 0.6] });
      const rr = 32e-4;
      const m = d.mesh("liquidDrop", white(lathe([[0, 0], [rr * 0.9, 0], [rr, rr * 0.18], [rr * 0.8, rr * 0.45], [rr * 0.4, rr * 0.6], [0, rr * 0.64]], 14, 70)), lq);
      m.userData.drop = true;
      m.castShadow = false;
      d.p.g.visible = false;
    }
  },
  graduatedCylinder: {
    desc: "Graduated measuring cylinder: tall clear glass tube on a hexagonal blue plastic foot with a pour spout and white scale marks; 10 ml (13 cm), 100 ml (25 cm) and 500 ml (36 cm) sizes plus a plastic measuring jug (15 cm, red scale, handle); fill (meniscus on the scale, 1 = top mark) and liquid colour states",
    category: "lab",
    tags: ["graduated cylinder", "measuring cylinder", "measure", "jug", "chemistry", "glassware", "recipe", "potion", "lab"],
    variants: ["ml100", "ml10", "ml500", "jug"],
    slots: { glass: "glass.clear", foot: "plastic.secondary", marks: "paint.white" },
    anchors: ["grip", "spout", "surface", "inside"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.4,
    states: { fill: FILL_STATE(0.6), color: COLOR_STATE("blue") },
    gallery: {
      ml10: { variant: "ml10", state: { color: "red", fill: 0.4 } },
      ml500: { variant: "ml500", state: { color: "green", fill: 0.75 } },
      jug: { variant: "jug", state: { color: "clear", fill: 0.5 } }
    },
    build(c) {
      const b = c.b;
      const glass = c.m("glass");
      if (c.variant === "jug") {
        const outer = [[0, 0], [0.047, 0], [0.0505, 3e-3], [0.058, 0.14], [0.0592, 0.143], [0.0572, 0.1445], [0.0562, 0.1445]];
        const inner2 = [[0, 45e-4], [0.0475, 45e-4], [0.0558, 0.136], [0.0562, 0.1445]];
        const beak2 = { len: 0.03, out: 0.014, up: 5e-3, width: 0.62 };
        b.add(spoutBend(lathe(outer, 40, 40), 0.1445, beak2), glass);
        b.add(spoutBend(torus(0.0585, 11e-4, 5, 48).rotateX(PI / 2).translate(0, 0.1425, 0), 0.1445, beak2), "glass.tinted");
        const rf2 = (y) => lerp(0.0505, 0.058, (y - 3e-3) / 0.137);
        ticks(b, rf2, 0.02, 0.12, 10, "paint.primary", 2, 40, 0.22);
        fillMesh(b, "liquid", [[0, 45e-4], [0.0475, 45e-4], [rAt(inner2, 0.12), 0.12]], 0.5, "liquid.water", 24);
        const hp = [];
        const yT = 0.124;
        const yB = 0.038;
        hp.push([0, yT, -(rf2(yT) - 4e-3)]);
        for (let i = 0; i <= 14; i++) {
          const a = i / 14 * PI;
          hp.push([0, (yT + yB) / 2 + Math.cos(a) * (yT - yB) / 2, -(lerp(rf2(yT), rf2(yB), i / 14) + 4e-3 + Math.sin(a) * 0.032)]);
        }
        hp.push([0, yB, -(rf2(yB) - 4e-3)]);
        b.add(sweep(hp, (t) => [72e-4, 46e-4 + 12e-4 * Math.sin(PI * t)], { seg: 40, radial: 12, caps: true, up: [1, 0, 0] }), c.m("foot", "plastic.primary"));
        b.mark("inside", [0, 45e-4, 0]);
        b.mark("spout", [0, 0.1495, 0.072], aim([0, 0.35, 1]));
        b.mark("grip", [0, 0.085, -0.093], gripRot([0, 1, 0], [0, 0, 1]));
        return;
      }
      const s = CYLS[c.variant] ?? CYLS.ml100;
      const hf = s.h * 0.045;
      const rf = s.foot;
      b.add(lathe([[0, 0], [rf, 0], [rf, hf * 0.75], [rf * 0.92, hf], [0, hf]], 6, 40).rotateY(PI / 6), c.m("foot"));
      b.add(lathe([[0, hf], [s.r * 1.55, hf], [s.r * 1.18, hf + s.h * 0.035], [0, hf + s.h * 0.035]], 18, 40), c.m("foot"));
      const g = b.at({ p: [0, hf, 0] });
      const h = s.h - hf;
      const w = Math.max(8e-4, s.r * 0.07);
      const beak = { len: s.r * 1.4, out: s.r * 0.32, up: s.r * 0.14, width: 0.75 };
      const inner = tubeShell(g, glass, { r: s.r, h, wall: w, bottom: "flat", seg: s.r > 0.02 ? 32 : 24, spout: beak });
      g.add(spoutBend(torus(s.r + w * 0.55, w * 0.7, 5, 40).rotateX(PI / 2).translate(0, h - w * 0.6, 0), h, beak), "glass.tinted");
      const y0 = inner[0][1] + s.h * 0.04;
      const y1 = h * 0.88;
      ticks(g, () => s.r, y0, y1, s.n, c.m("marks"), s.major, s.r > 0.02 ? 32 : 24, s.r < 0.01 ? 0.95 : 0.6);
      fillMesh(g, "liquid", inner.filter(([, y]) => y < y1).concat([[rAt(inner, y1), y1]]), 0.6, liqLook("blue"), s.r > 0.02 ? 24 : 16);
      g.mark("inside", [0, inner[0][1], 0]);
      g.mark("spout", [0, h + s.r * 0.14, s.r * 1.32], aim([0, 0.35, 1]));
      g.mark("grip", [0, h * 0.55, 0], gripRot([0, 1, 0], [0, 0, 1]));
    }
  }
};
function growColonies(obj, v) {
  obj.traverse((o) => {
    const m = o;
    const d = m.userData?.colony;
    if (!m.isMesh || !d) return;
    const which = m.name === "colonyA" ? 0 : m.name === "colonyB" ? 1 : 2;
    const rnd = rng(d.seed * 13 + 5);
    const g = [];
    for (let i = 0; i < 24; i++) {
      const a = rnd() * TAU;
      const rr = Math.sqrt(rnd()) * d.R;
      const size = 15e-4 + rnd() * 35e-4;
      const t0 = rnd() * 0.7;
      const k = clamp((v - t0) / 0.3);
      if (i % 3 !== which || k <= 0) continue;
      const s = size * (0.35 + 0.65 * k);
      const x = Math.sin(a) * rr;
      const z = Math.cos(a) * rr;
      const fit = Math.min(1, (d.R + 3e-3 - s) / Math.max(1e-6, Math.hypot(x, z)));
      g.push(ellipsoid(s, s * 0.55, s, 10, 5).translate(x * fit, d.y - s * 0.12, z * fit));
    }
    m.geometry.dispose();
    m.geometry = g.length ? merge(g, true) : white(sphere(1e-4, 3, 2));
    m.visible = g.length > 0;
  });
}
function plateXZ(pts, t, y0 = 0, bevel = 2e-4) {
  const g = extrude(poly(pts), Math.max(1e-5, t - bevel * 2), { bevel, bevelSegs: 1, curveSegs: 6 });
  g.rotateX(PI / 2);
  g.translate(0, y0 + t / 2, 0);
  return g;
}
function latheZ(pts, seg, y, z0 = 0) {
  const g = lathe(pts, seg, 40);
  g.rotateX(PI / 2);
  g.translate(0, y, z0);
  return g;
}
function scalpel(b) {
  const steel = "metal.brushed";
  const T = 26e-4;
  const yc = T / 2;
  b.add(plateXZ([[-46e-4, -0.076], [46e-4, -0.076], [48e-4, 8e-3], [36e-4, 0.026], [21e-4, 0.034], [19e-4, 0.046], [-19e-4, 0.046], [-21e-4, 0.034], [-36e-4, 0.026], [-48e-4, 8e-3]], T, yc - 5e-4, 5e-4), steel);
  for (let i = 0; i < 9; i++) b.add(rbox(68e-4, 6e-4, 15e-4, 2e-4), "metal.dark", { p: [0, T + 1e-4, -0.062 + i * 45e-4] });
  const blade = [[-33e-4, 0.034], [33e-4, 0.034], [35e-4, 0.058], [29e-4, 0.067], [6e-4, 0.0775], [-6e-4, 0.0758], [-31e-4, 0.0685], [-45e-4, 0.0585], [-45e-4, 0.046], [-38e-4, 0.037]];
  b.add(plateXZ(blade, 6e-4, yc - 1e-4, 1e-4), "metal.steel");
  b.add(plateXZ([[-45e-4, 0.05], [-36e-4, 0.05], [-34e-4, 0.0585], [-24e-4, 0.0675], [-2e-4, 0.0748], [-6e-4, 0.0758], [-31e-4, 0.0685], [-45e-4, 0.0585]], 64e-5, yc - 1e-4, 1e-4), "metal.chrome");
  return { grip: [0, T, -0.03], tip: [6e-4, yc, 0.0775], jaw: [-45e-4, yc, 0.056] };
}
function edgeArm(pts, w, h) {
  return sweep(pts, (t) => [h(t), w(t)], { seg: 22, radial: 10, caps: "round", up: [0, 1, 0] });
}
function forceps(b, open, pre = "") {
  const steel = "metal.brushed";
  const H = 42e-4;
  const L = 0.134;
  b.add(sweep([[-52e-4, H, -0.0655], [0, H, -0.0705], [52e-4, H, -0.0655]], () => [H * 0.98, 14e-4], { seg: 10, radial: 10, caps: "round", up: [0, 1, 0] }), steel);
  const ang = 0.02 + 0.07 * open;
  const hAt = (t) => lerp(H, 11e-4, Math.pow(t, 1.25)) + 11e-4 * Math.exp(-(((t - 0.4) / 0.14) ** 2));
  const xAt = (t) => 42e-4 * Math.pow(t, 0.8) + 6e-4 * Math.max(0, (t - 0.9) / 0.1) ** 2;
  for (const s of [-1, 1]) {
    const arm = b.part(`${pre}${s < 0 ? "armL" : "armR"}`, { p: [s * 45e-4, 0, -0.064], r: [0, s * ang, 0] });
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      pts.push([-s * xAt(t), Math.max(hAt(t), 11e-4) * 0.98, t * L]);
    }
    arm.add(edgeArm(pts, (t) => lerp(11e-4, 6e-4, t), hAt), steel);
    for (let i = 0; i < 11; i++) {
      const t = 0.3 + i * 0.019;
      arm.add(rbox(7e-4, hAt(t) * 1.75, 9e-4, 2e-4), "metal.dark", { p: [-s * xAt(t) + s * 1e-3, hAt(t) * 0.98, t * L] });
    }
    for (let i = 0; i < 5; i++) {
      const t = 0.955 + i * 9e-3;
      arm.add(rbox(7e-4, hAt(t) * 1.5, 5e-4, 1e-4), "metal.steel", { p: [-s * (xAt(t) + 75e-5), hAt(t) * 0.98, t * L] });
    }
  }
  const tz = -0.064 + L;
  return { grip: [0, H, 0], tip: [0, 11e-4, tz], jaw: [0, 11e-4, tz - 3e-3] };
}
function crossedPair(b, o) {
  const steel = "metal.brushed";
  const ang = o.open * 0.32;
  const ringR = 85e-4;
  for (const s of [-1, 1]) {
    const y = s < 0 ? 6e-4 : 19e-4;
    const half = b.part(`${o.pre ?? ""}${s < 0 ? "bladeL" : "bladeR"}`, { p: [0, 0, o.zp], r: [0, -s * ang, 0] });
    const L = o.blade;
    const W = o.bladeW;
    const pts = o.jaw ? [[0, -5e-3], [-s * W * 1.35, -5e-3], [-s * W * 1.2, L * 0.35], [-s * W * 0.95, L * 0.8], [-s * W * 0.6, L], [0, L]] : [[0, -5e-3], [-s * W * 1.05, -5e-3], [-s * W, L * 0.25], [-s * W * 0.82, L * 0.6], [-s * W * 0.55, L * 0.88], [-s * W * 0.32, L * 0.98], [-s * W * 0.08, L], [0, L * 0.99]];
    half.add(plateXZ(s < 0 ? pts : pts.map(([x, z]) => [x, z]).reverse(), 13e-4, y), steel);
    if (o.jaw) {
      half.add(plateXZ([[0, L * 0.12], [-s * W * 0.95, L * 0.12], [-s * W * 0.7, L * 0.94], [0, L * 0.94]].map(([x, z]) => [x, z]), 3e-4, y + 95e-5, 5e-5), "metal.gold");
      for (let i = 0; i < 6; i++) half.add(rbox(W * 0.8, 2e-4, 5e-4, 8e-5), "metal.dark", { p: [-s * W * 0.45, y + 135e-5, L * 0.2 + i * L * 0.125] });
    } else {
      half.add(plateXZ([[0, 0], [-s * W * 0.32, 0], [-s * W * 0.25, L * 0.6], [-s * W * 0.1, L * 0.95], [0, L * 0.97]].map(([x, z]) => [x, z]), 3e-4, y + 95e-5, 5e-5), "metal.chrome");
    }
    const rx = s * 0.016;
    const rz = -o.shank;
    half.add(
      sweep([[-s * 15e-4, y + 65e-5, 2e-3], [s * 3e-3, y + 6e-4, rz * 0.4], [rx * 0.8, 18e-4, rz + ringR * 0.9]], (t) => [24e-4 - 6e-4 * t, 9e-4], { seg: 14, radial: 10, caps: true, up: [0, 1, 0] }),
      steel
    );
    half.add(torus(ringR, 16e-4, 8, 24).rotateX(PI / 2).scale(1, 0.7, 1.1), o.ringLook ?? steel, { p: [rx, 12e-4, rz] });
    if (o.ratchet) {
      const zr = rz + ringR * 1.1 + 8e-3;
      const f = (zr - rz * 0.4) / (rz + ringR * 0.9 - rz * 0.4);
      const xs = lerp(s * 3e-3, rx * 0.8, f);
      half.add(rbox(Math.abs(xs) + 3e-3, 12e-4, 5e-3, 4e-4), steel, { p: [xs / 2 - s * 15e-4, s < 0 ? 11e-4 : 23e-4, zr] });
      for (let i = 0; i < 4; i++) half.add(rbox(11e-4, 5e-4, 52e-4, 1e-4), "metal.dark", { p: [-s * (5e-4 + i * 16e-4), s < 0 ? 18e-4 : 16e-4, zr] });
    }
  }
  b.add(cyl(24e-4, 42e-4, 12), "metal.steel", { p: [0, 1e-4, o.zp] });
}
function scissors(b, open, pre = "") {
  crossedPair(b, { zp: 0.02, blade: 0.05, bladeW: 56e-4, ring: 85e-4, shank: 0.075, open, pre });
  return { grip: [0, 2e-3, -0.045], tip: [0, 2e-3, 0.07], jaw: [0, 2e-3, 0.045] };
}
function needleHolder(b, open, needle) {
  crossedPair(b, { zp: 0.045, blade: 0.017, bladeW: 28e-4, ring: 85e-4, shank: 0.1, open, jaw: true, ringLook: "metal.gold", ratchet: true });
  if (needle) {
    const R = 95e-4;
    const cz = 0.059 - R;
    const yN = 19e-4;
    const arc = [];
    for (let i = 0; i <= 18; i++) {
      const a = i / 18 * PI * 0.75;
      arc.push([R * Math.cos(a), yN, cz + R * Math.sin(a)]);
    }
    b.add(sweep(arc, (t) => lerp(55e-5, 12e-5, Math.max(0, (t - 0.8) / 0.2)), { seg: 30, radial: 6, caps: true }), "metal.chrome");
    const e = [R, yN, cz];
    const th = [e, [R + 35e-4, 9e-4, cz - 3e-3], [R + 6e-3, 3e-4, cz - 9e-3], [0.019, 3e-4, cz - 0.02], [0.016, 3e-4, cz - 0.036], [0.022, 3e-4, cz - 0.05], [0.03, 3e-4, cz - 0.058], [0.035, 3e-4, cz - 0.075]];
    b.add(sweep(th, 3e-4, { seg: 48, radial: 5, caps: true }), "hair.dyed");
  }
  return { grip: [0, 2e-3, -0.04], tip: [0, 2e-3, 0.062], jaw: [0, 2e-3, 0.058] };
}
function retractor(b) {
  const steel = "metal.brushed";
  const H = 0.02;
  const P = [];
  const seg = (pts) => pts.forEach(([y, z]) => P.push([0, y, z]));
  const corner = (cy, cz, r, a0, a1, n = 5) => {
    for (let i = 0; i <= n; i++) {
      const a = lerp(a0, a1, i / n);
      P.push([0, cy + Math.sin(a) * r, cz + Math.cos(a) * r]);
    }
  };
  seg([[55e-4, 0.0705], [28e-4, 0.0675]]);
  corner(62e-4, 0.0618, 45e-4, -PI * 0.25, -PI * 0.92, 4);
  seg([[9e-3, 0.0573], [H - 8e-3, 0.0573]]);
  corner(H - 45e-4, 0.0528, 45e-4, 0, PI / 2, 5);
  seg([[H, 0.035], [H, 0], [H, -0.035]]);
  corner(H - 45e-4, -0.0478, 45e-4, PI / 2, PI, 5);
  seg([[H - 8e-3, -0.0523], [9e-3, -0.0523]]);
  corner(62e-4, -0.0568, 45e-4, -PI * 0.08, -PI * 0.75, 4);
  seg([[28e-4, -0.0625], [52e-4, -0.0652]]);
  const lens = [0];
  for (let i = 1; i < P.length; i++) lens.push(lens[i - 1] + Math.hypot(P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]));
  const tot = lens[lens.length - 1];
  const zAt = (t) => {
    const s = t * tot;
    let i = 1;
    while (i < lens.length - 1 && lens[i] < s) i++;
    return lerp(P[i - 1][2], P[i][2], clamp((s - lens[i - 1]) / Math.max(1e-9, lens[i] - lens[i - 1])));
  };
  const hw = (t) => {
    const z = zAt(t);
    const sm = (a, c, x) => {
      const k = clamp((x - a) / (c - a));
      return k * k * (3 - 2 * k);
    };
    return z > 0 ? lerp(62e-4, 0.0105, sm(0.044, 0.056, z)) : lerp(62e-4, 78e-4, sm(0.042, 0.052, -z));
  };
  const sq = (a) => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [Math.sign(c) * Math.pow(Math.abs(c), 0.35), Math.sign(s) * Math.pow(Math.abs(s), 0.35)];
  };
  b.add(sweep(P, (t) => [hw(t), 8e-4], { seg: 90, radial: 16, caps: true, up: [1, 0, 0], curve: "linear", section: sq }), steel);
  b.add(rbox(92e-4, 3e-4, 0.05, 1e-4), "metal.steel", { p: [0, H + 9e-4, 0] });
  for (let i = 0; i < 13; i++) b.add(rbox(84e-4, 4e-4, 11e-4, 2e-4), "metal.dark", { p: [0, H + 11e-4, -0.0225 + i * 375e-5] });
  return { grip: [0, H, 0], tip: [0, 3e-3, 0.07], jaw: [0, H * 0.5, 0.058] };
}
function kidney(u, A, Bz) {
  const t = u * TAU;
  const c = Math.cos(t);
  const s = Math.sin(t);
  const dent = Math.max(0, s) * Math.exp(-((c / 0.5) ** 2)) * Bz * 0.55;
  return [A * c, Bz * s - dent];
}
function kidneyDish(b) {
  const A = 0.125;
  const Bz = 0.065;
  const H = 0.04;
  const t = 12e-4;
  const prof = [
    [0, t],
    [0.7, t],
    [0.86, t + 8e-3],
    [0.97, H - 6e-3],
    [1, H],
    [1.03, H + 12e-4],
    [1.06, H],
    [1, H - 6e-3],
    [0.88, 6e-3],
    [0.72, 0],
    [0, 0]
  ];
  const g = surface(56, prof.length - 1, (u, v) => {
    const i = Math.min(prof.length - 2, Math.floor(v * (prof.length - 1)));
    const f = v * (prof.length - 1) - i;
    const sc = lerp(prof[i][0], prof[i + 1][0], f);
    const y = lerp(prof[i][1], prof[i + 1][1], f);
    const [x, z] = kidney(u, A, Bz);
    return [x * sc, y, z * sc];
  }, { closedU: true });
  b.add(g, "metal.chrome");
  return t;
}
const SURG = ["scalpel", "forceps", "needleHolder", "scissors", "retractor", "tray"];
function dentalHandle(b, z0, r = 45e-4) {
  const p = [[0, 0], [r * 0.7, 0], [r, 3e-3]];
  for (let i = 0; i < 6; i++) {
    const y = 0.01 + i * 8e-3;
    p.push([r, y], [r * 0.86, y + 15e-4], [r, y + 3e-3]);
  }
  p.push([r, 0.075], [r * 0.95, 0.08], [r * 0.42, 0.095], [0, 0.095]);
  b.add(latheZ(p, 8, r, z0), "metal.brushed");
}
const DENT = ["mirror", "explorer", "drill", "polisher", "suction", "syringe"];
const instruments = {
  surgicalTool: {
    desc: "Stainless surgical instruments, 13-16 cm, lying flat with the business end +Z: scalpel (#3 handle, #10 blade), thumb forceps (open state), needle holder with a curved suture needle and violet thread, Army-Navy retractor, Mayo scissors (open state), or a steel kidney dish (25 cm) holding a set of them",
    category: "lab",
    tags: ["surgery", "surgical", "scalpel", "forceps", "scissors", "needle holder", "suture", "retractor", "kidney dish", "tray", "vet", "operating"],
    variants: [...SURG],
    anchors: ["grip", "tip", "jaw"],
    tool: { shape: "stick", forward: [0, 0, 1] },
    budget: "medium",
    heroScale: 1.6,
    states: {
      open: {
        desc: "jaws / blades open 0..1 (forceps, scissors, needle holder)",
        default: 0.4,
        range: [0, 1],
        apply: (obj, v) => {
          const k = clamp(Number(v));
          for (const [n, s, a] of [["armL", -1, 0.07], ["armR", 1, 0.07], ["bladeL", 1, 0.32], ["bladeR", -1, 0.32]]) {
            obj.traverse((o) => {
              if (o.name !== n) return;
              o.rotation.y = s * (n.startsWith("arm") ? 0.02 + a * k : a * k);
            });
          }
        }
      }
    },
    gallery: {
      forceps: { variant: "forceps", state: { open: 1 } },
      needleHolder: { variant: "needleHolder", state: { open: 0 } },
      scissors: { variant: "scissors", state: { open: 0.7 } },
      retractor: { variant: "retractor" },
      tray: { variant: "tray" }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      let p;
      if (v === "tray") {
        const fl = kidneyDish(b);
        scalpel(b.at({ p: [0.012, fl, 6e-3], r: [0, PI / 2 + 0.05, 0] }));
        const lean = (x, z, yaw, pitch, lift) => b.at({ p: [x, fl + lift, z], r: [0, yaw, 0] }).at({ r: [pitch, 0, 0] });
        scissors(lean(-0.035, -0.016, PI / 2 - 0.06, 0.27, 0.072 * Math.sin(0.27)), 0, "tray");
        forceps(lean(0.05, -0.036, -PI / 2 + 0.08, 0.3, 0.07 * Math.sin(0.3)), 0, "tray");
        b.mark("grip", [0.13, 0.04, 0], gripRot([0, 0, 1], [0, 1, 0]));
        b.mark("tip", [-0.13, 0.04, 0], aim([-1, 0, 0]));
        b.mark("jaw", [0, fl, 0]);
        b.mark("inside", [0, fl, 0]);
        return;
      }
      if (v === "forceps") p = forceps(b, 0.4);
      else if (v === "needleHolder") p = needleHolder(b, 0, true);
      else if (v === "scissors") p = scissors(b, 0.4);
      else if (v === "retractor") p = retractor(b);
      else p = scalpel(b);
      b.mark("grip", p.grip, gripRot([0, 0, 1], [0, 1, 0]));
      b.mark("tip", p.tip, aim(p.tipDir ?? [0, 0, 1]));
      b.mark("jaw", p.jaw ?? p.tip, aim([0, 0, 1]));
    }
  },
  dentalTool: {
    desc: "Dental hand instruments, about 15 cm, lying flat with the working end +Z: mouth mirror (mirror anchor = face), explorer probe (shepherd hook), high-speed contra-angle drill handpiece lying on its side (spinning state: bur blur, head LED), slow-speed straight polisher with a disposable prophy angle and rubber cup, high-volume suction (HVE) valve with a bevelled tip, or an aspirating anaesthetic syringe (thumb ring, windowed barrel with cartridge, steel needle)",
    category: "lab",
    tags: ["dentist", "dental", "mirror", "explorer", "probe", "drill", "handpiece", "polisher", "suction", "syringe", "filling", "teeth"],
    variants: [...DENT],
    anchors: ["grip", "tip"],
    slots: { cup: "rubber.accent", tip: "plastic.secondary", barrel: "plastic.grey" },
    tool: { shape: "stick", forward: [0, 0, 1] },
    heroScale: 1.8,
    states: {
      spinning: {
        desc: "drill / polisher running: bur blur disc and head LED on",
        default: false,
        apply: (obj, v) => {
          vis(obj, "blur", !!v);
          partLook(obj, "led", v ? "glow.warm" : "plastic.dark");
        }
      }
    },
    gallery: {
      explorer: { variant: "explorer" },
      drill: { variant: "drill", state: { spinning: true } },
      polisher: { variant: "polisher" },
      suction: { variant: "suction" },
      syringe: { variant: "syringe" }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const steel = "metal.brushed";
      if (v === "mirror" || v === "explorer") {
        dentalHandle(b, -0.08);
        const zs = 0.015;
        if (v === "mirror") {
          b.add(sweep([[0, 45e-4, zs - 2e-3], [0, 43e-4, 0.04], [0, 47e-4, 0.052], [0, 56e-4, 0.0585]], (t) => lerp(16e-4, 11e-4, t), { seg: 14, radial: 10, caps: true }), steel);
          const head = b.at({ p: [0, 85e-4, 0.068], r: [-0.35, 0, 0] });
          head.add(lathe([[0, -11e-4], [88e-4, -11e-4], [95e-4, -4e-4], [95e-4, 5e-4], [89e-4, 9e-4], [0, 9e-4]], 32, 40), steel);
          head.add(cyl(86e-4, 2e-4, 32), "metal.chrome", { p: [0, 8e-4, 0] });
          head.add(rbox(26e-4, 19e-4, 52e-4, 7e-4), steel, { p: [0, -3e-4, -99e-4] });
          head.mark("mirror", [0, 11e-4, 0], aim([0, 1, 0], [0, 0, 1]));
          b.mark("tip", head.point([0, 0, 95e-4]), aim([0, 0, 1]));
        } else {
          const pts = [];
          for (let i = 0; i <= 8; i++) pts.push([0, 45e-4, lerp(zs - 2e-3, 0.05, i / 8)]);
          const R1 = 6e-3;
          for (let i = 1; i <= 8; i++) {
            const a = i / 8 * (PI / 2);
            pts.push([0, 45e-4 + R1 - R1 * Math.cos(a), 0.05 + R1 * Math.sin(a)]);
          }
          const R2 = 32e-4;
          const c2 = [45e-4 + R1, 0.05 + R1 - R2];
          for (let i = 1; i <= 12; i++) {
            const a = i / 12 * PI;
            pts.push([0, c2[0] + R2 * Math.sin(a), c2[1] + R2 * Math.cos(a)]);
          }
          const tipY = c2[0] - 28e-4;
          pts.push([0, c2[0] - 14e-4, c2[1] - R2], [0, tipY, c2[1] - R2]);
          const n = pts.length - 1;
          b.add(sweep(pts, (t) => (t < 0.35 ? lerp(16e-4, 9e-4, t / 0.35) : lerp(9e-4, 45e-5, (t - 0.35) / 0.65)) * (t > 0.97 ? Math.max(0.35, 1 - (t - 0.97) / 0.03 * 0.65) : 1), { seg: n * 3, radial: 10, caps: true, curve: "linear" }), steel);
          b.mark("tip", [0, tipY, c2[1] - R2], aim([0, -1, 0]));
        }
        b.mark("grip", [0, 45e-4, -0.04], gripRot([0, 0, 1], [0, 1, 0]));
        return;
      }
      if (v === "drill") {
        const r = 58e-4;
        const zh = 0.055;
        const A = b.at({ p: [0, r, 0], r: [0, 0, -PI / 2] });
        A.add(latheZ([[0, 0], [r * 0.9, 0], [r, 4e-3], [r * 1.02, 0.06], [r * 0.84, 0.088], [r * 0.6, 0.105], [r * 0.56, 0.11], [0, 0.111]], 20, 0, zh - 0.112), steel);
        for (const z of [zh - 0.098, zh - 0.094, zh - 0.09]) A.add(torus(r * 1, 4e-4, 4, 20), "metal.dark", { p: [0, 0, z] });
        A.add(latheZ([[0, 0], [45e-4, 0], [48e-4, 4e-3], [52e-4, 0.022], [r * 0.9, 0.026], [0, 0.026]], 18, 0, zh - 0.138), "metal.dark");
        A.add(latheZ([[0, 0], [43e-4, 0], [43e-4, 0.03], [0, 0.03]], 14, 0, zh - 0.165), "rubber.black");
        const hr = 47e-4;
        const hh = 88e-4;
        A.add(lathe([[0, -hh / 2], [hr * 0.86, -hh / 2], [hr, -hh / 2 + 12e-4], [hr, hh / 2 - 12e-4], [hr * 0.86, hh / 2], [0, hh / 2]], 22, 40), steel, { p: [0, 0, zh] });
        A.add(lathe([[0, 0], [hr * 0.7, 0], [hr * 0.68, 8e-4], [hr * 0.4, 12e-4], [0, 13e-4]], 18, 40), "metal.chrome", { p: [0, -hh / 2 - 1e-4, zh], r: [PI, 0, 0] });
        const led = A.part("led");
        led.add(rbox(14e-4, 35e-4, 25e-4, 5e-4), "plastic.dark", { p: [0, r * 0.5, zh - 75e-4] });
        const bur = A.part("bur", { p: [0, hh / 2, zh] });
        bur.add(cyl(5e-4, 62e-4, 10), "metal.chrome");
        bur.add(cyl(75e-5, 22e-4, 10, 4e-4), "metal.gold", { p: [0, 58e-4, 0] });
        const bl = A.part("blur", { p: [0, hh / 2, zh] });
        bl.add(cyl(15e-4, 8e-3, 14), "steam");
        bl.p.g.visible = false;
        b.mark("tip", A.point([0, hh / 2 + 8e-3, zh]), aim([1, 0, 0], [0, 1, 0]));
        b.mark("grip", [0, r, zh - 0.06], gripRot([0, 0, 1], [0, 1, 0]));
        return;
      }
      if (v === "polisher") {
        const r = 68e-4;
        const zh = 0.062;
        const A = b.at({ p: [0, r, 0], r: [0, 0, -PI / 2] });
        A.add(latheZ([[0, 0], [52e-4, 0], [58e-4, 6e-3], [r, 0.012], [r, 0.07], [r * 0.9, 0.078], [52e-4, 0.084], [49e-4, 0.092], [0, 0.092]], 22, 0, zh - 0.15), steel);
        for (let i = 0; i < 7; i++) A.add(torus(r, 45e-5, 4, 22), "metal.dark", { p: [0, 0, zh - 0.12 + i * 4e-3] });
        A.add(latheZ([[0, 0], [45e-4, 0], [45e-4, 0.026], [0, 0.026]], 14, 0, zh - 0.176), "rubber.black");
        const pa = c.m("tip");
        A.add(latheZ([[0, 0], [53e-4, 0], [53e-4, 8e-3], [42e-4, 0.012], [33e-4, 0.05], [29e-4, 0.058], [0, 0.0585]], 18, 0, zh - 0.0585), pa);
        A.add(lathe([[0, -34e-4], [29e-4, -34e-4], [34e-4, -26e-4], [34e-4, 26e-4], [29e-4, 34e-4], [0, 34e-4]], 18, 40), pa, { p: [0, 0, zh] });
        const cup = A.at({ p: [0, 32e-4, zh] });
        cup.add(lathe([[0, 0], [22e-4, 0], [26e-4, 12e-4], [36e-4, 36e-4], [41e-4, 56e-4], [39e-4, 63e-4], [31e-4, 6e-3], [16e-4, 47e-4], [0, 45e-4]], 20, 50), c.m("cup"));
        cup.add(sphere(19e-4, 10, 6).scale(1, 0.45, 1), "food.mint", { p: [0, 48e-4, 0] });
        A.part("led");
        b.mark("tip", A.point([0, 98e-4, zh]), aim([1, 0, 0], [0, 1, 0]));
        b.mark("grip", [0, r, zh - 0.08], gripRot([0, 0, 1], [0, 1, 0]));
        return;
      }
      if (v === "suction") {
        const y2 = 68e-4;
        const hose = latheZ([[0, 0], [58e-4, 0], [62e-4, 4e-3], [58e-4, 8e-3], [62e-4, 0.012], [58e-4, 0.016], [62e-4, 0.02], [58e-4, 0.024], [62e-4, 0.028], [56e-4, 0.034], [0, 0.034]], 16, y2, -0.118);
        b.add(hose, "rubber.black");
        b.add(latheZ([[0, 0], [62e-4, 0], [y2, 4e-3], [y2, 0.042], [62e-4, 0.047], [58e-4, 0.05], [58e-4, 0.054], [0, 0.054]], 22, y2, -0.086), c.m("barrel"));
        b.add(rbox(62e-4, 28e-4, 0.03, 12e-4), "plastic.dark", { p: [0, y2 * 2 + 6e-4, -0.064], r: [0.06, 0, 0] });
        b.add(cyl(22e-4, 4e-3, 10).rotateZ(PI / 2), "metal.dark", { p: [0, y2 * 2 - 5e-4, -0.077] });
        const ro = 52e-4;
        const ri = 43e-4;
        const L = 0.088;
        const tip = lathe([[ri, 0], [ro, 0], [ro, L], [ri, L], [ri, 0]], 28, 40);
        const p = tip.getAttribute("position");
        for (let i = 0; i < p.count; i++) if (p.getY(i) > L - 1e-6) p.setY(i, L - (p.getX(i) + ro) * 0.55);
        tip.computeVertexNormals();
        tip.rotateX(PI / 2).translate(0, y2, -0.036);
        b.add(tip, c.m("tip"));
        b.mark("tip", [0, y2, -0.036 + L - ro * 0.55], aim([0, 0, 1]));
        b.mark("grip", [0, y2, -0.06], gripRot([0, 0, 1], [0, 1, 0]));
        return;
      }
      const y = 58e-4;
      const chrome = "metal.chrome";
      b.add(torus(92e-4, 19e-4, 8, 26).rotateX(PI / 2), chrome, { p: [0, y, -0.104] });
      b.add(rod([0, y, -0.095], [0, y, -0.055], 18e-4, 18e-4, 10), chrome);
      b.add(latheZ([[0, 0], [62e-4, 0], [64e-4, 2e-3], [64e-4, 8e-3], [62e-4, 0.01], [0, 0.01]], 20, y, -0.062), chrome);
      b.add(plateXZ([[-0.0165, -34e-4], [0.0165, -34e-4], [0.0192, -12e-4], [0.0192, 12e-4], [0.0165, 34e-4], [-0.0165, 34e-4], [-0.0192, 12e-4], [-0.0192, -12e-4]], 28e-4, y - 3e-4, 3e-4), chrome, { p: [0, 0, -0.058] });
      for (const s of [-1, 1]) b.add(rbox(16e-4, 42e-4, 0.042, 6e-4), chrome, { p: [s * 52e-4, y, -0.031] });
      b.add(rbox(62e-4, 14e-4, 0.042, 6e-4), chrome, { p: [0, y - 52e-4, -0.031] });
      b.add(latheZ([[0, 0], [6e-3, 0], [6e-3, 6e-3], [0, 6e-3]], 20, y, -0.012), chrome);
      b.add(latheZ([[0, 0], [42e-4, 0], [42e-4, 0.038], [0, 0.038]], 18, y, -0.05), "glass.clear");
      b.add(latheZ([[0, 0], [39e-4, 0], [39e-4, 0.03], [0, 0.03]], 16, y, -0.044), "liquid.water");
      b.add(latheZ([[0, 0], [4e-3, 0], [4e-3, 6e-3], [0, 6e-3]], 16, y, -0.0505), "rubber.accent");
      b.add(latheZ([[0, 0], [425e-5, 0], [425e-5, 4e-3], [0, 4e-3]], 16, y, -0.022), "paint.primary");
      b.add(latheZ([[0, 0], [45e-4, 0], [45e-4, 3e-3], [38e-4, 4e-3], [42e-4, 5e-3], [34e-4, 6e-3], [37e-4, 7e-3], [3e-3, 85e-4], [0, 86e-4]], 16, y, -6e-3), chrome);
      b.add(latheZ([[0, 0], [38e-4, 0], [38e-4, 35e-4], [24e-4, 65e-4], [16e-4, 95e-4], [0, 96e-4]], 14, y, 26e-4), c.m("tip", "plastic.accent"));
      b.add(latheZ([[0, 0], [3e-4, 0], [3e-4, 0.031], [5e-5, 0.0335], [0, 0.0335]], 8, y, 0.011), chrome);
      b.mark("tip", [0, y, 0.0445], aim([0, 0, 1]));
      b.mark("grip", [0, y, -0.03], gripRot([0, 0, 1], [0, 1, 0]));
    }
  }
};
function caster(b, o) {
  const p = b.part(o.name, { p: o.at });
  const hw = o.w / 2;
  const r = o.r;
  p.add(lathe([[r * 0.6, -hw * 0.85], [r * 0.9, -hw], [r, -hw * 0.4], [r, hw * 0.4], [r * 0.9, hw], [r * 0.6, hw * 0.85]], 18, 35).rotateZ(PI / 2), o.look);
  p.add(lathe([[0, -hw * 0.9], [r * 0.62, -hw * 0.9], [r * 0.66, -hw * 0.5], [r * 0.66, hw * 0.5], [r * 0.62, hw * 0.9], [0, hw * 0.9]], 16, 40).rotateZ(PI / 2), o.hub);
  p.mark("axle", [0, 0, 0]);
  return p;
}
function trayBox(b, W, H, D, t, look, r) {
  bx(b, W, t, D, look, [0, t / 2, 0], r);
  for (const s of [-1, 1]) {
    bx(b, W, H, t, look, [0, H / 2, s * (D / 2 - t / 2)], r);
    bx(b, t, H, D, look, [s * (W / 2 - t / 2), H / 2, 0], r);
  }
}
function lidBox(b, W, H, D, t, look, r) {
  bx(b, W, t, D, look, [0, H - t / 2, 0], r);
  for (const s of [-1, 1]) {
    bx(b, W, H, t, look, [0, H / 2, s * (D / 2 - t / 2)], r);
    bx(b, t, H, D, look, [s * (W / 2 - t / 2), H / 2, 0], r);
  }
}
function glove(b, look, side, t = 3e-3) {
  const k = t / 3e-3;
  b.add(ellipsoid(0.026, 55e-4 * k, 0.034, 14, 7), look, { p: [0, 55e-4 * k, -4e-3] });
  b.add(ellipsoid(0.023, 42e-4 * k, 0.026, 12, 6), look, { p: [0, 42e-4 * k, -0.048] });
  const fl = [0.034, 0.04, 0.038, 0.03];
  fl.forEach((l, i) => {
    const x = -0.0165 + i * 0.011;
    const y = 45e-4 * k;
    b.add(sweep([[x, y, 0.024], [x + (i - 1.5) * 2e-3, y * 1.05, 0.024 + l * 0.55], [x + (i - 1.5) * 3e-3, y * 0.8, 0.024 + l]], 48e-4 * Math.min(1, k), { seg: 8, radial: 8, caps: "round" }), look);
  });
  b.add(sweep([[side * 0.02, 4e-3 * k, -4e-3], [side * 0.033, 42e-4 * k, 0.012], [side * 0.038, 36e-4 * k, 0.03]], 52e-4 * Math.min(1, k), { seg: 8, radial: 8, caps: "round" }), look);
}
function sEll(a, c, n, t) {
  const e = 2 / n;
  const ca = Math.cos(t);
  const sa = Math.sin(t);
  return [a * Math.sign(ca) * Math.abs(ca) ** e, c * Math.sign(sa) * Math.abs(sa) ** e];
}
function softTub(a, c, n, prof, nu = 56) {
  return surface(nu, prof.length - 1, (u, v) => {
    const i = Math.min(prof.length - 2, Math.floor(v * (prof.length - 1) + 1e-9));
    const f = v * (prof.length - 1) - i;
    const d = lerp(prof[i][0], prof[i + 1][0], f);
    const y = lerp(prof[i][1], prof[i + 1][1], f);
    const [x, z] = sEll(Math.max(0, a - d), Math.max(0, c - d), n, u * TAU);
    return [x, y, z];
  }, { closedU: true });
}
function seamLoop(a, c, n, d, y, r) {
  const pts = [];
  for (let i = 0; i < 64; i++) {
    const [x, z] = sEll(a - d, c - d, n, i / 64 * TAU);
    pts.push([x, y, z]);
  }
  return sweep(pts, r, { seg: 128, radial: 6, closed: true });
}
const KITS = {
  case: { W: 0.3, D: 0.2, H: 0.1, t: 4e-3, r: 4e-3 },
  wall: { W: 0.3, D: 0.2, H: 0.1, t: 35e-4, r: 3e-3 },
  bag: { W: 0.3, D: 0.2, H: 0.12, t: 7e-3, r: 0.012 },
  pouch: { W: 0.17, D: 0.11, H: 0.065, t: 5e-3, r: 8e-3 }
};
function kitItems(F, set, gloveLook) {
  const small = set === "small";
  const items = [
    {
      x: small ? -0.095 : -0.09,
      z: -0.045,
      make: (p) => {
        p.add(lathe([[0, -0.03], [0.021, -0.03], [0.023, -0.028], [0.023, 0.028], [0.021, 0.03], [0, 0.03]], 18, 40).rotateZ(PI / 2), "cotton", { p: [0, 0.023, 0] });
        p.add(rbox(0.04, 15e-4, 0.03, 7e-4), "cotton", { p: [0, 8e-4, 0.025] });
      }
    },
    {
      x: 0,
      z: 0.047,
      make: (p) => {
        bx(p, 0.075, 0.022, 0.05, "paper.white", [0, 0.011, 0], 2e-3);
        bx(p, 0.0755, 6e-3, 0.0505, "paint.primary", [0, 0.016, 0], 1e-3);
        bx(p, 0.03, 6e-4, 0.012, "sand", [0.012, 0.0222, 8e-3], 3e-4);
      }
    },
    {
      x: small ? 2e-3 : -0.012,
      z: -0.045,
      make: (p) => {
        for (let i = 0; i < 2; i++) bx(p, 0.072, 6e-3, 0.072, "paper.white", [i * 4e-3, 3e-3 + i * 6e-3, i * 3e-3], 25e-4);
        bx(p, 0.04, 6e-4, 0.01, "paint.secondary", [4e-3, 0.0122, -0.02], 3e-4);
      }
    }
  ];
  if (!small) {
    items.push(
      {
        x: -0.095,
        z: 0.045,
        make: (p) => {
          p.add(lathe([[0, 0], [0.014, 0], [0.016, 3e-3], [0.016, 0.03], [0.012, 0.038], [8e-3, 0.041], [8e-3, 0.046], [0, 0.046]], 18, 40), "glass.amber");
          p.add(band(() => 0.016, 8e-3, 0.026, -1.4, 1.4, 4e-4), doubleSided("paper.white"));
          p.add(screwCap(95e-4, 0.013), "plastic.white", { p: [0, 0.042, 0] });
        }
      },
      {
        x: 0.098,
        z: 4e-3,
        make: (p) => scissors(p.at({ s: [0.8, 0.8, 0.8], r: [0, 0.04, 0] }), 0, "kit")
      }
    );
  }
  items.push({
    x: small ? 0.08 : 0.05,
    z: small ? 0 : -0.036,
    make: (p) => {
      glove(p.at({ s: [0.85, 1, 0.75] }), gloveLook, 1);
      glove(p.at({ p: [4e-3, 6e-3, 4e-3], r: [0, 0.18, 0], s: [0.85, 1, 0.75] }), gloveLook, -1);
    }
  });
  if (!small) {
    items.push({
      x: 0.062,
      z: 0.064,
      make: (p) => {
        p.add(lathe([[0.011, 0], [0.017, 0], [0.0175, 1e-3], [0.0175, 0.018], [0.017, 0.019], [0.011, 0.019], [0.011, 0]], 22, 40), "paper.white");
        p.add(lathe([[98e-4, 0], [0.011, 0], [0.011, 0.019], [98e-4, 0.019], [98e-4, 0]], 18, 40), "paper.kraft");
      }
    });
  }
  items.forEach((it, i) => it.make(F.part(`item${i}`, { p: [it.x, it.y ?? 0, it.z] })));
}
function ribbon(pts, w) {
  const n = pts.length;
  const pos = new Float32Array(n * 6);
  const nor = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)];
    const c = pts[Math.min(n - 1, i + 1)];
    let tx = c[0] - a[0];
    let ty = c[1] - a[1];
    const l = Math.hypot(tx, ty) || 1;
    tx /= l;
    ty /= l;
    const [x, y] = pts[i];
    pos.set([x - ty * w / 2, y + tx * w / 2, 0, x + ty * w / 2, y - tx * w / 2, 0], i * 6);
    nor.set([0, 0, 1, 0, 0, 1], i * 6);
  }
  const idx = [];
  for (let i = 0; i < n - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setAttribute("normal", new BufferAttribute(nor, 3));
  g.setIndex(idx);
  return white(g);
}
const gauss = (x, m, s) => Math.exp(-(((x - m) / s) ** 2));
const ecgAt = (p) => 0.12 * gauss(p, 0.16, 0.035) - 0.12 * gauss(p, 0.27, 8e-3) + gauss(p, 0.3, 0.011) - 0.28 * gauss(p, 0.325, 0.01) + 0.25 * gauss(p, 0.5, 0.05);
const plethAt = (p) => 0.85 * gauss(p, 0.32, 0.11) + 0.35 * gauss(p, 0.6, 0.08);
const ECG_PH = [0, 0.1, 0.13, 0.16, 0.19, 0.22, 0.26, 0.27, 0.285, 0.3, 0.315, 0.325, 0.34, 0.4, 0.45, 0.5, 0.55, 0.62, 0.8];
const PLETH_PH = [0, 0.1, 0.18, 0.25, 0.32, 0.4, 0.47, 0.54, 0.6, 0.67, 0.76, 0.88];
function traceGeo(fn, ph, beats, W, H, w) {
  const pts = [];
  const nb = Math.ceil(beats);
  for (let k = 0; k < nb; k++) {
    for (const p of ph) {
      const x = (k + p) / beats * W;
      if (x > W) break;
      pts.push([x, fn(p) * H]);
    }
  }
  pts.push([W, fn(beats % 1) * H]);
  return ribbon(pts, w);
}
function setHeartRate(obj, hr) {
  const beats = clamp(hr, 20, 250) / 60 * 4;
  obj.traverse((o) => {
    const m = o;
    const d = m.userData?.trace;
    if (!m.isMesh || !d) return;
    m.geometry.dispose();
    m.geometry = d.kind === "ecg" ? traceGeo(ecgAt, ECG_PH, beats, d.W, d.H, d.w) : traceGeo(plethAt, PLETH_PH, beats, d.W, d.H, d.w);
  });
  obj.userData.hr = Math.round(hr);
  refreshHr(obj);
}
function refreshHr(obj) {
  const m = obj.getObjectByName("hr");
  const lab = m?.userData.label;
  if (!lab) return;
  lab.style.fg = obj.userData.alarm ? "#ff4a4a" : "#5be37a";
  setLabel(obj, `HR
${obj.userData.hr ?? 72}`, "hr");
}
function pillow(a, bh, c, clip = 1, nu = 28, nv = 14) {
  const f = (w, e) => Math.sign(w) * Math.pow(Math.abs(w), e);
  const e1 = 0.32;
  const e2 = 0.55;
  const ring = (ph, u) => {
    const th = u * TAU;
    const sp = f(Math.sin(ph), e1);
    return [a * sp * f(Math.cos(th), e2), bh * f(Math.cos(ph), e1), c * sp * f(Math.sin(th), e2)];
  };
  const yt = clamp(clip, -1, 1);
  const ph0 = yt >= 1 ? 0 : Math.acos(Math.sign(yt) * Math.pow(Math.abs(yt), 1 / e1));
  const body2 = surface(nu, nv, (u, v) => ring(lerp(ph0, PI, v), u), { closedU: true });
  if (ph0 <= 1e-4) return white(body2);
  const cap = surface(nu, 2, (u, v) => {
    const p = ring(ph0, u);
    return [p[0] * (1 - v), p[1], p[2] * (1 - v)];
  }, { closedU: true });
  return white(merge([body2, cap], true));
}
function setBagFill(obj, v) {
  obj.traverse((o) => {
    const m = o;
    const d = m.userData?.bag;
    if (!m.isMesh || !d) return;
    m.geometry.dispose();
    m.geometry = pillow(d.a, d.b, d.c, lerp(-0.96, 1, clamp(v)), 24, 12);
    m.visible = v > 0.01;
  });
}
const MONITOR_SCREEN = () => colorMat(1194584, "screen");
const MAST_DROP = 0.3;
function ivLineGeo(d, drop) {
  const y0 = d.ty - drop;
  const pts = [[d.tx, y0, 0], [d.tx + 1e-3, y0 - 0.06, 6e-3], [d.tx + 4e-3, y0 - 0.12, 0.016]];
  const mid = (y0 - 0.12 + d.y1 + 0.06) / 2;
  if (y0 - 0.12 > d.y1 + 0.1) pts.push([lerp(d.tx, d.x1, 0.55), mid, lerp(0.016, d.z1, 0.7)]);
  pts.push([d.x1, d.y1 + 0.05, d.z1], [d.x1, d.y1, d.z1]);
  return white(sweep(pts, 21e-4, { seg: 40, radial: 6, caps: true }));
}
function setMast(obj, v) {
  const drop = (1 - v) * MAST_DROP;
  const m = obj.getObjectByName("mast");
  if (m) m.position.y = -drop;
  obj.traverse((o) => {
    const me = o;
    const d = me.userData?.ivLine;
    if (!me.isMesh || !d) return;
    me.geometry.dispose();
    me.geometry = ivLineGeo(d, drop);
  });
}
const medical = {
  firstAidKit: {
    desc: "First-aid kit, 30 x 20 x 10 cm: red (or green) hard case with a white cross, lid hinged at the back, carry handle and latches; inside lie a bandage roll, plaster box, gauze pads, amber antiseptic bottle, bandage scissors and a pair of nitrile gloves as separate parts (item0..5). Variants: hard case, white wall box (door opens to the front), soft zip bag with a top strap, small belt pouch (4 items)",
    category: "lab",
    tags: ["first aid", "medkit", "kit", "bandage", "rescue", "lifeguard", "camping", "survival", "vet", "health", "plaster"],
    variants: ["case", "wall", "bag", "pouch"],
    slots: { case: "plastic.primary", cross: "paint.white", trim: "plastic.dark" },
    anchors: ["grip", "inside", "item0", "item1", "item2", "item3"],
    budget: "medium",
    heroScale: 1.3,
    states: {
      open: {
        desc: "lid / door opening 0..1",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const l = obj.getObjectByName("lid");
          if (l) l.rotation.x = -1.95 * clamp(Number(v));
        }
      }
    },
    gallery: {
      open: { state: { open: 1 } },
      green: { color: "#1f9d55", state: { open: 0.6 } },
      wall: { variant: "wall", state: { open: 1 } },
      bag: { variant: "bag", state: { open: 1 } },
      pouch: { variant: "pouch", state: { open: 1 } }
    },
    build(c) {
      const v = c.variant;
      const k = KITS[v] ?? KITS.case;
      const { W, D, H, t, r } = k;
      const soft = v === "bag" || v === "pouch";
      const shell = c.m("case", v === "wall" ? "paint.white" : soft ? "fabric.primary" : void 0);
      const crossLook = c.m("cross", v === "wall" ? "paint.primary" : void 0);
      const trim = c.m("trim", soft ? "fabric.dark" : void 0);
      const cross = (p, s, th = 16e-4) => {
        bx(p, s, th, s * 0.3, crossLook, [0, 0, 0], 6e-4);
        bx(p, s * 0.3, th, s, crossLook, [0, 0, 0], 6e-4);
      };
      if (soft) {
        const bag = v === "bag";
        const a = W / 2;
        const cz = D / 2;
        const n = bag ? 4 : 2.6;
        const w = t;
        const hb2 = bag ? 0.085 : 0.036;
        const hl2 = bag ? 0.03 : 0.03;
        const bulge = bag ? 7e-3 : 6e-3;
        const b2 = c.b;
        b2.add(softTub(a, cz, n, [[9, w], [0.03, w], [w + 0.01, w + 3e-3], [w + 2e-3, w + 0.014], [w, hb2 - 6e-3], [w * 0.5, hb2], [0, hb2 - 4e-3], [-bulge * 0.6, hb2 * 0.75], [-bulge, hb2 * 0.45], [-bulge * 0.4, 0.012], [8e-3, 2e-3], [0.024, 0], [9, 0]]), shell);
        b2.add(seamLoop(a, cz, n, w * 0.5, hb2, 28e-4), "metal.dark");
        b2.add(seamLoop(a, cz, n, -5e-4, hb2 - 4e-3, 22e-4), trim);
        const zx = a * 0.55;
        const zz = sEll(a, cz, n, Math.acos(Math.min(1, 0.55 ** (n / 2))))[1];
        bx(b2, 0.012, 5e-3, 9e-3, "metal.steel", [zx, hb2 + 5e-4, zz - w * 0.3], 15e-4);
        b2.add(sweep([[zx, hb2 - 1e-3, zz + 2e-3], [zx, hb2 - 8e-3, zz + 45e-4], [zx, hb2 - 0.02, zz + 45e-4]], () => [32e-4, 11e-4], { seg: 8, radial: 8, caps: true, up: [1, 0, 0] }), "metal.steel");
        const fz = cz + bulge * (bag ? 0.95 : 0.9) + 6e-4;
        cross(b2.at({ p: [0, bag ? hb2 * 0.6 : hb2 * 0.5, fz], r: [PI / 2, 0, 0] }), bag ? 0.042 : 0.026);
        const hinge2 = b2.part("hinge", { p: [0, hb2, -cz] });
        const lid2 = hinge2.part("lid");
        const L2 = lid2.at({ p: [0, 0, cz] });
        L2.add(softTub(a, cz, n, [[9, hl2 + 7e-3], [0.05, hl2 + 5e-3], [0.016, hl2 + 1e-3], [4e-3, hl2 - 5e-3], [-bulge * 0.7, hl2 * 0.5], [0, 2e-3], [w * 0.5, 0], [w, 2e-3], [w + 2e-3, hl2 - w - 3e-3], [0.02, hl2 - w + 2e-3], [9, hl2 - w + 4e-3]]), shell);
        L2.add(seamLoop(a, cz, n, -3e-4, 35e-4, 22e-4), trim);
        cross(L2.at({ p: [0, hl2 + 68e-4, 0] }), Math.min(W, D) * 0.42, 14e-4);
        if (bag) {
          const zOut = (x, y) => cz * (1 - Math.min(1, Math.abs(x / a)) ** n) ** (1 / n) + bulge * Math.sin(PI * clamp(y / hb2)) + 35e-4;
          const sp = [];
          for (let i = 0; i <= 16; i++) {
            const x = lerp(-a * 0.82, a * 0.82, i / 16);
            const y = 0.013 + (hb2 - 0.027) * Math.abs(x / (a * 0.82)) ** 3;
            sp.push([x, y, zOut(x, y)]);
          }
          b2.add(sweep(sp, () => [16e-4, 0.012], { seg: 48, radial: 10, caps: true, up: [0, 0, 1] }), trim);
          for (const s of [-1, 1]) {
            const x = s * a * 0.82;
            b2.add(torus(8e-3, 16e-4, 5, 14), "metal.steel", { p: [x, hb2 - 0.012, zOut(x, hb2 - 0.012) - 1e-3], r: [0, s * 0.4, 0] });
          }
          b2.mark("grip", [0, 0.013, zOut(0, 0.013)], gripRot([1, 0, 0], [0, 0, 1]));
        } else {
          b2.add(sweep([[0, hb2 - 4e-3, -cz - 4e-3], [0, hb2 * 0.6, -cz - bulge - 8e-3], [0, hb2 * 0.3, -cz - bulge - 8e-3], [0, 6e-3, -cz + 2e-3]], () => [0.022, 15e-4], { seg: 18, radial: 10, caps: true, up: [1, 0, 0] }), trim);
          b2.mark("grip", [0, hb2 * 0.5, -cz - bulge - 9e-3], gripRot([1, 0, 0], [0, 0, -1]));
          for (const s of [-1, 1]) bx(L2, 0.012, 4e-3, D * 0.7, "fabric.dark", [s * a * 0.4, hl2 - w - 1e-3, 0], 15e-4);
        }
        const sc = bag ? 1 : 0.55;
        const F = b2.at({ p: [0, w, 0], s: [sc, sc, sc] });
        kitItems(F, bag ? "full" : "small", c.m("trim", "plastic.secondary"));
        b2.mark("inside", [0, w, 0]);
        return;
      }
      if (v === "wall") {
        const b2 = c.b.at({ p: [0, W / 2, -H / 2], r: basis([0, 1, 0], [0, 0, 1], [1, 0, 0]) });
        const hb2 = H * 0.82;
        const hl2 = H - hb2;
        trayBox(b2, W, hb2, D, t, shell, r);
        const hinge2 = b2.part("hinge", { p: [0, hb2, -D / 2] });
        const lid2 = hinge2.part("lid");
        const L2 = lid2.at({ p: [0, 0, D / 2] });
        lidBox(L2, W, hl2, D, t, shell, r);
        cross(L2.at({ p: [0, hl2 + 2e-4, 0] }), Math.min(W, D) * 0.46);
        cross(L2.at({ p: [0, hl2 - t - 9e-4, 0] }), Math.min(W, D) * 0.4, 12e-4);
        L2.add(lathe([[0, 0], [8e-3, 0], [9e-3, 6e-3], [6e-3, 0.014], [0, 0.015]], 14, 40), trim, { p: [W * 0.3, hl2, D / 2 - 0.03] });
        L2.mark("grip", [W * 0.3, hl2 + 0.012, D / 2 - 0.03], gripRot([1, 0, 0], [0, 1, 0]));
        bx(b2, W + 0.03, 6e-3, D + 0.03, "paint.white", [0, -3e-3, 0], 3e-3);
        const zb = -H / 2 + t;
        const sy = 0.15;
        bx(c.b, D - 2 * t, 4e-3, 0.074, "paint.white", [0, sy, zb + 0.037], 1e-3);
        const P = (i, p) => c.b.part(`item${i}`, { p });
        const i0 = P(0, [-0.062, t, zb + 0.03]);
        i0.add(lathe([[0, 0], [0.021, 0], [0.023, 2e-3], [0.023, 0.056], [0.021, 0.058], [0, 0.058]], 20, 40), "cotton");
        i0.add(torus(0.0232, 6e-4, 4, 20).rotateX(PI / 2), "paper.white", { p: [0, 0.03, 0] });
        const i1 = P(1, [-2e-3, t, zb + 0.02]);
        bx(i1, 0.05, 0.075, 0.022, "paper.white", [0, 0.0375, 0], 2e-3);
        bx(i1, 0.0505, 0.016, 0.0225, "paint.primary", [0, 0.06, 0], 1e-3);
        bx(i1, 0.016, 12e-4, 6e-4, crossLook, [0, 0.03, 0.0113], 3e-4);
        bx(i1, 12e-4 * 4, 0.016, 6e-4, crossLook, [0, 0.03, 0.0113], 3e-4);
        const i3 = P(3, [0.062, t, zb + 0.03]);
        i3.add(lathe([[0, 0], [0.014, 0], [0.016, 3e-3], [0.016, 0.03], [0.012, 0.038], [8e-3, 0.041], [8e-3, 0.046], [0, 0.046]], 18, 40), "glass.amber");
        i3.add(band(() => 0.016, 8e-3, 0.026, -1.4, 1.4, 4e-4), doubleSided("paper.white"));
        i3.add(screwCap(95e-4, 0.013), "plastic.white", { p: [0, 0.042, 0] });
        const i2 = P(2, [-0.045, sy + 2e-3, zb + 0.026]);
        for (let i = 0; i < 3; i++) bx(i2, 0.055, 7e-3, 0.05, "paper.white", [i * 2e-3, 35e-4 + i * 7e-3, -i * 1e-3], 25e-4);
        bx(i2, 0.03, 6e-4, 0.01, "paint.secondary", [2e-3, 0.0213, 0.012], 3e-4);
        const i5 = P(5, [0.048, sy + 2e-3, zb + 0.026]);
        glove(i5.at({ s: [0.8, 0.8, 0.62], r: [0, 0.2, 0] }), "plastic.secondary", 1);
        glove(i5.at({ p: [4e-3, 6e-3, 2e-3], s: [0.8, 0.8, 0.62], r: [0, -0.3, 0] }), "plastic.secondary", -1);
        const i4 = P(4, [0, sy + 2e-3, 0.021]);
        scissors(i4.at({ s: [0.6, 0.6, 0.6], r: [0, PI / 2, 0] }), 0, "kit");
        c.b.mark("inside", [0, t, 0]);
        return;
      }
      const b = c.b;
      const hb = H * 0.62;
      const hl = H - hb;
      trayBox(b, W, hb, D, t, shell, r);
      const hinge = b.part("hinge", { p: [0, hb, -D / 2] });
      const lid = hinge.part("lid");
      const L = lid.at({ p: [0, 0, D / 2] });
      lidBox(L, W, hl, D, t, shell, r);
      cross(L.at({ p: [0, hl + 2e-4, 0] }), Math.min(W, D) * 0.46);
      cross(L.at({ p: [0, hl * 0.5, D / 2 + 2e-4], r: [PI / 2, 0, 0] }), hl * 0.72);
      cross(L.at({ p: [0, hl - t - 9e-4, 0] }), Math.min(W, D) * 0.4, 12e-4);
      for (const s of [-1, 1]) b.add(rod([s * W * 0.28 - 0.025, hb, -D / 2 - 35e-4], [s * W * 0.28 + 0.025, hb, -D / 2 - 35e-4], 45e-4, 45e-4, 12), trim);
      for (const s of [-1, 1]) bx(b, 0.024, 0.026, 7e-3, trim, [s * W * 0.33, hb - 8e-3, D / 2 + 3e-3], 2e-3);
      const hy = hb - 0.016;
      for (const s of [-1, 1]) bx(b, 0.014, 0.018, 0.01, trim, [s * 0.065, hy, D / 2 + 4e-3], 3e-3);
      b.add(sweep([[-0.065, hy, D / 2 + 6e-3], [-0.05, hy - 4e-3, D / 2 + 0.028], [0.05, hy - 4e-3, D / 2 + 0.028], [0.065, hy, D / 2 + 6e-3]], () => [6e-3, 85e-4], { seg: 16, radial: 8, up: [0, 1, 0] }), trim);
      b.mark("grip", [0, hy - 4e-3, D / 2 + 0.028], gripRot([1, 0, 0], [0, 0, 1]));
      kitItems(b.at({ p: [0, t, 0] }), "full", "plastic.secondary");
      b.mark("inside", [0, t, 0]);
    }
  },
  vitalsMonitor: {
    desc: "Patient vitals monitor with a 35 cm screen (display mesh with UVs): green ECG trace, cyan pleth trace and HR / SpO2 / NIBP readouts (labels hr, spo2, bp), carry handle, red alarm lamp, buttons and knob; on a rolling five-caster pole (1.35 m), a bed-rail hook mount or a desk foot. States on, alarm (red lamp, red frame, red HR) and heartRate (redraws the traces and HR)",
    category: "lab",
    tags: ["monitor", "vitals", "ecg", "ekg", "heart", "hospital", "surgery", "icu", "medical", "vet", "space", "dentist"],
    variants: ["pole", "rail", "desk"],
    slots: { body: "plastic.white", stand: "plastic.grey", bezel: "plastic.dark" },
    anchors: ["screen", "top"],
    budget: "medium",
    params: { spo2: "SpO2 readout text (default 98)", bp: "blood pressure text (default 120/80)" },
    states: {
      on: {
        desc: "powered: screen lit with traces and readouts",
        default: true,
        apply: (obj, v) => {
          vis(obj, "ui", !!v);
          partLook(obj, "display", v ? MONITOR_SCREEN() : "lacquer.black");
          partLook(obj, "led", v ? "glow.ok" : "plastic.dark");
        }
      },
      alarm: {
        desc: "alarm: red lamp and screen frame lit, HR in red",
        default: false,
        apply: (obj, v) => {
          obj.userData.alarm = !!v;
          partLook(obj, "alarmLamp", v ? "glow.bad" : "lacquer.red");
          vis(obj, "alarmFrame", !!v);
          refreshHr(obj);
        }
      },
      heartRate: {
        desc: "heart rate in bpm (20..250): ECG / pleth beat spacing and HR readout",
        default: 72,
        range: [20, 250],
        apply: (obj, v) => setHeartRate(obj, Number(v))
      }
    },
    gallery: {
      alarm: { state: { alarm: true, heartRate: 148 } },
      rail: { variant: "rail", state: { heartRate: 58 } },
      off: { variant: "desk", state: { on: false } }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const body2 = c.m("body");
      const stand = c.m("stand");
      const HW = 0.38;
      const HH = 0.29;
      const HD = 0.11;
      let yc = 0.2;
      let mz = 0;
      if (v === "pole") {
        yc = 1.2;
        mz = 0.09;
        b.add(lathe([[0, 0.07], [0.055, 0.07], [0.06, 0.09], [0.045, 0.125], [0, 0.13]], 20, 40), stand);
        for (let i = 0; i < 5; i++) {
          const a = i / 5 * TAU + PI / 5;
          const ex = Math.sin(a) * 0.29;
          const ez = Math.cos(a) * 0.29;
          b.add(sweep([[Math.sin(a) * 0.04, 0.1, Math.cos(a) * 0.04], [ex * 0.6, 0.085, ez * 0.6], [ex, 0.072, ez]], () => [0.012, 0.022], { seg: 8, radial: 8, up: [0, 1, 0] }), stand);
          b.add(cyl(0.015, 0.024, 12), "plastic.dark", { p: [ex, 0.05, ez] });
          caster(b, { r: 0.03, w: 0.022, look: "rubber.black", hub: "plastic.grey", name: `caster${i}`, at: [ex, 0.03, ez] });
        }
        b.add(cyl(0.016, 0.98, 14), "metal.chrome", { p: [0, 0.11, 0] });
        b.add(lathe([[0, 0], [0.024, 0], [0.024, 0.05], [0.018, 0.06], [0, 0.06]], 16, 40), stand, { p: [0, 0.62, 0] });
        bx(b, 0.07, 0.12, 0.06, stand, [0, yc - 0.02, 0], 8e-3);
      } else if (v === "rail") {
        yc = 0.25;
        bx(b, 0.08, 0.17, 0.02, stand, [0, 0.135, -0.055], 5e-3);
        b.add(sweep([[0, 0.06, -0.06], [0, 0.07, -0.085], [0, 0.06, -0.11], [0, 0, -0.112]], () => [0.035, 7e-3], { seg: 14, radial: 8, up: [1, 0, 0] }), stand);
        bx(b, 0.07, 0.03, 0.012, stand, [0, 0.025, -0.06], 4e-3);
        b.add(cyl(0.011, 0.02, 12).rotateX(PI / 2), "plastic.dark", { p: [0, 0.025, -0.054] });
        mz = 0;
      } else {
        yc = 0.235;
        bx(b, 0.26, 0.016, 0.18, stand, [0, 8e-3, 0], 6e-3);
        bx(b, 0.06, 0.1, 0.04, stand, [0, 0.06, -0.03], 8e-3);
        mz = 0.04;
      }
      const m = b.at({ p: [0, yc, mz] });
      bx(m, HW, HH, HD, body2, [0, 0, -HD / 2], 0.022);
      m.add(sweep([[-0.12, HH / 2 - 0.01, -0.06], [-0.11, HH / 2 + 0.04, -0.06], [0.11, HH / 2 + 0.04, -0.06], [0.12, HH / 2 - 0.01, -0.06]], () => [0.011, 0.016], { seg: 16, radial: 8, up: [0, 0, 1] }), stand);
      m.add(lathe([[0, 0], [0.022, 0], [0.022, 8e-3], [0, 8e-3]], 16, 40), stand, { p: [0.15, HH / 2 - 2e-3, -0.03] });
      const al = m.part("alarmLamp", { p: [0.15, HH / 2 + 6e-3, -0.03] });
      al.add(lathe([[0, 0], [0.018, 0], [0.019, 0.012], [0.012, 0.024], [0, 0.027]], 16, 50), "lacquer.red");
      for (let i = 0; i < 4; i++) bx(m, 0.2, 8e-3, 4e-3, c.m("bezel"), [0, -0.06 + i * 0.03, -HD - 1e-3], 2e-3);
      const sw = 0.3;
      const sh = 0.2;
      const S = m.at({ p: [-0.022, 4e-3, 0.011] });
      screenFace(S, { w: sw, h: sh, bezel: 0.011, look: c.m("bezel"), screen: MONITOR_SCREEN(), depth: 0.014, name: "display" });
      for (let i = 0; i < 4; i++) bx(m, 0.022, 0.016, 8e-3, "plastic.grey", [0.163, 0.09 - i * 0.032, 3e-3], 3e-3);
      m.add(cyl(0.013, 0.012, 18).rotateX(PI / 2), "plastic.dark", { p: [0.163, -0.06, 4e-3] });
      const led = m.part("led", { p: [0.163, -0.11, 1e-3] });
      led.add(sphere(4e-3, 8, 6).scale(1, 1, 0.5), "glow.ok");
      const af = S.part("alarmFrame", { p: [0, 0, 12e-4] });
      for (const s of [-1, 1]) {
        af.add(rbox(sw, 5e-3, 1e-3, 4e-4), "glow.bad", { p: [0, s * (sh / 2 - 25e-4), 0] });
        af.add(rbox(5e-3, sh, 1e-3, 4e-4), "glow.bad", { p: [s * (sw / 2 - 25e-4), 0, 0] });
      }
      af.p.g.visible = false;
      const ui = S.part("ui", { p: [0, 0, 14e-4] });
      const TW = 0.19;
      const ex0 = -sw / 2 + 8e-3;
      const e = ui.mesh("ecg", ribbon([[0, 0], [TW, 0]], 2e-3), "glow.ok", { p: [ex0, 0.05, 0] });
      e.userData.trace = { kind: "ecg", W: TW, H: 0.036, w: 22e-4 };
      const p2 = ui.mesh("pleth", ribbon([[0, 0], [TW, 0]], 2e-3), "glow.interact", { p: [ex0, -0.01, 0] });
      p2.userData.trace = { kind: "pleth", W: TW, H: 0.03, w: 22e-4 };
      for (const me of [e, p2]) me.castShadow = false;
      const resp = [];
      for (let i = 0; i <= 24; i++) resp.push([i / 24 * TW, Math.sin(i / 24 * TAU * 1.5) * 8e-3]);
      ui.add(ribbon(resp, 2e-3), "glow.hot", { p: [ex0, -0.06, 0] });
      for (const y of [0.04, -0.02, -0.06]) ui.add(rbox(TW, 6e-4, 3e-4, 1e-4), "plastic.grey", { p: [ex0 + TW / 2, y - 4e-3, -5e-4] });
      const rx = sw / 2 - 0.05;
      const lab = (name, text, fg, y, h) => {
        const me = labelPlate(ui.at({ p: [rx, y, 2e-4] }), { w: 0.088, h, text, bg: "#0e1622", fg, plate: false, name });
        me.castShadow = false;
      };
      lab("hr", "HR\n72", "#5be37a", 0.058, 0.07);
      lab("spo2", `SpO2
${c.param("spo2", 98)}`, "#5fe0ff", -0.012, 0.06);
      lab("bp", `NIBP
${c.param("bp", "120/80")}`, "#f3efe6", -0.072, 0.05);
      m.mark("screen", [-0.022, 4e-3, 0.014]);
      m.mark("top", [0, HH / 2, -HD / 2]);
    }
  },
  ivStand: {
    desc: "IV drip stand, 1.95 m telescopic chrome pole (height state slides the mast down to 1.65 m) on a five-caster base, two ram-horn hooks, a hanging saline bag (fill state lowers the level) with a label, drip chamber (drip state shows falling drops), roller clamp and tubing through an infusion pump clamped to the pole, ending in a luer connector clipped to the pole (tubeEnd)",
    category: "lab",
    tags: ["iv", "drip", "infusion", "saline", "hospital", "vet", "surgery", "pole", "pump", "medical"],
    slots: { pole: "metal.chrome", base: "plastic.grey", pump: "plastic.white", fluid: "liquid.water" },
    anchors: ["hook0", "hook1", "bag", "tubeEnd"],
    budget: "large",
    params: { label: 'bag label text (default "0.9% NaCl\\n500 ml")' },
    states: {
      fill: { desc: "bag fluid level 0..1", default: 0.75, range: [0, 1], apply: (obj, v) => setBagFill(obj, Number(v)) },
      drip: { desc: "drops falling in the drip chamber", default: true, apply: (obj, v) => vis(obj, "drops", !!v) },
      height: {
        desc: "telescopic mast 0..1 (1 = hooks at 1.95 m, 0 = slid down to 1.65 m); the drip line follows",
        default: 1,
        range: [0, 1],
        apply: (obj, v) => setMast(obj, clamp(Number(v)))
      }
    },
    gallery: { low: { state: { fill: 0.12, drip: false, height: 0 } } },
    build(c) {
      const b = c.b;
      const pole = c.m("pole");
      const base = c.m("base");
      b.add(lathe([[0, 0.06], [0.05, 0.06], [0.055, 0.08], [0.03, 0.12], [0, 0.125]], 20, 40), base);
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * TAU;
        const ex = Math.sin(a) * 0.3;
        const ez = Math.cos(a) * 0.3;
        b.add(sweep([[Math.sin(a) * 0.035, 0.09, Math.cos(a) * 0.035], [ex * 0.55, 0.075, ez * 0.55], [ex, 0.064, ez]], () => [0.01, 0.018], { seg: 8, radial: 8, up: [0, 1, 0] }), base);
        b.add(cyl(0.013, 0.02, 12), "plastic.dark", { p: [ex, 0.046, ez] });
        caster(b, { r: 0.026, w: 0.02, look: "rubber.black", hub: "plastic.grey", name: `caster${i}`, at: [ex, 0.026, ez] });
      }
      b.add(cyl(0.0135, 1.1, 14), pole, { p: [0, 0.1, 0] });
      b.add(lathe([[0, 0], [0.019, 0], [0.02, 6e-3], [0.02, 0.03], [0.017, 0.036], [0, 0.036]], 16, 40), base, { p: [0, 1.18, 0] });
      b.add(cyl(8e-3, 0.03, 10).rotateZ(PI / 2), "plastic.dark", { p: [0.035, 1.198, 0] });
      const mast = b.part("mast");
      mast.add(cyl(0.0105, 0.69, 14), pole, { p: [0, 1.18, 0] });
      mast.add(lathe([[0, 0], [0.016, 0], [0.018, 0.012], [0.012, 0.025], [0, 0.026]], 14, 40), pole, { p: [0, 1.86, 0] });
      for (const s of [-1, 1]) {
        const pts = [[0, 1.875, 0], [s * 0.06, 1.872, 0], [s * 0.105, 1.885, 0], [s * 0.12, 1.92, 0], [s * 0.11, 1.95, 0]];
        mast.add(sweep(pts, 55e-4, { seg: 16, radial: 8, caps: [true, "round"] }), pole);
        mast.mark(`hook${s < 0 ? 0 : 1}`, [s * 0.108, 1.878, 0]);
      }
      const bxp = -0.108;
      const bA = 0.07;
      const bB = 0.135;
      const bC = 0.02;
      const by = 1.86 - 0.02 - bB;
      mast.add(rbox(0.03, 0.03, 4e-3, 18e-4), "glass.clear", { p: [bxp, 1.856, 0] });
      mast.add(torus(7e-3, 16e-4, 5, 14), "plastic.white", { p: [bxp, 1.865, 0] });
      mast.add(pillow(bA, bB, bC), "glass.clear", { p: [bxp, by, 0] });
      mast.add(rbox(bA * 1.9, 6e-3, bC * 0.8, 2e-3), "glass.clear", { p: [bxp, by + bB - 2e-3, 0] });
      const lq = mast.mesh("liquid", pillow(bA * 0.93, bB * 0.93, bC * 0.82, 0.5, 24, 12), c.m("fluid"), { p: [bxp, by, 0] });
      lq.userData.bag = { a: bA * 0.93, b: bB * 0.93, c: bC * 0.82 };
      lq.castShadow = false;
      const lbl = labelPlate(mast.at({ p: [bxp, by + 0.025, bC + 12e-4] }), { w: 0.085, h: 0.056, text: c.param("label", "0.9% NaCl\n500 ml"), bg: "#f4f1ea", fg: "#2a5c9a", plate: false, name: "label" });
      lbl.castShadow = false;
      const py = by - bB;
      mast.add(cyl(4e-3, 0.022, 10), "plastic.white", { p: [bxp + 0.015, py - 0.016, 0] });
      mast.add(cyl(35e-4, 0.024, 10), "plastic.white", { p: [bxp - 0.012, py - 0.018, 0] });
      const cy0 = py - 0.012;
      mast.add(lathe([[0, 0], [95e-4, 4e-3], [0.0105, 0.012], [0.0105, 0.05], [75e-4, 0.058], [35e-4, 0.064], [0, 0.064]], 16, 40), "glass.clear", { p: [bxp - 0.012, cy0 - 0.075, 0] });
      mast.add(lathe([[0, 0], [93e-4, 45e-4], [95e-4, 0.02], [0, 0.02]], 14, 40), c.m("fluid"), { p: [bxp - 0.012, cy0 - 0.075, 0] });
      mast.add(cyl(6e-3, 0.012, 12), "plastic.white", { p: [bxp - 0.012, cy0 - 0.016, 0] });
      const drops = mast.part("drops", { p: [bxp - 0.012, cy0 - 0.03, 0] });
      for (const [y, s] of [[0, 1], [-0.022, 0.8]]) drops.add(lathe([[0, -2e-3], [15e-4, -12e-4], [18e-4, 4e-4], [8e-4, 22e-4], [0, 32e-4]], 8, 60).scale(s, s, s), c.m("fluid"), { p: [0, y, 0] });
      const ty = cy0 - 0.075;
      const tx = bxp - 0.012;
      bx(mast, 0.014, 0.034, 0.012, "plastic.white", [tx + 2e-3, ty - 0.08, 4e-3], 3e-3);
      mast.add(cyl(6e-3, 0.012, 10).rotateX(PI / 2), "plastic.secondary", { p: [tx + 2e-3, ty - 0.076, 0.011] });
      const pumpY = 0.95;
      const pz = 0.075;
      const line = { tx, ty, x1: -0.045, y1: pumpY + 0.093, z1: pz };
      const lm = b.mesh("ivLine", ivLineGeo(line, 0), "glass.tinted");
      lm.userData.ivLine = line;
      lm.castShadow = false;
      const tube2 = [[-0.045, pumpY - 0.093, pz], [-0.046, pumpY - 0.17, pz + 4e-3], [-0.03, pumpY - 0.3, pz + 0.01], [0.02, pumpY - 0.33, 0.05], [0.04, pumpY - 0.28, 0.026], [0.04, pumpY - 0.25, 0.026]];
      b.add(sweep(tube2, 21e-4, { seg: 40, radial: 6, caps: true }), "glass.tinted");
      const endP = [0.04, pumpY - 0.25, 0.026];
      b.add(rod([0.04, pumpY - 0.262, 0.026], [0.04, pumpY - 0.235, 0.026], 45e-4, 35e-4, 10), "plastic.white");
      bx(b, 0.04, 0.016, 0.02, "plastic.white", [0.022, pumpY - 0.25, 0.012], 4e-3);
      b.mark("tubeEnd", [endP[0], endP[1] - 0.014, endP[2]], aim([0, -1, 0]));
      const P = b.at({ p: [0, pumpY, pz] });
      bx(P, 0.13, 0.17, 0.09, c.m("pump"), [0, 0, 0], 0.012);
      for (const s of [-1, 1]) P.add(cyl(45e-4, 8e-3, 10), "plastic.grey", { p: [-0.045, s > 0 ? 0.084 : -0.092, 0] });
      bx(P, 0.05, 0.05, 0.04, base, [0, 0, -0.06], 6e-3);
      P.add(cyl(8e-3, 0.04, 10).rotateZ(PI / 2), "plastic.dark", { p: [0.025, 0, -0.075] });
      screenFace(P.at({ p: [0, 0.04, 0.046] }), { w: 0.09, h: 0.045, bezel: 6e-3, look: "plastic.dark", screen: "glow.screen", depth: 6e-3, name: "pumpDisplay" });
      const pl = labelPlate(P.at({ p: [0, 0.04, 0.0475] }), { w: 0.084, h: 0.04, text: "125 ml/h", bg: "#0e1622", fg: "#7fd8ff", plate: false, name: "rate" });
      pl.castShadow = false;
      for (let i = 0; i < 6; i++) bx(P, 0.024, 0.014, 6e-3, i === 5 ? "plastic.secondary" : "plastic.grey", [-0.03 + i % 3 * 0.03, -0.02 - Math.floor(i / 3) * 0.024, 0.046], 3e-3);
      bx(P, 0.012, 0.14, 6e-3, "plastic.grey", [-0.045, 0, 0.046], 2e-3);
      mast.mark("bag", [bxp, by, bC], aim([0, 0, 1]));
    }
  }
};
const CHAIRS = {
  standard: { rw: 0.3, seatY: 0.5, backTop: 0.92, rims: true, camber: 0, handles: true, caster: 0.095 },
  transport: { rw: 0.16, seatY: 0.5, backTop: 0.92, rims: false, camber: 0, handles: true, caster: 0.095 },
  sport: { rw: 0.3, seatY: 0.48, backTop: 0.72, rims: true, camber: 0.2, handles: false, caster: 0.05 }
};
function sling(b, look, w, a, c, sag, n) {
  const g = surface(10, 8, (u, v) => {
    const x = (u - 0.5) * w;
    const s = sag * Math.sin(PI * u);
    return [x, lerp(a[1], c[1], v) + n[1] * s, lerp(a[2], c[2], v) + n[2] * s];
  }, { flip: true });
  b.add(g, doubleSided(look));
}
const furniture = {
  wheelchair: {
    desc: "Folding wheelchair, about 1 m long x 0.95 m tall: chrome cross-braced frame, sagging sling seat and back, 60 cm spoked rear wheels with push rims, front swivel casters, flip-up footplates, armrests and push handles. Variants: standard, hospital transport (small rear wheels, attendant-pushed), sport (cambered wheels, low back, no handles). States wheelSpin (turns) and folded",
    category: "furniture",
    tags: ["wheelchair", "accessibility", "hospital", "airport", "disability", "chair", "transport", "medical"],
    variants: ["standard", "transport", "sport"],
    slots: { frame: "metal.chrome", seat: "fabric.dark", tyre: "rubber.black", trim: "plastic.dark" },
    anchors: ["seat", "handleL", "handleR", "rimL", "rimR"],
    budget: "large",
    states: {
      wheelSpin: {
        desc: "rear wheel rotation in turns (casters follow)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const a = -Number(v) * TAU;
          for (const n of ["wheelL", "wheelR"]) {
            const w = obj.getObjectByName(n);
            if (w) w.rotation.x = a;
          }
          for (const n of ["casterWheelL", "casterWheelR"]) {
            const w = obj.getObjectByName(n);
            if (w) w.rotation.x = a * 3;
          }
        }
      },
      folded: {
        desc: "folded flat: the sides close together, slings collapse, footplates flip up",
        default: false,
        apply: (obj, v) => {
          const f = !!v;
          for (const [n, s] of [["sideL", 1], ["sideR", -1]]) {
            const o = obj.getObjectByName(n);
            if (o) o.position.x = f ? s * 0.17 : 0;
          }
          for (const n of ["slings", "brace"]) {
            const o = obj.getObjectByName(n);
            if (o) o.scale.x = f ? 0.25 : 1;
          }
          for (const [n, s] of [["footL", 1], ["footR", -1]]) {
            const o = obj.getObjectByName(n);
            if (o) o.rotation.z = f ? s * 1.45 : 0;
          }
        }
      }
    },
    gallery: {
      transport: { variant: "transport", slots: { seat: "fabric.secondary" } },
      sport: { variant: "sport", slots: { frame: "paint.primary" } },
      folded: { state: { folded: true } }
    },
    build(c) {
      const b = c.b;
      const k = CHAIRS[c.variant] ?? CHAIRS.standard;
      const frame = c.m("frame");
      const tyre = c.m("tyre");
      const trim = c.m("trim");
      const tr = 0.0125;
      const sx = 0.235;
      const sy = k.seatY;
      const axZ = k.rw > 0.2 ? -0.2 : -0.25;
      const axY = k.rw;
      const cz = 0.3;
      const crw = k.caster;
      const bt = k.backTop;
      const T = (pts, r = tr) => sweep(pts, r, { seg: Math.max(6, pts.length * 4), radial: 8, caps: true });
      for (const s of [-1, 1]) {
        const side = b.part(s < 0 ? "sideL" : "sideR");
        const x = s * sx;
        side.add(T([[x, sy * 0.46, -0.24], [x, sy * 0.46, 0.25], [x, sy * 0.52, 0.29]]), frame);
        side.add(T([[x, sy, -0.22], [x, sy, 0.27]]), frame);
        const backTop = [x, bt, -0.27];
        side.add(T([[x, sy * 0.46, -0.235], [x, sy + 0.05, -0.24], backTop]), frame);
        if (k.handles) {
          side.add(T([backTop, [x, bt + 0.025, -0.3], [x, bt + 0.03, -0.36]]), frame);
          side.add(rod([x, bt + 0.03, -0.33], [x, bt + 0.032, -0.43], 0.017, 0.017, 12), trim);
          side.mark(s < 0 ? "handleL" : "handleR", [x, bt + 0.031, -0.39], gripRot([0, 0, -1], [0, 1, 0]));
        } else {
          side.mark(s < 0 ? "handleL" : "handleR", backTop, gripRot([0, 0, -1], [0, 1, 0]));
        }
        side.add(T([[x, sy, 0.26], [x, sy * 0.75, 0.29], [x, crw * 2 + 0.06, 0.3]]), frame);
        if (c.variant !== "sport") {
          side.add(T([[x, sy, -0.18], [x, sy + 0.2, -0.18], [x, sy + 0.2, 0.14], [x, sy, 0.16]], 0.011), frame);
          side.add(rbox(0.05, 0.03, 0.3, 0.012), trim, { p: [x, sy + 0.215, -0.02] });
        }
        side.add(rbox(0.012, 0.12, 0.08, 4e-3), frame, { p: [x, Math.max(sy * 0.46, axY), axZ] });
        const wx = s * (sx + 0.06);
        const camber = k.camber;
        const wheelPivot = side.part(`camber${s < 0 ? "L" : "R"}`, { p: [wx, axY, axZ], r: [0, 0, s * camber * 0.5] });
        const w = wheel(wheelPivot, { r: k.rw, width: 0.032, style: "bike", look: tyre, rim: frame, spokes: k.rw > 0.2 ? 24 : 10, name: s < 0 ? "wheelL" : "wheelR" });
        w.add(torus(k.rw * 0.97, k.rw * 0.05, 6, 40).rotateY(PI / 2), tyre);
        side.add(rod([x, axY, axZ], [wx, axY, axZ], 8e-3, 8e-3, 8), "metal.steel");
        if (k.rims) {
          const rr = k.rw - 0.03;
          w.add(torus(rr, 85e-4, 6, 40).rotateY(PI / 2), frame, { p: [s * 0.04, 0, 0] });
          for (let i = 0; i < 6; i++) {
            const a = i / 6 * TAU;
            w.add(rod([s * 0.012, Math.cos(a) * rr, Math.sin(a) * rr], [s * 0.04, Math.cos(a) * rr, Math.sin(a) * rr], 4e-3, 4e-3, 6), frame);
          }
          const ra = 0.6;
          side.mark(s < 0 ? "rimL" : "rimR", [wx + s * 0.04, axY + Math.cos(ra) * rr, axZ + Math.sin(ra) * rr], gripRot([0, -Math.sin(ra), Math.cos(ra)], [s, 0, 0]));
        } else {
          side.mark(s < 0 ? "rimL" : "rimR", [wx, axY + k.rw, axZ]);
          side.add(rod([x, sy * 0.46, -0.24], [x + s * 0.02, sy * 0.62, -0.3], 6e-3, 6e-3, 6), trim);
        }
        const cx = x;
        side.add(lathe([[0, 0], [0.018, 0], [0.018, 0.04], [0, 0.04]], 12, 40), frame, { p: [cx, crw * 2 + 0.03, cz] });
        side.add(rod([cx, crw * 2 + 0.03, cz], [cx, crw * 2 + 5e-3, cz - 0.02], 8e-3, 8e-3, 8), frame);
        for (const f of [-1, 1]) side.add(rbox(4e-3, crw + 0.02, 0.016, 15e-4), frame, { p: [cx + f * 0.022, crw + 8e-3, cz - 0.03] });
        side.add(rbox(0.05, 8e-3, 0.02, 3e-3), frame, { p: [cx, crw * 2 + 0.012, cz - 0.025] });
        caster(side, { r: crw, w: 0.03, look: tyre, hub: "plastic.grey", name: s < 0 ? "casterWheelL" : "casterWheelR", at: [cx, crw, cz - 0.03] });
        const hz = 0.43;
        const hy = Math.max(0.12, crw * 2 + 0.02);
        side.add(T([[x, sy - 0.02, 0.27], [x, (sy + hy) / 2, 0.35], [x, hy + 0.012, hz]], 0.011), frame);
        const foot = side.part(s < 0 ? "footL" : "footR", { p: [x, hy, hz] });
        foot.add(rbox(0.17, 0.01, 0.13, 4e-3), trim, { p: [-s * 0.085, 0, 0] });
      }
      const br = b.part("brace");
      for (const s of [-1, 1]) br.add(rod([-sx, sy * 0.47, s * 0.02], [sx, sy - 0.01, -s * 0.02], 0.011, 0.011, 8).rotateY(0), frame);
      br.add(rod([0, sy * 0.73, -0.025], [0, sy * 0.73, 0.025], 8e-3, 8e-3, 8), "metal.steel");
      const sl = b.part("slings");
      sling(sl, c.slot("seat"), sx * 2 + 0.012, [0, sy + 5e-3, -0.22], [0, sy + 5e-3, 0.24], 0.025, [0, -1, 0]);
      sling(sl, c.slot("seat"), sx * 2 + 0.012, [0, sy + 0.06, -0.243], [0, bt - 0.02, -0.268], 0.03, [0, 0, -1]);
      b.mark("seat", [0, sy - 0.01, 0]);
    }
  },
  dentalChair: {
    desc: "Dental treatment unit, 2 m reclined: lift pedestal on a floor plate, upholstered seat, back with headrest and leg rest (recline state lays it flat), articulated overhead operating lamp on a post (lamp state lights it), instrument tray on a swing arm with three hanging handpieces, ceramic spittoon bowl with a cup filler, and a foot control cabled to the base. Salon variant: black recliner on a chrome hydraulic disc, no dental equipment (barber / beauty)",
    category: "furniture",
    tags: ["dentist", "dental chair", "treatment", "clinic", "recliner", "lamp", "spittoon", "barber", "salon", "medical"],
    variants: ["dental", "salon"],
    slots: { upholstery: "paint.secondary", body: "paint.white", trim: "plastic.grey" },
    anchors: ["seat", "head", "tray", "lamp"],
    budget: "large",
    states: {
      recline: {
        desc: "back recline 0..1 (0 = sitting up, 1 = lying flat); head anchor follows",
        default: 0.6,
        range: [0, 1],
        apply: (obj, v) => {
          const k = clamp(Number(v));
          const back = obj.getObjectByName("back");
          if (back) back.rotation.x = -(0.22 + 1.3 * k);
          const leg = obj.getObjectByName("legrest");
          if (leg) leg.rotation.x = 0.55 - 0.45 * k;
        }
      },
      lamp: {
        desc: "operating lamp lit",
        default: true,
        apply: (obj, v) => partLook(obj, "lens", v ? "glow.warm" : "plastic.white")
      }
    },
    gallery: {
      upright: { state: { recline: 0, lamp: false } },
      flat: { state: { recline: 1 } },
      salon: { variant: "salon", state: { recline: 0.2 } }
    },
    build(c) {
      const b = c.b;
      const salon = c.variant === "salon";
      const up = c.m("upholstery", salon ? "lacquer.black" : void 0);
      const body2 = c.m("body", salon ? "metal.chrome" : void 0);
      const trim = c.m("trim", salon ? "metal.chrome" : void 0);
      const sy = 0.5;
      if (salon) {
        b.add(lathe([[0, 0], [0.3, 0], [0.31, 0.012], [0.28, 0.03], [0, 0.034]], 32, 40), "metal.chrome");
        b.add(lathe([[0, 0.03], [0.07, 0.03], [0.07, 0.36], [0.08, 0.38], [0.08, 0.42], [0, 0.42]], 20, 40), "metal.chrome");
        b.add(rod([0.05, 0.12, 0.03], [0.14, 0.07, 0.2], 0.012, 0.01, 8), "metal.chrome");
        b.add(rbox(0.06, 0.016, 0.07, 6e-3), "rubber.black", { p: [0.145, 0.07, 0.21], r: [0.3, 0.45, 0] });
      } else {
        bx(b, 0.62, 0.035, 0.8, body2, [0, 0.0175, -0.05], 0.012);
        bx(b, 0.3, 0.38, 0.36, body2, [0, 0.2, -0.05], 0.04);
        b.add(rbox(0.26, 0.03, 0.32, 0.01), trim, { p: [0, 0.39, -0.05] });
      }
      bx(b, 0.42, 0.05, 0.46, salon ? "metal.chrome" : body2, [0, sy - 0.07, 0], 0.015);
      bx(b, 0.56, 0.1, 0.5, up, [0, sy - 0, 0], 0.045);
      for (const s of [-1, 1]) {
        if (salon) {
          b.add(sweep([[s * 0.29, sy - 0.04, 0.2], [s * 0.3, sy + 0.1, 0.22], [s * 0.3, sy + 0.17, 0.16], [s * 0.3, sy + 0.17, -0.12], [s * 0.29, sy + 0.04, -0.2]], () => [0.02, 0.012], { seg: 28, radial: 10, caps: true, up: [1, 0, 0] }), "metal.chrome");
          bx(b, 0.075, 0.045, 0.36, up, [s * 0.3, sy + 0.195, 0.02], 0.02);
        } else {
          bx(b, 0.035, 0.16, 0.12, body2, [s * 0.285, sy + 0.04, -0.07], 0.012);
          bx(b, 0.085, 0.05, 0.34, up, [s * 0.295, sy + 0.135, 0], 0.022);
        }
      }
      b.mark("seat", [0, sy + 0.05, 0.02]);
      const back = b.part("back", { p: [0, sy - 0.02, -0.22] });
      bx(back, 0.4, 0.66, 0.06, salon ? "metal.chrome" : body2, [0, 0.36, -0.045], 0.02);
      bx(back, 0.54, 0.76, 0.1, up, [0, 0.33, 0.02], 0.045);
      if (salon) {
        back.add(rod([0, 0.62, -0.05], [0, 0.86, -0.05], 0.012, 0.012, 10), "metal.chrome");
        bx(back, 0.26, 0.12, 0.08, up, [0, 0.9, -0.01], 0.035);
        back.mark("head", [0, 0.9, 0.1], aim([0, 0, 1]));
      } else {
        bx(back, 0.32, 0.22, 0.095, up, [0, 0.79, 0.025], 0.042);
        back.mark("head", [0, 0.8, 0.17], aim([0, 0, 1]));
      }
      const leg = b.part("legrest", { p: [0, sy - 0.02, 0.24] });
      if (salon) {
        bx(leg, 0.36, 0.04, 0.34, "metal.chrome", [0, -0.04, 0.17], 0.012);
        bx(leg, 0.5, 0.08, 0.36, up, [0, 0, 0.18], 0.035);
        const fp = leg.at({ p: [0, -0.05, 0.38], r: [0.6, 0, 0] });
        bx(fp, 0.4, 0.012, 0.13, "metal.chrome", [0, 0, 0], 4e-3);
        for (let i = 0; i < 5; i++) bx(fp, 0.36, 6e-3, 0.01, "rubber.black", [0, 8e-3, -0.044 + i * 0.022], 2e-3);
        b.mark("tray", [0.3, sy + 0.22, 0]);
        b.mark("lamp", [0, 1.8, -0.5], aim([0, -1, 0]));
        return;
      }
      bx(leg, 0.36, 0.05, 0.62, body2, [0, -0.045, 0.3], 0.015);
      bx(leg, 0.5, 0.09, 0.66, up, [0, 0, 0.32], 0.04);
      const px = -0.45;
      const pz = -0.3;
      b.add(cyl(0.04, 0.04, 16), body2, { p: [px, 0.035, pz] });
      bx(b, 0.2, 0.035, 0.06, body2, [px + 0.1, 0.0175, pz + 0], 0.01);
      b.add(cyl(0.032, 1.75, 16), body2, { p: [px, 0.04, pz] });
      b.add(sphere(0.045, 14, 10), trim, { p: [px, 1.82, pz] });
      const el = [-0.2, 1.84, -0.62];
      b.add(rod([px, 1.83, pz], el, 0.026, 0.024, 12), body2);
      b.add(sphere(0.035, 12, 8), trim, { p: el });
      const lh = [0.02, 1.62, -0.72];
      b.add(sweep([el, [-0.12, 1.86, -0.7], [-0.02, 1.76, -0.73], [lh[0], lh[1] + 0.05, lh[2]]], 0.02, { seg: 14, radial: 10 }), body2);
      const L = b.at({ p: lh, r: [0.35, 0, 0], s: [1.35, 1.35, 1.35] });
      L.add(lathe([[0, -0.012], [0.145, -0.012], [0.15, 0], [0.13, 0.025], [0.06, 0.05], [0, 0.05]], 28, 40).scale(1.25, 1, 0.8), body2);
      L.add(rbox(0.3, 0.02, 0.04, 0.01), trim, { p: [0, 0.03, -0.11] });
      const lens = L.part("lens");
      lens.add(lathe([[0, -6e-3], [0.13, -4e-3], [0.135, 0], [0, 0]], 28, 40).scale(1.25, 1, 0.8), "glow.warm", { p: [0, -0.011, 0] });
      for (const s of [-1, 1]) L.add(rod([s * 0.19, 0, 0], [s * 0.21, -0.03, 0.06], 0.012, 0.012, 8), trim);
      L.mark("lamp", [0, -0.02, 0], aim([0, -1, 0], [0, 0, 1]));
      const sp = [-0.48, 0.8, -0.02];
      b.add(rod([px, 0.78, pz], [sp[0], 0.78, sp[2] - 0.06], 0.022, 0.022, 10), body2);
      bx(b, 0.12, 0.1, 0.12, body2, [sp[0], 0.74, sp[2] - 0.05], 0.02);
      b.add(lathe([[0, -0.06], [0.04, -0.06], [0.1, -0.01], [0.115, 0.04], [0.11, 0.045], [0.095, 0], [0.035, -0.048], [0.012, -0.05], [0, -0.05]], 24, 40), "ceramic.white", { p: [sp[0], sp[1] + 0.03, sp[2]] });
      b.add(sweep([[sp[0] - 0.09, sp[1] + 0.06, sp[2] - 0.04], [sp[0] - 0.09, sp[1] + 0.14, sp[2] - 0.04], [sp[0] - 0.04, sp[1] + 0.15, sp[2] - 0.02]], 6e-3, { seg: 10, radial: 8, caps: true }), "metal.chrome");
      b.add(lathe([[0, 0], [0.025, 0], [0.032, 0.08], [0.03, 0.082], [0.023, 3e-3], [0, 3e-3]], 16, 40), "paper.white", { p: [sp[0] - 0.04, sp[1] + 0.07, sp[2] + 0.06] });
      bx(b, 0.08, 0.02, 0.08, body2, [sp[0] - 0.04, sp[1] + 0.06, sp[2] + 0.06], 6e-3);
      b.add(rod([sp[0] - 0.04, sp[1] + 0.05, sp[2] + 0.06], [sp[0] - 0.02, 0.78, sp[2] - 0.02], 8e-3, 8e-3, 6), body2);
      const dx = 0.48;
      const dz = 0.05;
      b.add(cyl(0.035, 0.85, 16), body2, { p: [dx, 0.035, dz] });
      bx(b, 0.12, 0.035, 0.3, body2, [dx - 0.06, 0.0175, dz - 0.05], 0.01);
      const ty = 1;
      const tc = [0.32, ty, 0.42];
      b.add(sweep([[dx, 0.86, dz], [dx, 0.94, dz + 0.02], [0.42, ty - 0.02, 0.3], [tc[0], ty - 0.03, tc[2] - 0.06]], 0.024, { seg: 16, radial: 10 }), body2);
      bx(b, 0.42, 0.03, 0.26, body2, [tc[0], ty - 0.03, tc[2]], 0.012);
      bx(b, 0.38, 6e-3, 0.22, "metal.brushed", [tc[0], ty - 0.012, tc[2]], 3e-3);
      bx(b, 0.4, 0.04, 0.05, trim, [tc[0], ty - 0.055, tc[2] + 0.15], 0.01);
      for (let i = 0; i < 3; i++) {
        const hx = tc[0] - 0.12 + i * 0.12;
        const hz = tc[2] + 0.16;
        b.add(rod([hx, ty - 0.035, hz], [hx, ty + 0.1, hz + 0.02], 7e-3, 55e-4, 10), i === 1 ? "plastic.white" : "metal.brushed");
        b.add(sweep([[hx, ty - 0.035, hz], [hx, ty - 0.14, hz + 0.012], [hx + 4e-3, ty - 0.24 - i * 0.02, hz - 0.02], [hx + 6e-3, ty - 0.2 - i * 0.02, hz - 0.1], [hx + 6e-3, ty - 0.08, hz - 0.14], [hx + 6e-3, ty - 0.045, hz - 0.15]], 75e-4, { seg: 30, radial: 10, caps: true }), "rubber.black");
      }
      for (let i = 0; i < 4; i++) {
        const ix = tc[0] - 0.12 + i * 0.07;
        b.add(rod([ix, ty - 4e-3, tc[2] - 0.08], [ix + 0.01, ty - 4e-3, tc[2] + 0.08], 45e-4, 45e-4, 8), "metal.brushed");
      }
      b.mark("tray", [tc[0], ty - 9e-3, tc[2]]);
      const fc = [0.32, 0, 0.62];
      b.add(lathe([[0, 0], [0.14, 0], [0.14, 0.03], [0.12, 0.05], [0, 0.055]], 24, 40), body2, { p: fc });
      b.add(rbox(0.16, 0.02, 0.1, 8e-3), "plastic.dark", { p: [fc[0], 0.06, fc[2]], r: [0.15, 0, 0] });
      b.add(sweep([[fc[0] - 0.12, 0.012, fc[2] - 0.04], [0.15, 0.012, 0.42], [0.1, 0.012, 0.2], [0.12, 0.012, 0]], 8e-3, { seg: 20, radial: 6, caps: true }), "rubber.black");
    }
  }
};
const PT_POSES = {
  standing: { j: { upperArmL: [0, 0, 0.1], upperArmR: [0, 0, -0.1], lowerArmL: [-0.18, 0, 0], lowerArmR: [-0.18, 0, 0] } },
  sitting: {
    j: { upperLegL: [-1.5, 0, 0.04], upperLegR: [-1.5, 0, -0.04], lowerLegL: [1.45, 0, 0], lowerLegR: [1.45, 0, 0], upperArmL: [-0.2, 0, 0.1], upperArmR: [-0.2, 0, -0.1], lowerArmL: [-0.82, 0, 0], lowerArmR: [-0.82, 0, 0] },
    drop: true
  },
  reclined: {
    j: { upperLegL: [-0.85, 0, 0.03], upperLegR: [-0.85, 0, -0.03], lowerLegL: [0.4, 0, 0], lowerLegR: [0.4, 0, 0], upperArmL: [-0.05, 0, 0.2], upperArmR: [-0.05, 0, -0.2], lowerArmL: [-0.55, 0, -0.1], lowerArmR: [-0.55, 0, 0.1], neck: [0.15, 0, 0] },
    drop: true,
    rx: -1.05
  },
  lying: { j: { upperArmL: [0.2, 0, 0.13], upperArmR: [0.2, 0, -0.13], lowerArmL: [0.02, 0, 0], lowerArmR: [0.02, 0, 0], neck: [0.12, 0, 0] }, rx: -PI / 2 }
};
const PT_JOINTS = ["spine", "neck", "upperArmL", "upperArmR", "lowerArmL", "lowerArmR", "upperLegL", "upperLegR", "lowerLegL", "lowerLegR"];
const PT_EXPR = { calm: "neutral", worried: "sad", pain: "impatient", relieved: "happy" };
function adopt(root, child, parent) {
  const c = root.getObjectByName(child);
  const p = root.getObjectByName(parent);
  if (!c || !p || c.parent === p) return;
  root.updateMatrixWorld(true);
  p.attach(c);
}
function patientPose(obj, pose) {
  var _a;
  if (!obj.userData.adopted) {
    for (const j of PT_JOINTS) obj.getObjectByName(j)?.rotation.set(0, 0, 0);
    const hips2 = obj.getObjectByName("hips");
    if (hips2?.userData.baseY !== void 0) hips2.position.y = hips2.userData.baseY;
    const bodyPart = obj.getObjectByName("patientBody");
    bodyPart?.rotation.set(0, 0, 0);
    bodyPart?.position.set(0, 0, 0);
    adopt(obj, "mouthOpen", "neck");
    adopt(obj, "sweat", "neck");
    adopt(obj, "bandage", "lowerArmL");
    adopt(obj, "arm", "upperArmL");
    adopt(obj, "woundSite", "lowerArmR");
    adopt(obj, "chest", "spine");
    obj.userData.adopted = true;
  }
  const d = PT_POSES[pose] ?? PT_POSES.standing;
  for (const j of PT_JOINTS) {
    const o = obj.getObjectByName(j);
    const r = d.j[j] ?? [0, 0, 0];
    o?.rotation.set(r[0], r[1], r[2]);
  }
  const hips = obj.getObjectByName("hips");
  if (hips) {
    (_a = hips.userData).baseY ?? (_a.baseY = hips.position.y);
    hips.position.y = hips.userData.baseY - (d.drop ? hips.userData.sitDrop ?? 0 : 0);
  }
  const bp = obj.getObjectByName("patientBody");
  if (bp) {
    const H = obj.userData.ptH ?? 1.7;
    bp.rotation.set(d.rx ?? 0, 0, 0);
    if (pose === "lying") bp.position.set(0, 0.125 * (H / 1.7), 0.86 * (H / 1.7));
    else if (pose === "reclined") bp.position.set(0, 0.42 * (H / 1.7), 0.3 * (H / 1.7));
    else bp.position.set(0, 0, 0);
  }
}
function setTeeth(obj, code) {
  const n = obj.userData.teeth ?? 0;
  for (let i = 0; i < n; i++) {
    const ch = code[i] ?? "h";
    vis(obj, `cavity${i}`, ch === "c");
    vis(obj, `filling${i}`, ch === "f");
  }
}
const people = {
  patient: {
    desc: "Patient NPC, 1.7 m, in a teal hospital gown with grip socks or casual clothes; poses standing, sitting (exam table, seat anchor at 0.45 m), reclined (dental chair) and lying on the back; expressions calm / worried / pain (sweat drop) / relieved; optional open mouth with ten teeth (tooth0..9 show cavity / filled codes), bandaged left forearm and a cut or splinter on the right forearm (wound anchor)",
    category: "characters",
    tags: ["npc", "patient", "hospital", "dentist", "doctor", "clinic", "vet", "nurse", "medical", "injured", "teeth"],
    variants: ["gown", "casual"],
    slots: { skin: "skin.light", hair: "hair.brown", top: "fabric.secondary", bottom: "fabric.denim" },
    anchors: ["mouth", "chest", "arm", "wound", "head", "handL", "handR", "seat"],
    budget: "character",
    states: {
      pose: { desc: "body pose", default: "standing", values: ["standing", "sitting", "reclined", "lying"], apply: (obj, v) => patientPose(obj, String(v)) },
      expression: {
        desc: "face",
        default: "calm",
        values: ["calm", "worried", "pain", "relieved"],
        apply: (obj, v) => {
          const e = PT_EXPR[String(v)] ?? "neutral";
          obj.traverse((o) => {
            if (o.name.startsWith("face:")) o.visible = o.name === `face:${e}`;
          });
          vis(obj, "sweat", v === "pain" || v === "worried");
        }
      },
      mouthOpen: { desc: "mouth wide open showing the teeth (dentist)", default: false, apply: (obj, v) => vis(obj, "mouthOpen", !!v) },
      teeth: {
        desc: "per-tooth codes, tooth0 first (upper row 0..4, lower 5..9): h healthy, c cavity, f filled, e.g. 'hhchhhfhhh'",
        default: "hhchhhhhfh",
        apply: (obj, v) => setTeeth(obj, String(v))
      },
      bandage: { desc: "bandage wrapped round the left forearm", default: false, apply: (obj, v) => vis(obj, "bandage", !!v) },
      wound: { desc: "injury on the right forearm", default: "none", values: ["none", "cut", "splinter"], apply: (obj, v) => {
        vis(obj, "cut", v === "cut");
        vis(obj, "splinter", v === "splinter");
      } }
    },
    gallery: {
      dentist: { state: { pose: "reclined", mouthOpen: true, expression: "worried" } },
      lying: { state: { pose: "lying", expression: "pain", bandage: true } },
      sitting: { variant: "casual", seed: 11, state: { pose: "sitting", wound: "cut", expression: "worried" } },
      relieved: { variant: "casual", seed: 4, state: { expression: "relieved", bandage: true, wound: "splinter" } }
    },
    build(c) {
      const rnd = c.rnd;
      const pick = (a) => a[Math.floor(rnd() * a.length) % a.length];
      const gown = c.variant !== "casual";
      const skin = c.overridden("skin") ? c.slot("skin") : pick(["skin.pale", "skin.light", "skin.tan", "skin.mid", "skin.brown", "skin.deep"]);
      const hair = c.overridden("hair") ? c.slot("hair") : pick(["hair.black", "hair.brown", "hair.auburn", "hair.blond", "hair.grey"]);
      const H = 1.7;
      const P = c.b.part("patientBody");
      const L = body(P, {
        height: H,
        skin,
        hair,
        hairStyle: pick(["short", "crop", "bob", "bun", "ponytail", "short"]),
        top: gown ? c.slot("top") : c.overridden("top") ? c.slot("top") : pick(["fabric.primary", "fabric.accent", "fabric.light", "paint.secondary"]),
        topStyle: gown ? "tee" : pick(["tee", "long"]),
        bottom: gown ? c.slot("top") : c.slot("bottom"),
        bottomStyle: gown ? "shorts" : "trousers",
        shoes: gown ? "cotton" : pick(["leather", "rubber.black", "paint.white"]),
        accent: gown ? "paint.white" : void 0,
        build: 0.45 + rnd() * 0.45,
        expressions: ["neutral", "sad", "impatient", "happy"],
        seed: c.seed
      });
      c.b.p.g.userData.ptH = H;
      const [rx, ry, rz] = L.head;
      const hc = [0, L.neckY + 0.09 * H, 0];
      const my = hc[1] - ry * 0.5;
      const k = 1 - (ry * 0.5 / ry) ** 2;
      const mzf = hc[2] + rz * Math.sqrt(k);
      const mo = P.part("mouthOpen", { p: [0, my, mzf - 6e-3] });
      mo.add(ellipsoid(rx * 0.3, ry * 0.2, 0.012, 10, 4), "mouth.dark");
      mo.add(ellipsoid(rx * 0.18, ry * 0.07, 8e-3, 6, 4), "food.strawberry", { p: [0, -ry * 0.1, 4e-3] });
      let n = 0;
      for (const row of [1, -1]) {
        for (let i = 0; i < 5; i++) {
          const x = (i - 2) * rx * 0.105;
          const y = row * ry * 0.125;
          const z = 9e-3 - Math.abs(i - 2) * 22e-4;
          mo.mesh(`tooth${n}`, white(box(rx * 0.09, ry * 0.075, 6e-3)), "ceramic.white", { p: [x, y, z] });
          const cv = mo.part(`cavity${n}`, { p: [x, y + row * ry * 4e-3, z + 3e-3] });
          cv.add(sphere(rx * 0.022, 8, 5).scale(1, 1, 0.35), "soil");
          cv.p.g.visible = false;
          const fl = mo.part(`filling${n}`, { p: [x, y, z + 3e-3] });
          fl.add(sphere(rx * 0.03, 8, 5).scale(1, 0.8, 0.3), "metal.steel");
          fl.p.g.visible = false;
          n++;
        }
      }
      mo.p.g.visible = false;
      c.b.p.g.userData.teeth = n;
      const sw = P.part("sweat", { p: [rx * 0.82, hc[1] + ry * 0.35, rz * 0.45] });
      sw.add(lathe([[0, -0.012], [6e-3, -6e-3], [65e-4, 0], [3e-3, 8e-3], [0, 0.014]], 8, 60).scale(1, 1, 0.6), "liquid.water");
      sw.p.g.visible = false;
      const fr = 0.029 * H * L.w;
      const elbowY = L.shoulderY - L.upperArm;
      const band2 = P.part("bandage", { p: [L.shoulderX, elbowY, 0] });
      band2.add(lathe([[fr * 0.98, -0.125], [fr * 1, -0.12], [fr * 1.12, -0.1], [fr * 1.1, -0.065], [fr * 1.14, -0.04], [fr * 1.02, -0.035]], 12, 50), "cotton");
      band2.add(lathe([[fr * 1.11, -0.08], [fr * 1.16, -0.078], [fr * 1.16, -0.072], [fr * 1.12, -0.07]], 12, 40), "fabric.light");
      band2.p.g.visible = false;
      P.part("arm", { p: [L.shoulderX + 0.035 * H * L.w, L.shoulderY - L.upperArm * 0.45, 0] });
      const wd = P.part("woundSite", { p: [-L.shoulderX, elbowY - L.lowerArm * 0.45, fr * 0.97] });
      wd.mark("wound", [0, 0, 2e-3], aim([0, 0, 1]));
      const cut = wd.part("cut");
      cut.add(sweep([[-0.012, 8e-3, 0], [0, 0, 8e-4], [0.012, -7e-3, 0]], 18e-4, { seg: 10, radial: 5, caps: "round" }).scale(1, 1, 0.5), "food.cherry");
      cut.add(sphere(8e-3, 10, 6).scale(1.7, 1.2, 0.25), "blush");
      cut.p.g.visible = false;
      const spl = wd.part("splinter");
      spl.add(rod([-2e-3, -3e-3, -1e-3], [0.016, 0.01, 4e-3], 12e-4, 5e-4, 5), "wood.mid");
      spl.add(sphere(6e-3, 8, 5).scale(1.4, 1.4, 0.25), "blush");
      spl.p.g.visible = false;
      P.part("chest", { p: [0, L.shoulderY - 0.09, 0.108 * H * L.w * 0.68 + 4e-3] }).mark("stethoscope", [0, 0, 0]);
    }
  }
};
const lib44 = {
  ...glassA,
  ...instruments,
  ...medical,
  ...furniture,
  ...people
};
export {
  lib44
};
