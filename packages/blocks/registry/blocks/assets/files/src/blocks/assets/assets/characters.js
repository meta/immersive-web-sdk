/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Shape } from "@iwsdk/core";
import { aim, B } from "../builder.js";
import { lathe, rng } from "../core.js";
import { ellipsoid, extrude, sphere, surface, sweep } from "../geo.js";
import { doubleSided, getTheme, M, mat, tint } from "../look.js";
import { body, EXPRESSIONS, HAIR_STYLES, POSES, setExpression } from "../parts/body.js";
const SKINS = ["skin.pale", "skin.light", "skin.tan", "skin.mid", "skin.brown", "skin.deep"];
const HAIRS = ["hair.black", "hair.brown", "hair.auburn", "hair.blond", "hair.grey", "hair.black", "hair.brown", "hair.dyed"];
const TOPS = ["#e2523f", "#2f9e96", "#f5c84a", "#3f7fd6", "#8d60d2", "#f28db1", "#6aac46", "#f2913a", "#2d3f68", "#f3efe6", "#47505e", "#c9683f"];
const BOTTOMS = ["#46618c", "#b9a27e", "#3a3c44", "#26272c", "#2d3f68", "#6b7a45", "#e8dcc0", "#5a3825"];
const SHOES = ["#f4f4f0", "#2a2b2f", "#7a4a2c", "#c8302e", "#3f7fd6"];
const nodeOf = (b) => b.p;
const onNode = (n) => new B(n);
function findNode(n, name) {
  if (n.g.name === name) return n;
  for (const k of n.kids) {
    const f = findNode(k, name);
    if (f) return f;
  }
  return void 0;
}
const bump = (t, c, w) => Math.exp(-(((t - c) / w) ** 2));
function dims(H, child, build) {
  const hs = child ? 1.2 : 1;
  const w = 0.92 + build * 0.16;
  return {
    H,
    w,
    hipY: H * (child ? 0.45 : 0.49),
    pelvisY: H * (child ? 0.48 : 0.52),
    waistY: H * (child ? 0.54 : 0.585),
    shoulderY: H * (child ? 0.73 : 0.79),
    neckY: H * (child ? 0.755 : 0.815),
    head: [0.075 * H * hs, 0.088 * H * hs, 0.08 * H * hs],
    hc: [0, 0.09 * H * (child ? 1.12 : 1), 0],
    hipX: 0.055 * H * w,
    upperArm: 0.165 * H * (child ? 0.92 : 1),
    lowerArm: 0.15 * H * (child ? 0.92 : 1),
    thigh: H * (child ? 0.2 : 0.22),
    shin: H * (child ? 0.19 : 0.215)
  };
}
const HEAD_PROF = [[0, -1], [0.45, -0.94], [0.82, -0.62], [0.98, -0.15], [1, 0.2], [0.86, 0.68], [0.5, 0.94], [0, 1]];
function headR(y) {
  if (y >= 1) return 0;
  for (let i = 1; i < HEAD_PROF.length; i++) {
    const [r1, y1] = HEAD_PROF[i];
    const [r0, y0] = HEAD_PROF[i - 1];
    if (y <= y1) return r0 + (r1 - r0) * (y - y0) / (y1 - y0);
  }
  return 0;
}
function hairDo(b, style, look, hc, head, seed) {
  const [rx, ry, rz] = head;
  const m = doubleSided(look);
  const rnd = rng(seed * 7 + 3);
  if (style === "bald") {
    const band = surface(
      14,
      3,
      (u, v) => {
        const th = Math.PI * (0.94 + u * 1.12);
        const yr = 0.16 - v * 0.42 - 0.1 * Math.cos(th - Math.PI * 1.5);
        const hr = headR(yr) * 1.035 + 0.03;
        return [hc[0] + Math.cos(th) * hr * rx, hc[1] + yr * ry, hc[2] + Math.sin(th) * hr * rz];
      }
    );
    b.add(band, m);
    return;
  }
  const cover = {
    short: [0.3, 0.44, 0.6, 1.06],
    crop: [0.27, 0.42, 0.55, 1.03],
    bob: [0.24, 0.7, 0.74, 1.12],
    bun: [0.3, 0.45, 0.58, 1.05],
    ponytail: [0.29, 0.47, 0.6, 1.05],
    curly: [0.33, 0.5, 0.64, 1.1],
    long: [0.26, 0.72, 0.8, 1.1]
  };
  const [front, sideC, back, vol] = cover[style];
  const phiMax = (th) => {
    const fz = Math.sin(th);
    return (fz >= 0 ? front + (sideC - front) * (1 - fz) : sideC + (back - sideC) * -fz) * Math.PI;
  };
  const hp = (u, v) => {
    const th = u * Math.PI * 2;
    const ph = v * phiMax(th);
    const n = 1 + 0.025 * Math.sin(th * 3 + seed) * Math.sin(ph * 2.5);
    const flare = style === "bob" || style === "long" ? 1 + 0.08 * Math.pow(v, 3) : 1;
    const y = Math.cos(ph) * ry * vol * n;
    const hr = Math.max(Math.sin(ph) * vol * n * flare, headR(y / ry + 0.03) * 1.035 + 0.035);
    return [Math.cos(th) * hr * rx + hc[0], y + hc[1] + ry * 0.03, Math.sin(th) * hr * rz + hc[2] - rz * 0.03];
  };
  const g = surface(20, 6, hp, { closedU: true });
  tint(g, (_x, y) => 0.82 + 0.18 * Math.min(1, Math.max(0, (y - hc[1]) / ry)));
  b.add(g, m);
  const rim = [];
  for (let i = 0; i < 20; i++) rim.push(hp(i / 20, 1));
  b.add(sweep(rim, ry * 0.05, { seg: 20, radial: 3, closed: true }), look);
  const fpts = [];
  const side = rnd() < 0.5 ? 1 : -1;
  const bob = style === "bob";
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const x = (bob ? t * 2 - 1 : -0.85 + 1.25 * t) * rx * 0.8 * side;
    const yf = bob ? 0.48 : 0.74 - 0.26 * t + 0.06 * Math.sin(Math.PI * t);
    const hr = headR(yf + 0.03) * 1.04;
    const zz = Math.sqrt(Math.max(0, hr * hr - (x / rx) ** 2)) * rz;
    fpts.push([hc[0] + x, hc[1] + ry * yf, hc[2] + zz + 3e-3]);
  }
  b.add(sweep(fpts, (t) => [bob ? ry * 0.13 : ry * (0.02 + 0.15 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.15)), 0.8)), 0.01], { seg: 8, radial: 5, caps: "round" }), look);
  if (style === "bun") b.add(sphere(rx * 0.4, 8, 6), look, { p: [hc[0], hc[1] + ry * 0.9, hc[2] - rz * 0.5] });
  if (style === "ponytail") {
    b.add(
      sweep([[hc[0], hc[1] + ry * 0.35, hc[2] - rz * 1], [hc[0], hc[1] - ry * 0.1, hc[2] - rz * 1.25], [hc[0], hc[1] - ry * 0.75, hc[2] - rz * 1.12]], (t) => rx * (0.24 - 0.13 * t + 0.05 * Math.sin(Math.PI * t)), { seg: 8, radial: 8, caps: "round" }),
      look
    );
  }
  if (style === "long") {
    b.add(
      surface(10, 5, (u, v) => {
        const a = Math.PI * (1.15 + u * 0.7);
        return [hc[0] + Math.cos(a) * rx * 1.08, hc[1] - ry * 0.4 - v * ry * 1.25, hc[2] + Math.sin(a) * rz * 0.95 - v * rz * 0.12];
      }),
      m
    );
  }
  if (style === "curly") {
    for (let i = 0; i < 10; i++) {
      const th = rnd() * Math.PI * 2;
      const ph = (0.12 + rnd() * 0.5) * phiMax(th);
      if (Math.sin(th) > 0.5 && ph > 0.25 * Math.PI) continue;
      const p = hp(th / (Math.PI * 2), ph / phiMax(th));
      const k = 0.14 + rnd() * 0.06;
      b.add(sphere(rx * k, 5, 4), look, { p: [hc[0] + (p[0] - hc[0]) * 0.97, hc[1] + (p[1] - hc[1]) * 0.97, hc[2] + (p[2] - hc[2]) * 0.97] });
    }
  }
}
function hand(b, H, s, skin, k) {
  const u = H * k;
  b.add(ellipsoid(92e-4 * u, 0.026 * u, 0.023 * u, 7, 5), skin, { p: [0, -0.025 * u, 1e-3 * u] });
  const fz = [0.0162, 55e-4, -55e-4, -0.016];
  const fl = [0.036, 0.04, 0.038, 0.03];
  for (let i = 0; i < 4; i++) {
    const z = fz[i] * u;
    const y0 = -0.042 * u;
    const l = fl[i] * u;
    b.add(
      sweep([[0, y0, z], [-s * 3e-3 * u, y0 - l * 0.55, z * 1.05], [-s * 9e-3 * u, y0 - l, z * 1.08]], (t) => 58e-4 * u * (1 - 0.35 * t * t), { seg: 2, radial: 5, caps: [false, true] }),
      skin
    );
  }
  b.add(sweep([[-s * 3e-3 * u, -0.012 * u, 0.014 * u], [-s * 0.011 * u, -0.027 * u, 0.025 * u], [-s * 0.015 * u, -0.041 * u, 0.027 * u]], (t) => 64e-4 * u * (1 - 0.38 * t * t), { seg: 2, radial: 5, caps: [false, true] }), skin);
}
function dress(b, o) {
  const root = nodeOf(b);
  const D = dims(o.H, o.child, o.build);
  const { H, w } = D;
  const JOINT_NODES = ["hips", "spine", "neck", "upperArmL", "upperArmR", "lowerArmL", "lowerArmR", "upperLegL", "upperLegR", "lowerLegL", "lowerLegR"];
  const N = {};
  for (const n of JOINT_NODES) {
    const nd = findNode(root, n);
    if (!nd) return;
    nd.items = [];
    N[n] = nd;
  }
  const skin = o.skin;
  const child = o.child;
  let legK = 1;
  if (child) {
    legK = 0.9;
    const dl = (1 - legK) * (D.thigh + D.shin);
    N.hips.g.position.y -= dl;
    N.hips.g.userData.sitDrop = (N.hips.g.userData.sitDrop ?? 0) - 0.1 * D.thigh;
    for (const sd of ["L", "R"]) N[`lowerLeg${sd}`].g.position.y *= legK;
    N.neck.g.scale.setScalar(1.18);
  }
  const thigh = D.thigh * legK;
  const shin = D.shin * legK;
  const hb = onNode(N.hips);
  const pr = 0.092 * H * w;
  const pelvis = lathe([[0, -0.07 * H], [pr * 0.72, -0.068 * H], [pr * 0.98, -0.035 * H], [pr, 0.01 * H], [pr * 0.93, 0.07 * H], [0, 0.075 * H]], 14, 60);
  pelvis.scale(1, 1, 0.66);
  hb.add(pelvis, o.bottom);
  hb.add(ellipsoid(D.hipX * 1.25, 0.045 * H, 0.048 * H * w, 8, 5), o.bottom, { p: [0, D.hipY - D.pelvisY - 0.02 * H, 0] });
  if (o.bottomStyle === "skirt") {
    const sk = surface(
      24,
      5,
      (u, v) => {
        const a = u * Math.PI * 2;
        const y = 0.025 * H - v * 0.2 * H;
        const r = pr * (0.97 + 0.55 * Math.pow(v, 1.1)) * (1 + 0.075 * v * Math.sin(a * 9));
        return [Math.cos(a) * r, y, Math.sin(a) * r * (0.72 + 0.06 * v)];
      },
      { closedU: true }
    );
    tint(sk, (x, y, z) => 0.88 + 0.12 * (0.5 + 0.5 * Math.sin(Math.atan2(z, x) * 9 + 1.2)));
    hb.add(sk, doubleSided(o.bottom));
  }
  const tr = 0.05 * H * w;
  const rk = tr * 0.74;
  for (const s of [1, -1]) {
    const sd = s === 1 ? "L" : "R";
    const ub = onNode(N[`upperLeg${sd}`]);
    const thighR = (t) => tr * (1.02 - 0.3 * t + 0.06 * bump(t, 0.35, 0.25)) + (t > 0.85 ? (rk - tr * 0.72) * ((t - 0.85) / 0.15) : 0);
    const tpath = [[0, 0.03 * H, 0], [0, -thigh * 0.5, 4e-3 * H], [0, -thigh, 0]];
    if (o.bottomStyle === "shorts") {
      ub.add(sweep([[0, 0.03 * H, 0], [0, -thigh * 0.55, 3e-3 * H]], (t) => tr * (1.1 - 0.06 * t), { seg: 4, radial: 10, caps: [true, true] }), o.bottom);
      ub.add(sweep([[0, -thigh * 0.45, 3e-3 * H], [0, -thigh, 0]], (t) => thighR(0.45 + 0.55 * t) * 0.97, { seg: 4, radial: 10, caps: [false, "round"] }), skin);
    } else {
      ub.add(sweep(tpath, thighR, { seg: 6, radial: 9, caps: [true, "round"] }), o.bottomStyle === "trousers" ? o.bottom : skin);
    }
    const lb = onNode(N[`lowerLeg${sd}`]);
    const ankle = -shin + 0.035 * H;
    const shinR = (t) => rk * (1 - 0.42 * t + 0.14 * bump(t, 0.3, 0.2));
    lb.add(sweep([[0, 0, 0], [0, ankle * 0.45, -6e-3 * H], [0, ankle, 0]], (t) => shinR(t) * (o.bottomStyle === "trousers" ? 1.03 + 0.08 * t : 0.97), { seg: 6, radial: 9, caps: ["round", true] }), o.bottomStyle === "trousers" ? o.bottom : skin);
    const fy = -shin + 2e-3;
    const shoe = sphere(1, 10, 6);
    const sp = shoe.getAttribute("position");
    for (let i = 0; i < sp.count; i++) {
      const x = sp.getX(i);
      let y = sp.getY(i);
      const z = sp.getZ(i);
      y = y < 0 ? y * 0.25 : y * (1 - 0.5 * Math.max(0, z));
      sp.setXYZ(i, x * 0.03 * H * (1 - 0.15 * Math.max(0, -z)), y * 0.032 * H, z * 0.066 * H);
    }
    shoe.computeVertexNormals();
    lb.add(shoe, o.shoes, { p: [0, fy + 0.012 * H, 0.026 * H] });
    const sole = sphere(1, 10, 3);
    const sq = sole.getAttribute("position");
    for (let i = 0; i < sq.count; i++) sq.setXYZ(i, sq.getX(i) * 0.032 * H, Math.max(-0.45, Math.min(0.45, sq.getY(i))) * 0.014 * H, sq.getZ(i) * 0.069 * H);
    sole.computeVertexNormals();
    lb.add(sole, M(o.shoes.color.getHSL({ h: 0, s: 0, l: 0 }).l < 0.25 ? "#d8cfbd" : "rubber.black"), { p: [0, fy + 68e-4 * H, 0.026 * H] });
  }
  const sb = onNode(N.spine);
  const ttr = 0.108 * H * w * (child ? 1.06 : 1);
  const torsoTop = D.shoulderY - D.waistY + 0.035 * H;
  const prof = [
    [0, -0.045 * H],
    [ttr * 0.9, -0.05 * H],
    [ttr * 0.94, -0.042 * H],
    [ttr * 0.9, -0.03 * H],
    [ttr * 0.89, 0],
    [ttr * 0.96, torsoTop * 0.45],
    [ttr * 1.02, torsoTop * 0.78],
    [ttr * 0.92, torsoTop * 0.94],
    [ttr * 0.55, torsoTop * 1.02],
    [0.03 * H, torsoTop * 1.04],
    [0, torsoTop * 1.04]
  ];
  const rT = (y) => {
    for (let i = 1; i < prof.length; i++) {
      const [r1, y1] = prof[i];
      const [r0, y0] = prof[i - 1];
      if (y <= y1 && y1 > y0) return r0 + (r1 - r0) * (y - y0) / (y1 - y0);
    }
    return ttr * 0.9;
  };
  const zk = 0.68;
  const torsoLook = o.topStyle === "jacket" ? o.accent : o.top;
  const torso = lathe(prof, 14, 60);
  torso.scale(1, 1, zk);
  tint(torso, (_x, y) => 0.9 + 0.1 * Math.min(1, Math.max(0, y / torsoTop)));
  sb.add(torso, torsoLook);
  const onTorso = (ph, y, lift) => {
    const r = rT(Math.max(-0.03 * H, Math.min(torsoTop * 0.99, y))) + lift;
    return [Math.sin(ph) * r, y, Math.cos(ph) * r * zk];
  };
  if (o.topStyle === "apron") {
    const ap = doubleSided(o.accent);
    const yTop = torsoTop * 0.84;
    sb.add(
      surface(8, 7, (u, v) => {
        const y = v * yTop;
        const half = 0.62 - 0.2 * v;
        return onTorso((u * 2 - 1) * half, y, 45e-4 * H);
      }),
      ap
    );
    const topEdge = [];
    for (let i = 0; i <= 6; i++) topEdge.push(onTorso((i / 6 * 2 - 1) * 0.42, yTop, 52e-4 * H));
    sb.add(sweep(topEdge, 35e-4 * H, { seg: 6, radial: 4, caps: true }), o.accent);
    const loop = [];
    const rc = 0.044 * H;
    const yc = torsoTop * 1.02;
    loop.push(onTorso(-0.4, yTop + 4e-3 * H, 55e-4 * H), onTorso(-0.36, (yTop + yc) / 2, 6e-3 * H));
    for (let i = 0; i <= 8; i++) {
      const a = -0.95 - i / 8 * (Math.PI * 2 - 1.9);
      loop.push([Math.sin(a) * rc, yc, Math.cos(a) * rc * 0.92]);
    }
    loop.push(onTorso(0.36, (yTop + yc) / 2, 6e-3 * H), onTorso(0.4, yTop + 4e-3 * H, 55e-4 * H));
    sb.add(sweep(loop, 42e-4 * H, { seg: 16, radial: 4, caps: true }), o.accent);
    const tie = [];
    for (let i = 0; i < 16; i++) tie.push(onTorso(i / 16 * Math.PI * 2, 4e-3 * H, 52e-4 * H));
    sb.add(sweep(tie, () => [45e-4 * H, 18e-4 * H], { seg: 16, radial: 3, closed: true }), o.accent);
    for (const s of [-1, 1]) {
      sb.add(ellipsoid(0.022 * H, 0.012 * H, 6e-3 * H, 6, 4), o.accent, { p: [s * 0.02 * H, 4e-3 * H, -rT(0) * zk - 6e-3 * H], r: [0, 0, s * 0.35] });
      sb.add(sweep([[s * 6e-3 * H, 0, -rT(0) * zk - 6e-3 * H], [s * 0.014 * H, -0.04 * H, -rT(0) * zk - 9e-3 * H], [s * 0.02 * H, -0.075 * H, -rT(0) * zk - 8e-3 * H]], () => [45e-4 * H, 14e-4 * H], { seg: 4, radial: 3, caps: true }), o.accent);
    }
    const hipR = (y) => Math.max(rT(0), pr * 1.04 * (1 - Math.max(0, (y + 0.055 * H) / (0.08 * H)) * 0.06));
    const yHinge = -0.075 * H;
    const skirtPt = (u, y, flare) => {
      const ph = (u * 2 - 1) * 0.86;
      const r = hipR(y) + 6e-3 * H + flare;
      return [Math.sin(ph) * r, y, Math.cos(ph) * r * 0.7];
    };
    sb.add(surface(10, 3, (u, v) => skirtPt(u, -v * -yHinge + 4e-3 * H * (1 - v), 0), { flip: true }), ap);
    const zh = (pr * 1.04 + 6e-3 * H) * 0.7;
    const flap = sb.part("apronFlap", { p: [0, yHinge, zh] });
    flap.add(surface(10, 4, (u, v) => {
      const p = skirtPt(u, yHinge - v * 0.15 * H, v * 0.012 * H);
      return [p[0], p[1] - yHinge, p[2] - zh];
    }, { flip: true }), ap);
  }
  if (o.topStyle === "jacket") {
    const shirt = (u, v) => {
      const y = -0.02 * H + v * (torsoTop * 0.97 + 0.02 * H);
      const half = 0.12 + 0.3 * Math.pow(v, 1.6);
      return onTorso((u * 2 - 1) * half, y, 25e-4 * H);
    };
    sb.add(surface(4, 6, shirt), o.top);
    for (const s of [-1, 1]) {
      const edge = [];
      for (let i = 0; i <= 6; i++) {
        const v = i / 6;
        const y = -0.02 * H + v * (torsoTop * 0.97 + 0.02 * H);
        edge.push(onTorso(s * (0.13 + 0.3 * Math.pow(v, 1.6)), y, 32e-4 * H));
      }
      sb.add(sweep(edge, (t) => [8e-3 * H * (1 + 0.8 * t), 28e-4 * H], { seg: 10, radial: 5, caps: "round" }), o.accent);
    }
  }
  sb.add(lathe([[0.034 * H, torsoTop * 0.98], [0.04 * H, torsoTop * 1.01], [0.036 * H, torsoTop * 1.06], [0.03 * H, torsoTop * 1.05]], 14, 50), o.topStyle === "jacket" ? o.top : o.topStyle === "apron" ? o.top : o.accent);
  const ar = 0.034 * H * w;
  const re = ar * 0.8;
  const short = o.topStyle === "tee" || o.topStyle === "apron";
  const sleeve = o.topStyle === "jacket" ? o.accent : o.top;
  for (const s of [1, -1]) {
    const sd = s === 1 ? "L" : "R";
    const ua = onNode(N[`upperArm${sd}`]);
    const uaR = (t) => ar * (0.98 - 0.18 * t + 0.06 * bump(t, 0.35, 0.22));
    N[`upperArm${sd}`].g.position.x *= 0.92;
    N[`upperArm${sd}`].g.position.y -= 0.01 * H;
    ua.add(sweep([[0, 0, 0], [0, -D.upperArm * 0.5, 2e-3 * H], [0, -D.upperArm, 0]], uaR, { seg: 5, radial: 9, caps: ["round", "round"] }), short ? skin : sleeve);
    if (short) ua.add(sweep([[0, 0, 0], [0, -D.upperArm * 0.5, 1e-3 * H]], (t) => uaR(t * 0.5) * 1.12 + 2e-3 * H, { seg: 3, radial: 9, caps: ["round", true] }), sleeve);
    const la = onNode(N[`lowerArm${sd}`]);
    const laR = (t) => re * (1 - 0.3 * t + 0.1 * bump(t, 0.22, 0.2));
    la.add(sweep([[0, 0, 0], [0, -D.lowerArm * 0.5, 3e-3 * H], [0, -D.lowerArm, 0]], laR, { seg: 5, radial: 9, caps: ["round", "round"] }), short ? skin : sleeve);
    if (!short) la.add(sweep([[0, -D.lowerArm * 0.8, 0], [0, -D.lowerArm * 0.97, 0]], (t) => re * (0.84 - 0.04 * t), { seg: 1, radial: 9, caps: [true, true] }), sleeve);
    const wr = la.part(`wrist${sd}`, { p: [0, -D.lowerArm, 0] });
    if (!short) wr.add(sweep([[0, 4e-3 * H, 0], [0, -0.014 * H, 0]], re * 0.66, { seg: 1, radial: 8, caps: [false, "round"] }), skin);
    hand(wr, H, s, skin, child ? 1.3 : 1.25);
  }
  const nb = onNode(N.neck);
  nb.add(sweep([[0, -0.03 * H, 0], [0, 0.05 * H, 0]], 0.03 * H * (child ? 1.1 : 1), { seg: 2, radial: 12, caps: false }), skin);
  const [rx, ry, rz] = D.head;
  const hc = D.hc;
  const headG = lathe(HEAD_PROF.map(([r, y]) => [r * rx, y * ry]), 18, 80);
  headG.scale(1, 1, rz / rx);
  nb.add(headG, skin, { p: hc });
  for (const s of [-1, 1]) {
    nb.add(ellipsoid(rx * 0.2, ry * 0.27, rx * 0.1, 6, 5), skin, { p: [hc[0] + s * rx * 0.97, hc[1] - ry * 0.05, hc[2] - rz * 0.04], r: [0, s * 0.35, 0] });
  }
  const nosePt = [hc[0], hc[1] - ry * 0.2, hc[2] + rz * Math.sqrt(Math.max(0, 1 - 0.04))];
  nb.add(ellipsoid(rx * 0.12, ry * 0.1, rx * 0.11, 6, 5), skin, { p: nosePt });
  hairDo(nb, o.hairStyle, o.hair, hc, D.head, o.seed);
}
const HALF = Math.PI / 2;
const CPOSES = {
  idle: { r: { upperArmL: [0.03, 0, 0.1], upperArmR: [0.03, 0, -0.1], lowerArmL: [-0.22, 0, 0], lowerArmR: [-0.22, 0, 0], wristL: [0, 0.25, 0], wristR: [0, -0.25, 0] } },
  holdOut: {
    r: { upperArmL: [-0.32, 0, 0.12], upperArmR: [-0.32, 0, -0.12], lowerArmL: [-1.42, 0, -0.1], lowerArmR: [-1.42, 0, 0.1], wristL: [0.25, HALF, 0], wristR: [0.25, -HALF, 0], spine: [0.04, 0, 0], neck: [0.1, 0, 0] }
  },
  wave: {
    r: { upperArmL: [0.03, 0, 0.12], lowerArmL: [-0.2, 0, 0], wristL: [0, 0.25, 0], upperArmR: [-0.12, 0, -1.78], lowerArmR: [0, 0, -1.12], wristR: [0, -HALF, 0], neck: [0, 0, 0.08] }
  },
  sit: {
    r: {
      upperLegL: [-1.5, 0, 0.05],
      upperLegR: [-1.5, 0, -0.05],
      lowerLegL: [1.45, 0, 0],
      lowerLegR: [1.45, 0, 0],
      upperArmL: [-0.15, 0, -0.15],
      upperArmR: [-0.15, 0, 0.15],
      lowerArmL: [-0.9, 0, -0.1],
      lowerArmR: [-0.9, 0, 0.1],
      wristL: [0, -HALF, 0],
      wristR: [0, HALF, 0]
    },
    drop: true,
    flap: -1.45
  },
  point: { r: { upperArmL: [0.03, 0, 0.1], lowerArmL: [-0.18, 0, 0], upperArmR: [-1.45, 0, -0.15], lowerArmR: [-0.1, 0, 0], wristR: [0, HALF, 0], neck: [0, -0.15, 0] } },
  cheer: { r: { upperArmL: [0, 0, 2.6], upperArmR: [0, 0, -2.6], lowerArmL: [0, 0, 0.3], lowerArmR: [0, 0, -0.3], wristL: [0, HALF, 0], wristR: [0, -HALF, 0], neck: [-0.1, 0, 0] } },
  handsOnHips: {
    r: {
      upperArmL: [0.32, 0, 0.8],
      upperArmR: [0.32, 0, -0.8],
      lowerArmL: [0, 0, -1.62],
      lowerArmR: [0, 0, 1.62],
      wristL: [0, 0, -0.35],
      wristR: [0, 0, 0.35],
      hips: [0, 0, 0.035],
      spine: [0, 0, -0.05],
      upperLegL: [0, 0, 0.02],
      upperLegR: [-0.12, 0, -0.08],
      lowerLegR: [0.1, 0, 0],
      neck: [-0.08, 0.2, 0.06]
    }
  }
};
const CUSTOMER_POSES = [...POSES, "handsOnHips"];
const CJOINTS = ["hips", "spine", "neck", "upperArmL", "upperArmR", "lowerArmL", "lowerArmR", "upperLegL", "upperLegR", "lowerLegL", "lowerLegR", "wristL", "wristR"];
function customerPose(root, pose) {
  const d = CPOSES[pose] ?? CPOSES.idle;
  for (const j of CJOINTS) {
    const o = root.getObjectByName(j);
    if (!o) continue;
    const r = d.r[j] ?? [0, 0, 0];
    o.rotation.set(r[0], r[1], r[2]);
  }
  const hips = root.getObjectByName("hips");
  if (hips) {
    if (hips.userData.baseY === void 0) hips.userData.baseY = hips.position.y;
    hips.position.y = hips.userData.baseY - (d.drop ? hips.userData.sitDrop ?? 0 : 0);
  }
  const flap = root.getObjectByName("apronFlap");
  if (flap) flap.rotation.x = d.flap ?? 0;
  root.userData.pose = pose;
}
const characters = {
  customer: {
    desc: "Customer NPC (adult or child): seeded look (skin, hair style, outfit: tee, long sleeves, bib apron, open jacket), continuous limbs with hands and fingers, poses (idle, holdOut with palms up, wave, sit, point, cheer, handsOnHips) and facial expressions; holds orders in handL / handR",
    category: "characters",
    tags: ["npc", "person", "guest", "shopper", "client", "human", "character", "kid"],
    variants: ["adult", "child"],
    slots: { skin: "skin.light", hair: "hair.brown", top: "fabric.primary", bottom: "fabric.denim", shoes: "rubber.black" },
    anchors: ["handL", "handR", "head", "hat", "mouth", "overhead", "bubble", "seat"],
    budget: "character",
    heroScale: 1,
    params: { hairStyle: `one of ${HAIR_STYLES.join(", ")} (default seeded)`, outfit: "tee | long | apron | jacket (default seeded)", bottomStyle: "trousers | shorts | skirt (default seeded)" },
    states: {
      pose: { desc: "body pose (handsOnHips: akimbo, impatient)", default: "idle", values: CUSTOMER_POSES, apply: (obj, v) => customerPose(obj, String(v)) },
      expression: { desc: "face", default: "neutral", values: EXPRESSIONS, apply: (obj, v) => setExpression(obj, v) }
    },
    gallery: {
      holdOut: { seed: 3, state: { pose: "holdOut", expression: "happy" } },
      wave: { seed: 8, state: { pose: "wave", expression: "delighted" } },
      sit: { seed: 5, state: { pose: "sit", expression: "thinking" } },
      impatient: { seed: 11, state: { pose: "handsOnHips", expression: "impatient" } },
      child: { variant: "child", seed: 4, state: { pose: "cheer", expression: "surprised" } }
    },
    build(c) {
      const r = c.rnd;
      const pick = (list) => list[Math.floor(r() * list.length) % list.length];
      const look = (slot, list) => c.overridden(slot) ? c.slot(slot) : pick(list);
      const skin = look("skin", SKINS);
      const hair = look("hair", HAIRS);
      const top = look("top", TOPS);
      const bottom = look("bottom", BOTTOMS);
      const shoes = look("shoes", SHOES);
      const child = c.variant === "child";
      const styles = HAIR_STYLES.filter((s) => s !== "bald" || !child);
      const hairStyle = c.param("hairStyle", pick(styles));
      const outfit = c.param("outfit", pick(["tee", "tee", "long", "jacket", "apron"]));
      const bottomStyle = c.param("bottomStyle", pick(["trousers", "trousers", "shorts", "skirt"]));
      const accent = outfit === "apron" ? M("fabric.light") : outfit === "jacket" ? M(pick(TOPS), "cloth") : M("paint.white");
      const build = r();
      const H = child ? 1.15 : 1.7;
      const mats = { skin: M(skin), hair: M(hair), top: M(top, "cloth"), bottom: M(bottom, "cloth"), shoes: M(shoes, "satin") };
      body(c.b, { child, ...mats, hairStyle, topStyle: outfit, bottomStyle, accent, build, seed: c.seed });
      dress(c.b, { child, H, build, ...mats, hairStyle, topStyle: outfit, bottomStyle, accent, seed: c.seed });
    }
  },
  ghost: {
    desc: "Sheet ghost, 1.05 m: domed head flowing into a wavy six-lobed rolled hem, stubby arms that are part of the sheet, big eyes; friendly, spooky (hollow eyes, gaping mouth) or scared face; faint variant is see-through",
    category: "characters",
    tags: ["ghost", "spooky", "haunted", "halloween", "spirit", "boo"],
    variants: ["friendly", "spooky", "faint"],
    slots: { sheet: "ghost", face: "ink" },
    anchors: ["head", "mouth"],
    heroScale: 1,
    states: {
      expression: {
        desc: "face",
        default: "friendly",
        values: ["friendly", "spooky", "scared"],
        apply: (obj, v) => obj.traverse((o) => o.name.startsWith("face:") && (o.visible = o.name === `face:${v}`))
      }
    },
    gallery: { spooky: { variant: "spooky", state: { expression: "spooky" } }, faint: { variant: "faint", state: { expression: "scared" } } },
    build(c) {
      const b = c.b;
      const H = 1.05;
      const Rd = 0.27;
      const Rh = 0.4;
      const lobes = 6;
      const vd = 0.3;
      const ZS = 0.78;
      const faint = c.variant === "faint";
      let sheet = doubleSided(c.slot("sheet"));
      let ink = c.m("face");
      let mouthLook = M("mouth.dark");
      if (faint) {
        const fade = (key, base, o) => {
          const k = `${key}:${getTheme()}`;
          let m = FAINT.get(k);
          if (!m) {
            m = Object.assign(base.clone(), { transparent: true, opacity: o, depthWrite: true });
            FAINT.set(k, m);
          }
          return m;
        };
        sheet = fade("sheet", mat("ghost"), 0.45);
        ink = fade("ink", M(c.slot("face")), 0.55);
        mouthLook = fade("mouth", M("mouth.dark"), 0.55);
      }
      const hemY = (a) => 0.13 * (0.5 - 0.5 * Math.cos(a * lobes));
      const armBulge = (a, y) => {
        let k = 0;
        for (const s of [1, -1]) {
          const ac = s > 0 ? 0.32 : Math.PI - 0.32;
          let da = Math.abs(a - ac);
          da = Math.min(da, Math.PI * 2 - da);
          k += Math.exp(-((da / 0.34) ** 2) - ((y - H * 0.5) / 0.085) ** 2) * (1 + 0.6 * Math.max(0, (H * 0.5 - y) / 0.085));
        }
        return 0.125 * k;
      };
      const P = (u, v) => {
        const a = u * Math.PI * 2;
        let r;
        let y;
        if (v <= vd) {
          const ph = v / vd * (Math.PI / 2);
          r = Rd * Math.sin(ph);
          y = H - Rd * (1 - Math.cos(ph));
        } else {
          const t = (v - vd) / (1 - vd);
          r = (Rd + (Rh - Rd) * Math.pow(t, 1.5)) * (1 + 0.08 * Math.cos(a * lobes) * t * t);
          y = H - Rd - t * (H - Rd - hemY(a));
        }
        const sway = 0.03 * Math.sin(a * 2 + v * 3) * v;
        const rr = r + sway + armBulge(a, y);
        return [Math.cos(a) * rr, y, Math.sin(a) * rr * ZS];
      };
      const g = surface(60, 26, P, { closedU: true });
      tint(g, (_x, y) => 0.86 + 0.14 * Math.min(1, y / H));
      b.add(g, sheet);
      const hem = [];
      for (let i = 0; i < 60; i++) {
        const p = P(i / 60, 1);
        hem.push([p[0] * 0.985, p[1] + 8e-3, p[2] * 0.985]);
      }
      b.add(tint(sweep(hem, 0.011, { seg: 120, radial: 5, closed: true }), () => 0.86), sheet);
      const hc = [0, H - Rd, 0];
      const place = (x, y, lift) => {
        let zz;
        let n;
        if (y >= 0) {
          zz = Math.sqrt(Math.max(0, Rd * Rd - x * x - y * y));
          n = [x / Rd, y / Rd, zz / Rd];
        } else {
          const t = Math.min(1, -y / (H - Rd));
          const r = Rd + (Rh - Rd) * Math.pow(t, 1.5);
          zz = Math.sqrt(Math.max(0, r * r - x * x));
          const slope = (Rh - Rd) * 1.5 * Math.sqrt(t) / (H - Rd);
          const l = Math.hypot(x / r, slope, zz / r);
          n = [x / r / l, -slope / l, zz / r / l];
        }
        const ns = [n[0], n[1], n[2] / ZS];
        const nl = Math.hypot(ns[0], ns[1], ns[2]);
        const nn = [ns[0] / nl, ns[1] / nl, ns[2] / nl];
        return { p: [hc[0] + x + nn[0] * lift, hc[1] + y + nn[1] * lift, hc[2] + zz * ZS + nn[2] * lift], r: aim(nn) };
      };
      const faceOf = (name, f, visible) => {
        const fb = b.part(`face:${name}`);
        f(fb);
        fb.p.g.visible = visible;
      };
      const eyes = (fb, sy, tilt, glint = true) => {
        for (const s of [-1, 1]) {
          const q = place(s * 0.09, 0.035, 4e-3);
          const e = ellipsoid(0.042, 0.062 * sy, 0.014, 14, 10);
          e.rotateZ(s * tilt);
          fb.add(e, ink, q);
          if (glint) fb.add(sphere(0.013, 8, 6), faint ? ink : "eye.white", place(s * 0.09 + 0.015, 0.035 + 0.026 * sy, 0.018));
        }
      };
      const curv = Rd / ZS;
      const mouthShape = (fb, shape, y) => {
        const q = place(0, y, 2e-3);
        fb.add(extrude(shape, 6e-3, { bevel: 2e-3, warp: (v) => v.z -= (v.x * v.x + v.y * v.y) / (2 * curv) }), mouthLook, q);
      };
      const initial = c.variant === "spooky" ? "spooky" : c.variant === "faint" ? "scared" : "friendly";
      faceOf(
        "friendly",
        (fb) => {
          eyes(fb, 1, 0);
          const pts = [];
          for (let i = 0; i <= 10; i++) {
            const t = i / 10 - 0.5;
            pts.push(place(t * 0.15, -0.075 - 0.04 * (1 - 4 * t * t), 4e-3).p);
          }
          fb.add(sweep(pts, 0.011, { seg: 12, radial: 6, caps: "round" }), mouthLook);
          for (const s of [-1, 1]) fb.add(ellipsoid(0.03, 0.016, 4e-3, 10, 6), "blush", place(s * 0.15, -0.045, 2e-3));
        },
        initial === "friendly"
      );
      faceOf(
        "spooky",
        (fb) => {
          for (const s of [-1, 1]) {
            const q2 = place(s * 0.095, 0.03, 3e-3);
            const e = ellipsoid(0.048, 0.07, 0.012, 14, 10);
            e.rotateZ(s * 0.5);
            fb.add(e, ink, q2);
          }
          const my = -0.115;
          const o = new Shape();
          o.absellipse(0, 0, 0.05, 0.08, 0, Math.PI * 2, false, 0);
          mouthShape(fb, o, my);
          const core = new Shape();
          core.absellipse(0, -0.01, 0.032, 0.056, 0, Math.PI * 2, false, 0);
          const q = place(0, my, 65e-4);
          fb.add(extrude(core, 2e-3, { bevel: 1e-3, warp: (v) => v.z -= (v.x * v.x + v.y * v.y) / (2 * curv) }), ink, q);
          const lip = [];
          for (let i = 0; i < 24; i++) {
            const a = i / 24 * Math.PI * 2;
            lip.push(place(Math.cos(a) * 0.057, my + Math.sin(a) * 0.088, 4e-3).p);
          }
          fb.add(sweep(lip, (t) => 9e-3 + 3e-3 * Math.sin(t * Math.PI * 2 + 1.5), { seg: 24, radial: 6, closed: true }), sheet);
        },
        initial === "spooky"
      );
      faceOf(
        "scared",
        (fb) => {
          eyes(fb, 1.35, -0.25);
          const w = new Shape();
          w.moveTo(-0.06, 0);
          for (let i = 1; i <= 6; i++) w.lineTo(-0.06 + i * 0.02, i % 2 ? 0.012 : 0);
          w.lineTo(0.06, -0.012);
          for (let i = 5; i >= 0; i--) w.lineTo(-0.06 + i * 0.02, (i % 2 ? 0.012 : 0) - 0.012);
          w.closePath();
          mouthShape(fb, w, -0.09);
        },
        initial === "scared"
      );
      b.mark("head", hc);
      b.mark("mouth", place(0, -0.09, 0.01).p);
    }
  }
};
const FAINT = /* @__PURE__ */ new Map();
export {
  characters
};
