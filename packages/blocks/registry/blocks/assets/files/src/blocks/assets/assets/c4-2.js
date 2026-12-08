/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Path, Vector3 } from "@iwsdk/core";
import { aim } from "../builder.js";
import { box, lathe, merge, noise3, polyShape, rbox, rod, TAU } from "../core.js";
import { cbox, cyl, deform, ellipsoid, extrude, helix, roundShape, sphere, sweep, torus } from "../geo.js";
import { labelPlate } from "../parts/controls.js";
import { stream } from "../parts/fx.js";
const PI = Math.PI;
const toZ = (g) => g.rotateX(PI / 2);
const toX = (g) => g.rotateZ(-PI / 2);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const num = (v) => Number(v) || 0;
const JC_LIFT = 0.16;
const JC_TILT = 0.95;
function ring(rIn, rOut, y0, y1, seg = 24) {
  return lathe([[rIn, y0], [rOut, y0], [rOut, y1], [rIn, y1], [rIn, y0]], seg, 50);
}
function pad(w, h, d) {
  return rbox(w, h, d, Math.min(w, h, d) * 0.45);
}
function restOf(o) {
  const u = o.userData;
  if (!u.rest) u.rest = [o.position.x, o.position.y, o.position.z, o.rotation.x, o.rotation.y, o.rotation.z];
  return u.rest;
}
function turn(api, name, axis, angle) {
  const o = api.part(name);
  if (!o) return;
  const r = restOf(o);
  o.rotation[axis] = r[axis === "x" ? 3 : axis === "y" ? 4 : 5] + angle;
}
function press(api, name, axis, d) {
  const o = api.part(name);
  if (!o) return;
  const r = restOf(o);
  o.position.set(r[0], r[1], r[2]);
  if (axis === "x") o.translateX(d);
  else if (axis === "y") o.translateY(d);
  else o.translateZ(d);
}
function vis(api, name, on) {
  const o = api.part(name);
  if (o) o.visible = on;
}
function hull2(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [];
  for (const q of p) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
    lo.push(q);
  }
  const up = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop();
    up.push(q);
  }
  return [...lo.slice(0, -1), ...up.slice(0, -1)];
}
function beltGeo(pulleys, z, width, t = 4e-3) {
  const pts = [];
  for (const [x, y, r] of pulleys) for (let i = 0; i < 28; i++) pts.push([x + Math.cos(i / 28 * TAU) * (r + t / 2), y + Math.sin(i / 28 * TAU) * (r + t / 2)]);
  const h = hull2(pts).map(([x, y]) => [x, y, z]);
  return sweep(h, () => [t / 2, width / 2], { closed: true, curve: "linear", seg: 48, radial: 6, up: [0, 0, 1] });
}
function clipPoly(poly, a, b, c) {
  const out = [];
  const f = (p) => a * p[0] + b * p[1] + c;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const fp = f(p);
    const fq = f(q);
    if (fp >= 0) out.push(p);
    if (fp >= 0 !== fq >= 0) {
      const t = fp / (fp - fq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}
const polyArea = (p) => {
  let s = 0;
  for (let i = 0; i < p.length; i++) s += p[i][0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * p[i][1];
  return Math.abs(s) / 2;
};
function stripes(b, L, H, T, n, slope, looks, t = {}) {
  const g = b.at(t);
  g.add(rbox(L, H, T, Math.min(4e-3, T * 0.3)), looks[1]);
  const span = L + Math.abs(slope) * H;
  const e = 3e-3;
  const ex = 0.012;
  const rect = [[-L / 2 + ex, -H / 2 + e], [L / 2 - ex, -H / 2 + e], [L / 2 - ex, H / 2 - e], [-L / 2 + ex, H / 2 - e]];
  for (let k = 0; k < n; k += 2) {
    const u0 = -span / 2 + span * k / n;
    const u1 = -span / 2 + span * (k + 1) / n;
    let p = clipPoly(rect, 1, -slope, -u0);
    p = clipPoly(p, -1, slope, u1);
    if (p.length < 3 || polyArea(p) < 1e-6) continue;
    g.add(extrude(polyShape(p), T + 2e-3, { bevel: 0 }), looks[0]);
  }
}
function setGrime(root, on) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const v = new Vector3();
  root.traverse((o) => {
    var _a;
    const m = o;
    if (!m.isMesh || !m.material.vertexColors) return;
    const g = m.geometry;
    const c = g.getAttribute("color");
    if (!c) return;
    const arr = c.array;
    const base = (_a = g.userData).vc0 ?? (_a.vc0 = Float32Array.from(arr));
    arr.set(base);
    if (on) {
      const tok = String(m.material.userData?.token ?? "");
      const rust = /metal\.(iron|steel|dark)/.test(tok);
      const film = !/glass|glow|chrome|label/.test(tok + m.name);
      if (!film) return;
      const rel = inv.clone().multiply(m.matrixWorld);
      const p = g.getAttribute("position");
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(rel);
        const n = noise3(v.x * 9 + 3, v.y * 9, v.z * 9, 11) * 0.6 + noise3(v.x * 40, v.y * 40, v.z * 40, 4) * 0.4;
        const k = smooth(0.25, 0.75, n);
        if (rust) {
          arr[i * 3] *= lerp(0.95, 1.25, k);
          arr[i * 3 + 1] *= lerp(0.62, 0.55, k);
          arr[i * 3 + 2] *= lerp(0.42, 0.3, k);
        } else {
          const f = lerp(0.62, 0.32, k);
          arr[i * 3] *= f;
          arr[i * 3 + 1] *= f * 0.88;
          arr[i * 3 + 2] *= f * 0.7;
        }
      }
    }
    c.needsUpdate = true;
  });
}
function applyWear(obj, api, on) {
  setGrime(obj, on);
  vis(api, "wear", on);
  vis(api, "clean", !on);
}
const TYRE = {
  car: { R: 0.325, w: 0.205, rr: 0.205, tread: 9e-3, n: 30, label: ["ROADMASTER", "205/55 R16"] },
  slick: { R: 0.33, w: 0.29, rr: 0.235, tread: 0, n: 0, label: ["PIT PRO", "SLICK  SOFT"], fg: "#f5c84a" },
  truck: { R: 0.5, w: 0.295, rr: 0.29, tread: 0.016, n: 22, label: ["HAULMAX", "295/80 R22.5"] },
  bicycle: { R: 0.35, w: 0.036, rr: 0.31, tread: 0, n: 0 },
  spare: { R: 0.31, w: 0.125, rr: 0.205, tread: 4e-3, n: 44, label: ["TEMPORARY USE ONLY", "T125/70 R16"], fg: "#f5c84a" }
};
const tyreDrop = (s) => (s.R - s.rr) * 0.58;
function tyreGeo(s) {
  const { R, w, rr, tread: d } = s;
  const hw = w / 2;
  const h = R - rr;
  if (w < 0.05) return merge([torus(R - hw, hw, 10, 64)], true);
  const Rb = R - d;
  const sh = Math.min(h * 0.25, hw * 0.4);
  const band = Math.min(rr + 0.66 * h, Rb - sh - 3e-3);
  const p = [[rr, -hw * 0.84], [rr + h * 0.1, -hw * 0.94], [rr + h * 0.28, -hw], [band, -hw]];
  for (let i = 0; i <= 4; i++) {
    const a = -PI / 2 + i / 4 * (PI / 2);
    p.push([Rb - sh + sh * Math.cos(a), -hw + sh + sh * Math.sin(a)]);
  }
  if (d > 0) p.push([Rb, -hw * 0.22], [R, -hw * 0.19], [R, hw * 0.19], [Rb, hw * 0.22]);
  for (let i = 0; i <= 4; i++) {
    const a = i / 4 * (PI / 2);
    p.push([Rb - sh + sh * Math.cos(a), hw - sh + sh * Math.sin(a)]);
  }
  p.push([band, hw], [rr + h * 0.28, hw], [rr + h * 0.1, hw * 0.94], [rr, hw * 0.84], [rr, -hw * 0.84]);
  const geos = [toZ(lathe(p, 60, 40))];
  if (d > 0 && s.n > 0) {
    const pitch = TAU / s.n;
    const wa = hw * 0.44;
    const len = R * pitch * (s.n < 26 ? 0.55 : 0.6);
    for (const side of [-1, 1]) {
      for (let i = 0; i < s.n; i++) {
        const a = i * pitch + (side > 0 ? pitch / 2 : 0);
        const rc = Rb + d / 2 - 2e-3;
        const g = cbox(len, d + 4e-3, wa, Math.min(d, wa) * 0.25);
        g.rotateZ(a - PI / 2);
        g.translate(Math.cos(a) * rc, Math.sin(a) * rc, side * hw * 0.53);
        geos.push(g);
      }
    }
  }
  return merge(geos, true);
}
function flatTyreGeo(s) {
  const g = tyreGeo(s);
  const h = s.R - s.rr;
  const L = s.R - tyreDrop(s);
  return deform(
    g,
    (v) => {
      const rad = Math.hypot(v.x, v.y);
      if (rad < 1e-6) return;
      const down = -v.y / rad;
      const f = smooth(0.45, 0.95, down);
      if (f <= 0) return;
      const t = clamp((rad - s.rr) / h, 0, 1);
      const nr = s.rr + (rad - s.rr) * (1 - 0.58 * f);
      v.x *= nr / rad;
      v.y *= nr / rad;
      const f2 = smooth(0.8, 0.97, down) * t * t;
      v.y = Math.max(-L, -L + (v.y + L) * (1 - f2));
      v.z *= 1 + 0.4 * f * t;
    },
    true
  );
}
function tyreLabels(t, s, both) {
  if (!s.label) return;
  const h = s.R - s.rr;
  const rm = s.rr + h * 0.47;
  const lh = h * 0.26;
  const lw = Math.min(rm * 0.55, lh * 5);
  const z = s.w / 2 + 8e-4;
  labelPlate(t.at({ p: [0, rm, z] }), { w: lw, h: lh, text: s.label[0], plate: false, bg: "#2a2b2f", fg: s.fg ?? "#e8e8e4", name: "label" });
  if (both) labelPlate(t.at({ p: [0, -rm, z], r: [0, 0, PI] }), { w: lw, h: lh, text: s.label[1], plate: false, bg: "#2a2b2f", fg: s.fg ?? "#e8e8e4", name: "label2" });
}
function hexNut(r, len) {
  const g = merge([cyl(r, len * 0.75, 6), lathe([[0, len * 0.7], [r * 0.85, len * 0.7], [r * 0.6, len], [0, len]], 12, 40)], true);
  return toZ(g);
}
const STEER = {
  car: { R: 0.19, tube: 0.016, tilt: 0.42, hub: [0, 0.78, 0.12], col: 0.36, max: PI * 0.75 },
  sport: { R: 0.165, tube: 0.019, tilt: 0.3, hub: [0, 0.74, 0.12], col: 0.32, max: PI * 0.5 },
  bus: { R: 0.25, tube: 0.015, tilt: 1.2, hub: [0, 0.86, 0.12], col: 0.3, max: PI },
  arcade: { R: 0.14, tube: 0.017, tilt: 0.98, hub: [0, 0, 0], col: 0.06, max: PI * 0.5 }
};
const lib42 = {
  // ================================================================ tire
  tire: {
    desc: "Standalone wheel and tyre standing on its tread, 65 cm: rubber tyre with lug tread, circumferential grooves and sidewall lettering on a 5-spoke alloy rim with 5 lug nuts and a centre cap; axle along Z, outer face +Z. Variants car, race slick (wide, smooth, yellow lettering, 10-spoke dark rim), truck (1 m, white steel rim, 10 nuts), bicycle (70 cm, spoked rim, quick-release hub) and spare (narrow space-saver on a dark steel rim). State flat sags the bottom onto a contact patch and lowers the hub; spin turns the wheel (part wheel). Anchors hub (+Z, mount point / axle), nut0..4 (lug nut tips), grip (top of the tyre)",
    category: "vehicles",
    tags: ["tire", "tyre", "wheel", "rim", "alloy", "pit stop", "car repair", "tire shop", "garage", "flat tyre", "slick", "spare"],
    variants: ["car", "slick", "truck", "bicycle", "spare"],
    slots: { tyre: "rubber.black", rim: "metal.brushed", nuts: "metal.chrome" },
    anchors: ["hub", "nut0", "nut1", "nut2", "nut3", "nut4", "grip"],
    budget: "medium",
    states: {
      flat: {
        desc: "tyre run flat: sagging, bulged bottom and the hub lowered",
        default: false,
        apply: (obj, v, api) => {
          const s = TYRE[api.variant] ?? TYRE.car;
          const f = !!v;
          vis(api, "tyre", !f);
          vis(api, "tyreFlat", f);
          const m = api.part("mount");
          if (m) m.position.y = s.R - (f ? tyreDrop(s) : 0);
        }
      },
      spin: { desc: "wheel rotation in turns (0..1, wraps)", default: 0, range: [0, 1], apply: (obj, v, api) => turn(api, "wheel", "z", -num(v) * TAU) }
    },
    gallery: {
      slick: { variant: "slick" },
      truck: { variant: "truck" },
      bicycle: { variant: "bicycle" },
      spare: { variant: "spare" },
      flat: { state: { flat: true } }
    },
    build(c) {
      const s = TYRE[c.variant] ?? TYRE.car;
      const b = c.b;
      const v = c.variant;
      const tyre = c.m("tyre");
      const rim = c.m("rim", v === "truck" ? "paint.white" : v === "slick" ? "metal.gold" : v === "spare" ? "metal.steel" : "metal.brushed");
      const nuts = c.m("nuts");
      const hw = s.w / 2;
      const rr = s.rr;
      const m = b.part("mount", { p: [0, s.R, 0] });
      const w = m.part("wheel");
      const t = w.part("tyre");
      t.add(tyreGeo(s), tyre);
      tyreLabels(t, s, true);
      const fl = m.part("tyreFlat");
      fl.add(flatTyreGeo(s), tyre);
      tyreLabels(fl, s, false);
      let front = hw;
      if (v === "bicycle") {
        w.add(toZ(ring(0.296, 0.322, -0.011, 0.011, 48)), rim);
        w.add(toZ(lathe([[0, -0.05], [0.014, -0.05], [0.016, -0.034], [0.032, -0.032], [0.032, -0.026], [0.016, -0.024], [0.014, 0], [0.016, 0.024], [0.032, 0.026], [0.032, 0.032], [0.016, 0.034], [0.014, 0.05], [0, 0.05]], 18, 40)), rim);
        for (let i = 0; i < 32; i++) {
          const a = i / 32 * TAU;
          const side = i % 2 ? 1 : -1;
          const a0 = a + side * 0.18;
          w.add(rod([Math.cos(a0) * 0.028, Math.sin(a0) * 0.028, side * 0.029], [Math.cos(a) * 0.3, Math.sin(a) * 0.3, side * 4e-3], 13e-4, 13e-4, 4), nuts);
        }
        w.add(rod([0, 0, -0.064], [0, 0, 0.064], 45e-4, 45e-4, 8), nuts);
        w.add(toZ(cyl(0.011, 0.012, 12)), nuts, { p: [0, 0, 0.05] });
        w.add(rbox(0.012, 0.07, 6e-3, 3e-3), nuts, { p: [0, -0.03, 0.064], r: [0, 0, 0.3] });
        w.add(toZ(cyl(0.01, 0.012, 6)), nuts, { p: [0, 0, -0.062] });
        front = 0.064;
        for (let i = 0; i < 5; i++) {
          const a = PI / 2 + i / 5 * TAU;
          w.mark(`nut${i}`, i === 0 ? [0, 0, 0.065] : [Math.cos(a) * 0.03, Math.sin(a) * 0.03, 0.033]);
        }
      } else {
        w.add(
          toZ(
            lathe(
              [
                [rr - 0.02, -hw * 0.86],
                [rr + 0.012, -hw * 0.86],
                [rr + 0.012, -hw * 0.78],
                [rr - 4e-3, -hw * 0.74],
                [rr - 4e-3, hw * 0.74],
                [rr + 0.012, hw * 0.78],
                [rr + 0.014, hw * 0.9],
                [rr - 0.02, hw * 0.9],
                [rr - 0.02, -hw * 0.86]
              ],
              48,
              40
            )
          ),
          rim
        );
        const steel = v === "truck" || v === "spare";
        const zf = steel ? hw * 0.3 : hw * 0.2;
        const nutCount = v === "truck" ? 10 : 5;
        const pcd = v === "truck" ? 0.11 : v === "slick" ? 0.062 : 0.057;
        const nutR = v === "truck" ? 0.016 : 0.0105;
        let hubFace;
        if (steel) {
          w.add(toZ(lathe([[0, zf], [rr - 0.012, zf], [rr - 0.012, zf + 6e-3], [rr * 0.66, zf + 8e-3], [rr * 0.52, zf + 0.036], [rr * 0.34, zf + 0.042], [0, zf + 0.042]], 40, 40)), rim);
          const nh = v === "truck" ? 8 : 6;
          for (let i = 0; i < nh; i++) {
            const a = i / nh * TAU + 0.2;
            const rh = rr * 0.8;
            w.add(toZ(cyl(1, 3e-3, 14)).scale(rr * 0.07, rr * 0.11, 1), "paint.dark", { p: [Math.cos(a) * rh, Math.sin(a) * rh, zf + 55e-4], r: [0, 0, a - PI / 2] });
          }
          hubFace = zf + 0.042;
          w.add(toZ(cyl(v === "truck" ? 0.14 : 0.075, 0.02, 32)), rim, { p: [0, 0, hubFace - 4e-3] });
          w.add(toZ(lathe([[0, 0], [v === "truck" ? 0.06 : 0.03, 0], [v === "truck" ? 0.05 : 0.025, 0.012], [0, 0.016]], 20, 40)), nuts, { p: [0, 0, hubFace + 0.014] });
          hubFace += 0.012;
        } else {
          hubFace = hw * 0.62;
          w.add(toZ(lathe([[0, zf], [0.078, zf], [0.078, hubFace - 0.01], [0.07, hubFace], [0, hubFace]], 28, 40)), rim);
          const ns = v === "slick" ? 10 : 5;
          const sw0 = v === "slick" ? 0.012 : 0.022;
          const sw1 = v === "slick" ? 0.016 : 0.036;
          for (let i = 0; i < ns; i++) {
            const a = i / ns * TAU + PI / ns;
            const g = extrude(polyShape([[-sw0, 0.06], [sw0, 0.06], [sw1, rr - 8e-3], [-sw1, rr - 8e-3]]), 0.026, { bevel: 4e-3 });
            g.rotateX(-0.12);
            w.add(g, rim, { p: [0, 0, hw * 0.42], r: [0, 0, a - PI / 2] });
          }
          w.add(torus(rr + 2e-3, 8e-3, 6, 56), rim, { p: [0, 0, hw * 0.86] });
          w.add(toZ(lathe([[0, 0], [0.03, 0], [0.026, 0.01], [0, 0.014]], 20, 40)), nuts, { p: [0, 0, hubFace] });
        }
        for (let i = 0; i < nutCount; i++) {
          const a = PI / 2 + i / nutCount * TAU;
          const p = [Math.cos(a) * pcd, Math.sin(a) * pcd, hubFace - 4e-3];
          w.add(hexNut(nutR, nutR * 2), nuts, { p });
          const k = nutCount === 10 ? i / 2 : i;
          if (Number.isInteger(k)) w.mark(`nut${k}`, [p[0], p[1], p[2] + nutR * 2]);
        }
        front = hubFace + 0.014;
      }
      m.mark("hub", [0, 0, front]);
      m.mark("axle", [0, 0, 0]);
      m.mark("grip", [0, s.R, 0]);
    }
  },
  // ================================================================ carPart
  carPart: {
    desc: "Car service part for garage and repair sims. Variants: engine (60 cm inline-four block on its oil pan: red valve cover with yellow oil filler cap, coil packs, intake plenum and runners, exhaust manifold, front pulleys with a serpentine belt and alternator, pulled dipstick with oil film), 12 V battery (25 cm, red + and black - terminals, carry strap, label), brake disc (30 cm vented, drilled) with a red caliper, oil filter, spark plug, panel air filter (pleated) and a headlight unit (clear lens, chrome reflectors, amber indicator). State worn adds oily grime (false = clean new part); oilLevel sets the oil film on the engine dipstick between the MIN and MAX marks. Anchors grip, mount, cap (oil filler / terminal / top)",
    category: "vehicles",
    tags: ["engine", "motor", "battery", "brake", "caliper", "oil filter", "spark plug", "air filter", "headlight", "car repair", "garage", "mechanic", "spare part"],
    variants: ["engine", "battery", "brake", "oilFilter", "sparkPlug", "airFilter", "headlight"],
    slots: { body: "paint.primary", metal: "metal.brushed", case: "plastic.dark" },
    anchors: ["grip", "mount", "cap"],
    states: {
      worn: { desc: "dirty, oily used part (true) or clean new part (false)", default: false, apply: (obj, v, api) => applyWear(obj, api, !!v) },
      oilLevel: {
        desc: "engine oil level on the dipstick, 0 (dry) .. 1 (MAX mark)",
        default: 0.7,
        range: [0, 1],
        apply: (obj, v, api) => {
          const o = api.part("oil");
          if (o) o.scale.y = Math.max(0.02, clamp(num(v), 0, 1));
        }
      }
    },
    gallery: {
      battery: { variant: "battery" },
      brake: { variant: "brake" },
      oilFilter: { variant: "oilFilter" },
      sparkPlug: { variant: "sparkPlug" },
      airFilter: { variant: "airFilter", state: { worn: true } },
      headlight: { variant: "headlight" },
      wornEngine: { state: { worn: true, oilLevel: 0.15 } }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const metal = c.m("metal");
      if (v === "battery") {
        const cs = c.m("case");
        b.add(rbox(0.25, 0.172, 0.175, 0.01), cs, { p: [0, 0.086, 0] });
        b.add(rbox(0.254, 0.02, 0.179, 6e-3), "plastic.grey", { p: [0, 0.178, 0] });
        b.add(rbox(0.13, 0.014, 0.17, 5e-3), "plastic.grey", { p: [0, 0.192, 0] });
        for (const sx of [-1, 1]) b.add(rbox(0.06, 0.014, 0.1, 5e-3), "plastic.grey", { p: [sx * 0.093, 0.192, -0.037] });
        for (const x of [-0.045, -0.015, 0.015, 0.045]) {
          b.add(cyl(0.0105, 4e-3, 14), "plastic.dark", { p: [x, 0.198, -0.045] });
          b.add(cbox(0.016, 22e-4, 3e-3), "plastic.grey", { p: [x, 0.2015, -0.045] });
        }
        const term = (x, look) => {
          b.add(cyl(0.017, 4e-3, 16), "plastic.dark", { p: [x, 0.188, 0.05] });
          b.add(cyl(95e-4, 0.02, 14, 82e-4), "metal.iron", { p: [x, 0.191, 0.05] });
          b.add(ring(88e-4, 0.0145, 0.196, 0.207, 16), "metal.brushed", { p: [x, 0, 0.05] });
          b.add(rbox(0.012, 0.011, 0.03, 3e-3), "metal.brushed", { p: [x, 0.2015, 0.068] });
          b.add(rod([x - 0.011, 0.2015, 0.072], [x + 0.011, 0.2015, 0.072], 28e-4, 28e-4, 6), "metal.steel");
          b.add(cyl(45e-4, 4e-3, 6), "metal.steel", { p: [x + 0.011, 0.1995, 0.072], r: [0, 0, PI / 2] });
          b.add(rbox(0.024, 9e-3, 0.014, 4e-3), look, { p: [x, 0.2, 0.0275] });
        };
        term(0.085, "plastic.primary");
        term(-0.085, "plastic.dark");
        b.add(cbox(0.016, 25e-4, 45e-4), "paint.white", { p: [0.085, 0.2003, 0.012] });
        b.add(cbox(45e-4, 25e-4, 0.016), "paint.white", { p: [0.085, 0.2003, 0.012] });
        b.add(cbox(0.016, 25e-4, 45e-4), "paint.white", { p: [-0.085, 0.2003, 0.012] });
        b.add(sweep([[-0.12, 0.168, 0], [-0.118, 0.205, 0], [-0.08, 0.222, 0], [0.08, 0.222, 0], [0.118, 0.205, 0], [0.12, 0.168, 0]], () => [45e-4, 0.011], { seg: 16, radial: 6, up: [0, 0, 1] }), "rubber.black");
        for (const sx of [-1, 1]) {
          b.add(rbox(0.012, 0.03, 0.034, 4e-3), "plastic.dark", { p: [sx * 0.128, 0.166, 0] });
          b.add(toX(cyl(6e-3, 0.016, 10)), "metal.steel", { p: [sx * 0.136 - 8e-3, 0.168, 0] });
        }
        labelPlate(b.at({ p: [0, 0.09, 0.0876] }), { w: 0.17, h: 0.07, text: "12V  60Ah\n540A EN", plate: false, bg: "#2f6fe4", fg: "#ffffff" });
        b.mark("grip", [0, 0.225, 0]);
        b.mark("cap", [0.085, 0.215, 0.05]);
        b.mark("mount", [0, 0, 0]);
        return;
      }
      if (v === "brake") {
        const y = 0.15;
        const f = b.at({ p: [0, y, 0] });
        f.add(toZ(ring(0.088, 0.15, 5e-3, 0.014, 36)), "metal.steel");
        f.add(toZ(ring(0.088, 0.15, -0.014, -5e-3, 36)), "metal.steel");
        f.add(toZ(ring(0.09, 0.143, -55e-4, 55e-4, 24)), "metal.dark");
        for (let i = 0; i < 20; i++) {
          const a = i / 20 * TAU;
          f.add(box(0.058, 45e-4, 0.0115), "metal.iron", { p: [Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0], r: [0, 0, a] });
        }
        for (let i = 0; i < 21; i++) {
          const a = i / 21 * TAU + (i % 2 ? 0.06 : 0);
          const rh = 0.105 + i % 3 * 0.014;
          f.add(toZ(cyl(35e-4, 0.0292, 6)), "metal.dark", { p: [Math.cos(a) * rh, Math.sin(a) * rh, -0.0146] });
        }
        f.add(toZ(lathe([[0, -0.012], [0.092, -0.012], [0.092, 0.012], [0.078, 0.048], [0, 0.048]], 32, 40)), metal);
        for (let i = 0; i < 5; i++) {
          const a = PI / 2 + PI / 5 + i / 5 * TAU;
          f.add(cbox(0.034, 8e-3, 0.026), metal, { p: [Math.cos(a) * 0.075, Math.sin(a) * 0.075, 0.028], r: [0, 0, a] });
        }
        f.add(toZ(ring(0.022, 0.032, 0, 4e-3, 18)), "metal.iron", { p: [0, 0, 0.0475] });
        f.add(toZ(cyl(0.022, 2e-3, 16)), "metal.dark", { p: [0, 0, 0.0475] });
        for (let i = 0; i < 5; i++) {
          const a = PI / 2 + i / 5 * TAU;
          f.add(toZ(cyl(55e-4, 0.016, 6)), "metal.chrome", { p: [Math.cos(a) * 0.057, Math.sin(a) * 0.057, 0.046] });
          f.add(toZ(cyl(95e-4, 9e-3, 6)), "metal.chrome", { p: [Math.cos(a) * 0.057, Math.sin(a) * 0.057, 0.047] });
        }
        const body2 = c.m("body");
        f.add(rbox(0.13, 0.065, 0.026, 0.01), body2, { p: [0, 0.128, 0.027] });
        f.add(rbox(0.13, 0.065, 0.026, 0.01), body2, { p: [0, 0.128, -0.027] });
        f.add(rbox(0.12, 0.03, 0.08, 0.01), body2, { p: [0, 0.165, 0] });
        for (const sx of [-1, 1]) f.add(toZ(cyl(0.02, 4e-3, 14)), body2, { p: [sx * 0.032, 0.124, 0.039] });
        labelPlate(f.at({ p: [0, 0.148, 0.0405] }), { w: 0.07, h: 0.016, text: "GT-4", plate: false, bg: c.slot("body"), fg: "#ffffff", name: "label" });
        f.add(cyl(55e-4, 4e-3, 6), "metal.brushed", { p: [0.048, 0.18, 0] });
        f.add(cyl(28e-4, 8e-3, 8), "metal.brushed", { p: [0.048, 0.184, 0] });
        f.add(lathe([[0, 0], [45e-4, 0], [45e-4, 5e-3], [3e-3, 7e-3], [0, 7e-3]], 10, 40), "rubber.black", { p: [0.048, 0.19, 0] });
        for (const sx of [-1, 1]) f.add(cbox(0.03, 0.03, 0.02), metal, { p: [sx * 0.07, 0.1, -0.042] });
        b.mark("mount", [0, y, 0.048]);
        b.mark("grip", [0, y + 0.15, 0]);
        b.mark("cap", [0, y + 0.18, 0]);
        return;
      }
      if (v === "oilFilter") {
        const body2 = c.m("body", "paint.secondary");
        b.add(ring(0.027, 0.0335, 0, 55e-4, 28), "rubber.black");
        b.add(cyl(0.039, 8e-3, 28), "metal.steel", { p: [0, 4e-3, 0] });
        const th = [[6e-3, 35e-4]];
        for (let i = 0; i < 4; i++) th.push([85e-4, 45e-4 + i * 18e-4], [72e-4, 54e-4 + i * 18e-4]);
        th.push([72e-4, 0.0125], [6e-3, 0.0125]);
        b.add(lathe(th.reverse(), 16, 30), "metal.brushed");
        b.add(cyl(6e-3, 2e-3, 12), "metal.dark", { p: [0, 34e-4, 0] });
        for (let i = 0; i < 6; i++) {
          const a = i / 6 * TAU;
          b.add(cyl(35e-4, 1e-3, 8), "metal.dark", { p: [Math.cos(a) * 0.018, 33e-4, Math.sin(a) * 0.018] });
        }
        b.add(torus(0.0405, 32e-4, 4, 28).rotateX(PI / 2), "metal.steel", { p: [0, 0.0125, 0] });
        const can = lathe([[0, 0.012], [0.04, 0.012], [0.041, 0.02], [0.041, 0.084], [0.0405, 0.09], [0.039, 0.096], [0.036, 0.1], [0.033, 0.103], [0.02, 0.107], [0, 0.108]], 48, 0);
        b.add(
          deform(can, (q) => {
            const w = smooth(0.083, 0.09, q.y) * (1 - smooth(0.101, 0.106, q.y));
            const g = Math.max(0, Math.cos(12 * Math.atan2(q.z, q.x))) ** 3;
            const k = 1 - 0.075 * w * g;
            q.x *= k;
            q.z *= k;
          }),
          body2
        );
        b.add(ring(0.0405, 0.0416, 0.042, 0.064, 32), "paint.white");
        for (const yy of [0.036, 0.069]) b.add(ring(0.0405, 0.0414, yy, yy + 25e-4, 32), "paint.dark");
        b.mark("grip", [0, 0.055, 0]);
        b.mark("cap", [0, 0.108, 0]);
        b.mark("mount", [0, 0, 0], [PI / 2, 0, 0]);
        return;
      }
      if (v === "sparkPlug") {
        b.add(lathe([[0, 42e-4], [16e-4, 42e-4], [34e-4, 75e-4], [0, 75e-4]], 14, 40), "ceramic.white");
        b.add(rod([0, 28e-4, 0], [0, 45e-4, 0], 9e-4, 9e-4, 8), "metal.chrome");
        b.add(rbox(14e-4, 58e-4, 26e-4, 5e-4), "metal.steel", { p: [52e-4, 45e-4, 0] });
        b.add(rbox(64e-4, 14e-4, 26e-4, 5e-4), "metal.steel", { p: [26e-4, 19e-4, 0] });
        const th = [[36e-4, 7e-3], [58e-4, 7e-3]];
        for (let i = 0; i < 9; i++) th.push([68e-4, 85e-4 + i * 18e-4], [58e-4, 94e-4 + i * 18e-4]);
        th.push([58e-4, 0.025], [36e-4, 0.025]);
        b.add(lathe(th, 20, 30), "metal.steel");
        b.add(cyl(0.0105, 3e-3, 24), "metal.steel", { p: [0, 0.025, 0] });
        b.add(cyl(0.0104, 0.012, 6), "metal.chrome", { p: [0, 0.027, 0] });
        b.add(lathe([[0, 0.038], [9e-3, 0.038], [75e-4, 0.044], [0, 0.044]], 20, 40), "metal.chrome");
        const ins = [[0, 0.043], [62e-4, 0.043]];
        for (let i = 0; i < 5; i++) ins.push([62e-4, 0.047 + i * 6e-3], [54e-4, 0.049 + i * 6e-3], [62e-4, 0.051 + i * 6e-3]);
        ins.push([56e-4, 0.077], [35e-4, 0.079], [0, 0.079]);
        b.add(lathe(ins, 20, 35), "ceramic.white");
        b.add(lathe([[0, 0.078], [26e-4, 0.078], [26e-4, 0.082], [42e-4, 0.083], [42e-4, 0.087], [3e-3, 0.088], [0, 0.088]], 14, 40), "metal.steel");
        b.mark("grip", [0, 0.06, 0]);
        b.mark("cap", [0, 0.088, 0]);
        b.mark("mount", [0, 0.016, 0]);
        return;
      }
      if (v === "airFilter") {
        const L = 0.3;
        const D = 0.22;
        const n = 26;
        const fr = c.m("case");
        const x0 = -L / 2 + 0.016;
        const x1 = L / 2 - 0.016;
        const pts = [[x1, 3e-3], [x0, 3e-3]];
        for (let i = 0; i <= n * 2; i++) pts.push([x0 + (x1 - x0) * i / (n * 2), i % 2 ? 0.044 : 9e-3]);
        b.add(extrude(roundShape(pts, [0, 0, ...pts.slice(2).map(() => 22e-4)], 2), D - 0.034, { bevel: 0, deg: 50 }), c.m("body", "paper.white"));
        for (const sx of [-1, 1]) b.add(rbox(0.018, 0.04, D - 4e-3, 4e-3), fr, { p: [sx * (L / 2 - 8e-3), 0.02, 0] });
        for (const sz of [-1, 1]) b.add(rbox(L - 4e-3, 0.04, 0.018, 4e-3), fr, { p: [0, 0.02, sz * (D / 2 - 9e-3)] });
        for (const sx of [-1, 1]) b.add(rbox(0.03, 0.011, D + 0.024, 5e-3), "rubber.accent", { p: [sx * (L / 2 + 2e-3), 0.0445, 0] });
        for (const sz of [-1, 1]) b.add(rbox(L + 0.024, 0.011, 0.03, 5e-3), "rubber.accent", { p: [0, 0.0445, sz * (D / 2 + 2e-3)] });
        for (const z of [-0.05, 0, 0.05]) b.add(cbox(L - 0.03, 3e-3, 4e-3), fr, { p: [0, 0.0455, z] });
        const tab = roundShape([[-0.03, 0], [0.03, 0], [0.022, 0.03], [-0.022, 0.03]], 8e-3, 3);
        const hole = new Path();
        hole.absellipse(0, 0.017, 0.012, 6e-3, 0, TAU, true);
        tab.holes.push(hole);
        b.add(extrude(tab, 6e-3, { bevel: 15e-4 }), "rubber.accent", { p: [0, 0.0445, D / 2 + 0.01], r: [PI / 2, 0, 0] });
        b.mark("grip", [0, 0.045, D / 2 + 0.03]);
        b.mark("cap", [0, 0.05, 0]);
        b.mark("mount", [0, 0, 0]);
        return;
      }
      if (v === "headlight") {
        const cs = c.m("case");
        const taper = (g) => deform(g, (q) => {
          const t = clamp((0.06 - q.z) / 0.14, 0, 1);
          q.x *= 1 - 0.14 * t;
          q.y *= 1 - 0.24 * t;
        });
        b.add(taper(rbox(0.4, 0.17, 0.16, 0.045)), cs, { p: [0, 0.105, -0.04] });
        for (const x of [-0.12, 0, 0.12]) b.add(cbox(8e-3, 0.112, 0.07), cs, { p: [x, 0.105, -0.115] });
        for (const x of [-0.1, 0.05]) {
          b.add(toZ(cyl(0.042, 0.022, 18)), "rubber.black", { p: [x, 0.11, -0.14] });
          b.add(toZ(cyl(0.03, 0.01, 16)), "rubber.black", { p: [x, 0.11, -0.15] });
        }
        b.add(toZ(cyl(0.018, 0.02, 12)), "plastic.grey", { p: [0.16, 0.1, -0.135] });
        for (const x of [-0.16, 0.12]) {
          b.add(cyl(0.011, 0.016, 10), cs, { p: [x, 0.168, -0.07] });
          b.add(cyl(6e-3, 6e-3, 6), "metal.steel", { p: [x, 0.184, -0.07] });
        }
        const bez = roundShape([[-0.205, -0.095], [0.205, -0.095], [0.205, 0.095], [-0.205, 0.095]], 0.03, 4);
        for (const x of [-0.1, 0.05]) {
          const h = new Path();
          h.absarc(x, 5e-3, 0.064, 0, TAU, true);
          bez.holes.push(h);
        }
        const iw = new Path();
        iw.moveTo(0.127, -0.05);
        iw.lineTo(0.127, 0.055);
        iw.lineTo(0.193, 0.055);
        iw.lineTo(0.193, -0.05);
        iw.closePath();
        bez.holes.push(iw);
        b.add(extrude(bez, 0.012, { bevel: 2e-3, bevelSegs: 1, curveSegs: 12 }), "metal.chrome", { p: [0, 0.105, 0.048] });
        for (const x of [-0.1, 0.05]) {
          b.add(toZ(lathe([[0, 0], [0.012, 0], [0.04, 0.012], [0.062, 0.04], [0.065, 0.044], [0, 0.044]], 18, 50)), "metal.chrome", { p: [x, 0.11, 4e-3] });
          b.add(toZ(cyl(7e-3, 0.014, 10)), "metal.brushed", { p: [x, 0.11, 0.034] });
          b.add(sphere(0.011, 8, 6), "glow.warm", { p: [x, 0.11, 0.05] });
          b.add(toZ(lathe([[0, 0], [0.065, 0], [0.065, 4e-3], [0.045, 8e-3], [0, 95e-4]], 20, 40)), "glass.clear", { p: [x, 0.11, 0.046] });
          b.add(torus(0.0655, 35e-4, 4, 20), "metal.chrome", { p: [x, 0.11, 0.0565] });
        }
        b.add(box(0.07, 0.11, 0.06), "metal.chrome", { p: [0.16, 0.1025, 0.02] });
        b.add(cbox(0.066, 0.105, 0.012), "food.orange", { p: [0.16, 0.1025, 0.051] });
        for (let i = 0; i < 4; i++) b.add(cbox(0.062, 3e-3, 3e-3), "food.orange", { p: [0.16, 0.065 + i * 0.025, 0.058] });
        const tabShape = () => {
          const s = roundShape([[0, -0.018], [0.058, -0.018], [0.058, 0.018], [0, 0.018]], [0, 9e-3, 9e-3, 0], 3);
          const h = new Path();
          h.absarc(0.042, 0, 65e-4, 0, TAU, true);
          s.holes.push(h);
          return extrude(s, 6e-3, { bevel: 0, curveSegs: 6 });
        };
        for (const sx of [-1, 1]) {
          b.add(tabShape(), cs, { p: [sx * 0.17, 0.155, -0.06], r: [0, sx > 0 ? 0 : PI, 0] });
          b.add(cbox(0.03, 6e-3, 0.04), cs, { p: [sx * 0.185, 0.155, -0.08], r: [0, 0, 0] });
          b.add(toZ(cyl(95e-4, 4e-3, 6)), "metal.steel", { p: [sx * 0.212, 0.155, -0.057] });
        }
        b.add(tabShape(), cs, { p: [0, 0.03, -0.06], r: [0, 0, -PI / 2] });
        b.mark("grip", [0, 0.19, -0.04]);
        b.mark("cap", [0.05, 0.11, -0.155], [0, PI, 0]);
        b.mark("mount", [0.212, 0.155, -0.06]);
        return;
      }
      const block = metal;
      const iron = "metal.iron";
      const body = c.m("body");
      b.add(rbox(0.34, 0.1, 0.5, 0.025), "metal.dark", { p: [0, 0.05, -0.01] });
      b.add(rbox(0.42, 0.016, 0.56, 6e-3), block, { p: [0, 0.106, 0] });
      b.add(rbox(0.4, 0.24, 0.54, 0.02), block, { p: [0, 0.232, 0] });
      for (const sx of [-1, 1]) for (const z of [-0.18, -0.06, 0.06, 0.18]) b.add(cbox(0.012, 0.2, 0.03), block, { p: [sx * 0.201, 0.23, z] });
      b.add(rbox(0.38, 0.09, 0.53, 0.015), block, { p: [0, 0.395, 0] });
      b.add(rbox(0.33, 0.07, 0.5, 0.03), body, { p: [0, 0.474, 0] });
      for (const x of [-0.1, 0.1]) b.add(cbox(0.012, 0.012, 0.44), body, { p: [x, 0.511, 0] });
      const cl = b.part("clean");
      const wr = b.part("wear");
      for (const z of [-0.18, -0.06, 0.06, 0.18]) {
        const tgt = z === 0.06 ? cl : b;
        tgt.add(cbox(0.06, 0.035, 0.05), "plastic.dark", { p: [0, 0.523, z] });
        tgt.add(toX(cyl(9e-3, 0.03, 8)), "plastic.dark", { p: [0.03, 0.525, z] });
      }
      wr.add(ring(0.012, 0.02, 0.508, 0.512, 14), "metal.dark", { p: [0, 0, 0.06] });
      wr.add(cyl(0.012, 2e-3, 12), "ink", { p: [0, 0.508, 0.06] });
      b.add(cyl(0.028, 6e-3, 20), "plastic.dark", { p: [0.11, 0.508, 0.17] });
      cl.add(lathe([[0, 0], [0.026, 0], [0.026, 0.016], [0.022, 0.022], [0, 0.022]], 20, 40), "paint.accent", { p: [0.11, 0.513, 0.17] });
      cl.add(cbox(0.04, 8e-3, 8e-3), "paint.accent", { p: [0.11, 0.537, 0.17] });
      wr.add(ring(0.016, 0.022, 0.513, 0.524, 16), "metal.dark", { p: [0.11, 0, 0.17] });
      wr.add(cyl(0.016, 2e-3, 14), "ink", { p: [0.11, 0.514, 0.17] });
      for (const [x, z, r] of [[-0.09, -0.12, 0.05], [0.06, 0.02, 0.04], [-0.04, 0.17, 0.035], [0.1, -0.2, 0.03]]) {
        wr.add(lathe([[0, 0], [r, 0], [r * 0.7, 25e-4], [0, 3e-3]], 9, 0), "liquid.coffee", { p: [x, 0.5095, z], s: [1, 1, 0.7] });
      }
      for (const sx of [-1, 1]) {
        for (const [z, h] of [[-0.12, 0.13], [0, 0.09], [0.12, 0.16]]) {
          wr.add(cbox(4e-3, h, 0.034), "liquid.coffee", { p: [sx * 0.2015, 0.35 - h / 2, z] });
        }
      }
      wr.add(box(0.41, 0.012, 0.55), "lacquer.black", { p: [0, 0.112, 0] });
      b.mark("cap", [0.11, 0.54, 0.17]);
      b.add(rbox(0.08, 0.1, 0.44, 0.03), "metal.brushed", { p: [-0.3, 0.44, 0] });
      for (const z of [-0.18, -0.06, 0.06, 0.18]) b.add(sweep([[-0.27, 0.44, z], [-0.235, 0.43, z], [-0.205, 0.405, z], [-0.18, 0.4, z]], 0.02, { seg: 8, radial: 8 }), "metal.brushed");
      b.add(rbox(0.014, 0.05, 0.5, 4e-3), "metal.dark", { p: [-0.187, 0.4, 0] });
      b.add(toZ(cyl(0.035, 0.05, 16)), "metal.brushed", { p: [-0.3, 0.45, 0.21] });
      b.add(rbox(0.09, 0.09, 0.01, 6e-3), "metal.brushed", { p: [-0.3, 0.45, 0.262] });
      b.add(toZ(lathe([[0, 0], [0.037, 0], [0.039, 0.012], [0.037, 0.022], [0.039, 0.034], [0.037, 0.046], [0.036, 0.05], [0, 0.05]], 16, 40)), "rubber.black", { p: [-0.3, 0.45, 0.267] });
      b.add(torus(0.04, 3e-3, 4, 16), "metal.steel", { p: [-0.3, 0.45, 0.275] });
      b.add(rbox(0.014, 0.06, 0.5, 4e-3), iron, { p: [0.187, 0.39, 0] });
      for (const z of [-0.18, -0.06, 0.06, 0.18]) {
        b.add(sweep([[0.19, 0.39, z], [0.23, 0.385, z * 0.92], [0.258, 0.35, z * 0.5], [0.268, 0.31, z * 0.14]], 0.017, { seg: 8, radial: 10 }), iron);
        b.add(cbox(0.012, 0.052, 0.052), iron, { p: [0.198, 0.39, z] });
      }
      b.add(rod([0.268, 0.325, 0], [0.27, 0.27, 0], 0.052, 0.03, 14), iron);
      b.add(rod([0.27, 0.29, 0], [0.27, 0.13, 0.04], 0.03, 0.028, 14), iron);
      b.add(toZ(cyl(0.05, 0.012, 16)).rotateX(PI / 2), iron, { p: [0.27, 0.14, 0.04] });
      b.add(rbox(0.3, 0.32, 0.034, 0.02), "metal.dark", { p: [0, 0.29, 0.284] });
      const pz = 0.296;
      const pulleys = [[0, 0.17, 0.075], [0, 0.34, 0.055], [0.235, 0.36, 0.04], [-0.13, 0.27, 0.036], [0.1, 0.24, 0.03]];
      for (const [x, y, r] of pulleys) {
        b.add(toZ(lathe([[0, 0], [r, 0], [r, 4e-3], [r - 4e-3, 7e-3], [r - 4e-3, 0.023], [r, 0.026], [r, 0.03], [0, 0.03]], 18, 40)), "metal.steel", { p: [x, y, pz] });
        b.add(toZ(cyl(r * 0.3, 8e-3, 12)), "metal.dark", { p: [x, y, pz + 0.03] });
      }
      b.add(beltGeo(pulleys, pz + 0.015, 0.016), "rubber.black");
      b.add(toZ(cyl(0.062, 0.14, 20)), "metal.brushed", { p: [0.235, 0.36, pz - 0.14] });
      for (let i = 0; i < 2; i++) b.add(torus(0.063, 4e-3, 4, 16), "metal.dark", { p: [0.235, 0.36, pz - 0.11 + i * 0.06] });
      b.add(rbox(0.06, 0.03, 0.12, 8e-3), "metal.dark", { p: [0.2, 0.34, pz - 0.08] });
      for (const sx of [-1, 1]) {
        b.add(cbox(0.05, 0.08, 0.1), "metal.dark", { p: [sx * 0.222, 0.2, 0.06] });
        b.add(toX(cyl(0.028, 0.04, 14)), "rubber.black", { p: [sx > 0 ? 0.235 : -0.275, 0.2, 0.06] });
      }
      b.mark("mount", [0.275, 0.2, 0.06], [0, PI / 2, 0]);
      b.add(rbox(0.012, 0.07, 0.05, 4e-3), "metal.dark", { p: [0, 0.47, -0.262] });
      b.add(torus(0.022, 6e-3, 6, 18).rotateY(PI / 2), "metal.dark", { p: [0, 0.525, -0.262] });
      b.mark("grip", [0, 0.535, -0.262]);
      const dx = -0.212;
      const dz = 0.245;
      b.add(rod([dx, 0.17, dz], [dx, 0.47, dz], 7e-3, 7e-3, 8), "metal.steel");
      b.add(cyl(0.01, 0.012, 10), "metal.steel", { p: [dx, 0.465, dz] });
      b.add(rbox(0.012, 0.16, 3e-3, 1e-3), "metal.chrome", { p: [dx, 0.555, dz] });
      for (const y of [0.505, 0.575]) b.add(cbox(0.014, 3e-3, 45e-4), "ink", { p: [dx, y, dz] });
      b.add(torus(0.018, 5e-3, 6, 18), "paint.accent", { p: [dx, 0.652, dz] });
      const oil = b.part("oil", { p: [dx, 0.477, dz] });
      oil.add(rbox(0.0135, 0.1, 42e-4, 15e-4), "liquid.coffee", { p: [0, 0.05, 0] });
    }
  },
  // ================================================================ steeringWheel
  steeringWheel: {
    desc: "Standalone steering wheel on a column for drive seats, facing the driver at +Z. Variants: car (38 cm leather rim, three spokes, airbag hub with horn emblem, indicator and wiper stalks, column on a floor pedestal), sport (33 cm flat-bottom rim with a red top marker, carbon spokes, buttons and paddle shifters), bus (50 cm thin rim lying almost horizontal on a steep column, big horn button) and arcade (28 cm wheel on a sloped arcade cabinet console with start buttons). State steer -1..1 turns the rim (part wheel; +1 = clockwise as the driver sees it). Anchors gripL / gripR (9 and 3 o'clock on the rim), hub (horn button, +Z towards the driver), mount (floor fixing)",
    category: "vehicles",
    tags: ["steering wheel", "wheel", "drive", "driving", "taxi", "kart", "bumper car", "bus", "arcade", "racing", "simulator", "horn"],
    variants: ["car", "sport", "bus", "arcade"],
    slots: { rim: "rubber.grip", spokes: "plastic.dark", column: "plastic.dark", accent: "paint.primary" },
    anchors: ["gripL", "gripR", "hub", "mount"],
    states: {
      steer: {
        desc: "steering input -1 (full left) .. 1 (full right)",
        default: 0,
        range: [-1, 1],
        apply: (obj, v, api) => turn(api, "wheel", "z", -clamp(num(v), -1, 1) * (STEER[api.variant] ?? STEER.car).max)
      }
    },
    gallery: { sport: { variant: "sport" }, bus: { variant: "bus" }, arcade: { variant: "arcade" }, steerRight: { state: { steer: 0.5 } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const s = STEER[v] ?? STEER.car;
      const rimL = c.m("rim", v === "arcade" ? "plastic.dark" : "rubber.grip");
      const spokeL = c.m("spokes");
      const colL = c.m("column");
      const accent = c.m("accent");
      const a = [0, Math.sin(s.tilt), Math.cos(s.tilt)];
      let hub = s.hub;
      if (v === "arcade") {
        const prof = [[0.08, 0], [0.08, 0.78], [-0.2, 0.98], [-0.45, 0.98], [-0.45, 0]];
        b.add(extrude(polyShape(prof), 0.62, { bevel: 0.01 }).rotateY(-PI / 2), "paint.dark");
        b.add(extrude(polyShape([[0.085, 0.79], [-0.2, 0.99], [-0.2, 0.975], [0.085, 0.775]]), 0.64, { bevel: 0 }).rotateY(-PI / 2), accent);
        b.add(rbox(0.6, 0.06, 0.02, 8e-3), "plastic.dark", { p: [0, 0.03, 0.08] });
        const slope = Math.atan2(0.2, 0.28);
        const mid = [0, 0.88, -0.06];
        const n = [0, Math.cos(slope), Math.sin(slope)];
        for (const sx of [-1, 1]) {
          const p = [sx * 0.22, mid[1] - 0.02 + n[1] * 5e-3, mid[2] + 0.03 + n[2] * 5e-3];
          b.add(cyl(0.024, 0.01, 18).rotateX(slope), "plastic.dark", { p });
          b.add(cyl(0.018, 0.012, 18).rotateX(slope), sx < 0 ? "glow.ok" : "glow.bad", { p: [p[0], p[1] + n[1] * 6e-3, p[2] + n[2] * 6e-3] });
        }
        hub = [0, mid[1] + n[1] * 0.1, mid[2] + n[2] * 0.1];
        b.add(rod([0, mid[1] - n[1] * 0.02, mid[2] - n[2] * 0.02], hub, 0.03, 0.026, 14), colL);
        b.add(cyl(0.06, 0.012, 20).rotateX(slope), "plastic.grey", { p: mid });
        b.mark("mount", [0, 0, -0.18]);
      } else {
        const e = [hub[0] - a[0] * s.col, hub[1] - a[1] * s.col, hub[2] - a[2] * s.col];
        const c0 = [hub[0] - a[0] * 0.03, hub[1] - a[1] * 0.03, hub[2] - a[2] * 0.03];
        b.add(rod(e, c0, 0.032, v === "bus" ? 0.04 : 0.045, 14), colL);
        b.add(sphere(0.034, 12, 8), colL, { p: e });
        b.add(rod(e, [e[0], 0.01, e[2]], 0.035, 0.04, 12), "metal.dark");
        b.add(rbox(0.32, 0.016, 0.32, 6e-3), "metal.dark", { p: [e[0], 8e-3, e[2]] });
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(8e-3, 6e-3, 6), "metal.chrome", { p: [e[0] + sx * 0.13, 0.015, e[2] + sz * 0.13] });
        b.mark("mount", [e[0], 0, e[2]]);
        if (v !== "bus") {
          const sp = [hub[0] - a[0] * 0.09, hub[1] - a[1] * 0.09, hub[2] - a[2] * 0.09];
          for (const sx of [-1, 1]) {
            const tip = [sx * 0.15, sp[1] - 0.02, sp[2] + 0.01];
            b.add(rod(sp, tip, 6e-3, 7e-3, 8), "plastic.dark");
            b.add(sphere(0.01, 10, 8).scale(1.6, 1, 1), "plastic.dark", { p: tip });
          }
        }
      }
      const w = b.part("wheel", { p: hub, r: [-s.tilt, 0, 0] });
      const R = s.R;
      if (v === "sport") {
        const pts = [];
        const yb = -R * 0.74;
        for (let i = 0; i < 48; i++) {
          const t = i / 48 * TAU;
          pts.push([Math.cos(t) * R, Math.max(yb, Math.sin(t) * R), 0]);
        }
        w.add(sweep(pts, s.tube, { closed: true, seg: 96, radial: 10 }), rimL);
        w.add(torus(R, s.tube * 1.04, 10, 6, 0.16), accent, { r: [0, 0, PI / 2 - 0.08] });
      } else {
        w.add(torus(R, s.tube, 10, 56), rimL);
      }
      if (v === "car") {
        for (const sx of [-1, 1]) w.add(rbox(R - 0.06, 0.05, 0.016, 7e-3), spokeL, { p: [sx * (R / 2 + 0.03), -0.012, -0.012] });
        for (const sx of [-1, 1]) w.add(rod([sx * 0.03, -0.04, -0.012], [sx * 0.035, -R + 5e-3, -0.012], 0.011, 0.011, 8), spokeL);
        w.add(pad(0.15, 0.115, 0.05), spokeL, { p: [0, -5e-3, 0] });
        w.add(ellipsoid(0.022, 0.012, 4e-3, 12, 6), "metal.chrome", { p: [0, 0, 0.025] });
        w.mark("hub", [0, 0, 0.028]);
      } else if (v === "sport") {
        for (const sx of [-1, 1]) w.add(rbox(R - 0.05, 0.042, 0.014, 6e-3), "lacquer.black", { p: [sx * (R / 2 + 0.02), 0, -0.01] });
        w.add(rbox(0.035, R * 0.62, 0.014, 6e-3), "lacquer.black", { p: [0, -R * 0.42, -0.01] });
        w.add(toZ(cyl(0.05, 0.035, 24)), "lacquer.black", { p: [0, 0, -0.022] });
        w.add(toZ(cyl(0.032, 6e-3, 20)), accent, { p: [0, 0, 0.012] });
        for (const sx of [-1, 1]) for (const y of [0.012, -0.016]) w.add(toZ(cyl(7e-3, 6e-3, 12)), y > 0 ? "paint.accent" : "paint.white", { p: [sx * 0.085, y, -4e-3] });
        for (const sx of [-1, 1]) {
          w.add(rbox(0.012, 0.03, 0.03, 4e-3), "metal.dark", { p: [sx * 0.055, 0, -0.035] });
          const g = extrude(roundShape([[0, -0.03], [0.1, -0.02], [0.1, 0.04], [0, 0.03]], 0.012), 5e-3, { bevel: 15e-4 });
          w.add(sx < 0 ? g.rotateY(PI) : g, "metal.brushed", { p: [sx * 0.058, 0, -0.052] });
        }
        w.mark("hub", [0, 0, 0.018]);
      } else if (v === "bus") {
        for (const ang of [-PI / 2 - 0.75, -PI / 2 + 0.75]) w.add(rod([Math.cos(ang) * 0.05, Math.sin(ang) * 0.05, -0.02], [Math.cos(ang) * (R - 5e-3), Math.sin(ang) * (R - 5e-3), -4e-3], 9e-3, 8e-3, 8), spokeL);
        w.add(toZ(lathe([[0, -0.04], [0.065, -0.04], [0.07, -0.01], [0.055, 5e-3], [0, 8e-3]], 24, 40)), spokeL);
        w.add(toZ(lathe([[0, 0], [0.045, 0], [0.04, 0.012], [0, 0.016]], 20, 40)), accent, { p: [0, 0, 4e-3] });
        w.mark("hub", [0, 0, 0.02]);
      } else {
        for (const ang of [0, PI, -PI / 2]) w.add(rod([Math.cos(ang) * 0.03, Math.sin(ang) * 0.03, -6e-3], [Math.cos(ang) * (R - 5e-3), Math.sin(ang) * (R - 5e-3), 0], 0.012, 0.011, 8), spokeL);
        w.add(toZ(lathe([[0, -0.025], [0.05, -0.025], [0.052, 0], [0.04, 0.012], [0, 0.014]], 24, 40)), "plastic.grey");
        w.add(torus(0.034, 4e-3, 6, 24), "glow.interact", { p: [0, 0, 0.011] });
        w.add(toZ(cyl(0.028, 6e-3, 20)), accent, { p: [0, 0, 8e-3] });
        w.mark("hub", [0, 0, 0.016]);
      }
      w.mark("gripL", [-R, 0, 0]);
      w.mark("gripR", [R, 0, 0]);
    }
  },
  // ================================================================ pedalSet
  pedalSet: {
    desc: "Foot pedal cluster on a floor plate, 30 cm wide, for driving cabs; the driver sits at +Z. Floor-hinged pedals lean away from the driver with ribbed rubber pads: accelerator (right, pedal0), brake (pedal1) and clutch (left, pedal2). Variants car3 (manual, 3 pedals), car2 (automatic: accelerator and a wide brake), sim (race-sim rig: 42 cm aluminium plate, long arms, hydraulic brake cylinder) and bike (bicycle-pedal crank: bottom bracket on a stand, chainring, two crank arms with platform pedals). States throttle / brake / clutch 0..1 press the pedals (parts arm0..2); crank 0..1 turns the bike crank (pedals stay level). Anchors pedal0..2 (foot contact, moves with the pedal), base",
    category: "vehicles",
    tags: ["pedal", "pedals", "accelerator", "gas pedal", "brake", "clutch", "driving", "taxi", "subway", "bumper car", "simulator", "bike crank", "cab"],
    variants: ["car3", "car2", "sim", "bike"],
    slots: { plate: "metal.dark", arm: "metal.brushed", pad: "rubber.grip" },
    anchors: ["pedal0", "pedal1", "base"],
    states: {
      throttle: { desc: "accelerator (pedal0) pressed 0..1", default: 0, range: [0, 1], apply: (o, v, api) => turn(api, "arm0", "x", -clamp(num(v), 0, 1) * 0.32) },
      brake: { desc: "brake (pedal1) pressed 0..1", default: 0, range: [0, 1], apply: (o, v, api) => turn(api, "arm1", "x", -clamp(num(v), 0, 1) * 0.28) },
      clutch: { desc: "clutch (pedal2, car3 / sim) pressed 0..1", default: 0, range: [0, 1], apply: (o, v, api) => turn(api, "arm2", "x", -clamp(num(v), 0, 1) * 0.3) },
      crank: {
        desc: "bike crank rotation in turns 0..1 (bike variant)",
        default: 0,
        range: [0, 1],
        apply: (o, v, api) => {
          const a = num(v) * TAU;
          turn(api, "crank", "x", -a);
          turn(api, "pedalR", "x", a);
          turn(api, "pedalL", "x", a);
        }
      }
    },
    gallery: { car2: { variant: "car2" }, sim: { variant: "sim", state: { brake: 0.7 } }, bike: { variant: "bike", state: { crank: 0.15 } }, braking: { state: { brake: 1, throttle: 0 } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const plate = c.m("plate");
      const arm = c.m("arm");
      const padL = c.m("pad");
      if (v === "bike") {
        const by = 0.205;
        b.add(rbox(0.36, 0.016, 0.3, 6e-3), plate, { p: [0, 8e-3, 0] });
        for (const sz of [-1, 1]) {
          b.add(rod([0, 0.016, sz * 0.12], [0, by - 0.01, sz * 0.012], 0.014, 0.012, 12), arm);
          b.add(rbox(0.06, 0.01, 0.05, 4e-3), arm, { p: [0, 0.02, sz * 0.12] });
        }
        b.add(rod([0, 0.07, -0.085], [0, 0.07, 0.085], 8e-3, 8e-3, 8), arm);
        b.add(toX(lathe([[0, -0.037], [0.024, -0.037], [0.026, -0.034], [0.026, 0.034], [0.024, 0.037], [0, 0.037]], 20, 40)), arm, { p: [0, by, 0] });
        for (const sx of [-1, 1]) b.add(toX(ring(0.0125, 0.02, -3e-3, 3e-3, 18)), "metal.dark", { p: [sx * 0.039, by, 0] });
        const cr = b.part("crank", { p: [0, by, 0] });
        cr.add(toX(cyl(0.0115, 0.13, 12)), "metal.chrome", { p: [-0.065, 0, 0] });
        const rx = 0.048;
        cr.add(toX(ring(0.072, 0.088, -25e-4, 25e-4, 36)), "metal.chrome", { p: [rx, 0, 0] });
        for (let i = 0; i < 32; i++) {
          const a = i / 32 * TAU;
          cr.add(box(4e-3, 8e-3, 8e-3), "metal.chrome", { p: [rx, Math.sin(a) * 0.091, Math.cos(a) * 0.091], r: [-a, 0, 0] });
        }
        for (let i = 0; i < 4; i++) {
          const a = i / 4 * TAU + PI / 4;
          cr.add(cbox(6e-3, 0.014, 0.068), "metal.dark", { p: [rx + 4e-3, Math.sin(a) * 0.04, Math.cos(a) * 0.04], r: [-a, 0, 0] });
          cr.add(toX(cyl(4e-3, 8e-3, 6)), "metal.steel", { p: [rx - 4e-3, Math.sin(a) * 0.075, Math.cos(a) * 0.075] });
        }
        cr.add(toX(cyl(0.022, 0.01, 16)), "metal.dark", { p: [rx, 0, 0] });
        for (const sx of [-1, 1]) {
          const x = sx * 0.06;
          const z = sx * 0.17;
          cr.add(toX(cyl(0.02, 0.016, 16)), "metal.dark", { p: [x - 8e-3, 0, 0] });
          cr.add(cbox(0.014, 0.026, 0.17), "metal.dark", { p: [x, 0, z / 2] });
          cr.add(toX(cyl(0.013, 0.016, 12)), "metal.dark", { p: [x - 8e-3, 0, z] });
          const pd = cr.part(sx > 0 ? "pedalR" : "pedalL", { p: [x, 0, z] });
          pd.add(toX(cyl(6e-3, 0.03, 8)), "metal.chrome", { p: [sx > 0 ? 0 : -0.03, 0, 0] });
          const px = sx * 0.065;
          pd.add(toX(cyl(0.011, 0.09, 10)), "plastic.dark", { p: [px - 0.045, 0, 0] });
          pd.add(rbox(0.095, 0.018, 0.075, 6e-3), "plastic.dark", { p: [px, 0, 0] });
          for (const dz of [-0.03, 0.03]) for (const dx of [-0.035, 0, 0.035]) pd.add(cyl(25e-4, 4e-3, 5), "metal.chrome", { p: [px + dx, 8e-3, dz] });
          pd.add(cbox(0.09, 4e-3, 6e-3), "paint.accent", { p: [px, 0, 0.0385] });
          pd.mark(sx > 0 ? "pedal0" : "pedal1", [px, 0.012, 0]);
        }
        b.mark("base", [0, 0, 0]);
        return;
      }
      const sim = v === "sim";
      const W = sim ? 0.42 : 0.3;
      const D = sim ? 0.42 : 0.32;
      b.add(rbox(W, 0.016, D, 6e-3), sim ? "metal.brushed" : plate, { p: [0, 8e-3, 0] });
      if (sim) {
        for (const x of [-0.16, 0.16]) b.add(cbox(0.012, 3e-3, D - 0.08), "metal.dark", { p: [x, 0.0165, 0] });
        const hz = D / 2 - 0.065;
        const wedge = polyShape([[-0.055, 0], [0.055, 0], [0.055, 0.018], [-0.055, 0.05]]);
        b.add(extrude(wedge, W - 0.06, { bevel: 3e-3 }).rotateY(PI / 2), "metal.dark", { p: [0, 0.016, hz] });
        const ang = Math.atan2(0.032, 0.11);
        b.add(rbox(W - 0.07, 6e-3, 0.112, 3e-3), "rubber.black", { p: [0, 0.016 + 0.034 + 3e-3, hz], r: [-ang, 0, 0] });
        for (let k = 0; k < 6; k++) {
          const t = -0.045 + k * 0.018;
          b.add(box(W - 0.08, 4e-3, 6e-3), "rubber.black", { p: [0, 0.016 + 0.034 + 65e-4 + t * Math.tan(ang), hz + t], r: [-ang, 0, 0] });
        }
      } else {
        for (let i = 0; i < 5; i++) b.add(cbox(W - 0.04, 4e-3, 0.012), "rubber.black", { p: [0, 0.017, D / 2 - 0.025 - i * 0.022] });
        const tz = -D / 2 + 0.05;
        b.add(rbox(W - 0.02, 0.012, 0.13, 4e-3), plate, { p: [0, 0.06, tz], r: [-0.95, 0, 0] });
        for (const sx of [-1, 1]) b.add(extrude(polyShape([[0, 0], [0.09, 0], [0, 0.11]]), 8e-3, { bevel: 1e-3 }).rotateY(-PI / 2), plate, { p: [sx * (W / 2 - 0.016), 0.016, -D / 2 + 0.01] });
        b.add(toZ(cyl(0.018, 0.05, 14)), "metal.brushed", { p: [-5e-3, 0.085, tz - 0.035] });
        b.add(cyl(0.016, 0.03, 12), "plastic.white", { p: [-5e-3, 0.103, tz - 0.012] });
        b.add(cyl(0.011, 8e-3, 12), "plastic.dark", { p: [-5e-3, 0.133, tz - 0.012] });
        b.add(sweep([[0.095, 0.07, tz + 0.01], [0.1, 0.09, tz - 0.03], [0.12, 0.075, tz - 0.05]], 4e-3, { seg: 10, radial: 6 }), "rubber.black");
      }
      const pz = sim ? 0.07 : 0.035;
      const specs = v === "car2" ? [{ x: 0.085, w: 0.05, h: 0.13, len: 0.2, ribs: "h" }, { x: -0.045, w: 0.13, h: 0.075, len: 0.18, ribs: "h" }] : sim ? [{ x: 0.13, w: 0.07, h: 0.12, len: 0.24, ribs: "h" }, { x: 0, w: 0.08, h: 0.11, len: 0.24, ribs: "h" }, { x: -0.13, w: 0.07, h: 0.11, len: 0.24, ribs: "v" }] : [{ x: 0.095, w: 0.045, h: 0.13, len: 0.2, ribs: "h" }, { x: -5e-3, w: 0.08, h: 0.068, len: 0.18, ribs: "h" }, { x: -0.105, w: 0.056, h: 0.075, len: 0.17, ribs: "v" }];
      const lean = -0.5;
      specs.forEach((s, i) => {
        const aw = sim ? 0.026 : 0.018;
        if (sim) b.add(cbox(aw + 0.05, 0.022, 0.06), "metal.dark", { p: [s.x, 0.027, pz] });
        for (const sx of [-1, 1]) b.add(cbox(8e-3, 0.045, 0.045), sim ? "metal.dark" : arm, { p: [s.x + sx * (aw / 2 + 6e-3), 0.035, pz] });
        b.add(toX(cyl(6e-3, aw + 0.03, 10)), "metal.chrome", { p: [s.x - aw / 2 - 0.015, 0.035, pz] });
        for (const sx of [-1, 1]) b.add(toX(cyl(8e-3, 4e-3, 6)), "metal.steel", { p: [s.x + sx * (aw / 2 + 0.012) - (sx < 0 ? 4e-3 : 0), 0.035, pz] });
        b.add(sweep(helix(9e-3, 0.012, 3, 18).map(([hx, hy, hz]) => [s.x + aw / 2 + 0.013 + hy, 0.035 + hz, pz + hx]), 16e-4, { seg: 18, radial: 4 }), "metal.steel");
        const a = b.part(`arm${i}`, { p: [s.x, 0.035, pz], r: [lean, 0, 0] });
        a.add(cbox(aw, s.len, 0.012), sim ? "metal.brushed" : arm, { p: [0, s.len / 2, 0] });
        a.add(toX(cyl(0.012, aw + 2e-3, 12)), arm, { p: [-aw / 2 - 1e-3, 0, 0] });
        const py = s.len - s.h / 2;
        a.add(cbox(Math.min(aw + 0.012, s.w), s.h * 0.6, 0.012), sim ? "metal.dark" : arm, { p: [0, py, 4e-3] });
        a.add(cbox(s.w, s.h, 8e-3), sim ? "metal.dark" : arm, { p: [0, py, 0.012] });
        a.add(rbox(s.w - 6e-3, s.h - 6e-3, 0.01, 4e-3), padL, { p: [0, py, 0.018] });
        if (s.ribs === "h") for (let k = 0; k < 4; k++) a.add(box(s.w - 0.014, 4e-3, 3e-3), padL, { p: [0, py - s.h * 0.36 + k * s.h * 0.72 / 3, 0.0235] });
        else for (let k = 0; k < 4; k++) a.add(box(4e-3, s.h - 0.016, 3e-3), padL, { p: [-s.w * 0.33 + k * s.w * 0.66 / 3, py, 0.0235] });
        if (sim && i === 1) {
          a.add(rod([0, s.len * 0.45, -0.01], [0, 0.07, -0.13], 0.012, 0.012, 12), "metal.chrome");
          a.add(rod([0, 0.12, -0.105], [0, 0.07, -0.13], 0.018, 0.018, 12), "paint.primary");
          b.add(rbox(0.04, 0.03, 0.04, 6e-3), "metal.dark", { p: [s.x, 0.03, pz - 0.15] });
        }
        a.mark(`pedal${i}`, [0, py, 0.026]);
      });
      b.mark("base", [0, 0, 0]);
    }
  },
  // ================================================================ joystick
  joystick: {
    desc: "Mounted joystick control; the user is at +Z. Variants: arcade (red ball-top stick and two buttons on a desk panel), flight (35 cm flight stick on a base with rubber boot: contoured grip, trigger, hat switch and fire button), crane (excavator / crane lever: bellows boot, ribbed grip and a red dead-man button on top) and throttle (quadrant with twin T-handle levers). States x / y -1..1 tilt the stick (part stick; y = +1 pushed forward, x = +1 right; throttle: y moves both levers, x splits them), button presses the trigger / top button (part button). Anchors grip (top of the stick, moves with it), base",
    category: "vehicles",
    tags: ["joystick", "stick", "controller", "flight stick", "arcade", "crane", "excavator", "lever", "throttle", "cockpit", "drone", "space docking"],
    variants: ["arcade", "flight", "crane", "throttle"],
    slots: { body: "plastic.dark", knob: "plastic.primary", panel: "paint.secondary", grip: "rubber.grip" },
    anchors: ["grip", "base"],
    states: {
      x: { desc: "left / right tilt -1..1", default: 0, range: [-1, 1], apply: (o, v, api) => applyStick(o, api, "x", v) },
      y: { desc: "back / forward tilt -1..1 (+1 = pushed away)", default: 0, range: [-1, 1], apply: (o, v, api) => applyStick(o, api, "y", v) },
      button: { desc: "trigger / top button pressed", default: false, apply: (o, v, api) => press(api, "button", "y", v ? -4e-3 : 0) }
    },
    gallery: { flight: { variant: "flight", state: { x: 0.5, y: 0.4 } }, crane: { variant: "crane" }, throttle: { variant: "throttle", state: { y: 0.6, x: 0.3 } }, tilted: { state: { x: -1, y: 1, button: true } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const body = c.m("body");
      const knob = c.m("knob");
      if (v === "arcade") {
        b.add(rbox(0.26, 0.07, 0.18, 0.012), body, { p: [0, 0.035, 0] });
        b.add(rbox(0.25, 6e-3, 0.17, 3e-3), c.m("panel"), { p: [0, 0.071, 0] });
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(4e-3, 12e-4, 8), "metal.steel", { p: [sx * 0.113, 0.0738, sz * 0.073] });
        const sx0 = -0.07;
        b.add(ring(0.016, 0.028, 0.0735, 0.0765, 24), "plastic.dark", { p: [sx0, 0, 0] });
        b.add(ring(0.0105, 0.016, 0.0735, 0.0755, 20), "metal.steel", { p: [sx0, 0, 0] });
        b.add(cyl(0.0105, 1e-3, 14), "ink", { p: [sx0, 0.0738, 0] });
        const st2 = b.part("stick", { p: [sx0, 0.044, 0] });
        st2.add(rod([0, 0, 0], [0, 0.098, 0], 52e-4, 52e-4, 10), "metal.chrome");
        st2.add(cyl(85e-4, 6e-3, 12), "plastic.dark", { p: [0, 0.094, 0] });
        st2.add(sphere(0.019, 16, 12), knob, { p: [0, 0.114, 0] });
        st2.mark("grip", [0, 0.114, 0]);
        const btns = [
          [0, 0.012, knob, "button"],
          [0.038, 0, "plastic.accent", ""],
          [0.076, 4e-3, "plastic.white", ""],
          [-4e-3, -0.028, "plastic.accent", ""],
          [0.034, -0.04, knob, ""],
          [0.072, -0.036, "plastic.white", ""]
        ];
        for (const [x, z0, look, nm] of btns) {
          const z = z0 + 0.03;
          b.add(cyl(0.0155, 5e-3, 18), "plastic.dark", { p: [x + 0.01, 0.073, z] });
          const bt = nm ? b.part(nm, { p: [x + 0.01, 0.079, z] }) : b.at({ p: [x + 0.01, 0.079, z] });
          bt.add(lathe([[0, -4e-3], [0.0125, -4e-3], [0.0125, 3e-3], [0.0105, 6e-3], [0, 65e-4]], 16, 40), look);
        }
        for (const x of [0.03, 0.065]) {
          b.add(rbox(0.018, 4e-3, 9e-3, 2e-3), "plastic.dark", { p: [x, 0.0755, -0.06] });
          b.add(rbox(0.014, 4e-3, 6e-3, 2e-3), "plastic.grey", { p: [x, 0.0775, -0.06] });
        }
        b.mark("base", [0, 0, 0]);
        return;
      }
      if (v === "throttle") {
        b.add(rbox(0.2, 0.05, 0.25, 0.012), body, { p: [0, 0.025, 0] });
        const sector = (r) => {
          const s = [[0, -0.02]];
          for (let i = 0; i <= 12; i++) {
            const a = PI / 2 + 0.78 - i / 12 * 1.56;
            s.push([Math.cos(a) * r, Math.max(-0.02, Math.sin(a) * r)]);
          }
          return s;
        };
        const qy = 0.045;
        for (const [x0, x1] of [[-0.078, -0.047], [-0.028, 0.028], [0.047, 0.078]]) {
          b.add(extrude(polyShape(sector(0.1)), x1 - x0, { bevel: 2e-3 }).rotateY(-PI / 2), body, { p: [(x0 + x1) / 2, qy, 0] });
        }
        for (const x of [-0.0375, 0.0375]) b.add(extrude(polyShape(sector(0.084)), 0.02, { bevel: 0 }).rotateY(-PI / 2), "metal.dark", { p: [x, qy, 0] });
        b.add(extrude(polyShape(sector(0.094)), 3e-3, { bevel: 0 }).rotateY(-PI / 2), c.m("panel"), { p: [-0.0795, qy, 0] });
        for (let i = 0; i <= 6; i++) {
          const a = PI / 2 - 0.65 + i / 6 * 1.3;
          b.add(cbox(3e-3, 0.012, 3e-3), "paint.white", { p: [-0.0815, qy + Math.sin(a) * 0.083, Math.cos(a) * 0.083], r: [-(a - PI / 2), 0, 0] });
        }
        for (const [nm, x] of [["leverL", -0.0375], ["leverR", 0.0375]]) {
          const lv = b.part(nm, { p: [x, 0.03, 0] });
          lv.add(toX(cyl(0.012, 0.024, 14)), "metal.dark", { p: [-0.012, 0, 0] });
          lv.add(rbox(0.012, 0.19, 0.02, 5e-3), "metal.brushed", { p: [0, 0.1, 0] });
          const inward = nm === "leverL" ? 1 : -1;
          lv.add(sweep([[-inward * 0.03, 0.205, 0], [0, 0.207, 2e-3], [inward * 0.03, 0.205, 0]], (t) => {
            const r = 0.011 + 5e-3 * Math.sin(t * PI);
            return [r * 1.25, r];
          }, { seg: 12, radial: 12, up: [0, 1, 0] }), nm === "leverL" ? knob : "plastic.dark");
          lv.add(toX(cyl(0.012, 4e-3, 14)), "metal.brushed", { p: [inward > 0 ? -0.0335 : 0.0295, 0.205, 0] });
          lv.add(cbox(0.03, 6e-3, 0.01), "plastic.dark", { p: [0, 0.192, 0.01] });
          if (nm === "leverL") {
            const bt = lv.part("button", { p: [0, 0.219, 0] });
            bt.add(cyl(7e-3, 6e-3, 12), "paint.accent", { p: [0, -2e-3, 0] });
            lv.mark("grip2", [0, 0.205, 0]);
          } else lv.mark("grip", [0, 0.205, 0]);
        }
        b.mark("base", [0, 0, 0]);
        return;
      }
      if (v === "crane") {
        const hs = c.m("panel", "paint.accent");
        b.add(rbox(0.2, 0.012, 0.2, 4e-3), "metal.dark", { p: [0, 6e-3, 0] });
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(7e-3, 4e-3, 6), "metal.steel", { p: [sx * 0.086, 0.012, sz * 0.086] });
        b.add(rbox(0.16, 0.09, 0.16, 0.014), hs, { p: [0, 0.057, 0] });
        b.add(rbox(0.12, 6e-3, 0.12, 3e-3), body, { p: [0, 0.101, 0] });
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(45e-4, 2e-3, 8), "metal.steel", { p: [sx * 0.05, 0.104, sz * 0.05] });
        const prof = [[0, 0.1], [0.045, 0.1]];
        for (let i = 0; i < 4; i++) prof.push([0.042 - i * 6e-3, 0.108 + i * 0.012], [0.034 - i * 6e-3, 0.114 + i * 0.012]);
        prof.push([0.014, 0.16], [0, 0.16]);
        b.add(lathe(prof, 20, 40), "rubber.black");
        b.add(toZ(cyl(0.017, 4e-3, 18)), "metal.brushed", { p: [0.045, 0.06, 0.08] });
        b.add(toZ(lathe([[0, 0], [0.012, 0], [0.012, 6e-3], [95e-4, 0.01], [0, 0.011]], 16, 40)), "paint.primary", { p: [0.045, 0.06, 0.083] });
        b.add(toZ(cyl(8e-3, 3e-3, 12)), "glow.ok", { p: [-0.045, 0.06, 0.08] });
        const st2 = b.part("stick", { p: [0, 0.12, 0] });
        st2.add(rod([0, 0, 0], [0, 0.2, 0], 9e-3, 9e-3, 10), "metal.chrome");
        const gp = [[0, 0.19], [0.016, 0.19]];
        for (let i = 0; i < 4; i++) gp.push([0.02, 0.2 + i * 0.026], [0.017, 0.212 + i * 0.026]);
        gp.push([0.021, 0.3], [0.019, 0.31], [0, 0.312]);
        st2.add(lathe(gp, 18, 40), c.m("grip"));
        const bt = st2.part("button", { p: [0, 0.31, 0] });
        bt.add(lathe([[0, -4e-3], [0.012, -4e-3], [0.012, 4e-3], [9e-3, 8e-3], [0, 9e-3]], 16, 40), "paint.primary");
        st2.mark("grip", [0, 0.26, 0]);
        b.mark("base", [0, 0, 0]);
        return;
      }
      b.add(rbox(0.16, 0.06, 0.19, 0.025), body, { p: [0, 0.03, 0] });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(45e-4, 15e-4, 8), "metal.dark", { p: [sx * 0.058, 0.0598, sz * 0.07] });
      b.add(rbox(0.05, 4e-3, 0.02, 2e-3), "plastic.grey", { p: [0, 0.03, 0.0955], r: [PI / 2, 0, 0] });
      const boot = [[0, 0.06], [0.05, 0.06]];
      for (let i = 0; i < 3; i++) boot.push([0.045 - i * 8e-3, 0.066 + i * 0.012], [0.036 - i * 8e-3, 0.072 + i * 0.012]);
      boot.push([0.02, 0.1], [0, 0.1]);
      b.add(lathe(boot, 20, 40), "rubber.black");
      const st = b.part("stick", { p: [0, 0.07, 0] });
      st.add(lathe([[0, 0], [0.019, 0], [0.019, 0.032], [0.022, 0.05], [0.022, 0.07], [0, 0.07]], 16, 40), "plastic.dark");
      st.add(torus(0.0195, 3e-3, 4, 16).rotateX(PI / 2), "metal.brushed", { p: [0, 0.034, 0] });
      st.add(sweep([[0, 0.05, 0], [0, 0.14, -4e-3], [0, 0.22, -0.01], [0, 0.245, -8e-3]], (t) => [0.019 + 4e-3 * Math.sin(t * PI), 0.023 + 3e-3 * Math.sin(t * PI)], { seg: 16, radial: 14, caps: [true, false] }), body);
      st.add(ellipsoid(0.027, 0.03, 0.034, 16, 12), body, { p: [0, 0.248, -0.01] });
      st.add(cyl(0.012, 7e-3, 12), "plastic.grey", { p: [0, 0.27, 4e-3] });
      st.add(cbox(0.026, 6e-3, 8e-3), "plastic.grey", { p: [0, 0.279, 4e-3] });
      st.add(cbox(8e-3, 6e-3, 0.026), "plastic.grey", { p: [0, 0.279, 4e-3] });
      st.add(sphere(5e-3, 8, 6), "plastic.dark", { p: [0, 0.283, 4e-3] });
      st.add(cyl(9e-3, 8e-3, 12), knob, { p: [0.014, 0.266, -0.02] });
      const tr = st.part("button", { p: [0, 0.2, -0.026], r: [-PI / 2, 0, 0] });
      tr.add(rbox(0.017, 0.016, 0.05, 6e-3), knob, { p: [0, 6e-3, -0.02] });
      st.mark("grip", [0, 0.17, 0]);
      b.mark("base", [0, 0, 0]);
    }
  },
  // ================================================================ shipHelm
  shipHelm: {
    desc: "Ship's helm, 1.2 m wheel facing the helmsman at +Z: varnished turned-wood rim and eight spokes ending in turned handles, brass hub and face ring, on a panelled wooden pedestal; beside it a brass engine-order telegraph with a dial and handle, all on a deck plinth. Variant steel: stainless wheel with rubber-gripped handles on a white console (icebreaker / tug) with a throttle lever console and gauge. State turn -3..3 turns the wheel (part wheel), throttle -1..1 (astern .. ahead) moves the telegraph / throttle handle (part lever). Anchors handle0..7, hub, telegraph",
    category: "vehicles",
    tags: ["helm", "ship wheel", "steering", "pirate ship", "boat", "icebreaker", "tug", "canal boat", "submarine", "telegraph", "bridge", "captain"],
    variants: ["classic", "steel"],
    slots: { wood: "wood.mid", brass: "metal.brass", stand: "wood.dark", console: "paint.white" },
    anchors: ["handle0", "handle1", "handle2", "handle3", "handle4", "handle5", "handle6", "handle7", "hub", "telegraph"],
    budget: "large",
    states: {
      turn: { desc: "wheel turns -3..3 (+ = clockwise as the helmsman sees it)", default: 0, range: [-3, 3], apply: (o, v, api) => turn(api, "wheel", "z", -clamp(num(v), -3, 3) * TAU) },
      throttle: {
        desc: "engine order -1 (full astern) .. 0 (stop) .. 1 (full ahead)",
        default: 0,
        range: [-1, 1],
        apply: (o, v, api) => turn(api, "lever", api.variant === "steel" ? "x" : "z", (api.variant === "steel" ? -0.6 : 1.05) * clamp(num(v), -1, 1))
      }
    },
    gallery: { steel: { variant: "steel", state: { throttle: 0.6 } }, ahead: { state: { turn: 0.1, throttle: 1 } } },
    build(c) {
      const b = c.b;
      const steel = c.variant === "steel";
      const wood = c.m("wood");
      const brass = c.m("brass");
      const stand = c.m("stand");
      const H = [0, 1.05, 0.17];
      b.add(rbox(1.55, 0.05, 0.72, 0.012), steel ? "metal.dark" : stand, { p: [0.33, 0.025, -0.04] });
      if (steel) for (let i = 0; i < 8; i++) b.add(cbox(1.5, 4e-3, 0.012), "metal.iron", { p: [0.33, 0.051, -0.36 + i * 0.09] });
      else for (let i = 0; i < 5; i++) b.add(cbox(1.53, 4e-3, 6e-3), "wood.dark", { p: [0.33, 0.051, -0.36 + i * 0.144] });
      if (steel) {
        const con = c.m("console");
        b.add(rbox(0.36, 0.9, 0.34, 0.03), con, { p: [0, 0.5, -0.06] });
        b.add(rbox(0.3, 0.16, 0.3, 0.03), con, { p: [0, 1, -0.02] });
        b.add(rbox(0.37, 0.04, 0.35, 0.01), "metal.dark", { p: [0, 0.07, -0.06] });
        b.add(toZ(cyl(0.03, 0.08, 14)), "metal.brushed", { p: [0, H[1], 0.12] });
        const tx = 0.75;
        const prof = [[0.2, 0.05], [0.2, 0.86], [-0.05, 1], [-0.2, 1], [-0.2, 0.05]];
        b.add(extrude(polyShape(prof), 0.36, { bevel: 0.01 }).rotateY(-PI / 2), con, { p: [tx, 0, -0.06] });
        const slope = Math.atan2(0.14, 0.25);
        const n = [0, Math.cos(slope), Math.sin(slope)];
        const mid = [tx, 0.93, -0.06 + 0.075];
        b.add(rbox(0.12, 0.03, 0.14, 0.01).rotateX(slope), "metal.dark", { p: mid });
        b.add(rbox(0.3, 8e-3, 0.2, 4e-3).rotateX(slope), "plastic.dark", { p: [tx, 0.93 + n[1] * 2e-3, mid[2] + n[2] * 2e-3] });
        const g = [tx - 0.1, 0.955 - 0.02, mid[2] - 0.04];
        b.add(toZ(cyl(0.045, 0.012, 24)).rotateX(-PI / 2 + slope), "metal.chrome", { p: g });
        const lv = b.part("lever", { p: [tx, mid[1] + n[1] * 0.02, mid[2] + n[2] * 0.02], r: [slope, 0, 0] });
        lv.add(toX(cyl(0.018, 0.08, 12)), "metal.dark", { p: [-0.04, 0, 0] });
        lv.add(rod([0, 0, 0], [0, 0.17, 0], 9e-3, 8e-3, 10), "metal.chrome");
        lv.add(sphere(0.025, 14, 10), "paint.primary", { p: [0, 0.18, 0] });
        lv.mark("telegraph", [0, 0.18, 0]);
      } else {
        b.add(rbox(0.42, 0.12, 0.36, 0.02), stand, { p: [0, 0.11, -0.06] });
        b.add(rbox(0.26, 0.76, 0.24, 0.02), stand, { p: [0, 0.55, -0.06] });
        for (const sx of [-1, 1]) b.add(rbox(0.012, 0.6, 0.18, 4e-3), wood, { p: [sx * 0.13, 0.55, -0.06] });
        b.add(rbox(0.012, 0.6, 0.18, 4e-3).rotateY(PI / 2), wood, { p: [0, 0.55, 0.062] });
        b.add(rbox(0.32, 0.2, 0.3, 0.025), stand, { p: [0, 1, -0.04] });
        for (const y of [0.18, 0.92]) b.add(rbox(0.28, 0.02, 0.26, 6e-3), brass, { p: [0, y, -0.06] });
        b.add(toZ(cyl(0.032, 0.1, 14)), brass, { p: [0, H[1], 0.1] });
        const T = [0.8, 0, -0.06];
        b.add(lathe([[0, 0.05], [0.12, 0.05], [0.12, 0.08], [0.07, 0.11], [0.05, 0.3], [0.045, 0.8], [0.06, 0.88], [0.04, 0.95], [0, 0.95]], 24, 40), brass, { p: T });
        const D = 0.12;
        const cy = 1.1;
        b.add(toZ(lathe([[0, -D / 2], [0.17, -D / 2], [0.175, -D / 2 + 0.01], [0.175, D / 2 - 0.01], [0.17, D / 2], [0, D / 2]], 36, 40)), brass, { p: [T[0], cy, T[2]] });
        b.add(toZ(cyl(0.15, 4e-3, 36, 0.15)), "paint.white", { p: [T[0], cy, T[2] + D / 2 - 1e-3] });
        b.add(extrude(polyShape(Array.from({ length: 13 }, (_, i) => [Math.cos(-PI / 2 + i / 12 * PI) * 0.148, Math.sin(-PI / 2 + i / 12 * PI) * 0.148])), 2e-3, { bevel: 0 }), "lacquer.red", { p: [T[0], cy, T[2] + D / 2 + 35e-4] });
        for (let i = 0; i <= 8; i++) {
          const a = PI / 2 - 1.2 + i / 8 * 2.4;
          b.add(cbox(4e-3, 0.035, 2e-3), "ink", { p: [T[0] + Math.cos(a) * 0.125, cy + Math.sin(a) * 0.125, T[2] + D / 2 + 45e-4], r: [0, 0, a - PI / 2] });
        }
        labelPlate(b.at({ p: [T[0] - 0.07, cy + 0.035, T[2] + D / 2 + 45e-4], r: [0, 0, 0.5] }), { w: 0.09, h: 0.025, text: "AHEAD", plate: false, bg: "#f3efe6", fg: "#1e1f24", name: "label" });
        labelPlate(b.at({ p: [T[0] + 0.07, cy + 0.035, T[2] + D / 2 + 45e-4], r: [0, 0, -0.5] }), { w: 0.09, h: 0.025, text: "ASTERN", plate: false, bg: "lacquer.red", fg: "#f3efe6", name: "label2" });
        b.add(toZ(torus(0.165, 0.012, 6, 36)), brass, { p: [T[0], cy, T[2] + D / 2] });
        const lv = b.part("lever", { p: [T[0], cy, T[2] + D / 2 + 0.012] });
        lv.add(toZ(cyl(0.025, 0.02, 16)), brass);
        lv.add(rbox(0.016, 0.26, 0.012, 5e-3), brass, { p: [0, 0.1, 0.012] });
        lv.add(cbox(0.012, 0.11, 4e-3), "ink", { p: [0, 0.07, 0.0195] });
        lv.add(lathe([[0, 0], [0.016, 0], [0.02, 0.03], [0.014, 0.06], [0, 0.065]], 12, 40), wood, { p: [0, 0.225, 0.012] });
        lv.mark("telegraph", [0, 0.26, 0.012]);
      }
      const w = b.part("wheel", { p: H });
      const Rr = steel ? 0.37 : 0.42;
      const Rt = steel ? 0.47 : 0.6;
      if (steel) {
        w.add(torus(Rr, 0.017, 10, 72), "metal.chrome");
        w.add(toZ(lathe([[0, -0.05], [0.08, -0.05], [0.085, 0], [0.06, 0.04], [0, 0.045]], 28, 40)), "metal.brushed");
      } else {
        w.add(torus(Rr, 0.03, 10, 72).scale(1, 1, 1.25), wood);
        w.add(torus(Rr, 0.011, 6, 72), brass, { p: [0, 0, 0.032] });
        w.add(torus(0.2, 0.018, 8, 48).scale(1, 1, 1.2), wood);
        w.add(toZ(lathe([[0, -0.06], [0.11, -0.06], [0.115, -0.02], [0.11, 0.04], [0.08, 0.055], [0.03, 0.065], [0, 0.066]], 28, 40)), brass);
      }
      for (let i = 0; i < 8; i++) {
        const a = PI / 2 + i / 8 * TAU;
        const g = steel ? merge([rod([0, 0.07, 0], [0, Rr, 0], 0.012, 0.011, 8), lathe([[0, Rr], [0.016, Rr], [0.02, Rr + 0.03], [0.018, Rt - 0.02], [0.012, Rt], [0, Rt + 3e-3]], 12, 40)], true) : lathe([[0, 0.09], [0.02, 0.09], [0.022, 0.2], [0.017, 0.3], [0.023, 0.39], [0.019, 0.46], [0.026, 0.49], [0.016, 0.52], [0.028, 0.56], [0.02, 0.6], [0, 0.606]], 12, 40);
        g.rotateZ(a - PI / 2);
        w.add(g, steel ? "metal.brushed" : wood);
        if (steel) w.add(lathe([[0, 0], [0.021, 0], [0.023, 0.05], [0.018, 0.075], [0, 0.077]], 12, 40).translate(0, Rr + 0.02, 0).rotateZ(a - PI / 2), "rubber.black");
        const hr = (Rr + Rt) / 2 + 0.03;
        w.mark(`handle${i}`, [Math.cos(a) * hr, Math.sin(a) * hr, 0]);
      }
      w.mark("hub", [0, 0, steel ? 0.045 : 0.066]);
    }
  },
  // ================================================================ jerryCan
  jerryCan: {
    desc: "Fuel jerry can, 20 L (47 x 35 x 17 cm): stamped steel with the X-embossed faces, welded centre seam, triple carry handle on top and a cam-lever cap on the front corner; a flexible pour spout clips onto the neck when pouring. Variants petrol (red, PETROL stencil), diesel (yellow, DIESEL stencil), water (blue with a white cap, WATER stencil) and plastic (moulded camping water can with a single handle, screw cap and a clear level stripe). States fill 0..1 (level shown in the plastic can stripe), pour (can lifted and tipped forward, cap off, spout fitted, falling stream). Anchors grip (centre handle), spout (pour point, +Z = pour direction)",
    category: "vehicles",
    tags: ["jerry can", "jerrycan", "fuel can", "gas can", "petrol", "diesel", "water can", "refuel", "pit stop", "generator", "survival", "garage"],
    variants: ["petrol", "diesel", "water", "plastic"],
    slots: { body: "paint.primary", cap: "metal.steel", spout: "plastic.dark" },
    anchors: ["grip", "spout"],
    states: {
      fill: {
        desc: "fuel / water level 0..1",
        default: 1,
        range: [0, 1],
        apply: (o, v, api) => {
          const l = api.part("liquid");
          if (l) l.scale.y = Math.max(0.01, clamp(num(v), 0, 1));
        }
      },
      pour: {
        desc: "pouring: can lifted and tipped forward (+X), cap removed, flexible spout fitted and a stream falling from it",
        default: false,
        apply: (o, v, api) => {
          const p = !!v;
          for (const n of ["spoutHose", "stream"]) {
            const h = api.part(n);
            if (h) {
              h.visible = p;
              h.scale.setScalar(p ? 1 : 1e-4);
            }
          }
          const t = api.part("tilt");
          if (t) {
            const r = restOf(t);
            t.position.set(r[0], r[1] + (p ? JC_LIFT : 0), r[2]);
            t.rotation.z = r[5] - (p ? JC_TILT : 0);
          }
          vis(api, "cap", !p);
        }
      }
    },
    gallery: { diesel: { variant: "diesel" }, water: { variant: "water" }, plastic: { variant: "plastic", state: { fill: 0.4 } }, pouring: { state: { pour: true } } },
    build(c) {
      const v = c.variant;
      const plastic = v === "plastic";
      const W = 0.35;
      const D = 0.17;
      const top = 0.42;
      const piv = [W / 2, 0, 0];
      const b = c.b.part("tilt", { p: piv }).at({ p: [-W / 2, 0, 0] });
      const body = c.m("body", v === "diesel" ? "paint.accent" : v === "water" ? "ceramic.glaze" : plastic ? "plastic.secondary" : "paint.primary");
      const capL = c.m("cap", plastic || v === "water" ? "plastic.white" : "metal.steel");
      let neck;
      let dir;
      if (plastic) {
        b.add(rbox(W, top, 0.19, 0.05), body, { p: [0, top / 2, 0] });
        for (const sz of [-1, 1]) for (const y of [0.1, 0.2, 0.3]) b.add(rod([-0.1, y, sz * 0.0935], [0.11, y, sz * 0.0935], 45e-4, 45e-4, 6), body);
        b.add(sweep([[-0.13, top - 0.01, 0], [-0.11, top + 0.055, 0], [0, top + 0.065, 0], [0.04, top + 0.04, 0], [0.05, top - 0.01, 0]], 0.016, { seg: 20, radial: 10 }), body);
        b.add(cyl(0.012, 0.01, 12), capL, { p: [-0.075, top - 2e-3, 0.03] });
        b.add(cbox(0.016, 3e-3, 4e-3), capL, { p: [-0.075, top + 95e-4, 0.03] });
        neck = [0.12, top - 0.01, 0];
        dir = [0, 1, 0];
        b.add(cyl(0.035, 0.03, 20), body, { p: neck });
        neck = [0.12, top + 0.02, 0];
        b.add(rbox(0.04, 0.33, 6e-3, 3e-3), "plastic.white", { p: [-0.07, 0.2, 0.0935] });
        b.add(rbox(0.03, 0.32, 4e-3, 2e-3), "glass.clear", { p: [-0.07, 0.2, 0.0965] });
        const liq = b.part("liquid", { p: [-0.07, 0.045, 0.0955] });
        liq.add(rbox(0.024, 0.31, 3e-3, 12e-4), "liquid.water", { p: [0, 0.155, 0] });
        b.mark("grip", [-0.04, top + 0.065, 0]);
      } else {
        b.add(rbox(W, top, D - 6e-3, 0.025), body, { p: [0, top / 2, 0] });
        b.add(extrude(roundShape([[-W / 2 - 3e-3, 3e-3], [W / 2 + 3e-3, 3e-3], [W / 2 + 3e-3, top + 3e-3], [-W / 2 - 3e-3, top + 3e-3]], 0.027, 4), 0.012, { bevel: 2e-3, bevelSegs: 1 }), body);
        const ang = Math.atan2(0.34, 0.27);
        for (const sz of [-1, 1]) {
          const z = sz * (D / 2 - 4e-3);
          for (const s of [-1, 1]) b.add(rbox(0.4, 0.03, 0.012, 5e-3), body, { p: [0, 0.205, z], r: [0, 0, s * ang] });
          for (const y of [0.025, 0.385]) b.add(rbox(0.3, 0.02, 0.01, 4e-3), body, { p: [0, y, z] });
          for (const x of [-0.15, 0.15]) b.add(rbox(0.02, 0.36, 0.01, 4e-3), body, { p: [x, 0.205, z] });
        }
        const word = v === "diesel" ? "DIESEL" : v === "water" ? "WATER" : "PETROL";
        for (const sz of [-1, 1]) {
          labelPlate(b.at({ p: [0, 0.345, sz * (D / 2 - 3e-3 + 2e-4)], r: [0, sz < 0 ? PI : 0, 0] }), {
            w: 0.13,
            h: 0.036,
            text: word,
            plate: false,
            bg: body,
            fg: v === "diesel" ? "#1e1f24" : "#ffffff",
            name: sz > 0 ? "label" : "label2"
          });
        }
        b.add(rbox(0.19, 0.016, 0.05, 6e-3), body, { p: [-0.07, top + 4e-3, 0] });
        for (const x of [-0.13, -0.065, 0]) {
          for (const sz of [-1, 1]) b.add(rbox(0.024, 0.05, 0.02, 6e-3), body, { p: [x, top + 0.022, sz * 0.055] });
          b.add(rod([x, top + 0.045, -0.068], [x, top + 0.045, 0.068], 0.012, 0.012, 8), body);
        }
        b.mark("grip", [-0.065, top + 0.045, 0], [0, 0, 0]);
        const tilt = 0.42;
        dir = [Math.sin(tilt), Math.cos(tilt), 0];
        const n0 = [0.115, top - 0.02, 0];
        neck = [n0[0] + dir[0] * 0.045, n0[1] + dir[1] * 0.045, 0];
        b.add(rod(n0, neck, 0.026, 0.024, 16), body);
        b.add(torus(0.026, 4e-3, 4, 14).rotateX(PI / 2), body, { p: [n0[0] + dir[0] * 0.022, n0[1] + dir[1] * 0.022, 0], r: [0, 0, -tilt] });
      }
      const tiltZ = -Math.atan2(dir[0], dir[1]);
      const cp = b.part("cap", { p: neck, r: [0, 0, tiltZ] });
      cp.add(lathe([[0, 0], [0.032, 0], [0.032, 0.022], [0.026, 0.028], [0, 0.029]], 20, 40), capL);
      if (!plastic) {
        cp.add(cbox(0.016, 0.022, 0.026), capL, { p: [-0.034, 0.012, 0] });
        cp.add(rbox(0.078, 0.01, 0.022, 4e-3), capL, { p: [-6e-3, 0.033, 0] });
        for (const sz of [-1, 1]) cp.add(rod([0.03, 0.03, sz * 9e-3], [0.03, -0.02, sz * 9e-3], 28e-4, 28e-4, 6), capL);
      }
      const sp = b.part("spoutHose", { p: neck });
      const rel = (q) => [q[0] - neck[0], q[1] - neck[1], q[2] - neck[2]];
      const add = (a, d, k) => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k];
      const ld = [Math.cos(JC_TILT - 0.6), Math.sin(JC_TILT - 0.6), 0];
      const s0 = add(neck, dir, 0.03);
      const p1 = add(s0, dir, 0.05);
      const p2 = add(add(p1, dir, 0.025), ld, 0.05);
      const end = add(p2, ld, 0.06);
      sp.add(lathe([[0, -6e-3], [0.034, -6e-3], [0.034, 0.03], [0.018, 0.04], [0, 0.04]], 20, 40), c.m("spout"), { r: [0, 0, tiltZ] });
      sp.add(sweep([s0, p1, p2, end].map(rel), (t) => 0.014 + 18e-4 * Math.cos(t * 44), { seg: 44, radial: 10 }), c.m("spout"));
      const tipL = add(end, ld, 0.03);
      sp.add(rod(rel(end), rel(tipL), 0.011, 8e-3, 10), "metal.steel");
      sp.mark("spout", rel(tipL), aim(ld));
      const cs = Math.cos(-JC_TILT);
      const sn = Math.sin(-JC_TILT);
      const lx = tipL[0] - W / 2;
      const tipW = [piv[0] + lx * cs - tipL[1] * sn, tipL[1] * cs + lx * sn + JC_LIFT, tipL[2]];
      const look = v === "water" || plastic ? "liquid.water" : v === "diesel" ? "liquid.tea" : "liquid.juice";
      const vel = 0.7;
      const dW = [Math.cos(-0.6) * vel, Math.sin(-0.6) * vel, 0];
      const st = stream(c.b, { from: tipW, dir: dW, drop: tipW[1], r: 85e-4, look });
      const tEnd = (dW[1] + Math.sqrt(dW[1] * dW[1] + 2 * 9.8 * tipW[1])) / 9.8;
      st.add(lathe([[0, 0], [0.07, 0], [0.06, 2e-3], [0, 3e-3]], 18, 0), look, { p: [tipW[0] + dW[0] * tEnd + 0.02, 5e-4, 0], s: [1, 1, 0.75] });
    }
  },
  // ================================================================ trafficLight
  trafficLight: {
    desc: "Traffic signal. Variants: pole (3 m pole with a 3-aspect head: red / amber / green lenses under visors on a black backplate with white border, plus a pedestrian push-button box), gantry (6 m pole with a 4 m overhead arm carrying a hanging head and a pole repeater), pedestrian (2.6 m pole with red standing / green walking figure windows and a PUSH button box) and rail (level-crossing post with a crossbuck, twin red flashing lamps and a striped 4 m barrier arm). State phase red / amber / green / off lights the lamps (pedestrian: amber shows the red figure; rail: red lowers the barrier and lights the lamps, amber lights them with the arm half way, green / off raise it). Anchors lamp (head centre, +Z), button (push button), top, arm (rail barrier tip)",
    category: "buildings",
    tags: ["traffic light", "signal", "stoplight", "crossing", "pedestrian", "railway crossing", "level crossing", "barrier", "city", "street", "road", "intersection"],
    variants: ["pole", "gantry", "pedestrian", "rail"],
    slots: { pole: "metal.brushed", housing: "paint.dark", accent: "paint.accent" },
    anchors: ["lamp", "top"],
    budget: "large",
    states: {
      phase: {
        desc: "signal phase",
        default: "red",
        values: ["red", "amber", "green", "off"],
        apply: (o, v, api) => {
          const p = String(v);
          const rail = api.variant === "rail";
          const ped = api.variant === "pedestrian";
          const on = {
            red: p === "red" || (rail || ped) && p === "amber",
            amber: !rail && !ped && p === "amber",
            green: !rail && p === "green"
          };
          for (const k of ["red", "amber", "green"]) {
            vis(api, `${k}On`, on[k]);
            vis(api, `${k}Off`, !on[k]);
          }
          if (rail) turn(api, "arm", "z", p === "red" ? 0 : p === "amber" ? 0.7 : PI / 2 - 0.02);
        }
      }
    },
    gallery: { gantry: { variant: "gantry", state: { phase: "green" } }, pedestrian: { variant: "pedestrian", state: { phase: "green" } }, rail: { variant: "rail" }, railOpen: { variant: "rail", state: { phase: "off" } }, amber: { state: { phase: "amber" } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const poleL = c.m("pole");
      const housing = c.m("housing");
      const L = { redOn: b.part("redOn"), redOff: b.part("redOff"), amberOn: b.part("amberOn"), amberOff: b.part("amberOff"), greenOn: b.part("greenOn"), greenOff: b.part("greenOff") };
      const lens = (col, at, r, visor = true) => {
        const [x, y, z] = at;
        b.add(toZ(cyl(r * 1.12, 0.012, 20)), "lacquer.black", { p: [x, y, z] });
        L[`${col}Off`].add(sphere(r, 18, 8).scale(1, 1, 0.3), col === "red" ? "lacquer.red" : col === "amber" ? "ceramic.terracotta" : "foliage.dark", { p: [x, y, z + 0.012] });
        L[`${col}On`].add(sphere(r, 18, 8).scale(1, 1, 0.32), col === "red" ? "glow.bad" : col === "amber" ? "glow.hot" : "glow.ok", { p: [x, y, z + 0.012] });
        if (visor) {
          const pts = [];
          for (let i = 0; i <= 10; i++) {
            const a = -0.3 + i / 10 * (PI + 0.6);
            pts.push([Math.cos(a) * r * 1.32, Math.sin(a) * r * 1.32]);
          }
          for (let i = 0; i <= 10; i++) {
            const a = PI + 0.3 - i / 10 * (PI + 0.6);
            pts.push([Math.cos(a) * r * 1.2, Math.sin(a) * r * 1.2]);
          }
          b.add(extrude(polyShape(pts), r * 1.5, { bevel: 2e-3 }), housing, { p: [x, y, z + r * 0.75] });
        }
      };
      const head3 = (x, y, z0, s = 1) => {
        const r = 0.1 * s;
        const hh = 0.9 * s;
        b.add(rbox(0.54 * s, hh + 0.2 * s, 0.014, 0.03 * s), "paint.white", { p: [x, y, z0 + 7e-3] });
        b.add(rbox(0.5 * s, hh + 0.16 * s, 0.016, 0.028 * s), "lacquer.black", { p: [x, y, z0 + 0.018] });
        b.add(rbox(0.3 * s, hh, 0.22, 0.03), housing, { p: [x, y, z0 + 0.026 + 0.11] });
        const zf2 = z0 + 0.026 + 0.22;
        lens("red", [x, y + 0.3 * s, zf2], r);
        lens("amber", [x, y, zf2], r);
        lens("green", [x, y - 0.3 * s, zf2], r);
        return zf2;
      };
      const pushBox = (y, z0, label) => {
        b.add(rbox(0.11, 0.17, 0.08, 0.015), c.m("accent"), { p: [0, y, z0 + 0.04] });
        b.add(toZ(cyl(0.028, 8e-3, 18)), "plastic.dark", { p: [0, y - 0.02, z0 + 0.08] });
        b.add(toZ(cyl(0.02, 0.01, 18)), "paint.white", { p: [0, y - 0.02, z0 + 0.086] });
        if (label) labelPlate(b.at({ p: [0, y + 0.05, z0 + 0.0808] }), { w: 0.08, h: 0.035, text: "PUSH", plate: false, bg: "#1e1f24", fg: "#f3efe6", name: "label" });
        b.mark("button", [0, y - 0.02, z0 + 0.096]);
      };
      if (v === "gantry") {
        b.add(lathe([[0, 0], [0.2, 0], [0.2, 0.03], [0.12, 0.05], [0.11, 0.3], [0.085, 6], [0, 6.02]], 20, 40), poleL);
        b.add(rod([0, 5.7, 0], [4.2, 5.7, 0], 0.075, 0.05, 14), poleL);
        b.add(rod([0, 4.9, 0], [1.6, 5.68, 0], 0.035, 0.03, 10), poleL);
        b.add(sphere(0.055, 12, 8), poleL, { p: [4.2, 5.7, 0] });
        for (const dx of [-0.08, 0.08]) b.add(rod([3.6 + dx, 5.7, 0], [3.6 + dx, 5.5, 0.06], 0.012, 0.012, 6), poleL);
        const zf2 = head3(3.6, 5, -0.06);
        head3(0, 2.6, 0.08, 0.75);
        for (const y of [2.35, 2.85]) b.add(rbox(0.06, 0.06, 0.12, 0.01), poleL, { p: [0, y, 0.06] });
        pushBox(1.1, 0.085, false);
        b.mark("lamp", [3.6, 5, zf2 + 0.04]);
        b.mark("top", [0, 6.02, 0]);
        return;
      }
      if (v === "rail") {
        b.add(rbox(1, 0.08, 0.55, 0.01), "stone.light", { p: [0.25, 0.04, 0] });
        b.add(lathe([[0, 0.08], [0.06, 0.08], [0.05, 0.12], [0.05, 3.2], [0, 3.22]], 16, 40), "paint.white");
        for (const y of [0.3, 0.9, 1.5]) b.add(ring(0.0505, 0.052, y, y + 0.3, 16), "lacquer.black");
        for (const [s, dz] of [[1, 0], [-1, 0.016]]) {
          b.add(rbox(1.22, 0.22, 0.012, 0.01), "paint.primary", { p: [0, 2.85, 0.06 + dz], r: [0, 0, s * 0.6] });
          b.add(rbox(1.17, 0.17, 0.012, 8e-3), "paint.white", { p: [0, 2.85, 0.066 + dz], r: [0, 0, s * 0.6] });
        }
        b.add(rbox(0.05, 0.05, 0.08, 0.01), "metal.dark", { p: [0, 2.85, 0.02] });
        b.add(rbox(0.86, 0.08, 0.05, 0.01), "lacquer.black", { p: [0, 2.15, 0.04] });
        for (const x of [-0.32, 0.32]) {
          b.add(toZ(cyl(0.2, 0.012, 32)), "lacquer.black", { p: [x, 2.15, 0.065] });
          b.add(toZ(torus(0.19, 8e-3, 6, 32)), "paint.white", { p: [x, 2.15, 0.077] });
          b.add(toZ(cyl(0.1, 0.012, 20)), "lacquer.black", { p: [x, 2.15, 0.077] });
          L.redOff.add(sphere(0.09, 18, 8).scale(1, 1, 0.3), "lacquer.red", { p: [x, 2.15, 0.089] });
          L.redOn.add(sphere(0.09, 18, 8).scale(1, 1, 0.32), "glow.bad", { p: [x, 2.15, 0.089] });
          const pts = [];
          for (let i = 0; i <= 10; i++) pts.push([Math.cos(-0.3 + i / 10 * (PI + 0.6)) * 0.12, Math.sin(-0.3 + i / 10 * (PI + 0.6)) * 0.12]);
          for (let i = 0; i <= 10; i++) pts.push([Math.cos(PI + 0.3 - i / 10 * (PI + 0.6)) * 0.11, Math.sin(PI + 0.3 - i / 10 * (PI + 0.6)) * 0.11]);
          b.add(extrude(polyShape(pts), 0.14, { bevel: 2e-3 }), "lacquer.black", { p: [x, 2.15, 0.15] });
        }
        b.add(rbox(0.3, 1, 0.3, 0.03), c.m("accent"), { p: [0.45, 0.58, 0] });
        b.add(rbox(0.32, 0.04, 0.32, 0.01), "metal.dark", { p: [0.45, 1.1, 0] });
        b.add(toZ(cyl(0.08, 0.04, 20)), "metal.dark", { p: [0.45, 0.92, 0.15] });
        const arm = b.part("arm", { p: [0.45, 0.92, 0.21] });
        arm.add(rbox(0.36, 0.14, 0.05, 0.01), "metal.dark", { p: [-0.02, 0, 0] });
        stripes(arm, 4, 0.09, 0.05, 12, 0, ["paint.white", "paint.primary"], { p: [2.15, 0, 0] });
        for (const x of [1.2, 2.4, 3.6]) arm.add(sphere(0.03, 10, 8), "lacquer.red", { p: [x, 0.05, 0] });
        arm.mark("arm", [4.15, 0, 0]);
        b.mark("lamp", [0, 2.15, 0.12]);
        b.mark("top", [0, 3.22, 0]);
        return;
      }
      if (v === "pedestrian") {
        b.add(lathe([[0, 0], [0.13, 0], [0.13, 0.025], [0.07, 0.045], [0.06, 0.2], [0.05, 2.6], [0, 2.62]], 16, 40), poleL);
        for (const y of [1.98, 2.42]) b.add(rbox(0.06, 0.06, 0.12, 0.01), poleL, { p: [0, y, 0.06] });
        b.add(rbox(0.34, 0.66, 0.2, 0.03), housing, { p: [0, 2.2, 0.16] });
        for (const [y, col, walk] of [[2.36, "red", false], [2.04, "green", true]]) {
          b.add(rbox(0.27, 0.27, 0.012, 0.01), "lacquer.black", { p: [0, y, 0.264] });
          b.add(rbox(0.3, 0.012, 0.1, 4e-3), housing, { p: [0, y + 0.14, 0.31] });
          for (const sx of [-1, 1]) b.add(rbox(0.012, 0.28, 0.1, 4e-3), housing, { p: [sx * 0.145, y, 0.31] });
          figure(L[`${col}Off`].at({ p: [0, y, 0.272] }), 0.2, walk, col === "red" ? "lacquer.red" : "foliage.dark");
          figure(L[`${col}On`].at({ p: [0, y, 0.2725] }), 0.2, walk, col === "red" ? "glow.bad" : "glow.ok");
        }
        pushBox(1.1, 0.045, true);
        b.mark("lamp", [0, 2.2, 0.28]);
        b.mark("top", [0, 2.62, 0]);
        return;
      }
      b.add(lathe([[0, 0], [0.15, 0], [0.15, 0.03], [0.075, 0.05], [0.065, 0.25], [0.05, 3], [0, 3.02]], 16, 40), poleL);
      for (const y of [2.2, 2.8]) b.add(rbox(0.06, 0.06, 0.1, 0.01), poleL, { p: [0, y, 0.05] });
      const zf = head3(0, 2.5, 0.06);
      pushBox(1.1, 0.045, true);
      b.mark("lamp", [0, 2.5, zf + 0.04]);
      b.mark("top", [0, 3.02, 0]);
    }
  },
  // ================================================================ roadSign
  roadSign: {
    desc: 'Road sign on a 2.4 m galvanised post with clamps, face +Z: layered retroreflective face over an aluminium back. Variants stop (red octagon), yield (inverted red-bordered triangle), warning (red-bordered triangle with "!"), speed (round speed limit, number from params.text), direction (blue panel with an arrow and destination text), street (two crossed green name blades, readable on both sides), parking (blue P), crossing (pedestrian crossing: blue square, white triangle, walking figure) and construction (orange diamond ROAD WORK). Anchors face (sign centre, +Z), base',
    category: "buildings",
    tags: ["road sign", "traffic sign", "stop sign", "yield", "speed limit", "street sign", "parking", "crosswalk", "road works", "warning", "city", "street", "delivery"],
    variants: ["stop", "yield", "warning", "speed", "direction", "street", "parking", "crossing", "construction"],
    slots: { post: "metal.brushed" },
    anchors: ["face", "base"],
    params: { text: 'sign text: speed number (default "50"), destination ("City Centre"), street name ("Main St"), warning symbol ("!") or construction text ("ROAD\\nWORK")' },
    gallery: {
      yield: { variant: "yield" },
      speed: { variant: "speed", params: { text: "30" } },
      direction: { variant: "direction" },
      street: { variant: "street" },
      parking: { variant: "parking" },
      crossing: { variant: "crossing" },
      construction: { variant: "construction" },
      warning: { variant: "warning" }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const postL = c.m("post");
      const red = "paint.primary";
      const white = "paint.white";
      const blue = "ceramic.glaze";
      const txt = (d) => String(c.param("text", d));
      const lab = (f2, w, h, text, bg, fg, z = 33e-4, name = "label") => labelPlate(f2.at({ p: [0, 0, z] }), { w, h, text, plate: false, bg, fg, name });
      const top = 2.4;
      const ext = {
        stop: [0.375, 0.375],
        yield: [0.26, 0.52],
        warning: [0.52, 0.26],
        speed: [0.3, 0.3],
        direction: [0.16, 0.16],
        street: [0.09, 0.09],
        parking: [0.3, 0.3],
        crossing: [0.3, 0.3],
        construction: [0.42, 0.42]
      };
      const [up, dn] = ext[v] ?? ext.stop;
      const PZ = -0.05;
      const yc = v === "street" ? 2.32 : top - up;
      const postTop = v === "street" ? 2 : yc + up - 0.04;
      b.add(lathe([[0, 0], [0.19, 0], [0.19, 0.035], [0.17, 0.05], [0, 0.05]], 20, 40), "stone.light", { p: [0, 0, PZ] });
      b.add(cyl(0.085, 0.012, 6), "metal.dark", { p: [0, 0.05, PZ] });
      for (let k = 0; k < 4; k++) {
        const a = k / 4 * TAU + PI / 4;
        b.add(cyl(9e-3, 0.014, 6), "metal.steel", { p: [Math.cos(a) * 0.062, 0.056, PZ + Math.sin(a) * 0.062] });
      }
      b.add(lathe([[0, 0.06], [0.042, 0.06], [0.042, 0.16], [0.032, 0.17], [0, 0.17]], 14, 40), "metal.dark", { p: [0, 0, PZ] });
      b.add(cyl(0.03, postTop, 12), postL, { p: [0, 0, PZ] });
      b.add(lathe([[0, 0], [0.034, 0], [0.034, 0.012], [0.022, 0.026], [0, 0.03]], 12, 40), "metal.dark", { p: [0, postTop, PZ] });
      const f = b.at({ p: [0, yc, 0] });
      b.mark("face", [0, yc, 4e-3]);
      b.mark("base", [0, 0, 0]);
      if (v === "street") {
        const bladeW = 0.9;
        const bladeH = 0.18;
        const outer = [[-bladeW / 2, -bladeH / 2], [bladeW / 2, -bladeH / 2], [bladeW / 2, bladeH / 2], [-bladeW / 2, bladeH / 2]];
        const inner2 = [[-bladeW / 2 + 0.015, -bladeH / 2 + 0.015], [bladeW / 2 - 0.015, -bladeH / 2 + 0.015], [bladeW / 2 - 0.015, bladeH / 2 - 0.015], [-bladeW / 2 + 0.015, bladeH / 2 - 0.015]];
        const names = [txt("Main St"), "Oak Ave"];
        [[2.32, 0], [2.11, PI / 2]].forEach(([y, ry], i) => {
          const g2 = b.at({ p: [0, y, PZ], r: [0, ry, 0] });
          signBack(g2, outer, 0.02, 8e-3, true);
          for (const side of [0, PI]) {
            const s = g2.at({ r: [0, side, 0] }).at({ p: [0, 0, 4e-3] });
            signFace(s, outer, inner2, white, "paint.secondary", 0.02);
            lab(s, 0.8, 0.13, names[i], "paint.secondary", "#ffffff", 33e-4, `label${i ? 3 : ""}${side ? 2 : ""}`);
          }
        });
        b.add(rbox(0.07, 0.05, 0.07, 0.01), "metal.dark", { p: [0, 2.02, PZ] });
        b.add(rbox(0.05, 0.035, 0.05, 8e-3), "metal.dark", { p: [0, 2.215, PZ] });
        b.add(rbox(0.04, 0.02, 0.04, 6e-3), "metal.dark", { p: [0, 2.42, PZ] });
        b.add(sphere(0.022, 12, 8), "metal.dark", { p: [0, 2.445, PZ] });
        return;
      }
      let o;
      let inner;
      let border = white;
      let face = red;
      let rad = 0.01;
      let fx = 0;
      if (v === "stop") {
        o = regPoly(8, 0.375 / Math.cos(PI / 8), PI / 8);
        inner = scalePts(o, 0.9);
      } else if (v === "yield" || v === "warning") {
        o = regPoly(3, 0.52, v === "yield" ? -PI / 2 : PI / 2);
        inner = scalePts(o, 0.62);
        border = red;
        face = white;
        rad = 0.03;
      } else if (v === "speed") {
        o = regPoly(40, 0.3, 0);
        inner = scalePts(o, 0.78);
        border = red;
        face = white;
        rad = 0;
      } else if (v === "direction") {
        fx = 0.43;
        o = [[-0.45, -0.16], [0.36, -0.16], [0.47, 0], [0.36, 0.16], [-0.45, 0.16]];
        inner = [[-0.435, -0.145], [0.355, -0.145], [0.45, 0], [0.355, 0.145], [-0.435, 0.145]];
        face = blue;
        rad = 0.02;
      } else if (v === "parking" || v === "crossing") {
        o = [[-0.3, -0.3], [0.3, -0.3], [0.3, 0.3], [-0.3, 0.3]];
        inner = [[-0.28, -0.28], [0.28, -0.28], [0.28, 0.28], [-0.28, 0.28]];
        face = blue;
        rad = 0.04;
      } else {
        o = regPoly(4, 0.42, PI / 2);
        inner = scalePts(o, 0.9);
        border = "ink";
        face = "food.orange";
        rad = 0.03;
      }
      const g = f.at({ p: [fx, 0, 0] });
      signBack(g, o, rad, 6e-3, false);
      signFace(g, o, inner, border, face, rad);
      const hy = Math.min(up, dn) * (v === "direction" ? 0.5 : 0.55);
      for (const y of [hy, -hy]) {
        const w = chordW(o, y) - 0.08;
        g.add(cbox(w, 0.035, 0.012), "metal.brushed", { p: [chordMid(o, y), y, -0.0125] });
        b.add(rbox(0.07, 0.04, 0.014, 4e-3), "metal.dark", { p: [0, yc + y, -0.0255] });
        b.add(torus(0.034, 5e-3, 5, 12, PI).rotateX(PI / 2).rotateY(PI), "metal.steel", { p: [0, yc + y, PZ] });
        for (const sx of [-1, 1]) {
          b.add(toZ(cyl(8e-3, 0.012, 6)), "metal.steel", { p: [sx * 0.034, yc + y, -0.04] });
          b.add(sphere(0.011, 8, 4).scale(1, 1, 0.45), "metal.steel", { p: [sx * 0.034, yc + y, 26e-4] });
        }
      }
      if (v === "stop") lab(f, 0.6, 0.24, "STOP", red, "#ffffff");
      else if (v === "warning") {
        const t = c.param("text", null);
        if (t !== null) labelPlate(f.at({ p: [0, -0.01, 33e-4] }), { w: 0.22, h: 0.18, text: String(t), plate: false, bg: white, fg: "#1e1f24", name: "label" });
        else {
          f.add(extrude(polyShape([[-0.02, -0.035], [0.02, -0.035], [0.03, 0.13], [-0.03, 0.13]]), 15e-4, { bevel: 0 }), "ink", { p: [0, -0.01, 28e-4] });
          f.add(toZ(cyl(0.025, 15e-4, 16)), "ink", { p: [0, -0.085, 2e-3] });
        }
      } else if (v === "speed") lab(f, 0.38, 0.27, txt("50"), white, "#1e1f24");
      else if (v === "direction") {
        g.add(extrude(polyShape([[0.2, -0.032], [0.3, -0.032], [0.3, -0.085], [0.4, 0], [0.3, 0.085], [0.3, 0.032], [0.2, 0.032]]), 15e-4, { bevel: 0 }), white, { p: [0, 0, 28e-4] });
        lab(g.at({ p: [-0.13, 0, 0] }), 0.6, 0.22, txt("City Centre"), blue, "#ffffff", 33e-4);
      } else if (v === "parking") lab(f, 0.36, 0.44, txt("P"), blue, "#ffffff");
      else if (v === "crossing") {
        f.add(extrude(roundShape(regPoly(3, 0.27, PI / 2), 0.02), 15e-4, { bevel: 0 }), white, { p: [0, -0.03, 28e-4] });
        figure(f.at({ p: [0, -0.01, 42e-4] }), 0.2, true, "ink", 2e-3);
        for (let k = 0; k < 4; k++) f.add(cbox(0.03, 0.012, 15e-4), "ink", { p: [-0.075 + k * 0.05, -0.135, 42e-4] });
      } else if (v === "construction") lab(f, 0.5, 0.36, txt("ROAD\nWORK"), "food.orange", "#1e1f24");
    }
  },
  // ================================================================ trafficCone
  trafficCone: {
    desc: "Traffic cone, 70 cm orange PVC with two white reflective bands on a square black rubber base; low, wide footprint so it knocks over and settles believably. Variants sport45 and sport30 (training cones with a top hole), disc (flat 19 cm agility disc cone) and delineator (1 m post with bands and a carry ring on a round rubber base). Anchors top (tip), base",
    category: "sports",
    tags: ["traffic cone", "cone", "pylon", "road works", "construction", "driving course", "drone course", "training", "agility", "delineator", "sports drill"],
    variants: ["road", "sport45", "sport30", "disc", "delineator"],
    slots: { body: "food.orange", band: "paint.white", base: "rubber.black" },
    anchors: ["top", "base"],
    gallery: { sport45: { variant: "sport45" }, sport30: { variant: "sport30" }, disc: { variant: "disc" }, delineator: { variant: "delineator" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const band = c.m("band");
      const base = c.m("base");
      const seg = (y0, y1, r0, r1, look, tip = false) => {
        const pts = tip ? [[0, y0], [r0, y0], [r1 * 1.1, y1 - 0.012], [r1 * 0.75, y1], [0, y1]] : [[0, y0], [r0, y0], [r1, y1], [0, y1]];
        b.add(lathe(pts, 28, 40), look);
      };
      if (v === "road") {
        const body = c.m("body");
        b.add(rbox(0.38, 0.034, 0.38, 0.012), base, { p: [0, 0.017, 0] });
        b.add(lathe([[0.14, 0.03], [0.185, 0.03], [0.17, 0.055], [0.145, 0.06], [0.14, 0.03]], 28, 40), base);
        const r = (y) => lerp(0.15, 0.028, (y - 0.03) / 0.67);
        const cuts = [0.03, 0.3, 0.42, 0.48, 0.56, 0.7];
        for (let i = 0; i < 5; i++) {
          const y0 = cuts[i];
          const y1 = cuts[i + 1];
          const isBand = i === 1 || i === 3;
          const k = isBand ? 15e-4 : 0;
          seg(y0, y1, r(y0) + k, r(y1) + k, isBand ? band : body, i === 4);
        }
        b.mark("top", [0, 0.7, 0]);
      } else if (v === "sport45" || v === "sport30") {
        const s = v === "sport45" ? 1 : 0.667;
        const body = c.m("body", v === "sport30" ? "plastic.accent" : "food.orange");
        b.add(lathe([[0, 0], [0.12 * s, 0], [0.12 * s, 0.01 * s], [0.08 * s, 0.022 * s], [0.07 * s, 0.03 * s], [0.02 * s, 0.44 * s], [0.016 * s, 0.45 * s], [0, 0.45 * s]], 28, 40), body);
        b.add(cyl(0.011 * s, 2e-3, 12), "rubber.black", { p: [0, 0.4495 * s, 0] });
        b.mark("top", [0, 0.45 * s, 0]);
      } else if (v === "disc") {
        const body = c.m("body", "plastic.accent");
        b.add(lathe([[0.03, 0], [0.095, 0], [0.095, 6e-3], [0.07, 0.028], [0.042, 0.046], [0.033, 0.05], [0.03, 0.045], [0.03, 0]], 32, 40), body);
        b.mark("top", [0, 0.05, 0]);
      } else {
        const body = c.m("body");
        b.add(lathe([[0, 0], [0.18, 0], [0.18, 0.02], [0.12, 0.05], [0.05, 0.065], [0, 0.065]], 28, 40), base);
        const r = (y) => lerp(0.04, 0.034, (y - 0.05) / 0.95);
        b.add(lathe([[0, 0.05], [0.04, 0.05], [0.034, 1], [0, 1]], 24, 40), body);
        for (const [y0, y1] of [[0.62, 0.7], [0.78, 0.86]]) b.add(lathe([[r(y0) - 1e-3, y0], [r(y0) + 15e-4, y0], [r(y1) + 15e-4, y1], [r(y1) - 1e-3, y1], [r(y0) - 1e-3, y0]], 24, 40), band);
        b.add(torus(0.032, 8e-3, 6, 18), body, { p: [0, 1.025, 0] });
        b.mark("top", [0, 1.06, 0]);
      }
      b.mark("base", [0, 0, 0]);
    }
  },
  // ================================================================ roadBarrier
  roadBarrier: {
    desc: "Road barrier. Variants: aframe (1.2 m red / white diagonally striped barricade boards on folding A-frame legs, with a warning lamp), jersey (2 m concrete jersey barrier with lifting loops and forklift slots), water (2 m red plastic water-filled barrier with fill cap and interlocking end lugs), boom (parking / rail boom gate: yellow housing and a 3 m red / white striped arm on a pivot) and fence (2.2 m galvanised crowd-control barrier on flat feet). State open 0..1 raises the boom arm (part arm). Anchors top, base, arm (boom arm tip)",
    category: "buildings",
    tags: ["barrier", "barricade", "road block", "jersey barrier", "boom gate", "parking gate", "crowd control", "fence", "construction site", "racing", "events", "road works"],
    variants: ["aframe", "jersey", "water", "boom", "fence"],
    slots: { stripe: "paint.primary", light: "paint.white", frame: "metal.steel", concrete: "stone.light", plastic: "plastic.primary", housing: "paint.accent" },
    anchors: ["top", "base"],
    states: { open: { desc: "boom arm raised 0 (closed) .. 1 (open)", default: 0, range: [0, 1], apply: (o, v, api) => turn(api, "arm", "z", clamp(num(v), 0, 1) * (PI / 2)) } },
    gallery: { jersey: { variant: "jersey" }, water: { variant: "water" }, boom: { variant: "boom" }, boomOpen: { variant: "boom", state: { open: 1 } }, fence: { variant: "fence" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const stripe = c.m("stripe");
      const light = c.m("light");
      const frame = c.m("frame");
      b.mark("base", [0, 0, 0]);
      if (v === "aframe") {
        const ang = Math.atan2(0.22, 1);
        const len = Math.hypot(0.22, 1);
        for (const x of [-0.56, 0.56]) {
          for (const s of [1, -1]) {
            b.add(rbox(0.06, len, 0.035, 8e-3), light, { p: [x, 0.5, s * 0.11], r: [-s * ang, 0, 0] });
            b.add(rbox(0.11, 0.035, 0.13, 0.01), "rubber.black", { p: [x, 0.0175, s * 0.215] });
          }
          b.add(rbox(0.08, 0.07, 0.08, 0.012), "metal.dark", { p: [x, 0.99, 0] });
          b.add(toX(cyl(8e-3, 0.1, 8)), "metal.steel", { p: [x - 0.05, 0.99, 0] });
          b.add(sweep([[x, 0.3, -0.155], [x, 0.27, 0], [x, 0.3, 0.155]], 4e-3, { seg: 10, radial: 5 }), "metal.steel");
          b.add(cyl(0.02, 0.04, 10), "metal.dark", { p: [x, 1.025, 0] });
          b.add(cyl(0.055, 0.012, 16), "plastic.dark", { p: [x, 1.06, 0] });
          b.add(lathe([[0, 0], [0.05, 0], [0.05, 0.03], [0.04, 0.06], [0, 0.07]], 16, 40), "food.orange", { p: [x, 1.072, 0] });
        }
        for (const s of [1, -1]) {
          for (const y of [0.82, 0.48]) {
            const zl = 0.22 * (1 - y) * s;
            stripes(b, 1.24, 0.2, 0.02, 8, 1, [stripe, light], { p: [0, y, zl + s * 0.03], r: [-s * ang, 0, 0] });
          }
        }
        b.mark("top", [0, 1.02, 0]);
        return;
      }
      if (v === "jersey" || v === "water") {
        const water = v === "water";
        const pts = water ? [[-0.25, 0], [0.25, 0], [0.25, 0.12], [0.13, 0.3], [0.1, 0.76], [0.06, 0.8], [-0.06, 0.8], [-0.1, 0.76], [-0.13, 0.3], [-0.25, 0.12]] : [[-0.3, 0], [0.3, 0], [0.3, 0.075], [0.13, 0.33], [0.075, 0.81], [-0.075, 0.81], [-0.13, 0.33], [-0.3, 0.075]];
        const look = water ? c.m("plastic") : c.m("concrete");
        const L2 = 2;
        b.add(extrude(roundShape(pts, water ? 0.04 : 0.012), water ? L2 - 0.1 : L2, { bevel: water ? 0.02 : 6e-3, deg: 35 }).rotateY(-PI / 2), look);
        if (water) {
          b.add(cyl(0.07, 0.03, 20), "plastic.white", { p: [0.55, 0.79, 0] });
          b.add(cyl(0.05, 0.02, 20), "plastic.white", { p: [-0.55, 0.79, 0] });
          for (const sx of [-1, 1]) {
            b.add(lathe([[0, 0.05], [0.06, 0.05], [0.06, 0.7], [0.05, 0.72], [0, 0.72]], 18, 40), look, { p: [sx * 0.97, 0, sx * 0.04] });
            for (const y of sx > 0 ? [0.15, 0.55] : [0.35]) b.add(toX(cyl(0.02, 0.12, 10)), "metal.steel", { p: [sx * 0.97 - 0.06, y, sx * 0.04] });
          }
          for (const x of [-0.45, 0.45]) b.add(box(0.26, 0.07, 0.548), "plastic.dark", { p: [x, 0.05, 0] });
          b.add(toX(cyl(0.035, 0.02, 14)), "plastic.white", { p: [-0.95 - 0.02, 0.08, -0.12] });
          b.add(toX(cbox(0.05, 0.012, 0.012)), "plastic.white", { p: [-0.975, 0.08, -0.12] });
          for (const sz of [-1, 1]) labelPlate(b.at({ p: [0, 0.48, sz * 0.1405], r: [-sz * 0.065, sz < 0 ? PI : 0, 0] }), { w: 1.2, h: 0.2, text: "KEEP CLEAR", plate: false, bg: "#ffffff", fg: "#c8202a", name: sz > 0 ? "label" : "label2" });
          b.mark("top", [0, 0.8, 0]);
        } else {
          for (const x of [-0.5, 0.5]) b.add(rbox(0.26, 0.06, 0.62, 8e-3), "paint.dark", { p: [x, 0.03, 0] });
          for (const x of [-0.65, 0.65]) b.add(torus(0.04, 9e-3, 6, 16), "metal.iron", { p: [x, 0.81, 0] });
          for (const sz of [-1, 1]) for (const x of [-0.7, 0.7]) b.add(rbox(0.08, 0.04, 0.012, 4e-3), "paint.accent", { p: [x, 0.6, sz * 0.106], r: [-sz * 0.115, 0, 0] });
          for (const sx of [-1, 1]) {
            for (const y of sx > 0 ? [0.2, 0.6] : [0.4]) b.add(torus(0.045, 0.01, 6, 14, PI).rotateZ(-sx * PI / 2), "metal.iron", { p: [sx * 1, y, 0] });
          }
          b.add(rod([1.045, 0.12, 0], [1.045, 0.72, 0], 0.012, 0.012, 8), "metal.iron");
          b.add(cyl(0.025, 0.012, 10), "metal.iron", { p: [1.045, 0.72, 0] });
          b.mark("top", [0, 0.81, 0]);
        }
        return;
      }
      if (v === "boom") {
        const hs = c.m("housing");
        b.add(rbox(0.5, 0.03, 0.5, 0.01), "metal.dark", { p: [0, 0.015, 0] });
        b.add(rbox(0.34, 1, 0.34, 0.03), hs, { p: [0, 0.53, 0] });
        b.add(rbox(0.38, 0.04, 0.38, 0.012), "metal.dark", { p: [0, 1.04, 0] });
        for (const [w, h, x, y] of [[0.26, 0.012, 0, 0.83], [0.26, 0.012, 0, 0.13], [0.012, 0.7, -0.13, 0.48], [0.012, 0.7, 0.13, 0.48]]) b.add(box(w, h, 6e-3), "metal.dark", { p: [x, y, 0.17] });
        b.add(toZ(cyl(0.012, 8e-3, 10)), "metal.chrome", { p: [0.1, 0.48, 0.17] });
        for (const sx of [-1, 1]) for (let k = 0; k < 5; k++) b.add(cbox(8e-3, 0.012, 0.2), "metal.dark", { p: [sx * 0.171, 0.25 + k * 0.035, 0], r: [-0.4 * sx, 0, 0] });
        b.add(cyl(0.035, 0.06, 14), "lacquer.red", { p: [-0.1, 1.06, -0.1] });
        labelPlate(b.at({ p: [0, 0.6, 0.1735] }), { w: 0.22, h: 0.12, text: "STOP", plate: false, bg: "lacquer.red", fg: "#ffffff" });
        b.add(toZ(cyl(0.09, 0.05, 20)), "metal.dark", { p: [0, 0.9, 0.17] });
        const arm = b.part("arm", { p: [0, 0.9, 0.24] });
        arm.add(rbox(0.2, 0.13, 0.06, 0.012), "metal.dark", { p: [0, 0, 0] });
        arm.add(toZ(cyl(0.04, 0.012, 16)), "metal.chrome", { p: [0, 0, 0.03] });
        stripes(arm, 3, 0.08, 0.05, 10, 0, [light, stripe], { p: [1.62, 0, 0] });
        arm.add(rbox(0.04, 0.09, 0.06, 0.012), "rubber.black", { p: [3.13, 0, 0] });
        for (const x of [1, 2, 2.95]) arm.add(sphere(0.022, 10, 8), "lacquer.red", { p: [x, 0.045, 0] });
        arm.mark("arm", [3.15, 0, 0]);
        const rx = 2.95;
        b.add(rbox(0.22, 0.02, 0.22, 6e-3), "metal.dark", { p: [rx, 0.01, 0.24] });
        b.add(rod([rx, 0.02, 0.24], [rx, 0.8, 0.24], 0.03, 0.03, 12), light);
        for (const y of [0.3, 0.55]) b.add(cyl(0.031, 0.08, 12), stripe, { p: [rx, y, 0.24] });
        b.add(rbox(0.06, 0.03, 0.12, 6e-3), "metal.dark", { p: [rx, 0.81, 0.24] });
        for (const sz of [-1, 1]) b.add(rbox(0.05, 0.08, 0.012, 4e-3), "metal.dark", { p: [rx, 0.86, 0.24 + sz * 0.045] });
        b.add(rbox(0.05, 0.012, 0.08, 4e-3), "rubber.black", { p: [rx, 0.832, 0.24] });
        b.mark("top", [0, 1.06, 0]);
        return;
      }
      const L = 2.2;
      const hx = L / 2 - 0.05;
      b.add(rod([-hx, 1.08, 0], [hx, 1.08, 0], 0.02, 0.02, 10), frame);
      b.add(rod([-hx, 0.2, 0], [hx, 0.2, 0], 0.02, 0.02, 10), frame);
      for (const sx of [-1, 1]) {
        b.add(rod([sx * hx, 0.1, 0], [sx * hx, 1.08, 0], 0.02, 0.02, 10), frame);
        b.add(sphere(0.02, 10, 6), frame, { p: [sx * hx, 1.08, 0] });
        b.add(sphere(0.02, 10, 6), frame, { p: [sx * hx, 0.1, 0] });
        b.add(rbox(0.06, 0.02, 0.6, 6e-3), "metal.dark", { p: [sx * 0.85, 0.012, 0] });
        for (const sz of [-1, 1]) b.add(rbox(0.07, 0.012, 0.06, 4e-3), "rubber.black", { p: [sx * 0.85, 6e-3, sz * 0.28] });
        b.add(cyl(0.024, 0.06, 10), "metal.dark", { p: [sx * 0.85, 0.02, 0] });
        b.add(rod([sx * 0.85, 0.02, 0], [sx * 0.85, 0.2, 0], 0.016, 0.016, 8), frame);
      }
      for (let i = 1; i < 17; i++) {
        const x = -hx + 2 * hx * i / 17;
        b.add(rod([x, 0.19, 0], [x, 1.09, 0], 9e-3, 9e-3, 8), "metal.brushed");
      }
      for (const y of [0.95, 0.35]) {
        b.add(rod([hx, y, 0], [hx + 0.035, y, 0], 9e-3, 9e-3, 8), frame);
        b.add(torus(0.024, 8e-3, 6, 14).rotateX(PI / 2), frame, { p: [hx + 0.057, y, 0] });
        b.add(sweep([[-hx, y, 0], [-hx - 0.05, y + 0.01, 0], [-hx - 0.075, y + 0.045, 0], [-hx - 0.07, y + 0.08, 0]], 9e-3, { seg: 10, radial: 8 }), frame);
      }
      b.mark("top", [0, 1.1, 0]);
    }
  },
  // ================================================================ busStop
  busStop: {
    desc: "Bus / tram stop, 3 m wide x 2.5 m shelter on a paved strip with a kerb: steel frame, glass back and side panels, dark roof with a coloured name fascia, slatted 3-seat bench, a lit timetable / advert panel and a stop pole with a round BUS sign and a route plate (params.text). Variants shelter, pole (stop pole with timetable case only) and tram (raised tram platform edge with tactile strip, safety line, shelter and a TRAM sign). Anchors seat0..2 (shelter / tram), sign (route sign face), waitSpot (kerb spot where passengers wait, +Z = towards the road)",
    category: "buildings",
    tags: ["bus stop", "tram stop", "shelter", "bench", "timetable", "stop sign", "public transport", "taxi", "city", "street", "passenger", "commuter", "cable car"],
    variants: ["shelter", "pole", "tram"],
    slots: { frame: "metal.brushed", roof: "paint.dark", accent: "paint.secondary", bench: "wood.mid", paving: "stone.light" },
    anchors: ["sign", "waitSpot"],
    budget: "large",
    params: { text: 'route plate text (default "42\\nCentral Station")', name: 'stop name on the shelter fascia (default "Market Square")' },
    gallery: { pole: { variant: "pole" }, tram: { variant: "tram" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const frame = c.m("frame");
      const accent = c.m("accent");
      const paving = c.m("paving");
      const route = String(c.param("text", "42\nCentral Station"));
      const pole = (x, g, z, word) => {
        const p = b.at({ p: [x, g, z] });
        p.add(rbox(0.26, 0.014, 0.26, 4e-3), "metal.dark", { p: [0, 7e-3, 0] });
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.add(cyl(0.011, 0.012, 6), "metal.steel", { p: [sx * 0.095, 0.012, sz * 0.095] });
        p.add(lathe([[0, 0], [0.09, 0], [0.09, 0.02], [0.045, 0.04], [0.04, 2.9], [0, 2.92]], 14, 40), frame, { p: [0, 0.014, 0] });
        const s = p.at({ p: [0, 2.62, 0.045] });
        const o = regPoly(32, 0.22, 0);
        signPlate(s, o, scalePts(o, 0.84), accent, "paint.accent", 0);
        labelPlate(s.at({ p: [0, 0, 33e-4] }), { w: 0.24, h: 0.16, text: word, plate: false, bg: "paint.accent", fg: "#1f5f5a", name: "label" });
        p.add(rbox(0.06, 0.06, 0.05, 0.01), "metal.dark", { p: [0, 2.62, 0.02] });
        const rp = p.at({ p: [0, 2.22, 0.045] });
        const ro = [[-0.22, -0.16], [0.22, -0.16], [0.22, 0.16], [-0.22, 0.16]];
        signPlate(rp, ro, scalePts(ro, 0.94), "paint.white", accent, 0.02);
        labelPlate(rp.at({ p: [0, 0, 35e-4] }), { w: 0.4, h: 0.28, text: route, plate: false, bg: c.slot("accent"), fg: "#ffffff", name: "label2" });
        p.add(rbox(0.06, 0.06, 0.05, 0.01), "metal.dark", { p: [0, 2.22, 0.02] });
        p.add(rbox(0.32, 0.44, 0.05, 0.01), "metal.dark", { p: [0, 1.5, 0.065] });
        p.add(rbox(0.34, 0.02, 0.08, 6e-3), "metal.dark", { p: [0, 1.73, 0.075] });
        p.add(rbox(0.04, 0.06, 0.05, 8e-3), "metal.dark", { p: [0, 1.36, 0.03] });
        p.add(rbox(0.04, 0.06, 0.05, 8e-3), "metal.dark", { p: [0, 1.64, 0.03] });
        labelPlate(p.at({ p: [0, 1.5, 0.0905] }), { w: 0.28, h: 0.4, text: "TIMETABLE\n06:12  06:32\n06:52  07:12", plate: false, bg: "#ffffff", fg: "#111216", name: "label3" });
        b.mark("sign", [x, g + 2.62, z + 0.05]);
      };
      const shelter = (g, zb, tram) => {
        const s = b.at({ p: [0, g, zb] });
        const H = 2.4;
        for (const x of [-1.45, 1.45]) for (const z of [0, 1.05]) s.add(rbox(0.07, H, 0.07, 0.01), frame, { p: [x, H / 2, z] });
        s.add(rbox(0.05, H - 0.1, 0.05, 0.01), frame, { p: [0, H / 2, 0] });
        if (tram) {
          const arc = [];
          const n = 10;
          for (let i = 0; i <= n; i++) {
            const t = i / n;
            arc.push([-0.25 + t * 2, H + 0.02 + Math.sin(t * PI) * 0.16 + t * 0.1]);
          }
          const shell = [...arc, ...arc.slice().reverse().map(([zz, yy]) => [zz, yy + 0.06])];
          s.add(extrude(polyShape(shell), 3.4, { bevel: 0.01 }).rotateY(-PI / 2), c.m("roof"));
          for (const x of [-1.45, 1.45]) s.add(sweep(arc.map(([zz, yy]) => [x, yy - 0.04, zz]), 0.035, { seg: 20, radial: 8 }), frame);
          s.add(rod([-1.7, H + 0.13, 1.75], [1.7, H + 0.13, 1.75], 0.03, 0.03, 10), accent);
          for (const x of [-0.4, 0.4]) s.add(rod([x, H + 0.15, 1], [x, H - 0.1, 1], 0.01, 0.01, 6), frame);
          s.add(rbox(1, 0.24, 0.08, 0.012), "metal.dark", { p: [0, H - 0.2, 1] });
          s.add(box(0.92, 0.17, 4e-3), "glow.screen", { p: [0, H - 0.2, 1.041] });
          for (let k = 0; k < 3; k++) s.add(box(0.7 - k * 0.15, 0.022, 3e-3), "glow.warm", { p: [-0.08 + k * 0.075, H - 0.15 - k * 0.05, 1.044] });
        } else {
          s.add(rbox(3.2, 0.08, 1.7, 0.02), c.m("roof"), { p: [0, H + 0.04, 0.6] });
          for (const z of [-0.25, 1.45]) s.add(cbox(3.24, 0.03, 0.04), frame, { p: [0, H + 0.09, z] });
          for (const x of [-1.6, 1.6]) s.add(cbox(0.04, 0.03, 1.74), frame, { p: [x, H + 0.09, 0.6] });
          s.add(sweep([[-1.6, H + 0.03, -0.29], [1.6, H + 0.03, -0.29]], (t) => [0.05, 0.04], { seg: 2, radial: 8, section: (a) => [Math.cos(a), Math.min(0.2, Math.sin(a))] }), frame);
          s.add(rod([1.5, H + 0.02, -0.3], [1.5, 0.05, -0.3], 0.03, 0.03, 8), frame);
        }
        s.add(rbox(3.22, 0.2, 0.04, 0.01), accent, { p: [0, H - 0.02, 1.47] });
        labelPlate(s.at({ p: [0, H - 0.02, 1.4908] }), { w: 1.5, h: 0.15, text: String(c.param("name", "Market Square")), plate: false, bg: c.slot("accent"), fg: "#ffffff", name: "label4" });
        for (const y of [0.15, 2.1]) s.add(rbox(2.9, 0.05, 0.05, 0.01), frame, { p: [0, y, 0] });
        for (const x of [-0.725, 0.725]) s.add(rbox(1.38, 1.9, 0.012, 4e-3), "glass.clear", { p: [x, 1.125, 0] });
        for (const y of [0.15, 2.1]) s.add(rbox(0.05, 0.05, 1, 0.01), frame, { p: [-1.45, y, 0.525] });
        s.add(rbox(0.012, 1.9, 0.98, 4e-3), "glass.clear", { p: [-1.45, 1.125, 0.525] });
        s.add(rbox(0.12, 1.9, 1, 0.02), frame, { p: [1.45, 1.1, 0.525] });
        labelPlate(s.at({ p: [1.5108, 1.12, 0.525], r: [0, PI / 2, 0] }), { w: 0.86, h: 1.7, text: tram ? "CITY\nTRAM\nPASS" : "CITY\nBUS\nPASS", plate: false, bg: "#ffd38a", fg: "#2e3038", name: "label5" });
        labelPlate(s.at({ p: [1.3892, 1.12, 0.525], r: [0, -PI / 2, 0] }), { w: 0.86, h: 1.7, text: `${route.split("\n")[0]}
06:12
06:32
06:52`, plate: false, bg: "#fbfaf6", fg: "#1e1f24", name: "label6" });
        s.add(rbox(2.9, 0.05, 0.04, 0.01), frame, { p: [0, 0.42, 0.03] });
        for (const x of [-1, 0, 1]) {
          s.add(rbox(0.05, 0.04, 0.42, 8e-3), frame, { p: [x, 0.42, 0.24] });
          s.add(rbox(0.05, 0.36, 0.04, 8e-3), frame, { p: [x, 0.6, 0.05] });
        }
        for (const z of [0.12, 0.245, 0.37]) s.add(rbox(2.1, 0.045, 0.11, 0.012), c.m("bench"), { p: [0, 0.462, z] });
        for (const y of [0.62, 0.74]) s.add(rbox(2.1, 0.09, 0.04, 0.012), c.m("bench"), { p: [0, y, 0.085] });
        for (const x of [-0.35, 0.35]) s.add(sweep([[x, 0.48, 0.1], [x, 0.6, 0.14], [x, 0.6, 0.3], [x, 0.48, 0.36]], 0.014, { seg: 12, radial: 8 }), frame);
        for (let i = 0; i < 3; i++) s.mark(`seat${i}`, [(i - 1) * 0.7, 0.485, 0.24]);
      };
      if (v === "pole") {
        b.add(rbox(0.7, 0.06, 0.7, 0.01), paving, { p: [0, 0.03, 0] });
        b.add(rbox(0.7, 0.07, 0.14, 0.01), "stone.dark", { p: [0, 0.035, 0.42] });
        pole(0, 0.06, 0, "BUS");
        b.mark("waitSpot", [0.2, 0.06, 0.25]);
        return;
      }
      if (v === "tram") {
        const G = 0.3;
        b.add(rbox(6, G, 2.6, 0.02), paving, { p: [0, G / 2, 0] });
        b.add(rbox(6.02, G - 0.04, 0.12, 0.01), "stone.dark", { p: [0, (G - 0.04) / 2, 1.25] });
        b.add(extrude(roundShape([[0, 0], [0.34, 0], [0.34, 0.07], [0, 0.07]], [0, 0.03, 0.03, 0], 3), 6.02, { bevel: 0 }).rotateY(PI / 2), "stone.light", { p: [0, G - 0.06, 1] });
        for (let i = 1; i < 10; i++) b.add(box(8e-3, 0.072, 0.342), "stone.dark", { p: [-3 + i * 0.6, G - 0.025, 1.17] });
        b.add(rbox(6, 0.012, 0.5, 4e-3), "paint.accent", { p: [0, G + 4e-3, 0.75] });
        for (let i = 0; i < 40; i++) b.add(cyl(0.012, 6e-3, 6), "paint.accent", { p: [-2.9 + i * 0.149, G + 9e-3, 0.65 + i % 2 * 0.2] });
        b.add(rbox(6, 6e-3, 0.08, 2e-3), "paint.white", { p: [0, G + 2e-3, 0.42] });
        shelter(G, -1.05, true);
        pole(2.4, G, 0.2, "TRAM");
        b.mark("waitSpot", [0, G, 0.55]);
        return;
      }
      b.add(rbox(4.05, 0.06, 2.27, 0.01), paving, { p: [0.325, 0.03, 0.215] });
      b.add(rbox(4.05, 0.07, 0.16, 0.01), "stone.dark", { p: [0.325, 0.035, 1.27] });
      shelter(0.06, -0.62, false);
      pole(2.05, 0.06, 0.95, "BUS");
      b.mark("waitSpot", [0.4, 0.06, 1.05]);
    }
  }
};
function applyStick(o, api, key, v) {
  const st = o.userData.states ?? {};
  const x = clamp(key === "x" ? num(v) : num(st.x ?? 0), -1, 1);
  const y = clamp(key === "y" ? num(v) : num(st.y ?? 0), -1, 1);
  if (api.variant === "throttle") {
    turn(api, "leverL", "x", -clamp(y + x, -1, 1) * 0.55);
    turn(api, "leverR", "x", -clamp(y - x, -1, 1) * 0.55);
    return;
  }
  const max = api.variant === "arcade" ? 0.3 : 0.38;
  turn(api, "stick", "x", -y * max);
  turn(api, "stick", "z", -x * max);
}
function figure(b, hgt, walk, look, t = 6e-3) {
  const s = hgt;
  b.add(ellipsoid(s * 0.08, s * 0.08, t * 0.6, 12, 6), look, { p: [0, s * 0.4, 0] });
  b.add(rbox(s * 0.16, s * 0.34, t, t * 0.4), look, { p: [0, s * 0.14, 0], r: [0, 0, walk ? -0.12 : 0] });
  const limb = (from, to, w) => {
    const g = rod([from[0], from[1], 0], [to[0], to[1], 0], w, w * 0.9, 6);
    g.scale(1, 1, t / (w * 2));
    b.add(g, look);
  };
  if (walk) {
    limb([0, 0], [s * 0.16, -s * 0.46], s * 0.045);
    limb([-0.01 * s, 0], [-s * 0.16, -s * 0.46], s * 0.045);
    limb([s * 0.05, s * 0.26], [s * 0.2, s * 0.02], s * 0.035);
    limb([-s * 0.05, s * 0.26], [-s * 0.18, s * 0.06], s * 0.035);
  } else {
    limb([s * 0.04, 0], [s * 0.05, -s * 0.46], s * 0.045);
    limb([-s * 0.04, 0], [-s * 0.05, -s * 0.46], s * 0.045);
    limb([s * 0.09, s * 0.28], [s * 0.12, -s * 0.02], s * 0.035);
    limb([-s * 0.09, s * 0.28], [-s * 0.12, -s * 0.02], s * 0.035);
  }
}
function regPoly(n, r, rot) {
  return Array.from({ length: n }, (_, i) => [Math.cos(rot + i / n * TAU) * r, Math.sin(rot + i / n * TAU) * r]);
}
function scalePts(p, k) {
  const cx = p.reduce((s, q) => s + q[0], 0) / p.length;
  const cy = p.reduce((s, q) => s + q[1], 0) / p.length;
  return p.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k]);
}
function signPlate(b, outer, inner, border, face, radius = 0.01) {
  signBack(b, outer, radius, 3e-3, false);
  signFace(b, outer, inner, border, face, radius);
}
function signBack(b, outer, radius, T, centred) {
  b.add(extrude(roundShape(outer, radius), T, { bevel: 0 }), "metal.brushed", { p: [0, 0, centred ? 0 : -T / 2] });
}
function signFace(b, outer, inner, border, face, radius = 0.01) {
  b.add(extrude(roundShape(scalePts(outer, 0.996), radius), 15e-4, { bevel: 0 }), border, { p: [0, 0, 8e-4] });
  if (inner) b.add(extrude(roundShape(inner, radius * 0.6), 15e-4, { bevel: 0 }), face, { p: [0, 0, 19e-4] });
}
function chordSpan(poly, y) {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    if ((p[1] - y) * (q[1] - y) > 0 || p[1] === q[1]) continue;
    const x = p[0] + (q[0] - p[0]) * (y - p[1]) / (q[1] - p[1]);
    lo = Math.min(lo, x);
    hi = Math.max(hi, x);
  }
  return lo <= hi ? [lo, hi] : [0, 0];
}
const chordW = (poly, y) => chordSpan(poly, y)[1] - chordSpan(poly, y)[0];
const chordMid = (poly, y) => (chordSpan(poly, y)[1] + chordSpan(poly, y)[0]) / 2;
export {
  lib42
};
