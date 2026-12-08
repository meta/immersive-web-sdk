/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Quaternion, Shape, Vector3 } from "@iwsdk/core";
import { aim, gripRot } from "../builder.js";
import { lathe, rbox, rod } from "../core.js";
import { cbox, cyl, deform, ellipsoid, extrude, grain, roundShape, smoothPath, sphere, surface, sweep, torus } from "../geo.js";
import { tint } from "../look.js";
import { cloth } from "../parts/cloth.js";
import { labelPlate } from "../parts/controls.js";
const PI = Math.PI;
const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const hash = (i) => {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
function bx(b, w, h, d, look, p, r = 5e-3, rot) {
  b.add(rbox(w, h, d, Math.min(r, Math.min(w, h, d) / 2 - 1e-4)), look, { p, r: rot });
}
function faceZ(g) {
  g.rotateX(PI / 2);
  return g;
}
function ring(R, r, seg = 32, radial = 6) {
  return torus(R, r, radial, seg).rotateX(PI / 2);
}
function wall(ri, ro, y0, y1, seg = 32) {
  return lathe([[ri, y1], [ri, y0], [ro, y0], [ro, y1], [ri, y1]], seg, 30);
}
function setVis(obj, name, vis) {
  obj.traverse((o) => {
    if (o.name === name) o.visible = vis;
  });
}
function eachNamed(obj, name, fn) {
  obj.traverse((o) => {
    if (o.name === name) fn(o);
  });
}
function arc3(c, u, v, R, a0, a1, n = 10) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = lerp(a0, a1, i / n);
    const ca = Math.cos(a) * R;
    const sa = Math.sin(a) * R;
    out.push([c[0] + u[0] * ca + v[0] * sa, c[1] + u[1] * ca + v[1] * sa, c[2] + u[2] * ca + v[2] * sa]);
  }
  return out;
}
function pipe(b, pts, r, look, seg = 0, radial = 8) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
  b.add(sweep(pts, r, { seg: seg || Math.max(4, Math.min(64, Math.round(L / 0.012))), radial }), look);
}
function bellGeo(r0, r1, L, k = 4, seg = 28, n = 14) {
  const t0 = Math.max(8e-4, r0 * 0.12);
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    out.push([r0 + (r1 - r0) * Math.pow(t, k), L * t]);
  }
  out.push([r1 + t0 * 1.6, L + t0 * 0.6], [r1 + t0 * 0.4, L + t0 * 2]);
  for (let i = n; i >= 0; i--) {
    const t = i / n;
    out.push([r0 - t0 + (r1 - r0) * Math.pow(t, k), L * t + (i === n ? t0 : 0)]);
  }
  out.push(out[0]);
  return lathe(out, seg, 35);
}
function alongDir(g, p, dir) {
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(...dir).normalize());
  g.applyQuaternion(q);
  g.translate(p[0], p[1], p[2]);
  return g;
}
function ripple(b, name, p, rot, R) {
  const rp = b.part(name, { p, r: rot });
  rp.add(ring(R * 0.42, 28e-4, 32, 4), "glow.interact", { p: [0, 12e-4, 0] });
  rp.add(ring(R * 0.78, 28e-4, 40, 4), "glow.interact", { p: [0, 12e-4, 0] });
  rp.add(cyl(R * 0.12, 26e-4, 16), "glow.interact");
}
function vibe(b, r, at) {
  const v = b.part("vibe", { p: at, s: [1, 0.02, 1] });
  v.add(lathe([[0, -0.5], [r * 0.5, -0.42], [r, -0.2], [r, 0.2], [r * 0.5, 0.42], [0, 0.5]], 8, 0), "glow.interact");
}
const _qa = new Quaternion();
const _va = new Vector3();
const _vb = new Vector3();
function placeString(obj, ends, i) {
  const v = obj.getObjectByName("vibe");
  if (!v) return;
  if (i < 0 || i >= ends.length) {
    v.visible = false;
    return;
  }
  const [a, b] = ends[i];
  _va.set(...a);
  _vb.set(...b);
  const d = _vb.clone().sub(_va);
  const len = d.length();
  v.visible = true;
  v.position.copy(_va).add(_vb).multiplyScalar(0.5);
  v.quaternion.copy(_qa.setFromUnitVectors(new Vector3(0, 1, 0), d.normalize()));
  v.scale.set(1, len * 0.96, 1);
}
function rAt(prof, y) {
  for (let i = 1; i < prof.length; i++) {
    const [r0, y0] = prof[i - 1];
    const [r1, y1] = prof[i];
    if (y >= y0 && y <= y1 && y1 > y0) return lerp(r0, r1, (y - y0) / (y1 - y0));
  }
  return prof[prof.length - 1][0];
}
function valveState(i) {
  return {
    desc: `valve ${i} pressed (piston button down / horn lever pressed)`,
    default: false,
    apply: (obj, v, api) => {
      var _a;
      const p = obj.getObjectByName(`valve${i}`);
      if (!p) return;
      if (api.variant === "frenchHorn") p.rotation.x = v ? 0.3 : 0;
      else p.position.y = ((_a = p.userData).y0 ?? (_a.y0 = p.position.y)) - (v ? 0.012 : 0);
    }
  };
}
function polyShape4(w0, y0, w1, y1) {
  const s = new Shape();
  s.moveTo(-w0, y0);
  s.lineTo(w0, y0);
  s.lineTo(w1, y1);
  s.lineTo(-w1, y1);
  s.closePath();
  return s;
}
const STRUM = {
  ukulele: { depth: 0.06, neckStart: 0.236, scale: 0.346, bridgeY: 0.06, courses: 4, double: false, nutW: 0.035, brW: 0.042, heelW: 0.042, head: 0.12, frets: 12 },
  banjo: { depth: 0.06, neckStart: 0.25, scale: 0.66, bridgeY: 0.08, courses: 5, double: false, nutW: 0.032, brW: 0.05, heelW: 0.042, head: 0.16, frets: 17 },
  mandolin: { depth: 0.065, neckStart: 0.32, scale: 0.35, bridgeY: 0.09, courses: 4, double: true, nutW: 0.03, brW: 0.04, heelW: 0.038, head: 0.15, frets: 12 },
  lute: { depth: 0.16, neckStart: 0.47, scale: 0.6, bridgeY: 0.08, courses: 6, double: true, nutW: 0.05, brW: 0.085, heelW: 0.065, head: 0.17, frets: 8 }
};
function strumLayout(v) {
  const s = STRUM[v] ?? STRUM.ukulele;
  const fz = v === "lute" ? 0.012 : v === "banjo" ? 0.03 : s.depth / 2;
  const lift = v === "banjo" ? 8e-3 : 0;
  const nutY = s.bridgeY + s.scale;
  const brTop = fz + (v === "banjo" ? 0.014 : 0.0105);
  const ends = [];
  for (let i = 0; i < s.courses; i++) {
    const t = s.courses > 1 ? i / (s.courses - 1) - 0.5 : 0;
    let ny = nutY;
    let nx = t * s.nutW * 0.86;
    if (v === "banjo" && i === 0) {
      ny = nutY - s.scale * (1 - Math.pow(2, -5 / 12));
      nx = -s.heelW / 2;
    }
    ends.push([[t * s.brW, s.bridgeY, brTop], [nx, ny, fz + 85e-4 + lift]]);
  }
  return { ends, fz, lift };
}
function accCfg(v) {
  if (v === "concertina") {
    const R = 0.08;
    const cy = R * Math.sin(PI / 3) + 4e-3;
    return {
      xt: -0.04,
      w0: 0.03,
      dw: 0.16,
      folds: 7,
      perimSeg: 24,
      flip: false,
      R,
      cy,
      perim: (u, inset) => {
        const a = u * TAU;
        const seg = Math.floor(u * 6) % 6;
        const f = u * 6 - Math.floor(u * 6);
        const a0 = seg / 6 * TAU;
        const a1 = (seg + 1) / 6 * TAU;
        const r = R * 0.9 - inset;
        void a;
        return [cy + lerp(Math.sin(a0), Math.sin(a1), f) * r, -lerp(Math.cos(a0), Math.cos(a1), f) * r];
      }
    };
  }
  const H = 0.45;
  const D = 0.2;
  return {
    xt: -0.06,
    w0: 0.05,
    dw: 0.2,
    folds: 9,
    perimSeg: 32,
    flip: false,
    R: 0,
    cy: H / 2,
    perim: (u, inset) => {
      const hy = H / 2 - 0.01 - inset;
      const hz = D / 2 - 0.01 - inset;
      const pts = [[hy, -hz + 0.02], [hy, hz - 0.02], [hy - 0.02, hz], [-hy + 0.02, hz], [-hy, hz - 0.02], [-hy, -hz + 0.02], [-hy + 0.02, -hz], [hy - 0.02, -hz]];
      const n = pts.length;
      const f = u * n;
      const i = Math.floor(f) % n;
      const t = f - Math.floor(f);
      const p0 = pts[i];
      const p1 = pts[(i + 1) % n];
      return [H / 2 + lerp(p0[0], p1[0], t), lerp(p0[1], p1[1], t)];
    }
  };
}
function harpLayout(v) {
  const lever = v === "lever";
  const k = lever ? 0.5 : 1;
  const N = lever ? 34 : 47;
  const A = [0.24, 0.2, 0];
  const Bt = [-0.34, 1.38, 0];
  const d = [Bt[0] - A[0], Bt[1] - A[1]];
  const dl = Math.hypot(d[0], d[1]);
  const n = [d[1] / dl, -d[0] / dl];
  const thick = (t) => lerp(0.11, 0.04, t);
  const sb = (t) => [A[0] + d[0] * t + n[0] * thick(t), A[1] + d[1] * t + n[1] * thick(t), 0];
  const neck = [[0.37, 1.66], [0.2, 1.64], [0.04, 1.56], [-0.12, 1.53], [-0.27, 1.5], [-0.37, 1.41]];
  const neckY = (x) => {
    for (let i = 1; i < neck.length; i++) if (x >= neck[i][0]) return lerp(neck[i][1], neck[i - 1][1], (x - neck[i][0]) / (neck[i - 1][0] - neck[i][0]));
    return neck[neck.length - 1][1];
  };
  const ends = [];
  const pluck = [];
  const colour = [];
  for (let i = 0; i < N; i++) {
    const t = lerp(0.04, 0.93, i / (N - 1));
    const p = sb(t);
    const top = neckY(p[0]) - 0.04;
    ends.push([[p[0] * k, (p[1] + 4e-3) * k, 0], [p[0] * k, top * k, 0]]);
    pluck.push([p[0] * k, lerp(p[1], top, 0.45) * k, 0]);
    colour.push(i % 7 === 0 ? 1 : i % 7 === 3 ? 2 : 0);
  }
  return { A, Bt, sb, neck, ends, pluck, colour };
}
const DJEMBE = [[0, 0], [0.14, 0], [0.143, 7e-3], [0.137, 0.016], [0.122, 0.034], [0.112, 0.07], [0.088, 0.19], [0.075, 0.27], [0.079, 0.32], [0.108, 0.39], [0.142, 0.46], [0.16, 0.52], [0.166, 0.575], [0, 0.575]];
const CONGA = [[0, 0], [0.105, 0], [0.112, 0.015], [0.138, 0.18], [0.151, 0.37], [0.146, 0.53], [0.131, 0.69], [0.128, 0.73], [0, 0.73]];
const lib46 = {
  // ============================================================ hand drums
  handDrum: {
    desc: "Hand drum. Djembe (0.6 m goblet, rope-tuned with a zig-zag rope net), pair of bongos (18 / 20 cm, joined by a centre block, chrome hoops), conga (0.75 m staved barrel, chrome hoop and lugs), frame drum (45 cm, stands on its rim, head facing +Z, crossbar grip behind) or cajon (30 x 48 x 30 cm box to sit on, striking tapa facing +Z). Heads are hit zones head0 / head1 (single-head drums: centre / edge zone; bongos: small / large drum; cajon: upper slap corner / bass centre) with +Z out of the skin; state struck lights glowing ripple rings on that zone. Anchors grip, seat (cajon top)",
    category: "music",
    tags: ["drum", "hand drum", "djembe", "bongo", "bongos", "conga", "frame drum", "cajon", "percussion", "drum circle", "rhythm game", "campfire", "african", "latin"],
    variants: ["djembe", "bongos", "conga", "frameDrum", "cajon"],
    slots: { shell: "wood.mid", head: "fabric.light", rope: "fabric.primary", hardware: "metal.chrome" },
    anchors: ["head0", "head1", "grip"],
    budget: "medium",
    states: {
      struck: {
        desc: "index of the struck zone (-1 none, 0 = head0, 1 = head1): glowing ripple rings on that head; flash for ~0.15 s on a hit",
        default: -1,
        range: [-1, 1],
        apply: (obj, v) => {
          const k = Math.round(Number(v));
          for (const i of [0, 1]) setVis(obj, `ripple${i}`, k === i);
        }
      }
    },
    gallery: {
      struck: { state: { struck: 0 } },
      bongos: { variant: "bongos" },
      conga: { variant: "conga" },
      frameDrum: { variant: "frameDrum" },
      cajon: { variant: "cajon" }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const hw = c.m("hardware");
      const headM = c.m("head");
      const up = aim([0, 1, 0]);
      if (v === "djembe") {
        const sh = lathe(DJEMBE, 32, 60);
        grain(sh, { axis: "y", scale: 22, strength: 0.14 });
        tint(sh, (_x, y) => y > 0.05 && y < 0.065 || y > 0.3 && y < 0.312 ? 0.55 : 1);
        b.add(sh, c.m("shell"));
        b.add(lathe([[0, 0.565], [0.16, 0.565], [0.171, 0.54], [0.1735, 0.556], [0.171, 0.59], [0.15, 0.6], [0, 0.6]], 36, 40), headM);
        const rope = c.m("rope");
        b.add(ring(0.173, 65e-4, 40, 6), rope, { p: [0, 0.548, 0] });
        b.add(ring(0.081, 6e-3, 28, 6), rope, { p: [0, 0.312, 0] });
        const N = 16;
        for (let i = 0; i < N * 2; i++) {
          const a0 = Math.floor(i / 2) / N * TAU;
          const a1 = a0 + (i % 2 ? 1 : -1) * 0.5 * TAU / N;
          const pts = [];
          for (let k = 0; k <= 6; k++) {
            const t = k / 6;
            const y = lerp(0.548, 0.312, t);
            const r = rAt(DJEMBE.slice(1, -1), y) + 35e-4;
            const a = lerp(a0, a1, t);
            pts.push([Math.cos(a) * r, y, Math.sin(a) * r]);
          }
          b.add(sweep(pts, 24e-4, { seg: 8, radial: 4 }), rope);
        }
        b.add(ring(rAt(DJEMBE.slice(1, -1), 0.44) + 4e-3, 45e-4, 40, 5), rope, { p: [0, 0.44, 0] });
        b.mark("head0", [0, 0.6, 0], up);
        b.mark("head1", [0, 0.599, 0.125], up);
        ripple(b, "ripple0", [0, 0.6, 0], [0, 0, 0], 0.14);
        ripple(b, "ripple1", [0, 0.599, 0.125], [0, 0, 0], 0.05);
        b.mark("grip", [0, 0.25, 0.082], gripRot([0, 1, 0], [0, 0, 1]));
      } else if (v === "conga") {
        const sh = lathe(CONGA, 32, 60);
        tint(sh, (x, _y, z) => Math.floor((Math.atan2(z, x) + PI) / TAU * 16 + 0.25) % 2 ? 0.86 : 1);
        b.add(sh, c.m("shell", "wood.light"));
        b.add(wall(0.124, 0.138, 0.705, 0.745, 36), hw);
        b.add(cyl(0.127, 6e-3, 32), headM, { p: [0, 0.734, 0] });
        b.add(wall(0.1505, 0.1535, 0.36, 0.382, 40), hw);
        b.add(ring(0.108, 8e-3, 32, 6), "rubber.black", { p: [0, 8e-3, 0] });
        for (let i = 0; i < 5; i++) {
          const a = i / 5 * TAU + PI / 2;
          const ca = Math.cos(a);
          const sa = Math.sin(a);
          const rl = rAt(CONGA.slice(1, -1), 0.55) + 6e-3;
          b.add(rod([ca * 0.137, 0.712, sa * 0.137], [ca * rl, 0.56, sa * rl], 35e-4, 35e-4, 6), hw);
          b.add(cbox(0.022, 0.05, 0.014, 4e-3), hw, { p: [ca * (rl - 2e-3), 0.545, sa * (rl - 2e-3)], r: [0, -a + PI / 2, 0] });
          b.add(sphere(65e-4, 8, 6), hw, { p: [ca * 0.139, 0.718, sa * 0.139] });
          b.add(cbox(0.018, 0.03, 8e-3, 3e-3), hw, { p: [ca * 0.154, 0.371, sa * 0.154], r: [0, -a + PI / 2, 0] });
        }
        b.mark("head0", [0, 0.741, 0], up);
        b.mark("head1", [0, 0.741, 0.095], up);
        ripple(b, "ripple0", [0, 0.741, 0], [0, 0, 0], 0.11);
        ripple(b, "ripple1", [0, 0.741, 0.095], [0, 0, 0], 0.04);
        b.mark("grip", [0, 0.45, 0.15], gripRot([0, 1, 0], [0, 0, 1]));
      } else if (v === "bongos") {
        const H = 0.17;
        const drums = [[-0.098, 0.09], [0.112, 0.1]];
        drums.forEach(([x, R], i) => {
          const sh = lathe([[0, 0], [R * 0.78, 0], [R * 0.8, 8e-3], [R * 0.97, H - 0.03], [R, H - 4e-3], [0, H - 4e-3]], 28, 50);
          grain(sh, { axis: "y", scale: 26, strength: 0.12, seed: 5 + i });
          b.add(sh, c.m("shell"), { p: [x, 0, 0] });
          b.add(lathe([[0, H - 6e-3], [R - 1e-3, H - 6e-3], [R + 25e-4, H - 0.014], [R + 4e-3, H - 0.012], [R + 2e-3, H - 2e-3], [R - 4e-3, H + 5e-4], [0, H + 5e-4]], 32, 40), headM, { p: [x, 0, 0] });
          b.add(wall(R + 2e-3, R + 55e-4, H - 0.016, H - 2e-3, 32), hw, { p: [x, 0, 0] });
          b.add(ring(R + 38e-4, 32e-4, 32, 6), hw, { p: [x, H - 2e-3, 0] });
          b.add(ring(R * 0.81, 4e-3, 28, 5), hw, { p: [x, 6e-3, 0] });
          for (let k = 0; k < 4; k++) {
            const a = k / 4 * TAU + PI / 4;
            const ca = Math.cos(a);
            const sa = Math.sin(a);
            const rs = R * 0.955;
            b.add(sweep([[x + ca * (R + 2e-3), H - 5e-4, sa * (R + 2e-3)], [x + ca * (R + 85e-4), H - 2e-3, sa * (R + 85e-4)], [x + ca * (R + 95e-4), H - 0.016, sa * (R + 95e-4)]], 22e-4, { seg: 8, radial: 6 }), hw);
            b.add(rod([x + ca * (R + 95e-4), H - 0.016, sa * (R + 95e-4)], [x + ca * (rs + 0.012), H - 0.07, sa * (rs + 0.012)], 22e-4, 22e-4, 6), hw);
            b.add(cyl(42e-4, 6e-3, 6), hw, { p: [x + ca * (rs + 0.0118), H - 0.072, sa * (rs + 0.0118)] });
            b.add(cbox(0.018, 0.026, 0.012, 4e-3), hw, { p: [x + ca * (rs + 6e-3), H - 0.09, sa * (rs + 6e-3)], r: [0, -a + PI / 2, 0] });
          }
          const hp = [x, H, 0];
          b.mark(`head${i}`, hp, up);
          ripple(b, `ripple${i}`, hp, [0, 0, 0], R * 0.95);
        });
        bx(b, 0.036, 0.075, 0.13, c.m("shell", "wood.dark"), [6e-3, 0.09, 0], 8e-3);
        for (const z of [-0.05, 0.05]) b.add(rod([-0.016, 0.09, z], [0.028, 0.09, z], 45e-4, 45e-4, 8), hw);
        b.mark("grip", [6e-3, 0.095, 0.028], gripRot([1, 0, 0], [0, 0, 1]));
      } else if (v === "frameDrum") {
        const R = 0.225;
        const fb = b.at({ p: [0, R, 0], r: [PI / 2, 0, 0] });
        const fr = wall(R - 9e-3, R, -0.03, 0.03, 48);
        grain(fr, { axis: "y", scale: 30, strength: 0.12 });
        fb.add(fr, c.m("shell", "wood.light"));
        fb.add(ring(R + 5e-4, 45e-4, 48, 5), headM, { p: [0, 0.027, 0] });
        const skin = cyl(R - 4e-3, 4e-3, 48);
        tint(skin, (x, _y, z) => lerp(1, 0.8, Math.pow(Math.min(1, Math.hypot(x, z) / R), 3)));
        fb.add(skin, headM, { p: [0, 0.025, 0] });
        for (let i = 0; i < 24; i++) {
          const a = i / 24 * TAU;
          fb.add(sphere(65e-4, 8, 4).rotateZ(PI / 2).scale(0.5, 1, 1), "metal.brass", { p: [Math.cos(a) * (R + 5e-4), 0.016, Math.sin(a) * (R + 5e-4)], r: [0, -a, 0] });
        }
        fb.add(cbox(2 * (R - 8e-3), 0.012, 0.028, 4e-3), c.m("shell", "wood.dark"), { p: [0, -0.018, 0] });
        const h0 = fb.point([0, 0.029, 0]);
        const h1 = fb.point([R * 0.72, 0.029, 0]);
        b.mark("head0", h0, aim([0, 0, 1]));
        b.mark("head1", h1, aim([0, 0, 1]));
        ripple(b, "ripple0", h0, [PI / 2, 0, 0], R * 0.8);
        ripple(b, "ripple1", h1, [PI / 2, 0, 0], 0.05);
        b.mark("grip", fb.point([0, -0.026, 0]), gripRot([1, 0, 0], [0, 0, -1]));
      } else {
        const W = 0.3;
        const H = 0.48;
        const D = 0.3;
        const y0 = 0.01;
        const body = rbox(W, H, D, 8e-3);
        grain(body, { axis: "y", scale: 16, strength: 0.12 });
        b.add(body, c.m("shell", "wood.light"), { p: [0, y0 + H / 2, 0] });
        bx(b, W - 6e-3, H - 6e-3, 6e-3, c.m("head", "wood.dark"), [0, y0 + H / 2, D / 2 + 1e-3], 2e-3);
        for (const [sx, sy] of [[-1, 1], [1, 1], [-1, -1], [1, -1], [0, 1], [0, -1]]) b.add(faceZ(cyl(4e-3, 2e-3, 8)), "metal.dark", { p: [sx * (W / 2 - 0.016), y0 + H / 2 + sy * (H / 2 - 0.016), D / 2 + 3e-3] });
        b.add(faceZ(cyl(0.055, 3e-3, 28)), "ink", { p: [0, y0 + H * 0.45, -D / 2 - 2e-3] });
        b.add(torus(0.057, 45e-4, 5, 28), c.m("shell", "wood.dark"), { p: [0, y0 + H * 0.45, -D / 2 - 1e-3] });
        for (const sx of [-1, 1]) {
          for (const sy of [0.06, 0.24, 0.42]) b.add(cyl(42e-4, 24e-4, 8).rotateZ(-sx * PI / 2), "metal.dark", { p: [sx * (W / 2 - 1e-3), y0 + sy, D / 2 - 0.012] });
          bx(b, 4e-3, H - 0.01, 0.012, c.m("head", "wood.dark"), [sx * (W / 2 - 15e-4), y0 + H / 2, D / 2 - 4e-3], 15e-4);
        }
        bx(b, W - 0.02, 6e-3, D - 0.02, c.m("shell", "wood.dark"), [0, y0 + H + 15e-4, 0], 2e-3);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(0.012, 0.012, 10), "rubber.black", { p: [sx * (W / 2 - 0.025), 0, sz * (D / 2 - 0.025)] });
        const zf = D / 2 + 45e-4;
        b.mark("head0", [0, y0 + H - 0.05, zf], aim([0, 0, 1]));
        b.mark("head1", [0, y0 + H * 0.55, zf], aim([0, 0, 1]));
        ripple(b, "ripple0", [0, y0 + H - 0.05, zf - 1e-3], [PI / 2, 0, 0], 0.06);
        ripple(b, "ripple1", [0, y0 + H * 0.55, zf - 1e-3], [PI / 2, 0, 0], 0.12);
        b.mark("seat", [0, y0 + H + 45e-4, 0]);
        b.mark("grip", [W / 2, y0 + H * 0.7, 0], gripRot([0, 0, 1], [1, 0, 0]));
      }
    }
  },
  // ============================================================ tambourine
  tambourine: {
    desc: "Tambourine lying flat, 25 cm: wooden (bent-wood frame with a tacked skin head) or plastic (moulded frame with a handle, headless by default) ring with 5 slots each holding a pair of chrome jingles (zils) on a pin; half-moon variant is a headless plastic crescent with 4 jingle windows and a grip in the middle. Parts zil0..N (jingle pairs, pivot on the pin). State shake 0..1 jitters the jingles, struck lights a glow ring on the head. Anchors grip, head (centre of the head / ring, +Z up)",
    category: "music",
    tags: ["tambourine", "jingle", "zils", "percussion", "rhythm game", "band", "shaker", "half moon", "music lesson"],
    variants: ["wooden", "plastic", "halfMoon"],
    slots: { frame: "wood.light", head: "fabric.light", zils: "metal.chrome" },
    anchors: ["grip", "head"],
    budget: "held",
    params: { head: "boolean: drum head on (default: wooden yes, plastic no; the half-moon never has one)" },
    states: {
      shake: {
        desc: "shake amount 0..1: jingles jitter on their pins (randomise per frame for a rattle)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          var _a;
          const s = Number(v);
          for (let k = 0; k < 6; k++) {
            const z = obj.getObjectByName(`zil${k}`);
            if (!z) continue;
            (_a = z.userData).r0 ?? (_a.r0 = z.rotation.toArray());
            const r0 = z.userData.r0;
            z.rotation.set(r0[0] + (hash(k * 3 + 1) - 0.5) * 0.5 * s, r0[1] + (hash(k * 3 + 2) - 0.5) * 0.6 * s, r0[2] + (hash(k * 3 + 3) - 0.5) * 0.5 * s);
          }
        }
      },
      struck: {
        desc: "head hit: shows a glow ring on the head for a beat",
        default: false,
        apply: (obj, v) => setVis(obj, "headGlow", !!v)
      }
    },
    gallery: { plastic: { variant: "plastic", state: { shake: 1 } }, halfMoon: { variant: "halfMoon" }, struck: { state: { struck: true } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const zilM = c.m("zils");
      const zilG = (r) => lathe([[0, 0], [r, 0], [r * 1.03, r * 0.06], [r * 0.45, r * 0.16], [r * 0.2, r * 0.21], [0, r * 0.21]], 12, 40);
      const zil = zilG(0.0145);
      if (v === "halfMoon") {
        const frM2 = c.m("frame", "plastic.primary");
        const Ro = 0.13;
        const Ri = 0.085;
        const T = 0.03;
        const pts = [];
        for (let i = 0; i <= 24; i++) {
          const a = i / 24 * PI;
          pts.push([Math.cos(a) * Ro, Math.sin(a) * Ro]);
        }
        for (let i = 1; i < 6; i++) {
          const a = PI + i / 6 * PI;
          pts.push([-(Ro + Ri) / 2 + Math.cos(a) * ((Ro - Ri) / 2), Math.sin(a) * ((Ro - Ri) / 2)]);
        }
        for (let i = 24; i >= 0; i--) {
          const a = i / 24 * PI;
          pts.push([Math.cos(a) * Ri, Math.sin(a) * Ri]);
        }
        for (let i = 1; i < 6; i++) {
          const a = PI + i / 6 * PI;
          pts.push([(Ro + Ri) / 2 + Math.cos(a) * ((Ro - Ri) / 2), Math.sin(a) * ((Ro - Ri) / 2)]);
        }
        const sh = new Shape();
        pts.forEach(([x, y], i) => i ? sh.lineTo(x, y) : sh.moveTo(x, y));
        sh.closePath();
        const Rm2 = (Ro + Ri) / 2;
        const wins = [0.32, 0.86, PI - 0.86, PI - 0.32];
        for (const a of wins) {
          const rd = [Math.cos(a), Math.sin(a)];
          const td = [-rd[1], rd[0]];
          const hole = new Shape();
          [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([u, w], i) => {
            const x = rd[0] * Rm2 + rd[0] * u * 0.0125 + td[0] * w * 0.017;
            const y = rd[1] * Rm2 + rd[1] * u * 0.0125 + td[1] * w * 0.017;
            if (i) hole.lineTo(x, y);
            else hole.moveTo(x, y);
          });
          hole.closePath();
          sh.holes.push(hole);
        }
        b.add(extrude(sh, T - 3e-3, { bevel: 15e-4, bevelSegs: 1, curveSegs: 4 }).rotateX(-PI / 2), frM2, { p: [0, T / 2, 0.05] });
        b.add(sweep(arc3([0, T / 2, 0.05], [1, 0, 0], [0, 0, -1], Rm2, PI / 2 - 0.26, PI / 2 + 0.26, 8), () => [0.0236, 0.0158], { seg: 10, radial: 12, up: [0, 1, 0] }), c.m("frame", "plastic.dark"));
        for (let i = -3; i <= 3; i++) {
          const a = PI / 2 + i * 0.07;
          b.add(torus(0.0162, 12e-4, 4, 16).scale(1.49, 1, 1), c.m("frame", "plastic.dark"), { p: [Math.cos(a) * Rm2, T / 2, 0.05 - Math.sin(a) * Rm2], r: [0, a, 0] });
        }
        const zs = zilG(0.0105);
        wins.forEach((a, k) => {
          const ca = Math.cos(a);
          const sa = Math.sin(a);
          const p = [ca * Rm2, T / 2, 0.05 - sa * Rm2];
          const zp = b.part(`zil${k}`, { p, r: [0, a, 0] });
          zp.add(rod([-0.0145, 0, 0], [0.0145, 0, 0], 12e-4, 12e-4, 5), zilM);
          zp.add(zs.clone().rotateZ(-PI / 2), zilM, { p: [-3e-3, 0, 0] });
          zp.add(zs.clone().rotateZ(PI / 2), zilM, { p: [3e-3, 0, 0] });
        });
        const hg2 = b.part("headGlow");
        hg2.add(sweep(arc3([0, T + 6e-4, 0.05], [1, 0, 0], [0, 0, -1], Rm2, 0.1, PI - 0.1, 20), () => [25e-4, 0.012], { seg: 24, radial: 6, up: [0, 1, 0] }), "glow.interact");
        b.mark("head", [0, T, 0.05 - Rm2], aim([0, 1, 0]));
        b.mark("grip", [0, T / 2, 0.05 - Rm2], gripRot([1, 0, 0], [0, 1, 0]));
        return;
      }
      const plastic = v === "plastic";
      const R = 0.125;
      const H = 0.05;
      const t = 7e-3;
      const frM = c.m("frame", plastic ? "plastic.primary" : void 0);
      const fr = wall(R - t, R, 0, H, 36);
      if (!plastic) grain(fr, { axis: "y", scale: 26, strength: 0.12 });
      b.add(fr, frM);
      const hasHead = c.param("head", !plastic);
      if (hasHead) {
        b.add(lathe([[0, 0.044], [R - 8e-3, 0.044], [R + 16e-4, 0.036], [R + 19e-4, 0.05], [R - 2e-3, 0.0535], [0, 0.0535]], 32, 40), c.m("head"));
        for (let i = 0; i < 12; i++) {
          const a = i / 12 * TAU + 0.1;
          b.add(sphere(3e-3, 5, 3), "metal.brass", { p: [Math.cos(a) * (R + 16e-4), 0.041, Math.sin(a) * (R + 16e-4)] });
        }
      } else {
        b.add(ring(R - t / 2, t / 2 + 8e-4, 48, 6), frM, { p: [0, H, 0] });
      }
      const Rm = R - t / 2;
      for (let k = 0; k < 5; k++) {
        const a = PI + (k + 1) / 6 * TAU;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const rotY = -a - PI / 2;
        b.add(cbox(0.036, 0.022, t + 6e-4, 4e-3), "ink", { p: [ca * Rm, H / 2, sa * Rm], r: [0, rotY, 0] });
        const zp = b.part(`zil${k}`, { p: [ca * Rm, H / 2, sa * Rm], r: [0, rotY, 0] });
        zp.add(rod([0, -H / 2 + 4e-3, 3e-3], [0, H / 2 - 4e-3, 3e-3], 12e-4, 12e-4, 5), zilM);
        zp.add(zil.clone(), zilM, { p: [0, -35e-4, 3e-3] });
        zp.add(zil.clone().rotateX(PI), zilM, { p: [0, 35e-4, 3e-3] });
      }
      if (plastic) {
        b.add(sweep([[-R + 4e-3, H / 2, 0], [-R - 0.05, H / 2, 0], [-R - 0.1, H / 2, 0]], () => [0.016, 0.012], { seg: 6, radial: 12, caps: [true, "round"], up: [0, 1, 0] }), frM);
        b.add(sweep([[-R - 0.03, H / 2, 0], [-R - 0.095, H / 2, 0]], () => [0.0175, 0.0135], { seg: 4, radial: 12, caps: "round", up: [0, 1, 0] }), "rubber.grip");
        b.mark("grip", [-R - 0.065, H / 2, 0], gripRot([1, 0, 0], [0, 1, 0]));
      } else b.mark("grip", [-R + t / 2, H / 2, 0], gripRot([0, 0, 1], [-1, 0, 0]));
      const hg = b.part("headGlow");
      if (hasHead) {
        hg.add(ring(R * 0.45, 3e-3, 32, 4), "glow.interact", { p: [0, 0.0535, 0] });
        hg.add(ring(R * 0.8, 3e-3, 40, 4), "glow.interact", { p: [0, 0.0535, 0] });
      } else hg.add(ring(Rm, t / 2 + 15e-4, 48, 5), "glow.interact", { p: [0, H + 8e-4, 0] });
      b.mark("head", [0, hasHead ? 0.0535 : H, 0], aim([0, 1, 0]));
    }
  },
  // ============================================================ shakers
  maracas: {
    desc: "Percussion shakers standing upright (business end up): pair of maracas (24 cm, painted gourd heads with a zig-zag band and dots, turned wooden handles; parts maracaL / maracaR), egg shaker (6 cm), cabasa (beaded steel-chain cylinder on a wooden handle) or rainstick (1 m bamboo tube lying along X with a painted spiral and woven end caps). State shake 0..1 tilts the shaker and shows glowing rattle rings round the bead chamber. Anchors grip / head (left maraca), grip2 / head2 (right maraca)",
    category: "music",
    tags: ["maracas", "maraca", "shaker", "egg shaker", "cabasa", "rainstick", "percussion", "rhythm game", "latin", "kids music"],
    variants: ["maracas", "egg", "cabasa", "rainstick"],
    slots: { head: "paint.primary", handle: "wood.light", pattern: "paint.accent" },
    anchors: ["grip", "head"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    budget: "held",
    heroScale: 1.3,
    states: {
      shake: {
        desc: "shake amount 0..1: tilts the shaker(s) and shows glowing rattle rings (bead cue); animate with the motion",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const s = Number(v);
          const tilt = [["maracaL", 0.16], ["maracaR", -0.12], ["shaker", 0.12]];
          for (const [n, k] of tilt) {
            const p = obj.getObjectByName(n);
            if (p) p.rotation.z = k * s;
          }
          eachNamed(obj, "rattle", (o) => {
            o.visible = s > 0.01;
            o.scale.setScalar(1 + 0.12 * s);
          });
        }
      }
    },
    gallery: { shaking: { state: { shake: 1 } }, egg: { variant: "egg" }, cabasa: { variant: "cabasa" }, rainstick: { variant: "rainstick" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const headM = c.m("head");
      const patM = c.m("pattern");
      const rattle = (p, R, y, n = 2, dy = 0.02) => {
        const r = p.part("rattle", { p: [0, y, 0] });
        for (let i = 0; i < n; i++) r.add(ring(R + 6e-4, 14e-4, 32, 4), "glow.interact", { p: [0, (i - (n - 1) / 2) * dy, 0] });
      };
      if (v === "maracas") {
        const head = [[0, 0.112], [0.012, 0.113], [0.03, 0.125], [0.042, 0.15], [0.046, 0.178], [0.041, 0.212], [0.026, 0.233], [0, 0.24]];
        const headS = smoothPath(head, 2);
        const one = (p) => {
          p.add(lathe([[0, 0], [0.011, 0], [0.0135, 5e-3], [0.0125, 0.012], [9e-3, 0.03], [95e-4, 0.1], [0.012, 0.118], [0, 0.124]], 12, 50), c.m("handle"));
          p.add(lathe(headS, 16, 80), headM);
          const zz = surface(40, 4, (u, w) => {
            const ang = u * TAU;
            const f = u * 10 % 1;
            const yc = 0.178 + 9e-3 * (Math.abs(f - 0.5) * 4 - 1);
            const j = Math.round(w * 4) % 4;
            const y = yc + (j === 0 || j === 3 ? 19e-4 : -19e-4);
            const r = rAt(headS, y) + (j < 2 ? 5e-4 : -15e-4);
            return [Math.cos(ang) * r, y, Math.sin(ang) * r];
          }, { closedU: true, closedV: true });
          p.add(zz, patM);
          p.add(ring(rAt(headS, 0.148) - 4e-4, 12e-4, 20, 3).scale(1, 1.4, 1), "paint.white", { p: [0, 0.148, 0] });
          for (let i = 0; i < 6; i++) {
            const a = i / 6 * TAU + 0.2;
            const r = rAt(headS, 0.212) - 8e-4;
            p.add(sphere(42e-4, 8, 4).scale(1, 1, 0.32), patM, { p: [Math.cos(a) * r, 0.212, Math.sin(a) * r], r: [0, -a + PI / 2, 0] });
          }
          rattle(p, 0.046, 0.178, 2, 0.026);
        };
        one(b.part("maracaL", { p: [-0.051, 0, 0] }));
        one(b.part("maracaR", { p: [0.051, 0, 0] }));
        b.mark("grip", [-0.051, 0.06, 0], gripRot([0, 1, 0], [0, 0, 1]));
        b.mark("head", [-0.051, 0.24, 0], aim([0, 1, 0]));
        b.mark("grip2", [0.051, 0.06, 0], gripRot([0, 1, 0], [0, 0, 1]));
        b.mark("head2", [0.051, 0.24, 0], aim([0, 1, 0]));
      } else if (v === "egg") {
        const p = b.part("shaker");
        const egg = [];
        for (let i = 0; i <= 18; i++) {
          const t = i / 18 * PI;
          const y = 0.058 * (1 - Math.cos(t)) / 2;
          egg.push([0.0222 * Math.sin(t) * (1 - 0.13 * (y / 0.058)) * (1 + 0.04 * Math.sin(t)), y]);
        }
        egg[0][0] = 0;
        egg[18][0] = 0;
        const eg = lathe(egg, 24, 0);
        tint(eg, (_x, y) => lerp(0.86, 1.04, y / 0.058));
        p.add(eg, c.m("head", "plastic.accent"));
        p.add(ring(rAt(egg, 0.026) - 2e-4, 5e-4, 32, 3), "ink", { p: [0, 0.026, 0] });
        rattle(p, 0.0222, 0.025, 1);
        b.mark("grip", [0, 0.029, 0], gripRot([0, 1, 0], [0, 0, 1]));
        b.mark("head", [0, 0.058, 0], aim([0, 1, 0]));
      } else if (v === "cabasa") {
        const p = b.part("shaker");
        p.add(lathe([[0, 0], [0.013, 0], [0.016, 8e-3], [0.014, 0.02], [0.011, 0.04], [0.0125, 0.12], [0.016, 0.13], [0, 0.132]], 12, 50), c.m("handle"));
        p.add(cyl(0.04, 0.072, 20), "metal.brushed", { p: [0, 0.132, 0] });
        p.add(lathe([[0, 0], [0.044, 0], [0.047, 3e-3], [0.044, 8e-3], [0, 8e-3]], 20, 40), c.m("handle", "wood.mid"), { p: [0, 0.128, 0] });
        p.add(lathe([[0, 0], [0.045, 0], [0.0475, 4e-3], [0.044, 9e-3], [0.03, 0.0135], [0, 0.0155]], 20, 40), c.m("handle", "wood.mid"), { p: [0, 0.2, 0] });
        const bead = sphere(47e-4, 6, 3);
        for (let i = 0; i < 4; i++) {
          for (let k = 0; k < 24; k++) {
            const a = (k + i % 2 * 0.5) / 24 * TAU;
            p.add(bead.clone(), "metal.chrome", { p: [Math.cos(a) * 0.0455, 0.145 + i * 0.0165, Math.sin(a) * 0.0455] });
          }
        }
        rattle(p, 0.05, 0.169, 2, 0.032);
        b.mark("grip", [0, 0.07, 0], gripRot([0, 1, 0], [0, 0, 1]));
        b.mark("head", [0, 0.208, 0], aim([0, 1, 0]));
      } else {
        const p = b.part("shaker", { p: [0, 0.034, 0] });
        const prof = [[0, -0.47], [0.0285, -0.47]];
        for (let k = 0; k < 5; k++) {
          const y0 = -0.47 + k * 0.19;
          const rr = (y) => lerp(0.0285, 0.0262, (y + 0.47) / 0.94);
          prof.push([rr(y0 + 0.012), y0 + 0.012], [rr(y0 + 0.178), y0 + 0.178]);
          if (k < 4) prof.push([rr(y0 + 0.19) + 18e-4, y0 + 0.186], [rr(y0 + 0.19) + 18e-4, y0 + 0.194]);
        }
        prof.push([0.0262, 0.47], [0, 0.47]);
        const tubeG = lathe(prof, 16, 30);
        tint(tubeG, (_x, y) => Math.abs((y + 0.47) % 0.19 - 0.095) > 0.088 ? 0.66 : 1);
        p.add(tubeG.rotateZ(-PI / 2), c.m("handle", "bamboo"));
        const hel = [];
        for (let i = 0; i <= 72; i++) {
          const t = i / 72;
          const a = t * 6 * TAU;
          const x = lerp(-0.4, 0.4, t);
          const r2 = lerp(0.0285, 0.0262, (x + 0.47) / 0.94) + 6e-4;
          hel.push([x, Math.cos(a) * r2, Math.sin(a) * r2]);
        }
        p.add(sweep(hel, 19e-4, { seg: 90, radial: 4 }), patM);
        for (let i = 0; i < 28; i++) {
          const x = lerp(-0.37, 0.37, i / 27);
          const a = -(i / 27) * 7 * TAU + 0.6;
          const r2 = lerp(0.0285, 0.0262, (x + 0.47) / 0.94);
          p.add(cyl(21e-4, 12e-4, 5), "metal.dark", { p: [x, Math.cos(a) * (r2 - 4e-4), Math.sin(a) * (r2 - 4e-4)], r: [a, 0, 0] });
        }
        for (const s of [-1, 1]) {
          p.add(lathe([[0, 0], [0.033, 0], [0.034, 0.03], [0.026, 0.05], [0, 0.056]], 18, 50).rotateZ(-s * PI / 2), headM, { p: [s * 0.45, 0, 0] });
          for (let k = 0; k < 2; k++) p.add(torus(0.0342, 22e-4, 4, 16).rotateY(PI / 2), patM, { p: [s * (0.457 + k * 0.012), 0, 0] });
        }
        const r = p.part("rattle");
        for (const x of [-0.25, 0, 0.25]) r.add(torus(0.0288, 15e-4, 4, 24).rotateY(PI / 2), "glow.interact", { p: [x, 0, 0] });
        b.mark("grip", [-0.33, 0.034, 0], gripRot([1, 0, 0], [0, 0, 1]));
        b.mark("head", [0.5, 0.034, 0], aim([1, 0, 0]));
      }
    }
  },
  // ============================================================ brass
  trumpet: {
    desc: "Brass instrument lying on its bell rim, front (+Z) = sound out. Trumpet (48 cm: three piston valves with pearl buttons, bell, leadpipe, main tuning slide, silver mouthpiece at -Z), trombone (1.1 m lying flat: bell section, gooseneck and a hand slide whose part slide runs out along +Z), French horn (coiled, rotary valves with lever keys, wide bell up-front) or tuba (0.95 m upright, bell up, four top-action valves). Parts valve0..2 (piston buttons / horn levers) driven by states valve0..2; state slide extends the trombone slide. Anchors grip (valve hand / slide brace), mouthpiece (+Z towards the lips), bell (+Z = sound direction), slide (trombone hand brace, moves with the slide)",
    category: "music",
    tags: ["trumpet", "trombone", "french horn", "horn", "tuba", "brass", "band", "orchestra", "jazz", "marching band", "music lesson"],
    variants: ["trumpet", "trombone", "frenchHorn", "tuba"],
    slots: { brass: "metal.brass", valves: "metal.chrome", pearl: "ceramic.white" },
    anchors: ["grip", "mouthpiece", "bell"],
    budget: "medium",
    states: {
      valve0: valveState(0),
      valve1: valveState(1),
      valve2: valveState(2),
      slide: {
        desc: "trombone hand slide 0 (closed, 1st position) .. 1 (7th position, +55 cm)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          var _a;
          const s = obj.getObjectByName("slide");
          if (s) s.position.z = ((_a = s.userData).z0 ?? (_a.z0 = s.position.z)) + 0.55 * Number(v);
        }
      }
    },
    gallery: {
      pressed: { state: { valve0: true, valve2: true } },
      trombone: { variant: "trombone" },
      tromboneOut: { variant: "trombone", state: { slide: 1 } },
      frenchHorn: { variant: "frenchHorn" },
      tuba: { variant: "tuba" }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const br = c.m("brass");
      const ch = c.m("valves");
      const pearl = c.m("pearl");
      const mpG = (s) => lathe([[0, 8e-3 * s], [6e-3 * s, 4e-3 * s], [85e-4 * s, 0], [95e-4 * s, 2e-3 * s], [9e-3 * s, 8e-3 * s], [55e-4 * s, 0.02 * s], [45e-4 * s, 0.05 * s], [42e-4 * s, 0.09 * s], [0, 0.09 * s]], 16, 50);
      const piston = (name, p, s = 1) => {
        const vp = b.part(name, { p });
        vp.add(rod([0, -4e-3, 0], [0, 0.016 * s, 0], 28e-4 * s, 28e-4 * s, 8), ch);
        vp.add(lathe([[0, 0], [85e-4 * s, 0], [9e-3 * s, 3e-3 * s], [0, 32e-4 * s]], 16, 40), ch, { p: [0, 0.016 * s, 0] });
        vp.add(cyl(74e-4 * s, 3e-3 * s, 16), pearl, { p: [0, 0.0185 * s, 0] });
      };
      const casing = (p, h, r) => {
        b.add(cyl(r, h, 16), br, { p });
        const cap = lathe([[0, 0], [r * 1.07, 0], [r * 1.12, 4e-3], [r * 1.07, 8e-3], [0, 8e-3]], 16, 40);
        b.add(cap.clone(), br, { p: [p[0], p[1] - 6e-3, p[2]] });
        b.add(cap, br, { p: [p[0], p[1] + h - 2e-3, p[2]] });
      };
      if (v === "trumpet") {
        const yc = 0.063;
        const r = 55e-4;
        b.add(faceZ(bellGeo(58e-4, 0.0605, 0.23, 5, 28)), br, { p: [0, yc, -0.03] });
        const tz = Math.pow((0.019 - 58e-4) / (0.0605 - 58e-4), 1 / 5);
        b.add(faceZ(cyl(0.0185, 2e-3, 20)), "ink", { p: [0, yc, -0.03 + 0.23 * tz] });
        pipe(b, [[0, yc, -0.17], [0, yc, -0.025]], r, br);
        pipe(b, arc3([0, yc - 0.021, -0.17], [0, 1, 0], [0, 0, -1], 0.021, 0, PI, 10), r, br, 12);
        pipe(b, [[0, yc - 0.042, -0.17], [0, yc - 0.042, 0.085]], r, br);
        pipe(b, arc3([0, yc - 0.031, 0.085], [0, -1, 0], [0, 0, 1], 0.011, 0, PI, 8), r, br, 10);
        pipe(b, [[0, yc - 0.02, 0.085], [0, yc - 0.02, -0.05]], r, br);
        b.add(cbox(4e-3, 3e-3, 0.014, 1e-3), ch, { p: [0, yc - 0.031, 0.1] });
        [-0.105, -0.08, -0.055].forEach((z, i) => {
          casing([0, yc - 0.052, z], 0.08, 88e-4);
          piston(`valve${i}`, [0, yc + 0.034, z]);
        });
        const yl = yc - 0.021;
        pipe(b, [[0.016, yl, -0.225], [0.016, yl, -0.13], [7e-3, yl, -0.108]], 5e-3, br);
        b.add(rod([0.016, yl, -0.228], [0.016, yl, -0.2], 68e-4, 68e-4, 12), br);
        b.add(faceZ(mpG(1)), ch, { p: [0.016, yl, -0.285] });
        pipe(b, [[-6e-3, yc - 0.03, -0.055], [-0.016, yc - 0.03, -0.045], [-0.016, yc - 0.03, -4e-3], ...arc3([-0.016, yc - 0.037, 0], [0, 1, 0], [0, 0, 1], 7e-3, 0, PI, 6), [-0.016, yc - 0.044, -0.045], [-6e-3, yc - 0.044, -0.055]], 45e-4, br, 24);
        b.add(torus(5e-3, 12e-4, 4, 12), br, { p: [-0.016, yc - 0.054, -0.02] });
        b.add(rod([0, yc - 4e-3, -0.14], [0, yc - 0.038, -0.14], 22e-4, 22e-4, 6), br);
        b.add(rod([0, yc - 5e-3, 0.05], [0, yc - 0.017, 0.05], 22e-4, 22e-4, 6), br);
        b.add(rod([0.0145, yl + 2e-3, -0.16], [2e-3, yc - 3e-3, -0.16], 2e-3, 2e-3, 6), br);
        b.add(torus(6e-3, 14e-4, 4, 10, PI).rotateY(PI / 2), br, { p: [0.016, yl + 5e-3, -0.125] });
        b.mark("grip", [0, yc - 0.01, -0.08], gripRot([0, 1, 0], [0, 0, 1]));
        b.mark("mouthpiece", [0.016, yl, -0.285], aim([0, 0, -1]));
        b.mark("bell", [0, yc, 0.2], aim([0, 0, 1]));
      } else if (v === "trombone") {
        const yc = 0.106;
        const r = 65e-4;
        b.add(faceZ(bellGeo(7e-3, 0.104, 0.36, 5, 32)), br, { p: [0, yc, -0.08] });
        b.add(faceZ(cyl(0.029, 2e-3, 20)), "ink", { p: [0, yc, -0.08 + 0.36 * Math.pow((0.0295 - 7e-3) / (0.104 - 7e-3), 1 / 5)] });
        pipe(b, [[0, yc, -0.42], [0, yc, -0.075]], r, br);
        pipe(b, arc3([-0.035, yc, -0.42], [1, 0, 0], [0, 0, -1], 0.035, 0, PI, 12), r, br, 14);
        pipe(b, [[-0.07, yc, -0.42], [-0.07, yc, -0.3], [-0.076, yc, -0.25], [-0.1, yc, -0.205], [-0.12, yc, -0.175], [-0.12, yc, -0.16]], 6e-3, br, 20);
        for (const x of [-0.12, -0.22]) pipe(b, [[x, yc, -0.17], [x, yc, 0.55]], 55e-4, ch, 4);
        b.add(rod([-0.22, yc, -0.19], [-0.22, yc, -0.15], 78e-4, 78e-4, 12), br);
        b.add(faceZ(mpG(1.25)), ch, { p: [-0.22, yc, -0.275] });
        b.add(rod([0, yc, -0.15], [-0.225, yc, -0.15], 42e-4, 42e-4, 8), br);
        b.add(rod([0, yc, -0.38], [-0.07, yc, -0.38], 3e-3, 3e-3, 6), br);
        for (const x of [-0.06, -0.17]) b.add(sphere(65e-4, 10, 8), br, { p: [x, yc, -0.15] });
        const sl = b.part("slide");
        for (const x of [-0.12, -0.22]) {
          pipe(sl, [[x, yc, -0.08], [x, yc, 0.6]], 72e-4, br, 4);
          sl.add(torus(78e-4, 18e-4, 5, 16), br, { p: [x, yc, -0.08] });
          sl.add(rod([x, yc, 0.5], [x, yc, 0.6], 82e-4, 82e-4, 12), br);
        }
        pipe(sl, arc3([-0.17, yc, 0.6], [1, 0, 0], [0, 0, 1], 0.05, 0, PI, 14), 72e-4, br, 16);
        sl.add(ellipsoid(0.012, 9e-3, 7e-3, 10, 6), "rubber.black", { p: [-0.17, yc, 0.652] });
        sl.add(rod([-0.12, yc, -0.05], [-0.22, yc, -0.05], 42e-4, 42e-4, 8), br);
        sl.add(rod([-0.15, yc, -0.05], [-0.19, yc, -0.05], 85e-4, 85e-4, 12), "rubber.grip");
        sl.add(cbox(0.016, 4e-3, 5e-3, 1e-3), ch, { p: [-0.2, yc - 8e-3, 0.64] });
        sl.mark("slide", [-0.17, yc, -0.05], gripRot([1, 0, 0], [0, 1, 0]));
        b.mark("grip", [-0.11, yc, -0.15], gripRot([1, 0, 0], [0, 1, 0]));
        b.mark("mouthpiece", [-0.22, yc, -0.275], aim([0, 0, -1]));
        b.mark("bell", [0, yc, 0.28], aim([0, 0, 1]));
      } else if (v === "frenchHorn") {
        const cy = 0.172;
        const cz = -0.04;
        const r = 55e-4;
        const at = (R, a, x = 0) => [x, cy + R * Math.sin(a), cz + R * Math.cos(a)];
        for (let k = 0; k < 3; k++) b.add(torus(0.16 - k * 0.015, r, 6, 64).rotateY(PI / 2), br, { p: [(k - 1) * 0.012, cy, cz] });
        for (let i = 0; i < 6; i++) {
          const a = 2.3 + i * 0.75;
          b.add(rod(at(0.16, a, -0.012), at(0.13, a, 0.012), 24e-4, 24e-4, 5), br);
        }
        const fa = Math.atan2(-0.15, 0.08);
        const S = at(0.16, fa, -0.012);
        const D = [0, Math.cos(fa), -Math.sin(fa)];
        b.add(alongDir(bellGeo(65e-4, 0.15, 0.3, 4, 32), S, D), br);
        [0.5, 0.82, 1.14].forEach((a, i) => {
          const P = at(0.145, a);
          b.add(rod([-0.025, P[1], P[2]], [0.025, P[1], P[2]], 0.0125, 0.0125, 14), br);
          for (const x of [-0.025, 0.025]) b.add(torus(0.0125, 18e-4, 4, 16).rotateY(PI / 2), ch, { p: [x, P[1], P[2]] });
          const n = [0, -Math.sin(a), -Math.cos(a)];
          const q = (x, d) => [x, P[1] + n[1] * d, P[2] + n[2] * d];
          pipe(b, [q(-8e-3, 0.01), q(-8e-3, 0.05), ...arc3(q(0, 0.05), [-1, 0, 0], n, 8e-3, 0, PI, 6).slice(1, -1), q(8e-3, 0.05), q(8e-3, 0.01)], 45e-4, br, 18);
          b.add(rod([0.024, P[1], P[2]], [0.034, P[1], P[2]], 3e-3, 3e-3, 6), ch);
          const lv = b.part(`valve${i}`, { p: [0.034, P[1], P[2]] });
          lv.add(rod([0, 0, 0], [0, -0.012, -0.04], 22e-4, 22e-4, 5), ch);
          lv.add(ellipsoid(25e-4, 7e-3, 0.01, 8, 6), ch, { p: [0, -0.013, -0.045] });
        });
        const L0 = at(0.145, 2.2);
        const mp = [0.02, cy + 0.14, cz - 0.24];
        pipe(b, [L0, [0.01, cy + 0.135, cz - 0.17], mp], 5e-3, br, 20);
        b.add(faceZ(mpG(1)), ch, { p: [mp[0], mp[1], mp[2] - 0.085] });
        const P1 = at(0.145, 0.82);
        b.mark("grip", [0.04, P1[1] - 0.012, P1[2] - 0.045], gripRot([0, 0, -1], [1, 0, 0]));
        b.mark("mouthpiece", [mp[0], mp[1], mp[2] - 0.085], aim([0, 0, -1]));
        b.mark("bell", [S[0] + D[0] * 0.3, S[1] + D[1] * 0.3, S[2] + D[2] * 0.3], aim(D));
      } else {
        const zb = -0.03;
        b.add(bellGeo(0.045, 0.24, 0.5, 3.2, 36), br, { p: [0, 0.44, zb] });
        b.add(rod([0, 0.115, zb], [0, 0.445, zb], 0.04, 0.045, 20), br);
        pipe(b, arc3([0, 0.115, 0.04], [0, 0, -1], [0, -1, 0], 0.07, 0, PI, 12), 0.041, br, 16, 18);
        b.add(rod([0, 0.115, 0.11], [0, 0.44, 0.11], 0.03, 0.026, 18), br);
        b.add(rod([-0.075, 0.44, 0.135], [0.075, 0.44, 0.135], 0.02, 0.02, 14), br);
        [-0.06, -0.02, 0.02, 0.06].forEach((x, i) => {
          casing([x, 0.42, 0.135], 0.14, 0.0145);
          piston(`valve${i}`, [x, 0.566, 0.135], 1.5);
        });
        b.add(torus(0.13, 0.016, 8, 48).rotateX(PI / 2), br, { p: [0, 0.33, -5e-3] });
        b.add(rod([0, 0.33, -0.12], [0, 0.33, -0.065], 7e-3, 7e-3, 8), br);
        for (const s of [-1, 1]) {
          pipe(b, [[s * 0.07, 0.48, 0.135], [s * 0.15, 0.48, 0.135], ...arc3([s * 0.15, 0.51, 0.135], [0, -1, 0], [s, 0, 0], 0.03, 0, PI, 8).slice(1, -1), [s * 0.15, 0.54, 0.135], [s * 0.07, 0.54, 0.135]], 0.011, br, 24);
          b.add(rod([s * 0.12, 0.33, 0.06], [s * 0.04, 0.33, zb], 6e-3, 6e-3, 6), br);
        }
        const mp = [0.08, 0.75, -0.24];
        pipe(b, [[0.06, 0.5, 0.12], [0.1, 0.6, 0.02], [0.1, 0.72, -0.14], mp], 9e-3, br, 28);
        b.add(faceZ(mpG(1.6)), ch, { p: [mp[0], mp[1], mp[2] - 0.13] });
        b.mark("grip", [0, 0.52, 0.16], gripRot([0, 1, 0], [0, 0, 1]));
        b.mark("mouthpiece", [mp[0], mp[1], mp[2] - 0.13], aim([0, 0, -1]));
        b.mark("bell", [0, 0.94, zb], aim([0, 1, 0]));
      }
    }
  },
  // ============================================================ saxophone / clarinet
  saxophone: {
    desc: "Saxophone standing upright on its bow, bell opening up-forward (+Z): alto (65 cm brass, curved neck, black mouthpiece with cane reed and ligature, pearl touch keys, pad cups and key rods, thumb rest and strap ring), tenor (85 cm, bigger), soprano (60 cm straight, stands on its bell) or clarinet (66 cm black wood with silver ring keys, barrel and flared bell). Parts key0..5 (pearl touch keys / ring keys, top to bottom); state keys presses the first N for fingering. Anchors mouthpiece (+Z towards the lips), gripL / gripR (left / right hand on the keys), bell (+Z = sound out), strap (neck-strap ring)",
    category: "music",
    tags: ["saxophone", "sax", "alto sax", "tenor sax", "soprano sax", "clarinet", "woodwind", "jazz", "jazz club", "band", "music lesson"],
    variants: ["alto", "tenor", "soprano", "clarinet"],
    slots: { body: "metal.brass", keys: "ceramic.white", mouthpiece: "lacquer.black" },
    anchors: ["mouthpiece", "gripL", "gripR", "bell", "strap"],
    budget: "medium",
    heroScale: 1.2,
    states: {
      keys: {
        desc: "number of keys pressed from the top (0..6), e.g. 3 = left-hand G fingering",
        default: 0,
        range: [0, 6],
        apply: (obj, v) => {
          var _a;
          const n = Math.round(Number(v));
          for (let i = 0; i < 6; i++) {
            const k = obj.getObjectByName(`key${i}`);
            if (!k) continue;
            const z0 = (_a = k.userData).z0 ?? (_a.z0 = k.position.z);
            k.position.z = z0 - (i < n ? 35e-4 : 0);
          }
        }
      }
    },
    gallery: { tenor: { variant: "tenor", state: { keys: 3 } }, soprano: { variant: "soprano" }, clarinet: { variant: "clarinet" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const keyM = c.m("keys");
      const mpM = c.m("mouthpiece");
      const reedM = "bamboo";
      const mouthpiece = (bb, p, dir, s = 1) => {
        const d = new Vector3(...dir).normalize();
        bb.add(alongDir(lathe([[0, 0], [78e-4 * s, 0], [88e-4 * s, 0.035 * s], [78e-4 * s, 0.058 * s], [45e-4 * s, 0.074 * s], [0, 0.077 * s]], 16, 45), p, dir), mpM);
        const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d);
        const back = new Vector3(0, 0, -1).applyQuaternion(q);
        const rp = [p[0] + d.x * 0.045 * s + back.x * 68e-4 * s, p[1] + d.y * 0.045 * s + back.y * 68e-4 * s, p[2] + d.z * 0.045 * s + back.z * 68e-4 * s];
        bb.add(alongDir(cbox(0.011 * s, 0.05 * s, 3e-3 * s, 1e-3), [0, 0, 0], dir), reedM, { p: rp });
        bb.add(alongDir(ring(94e-4 * s, 16e-4 * s, 16, 4), [p[0] + d.x * 0.03 * s, p[1] + d.y * 0.03 * s, p[2] + d.z * 0.03 * s], dir), "metal.chrome");
        return [p[0] + d.x * 0.077 * s, p[1] + d.y * 0.077 * s, p[2] + d.z * 0.077 * s];
      };
      const touchKey = (bb, i, p, look = keyM, s = 1) => {
        const k = bb.part(`key${i}`, { p });
        k.add(faceZ(lathe([[0, -3e-3], [92e-4 * s, -3e-3], [98e-4 * s, 12e-4], [88e-4 * s, 26e-4], [0, 26e-4]], 16, 40)), c.m("body"));
        k.add(faceZ(lathe([[0, 0], [58e-4 * s, 0], [56e-4 * s, 16e-4], [35e-4 * s, 28e-4], [0, 3e-3]], 14, 50)), look, { p: [0, 0, 24e-4] });
      };
      if (v === "alto" || v === "tenor") {
        const k = v === "tenor" ? 1.3 : 1;
        const sb = b.at({ s: k, p: [0, 0, 0] });
        const brass = c.m("body");
        const bow = arc3([0, 0.16, 0.045], [0, 0, -1], [0, -1, 0], 0.045, 0, PI, 8);
        const path = [[0, 0.6, 0], [0, 0.45, 0], [0, 0.3, 0], ...bow, [0, 0.22, 0.095], [0, 0.29, 0.105], [0, 0.33, 0.125], [0, 0.355, 0.155]];
        const t1 = 0.552;
        const t2 = 0.7295;
        const rad = (t) => {
          if (t < t1) return lerp(0.0105, 0.026, t / t1);
          if (t < t2) return lerp(0.026, 0.031, (t - t1) / (t2 - t1));
          const u = (t - t2) / (1 - t2);
          return 0.031 + 0.01 * u + 0.02 * Math.pow(u, 6);
        };
        const bodyR2 = (y) => lerp(0.0105, 0.026, (0.6 - y) / 0.44);
        sb.add(sweep(path, rad, { seg: 48, radial: 20 }), brass);
        const E = [0, 0.355, 0.155];
        const Te = [0, 0.64, 0.77];
        sb.add(alongDir(cyl(0.05, 2e-3, 24), E, Te), "ink");
        sb.add(alongDir(ring(0.061, 35e-4, 32, 6), E, Te), brass);
        const tenor = v === "tenor";
        const nk = tenor ? [[0, 0.59, 0], [0, 0.64, -2e-3], [0, 0.676, -0.022], [0, 0.692, -0.05], [0, 0.688, -0.074], [0, 0.682, -0.094]] : [[0, 0.59, 0], [0, 0.64, -4e-3], [0, 0.672, -0.028], [0, 0.684, -0.062], [0, 0.68, -0.088]];
        sb.add(sweep(nk, (t) => lerp(0.0102, 72e-4, t), { seg: 18, radial: 12 }), brass);
        sb.add(ring(0.0118, 2e-3, 18, 4), brass, { p: [0, 0.6, 0] });
        sb.add(rod([0, 0.66, -0.0145], [0, 0.682, -0.05], 16e-4, 16e-4, 5), "metal.chrome");
        const mpDir = tenor ? [0, -0.1, -1] : [0, -0.25, -1];
        const tip2 = mouthpiece(sb, tenor ? [0, 0.6825, -0.088] : [0, 0.681, -0.082], mpDir);
        [0.53, 0.5, 0.47, 0.38, 0.35, 0.32].forEach((y, i) => touchKey(sb, i, [0, y, bodyR2(y) - 5e-4]));
        for (const [y0, y1] of [[0.535, 0.465], [0.385, 0.315]]) sb.add(rod([6e-3, y0, bodyR2(y0) + 2e-3], [6e-3, y1, bodyR2(y1) + 2e-3], 13e-4, 13e-4, 5), "metal.chrome");
        for (let i = 0; i < 9; i++) {
          const y = 0.56 - i * 0.042;
          const r = bodyR2(y);
          const a = 1.05;
          const n = [Math.sin(a), 0, Math.cos(a)];
          sb.add(alongDir(cyl(85e-4 + i * 9e-4, 6e-3, 14), [n[0] * (r - 2e-3), y, n[2] * (r - 2e-3)], n), brass);
        }
        sb.add(rod([bodyR2(0.58) * 0.75 + 8e-3, 0.58, bodyR2(0.58) * 0.15], [bodyR2(0.2) * 0.75 + 8e-3, 0.2, bodyR2(0.2) * 0.15], 17e-4, 17e-4, 5), "metal.chrome");
        for (const [y, z] of [[0.24, 0.128], [0.29, 0.135]]) sb.add(alongDir(cyl(0.012, 6e-3, 14), [-0.026, y, z], [-1, 0, 0.1]), brass);
        sb.add(torus(0.035, 18e-4, 4, 16, PI).rotateY(PI / 2), "metal.chrome", { p: [-0.024, 0.2, 0.1] });
        sb.add(cbox(0.012, 6e-3, 0.016, 2e-3), "plastic.dark", { p: [0, 0.33, -bodyR2(0.33) - 4e-3] });
        sb.add(torus(6e-3, 16e-4, 5, 14).rotateY(PI / 2), "metal.chrome", { p: [0, 0.47, -bodyR2(0.47) - 4e-3] });
        sb.mark("mouthpiece", tip2, aim(mpDir));
        sb.mark("gripL", [0, 0.5, bodyR2(0.5)], gripRot([0, 1, 0], [0, 0, 1]));
        sb.mark("gripR", [0, 0.35, bodyR2(0.35)], gripRot([0, 1, 0], [0, 0, 1]));
        sb.mark("bell", E, aim(Te));
        sb.mark("strap", [0, 0.47, -bodyR2(0.47) - 8e-3], aim([0, 0, -1]));
        return;
      }
      const clar = v === "clarinet";
      const bodyM = clar ? c.m("body", "lacquer.black") : c.m("body");
      const silver = "metal.chrome";
      const r0 = clar ? 85e-4 : 0.014;
      const bl = clar ? 0.1 : 0.12;
      const bellG = bellGeo(r0, clar ? 0.034 : 0.047, bl, clar ? 3 : 3.6, 28).rotateX(PI);
      b.add(bellG, bodyM, { p: [0, bl + (clar ? 25e-4 : 34e-4), 0] });
      const top = clar ? 0.56 : 0.6;
      const bodyR = (y) => clar ? 0.0128 : lerp(0.014, 72e-4, (y - bl) / (top - bl));
      b.add(rod([0, bl - 4e-3, 0], [0, top, 0], clar ? 0.0128 : 0.0142, clar ? 0.0128 : 72e-4, 18), bodyM);
      let mpBase = top;
      if (clar) {
        for (const y of [bl, 0.33, 0.35, 0.555]) b.add(ring(0.0138, 16e-4, 20, 4), silver, { p: [0, y, 0] });
        b.add(lathe([[0, 0], [0.015, 0], [0.0162, 0.02], [0.015, 0.04], [0, 0.04]], 18, 40), bodyM, { p: [0, top - 2e-3, 0] });
        b.add(ring(0.0152, 15e-4, 20, 4), silver, { p: [0, top + 0.038, 0] });
        mpBase = top + 0.038;
      } else {
        b.add(ring(8e-3, 15e-4, 16, 4), c.m("body"), { p: [0, top - 2e-3, 0] });
        mpBase = top - 4e-3;
      }
      const tip = mouthpiece(b, [0, mpBase, 0], [0, 1, 0], clar ? 0.95 : 0.85);
      const ys = clar ? [0.47, 0.44, 0.41, 0.3, 0.27, 0.24] : [0.52, 0.48, 0.44, 0.33, 0.29, 0.25];
      ys.forEach((y, i) => {
        const r = bodyR(y);
        if (clar) {
          const kp = b.part(`key${i}`, { p: [0, y, r - 4e-4] });
          kp.add(faceZ(cyl(36e-4, 14e-4, 12)), "ink", { p: [0, 0, -6e-4] });
          kp.add(torus(56e-4, 13e-4, 5, 16), silver, { p: [0, 0, 8e-4] });
          kp.add(rod([62e-4, 0, 8e-4], [98e-4, 0, -4e-3], 11e-4, 11e-4, 4), silver);
        } else touchKey(b, i, [0, y, r - 5e-4], keyM, 0.85);
      });
      for (let i = 0; i < 8; i++) {
        const y = top - 0.05 - i * ((top - bl - 0.08) / 7);
        const r = bodyR(y);
        const a = 1.15;
        const n = [Math.sin(a), 0, Math.cos(a)];
        b.add(alongDir(cyl(clar ? 42e-4 : 7e-3, clar ? 3e-3 : 5e-3, 12), [n[0] * (r - 15e-4), y, n[2] * (r - 15e-4)], n), clar ? silver : bodyM);
      }
      const ra = (y) => [bodyR(y) * 0.8 + 4e-3, y, bodyR(y) * 0.25];
      b.add(rod(ra(top - 0.03), ra(bl + 0.02), 15e-4, 15e-4, 5), silver);
      for (const y of [top - 0.03, (top + bl) / 2, bl + 0.02]) b.add(rod([bodyR(y) * 0.7, y, bodyR(y) * 0.2], ra(y), 13e-4, 13e-4, 4), silver);
      if (clar) {
        const yt = 0.455;
        b.add(faceZ(cyl(34e-4, 14e-4, 12)).rotateY(PI), "ink", { p: [0, yt, -bodyR(yt) + 6e-4] });
        b.add(torus(54e-4, 13e-4, 5, 16), silver, { p: [0, yt, -bodyR(yt) - 6e-4] });
        b.add(sweep([[3e-3, yt + 4e-3, -bodyR(yt) - 15e-4], [2e-3, yt + 0.03, -bodyR(yt) - 4e-3], [0, yt + 0.05, -bodyR(yt) - 2e-3]], 14e-4, { seg: 8, radial: 5 }), silver);
        b.add(faceZ(cyl(5e-3, 3e-3, 12)).rotateY(PI), silver, { p: [0, yt + 0.05, -bodyR(yt) + 8e-4] });
        b.add(sweep([[0, 0.375, -bodyR(0.375) + 1e-3], [0, 0.372, -bodyR(0.375) - 0.012], [0, 0.358, -bodyR(0.375) - 0.014], [0, 0.352, -bodyR(0.375) - 8e-3]], () => [6e-3, 22e-4], { seg: 10, radial: 8, up: [1, 0, 0] }), silver);
      } else b.add(cbox(0.01, 6e-3, 0.014, 2e-3), "plastic.dark", { p: [0, 0.36, -bodyR(0.36) - 4e-3] });
      b.add(torus(5e-3, 14e-4, 5, 12).rotateY(PI / 2), silver, { p: [0, 0.39, -bodyR(0.39) - 45e-4] });
      b.mark("mouthpiece", tip, aim([0, 1, 0]));
      b.mark("gripL", [0, ys[1], bodyR(ys[1])], gripRot([0, 1, 0], [0, 0, 1]));
      b.mark("gripR", [0, ys[4], bodyR(ys[4])], gripRot([0, 1, 0], [0, 0, 1]));
      b.mark("bell", [0, 2e-3, 0], aim([0, -1, 0]));
      b.mark("strap", [0, 0.39, -bodyR(0.39) - 9e-3], aim([0, 0, -1]));
    }
  },
  // ============================================================ flutes
  flute: {
    desc: "Woodwind: silver transverse flute (67 cm lying along X, head joint with lip plate at -X, seven open-hole key cups on rods, foot joint), wooden recorder (32 cm upright, beak and window, 7 front finger holes + thumb hole), pan flute (8 graded bamboo pipes bound by two bands, tops level) or tin whistle (30 cm metal tube with a plastic fipple head, 6 holes). Holes / keys are parts holeN with +Z out of the hole; states hole0..7 (covered) press the key or show a glowing fingertip cue (pan flute: the pipe being blown). Anchors mouth (lip plate / beak / pipe tops), gripL / gripR, holeN",
    category: "music",
    tags: ["flute", "recorder", "pan flute", "pan pipes", "tin whistle", "whistle", "woodwind", "music lesson", "bard", "fantasy", "folk"],
    variants: ["flute", "recorder", "panFlute", "tinWhistle"],
    slots: { body: "metal.chrome", wood: "wood.light", head: "plastic.secondary" },
    anchors: ["mouth", "gripL", "gripR", "hole0"],
    budget: "held",
    heroScale: 1.3,
    states: Object.fromEntries(
      Array.from({ length: 8 }, (_, i) => [
        `hole${i}`,
        {
          desc: `hole / key ${i} covered (glowing fingertip cue; flute keys press down)`,
          default: false,
          apply: (obj, v) => {
            var _a;
            setVis(obj, `cover${i}`, !!v);
            const k = obj.getObjectByName(`key${i}`);
            if (k) k.position.y = ((_a = k.userData).y0 ?? (_a.y0 = k.position.y)) - (v ? 18e-4 : 0);
          }
        }
      ])
    ),
    gallery: { fingered: { state: { hole0: true, hole1: true, hole2: true } }, recorder: { variant: "recorder" }, panFlute: { variant: "panFlute" }, tinWhistle: { variant: "tinWhistle" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const cover = (bb, i, p, r, rot = [PI / 2, 0, 0]) => {
        const cp = bb.part(`cover${i}`, { p, r: rot });
        cp.add(cyl(r, 14e-4, 14), "glow.interact");
      };
      if (v === "flute") {
        const sil = c.m("body");
        const R = 95e-4;
        const yc = R + 4e-4;
        const along = (g) => g.rotateZ(-PI / 2);
        b.add(along(lathe([[0, -0.335], [85e-4, -0.335], [92e-4, -0.33], [R, -0.325], [R, 0.335], [0, 0.335]], 16, 40)), sil, { p: [0, yc, 0] });
        b.add(along(lathe([[0, 0], [99e-4, 0], [0.0103, 4e-3], [99e-4, 9e-3], [7e-3, 0.012], [0, 0.013]], 12, 40)), sil, { p: [-0.348, yc, 0] });
        for (const x of [-0.336, -0.12, 0.2]) b.add(along(wall(R - 1e-3, R + 9e-4, -4e-3, 4e-3, 12)), sil, { p: [x, yc, 0] });
        b.add(cyl(62e-4, 3e-3, 12), sil, { p: [-0.27, yc + R - 12e-4, 0] });
        b.add(ellipsoid(0.0175, 26e-4, 0.0135, 14, 5), sil, { p: [-0.27, yc + R + 16e-4, 0] });
        b.add(ellipsoid(58e-4, 12e-4, 42e-4, 12, 4), "ink", { p: [-0.27, yc + R + 36e-4, 0] });
        const za = 0.0112;
        const ya = yc + 4e-3;
        b.add(rod([-0.094, ya, za], [0.186, ya, za], 13e-4, 13e-4, 6), sil);
        b.add(rod([0.212, ya, za], [0.31, ya, za], 13e-4, 13e-4, 6), sil);
        for (const x of [-0.098, 0.02, 0.19, 0.208, 0.314]) b.add(rod([x, yc + 2e-3, 72e-4], [x, ya, za], 12e-4, 16e-4, 5), sil);
        const cup = (bb, open) => {
          bb.add(lathe(open ? [[26e-4, 38e-4], [26e-4, 4e-4], [74e-4, 0], [79e-4, 26e-4], [72e-4, 42e-4], [26e-4, 38e-4]] : [[0, 0], [74e-4, 0], [79e-4, 26e-4], [72e-4, 42e-4], [0, 46e-4]], 10, 40), sil);
        };
        const xs = [-0.065, -0.03, 5e-3, 0.065, 0.1, 0.135, 0.17];
        xs.forEach((x, i) => {
          const hp = b.part(`hole${i}`, { p: [x, yc + R, 0], r: [-PI / 2, 0, 0] });
          hp.mark(`hole${i}`, [0, 0, 4e-3]);
          const kp = b.part(`key${i}`, { p: [x, yc + R, 0] });
          cup(kp, true);
          kp.add(rod([0, 2e-3, 66e-4], [0, ya - yc - R, za], 12e-4, 12e-4, 4), sil);
          kp.add(cyl(26e-4, 34e-4, 6), "ink", { p: [0, 2e-4, 0] });
          b.add(rod([x - 6e-3, ya, za], [x + 6e-3, ya, za], 24e-4, 24e-4, 6), sil);
          const cp = kp.part(`cover${i}`, { p: [0, 34e-4, 0] });
          cp.add(lathe([[0, 0], [3e-3, 8e-4], [18e-4, 14e-4], [0, 15e-4]], 6, 40), sil);
        });
        for (const [x, z] of [[-0.0475, 0], [0.0825, -55e-4], [0.235, 3e-3], [0.262, 3e-3], [0.29, 3e-3]]) {
          const t = Math.atan2(z, R);
          const kb = b.at({ p: [x, yc + Math.cos(t) * R, Math.sin(t) * R], r: [t, 0, 0] });
          cup(kb, false);
          b.add(rod(kb.point([0, 2e-3, 66e-4]), [x, ya, za], 12e-4, 12e-4, 4), sil);
        }
        b.add(cbox(0.016, 3e-3, 6e-3, 12e-4), sil, { p: [-0.078, yc + R * 0.55, -R * 0.85], r: [PI / 4 + 0.2, 0, 0] });
        for (const x of [0.25, 0.28]) b.add(cbox(0.012, 4e-3, 8e-3, 15e-4), sil, { p: [x, yc + R * 0.7, -R * 0.7], r: [PI / 4, 0, 0] });
        b.mark("mouth", [-0.27, yc + R + 4e-3, 0], aim([0, 1, 0]));
        b.mark("gripL", [-0.04, yc, 0], gripRot([1, 0, 0], [0, 1, 0]));
        b.mark("gripR", [0.11, yc, 0], gripRot([1, 0, 0], [0, 1, 0]));
        return;
      }
      if (v === "panFlute") {
        const wood = c.m("wood", "bamboo");
        const n = 8;
        const top = 0.205;
        const pr = 88e-4;
        const dx = 0.0185;
        const Ls = Array.from({ length: n }, (_, i) => 0.205 * Math.pow(0.87, i));
        Ls.forEach((L, i) => {
          const x = (i - (n - 1) / 2) * dx;
          const g = wall(pr - 18e-4, pr, top - L, top, 14);
          tint(g, (_x, y) => Math.abs(y - (top - L * 0.45)) < 3e-3 ? 0.7 : 1);
          b.add(g, wood, { p: [x, 0, 0] });
          b.add(cyl(pr - 16e-4, 0.01, 12), wood, { p: [x, top - L + 1e-3, 0] });
          b.add(ring(pr - 9e-4, 11e-4, 14, 3), "wood.dark", { p: [x, top - 6e-4, 0] });
          b.mark(`hole${i}`, [x, top, 0], aim([0, 1, 0]));
          cover(b, i, [x, top - 1e-3, 0], pr - 5e-4, [0, 0, 0]);
        });
        const x0 = -((n - 1) / 2) * dx - pr;
        const x1 = (n - 1) / 2 * dx + pr;
        const ya = top - Ls[0] * 0.55;
        const yb = top - Ls[n - 1] * 0.55;
        const len = Math.hypot(x1 - x0, yb - ya);
        for (const s of [1, -1]) {
          bx(b, x1 - x0 + 6e-3, 0.012, 5e-3, "wood.dark", [0, top - 0.025, s * (pr - 2e-4)], 18e-4);
          bx(b, len + 6e-3, 0.01, 5e-3, "wood.dark", [0, (ya + yb) / 2, s * (pr - 2e-4)], 18e-4, [0, 0, Math.atan2(yb - ya, x1 - x0)]);
        }
        for (const [x, y] of [[x0 - 2e-3, top - 0.025], [x1 + 2e-3, top - 0.025], [x0 - 2e-3, ya], [x1 + 2e-3, yb]]) b.add(ring(58e-4, 12e-4, 16, 4).rotateZ(PI / 2).scale(1, 1, 2), "fabric.primary", { p: [x, y, 0] });
        b.mark("mouth", [0, top + 4e-3, 0.012], aim([0, 0, 1]));
        b.mark("gripL", [x0, top - 0.06, 0], gripRot([0, 1, 0], [0, 0, 1]));
        b.mark("gripR", [x1, top - 0.03, 0], gripRot([0, 1, 0], [0, 0, 1]));
        return;
      }
      const rec = v === "recorder";
      const H = rec ? 0.32 : 0.3;
      const bodyR = (y) => rec ? y < 0.04 ? lerp(0.0145, 0.0115, y / 0.04) : y < 0.22 ? lerp(0.0108, 0.0128, (y - 0.04) / 0.18) : 0.0138 : y < 0.226 ? 68e-4 : 98e-4;
      if (rec) {
        const wood = c.m("wood");
        const g = lathe([[0, 0], [0.0176, 0], [0.0182, 4e-3], [0.0168, 0.011], [0.0138, 0.026], [0.0116, 0.042], [0.0108, 0.05], [0.0128, 0.215], [0.0142, 0.222], [0.0138, 0.3], [0.0112, 0.312], [0, 0.315]], 20, 40);
        grain(g, { axis: "y", scale: 30, strength: 0.1 });
        tint(g, (_x, y) => Math.abs(y - 0.045) < 4e-3 || Math.abs(y - 0.219) < 4e-3 ? 0.72 : 1);
        b.add(g, wood);
        b.add(ellipsoid(0.0105, 0.016, 58e-4, 14, 8), wood, { p: [0, 0.31, -2e-3] });
        b.add(cbox(7e-3, 25e-4, 18e-4, 5e-4), "ink", { p: [0, 0.322, 2e-3] });
        bx(b, 78e-4, 55e-4, 2e-3, "ink", [0, 0.2745, 0.0131], 6e-4);
        bx(b, 82e-4, 12e-4, 2e-3, c.m("wood", "wood.dark"), [0, 0.278, 0.0136], 4e-4);
        bx(b, 78e-4, 0.0105, 22e-4, c.m("wood", "wood.dark"), [0, 0.2665, 0.0128], 5e-4, [-0.32, 0, 0]);
      } else {
        b.add(lathe([[0, 0], [66e-4, 0], [71e-4, 15e-4], [68e-4, 4e-3], [68e-4, 0.24], [0, 0.24]], 18, 40), c.m("body"));
        const hd = c.m("head");
        b.add(lathe([[0, 0.226], [94e-4, 0.226], [99e-4, 0.23], [97e-4, 0.282], [86e-4, 0.292], [0, 0.295]], 18, 40), hd);
        b.add(ellipsoid(84e-4, 0.011, 5e-3, 12, 6), hd, { p: [0, 0.291, -25e-4] });
        bx(b, 58e-4, 42e-4, 2e-3, "ink", [0, 0.2525, 89e-4], 5e-4);
        bx(b, 6e-3, 9e-3, 2e-3, c.m("head", "plastic.dark"), [0, 0.2455, 88e-4], 5e-4, [-0.3, 0, 0]);
        b.add(cbox(55e-4, 16e-4, 16e-4, 4e-4), "ink", { p: [0, 0.2955, -2e-4] });
      }
      const holes = rec ? [0.198, 0.178, 0.158, 0.128, 0.108, 0.088, 0.068] : [0.18, 0.163, 0.146, 0.118, 0.101, 0.084];
      holes.forEach((y, i) => {
        const r = bodyR(y);
        const hr = rec ? i < 5 ? 32e-4 : 26e-4 : 28e-4;
        b.add(faceZ(cyl(hr, 3e-3, 12)), "ink", { p: [0, y, r - 25e-4] });
        b.mark(`hole${i}`, [0, y, r + 5e-4], aim([0, 0, 1]));
        cover(b, i, [0, y, r - 2e-4], hr + 16e-4);
      });
      if (rec) {
        b.add(faceZ(cyl(32e-4, 3e-3, 12)).rotateY(PI), "ink", { p: [0, 0.212, -bodyR(0.212) + 25e-4] });
        b.mark("hole7", [0, 0.212, -bodyR(0.212) - 5e-4], aim([0, 0, -1]));
        cover(b, 7, [0, 0.212, -bodyR(0.212) + 2e-4], 48e-4, [-PI / 2, 0, 0]);
      }
      b.mark("mouth", [0, H, -2e-3], aim([0, 1, 0]));
      b.mark("gripL", [0, holes[1], 0], gripRot([0, 1, 0], [0, 0, 1]));
      b.mark("gripR", [0, holes[4], 0], gripRot([0, 1, 0], [0, 0, 1]));
    }
  },
  // ============================================================ small strummed strings
  ukulele: {
    desc: "Small strummed string instrument standing on its body end, top facing +Z: soprano ukulele (53 cm, figure-8 body, 4 nylon strings, 12 frets), banjo (92 cm, round drum pot with a skin head, chrome hooks and a wooden resonator, 5 strings with the short 5th-string peg on the neck), mandolin (68 cm teardrop body, 4 doubled courses) or lute (85 cm pear body with a deep ribbed bowl back, rosette, 6 courses, pegbox bent back). Strings string0..N (low to high) are pluck points; state pluck shows a glowing vibration spindle on that string. Anchors neck (fretting grip), body (strum zone), strap (end button), fret1..N (finger positions between frets on the fingerboard)",
    category: "music",
    tags: ["ukulele", "uke", "banjo", "mandolin", "lute", "strings", "folk", "beach", "bluegrass", "medieval", "bard", "music shop"],
    variants: ["ukulele", "banjo", "mandolin", "lute"],
    slots: { body: "wood.light", neck: "wood.mid", fingerboard: "wood.dark", strings: "fabric.light" },
    anchors: ["neck", "body", "strap", "string0", "fret1"],
    budget: "medium",
    heroScale: 1.2,
    states: {
      pluck: {
        desc: "index of the plucked string (-1 none): a glowing vibration spindle on it; flash after a pluck",
        default: -1,
        range: [-1, 5],
        apply: (obj, v, api) => placeString(obj, strumLayout(api.variant).ends, Math.round(Number(v)))
      }
    },
    gallery: { plucked: { state: { pluck: 2 } }, banjo: { variant: "banjo" }, mandolin: { variant: "mandolin" }, lute: { variant: "lute", state: { pluck: 3 } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const L = strumLayout(v);
      const s = STRUM[v];
      const fz = L.fz;
      const bodyM = c.m("body", v === "lute" ? "wood.mid" : void 0);
      const neckM = c.m("neck");
      const fbM = c.m("fingerboard");
      const strM = c.m("strings", v === "ukulele" ? void 0 : "metal.steel");
      const outlineOf = (half) => {
        const right = smoothPath(half, 4);
        const left = right.slice(1, -1).reverse().map(([x, y]) => [-x, y]);
        return [...right, ...left];
      };
      const shapeOf = (pts) => {
        const sh = new Shape();
        pts.forEach(([x, y], i) => i ? sh.lineTo(x, y) : sh.moveTo(x, y));
        sh.closePath();
        return sh;
      };
      const strumY = s.bridgeY + (v === "banjo" ? 0.1 : v === "lute" ? 0.13 : 0.09);
      if (v === "banjo") {
        const cy = 0.15;
        const R = 0.14;
        const pot = b.at({ p: [0, cy, 0], r: [PI / 2, 0, 0] });
        pot.add(wall(R - 0.012, R, -0.035, fz - 4e-3, 48), bodyM);
        pot.add(cyl(R - 3e-3, 4e-3, 48), c.m("strings", "paper.white"), { p: [0, fz - 6e-3, 0] });
        pot.add(ring(R - 2e-3, 55e-4, 48, 6), "metal.chrome", { p: [0, fz - 2e-3, 0] });
        for (let i = 0; i < 20; i++) {
          const a = i / 20 * TAU;
          const ca = Math.cos(a);
          const sa = Math.sin(a);
          pot.add(rod([ca * (R + 2e-3), fz - 4e-3, sa * (R + 2e-3)], [ca * (R + 8e-3), -0.012, sa * (R + 8e-3)], 18e-4, 18e-4, 4), "metal.chrome");
        }
        pot.add(wall(R, R + 0.014, -0.022, -0.012, 48), "metal.chrome");
        pot.add(lathe([[0, -0.07], [0.09, -0.068], [0.13, -0.055], [R + 0.012, -0.035], [R + 0.014, -0.02], [0, -0.02]], 48, 40), c.m("neck", "wood.dark"));
        bx(b, 0.03, 0.06, 6e-3, "metal.chrome", [0, cy - R + 0.035, fz + 2e-3], 3e-3);
      } else if (v === "lute") {
        const half = [[0, 0], [0.1, 0.012], [0.155, 0.06], [0.165, 0.14], [0.15, 0.24], [0.11, 0.34], [0.065, 0.42], [0.035, 0.47], [0, 0.485]];
        const outl = outlineOf(half);
        const hw = (y) => {
          for (let i = 1; i < half.length; i++) if (y <= half[i][1]) return lerp(half[i - 1][0], half[i][0], (y - half[i - 1][1]) / (half[i][1] - half[i - 1][1]));
          return 0;
        };
        const D = 0.16;
        const bowl = surface(24, 22, (u, w) => {
          const th = u * TAU;
          const y = 2e-3 + w * 0.481;
          const x = hw(y) * Math.cos(th);
          const sn = Math.sin(th);
          const depth = D * Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, y / 0.485 + 0))), 0.7) * Math.min(1, hw(y) / 0.06);
          return [x, y, sn > 0 ? fz - 6e-3 + 4e-3 * sn : fz - 6e-3 + depth * sn];
        }, { closedU: true, flip: true });
        tint(bowl, (x, y, z) => z < fz - 0.01 && Math.floor((Math.atan2(x, -(z - fz)) / PI + 1) * 6.5) % 2 ? 0.8 : 1);
        b.add(bowl, bodyM);
        b.add(extrude(shapeOf(outl.map(([x, y]) => [x * 0.985, 4e-3 + y * 0.985])), 3e-3, { bevel: 1e-3, bevelSegs: 1, curveSegs: 2 }), c.m("body", "wood.light"), { p: [0, 0, fz - 15e-4] });
        b.add(faceZ(cyl(0.045, 2e-3, 28)), "wood.dark", { p: [0, 0.3, fz] });
        for (const r of [0.048, 0.056]) b.add(torus(r, 16e-4, 4, 32), "wood.dark", { p: [0, 0.3, fz + 5e-4] });
      } else {
        const half = v === "ukulele" ? [[0, 0], [0.06, 6e-3], [0.08, 0.035], [0.083, 0.07], [0.075, 0.11], [0.059, 0.135], [0.062, 0.16], [0.067, 0.19], [0.058, 0.222], [0.032, 0.24], [0, 0.243]] : [[0, 0], [0.07, 0.01], [0.112, 0.05], [0.125, 0.1], [0.117, 0.16], [0.09, 0.22], [0.052, 0.28], [0.022, 0.32], [0, 0.33]];
        const outl = outlineOf(half);
        b.add(extrude(shapeOf(outl), s.depth - 8e-3, { bevel: 4e-3, curveSegs: 3 }), c.m("body", v === "mandolin" ? "wood.mid" : void 0));
        const inset = outl.map(([x, y]) => [x * 0.975, 4e-3 + y * 0.975]);
        b.add(extrude(shapeOf(inset), 15e-4, { bevel: 5e-4, bevelSegs: 1, curveSegs: 3 }), v === "mandolin" ? "wood.light" : "wood.raw", { p: [0, 0, fz + 2e-4] });
        const hy = v === "ukulele" ? 0.165 : 0.2;
        if (v === "mandolin") b.add(faceZ(cyl(0.026, 2e-3, 24)).scale(0.75, 1, 1), "ink", { p: [0, hy, fz + 5e-4] });
        else b.add(faceZ(cyl(0.025, 2e-3, 24)), "ink", { p: [0, hy, fz + 5e-4] });
        b.add(torus(v === "mandolin" ? 0.024 : 0.029, 2e-3, 4, 28).scale(v === "mandolin" ? 0.78 : 1, 1, 1), "paint.white", { p: [0, hy, fz + 1e-3] });
        if (v === "mandolin") b.add(extrude(shapeOf(smoothPath([[0.03, 0.17], [0.07, 0.15], [0.08, 0.2], [0.05, 0.24], [0.03, 0.17]], 3).slice(0, -1)), 12e-4, { bevel: 4e-4, bevelSegs: 1 }), "wood.dark", { p: [0, 0, fz + 15e-4] });
      }
      const brH = v === "banjo" ? 0.014 : 8e-3;
      bx(b, s.brW + 0.02, 0.012, brH, v === "banjo" ? "wood.light" : fbM, [0, s.bridgeY - 2e-3, fz + brH / 2], 2e-3);
      if (v !== "banjo") bx(b, s.brW + 4e-3, 3e-3, 4e-3, "paint.white", [0, s.bridgeY, fz + brH + 1e-3], 1e-3);
      const nutY = s.bridgeY + s.scale;
      const y0 = s.neckStart;
      const lift = L.lift;
      const wAt = (y) => lerp(s.heelW, s.nutW + 6e-3, (y - y0) / (nutY - y0));
      b.add(extrude(polyShape4(wAt(y0) / 2, y0, wAt(nutY) / 2, nutY + 4e-3), 0.02, { bevel: 5e-3, bevelSegs: 2 }), neckM, { p: [0, 0, fz - 9e-3 + lift] });
      const fbStart = v === "banjo" ? 0.29 : y0 + 4e-3;
      b.add(extrude(polyShape4(wAt(fbStart) / 2 - 1e-3, fbStart, wAt(nutY) / 2 - 1e-3, nutY), 4e-3, { bevel: 1e-3, bevelSegs: 1 }), fbM, { p: [0, 0, fz + 3e-3 + lift] });
      const fretY = (k) => nutY - s.scale * (1 - Math.pow(2, -k / 12));
      for (let k = 1; k <= s.frets; k++) {
        const y = fretY(k);
        if (y < fbStart + 6e-3) break;
        b.add(cbox(wAt(y) - 2e-3, 16e-4, 16e-4), v === "lute" ? "fabric.light" : "metal.chrome", { p: [0, y, fz + 58e-4 + lift] });
        b.mark(`fret${k}`, [0, (y + fretY(k - 1)) / 2, fz + 65e-4 + lift], aim([0, 0, 1]));
        if (v !== "lute" && [5, 7, 10, 12].includes(k)) b.add(faceZ(cyl(24e-4, 1e-3, 8)), "paint.white", { p: [0, y + (fretY(k - 1) - y) / 2, fz + 52e-4 + lift] });
      }
      bx(b, s.nutW + 4e-3, 4e-3, 5e-3, "paint.white", [0, nutY + 2e-3, fz + 6e-3 + lift], 1e-3);
      const hd = b.at({ p: [0, nutY + 4e-3, fz - 4e-3 + lift], r: [v === "lute" ? -1.25 : -0.12, 0, 0] });
      const hl = s.head;
      const hwid = s.nutW / 2 + 0.012;
      if (v === "lute") {
        hd.add(extrude(polyShape4(s.nutW / 2 + 4e-3, 0, s.nutW / 2 - 4e-3, hl), 0.03, { bevel: 4e-3 }), neckM, { p: [0, 0, -0.01] });
        for (let i = 0; i < 6; i++) {
          const y = 0.025 + i * 0.024;
          const sd = i % 2 ? 1 : -1;
          hd.add(rod([-sd * 0.02, y, -0.012], [sd * 0.045, y, -0.012], 3e-3, 3e-3, 6), "wood.dark");
          hd.add(ellipsoid(8e-3, 0.012, 4e-3, 8, 6), "wood.dark", { p: [sd * 0.05, y, -0.012] });
        }
      } else {
        const sh = smoothPath([[-hwid + 6e-3, 0], [hwid - 6e-3, 0], [hwid, hl * 0.3], [hwid + 3e-3, hl * 0.85], [hwid - 8e-3, hl], [0, hl * 0.96], [-hwid + 8e-3, hl], [-hwid - 3e-3, hl * 0.85], [-hwid, hl * 0.3], [-hwid + 6e-3, 0]], 3).slice(0, -1);
        const shp = new Shape();
        sh.forEach(([x, y], i) => i ? shp.lineTo(x, y) : shp.moveTo(x, y));
        shp.closePath();
        hd.add(extrude(shp, 0.014, { bevel: 3e-3, curveSegs: 3 }), v === "banjo" ? fbM : neckM);
        const nPeg = v === "banjo" ? 4 : s.courses * (s.double ? 2 : 1);
        const per = Math.ceil(nPeg / 2);
        for (let i = 0; i < nPeg; i++) {
          const sd = i < per ? -1 : 1;
          const y = hl * (0.28 + 0.6 * (i % per + 0.5) / per);
          hd.add(rod([sd * (hwid - 4e-3), y, 0], [sd * (hwid + 0.022), y, 0], 22e-4, 22e-4, 6), "metal.chrome");
          hd.add(ellipsoid(35e-4, 8e-3, 6e-3, 8, 6), "plastic.white", { p: [sd * (hwid + 0.026), y, 0] });
          hd.add(faceZ(cyl(35e-4, 4e-3, 10)), "metal.chrome", { p: [sd * (hwid - 0.01), y, 6e-3] });
        }
      }
      if (v === "banjo") {
        const y5 = fretY(5);
        b.add(rod([-wAt(y5) / 2 + 2e-3, y5, fz + lift - 4e-3], [-wAt(y5) / 2 - 0.02, y5, fz + lift - 4e-3], 22e-4, 22e-4, 6), "metal.chrome");
        b.add(ellipsoid(35e-4, 8e-3, 6e-3, 8, 6), "plastic.white", { p: [-wAt(y5) / 2 - 0.024, y5, fz + lift - 4e-3] });
      }
      L.ends.forEach(([a, e], i) => {
        const offs = s.double ? [-11e-4, 11e-4] : [0];
        for (const o of offs) b.add(rod([a[0] + o, a[1], a[2]], [e[0] + o, e[1], e[2]], 6e-4, 6e-4, 4), strM);
        const t = (strumY - a[1]) / (e[1] - a[1]);
        b.mark(`string${i}`, [lerp(a[0], e[0], t), strumY, lerp(a[2], e[2], t)], aim([0, 0, 1]));
      });
      vibe(b, 35e-4, L.ends[0][0]);
      b.mark("neck", [0, fretY(3), fz - 0.01 + lift], gripRot([0, 1, 0], [0, 0, 1]));
      b.mark("body", [0, strumY, fz + 0.012], aim([0, 0, 1]));
      b.mark("strap", [0, 0, 0], aim([0, -1, 0]));
      b.add(cyl(4e-3, 6e-3, 10), "metal.chrome", { p: [0, -2e-3, v === "banjo" ? 0 : 0] });
    }
  },
  // ============================================================ accordion
  accordion: {
    desc: "Piano accordion standing on its base, 45 cm tall, front (+Z) to the audience, player behind (-Z): lacquered treble box at -X with a chrome grille and a 26-key piano keyboard on its outer side (keys face -X), pleated bellows, bass box at +X with a grid of 48 bass buttons and the leather bass strap, two shoulder straps looping behind. Concertina variant: small hexagonal ends (16 cm) with buttons and hand straps on both ends. Parts key0..N (key0 = top), bellows (scaled) and bassBox (moves). States bellows 0..1 (compressed..open), key (index of the pressed key). Anchors gripL (bass strap, player left), gripR (keyboard, player right), straps (shoulder straps)",
    category: "music",
    tags: ["accordion", "concertina", "squeezebox", "bellows", "folk", "street musician", "polka", "tango", "music lesson"],
    variants: ["piano", "concertina"],
    slots: { body: "lacquer.red", bellows: "fabric.dark", trim: "metal.chrome", keys: "plastic.white", straps: "leather" },
    anchors: ["gripL", "gripR", "straps"],
    budget: "medium",
    states: {
      bellows: {
        desc: "bellows opening 0 (closed) .. 1 (fully drawn, ~+20 cm)",
        default: 0.3,
        range: [0, 1],
        apply: (obj, v, api) => {
          const cfg = accCfg(api.variant);
          const w = cfg.w0 + Number(v) * cfg.dw;
          const bl = obj.getObjectByName("bellows");
          const bb = obj.getObjectByName("bassBox");
          if (bl) bl.scale.x = w + 0.012;
          if (bb) bb.position.x = cfg.xt + w;
        }
      },
      key: {
        desc: "index of the pressed key / button (-1 none)",
        default: -1,
        range: [-1, 25],
        apply: (obj, v, api) => {
          var _a;
          const k = Math.round(Number(v));
          const conc = api.variant === "concertina";
          for (let i = 0; i < 26; i++) {
            const o = obj.getObjectByName(`key${i}`);
            if (!o) continue;
            const p0 = (_a = o.userData).p0 ?? (_a.p0 = o.position.toArray());
            const d = i === k ? conc ? i < 10 ? 3e-3 : -3e-3 : -4e-3 : 0;
            o.position.set(p0[0] + (conc ? d : 0), p0[1], p0[2] + (conc ? 0 : d));
          }
        }
      }
    },
    gallery: { open: { state: { bellows: 1, key: 9 } }, concertina: { variant: "concertina" }, concertinaOpen: { variant: "concertina", state: { bellows: 1 } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const cfg = accCfg(v);
      const body = c.m("body");
      const trim = c.m("trim");
      const strapM = c.m("straps");
      const w0 = cfg.w0 + 0.3 * cfg.dw;
      const nf = cfg.folds * 2;
      const per = (u, inset) => cfg.perim(u, inset);
      const bel = surface(cfg.perimSeg, nf, (u, w) => {
        const j = Math.round(w * nf);
        const [y, z] = per(u, j % 2 ? 0.012 : 0);
        return [w, y, z];
      }, { closedU: true, flip: cfg.flip });
      tint(bel, (x) => Math.round(x * nf) % 2 ? 0.55 : 1);
      const bp = b.part("bellows", { p: [cfg.xt - 6e-3, 0, 0] });
      bp.add(bel, c.m("bellows"));
      if (v === "piano") {
        const H = 0.45;
        const D = 0.2;
        const tx = cfg.xt - 0.06;
        bx(b, 0.12, H, D, body, [tx, H / 2, 0], 0.012);
        bx(b, 0.124, 0.012, D + 4e-3, trim, [tx, H - 4e-3, 0], 4e-3);
        bx(b, 0.124, 0.012, D + 4e-3, trim, [tx, 6e-3, 0], 4e-3);
        bx(b, 0.032, 0.36, 4e-3, trim, [tx + 0.041, H / 2, D / 2 + 1e-3], 3e-3);
        for (let i = 0; i < 16; i++) b.add(cbox(0.022, 6e-3, 2e-3, 1e-3), "ink", { p: [tx + 0.041, H / 2 + 0.16 - i * 0.0213, D / 2 + 3e-3] });
        for (let i = 0; i < 5; i++) b.add(cbox(0.012, 6e-3, 0.016, 2e-3), "plastic.white", { p: [tx - 0.03 + i * 0.016, H + 3e-3, D / 2 - 0.03] });
        const kz = D / 2;
        bx(b, 0.088, 0.4, 6e-3, "lacquer.black", [tx - 0.014, H / 2, kz + 1e-3], 2e-3);
        const BL = [false, true, false, true, false, false, true, false, true, false, true, false];
        let wi = -1;
        const kh = 0.025;
        for (let i = 0; i < 26; i++) {
          const blk = BL[(i + 5) % 12];
          if (!blk) wi++;
          const y = H - 0.035 - (blk ? wi + 1 : wi + 0.5) * kh + (blk ? kh / 2 : 0);
          const kp = b.part(`key${i}`, { p: [tx - 0.015, y, kz + 4e-3] });
          if (blk) kp.add(rbox(0.05, kh * 0.55, 0.012, 2e-3), "lacquer.black", { p: [0.016, 0, 6e-3] });
          else kp.add(rbox(0.084, kh - 2e-3, 8e-3, 15e-4), c.m("keys"), { p: [-1e-3, 0, 2e-3] });
        }
        const bb = b.part("bassBox", { p: [cfg.xt + w0, 0, 0] });
        bb.add(rbox(0.1, H, D, 0.012), body, { p: [0.05, H / 2, 0] });
        bb.add(rbox(0.104, 0.012, D + 4e-3, 4e-3), trim, { p: [0.05, H - 4e-3, 0] });
        bb.add(rbox(0.104, 0.012, D + 4e-3, 4e-3), trim, { p: [0.05, 6e-3, 0] });
        bb.add(rbox(6e-3, 0.36, 0.11, 3e-3), "lacquer.black", { p: [0.1, H / 2, 0.035] });
        for (let r = 0; r < 12; r++)
          for (let k = 0; k < 4; k++) bb.add(cyl(42e-4, 6e-3, 6).rotateZ(-PI / 2), r % 4 === 1 && k === 1 ? "paint.accent" : c.m("keys"), { p: [0.101, H / 2 + 0.165 - r * 0.03, 2e-3 + k * 0.022 + r % 2 * 0.011] });
        bb.add(sweep([[0.098, H - 0.04, -0.045], [0.112, H - 0.08, -0.05], [0.116, H / 2, -0.052], [0.112, 0.08, -0.05], [0.098, 0.04, -0.045]], () => [3e-3, 0.016], { seg: 16, radial: 8, up: [1, 0, 0] }), strapM);
        bb.mark("gripL", [0.12, H / 2, -0.05], gripRot([0, 1, 0], [1, 0, 0]));
        const zb = -D / 2;
        for (const x of [tx - 0.035, tx + 0.035]) {
          b.add(sweep([[x, H - 0.026, zb + 4e-3], [x, H - 0.05, zb - 0.01], [x, 0.3, zb - 0.017], [x, 0.14, zb - 0.014], [x, 0.04, zb - 6e-3], [x, 0.026, zb + 4e-3]], () => [0.016, 32e-4], { seg: 24, radial: 8, up: [1, 0, 0] }), strapM);
          for (const y of [H - 0.034, 0.032]) b.add(cbox(0.038, 0.012, 6e-3, 2e-3), trim, { p: [x, y, zb - 5e-4] });
        }
        b.mark("straps", [tx, 0.3, zb - 0.02], aim([0, 0, -1]));
        b.mark("gripR", [tx - 0.022, H / 2, kz + 0.02], gripRot([0, 1, 0], [0, 0, 1]));
      } else {
        const R = cfg.R;
        const hex = (r) => {
          const sh = new Shape();
          for (let i = 0; i < 6; i++) {
            const a = i / 6 * TAU;
            const p = [Math.cos(a) * r, Math.sin(a) * r];
            if (i) sh.lineTo(p[0], p[1]);
            else sh.moveTo(p[0], p[1]);
          }
          sh.closePath();
          return sh;
        };
        const cy = cfg.cy;
        const end = (bb2, x, sgn, k0) => {
          bb2.add(extrude(hex(R), 0.045, { bevel: 4e-3, curveSegs: 1 }).rotateY(PI / 2), body, { p: [x, cy, 0] });
          bb2.add(extrude(hex(R * 0.86), 4e-3, { bevel: 1e-3, bevelSegs: 1, curveSegs: 1 }).rotateY(PI / 2), trim, { p: [x + sgn * 0.0245, cy, 0] });
          for (let i = 0; i < 10; i++) {
            const ry = cy + (Math.floor(i / 5) ? 0.032 : 2e-3);
            const rz = (i % 5 - 2) * 0.021 + (Math.floor(i / 5) ? 0.0105 : 0) - 5e-3;
            bb2.add(torus(58e-4, 13e-4, 5, 14).rotateY(PI / 2), trim, { p: [x + sgn * 0.0268, ry, rz] });
            const kp = bb2.part(`key${k0 + i}`, { p: [x + sgn * 0.027, ry, rz] });
            kp.add(lathe([[0, 0], [44e-4, 0], [45e-4, 6e-3], [35e-4, 82e-4], [0, 86e-4]], 12, 50).rotateZ(-sgn * PI / 2), c.m("keys"));
          }
          bb2.add(rbox(0.012, 0.014, 0.11, 4e-3), "wood.dark", { p: [x + sgn * 0.03, cy - 0.05, 0] });
          bb2.add(sweep([[x + sgn * 0.034, cy - 0.046, -0.054], [x + sgn * 0.05, cy - 0.04, -0.035], [x + sgn * 0.055, cy - 0.037, 0], [x + sgn * 0.05, cy - 0.04, 0.035], [x + sgn * 0.034, cy - 0.046, 0.054]], () => [3e-3, 0.011], { seg: 16, radial: 8, up: [1, 0, 0] }), strapM);
        };
        end(b, cfg.xt - 0.0225, -1, 0);
        const bb = b.part("bassBox", { p: [cfg.xt + w0, 0, 0] });
        end(bb, 0.0225, 1, 10);
        bb.mark("gripL", [0.07, cy, 0], gripRot([0, 0, 1], [1, 0, 0]));
        b.mark("gripR", [cfg.xt - 0.07, cy, 0], gripRot([0, 0, 1], [-1, 0, 0]));
        b.mark("straps", [cfg.xt - 0.07, cy - 0.02, 0], aim([-1, 0, 0]));
      }
    }
  },
  // ============================================================ harp
  harp: {
    desc: "Harp in the XY plane, strings face the audience (+Z), player sits at -X behind the soundbox: concert pedal harp (1.8 m: pedestal base with 7 brass pedals, carved column with a gilded crown, curved neck with tuning pins, tapering soundbox, 47 strings coloured C red and F black) or lever harp (90 cm, 34 strings, small feet). Strings string0..N (longest / lowest first) are pluck points; state pluck shows a glowing vibration spindle on that string. Anchors stringN, base, seat (player spot, facing the harp)",
    category: "music",
    tags: ["harp", "pedal harp", "lever harp", "celtic harp", "strings", "orchestra", "music lesson", "fantasy", "concert hall"],
    variants: ["concert", "lever"],
    slots: { wood: "wood.mid", gilt: "metal.gold", soundboard: "wood.light", strings: "fabric.light" },
    anchors: ["string0", "base", "seat"],
    budget: "large",
    states: {
      pluck: {
        desc: "index of the plucked string (-1 none): glowing vibration spindle on it",
        default: -1,
        range: [-1, 46],
        apply: (obj, v, api) => placeString(obj, harpLayout(api.variant).ends, Math.round(Number(v)))
      }
    },
    gallery: { plucked: { state: { pluck: 20 } }, lever: { variant: "lever" } },
    build(c) {
      const b = c.b;
      const lever = c.variant === "lever";
      const k = lever ? 0.5 : 1;
      const H = harpLayout(c.variant);
      const hb = b.at({ s: k });
      const wood = c.m("wood");
      const gilt = c.m("gilt");
      if (lever) {
        bx(hb, 0.8, 0.08, 0.36, wood, [0.02, 0.1, 0], 0.02);
        for (const [x, z] of [[-0.3, 0.13], [-0.3, -0.13], [0.34, 0.13], [0.34, -0.13]]) hb.add(lathe([[0, 0], [0.04, 0], [0.032, 0.07], [0, 0.07]], 12, 40), "wood.dark", { p: [x, 0, z] });
      } else {
        const bg = rbox(0.86, 0.14, 0.42, 0.03);
        hb.add(bg, wood, { p: [0.02, 0.07, 0] });
        hb.add(rbox(0.9, 0.02, 0.46, 8e-3), "wood.dark", { p: [0.02, 0.145, 0] });
        hb.add(rbox(0.87, 0.012, 0.43, 4e-3), gilt, { p: [0.02, 0.124, 0] });
        for (let i = 0; i < 7; i++) {
          const sd = i < 3 ? -1 : 1;
          const x = sd < 0 ? -0.2 + i * 0.12 : -0.26 + (i - 3) * 0.12;
          hb.add(rbox(0.03, 0.016, 0.07, 5e-3), "metal.brass", { p: [x, 0.04, sd * 0.23] });
        }
        for (const [x, z] of [[-0.35, 0.17], [-0.35, -0.17], [0.4, 0.17], [0.4, -0.17]]) hb.add(sphere(0.03, 10, 6).scale(1, 0.5, 1), "metal.brass", { p: [x, 0.01, z] });
        for (const sd of [-1, 1]) {
          hb.add(rbox(0.7, 0.07, 0.012, 6e-3), "wood.dark", { p: [0.02, 0.07, sd * 0.211] });
          hb.add(rbox(0.66, 0.05, 6e-3, 4e-3), wood, { p: [0.02, 0.07, sd * 0.217] });
        }
      }
      const A = H.A;
      const Bt = H.Bt;
      hb.add(sweep([[A[0] + 0.03, A[1] - 0.08, 0], A, Bt], (t) => [lerp(0.2, 0.07, t), lerp(0.11, 0.04, t)], { seg: 20, radial: 18, up: [0, 0, 1], curve: "linear" }), c.m("soundboard"));
      hb.add(sweep([H.sb(0), H.sb(1)], 0.012, { seg: 4, radial: 8, curve: "linear" }), "wood.dark");
      const cx = 0.36;
      const colG = lathe([[0, 0.14], [0.05, 0.14], [0.045, 0.2], [0.032, 0.26], [0.03, 1.55], [0.036, 1.62], [0, 1.62]], 20, 50);
      tint(colG, (x, _y, z) => Math.floor((Math.atan2(z, x) + PI) / TAU * 12) % 2 ? 0.85 : 1);
      hb.add(colG, wood, { p: [cx, 0, 0] });
      hb.add(lathe([[0, 0], [0.05, 0], [0.06, 0.04], [0.045, 0.08], [0.06, 0.12], [0.03, 0.17], [0, 0.18]], 20, 40), gilt, { p: [cx, 1.6, 0] });
      hb.add(lathe([[0, 0], [0.056, 0], [0.056, 0.05], [0, 0.05]], 20, 40), gilt, { p: [cx, 0.14, 0] });
      hb.add(sweep(H.neck.map(([x, y]) => [x, y, 0]), () => [0.032, 0.045], { seg: 36, radial: 12, up: [0, 0, 1] }), wood);
      hb.add(sweep(H.neck.map(([x, y]) => [x, y + 0.046, 0]), 6e-3, { seg: 36, radial: 6 }), gilt);
      const colours = H.colour.map((cc) => cc === 1 ? "lacquer.red" : cc === 2 ? "ink" : c.m("strings"));
      H.ends.forEach(([a, e], i) => {
        const A2 = [a[0] / k, a[1] / k, 0];
        const E2 = [e[0] / k, e[1] / k, 0];
        hb.add(rod(A2, E2, 12e-4 + (1 - i / H.ends.length) * 8e-4, void 0, 6), colours[i]);
        hb.add(sphere(42e-4, 6, 4).scale(1, 0.6, 1), "ceramic.white", { p: [A2[0], A2[1] - 1e-3, 0] });
        if (lever) {
          hb.add(rod([E2[0] - 6e-3, E2[1] + 0.02, 0.012], [E2[0] - 6e-3, E2[1] - 4e-3, 0.012], 42e-4, 42e-4, 6), gilt);
          hb.add(cbox(0.011, 0.046, 7e-3, 3e-3), gilt, { p: [E2[0] - 1e-3, E2[1] - 0.022, 0.019], r: [0, 0, i % 7 === 0 ? 0 : 0.32] });
        }
        hb.add(rod([E2[0], E2[1] + 0.012, 0.02], [E2[0], E2[1] + 0.012, 0.042], 22e-4, 22e-4, 5), "metal.chrome");
        const m = H.pluck[i];
        b.mark(`string${i}`, m, aim([0, 0, 1]));
      });
      vibe(b, 0.016 * (lever ? 0.7 : 1), H.ends[0][0]);
      b.mark("base", [0, 0, 0]);
      b.mark("seat", [lever ? -0.45 : -0.75, 0.48, 0], aim([1, 0, 0]));
    }
  },
  // ============================================================ metronome
  metronome: {
    desc: "Metronome: classic wooden pyramid (22 cm, dark recessed front panel with a brass tempo scale, steel pendulum with a sliding brass weight, winding key on the side) or a digital desktop metronome (wedge body with a sloped screen showing the tempo, beat LEDs, buttons, a big tempo dial and speaker grille). Part pendulum swings with state tick (-1..1; drive it with sin(time * PI * tempo / 60) while running), part weight slides with tempo (40..208 BPM, faster = lower). State running is a flag for your animation loop; the digital beat LED lights while |tick| > 0.5. Anchors weight (slide grip, moves with the pendulum), top",
    category: "music",
    tags: ["metronome", "tempo", "bpm", "tuner", "practice", "music lesson", "rhythm game", "pendulum", "practice room"],
    variants: ["pyramid", "digital"],
    slots: { body: "wood.mid", panel: "lacquer.black", metal: "metal.brass" },
    anchors: ["weight", "top"],
    budget: "held",
    states: {
      running: { desc: "running flag (drive tick from your loop while true)", default: false, apply: () => {
      } },
      tempo: {
        desc: "beats per minute 40..208: sets the weight height (faster = closer to the pivot)",
        default: 100,
        range: [40, 208],
        apply: (obj, v) => {
          const w = obj.getObjectByName("weight");
          if (w) w.position.y = lerp(0.15, 0.06, (Math.min(208, Math.max(40, Number(v))) - 40) / 168);
        }
      },
      tick: {
        desc: "pendulum swing -1..1 (side to side); digital: beat LED on while |tick| > 0.5",
        default: 0,
        range: [-1, 1],
        apply: (obj, v) => {
          const p = obj.getObjectByName("pendulum");
          if (p) p.rotation.z = -0.42 * Number(v);
          setVis(obj, "beatOn", Math.abs(Number(v)) > 0.5);
          setVis(obj, "beatOff", Math.abs(Number(v)) <= 0.5);
        }
      }
    },
    gallery: { swing: { state: { running: true, tempo: 180, tick: 0.5 } }, digital: { variant: "digital", state: { tick: 1 } } },
    build(c) {
      const b = c.b;
      if (c.variant === "digital") {
        const plast = c.m("body", "plastic.dark");
        const W = 0.1;
        const zf0 = 0.036;
        const zf1 = 0.012;
        const Ht = 0.046;
        const prof = new Shape();
        prof.moveTo(0.036, 9e-3);
        prof.lineTo(-zf0, 9e-3);
        prof.lineTo(-zf1, Ht);
        prof.lineTo(0.036, Ht);
        prof.closePath();
        b.add(extrude(prof, W - 8e-3, { bevel: 4e-3, bevelSegs: 2, curveSegs: 1 }).rotateY(PI / 2), plast);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(6e-3, 62e-4, 10), "rubber.black", { p: [sx * 0.038, 0, sz * 0.026] });
        const tilt = Math.atan2(zf0 - zf1, Ht - 9e-3);
        const hb = b.at({ p: [0, (Ht + 9e-3) / 2 + 4e-3 * Math.sin(tilt), (zf0 + zf1) / 2 + 4e-3 * Math.cos(tilt)], r: [-tilt, 0, 0] });
        hb.add(rbox(0.086, 0.04, 2e-3, 3e-3), c.m("body", "plastic.secondary"), { p: [0, 0, -6e-4] });
        labelPlate(hb.at({ p: [-0.012, 6e-3, 5e-4] }), { w: 0.05, h: 0.02, text: "120 BPM", bg: "#7fd8ff", fg: "#11223a", plate: "plastic.dark", t: 2e-3 });
        hb.part("beatOn", { p: [0.026, 0.011, 12e-4] }).add(sphere(32e-4, 10, 6).scale(1, 1, 0.6), "glow.bad");
        hb.part("beatOff", { p: [0.026, 0.011, 12e-4] }).add(sphere(32e-4, 10, 6).scale(1, 1, 0.6), "plastic.grey");
        for (let i = 1; i < 4; i++) hb.add(sphere(26e-4, 8, 5).scale(1, 1, 0.6), "plastic.grey", { p: [0.026, 0.011 - i * 75e-4, 12e-4] });
        for (let i = 0; i < 4; i++) hb.add(rbox(9e-3, 55e-4, 3e-3, 15e-4), i === 3 ? "paint.accent" : "plastic.white", { p: [-0.031 + i * 0.013, -0.0125, 12e-4] });
        const dial = b.at({ p: [0.024, Ht + 2e-3, 0.012] });
        dial.add(lathe([[0, 0], [0.016, 0], [0.0165, 4e-3], [0.015, 0.011], [0.013, 0.013], [0, 0.0135]], 24, 40), "plastic.grey");
        for (let i = 0; i < 20; i++) {
          const a2 = i / 20 * TAU;
          dial.add(cbox(14e-4, 9e-3, 2e-3, 5e-4), "plastic.dark", { p: [Math.cos(a2) * 0.0162, 7e-3, Math.sin(a2) * 0.0162], r: [0, -a2, 0] });
        }
        dial.add(cbox(18e-4, 8e-4, 9e-3, 3e-4), "paint.white", { p: [0, 0.0137, 7e-3] });
        for (let i = 0; i < 6; i++) b.add(cbox(0.03, 14e-4, 28e-4, 6e-4), "ink", { p: [-0.022, Ht + 42e-4, 0.026 - i * 62e-4] });
        const wp = hb.part("pendulum");
        wp.part("weight").mark("weight", [0, 0, 0]);
        hb.mark("weightBtn", [0, -0.0125, 4e-3]);
        b.mark("top", [0, Ht + 4e-3, 0], aim([0, 1, 0]));
        return;
      }
      const bodyM = c.m("body");
      const metal = c.m("metal");
      const y0 = 0.02;
      const Hh = 0.2;
      const hwB = 0.05;
      const hwT = 0.016;
      const hw = (y) => lerp(hwB, hwT, (y - y0) / Hh);
      bx(b, 0.13, 0.02, 0.12, c.m("body", "wood.dark"), [0, 0.01, 0], 4e-3);
      const pyr = cyl(hwB * Math.SQRT2, Hh, 4, hwT * Math.SQRT2).rotateY(PI / 4).toNonIndexed();
      pyr.computeVertexNormals();
      grain(pyr, { axis: "y", scale: 30, strength: 0.12 });
      b.add(pyr, bodyM, { p: [0, y0, 0] });
      b.add(cyl(hwT * Math.SQRT2 + 2e-3, 0.012, 4, 2e-3).rotateY(PI / 4).toNonIndexed(), c.m("body", "wood.dark"), { p: [0, y0 + Hh, 0] });
      const phi = Math.atan((hwB - hwT) / Hh);
      const face = (y, out = 0) => [0, y + out * Math.sin(phi), hw(y) + out * Math.cos(phi)];
      const pan = new Shape();
      pan.moveTo(-0.032, -0.07);
      pan.lineTo(0.032, -0.07);
      pan.lineTo(0.01, 0.075);
      pan.lineTo(-0.01, 0.075);
      pan.closePath();
      b.add(extrude(pan, 2e-3, { bevel: 8e-4, bevelSegs: 1 }), c.m("panel"), { p: face(0.12, 6e-4), r: [-phi, 0, 0] });
      b.add(rbox(0.012, 0.12, 16e-4, 6e-4), metal, { p: face(0.13, 22e-4), r: [-phi, 0, 0] });
      for (let i = 0; i < 9; i++) b.add(cbox(9e-3, 12e-4, 1e-3, 3e-4), "ink", { p: face(0.08 + i * 0.012, 32e-4), r: [-phi, 0, 0] });
      const pv = face(0.055, 5e-3);
      b.add(faceZ(cyl(6e-3, 6e-3, 14)), metal, { p: [pv[0], pv[1], pv[2] - 5e-3], r: [-phi, 0, 0] });
      const pd = b.part("pendulum", { p: pv, r: [-phi, 0, 0] });
      pd.add(rod([0, -0.012, 0], [0, 0.178, 0], 16e-4, 16e-4, 6), "metal.steel");
      pd.add(sphere(3e-3, 8, 6), "metal.steel", { p: [0, 0.178, 0] });
      const wt = pd.part("weight", { p: [0, 0.12, 0] });
      wt.add(extrude(polyShape4(95e-4, -9e-3, 6e-3, 9e-3), 7e-3, { bevel: 15e-4, bevelSegs: 1 }), metal);
      wt.mark("weight", [0, 0, 6e-3], gripRot([0, 1, 0], [0, 0, 1]));
      const kx = hw(0.07);
      b.add(rod([kx - 2e-3, 0.07, 0], [kx + 0.011, 0.07, 0], 22e-4, 22e-4, 8), metal);
      b.add(cyl(4e-3, 3e-3, 12).rotateZ(-PI / 2), metal, { p: [kx + 15e-4, 0.07, 0] });
      b.add(cyl(34e-4, 4e-3, 10).rotateZ(-PI / 2), metal, { p: [kx + 0.01, 0.07, 0] });
      for (const s of [-1, 1]) b.add(ellipsoid(18e-4, 85e-4, 62e-4, 10, 6), metal, { p: [kx + 0.012, 0.07 + s * 85e-4, 0] });
      b.mark("top", [0, y0 + Hh + 0.012, 0], aim([0, 1, 0]));
    }
  },
  // ============================================================ puppets
  handPuppet: {
    desc: "Glove hand puppet, 35 cm, standing on its open sleeve: felt body that fits over the hand (hem band, collar), little arms with mitten hands and a head with an opening mouth (part jaw). Variants dragon (horns, teeth, back spikes), king (crown, beard, red robe with ermine collar), princess (long hair, tiara, pink dress), crocodile (long toothy snout), dog (floppy ears, tongue), striped sock puppet with button eyes, or a marionette (jointed figure on strings hanging from a wooden cross control). State mouth 0..1 opens the jaw. Anchors hand (insert point at the sleeve opening, +Y into the puppet; marionette: the cross handle), mouth (+Z out of the mouth), cross (marionette control)",
    category: "characters",
    tags: ["puppet", "hand puppet", "glove puppet", "sock puppet", "marionette", "dragon", "king", "princess", "crocodile", "dog", "puppet show", "storytelling", "kids"],
    variants: ["dragon", "king", "princess", "crocodile", "dog", "sock", "marionette"],
    slots: { body: "foliage.leaf", skin: "skin.light", accent: "fabric.accent", hair: "hair.blond" },
    anchors: ["hand", "mouth"],
    budget: "character",
    states: {
      mouth: {
        desc: "mouth opening 0 (closed) .. 1 (wide open); animate with speech",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const j = obj.getObjectByName("jaw");
          if (j) j.rotation.x = 0.6 * Number(v);
        }
      }
    },
    gallery: {
      talking: { state: { mouth: 1 } },
      king: { variant: "king", state: { mouth: 0.5 } },
      princess: { variant: "princess" },
      crocodile: { variant: "crocodile", state: { mouth: 0.55 } },
      dog: { variant: "dog", state: { mouth: 0.6 } },
      sock: { variant: "sock", state: { mouth: 0.8 } },
      marionette: { variant: "marionette" }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const skin = c.m("skin");
      const acc = c.m("accent");
      const eyes = (bb, p, dx, r, look = "eye.white") => {
        for (const s of [-1, 1]) {
          bb.add(sphere(r, 12, 8), look, { p: [p[0] + s * dx, p[1], p[2]] });
          bb.add(sphere(r * 0.48, 8, 6), "ink", { p: [p[0] + s * dx, p[1] + r * 0.1, p[2] + r * 0.62] });
        }
      };
      if (v === "marionette") {
        const cloth2 = c.m("body", "fabric.secondary");
        for (const s of [-1, 1]) {
          b.add(ellipsoid(0.022, 0.016, 0.032, 10, 6), "leather", { p: [s * 0.03, 0.014, 8e-3] });
          b.add(rod([s * 0.03, 0.022, 0], [s * 0.031, 0.068, 2e-3], 0.011, 0.012, 10), "fabric.dark");
          b.add(sphere(0.0125, 10, 8), "wood.light", { p: [s * 0.031, 0.074, 3e-3] });
          b.add(rod([s * 0.031, 0.08, 2e-3], [s * 0.032, 0.13, 0], 0.012, 0.014, 10), "fabric.dark");
          b.add(rod([s * 0.07, 0.25, 0], [s * 0.084, 0.2, 6e-3], 0.011, 0.01, 8), cloth2);
          b.add(sphere(0.0105, 10, 8), "wood.light", { p: [s * 0.086, 0.195, 8e-3] });
          b.add(rod([s * 0.088, 0.19, 0.01], [s * 0.095, 0.158, 0.019], 95e-4, 8e-3, 8), cloth2);
          b.add(ellipsoid(0.012, 0.016, 9e-3, 10, 8), skin, { p: [s * 0.097, 0.142, 0.022], r: [0.2, 0, s * 0.15] });
          b.add(torus(3e-3, 8e-4, 4, 8).rotateY(PI / 2), "metal.steel", { p: [s * 0.096, 0.163, 0.019] });
        }
        b.add(lathe([[0, 0.11], [0.06, 0.11], [0.058, 0.14], [0.05, 0.2], [0.065, 0.25], [0.04, 0.265], [0, 0.27]], 18, 50), cloth2);
        b.add(ring(0.054, 7e-3, 20, 5), "leather", { p: [0, 0.17, 0] });
        b.add(rod([0, 0.26, 0], [0, 0.285, 0], 0.016, 0.016, 10), skin);
        b.add(sphere(0.045, 16, 12), skin, { p: [0, 0.32, 0] });
        eyes(b, [0, 0.33, 0.038], 0.016, 8e-3);
        b.add(sphere(8e-3, 8, 6), "blush", { p: [0, 0.318, 0.046] });
        b.add(lathe([[0, 0], [0.046, 0], [0.05, 8e-3], [0.03, 0.04], [8e-3, 0.08], [0, 0.082]], 16, 40), acc, { p: [0, 0.345, -4e-3], r: [-0.25, 0, 0] });
        b.add(sphere(8e-3, 8, 6), "paint.white", { p: [0, 0.43, -0.03] });
        const jaw = b.part("jaw", { p: [0, 0.3, 0] });
        jaw.add(ellipsoid(0.03, 0.012, 0.03, 12, 6), skin, { p: [0, -6e-3, 0.022] });
        jaw.add(ellipsoid(0.022, 3e-3, 0.02, 10, 4), "mouth.dark", { p: [0, 4e-3, 0.026] });
        jaw.add(ellipsoid(0.02, 0.012, 0.012, 10, 6), c.m("hair", "hair.brown"), { p: [0, -0.012, 0.042] });
        const cy = 0.72;
        bx(b, 0.26, 0.016, 0.022, "wood.light", [0, cy, 0], 4e-3);
        bx(b, 0.022, 0.016, 0.2, "wood.light", [0, cy + 0.016, 0], 4e-3);
        b.add(torus(0.012, 25e-4, 5, 14), "metal.steel", { p: [0, cy + 0.035, 0] });
        const str = "fabric.light";
        const ends = [
          [[-0.12, cy - 5e-3, 0], [-0.096, 0.166, 0.019]],
          [[0.12, cy - 5e-3, 0], [0.096, 0.166, 0.019]],
          [[-0.03, cy - 5e-3, 0], [-0.04, 0.33, 0]],
          [[0.03, cy - 5e-3, 0], [0.04, 0.33, 0]],
          [[0, cy + 0.01, -0.09], [0, 0.24, -0.04]],
          [[0, cy + 0.01, 0.09], [0.03, 0.13, 0.014]]
        ];
        for (const [a, e] of ends) b.add(rod(a, e, 9e-4, 9e-4, 6), str);
        b.add(rod([0, cy + 0.01, 0.09], [-0.03, 0.13, 0.014], 9e-4, 9e-4, 6), str);
        for (const [a] of ends) b.add(sphere(28e-4, 6, 4), "metal.steel", { p: a });
        b.mark("hand", [0, cy + 0.02, 0], gripRot([0, 0, 1], [0, 1, 0]));
        b.mark("cross", [0, cy, 0], aim([0, 1, 0]));
        b.mark("mouth", [0, 0.3, 0.05], aim([0, 0, 1]));
        return;
      }
      const bodyLook = v === "king" ? "fabric.velvet" : v === "princess" ? "food.strawberry" : v === "dog" ? "paper.kraft" : v === "crocodile" ? "foliage.dark" : v === "sock" ? "fabric.light" : "foliage.leaf";
      const body = c.m("body", bodyLook);
      if (v === "sock") {
        const path = [[0, 0, 0], [0, 0.12, 0], [0, 0.2, 0.01], [0, 0.24, 0.05], [0, 0.25, 0.09]];
        b.add(sweep(path, (t) => lerp(0.046, 0.04, t), { seg: 20, radial: 18 }), body);
        for (const y of [0.022, 0.052, 0.082, 0.112]) {
          const r = lerp(0.046, 0.04, y / 0.27);
          b.add(wall(r - 3e-3, r + 19e-4, y - 85e-4, y + 85e-4, 36), acc);
        }
        b.add(ellipsoid(0.044, 0.026, 0.06, 16, 10), body, { p: [0, 0.262, 0.11] });
        b.add(ellipsoid(0.034, 4e-3, 0.045, 12, 4), "mouth.dark", { p: [0, 0.24, 0.118] });
        for (const s of [-1, 1]) {
          const ex = s * 0.021;
          const ez = 0.138;
          const dz = ez - 0.11;
          const ey = 0.262 + 0.026 * Math.sqrt(Math.max(0, 1 - (ex / 0.044) ** 2 - (dz / 0.06) ** 2));
          const n = new Vector3(ex / 0.044 ** 2, (ey - 0.262) / 0.026 ** 2, dz / 0.06 ** 2).normalize();
          const N = [n.x, n.y, n.z];
          const at = (d) => [ex + N[0] * d, ey + N[1] * d, ez + N[2] * d];
          b.add(alongDir(lathe([[0, 0], [0.0118, 0], [0.0124, 22e-4], [0.0105, 34e-4], [8e-3, 28e-4], [0, 28e-4]], 16, 40), at(-12e-4), N), "paint.white");
          for (const [hx, hz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
            const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), n);
            const o = new Vector3(hx * 28e-4, 0, hz * 28e-4).applyQuaternion(q);
            const c0 = at(22e-4);
            b.add(alongDir(cyl(11e-4, 12e-4, 6), [c0[0] + o.x, c0[1] + o.y, c0[2] + o.z], N), "ink");
          }
        }
        const jaw = b.part("jaw", { p: [0, 0.24, 0.05] });
        jaw.add(ellipsoid(0.042, 0.016, 0.058, 16, 8), body, { p: [0, -8e-3, 0.06] });
        jaw.add(ellipsoid(0.032, 4e-3, 0.044, 12, 4), "mouth.dark", { p: [0, 6e-3, 0.065] });
        jaw.add(ellipsoid(0.016, 4e-3, 0.022, 10, 4), "food.cherry", { p: [0, 9e-3, 0.072] });
        b.mark("hand", [0, 4e-3, 0], aim([0, 1, 0]));
        b.mark("mouth", [0, 0.24, 0.17], aim([0, 0, 1]));
        return;
      }
      b.add(lathe([[0, 0.06], [0.044, 0.058], [0.049, 4e-3], [0.056, 0], [0.06, 0.01], [0.064, 0.1], [0.07, 0.15], [0.058, 0.19], [0.032, 0.215], [0, 0.218]], 24, 60), body);
      b.add(ring(0.058, 7e-3, 24, 5), acc, { p: [0, 6e-3, 0] });
      const collar = ring(0.044, 0.01, 40, 5);
      deform(collar, (q) => {
        const a = Math.atan2(q.z, q.x);
        q.y *= 0.5;
        const k = 1 + 0.12 * Math.max(0, Math.cos(a * 8));
        q.x *= k;
        q.z *= k;
      });
      b.add(lathe([[0, 0.18], [0.04, 0.18], [0.038, 0.22], [0.034, 0.25], [0.03, 0.275], [0, 0.28]], 20, 50), v === "king" || v === "princess" ? skin : body);
      const collarLook = v === "king" ? "cotton" : acc;
      b.add(collar, collarLook, { p: [0, 0.2, 0] });
      if (v === "king") for (let i = 0; i < 8; i++) b.add(sphere(4e-3, 5, 3), "ink", { p: [Math.cos(i / 8 * TAU) * 0.05, 0.204, Math.sin(i / 8 * TAU) * 0.05] });
      const handLook = v === "king" || v === "princess" ? skin : body;
      for (const s of [-1, 1]) {
        b.add(sweep([[s * 0.05, 0.16, 0], [s * 0.085, 0.165, 0.015], [s * 0.105, 0.18, 0.04]], (t) => lerp(0.02, 0.016, t), { seg: 8, radial: 10 }), body);
        b.add(ellipsoid(0.016, 0.02, 0.014, 10, 8), handLook, { p: [s * 0.112, 0.19, 0.05], r: [0.4, 0, -s * 0.3] });
      }
      if (v === "dragon") b.add(ellipsoid(0.04, 0.05, 0.012, 12, 8), acc, { p: [0, 0.12, 0.058] });
      if (v === "king" || v === "princess") {
        b.add(ellipsoid(0.062, 0.058, 0.058, 18, 12), skin, { p: [0, 0.285, 0] });
        b.add(ellipsoid(0.03, 3e-3, 0.032, 12, 4), "mouth.dark", { p: [0, 0.257, 0.012] });
        eyes(b, [0, 0.3, 0.048], 0.022, 0.011);
        b.add(sphere(0.011, 10, 8), skin, { p: [0, 0.285, 0.06] });
        for (const s of [-1, 1]) b.add(sphere(9e-3, 8, 6).scale(1, 0.6, 0.4), "blush", { p: [s * 0.036, 0.275, 0.046] });
        const jaw = b.part("jaw", { p: [0, 0.262, -0.02] });
        jaw.add(ellipsoid(0.046, 0.024, 0.044, 16, 8), skin, { p: [0, -9e-3, 0.026] });
        jaw.add(ellipsoid(0.03, 3e-3, 0.03, 12, 4), "mouth.dark", { p: [0, 0.011, 0.03] });
        if (v === "princess") jaw.add(torus(0.011, 22e-4, 5, 12, PI).rotateZ(PI), "food.strawberry", { p: [0, 6e-3, 0.0725] });
        if (v === "king") {
          jaw.add(ellipsoid(0.048, 0.04, 0.03, 14, 8), c.m("hair", "hair.grey"), { p: [0, -0.03, 0.045] });
          b.add(ellipsoid(0.03, 8e-3, 0.012, 10, 6), c.m("hair", "hair.grey"), { p: [0, 0.272, 0.052] });
          const crown = b.at({ p: [0, 0.325, -4e-3] });
          crown.add(wall(0.05, 0.056, 0, 0.022, 28), "metal.gold");
          for (let i = 0; i < 6; i++) {
            const a = i / 6 * TAU;
            crown.add(lathe([[0, 0], [0.01, 0], [3e-3, 0.02], [0, 0.024]], 8, 0), "metal.gold", { p: [Math.cos(a) * 0.053, 0.02, Math.sin(a) * 0.053] });
            crown.add(sphere(42e-4, 8, 6), "metal.gold", { p: [Math.cos(a) * 0.053, 0.046, Math.sin(a) * 0.053] });
            crown.add(sphere(45e-4, 6, 4), i % 2 ? "food.cherry" : "glass.tinted", { p: [Math.cos(a) * 0.056, 0.011, Math.sin(a) * 0.056] });
          }
          crown.add(sphere(0.05, 14, 8).scale(1, 0.55, 1), "fabric.velvet", { p: [0, 8e-3, 0] });
        } else {
          const hair = c.m("hair");
          b.add(ellipsoid(0.066, 0.05, 0.062, 16, 10), hair, { p: [0, 0.31, -8e-3] });
          b.add(ellipsoid(0.062, 0.085, 0.028, 14, 10), hair, { p: [0, 0.25, -0.04] });
          for (const s of [-1, 1]) b.add(ellipsoid(0.018, 0.06, 0.022, 10, 8), hair, { p: [s * 0.058, 0.255, -4e-3] });
          const hc = [0, 0.31, -8e-3];
          const hr = [0.066, 0.05, 0.062];
          const ph = 0.82;
          const onHair = (a, lift) => [hc[0] + hr[0] * Math.cos(ph) * Math.sin(a) * lift, hc[1] + hr[1] * Math.sin(ph) * lift, hc[2] + hr[2] * Math.cos(ph) * Math.cos(a) * lift];
          const band = [];
          for (let i = 0; i <= 14; i++) band.push(onHair(lerp(-1.35, 1.35, i / 14), 1.015));
          b.add(sweep(band, () => [32e-4, 18e-4], { seg: 24, radial: 6, caps: "round" }), "metal.gold");
          const tp = onHair(0, 1);
          const tn = new Vector3(0, (tp[1] - hc[1]) / hr[1] ** 2, (tp[2] - hc[2]) / hr[2] ** 2).normalize();
          const tN = [0, tn.y * 0.6 + 0.4, tn.z * 0.6];
          b.add(alongDir(lathe([[0, 0], [8e-3, 0], [3e-3, 0.014], [0, 0.019]], 8, 0), tp, tN), "metal.gold");
          for (const s of [-1, 1]) b.add(alongDir(lathe([[0, 0], [5e-3, 0], [0, 0.011]], 6, 0), onHair(s * 0.45, 1), tN), "metal.gold");
          b.add(sphere(45e-4, 8, 6), "glass.tinted", { p: [tp[0], tp[1] + 6e-3, tp[2] + 4e-3] });
        }
        b.mark("mouth", [0, 0.26, 0.06], aim([0, 0, 1]));
      } else {
        const croc = v === "crocodile";
        const dog = v === "dog";
        const sl = croc ? 0.12 : dog ? 0.04 : 0.085;
        if (dog) {
          const hg = sphere(0.06, 22, 16);
          deform(hg, (q) => {
            const bump = 0.04 * Math.exp(-((q.y + 0.012) ** 2) / 8e-4 - q.x * q.x / 9e-4) * Math.max(0, q.z / 0.06) ** 2;
            q.z += bump;
          });
          b.add(hg, body, { p: [0, 0.29, -0.01] });
        } else {
          b.add(sphere(0.052, 16, 12), body, { p: [0, 0.29, -0.01] });
          b.add(ellipsoid(0.045, croc ? 0.022 : 0.03, sl, 16, 10), body, { p: [0, 0.285, 0.02 + sl * 0.55] });
        }
        b.add(ellipsoid(dog ? 0.028 : 0.036, 4e-3, sl * 0.85, 12, 4), "mouth.dark", { p: [0, 0.262, dog ? 0.036 : 0.02 + sl * 0.6] });
        const tip = 0.02 + sl * 1.5;
        const jaw = b.part("jaw", { p: [0, 0.262, -0.02] });
        const jz = dog ? 0.052 : 0.04 + sl * 0.55;
        jaw.add(ellipsoid(dog ? 0.032 : 0.04, croc ? 0.014 : 0.018, sl * 0.95, 14, 8), body, { p: [0, -8e-3, jz] });
        jaw.add(ellipsoid(dog ? 0.024 : 0.032, 4e-3, sl * 0.8, 12, 4), "mouth.dark", { p: [0, 6e-3, jz + sl * 0.05] });
        if (dog) {
          jaw.add(ellipsoid(0.016, 5e-3, 0.03, 10, 4), "food.strawberry", { p: [0, 9e-3, 0.062] });
          b.add(sphere(0.012, 10, 8), "ink", { p: [0, 0.296, 0.072] });
          eyes(b, [0, 0.31, 0.044], 0.024, 0.01);
          for (const s of [-1, 1]) {
            const ear = ellipsoid(8e-3, 0.044, 0.025, 12, 8);
            deform(ear, (q) => {
              q.x -= s * 2e-4 * ((q.y + 0.044) / 0.088) ** 2 * 60;
            });
            b.add(ear, c.m("hair", "hair.brown"), { p: [s * 0.061, 0.283, -0.012], r: [0, 0, s * 0.2] });
          }
        } else {
          const nT = croc ? 6 : 4;
          for (let i = 0; i < nT; i++) {
            const z = 0.03 + sl * 0.3 + i / (nT - 1) * sl * 1;
            for (const s of [-1, 1]) {
              const xw = (dog ? 0.032 : 0.04) * Math.sqrt(Math.max(0.05, 1 - Math.pow((z - 0.02 - sl * 0.55) / sl, 2))) * 0.85;
              b.add(lathe([[0, 0], [4e-3, 0], [0, -0.01]].reverse(), 5, 0), "paint.white", { p: [s * xw, 0.266, z] });
              if (croc) jaw.add(lathe([[0, 0], [35e-4, 0], [0, 9e-3]], 5, 0), "paint.white", { p: [s * xw * 0.95, 2e-3, z + 4e-3] });
            }
          }
          for (const s of [-1, 1]) b.add(sphere(6e-3, 6, 4), "ink", { p: [s * 0.012, 0.285 + (croc ? 0.02 : 0.026), tip - 0.012] });
          if (croc) {
            for (const s of [-1, 1]) b.add(sphere(0.02, 10, 8), body, { p: [s * 0.024, 0.312, 0] });
            eyes(b, [0, 0.325, 6e-3], 0.024, 0.011, "food.lemon");
            for (let i = 0; i < 4; i++) {
              const th = 0.55 + i * 0.4;
              b.add(lathe([[0, 0], [0.01, 0], [0, 0.014]], 6, 0), body, { p: [0, 0.29 + Math.cos(th) * 0.049, -0.01 - Math.sin(th) * 0.049], r: [-th, 0, 0] });
            }
          } else {
            eyes(b, [0, 0.318, 0.026], 0.026, 0.012, "food.lemon");
            for (const s of [-1, 1]) b.add(lathe([[0, 0], [0.01, 0], [4e-3, 0.03], [0, 0.034]], 8, 30), "ceramic.white", { p: [s * 0.03, 0.33, -0.02], r: [-0.5, 0, s * 0.35] });
            for (let i = 0; i < 4; i++) {
              const th = 0.6 + i * 0.42;
              b.add(lathe([[0, 0], [0.011, 0], [0, 0.02]], 6, 0), acc, { p: [0, 0.29 + Math.cos(th) * 0.048, -0.01 - Math.sin(th) * 0.048], r: [-th, 0, 0] });
            }
            b.add(lathe([[0, 0], [9e-3, 0], [0, 0.016]], 6, 0), acc, { p: [0, 0.232, -0.036], r: [-1.75, 0, 0] });
          }
        }
        b.mark("mouth", [0, 0.262, tip], aim([0, 0, 1]));
      }
      b.mark("hand", [0, 4e-3, 0], aim([0, 1, 0]));
    }
  },
  // ============================================================ puppet theatre
  puppetTheater: {
    desc: "Puppet theatre booth, 1.6 m, roofed, with a floor (table-top variant 60 cm: just the upper stage on a plinth with folding side wings): painted wooden facade with an arched proscenium opening, gilt pilasters and finials, a red velvet curtain in two halves (parts curtainL / curtainR) behind a scalloped valance, a swappable painted backdrop (part backdrop; params backdrop forest | castle | sea | night), the play-board ledge where puppets appear and a sign on the crest (param text). State open 0..1 draws the curtains to the sides. Anchors stage (puppet line on the play-board, +Z up), backdrop (scene centre, +Z to the audience), curtain, front (audience spot 1.2 m in front, facing the booth)",
    category: "buildings",
    tags: ["puppet theatre", "puppet theater", "puppet show", "booth", "stage", "curtain", "kids", "storytelling", "fair", "mixed reality", "tabletop"],
    variants: ["booth", "tabletop"],
    slots: { frame: "paint.secondary", trim: "paint.accent", curtain: "fabric.velvet", gilt: "metal.gold" },
    anchors: ["stage", "backdrop", "curtain", "front"],
    budget: "large",
    params: { text: 'sign text (default "PUPPET SHOW")', backdrop: "painted scene: 'forest' (default) | 'castle' | 'sea' | 'night'" },
    states: {
      open: {
        desc: "curtain 0 (closed) .. 1 (drawn open to the sides)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          var _a;
          for (const n of ["curtainL", "curtainR"]) {
            const p = obj.getObjectByName(n);
            if (!p) continue;
            const s0 = (_a = p.userData).s0 ?? (_a.s0 = p.scale.x);
            p.scale.x = s0 * lerp(1, 0.2, Number(v));
          }
        }
      }
    },
    gallery: {
      open: { state: { open: 1 } },
      castle: { params: { backdrop: "castle", text: "ONCE UPON A TIME" }, state: { open: 1 } },
      night: { params: { backdrop: "night" }, state: { open: 0.6 } },
      tabletop: { variant: "tabletop", params: { backdrop: "sea" }, state: { open: 1 } }
    },
    build(c) {
      const tt = c.variant === "tabletop";
      const y0 = tt ? 0.72 : 0;
      const k = tt ? 0.64 : 1;
      const b = c.b.at({ s: k, p: [0, -y0 * k, 0] });
      const frame = c.m("frame");
      const trim = c.m("trim");
      const gilt = c.m("gilt");
      const W = 1;
      const D = 0.5;
      const t = 0.03;
      const zf = D / 2;
      const oy0 = 0.95;
      const oy1 = 1.36;
      const ox = 0.36;
      const outer = roundShape([[-W / 2, y0], [W / 2, y0], [W / 2, 1.5], [0.3, 1.5], [0.22, 1.6], [-0.22, 1.6], [-0.3, 1.5], [-W / 2, 1.5]], [5e-3, 5e-3, 0.02, 0.02, 0.03, 0.03, 0.02, 0.02], 3);
      const hole = [[-ox, oy0], [ox, oy0], [ox, oy1]];
      for (let i = 1; i < 16; i++) {
        const a = i / 16 * PI;
        hole.push([Math.cos(a) * ox, oy1 + Math.sin(a) * 0.1]);
      }
      hole.push([-ox, oy1]);
      const hp = new Shape();
      hole.forEach(([x, y], i) => i ? hp.lineTo(x, y) : hp.moveTo(x, y));
      hp.closePath();
      outer.holes.push(hp);
      b.add(extrude(outer, t - 8e-3, { bevel: 4e-3, curveSegs: 4 }), frame, { p: [0, 0, zf] });
      const wh = 1.5 - y0;
      for (const s of [-1, 1]) bx(b, 0.025, wh, D, frame, [s * (W / 2 - 0.0125), y0 + wh / 2, 0], 4e-3);
      bx(b, W, wh, 0.025, frame, [0, y0 + wh / 2, -zf + 0.0125], 4e-3);
      bx(b, W - 0.05, 0.012, D - 0.05, frame, [0, y0 + 6e-3, 0], 3e-3);
      bx(b, W + 0.012, 0.022, D + 6e-3, frame, [0, 1.511, -6e-3], 6e-3);
      bx(b, W + 0.02, 0.01, D + 0.014, trim, [0, 1.497, -6e-3], 4e-3);
      for (const s of [-1, 1]) {
        bx(b, 0.06, wh, 0.02, trim, [s * 0.44, y0 + wh / 2, zf + 0.018], 6e-3);
        b.add(sphere(0.035, 12, 8), gilt, { p: [s * 0.44, 1.535, zf + 0] });
        b.add(cyl(0.03, 0.02, 12), gilt, { p: [s * 0.44, 1.49, zf + 0] });
      }
      b.add(sphere(0.04, 12, 8), gilt, { p: [0, 1.635, zf] });
      if (tt) {
        bx(b, W + 0.08, 0.05, D + 0.06, trim, [0, y0 + 0.025, 0.01], 8e-3);
        bx(b, W + 0.1, 0.012, D + 0.08, gilt, [0, y0 + 0.052, 0.01], 4e-3);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(sphere(0.03, 10, 6).scale(1, 0.6, 1), gilt, { p: [sx * (W / 2 + 0.01), y0 + 2e-3, 0.01 + sz * (D / 2 - 0.01)] });
        for (const s of [-1, 1]) {
          const wing = b.at({ p: [s * (W / 2 + 0.01), y0 + 0.058, zf + 0.01], r: [0, -s * 0.35, 0] });
          wing.add(rbox(0.22, 0.78, 0.022, 6e-3), frame, { p: [s * 0.11, 0.39, 0] });
          wing.add(rbox(0.16, 0.6, 8e-3, 4e-3), trim, { p: [s * 0.11, 0.4, 0.014] });
          wing.add(sphere(0.026, 10, 6), gilt, { p: [s * 0.11, 0.8, 0] });
        }
      }
      if (!tt) bx(b, 0.62, 0.6, 0.012, c.m("trim", "paint.white"), [0, 0.48, zf + 0.018], 0.01);
      const star = new Shape();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 0.07 : 0.17;
        const a = i / 10 * TAU + PI / 2;
        if (i) star.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        else star.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      star.closePath();
      if (!tt) b.add(extrude(star, 8e-3, { bevel: 3e-3 }), c.m("curtain"), { p: [0, 0.48, zf + 0.03] });
      bx(b, 0.84, 0.035, 0.13, trim, [0, oy0 - 5e-3, zf + 0.04], 8e-3);
      bx(b, 0.84, 0.012, 0.135, gilt, [0, oy0 - 0.028, zf + 0.04], 4e-3);
      labelPlate(b.at({ p: [0, 1.535, zf + 0.017] }), { w: 0.38, h: 0.085, text: c.param("text", "PUPPET SHOW"), bg: "#f5c84a", fg: "#9c2235", plate: gilt, t: 6e-3 });
      b.add(rod([-W / 2 + 0.02, oy1 + 0.11, zf - 0.03], [W / 2 - 0.02, oy1 + 0.11, zf - 0.03], 8e-3, 8e-3, 8), gilt);
      const cw = ox + 0.04;
      const ch = oy1 + 0.1 - oy0 + 0.03;
      for (const s of [-1, 1]) {
        const cp = b.part(s < 0 ? "curtainL" : "curtainR", { p: [s * (ox + 0.04), oy1 + 0.105, zf - 0.035] });
        cloth(cp.at({ p: [-s * cw / 2, 0, 0] }), { w: cw, h: ch, look: c.m("curtain"), wave: 0.012, waves: 5, res: [20, 8], seed: s > 0 ? 3 : 7, trim: gilt });
      }
      cloth(b.at({ p: [0, oy1 + 0.13, zf + 0.022] }), { w: 2 * ox + 0.06, h: 0.08, look: c.m("curtain"), scallops: 7, scallopDepth: 0.03, trim: gilt, res: [28, 3] });
      const scene = c.param("backdrop", "forest");
      const bd = b.part("backdrop", { p: [0, 1.2, -0.14] });
      const night = scene === "night";
      const sky = rbox(W - 0.05, 0.6, 0.012, 4e-3);
      tint(sky, (_x, y) => night ? [0.1, 0.12, 0.28] : [lerp(0.62, 0.42, (y + 0.3) / 0.6), lerp(0.82, 0.68, (y + 0.3) / 0.6), 1]);
      bd.add(sky, "vc.matte");
      const cut = (pts, look, z) => {
        const sh = new Shape();
        pts.forEach(([x, y], i) => i ? sh.lineTo(x, y) : sh.moveTo(x, y));
        sh.closePath();
        bd.add(extrude(sh, 6e-3, { bevel: 2e-3, bevelSegs: 1, curveSegs: 2 }), look, { p: [0, 0, z] });
      };
      const hills = (y02, amp, n, look, z, ph = 0) => {
        const pts = [[-0.47, -0.3]];
        for (let i = 0; i <= 16; i++) pts.push([-0.47 + i / 16 * 0.94, y02 + amp * Math.sin(i / 16 * n * PI + ph)]);
        pts.push([0.47, -0.3]);
        cut(pts, look, z);
      };
      if (scene === "sea") {
        bd.add(faceZ(cyl(0.06, 6e-3, 20)), "glow.warm", { p: [0.28, 0.16, 8e-3] });
        cut([[-0.15, -0.05], [0.12, -0.05], [0.08, -0.1], [-0.11, -0.1]], "wood.mid", 0.012);
        cut([[-0.02, -0.05], [-0.02, 0.18], [0.1, -0.03]], "paint.white", 0.014);
        hills(-0.1, 0.02, 9, "fabric.denim", 0.02);
        hills(-0.17, 0.02, 7, "ceramic.glaze", 0.026, 1);
      } else if (scene === "castle") {
        hills(-0.15, 0.04, 2, "grass", 0.02);
        const cx = [[-0.2, -0.16], [0.2, -0.16], [0.2, 0.06]];
        for (let i = 0; i < 4; i++) cx.push([0.2 - i * 0.1, 0.06], [0.2 - i * 0.1, 0.09], [0.15 - i * 0.1, 0.09], [0.15 - i * 0.1, 0.06]);
        cx.push([-0.2, 0.06]);
        cut(cx, "stone.light", 0.012);
        for (const x of [-0.22, 0.22]) {
          cut([[x - 0.05, -0.16], [x + 0.05, -0.16], [x + 0.05, 0.14], [x - 0.05, 0.14]], "stone.light", 0.014);
          cut([[x - 0.065, 0.14], [x + 0.065, 0.14], [x, 0.26]], c.m("curtain"), 0.016);
        }
        cut([[-0.04, -0.16], [0.04, -0.16], [0.04, -0.06], [0, -0.03], [-0.04, -0.06]], "wood.dark", 0.016);
        for (const x of [-0.22, 0.22]) cut([[x - 0.015, 0.02], [x + 0.015, 0.02], [x + 0.015, 0.07], [x - 0.015, 0.07]], "ink", 0.018);
      } else {
        bd.add(faceZ(cyl(night ? 0.055 : 0.06, 6e-3, 20)), "glow.warm", { p: [night ? -0.28 : 0.3, 0.17, 8e-3] });
        if (night) for (let i = 0; i < 14; i++) bd.add(cbox(0.012, 0.012, 4e-3, 3e-3), "glow.warm", { p: [-0.42 + hash(i) * 0.84, 0 + hash(i + 40) * 0.28, 9e-3], r: [0, 0, PI / 4] });
        hills(-0.08, 0.05, 3, night ? "foliage.dark" : "foliage.light", 0.012);
        hills(-0.16, 0.035, 2, night ? "stone.dark" : "grass", 0.02, 2);
        for (const [x, s] of [[-0.3, 1], [0.12, 0.8], [0.34, 1.1]]) {
          cut([[x - 0.012, -0.2], [x + 0.012, -0.2], [x + 0.012, -0.08 * s], [x - 0.012, -0.08 * s]], "bark", 0.026);
          cut([[x - 0.07 * s, -0.09 * s], [x + 0.07 * s, -0.09 * s], [x, 0.14 * s]], night ? "foliage.dark" : "foliage.leaf", 0.03);
        }
      }
      for (const y of [0.89, 1.485]) bx(b, W - 0.05, 0.02, 0.03, frame, [0, y, -0.14], 4e-3);
      b.mark("stage", [0, oy0 + 0.0125, zf - 0.02], aim([0, 1, 0]));
      b.mark("backdrop", [0, 1.2, -0.13], aim([0, 0, 1]));
      b.mark("curtain", [0, (oy0 + oy1) / 2, zf - 0.035], aim([0, 0, 1]));
      b.mark("front", [0, y0, zf + 1.2], aim([0, 0, -1]));
    }
  }
};
export {
  lib46
};
