/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Color, Path, Shape, Vector3 } from "@iwsdk/core";
import { aim } from "../builder.js";
import { lathe, noise3, paint, rbox, rod, xf } from "../core.js";
import { blob, cyl, disc, ellipsoid, extrude, mirror, roundShape, sphere, surface, sweep, torus } from "../geo.js";
import { doubleSided, isToken, M, tokenColor } from "../look.js";
import { labelPlate } from "../parts/controls.js";
const PI = Math.PI;
const _v = new Vector3();
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const rot2 = (y, z, a) => [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
const H = (hex) => new Color(hex);
const lerpC = (a, b, t) => a.clone().lerp(b, clamp(t, 0, 1));
const nrm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
function colOf(look) {
  if (typeof look === "object") return look.color.clone();
  if (isToken(look)) return tokenColor(look);
  return new Color(look);
}
function pickCol(c, slot, fallback) {
  return c.overridden(slot) ? colOf(c.slot(slot)) : H(fallback);
}
const F = (look) => M(look, "flat");
const VC = () => M("vc.flat");
function pv(g, fn, off = [0, 0, 0], perFace = false) {
  return paint(g, (x, y, z) => fn(x + off[0], y + off[1], z + off[2]), perFace);
}
function bisect(f, a, b, n = 28) {
  let fa = f(a);
  for (let i = 0; i < n; i++) {
    const m = (a + b) / 2;
    const fm = f(m);
    if (fm < 0 === fa < 0) {
      a = m;
      fa = fm;
    } else b = m;
  }
  return (a + b) / 2;
}
function strap(rx, ry, r, cy = 0, z = 0) {
  const pts = [];
  for (let i = 0; i < 20; i++) {
    const a = i / 20 * PI * 2;
    pts.push([Math.sin(a) * rx, cy + Math.cos(a) * ry, z]);
  }
  return sweep(pts, r, { closed: true, seg: 28, radial: 5 });
}
function eyeBall(b, p, r, dir, iris = "ink", pupil) {
  const d = nrm(dir);
  b.add(ellipsoid(r, r * 1.05, r * 0.55, 10, 8), iris, { p, r: aim(d) });
  if (pupil) {
    const pp = [p[0] + d[0] * r * 0.42, p[1] + d[1] * r * 0.42, p[2] + d[2] * r * 0.42];
    b.add(ellipsoid(pupil === "slit" ? r * 0.2 : r * 0.5, pupil === "slit" ? r * 0.85 : r * 0.52, r * 0.2, 8, 6), "ink", { p: pp, r: aim(d) });
  }
  b.add(sphere(r * 0.28, 6, 4), "eye.white", { p: [p[0] + d[0] * r * 0.5 + r * 0.12, p[1] + r * 0.38, p[2] + d[2] * r * 0.5] });
}
function eyeShut(b, p, r, dir) {
  const d = nrm(dir);
  const side = nrm([d[2], 0, -d[0]]);
  const pts = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6 - 0.5;
    pts.push([p[0] + side[0] * t * r * 2 + d[0] * r * 0.3, p[1] - 0.5 * r * (1 - 4 * t * t) * 0.6, p[2] + side[2] * t * r * 2 + d[2] * r * 0.3]);
  }
  b.add(sweep(pts, r * 0.16, { seg: 8, radial: 5, caps: "round" }), "ink");
}
function earShape(w, h, round = 0.6) {
  const s = new Shape();
  s.moveTo(-w, 0);
  s.quadraticCurveTo(-w * round, h * 0.75, 0, h);
  s.quadraticCurveTo(w * round, h * 0.75, w, 0);
  s.quadraticCurveTo(0, -h * 0.12, -w, 0);
  return s;
}
function vis(obj, name, v) {
  const o = obj.getObjectByName(name);
  if (o) o.visible = v;
}
function curlPt(x, y, z, zc, k, R) {
  if (!k) return [x, y, z];
  const f = (z - zc) * k;
  return [R * (1 - Math.cos(f)) + x * Math.cos(f), y, zc + R * Math.sin(f) - x * Math.sin(f)];
}
function quad(b, s) {
  const vc = VC();
  const { Y, L, bw, bh } = s;
  const r = s.legR;
  const lm = s.legMass ?? 1;
  const coatG = (g, part, off) => pv(g, (x, y, z) => s.coat(part, x, y, z), off, !!s.crisp);
  const body = b.part("body", { p: [0, Y, 0] });
  const ob = [0, Y, 0];
  const s0 = -L / 2 - bh * 0.3;
  const s1 = L / 2 + bh * 0.15;
  const zc = (s0 + s1) / 2;
  const kc = s.curl ? s.curl / (s1 - s0) : 0;
  const Rc = s.curl ? 1 / kc : 0;
  const trunk = body.part("trunk");
  const curlP = s.curl ? body.part("trunkCurl") : null;
  const bendGeo = (g) => {
    const pa = g.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const q = curlPt(pa.getX(i), pa.getY(i), pa.getZ(i), zc, kc, Rc);
      pa.setXYZ(i, q[0], q[1], q[2]);
    }
    pa.needsUpdate = true;
    g.computeVertexNormals();
    return g;
  };
  const addTrunk = (g, look) => {
    if (curlP) curlP.add(bendGeo(g.clone()), look);
    trunk.add(g, look);
  };
  addTrunk(
    coatG(
      sweep(
        [
          [0, -bh * 0.05, s0],
          [0, 0, -L * 0.1],
          [0, bh * 0.06, s1]
        ],
        (t) => [bw * (0.82 + 0.22 * Math.sin(PI * t)), bh * (0.82 + 0.2 * Math.sin(PI * t) + 0.12 * t)],
        { seg: 16, radial: 14, caps: "round", up: [1, 0, 0] }
      ),
      "torso",
      ob
    ),
    vc
  );
  if (s.haunch) for (const sd of [-1, 1]) addTrunk(coatG(xf(ellipsoid(bw * 0.5, bh * 0.66, bh * 0.85, 12, 8), { p: [sd * bw * (s.haunch - 0.5), -bh * 0.12, -L / 2 + bh * 0.1] }), "torso", ob), vc);
  if (curlP) curlP.p.g.visible = false;
  const shY = -bh * 0.3;
  const shZ = L / 2;
  const hipY = -bh * 0.25;
  const hipZ = -L / 2;
  const lf = Y + shY;
  const lb = Y + hipY;
  const hoofH = s.hoof ? r * 1.4 : 0;
  const l1 = lb * 0.5;
  const hz = -lb * 0.14;
  const l2 = lb - l1;
  const joint = (leg, at, rr, part, off) => leg.add(coatG(xf(sphere(rr, 8, 6), { p: at }), part, off), vc);
  const foot = (leg, at, off, mark) => {
    if (s.hoof) {
      leg.add(cyl(r * 1.3, hoofH, 12, r * 0.98), F(s.hoof), { p: [at[0], at[1], at[2] + r * 0.12] });
      leg.add(cyl(r * 1.33, r * 0.12, 12), F(lerpC(colOf(s.hoof), H(0), 0.3).getHex()), { p: [at[0], at[1], at[2] + r * 0.12] });
    } else {
      leg.add(coatG(xf(ellipsoid(r * 1.3, r * 0.68, r * 1.65, 10, 6), { p: [at[0], at[1] + r * 0.66, at[2] + r * 0.45] }), "paw", off), vc);
    }
    leg.mark(mark, [at[0], at[1], at[2] + r * 0.45]);
  };
  for (const side of [1, -1]) {
    const nm = side > 0 ? "L" : "R";
    const fp = [side * bw * 0.52, shY, shZ];
    const offF = [fp[0], Y + fp[1], fp[2]];
    const E2 = [0, -lf * 0.4, -r * 0.5];
    const W = [0, -lf * 0.76, r * 0.05];
    const P = [0, -lf + (s.hoof ? hoofH : r * 0.7), r * 0.1];
    const up = body.part(`legF${nm}`, { p: fp });
    up.add(coatG(sweep([[0, bh * 0.4, -r * 0.3], [0, -lf * 0.15, -r * 0.45], E2], (t) => Math.min(r * (1.75 - 0.5 * t) * (1 + (lm - 1) * 0.5), bw * 0.5 * Math.min(1.2, lm)), { seg: 6, radial: 9, caps: [true, "round"] }), "leg", offF), vc);
    const fore = up.part(`foreF${nm}`, { p: E2 });
    const offE = [offF[0], offF[1] + E2[1], offF[2] + E2[2]];
    const Wl = [0, W[1] - E2[1], W[2] - E2[2]];
    fore.add(coatG(sweep([[0, 0, 0], [0, Wl[1] * 0.5, Wl[2] * 0.5], Wl], (t) => r * (1.2 * lm - (0.25 + 1.2 * (lm - 1)) * t), { seg: 5, radial: 9, caps: [false, "round"] }), "leg", offE), vc);
    if (s.knees) joint(fore, Wl, r * 1.35, "leg", offE);
    const carp = fore.part(`carpF${nm}`, { p: Wl });
    const offW = [offF[0], offF[1] + W[1], offF[2] + W[2]];
    const Pl = [0, P[1] - W[1], P[2] - W[2]];
    carp.add(coatG(sweep([[0, 0, 0], Pl], (t) => r * (0.95 - 0.08 * t), { seg: 3, radial: 9, caps: [false, false] }), "leg", offW), vc);
    if (s.knees) joint(carp, [Pl[0], Pl[1] + r * 0.2, Pl[2]], r * 1.2, "leg", offW);
    const paw = carp.part(`pawF${nm}P`, { p: Pl });
    const offP = [offW[0], offW[1] + Pl[1], offW[2] + Pl[2]];
    foot(paw, [0, -(s.hoof ? hoofH : r * 0.7), 0], offP, `pawF${nm}`);
    const hp = [side * bw * 0.58, hipY, hipZ];
    const thigh = body.part(`legB${nm}`, { p: hp });
    const offT = [hp[0], Y + hp[1], hp[2]];
    thigh.add(coatG(sweep([[0, bh * 0.45, bh * 0.1], [0, -l1 * 0.35, lb * 0.06], [0, -l1, hz]], (t) => Math.min(r * (2.3 - 1.25 * t) * (1 + (lm - 1) * 1.2 * t), bw * 0.55 * Math.min(1.15, lm)), { seg: 8, radial: 10, caps: ["round", false] }), "leg", offT), vc);
    const hock = thigh.part(`hockB${nm}`, { p: [0, -l1, hz] });
    const offH = [offT[0], offT[1] - l1, offT[2] + hz];
    const hy = -l2 + (s.hoof ? hoofH : r * 0.7);
    hock.add(coatG(sweep([[0, r * 0.6, r * 0.2], [0, -l2 * 0.5, -hz * 0.4], [0, hy, -hz * 0.8]], (t) => r * (1.15 - 0.15 * t) * (1 + (lm - 1) * 0.35 * Math.max(0, 1 - 2 * t)), { seg: 6, radial: 9, caps: ["round", false] }), "leg", offH), vc);
    if (s.knees) {
      joint(hock, [0, r * 0.3, r * 0.1], r * 1.3, "leg", offH);
      joint(hock, [0, hy + r * 0.2, -hz * 0.8], r * 1.2, "leg", offH);
    }
    foot(hock, [0, -l2, -hz * 0.8], offH, `pawB${nm}`);
  }
  const nkY = bh * 0.45;
  const nkZ = L / 2 + bh * 0.05;
  const neck = body.part("neck", { p: [0, nkY, nkZ] });
  const on = [0, Y + nkY, nkZ];
  const E = [0, Math.sin(s.neckPitch) * s.neckLen, Math.cos(s.neckPitch) * s.neckLen];
  const horseHead = s.muzzle === "horse";
  const n0 = [0, -bh * 0.35, -bh * 0.3];
  const nd = nrm([E[0] - n0[0], E[1] - n0[1], E[2] - n0[2]]);
  const nUp = [0, nd[2], -nd[1]];
  const nArc = horseHead ? s.neckR * 0.25 : 0;
  const neckPt = (t) => [0, n0[1] + (E[1] - n0[1]) * t + nUp[1] * nArc * Math.sin(PI * t), n0[2] + (E[2] - n0[2]) * t + nUp[2] * nArc * Math.sin(PI * t)];
  const neckRad = (t) => {
    const k = 0.55 + 0.45 * Math.min(1, t / 0.3);
    return horseHead ? [s.neckR * (0.64 - 0.28 * t) * k, s.neckR * (1.25 - 0.83 * t) * k] : [s.neckR * (1.1 - 0.35 * t) * k, s.neckR * (1.1 - 0.35 * t) * k];
  };
  neck.add(coatG(sweep(horseHead ? [0, 0.25, 0.5, 0.75, 1].map(neckPt) : [n0, [0, E[1] * 0.5, E[2] * 0.5], E], neckRad, { seg: horseHead ? 10 : 6, radial: 10, caps: [true, "round"], up: [1, 0, 0] }), "neck", on), vc);
  const hb = neck.part("skull", { p: E }).at({ p: [-E[0], -E[1], -E[2]] });
  const h = s.headR;
  const hc = [0, E[1] + h * 0.2, E[2] + h * 0.15];
  if (horseHead) hb.add(coatG(xf(ellipsoid(h * 0.78, h * 0.88, h * 0.95, 14, 10), { p: hc }), "head", on), vc);
  else hb.add(coatG(xf(ellipsoid(h * 0.95, h * 0.88, h * 1.05, 16, 11), { p: hc }), "head", on), vc);
  const snR = s.snoutR;
  let mouth;
  let a = hc;
  let tip = hc;
  if (s.muzzle === "dog" || s.muzzle === "horse") {
    const horse = s.muzzle === "horse";
    const hd = nrm([0, -0.78, 0.62]);
    a = horse ? [0, hc[1] + h * 0.1, hc[2] + h * 0.3] : [0, hc[1] - h * 0.25, hc[2] + h * 0.45];
    tip = horse ? [0, a[1] + hd[1] * s.snout, a[2] + hd[2] * s.snout] : [0, hc[1] - h * 0.32, hc[2] + h * 0.55 + s.snout];
    hb.add(
      coatG(
        sweep([a, [0, (a[1] + tip[1]) / 2, (a[2] + tip[2]) / 2], tip], (t) => horse ? [snR * (1.05 - 0.4 * t), snR * (1.25 - 0.5 * t)] : [snR * (1 - 0.2 * t), snR * 0.85 * (1 - 0.25 * t)], {
          seg: 6,
          radial: 12,
          caps: [false, "round"],
          up: [1, 0, 0]
        }),
        "snout",
        on
      ),
      vc
    );
    const dz = nrm([0, tip[1] - a[1], tip[2] - a[2]]);
    const capR = horse ? snR * 0.65 : snR * 0.6;
    const front = [0, tip[1] + dz[1] * capR, tip[2] + dz[2] * capR];
    if (horse) {
      const fwd = [0, dz[2], -dz[1]];
      const at = (base, along, out, x = 0) => [x, base[1] + dz[1] * along + fwd[1] * out, base[2] + dz[2] * along + fwd[2] * out];
      for (const sd of [-1, 1]) {
        hb.add(coatG(xf(ellipsoid(snR * 0.3, snR * 0.36, snR * 0.3, 8, 6), { p: at(tip, snR * 0.05, snR * 0.38, sd * snR * 0.3) }), "snout", on), vc);
        hb.add(ellipsoid(snR * 0.13, snR * 0.22, snR * 0.08, 8, 6), "mouth.dark", { p: at(tip, snR * 0.12, snR * 0.62, sd * snR * 0.3), r: aim([sd * 0.35, fwd[1], fwd[2]]) });
      }
      hb.add(coatG(xf(ellipsoid(snR * 0.5, snR * 0.42, snR * 0.55, 10, 6), { p: at(tip, -snR * 0.1, -snR * 0.55) }), "snout", on), vc);
      const jawPts = [at(tip, -snR * 0.05, -snR * 0.2), at(tip, -s.snout * 0.5, -snR * 0.95), [0, hc[1] - h * 0.62, hc[2] - h * 0.05]];
      hb.add(coatG(sweep(jawPts, (t) => [snR * (0.5 + 0.45 * t), snR * (0.35 + 0.4 * t)], { seg: 8, radial: 8, caps: "round", up: [1, 0, 0] }), "head", on), vc);
      for (const sd of [-1, 1]) hb.add(sweep([at(tip, -snR * 0.15, -snR * 0.05, sd * snR * 0.5), at(tip, -snR * 0.45, -snR * 0.25, sd * snR * 0.62)], snR * 0.035, { seg: 2, radial: 4, caps: "round" }), "mouth.dark");
      mouth = at(tip, 0, -snR * 0.25);
    } else {
      hb.add(ellipsoid(snR * 0.42, snR * 0.3, snR * 0.3, 10, 8), s.nose, { p: [0, tip[1] + snR * 0.42, front[2] - snR * 0.12] });
      mouth = [0, tip[1] - snR * 0.5, front[2] - snR * 0.25];
    }
  } else {
    for (const sd of [-1, 1]) {
      hb.add(coatG(xf(ellipsoid(h * 0.3, h * 0.24, h * 0.22, 10, 8), { p: [sd * h * 0.2, hc[1] - h * 0.3, hc[2] + h * 0.78] }), "snout", on), vc);
      if (s.whiskers)
        for (let i = 0; i < 3; i++) {
          const y0 = hc[1] - h * 0.28 + (i - 1) * h * 0.07;
          hb.add(
            sweep(
              [
                [sd * h * 0.4, y0, hc[2] + h * 0.85],
                [sd * h * 0.8, y0 + (i - 1) * h * 0.06, hc[2] + h * 0.8],
                [sd * h * 1.2, y0 + (i - 1) * h * 0.14, hc[2] + h * 0.66]
              ],
              h * 0.012,
              { seg: 6, radial: 3, caps: false }
            ),
            "eye.white"
          );
        }
    }
    hb.add(ellipsoid(h * 0.12, h * 0.08, h * 0.08, 8, 6), s.nose, { p: [0, hc[1] - h * 0.14, hc[2] + h * 1] });
    mouth = [0, hc[1] - h * 0.45, hc[2] + h * 0.9];
  }
  const eo = hb.part("eyesOpen");
  const ec = hb.part("eyesClosed");
  const eyeR = h * (s.eyeR ?? 0.14);
  for (const sd of [-1, 1]) {
    const horse = s.muzzle === "horse";
    const p = horse ? [sd * h * 0.66, hc[1] + h * 0.28, hc[2] + h * 0.42] : [sd * h * 0.42, hc[1] + h * 0.18, hc[2] + h * 0.84];
    const dir = horse ? [sd, 0.1, 0.5] : [sd * 0.4, 0.1, 1];
    eyeBall(eo, p, eyeR, dir, s.eyeLook ?? "ink", s.pupil);
    eyeShut(ec, p, eyeR, dir);
  }
  ec.p.g.visible = false;
  const es = s.earS ?? 1;
  for (const sd of [-1, 1]) {
    if (s.ears === "flop") {
      hb.add(coatG(xf(ellipsoid(h * 0.15 * es, h * 0.5 * es, h * 0.32 * es, 10, 8), { p: [sd * h * 0.84, hc[1] + h * (0.05 - 0.4 * (es - 1)), hc[2] - h * 0.12], r: [0.1, 0, sd * 0.3] }), "ear", on), vc);
    } else {
      const horse = s.ears === "horse";
      const ew = h * (horse ? 0.24 : 0.42) * es;
      const eh = h * (horse ? 0.72 : 0.8) * es;
      const t = h * 0.08;
      const tf = { p: [sd * h * (horse ? 0.4 : 0.48), hc[1] + h * (horse ? 0.7 : 0.6), hc[2] - h * (horse ? 0.25 : 0.1)], r: [-0.15, 0, -sd * (horse ? 0.18 : 0.32)] };
      hb.add(coatG(xf(extrude(earShape(ew, eh), t, { bevel: t * 0.35, curveSegs: 5 }), tf), "ear", on), vc);
      hb.at(tf).add(extrude(earShape(ew * 0.55, eh * 0.7), t * 0.3, { bevel: t * 0.1, curveSegs: 4 }), F(s.earInner ?? "blush"), { p: [0, eh * 0.08, t * 0.62] });
    }
  }
  if (s.mane) {
    const mn = F(lerpC(colOf(s.mane), H(0), 0.12).getHex());
    const wedge = lathe([[0, 0], [1, 0], [0.25, 0.7], [0, 1]], 4, 0).rotateX(PI / 2);
    const N = 15;
    for (let i = 0; i < N; i++) {
      const t = 0.04 + 0.96 * i / (N - 1);
      const c0 = neckPt(t);
      const ry = neckRad(t)[1];
      const root = [0, c0[1] + nUp[1] * ry * 0.8, c0[2] + nUp[2] * ry * 0.8];
      const w = s.neckR * (0.24 - 0.08 * t);
      const len = s.neckR * (0.62 - 0.2 * t) * (i % 2 ? 0.85 : 1);
      const dir = nrm([0.55, nUp[1] * 0.75 - nd[1] * 0.55, nUp[2] * 0.75 - nd[2] * 0.55]);
      neck.add(wedge.clone().scale(w * 0.45, w, len), mn, { p: root, r: aim(dir) });
    }
    hb.add(ellipsoid(h * 0.22, h * 0.4, h * 0.14, 8, 6), mn, { p: [0, hc[1] + h * 0.6, hc[2] + h * 0.42], r: [0.85, 0, 0] });
  }
  if (s.muzzle === "dog") {
    const tg = hb.part("tongue", { p: [0, mouth[1] + snR * 0.15, mouth[2] - snR * 0.1] });
    tg.add(ellipsoid(snR * 0.42, snR * 0.12, snR * 0.62, 10, 6), F("food.strawberry"), { p: [0, -snR * 0.38, snR * 0.22], r: [1.15, 0, 0] });
    tg.p.g.visible = false;
    const br = Math.max(0.02, snR * 0.75);
    const ball = hb.part("ball", { p: [0, mouth[1] - br * 0.45, mouth[2] - snR * 0.35] });
    const bg = paint(sphere(br, 12, 8), (x, y) => Math.abs(y - Math.sin(x / br * 2.2) * br * 0.45) < br * 0.12 ? H(16053482) : H(13624122));
    ball.add(bg, M("vc.satin"));
    ball.p.g.visible = false;
  }
  if (s.decorate) s.decorate(neck, hb, hc, h, a, tip);
  hb.mark("head", hc);
  hb.mark("mouth", mouth);
  hb.mark("eye", [0, hc[1] + h * 0.2, hc[2] + h * 0.9]);
  const tail = body.part("tail", { p: [0, bh * 0.55, -L / 2 - bh * 0.45] });
  const ot = [0, Y + bh * 0.55, -L / 2 - bh * 0.45];
  const tl = s.tailLen;
  const tr = s.tailR;
  const tails = {
    thin: [
      [
        [0, 0, 0],
        [0, tl * 0.3, -tl * 0.45],
        [0, tl * 0.55, -tl * 0.85]
      ],
      (t) => tr * (1 - 0.6 * t)
    ],
    otter: [
      [
        [0, 0, 0],
        [0, -tl * 0.15, -tl * 0.5],
        [0, -tl * 0.1, -tl * 0.95]
      ],
      (t) => tr * (1.25 - 0.8 * t)
    ],
    bushy: [
      [
        [0, 0, 0],
        [0, tl * 0.5, -tl * 0.3],
        [0, tl * 0.85, -tl * 0.02],
        [0, tl * 0.78, tl * 0.25]
      ],
      (t) => tr * (1 + 1.1 * Math.sin(PI * Math.min(1, t * 1.1)))
    ],
    feather: [
      [
        [0, 0, 0],
        [0, -tl * 0.12, -tl * 0.45],
        [0, tl * 0.05, -tl * 0.9]
      ],
      (t) => tr * (0.9 + 0.85 * Math.sin(PI * t))
    ],
    whip: [
      [
        [0, 0, 0],
        [0, -tl * 0.3, -tl * 0.3],
        [0, -tl * 0.15, -tl * 0.65],
        [0, tl * 0.2, -tl * 0.9]
      ],
      (t) => tr * (1.1 - 0.55 * t)
    ],
    horse: [
      [
        [0, 0, 0],
        [0, -tl * 0.18, -tl * 0.2],
        [0, -tl * 0.6, -tl * 0.3],
        [0, -tl, -tl * 0.24]
      ],
      (t) => [tr * (0.7 + 0.7 * t), tr * (0.5 + 0.5 * t)]
    ]
  };
  const [tp, trad] = tails[s.tail];
  if (s.tail === "horse" && s.mane) {
    const mn = F(s.mane);
    tail.add(sweep([[0, 0, 0], [0, -tl * 0.1, -tl * 0.12]], (t) => tr * (0.8 - 0.1 * t), { seg: 3, radial: 8, caps: "round" }), mn);
    for (const [dx, len, sw] of [
      [0, 1, 0],
      [-0.6, 0.94, -0.6],
      [0.6, 0.92, 0.6],
      [-1, 0.82, -1],
      [1, 0.8, 1]
    ]) {
      const pts = [
        [dx * tr * 0.35, -tl * 0.08, -tl * 0.12],
        [dx * tr * 0.9 + sw * tl * 0.02, -tl * 0.4 * len, -tl * 0.24],
        [dx * tr * 1.25 + sw * tl * 0.05, -tl * 0.75 * len, -tl * 0.24],
        [dx * tr * 1.3 + sw * tl * 0.06, -tl * len, -tl * 0.18 - Math.abs(sw) * tl * 0.02]
      ];
      tail.add(sweep(pts, (t) => tr * (0.6 + 0.4 * Math.sin(PI * Math.min(1, t * 1.4))) * (1 - 0.7 * Math.pow(t, 3)), { seg: 12, radial: 7, caps: "round" }), mn);
    }
  } else tail.add(coatG(sweep(tp, trad, { seg: 10, radial: 9, caps: "round", up: [1, 0, 0] }), "tail", ot), vc);
  const tailRoot = [0, bh * 0.55, -L / 2 - bh * 0.45];
  const restTails = s.muzzle !== "horse";
  if (restTails) {
    const drop = bh * 0.55 + bh * 1.02 - tr * 1.05;
    const Rt = bw * 1.05;
    const Th = Math.min(3.3, tl * 0.72 / Rt);
    const rp = [
      [0, 0, 0],
      [0, -drop * 0.6, -tl * 0.1],
      [0, -drop, -tl * 0.2]
    ];
    for (let i = 1; i <= 6; i++) {
      const th = i / 6 * Th;
      rp.push([Rt * (1 - Math.cos(th)), -drop, -tl * 0.2 - Rt * Math.sin(th)]);
    }
    const tRest = body.part("tailRest", { p: tailRoot });
    tRest.add(coatG(sweep(rp, (t) => {
      const v = trad(t);
      return typeof v === "number" ? v : [v[0], Math.min(v[1], tr * 1.2)];
    }, { seg: 16, radial: 8, caps: "round", up: [1, 0, 0] }), "tail", ot), vc);
    tRest.p.g.visible = false;
    const thS = bisect((t) => rot2(shY, shZ, t)[0] - lf - rot2(-bh * 0.98, -L / 2 - bh * 0.25, t)[0], -1.3, 0);
    const byS = -rot2(-bh * 0.98, -L / 2 - bh * 0.25, thS)[0];
    const [ry, rz] = rot2(tailRoot[1], tailRoot[2], thS);
    const pawZ = rot2(shY, shZ, thS)[1] + r * 0.45;
    const wrap = s.sitWrap ?? 0.4;
    const fy = tr * 1.05;
    const sp = [
      [0, byS + ry, rz],
      [bw * 0.25, (byS + ry) * 0.45 + fy, rz - tl * 0.1],
      [bw * 0.75, fy, rz - tl * 0.04],
      [bw * 1.2, fy, rz + (pawZ - rz) * 0.5 * wrap + tl * 0.1]
    ];
    if (wrap > 0.6) sp.push([bw * 0.9, fy, pawZ + r * 1], [bw * 0.1, fy, pawZ + r * 1.6]);
    const tSit = b.part("tailSit");
    tSit.add(coatG(sweep(sp, (t) => {
      const v = trad(t);
      return typeof v === "number" ? v : [v[0], Math.min(v[1], tr * 1.2)];
    }, { seg: 16, radial: 8, caps: "round", up: [0, 1, 0] }), "tail", [0, 0, 0]), vc);
    tSit.p.g.visible = false;
  }
  body.mark("back", [0, bh * 1.02, 0]);
  const bowlZ = shZ + r * 0.6 + L * (s.muzzle === "horse" ? 0.45 : 0.28);
  b.mark("bowl", [0, 0, bowlZ]);
  if (s.muzzle !== "horse") {
    const bR = s.headR * 1.25;
    const bH = s.headR * 0.55;
    const bowl = b.part("foodBowl", { p: [0, 0, bowlZ] });
    bowl.add(lathe([[0, 0], [bR * 0.8, 0], [bR, bH], [bR * 0.9, bH], [bR * 0.72, bH * 0.2], [0, bH * 0.2]], 20, 0), M("metal.steel"));
    bowl.add(xf(blob([bR * 0.7, bH * 0.3, bR * 0.7], { seed: 3, amp: 0.25, detail: 1 }), { p: [0, bH * 0.45, 0] }), F(9067058));
    bowl.p.g.visible = false;
  }
  if (s.decorateBody) s.decorateBody(body, addTrunk);
  const info = {
    Y,
    shY,
    shZ,
    hipY,
    hipZ,
    rumpY: -bh * 0.98,
    rumpZ: -L / 2 - bh * 0.25,
    chestY: -bh * 1.02,
    lf,
    l1,
    hz,
    l2,
    nkY,
    nkZ,
    mY: mouth[1],
    mZ: mouth[2],
    legR: r,
    headR: h,
    L,
    tailPhi: Math.atan2(tp[tp.length - 1][1], tp[tp.length - 1][2]),
    eatReach: s.muzzle === "horse" ? 0.45 : 0.28,
    eatStretch: s.muzzle === "horse" ? 1.14 : 1.22,
    curl: s.curl ? { zc, k: kc, R: Rc } : null,
    rest: {
      legFL: [bw * 0.52, shY, shZ],
      legFR: [-bw * 0.52, shY, shZ],
      legBL: [bw * 0.58, hipY, hipZ],
      legBR: [-bw * 0.58, hipY, hipZ],
      neck: [0, nkY, nkZ],
      tail: tailRoot,
      tailRest: tailRoot
    },
    restTails,
    sitLift: s.sitLift ?? 0
  };
  b.p.g.userData.quad = info;
}
function solveHead(obj, ty, tz, nk, hk) {
  const neck = obj.getObjectByName("neck");
  const skull = obj.getObjectByName("skull");
  const mouth = obj.getObjectByName("mouth");
  if (!neck || !skull || !mouth) return;
  const yaw = neck.rotation.y;
  const cost = (a, c) => {
    neck.rotation.set(a, yaw, 0);
    skull.rotation.set(c, 0, 0);
    obj.updateMatrixWorld(true);
    const p = obj.worldToLocal(mouth.getWorldPosition(_v));
    return (p.y - ty) ** 2 + (Number.isNaN(tz) ? 0 : (p.z - tz) ** 2) + 4e-4 * c * c;
  };
  let best = [0, 0, Infinity];
  const N = 16;
  for (let i = 0; i <= N; i++)
    for (let j = 0; j <= N; j++) {
      const a = nk[0] + (nk[1] - nk[0]) * i / N;
      const c = hk[0] + (hk[1] - hk[0]) * j / N;
      const e = cost(a, c);
      if (e < best[2]) best = [a, c, e];
    }
  let step = Math.max(nk[1] - nk[0], hk[1] - hk[0]) / N;
  for (let k = 0; k < 12; k++) {
    step *= 0.6;
    for (const [da, dc] of [
      [step, 0],
      [-step, 0],
      [0, step],
      [0, -step]
    ]) {
      const e = cost(best[0] + da, best[1] + dc);
      if (e < best[2]) best = [best[0] + da, best[1] + dc, e];
    }
  }
  neck.rotation.set(best[0], yaw, 0);
  skull.rotation.set(best[1], 0, 0);
}
function quadPose(obj, pose) {
  const q = obj.userData.quad;
  const body = obj.getObjectByName("body");
  if (!q || !body) return;
  let th = 0;
  let by = q.Y;
  const leg = { FL: 0, FR: 0, BL: 0, BR: 0, hL: 0, hR: 0 };
  const fore = { L: 0, R: 0 };
  const carp = { L: 0, R: 0 };
  const paw = { L: 0, R: 0 };
  let nk = 0;
  let hk = 0;
  let tail = 0;
  let yaw = 0;
  let tongue = false;
  let ball = false;
  let shut = false;
  let solve = null;
  let sitTail = false;
  let curled = false;
  let nkYaw = 0;
  let foreScale = 1;
  let hindRoll = 0;
  const hip = (t2, b) => b + rot2(q.hipY, q.hipZ, t2)[0];
  const hind = (t2, b, phi0) => {
    const hockY = (p) => hip(t2, b) + rot2(-q.l1, q.hz, p)[0] - q.legR * 1.1;
    const phi = hockY(phi0) >= 0 ? phi0 : hockY(-1.75) < 0 ? -1.75 : bisect(hockY, phi0, -1.75);
    const hy = hip(t2, b) + rot2(-q.l1, q.hz, phi)[0];
    const foot = (p) => hy + rot2(-q.l2, -0.8 * q.hz, p)[0] - q.legR * 1.9;
    const psi = foot(0) >= 0 ? 0 : foot(2.2) < 0 ? 2.2 : bisect(foot, 0, 2.2);
    return [phi - t2, psi - phi];
  };
  const lie = (tucked = false, donut = false) => {
    by = -q.chestY;
    const sh = by + q.shY;
    const le = q.lf * 0.4;
    const a = (tucked ? 1 : -1) * Math.acos(clamp((sh - q.legR * 1.2) / le, -1, 1));
    leg.FL = leg.FR = a;
    if (tucked) {
      fore.L = fore.R = (donut ? PI / 2 + 0.75 : PI / 2 - 0.1) - a;
      carp.L = carp.R = 0.05;
      paw.L = paw.R = -0.2;
    } else {
      fore.L = fore.R = -PI / 2 + 0.06 - a;
      carp.L = carp.R = 0.02;
      paw.L = paw.R = PI / 2 - 0.08;
    }
    const hy0 = hip(0, by);
    const hockY = (p) => hy0 + rot2(-q.l1, q.hz, p)[0] - q.legR * 1.1;
    const phi = hockY(0) <= 0 ? 0 : hockY(1.7) > 0 ? 1.7 : bisect(hockY, 0, 1.7);
    leg.BL = leg.BR = phi;
    leg.hL = leg.hR = -PI / 2 + 0.1 - phi;
    hindRoll = 0.3;
  };
  switch (pose) {
    case "walk": {
      const a = 0.32;
      Object.assign(leg, { FL: -a, FR: a, BL: a, BR: -a, hL: -a * 0.4, hR: a * 0.6 });
      fore.R = 0.35;
      carp.R = 0.25;
      by = q.Y - q.lf * (1 - Math.cos(a)) * 0.9;
      tail = -0.2;
      break;
    }
    case "run": {
      Object.assign(leg, { FL: -1.15, FR: -0.9, BL: 1, BR: 0.8, hL: 0.45, hR: 0.35 });
      fore.L = 0.15;
      fore.R = 0.35;
      carp.R = 0.3;
      by = q.Y - q.lf * (1 - Math.cos(0.6)) + q.legR;
      th = -0.06;
      nk = 0.1;
      tail = -0.15;
      tongue = true;
      break;
    }
    case "sit":
    case "paw": {
      th = bisect((t3) => rot2(q.shY, q.shZ, t3)[0] - q.lf - rot2(q.rumpY, q.rumpZ, t3)[0], -1.3, 0) - q.sitLift;
      by = -rot2(q.rumpY, q.rumpZ, th)[0];
      foreScale = (by + rot2(q.shY, q.shZ, th)[0]) / q.lf;
      leg.FL = leg.FR = -th;
      const [t1, t2] = hind(th, by, -1.2);
      leg.BL = leg.BR = t1;
      leg.hL = leg.hR = t2;
      nk = -th * (q.sitLift ? 1.1 : 1.25);
      hk = q.sitLift ? 0.1 : 0.15;
      tail = -0.95;
      sitTail = true;
      if (pose === "paw") {
        leg.FR = -th - 1.05;
        fore.R = 0.95;
        carp.R = 0.35;
        nk -= 0.1;
        tongue = true;
      }
      break;
    }
    case "lie":
      lie();
      nk = 0.15;
      yaw = 0.35;
      break;
    case "sleep":
    case "curl": {
      lie(!!q.curl, !!q.curl);
      solve = "rest";
      shut = true;
      curled = !!q.curl;
      nkYaw = pose === "sleep" ? 1 : 0.6;
      break;
    }
    case "eat": {
      solve = "eat";
      tail = -0.1;
      leg.FL = leg.FR = 0.04;
      break;
    }
    case "fetch":
      nk = -0.08;
      tail = -0.45;
      ball = true;
      break;
    case "happy":
      nk = -0.22;
      tail = -0.95;
      tongue = true;
      break;
    case "purr":
      lie(true);
      nk = 0.05;
      shut = true;
      break;
    default:
      break;
  }
  const lying = ["lie", "sleep", "curl", "purr"].includes(pose);
  body.rotation.set(th, 0, 0);
  body.position.y = by;
  const cu = curled ? q.curl : null;
  const yawOf = {};
  for (const [n, rp] of Object.entries(q.rest)) {
    const o = obj.getObjectByName(n);
    if (!o) continue;
    if (cu) {
      const pp = curlPt(rp[0], rp[1], rp[2], cu.zc, cu.k, cu.R);
      o.position.set(pp[0], pp[1], pp[2]);
      yawOf[n] = (rp[2] - cu.zc) * cu.k;
    } else {
      o.position.set(rp[0], rp[1], rp[2]);
      yawOf[n] = 0;
    }
  }
  vis(obj, "trunk", !cu);
  vis(obj, "trunkCurl", !!cu);
  const set = (n, x) => {
    const o = obj.getObjectByName(n);
    if (!o) return;
    o.rotation.order = "YXZ";
    o.rotation.set(x, (yawOf[n] ?? 0) + (n === "neck" ? nkYaw : 0), 0);
  };
  set("legFL", leg.FL);
  set("legFR", leg.FR);
  set("foreFL", fore.L);
  set("foreFR", fore.R);
  set("carpFL", carp.L);
  set("carpFR", carp.R);
  set("pawFLP", paw.L);
  set("pawFRP", paw.R);
  set("legBL", leg.BL);
  set("legBR", leg.BR);
  set("hockBL", leg.hL);
  set("hockBR", leg.hR);
  set("neck", nk);
  set("skull", hk);
  for (const sd of ["L", "R"]) {
    obj.getObjectByName(`legF${sd}`)?.scale.set(1, foreScale, 1);
    obj.getObjectByName(`pawF${sd}P`)?.scale.set(1, 1 / foreScale, 1);
    const hb = obj.getObjectByName(`legB${sd}`);
    if (hb) hb.rotation.z = (sd === "L" ? 1 : -1) * hindRoll;
  }
  const st = solve === "eat" ? q.eatStretch : 1;
  obj.getObjectByName("neck")?.scale.set(1, st, st);
  obj.getObjectByName("skull")?.scale.set(1, 1 / st, 1 / st);
  const t = obj.getObjectByName("tail");
  if (t) {
    t.rotation.order = "YXZ";
    t.rotation.x = lying ? q.tailPhi - Math.atan2(-0.3, -0.95) : -tail;
    t.userData.baseYaw = yaw;
    t.rotation.y = yaw + Number(obj.userData.wag ?? 0) * 0.6;
  }
  if (solve) {
    obj.updateMatrixWorld(true);
    const pz = obj.worldToLocal((obj.getObjectByName("pawFL") ?? body).getWorldPosition(_v)).z;
    if (solve === "eat") solveHead(obj, q.headR * 0.3, pz + q.L * q.eatReach, [-0.2, 2], [-0.6, 1.5]);
    else solveHead(obj, q.headR * 0.75 + q.legR * (cu ? 0.6 : 1.4), cu ? NaN : pz - q.headR * 0.2, [-0.3, 1.6], [-0.6, 1]);
  }
  obj.updateMatrixWorld(true);
  let low = Infinity;
  for (const n of ["pawFL", "pawFR", "pawBL", "pawBR"]) {
    const m = obj.getObjectByName(n);
    if (m) low = Math.min(low, obj.worldToLocal(m.getWorldPosition(_v)).y);
  }
  const standing = ["stand", "walk", "run", "eat", "fetch", "happy"].includes(pose);
  if (low !== Infinity && (standing ? Math.abs(low) > 1e-4 : low < 0)) body.position.y -= low;
  const tr = obj.getObjectByName("tailRest");
  if (tr) tr.rotation.set(0, yawOf.tailRest ?? 0, 0);
  const useRest = q.restTails && lying;
  const useSit = q.restTails && sitTail;
  vis(obj, "tail", !useRest && !useSit);
  vis(obj, "tailRest", useRest);
  vis(obj, "tailSit", useSit);
  vis(obj, "tongue", tongue);
  vis(obj, "ball", ball);
  vis(obj, "foodBowl", solve === "eat");
  vis(obj, "eyesOpen", !shut);
  vis(obj, "eyesClosed", shut);
  vis(obj, "harness", !["sleep", "curl", "lie", "purr"].includes(pose));
  obj.userData.pose = pose;
}
function setWag(obj, v) {
  obj.userData.wag = v;
  const t = obj.getObjectByName("tail");
  if (t) t.rotation.y = Number(t.userData.baseYaw ?? 0) + v * 0.6;
}
const BREEDS = {
  retriever: { Y: 0.46, L: 0.42, bw: 0.12, bh: 0.14, legR: 0.034, neckLen: 0.24, neckPitch: 0.73, neckR: 0.075, headR: 0.098, snout: 0.1, snoutR: 0.052, ears: "flop", earS: 1, tail: "feather", tailLen: 0.34, tailR: 0.026, coat: 14263130 },
  puppy: { Y: 0.165, L: 0.19, bw: 0.085, bh: 0.09, legR: 0.026, neckLen: 0.098, neckPitch: 0.83, neckR: 0.05, headR: 0.08, snout: 0.035, snoutR: 0.036, ears: "flop", earS: 1.05, tail: "thin", tailLen: 0.11, tailR: 0.015, coat: 14860686 },
  husky: { Y: 0.42, L: 0.4, bw: 0.11, bh: 0.13, legR: 0.032, neckLen: 0.225, neckPitch: 0.73, neckR: 0.075, headR: 0.085, snout: 0.09, snoutR: 0.04, ears: "point", earS: 0.9, tail: "bushy", tailLen: 0.28, tailR: 0.028, coat: 5198684, eye: 7321064 },
  lab: { Y: 0.45, L: 0.42, bw: 0.12, bh: 0.14, legR: 0.035, neckLen: 0.225, neckPitch: 0.73, neckR: 0.078, headR: 0.097, snout: 0.095, snoutR: 0.053, ears: "flop", earS: 0.9, tail: "otter", tailLen: 0.34, tailR: 0.03, coat: 2762276 },
  dalmatian: { Y: 0.47, L: 0.42, bw: 0.105, bh: 0.13, legR: 0.03, neckLen: 0.255, neckPitch: 0.78, neckR: 0.068, headR: 0.085, snout: 0.1, snoutR: 0.04, ears: "flop", earS: 0.85, tail: "thin", tailLen: 0.34, tailR: 0.022, coat: 15921128 },
  beagle: { Y: 0.27, L: 0.31, bw: 0.1, bh: 0.11, legR: 0.03, neckLen: 0.15, neckPitch: 0.78, neckR: 0.06, headR: 0.075, snout: 0.07, snoutR: 0.038, ears: "flop", earS: 1.3, tail: "thin", tailLen: 0.22, tailR: 0.02, coat: 12614202 }
};
const DOG_POSES = ["stand", "sit", "paw", "lie", "run", "walk", "fetch", "eat", "happy", "sleep"];
const CAT_POSES = ["stand", "walk", "sit", "eat", "lie", "purr", "curl", "sleep"];
const CATS = {
  tabby: { base: 9403752, dark: 4865843, light: 14273976, eye: 10208058, pattern: "tabby" },
  ginger: { base: 14715452, dark: 11690026, light: 16180168, eye: 14263594, pattern: "tabby" },
  black: { base: 2499365, dark: 1710105, light: 3814711, eye: 14729258, pattern: "solid" },
  white: { base: 15986922, dark: 14605010, light: 16777215, eye: 7321064, pattern: "solid" },
  calico: { base: 16052198, dark: 2762277, light: 14715452, eye: 10208058, pattern: "calico" },
  siamese: { base: 15392712, dark: 4863272, light: 16183266, eye: 6269160, pattern: "points" },
  tuxedo: { base: 2499365, dark: 1710105, light: 16052974, eye: 10208058, pattern: "bib" }
};
const HORSES = {
  bay: { coat: 8012838, mane: 1972760, socks: 1972760, blaze: false },
  chestnut: { coat: 10506797, mane: 8010270, socks: 15789284, blaze: true },
  palomino: { coat: 14266980, mane: 15985362, socks: null, blaze: true },
  black: { coat: 2499103, mane: 1315345, socks: null, blaze: false },
  grey: { coat: 13815494, mane: 9078658, socks: null, blaze: false, dapple: true }
};
function smallPet(b, s) {
  const vc = VC();
  const paintP = (g, part, off = [0, 0, 0]) => pv(g, (x, y, z) => s.coat(part, x, y, z), off, !!s.crisp);
  const E = (r, p, part, seg = 12, rot) => b.add(paintP(xf(ellipsoid(r[0], r[1], r[2], seg, Math.max(6, seg - 4)), { p, r: rot }), part), vc);
  let hp;
  let hr;
  if (s.kind === "rabbit") {
    E([0.085, 0.085, 0.11], [0, 0.088, -0.04], "body", 14);
    E([0.062, 0.078, 0.068], [0, 0.118, 0.045], "body", 12);
    for (const sd of [-1, 1]) {
      E([0.026, 0.017, 0.072], [sd * 0.058, 0.016, 0], "foot", 10);
      E([0.016, 0.016, 0.026], [sd * 0.028, 0.015, 0.098], "foot", 8);
      b.add(paintP(sweep([[sd * 0.032, 0.1, 0.07], [sd * 0.03, 0.05, 0.088], [sd * 0.028, 0.022, 0.094]], 0.014, { seg: 4, radial: 7, caps: false }), "body"), vc);
    }
    b.add(paintP(xf(blob(0.026, { seed: 3, amp: 0.15, detail: 1 }), { p: [0, 0.075, -0.15] }), "tail"), vc);
    hp = [0, 0.18, 0.075];
    hr = [0.05, 0.047, 0.058];
  } else if (s.kind === "hamster") {
    E([0.047, 0.043, 0.06], [0, 0.044, -5e-3], "body", 12);
    E([0.047, 0.041, 0.042], [0, 0.044, 0.026], "body", 12);
    for (const sd of [-1, 1]) {
      for (const fz of [0.034, -0.03]) {
        const fx = sd * 0.024;
        E([0.0105, 6e-3, 0.012], [fx, 6e-3, fz], "foot", 8);
        for (let i = 0; i < 3; i++) {
          const a = (i - 1) * 0.5;
          E([32e-4, 3e-3, 4e-3], [fx + Math.sin(a) * 0.01, 35e-4, fz + Math.cos(a) * 0.012], "foot", 4);
        }
      }
      E([9e-3, 8e-3, 7e-3], [sd * 0.016, 0.022, 0.07], "foot", 8);
      for (let i = 0; i < 3; i++) E([28e-4, 28e-4, 34e-4], [sd * 0.016 + (i - 1) * 5e-3, 0.015, 0.074], "foot", 4);
    }
    hp = [0, 0.049, 0.046];
    hr = [0.038, 0.035, 0.034];
  } else {
    b.add(
      paintP(
        sweep(
          [
            [0, 0.061, -0.06],
            [0, 0.06, -0.015],
            [0, 0.058, 0.03]
          ],
          (t) => [0.064 * (1 - 0.22 * t), 0.06 * (1 - 0.22 * t)],
          { seg: 8, radial: 12, caps: "round", up: [1, 0, 0] }
        ),
        "body"
      ),
      vc
    );
    for (const [tx, tz, ta] of [
      [0.022, -0.035, 0.5],
      [-0.024, -0.03, -0.5],
      [0, -0.07, 0]
    ]) {
      const ty = 0.06 + 0.058 * Math.sqrt(Math.max(0, 1 - (tx / 0.062) ** 2)) - 4e-3;
      b.add(paintP(xf(lathe([[0, 0], [0.013, 0], [4e-3, 0.014], [0, 0.022]], 5, 0), { p: [tx, ty, tz], r: [-0.7, 0, -ta] }), "body"), vc);
    }
    for (const sd of [-1, 1]) {
      for (const [fx, fz, fr] of [
        [0.028, 0.05, 1],
        [0.05, -0.055, 1.15]
      ]) {
        E([0.011 * fr, 6e-3, 0.014 * fr], [sd * fx, 6e-3, fz], "foot", 8);
        for (let i = 0; i < 3; i++) E([3e-3, 3e-3, 4e-3], [sd * fx + (i - 1) * 6e-3, 4e-3, fz + 0.013 * fr], "foot", 4);
      }
    }
    hp = [0, 0.071, 0.077];
    hr = [0.045, 0.042, 0.04];
  }
  const neck = b.part("neck", { p: hp });
  const H2 = (r, p, part, seg = 12) => neck.add(paintP(xf(ellipsoid(r[0], r[1], r[2], seg, Math.max(6, seg - 4)), { p }), part, hp), vc);
  H2(hr, [0, 0, 0], "head", s.kind === "hamster" ? 12 : 14);
  const gp = s.kind === "guineaPig";
  for (const sd of [-1, 1]) H2(gp ? [hr[0] * 0.56, hr[1] * 0.52, hr[2] * 0.4] : [hr[0] * 0.48, hr[1] * 0.45, hr[2] * 0.4], [sd * hr[0] * 0.38, -hr[1] * 0.3, hr[2] * (gp ? 0.6 : 0.68)], "snout", 8);
  if (s.blaze) {
    const bz = [];
    for (let i = 0; i <= 5; i++) {
      const a = 1.3 - i * 0.24;
      bz.push([0, Math.sin(a) * hr[1] * 1, Math.cos(a) * hr[2] * 1 + (i === 5 ? hr[2] * 0.1 : 0)]);
    }
    neck.add(sweep(bz, (t) => [hr[0] * (0.16 + 0.14 * t), hr[1] * 0.05], { seg: 10, radial: 6, caps: "round", up: [1, 0, 0] }), F(s.blaze));
  }
  if (s.kind === "hamster") for (const sd of [-1, 1]) H2([0.022, 0.02, 0.022], [sd * 0.03, -0.012, 8e-3], "snout", 8);
  neck.add(ellipsoid(hr[0] * 0.16, hr[1] * 0.12, hr[2] * 0.1, 8, 6), F("blush"), { p: [0, -hr[1] * 0.12, hr[2] * 0.98] });
  const eo = neck.part("eyesOpen");
  for (const sd of [-1, 1]) eyeBall(eo, [sd * hr[0] * 0.62, hr[1] * 0.22, hr[2] * 0.62], hr[0] * (s.kind === "hamster" ? 0.22 : 0.18), [sd, 0.15, 0.75]);
  for (const sd of [-1, 1]) {
    if (s.kind === "rabbit") {
      const ep = s.lop ? [sd * hr[0] * 0.8, hr[1] * 0.55, -hr[2] * 0.15] : [sd * hr[0] * 0.4, hr[1] * 0.75, -hr[2] * 0.25];
      const ear = neck.part(sd > 0 ? "earL" : "earR", { p: ep, r: s.lop ? [0, sd * 1.35, sd * 2.85] : [-0.28, 0, -sd * 0.18] });
      ear.add(paintP(extrude(earShape(0.02, s.lop ? 0.095 : 0.11, 0.9), 8e-3, { bevel: 3e-3, curveSegs: 6 }), "ear", [hp[0] + ep[0], hp[1] + ep[1], hp[2] + ep[2]]), vc);
      ear.add(extrude(earShape(0.011, 0.085, 0.9), 3e-3, { bevel: 12e-4, curveSegs: 5 }), F("blush"), { p: [0, 0.01, 45e-4] });
    } else if (s.kind === "hamster") {
      neck.add(paintP(xf(ellipsoid(0.011, 0.012, 4e-3, 8, 6), { p: [sd * 0.024, 0.03, -4e-3], r: [0, sd * 0.4, -sd * 0.3] }), "ear", hp), vc);
      neck.add(ellipsoid(7e-3, 8e-3, 2e-3, 8, 6), F("blush"), { p: [sd * 0.0245, 0.03, -5e-4], r: [0, sd * 0.4, -sd * 0.3] });
    } else {
      const et = { p: [sd * 0.04, 0.026, -0.01], r: [0.2, sd * 0.35, -sd * 1.95] };
      neck.add(paintP(xf(extrude(earShape(0.016, 0.03, 0.95), 4e-3, { bevel: 15e-4, curveSegs: 5 }), et), "ear", hp), vc);
      neck.add(xf(extrude(earShape(9e-3, 0.02, 0.95), 15e-4, { bevel: 6e-4, curveSegs: 4 }), et), F(14195344), { p: [sd * 35e-4, 2e-3, 3e-3] });
    }
  }
  neck.mark("head", [0, hr[1] * 0.3, 0]);
  neck.mark("mouth", [0, -hr[1] * 0.55, hr[2] * 0.9]);
  neck.mark("eye", [0, hr[1] * 0.22, hr[2] * 0.85]);
}
function bird(b0, s, seed) {
  const base = s.perch ?? 0;
  const b = base ? b0.at({ p: [0, base, 0] }) : b0;
  if (base) {
    const wood = M("wood.mid");
    const br = 9e-3;
    const half = 0.075;
    const st = b0.part("perch");
    st.add(cyl(br, half * 2 + 0.02, 14).translate(0, -half - 0.01, 0).rotateZ(PI / 2), wood, { p: [0, base - br, 2e-3] });
    for (const sd of [-1, 1]) st.add(cyl(br * 0.9, base - br - 0.012, 10), wood, { p: [sd * half, 0.012, 2e-3] });
    st.add(rbox(half * 2 + 0.05, 0.012, 0.09, 4e-3), M("wood.dark"), { p: [0, 6e-3, 2e-3] });
  }
  const vc = VC();
  const k = s.cols;
  const { len, w, h } = s;
  const Y = s.legLen + h * 0.82;
  const body = b.part("body", { p: [0, Y, 0], r: [-s.pitch, 0, 0] });
  const bodyCol = (x, y, z) => {
    const t = y / h;
    const fz = z / (len * 0.36);
    if (k.bib && fz > 0.55 && t > -0.2 && t < 0.5) return H(k.bib);
    let c = k.breast !== void 0 && fz > -0.1 && t < 0.45 ? H(k.breast) : t > 0.1 ? H(k.back) : H(k.belly);
    if (k.streak && t > 0.05 && noise3(x * 120, y * 60, z * 160, seed) > 0.58) c = c.multiplyScalar(0.55);
    return c;
  };
  body.add(pv(ellipsoid(w, h, len * 0.36, 14, 10), bodyCol), vc);
  if (s.breast) body.add(pv(xf(ellipsoid(w * 0.9 * s.breast, h * 0.78 * s.breast, len * 0.17 * s.breast, 12, 8), { p: [0, -h * 0.22, len * 0.13] }), bodyCol), vc);
  const nk = s.neck ?? 0;
  const hp = [0, h * 0.55 + nk, len * 0.27];
  const r = s.headR;
  const np0 = [0, h * 0.35, len * 0.18];
  const nb = body.part("neckP", { p: np0 }).at({ p: [-np0[0], -np0[1], -np0[2]] });
  const headCol = (x, y, z) => {
    if (k.mask !== void 0 && z > r * 0.45 && y < r * 0.35 && y > -r * 0.55) return H(k.mask);
    if (k.cap !== void 0 && y > r * 0.42) return H(k.cap);
    if (k.cheek !== void 0 && Math.abs(x) > r * 0.45 && y < r * 0.25) return H(k.cheek);
    if (k.breast !== void 0 && y < -r * 0.45 && z > -r * 0.2) return H(k.breast);
    return H(k.head);
  };
  const nR = s.neckR ?? 1.05;
  nb.add(
    pv(sweep([[0, h * 0.1, len * 0.12], [0, hp[1] * 0.6, hp[2] * 0.85], [0, hp[1] - r * 0.3, hp[2] - r * 0.1]], (t) => r * (nR < 1.05 ? nR * (1.3 - 0.45 * t) : 1.05 - 0.2 * t), { seg: 6, radial: 10, caps: [true, false] }), (x, y, z) => {
      if (k.collar !== void 0 && Math.abs(y - (hp[1] - r * 0.95)) < r * 0.12) return H(k.collar);
      if (k.neck !== void 0) return H(k.neck);
      return y > hp[1] - r * 0.9 ? headCol(x, y - hp[1], z - hp[2]) : bodyCol(x, y, z);
    }),
    vc
  );
  if (s.iridescent) {
    const irid = Object.assign(M("vc.gloss").clone(), { metalness: 0.6, roughness: 0.3 });
    const np = [0, hp[1] - r * 0.95, hp[2] - r * 0.12];
    nb.add(pv(xf(ellipsoid(r * 1.12, r * 0.62, r * 1.08, 10, 6), { p: np, r: [-0.35, 0, 0] }), (x, _y, z) => z - np[2] > r * 0.6 && Math.abs(x) < r * 0.5 ? H(8014490) : H(4168302)), irid);
  }
  const head = nb.part("head", { p: hp, r: [s.pitch, 0, 0] });
  head.add(pv(xf(sphere(r, 14, 10), { s: [1, s.crown ?? 1, 1] }), headCol), vc);
  if (s.crest) head.add(pv(xf(extrude(earShape(r * 0.35, r * s.crest, 0.4), r * 0.18, { bevel: r * 0.06, curveSegs: 4 }), { p: [0, r * 0.65, -r * 0.2], r: [-0.6, PI / 2, 0] }), () => H(k.cap ?? k.head)), vc);
  const bl = M(s.beakLook);
  const bz = r * 0.86;
  const jaw = head.part("jaw", { p: [0, -r * 0.18, bz] });
  if (s.beakType === "cone" || s.beakType === "gull") {
    const cone = (rr, l) => lathe([[0, 0], [rr, 0], [rr * 0.75, l * 0.4], [rr * 0.08, l * 0.97], [0, l]], 10, 0).rotateX(PI / 2);
    head.add(cone(s.beakR, s.beak).scale(1, 0.72, 1), bl, { p: [0, -r * 0.08, bz] });
    jaw.add(cone(s.beakR * 0.85, s.beak * 0.82).scale(1, 0.45, 1), bl, { p: [0, -s.beakR * 0.12, 0] });
    if (s.beakType === "gull") {
      head.add(sweep([[0, -r * 0.08 + s.beakR * 0.25, bz + s.beak * 0.6], [0, -r * 0.08 + s.beakR * 0.15, bz + s.beak * 0.95], [0, -r * 0.08 - s.beakR * 0.55, bz + s.beak * 1.08]], (t) => s.beakR * (0.42 - 0.3 * t), { seg: 6, radial: 7, caps: [false, "round"] }), bl);
      for (const sd of [-1, 1]) jaw.add(ellipsoid(s.beakR * 0.2, s.beakR * 0.34, s.beakR * 0.5, 6, 4), F(14169130), { p: [sd * s.beakR * 0.42, -s.beakR * 0.25, s.beak * 0.68] });
    }
    if (s.cere) head.add(ellipsoid(s.beakR * 1.25, s.beakR * 0.8, s.beak * 0.36, 8, 6), F(16052972), { p: [0, -r * 0.08 + s.beakR * 0.45, bz + s.beak * 0.16] });
  } else if (s.beakType === "hook") {
    head.add(sweep([[0, r * 0.05, bz - r * 0.25], [0, r * 0.02, bz + s.beak * 0.55], [0, -s.beak * 0.35, bz + s.beak * 0.85], [0, -s.beak * 0.8, bz + s.beak * 0.72]], (t) => s.beakR * (1.1 - 0.9 * t), { seg: 10, radial: 9, caps: [true, "round"] }), bl);
    jaw.add(ellipsoid(s.beakR * 0.75, s.beakR * 0.5, s.beak * 0.3, 8, 6), bl, { p: [0, -s.beakR * 0.3, s.beak * 0.15] });
  } else {
    head.add(ellipsoid(s.beakR * 1.15, s.beakR * 0.36, s.beak * 0.55, 10, 6), bl, { p: [0, -r * 0.12, bz + s.beak * 0.35], r: [0.18, 0, 0] });
    jaw.add(ellipsoid(s.beakR, s.beakR * 0.22, s.beak * 0.5, 10, 6), bl, { p: [0, -s.beakR * 0.25, s.beak * 0.33], r: [0.18, 0, 0] });
  }
  head.mark("beak", [0, -r * 0.15, bz + s.beak]);
  head.mark("mouth", [0, -r * 0.2, bz + s.beak * 0.5]);
  head.mark("eye", [0, r * 0.2, r * 0.8]);
  const eo = head.part("eyesOpen");
  for (const sd of [-1, 1]) eyeBall(eo, [sd * r * 0.68, r * 0.24, r * 0.5], r * 0.24, [sd, 0.12, 0.5], s.eye ?? "ink");
  const tailG = extrude(roundShape([[-s.tailW * 0.22, 0], [s.tailW * 0.22, 0], [s.tailW * 0.56, s.tail], [0, s.tail * 0.94], [-s.tailW * 0.56, s.tail]], s.tailW * 0.12, 3), s.tailW * 0.07 * (s.tailT ?? 1), { bevel: s.tailW * 0.025 * (s.tailT ?? 1), curveSegs: 3 });
  pv(tailG, (_x, y) => k.tailTip !== void 0 && y > s.tail * 0.78 ? H(k.tailTip) : H(k.tail));
  tailG.rotateX(-PI / 2);
  const tl = body.part("tail", { p: [0, h * 0.15, -len * 0.26], r: [-s.tailDrop, 0, 0] });
  tl.add(tailG, vc);
  if (s.curl) {
    for (const dx of [-1, 1]) {
      const c0 = [dx * w * 0.06, h * 0.62, -len * 0.27];
      const q0 = [c0[0], c0[1] - h * 0.06, c0[2] + len * 0.01];
      body.add(sweep([q0, [c0[0], c0[1] + h * 0.14, c0[2] - len * 0.02], [c0[0], c0[1] + h * 0.24, c0[2] + len * 0.015], [c0[0], c0[1] + h * 0.16, c0[2] + len * 0.035]], (t) => w * 0.085 * (1 - 0.55 * t), { seg: 10, radial: 6, caps: [false, "round"] }), F(1973274));
    }
  }
  const chord = s.span * 0.42;
  for (const sd of [1, -1]) {
    let wingTop = function(x, y) {
      if (s.mirrors && x > s.span * 0.8 && x < s.span * 0.94 && y > chord * 0.15 && y < chord * 0.45) return H(16185074);
      if (x > s.span * 0.6) return H(k.tip);
      if (k.bar !== void 0 && Math.abs(y - chord * 0.42) < chord * 0.07) return H(k.bar);
      if (y > chord * 0.62) return H(k.wing).multiplyScalar(0.82);
      return H(k.wing);
    };
    const sh = new Shape();
    const pts = [
      [0, 0],
      [s.span * 0.55, -chord * 0.05],
      [s.span * 0.97, chord * 0.18],
      [s.span, chord * 0.3]
    ];
    for (let f = 0; f < 4; f++) {
      pts.push([s.span * (0.93 - 0.06 * f), chord * (0.36 + 0.13 * f)]);
      pts.push([s.span * (0.965 - 0.065 * f), chord * (0.5 + 0.12 * f)]);
    }
    const n = 6;
    for (let i = 2; i <= n; i++) {
      const t = i / n;
      const x = s.span * (1 - t * 0.98);
      const y = chord * (0.4 + 0.6 * Math.sin(t * PI / 2)) + (i % 2 ? chord * 0.08 : 0);
      pts.push([x, y]);
    }
    sh.moveTo(pts[0][0], pts[0][1]);
    for (const p of pts.slice(1)) sh.lineTo(p[0], p[1]);
    sh.closePath();
    const wt = Math.max(15e-4, chord * 0.07);
    const g = extrude(sh, wt, { bevel: chord * 0.03, curveSegs: 4, deg: 0 });
    const under = (c0, z) => z < wt * 0.5 ? lerpC(c0, H(k.belly), 0.45) : c0;
    pv(g, (x, y, z) => under(wingTop(x, y), z));
    g.rotateX(-PI / 2);
    const bend = (gg) => {
      if (!s.wrist) return gg;
      const pa = gg.attributes.position;
      for (let i = 0; i < pa.count; i++) {
        const x = pa.getX(i);
        if (x > s.span * 0.45) pa.setZ(i, pa.getZ(i) - (x - s.span * 0.45) * s.wrist);
      }
      pa.needsUpdate = true;
      gg.computeVertexNormals();
      return gg;
    };
    bend(g);
    const le = pv(sweep([[0, 0, chord * 0.04], [s.span * 0.3, 0, chord * 0.02], [s.span * 0.55, 0, chord * 0.05], [s.span * 0.95, 0, -chord * 0.14]], (t) => chord * 0.09 * (1 - 0.7 * t), { seg: 10, radial: 6, caps: "round" }), (x) => x > s.span * 0.6 ? H(k.tip) : H(k.wing));
    bend(le);
    const wg = body.part(sd > 0 ? "wingL" : "wingR", { p: [sd * w * 0.78, h * 0.5, len * 0.16] });
    wg.add(pv(ellipsoid(w * 0.55, h * 0.3, chord * 0.5, 10, 6), () => H(k.wing)), vc, { p: [-sd * w * 0.15, -h * 0.08, -chord * 0.4] });
    wg.add(sd < 0 ? mirror(g, "x") : g, vc);
    wg.add(sd < 0 ? mirror(le, "x") : le, vc);
  }
  const tailTipZ = -len * 0.26 - s.tail * Math.cos(s.tailDrop);
  const tailTipY = h * 0.15 - s.tail * Math.sin(s.tailDrop);
  const tipZ = tailTipZ - (s.fold ?? 0);
  const tipY = Math.max(tailTipY + s.tailW * 0.1, h * 0.05) + h * 0.06;
  const z0 = len * 0.2;
  const tipF = 1 - (s.tipFrac ?? 0.7);
  const rz = len * 0.36;
  const sx = (y, z) => w * Math.sqrt(Math.max(0.06, 1 - (y / h) ** 2 - (z / rz) ** 2));
  const fw = s.foldW ?? 1;
  for (const sd of [1, -1]) {
    const fg = sweep(
      [
        [sd * sx(h * 0.45, z0) * 0.9, h * 0.45, z0],
        [sd * sx(h * 0.38, 0) * 0.92, h * 0.38, 0],
        [sd * sx(h * 0.36, -len * 0.24) * 0.9, h * 0.36, -len * 0.24],
        [sd * w * 0.22, tipY, tipZ]
      ],
      (t) => [w * 0.15 * fw * (1 - 0.55 * t), h * 0.48 * fw * (1 - 0.8 * Math.pow(t, 1.4))],
      { seg: s.bars ? 22 : 14, radial: 8, caps: "round", up: [1, 0, 0] }
    );
    const fgP = paint(fg, (_x, y, z) => {
      const f = (z0 - z) / (z0 - tipZ);
      if (f > tipF) return H(k.tip);
      if (k.bar !== void 0) {
        const nb2 = s.bars ?? 1;
        for (let i = 0; i < nb2; i++) if (Math.abs(f - (0.32 + i * 0.16)) < 0.045) return H(k.bar);
      }
      return y > h * 0.55 ? H(k.wing).multiplyScalar(1.05) : f > 0.45 ? H(k.wing).multiplyScalar(0.88) : H(k.wing);
    }, !!s.bars);
    body.part(sd > 0 ? "foldL" : "foldR").add(fgP, vc);
  }
  const legs = b.part("legs", { p: [0, s.legLen + h * 0.3, 0] });
  const lg = M(s.legLook);
  const top = s.legLen + h * 0.3;
  for (const sd of [-1, 1]) {
    const x = sd * (s.legX ?? w * 0.38);
    legs.add(sweep([[x, 0, 0], [x, -top * 0.5, -s.legR * 2], [x, -top + s.legR, 0]], s.legR, { seg: 5, radial: 6, caps: false }), lg);
    if (s.webbed) {
      const fl = s.legR * 6 * (s.footS ?? 1);
      const fs = new Shape();
      fs.moveTo(-s.legR * 0.8, 0);
      fs.lineTo(-fl * 0.62, fl * 0.86);
      fs.quadraticCurveTo(-fl * 0.3, fl * 0.78, 0, fl * 1.05);
      fs.quadraticCurveTo(fl * 0.3, fl * 0.78, fl * 0.62, fl * 0.86);
      fs.lineTo(s.legR * 0.8, 0);
      fs.closePath();
      const foot = extrude(fs, s.legR * 0.5, { bevel: s.legR * 0.2, curveSegs: 4 });
      foot.rotateX(PI / 2);
      legs.add(foot, lg, { p: [x, -top + s.legR * 0.45, -s.legR * 0.5], r: [0, sd * 0.15, 0] });
    } else {
      for (const a of [-0.45, 0, 0.45, PI]) {
        const tl2 = s.legR * (a === PI ? 5 : 7);
        legs.add(sweep([[x, -top + s.legR, 0], [x + Math.sin(a) * tl2, -top + s.legR * 0.9, Math.cos(a) * tl2]], s.legR * 0.8, { seg: 2, radial: 5, caps: [false, "round"] }), lg);
      }
    }
  }
  b.mark("feet", [0, 0, 0]);
  b.mark("head", [0, Y + hp[1] + r * 0.5, hp[2] * Math.cos(s.pitch)]);
  b.p.g.userData.bird = { Y, base, pitch: s.pitch, legLen: s.legLen, h, tailDrop: s.tailDrop };
}
const BIRD_POSES = ["perch", "eat", "sing", "fly"];
function birdPose(obj, pose) {
  const q = obj.userData.bird;
  const body = obj.getObjectByName("body");
  if (!q || !body) return;
  const get = (n) => obj.getObjectByName(n);
  let pitch = q.pitch;
  let headX = 0;
  let jaw = 0;
  let spread = false;
  let legs = true;
  let tuck = 0;
  let neckX = 0;
  let stretch = 1;
  let y = q.Y;
  let tailW = -q.tailDrop - q.pitch;
  switch (pose) {
    case "eat":
      pitch = -0.5;
      neckX = 0.5;
      headX = 0.92;
      stretch = 1.2;
      y = q.Y - q.legLen * 0.3;
      tailW = 0.28;
      break;
    case "sing":
      pitch = q.pitch + 0.2;
      neckX = -0.25;
      headX = -0.95;
      jaw = 0.85;
      stretch = 1.12;
      break;
    case "fly":
      pitch = 0.05;
      spread = true;
      tuck = 1.55;
      tailW = -0.06;
      break;
    case "swim":
      legs = false;
      y = q.Y - q.legLen - q.h * 0.45;
      break;
    default:
      break;
  }
  body.rotation.set(-pitch, 0, 0);
  body.position.y = y + (q.base ?? 0);
  const nkP = get("neckP");
  if (nkP) {
    nkP.rotation.set(neckX, 0, 0);
    nkP.scale.setScalar(stretch);
  }
  const head = get("head");
  if (head) {
    head.rotation.set(pitch + headX - neckX, 0, 0);
    head.scale.setScalar(1 / stretch);
  }
  const tl = get("tail");
  if (tl) tl.rotation.set(tailW + pitch, 0, 0);
  const j = get("jaw");
  if (j) j.rotation.set(jaw, 0, 0);
  const flap = Number(obj.userData.flap ?? 0.5);
  for (const [n, sd] of [
    ["wingL", 1],
    ["wingR", -1]
  ]) {
    const wg = get(n);
    if (!wg) continue;
    wg.rotation.order = "YXZ";
    if (spread) {
      wg.rotation.set(0, sd * 0.12, sd * (flap - 0.35) * 1.4);
      wg.scale.set(1, 1, 1);
    } else {
      wg.rotation.set(-PI / 2 + 0.12, sd * (PI / 2 + 0.16), 0);
      wg.scale.set(1, 1, 0.55);
    }
    wg.visible = spread;
  }
  vis(obj, "perch", !spread);
  vis(obj, "foldL", !spread);
  vis(obj, "foldR", !spread);
  const lg = get("legs");
  if (lg) {
    lg.visible = legs;
    lg.rotation.set(tuck, 0, 0);
  }
  obj.userData.birdPose = pose;
}
const BIRD_SPECIES = {
  songbird: { len: 0.15, w: 0.032, h: 0.034, headR: 0.02, beak: 0.015, beakR: 6e-3, beakType: "cone", tail: 0.055, tailW: 0.03, tailDrop: 0.25, span: 0.105, pitch: 0.45, legLen: 0.022, legR: 18e-4, cols: { back: 4161494, belly: 15855076, breast: 14254666, head: 4161494, wing: 3830984, tip: 2376302, tail: 3104680 }, beak2: 2762276, legs: 3814189 },
  robin: { len: 0.14, w: 0.036, h: 0.036, headR: 0.021, beak: 0.014, beakR: 55e-4, beakType: "cone", tail: 0.05, tailW: 0.03, tailDrop: 0.3, span: 0.1, pitch: 0.4, legLen: 0.024, legR: 18e-4, cols: { back: 9073488, belly: 15262422, breast: 14706734, head: 9073488, cheek: 14706734, wing: 8218182, tip: 5917236, tail: 7232064 }, beak2: 2762276, legs: 9071184 },
  finch: { len: 0.12, w: 0.028, h: 0.03, headR: 0.018, beak: 0.013, beakR: 65e-4, beakType: "cone", tail: 0.045, tailW: 0.026, tailDrop: 0.2, span: 0.085, pitch: 0.45, legLen: 0.018, legR: 15e-4, cols: { back: 15911219, belly: 16180106, head: 15911219, cap: 1973276, wing: 2499103, tip: 1710103, bar: 16052970, tail: 2499103 }, beak2: 15245434, legs: 10125424 },
  parrot: { len: 0.33, w: 0.058, h: 0.064, headR: 0.04, beak: 0.04, beakR: 0.016, beakType: "hook", tail: 0.15, tailW: 0.05, tailDrop: 0.1, span: 0.2, pitch: 1, legLen: 0.03, legR: 45e-4, perch: 0.17, cols: { back: 4170570, belly: 7127898, head: 4170570, cap: 14169130, cheek: 15913530, wing: 3840582, tip: 3104704, tail: 4170570, tailTip: 14169130 }, beak2: 3025448, legs: 9079434 },
  sparrow: { len: 0.15, w: 0.033, h: 0.033, headR: 0.02, beak: 0.014, beakR: 65e-4, beakType: "cone", tail: 0.055, tailW: 0.03, tailDrop: 0.25, span: 0.1, pitch: 0.35, legLen: 0.02, legR: 17e-4, cols: { back: 9071176, belly: 14209732, head: 10514504, cap: 9079430, cheek: 14867922, bib: 2762276, wing: 9071176, tip: 4864554, bar: 15525594, tail: 7230008, streak: true }, beak2: 4867136, legs: 11569776 },
  cardinal: { len: 0.21, w: 0.04, h: 0.042, headR: 0.026, beak: 0.02, beakR: 95e-4, beakType: "cone", tail: 0.09, tailW: 0.036, tailDrop: 0.25, span: 0.13, pitch: 0.45, legLen: 0.026, legR: 2e-3, crest: 1.3, cols: { back: 13115434, belly: 14170682, head: 14165550, mask: 1973276, wing: 11017252, tip: 8000538, tail: 11017252 }, beak2: 15759418, legs: 10119770 }
};
const FISH = {
  trout: { len: 0.36, D: 0.1, W: 0.075, peak: 0.7, back: 7240266, side: 13154464, belly: 15789280, fin: 9079386, pattern: "spots", tail: "fork", adipose: true },
  bass: { len: 0.4, D: 0.13, W: 0.095, peak: 0.7, back: 4151850, side: 9085016, belly: 15526088, fin: 6978106, pattern: "blotch", tail: "round", mouth: 1.5, double: true },
  pike: { len: 0.7, D: 0.07, W: 0.058, peak: 0.55, back: 3822128, side: 8030794, belly: 15789280, fin: 9071162, fin2: 11561530, pattern: "beans", dorsalAt: 0.08, dorsalLen: 0.13, tail: "fork", mouth: 1.3, flatHead: true },
  carp: { len: 0.5, D: 0.14, W: 0.1, peak: 0.65, back: 8018474, side: 12095294, belly: 15259808, fin: 9067066, pattern: "scales", dorsalLen: 0.38, tail: "fork", barbels: true },
  salmon: { len: 0.7, D: 0.11, W: 0.08, peak: 0.7, back: 4876928, side: 13686490, belly: 16053488, fin: 5925496, pattern: "spots", tail: "fork", adipose: true, kype: true },
  perch: { len: 0.25, D: 0.14, W: 0.09, peak: 0.68, back: 5925418, side: 13154378, belly: 15789280, fin: 9079386, fin2: 14707242, pattern: "bars", dorsalLen: 0.42, tail: "fork", double: true, spiny: true },
  mackerel: { len: 0.32, D: 0.085, W: 0.065, peak: 0.6, back: 2779770, side: 12110028, belly: 16053488, fin: 5929600, pattern: "waves", tail: "fork" },
  goldfish: { len: 0.08, D: 0.26, W: 0.2, peak: 0.6, back: 15228954, side: 15895082, belly: 16171120, fin: 15895082, pattern: "none", tail: "veil" },
  clownfish: { len: 0.09, D: 0.2, W: 0.16, peak: 0.6, back: 15755802, side: 15890978, belly: 16162896, fin: 15755802, fin2: 15755802, pattern: "bands", dorsalLen: 0.45, tail: "round", edge: 1973276, double: true }
};
function fish(b, s, scale, seed) {
  const L = s.len * scale;
  const D = s.D * L;
  const W = s.W * L;
  const bodyLen = L * 0.8;
  const z0 = -L * 0.5 + L * 0.2;
  const Y = D * 1.05;
  const prof = (t) => {
    const u = clamp(t, 0, 1);
    return Math.pow(Math.sin(PI * Math.pow(u, Math.log(0.5) / Math.log(s.peak))), 0.45) * 0.82 + 0.18 * (1 - u) * (1 - u * u);
  };
  const back = H(s.back);
  const side = H(s.side);
  const belly = H(s.belly);
  const dark = back.clone().multiplyScalar(0.45);
  const col = (x, y, z) => {
    const t = (z - z0) / bodyLen;
    const pr = Math.max(0.05, prof(t));
    const yy = (y - Y) / (D * pr);
    let c = yy > 0.35 ? lerpC(side, back, (yy - 0.35) * 2.2) : yy < -0.3 ? lerpC(side, belly, (-yy - 0.3) * 2.5) : side.clone();
    switch (s.pattern) {
      case "spots":
        if (yy > -0.2 && noise3(x * 90, y * 90, z * 90, seed) > 0.7) c = dark.clone();
        break;
      case "blotch":
        if (Math.abs(yy - 0.05) < 0.18 + 0.12 * noise3(z * 40, 0, x * 40, seed) && t > 0.1 && t < 0.85) c = dark.clone();
        break;
      case "beans":
        if (yy > -0.4 && noise3(x * 50, y * 60, z * 25, seed) > 0.62) c = H(14210208);
        break;
      case "scales": {
        const row = Math.floor((y - Y) / (D * 0.2) + 10);
        const u = (z - z0) / (L * 0.055) + row % 2 * 0.5;
        const f = u - Math.floor(u);
        if (yy > -0.6 && t > 0.08 && t < 0.78 && f < 0.2) c.multiplyScalar(0.62);
        else if (yy > -0.6 && f > 0.75) c.lerp(H(15784080), 0.25);
        break;
      }
      case "bars":
        if (yy > -0.35 && Math.sin(t * PI * 12) > 0.45 && t > 0.15 && t < 0.85) c = dark.clone();
        break;
      case "waves":
        if (yy > 0.25 && Math.sin(t * 60 + Math.sin(yy * 6) * 3) > 0.3) c = H(1714736);
        break;
      case "bands": {
        for (const bt of [0.22, 0.52, 0.8]) {
          const d = Math.abs(t - bt);
          if (d < 0.05) c = H(16316144);
          else if (d < 0.07) c = H(1973276);
        }
        break;
      }
      default:
        break;
    }
    const ga = 0.775 - 0.03 * yy * yy;
    if (Math.abs(t - ga) < 0.01 && Math.abs(yy) < 0.75) c.multiplyScalar(0.62);
    return c;
  };
  const g = surface(
    s.pattern === "scales" ? 18 : 16,
    s.pattern === "scales" ? 30 : 20,
    (u, v) => {
      const a = u * PI * 2;
      const t = v;
      const pr = v === 0 ? 0 : prof(t);
      const sy = Math.sin(a);
      const flat = s.flatHead && sy > 0 && t > 0.7 ? 1 - 0.4 * ((t - 0.7) / 0.3) : 1;
      return [Math.cos(a) * W * pr, Y + sy * D * pr * (sy < 0 ? 1.05 : flat) + D * 0.15 * (t - 0.5) * pr, z0 + t * bodyLen];
    },
    { closedU: true }
  );
  b.add(paint(g, col, s.pattern === "scales"), VC());
  const finMat = (c) => Object.assign(M(c, "tinted").clone(), { opacity: 0.88, side: 2, roughness: 0.5 });
  const fin = finMat(s.fin);
  const fin2 = finMat(s.fin2 ?? s.fin);
  const finShape = (pts) => roundShape(pts, D * 0.035, 2);
  const t2z = (t) => z0 + t * bodyLen;
  const topAt = (t) => Y + D * prof(t) + D * 0.15 * (t - 0.5) * prof(t);
  const finT = Math.max(15e-4, W * 0.07);
  const edgeMat = s.edge !== void 0 ? F(s.edge) : null;
  const finPlate = (pts, look, rim, at) => {
    const gg = extrude(finShape(pts), finT, { bevel: finT * 0.35, bevelSegs: 1, curveSegs: 2, deg: 30 });
    gg.rotateY(-PI / 2);
    gg.translate(finT / 2, 0, 0);
    (at ?? b).add(gg, look);
    if (edgeMat && rim) (at ?? b).add(sweep(rim.map((q) => [0, q[1], q[0]]), D * 0.035, { seg: rim.length * 2, radial: 4, caps: "round" }), edgeMat);
  };
  const dA = s.dorsalAt ?? 0.42;
  const dL = s.dorsalLen ?? 0.25;
  const dh = D * (s.pattern === "bars" ? 0.9 : 0.7);
  const dorsalFin = (t0, len, hgt, spikes, look) => {
    const base = [];
    for (let i = 0; i <= 6; i++) {
      const t = t0 + len * i / 6;
      base.push([t2z(t), topAt(t) - D * 0.1]);
    }
    const top = [];
    if (spikes) {
      for (let i = 0; i <= spikes * 2; i++) {
        const f = i / (spikes * 2);
        const t = t0 + len * f;
        const env = Math.sin(PI * (0.15 + 0.85 * (1 - f))) * 0.9 + 0.1;
        top.push([t2z(t), topAt(t) + hgt * env * (i % 2 ? 0.55 : 1)]);
      }
    } else {
      top.push([t2z(t0 + len * 0.15), topAt(t0 + len * 0.15) + hgt * 0.4], [t2z(t0 + len * 0.35), topAt(t0 + len * 0.35) + hgt], [t2z(t0 + len * 0.75), topAt(t0 + len * 0.75) + hgt * 0.85]);
    }
    const out = [...base, ...top.slice().reverse()];
    finPlate(out, look, top);
  };
  if (s.double) {
    dorsalFin(dA + dL * 0.55, dL * 0.45, dh * (s.spiny ? 1.05 : 0.95), s.spiny ? 6 : 0, fin);
    dorsalFin(dA, dL * 0.5, dh * 0.85, 0, fin);
    if (s.spiny) b.add(ellipsoid(finT, D * 0.12, D * 0.12, 6, 4), F(1973276), { p: [0, topAt(dA + dL * 0.62) + dh * 0.35, t2z(dA + dL * 0.62)] });
  } else dorsalFin(dA, dL, dh, 0, fin);
  if (s.adipose) {
    const t = 0.15;
    finPlate([[t2z(t - 0.03), topAt(t - 0.03) - D * 0.05], [t2z(t + 0.04), topAt(t + 0.04) - D * 0.05], [t2z(t + 0.02), topAt(t) + D * 0.22], [t2z(t - 0.02), topAt(t) + D * 0.2]], fin);
  }
  for (const [t, hh, f] of [
    [s.flatHead ? 0.12 : 0.25, 0.5, fin2],
    [0.55, 0.4, fin2]
  ]) {
    const tip = [t2z(t - 0.02), Y - D * prof(t) - D * hh];
    finPlate([[t2z(t), Y - D * prof(t) * 0.85], [t2z(t + 0.1), Y - D * prof(t + 0.1) * 0.85], tip], f, [[t2z(t + 0.1), Y - D * prof(t + 0.1) * 0.9], tip]);
  }
  const pf = extrude(roundShape([[0, 0], [-D * 0.7, D * 0.22], [-D * 0.78, -D * 0.04], [-D * 0.2, -D * 0.16]], D * 0.05, 3), Math.max(1e-3, W * 0.04), { bevel: W * 0.012, curveSegs: 3, deg: 30 });
  pf.rotateY(-PI / 2);
  for (const sd of [-1, 1]) b.add(pf.clone(), fin2, { p: [sd * W * prof(0.74) * 0.92, Y - D * 0.3, t2z(0.74)], r: [0, sd * 0.45, 0] });
  const tail = b.part("tail", { p: [0, Y, z0 + bodyLen * 0.03] });
  const veil = s.tail === "veil" || s.tail === "fan";
  const tl = L * (veil ? 0.62 : 0.22);
  const th = D * (veil ? 1.5 : 1.25);
  const tPts = s.tail === "round" ? [
    [0, D * 0.12],
    [-tl * 0.7, th * 0.8],
    [-tl, th * 0.45],
    [-tl * 1.05, 0],
    [-tl, -th * 0.45],
    [-tl * 0.7, -th * 0.8],
    [0, -D * 0.12]
  ] : veil ? [
    // long flowing double veil: two drooping lobes with a wavy trailing edge
    [0, D * 0.15],
    [-tl * 0.35, th * 0.85],
    [-tl * 0.7, th * 0.55],
    [-tl, th * 0.1],
    [-tl * 0.82, -th * 0.15],
    [-tl * 0.98, -th * 0.55],
    [-tl * 0.6, -th * 0.95],
    [-tl * 0.25, -th * 0.75],
    [0, -D * 0.15]
  ] : [
    [0, D * 0.1],
    [-tl * 0.85, th],
    [-tl, th * 0.92],
    [-tl * 0.6, 0],
    [-tl, -th * 0.92],
    [-tl * 0.85, -th],
    [0, -D * 0.1]
  ];
  finPlate(
    tPts.map((q) => [q[0], q[1]]),
    veil ? Object.assign(finMat(s.fin), { opacity: 0.75 }) : fin,
    tPts.slice(1, -1),
    tail
  );
  tail.add(ellipsoid(W * 0.2, D * 0.12, bodyLen * 0.06, 6, 4), F(s.back), { p: [0, 0, bodyLen * 0.02] });
  const ht = 0.86;
  const eyeR = Math.max(D * 0.26, L * 0.034) * (s.tail === "veil" ? 0.8 : 1);
  for (const sd of [-1, 1]) {
    const ey = 0.34;
    const ex = sd * W * prof(ht) * Math.sqrt(1 - ey * ey) * 0.92;
    eyeBall(b, [ex, Y + D * prof(ht) * ey, t2z(ht)], eyeR, [sd, 0.12, 0.2], s.eye ?? 15257712, "round");
  }
  const mz = t2z(0.985);
  b.add(ellipsoid(W * 0.18 * (s.mouth ?? 1), D * 0.06 * (s.mouth ?? 1), D * 0.08, 8, 4), "mouth.dark", { p: [0, Y + D * 0, mz] });
  if (s.flatHead) {
    b.add(pv(xf(ellipsoid(W * 0.42, D * 0.22, L * 0.07, 10, 6), { p: [0, Y + D * 0.02, mz - L * 0.02] }), col), VC());
  }
  if (s.kype) {
    b.add(sweep([[0, Y - D * 0.18, mz - D * 0.4], [0, Y - D * 0.2, mz + D * 0.12], [0, Y + D * 0.08, mz + D * 0.28]], (t) => [W * 0.22 * (1 - 0.5 * t), D * 0.09 * (1 - 0.4 * t)], { seg: 8, radial: 7, caps: "round", up: [1, 0, 0] }), F(lerpC(H(s.side), H(s.back), 0.5).getHex()));
  }
  if (s.barbels) for (const sd of [-1, 1]) b.add(sweep([[sd * W * 0.12, Y - D * 0.05, mz - D * 0.05], [sd * W * 0.3, Y - D * 0.3, mz - D * 0.1], [sd * W * 0.35, Y - D * 0.45, mz - D * 0.25]], D * 0.025, { seg: 5, radial: 4 }), F(s.side));
  b.mark("mouth", [0, Y, mz + D * 0.05]);
  b.mark("body", [0, Y, 0]);
  b.mark("eye", [0, Y + D * 0.22, t2z(ht)]);
  b.mark("grip", [0, Y, t2z(0.2)]);
}
function turtle(b, s) {
  const L = s.len;
  const rx = L * (s.sea ? 0.36 : 0.34);
  const rz = L * 0.42;
  const hs = L * s.hs;
  const base = s.sea ? L * 0.08 : L * 0.11;
  const shellC = H(s.shell);
  const seamC = H(s.seam);
  const sh = surface(
    24,
    9,
    (u, v) => {
      const a = u * PI * 2;
      const r = Math.sin(v * PI / 2) * (1 + (s.baby ? 0 : 0.04 * Math.cos(a * 11) * v * v));
      const y = base + hs * Math.pow(Math.cos(v * PI / 2), 0.85);
      const zz = Math.sin(a) * rz * r;
      return [Math.cos(a) * rx * r, y, zz * (s.sea && zz < 0 ? 1.15 : 1)];
    },
    { closedU: true }
  );
  const scute = (x, y, z) => {
    const v = 1 - (y - base) / hs;
    const ang = Math.atan2(z / rz, x / rx);
    let cell;
    if (v > 0.82) cell = Math.floor((ang + PI) / (PI * 2 / 22)) + 100;
    else if (Math.abs(x) < rx * 0.26 && v < 0.6) cell = Math.floor((z / rz + 1) * 2.5);
    else cell = Math.floor((ang + PI) / (PI * 2 / 8)) + 20;
    const shade = 0.82 + 0.3 * (cell * 37 % 7 / 7);
    const ring = Math.sin(v * 30) > 0.85 ? 0.85 : 1;
    if (s.sea) {
      const fa = (ang + PI) / (PI * 2 / 8) % 1;
      const fz = (z / rz + 1) * 2.5 % 1;
      const seam = v > 0.78 && v < 0.84 || v < 0.82 && (fa < 0.06 || fa > 0.94) && Math.abs(x) > rx * 0.24 || Math.abs(Math.abs(x) - rx * 0.26) < rx * 0.03 && v < 0.6 || Math.abs(x) < rx * 0.26 && v < 0.6 && (fz < 0.07 || fz > 0.93);
      if (seam) return s.baby ? lerpC(shellC, H(0), 0.55) : H(3811866);
    }
    return cell % 2 === 0 && v < 0.82 ? lerpC(shellC, seamC, 0.25).multiplyScalar(shade * ring) : shellC.clone().multiplyScalar(shade * ring);
  };
  b.add(paint(sh, scute, true), VC());
  b.add(ellipsoid(rx * 0.92, L * 0.035, rz * 0.92, 14, 6), F(s.plastron), { p: [0, base + L * 5e-3, 0] });
  const rim = [];
  for (let i = 0; i < 48; i++) {
    const a = i / 48 * PI * 2;
    const rr = 1 + (s.baby ? 0 : 0.04 * Math.cos(a * 11));
    const zz = Math.sin(a) * rz * rr;
    rim.push([Math.cos(a) * rx * rr, base + L * 8e-3, zz * (s.sea && zz < 0 ? 1.15 : 1)]);
  }
  b.add(sweep(rim, () => [L * 0.022, L * 0.014], { closed: true, seg: 48, radial: 5 }), F(s.baby ? s.plastron : s.sea ? 15258762 : s.seam));
  const skin = H(s.skin);
  const stripes = s.stripes !== void 0 ? H(s.stripes) : null;
  const skinP = (x, y, z) => stripes && Math.sin(x * (200 / L) + y * (120 / L)) > 0.6 ? stripes : s.sea && noise3(x * 60 / L, y * 60 / L, z * 60 / L, 3) > 0.62 ? skin.clone().multiplyScalar(0.6) : skin;
  const hy = base + L * 0.05;
  const head = b.part("headPart", { p: [0, hy, rz * 0.85] });
  const hr = L * (s.sea ? 0.085 : 0.075) * (s.baby ? 1.5 : 1);
  const neckEnd = s.sea ? [0, L * 0.035, L * 0.05] : [0, L * 0.045, L * 0.1];
  head.add(pv(sweep([[0, 0, -L * 0.08], [0, neckEnd[1] * 0.5, neckEnd[2] * 0.4], neckEnd], s.sea ? (t) => hr * (0.95 - 0.2 * t) : L * 0.05, { seg: 6, radial: 10, caps: false }), skinP, [0, hy, rz * 0.85]), VC());
  const hc = [0, neckEnd[1] + L * 0.015, neckEnd[2] + hr * 0.7];
  head.add(pv(xf(ellipsoid(hr * 0.85, hr * 0.75, hr * 1.1, 12, 8), { p: hc }), skinP, [0, hy, rz * 0.85]), VC());
  for (const sd of [-1, 1]) eyeBall(head, [sd * hr * 0.6, hc[1] + hr * 0.25, hc[2] + hr * 0.45], hr * 0.2, [sd, 0.2, 0.6]);
  head.add(sweep([[-hr * 0.55, hc[1] - hr * 0.25, hc[2] + hr * 0.5], [0, hc[1] - hr * 0.3, hc[2] + hr * 1.05], [hr * 0.55, hc[1] - hr * 0.25, hc[2] + hr * 0.5]], hr * 0.05, { seg: 8, radial: 4 }), "mouth.dark");
  head.mark("mouth", [0, hc[1] - hr * 0.3, hc[2] + hr * 1.05]);
  head.p.g.userData.hideShift = Math.max(0, rz * 0.85 + hc[2] + hr * 0.9 - rz * 1.03);
  head.p.g.userData.restZ = rz * 0.85;
  head.p.g.userData.restY = hy;
  head.p.g.userData.hideDrop = Math.max(0, hy + hc[1] - (base + hr * 0.55));
  b.mark("head", [0, hy + hc[1], rz * 0.85 + hc[2]]);
  for (const [n, sx, sz] of [
    ["flipperFL", 1, 1],
    ["flipperFR", -1, 1],
    ["flipperBL", 1, -1],
    ["flipperBR", -1, -1]
  ]) {
    const at = [sx * rx * 0.75, base + L * 0.02, sz * rz * 0.6];
    const limb = b.part(n, { p: at });
    if (s.sea) {
      const front = sz > 0;
      const fl = L * (front ? 0.6 : 0.2);
      const fs = new Shape();
      if (front) {
        fs.moveTo(0, -L * 0.04);
        fs.bezierCurveTo(fl * 0.3, L * 0.07, fl * 0.75, L * 0.04, fl, -L * 0.06);
        fs.bezierCurveTo(fl * 0.7, -L * 0.07, fl * 0.35, -L * 0.1, 0, -L * 0.11);
      } else {
        fs.moveTo(0, -L * 0.02);
        fs.bezierCurveTo(fl * 0.5, L * 0.05, fl * 1.15, L * 0.02, fl, -L * 0.07);
        fs.bezierCurveTo(fl * 0.9, -L * 0.15, fl * 0.3, -L * 0.13, 0, -L * 0.1);
      }
      fs.closePath();
      const g = extrude(fs, L * 0.03, { bevel: L * 0.012, curveSegs: 6 });
      g.rotateX(-PI / 2);
      g.rotateY(front ? -0.35 : 0.5);
      if (sx < 0) {
        limb.add(pv(mirror(g, "x"), skinP, at), VC(), { p: [0, -L * 0.04, 0] });
      } else limb.add(pv(g, skinP, at), VC(), { p: [0, -L * 0.04, 0] });
    } else {
      const ll = L * 0.13;
      limb.add(pv(sweep([[0, 0, 0], [sx * ll * 0.5, -ll * 0.15, sz * ll * 0.2], [sx * ll * 0.7, -base - L * 0.02 + L * 0.03, sz * ll * 0.35]], L * 0.04, { seg: 6, radial: 8, caps: [false, "round"] }), skinP, at), VC());
      for (let i = -1; i <= 1; i++) limb.add(sphere(L * 9e-3, 5, 4), F(15261896), { p: [sx * ll * 0.72 + i * L * 0.015, -base - L * 0.02 + L * 0.012, sz * ll * 0.35 + sz * L * 0.035] });
    }
  }
  b.add(pv(sweep([[0, base + L * 0.03, -rz * 0.85], [0, base + L * 0.01, -rz * 1.05]], (t) => L * 0.03 * (1 - 0.8 * t), { seg: 3, radial: 6, caps: [false, "round"] }), skinP), VC());
}
const wingGlass = (tint = 15003380, opacity = 0.5) => Object.assign(M(tint, "glass").clone(), { opacity, side: 2, depthWrite: false });
const WING_GLASS = () => wingGlass(15003380, 0.45);
function bug(b, s) {
  for (const g of s.segs) {
    const geo = g.blob ? blob(g.r, { seed: 5, amp: 0.1, detail: 1 }) : ellipsoid(g.r[0], g.r[1], g.r[2], 12, 8);
    xf(geo, { p: [0, s.Y + (g.y ?? 0), g.z] });
    if (typeof g.look === "function") b.add(pv(geo, g.look), g.mat ?? VC());
    else b.add(geo, g.mat ?? F(g.look));
  }
  const legC = colOf(s.leg);
  const leg = s.legDeco ? VC() : F(s.leg);
  const lg = (g) => s.legDeco ? paint(g, () => legC) : g;
  const reach = s.reach ?? 1;
  const kUp = s.kneeUp ?? 0.22;
  for (let i = 0; i < s.legPairs; i++) {
    const t = s.legPairs === 1 ? 0.5 : i / (s.legPairs - 1);
    const z = s.legZ[0] + (s.legZ[1] - s.legZ[0]) * t;
    const fan = (0.5 - t) * 2;
    for (const sd of [1, -1]) {
      const idx = i * 2 + (sd > 0 ? 0 : 1);
      const at = [sd * s.legX, s.Y, z];
      const p = b.part(`leg${idx}`, { p: at });
      const L = s.legLen * (s.legPairs === 4 ? 1 + 0.12 * Math.abs(fan) : 1);
      const knee = [sd * L * 0.45 * reach, L * kUp, fan * L * 0.3];
      const foot = [sd * L * 0.78 * reach, -s.Y + s.legR * 0.8, fan * L * 0.62];
      p.add(lg(sweep([[0, 0, 0], knee], (q) => s.legR * (1.25 - 0.15 * q), { seg: 3, radial: 6, caps: "round" })), leg);
      p.add(lg(sweep([knee, foot], (q) => s.legR * (1.05 - 0.6 * q), { seg: 4, radial: 6, caps: "round" })), leg);
      if (s.knees !== false) p.add(lg(sphere(s.legR * 1.2, 6, 4)), leg, { p: knee });
      const deco = s.legDeco?.(idx, knee, foot, sd);
      if (deco) p.add(paint(deco.geo, () => H(deco.col)), leg);
      if (s.spines) {
        for (let k = 1; k <= s.spines; k++) {
          const f = k / (s.spines + 1);
          const q = [knee[0] + (foot[0] - knee[0]) * f, knee[1] + (foot[1] - knee[1]) * f, knee[2] + (foot[2] - knee[2]) * f];
          p.add(lg(rod(q, [q[0] + sd * s.legR * 1.2, q[1] + s.legR * 2.4, q[2] - s.legR * 0.6], s.legR * 0.35, s.legR * 0.05, 3)), leg);
        }
      }
    }
  }
  if (s.antenna) {
    const a = s.antenna;
    for (const sd of [1, -1]) {
      const p0 = [sd * a.at[0], s.Y + a.at[1], a.at[2]];
      const pts = a.elbow ? [p0, [p0[0] + sd * a.len * 0.15, p0[1] + a.len * 0.4, p0[2] + a.len * 0.1], [p0[0] + sd * a.len * 0.4, p0[1] + a.len * 0.45, p0[2] + a.len * 0.55]] : [p0, [p0[0] + sd * a.len * 0.25, p0[1] + a.len * 0.35, p0[2] + a.len * 0.5], [p0[0] + sd * a.len * 0.45, p0[1] + a.len * 0.45, p0[2] + a.len * 0.9]];
      b.add(sweep(pts, a.r, { seg: 8, radial: 5, caps: "round", curve: a.elbow ? "linear" : "centripetal" }), F(s.leg));
      if (a.club) b.add(ellipsoid(a.club, a.club, a.club * 1.6, 6, 4), F(s.leg), { p: pts[2], r: aim([pts[2][0] - pts[1][0], pts[2][1] - pts[1][1], pts[2][2] - pts[1][2]]) });
    }
  }
  if (s.eyes) {
    const e = s.eyes;
    for (const sd of [1, -1]) {
      if (e.n && e.n > 2) {
        for (let k = 0; k < e.n / 2; k++) b.add(sphere(e.r, 6, 4), F(e.look), { p: [sd * (e.at[0] - k * e.r * 1.6), s.Y + e.at[1] + k % 2 * e.r * 1.4, e.at[2] - k * e.r * 0.4] });
      } else b.add(sphere(e.r, 8, 6), M(e.look, "gloss"), { p: [sd * e.at[0], s.Y + e.at[1], e.at[2]] });
    }
  }
  if (s.wings) {
    const w = s.wings;
    for (const sd of [1, -1]) {
      const part = b.part(sd > 0 ? "wingL" : "wingR", { p: [sd * w.at[0], s.Y + w.at[1], w.at[2]], r: [w.rise ?? 0, 0, sd * (w.lift ?? 0.12)] });
      for (let k = 0; k < (w.pairs ?? 1); k++) {
        const len = w.len * (k ? 0.75 : 1);
        const ww = w.w * (k ? 0.8 : 1);
        const a = w.sweep + k * 0.18;
        const c = [sd * Math.sin(a) * len * 0.5, -k * len * 0.02, -Math.cos(a) * len * 0.5];
        const look = typeof w.look === "object" ? w.look : M(w.look);
        part.add(ellipsoid(ww, len * 0.012, len * 0.5, 14, 4), look, { p: c, r: [0, sd * a, 0] });
        if (w.vein !== void 0) {
          const ring = [];
          for (let i = 0; i < 12; i++) {
            const th = i / 12 * PI * 2;
            ring.push([Math.cos(th) * ww * 0.98, len * 4e-3, Math.sin(th) * len * 0.49]);
          }
          const vl = F(w.vein);
          part.add(sweep(ring, len * 0.012, { closed: true, seg: 14, radial: 3 }), vl, { p: c, r: [0, sd * a, 0] });
          part.add(sweep([[ww * 0.35, len * 4e-3, len * 0.42], [ww * 0.2, len * 4e-3, -len * 0.4]], len * 8e-3, { seg: 2, radial: 3, caps: false }), vl, { p: c, r: [0, sd * a, 0] });
          for (const vx of [-0.25, -0.65]) part.add(sweep([[ww * 0.1, len * 4e-3, len * 0.42], [ww * vx * 0.6, len * 4e-3, 0], [ww * vx, len * 4e-3, -len * 0.38]], len * 6e-3, { seg: 3, radial: 3, caps: false }), vl, { p: c, r: [0, sd * a, 0] });
          part.add(sweep([[ww * 0.3, len * 4e-3, -len * 0.05], [-ww * 0.4, len * 4e-3, -len * 0.1]], len * 5e-3, { seg: 2, radial: 3, caps: false }), vl, { p: c, r: [0, sd * a, 0] });
        }
      }
    }
  }
}
function setWingFlap(obj, v, base = 0.12, amp = 1.1) {
  for (const [n, sd] of [
    ["wingL", 1],
    ["wingR", -1]
  ]) {
    const o = obj.getObjectByName(n);
    if (o) o.rotation.z = sd * (base + v * amp);
  }
}
const rings = (light, dark, z0, z1, n, width = 0.45) => (_x, _y, z) => {
  const t = (z - z0) / (z1 - z0);
  if (t < 0.08) return dark;
  const f = t * (n + 0.5);
  return f - Math.floor(f) < width && f > 0.5 ? dark : light;
};
function wingBlur(b, at, r, tint, name = "wingBlur") {
  const p = b.part(name);
  const m = Object.assign(M(tint, "glass").clone(), { opacity: 0.34, side: 2, depthWrite: false });
  const rim = Object.assign(M(new Color(tint).multiplyScalar(0.75).getHex(), "glass").clone(), { opacity: 0.55, depthWrite: false });
  for (const sd of [1, -1]) {
    const t = { p: [sd * (at[0] + r * 0.85), at[1], at[2]], r: [0, 0, sd * 0.3] };
    p.add(xf(disc(r, 18), { s: [1, 1, 0.75] }), m, t);
    p.add(xf(torus(r * 0.98, r * 0.025, 4, 24).rotateX(-PI / 2), { s: [1, 1, 0.75] }), rim, t);
  }
  p.p.g.visible = false;
}
function butterflyWing(part, side, R, hind, p) {
  const t0 = hind ? -1.65 : -0.75;
  const t1 = hind ? -0.35 : 0.42;
  const Rf = (th) => {
    const q = (th - t0) / (t1 - t0);
    return hind ? R * 0.72 * (0.45 + 0.55 * Math.sin(Math.PI * Math.pow(q, 0.8))) : R * (0.35 + 0.65 * Math.sin(Math.PI * Math.pow(q, 0.55)));
  };
  const g = surface(40, 12, (u, v) => {
    const th = t0 + (t1 - t0) * u;
    const r = Rf(th) * (0.04 + 0.96 * v);
    return [Math.cos(th) * r, 0, Math.sin(th) * r];
  });
  const base = H(p.base);
  const edge = H(p.edge);
  const VEINS = [0.1, 0.27, 0.44, 0.61, 0.78, 0.92];
  const gp = paint(g, (x, _y, z) => {
    const th = Math.atan2(z, x);
    const f = Math.hypot(x, z) / Rf(clamp(th, t0, t1));
    const q = (th - t0) / (t1 - t0);
    if (p.tip !== void 0 && !hind && q > 0.62 && f > 0.62 - (q - 0.62) * 0.6) return H(p.tip);
    if (p.spot !== void 0 && !hind) {
      for (const [sq, sf] of [[0.42, 0.6], [0.2, 0.55]]) if (Math.hypot((q - sq) * 2.2, f - sf) < 0.09) return H(p.spot);
    }
    if (f > 0.82) {
      if (p.dots !== void 0) {
        for (const [f0, ph] of [
          [0.88, 0],
          [0.95, 0.5]
        ]) {
          const k = q * 14 + ph;
          if (Math.abs(f - f0) < 0.025 && k - Math.floor(k) < 0.4) return H(p.dots);
        }
      }
      return edge;
    }
    if (p.apex !== void 0 && !hind && q > 0.72 && q < 0.95 && f > 0.62 && f < 0.78) {
      const k = q * 18;
      if (k - Math.floor(k) < 0.5) return H(p.apex);
    }
    if (p.veins !== void 0 && f > 0.12) {
      const qc = q + 0.06 * (f - 0.5);
      for (const vq of VEINS) if (Math.abs(qc - vq) < 0.016 + 0.01 * f) return H(p.veins);
      if (Math.abs(f - 0.5) < 0.025 && q > 0.27 && q < 0.61) return H(p.veins);
      if (f < 0.2) return H(p.veins);
    }
    if (p.bands !== void 0) {
      const px = (hind ? -z : x) / R;
      if (f < 0.18) return H(p.bands);
      for (const [b0, b1] of hind ? [[0.42, 0.5]] : [[0.18, 0.25], [0.38, 0.46], [0.6, 0.66]]) if (px > b0 && px < b1) return H(p.bands);
    }
    if (p.center !== void 0 && f < 0.35) return H(p.center);
    return base;
  }, true);
  const gg = side < 0 ? mirror(gp, "x") : gp;
  part.add(gg, doubleSided("vc.flat"));
  const ug = gg.clone();
  const ca = ug.attributes.color;
  const pale = H(15920344);
  const tmp = new Color();
  for (let i = 0; i < ca.count; i++) {
    tmp.setRGB(ca.getX(i), ca.getY(i), ca.getZ(i)).lerp(pale, 0.45);
    ca.setXYZ(i, tmp.r, tmp.g, tmp.b);
  }
  ug.translate(0, -6e-4, 0);
  part.add(ug, doubleSided("vc.flat"));
  if (p.tail && hind) {
    const th = t0 + (t1 - t0) * 0.28;
    const r0 = Rf(th) * 0.86;
    const L = R * p.tail;
    const dir = [Math.cos(th - 0.12), Math.sin(th - 0.12)];
    const nrmv = [-dir[1], dir[0]];
    const st = surface(8, 2, (u, v) => {
      const wdt = R * 0.07 * (1 - 0.65 * u) * (v - 0.5) * 2;
      return [Math.cos(th) * r0 + dir[0] * L * u + nrmv[0] * wdt, 2e-4, Math.sin(th) * r0 + dir[1] * L * u + nrmv[1] * wdt];
    });
    const stp = paint(st, () => edge, true);
    const sg = side < 0 ? mirror(stp, "x") : stp;
    part.add(sg, doubleSided("vc.flat"));
  }
}
function rockShard(r, seed) {
  return blob([r, r * 0.6, r * 0.85], { seed: seed + 11, amp: 0.25, detail: 0 });
}
const sym = (x, legs) => [
  { ...legs, name: `${legs.name}L`, at: [x, legs.at[1], legs.at[2]] },
  { ...legs, name: `${legs.name}R`, at: [-x, legs.at[1], legs.at[2]] }
];
const DINOS = {
  tRex: {
    name: "TYRANNOSAURUS REX",
    spine: [
      [-6.4, 2.3, 0.04, 0.04],
      [-4.6, 3, 0.28, 0.3],
      [-2.6, 3.4, 0.6, 0.6],
      [-0.8, 3.6, 0.88, 0.86],
      [0.6, 3.4, 0.98, 1],
      [1.9, 3.35, 0.74, 0.82],
      [2.8, 3.7, 0.45, 0.55],
      [3.35, 4.05, 0.42, 0.45]
    ],
    head: { at: [0, 4.05, 3.5], len: 1.5, r: 0.48, drop: 0.12 },
    legs: [
      ...sym(0.74, { name: "leg", at: [0, 3.25, -0.6], pts: [[0, 0, 0], [0, -1.4, 0.55], [0, -2.55, -0.25], [0, -3.25, 0.15]], r: 0.36 }),
      ...sym(0.62, { name: "arm", at: [0, 2.85, 2.1], pts: [[0, 0, 0], [0.14, -0.45, 0.28], [0.16, -0.55, 0.8]], r: 0.13 })
    ],
    col: [5205556, 8297038, 14734504],
    stripes: true
  },
  triceratops: {
    name: "TRICERATOPS",
    spine: [
      [-4.4, 1.15, 0.04, 0.04],
      [-3.1, 1.7, 0.24, 0.3],
      [-1.2, 2.35, 0.75, 0.85],
      [0.5, 2.3, 0.95, 1],
      [1.8, 2, 0.78, 0.85],
      [2.6, 1.85, 0.55, 0.6]
    ],
    head: { at: [0, 1.85, 2.8], len: 1.4, r: 0.55, drop: 0.45 },
    legs: [
      ...sym(0.75, { name: "leg", at: [0, 1.9, -1], pts: [[0, 0, 0], [0, -0.9, 0.25], [0, -1.6, -0.15], [0, -1.9, 0.05]], r: 0.3 }),
      ...sym(0.7, { name: "arm", at: [0, 1.55, 1.85], pts: [[0, 0, 0], [0.12, -0.75, 0], [0.08, -1.55, 0.1]], r: 0.24 })
    ],
    col: [6175774, 11039802, 15521448]
  },
  stegosaurus: {
    name: "STEGOSAURUS",
    spine: [
      [-4.6, 1.5, 0.05, 0.05],
      [-3.1, 2.4, 0.28, 0.34],
      [-0.9, 3.1, 0.72, 0.85],
      [0.8, 2.65, 0.7, 0.8],
      [1.9, 2.05, 0.52, 0.6],
      [2.8, 1.7, 0.3, 0.34]
    ],
    head: { at: [0, 1.72, 3], len: 0.85, r: 0.3, drop: 0.16 },
    legs: [
      ...sym(0.6, { name: "leg", at: [0, 2.6, -0.9], pts: [[0, 0, 0], [0, -1.2, 0.3], [0, -2.2, -0.15], [0, -2.6, 0.05]], r: 0.3 }),
      ...sym(0.5, { name: "arm", at: [0, 1.75, 1.8], pts: [[0, 0, 0], [0.05, -0.85, 0.05], [0.05, -1.75, 0.1]], r: 0.2 })
    ],
    col: [6715966, 9083474, 14471328],
    stripes: true
  },
  brachiosaurus: {
    name: "BRACHIOSAURUS",
    spine: [
      [-10.5, 2.8, 0.06, 0.06],
      [-7.2, 4.4, 0.4, 0.5],
      [-2.6, 5.7, 1.3, 1.5],
      [0.2, 6.5, 1.6, 1.8],
      [2.4, 7.5, 1.35, 1.55],
      [3.7, 8.7, 1, 1.15],
      [4.7, 10.3, 0.64, 0.72],
      [5.4, 11.8, 0.42, 0.46],
      [5.9, 12.9, 0.3, 0.32]
    ],
    head: { at: [0, 13.05, 6.05], len: 1.43, r: 0.52, drop: 0.15 },
    legs: [
      ...sym(1, { name: "leg", at: [0, 5, -2.4], pts: [[0, 0, 0], [0, -2.5, 0.35], [0, -4.6, -0.1], [0, -5, 0.1]], r: 0.55 }),
      // forelegs 1.25x the hind legs: the shoulder stands well above the hip
      ...sym(0.95, { name: "arm", at: [0, 7.3, 2.4], pts: [[0, 0, 0], [0, -3.7, -0.1], [0, -7.3, 0.15]], r: 0.52 })
    ],
    col: [5134960, 8688810, 14868178]
  }
};
function frillGeo(scallop, windows) {
  const sh = new Shape();
  const a0 = PI * 0.07;
  const a1 = PI * 0.93;
  const N = 48;
  const ro = (a) => 1.3 * (scallop ? 1 + 0.06 * Math.max(0, Math.cos((a - a0) * 18)) : 1);
  sh.moveTo(Math.cos(a0) * 0.35 * 1.05, Math.sin(a0) * 0.35);
  for (let i = 0; i <= N; i++) {
    const a = a0 + (a1 - a0) * i / N;
    sh.lineTo(Math.cos(a) * ro(a) * 1.05, Math.sin(a) * ro(a));
  }
  for (let i = N; i >= 0; i--) {
    const a = a0 + (a1 - a0) * i / N;
    sh.lineTo(Math.cos(a) * 0.35 * 1.05, Math.sin(a) * 0.35);
  }
  if (windows) {
    for (const sd of [-1, 1]) {
      const hp = new Path();
      hp.absellipse(sd * 0.42, 0.72, 0.2, 0.16, 0, PI * 2, true, sd * 0.5);
      sh.holes.push(hp);
    }
  }
  const g = extrude(sh, 0.07, { bevel: 0.02, curveSegs: 6, deg: 0 });
  g.translate(0, 0, -0.035);
  g.rotateX(-0.5);
  return g;
}
function spineAt(nodes, t) {
  const len = [0];
  for (let i2 = 1; i2 < nodes.length; i2++) len.push(len[i2 - 1] + Math.hypot(nodes[i2][0] - nodes[i2 - 1][0], nodes[i2][1] - nodes[i2 - 1][1]));
  const s = clamp(t, 0, 1) * len[len.length - 1];
  let i = 1;
  while (i < nodes.length - 1 && len[i] < s) i++;
  const f = (s - len[i - 1]) / Math.max(1e-9, len[i] - len[i - 1]);
  const a = nodes[i - 1];
  const b2 = nodes[i];
  return [a[0] + (b2[0] - a[0]) * f, a[1] + (b2[1] - a[1]) * f, a[2] + (b2[2] - a[2]) * f, a[3] + (b2[3] - a[3]) * f];
}
function dino(b, key, d, seed) {
  const [cBack, cSide, cBelly] = d.col.map(H);
  const vc = VC();
  const at = (z) => {
    const sp = d.spine;
    if (z <= sp[0][0]) return [sp[0][1], sp[0][3]];
    for (let i = 1; i < sp.length; i++)
      if (z <= sp[i][0]) {
        const f = (z - sp[i - 1][0]) / (sp[i][0] - sp[i - 1][0]);
        return [sp[i - 1][1] + (sp[i][1] - sp[i - 1][1]) * f, sp[i - 1][3] + (sp[i][3] - sp[i - 1][3]) * f];
      }
    const l = sp[sp.length - 1];
    return [l[1], l[3]];
  };
  const yMid = (z) => at(z)[0];
  const skin = (x, y, z) => {
    const [yc, hh] = at(z);
    const rel = (y - yc) / Math.max(0.05, hh);
    let c = rel > 0.3 ? cBack.clone() : rel < -0.2 ? lerpC(cSide, cBelly, clamp((-rel - 0.2) * 3, 0, 1)) : lerpC(cSide, cBack, clamp((rel + 0.1) * 2.5, 0, 1));
    if (d.stripes && rel > -0.05 && Math.sin(z * 2.6 + noise3(x, y, z, seed) * 1.5) > 0.5) c.multiplyScalar(0.62);
    if (noise3(x * 3, y * 3, z * 3, seed + 3) > 0.7) c.multiplyScalar(0.9);
    return c;
  };
  const pts = d.spine.map((n) => [0, n[1], n[0]]);
  const body = sweep(pts, (t) => {
    const n = spineAt(d.spine, t);
    return [n[2], n[3]];
  }, { seg: 40, radial: 14, caps: [false, "round"], up: [1, 0, 0] });
  b.add(pv(body, skin), vc);
  const h = d.head;
  const head = b.part("head", { p: h.at });
  const hp = (x, y, z) => skin(x, y + h.at[1], z + h.at[2]);
  const r = h.r;
  const deep = key === "tRex" ? 1.4 : 1;
  head.add(pv(sweep([[0, 0, -r * 0.6], [0, r * 0.05 * deep, h.len * 0.4], [0, -h.drop, h.len]], (t) => [r * (1 - 0.45 * t), r * deep * (1.05 - 0.5 * t)], { seg: 10, radial: 12, caps: [true, "round"], up: [1, 0, 0] }), hp), vc);
  const jaw = head.part("jaw", { p: [0, -r * 0.55 * deep, -r * 0.2] });
  jaw.add(pv(sweep([[0, 0, 0], [0, -r * 0.1, h.len * 0.55], [0, -h.drop * 0.5, h.len * 0.95]], (t) => [r * (0.86 - 0.4 * t), r * (key === "tRex" ? 0.62 : 0.4) * (1 - 0.35 * t)], { seg: 8, radial: 10, caps: [true, "round"], up: [1, 0, 0] }), (x, y, z) => hp(x, y - r * 0.55 - 0.4, z)), vc);
  const mouthIn = F(9054762);
  jaw.add(ellipsoid(r * 0.55, r * 0.06, h.len * 0.42, 10, 4), mouthIn, { p: [0, r * 0.32, h.len * 0.45] });
  if (key === "tRex") {
    const tooth = F(16051416);
    for (let i = 0; i < 9; i++) {
      const z = h.len * (0.25 + i * 0.085);
      const t = z / h.len;
      for (const sd of [-1, 1]) {
        head.add(lathe([[0, 0], [0.035, 0], [0, 0.11]], 5, 0).rotateX(PI), tooth, { p: [sd * r * (0.82 - 0.4 * t) * 0.88, -r * deep * (1 - 0.5 * t) * 0.85 - h.drop * t, z] });
        jaw.add(lathe([[0, 0], [0.03, 0], [0, 0.09]], 5, 0), tooth, { p: [sd * r * (0.82 - 0.4 * t) * 0.85, r * 0.3, z - r * 0] });
      }
    }
  }
  if (key === "triceratops") {
    const fr = frillGeo(true, false);
    head.add(paint(fr, (x, y, z) => {
      const rr = Math.hypot(x / 1.05, y * Math.cos(0.5) - z * Math.sin(0.5));
      return rr > 1.22 ? H(15785136) : rr > 1 ? lerpC(cSide, H(13131834), 0.85) : lerpC(cSide, H(13131834), 0.45);
    }, true), vc, { p: [0, 0.1, -0.15] });
    const horn = F(15787724);
    for (const sd of [-1, 1]) head.add(lathe([[0, 0], [0.13, 0], [0.08, 0.45], [0.03, 0.95], [0, 1.15]], 8, 0), horn, { p: [sd * 0.28, r * 0.75, 0.25], r: [1.3, 0, -sd * 0.12] });
    head.add(lathe([[0, 0], [0.1, 0], [0, 0.38]], 8, 0), horn, { p: [0, r * 0.35, h.len * 0.8], r: [0.45, 0, 0] });
    const beak = F(3813416);
    head.add(sweep([[0, -h.drop + r * 0.15, h.len - r * 0.05], [0, -h.drop - r * 0.05, h.len + r * 0.35], [0, -h.drop - r * 0.45, h.len + r * 0.42]], (t) => [r * 0.32 * (1 - 0.7 * t), r * 0.3 * (1 - 0.6 * t)], { seg: 8, radial: 8, caps: "round", up: [1, 0, 0] }), beak);
  }
  if (key === "brachiosaurus") {
    head.add(pv(xf(ellipsoid(r * 0.55, r * 0.5, r * 0.75, 10, 8), { p: [0, r * 0.75, h.len * 0.22] }), hp), vc);
  }
  if (key === "stegosaurus") {
    for (let i = 0; i < 15; i++) {
      const t = 0.12 + i * 0.055;
      const n = spineAt(d.spine, t);
      const size = 0.3 + 0.8 * Math.sin(PI * clamp((t - 0.1) / 0.75, 0, 1));
      const sh = roundShape([[-size * 0.42, 0], [-size * 0.52, size * 0.45], [0, size * 1.05], [size * 0.52, size * 0.45], [size * 0.42, 0]], size * 0.18, 4);
      const g = extrude(sh, 0.07, { bevel: 0.025, curveSegs: 4 });
      paint(g, (x, y) => Math.abs(x) / (size * 0.52) + y / (size * 1.05) > 0.95 || y > size * 0.85 ? H(10111526) : H(14186554));
      g.rotateY(PI / 2);
      b.add(g, vc, { p: [(i % 2 ? 1 : -1) * 0.1, n[1] + n[3] * 0.8, n[0]], r: [0, 0, (i % 2 ? -1 : 1) * 0.12] });
    }
    const spike = F(15260864);
    for (const sd of [-1, 1])
      for (let k = 0; k < 2; k++) {
        const n = spineAt(d.spine, 0.05 + k * 0.05);
        b.add(lathe([[0, 0], [0.07, 0], [0, 0.8]], 6, 0), spike, { p: [sd * 0.08, n[1] + 0.05, n[0]], r: [-0.5 + k * 0.2, 0, -sd * 0.9] });
      }
  }
  for (const sd of [-1, 1]) eyeBall(head, [sd * r * 0.72, r * 0.42, h.len * 0.12], r * 0.17, [sd, 0.3, 0.4], 14725168, "slit");
  head.mark("mouth", [0, -r * 0.5, h.len * 0.95]);
  b.mark("head", [h.at[0], h.at[1] + r * 0.4, h.at[2] + h.len * 0.3]);
  for (const lg of d.legs) {
    const p = b.part(lg.name, { p: lg.at });
    const legC = lerpC(cSide, cBack, 0.35);
    const fn = (x, y, z) => noise3(x * 3, y * 3, z * 3, seed + 3) > 0.68 ? legC.clone().multiplyScalar(0.88) : y + lg.at[1] > yMid(z + lg.at[2]) - 0.2 ? skin(x + lg.at[0], y + lg.at[1], z + lg.at[2]) : legC;
    const pts2 = lg.pts.map((q) => [q[0] * Math.sign(lg.at[0] || 1), q[1], q[2]]);
    const arm = lg.name.startsWith("arm") && key === "tRex";
    p.add(pv(sweep(pts2, (t) => lg.r * (1.35 - 0.7 * t), { seg: 7, radial: 7, caps: ["round", "round"] }), fn), vc);
    if (!arm) p.add(pv(sweep([[0, lg.r * 1.1, -lg.r * 0.2], [0, -lg.r * 0.2, lg.r * 0.15], [0, -lg.r * 2, lg.r * 0.35]], (t) => {
      const k = Math.sin(PI * (0.25 + 0.75 * t));
      return [lg.r * (lg.name.startsWith("leg") ? 1.6 : 1.3) * (0.45 + 0.55 * k), lg.r * 1.9 * (0.45 + 0.55 * k)];
    }, { seg: 8, radial: 12, caps: "round", up: [1, 0, 0] }), fn), vc);
    const end = pts2[pts2.length - 1];
    const claw = F(3025446);
    if (arm) {
      for (const k of [-1, 1]) p.add(lathe([[0, 0], [0.025, 0], [0, 0.12]], 5, 0), claw, { p: [end[0] + k * 0.03, end[1], end[2] + 0.04], r: [1.6, 0, 0] });
    } else if (key === "tRex") {
      for (const k of [-1, 0, 1]) {
        p.add(pv(sweep([[end[0], end[1], end[2]], [end[0] + k * 0.22, end[1] - 0.1, end[2] + 0.45]], lg.r * 0.32, { seg: 3, radial: 7, caps: [false, "round"] }), fn), vc);
        p.add(lathe([[0, 0], [0.05, 0], [0, 0.16]], 5, 0), claw, { p: [end[0] + k * 0.24, end[1] - 0.1, end[2] + 0.55], r: [1.5, 0, 0] });
      }
    } else {
      p.add(pv(xf(cyl(lg.r * 1.18, lg.r * 0.75, 14, lg.r * 0.85), { p: [end[0], -lg.at[1], end[2] + 0.04] }), fn), vc);
      p.add(cyl(lg.r * 1.2, lg.r * 0.08, 14), F(lerpC(cSide, H(0), 0.5).getHex()), { p: [end[0], -lg.at[1], end[2] + 0.04] });
      for (const k of [-1.5, -0.5, 0.5, 1.5]) p.add(ellipsoid(lg.r * 0.2, lg.r * 0.17, lg.r * 0.14, 6, 4), F(15260864), { p: [end[0] + k * lg.r * 0.42, -lg.at[1] + lg.r * 0.12, end[2] + 0.04 + lg.r * 1.12] });
    }
  }
}
const fossil = (seed, base = 13810834) => (x, y, z) => {
  const n = noise3(x * 6, y * 6, z * 6, seed);
  return H(base).multiplyScalar(n > 0.62 ? 0.72 : n < 0.3 ? 1.06 : 0.92);
};
function longBone(pts, r) {
  return sweep(pts, (t) => r * (0.75 + 0.6 * Math.pow(Math.abs(2 * t - 1), 3)), { seg: 10, radial: 8, caps: ["round", "round"] });
}
function skullGeo(len, h, w, kind) {
  const s = new Shape();
  const top = kind === "tri" ? 0.8 : 1;
  s.moveTo(0, h * 0.18);
  s.lineTo(len * 0.15, 0);
  s.lineTo(len * 0.97, h * 0.05);
  s.quadraticCurveTo(len * 1.03, h * 0.2, len * 0.95, h * 0.33);
  s.quadraticCurveTo(len * 0.6, h * 0.62 * top, len * 0.3, h * 0.95 * top);
  s.quadraticCurveTo(len * 0.08, h * 1.05 * top, 0, h * 0.75 * top);
  s.lineTo(0, h * 0.18);
  const hole = (cx, cy, rx, ry) => {
    const p = new Path();
    p.absellipse(cx, cy, rx, ry, 0, PI * 2, true, 0);
    s.holes.push(p);
  };
  hole(len * 0.09, h * 0.5 * top, len * 0.045, h * 0.17 * top);
  hole(len * 0.27, h * 0.64 * top, h * (kind === "tRex" ? 0.13 : 0.15), h * 0.15 * top);
  if (kind !== "stego") hole(len * 0.5, h * 0.36, len * 0.12, h * 0.12);
  hole(len * 0.84, h * 0.27, len * 0.04, h * 0.055);
  const g = extrude(s, w, {
    bevel: Math.min(w * 0.18, h * 0.05),
    curveSegs: 8,
    deg: 0,
    warp: (v) => {
      const u = clamp(v.x / len, 0, 1);
      v.z *= (1 - 0.62 * u) * (1 - 0.3 * clamp(v.y / h, 0, 1)) * (0.72 + 0.28 * clamp(u / 0.18, 0, 1));
    }
  });
  g.rotateY(-PI / 2);
  return g;
}
function upperTeeth(b, len, h, w, look, n, tl) {
  for (let i = 0; i < n; i++) {
    const t = 0.36 + i / Math.max(1, n - 1) * 0.56;
    const z = len * t;
    const half = w / 2 * (1 - 0.6 * t) * 0.8;
    const l = tl * (1 - 0.35 * Math.abs(t - 0.55) * 2);
    for (const sd of [-1, 1]) b.add(lathe([[0, 0], [l * 0.3, 0], [l * 0.18, l * 0.5], [0, l]], 6, 0).rotateX(PI), look, { p: [sd * half, h * 0.05 * t + l * 0.15, z], r: [-0.12, 0, 0] });
  }
}
function mandible(b, len, h, w, bone, mat, toothLook, n, tl) {
  for (const sd of [-1, 1]) {
    b.add(
      pv(
        sweep(
          [
            [sd * w * 0.36, -h * 0.02, 0],
            [sd * w * 0.3, -h * 0.07, len * 0.4],
            [sd * w * 0.12, -h * 0.04, len * 0.8],
            [sd * w * 0.02, -h * 0.03, len * 0.86]
          ],
          (t) => [w * 0.07 * (1 - 0.3 * t), h * (0.11 - 0.05 * t)],
          { seg: 12, radial: 7, caps: "round", up: [1, 0, 0] }
        ),
        bone
      ),
      mat
    );
    for (let i = 0; i < n; i++) {
      const t = 0.32 + i / Math.max(1, n - 1) * 0.46;
      const x = sd * (w * 0.36 + (w * 0.12 - w * 0.36) * ((t - 0) / 0.8));
      b.add(lathe([[0, 0], [tl * 0.26, 0], [0, tl * 0.85]], 6, 0), toothLook, { p: [x, h * 0.03, len * t] });
    }
  }
}
const fossilDirt = (seed, base = 13810834, ao = 0.05) => {
  const f = fossil(seed, base);
  const crust = H(7230006);
  return (x, y, z) => {
    const c = f(x, y, z).multiplyScalar(0.6 + 0.4 * clamp(y / ao, 0, 1));
    const n = noise3(x * 14 + 3, y * 14, z * 14, seed + 7);
    return n > 0.64 ? c.lerp(crust, 0.65) : c;
  };
};
function skeleton(b, o) {
  const d = DINOS[o.key];
  const lift = o.base;
  const bone = VC();
  const fp = fossil(o.seed);
  const groups = [];
  const gAt = [];
  const G = (i, at) => {
    const g = b.part(`bone${i}`, { p: [at[0], at[1] + lift, at[2]] });
    b.mark(`socket${i}`, [at[0], at[1] + lift, at[2]]);
    groups[i] = g;
    gAt[i] = at;
    return g;
  };
  const sp = (t) => spineAt(d.spine, t);
  const segAt = (t0, t1, gi2, n) => {
    const n0 = sp((t0 + t1) / 2);
    const g = G(gi2, [0, n0[1], n0[0]]);
    for (let i = 0; i < n; i++) {
      const t = t0 + (t1 - t0) * (i + 0.5) / n;
      const q = sp(t);
      const rr = Math.max(0.025, q[3] * 0.22);
      const at = [0, q[1] - n0[1], q[0] - n0[0]];
      const q2 = sp(t + (t1 - t0) / n);
      const step = Math.hypot(q2[0] - q[0], q2[1] - q[1]);
      const rz = Math.max(rr * 0.75, step * 0.62);
      g.add(pv(xf(blob([rr, rr * 0.9, rz], { seed: o.seed + i, amp: 0.12, detail: 1 }), { p: at, r: [Math.atan2(q2[1] - q[1], q2[0] - q[0]) * -1, 0, 0] }), fp), bone);
      if (q[3] > 0.12) g.add(pv(longBone([[0, at[1], at[2]], [0, at[1] + q[3] * 0.55, at[2] - q[3] * 0.08]], rr * 0.3), fp), bone);
    }
  };
  const h = d.head;
  const kind = o.key === "tRex" ? "tRex" : o.key === "triceratops" ? "tri" : "stego";
  const sk0 = [h.at[0], h.at[1] - h.r * 0.6, h.at[2] - h.r * 0.3];
  const sk = G(0, sk0);
  const sk3 = o.key === "stegosaurus" ? 1.35 : 1;
  const sl = h.len * 1.05 * sk3;
  const shh = h.r * (o.key === "tRex" ? 2 : 1.5) * sk3;
  const sw = h.r * 1.1 * sk3;
  const toothL = F(15524552);
  sk.add(pv(skullGeo(sl, shh, sw, kind), fp), bone);
  if (o.key === "tRex") upperTeeth(sk, sl, shh, sw, toothL, 10, 0.13);
  if (o.key === "triceratops") {
    sk.add(pv(frillGeo(true, true), fp, [0, h.r * 0.9, 0.1]), bone, { p: [0, h.r * 0.9, 0.1] });
    for (const sd of [-1, 1]) sk.add(lathe([[0, 0], [0.11, 0], [0.05, 0.6], [0, 1]], 7, 0), F(14733480), { p: [sd * 0.25, h.r * 1.3, 0.35], r: [1.05, 0, -sd * 0.15] });
  }
  const jw = G(1, [sk0[0], sk0[1] + 0.01, sk0[2] + sl * 0.1]);
  mandible(jw.at({ r: [0.12, 0, 0] }), sl * 0.95, shh, sw, (x, y, z) => fp(x, y + 1.3, z), bone, toothL, o.key === "tRex" ? 9 : 0, 0.11);
  segAt(0.72, 1, 2, 6);
  segAt(0.4, 0.72, 3, 9);
  segAt(0, 0.4, 5, 16);
  const rc = sp(0.6);
  const ribs = G(4, [0, rc[1], rc[0]]);
  for (let i = 0; i < 9; i++) {
    const q = sp(0.47 + i * 0.03);
    const zz = q[0] - rc[0];
    const yy = q[1] - rc[1];
    for (const sd of [-1, 1]) {
      ribs.add(pv(sweep([[sd * q[2] * 0.15, yy, zz], [sd * q[2] * 0.95, yy - q[3] * 0.25, zz + 0.05], [sd * q[2] * 0.9, yy - q[3] * 0.85, zz + 0.12], [sd * q[2] * 0.3, yy - q[3] * 1.05, zz + 0.18]], Math.max(0.02, q[3] * 0.05), { seg: 10, radial: 5, caps: "round" }), fp), bone);
    }
  }
  if (o.key === "stegosaurus") {
    const grpOf = (t) => t < 0.4 ? 5 : t < 0.72 ? 3 : 2;
    for (let i = 0; i < 15; i++) {
      const t = 0.12 + i * 0.055;
      const n = sp(t);
      const gi2 = grpOf(t);
      const o0 = gAt[gi2];
      const size = 0.3 + 0.8 * Math.sin(PI * clamp((t - 0.1) / 0.75, 0, 1));
      const sh = roundShape([[-size * 0.42, 0], [-size * 0.52, size * 0.45], [0, size * 1.05], [size * 0.52, size * 0.45], [size * 0.42, 0]], size * 0.18, 4);
      const g = extrude(sh, 0.05, { bevel: 0.02, curveSegs: 4 });
      g.rotateY(PI / 2);
      const pp = [(i % 2 ? 1 : -1) * 0.07, n[1] + Math.max(0.025, n[3] * 0.22) * 0.6 + n[3] * 0.35 - o0[1], n[0] - o0[2]];
      groups[gi2].add(pv(xf(g, { p: pp, r: [0, 0, (i % 2 ? -1 : 1) * 0.12] }), fp), bone);
    }
    for (const sd of [-1, 1])
      for (let k = 0; k < 2; k++) {
        const n = sp(0.05 + k * 0.05);
        const o0 = gAt[5];
        groups[5].add(pv(xf(lathe([[0, 0], [0.06, 0], [0.03, 0.4], [0, 0.75]], 7, 0), { p: [sd * 0.06, n[1] + 0.04 - o0[1], n[0] - o0[2]], r: [-0.5 + k * 0.2, 0, -sd * 0.9] }), fp), bone);
      }
  }
  const pq = sp(0.4);
  const pel = G(6, [0, pq[1] - pq[3] * 0.3, pq[0]]);
  pel.add(pv(blob([pq[2] * 0.75, pq[3] * 0.45, pq[3] * 0.7], { seed: o.seed + 9, amp: 0.12, detail: 1 }), fp), bone);
  let gi = 7;
  for (const lg of d.legs) {
    const g = G(gi++, lg.at);
    const pts2 = lg.pts.map((q) => [q[0] * Math.sign(lg.at[0] || 1), q[1], q[2]]);
    for (let k = 0; k < pts2.length - 1; k++) g.add(pv(longBone([pts2[k], pts2[k + 1]], lg.r * (0.38 - k * 0.06)), fp), bone);
    const end = pts2[pts2.length - 1];
    for (const k of [-1, 0, 1]) g.add(pv(longBone([end, [end[0] + k * lg.r * 0.5, end[1] - lg.r * 0.2, end[2] + lg.r * 1.2]], lg.r * 0.1), fp), bone);
    let sq = sp(0);
    for (let k = 1; k <= 64; k++) {
      const c2 = sp(k / 64);
      if (Math.abs(c2[0] - lg.at[2]) < Math.abs(sq[0] - lg.at[2])) sq = c2;
    }
    const top = [Math.sign(lg.at[0] || 1) * Math.min(Math.abs(lg.at[0]), sq[2] * 0.25) - lg.at[0], sq[1] - Math.max(0.025, sq[3] * 0.22) * 0.4 - lg.at[1], sq[0] - lg.at[2]];
    if (Math.hypot(top[0], top[1], top[2]) > lg.r * 0.6) g.add(pv(sweep([[0, 0, 0], [top[0] * 0.5, top[1] * 0.55, top[2] * 0.5 - lg.r * 0.1], top], (t) => lg.r * (0.3 - 0.12 * t), { seg: 4, radial: 6, caps: "round" }), fp), bone);
  }
  let zMin = Infinity;
  let zMax = -Infinity;
  for (const n of d.spine) {
    zMin = Math.min(zMin, n[0]);
    zMax = Math.max(zMax, n[0]);
  }
  zMax = Math.max(zMax, h.at[2] + h.len);
  const pl = (zMax - zMin) * 0.85;
  const pz = (zMax + zMin) / 2;
  b.add(rbox(2.4, lift - 0.06, pl, 0.04), M("stone.dark"), { p: [0, (lift - 0.06) / 2, pz] });
  b.add(rbox(2.56, 0.05, pl + 0.16, 0.02), M("stone.light"), { p: [0, lift - 0.04, pz] });
  b.add(rbox(2.42, 0.03, pl + 0.02, 0.01), M("metal.brass"), { p: [0, 0.06, pz] });
  const post = M("metal.dark");
  const cradle = (gi2, z, y, rr) => {
    const pp = b.part(`post${gi2}`);
    pp.add(cyl(0.035, y - rr, 8), post, { p: [0, lift, z] });
    pp.add(xf(torus(rr * 1.05, 0.02, 6, 12, PI), { p: [0, lift + y, z], r: [0, 0, PI] }), post);
    pp.add(sphere(0.05, 8, 6), post, { p: [0, lift + y - rr, z] });
  };
  const cr = [[0.2, 5], [0.5, 3], [0.86, 2]];
  for (const [t, gi2] of cr) {
    const q = sp(t);
    if (q[0] < pz - pl / 2 || q[0] > pz + pl / 2) continue;
    cradle(gi2, q[0], q[1], Math.max(0.05, q[3] * 0.22) * 1.05);
  }
  cradle(0, sk0[2] + sl * 0.12, sk0[1] + sw * 0.4, sw * 0.6);
  const lz = pz + pl / 2 + 0.7;
  b.add(cyl(0.05, 0.95, 10), post, { p: [0, 0, lz] });
  b.add(cyl(0.24, 0.04, 16), post, { p: [0, 0, lz] });
  const plaque = b.at({ p: [0, 1, lz + 0.03], r: [-0.6, 0, 0] });
  plaque.add(rbox(0.9, 0.6, 0.05, 0.014), M("metal.brass"), { p: [0, 0, -0.025] });
  labelPlate(plaque.at({ p: [0, 0, 2e-3] }), { w: 0.82, h: 0.52, text: d.name, bg: "#2a2622", fg: "#e8d8a8", plate: false, name: "label" });
  b.mark("plaque", [0, 1, lz + 0.06], [-0.6, 0, 0]);
  return gi;
}
function setComplete(obj, v) {
  const parts = [];
  for (let i = 0; i < 16; i++) {
    const o = obj.getObjectByName(`bone${i}`);
    if (o) parts.push(o);
  }
  const order = [9, 10, 7, 8, 5, 4, 1, 2, 3, 6, 0];
  const keep = Math.round(clamp(v, 0, 1) * parts.length);
  order.forEach((idx, rank) => {
    const show = parts.length - rank <= keep;
    const o = obj.getObjectByName(`bone${idx}`);
    if (o) o.visible = show;
    const pp = obj.getObjectByName(`post${idx}`);
    if (pp) pp.visible = show;
  });
}
const lib38 = {
  dog: {
    desc: "Dog, 0.6 m at the shoulder (retriever; puppy 0.27 m with a big head and short legs): muscular tapered legs with haunch mass, jointed forelegs (shoulder / elbow / wrist), skull pivot; poses stand / sit (tail lying beside the haunch) / paw / lie (sphinx, tail curled on the floor) / run (extended gallop) / walk / fetch (ball in mouth, ball anchor) / eat (muzzle at the bowl anchor) / happy (tongue) / sleep (spine curled ~140 deg, legs tucked, tail round the nose, eyes shut), tail wag; breeds retriever, puppy, husky (sled harness, hidden when resting), lab, dalmatian (round spots), beagle",
    category: "creatures",
    tags: ["dog", "puppy", "pet", "retriever", "husky", "sled dog", "labrador", "dalmatian", "beagle", "animal", "vet"],
    variants: ["retriever", "puppy", "husky", "lab", "dalmatian", "beagle"],
    slots: { coat: "hair.blond", marking: "cotton", nose: "ink", collar: "paint.primary" },
    anchors: ["mouth", "head", "tail", "back", "eye", "pawFL", "pawFR", "pawBL", "pawBR", "bowl", "ball"],
    budget: "character",
    heroScale: 1,
    states: {
      pose: { desc: "body pose", default: "stand", values: DOG_POSES, apply: (obj, v) => quadPose(obj, String(v)) },
      wag: { desc: "tail wag -1..1 (animate with sin(t * 12))", default: 0, range: [-1, 1], apply: (obj, v) => setWag(obj, Number(v)) }
    },
    gallery: {
      puppy: { variant: "puppy" },
      run: { state: { pose: "run" } },
      fetch: { state: { pose: "fetch", wag: 0.4 } },
      sit: { variant: "puppy", state: { pose: "sit" } },
      husky: { variant: "husky", state: { pose: "run" } },
      lab: { variant: "lab", state: { pose: "fetch" } },
      dalmatian: { variant: "dalmatian", state: { pose: "paw" } },
      beagle: { variant: "beagle", state: { pose: "walk", wag: 0.5 } },
      eat: { state: { pose: "eat" } },
      lie: { state: { pose: "lie", wag: 0.6 } },
      sleep: { variant: "husky", state: { pose: "sleep" } },
      happy: { variant: "puppy", state: { pose: "happy", wag: -0.7 } }
    },
    build(c) {
      const k = BREEDS[c.variant] ?? BREEDS.retriever;
      const coat = pickCol(c, "coat", k.coat);
      const white = c.overridden("marking") ? colOf(c.slot("marking")) : H(16052714);
      const black = H(2038811);
      const light = lerpC(coat, white, 0.45);
      const v = c.variant;
      const top = k.Y + k.bh * 0.25;
      const seed = c.seed;
      const fn = (part, x, y, z) => {
        if (v === "dalmatian") {
          if (part === "ear") return black;
          if (part === "torso") return coat;
          const n = noise3(x * 30 + 3, y * 30, z * 30, seed);
          return n > 0.74 ? black : coat;
        }
        if (v === "husky") {
          if (part === "ear") return coat;
          if (part === "snout" || part === "paw" || part === "leg") return white;
          if (part === "head") return y > k.Y + k.bh * 0.3 + k.neckLen * Math.sin(k.neckPitch) + k.headR * 0.3 && Math.abs(x) > k.headR * 0.12 ? coat : white;
          if (part === "tail") return y > k.Y + k.bh * 0.5 + 0.15 ? white : coat;
          return y > top - (part === "neck" ? -0.02 : 0) ? coat : white;
        }
        if (v === "beagle") {
          if (part === "paw" || part === "leg") return y < k.Y * 0.75 ? white : coat;
          if (part === "snout") return white;
          if (part === "tail") return z < -k.L / 2 - k.tailLen * 0.55 ? white : black;
          if (part === "head") return Math.abs(x) < k.headR * 0.14 && y < k.Y + k.bh + k.headR * 1.3 ? white : coat;
          if (part === "torso") return y > k.Y + k.bh * 0.35 && z < k.L * 0.35 ? black : y < k.Y - k.bh * 0.35 ? white : coat;
          if (part === "neck") return y < k.Y + k.bh * 0.6 && z > k.L / 2 ? white : coat;
          return coat;
        }
        if (v === "puppy") {
          if (part === "paw" || part === "snout") return white;
          if (part === "torso" || part === "neck") return y < k.Y - k.bh * 0.2 || z > k.L / 2 && y < k.Y + k.bh * 0.4 ? light : coat;
          if (part === "ear") return coat.clone().multiplyScalar(0.8);
          return coat;
        }
        if (v === "lab") return part === "snout" ? coat.clone().multiplyScalar(1.25) : coat;
        if (part === "tail" || part === "ear") return lerpC(coat, light, 0.35);
        if (part === "snout") return lerpC(coat, light, 0.55);
        if (part === "leg" || part === "paw") return lerpC(coat, light, 0.25 + 0.4 * clamp(1 - y / k.Y, 0, 1));
        const g = clamp((k.Y + k.bh * 0.25 - y) / (k.bh * 1.1), 0, 1);
        const chest = part === "neck" && z > k.L / 2 ? 0.25 : 0;
        return y > k.Y + k.bh * 0.75 ? coat.clone().multiplyScalar(0.88) : lerpC(coat, light, Math.min(0.85, g * 0.8 + chest));
      };
      const collar = c.m("collar");
      quad(c.b, {
        ...k,
        muzzle: "dog",
        coat: fn,
        nose: c.m("nose"),
        eyeLook: k.eye ?? "ink",
        pupil: k.eye ? "round" : void 0,
        eyeR: v === "puppy" ? 0.17 : 0.13,
        // soft-edged saddle (per-face paint gave the beagle saddle a sawtooth edge)
        crisp: false,
        curl: 2.4,
        haunch: 1.13,
        legMass: 1.25,
        sitWrap: 0.35,
        decorate: (neck) => {
          if (v === "husky") return;
          const nr = k.neckR * 1.02;
          const p = [0, Math.sin(k.neckPitch) * k.neckLen * 0.42, Math.cos(k.neckPitch) * k.neckLen * 0.42];
          const dir = [0, Math.sin(k.neckPitch), Math.cos(k.neckPitch)];
          neck.add(torus(nr, Math.max(6e-3, nr * 0.12), 6, 20), collar, { p, r: aim(dir) });
          neck.add(cyl(nr * 0.28, 4e-3, 10), M("metal.brass"), { p: [0, p[1] - nr * 1.05, p[2] + nr * 0.55], r: [PI / 2 - 0.5, 0, 0] });
        },
        decorateBody: (body, addTrunk) => {
          if (v === "dalmatian") {
            const spot = F(2038811);
            const z0 = -k.L / 2 - k.bh * 0.3;
            const z1 = k.L / 2 + k.bh * 0.15;
            for (let i = 0; i < 26; i++) {
              const t = 0.1 + 0.8 * c.rnd();
              const ph = -0.5 + (PI + 1) * c.rnd();
              const rx = k.bw * (0.82 + 0.22 * Math.sin(PI * t));
              const ry = k.bh * (0.82 + 0.2 * Math.sin(PI * t) + 0.12 * t);
              const yc = -k.bh * 0.05 + k.bh * 0.11 * t;
              const n = nrm([Math.cos(ph) / rx, Math.sin(ph) / ry, 0]);
              const sr = 0.01 + 6e-3 * c.rnd();
              addTrunk(xf(ellipsoid(sr, sr * (0.8 + 0.3 * c.rnd()), sr * 0.3, 6, 3), { p: [Math.cos(ph) * rx + n[0] * sr * 0.05, yc + Math.sin(ph) * ry + n[1] * sr * 0.05, z0 + (z1 - z0) * t], r: aim(n) }), spot);
            }
            return;
          }
          if (v !== "husky") return;
          const hb = body.part("harness");
          const web = F("fabric.primary");
          hb.add(strap(k.bw * 0.995, k.bh * 1.045, 0.011, 4e-3, k.L * 0.3), web);
          hb.add(strap(k.bw * 1.045, k.bh * 1.075, 0.011, 3e-3, -k.L * 0.05), web);
          hb.add(rbox(0.045, 0.014, k.L * 0.62, 6e-3), web, { p: [0, k.bh * 1.08, 0] });
          hb.add(torus(0.02, 5e-3, 6, 12), M("metal.steel"), { p: [0, k.bh * 1.08 + 0.02, -k.L * 0.3] });
        }
      });
    }
  },
  cat: {
    desc: "House cat, 0.25 m at the shoulder, 0.55 m with tail: coat is the variant (tabby, ginger, black, white, calico with hard-edged patches, siamese, tuxedo) and pose is an independent state (stand / walk / sit (tail wrapped round the front paws) / eat (muzzle at the bowl anchor) / lie (tail curved along the floor) / purr (loaf, paws tucked, eyes shut) / curl (donut, eyes shut) / sleep (donut with the head resting on the tail)); white face mask on calico / tuxedo",
    category: "creatures",
    tags: ["cat", "kitten", "pet", "kitty", "tabby", "animal", "cafe", "vet", "rescue"],
    variants: ["tabby", "ginger", "black", "white", "calico", "siamese", "tuxedo"],
    slots: { coat: "hair.grey", marking: "cotton", nose: "blush" },
    anchors: ["head", "mouth", "tail", "back", "eye", "pawFL", "pawFR", "pawBL", "pawBR", "bowl"],
    budget: "character",
    heroScale: 1.2,
    states: {
      pose: { desc: "body pose", default: "stand", values: CAT_POSES, apply: (obj, v) => quadPose(obj, String(v)) },
      wag: { desc: "tail swish -1..1", default: 0, range: [-1, 1], apply: (obj, v) => setWag(obj, Number(v)) }
    },
    gallery: {
      sit: { state: { pose: "sit" } },
      ginger: { variant: "ginger", state: { pose: "sit" } },
      black: { variant: "black", state: { pose: "walk" } },
      white: { variant: "white", state: { pose: "stand" } },
      calico: { variant: "calico", state: { pose: "lie" } },
      siamese: { variant: "siamese", state: { pose: "purr" } },
      tuxedo: { variant: "tuxedo", state: { pose: "curl" } },
      blackSleep: { variant: "black", state: { pose: "sleep" } },
      gingerSleep: { variant: "ginger", state: { pose: "sleep" } },
      tabbyEat: { state: { pose: "eat" } }
    },
    build(c) {
      const k = CATS[c.variant] ?? CATS.tabby;
      const base = pickCol(c, "coat", k.base);
      const dark = c.overridden("coat") ? base.clone().multiplyScalar(0.55) : H(k.dark);
      const light = c.overridden("marking") ? colOf(c.slot("marking")) : H(k.light);
      const Y = 0.17;
      const L = 0.24;
      const seed = c.seed;
      const hcY = Y + 0.075 * 0.45 + Math.sin(0.85) * 0.075 + 0.058 * 0.2;
      const hcZ = L / 2 + 0.075 * 0.05 + Math.cos(0.85) * 0.075 + 0.058 * 0.15;
      const face = (x, y, z) => z > hcZ + 0.02 && y < hcY - 8e-3 || z > hcZ + 0.035 && Math.abs(x) < 0.012 + Math.max(0, hcY + 0.02 - y) * 0.8 && y < hcY + 0.035;
      const fn = (part, x, y, z) => {
        switch (k.pattern) {
          case "tabby": {
            if (part === "snout" || part === "torso" && y < Y - 0.05 || part === "paw") return light;
            const n = noise3(x * 20, y * 20, z * 20, seed) * 0.6;
            const band = part === "tail" ? Math.sin(z * 90 + y * 40) : part === "leg" ? Math.sin(y * 110) : part === "head" ? Math.sin(x * 160) * (y > Y + 0.1 ? 1 : -1) : Math.sin(z * 75 + n * 4 + Math.abs(x) * 25);
            return band > 0.55 ? dark : base;
          }
          case "calico": {
            if (part === "snout" || part === "paw" || part === "torso" && y < Y) return base;
            if (part === "head") return face(x, y, z) ? base : x > 0 && y > hcY ? light : x < 0 && y > hcY + 0.01 ? dark : base;
            if (part === "ear") return x > 0 ? light : dark;
            const n = noise3(x * 10 + 7, y * 10, z * 10, seed + 2);
            return n > 0.6 ? dark : n < 0.36 ? light : base;
          }
          case "points":
            return part === "ear" || part === "snout" || part === "paw" || part === "tail" || part === "leg" && y < 0.08 || part === "head" && z > L / 2 + 0.11 ? dark : part === "torso" && y < Y ? light : base;
          case "bib":
            if (part === "head") return face(x, y, z) ? light : base;
            return part === "paw" || part === "snout" || part === "leg" && y < 0.05 || part === "neck" && z > L / 2 + 0.02 && y < Y + 0.06 || part === "torso" && z > L / 2 + 0.02 && Math.abs(x) < 0.045 && y < Y + 0.03 ? light : base;
          default:
            return part === "snout" ? lerpC(base, light, 0.5) : base;
        }
      };
      quad(c.b, {
        Y,
        L,
        bw: 0.07,
        bh: 0.075,
        legR: 0.017,
        neckLen: 0.075,
        neckPitch: 0.85,
        neckR: 0.04,
        headR: 0.058,
        snout: 0,
        snoutR: 0,
        muzzle: "cat",
        ears: "point",
        earS: 0.95,
        tail: "whip",
        tailLen: 0.24,
        tailR: 0.016,
        coat: fn,
        nose: c.overridden("nose") ? c.m("nose") : F(c.variant === "white" ? 13658234 : c.variant === "black" ? 3811882 : 14715544),
        eyeLook: k.eye,
        pupil: "slit",
        eyeR: 0.17,
        earInner: c.variant === "black" ? 6964806 : 14857392,
        whiskers: true,
        // soft (per-vertex) stripes and patches: crisp per-face paint broke them into triangle shards
        crisp: false,
        curl: 3.6,
        haunch: 1.06,
        sitWrap: 1,
        sitLift: 0.42
      });
    }
  },
  horse: {
    desc: "Horse, 1.6 m at the withers, 2.2 m to the poll, 2.3 m long: deep barrel (0.6 m wide), tapered arched neck, head angled down from the neck (wide cheeks, tapered muzzle with flared nostrils and a jaw line), crest mane of dark wedges plus forelock, full five-lock hanging tail, heavy forearms / gaskins with knee / hock / fetlock bulges, flared dark hooves, lighter belly and muzzle with darker lower legs; optional saddle + bridle (tack state, seat anchor on the saddle, independent of coat); poses stand / walk / eat (graze, muzzle at the bowl anchor); coats bay, chestnut, palomino, black, grey",
    category: "creatures",
    tags: ["horse", "pony", "ride", "farm", "stable", "animal", "equestrian", "mount"],
    variants: ["bay", "chestnut", "palomino", "black", "grey"],
    slots: { coat: "hair.brown", mane: "hair.black", tack: "leather", blanket: "fabric.primary" },
    anchors: ["back", "seat", "head", "mouth", "tail", "eye"],
    budget: "large",
    heroScale: 1,
    states: {
      pose: { desc: "body pose", default: "stand", values: ["stand", "walk", "eat"], apply: (obj, v) => quadPose(obj, String(v)) },
      tack: {
        desc: "saddle and bridle shown",
        default: false,
        apply: (obj, v) => {
          vis(obj, "saddle", !!v);
          vis(obj, "bridle", !!v);
        }
      },
      wag: { desc: "tail swish -1..1", default: 0, range: [-1, 1], apply: (obj, v) => setWag(obj, Number(v)) }
    },
    gallery: {
      saddled: { variant: "chestnut", state: { tack: true, pose: "walk" } },
      graze: { variant: "palomino", state: { pose: "eat" } },
      grey: { variant: "grey" }
    },
    build(c) {
      const k = HORSES[c.variant] ?? HORSES.bay;
      const coat = pickCol(c, "coat", k.coat);
      const mane = c.overridden("mane") ? c.slot("mane") : k.mane;
      const socks = k.socks === null ? null : H(k.socks);
      const white = H(15789284);
      const Y = 1.22;
      const L = 0.95;
      const bw = 0.29;
      const bh = 0.36;
      const seed = c.seed;
      const fn = (part, x, y, z) => {
        if (k.dapple && (part === "torso" || part === "neck")) {
          const n = noise3(x * 14, y * 14, z * 14, seed);
          if (n > 0.6) return coat.clone().multiplyScalar(0.82);
        }
        const tan = H(14206116);
        if (part === "leg" && socks && y < 0.42) return socks;
        if (part === "leg" && y < 0.75) return coat.clone().multiplyScalar(k.dapple ? 0.62 : 0.55 + 0.35 * clamp((y - 0.3) / 0.45, 0, 1));
        if (part === "snout" && k.blaze && Math.abs(x) < 0.04) return white;
        if (part === "head" && k.blaze && Math.abs(x) < 0.035 && z > 0.9) return white;
        if (part === "snout") return lerpC(coat, tan, 0.18);
        if (part === "torso" && y < Y - bh * 0.45) return lerpC(coat, tan, 0.3 * clamp((Y - bh * 0.45 - y) / (bh * 0.4), 0, 1) + 0.1);
        if (part === "torso" && y > Y + bh * 0.7) return coat.clone().multiplyScalar(0.9);
        return coat;
      };
      const tack = c.m("tack");
      quad(c.b, {
        Y,
        L,
        bw,
        bh,
        legR: 0.05,
        legMass: 1.6,
        haunch: 1.06,
        neckLen: 0.78,
        neckPitch: 0.82,
        neckR: 0.23,
        headR: 0.16,
        snout: 0.36,
        snoutR: 0.095,
        muzzle: "horse",
        ears: "horse",
        earS: 1,
        tail: "horse",
        tailLen: 0.92,
        tailR: 0.06,
        coat: fn,
        nose: "ink",
        hoof: 3024932,
        knees: true,
        mane,
        eyeR: 0.2,
        decorate: (_neck, head, hc, h, a, tip) => {
          const br = head.part("bridle");
          const snR = 0.095;
          const dir = nrm([0, tip[1] - a[1], tip[2] - a[2]]);
          const nb = [0, a[1] + (tip[1] - a[1]) * 0.62, a[2] + (tip[2] - a[2]) * 0.62];
          br.add(xf(torus(1, 0.012, 6, 22), { s: [snR * 0.85, snR * 0.98, 1] }), tack, { p: nb, r: aim(dir) });
          for (const sd of [-1, 1]) {
            br.add(sweep([[sd * snR * 0.82, nb[1] + 0.01, nb[2] - 0.02], [sd * h * 0.8, hc[1] - h * 0.1, hc[2] + h * 0.2], [sd * h * 0.45, hc[1] + h * 0.66, hc[2] - h * 0.3]], 0.011, { seg: 10, radial: 5 }), tack);
            br.add(torus(0.025, 5e-3, 6, 12), M("metal.steel"), { p: [sd * snR * 0.72, tip[1] + 0.022, tip[2] - 0.068], r: [0, PI / 2, 0] });
          }
          br.add(sweep([[-h * 0.45, hc[1] + h * 0.66, hc[2] - h * 0.3], [0, hc[1] + h * 0.9, hc[2] - h * 0.32], [h * 0.45, hc[1] + h * 0.66, hc[2] - h * 0.3]], 0.011, { seg: 8, radial: 5 }), tack);
          br.p.g.visible = false;
        },
        decorateBody: (body) => {
          const sd = body.part("saddle");
          const rx = bw * 1.04;
          const ry = bh * 1.07;
          const shell = (lift, half, span, look) => sd.add(
            surface(
              12,
              8,
              (u, v) => {
                const ang = (u - 0.5) * span;
                const z = (v - 0.5) * 2 * half;
                const raise = lift * Math.pow(2 * v - 1, 2) * Math.pow(Math.cos(ang), 4);
                return [Math.sin(ang) * (rx + lift * 0.2), bh * 0.04 + Math.cos(ang) * (ry + lift * 0.2) + raise, z];
              },
              { flip: true }
            ),
            doubleSided(look)
          );
          shell(0, 0.27, 2, c.m("blanket"));
          shell(0.07, 0.2, 1.5, tack);
          sd.add(rbox(0.07, 0.07, 0.06, 0.02), tack, { p: [0, bh * 0.04 + ry + 0.08, 0.2] });
          sd.add(strap(rx * 1, ry * 1, 0.016, bh * 0.04, 0.05), F(3811870));
          for (const s of [-1, 1]) {
            sd.add(rbox(0.012, 0.36, 0.035, 5e-3), tack, { p: [s * (rx + 0.02), -bh * 0.4, 0], r: [0, 0, s * 0.08] });
            sd.add(xf(torus(0.05, 8e-3, 6, 14), { s: [1, 0.8, 1] }), M("metal.steel"), { p: [s * (rx + 0.04), -bh * 0.62, 0], r: [0, PI / 2, 0] });
          }
          sd.mark("seat", [0, bh * 0.04 + ry + 0.07, -0.02]);
          sd.p.g.visible = false;
        }
      });
    }
  },
  rabbit: {
    desc: "Pet rabbit, sitting, 0.3 m tall with ears, 0.36 m long: long upright ears (lop variant: hanging), big hind feet, cotton tail; coats brown, white, lop, dutch",
    category: "creatures",
    tags: ["rabbit", "bunny", "pet", "hare", "animal", "easter", "pet shop", "vet"],
    variants: ["brown", "white", "lop", "dutch"],
    slots: { coat: "hair.brown", marking: "cotton" },
    anchors: ["head", "mouth", "eye"],
    heroScale: 1.3,
    gallery: { white: { variant: "white" }, lop: { variant: "lop" }, dutch: { variant: "dutch" } },
    build(c) {
      const v = c.variant;
      const base = pickCol(c, "coat", v === "white" ? 16052716 : v === "lop" ? 13214330 : v === "dutch" ? 2762277 : 10122834);
      const light = c.overridden("marking") ? colOf(c.slot("marking")) : H(15920612);
      smallPet(c.b, {
        kind: "rabbit",
        lop: v === "lop",
        crisp: v === "dutch",
        coat: (part, _x, y, z) => {
          if (part === "tail") return light;
          if (v === "dutch") return part === "ear" || part === "head" && Math.abs(_x) > 0.012 && y > 0.17 || part === "body" && z < 0 && y > 0.04 ? base : light;
          if (part === "snout" || part === "body" && z > 0.06 && y < 0.14 || part === "foot") return lerpC(base, light, 0.6);
          return base;
        }
      });
    }
  },
  hamster: {
    desc: "Hamster, 0.14 m long, 0.09 m tall (dwarf 9 cm long, grey with a crisp dark dorsal stripe): one round body with cheek pouches blending into the head, small round ears, beady eyes, pink four-toed feet on the ground and little hands held at the chest; golden, white or dwarf",
    category: "creatures",
    tags: ["hamster", "pet", "rodent", "gerbil", "mouse", "animal", "pet shop", "vet"],
    variants: ["golden", "white", "dwarf"],
    slots: { coat: "hair.blond", marking: "cotton" },
    anchors: ["head", "mouth", "eye"],
    heroScale: 2,
    gallery: { white: { variant: "white" }, dwarf: { variant: "dwarf" } },
    build(c) {
      const v = c.variant;
      const base = pickCol(c, "coat", v === "white" ? 16052198 : v === "dwarf" ? 10130572 : 14260818);
      const light = c.overridden("marking") ? colOf(c.slot("marking")) : H(16183524);
      const hb = v === "dwarf" ? c.b.at({ s: 0.65 }) : c.b;
      smallPet(hb, {
        kind: "hamster",
        coat: (part, _x, y, z) => {
          if (part === "foot") return H(15771808);
          if (part === "ear") return base.clone().multiplyScalar(0.85);
          if (part === "snout" || y < 0.035 || part === "body" && z > 0.045 && y < 0.05) return light;
          return base;
        }
      });
      if (v === "dwarf") {
        const pts = [];
        for (let i = 0; i <= 8; i++) {
          const z = 0.05 - i * 0.012;
          const top = Math.max(0.044 + 0.043 * Math.sqrt(Math.max(0, 1 - ((z + 5e-3) / 0.06) ** 2)), 0.043 + 0.037 * Math.sqrt(Math.max(0, 1 - ((z - 0.028) / 0.036) ** 2)), 0.05 + 0.034 * Math.sqrt(Math.max(0, 1 - ((z - 0.044) / 0.034) ** 2)));
          pts.push([0, top - 6e-4, z]);
        }
        hb.add(sweep(pts, (t) => [42e-4 * (1 - 0.35 * Math.abs(2 * t - 1)), 16e-4], { seg: 10, radial: 4, caps: "round", up: [1, 0, 0] }), F(3420206));
      }
    }
  },
  guineaPig: {
    desc: "Guinea pig, 0.24 m long, 0.13 m tall: tailless pear-shaped body (rump 1.3x the shoulders), blunt face merging into the body, petal ears drooping at the sides, three cowlick tufts, visible toed feet; hard-edged tricolour patches with a white nose blaze, cream, or black-and-white",
    category: "creatures",
    tags: ["guinea pig", "cavy", "pet", "rodent", "animal", "pet shop", "vet"],
    variants: ["tricolor", "cream", "blackWhite"],
    slots: { coat: "hair.auburn", marking: "cotton" },
    anchors: ["head", "mouth", "eye"],
    heroScale: 1.5,
    gallery: { cream: { variant: "cream" }, blackWhite: { variant: "blackWhite" } },
    build(c) {
      const v = c.variant;
      const a = pickCol(c, "coat", v === "cream" ? 15257504 : v === "blackWhite" ? 2762277 : 12611642);
      const white = c.overridden("marking") ? colOf(c.slot("marking")) : H(16052456);
      const black = H(2762277);
      const seed = c.seed;
      smallPet(c.b, {
        kind: "guineaPig",
        crisp: v !== "cream",
        blaze: v === "cream" ? void 0 : 16052456,
        coat: (part, x, y, z) => {
          if (part === "foot") return H(14196880);
          if (part === "ear") return H(11565672);
          if (v === "cream") return part === "snout" ? lerpC(a, white, 0.5) : a;
          if (part === "snout") return white;
          if (part === "head") return v === "blackWhite" ? black : x > 0 ? a : black;
          const band = Math.floor((z + 0.12 + 0.012 * Math.sin(y * 90 + seed)) / 0.06);
          const side = x > 0 ? 1 : 0;
          const k = (band + side) % 3;
          if (v === "blackWhite") return k === 1 ? white : black;
          return k === 0 ? a : k === 1 ? white : black;
        }
      });
    }
  },
  bird: {
    desc: "Small bird, 0.12-0.33 m: songbird (bluebird), robin, finch, parrot, sparrow, cardinal; folded wings lie flush on the flanks, fan tail; poses perch / eat (head down, pecking) / sing (head up, beak open) / fly (wings spread, flap state); wingL / wingR parts, beak and feet anchors",
    category: "creatures",
    tags: ["bird", "songbird", "robin", "finch", "parrot", "sparrow", "cardinal", "bird feeder", "pet shop", "park"],
    variants: ["songbird", "robin", "finch", "parrot", "sparrow", "cardinal"],
    slots: { beak: "ink", legs: "leather" },
    anchors: ["wingL", "wingR", "beak", "feet", "head", "eye", "mouth"],
    heroScale: 2,
    states: {
      pose: { desc: "perch | eat | sing | fly", default: "perch", values: BIRD_POSES, apply: (obj, v) => birdPose(obj, String(v)) },
      flap: {
        desc: "wing flap 0..1 while flying (animate with 0.5 + 0.5 * sin(t * 30))",
        default: 0.5,
        range: [0, 1],
        apply: (obj, v) => {
          obj.userData.flap = Number(v);
          birdPose(obj, String(obj.userData.birdPose ?? "perch"));
        }
      }
    },
    gallery: {
      robin: { variant: "robin" },
      finch: { variant: "finch" },
      parrot: { variant: "parrot" },
      sparrow: { variant: "sparrow" },
      cardinal: { variant: "cardinal" },
      eat: { variant: "robin", state: { pose: "eat" } },
      sing: { variant: "finch", state: { pose: "sing" } },
      fly: { variant: "sparrow", state: { pose: "fly", flap: 0.6 } }
    },
    build(c) {
      const k = BIRD_SPECIES[c.variant] ?? BIRD_SPECIES.songbird;
      bird(c.b, { ...k, beakLook: c.overridden("beak") ? c.slot("beak") : k.beak2, legLook: c.overridden("legs") ? c.slot("legs") : k.legs }, c.seed);
    }
  },
  seagull: {
    desc: "Herring gull, 0.55 m long, 0.3 m tall, 1.4 m wingspan: white head on a short neck, body tilted nose-up on 12 cm pink legs with webbed feet, grey back and folded wings with black tips, stout hooked yellow bill with a red gonys spot; poses perch / eat / sing (call: head up 40 deg, bill open 30 deg) / fly (angled wrist, black tips with white mirrors)",
    category: "creatures",
    tags: ["seagull", "gull", "bird", "beach", "harbour", "sea", "coast"],
    slots: { beak: "food.lemon", legs: "skin.light" },
    anchors: ["wingL", "wingR", "beak", "feet", "head", "eye"],
    heroScale: 1,
    states: {
      pose: { desc: "perch | eat | sing | fly", default: "perch", values: BIRD_POSES, apply: (obj, v) => birdPose(obj, String(v)) },
      flap: {
        desc: "wing flap 0..1 while flying",
        default: 0.5,
        range: [0, 1],
        apply: (obj, v) => {
          obj.userData.flap = Number(v);
          birdPose(obj, String(obj.userData.birdPose ?? "perch"));
        }
      }
    },
    gallery: { fly: { state: { pose: "fly", flap: 0.7 } }, call: { state: { pose: "sing" } } },
    build(c) {
      bird(
        c.b,
        {
          len: 0.5,
          w: 0.075,
          h: 0.078,
          headR: 0.07,
          crown: 0.88,
          neck: 0.045,
          neckR: 0.72,
          beak: 0.08,
          beakR: 0.016,
          beakType: "gull",
          tail: 0.1,
          tailW: 0.09,
          tailDrop: -0.1,
          span: 0.66,
          wrist: 0.45,
          mirrors: true,
          pitch: 0.35,
          legLen: 0.12,
          legR: 65e-4,
          legX: 0.03,
          webbed: true,
          footS: 1.2,
          fold: 0.055,
          tipFrac: 0.24,
          cols: { back: 11844806, belly: 16316662, head: 16316662, wing: 10463668, tip: 1974050, tail: 16053490 },
          beakLook: c.m("beak"),
          legLook: F(c.overridden("legs") ? c.slot("legs") : 15506036),
          eye: 14729280
        },
        c.seed
      );
    }
  },
  pigeon: {
    desc: "City pigeon, 0.32 m long with a round puffed chest: blue-grey with an iridescent green-violet neck, two crisp black wing bars, white cere on the bill, dark tail band, red feet; poses perch / eat (only neck and head dip, tail stays level) / sing (coo) / fly",
    category: "creatures",
    tags: ["pigeon", "dove", "bird", "city", "plaza", "canal", "square"],
    slots: { beak: "plastic.dark", legs: "food.cherry" },
    anchors: ["wingL", "wingR", "beak", "feet", "head", "eye"],
    budget: "medium",
    heroScale: 1.2,
    states: {
      pose: { desc: "perch | eat | sing | fly", default: "perch", values: BIRD_POSES, apply: (obj, v) => birdPose(obj, String(v)) },
      flap: {
        desc: "wing flap 0..1 while flying",
        default: 0.5,
        range: [0, 1],
        apply: (obj, v) => {
          obj.userData.flap = Number(v);
          birdPose(obj, String(obj.userData.birdPose ?? "perch"));
        }
      }
    },
    gallery: { eat: { state: { pose: "eat" } }, fly: { state: { pose: "fly", flap: 0.2 } } },
    build(c) {
      bird(
        c.b,
        {
          len: 0.27,
          w: 0.066,
          h: 0.064,
          breast: 1.2,
          neck: 0.028,
          neckR: 0.85,
          headR: 0.0335,
          beak: 0.017,
          beakR: 52e-4,
          beakType: "cone",
          tail: 0.1,
          tailW: 0.06,
          tailDrop: 0.15,
          span: 0.3,
          pitch: 0.3,
          legLen: 0.035,
          legR: 35e-4,
          fold: -5e-3,
          tipFrac: 0.3,
          bars: 2,
          cere: true,
          iridescent: true,
          cols: { back: 9081763, belly: 10134192, head: 7239302, neck: 7239302, wing: 10791864, tip: 4869720, bar: 2369068, tail: 9081763, tailTip: 2500654 },
          beakLook: c.m("beak"),
          legLook: F(c.overridden("legs") ? c.slot("legs") : 13129290),
          eye: 14181418
        },
        c.seed
      );
    }
  },
  duck: {
    desc: "Duck, 0.55 m long (duckling 0.16 m): mallard drake (black rump curl, black-and-white tail), hen, upright white pekin or yellow duckling, all on a visible neck; poses swim (default, body on the water line at y = 0, legs hidden) / perch (standing on orange legs with webbed feet) / eat (dabbling) / fly",
    category: "creatures",
    tags: ["duck", "mallard", "duckling", "bird", "pond", "lake", "park", "farm"],
    variants: ["mallard", "hen", "pekin", "duckling"],
    slots: { bill: "food.lemon", legs: "food.orange" },
    anchors: ["wingL", "wingR", "beak", "feet", "head", "eye"],
    heroScale: 1,
    states: {
      pose: { desc: "swim | perch | eat | sing | fly", default: "swim", values: ["swim", ...BIRD_POSES], apply: (obj, v) => birdPose(obj, String(v)) },
      flap: {
        desc: "wing flap 0..1 while flying",
        default: 0.5,
        range: [0, 1],
        apply: (obj, v) => {
          obj.userData.flap = Number(v);
          birdPose(obj, String(obj.userData.birdPose ?? "swim"));
        }
      }
    },
    gallery: { stand: { state: { pose: "perch" } }, hen: { variant: "hen" }, pekin: { variant: "pekin", state: { pose: "perch" } }, duckling: { variant: "duckling" }, eat: { variant: "hen", state: { pose: "eat" } } },
    build(c) {
      const v = c.variant;
      const small = v === "duckling";
      const k = small ? 0.3 : 1;
      const cols = v === "hen" ? { back: 9071176, belly: 11044448, head: 10123862, cap: 5915696, wing: 8019520, tip: 4864554, bar: 3104704, tail: 7230008, streak: true } : v === "pekin" ? { back: 16184558, belly: 16447730, head: 16447730, wing: 15657956, tip: 14605010, tail: 15789542 } : small ? { back: 13215802, belly: 16179322, head: 15915104, cap: 11045424, wing: 14203978, tip: 13215802, tail: 14203978 } : { back: 8021584, belly: 12894392, breast: 7027242, head: 2059066, collar: 16053488, wing: 9077368, tip: 6182992, bar: 3104704, tail: 2762790, tailTip: 15921386 };
      bird(
        c.b,
        {
          len: 0.55 * k,
          w: 0.12 * k,
          h: 0.095 * k * (small ? 1.25 : 1),
          headR: 0.052 * k * (small ? 1.5 : 1),
          beak: 0.055 * k * (small ? 0.7 : 1),
          beakR: 0.022 * k * (small ? 0.7 : 1),
          beakType: "duck",
          tail: 0.08 * k,
          tailW: 0.1 * k,
          tailDrop: -0.3,
          tailT: 3,
          curl: v === "mallard",
          span: small ? 0.06 : 0.4,
          pitch: v === "pekin" ? 0.27 : 0.02,
          legLen: 0.08 * k,
          legR: 65e-4 * k,
          legX: 0.03 * k,
          neck: (v === "pekin" ? 0.12 : 0.1) * k,
          neckR: small ? 0.9 : 0.68,
          webbed: true,
          footS: 1.4,
          fold: small ? -0.03 : -0.01,
          foldW: small ? 0.6 : 1,
          tipFrac: 0.35,
          cols,
          beakLook: c.overridden("bill") ? c.slot("bill") : v === "mallard" ? 15255610 : 15764010,
          legLook: c.m("legs")
        },
        c.seed
      );
      c.b.mark("waterline", [0, 0, 0]);
    }
  },
  fish: {
    desc: "Fish, species at real size with species shapes (trout 0.36 m with adipose fin, bass 0.4 with a double dorsal, pike 0.7 with a duck-bill snout and dorsal far back, carp 0.5 with big scales and barbels, salmon 0.7 with a hooked kype and adipose fin, perch 0.25 with a spiny double dorsal, mackerel 0.32, goldfish 0.08 with a flowing veil tail, clownfish 0.09 with black-edged rounded fins); rounded bodies, big eyes; params.size S / M / L (x0.6 / 1 / 1.5); tail part wiggles (swim state); mouth, body, grip anchors",
    category: "creatures",
    tags: ["fish", "trout", "bass", "pike", "carp", "salmon", "perch", "mackerel", "goldfish", "clownfish", "fishing", "aquarium", "sushi", "lake"],
    variants: ["trout", "bass", "pike", "carp", "salmon", "perch", "mackerel", "goldfish", "clownfish"],
    anchors: ["mouth", "body", "tail", "eye", "grip"],
    heroScale: 1.2,
    params: { size: "'S' | 'M' | 'L' (scale 0.6 / 1 / 1.5, default 'M')" },
    states: {
      swim: {
        desc: "tail bend -1..1 (animate with sin(t * 8))",
        default: 0,
        range: [-1, 1],
        apply: (obj, v) => {
          const t = obj.getObjectByName("tail");
          if (t) t.rotation.y = Number(v) * 0.5;
        }
      }
    },
    gallery: {
      troutS: { variant: "trout", params: { size: "S" } },
      troutL: { variant: "trout", params: { size: "L" } },
      bassS: { variant: "bass", params: { size: "S" } },
      bassL: { variant: "bass", params: { size: "L" } },
      bass: { variant: "bass", state: { swim: 0.6 } },
      pike: { variant: "pike" },
      carp: { variant: "carp" },
      salmon: { variant: "salmon" },
      salmonL: { variant: "salmon", params: { size: "L" } },
      perch: { variant: "perch" },
      mackerel: { variant: "mackerel" },
      goldfish: { variant: "goldfish" },
      clownfish: { variant: "clownfish" }
    },
    build(c) {
      const k = FISH[c.variant] ?? FISH.trout;
      const size = String(c.param("size", "M"));
      fish(c.b, k, size === "S" ? 0.6 : size === "L" ? 1.5 : 1, c.seed);
    }
  },
  turtle: {
    desc: "Turtle: pond turtle 0.25 m (striped skin, clawed legs, rim flush with the shell), sea turtle 1 m (short thick neck, long curved fore flippers, rounded rear paddles, dark scute seams, pale yellow rim) or sea-turtle hatchling 6 cm shell (dark brown-grey scutes, big head); head on the headPart pivot; hide state slides the head into the shell (nose tip showing) and pulls the limbs in",
    category: "creatures",
    tags: ["turtle", "tortoise", "sea turtle", "hatchling", "reptile", "beach", "pond", "aquarium"],
    variants: ["pond", "sea", "hatchling"],
    anchors: ["head", "mouth", "flipperFL", "flipperFR", "flipperBL", "flipperBR"],
    heroScale: 1.2,
    states: {
      hide: {
        desc: "head and limbs pulled into the shell",
        default: false,
        apply: (obj, v) => {
          const hd = obj.getObjectByName("headPart");
          if (hd) {
            hd.position.z = Number(hd.userData.restZ ?? hd.position.z) - (v ? Number(hd.userData.hideShift ?? 0) : 0);
            hd.position.y = Number(hd.userData.restY ?? hd.position.y) - (v ? Number(hd.userData.hideDrop ?? 0) : 0);
          }
          for (const n of ["flipperFL", "flipperFR", "flipperBL", "flipperBR"]) {
            const o = obj.getObjectByName(n);
            if (o) o.scale.setScalar(v ? 0.35 : 1);
          }
        }
      },
      paddle: {
        desc: "flipper stroke -1..1",
        default: 0,
        range: [-1, 1],
        apply: (obj, v) => {
          for (const [n, s] of [
            ["flipperFL", 1],
            ["flipperFR", -1]
          ]) {
            const o = obj.getObjectByName(n);
            if (o) o.rotation.set(0, Number(v) * 0.5 * s, Number(v) * 0.4 * s);
          }
        }
      }
    },
    gallery: { sea: { variant: "sea", state: { paddle: 0.5 } }, hatchling: { variant: "hatchling" }, hatchlingX4: { variant: "hatchling", scale: 4 }, hide: { state: { hide: true } } },
    build(c) {
      const v = c.variant;
      if (v === "pond") turtle(c.b, { len: 0.25, hs: 0.2, sea: false, shell: 4872754, seam: 13152330, skin: 4872762, plastron: 14205040, stripes: 15257674 });
      else if (v === "sea") turtle(c.b, { len: 1, hs: 0.14, sea: true, shell: 8018486, seam: 13149290, skin: 9077862, plastron: 15654042 });
      else turtle(c.b, { len: 0.06, hs: 0.22, sea: true, baby: true, shell: 4866360, seam: 2762274, skin: 4079162, plastron: 9077364 });
    }
  },
  jellyfish: {
    desc: "Jellyfish, 0.3 m bell, 0.6 m tall with tentacles (base y = 0 at the tentacle tips): translucent bell with four gonad rings, frilly oral arms; moon, sea nettle or pink; pulse state squashes the bell",
    category: "creatures",
    tags: ["jellyfish", "jelly", "medusa", "aquarium", "sea", "ocean", "underwater"],
    variants: ["moon", "nettle", "pink"],
    anchors: ["top", "body"],
    budget: "medium",
    heroScale: 1,
    ao: false,
    states: {
      pulse: {
        desc: "bell contraction 0..1",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const o = obj.getObjectByName("bell");
          if (o) o.scale.set(1 - 0.18 * Number(v), 1 + 0.12 * Number(v), 1 - 0.18 * Number(v));
        }
      }
    },
    gallery: { nettle: { variant: "nettle" }, pink: { variant: "pink", state: { pulse: 0.8 } } },
    build(c) {
      const v = c.variant;
      const bellC = v === "nettle" ? 15769680 : v === "pink" ? 15895985 : 13163760;
      const innerC = v === "nettle" ? 13127722 : v === "pink" ? 14172282 : 15764152;
      const R = 0.15;
      const tl = v === "nettle" ? 0.5 : 0.4;
      const Y = tl;
      const bell = c.b.part("bell", { p: [0, Y, 0] });
      const prof = [];
      for (let i = 0; i <= 10; i++) {
        const a = i / 10 * (PI / 2);
        prof.push([R * Math.sin(a) * (1 + 0.05 * (i / 10)), R * 0.7 * Math.cos(a)]);
      }
      prof.push([R * 0.92, -R * 0.06]);
      const jm = Object.assign(M(bellC, "tinted").clone(), { opacity: 0.55, side: 2 });
      const bg = lathe(prof.reverse(), 28, 0);
      bell.add(bg, jm);
      for (let i = 0; i < 4; i++) {
        const a = i / 4 * PI * 2 + PI / 4;
        bell.add(torus(R * 0.16, R * 0.035, 5, 14), F(innerC), { p: [Math.cos(a) * R * 0.32, R * 0.3, Math.sin(a) * R * 0.32], r: [PI / 2, 0, 0] });
      }
      const arm = F(innerC);
      for (let i = 0; i < 4; i++) {
        const a = i / 4 * PI * 2;
        const pts = [];
        for (let k = 0; k <= 6; k++) {
          const t = k / 6;
          pts.push([Math.cos(a) * R * (0.12 + 0.15 * t) + Math.sin(t * 9 + i) * 0.015, -t * tl * 0.75, Math.sin(a) * R * (0.12 + 0.15 * t) + Math.cos(t * 9 + i) * 0.015]);
        }
        bell.add(sweep(pts, (t) => [R * 0.12 * (1 - 0.7 * t), R * 0.04], { seg: 18, radial: 6, caps: "round", section: (q) => [Math.cos(q) * (1 + 0.35 * Math.sin(q * 5)), Math.sin(q)] }), arm);
      }
      const ten = F(v === "moon" ? 15265526 : innerC);
      const n = 14;
      for (let i = 0; i < n; i++) {
        const a = i / n * PI * 2;
        const pts = [];
        for (let k = 0; k <= 5; k++) {
          const t = k / 5;
          const rr = R * 0.9 + t * 0.02;
          pts.push([Math.cos(a) * rr + Math.sin(t * 7 + i) * 0.012, -R * 0.05 - t * (tl - R * 0.1) * (0.85 + 0.15 * Math.sin(i * 2.3)), Math.sin(a) * rr + Math.cos(t * 7 + i) * 0.012]);
        }
        bell.add(sweep(pts, 25e-4, { seg: 12, radial: 4, caps: false }), ten);
      }
      c.b.mark("top", [0, Y + R * 0.7, 0]);
      c.b.mark("body", [0, Y, 0]);
    }
  },
  crab: {
    desc: "Crab, 0.27 m across the legs: carapace wider than long with a serrated front edge, eye stalks, two big bulbous claws folded in front of the face (clawL / clawR parts, pinch state opens the pincers) and eight short jointed legs with tips down; red rock crab, blue crab or pale ghost crab",
    category: "creatures",
    tags: ["crab", "beach", "sea", "shore", "aquarium", "seafood", "crustacean"],
    variants: ["red", "blue", "sand"],
    anchors: ["clawL", "clawR", "eye", "body"],
    heroScale: 2,
    states: {
      pinch: {
        desc: "pincers open 0..1",
        default: 0.3,
        range: [0, 1],
        apply: (obj, v) => {
          for (const n of ["pincerL", "pincerR"]) {
            const o = obj.getObjectByName(n);
            if (o) o.rotation.set(Number(v) * 0.6, 0, 0);
          }
        }
      }
    },
    gallery: { blue: { variant: "blue", state: { pinch: 1 } }, sand: { variant: "sand" } },
    build(c) {
      const v = c.variant;
      const top = H(v === "blue" ? 4156042 : v === "sand" ? 14733224 : 13650474);
      const under = H(v === "blue" ? 15262936 : v === "sand" ? 15919832 : 15777952);
      const tipC = v === "blue" ? 3827912 : v === "sand" ? 12101768 : 2760220;
      const b = c.b;
      const Y = 0.03;
      const shell = pv(xf(blob([0.07, 0.026, 0.05], { seed: 4, amp: 0.06, detail: 2 }), { s: [1.3, 1, 0.85] }), (_x, y) => y > -3e-3 ? top : under);
      b.add(shell, VC(), { p: [0, Y, 0] });
      const spine = F(top.getHex());
      for (let i = -4; i <= 4; i++) {
        if (Math.abs(i) < 1) continue;
        const a = i / 4 * 1.15;
        const px = Math.sin(a) * 0.088;
        const pz = Math.cos(a) * 0.04;
        b.add(lathe([[0, 0], [4e-3, 0], [0, 9e-3]], 5, 0), spine, { p: [px, Y + 4e-3, pz], r: aim([Math.sin(a), 0.1, Math.cos(a) * 0.6]) });
      }
      const limb = VC();
      const legP = (_x, y) => y > Y * 0.6 ? top : lerpC(top, under, 0.4);
      for (const sd of [-1, 1]) {
        b.add(rod([sd * 0.012, Y + 0.018, 0.034], [sd * 0.016, Y + 0.036, 0.042], 3e-3, 3e-3, 6), F(top.getHex()));
        eyeBall(b, [sd * 0.016, Y + 0.039, 0.043], 55e-4, [sd * 0.3, 0.4, 1]);
        for (let i = 0; i < 4; i++) {
          const z = 0.018 - i * 0.017;
          const sw = (i - 1.5) * 0.18;
          const ext = 1 - 0.06 * Math.abs(i - 1.5);
          const hip = [sd * 0.068, Y - 6e-3, z];
          const knee = [sd * 0.1 * ext, Y + 0.018, z - sw * 0.06];
          const ankle = [sd * 0.125 * ext, Y * 0.45, z - sw * 0.1];
          const foot = [sd * 0.132 * ext, 15e-4, z - sw * 0.12];
          b.add(pv(sweep([hip, knee], (t) => 44e-4 * (1 - 0.1 * t), { seg: 3, radial: 6, caps: "round", curve: "linear" }), legP), limb);
          b.add(pv(sweep([knee, ankle], (t) => 4e-3 * (1 - 0.15 * t), { seg: 3, radial: 6, caps: "round", curve: "linear" }), legP), limb);
          b.add(pv(sweep([ankle, foot], (t) => 34e-4 * (1 - 0.8 * t), { seg: 3, radial: 6, caps: "round", curve: "linear" }), legP), limb);
        }
        const claw = b.part(sd > 0 ? "clawL" : "clawR", { p: [sd * 0.06, Y - 2e-3, 0.03], r: [0, -sd * 0.55, 0] });
        claw.add(pv(sweep([[0, 0, 0], [sd * 0.012, 6e-3, 0.014], [sd * 0.01, 8e-3, 0.026]], 65e-4, { seg: 6, radial: 7, caps: ["round", false] }), legP, [sd * 0.06, Y, 0.03]), limb);
        claw.add(pv(xf(ellipsoid(0.017, 0.015, 0.024, 12, 8), { p: [sd * 8e-3, 9e-3, 0.044] }), (_x, y) => y > 0.011 ? top : lerpC(top, under, 0.5)), VC());
        claw.add(lathe([[0, 0], [7e-3, 0], [5e-3, 0.012], [0, 0.024]], 8, 0).rotateX(PI / 2), F(tipC), { p: [sd * 9e-3, 4e-3, 0.064] });
        const pin = claw.part(sd > 0 ? "pincerL" : "pincerR", { p: [sd * 4e-3, 0.015, 0.062] });
        pin.add(lathe([[0, 0], [55e-4, 0], [35e-4, 0.01], [0, 0.021]], 8, 0).rotateX(PI / 2), F(tipC));
      }
      b.mark("eye", [0, Y + 0.039, 0.045]);
      b.mark("body", [0, Y, 0]);
    }
  },
  bee: {
    desc: "Honey bee, 15 mm (queen 20 mm with a 1.6x tapered abdomen and a blue marking dot): three crisp black bands on a gold abdomen with stinger, fuzzy lighter thorax pile, compound eyes, elbowed antennae, short legs tucked under, pollen baskets, two veined wings per side on wingL / wingR (flap state; flap 1 spreads them to 90 deg, above 0.6 the legs dangle and motion-blur discs show); use heroScale 4",
    category: "creatures",
    tags: ["bee", "honey bee", "insect", "beekeeping", "hive", "garden", "pollinator", "queen bee"],
    variants: ["worker", "queen"],
    anchors: ["wingL", "wingR", "head", "tip"],
    budget: "held",
    heroScale: 4,
    states: {
      flap: {
        desc: "wing beat 0..1 (animate with 0.5 + 0.5 * sin(t * 60)); above 0.6 the wings blur",
        default: 0.2,
        range: [0, 1],
        apply: (obj, v) => {
          const n = Number(v);
          const fly = n > 0.6;
          setWingFlap(obj, fly ? 0.12 : n, 0.1, PI / 2 - 0.1);
          for (const [w, sd] of [["wingL", 1], ["wingR", -1]]) {
            const o = obj.getObjectByName(w);
            if (o) o.rotation.y = fly ? -sd * 0.95 : 0;
          }
          vis(obj, "wingBlur", fly);
          for (let i = 0; i < 6; i++) {
            const lg = obj.getObjectByName(`leg${i}`);
            if (lg) lg.rotation.set(fly ? 0.9 + 0.15 * Math.floor(i / 2) : 0, 0, fly ? i % 2 ? -0.25 : 0.25 : 0);
          }
        }
      }
    },
    gallery: { queen: { variant: "queen" }, flying: { state: { flap: 1 } }, x4: { scale: 4 } },
    build(c) {
      const q = c.variant === "queen";
      const s = q ? 0.0145 : 0.0125;
      const Y = s * 0.34;
      const yel = H(15774762);
      const blk = H(2235416);
      const abL = s * (q ? 0.45 : 0.28);
      const z1 = -s * 0.04;
      const z0 = z1 - abL * 2;
      const fuzz = (x, y, z) => noise3(x * 2e3, y * 2e3, z * 2e3, 4) > 0.5 ? H(15783568) : H(14199386);
      bug(c.b, {
        Y,
        segs: [
          { r: [s * 0.15, s * 0.14, s * 0.13], z: s * 0.37, look: 2761760 },
          { r: [s * 0.2, s * 0.19, s * 0.2], z: s * 0.14, look: fuzz, blob: true }
        ],
        legPairs: 3,
        legZ: [s * 0.2, s * 0.06],
        legLen: s * 0.145,
        legR: s * 0.018,
        legX: s * 0.08,
        reach: 0.55,
        kneeUp: -0.05,
        leg: 3811870,
        antenna: { len: s * 0.3, r: s * 0.014, at: [s * 0.05, s * 0.1, s * 0.46], elbow: true },
        eyes: { r: s * 0.07, at: [s * 0.1, s * 0.03, s * 0.41], look: 1709588 },
        wings: { len: s * (q ? 0.48 : 0.62), w: s * (q ? 0.13 : 0.15), at: [s * 0.07, s * 0.17, s * 0.18], sweep: 0.5, look: wingGlass(14674158, 0.5), pairs: 2, vein: 5917242 },
        // worker: pollen baskets packed onto the hind tibiae (they move with the legs)
        legDeco: q ? void 0 : (idx, knee, foot, sd) => {
          if (idx < 4) return void 0;
          const f = 0.45;
          return { geo: xf(sphere(s * 0.042, 6, 4), { p: [knee[0] + (foot[0] - knee[0]) * f + sd * s * 0.02, knee[1] + (foot[1] - knee[1]) * f, knee[2] + (foot[2] - knee[2]) * f] }), col: 15768106 };
        }
      });
      wingBlur(c.b, [s * 0.07, Y + s * 0.2, s * 0.05], s * 0.32, 14213866);
      c.b.add(pv(xf(blob([s * 0.215, s * 0.2, s * 0.21], { seed: 9, amp: 0.28, detail: 1 }), { p: [0, Y + s * 0.01, s * 0.14] }), (x, y, z) => noise3(x * 2500, y * 2500, z * 2500, 7) > 0.45 ? H(14858336) : H(13144638)), VC());
      const ab = sweep(
        [
          [0, Y - s * 0.01, z1 + s * 0.02],
          [0, Y - s * 0.02, z1 - abL],
          [0, Y - s * 0.035, z0]
        ],
        (t) => {
          const e = Math.sin(PI * Math.min(1, 0.12 + t * (q ? 0.95 : 0.9)));
          const r0 = s * (q ? 0.17 : 0.19) * (0.35 + 0.65 * Math.pow(e, q ? 0.8 : 0.6)) * (q ? 1 - 0.35 * t : 1);
          return [r0, r0 * 0.95];
        },
        { seg: 16, radial: 9, caps: "round", up: [1, 0, 0] }
      );
      c.b.add(paint(ab, (_x, _y, z) => {
        const f = (z1 - z) / (z1 - z0);
        if (f > 0.9) return blk;
        for (const bc of [0.3, 0.52, 0.74]) if (Math.abs(f - bc) < 0.07) return blk;
        return yel;
      }, true), VC());
      c.b.add(lathe([[0, 0], [s * 0.025, 0], [0, s * 0.08]], 6, 0).rotateX(-PI / 2), F(2761760), { p: [0, Y - s * 0.02, z0 + s * 0.01] });
      if (q) c.b.add(ellipsoid(s * 0.07, s * 0.025, s * 0.07, 12, 5), F(4161494), { p: [0, Y + s * 0.255, s * 0.15] });
      c.b.mark("head", [0, Y + s * 0.05, s * 0.4]);
      c.b.mark("tip", [0, Y - s * 0.02, z0 - s * 0.06]);
    }
  },
  ant: {
    desc: "Ant, worker 8 mm (queen 16 mm with wings and a 1.8x gaster; fire ant 5 mm, red): head, thorax, a narrow petiole node and gaster, elbowed antennae, mandibles, six short legs as parts leg0..leg5, carry anchor between the jaws; heroScale 4 (also in userData.heroScale) for ant farms",
    category: "creatures",
    tags: ["ant", "insect", "colony", "ant farm", "queen ant", "fire ant", "bug"],
    variants: ["worker", "queen", "fire"],
    anchors: ["leg0", "leg1", "leg2", "leg3", "leg4", "leg5", "carry", "head"],
    budget: "held",
    heroScale: 4,
    gallery: { queen: { variant: "queen" }, fire: { variant: "fire" }, x4: { scale: 4 }, queenX4: { variant: "queen", scale: 4 } },
    build(c) {
      const v = c.variant;
      const q = v === "queen";
      const s = q ? 0.016 : v === "fire" ? 48e-4 : 8e-3;
      const col = v === "fire" ? 12075038 : 2760218;
      const gaster = v === "fire" ? 3808790 : q ? 4862502 : col;
      const Y = s * 0.22;
      const gL = s * (q ? 0.4 : 0.22);
      const gR = q ? 1.35 : 1;
      const gz0 = -s * 0.13;
      const gC = H(gaster);
      const gasterP = (_x, _y, z) => {
        const t = (gz0 - z) / (gL * 2);
        const f = t * 4.2 + 0.25;
        const fr = f - Math.floor(f);
        if (t < 0.06 || t > 0.93) return gC.clone().multiplyScalar(0.85);
        if (fr > 0.88) return lerpC(gC, H(14207152), 0.45);
        return gC.clone().multiplyScalar(1.15 - 0.45 * fr);
      };
      bug(c.b, {
        Y,
        segs: [
          { r: [s * 0.14, s * 0.12, s * 0.14], z: s * 0.36, y: s * 0.03, look: col },
          { r: [s * 0.08, s * 0.08, s * (q ? 0.2 : 0.16)], z: s * 0.1, y: s * 0.02, look: col },
          // waist: a stalk with a raised scale-like petiole node and a second (post-petiole) node
          { r: [s * 0.032, s * 0.03, s * 0.06], z: -s * 0.075, y: s * 0.025, look: col },
          { r: [s * 0.045, s * 0.07, s * 0.035], z: -s * 0.085, y: s * 0.055, look: col },
          { r: [s * 0.05, s * 0.05, s * 0.04], z: -s * 0.13, y: s * 0.035, look: v === "fire" ? gaster : col },
          { r: [s * 0.16 * gR, s * 0.14 * gR, gL], z: gz0 - gL, y: s * 0.04 + (gR - 1) * s * 0.1, look: gasterP }
        ],
        legPairs: 3,
        legZ: [s * 0.2, s * 0],
        legLen: s * 0.4,
        // the 5 mm fire ant gets relatively stouter legs so they stay solid at that size
        legR: s * (v === "fire" ? 0.027 : 0.02),
        legX: s * 0.05,
        reach: 0.85,
        kneeUp: 0.28,
        knees: false,
        leg: col,
        antenna: { len: s * 0.45, r: s * 0.014, at: [s * 0.05, s * 0.12, s * 0.46], elbow: true },
        eyes: { r: s * 0.035, at: [s * 0.12, s * 0.06, s * 0.4], look: 1052688 },
        // queen: wings held raised in a shallow V above the gaster, clear of it
        wings: q ? { len: s * 0.7, w: s * 0.12, at: [s * 0.05, s * 0.13, s * 0.12], sweep: 0.2, look: wingGlass(14739178, 0.5), pairs: 2, lift: 0.3, rise: 0.2, vein: 4864560 } : void 0
      });
      for (const sd of [-1, 1]) c.b.add(sweep([[sd * s * 0.06, Y, s * 0.46], [sd * s * 0.065, Y - s * 0.02, s * 0.56], [sd * s * 0.01, Y - s * 0.03, s * 0.6]], (t) => s * 0.024 * (1 - 0.5 * t), { seg: 5, radial: 5, caps: "round" }), F(col));
      c.b.mark("carry", [0, Y - s * 0.02, s * 0.62]);
      c.b.mark("head", [0, Y + s * 0.03, s * 0.36]);
      c.b.p.g.userData.heroScale = 4;
    }
  },
  beetle: {
    desc: "Beetle: ground beetle 20 mm (default, glossy black-violet), ladybug 8 mm (red spotted dome), stag beetle 50 mm (broad head, antler mandibles) or scarab 25 mm (metallic green, wide and flat); head, pronotum plate, elytra with a centre seam, six short legs leg0..leg5 tucked under the shell; use heroScale 3-4",
    category: "creatures",
    tags: ["beetle", "ground beetle", "ladybug", "ladybird", "stag beetle", "scarab", "insect", "bug", "garden"],
    variants: ["beetle", "ladybug", "stag", "scarab"],
    anchors: ["leg0", "leg1", "leg2", "leg3", "leg4", "leg5", "head"],
    budget: "held",
    heroScale: 3,
    gallery: { ladybug: { variant: "ladybug" }, stag: { variant: "stag" }, scarab: { variant: "scarab", scale: 2 }, x4: { scale: 4 } },
    build(c) {
      const v = c.variant;
      const s = v === "ladybug" ? 9e-3 : v === "stag" ? 0.05 : v === "scarab" ? 0.025 : 0.022;
      const dark = H(1446426);
      const elC = H(v === "ladybug" ? 14166046 : v === "stag" ? 5911072 : v === "scarab" ? 3119690 : 2761268);
      const seed = c.seed;
      const el = v === "ladybug" ? [0.25, 0.21, 0.27] : v === "stag" ? [0.2, 0.13, 0.27] : v === "scarab" ? [0.27, 0.13, 0.27] : [0.21, 0.12, 0.3];
      const pr = v === "ladybug" ? [0.17, 0.1, 0.09] : v === "stag" ? [0.14, 0.08, 0.1] : v === "scarab" ? [0.22, 0.09, 0.12] : [0.16, 0.08, 0.11];
      const hd = v === "stag" ? [0.15, 0.07, 0.1] : v === "ladybug" ? [0.08, 0.06, 0.06] : [0.1, 0.065, 0.08];
      const Y = s * (v === "ladybug" ? 0.09 : 0.11);
      const elZ = -s * 0.16;
      const prZ = elZ + s * el[2] + s * pr[2] * 0.45;
      const hdZ = prZ + s * pr[2] + s * hd[2] * 0.25;
      const elytra = (x, y, z) => {
        if (Math.abs(x) < s * 0.014 && y > Y) return dark;
        if (v === "ladybug") return elC;
        if (v === "scarab") return noise3(x * 300, y * 300, z * 300, seed) > 0.62 ? elC.clone().lerp(H(13152320), 0.35) : elC;
        if (v === "beetle" && Math.abs(Math.sin(x / s * 55)) < 0.12) return elC.clone().multiplyScalar(0.6);
        if (v === "beetle") return elC.clone().lerp(H(4864632), clamp((Math.abs(x) / (s * el[0]) - 0.35) * 1.2, 0, 0.8));
        return elC;
      };
      const shellMat = (metal, rough) => Object.assign(M("vc.gloss").clone(), { metalness: metal, roughness: rough });
      const prP = v === "ladybug" ? (x, _y, z) => Math.abs(x) > s * 0.1 && z > prZ - s * pr[2] * 0.2 ? H(16052456) : dark : (x, _y, z) => {
        const e = Math.hypot(x / (s * pr[0]), (z - prZ) / (s * pr[2]));
        const base = v === "stag" ? H(2758672) : v === "scarab" ? elC : H(1183764);
        return e > 0.82 ? base.clone().multiplyScalar(0.6) : base;
      };
      bug(c.b, {
        Y,
        segs: [
          { r: [s * hd[0], s * hd[1], s * hd[2]], z: hdZ, y: s * 0.02, look: v === "stag" ? 2758672 : 1446426 },
          { r: [s * pr[0], s * pr[1], s * pr[2]], z: prZ, y: s * 0.04, look: prP, mat: shellMat(v === "scarab" ? 0.6 : 0.15, 0.35) },
          { r: [s * el[0], s * el[1], s * el[2]], z: elZ, y: s * 0.06, look: elytra, mat: shellMat(v === "scarab" ? 0.6 : v === "beetle" ? 0.35 : 0.1, v === "scarab" ? 0.3 : 0.32) }
        ],
        legPairs: 3,
        legZ: [prZ, elZ - s * 0.08],
        legLen: s * (v === "ladybug" ? 0.2 : 0.23),
        legR: s * (v === "ladybug" ? 0.026 : 0.032),
        legX: s * 0.1,
        reach: 0.8,
        kneeUp: 0.3,
        leg: v === "stag" ? 2758672 : 1446426,
        antenna: { len: s * (v === "stag" ? 0.22 : v === "beetle" ? 0.24 : v === "ladybug" ? 0.1 : 0.14), r: s * (v === "ladybug" ? 8e-3 : 0.012), at: [s * 0.06, s * 0.04, hdZ + s * 0.05], elbow: v === "stag", club: v === "beetle" ? void 0 : s * (v === "ladybug" ? 0.012 : 0.016) },
        eyes: { r: s * 0.03, at: [s * hd[0] * 0.8, s * 0.04, hdZ + s * 0.03], look: 1052688 }
      });
      if (v === "stag") {
        const mand = F(6961698);
        for (const sd of [-1, 1]) {
          const p0 = [sd * s * 0.07, Y + s * 0.02, hdZ + s * 0.06];
          c.b.add(sweep([p0, [sd * s * 0.15, Y + s * 0.07, hdZ + s * 0.16], [sd * s * 0.14, Y + s * 0.1, hdZ + s * 0.3], [sd * s * 0.03, Y + s * 0.1, hdZ + s * 0.38]], (t) => s * 0.045 * (1 - 0.6 * t), { seg: 12, radial: 6, caps: [false, "round"] }), mand);
          c.b.add(rod([sd * s * 0.145, Y + s * 0.08, hdZ + s * 0.22], [sd * s * 0.07, Y + s * 0.12, hdZ + s * 0.25], s * 0.018, s * 6e-3, 5), mand);
        }
      }
      const elTop = (z) => Y + s * 0.06 + s * el[1] * Math.sqrt(Math.max(0, 1 - ((z - elZ) / (s * el[2])) ** 2));
      const seamPts = [];
      for (let i = 0; i <= 10; i++) {
        const z = elZ + s * el[2] * (0.92 - 1.84 * (i / 10));
        seamPts.push([0, elTop(z) - s * 2e-3, z]);
      }
      const seamC = v === "scarab" ? elC.clone().multiplyScalar(0.35) : v === "ladybug" ? H(1446426) : H(328710);
      c.b.add(sweep(seamPts, s * (v === "ladybug" ? 0.01 : 7e-3), { seg: 14, radial: 5, caps: "round" }), F(seamC.getHex()));
      if (v === "ladybug") {
        const spot = F(1446426);
        const elN = (x, z) => {
          const ex = s * el[0];
          const ey = s * el[1];
          const ez = s * el[2];
          const u = x / ex;
          const w = (z - elZ) / ez;
          const yy = Math.sqrt(Math.max(0.02, 1 - u * u - w * w));
          return [[x, Y + s * 0.06 + ey * yy, z], nrm([u / ex, yy / ey, w / ez])];
        };
        const spots = [[0, 0.17, 0.05], [0.12, 0.08, 0.045], [0.15, -0.06, 0.05], [0.08, -0.17, 0.04]];
        for (const [sx0, sz0, sr] of spots) {
          for (const sd of sx0 === 0 ? [1] : [1, -1]) {
            const [pp, nn] = elN(sd * sx0 * s, elZ + sz0 * s);
            c.b.add(ellipsoid(s * sr, s * sr, s * 8e-3, 12, 4), spot, { p: pp, r: aim(nn) });
          }
        }
      }
      if (v === "scarab") c.b.add(sweep([[0, Y + s * 0.05, hdZ], [0, Y + s * 0.13, hdZ + s * 0.05], [0, Y + s * 0.2, hdZ + s * 0.02]], (t) => s * 0.03 * (1 - 0.6 * t), { seg: 6, radial: 6, caps: [false, "round"] }), Object.assign(M(elC.getHex(), "metal").clone(), { metalness: 0.6, roughness: 0.3 }));
      c.b.mark("head", [0, Y + s * 0.03, hdZ]);
    }
  },
  fly: {
    desc: "House fly 8 mm (big red compound eyes, grey-striped bristly thorax, dark chequered abdomen, long veined smoky wings held in a V) or mosquito 7 mm (slender striped abdomen, long legs, long proboscis, dark-veined wings); wingL / wingR with a flap state (above 0.6: motion-blur wing discs); use heroScale 4",
    category: "creatures",
    tags: ["fly", "housefly", "mosquito", "insect", "bug", "pest", "spider web"],
    variants: ["housefly", "mosquito"],
    anchors: ["wingL", "wingR", "head"],
    budget: "held",
    heroScale: 4,
    states: {
      flap: {
        desc: "wing beat 0..1; above 0.6 the wings blur into discs",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const n = Number(v);
          setWingFlap(obj, n, 0.06, 0.9);
          vis(obj, "wingBlur", n > 0.6);
          vis(obj, "wingL", n <= 0.6);
          vis(obj, "wingR", n <= 0.6);
        }
      }
    },
    gallery: { mosquito: { variant: "mosquito", scale: 4 }, buzz: { state: { flap: 1 }, scale: 4 }, x4: { scale: 4 } },
    build(c) {
      const m = c.variant === "mosquito";
      const s = m ? 7e-3 : 8e-3;
      const Y = m ? s * 0.42 : s * 0.2;
      const grey = H(9078916);
      const dark = H(2368031);
      const seed = c.seed;
      bug(c.b, {
        Y,
        segs: m ? [
          { r: [s * 0.08, s * 0.08, s * 0.08], z: s * 0.3, look: 2762790 },
          { r: [s * 0.13, s * 0.15, s * 0.15], z: s * 0.14, look: 4867136 },
          { r: [s * 0.15, s * 0.2, s * 0.34], z: -s * 0.33, y: -s * 0.02, look: rings(H(14209216), H(3025446), -s * 0.67, s * 0.01, 6, 0.55) }
        ] : [
          { r: [s * 0.15, s * 0.13, s * 0.11], z: s * 0.3, look: 2368031 },
          { r: [s * 0.17, s * 0.15, s * 0.17], z: s * 0.1, blob: true, look: (x, y, z) => Math.abs(Math.sin(x * (PI * 2.5) / (s * 0.17))) < 0.28 ? dark : noise3(x * 3e3, y * 3e3, z * 3e3, seed) > 0.6 ? H(12104876) : grey },
          { r: [s * 0.15, s * 0.11, s * 0.2], z: -s * 0.24, look: (x, _y, z) => Math.sin(z * 90 / s) > 0.4 ? H(1710102) : Math.sin(x * 60 / s) > 0.5 ? H(5919820) : H(3420204) }
        ],
        legPairs: 3,
        legZ: [s * 0.16, s * 0.04],
        legLen: s * (m ? 0.85 : 0.27),
        legR: s * (m ? 0.015 : 0.025),
        legX: s * 0.06,
        reach: m ? 1 : 0.85,
        kneeUp: m ? 0.35 : 0.22,
        leg: 2368031,
        antenna: m ? { len: s * 0.3, r: s * 0.014, at: [s * 0.03, s * 0.05, s * 0.36] } : void 0,
        eyes: { r: s * (m ? 0.06 : 0.11), at: [s * (m ? 0.05 : 0.1), s * 0.03, s * 0.34], look: m ? 1709588 : 11020318 },
        // wings held in a V over the abdomen (housefly 1.3x longer), dark veins; mosquito wings more opaque
        wings: { len: s * (m ? 0.8 : 0.94), w: s * (m ? 0.08 : 0.22), at: [s * 0.06, s * 0.14, s * 0.12], sweep: m ? 0.12 : 0.36, look: m ? wingGlass(12106944, 0.55) : wingGlass(11052186, 0.45), lift: 0.06, vein: m ? 1973274 : 3814962 }
      });
      if (!m) {
        const br = F(1710102);
        for (const sx of [-1, 0, 1]) c.b.add(sweep([[sx * s * 0.055, Y + s * 0.125, s * 0.2], [sx * s * 0.06, Y + s * 0.155, s * 0.1], [sx * s * 0.055, Y + s * 0.13, -s * 0]], s * 0.016, { seg: 6, radial: 4, caps: "round" }), F(11841702));
        for (const [bx, bz, by] of [
          [0.09, 0.16, 0.11],
          [-0.09, 0.16, 0.11],
          [0.12, 0.04, 0.1],
          [-0.12, 0.04, 0.1],
          [0.08, -0.36, 0.06],
          [-0.08, -0.36, 0.06]
        ]) {
          const p0 = [bx * s, Y + by * s, bz * s];
          c.b.add(rod(p0, [p0[0] * 1.5, p0[1] + s * 0.12, p0[2] - s * 0.05], s * 0.018, s * 3e-3, 4), br);
        }
      }
      if (m) c.b.add(rod([0, Y - s * 0.02, s * 0.37], [0, Y - s * 0.26, s * 0.8], s * 0.026, s * 0.01, 5), F(2762790));
      wingBlur(c.b, [s * 0.06, Y + s * 0.15, s * 0], s * (m ? 0.3 : 0.36), 13157564);
      c.b.mark("head", [0, Y, s * 0.3]);
    }
  },
  spider: {
    desc: "Spider: cartoon (round purple body with a symmetric yellow marking, big googly eyes, chunky jointed legs, 7 cm leg span) or scary (dark matte tarantula with leg spines, eight red eyes, 14 cm span); eight legs as parts leg0..leg7",
    category: "creatures",
    tags: ["spider", "tarantula", "arachnid", "halloween", "spooky", "bug", "web"],
    variants: ["cartoon", "scary"],
    anchors: ["leg0", "leg1", "leg2", "leg3", "leg4", "leg5", "leg6", "leg7", "head", "eye"],
    budget: "held",
    heroScale: 2,
    gallery: { scary: { variant: "scary" } },
    build(c) {
      const cartoon = c.variant === "cartoon";
      const s = cartoon ? 0.035 : 0.06;
      const Y = s * 0.3;
      const body = cartoon ? 5913210 : 1971730;
      const seed = c.seed;
      const hair = (x, y, z) => noise3(x * 600, y * 600, z * 600, seed) > 0.6 ? H(3811870) : H(1709072);
      const abZ = -s * 0.3;
      const abY = Y + s * 0.08;
      const mark = (x, y, z) => {
        if (y < abY + s * 0.05) return H(body);
        const ax = Math.abs(x) / s;
        const az = (z - abZ) / s;
        for (const [px, pz] of [
          [0.09, 0.1],
          [0.11, -0.04],
          [0.08, -0.17]
        ])
          if (Math.hypot(ax - px, az - pz) < 0.045) return H(15779904);
        if (ax < 0.025 && az > -0.24 && az < 0.18) return H(15779904);
        return H(body);
      };
      bug(c.b, {
        Y,
        segs: [
          { r: [s * 0.16, s * 0.12, s * 0.17], z: s * 0.12, look: cartoon ? body : hair },
          { r: [s * 0.26, s * 0.22, s * 0.3], z: abZ, y: s * 0.08, look: cartoon ? mark : hair }
        ],
        legPairs: 4,
        legZ: [s * 0.2, s * 0.04],
        legLen: s * (cartoon ? 0.95 : 1.05),
        legR: s * (cartoon ? 0.045 : 0.035),
        legX: s * 0.1,
        reach: 1.1,
        kneeUp: 0.32,
        spines: cartoon ? 0 : 4,
        leg: cartoon ? body : 2760216
      });
      if (cartoon) {
        for (const sd of [-1, 1]) eyeBall(c.b, [sd * s * 0.07, Y + s * 0.1, s * 0.26], s * 0.07, [sd * 0.2, 0.2, 1], "eye.white", "round");
        c.b.add(sweep([[-s * 0.06, Y - s * 0.02, s * 0.28], [0, Y - s * 0.05, s * 0.3], [s * 0.06, Y - s * 0.02, s * 0.28]], s * 0.012, { seg: 6, radial: 4, caps: "round" }), "mouth.dark");
      } else {
        for (let k = 0; k < 4; k++) for (const sd of [-1, 1]) c.b.add(sphere(s * 0.018, 6, 4), M(13115434, "gloss"), { p: [sd * s * (0.03 + k * 0.025), Y + s * (0.09 - k % 2 * 0.02), s * (0.27 - k * 0.02)] });
        for (const sd of [-1, 1]) c.b.add(sweep([[sd * s * 0.04, Y - s * 0.02, s * 0.27], [sd * s * 0.03, Y - s * 0.08, s * 0.31]], s * 0.02, { seg: 3, radial: 5, caps: [false, "round"] }), F(1182730));
      }
      c.b.mark("head", [0, Y + s * 0.05, s * 0.2]);
      c.b.mark("eye", [0, Y + s * 0.1, s * 0.28]);
    }
  },
  cockroach: {
    desc: "Cockroach, 3.5 cm: broad flat oval (half as wide as long), pale-rimmed pronotum shield over the head, glossy overlapping brown wing covers, long whip antennae, spiny legs splayed flat (leg0..leg5); heroScale 2 for swatter games",
    category: "creatures",
    tags: ["cockroach", "roach", "bug", "insect", "pest", "swatter", "kitchen"],
    anchors: ["leg0", "leg1", "leg2", "leg3", "leg4", "leg5", "head"],
    budget: "held",
    heroScale: 2,
    gallery: { x2: { scale: 2 } },
    build(c) {
      const s = 0.035;
      const Y = s * 0.1;
      const br = H(6959640);
      const prZ = s * 0.27;
      bug(c.b, {
        Y,
        segs: [
          { r: [s * 0.07, s * 0.04, s * 0.05], z: s * 0.37, y: -s * 0.015, look: 2757642 },
          { r: [s * 0.22, s * 0.045, s * 0.13], z: -s * 0.08, y: 0, look: (_x, y) => y > Y ? br : br.clone().multiplyScalar(0.7) },
          {
            r: [s * 0.2, s * 0.05, s * 0.13],
            z: prZ,
            y: s * 0.02,
            // amber shield with a thin pale margin and two soft dark lobes side by side (no ring / hole look)
            look: (x, _y, z) => {
              const e = Math.hypot(x / (s * 0.2), (z - prZ) / (s * 0.13));
              if (e > 0.86) return H(14729354);
              const lobe = Math.min(Math.hypot((Math.abs(x) - s * 0.05) / (s * 0.06), (z - prZ + s * 0.01) / (s * 0.075)), 9);
              return lerpC(H(4858896), H(11565636), clamp((lobe - 0.6) * 1.4, 0, 1));
            },
            mat: Object.assign(M("vc.gloss").clone(), { metalness: 0.2, roughness: 0.3 })
          }
        ],
        legPairs: 3,
        legZ: [s * 0.18, -s * 0.1],
        legLen: s * 0.46,
        legR: s * 0.03,
        legX: s * 0.12,
        leg: 5909012,
        antenna: { len: s * 1.2, r: s * 6e-3, at: [s * 0.03, s * 0.01, s * 0.4] },
        eyes: { r: s * 0.022, at: [s * 0.055, s * 0, s * 0.38], look: 1052688 },
        reach: 1.25,
        kneeUp: 0.1,
        spines: 3
      });
      const wingMat = Object.assign(M("vc.gloss").clone(), { metalness: 0.2, roughness: 0.3 });
      for (const sd of [1, -1]) {
        const wg = pv(ellipsoid(s * 0.14, s * 0.028, s * 0.36, 16, 6), (x, _y, z) => {
          const u = x * sd / (s * 0.14);
          const vein = Math.abs(Math.sin(u * 7 + z / (s * 0.12))) < 0.12 && u > -0.2;
          const c0 = lerpC(H(4858896), H(11034668), (u + 1) / 2);
          return vein ? c0.multiplyScalar(0.7) : c0;
        });
        c.b.add(wg, wingMat, { p: [sd * s * 0.06, Y + s * (sd > 0 ? 0.052 : 0.044), -s * 0.12], r: [0, -sd * 0.07, 0] });
      }
      for (const sd of [-1, 1]) c.b.add(rod([sd * s * 0.04, Y, -s * 0.44], [sd * s * 0.08, Y + s * 0.01, -s * 0.56], s * 0.012, s * 4e-3, 4), F(5909012));
      c.b.mark("head", [0, Y, s * 0.37]);
    }
  },
  butterfly: {
    desc: "Butterfly, 9 cm wingspan: painted fore and hind wings on wingL / wingR (flap state 0 = open flat, 1 = closed up; rest 0.36 = both wings 30 deg up), slim body, clubbed antennae; monarch (black veins on orange, white-dotted black border), blue morpho, swallowtail (tiger bands, blue hindwing spots, tail streamers), cabbage white (opaque cream with black forewing tips); use heroScale 3",
    category: "creatures",
    tags: ["butterfly", "monarch", "morpho", "swallowtail", "insect", "garden", "meadow", "park"],
    variants: ["monarch", "morpho", "swallowtail", "white"],
    anchors: ["wingL", "wingR", "head"],
    budget: "held",
    heroScale: 3,
    states: { flap: { desc: "wing angle 0 (flat) .. 1 (closed above the back)", default: 0.36, range: [0, 1], apply: (obj, v) => setWingFlap(obj, Number(v), 0, 1.45) } },
    gallery: { morpho: { variant: "morpho", state: { flap: 0.25 } }, swallowtail: { variant: "swallowtail", state: { flap: 0.3 } }, white: { variant: "white" } },
    build(c) {
      const v = c.variant;
      const R = v === "morpho" ? 0.06 : 0.047;
      const P = {
        monarch: [{ base: 15763994, edge: 1972760, dots: 16052456, veins: 1972760, apex: 16171120 }, { base: 15899178, edge: 1972760, dots: 16052456, veins: 1972760 }],
        morpho: [{ base: 2788080, edge: 1316382, center: 1989320, dots: 15790320 }, { base: 2788080, edge: 1316382, dots: 15790320, center: 1989320 }],
        swallowtail: [{ base: 16177226, edge: 1972760, bands: 1972760, dots: 16177226 }, { base: 16177226, edge: 1972760, dots: 4161494, bands: 1972760, tail: 0.4 }],
        // cabbage white: creamy (not paper white) so it holds against pale backgrounds, grey-green veins near the base,
        // charcoal forewing tips and two forewing spots, faint yellow hindwings
        white: [{ base: 16051926, edge: 15130564, tip: 3420204, spot: 3420204, veins: 13158064 }, { base: 15920332, edge: 14998716, veins: 13158064 }]
      };
      const [fw, hw] = P[v] ?? P.monarch;
      const Y = 0.01;
      const b = c.b;
      const bodyL = F(2761760);
      b.add(sweep([[0, Y, -0.02], [0, Y + 1e-3, -4e-3], [0, Y + 2e-3, 4e-3]], (t) => 18e-4 * (0.8 + 0.4 * Math.sin(PI * t)), { seg: 8, radial: 7, caps: "round" }), bodyL);
      b.add(ellipsoid(31e-4, 31e-4, 55e-4, 10, 8), bodyL, { p: [0, Y + 2e-3, 8e-3] });
      b.add(sphere(26e-4, 8, 6), bodyL, { p: [0, Y + 2e-3, 0.0155] });
      for (const sd of [-1, 1]) {
        b.add(sweep([[sd * 1e-3, Y + 4e-3, 0.018], [sd * 6e-3, Y + 0.012, 0.031], [sd * 0.01, Y + 0.016, 0.041]], 5e-4, { seg: 6, radial: 4, caps: "round" }), bodyL);
        b.add(sphere(13e-4, 6, 4), bodyL, { p: [sd * 0.01, Y + 0.016, 0.041] });
        for (let i = 0; i < 2; i++) b.add(sweep([[sd * 2e-3, Y - 2e-3, 9e-3 - i * 4e-3], [sd * 48e-4, Y - 5e-3, 0.0105 - i * 45e-4], [sd * 62e-4, 6e-4, 0.012 - i * 58e-4]], (t) => 65e-5 * (1 - 0.4 * t), { seg: 4, radial: 4, caps: "round", curve: "linear" }), bodyL);
        const w = b.part(sd > 0 ? "wingL" : "wingR", { p: [sd * 3e-3, Y + 3e-3, 6e-3] });
        butterflyWing(w, sd, R, false, fw);
        butterflyWing(w.at({ p: [0, -5e-4, -3e-3] }), sd, R, true, hw);
      }
      b.mark("head", [0, Y + 2e-3, 0.0165]);
    }
  },
  firefly: {
    desc: "Firefly, 15 mm soft beetle: orange-red pronotum shield over the head, flat dark wing covers with pale yellow edges, short antennae and legs, enlarged two-segment lantern (bright emissive yellow-green when lit, dull yellow-grey when off) with a faint shadowless additive halo (~2 cm radius, resting on the ground plane; collapses when off), clear wings on wingL / wingR; glow and feet anchors; use heroScale 4",
    category: "creatures",
    tags: ["firefly", "lightning bug", "glow", "insect", "night", "jar", "summer"],
    anchors: ["glow", "wingL", "wingR", "head", "feet"],
    budget: "held",
    heroScale: 4,
    states: {
      lit: {
        desc: "lantern glowing",
        default: true,
        apply: (obj, v) => {
          vis(obj, "lanternOn", !!v);
          vis(obj, "lanternOff", !v);
          const h = obj.getObjectByName("halo");
          if (h) {
            h.visible = !!v;
            h.scale.setScalar(v ? 1 : 1e-4);
            h.traverse((o) => {
              if (!o.isMesh) return;
              for (const k of ["castShadow", "receiveShadow"])
                Object.defineProperty(o, k, { get: () => false, set: () => void 0, configurable: true });
            });
          }
        }
      },
      flap: { desc: "wing beat 0..1", default: 0.3, range: [0, 1], apply: (obj, v) => setWingFlap(obj, Number(v), 0.3, 0.9) }
    },
    gallery: { dark: { state: { lit: false, flap: 0 }, scale: 4 }, x4: { scale: 4 }, landed: { state: { flap: 0 }, scale: 4 } },
    build(c) {
      const s = 0.015;
      const Y = s * 0.16;
      const b = c.b;
      const prZ = s * 0.3;
      bug(b, {
        Y,
        segs: [
          { r: [s * 0.07, s * 0.05, s * 0.06], z: s * 0.36, y: -s * 0.01, look: 1972760 },
          { r: [s * 0.14, s * 0.045, s * 0.11], z: prZ, y: s * 0.03, look: (x, _y, z) => Math.hypot(x / (s * 0.14), (z - prZ + s * 0.02) / (s * 0.08)) < 0.4 ? H(2761760) : Math.hypot(x / (s * 0.14), (z - prZ) / (s * 0.11)) > 0.8 ? H(15779936) : H(15228970) },
          { r: [s * 0.13, s * 0.06, s * 0.3], z: -s * 0.05, y: s * 0.03, look: (x, y) => y < Y ? H(3812900) : Math.abs(x) > s * 0.1 || Math.abs(x) < s * 7e-3 ? H(15783024) : H(3024414) }
        ],
        legPairs: 3,
        legZ: [s * 0.25, s * 0.08],
        legLen: s * 0.2,
        legR: s * 0.022,
        legX: s * 0.06,
        reach: 0.85,
        kneeUp: 0.15,
        leg: 1972760,
        antenna: { len: s * 0.26, r: s * 0.014, at: [s * 0.03, s * 0.02, s * 0.42] },
        wings: { len: s * 0.55, w: s * 0.13, at: [s * 0.06, s * 0.07, s * 0.16], sweep: 0.5, look: wingGlass(14739664, 0.4), lift: 0.3, vein: 4867120 }
      });
      const lz = -s * 0.3;
      const lantern = (part, look) => {
        part.add(ellipsoid(s * 0.125, s * 0.075, s * 0.085, 10, 6), look, { p: [0, Y - s * 4e-3, lz] });
        part.add(ellipsoid(s * 0.105, s * 0.068, s * 0.08, 10, 6), look, { p: [0, Y - s * 4e-3, lz - s * 0.12] });
      };
      lantern(b.part("lanternOn"), M(14221146, "glow"));
      lantern(b.part("lanternOff"), F(10130536));
      const halo = b.part("halo");
      const hr = s * 1;
      for (const [k, o] of [
        [1, 0.1],
        [0.55, 0.09]
      ]) {
        const m = Object.assign(M(14221146, "glow").clone(), { transparent: true, opacity: o, depthWrite: false, emissiveIntensity: 1, roughness: 1, metalness: 0 });
        m.color.set(0);
        m.emissive.set(10143800);
        m.blending = 2;
        halo.add(ellipsoid(hr * k, hr * k * 0.8, hr * k, 14, 10), m, { p: [0, Math.max(Y, hr * 0.8), lz - s * 0.06] });
      }
      b.mark("glow", [0, Y, lz]);
      b.mark("feet", [0, 0, s * 0.15]);
      b.mark("head", [0, Y, s * 0.36]);
    }
  },
  mole: {
    desc: "Cartoon mole for whack-a-mole, 0.22 m tall out of a 0.3 m dirt mound: velvet body, pink nose, buck teeth, big pink digging paws; up state 0..1 pops it out of the hole (head anchor = hit target); variants mound, plain (no mound), miner (hard hat)",
    category: "creatures",
    tags: ["mole", "whack-a-mole", "whack", "animal", "garden", "arcade", "burrow"],
    variants: ["mound", "plain", "miner"],
    slots: { fur: "hair.brown", nose: "food.strawberry", hat: "paint.accent" },
    anchors: ["head", "hit", "mouth", "eye", "top"],
    heroScale: 1,
    states: {
      up: {
        desc: "pop-up height 0 (hidden in the hole) .. 1 (out)",
        default: 1,
        range: [0, 1],
        apply: (obj, v) => {
          const o = obj.getObjectByName("body");
          if (o) o.position.y = -0.19 * (1 - Number(v));
          const m = obj.getObjectByName("mound");
          if (o) o.visible = !(m && Number(v) < 0.02);
        }
      }
    },
    gallery: { miner: { variant: "miner" }, plain: { variant: "plain" }, half: { state: { up: 0.45 } } },
    build(c) {
      const v = c.variant;
      const b = c.b;
      const mound = v !== "plain";
      const fur = colOf(c.slot("fur")).multiplyScalar(0.8);
      const belly = fur.clone().lerp(H(13150346), 0.45);
      if (mound) {
        const m = b.part("mound");
        const ring = surface(28, 7, (u, vv) => {
          const a = u * PI * 2;
          const j = Math.round(vv * 7);
          const k = clamp(j - 1, 0, 5) / 5;
          const r = 0.1 + k * 0.07 + 8e-3 * Math.sin(a * 7);
          const y = j === 0 ? 0 : 0.055 * Math.sin(PI * (0.15 + k * 0.85)) + 4e-3 * noise3(Math.cos(a) * 4, 0, Math.sin(a) * 4, 2) * (j < 6 ? 1 : 0);
          return [Math.cos(a) * r, Math.max(0, y), Math.sin(a) * r];
        }, { closedU: true, closedV: true });
        m.add(pv(ring, (x, y, z) => noise3(x * 40, y * 40, z * 40, 7) > 0.6 ? H(6965808) : H(4928549)), VC());
        m.add(cyl(0.102, 0.012, 24), F(1971728));
        for (let i = 0; i < 6; i++) {
          const a = i * 1.1;
          m.add(rockShard(0.012 + i % 3 * 4e-3, i), F(i % 2 ? "stone.dark" : "soil"), { p: [Math.cos(a) * 0.19, 6e-3, Math.sin(a) * 0.19] });
        }
      }
      const base = mound ? 0.02 : 0;
      const body = b.part("body");
      const bp = (_x, y, z) => z > 0.04 && y < base + 0.12 ? belly : fur;
      body.add(pv(xf(ellipsoid(0.085, 0.11, 0.08, 14, 10), { p: [0, base + 0.09, 0] }), bp), VC());
      body.add(pv(xf(ellipsoid(0.07, 0.06, 0.068, 14, 10), { p: [0, base + 0.17, 0.02] }), bp), VC());
      body.add(pv(sweep([[0, base + 0.16, 0.06], [0, base + 0.155, 0.1]], (t) => 0.03 * (1 - 0.35 * t), { seg: 3, radial: 10, caps: [false, "round"] }), () => belly), VC());
      body.add(sphere(0.017, 10, 8), F(c.slot("nose")), { p: [0, base + 0.158, 0.118] });
      for (const sd of [-1, 1]) body.add(rbox(9e-3, 0.012, 4e-3, 15e-4), M("eye.white"), { p: [sd * 5e-3, base + 0.132, 0.093], r: [0.25, 0, 0] });
      for (const sd of [-1, 1]) eyeBall(body, [sd * 0.03, base + 0.19, 0.072], 9e-3, [sd * 0.4, 0.1, 1]);
      for (const sd of [-1, 1]) {
        body.add(pv(sweep([[sd * 0.06, base + 0.11, 0.03], [sd * 0.08, base + 0.07, 0.07], [sd * 0.08, base + 0.045, 0.1]], 0.016, { seg: 5, radial: 7, caps: false }), () => fur), VC());
        body.add(ellipsoid(0.028, 0.01, 0.024, 10, 6), F(15771808), { p: [sd * 0.08, base + 0.045, 0.11], r: [0.2, 0, 0] });
        for (let k = -1; k <= 1; k++) body.add(lathe([[0, 0], [35e-4, 0], [0, 0.014]], 5, 0).rotateX(PI / 2.4), F(15919832), { p: [sd * 0.08 + k * 0.011, base + 0.045, 0.13] });
      }
      if (v === "miner") {
        const hat = c.m("hat");
        body.add(lathe([[0, -8e-3], [0.08, -8e-3], [0.08, -2e-3], [0.065, 0], [0.06, 0.02], [0.04, 0.045], [0, 0.05]], 18, 40), hat, { p: [0, base + 0.212, 0.012] });
        body.add(cyl(0.012, 0.012, 10), M("glow.warm"), { p: [0, base + 0.245, 0.06], r: [1.2, 0, 0] });
      }
      body.mark("head", [0, base + 0.18, 0.03]);
      body.mark("hit", [0, base + 0.15, 0.03]);
      body.mark("mouth", [0, base + 0.135, 0.1]);
      body.mark("eye", [0, base + 0.19, 0.08]);
      body.mark("top", [0, base + 0.235, 0.02]);
    }
  },
  dinosaur: {
    desc: "Live cartoon dinosaur at real size, dark back with stripes and a pale belly (T-rex 12 m long / 4.6 m tall with a deep head, heavy jaw and small two-fingered arms, triceratops 8 m, stegosaurus 9 m, brachiosaurus 22 m long / 13 m tall); head > jaw parts with a roar state; for a tabletop diorama use scale 0.03-0.05",
    category: "creatures",
    tags: ["dinosaur", "t-rex", "tyrannosaurus", "triceratops", "stegosaurus", "brachiosaurus", "jurassic", "diorama", "prehistoric"],
    variants: ["tRex", "triceratops", "stegosaurus", "brachiosaurus"],
    anchors: ["head", "mouth"],
    budget: "large",
    heroScale: 1,
    states: {
      roar: {
        desc: "jaw open 0..1",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const j = obj.getObjectByName("jaw");
          if (j) j.rotation.x = Number(v) * 0.8;
          const h = obj.getObjectByName("head");
          if (h) h.rotation.x = -Number(v) * 0.5;
        }
      }
    },
    gallery: { roar: { state: { roar: 1 } }, triceratops: { variant: "triceratops" }, stegosaurus: { variant: "stegosaurus" }, brachiosaurus: { variant: "brachiosaurus" } },
    build(c) {
      const key = DINOS[c.variant] ? c.variant : "tRex";
      dino(c.b, key, DINOS[key], c.seed);
    }
  },
  dinoSkeleton: {
    desc: "Mounted museum dinosaur skeleton on a 0.45 m stone plinth with a light capstone trim, steel posts ending in cradles under the bones and a 0.9 x 0.6 m brass plaque lectern (label, plaque anchors): T-rex 12 m, triceratops 8 m, stegosaurus 9 m; eleven bone groups bone0..bone10 with socket0..socket10 marks; complete state 0..1 removes bones for excavation / assembly games",
    category: "creatures",
    tags: ["dinosaur", "skeleton", "fossil", "museum", "t-rex", "triceratops", "stegosaurus", "excavation", "bones", "exhibit"],
    variants: ["tRex", "triceratops", "stegosaurus"],
    anchors: ["bone0", "bone5", "bone10", "socket0", "socket10", "plaque", "label"],
    budget: "large",
    heroScale: 1,
    states: { complete: { desc: "fraction of bone groups mounted 0..1 (skull stays longest)", default: 1, range: [0, 1], apply: (obj, v) => setComplete(obj, Number(v)) } },
    gallery: { partial: { state: { complete: 0.55 } }, triceratops: { variant: "triceratops" }, stegosaurus: { variant: "stegosaurus" } },
    build(c) {
      const key = ["tRex", "triceratops", "stegosaurus"].includes(c.variant) ? c.variant : "tRex";
      skeleton(c.b, { key, seed: c.seed, base: 0.45 });
    }
  },
  fossilBone: {
    desc: "Loose excavated fossil bone for digs and assembly (dirt-stained, darker where it touches the ground): dinosaur skull 0.45 m (lofted cranium tall at the back and narrowing to the snout, sunken windows, brow ridges, 7 conical teeth per side, separate hinged lower jaw), femur 0.9 m (ball head and knee condyles), rib 0.7 m, vertebra 0.2 m (round centrum, neural spine, transverse processes), tooth 0.15 m (curved serrated cone, rounded short dark root), claw 0.2 m, matrix (femur half-embedded in a 1 x 1.3 m sandstone slab with chips); lies on y = 0; socket (assembly end) and grip anchors",
    category: "creatures",
    tags: ["fossil", "bone", "dinosaur", "excavation", "dig", "archaeology", "skull", "femur", "museum"],
    variants: ["skull", "femur", "rib", "vertebra", "tooth", "claw", "matrix"],
    anchors: ["socket", "grip"],
    heroScale: 1.2,
    gallery: { femur: { variant: "femur" }, rib: { variant: "rib" }, vertebra: { variant: "vertebra" }, tooth: { variant: "tooth" }, claw: { variant: "claw" }, matrix: { variant: "matrix" } },
    build(c) {
      const b = c.b;
      const fp = fossilDirt(c.seed);
      const bone = VC();
      const toothC = F(15786688);
      switch (c.variant) {
        case "femur": {
          b.add(pv(longBone([[0, 0.06, -0.42], [0.02, 0.055, 0], [0, 0.06, 0.42]], 0.045), fp), bone);
          b.add(pv(xf(sphere(0.06, 10, 8), { p: [-0.05, 0.07, 0.43] }), fp), bone);
          b.add(pv(xf(blob([0.07, 0.05, 0.05], { seed: 3, amp: 0.1, detail: 1 }), { p: [0, 0.055, -0.43] }), fp), bone);
          for (const sd of [-1, 1]) b.add(pv(xf(sphere(0.042, 10, 8), { p: [sd * 0.032, 0.05, -0.465] }), fp), bone);
          b.add(pv(xf(sphere(0.04, 10, 8), { p: [0.035, 0.075, 0.4] }), fp), bone);
          b.mark("socket", [-0.05, 0.07, 0.45]);
          b.mark("grip", [0.02, 0.06, 0]);
          break;
        }
        case "matrix": {
          const rock = H(12886644);
          const slab = blob([0.5, 0.15, 0.62], { seed: c.seed + 4, amp: 0.12, detail: 2 });
          const sp = slab.attributes.position;
          for (let i = 0; i < sp.count; i++) sp.setY(i, Math.max(0, sp.getY(i)));
          b.add(pv(slab, (x, y, z) => {
            const n = noise3(x * 9, y * 22, z * 9, c.seed + 1);
            return rock.clone().multiplyScalar((y > 0.12 ? 1.05 : 0.88) * (n > 0.62 ? 0.82 : n < 0.3 ? 1.06 : 1));
          }), M("vc.flat"));
          const fy = 0.14;
          b.add(pv(longBone([[0, fy, -0.36], [0.02, fy - 5e-3, 0], [0, fy, 0.36]], 0.04), fp), bone);
          b.add(pv(xf(sphere(0.052, 10, 8), { p: [-0.045, fy + 0.01, 0.37] }), fp), bone);
          for (const sd of [-1, 1]) b.add(pv(xf(sphere(0.038, 10, 8), { p: [sd * 0.03, fy - 5e-3, -0.39] }), fp), bone);
          for (let i = 0; i < 6; i++) {
            const a = i / 6 * PI * 2 + 0.4;
            b.add(rockShard(0.025 + 0.015 * c.rnd(), c.seed + i), F(12097126), { p: [Math.cos(a) * 0.47, 0.012, Math.sin(a) * 0.59] });
          }
          b.mark("socket", [-0.045, fy + 0.01, 0.4]);
          b.mark("grip", [0.02, fy + 0.04, 0]);
          break;
        }
        case "rib": {
          const pts = [];
          for (let i = 0; i <= 8; i++) {
            const a = i / 8 * PI * 0.75;
            pts.push([Math.cos(a) * 0.32 - 0.1, 0.025, Math.sin(a) * 0.45 - 0.2]);
          }
          b.add(pv(sweep(pts, (t) => 0.024 * (1.2 - 0.6 * t), { seg: 16, radial: 6, caps: "round" }), fp), bone);
          b.add(pv(xf(blob([0.035, 0.028, 0.03], { seed: 5, amp: 0.1, detail: 1 }), { p: pts[0] }), fp), bone);
          b.mark("socket", pts[0]);
          b.mark("grip", pts[4]);
          break;
        }
        case "vertebra": {
          const r = 0.045;
          b.add(pv(xf(lathe([[0, -0.035], [r * 0.85, -0.035], [r, -0.025], [r * 0.82, 0], [r, 0.025], [r * 0.85, 0.035], [0, 0.035]], 14, 40), { r: [PI / 2, 0, 0], p: [0, r, 0] }), fp), bone);
          b.add(pv(xf(torus(r * 0.42, r * 0.2, 8, 16), { s: [1, 1, 1.6], p: [0, r * 2.2, 0] }), fp), bone);
          b.add(pv(sweep([[0, r * 2.45, 0], [0, r * 3.2, -4e-3], [0, r * 3.9, -0.01]], (t) => [r * 0.14 * (1 - 0.3 * t), r * 0.32 * (1 - 0.25 * t)], { seg: 6, radial: 7, caps: "round", up: [1, 0, 0] }), fp), bone);
          for (const sd of [-1, 1]) b.add(pv(sweep([[sd * r * 0.5, r * 2.3, 0], [sd * r * 1.1, r * 2.4, -2e-3], [sd * r * 1.6, r * 2.35, -4e-3]], (t) => [r * 0.24 * (1 - 0.35 * t), r * 0.14 * (1 - 0.2 * t)], { seg: 6, radial: 7, caps: "round", up: [0, 0, 1] }), fp), bone);
          b.mark("socket", [0, r, 0.04]);
          b.mark("grip", [0, r * 3.6, -0.01]);
          break;
        }
        case "tooth": {
          const pts = [];
          for (let i = 0; i <= 6; i++) {
            const t = i / 6;
            pts.push([0, 0.018 + 0.025 * t * t, -0.07 + 0.14 * t]);
          }
          const fp2 = fossilDirt(c.seed, 13810834, 0.012);
          const tp = (x, y, z) => z < -0.048 ? H(6967352).multiplyScalar(0.85 + 0.15 * clamp(y / 0.02, 0, 1)) : fp2(x, y, z).lerp(H(15260864), 0.35);
          const tr = (t) => 0.018 * (1 - 0.92 * Math.pow(t, 1.3)) + 8e-4;
          b.add(pv(sweep(pts, tr, { seg: 12, radial: 10, caps: ["round", "round"] }), tp), bone);
          const keel = [];
          for (let i = 1; i <= 5; i++) {
            const t = 0.25 + i * 0.13;
            const y = 0.018 + 0.025 * t * t;
            keel.push([0, y + tr(t) * 0.92, -0.07 + 0.14 * t]);
          }
          b.add(sweep(keel, (t) => 22e-4 * (1 - 0.6 * t), { seg: 8, radial: 4, caps: "round" }), F(14734e3));
          for (const q of keel.slice(0, 4)) b.add(lathe([[0, 0], [18e-4, 0], [0, 3e-3]], 4, 0), F(14734e3), { p: [q[0], q[1] + 12e-4, q[2]], r: [-0.4, 0, 0] });
          b.mark("socket", [0, 0.018, -0.07]);
          b.mark("grip", [0, 0.02, -0.03]);
          break;
        }
        case "claw": {
          const pts = [];
          for (let i = 0; i <= 6; i++) {
            const a = i / 6 * 1.6;
            pts.push([0, 0.02 + Math.sin(a) * 0.08, -0.09 + i / 6 * 0.17]);
          }
          b.add(pv(sweep(pts, (t) => [0.016 * (1 - 0.85 * t) + 2e-3, 0.03 * (1 - 0.85 * t) + 3e-3], { seg: 10, radial: 8, caps: ["round", "round"], up: [1, 0, 0] }), fossilDirt(c.seed, 13810834, 0.012)), bone);
          b.mark("socket", pts[0]);
          b.mark("grip", pts[2]);
          break;
        }
        default: {
          const len = 0.45;
          const z0 = -0.24;
          const y0 = 0.062;
          const cap = (v) => v < 0.05 ? Math.sqrt(Math.max(0, 1 - ((0.05 - v) / 0.05) ** 2)) : v > 0.93 ? Math.sqrt(Math.max(0, 1 - ((v - 0.93) / 0.07) ** 2)) : 1;
          const hgt = (v) => 0.17 * (1 - 0.7 * Math.pow(v, 0.85)) * (0.8 + 0.2 * Math.min(1, v / 0.12));
          const wid = (v) => 0.068 * (1 - 0.6 * v);
          const sk = (a, v) => {
            const sn = Math.sin(a);
            const k = cap(v);
            const x = Math.cos(a) * wid(v) * k * (sn > 0 ? 1 - 0.42 * sn : 1);
            const y = y0 + hgt(v) * (sn > 0 ? 0.32 + 0.68 * sn * (0.3 + 0.7 * k) : 0.32 + 0.32 * sn * k);
            return [x, y, z0 + v * len];
          };
          b.add(pv(surface(18, 18, (u, v) => sk(u * PI * 2, v), { closedU: true }), fp), bone);
          const hole = F(3811868);
          for (const sd of [-1, 1]) {
            for (const [v, a, rl, rh] of [
              [0.13, 0.75, 0.035, 0.03],
              [0.3, 0.55, 0.032, 0.03],
              [0.52, 0.2, 0.06, 0.022],
              [0.86, 0.3, 0.018, 0.012]
            ]) {
              const q = sk(sd > 0 ? a : PI - a, v);
              b.add(ellipsoid(0.012, rh * 0.85, rl * 0.85, 10, 6), hole, { p: [q[0] - sd * 85e-4, q[1], q[2]], r: [0, 0, -sd * (a - 0.2) * 0.6] });
            }
            const br = sk(sd > 0 ? 1.05 : PI - 1.05, 0.3);
            b.add(pv(xf(blob([0.022, 0.012, 0.04], { seed: 5 + sd, amp: 0.15, detail: 1 }), { p: [br[0], br[1] + 4e-3, br[2]] }), fp), bone);
            for (let i = 0; i < 7; i++) {
              const v = 0.36 + i * 0.085;
              const q = sk(sd > 0 ? -0.55 : PI + 0.55, v);
              const tl = 0.03 * (1 - 0.3 * Math.abs(i - 2) / 4);
              b.add(lathe([[0, 0], [tl * 0.3, 0], [tl * 0.16, tl * 0.55], [0, tl]], 6, 0).rotateX(PI), toothC, { p: [q[0] * 0.95, q[1] + tl * 0.15, q[2]], r: [-0.15, 0, 0] });
            }
          }
          const jaw = b.part("jaw", { p: [0, y0 + 4e-3, z0 + len * 0.08], r: [0.05, 0, 0] });
          mandible(jaw, len * 0.9, 0.17, 0.13, (x, y, z) => fp(x, y + y0, z + z0 + len * 0.08), bone, toothC, 7, 0.022);
          b.mark("socket", [0, y0 + 0.07, z0]);
          b.mark("grip", [0, y0 + 0.13, z0 + len * 0.3]);
        }
      }
    }
  }
};
export {
  lib38
};
