/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { AdditiveBlending, Box3, BoxGeometry, DoubleSide, Euler, Matrix4, MeshBasicMaterial, MeshDepthMaterial, Quaternion, Shape, Vector3 } from "@iwsdk/core";
import { aim, B, basis } from "../builder.js";
import { lathe, paint, rbox, rng, rod } from "../core.js";
import { blob, cyl, deform, disc, ellipsoid, extrude, faceted, sphere, surface, sweep, torus } from "../geo.js";
import { doubleSided, M, tint } from "../look.js";
import { body, EXPRESSIONS, setExpression, setPose } from "../parts/body.js";
import { blade } from "../parts/blade.js";
import { handle } from "../parts/handle.js";
import { spring } from "../parts/rope.js";
function rig(H, child, build) {
  const hs = child ? 1.2 : 1;
  const w = 0.92 + build * 0.16;
  const hipY = H * (child ? 0.45 : 0.49);
  const pelvisY = H * (child ? 0.48 : 0.52);
  const waistY = H * (child ? 0.54 : 0.585);
  const shoulderY = H * (child ? 0.73 : 0.79);
  const neckY = H * (child ? 0.755 : 0.815);
  const sx = 0.118 * H * w;
  const hx = 0.055 * H * w;
  const upperArm = 0.165 * H * (child ? 0.92 : 1);
  const lowerArm = 0.15 * H * (child ? 0.92 : 1);
  const thigh = H * (child ? 0.2 : 0.22);
  const shin = H * (child ? 0.19 : 0.215);
  const handY = shoulderY - upperArm - lowerArm - 0.038 * H;
  return {
    H,
    child,
    hc: [0, 0.09 * H * (child ? 1.12 : 1), 0],
    head: [0.075 * H * hs, 0.088 * H * hs, 0.08 * H * hs],
    tr: 0.108 * H * w,
    torsoTop: shoulderY - waistY + 0.035 * H,
    pr: 0.092 * H * w,
    upperArm,
    lowerArm,
    thigh,
    shin,
    hipY,
    pelvisY,
    hy: 0,
    sitAdj: 0,
    o: {
      hips: [0, pelvisY, 0],
      spine: [0, waistY, 0],
      neck: [0, neckY, 0],
      upperArmL: [sx, shoulderY, 0],
      upperArmR: [-sx, shoulderY, 0],
      lowerArmL: [sx, shoulderY - upperArm, 0],
      lowerArmR: [-sx, shoulderY - upperArm, 0],
      handL: [sx, handY, 0.01 * H],
      handR: [-sx, handY, 0.01 * H],
      upperLegL: [hx, hipY, 0],
      upperLegR: [-hx, hipY, 0],
      lowerLegL: [hx, hipY - thigh, 0],
      lowerLegR: [-hx, hipY - thigh, 0]
    }
  };
}
function gear(b, R, j, name) {
  return b.part(`gear:${j}:${name}`, { p: R.o[j] });
}
function mountGear(root) {
  const list = [];
  root.traverse((o) => {
    if (o.name.startsWith("gear:")) list.push(o);
  });
  for (const g of list) {
    const t = root.getObjectByName(g.name.split(":")[1]);
    if (t && g.parent !== t) {
      t.add(g);
      g.position.set(0, 0, 0);
      g.rotation.set(0, 0, 0);
    }
  }
}
const JOINTS = ["hips", "spine", "neck", "upperArmL", "upperArmR", "lowerArmL", "lowerArmR", "upperLegL", "upperLegR", "lowerLegL", "lowerLegR"];
const BODY_POSES = ["idle", "holdOut", "wave", "sit", "point", "cheer"];
function applyPose(root, name, table) {
  mountGear(root);
  const own = root.userData.poses;
  const d = own?.[name] ?? table[name];
  if (!d) {
    setPose(root, BODY_POSES.includes(name) ? name : "idle");
    root.userData.pose = name;
    return;
  }
  for (const j of JOINTS) {
    const o = root.getObjectByName(j);
    if (!o) continue;
    const r = d.r[j] ?? [0, 0, 0];
    o.rotation.set(r[0], r[1], r[2]);
  }
  const hips = root.getObjectByName("hips");
  if (hips) {
    if (hips.userData.baseY === void 0) hips.userData.baseY = hips.position.y;
    const drop = d.drop === "sit" ? hips.userData.sitDrop ?? 0 : d.drop ?? 0;
    hips.position.y = hips.userData.baseY - drop;
  }
  root.userData.pose = name;
}
function alongY(dir, hint = [1, 0, 0]) {
  const y = new Vector3(...dir).normalize();
  let x = new Vector3(...hint);
  x.sub(y.clone().multiplyScalar(x.dot(y)));
  if (x.lengthSq() < 1e-6) x = new Vector3(0, 0, 1).sub(y.clone().multiplyScalar(y.z));
  x.normalize();
  const z = new Vector3().crossVectors(x, y);
  return basis([x.x, x.y, x.z], [y.x, y.y, y.z], [z.x, z.y, z.z]);
}
function localDir(rots, world) {
  const m = new Matrix4();
  for (const r of rots) if (r) m.multiply(new Matrix4().makeRotationFromEuler(new Euler(r[0], r[1], r[2])));
  const v = new Vector3(...world).applyMatrix4(m.invert()).normalize();
  return [v.x, v.y, v.z];
}
function fistWorld(R, p, side, local = [0, 0, 0]) {
  const rot = (r) => new Matrix4().makeRotationFromEuler(new Euler(...r ?? [0, 0, 0]));
  const tr = (x, y, z) => new Matrix4().makeTranslation(x, y, z);
  const drop = typeof p.drop === "number" ? p.drop : p.drop === "sit" ? R.hipY - (R.shin + 0.07 * R.thigh) + R.sitAdj : 0;
  const ua = R.o[side === "L" ? "upperArmL" : "upperArmR"];
  const H = R.H;
  const m = tr(0, R.pelvisY + R.hy - drop, 0).multiply(rot(p.r.hips)).multiply(tr(0, R.o.spine[1] - R.pelvisY, 0)).multiply(rot(p.r.spine)).multiply(tr(ua[0], ua[1] - R.o.spine[1], 0)).multiply(rot(p.r[`upperArm${side}`])).multiply(tr(0, -R.upperArm, 0)).multiply(rot(p.r[`lowerArm${side}`])).multiply(tr(0, -R.lowerArm - 0.038 * H + 4e-3 * H, 0.01 * H - 7e-3 * H));
  return new Vector3(...local).applyMatrix4(m);
}
function fistWorldFrame(b, R, p, side, name) {
  const dir = (w) => armDir(p, side, w);
  return gear(b, R, side === "L" ? "handL" : "handR", name).at({ p: [0, 4e-3 * R.H, -7e-3 * R.H], r: basis(dir([1, 0, 0]), dir([0, 1, 0]), dir([0, 0, 1])) });
}
function fist(b, R, side, name, dir, hint) {
  return gear(b, R, side === "L" ? "handL" : "handR", name).at({ p: [0, 4e-3 * R.H, -7e-3 * R.H], r: alongY(dir, hint) });
}
function armDir(p, side, world) {
  return localDir([p.r.hips, p.r.spine, p.r[`upperArm${side}`], p.r[`lowerArm${side}`]], world);
}
function armIK(parents, up, fore) {
  const qp = new Quaternion();
  for (const r of parents) if (r) qp.multiply(new Quaternion().setFromEuler(new Euler(r[0], r[1], r[2])));
  const down = new Vector3(0, -1, 0);
  const lu = new Vector3(...up).normalize().applyQuaternion(qp.clone().invert());
  const qu = new Quaternion().setFromUnitVectors(down, lu);
  const lf = new Vector3(...fore).normalize().applyQuaternion(qp.clone().multiply(qu).invert());
  const ql = new Quaternion().setFromUnitVectors(down, lf);
  const e1 = new Euler().setFromQuaternion(qu);
  const e2 = new Euler().setFromQuaternion(ql);
  return [
    [e1.x, e1.y, e1.z],
    [e2.x, e2.y, e2.z]
  ];
}
function shoulderWorld(R, p, side) {
  const rot = (r) => new Matrix4().makeRotationFromEuler(new Euler(...r ?? [0, 0, 0]));
  const tr = (x, y, z) => new Matrix4().makeTranslation(x, y, z);
  const drop = typeof p.drop === "number" ? p.drop : p.drop === "sit" ? R.hipY - (R.shin + 0.07 * R.thigh) + R.sitAdj : 0;
  const ua = R.o[side === "L" ? "upperArmL" : "upperArmR"];
  const m = tr(0, R.pelvisY + R.hy - drop, 0).multiply(rot(p.r.hips)).multiply(tr(0, R.o.spine[1] - R.pelvisY, 0)).multiply(rot(p.r.spine)).multiply(tr(ua[0], ua[1] - R.o.spine[1], 0));
  return new Vector3().applyMatrix4(m);
}
function reach(R, p, side, target, pole) {
  const s = shoulderWorld(R, p, side);
  const t = new Vector3(...target);
  const L1 = R.upperArm;
  const L2 = R.lowerArm + 0.034 * R.H;
  const d = t.clone().sub(s);
  const len = Math.max(Math.abs(L1 - L2) + 0.01, Math.min(L1 + L2 - 2e-3, d.length()));
  const dir = d.normalize();
  const cosA = Math.max(-1, Math.min(1, (L1 * L1 + len * len - L2 * L2) / (2 * L1 * len)));
  const pv = new Vector3(...pole);
  pv.sub(dir.clone().multiplyScalar(pv.dot(dir))).normalize();
  const e = s.clone().add(dir.clone().multiplyScalar(cosA * L1)).add(pv.multiplyScalar(Math.sqrt(1 - cosA * cosA) * L1));
  const hand = s.clone().add(dir.clone().multiplyScalar(len));
  const up = e.clone().sub(s);
  const fore = hand.sub(e);
  const [u, l] = armIK([p.r.hips, p.r.spine], [up.x, up.y, up.z], [fore.x, fore.y, fore.z]);
  return { ...p, r: { ...p.r, [`upperArm${side}`]: u, [`lowerArm${side}`]: l } };
}
const pickOf = (r) => (list) => list[Math.floor(r() * list.length) % list.length];
const SKINS = ["skin.pale", "skin.light", "skin.tan", "skin.mid", "skin.brown", "skin.deep"];
const HAIRS = ["hair.black", "hair.brown", "hair.auburn", "hair.blond", "hair.black", "hair.brown"];
const BRIGHT = ["#e2523f", "#2f9e96", "#f5c84a", "#3f7fd6", "#8d60d2", "#f28db1", "#6aac46", "#f2913a"];
const PANTS = ["#46618c", "#3a3c44", "#26272c", "#2d3f68", "#6b7a45", "#b9a27e", "#5a3825"];
const nodeOf = (b) => b.p;
function findNode(n, name) {
  if (n.g.name === name) return n;
  for (const k of n.kids) {
    const f = findNode(k, name);
    if (f) return f;
  }
  return void 0;
}
function stripItems(n, pred) {
  if (n) n.items = n.items.filter((it, i) => !pred(it, i));
}
const HEAD_PROF = [
  [0, -1],
  [0.45, -0.94],
  [0.82, -0.62],
  [0.98, -0.15],
  [1, 0.2],
  [0.86, 0.68],
  [0.5, 0.94],
  [0, 1]
];
function headR(y) {
  if (y >= 1) return 0;
  for (let i = 1; i < HEAD_PROF.length; i++) {
    const [r1, y1] = HEAD_PROF[i];
    const [r0, y0] = HEAD_PROF[i - 1];
    if (y <= y1) return r0 + (r1 - r0) * (y - y0) / (y1 - y0);
  }
  return 0;
}
function lowHair(b, style, look, hc, head, seed) {
  if (style === "bald") return;
  const [rx, ry, rz] = head;
  const m = doubleSided(look);
  const cover = {
    short: [0.3, 0.44, 0.6, 1.07, 0.02],
    crop: [0.27, 0.42, 0.55, 1.03, 0.01],
    bob: [0.24, 0.7, 0.74, 1.13, 0.02],
    bun: [0.3, 0.45, 0.58, 1.06, 0.015],
    ponytail: [0.29, 0.47, 0.6, 1.06, 0.015],
    curly: [0.34, 0.5, 0.64, 1.14, 0.035],
    long: [0.26, 0.72, 0.8, 1.12, 0.02]
  };
  const [front, sideC, back, vol, bumps] = cover[style];
  const lock = (th) => 1 - Math.abs(Math.sin(th * 6 + seed * 0.37)) ** 0.6;
  const phiMax = (th) => {
    const fz = Math.sin(th);
    const base = fz >= 0 ? front + (sideC - front) * (1 - fz) : sideC + (back - sideC) * -fz;
    return (base + (style === "curly" ? 0.03 : 0.07) * lock(th)) * Math.PI;
  };
  const hp = (u, v) => {
    const th = u * Math.PI * 2;
    const ph = v * phiMax(th);
    const n = 1 + bumps * 0.6 * Math.sin(th * 6 + seed) * Math.sin(ph * 4) + 0.022 * Math.cos(th * 6 + seed) * v * v;
    const flare = style === "bob" || style === "long" ? 1 + 0.08 * Math.pow(v, 3) : 1;
    const y = Math.cos(ph) * ry * vol * n;
    const hr = Math.max(Math.sin(ph) * vol * n * flare, headR(y / ry + 0.03) * 1.04 + 0.045);
    return [Math.cos(th) * hr * rx + hc[0], y + hc[1] + ry * 0.03, Math.sin(th) * hr * rz + hc[2] - rz * 0.03];
  };
  const g = surface(24, 6, hp, { closedU: true });
  tint(g, (x, y, z) => {
    const th = Math.atan2(z - hc[2], x - hc[0]);
    return (0.8 + 0.2 * Math.min(1, Math.max(0, (y - hc[1]) / ry))) * (0.92 + 0.08 * Math.cos(th * 6 + seed));
  });
  b.add(g, m);
  const rim = [];
  for (let i = 0; i < 24; i++) rim.push(hp(i / 24, 1));
  b.add(sweep(rim, ry * 0.045, { seg: 24, radial: 4, closed: true }), look);
  if (style === "bun") b.add(blob(rx * 0.42, { seed, amp: 0.08, detail: 1, smoothDeg: 70 }), look, { p: [hc[0], hc[1] + ry * 0.92, hc[2] - rz * 0.45] });
  if (style === "ponytail")
    b.add(
      sweep([[hc[0], hc[1] + ry * 0.35, hc[2] - rz * 1], [hc[0], hc[1] - ry * 0.1, hc[2] - rz * 1.25], [hc[0], hc[1] - ry * 0.75, hc[2] - rz * 1.15]], (t) => rx * (0.24 - 0.12 * t + 0.05 * Math.sin(Math.PI * t)), { seg: 6, radial: 6, caps: "round" }),
      look
    );
  if (style === "long")
    b.add(
      surface(8, 4, (u, v) => {
        const a = Math.PI * (1.15 + u * 0.7);
        return [hc[0] + Math.cos(a) * rx * 1.08, hc[1] - ry * 0.4 - v * ry * 1.25, hc[2] + Math.sin(a) * rz * 0.95 - v * rz * 0.12];
      }),
      m
    );
  if (style === "curly") {
    const rnd = rng(seed);
    const n = 17;
    for (let i = 0; i < n; i++) {
      const th = i * 2.39996 + seed;
      const t = (i + 0.5) / n;
      const ph = Math.acos(1 - t * 1.25) * 0.98;
      if (ph > phiMax(th) * 0.92) continue;
      const k = 1.06 + rnd() * 0.05;
      const r = rx * (0.26 + rnd() * 0.06);
      b.add(sphere(r * 1.08, 6, 4), look, { p: [hc[0] + Math.cos(th) * Math.sin(ph) * rx * k, hc[1] + ry * 0.03 + Math.cos(ph) * ry * vol * 0.98, hc[2] - rz * 0.03 + Math.sin(th) * Math.sin(ph) * rz * k] });
    }
  }
}
const OPEN_EYES = { neutral: {}, happy: {}, angry: {}, sad: { look: [0, -0.15] }, surprised: { wide: true }, thinking: { look: [0.25, 0.3] } };
function headPlace(R) {
  const [rx, ry, rz] = R.head;
  const hc = R.hc;
  return (x, y, lift) => {
    const k = 1 - (x / rx) ** 2 - (y / ry) ** 2;
    const p = [hc[0] + x, hc[1] + y, hc[2] + rz * Math.sqrt(Math.max(0, k))];
    const n = [(p[0] - hc[0]) / (rx * rx), (p[1] - hc[1]) / (ry * ry), (p[2] - hc[2]) / (rz * rz)];
    const l = Math.hypot(n[0], n[1], n[2]);
    return { p: [p[0] + n[0] / l * lift, p[1] + n[1] / l * lift, p[2] + n[2] / l * lift], r: aim([n[0] / l, n[1] / l, n[2] / l]) };
  };
}
function eyeballs(b, R, e, white, pupil) {
  const d = OPEN_EYES[e];
  if (!d) return;
  const H = R.H;
  const [rx, ry] = R.head;
  const place = headPlace(R);
  const es = R.child ? 1.12 : 0.96;
  const sx = (d.wide ? 1.05 : 1) * es;
  const sy = (d.wide ? 1.14 : 1) * es;
  const ew = 0.0135 * H * sx;
  const eh = 0.0185 * H * sy;
  const ed = 62e-4 * H * es;
  for (const s of [-1, 1]) {
    const ex = s * rx * 0.38;
    const ey = -ry * 0.02;
    b.add(ellipsoid(ew, eh, ed, 10, 6), white, place(ex, ey, 15e-4));
    const lx = (d.look?.[0] ?? 0) * ew * 0.6;
    const ly = (d.look?.[1] ?? 0) * eh * 0.6;
    const pk = d.wide ? 0.72 : 1;
    b.add(ellipsoid(78e-4 * H * pk * es, 0.0108 * H * pk * es, 22e-4 * H, 8, 4), pupil, place(ex + lx, ey + ly - eh * 0.06, 15e-4 + ed * 0.82));
    b.add(sphere(24e-4 * H * es, 5, 3), white, place(ex + lx + 35e-4 * H * es, ey + ly + 4e-3 * H * es, 15e-4 + ed * 0.98 + 12e-4 * H));
  }
}
function npc(c, o) {
  const pick = pickOf(c.rnd);
  const skin = o.skin ?? (c.overridden("skin") ? c.slot("skin") : pick(SKINS));
  const hair = o.hair ?? (c.overridden("hair") ? c.slot("hair") : pick(HAIRS));
  const build = o.build ?? 0.3 + c.rnd() * 0.5;
  const child = !!o.child;
  const H = o.height ?? (child ? 1.1 : 1.8);
  const hairMat = M(hair);
  const shoesMat = M(o.shoes ?? "rubber.black", "satin");
  const shc = shoesMat.color;
  const soleMat = 0.2126 * shc.r + 0.7152 * shc.g + 0.0722 * shc.b < 0.12 ? M(12102548, "satin") : M("rubber.black");
  const topMat = M(o.top, "cloth");
  const bottomMat = M(o.bottom, "cloth");
  const hairStyle = o.hairStyle ?? "short";
  const exprs = o.expressions ?? ["neutral", "happy", "angry", "surprised"];
  body(c.b, {
    child,
    height: H,
    skin: M(skin),
    hair: hairMat,
    hairStyle,
    top: topMat,
    topStyle: o.topStyle ?? "tee",
    bottom: bottomMat,
    bottomStyle: o.bottomStyle ?? "trousers",
    shoes: shoesMat,
    accent: o.accent !== void 0 ? M(o.accent) : void 0,
    build,
    expressions: exprs,
    seed: c.seed
  });
  const R = rig(H, child, build);
  R.skin = skin;
  const root = nodeOf(c.b);
  const neck = findNode(root, "neck");
  const spine = findNode(root, "spine");
  const hips = findNode(root, "hips");
  const [rx, ry, rz] = R.head;
  if (neck) {
    const hairD = doubleSided(hairMat);
    stripItems(neck, (it, i) => it.m === hairMat || it.m === hairD || i === 1 || !!o.noEars && (i === 2 || i === 3));
    const nb = new B(neck);
    const headG = lathe(
      [
        [0, -ry],
        [rx * 0.45, -ry * 0.94],
        [rx * 0.82, -ry * 0.62],
        [rx * 0.98, -ry * 0.15],
        [rx, ry * 0.2],
        [rx * 0.86, ry * 0.68],
        [rx * 0.5, ry * 0.94],
        [0, ry]
      ],
      18,
      80
    );
    headG.scale(1, 1, rz / rx);
    if (o.rotAO) {
      tint(headG, (x, y, z) => {
        let f = 1;
        for (const s of [-1, 1]) {
          const d = Math.hypot((x - s * rx * 0.38) / rx, (y + ry * 0.02) / ry, Math.max(0, z) > 0 ? (z - rz * 0.9) / rz : 1);
          f = Math.min(f, 0.45 + 0.55 * Math.min(1, d / 0.42));
        }
        if (y < -ry * 0.45) f *= 0.72 + 0.28 * Math.max(0, (y + ry) / (ry * 0.55));
        const n = Math.sin(x * 61 + y * 37) * Math.sin(z * 53 - y * 29);
        return f * (n > 0.55 ? 0.78 : 1);
      });
      const nk = neck.items[0];
      if (nk) nk.geo = tint(nk.geo.clone(), (_x, y) => 0.62 + 0.25 * Math.min(1, Math.max(0, (0.05 * H - y) / (0.08 * H))));
    }
    nb.add(headG, M(skin), { p: R.hc });
    if (o.hairMode !== "none") lowHair(nb, hairStyle, hairMat, R.hc, R.head, c.seed);
    const sc = M(skin).color;
    const dark = 0.2126 * sc.r + 0.7152 * sc.g + 0.0722 * sc.b < 0.16;
    const mouthDark = M("mouth.dark");
    const lightMouth = M(14256780, "satin");
    for (const e of exprs) {
      const f = findNode(neck, `face:${e}`);
      if (!f) continue;
      if (OPEN_EYES[e]) {
        stripItems(f, (it) => it.m === M("ink") || it.m === M("eye.white"));
        eyeballs(new B(f), R, e, o.sclera ?? "eye.white", o.pupil ?? "ink");
      }
      for (const it of f.items) if (it.m === mouthDark) it.geo = it.geo.clone().translate(0, 0, 2e-3);
      if (dark) {
        for (const it of f.items) if (it.m === mouthDark) it.m = lightMouth;
      }
      if (e === "delighted") {
        stripItems(f, (it) => it.m === mouthDark || it.m === lightMouth || it.m === M("eye.white"));
        const fb = new B(f);
        const place = headPlace(R);
        const w2 = rx * 0.16;
        const hm = 0.024 * H;
        const sh = new Shape();
        sh.moveTo(-w2, 0);
        sh.quadraticCurveTo(0, 5e-3 * H, w2, 0);
        sh.quadraticCurveTo(w2 * 0.85, -hm, 0, -hm);
        sh.quadraticCurveTo(-w2 * 0.85, -hm, -w2, 0);
        const my = -ry * 0.42;
        fb.add(extrude(sh, 3e-3, { bevel: 12e-4, bevelSegs: 1, warp: (v) => v.z -= v.x * v.x / (2 * rx) + v.y * v.y / (2 * ry) }), dark ? M(4855323, "satin") : mouthDark, place(0, my, 3e-3));
        fb.add(ellipsoid(w2 * 0.5, hm * 0.22, 15e-4, 8, 4), M(12999270, "satin"), place(0, my - hm * 0.68, 55e-4));
      }
      if (f.items.some((it) => it.m === M("blush"))) {
        stripItems(f, (it) => it.m === M("blush"));
        const place = headPlace(R);
        for (const s of [-1, 1]) new B(f).add(ellipsoid(0.017 * H, 9e-3 * H, 2e-3 * H, 8, 4), "blush", place(s * rx * 0.55, -ry * 0.3, 1e-3));
      }
    }
  }
  if (spine) {
    const T = R.torsoTop;
    const tr = R.tr;
    if (o.noTorso) stripItems(spine, (it) => it.m === topMat || it.m === M(o.accent ?? o.top));
    else {
      const torso = lathe(
        [
          [0, -0.045 * H],
          [tr * 0.9, -0.05 * H],
          [tr * 0.94, -0.042 * H],
          [tr * 0.9, -0.03 * H],
          [tr * 0.89, 0],
          [tr * 0.96, T * 0.45],
          [tr * 1.02, T * 0.78],
          [tr * 0.92, T * 0.94],
          [tr * 0.55, T * 1.02],
          [0.03 * H, T * 1.04],
          [0, T * 1.04]
        ],
        14,
        60
      );
      torso.scale(1, 1, 0.68);
      tint(torso, (_x, y) => 0.9 + 0.1 * Math.min(1, Math.max(0, y / T)));
      spine.items[0] = { geo: torso, m: spine.items[0].m };
    }
  }
  const w = 0.92 + build * 0.16;
  const skinMat = M(skin);
  if (hips) {
    const pr = R.pr;
    const pelvis = lathe([[0, -0.07 * H], [pr * 0.7, -0.068 * H], [pr * 0.98, -0.035 * H], [pr, 0.01 * H], [pr * 0.93, 0.07 * H], [0, 0.075 * H]], 14, 60);
    pelvis.scale(1, 1, 0.66);
    hips.items[0] = { geo: pelvis, m: hips.items[0].m };
    const ds = doubleSided(bottomMat);
    const si = hips.items.findIndex((it) => it.m === ds);
    if (si >= 0) {
      const sk = lathe(
        [
          [pr * 0.9, -0.05 * H],
          [pr * 1.45, -0.18 * H],
          [pr * 1.5, -0.17 * H],
          [pr * 1.2, -0.06 * H],
          [pr * 0.97, 0.02 * H]
        ],
        28,
        60
      ).scale(1, 1, 0.74);
      deform(sk, (q) => {
        const a = Math.atan2(q.z, q.x);
        const t = Math.min(1, Math.max(0, (0.02 * H - q.y) / (0.2 * H)));
        const k = 1 + 0.035 * t * Math.cos(a * 14);
        q.set(q.x * k, q.y, q.z * k);
      });
      sk.computeVertexNormals();
      hips.items[si] = { geo: sk, m: bottomMat };
    }
  }
  for (const side of ["L", "R"]) {
    const s = side === "L" ? 1 : -1;
    const la = findNode(root, `lowerArm${side}`);
    const ua0 = findNode(root, `upperArm${side}`);
    const ar = 0.034 * H * w;
    const fr = 0.029 * H * w;
    if (ua0 && ua0.items.length >= 1) {
      const short = ua0.items.length >= 2;
      if (short) {
        ua0.items[0] = { geo: sweep([[0, 0.012 * H, 0], [0, -R.upperArm * 0.5, 0]], (t) => ar * (1.12 - 0.1 * t), { seg: 3, radial: 9, caps: [true, true] }), m: ua0.items[0].m };
        ua0.items[1] = { geo: sweep([[0, -R.upperArm * 0.45, 0], [0, -R.upperArm, 0]], (t) => ar * (0.86 - 0.1 * t + 0.07 * bump(t, 0.95, 0.25)), { seg: 4, radial: 9, caps: [false, "round"] }), m: ua0.items[1].m };
      } else ua0.items[0] = { geo: sweep([[0, 0.012 * H, 0], [0, -R.upperArm, 0]], (t) => ar * (1.12 - 0.24 * t + 0.08 * bump(t, 0.95, 0.18)), { seg: 5, radial: 9, caps: [true, "round"] }), m: ua0.items[0].m };
    }
    if (la && la.items.length >= 2) {
      la.items.splice(la.items.length - 2, 2);
      la.items[0] = { geo: sweep([[0, 0, 0], [0, -R.lowerArm, 0]], (t) => fr * (1.04 - 0.24 * t + 0.08 * bump(t, 0.06, 0.2)), { seg: 5, radial: 9, caps: [true, true] }), m: la.items[0].m };
      if (la.items.length >= 2) la.items[1] = { geo: sweep([[0, -R.lowerArm * 0.82, 0], [0, -R.lowerArm, 0]], fr * 0.86, { seg: 1, radial: 9, caps: [false, true] }), m: la.items[1].m };
      const hb = new B(la);
      const hk = child ? 0.7 : 0.75;
      const hy = -R.lowerArm - 0.034 * H * hk - 6e-3 * H;
      hb.add(ellipsoid(0.025 * H * hk, 0.042 * H * hk, 0.034 * H * hk, 8, 6), skinMat, { p: [0, hy, 3e-3 * H] });
      hb.add(ellipsoid(0.011 * H * hk, 0.024 * H * hk, 0.012 * H * hk, 6, 4), skinMat, { p: [-s * 0.016 * H * hk, hy + 0.014 * H * hk, 0.03 * H * hk], r: [0.6, 0, s * 0.55] });
    }
    if (o.bareArm === side) {
      const ua = findNode(root, `upperArm${side}`);
      if (ua) for (const it of ua.items) it.m = skinMat;
      if (la) for (const it of la.items) it.m = skinMat;
    }
    const up = findNode(root, `upperLeg${side}`);
    if (up && o.noThighs) up.items = [];
    if (up && up.items.length === 1 && (o.bottomStyle ?? "trousers") !== "shorts") {
      const tr = 0.05 * H * w;
      up.items[0] = { geo: sweep([[0, 0.02 * H, 0], [0, -R.thigh * 0.5, 4e-3 * H], [0, -R.thigh, 0]], (t) => tr * (1 - 0.24 * t + 0.07 * bump(t, 0.96, 0.15)), { seg: 6, radial: 8, caps: [true, "round"] }), m: up.items[0].m };
    }
    const low = findNode(root, `lowerLeg${side}`);
    if (!low) continue;
    const sr = 0.039 * H * w;
    low.items[0] = { geo: sweep([[0, 0.01 * H, 0], [0, -R.shin * 0.45, -6e-3 * H], [0, -R.shin + 0.035 * H, 0]], (t) => sr * (1.02 - 0.3 * t + 0.1 * bump(t, 0.04, 0.14) + 0.07 * bump(t, 0.35, 0.2)), { seg: 6, radial: 8, caps: ["round", true] }), m: low.items[0].m };
    stripItems(low, (it, i) => i > 0 || !!o.noShins && i === 0);
    if (o.noShoes) continue;
    const lb = new B(low);
    const fy = -R.shin + 2e-3;
    const shoe = sphere(1, 10, 6);
    deform(shoe, (v) => {
      let y = v.y;
      y = y < 0 ? y * 0.25 : y * (1 - 0.45 * Math.max(0, v.z));
      v.set(v.x * 0.034 * H * (1 - 0.12 * Math.max(0, -v.z)), y * 0.034 * H, v.z * 0.078 * H);
    });
    lb.add(shoe, shoesMat, { p: [0, fy + 0.012 * H, 0.032 * H] });
    const sole = sphere(1, 10, 3);
    deform(sole, (v) => v.set(v.x * 0.037 * H, Math.max(-0.45, Math.min(0.45, v.y)) * 0.016 * H, v.z * 0.083 * H));
    lb.add(sole, soleMat, { p: [0, fy + 72e-4 * H, 0.032 * H] });
  }
  if (child && hips && spine && neck) {
    const legK = 0.9;
    const dl = (1 - legK) * (R.thigh + R.shin);
    hips.g.position.y -= dl;
    hips.g.userData.sitDrop = (hips.g.userData.sitDrop ?? 0) - 0.093 * R.thigh;
    for (const side of ["L", "R"]) {
      const up = findNode(hips, `upperLeg${side}`);
      const low = findNode(hips, `lowerLeg${side}`);
      if (up) for (const it of up.items) it.geo.scale(1, legK, 1);
      if (low) {
        low.g.position.y *= legK;
        for (const it of low.items) it.geo.scale(1, legK, 1);
      }
    }
    for (const it of spine.items) it.geo.scale(1.1, 1, 1.08);
    for (const side of ["L", "R"]) {
      const ua = findNode(spine, `upperArm${side}`);
      if (ua) ua.g.position.x *= 1.1;
    }
    neck.g.scale.setScalar(1.22);
    R.tr *= 1.08;
    R.hy = -dl;
    R.sitAdj = -0.093 * R.thigh;
    for (const j of ["upperArmL", "upperArmR", "lowerArmL", "lowerArmR", "handL", "handR"]) R.o[j] = [R.o[j][0] * 1.1, R.o[j][1], R.o[j][2]];
  }
  return R;
}
function bump(t, c, w) {
  return Math.exp(-(((t - c) / w) ** 2));
}
function exprState(def = "neutral") {
  return { desc: "face", default: def, values: EXPRESSIONS, apply: (obj, v) => setExpression(obj, v) };
}
function poseState(values, table, def = values[0]) {
  return { desc: "body pose (outfit and props follow)", default: def, values, apply: (obj, v) => applyPose(obj, String(v), table) };
}
function crown(R, k, phi1, n = 16, open = 0) {
  const [rx, ry, rz] = R.head;
  const pts = [];
  for (let i = 0; i <= 7; i++) {
    const ph = phi1 * i / 7;
    const yr = 0.03 + k * Math.cos(ph);
    pts.push([rx * Math.max(k * Math.sin(ph), i === 0 ? 0 : headR(yr) * 1.04 + 0.12), R.hc[1] + ry * yr]);
  }
  pts.push([rx * k * Math.sin(phi1) * 0.95, R.hc[1] + ry * 0.03 + ry * k * Math.cos(phi1) - 4e-3]);
  return lathe(pts.reverse(), n, 50, open, Math.PI * 2 - 2 * open).scale(1, 1, rz / rx);
}
function capPeak(b, R, look, peak, back = false) {
  const [rx, ry, rz] = R.head;
  b.add(crown(R, 1.2, 1.36, 14), look);
  b.add(sphere(rx * 0.1, 6, 4), peak, { p: [0, R.hc[1] + ry * 1.17, 0] });
  const s = back ? -1 : 1;
  b.add(ellipsoid(rx * 0.82, 0.012, rz * 0.68, 12, 4), peak, { p: [0, R.hc[1] + ry * 0.27, s * rz * 1.02], r: [s * 0.12, 0, 0] });
}
function beanie(b, R, look, pom) {
  const [rx, ry, rz] = R.head;
  b.add(crown(R, 1.15, 1.45), look);
  b.add(lathe([[rx * 1.13, R.hc[1] + ry * 0.08], [rx * 1.2, R.hc[1] + ry * 0.13], [rx * 1.2, R.hc[1] + ry * 0.36], [rx * 1.08, R.hc[1] + ry * 0.45]], 20, 50).scale(1, 1, rz / rx), look);
  b.add(blob(rx * 0.3, { seed: 3, amp: 0.15, detail: 1 }), pom, { p: [0, R.hc[1] + ry * 1.22, 0] });
}
function coneHat(b, R, look, trim, o) {
  const [rx, ry] = R.head;
  const y0 = R.hc[1] + ry * (o.base ?? 0.42);
  const k = o.k ?? 1.16;
  if (o.brim > 0) b.add(lathe([[rx * 0.9, y0 - 6e-3], [rx * o.brim, y0 - 0.012], [rx * o.brim, y0 + 2e-3], [rx * 0.9, y0 + 0.01]], 22, 40), trim);
  const pts = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    pts.push([0, y0 + o.h * t, -o.bend * t * t]);
  }
  b.add(sweep(pts, (t) => rx * k * (1 - t) + 6e-3, { seg: 8, radial: 14, caps: [true, "round"] }), look);
  if (o.tip) b.add(blob(rx * 0.22, { seed: 5, amp: 0.15, detail: 1 }), o.tip, { p: [0, y0 + o.h, -o.bend] });
}
function toque(b, R, look, tall = 1) {
  const [rx, ry, rz] = R.head;
  const y0 = R.hc[1] + ry * 0.25;
  b.add(lathe([[rx * 1.12, y0], [rx * 1.14, y0 + ry * 0.5], [rx * 1.08, y0 + ry * 0.55], [0, y0 + ry * 0.55]], 18, 50).scale(1, 1, rz / rx), look);
  const yb = y0 + ry * 0.5;
  const h = ry * 0.85 * tall;
  b.add(lathe([[rx * 1.06, yb], [rx * 1.18, yb + h * 0.3], [rx * 1.34, yb + h * 0.7], [rx * 1.3, yb + h * 0.92], [rx * 0.9, yb + h * 1.04], [0, yb + h * 1.06]], 18, 50).scale(1, 1, rz / rx), look);
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + Math.PI / 4;
    b.add(sphere(rx * 0.5, 8, 5), look, { p: [Math.cos(a) * rx * 0.62, yb + h * 0.98, Math.sin(a) * rz * 0.62] });
  }
  b.add(sphere(rx * 0.55, 8, 5), look, { p: [0, yb + h * 1.08, 0] });
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    b.add(rod([Math.cos(a) * rx * 1.12, yb + h * 0.12, Math.sin(a) * rz * 1.12], [Math.cos(a) * rx * 1.36, yb + h * 0.68, Math.sin(a) * rz * 1.36], 4e-3, 4e-3, 4), M(14276300, "cloth"));
  }
}
function fringe(b, R, look, side = 1) {
  const [rx, ry, rz] = R.head;
  const pts = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const x = (t * 2 - 1) * rx * 0.86 * side;
    const yf = 0.66 - 0.2 * t + 0.08 * Math.sin(Math.PI * t);
    const hr = headR(yf + 0.03) * 1.04;
    const zz = Math.sqrt(Math.max(0, hr * hr - (x / rx) ** 2)) * rz;
    pts.push([R.hc[0] + x, R.hc[1] + ry * yf, R.hc[2] + zz + 4e-3]);
  }
  b.add(sweep(pts, (t) => [ry * (0.13 + 0.07 * Math.sin(Math.PI * t)), 0.012], { seg: 12, radial: 6, caps: "round" }), look);
}
function hardHat(b, R, look, brimAll = false) {
  const [rx, ry, rz] = R.head;
  b.add(crown(R, 1.17, 1.3), look);
  b.add(rbox(0.024, ry * 0.5, rz * 1.6, 0.01), look, { p: [0, R.hc[1] + ry * 1, 0] });
  const by = R.hc[1] + ry * 0.36;
  if (brimAll) b.add(lathe([[rx * 1.05, by], [rx * 1.45, by - 0.014], [rx * 1.45, by - 6e-3], [rx * 1.05, by + 0.012]], 24, 40).scale(1, 1, rz / rx), look);
  else b.add(ellipsoid(rx * 0.75, 8e-3, rz * 0.5, 14, 6), look, { p: [0, by, rz * 1.1], r: [0.1, 0, 0] });
}
function glasses(b, R, frame, lens) {
  const [rx, ry, rz] = R.head;
  const y = R.hc[1] - ry * 0.02;
  const z = rz * 0.97 + 0.014;
  for (const s of [-1, 1]) {
    const x = s * rx * 0.38;
    const zz = z - Math.abs(x) * 0.18;
    b.add(torus(rx * 0.21, 35e-4, 6, 18), frame, { p: [x, y, zz] });
    if (lens) b.add(disc(rx * 0.2, 16), lens, { p: [x, y, zz], r: [Math.PI / 2, 0, 0] });
    b.add(rod([s * rx * 0.59, y, zz - 0.01], [s * rx * 1, y + 4e-3, R.hc[2] - rz * 0.15], 3e-3, 3e-3, 5), frame);
  }
  b.add(rod([-rx * 0.17, y + 4e-3, z], [rx * 0.17, y + 4e-3, z], 3e-3, 3e-3, 5), frame);
}
function scarf(b, R, look, stripe) {
  const T = R.torsoTop;
  const H = R.H;
  const y = T * (R.child ? 0.95 : 1);
  const r = (R.child ? 0.066 : 0.05) * H;
  b.add(sweep([[r, y, 0], [0, y + 6e-3, r * 1.12], [-r, y, 0], [0, y - 6e-3, -r * 0.95]], 0.017 * H, { closed: true, seg: 20, radial: 8 }), look);
  b.add(sweep([[r * 0.92, y + 0.022 * H, 0], [0, y + 0.012 * H, r * 1.05], [-r * 0.92, y + 0.022 * H, 0], [0, y + 0.03 * H, -r * 0.9]], 0.014 * H, { closed: true, seg: 20, radial: 8 }), look);
  const kz = r * 1.12 + 0.012 * H;
  b.add(sphere(0.02 * H, 8, 6), look, { p: [-0.018 * H, y - 0.01 * H, kz] });
  const zf = (yy) => R.tr * torsoR(R, yy) * 0.68 * (R.child ? 1.08 : 1) + 0.012 * H;
  for (const [dx, len, sw] of [[-0.022, 0.14, -0.012], [-2e-3, 0.11, 0.012]]) {
    const pts = [];
    for (let i = 0; i <= 4; i++) {
      const t = i / 4;
      const yy = y - 0.012 * H - t * len * H;
      pts.push([dx * H + sw * H * t, yy, Math.max(zf(yy), kz - t * 0.02 * H)]);
    }
    b.add(sweep(pts, () => [0.023 * H, 5e-3 * H], { seg: 8, radial: 4, up: [1, 0, 0] }), look);
    const e = pts[4];
    const e1 = pts[3];
    for (const f of [0.25, 0.6]) {
      const q = [e[0] + (e1[0] - e[0]) * f, e[1] + (e1[1] - e[1]) * f, e[2] + (e1[2] - e[2]) * f + 45e-4 * H];
      b.add(bx(0.047 * H, 8e-3 * H, 4e-3), stripe, { p: q });
    }
  }
}
function shirtFront(b, R, look, w = 0.42) {
  const T = R.torsoTop;
  b.add(bx(R.tr * w, T * 0.62, 0.01), look, { p: [0, T * 0.66, R.tr * 0.6 + 6e-3], r: [-0.08, 0, 0] });
}
function belt(b, R, look, buckle) {
  const r = R.pr * 1.04;
  const y = 0.04 * R.H;
  b.add(lathe([[r * 0.97, y - 0.02], [r, y - 0.018], [r, y + 0.018], [r * 0.97, y + 0.02]], 22, 40).scale(1, 1, 0.72), look);
  b.add(rbox(0.05, 0.036, 0.012, 4e-3), buckle, { p: [0, y, r * 0.72 + 3e-3] });
}
function badge(b, R, look, side = 1, w = 0.05, h = 0.03, y = 0.68) {
  const a = 0.5;
  const rr = R.tr * 1;
  b.add(rbox(w, h, 8e-3, 3e-3), look, { p: [side * Math.sin(a) * rr, R.torsoTop * y, Math.cos(a) * rr * 0.64 + 4e-3], r: [0, side * 0.55, 0] });
}
function torsoShell(R, k, y0, y1, seg = 18, close = true) {
  const T = R.torsoTop;
  const prof = (t) => {
    const pts = [
      [-0.05 * R.H / T, 0.82],
      [0, 0.84],
      [0.45, 0.95],
      [0.78, 1.02],
      [0.94, 0.92],
      [1.02, 0.55]
    ];
    for (let i = 1; i < pts.length; i++) {
      if (t <= pts[i][0]) {
        const u = (t - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]);
        return pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * u;
      }
    }
    return 0.55;
  };
  const out = [];
  const n = y1 - y0 < 0.15 ? 2 : 6;
  out.push([R.tr * prof(y0) * k * 0.97, y0 * T - 6e-3]);
  for (let i = 0; i <= n; i++) {
    const t = y0 + (y1 - y0) * i / n;
    out.push([R.tr * prof(t) * k, t * T]);
  }
  if (close) out.push([R.tr * prof(y1) * k * 0.6, y1 * T + 0.012]);
  else out.push([R.tr * prof(y1) * k * 0.97, y1 * T + 6e-3]);
  return lathe(out, seg, 50).scale(1, 1, 0.64);
}
function backpack(b, R, look, trim, roll) {
  const T = R.torsoTop;
  const zb = -R.tr * 0.64 + 0.01;
  const w = R.tr * 1.25;
  const h = T * 0.74;
  const d = 0.15 * (R.H / 1.7);
  const cz = zb - d / 2;
  b.add(rbox(w, h, d, 0.035), look, { p: [0, T * 0.52, cz] });
  b.add(rbox(w * 0.78, h * 0.38, 0.05, 0.018), look, { p: [0, T * 0.34, zb - d + 8e-3] });
  b.add(rbox(w * 0.8, 0.022, 0.054, 8e-3), trim, { p: [0, T * 0.34 + h * 0.19, zb - d + 8e-3] });
  b.add(rbox(w * 1.02, 0.03, d * 1.04, 0.012), trim, { p: [0, T * 0.8, cz] });
  if (roll) {
    b.add(rod([-w * 0.56, 0, 0], [w * 0.56, 0, 0], 0.05 * (R.H / 1.7), 0.05 * (R.H / 1.7), 14), roll, { p: [0, T * 0.52 + h / 2 + 0.045 * (R.H / 1.7), cz] });
    for (const s of [-1, 1]) b.add(torus(0.052 * (R.H / 1.7), 6e-3, 4, 10), trim, { p: [s * w * 0.3, T * 0.52 + h / 2 + 0.045 * (R.H / 1.7), cz], r: [0, Math.PI / 2, 0] });
  }
  const ck = R.child ? 1.1 : 1;
  const surf = (x, y, side, lift) => {
    const rx = R.tr * torsoR(R, y) * ck + lift;
    const rz = R.tr * torsoR(R, y) * 0.68 * (R.child ? 1.08 : 1) + lift;
    const k = Math.min(0.97, Math.abs(x) / rx);
    return [x, y, side * Math.sqrt(1 - k * k) * rz];
  };
  const fronts = [];
  for (const s of [-1, 1]) {
    const x = s * R.tr * 0.4;
    const pts = [[x, T * 0.82, zb - 0.012], surf(x, T * 0.95, -1, 0.012), [x, T * 1.08, -4e-3], surf(x * 1.02, T * 0.95, 1, 0.01), surf(x * 1.05, T * 0.72, 1, 8e-3), surf(x * 1.08, T * 0.42, 1, 8e-3)];
    b.add(sweep(pts, () => [0.026, 8e-3], { seg: 14, radial: 4, up: [1, 0, 0] }), trim);
    fronts.push(surf(x * 1.06, T * 0.62, 1, 0.012));
  }
  b.add(sweep([fronts[0], [0, fronts[0][1], fronts[0][2] + 8e-3], fronts[1]], () => [4e-3, 0.016], { seg: 6, radial: 4 }), trim);
  b.add(rbox(0.026, 0.02, 0.012, 4e-3), "plastic.dark", { p: [0, fronts[0][1], fronts[0][2] + 0.012] });
}
function torsoR(R, y) {
  const T = R.torsoTop;
  const H = R.H;
  const prof = [
    [0.9, -0.05 * H],
    [0.94, -0.042 * H],
    [0.9, -0.03 * H],
    [0.89, 0],
    [0.96, T * 0.45],
    [1.02, T * 0.78],
    [0.92, T * 0.94],
    [0.55, T * 1.02]
  ];
  if (y <= prof[0][1]) return prof[0][0];
  for (let i = 1; i < prof.length; i++) if (y <= prof[i][1]) return prof[i - 1][0] + (prof[i][0] - prof[i - 1][0]) * (y - prof[i - 1][1]) / (prof[i][1] - prof[i - 1][1]);
  return 0.55;
}
function frontPanel(R, y0, y1, hw, off, nv = 6) {
  return surface(6, nv, (u, v) => {
    const y = y0 + (y1 - y0) * v;
    const r = R.tr * torsoR(R, y) + off;
    const x = (u * 2 - 1) * hw(v);
    const ph = Math.asin(Math.max(-1, Math.min(1, x / r)));
    return [Math.sin(ph) * r, y, Math.cos(ph) * (R.tr * torsoR(R, y) * 0.68 + off)];
  });
}
function apron(b, R, look, strap, o = {}) {
  const T = R.torsoTop;
  const H = R.H;
  const tr = R.tr;
  const ds = doubleSided(look);
  const yTop = T * (o.bib ?? 0.84);
  const yBot = -(o.len ?? 0.2) * H;
  const off = 4e-3 * H;
  const legRx = 0.112 * H + off;
  const legRz = 0.068 * H + off;
  const skirtR = (y) => {
    const yy = Math.max(-0.03 * H, y);
    const r = tr * torsoR(R, yy) + off;
    if (y >= -0.03 * H) return [r, r * 0.68];
    const k = Math.min(1, (-0.03 * H - y) / (0.06 * H));
    return [r + (Math.max(r, legRx) - r) * k, r * 0.68 + (Math.max(r * 0.68, legRz) - r * 0.68) * k];
  };
  const g = surface(16, 12, (u, v) => {
    const y = yBot + (yTop - yBot) * v;
    const half = y > T * 0.5 ? 0.5 : y > T * 0.35 ? 0.5 + (0.95 - 0.5) * ((T * 0.5 - y) / (T * 0.15)) : 0.95;
    const ph = (u * 2 - 1) * half;
    const [ax, az] = skirtR(y);
    return [Math.sin(ph) * ax, y, Math.cos(ph) * az + off * 0.5];
  });
  b.add(g, ds);
  const hem = [];
  for (let i = 0; i <= 12; i++) {
    const ph = (i / 12 * 2 - 1) * 0.95;
    const [ax, az] = skirtR(yBot);
    hem.push([Math.sin(ph) * (ax + 2e-3), yBot + 8e-3, Math.cos(ph) * (az + 2e-3) + off * 0.5]);
  }
  b.add(sweep(hem, () => [6e-3, 25e-4], { seg: 12, radial: 4 }), strap);
  const sx = Math.sin(0.5) * (tr * torsoR(R, yTop) + off);
  const sz = Math.cos(0.5) * (tr * torsoR(R, yTop) * 0.68 + off);
  b.add(sweep([[sx, yTop, sz], [0.045 * H * 0.9, T * 1, 0.01 * H], [0, T * 1.06, -0.03 * H], [-0.045 * H * 0.9, T * 1, 0.01 * H], [-sx, yTop, sz]], 4e-3 * H, { seg: 10, radial: 4 }), strap);
  const wy = T * 0.3;
  const wr = tr * torsoR(R, wy) + off + 3e-3;
  b.add(lathe([[wr, wy - 8e-3], [wr + 2e-3, wy - 6e-3], [wr + 2e-3, wy + 6e-3], [wr, wy + 8e-3]], 16, 40, Math.PI * 0.6, Math.PI * 0.8).scale(1, 1, 0.68), strap);
  const zb = -wr * 0.68;
  for (const s of [-1, 1]) b.add(ellipsoid(0.03, 0.016, 0.012, 6, 4), strap, { p: [s * 0.028, wy, zb - 6e-3], r: [0, 0, s * 0.4] });
  for (const s of [-1, 1]) b.add(bx(0.014, 0.09, 4e-3), strap, { p: [s * 0.016, wy - 0.05, zb - 4e-3], r: [0, 0, s * 0.15] });
  if (o.pocket) b.add(rbox(0.13, 0.07, 8e-3, 3e-3), o.pocket, { p: [0, -0.06 * H, skirtR(-0.06 * H)[1] + off * 0.5 + 4e-3] });
}
function wandProp(b, wood, glow) {
  b.add(lathe([[9e-3, -0.06], [0.012, -0.05], [0.0115, 0.08], [8e-3, 0.12], [6e-3, 0.33], [0, 0.335]], 10, 50), wood);
  b.add(torus(0.0115, 35e-4, 5, 12), "metal.brass", { p: [0, 0.085, 0], r: [Math.PI / 2, 0, 0] });
  b.add(sphere(0.018, 8, 6), glow, { p: [0, 0.345, 0] });
  b.add(torus(0.028, 25e-4, 3, 14), glow, { p: [0, 0.345, 0], r: [Math.PI / 2, 0, 0] });
  b.mark("tip", [0, 0.34, 0], [-Math.PI / 2, 0, 0]);
}
function swordProp(b, steel, grip, gold) {
  b.add(rod([0, -0.06, 0], [0, 0.095, 0], 0.016, 0.015, 8), grip);
  b.add(sphere(0.024, 8, 6), gold, { p: [0, -0.07, 0] });
  b.add(rbox(0.2, 0.024, 0.032, 8e-3), gold, { p: [0, 0.1, 0] });
  blade(b.at({ p: [0, 0.11, 0] }), { shape: "sword", len: 0.75, w: 0.064, t: 8e-3, look: steel, body: 0.2 });
  b.add(bx(0.01, 0.5, 95e-4), M(9278364, "satin"), { p: [0, 0.4, 0] });
}
let STRING_BED;
function stringBed() {
  if (!STRING_BED) {
    STRING_BED = M(15394514, "matte").clone();
    STRING_BED.transparent = true;
    STRING_BED.opacity = 0.35;
    STRING_BED.depthWrite = false;
    STRING_BED.side = DoubleSide;
  }
  return STRING_BED;
}
function racketProp(b, frame, grip, strings) {
  handle(b.at({ p: [0, -0.07, 0] }), { type: "straight", len: 0.19, r: 0.015, look: grip, anchor: false, oval: 0.85 });
  b.add(rbox(0.03, 0.03, 0.026, 8e-3), frame, { p: [0, 0.125, 0] });
  for (const s of [-1, 1]) b.add(sweep([[0, 0.12, 0], [s * 0.035, 0.19, 0], [s * 0.085, 0.27, 0]], 8e-3, { seg: 6, radial: 6 }), frame);
  const cy = 0.405;
  b.add(torus(1, 0.011, 5, 22).scale(0.125, 0.155, 1), frame, { p: [0, cy, 0] });
  b.add(disc(1, 22).rotateX(Math.PI / 2).scale(0.118, 0.148, 1), stringBed(), { p: [0, cy, 0] });
  for (let i = -3; i <= 3; i++) {
    const x = i * 0.032;
    const h = 0.152 * Math.sqrt(Math.max(0, 1 - (x / 0.125) ** 2));
    b.add(rod([x, cy - h, 0], [x, cy + h, 0], 26e-4, 26e-4, 4), strings);
  }
  for (let i = -4; i <= 4; i++) {
    const y = i * 0.033;
    const w = 0.122 * Math.sqrt(Math.max(0, 1 - (y / 0.155) ** 2));
    b.add(rod([-w, cy + y, 0], [w, cy + y, 0], 26e-4, 26e-4, 4), strings);
  }
  b.mark("tip", [0, cy, 0]);
}
function hockeyStick(b, shaft, tape, paddle) {
  const len = 1.15;
  b.add(rbox(0.028, len, 0.02, 6e-3), shaft, { p: [0, -len * 0.55, 0] });
  b.add(rbox(0.062, 0.55, 0.022, 8e-3), shaft, { p: [0, -len * 1.05 + 0.27, 0] });
  b.add(rbox(0.032, 0.11, 0.024, 8e-3), tape, { p: [0, len * 0.4, 0] });
  const y = -len * 1.05;
  b.add(rbox(0.072, 0.034, 0.36, 0.012), paddle, { p: [0, y, 0.16] });
  b.mark("tip", [0, y, 0.3]);
}
function broomProp(b, shaft, head, pad) {
  b.add(rod([0, -1, 0], [0, 0.3, 0], 0.014, 0.014, 10), shaft);
  b.add(rbox(0.08, 0.065, 0.48, 0.018), head, { p: [0, -1.02, 0] });
  b.add(rbox(0.09, 0.035, 0.5, 0.014), pad, { p: [0, -1.065, 0] });
  b.add(rbox(0.03, 0.05, 0.05, 0.01), head, { p: [0, -0.98, 0] });
  b.mark("tip", [0, -1.08, 0]);
}
function flashlightProp(b, body0, lens, rim) {
  b.add(lathe([[0, -0.06], [0.017, -0.058], [0.018, 0.08], [0.026, 0.12], [0.027, 0.17], [0, 0.171]], 14, 40), body0);
  b.add(torus(0.025, 4e-3, 6, 16), rim, { p: [0, 0.17, 0], r: [Math.PI / 2, 0, 0] });
  b.add(disc(0.023, 16), lens, { p: [0, 0.1725, 0] });
  b.mark("flashlight", [0, 0.172, 0], [-Math.PI / 2, 0, 0]);
}
const SIT_LEGS_K = { upperLegL: [-1.5, 0, 0.04], upperLegR: [-1.5, 0, -0.04], lowerLegL: [1.45, 0, 0], lowerLegR: [1.45, 0, 0] };
function lapPose(R, base, legK = 1, hx = 0.06 * R.H, along = 0.55, sides = ["L", "R"]) {
  const drop = typeof base.drop === "number" ? base.drop : base.drop === "sit" ? R.hipY - (R.shin + 0.07 * R.thigh) + R.sitAdj : 0;
  const hipW = R.pelvisY + R.hy - drop + (R.hipY - R.pelvisY);
  const w = R.tr / (0.108 * R.H);
  const top = hipW + 0.05 * R.H * w * 0.9 + 0.022 * R.H;
  let p = base;
  for (const side of sides) {
    const s = side === "L" ? 1 : -1;
    p = reach(R, p, side, [s * hx, top, R.thigh * legK * along], [s * 0.7, 0, -1]);
  }
  return p;
}
const KNEEL = {
  seiza: { r: { upperArmL: [-0.12, 0, 0.1], upperArmR: [-0.12, 0, -0.1], lowerArmL: [-0.95, 0, -0.08], lowerArmR: [-0.95, 0, 0.08] } },
  bow: { r: { spine: [0.75, 0, 0], neck: [0.5, 0, 0], upperArmL: [-0.45, 0, 0.12], upperArmR: [-0.45, 0, -0.12], lowerArmL: [-0.3, 0, 0], lowerArmR: [-0.3, 0, 0] } },
  offer: { r: { upperArmL: [-0.7, 0, 0.04], upperArmR: [-0.7, 0, -0.04], lowerArmL: [-0.8, 0, -0.62], lowerArmR: [-0.8, 0, 0.62], neck: [0.15, 0, 0] } },
  drink: { r: { upperArmL: [-1.2, 0, 0.25], upperArmR: [-1.2, 0, -0.25], lowerArmL: [-2.45, 0, -0.5], lowerArmR: [-2.45, 0, 0.5], neck: [-0.1, 0, 0] } }
};
function kneelPose(obj, v) {
  const name = v in KNEEL ? v : "seiza";
  const drop = obj.userData.kneelDrop ?? 0;
  const own = obj.userData.poses?.[name];
  applyPose(obj, name, { [name]: own ?? { ...KNEEL[name], drop } });
  showPart(obj.getObjectByName("gear:handR:bowlOffer"), name === "offer");
  showPart(obj.getObjectByName("gear:handR:bowlDrink"), name === "drink");
  for (const n of ["upperLegL", "upperLegR"]) {
    const o = obj.getObjectByName(n);
    if (o) {
      o.visible = false;
      o.scale.setScalar(1e-4);
    }
  }
}
const KID = {
  idle: { r: { upperArmL: [0.05, 0, 0.15], upperArmR: [0.05, 0, -0.15], lowerArmL: [-0.3, 0, 0], lowerArmR: [-0.3, 0, 0] } },
  // upper arm out to the side, forearm up beside the head, hand tilted out: a friendly wave, not a point
  wave: { r: { upperArmL: [0.05, 0, 0.15], lowerArmL: [-0.3, 0, 0], upperArmR: [-0.2, 0, -1.3], lowerArmR: [0, 0, -1.55], neck: [0, 0, 0.1], spine: [0, 0, 0.04] } },
  // seated: hands rest on the thighs (per instance via reach())
  sit: { r: { ...SIT_LEGS_K }, drop: "sit" }
};
const HOLD = { r: { upperArmL: [-0.5, 0, 0.1], upperArmR: [-0.5, 0, -0.1], lowerArmL: [-1.05, 0.15, 0], lowerArmR: [-1.05, -0.15, 0], neck: [0.1, 0, 0] } };
const TALK = {
  welcome: { r: { upperArmL: [-0.12, 0, 0.22], upperArmR: [-0.12, 0, -0.22], lowerArmL: [-0.85, 0, 0.1], lowerArmR: [-0.85, 0, -0.1], neck: [0.06, 0, 0] } },
  explain: { r: { upperArmL: [-0.4, 0, 0.3], upperArmR: [-0.4, 0, -0.3], lowerArmL: [-0.95, 0.5, 0], lowerArmR: [-0.95, -0.5, 0], neck: [0.05, 0, 0] } },
  present: { r: { upperArmL: [0, 0, 0.1], lowerArmL: [-0.15, 0, 0], upperArmR: [-0.5, 0, -0.75], lowerArmR: [-0.5, 0, 0], neck: [0, -0.3, 0] } },
  holdUp: { r: { upperArmL: [0, 0, 0.1], lowerArmL: [-0.15, 0, 0], upperArmR: [-0.25, 0, -0.35], lowerArmR: [-1.85, 0, 0.25], neck: [0, -0.1, 0] } }
};
const TAB_L = { upperArmL: [-0.5, 0, 0.14], lowerArmL: [-1.4, 0, -0.42] };
const CURATE = {
  ...TALK,
  present: { r: { ...TAB_L, upperArmR: [-0.5, 0, -0.65], lowerArmR: [-0.45, 0, 0], neck: [0, -0.3, 0] } },
  idle: { r: { ...TAB_L, upperArmR: [0, 0, -0.1], lowerArmR: [-0.18, 0, 0] } },
  explain: { r: { ...TAB_L, upperArmR: [-0.4, 0, -0.3], lowerArmR: [-0.95, -0.5, 0], neck: [0.05, 0, 0] } }
};
const KNIGHT = {
  guard: { r: { upperArmR: [-0.55, 0, -0.15], lowerArmR: [-0.9, 0, 0], upperArmL: [-0.45, -1.45, 0.12], lowerArmL: [-0.45, 0, 0], upperLegL: [-0.2, 0, 0.08], upperLegR: [0.15, 0, -0.08] } },
  attack: { r: { upperArmR: [-2.4, 0, -0.15], lowerArmR: [-0.25, 0, 0], upperArmL: [-0.5, -1.45, 0.12], lowerArmL: [-0.5, 0, 0], spine: [0, -0.2, 0], upperLegL: [-0.35, 0, 0.08], lowerLegL: [0.3, 0, 0], upperLegR: [0.25, 0, -0.08] } },
  draw: { r: { spine: [0, 0.3, 0], neck: [0, -0.3, 0], upperArmL: [-1.5, 0, -0.1], lowerArmL: [0, 0, 0], upperArmR: [0, -0.5, -1.45], lowerArmR: [2.3, 0, 0] } }
};
const ARCHER = {
  ...KNIGHT,
  guard: { r: { upperArmL: [-0.35, 0, 0.12], lowerArmL: [-1.15, 0, 0], upperArmR: [-0.3, 0, -0.15], lowerArmR: [-0.6, 0, 0], upperLegL: [-0.2, 0, 0.08], upperLegR: [0.15, 0, -0.08] } },
  idle: { r: { upperArmL: [-0.2, 0, 0.14], lowerArmL: [-1.3, 0, 0], upperArmR: [0, 0, -0.1], lowerArmR: [-0.18, 0, 0] } },
  attack: { r: { spine: [0, 0.3, 0], neck: [0, -0.3, 0], upperArmL: [-1.5, 0, -0.1], lowerArmL: [0, 0, 0], upperArmR: [0, -0.5, -1.45], lowerArmR: [2.3, 0, 0] } }
};
const WIZARD = {
  cast: { r: { upperArmR: [-1.4, 0, -0.15], lowerArmR: [-0.15, 0, 0], upperArmL: [-0.35, 0, 0.35], lowerArmL: [-0.9, 0, 0], spine: [0, -0.2, 0], neck: [0, 0.15, 0] } },
  channel: { r: { upperArmL: [0, 0, 2.3], upperArmR: [0, 0, -2.3], lowerArmL: [0, 0, 0.4], lowerArmR: [0, 0, -0.4], neck: [-0.2, 0, 0] } },
  block: { r: { upperArmL: [-1.2, 0, -0.2], upperArmR: [-1, 0, 0.1], lowerArmL: [-0.9, 0, 0.5], lowerArmR: [-1, 0, -0.5] } }
};
const HIKER = {
  wave: { r: { upperArmL: [0, 0, 0.12], upperArmR: [-0.2, 0, -2.45], lowerArmL: [-0.15, 0, 0], lowerArmR: [0, 0, 0.55], neck: [0, 0, 0.08] } },
  idle: { r: { upperArmL: [0, 0, 0.12], upperArmR: [0, 0, -0.1], lowerArmL: [-0.15, 0, 0], lowerArmR: [-0.18, 0, 0] } },
  hoisted: { r: { upperArmL: [0, 0, 2.75], upperArmR: [0, 0, -2.75], lowerArmL: [0, 0, 0.3], lowerArmR: [0, 0, -0.3], neck: [-0.25, 0, 0], upperLegL: [-0.25, 0, 0.05], lowerLegL: [0.5, 0, 0] } }
};
const SIT_LEGS = { upperLegL: [-1.5, 0, 0.04], upperLegR: [-1.5, 0, -0.04], lowerLegL: [1.45, 0, 0], lowerLegR: [1.45, 0, 0] };
const SEATED = {
  sit: { r: { ...SIT_LEGS, upperArmL: [-0.35, 0, 0.12], upperArmR: [-0.35, 0, -0.12], lowerArmL: [-0.9, 0, 0], lowerArmR: [-0.9, 0, 0] }, drop: "sit" },
  sitWave: { r: { ...SIT_LEGS, upperArmL: [-0.35, 0, 0.12], lowerArmL: [-0.9, 0, 0], upperArmR: [-0.25, 0, -1.3], lowerArmR: [0, 0, -1.5], neck: [0, 0, 0.08] }, drop: "sit" },
  sitPhoto: { r: { ...SIT_LEGS, upperArmL: [-0.75, 0, 0.55], lowerArmL: [-1.75, 0, -0.55], upperArmR: [-0.75, 0, -0.55], lowerArmR: [-1.75, 0, 0.55], neck: [0.05, 0, 0] }, drop: "sit" },
  sitPoint: { r: { ...SIT_LEGS, upperArmL: [-0.35, 0, 0.12], lowerArmL: [-0.9, 0, 0], upperArmR: [-1.4, 0, -0.4], lowerArmR: [-0.1, 0, 0], neck: [0, -0.35, 0] }, drop: "sit" },
  sitCane: { r: { ...SIT_LEGS, spine: [0.08, 0, 0], upperArmL: [-0.45, 0, -0.05], lowerArmL: [-0.8, 0, -0.45], upperArmR: [-0.6, 0, -0.02], lowerArmR: [-0.55, 0, 0.3] }, drop: "sit" }
};
const IDLE = { r: { upperArmL: [0, 0, 0.1], upperArmR: [0, 0, -0.1], lowerArmL: [-0.18, 0, 0], lowerArmR: [-0.18, 0, 0] } };
const ATHLETE = {
  ready: {
    r: { spine: [0.16, 0, 0], neck: [-0.14, 0, 0], upperArmL: [-0.5, 0, 0.25], upperArmR: [-0.5, 0, -0.25], lowerArmL: [-0.95, 0, 0], lowerArmR: [-0.95, 0, 0], upperLegL: [-0.35, 0, 0.12], upperLegR: [-0.35, 0, -0.12], lowerLegL: [0.55, 0, 0], lowerLegR: [0.55, 0, 0] },
    drop: 0.055
  },
  keeperReady: {
    r: { spine: [0.18, 0, 0], neck: [-0.15, 0, 0], upperArmL: [-0.7, 0, 0.6], upperArmR: [-0.7, 0, -0.6], lowerArmL: [-0.95, 0.3, 0], lowerArmR: [-0.95, -0.3, 0], upperLegL: [-0.35, 0, 0.2], upperLegR: [-0.35, 0, -0.2], lowerLegL: [0.55, 0, 0], lowerLegR: [0.55, 0, 0] },
    drop: 0.065
  },
  swing: { r: { spine: [0.1, -0.6, 0], neck: [0, 0.5, 0], upperArmL: [-0.45, 0, 1.05], lowerArmL: [-0.35, 0, 0], upperArmR: [-0.3, 0, -1.3], lowerArmR: [-0.4, 0, 0], upperLegL: [-0.3, 0, 0.05], lowerLegL: [0.3, 0, 0], upperLegR: [0.15, 0, -0.05] }, drop: 0.02 },
  windup: { r: { spine: [-0.08, -0.35, 0], upperArmL: [-1.3, 0, 0.3], lowerArmL: [-0.7, 0, 0], upperArmR: [0.4, 0, -1.25], lowerArmR: [-1.3, 0, 0], upperLegL: [-1.2, 0, 0.1], lowerLegL: [1.3, 0, 0] } },
  sweep: {
    r: { spine: [0.45, 0, 0], neck: [-0.35, 0, 0], upperArmL: [-0.85, 0, 0.15], upperArmR: [-0.6, 0, -0.2], lowerArmL: [-0.5, 0, 0], lowerArmR: [-0.5, 0, 0], upperLegL: [-0.6, 0, 0.1], lowerLegL: [0.7, 0, 0], upperLegR: [0.25, 0, -0.05], lowerLegR: [0.35, 0, 0] },
    drop: 0.09
  },
  celebrate: { r: { upperArmL: [0, 0, 2.6], upperArmR: [0, 0, -2.6], lowerArmL: [0, 0, 0.3], lowerArmR: [0, 0, -0.3], neck: [-0.15, 0, 0] } }
};
const WALK = {
  balance: { r: { upperArmL: [-0.5, 0, 0.25], upperArmR: [-0.5, 0, -0.25], lowerArmL: [-0.6, 0, 0], lowerArmR: [-0.6, 0, 0], neck: [0.1, 0, 0] } },
  climb: { r: { spine: [0.1, 0, 0], upperArmL: [-2.8, 0, 0.2], lowerArmL: [-0.2, 0, 0], upperArmR: [-1.6, 0, -0.3], lowerArmR: [-1, 0, 0], upperLegL: [-1.1, 0, 0.1], lowerLegL: [1.3, 0, 0], upperLegR: [0.05, 0, -0.05], neck: [-0.3, 0, 0] } }
};
function vc(g, col) {
  return paint(g, () => col);
}
const hex = (l) => M(l).color.getHex();
const NO_SHADOW = new MeshDepthMaterial({ depthWrite: false, colorWrite: false });
const BEAM_MATS = /* @__PURE__ */ new Map();
function beamMat(look) {
  const base = M(look);
  const key = base.uuid;
  let m = BEAM_MATS.get(key);
  if (!m) {
    const col = base.emissive.getHex() ? base.emissive.clone().lerp(base.color, 0.3) : base.color.clone();
    const b = new MeshBasicMaterial({ color: col, vertexColors: true, transparent: true, opacity: 0.25, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
    b.name = "beam";
    m = b;
    BEAM_MATS.set(key, m);
  }
  return m;
}
let GHOST;
function ghostMat() {
  if (!GHOST) {
    const g = new MeshBasicMaterial({ color: 7331071, transparent: true, opacity: 0.3, depthWrite: false });
    g.name = "ghost";
    GHOST = g;
  }
  return GHOST;
}
function showPart(o, on) {
  if (!o) return;
  o.visible = on;
  o.scale.setScalar(on ? 1 : 1e-4);
}
function bx(w, h, d) {
  const g = new BoxGeometry(w, h, d);
  g.deleteAttribute("uv");
  return g;
}
const ZOMBIE = {
  shamble: { r: { spine: [0.18, 0, 0.1], neck: [0.25, 0, 0.35], upperArmL: [-1.3, 0, 0.15], lowerArmL: [-0.2, 0, 0], upperArmR: [0.15, 0, -0.18], lowerArmR: [-0.3, 0, 0], upperLegL: [-0.25, 0, 0.05], lowerLegL: [0.2, 0, 0], upperLegR: [0.25, 0, -0.06], lowerLegR: [0.35, 0, 0] }, drop: 0.015 },
  reach: { r: { spine: [0.12, 0, 0], neck: [0.12, 0, 0.12], upperArmL: [-1.45, 0, 0.08], upperArmR: [-1.4, 0, -0.08], lowerArmL: [-0.12, 0, 0], lowerArmR: [-0.18, 0, 0] } },
  idle: { r: { spine: [0.28, 0, -0.05], neck: [0.45, 0, -0.3], upperArmL: [-0.2, 0, 0.05], upperArmR: [-0.25, 0, -0.05], lowerArmL: [-0.2, 0, 0], lowerArmR: [-0.3, 0, 0] } }
};
function zombiePose(o) {
  applyPose(o, String(o.userData.zPose ?? "shamble"), ZOMBIE);
  let g = String(o.userData.zGait ?? "auto");
  if (g === "auto") g = String(o.userData.zAuto ?? "upright");
  const add = (n, x) => {
    const j = o.getObjectByName(n);
    if (j) j.rotation.x += x;
  };
  if (g === "hunch") {
    add("spine", 0.3);
    add("neck", -0.18);
  } else if (g === "drag") {
    add("upperLegR", 0.28);
    add("lowerLegR", 0.12);
    const h = o.getObjectByName("hips");
    if (h) h.rotation.z += 0.04;
  }
}
function zombieBuild(c) {
  const pick = pickOf(c.rnd);
  const skin = c.overridden("skin") ? c.slot("skin") : M(pick([10334346, 11121562, 9347727, 11711644]), "skin");
  const top = c.overridden("top") ? c.slot("top") : M(pick([7307114, 9072474, 6254472, 10129274, 8014410]), "cloth");
  const bottom = c.overridden("bottom") ? c.slot("bottom") : M(pick([4149098, 4866616, 5592911]), "cloth");
  const bare = c.rnd() < 0.5 ? "L" : "R";
  const R = npc(c, {
    skin,
    hair: pick(["hair.black", "hair.brown", "hair.grey"]),
    hairStyle: pick(["short", "curly", "bald", "long"]),
    top,
    topStyle: "tee",
    bottom,
    bottomStyle: "shorts",
    shoes: pick(["#4a3a2c", "#3a3c44"]),
    build: 0.3 + c.rnd() * 0.4,
    expressions: ["surprised", "angry", "sad"],
    bareArm: bare,
    sclera: M(14275236, "satin"),
    pupil: M(16765498, "glow"),
    rotAO: true
  });
  const claw = M(3814696, "satin");
  for (const side of ["L", "R"]) {
    const g = gear(c.b, R, side === "L" ? "lowerArmL" : "lowerArmR", "claws");
    const hy = -R.lowerArm - 0.034 * R.H * 0.75 - 6e-3 * R.H - 0.042 * R.H * 0.7;
    for (let i = 0; i < 3; i++) {
      const z = 3e-3 * R.H + (i - 1) * 0.016;
      g.add(rod([0, hy + 0.012, z], [0, hy - 0.018, z + 6e-3], 75e-4, 6e-3, 5), skin);
      g.add(rod([0, hy - 0.016, z + 6e-3], [0, hy - 0.034, z + 0.016], 5e-3, 8e-4, 4), claw);
    }
  }
  if (c.rnd() < 0.7) {
    const tf = gear(c.b, R, "neck", "tufts");
    const [rx2, ry2, rz] = R.head;
    for (let i = 0; i < 6; i++) {
      const th = c.rnd() * Math.PI * 2;
      const ph = 0.25 + c.rnd() * 0.5;
      const n = [Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)];
      const hr = headR(n[1]) * 1.12;
      const p0 = [R.hc[0] + n[0] * rx2 * hr, R.hc[1] + n[1] * ry2 * 1.06, R.hc[2] + n[2] * rz * hr];
      tf.add(rod(p0, [p0[0] + n[0] * 0.05, p0[1] + n[1] * 0.05 + 0.01, p0[2] + n[2] * 0.05], 0.01, 1e-3, 4), M(5919304, "matte"));
    }
  }
  const [rx, ry] = R.head;
  const wound = M(5906204, "skin");
  const rot = M(7305806, "skin");
  const place = headPlace(R);
  const h = gear(c.b, R, "neck", "sockets");
  for (const s2 of [-1, 1]) h.add(ellipsoid(0.042, 0.044, 8e-3, 10, 5), M(3095078, "skin"), place(s2 * rx * 0.38, -ry * 0.04, 0));
  h.add(ellipsoid(0.028, 0.02, 4e-3, 8, 4), wound, place(-rx * 0.55, -ry * 0.42, 1e-3));
  const shard = (w2, l) => {
    const s2 = new Shape();
    s2.moveTo(-w2 / 2, 0);
    s2.lineTo(w2 / 2, 0);
    s2.lineTo(w2 * 0.1, -l);
    s2.closePath();
    return extrude(s2, 4e-3, { bevel: 15e-4, bevelSegs: 1 });
  };
  const jag = (r, n) => {
    const s2 = new Shape();
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2;
      const rr = r * (i % 2 ? 0.55 + c.rnd() * 0.2 : 1 + c.rnd() * 0.25);
      if (i === 0) s2.moveTo(Math.cos(a) * rr, Math.sin(a) * rr * 1.2);
      else s2.lineTo(Math.cos(a) * rr, Math.sin(a) * rr * 1.2);
    }
    s2.closePath();
    return s2;
  };
  const sp = gear(c.b, R, "spine", "rags");
  const T = R.torsoTop;
  const yh = -0.045 * R.H;
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2 + c.rnd() * 0.3;
    const r = R.tr * 0.84;
    sp.add(shard(0.05 + c.rnd() * 0.02, 0.05 + c.rnd() * 0.06), top, { p: [Math.sin(a) * r, yh + 0.01, Math.cos(a) * r * 0.64], r: [0.15 * Math.cos(a), a, 0] });
  }
  const holes = [
    [0.35, 0.55, 0.05],
    [-0.3, 0.25, 0.045],
    [2.6, 0.5, 0.06]
  ];
  for (const [a, yf, r] of holes) {
    const y = T * yf;
    const rr = R.tr * torsoR(R, y);
    const p = [Math.sin(a) * (rr + 3e-3), y, Math.cos(a) * (rr * 0.68 + 3e-3)];
    const g = sp.at({ p, r: [0, a, 0] });
    g.add(extrude(jag(r * 1.25, 12), 2e-3, { bevel: 1e-3, bevelSegs: 1 }), M(2761760, "cloth"));
    g.add(extrude(jag(r, 10), 2e-3, { bevel: 1e-3, bevelSegs: 1 }), rot, { p: [0, 0, 15e-4] });
  }
  sp.add(ellipsoid(0.055, 0.04, 5e-3, 8, 4), M(4860452, "cloth"), { p: [0.05, T * 0.3, R.tr * 0.64 * 0.95 + 8e-3] });
  const s = bare === "L" ? 1 : -1;
  const w = R.tr / (0.108 * R.H);
  const ar = 0.034 * R.H * w;
  const ua = gear(c.b, R, bare === "L" ? "upperArmL" : "upperArmR", "rags");
  ua.add(lathe([[ar * 1.18, -0.035], [ar * 1.22, 0], [ar * 1.15, 0.02]], 10, 40), top);
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + 0.4;
    ua.add(shard(0.03, 0.035 + c.rnd() * 0.03), top, { p: [Math.sin(a) * ar * 1.15, -0.03, Math.cos(a) * ar * 1.15], r: [0, a, 0] });
  }
  ua.add(ellipsoid(0.03, 0.045, 0.012, 8, 4), wound, { p: [s * ar * 0.75, -R.upperArm * 0.55, ar * 0.5], r: [0, s * 0.9, 0] });
  const la = gear(c.b, R, bare === "L" ? "lowerArmL" : "lowerArmR", "rags");
  la.add(ellipsoid(0.026, 0.04, 0.01, 8, 4), wound, { p: [0, -R.lowerArm * 0.45, 0.029 * R.H * w * 0.85] });
  for (const side of ["L", "R"]) {
    const u = gear(c.b, R, side === "L" ? "upperLegL" : "upperLegR", "rags");
    const r = 0.046 * R.H * 0.9;
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2 + c.rnd();
      u.add(shard(0.04, 0.04 + c.rnd() * 0.05), bottom, { p: [Math.sin(a) * r, -R.thigh * 0.53, Math.cos(a) * r], r: [0, a, 0] });
    }
  }
}
const lib37 = {
  // ================================================================ childCustomer
  childCustomer: {
    desc: "Child customer NPC, 1.15 m: kid proportions, seeded look (skin, hair, outfit), cap or backpack / party hat / winter beanie and scarf; poses and expressions; holds things in handL / handR",
    category: "characters",
    tags: ["npc", "child", "kid", "customer", "guest", "party", "snowball", "ice cream"],
    variants: ["casual", "party", "winter"],
    slots: { skin: "skin.light", hair: "hair.brown", top: "fabric.primary", bottom: "fabric.denim", hat: "fabric.accent" },
    anchors: ["handL", "handR", "head", "hat", "mouth", "overhead", "bubble", "seat"],
    budget: "character",
    heroScale: 1,
    states: {
      pose: {
        desc: "body pose (outfit and props follow); sit shows a small stool under the seat anchor",
        default: "idle",
        values: ["idle", "wave", "cheer", "holdOut", "point", "sit"],
        apply: (obj, v) => {
          applyPose(obj, String(v), KID);
          showPart(obj.getObjectByName("stool"), v === "sit" && obj.userData.stool !== false);
        }
      },
      expression: exprState("happy")
    },
    params: { stool: "show the stool in the sit pose (default true; false when seating on your own chair at the seat anchor)" },
    gallery: {
      look2: { seed: 21, state: { pose: "wave" } },
      look3: { seed: 37, state: { pose: "idle", expression: "delighted" } },
      party: { variant: "party", seed: 5, state: { pose: "cheer", expression: "delighted" } },
      winter: { variant: "winter", seed: 9, state: { pose: "idle", expression: "surprised" } },
      sit: { seed: 14, state: { pose: "sit" } }
    },
    build(c) {
      const pick = pickOf(c.rnd);
      const winter = c.variant === "winter";
      const top = c.overridden("top") ? c.slot("top") : pick(BRIGHT);
      const hairStyle = pick(winter ? ["short", "bob", "crop"] : ["short", "bob", "ponytail", "curly", "bun", "crop"]);
      const capOk = hairStyle !== "curly" && hairStyle !== "bun";
      const topStyle = winter ? "jacket" : pick(["tee", "tee", "long"]);
      const accent = winter ? pick(BRIGHT) : void 0;
      const pants = pick(PANTS);
      const bottomStyle = winter ? "trousers" : pick(["trousers", "shorts", "skirt"]);
      const bottom = c.overridden("bottom") ? c.slot("bottom") : bottomStyle === "skirt" ? ["#3f7fd6", "#8d60d2", "#f28db1", "#2f9e96", "#e2a63a"][c.seed % 5] : pants;
      const R = npc(c, {
        child: true,
        hairStyle,
        top,
        topStyle,
        accent,
        bottom,
        bottomStyle,
        shoes: pick(["#f4f4f0", "#3f7fd6", "#c8302e", "#2a2b2f"]),
        build: 0.5,
        expressions: ["happy", "neutral", "delighted", "surprised", "sad"]
      });
      c.b.p.g.userData.poses = { sit: lapPose(R, KID.sit, 0.9, R.o.upperLegL[0] * 1.05, 0.6) };
      const hat = c.m("hat", c.variant === "party" ? M(9265362, "satin") : void 0);
      if (c.variant === "party") {
        const h = gear(c.b, R, "neck", "hat");
        coneHat(h, R, hat, "paint.white", { h: 0.22, brim: 0, bend: 0, base: 0.56, tip: "paint.white", k: 0.86 });
        h.add(torus(R.head[0] * 0.88, 7e-3, 5, 22), "paint.white", { p: [0, R.hc[1] + R.head[1] * 0.6, 0], r: [Math.PI / 2, 0, 0] });
        for (const s of [-1, 1]) h.add(rod([s * R.head[0] * 0.86, R.hc[1] + R.head[1] * 0.55, 0], [s * R.head[0] * 0.55, R.hc[1] - R.head[1] * 0.95, R.head[2] * 0.35], 25e-4, 25e-4, 4), "ink");
      } else if (winter) {
        beanie(gear(c.b, R, "neck", "hat"), R, hat, "paint.white");
        const sc = BRIGHT[(BRIGHT.indexOf(String(top)) + 3) % BRIGHT.length] ?? "#2f9e96";
        scarf(gear(c.b, R, "spine", "scarf"), R, c.overridden("top") ? "fabric.primary" : M(sc, "cloth"), "paint.white");
      } else if (capOk && c.rnd() < 0.7) {
        capPeak(gear(c.b, R, "neck", "hat"), R, hat, M(top, "cloth"), c.rnd() < 0.4);
      } else {
        backpack(gear(c.b, R, "spine", "pack"), R, M(pick(BRIGHT), "cloth"), "fabric.dark");
      }
      const hipsY = R.pelvisY - 0.1 * (R.thigh + R.shin);
      const sitDrop = R.hipY - (R.shin + 0.07 * R.thigh) - 0.093 * R.thigh;
      const seatY = hipsY - sitDrop + (R.hipY - R.pelvisY - 0.045 * R.H) - 0.012;
      const st = c.b.part("stool", { p: [0, 0, -0.03] });
      st.add(lathe([[0, seatY - 0.04], [0.19, seatY - 0.04], [0.2, seatY - 0.022], [0.195, seatY], [0, seatY]], 20, 50), "wood.mid");
      for (let i = 0; i < 4; i++) {
        const a = i / 4 * Math.PI * 2 + Math.PI / 4;
        st.add(rod([Math.sin(a) * 0.12, seatY - 0.035, Math.cos(a) * 0.12], [Math.sin(a) * 0.17, 0, Math.cos(a) * 0.15], 0.016, 0.013, 6), "wood.dark");
      }
      st.add(torus(0.135, 8e-3, 4, 20).rotateX(Math.PI / 2), "wood.dark", { p: [0, seatY * 0.35, 0] });
      c.b.p.g.userData.stool = c.param("stool", true);
    }
  },
  // ================================================================ kneelingGuest
  kneelingGuest: {
    desc: "Kneeling guest in seiza (0.95 m tall) for a tea ceremony: kimono with obi (hem drapes over the folded legs, knees in front) or casual clothes; poses seiza / bow / offer (tea bowl on the palms) / drink (bowl at the lips); bowlSpot on the mat in front of the knees",
    category: "characters",
    tags: ["npc", "guest", "tea", "ceremony", "seiza", "kneel", "kimono", "japanese"],
    variants: ["kimono", "casual"],
    slots: { skin: "skin.light", hair: "hair.black", robe: "fabric.secondary", obi: "fabric.accent", trousers: "fabric.dark" },
    anchors: ["handL", "handR", "head", "mouth", "bowlSpot", "bubble"],
    budget: "character",
    states: {
      pose: { desc: "seiza (hands on lap), bow, offer (both hands forward), drink (bowl at the mouth)", default: "seiza", values: ["seiza", "bow", "offer", "drink"], apply: (o, v) => kneelPose(o, String(v)) },
      expression: exprState("neutral")
    },
    gallery: { bow: { state: { pose: "bow" } }, offer: { seed: 4, state: { pose: "offer", expression: "happy" } }, casual: { variant: "casual", seed: 7, state: { pose: "drink" } } },
    build(c) {
      const kimono = c.variant === "kimono";
      const pick = pickOf(c.rnd);
      const robe = kimono ? c.m("robe") : M(c.overridden("robe") ? c.slot("robe") : pick(BRIGHT), "cloth");
      const trousers = kimono ? robe : c.m("trousers");
      const R = npc(c, {
        hairStyle: kimono ? "bun" : pick(["short", "bob", "ponytail"]),
        top: robe,
        topStyle: kimono ? "long" : "tee",
        bottom: trousers,
        shoes: "cotton",
        accent: kimono ? "cotton" : void 0,
        build: 0.45,
        expressions: ["neutral", "happy", "thinking"]
      });
      const spineN = findNode(nodeOf(c.b), "spine");
      if (spineN) {
        for (const it of spineN.items) it.geo.scale(1, 0.92, 1);
        for (const k2 of spineN.kids) if (/^(neck|upperArm)/.test(k2.g.name)) k2.g.position.y *= 0.92;
        const sy = R.o.spine[1];
        for (const j of ["neck", "upperArmL", "upperArmR", "lowerArmL", "lowerArmR", "handL", "handR"]) R.o[j] = [R.o[j][0], sy + (R.o[j][1] - sy) * 0.92, R.o[j][2]];
        R.torsoTop *= 0.92;
      }
      const ch = kimono ? 0 : 0.065;
      const hipK = 0.25 + ch;
      c.b.p.g.userData.kneelDrop = R.hipY - hipK;
      const k = c.b.part("kneel", { p: [0, ch, 0] });
      if (!kimono) {
        const cu = c.b.part("cushion");
        cu.add(rbox(0.5, 0.06, 0.56, 0.025), M(8010578, "cloth"), { p: [0, 0.03, 0.1] });
        cu.add(bx(0.04, 0.012, 0.04), M(14266954, "satin"), { p: [0, 0.062, 0.1] });
      }
      const kd = R.hipY - hipK;
      let seiza = { ...KNEEL.seiza, drop: kd };
      for (const sd of ["L", "R"]) {
        const sx = sd === "L" ? 1 : -1;
        seiza = reach(R, seiza, sd, [sx * 0.08, 0.3 + ch, 0.24], [sx * 0.6, -0.3, -1]);
      }
      let bow = { ...KNEEL.bow, drop: kd };
      for (const sd of ["L", "R"]) {
        const sx = sd === "L" ? 1 : -1;
        bow = reach(R, bow, sd, [sx * 0.11, 0.03, kimono ? 0.52 : 0.6], [sx * 1, 0.4, 0]);
      }
      const mouthY = R.o.neck[1] - kd + R.hc[1] - R.head[1] * 0.42;
      let drink = { r: { neck: [-0.08, 0, 0] }, drop: kd };
      for (const sd of ["L", "R"]) {
        const sx = sd === "L" ? 1 : -1;
        drink = reach(R, drink, sd, [sx * 0.065, mouthY - 0.11, R.head[2] + 0.1], [sx * 0.8, -1, -0.3]);
      }
      c.b.p.g.userData.poses = { seiza, bow, drink };
      const legLook = kimono ? robe : trousers;
      for (const s of [-1, 1]) {
        const x = s * 0.095;
        if (!kimono) k.add(sweep([[x, 0.056, 0.37], [x, 0.05, 0.14], [x * 0.85, 0.046, -0.07]], (t) => 0.058 - 0.016 * t, { seg: 6, radial: 10, caps: ["round", "round"] }), legLook);
        k.add(sweep([[x * 0.9, hipK, -0.02], [x, 0.205, 0.18], [x, 0.17, 0.37]], (t) => (kimono ? 0.09 : 0.084) - 0.014 * t, { seg: 6, radial: 10, caps: [true, "round"] }), legLook);
        if (!kimono) k.add(ellipsoid(0.04, 0.03, 0.11, 10, 6), "cotton", { p: [x * 0.7, 0.03, -0.15], r: [0, s * 0.25, 0] });
      }
      if (kimono) {
        for (const s of [-1, 1]) {
          k.add(ellipsoid(0.04, 0.03, 0.085, 10, 6), "cotton", { p: [s * 0.055, 0.032, -0.13], r: [0.15, s * 0.2, 0] });
          k.add(ellipsoid(0.034, 8e-3, 0.07, 10, 4), M(12170410, "matte"), { p: [s * 0.055, 0.058, -0.14], r: [0.15, s * 0.2, 0] });
        }
        const cz = 0.12;
        const hd = 0.3;
        const hw = 0.2;
        const hemPt = (th, v, out = 0) => {
          const c0 = Math.cos(th);
          const s0 = Math.sin(th);
          const rk = (1 - 0.24 * v ** 1.5) * (1 + 0.018 * Math.sin(th * 7) * (1 - v));
          return [(hw + out) * Math.sign(c0) * Math.abs(c0) ** 0.7 * rk, 2e-3 + 0.12 * v, cz + (hd + out) * Math.sign(s0) * Math.abs(s0) ** 0.7 * rk];
        };
        k.add(surface(32, 3, (u, v) => hemPt(-u * Math.PI * 2, v), { closedU: true }), doubleSided(robe));
        k.add(ellipsoid(0.17, 0.07, 0.25, 12, 6), robe, { p: [0, 0.15, 0.13] });
        const band = [];
        for (let i = 0; i < 28; i++) band.push(hemPt(i / 28 * Math.PI * 2, 0.06, 4e-3));
        k.add(sweep(band, () => [6e-3, 0.011], { closed: true, seg: 28, radial: 4 }), "metal.gold");
        const sp = gear(c.b, R, "spine", "obi");
        const T = R.torsoTop;
        sp.add(torsoShell(R, 1.13, 0, 0.34, 14, false), c.m("obi"));
        const rr = R.tr * 0.9 * 1.13 + 6e-3;
        sp.add(lathe([[rr, T * 0.165], [rr + 4e-3, T * 0.17], [rr + 4e-3, T * 0.17 + 0.01], [rr, T * 0.175 + 0.01]], 16, 40).scale(1, 1, 0.66), "metal.gold");
        const zb = -R.tr * 0.95 * 1.13 * 0.64 - 0.012;
        const bow2 = sp.at({ p: [0, T * 0.2, zb] });
        for (const s of [-1, 1]) bow2.add(ellipsoid(0.085, 0.06, 0.035, 8, 5), c.m("obi"), { p: [s * 0.075, 0.01, -0.02], r: [0, s * 0.25, s * 0.2] });
        bow2.add(rbox(0.06, 0.075, 0.05, 0.015), c.m("obi"), { p: [0, 0, -0.025] });
        bow2.add(rbox(0.062, 0.012, 0.052, 4e-3), "metal.gold", { p: [0, 0, -0.025] });
        for (const s of [-1, 1]) bow2.add(rbox(0.05, 0.13, 0.016, 6e-3), c.m("obi"), { p: [s * 0.025, -0.08, -0.02], r: [0.1, 0, s * 0.12] });
        for (const s of [-1, 1]) sp.add(sweep([[s * 0.075, T * 1, 0.02], [s * 0.06, T * 0.9, R.tr * 0.5], [s * 0.02, T * 0.62, R.tr * 0.64 * 0.97], [-s * 0.02, T * 0.42, R.tr * 0.64 * 0.97]], 9e-3, { seg: 10, radial: 6 }), "cotton");
        for (const side of ["L", "R"]) {
          const la = gear(c.b, R, side === "L" ? "lowerArmL" : "lowerArmR", "sleeve");
          const s = side === "L" ? 1 : -1;
          la.add(rbox(0.045, R.lowerArm * 0.8, 0.2, 0.018), robe, { p: [s * 0.01, -R.lowerArm * 0.45, -0.06] });
          la.add(bx(0.047, 0.02, 0.2), c.m("obi"), { p: [s * 0.01, -R.lowerArm * 0.85, -0.06] });
        }
        const h = gear(c.b, R, "neck", "kanzashi");
        h.add(rod([0.06, R.hc[1] + R.head[1] * 0.85, -R.head[2] * 0.62], [-0.08, R.hc[1] + R.head[1] * 0.95, -R.head[2] * 0.62], 4e-3, 4e-3, 6), "lacquer.red");
        h.add(sphere(0.015, 8, 6), "food.cherry", { p: [0.065, R.hc[1] + R.head[1] * 0.85, -R.head[2] * 0.62] });
      }
      const drop = R.hipY - hipK;
      for (const [name, pose, up] of [["bowlOffer", KNEEL.offer, 0.04], ["bowlDrink", drink, 0.02]]) {
        const pd = { ...pose, drop };
        const l = fistWorld(R, pd, "L");
        const r = fistWorld(R, pd, "R");
        const at = l.clone().add(r).multiplyScalar(0.5).sub(r);
        const bw = fistWorldFrame(c.b, R, pd, "R", name).at({ p: [at.x, at.y + up, at.z + (name === "bowlDrink" ? 0 : 0.01)], r: [name === "bowlDrink" ? -0.55 : 0, 0, 0] });
        bw.add(paint(lathe([[0, 0], [0.032, 6e-3], [0.054, 0.028], [0.06, 0.068], [0.055, 0.07], [0.05, 0.036], [1e-3, 0.022]], 12, 50), (_x, y) => y > 0.058 ? 4861474 : 11565646), "vc.satin");
        bw.add(disc(0.049, 12), "food.matcha", { p: [0, 0.056, 0] });
      }
      c.b.mark("bowlSpot", [0, 0, 0.56]);
    }
  },
  // ================================================================ shopClerk
  shopClerk: {
    desc: "Shop staff NPC, 1.7 m, each with a trade prop: baker (whites, toque, wrapped canvas apron, rolling pin in handR), barista (light shirt, green apron, cap, takeaway cup in handR) or cashier (polo, visor, name badge, barcode scanner in handR); welcoming pose by default",
    category: "characters",
    tags: ["npc", "staff", "clerk", "baker", "barista", "cashier", "shopkeeper", "vendor", "worker"],
    variants: ["baker", "barista", "cashier"],
    slots: { skin: "skin.tan", hair: "hair.brown", uniform: "paint.primary", apron: "fabric.light" },
    anchors: ["handL", "handR", "head", "hat", "bubble", "overhead"],
    budget: "character",
    states: { pose: poseState(["welcome", "idle", "holdOut", "wave", "point", "explain"], TALK), expression: exprState("happy") },
    gallery: { barista: { variant: "barista", seed: 3, state: { pose: "holdOut" } }, cashier: { variant: "cashier", seed: 8, state: { expression: "delighted" } } },
    build(c) {
      const v = c.variant;
      const pick = pickOf(c.rnd);
      const R = npc(c, {
        hairStyle: v === "baker" ? "crop" : pick(["short", "bun", "ponytail", "crop"]),
        top: v === "baker" ? "cotton" : v === "barista" ? "#e9e4d8" : c.slot("uniform"),
        topStyle: v === "baker" ? "long" : "tee",
        accent: v === "cashier" ? "paint.white" : v === "baker" ? "cotton" : void 0,
        bottom: v === "baker" ? "#4a4c54" : v === "barista" ? "#3f4149" : "#2d3f68",
        shoes: v === "baker" ? "plastic.white" : "rubber.black",
        expressions: ["happy", "neutral", "delighted", "thinking"]
      });
      const h = gear(c.b, R, "neck", "hat");
      const sp = gear(c.b, R, "spine", "kit");
      const [rx, ry, rz] = R.head;
      const T = R.torsoTop;
      const zf = R.tr * 0.68;
      if (v === "baker") {
        toque(h, R, "cotton");
        apron(sp, R, c.m("apron", "#d9c3a0"), "#8a6a4a", { pocket: "#c4a97e" });
        sp.add(ellipsoid(0.035, 0.02, 5e-3, 8, 4), "paper.white", { p: [0.05, T * 0.42, zf + 0.012], r: [0, 0.35, 0.3] });
        const f = fist(c.b, R, "R", "prop", armDir(TALK.welcome, "R", [0.72, -0.3, 0.6]), [0, 0, 1]);
        f.add(rod([0, -0.06, 0], [0, 0.07, 0], 0.013, 0.013, 8), "wood.mid");
        f.add(rod([0, 0.07, 0], [0, 0.35, 0], 0.03, 0.03, 12), "wood.light");
        f.add(rod([0, 0.35, 0], [0, 0.46, 0], 0.013, 0.013, 8), "wood.mid");
        for (const y of [-0.065, 0.465]) f.add(sphere(0.016, 8, 4), "wood.mid", { p: [0, y, 0] });
        f.mark("prop", [0, 0.2, 0]);
      } else if (v === "barista") {
        capPeak(h, R, M(2051386, "cloth"), "fabric.dark", true);
        apron(sp, R, M(3107663, "cloth"), "#1c2a22", { bib: 0.8, pocket: M(2447937, "cloth") });
        sp.add(rbox(0.012, 0.09, 0.014, 5e-3), "metal.chrome", { p: [0.075, T * 0.62, zf + 0.012] });
        const f = fist(c.b, R, "R", "prop", armDir(HOLD, "R", [0, 1, 0]), armDir(HOLD, "R", [0, 0, 1]));
        const cup = f.at({ p: [0.012, -0.035, 0.035] });
        cup.add(lathe([[1e-3, 0], [0.026, 0], [0.04, 0.12], [1e-3, 0.12]], 12, 40), "paper.white");
        cup.add(lathe([[0.0335, 0.035], [0.0375, 0.085], [0.0365, 0.085], [0.032, 0.035], [0.0335, 0.035]], 12, 40), "paper.kraft");
        cup.add(lathe([[1e-3, 0.118], [0.043, 0.118], [0.043, 0.13], [0.03, 0.142], [1e-3, 0.142]], 12, 40), "plastic.white");
        f.mark("prop", [0.012, 0.03, 0.035]);
      } else {
        h.add(lathe([[rx * 1.1, R.hc[1] + ry * 0.2], [rx * 1.13, R.hc[1] + ry * 0.24], [rx * 1.13, R.hc[1] + ry * 0.42], [rx * 1.1, R.hc[1] + ry * 0.46], [rx * 1.1 * 0.97, R.hc[1] + ry * 0.46], [rx * 1.1 * 0.97, R.hc[1] + ry * 0.2], [rx * 1.1, R.hc[1] + ry * 0.2]], 18, 50).scale(1, 1, rz / rx), c.slot("uniform"));
        h.add(ellipsoid(rx * 0.82, 8e-3, rz * 0.7, 12, 4), "paint.white", { p: [0, R.hc[1] + ry * 0.24, rz * 1.04], r: [0.14, 0, 0] });
        const bd = sp.at({ p: [R.tr * 0.42, T * 0.66, zf * 0.93 + 6e-3], r: [-0.08, 0.42, 0] });
        bd.add(rbox(0.085, 0.045, 6e-3, 3e-3), "paint.white");
        bd.add(rbox(0.085, 0.013, 7e-3, 2e-3), "paint.accent", { p: [0, 0.016, 0] });
        bd.add(rbox(0.055, 7e-3, 7e-3, 2e-3), "ink", { p: [0, -4e-3, 0] });
        belt(gear(c.b, R, "hips", "belt"), R, "leather", "metal.chrome");
        const f = fist(c.b, R, "R", "prop", armDir(TALK.welcome, "R", [0, 1, 0.15]), armDir(TALK.welcome, "R", [0, 0, 1]));
        f.add(rbox(0.04, 0.13, 0.05, 0.014), "plastic.grey", { p: [0, -5e-3, 0], r: [-0.25, 0, 0] });
        f.add(rbox(0.065, 0.065, 0.14, 0.02), "plastic.grey", { p: [0, 0.085, 0.045] });
        f.add(rbox(0.067, 0.02, 0.142, 6e-3), "plastic.dark", { p: [0, 0.06, 0.045] });
        f.add(rbox(0.058, 0.044, 0.012, 5e-3), "glow.bad", { p: [0, 0.088, 0.112] });
        f.add(rbox(0.02, 0.03, 0.018, 6e-3), "paint.accent", { p: [0, 0.04, 0.045] });
        f.mark("prop", [0, 0.088, 0.12]);
      }
    }
  },
  // ================================================================ guideCoach
  guideCoach: {
    desc: "Guide / coach NPC, 1.7 m: fitness coach (whistle, headband, stopwatch), chef instructor (whites, toque, spoon), tour guide (flag on a stick) or teacher (glasses, pointer stick); handR holds the pointer prop, tip at `pointer`, speech bubble at `speech`",
    category: "characters",
    tags: ["npc", "coach", "trainer", "teacher", "guide", "instructor", "chef", "tutor", "lesson"],
    variants: ["fitnessCoach", "chefInstructor", "tourGuide", "teacher"],
    slots: { skin: "skin.mid", hair: "hair.black", outfit: "paint.secondary", accent: "paint.accent" },
    anchors: ["handL", "handR", "head", "pointer", "speech", "bubble", "overhead"],
    budget: "character",
    states: { pose: poseState(["present", "idle", "explain", "point", "wave", "holdUp", "cheer"], TALK), expression: exprState("happy") },
    gallery: {
      chef: { variant: "chefInstructor", seed: 2, state: { pose: "explain" } },
      tour: { variant: "tourGuide", seed: 6, state: { pose: "holdUp", expression: "delighted" } },
      teacher: { variant: "teacher", seed: 10, state: { pose: "point", expression: "neutral" } }
    },
    build(c) {
      const v = c.variant;
      const pick = pickOf(c.rnd);
      const outfit = c.slot("outfit");
      const R = npc(c, {
        hairStyle: v === "chefInstructor" ? "crop" : v === "tourGuide" ? pick(["ponytail", "short"]) : v === "teacher" ? pick(["bob", "bun", "short", "bald"]) : pick(["ponytail", "crop", "short"]),
        top: v === "chefInstructor" ? "cotton" : v === "teacher" ? "#8a6a4a" : outfit,
        topStyle: "long",
        accent: v === "teacher" ? "#8a6a4a" : v === "tourGuide" ? outfit : v === "chefInstructor" ? "cotton" : "paint.white",
        bottom: v === "fitnessCoach" ? outfit : v === "chefInstructor" ? "#3a3c44" : v === "tourGuide" ? "#b9a27e" : "#3a3c44",
        bottomStyle: "trousers",
        shoes: v === "fitnessCoach" ? "plastic.white" : v === "teacher" ? "leather" : "rubber.black",
        build: 0.5,
        expressions: ["happy", "neutral", "delighted", "thinking"]
      });
      const h = gear(c.b, R, "neck", "hat");
      const sp = gear(c.b, R, "spine", "kit");
      const [rx, ry, rz] = R.head;
      h.mark("speech", [R.hc[0] + rx * 2.4, R.hc[1] + ry * 1.5, R.hc[2]]);
      const pres = TALK.present;
      if (v === "fitnessCoach") {
        h.add(lathe([[rx * 1.05, R.hc[1] + ry * 0.28], [rx * 1.14, R.hc[1] + ry * 0.31], [rx * 1.17, R.hc[1] + ry * 0.42], [rx * 1.13, R.hc[1] + ry * 0.53], [rx * 1.04, R.hc[1] + ry * 0.56], [rx * 1, R.hc[1] + ry * 0.56], [rx * 1.01, R.hc[1] + ry * 0.28], [rx * 1.05, R.hc[1] + ry * 0.28]], 18, 50).scale(1, 1, rz / rx), c.m("accent"));
        h.add(lathe([[rx * 1.165, R.hc[1] + ry * 0.4], [rx * 1.175, R.hc[1] + ry * 0.405], [rx * 1.175, R.hc[1] + ry * 0.445], [rx * 1.165, R.hc[1] + ry * 0.45]], 18, 40).scale(1, 1, rz / rx), "paint.white");
        const T = R.torsoTop;
        const zf = R.tr * 0.68;
        const w = R.tr / (0.108 * R.H);
        const root = nodeOf(c.b);
        const onJoint = (j) => new B(findNode(root, j));
        const shoeWhite = M("plastic.white", "satin");
        for (const side of ["L", "R"]) {
          const s = side === "L" ? 1 : -1;
          const ar = 0.034 * R.H * w;
          onJoint(`upperArm${side}`).add(bx(0.01, R.upperArm * 0.95, 0.016), "paint.white", { p: [s * ar * 1, -R.upperArm * 0.5, 0], r: [0, 0, s * 0.08] });
          const fr = 0.029 * R.H * w;
          onJoint(`lowerArm${side}`).add(bx(0.01, R.lowerArm * 0.8, 0.014), "paint.white", { p: [s * fr * 0.93, -R.lowerArm * 0.42, 0], r: [0, 0, s * 0.1] });
          const tr = 0.05 * R.H * w;
          onJoint(`upperLeg${side}`).add(bx(0.01, R.thigh * 0.95, 0.016), shoeWhite, { p: [s * tr * 0.9, -R.thigh * 0.5, 0], r: [0, 0, s * 0.13] });
          const sr = 0.039 * R.H * w;
          onJoint(`lowerLeg${side}`).add(bx(0.01, R.shin * 0.78, 0.014), shoeWhite, { p: [s * sr * 0.92, -R.shin * 0.42, 0], r: [0, 0, s * 0.1] });
        }
        sp.add(bx(8e-3, T * 0.95, 6e-3), "paint.white", { p: [0, T * 0.5, zf * 0.97 + 4e-3] });
        sp.add(sweep([[-0.07, T * 1, 0.03], [-0.06, T * 0.8, zf * 0.92], [0, T * 0.6, zf + 0.012], [0.06, T * 0.8, zf * 0.92], [0.07, T * 1, 0.03]], 9e-3, { seg: 12, radial: 4 }), "paint.accent");
        const wh = sp.at({ p: [0, T * 0.55, zf + 0.025], r: [0.25, 0, 0] });
        wh.add(rbox(0.04, 0.03, 0.062, 0.01), "metal.chrome", { p: [0, -0.012, 0] });
        wh.add(cyl(0.021, 0.04, 10).rotateZ(Math.PI / 2), "metal.chrome", { p: [0.02, -0.022, -0.014] });
        wh.add(torus(8e-3, 25e-4, 4, 8), "metal.chrome", { p: [0, 6e-3, -0.018] });
        const f = fist(c.b, R, "R", "prop", [0, 0, 1]);
        f.add(cyl(0.032, 0.016, 14), "paint.accent", { r: [Math.PI / 2, 0, 0], p: [0, 0.03, 8e-3] });
        f.add(disc(0.025, 14), "glow.screen", { p: [0, 0.03, 0.0255], r: [Math.PI / 2, 0, 0] });
        f.add(cyl(6e-3, 0.012, 6), "metal.chrome", { p: [0, 0.062, 0] });
        f.mark("pointer", [0, 0.03, 0.02]);
        const cb = fistWorldFrame(c.b, R, TALK.present, "L", "clipboard").at({ p: [0.012, -0.125, 0.025], r: [0, Math.PI / 2, 0] });
        cb.add(rbox(0.23, 0.31, 8e-3, 6e-3), "wood.mid", { p: [0, 0, 0] });
        cb.add(bx(0.2, 0.25, 3e-3), "paper.white", { p: [0, -0.02, 5e-3] });
        for (let i = 0; i < 5; i++) cb.add(bx(0.14 - i % 2 * 0.04, 6e-3, 2e-3), "ink", { p: [-0.02, 0.06 - i * 0.035, 68e-4] });
        cb.add(rbox(0.08, 0.03, 0.016, 5e-3), "metal.chrome", { p: [0, 0.145, 6e-3] });
      } else if (v === "chefInstructor") {
        toque(h, R, "cotton", 1.3);
        scarf(sp, R, "fabric.primary", "fabric.primary");
        for (const s of [-1, 1]) for (let i = 0; i < 3; i++) sp.add(sphere(0.01, 6, 3), "paint.dark", { p: [s * 0.045, R.torsoTop * (0.3 + i * 0.18), R.tr * 0.64 * 0.97 + 4e-3] });
        const f = fist(c.b, R, "R", "prop", armDir(pres, "R", [-0.3, 0.75, 0.6]));
        f.add(rod([0, -0.13, 0], [0, 0.19, 0], 0.014, 0.012, 8), "wood.light");
        f.add(sphere(0.015, 6, 4), "wood.light", { p: [0, -0.13, 0] });
        f.add(ellipsoid(0.048, 0.068, 0.02, 10, 6), "wood.light", { p: [0, 0.25, 6e-3] });
        f.add(ellipsoid(0.038, 0.054, 6e-3, 10, 4), "wood.mid", { p: [0, 0.25, 0.022] });
        f.mark("pointer", [0, 0.32, 0]);
      } else if (v === "tourGuide") {
        capPeak(h, R, outfit, outfit);
        shirtFront(sp, R, "paint.white", 0.3);
        badge(sp, R, "paint.white", 1, 0.06, 0.08, 0.55);
        const f = fist(c.b, R, "R", "prop", armDir(TALK.holdUp, "R", [0, 1, 0]));
        f.add(rod([0, -0.4, 0], [0, 0.98, 0], 9e-3, 8e-3, 8), "metal.chrome");
        f.add(sphere(0.018, 10, 8), c.m("accent"), { p: [0, 0.99, 0] });
        f.add(sphere(0.011, 8, 6), "rubber.black", { p: [0, -0.4, 0] });
        const flag = extrude(
          (() => {
            const s = new Shape();
            s.moveTo(0, 0);
            for (let i = 1; i <= 10; i++) s.lineTo(0.03 * i, 2e-3 * i);
            s.quadraticCurveTo(0.26, -0.09, 0.3, -0.2);
            for (let i = 9; i >= 0; i--) s.lineTo(0.03 * i, -0.2);
            s.closePath();
            return s;
          })(),
          4e-3,
          // flutter: two soft waves along the fly, growing away from the pole
          { bevel: 15e-4, bevelSegs: 1, curveSegs: 8, warp: (q) => q.z += 0.035 * Math.sin(q.x * 21) * Math.min(1, q.x / 0.08) }
        );
        f.add(flag, c.m("accent"), { p: [8e-3, 0.96, 0], r: [0, 0, 0] });
        f.mark("pointer", [0, 1, 0]);
      } else {
        glasses(h, R, "ink");
        shirtFront(sp, R, "#e8dcc0", 0.36);
        const f = fist(c.b, R, "R", "prop", [0, -0.5, 0.86]);
        f.add(rod([0, -0.08, 0], [0, 0.62, 0], 9e-3, 65e-4, 8), "wood.mid");
        f.add(rod([0, -0.08, 0], [0, 0.06, 0], 0.011, 0.011, 8), "rubber.black");
        f.add(sphere(0.012, 8, 6), "paint.primary", { p: [0, 0.625, 0] });
        f.mark("pointer", [0, 0.63, 0]);
        badge(sp, R, c.m("accent"), 1, 0.04, 0.04, 0.62);
      }
    }
  },
  // ================================================================ curator
  curator: {
    desc: "Museum curator / guide NPC, 1.7 m: navy jacket with lighter trousers, white cuffs, a light waistcoat, tie, pocket square, glasses and a lanyard ID badge; holds a 20 x 14 cm tablet tilted up in handL while handR presents exhibits",
    category: "characters",
    tags: ["npc", "curator", "museum", "guide", "docent", "restorer", "suit", "gallery"],
    slots: { skin: "skin.light", hair: "hair.grey", suit: "fabric.dark", trousers: "fabric.dark", tie: "fabric.velvet", vest: "fabric.light" },
    anchors: ["handL", "handR", "head", "bubble", "overhead"],
    budget: "character",
    states: { pose: poseState(["present", "idle", "explain", "point", "wave"], CURATE), expression: exprState("happy") },
    gallery: { explain: { seed: 5, state: { pose: "explain", expression: "thinking" } } },
    build(c) {
      const pick = pickOf(c.rnd);
      const suit = c.m("suit");
      const hairStyle = pick(["short", "bald", "bun", "bob"]);
      const hair = c.overridden("hair") ? c.slot("hair") : pick(["hair.grey", "hair.grey", "hair.black", "hair.brown"]);
      const R = npc(c, {
        hairStyle,
        hair,
        top: suit,
        topStyle: "long",
        // white shirt cuffs and lighter trousers break up the suit
        accent: "cotton",
        bottom: c.m("trousers", "#4b5168"),
        shoes: "leather",
        build: 0.4,
        expressions: ["happy", "neutral", "thinking", "surprised"]
      });
      const sp = gear(c.b, R, "spine", "suit");
      const T = R.torsoTop;
      const zf = R.tr * 0.68;
      const vest = c.m("vest", "#b9ad94");
      const vz = (y) => R.tr * torsoR(R, y) * 0.68;
      sp.add(frontPanel(R, T * 0.02, T * 0.8, (t) => t < 0.6 ? 0.075 : 0.075 - 0.055 * (t - 0.6) / 0.4, 4e-3), doubleSided(vest));
      for (let i = 0; i < 4; i++) sp.add(sphere(6e-3, 5, 3), "metal.brass", { p: [0, T * (0.1 + i * 0.12), vz(T * (0.1 + i * 0.12)) + 9e-3] });
      sp.add(frontPanel(R, T * 0.78, T * 1, (t) => 0.02 + 0.03 * t, 5e-3, 3), doubleSided("cotton"));
      const tie = new Shape();
      tie.moveTo(-0.012, 0);
      tie.lineTo(0.012, 0);
      tie.lineTo(0.02, -T * 0.2);
      tie.lineTo(-0.02, -T * 0.2);
      tie.closePath();
      sp.add(extrude(tie, 5e-3, { bevel: 15e-4, bevelSegs: 1 }), c.m("tie"), { p: [0, T * 0.99, vz(T * 0.95) + 0.01], r: [-0.12, 0, 0] });
      sp.add(rbox(0.032, 0.026, 0.014, 5e-3), c.m("tie"), { p: [0, T * 0.98, vz(T * 0.95) + 8e-3] });
      for (const s of [-1, 1]) sp.add(rbox(0.04, T * 0.55, 0.01, 4e-3), suit, { p: [s * 0.085, T * 0.68, zf * 0.95], r: [-0.1, s * 0.35, s * 0.32] });
      const ps = sp.at({ p: [R.tr * 0.52, T * 0.7, zf * 0.86 + 4e-3], r: [0, 0.5, 0] });
      ps.add(bx(0.05, 6e-3, 0.012), suit, { p: [0, -2e-3, 0] });
      for (const k of [-1, 0, 1]) ps.add(bx(0.016, 0.026, 5e-3), "paint.accent", { p: [k * 0.014, 0.012 + (k === 0 ? 6e-3 : 0), 2e-3], r: [0, 0, k * -0.5 + Math.PI / 4] });
      sp.add(sweep([[-0.06, T * 1.02, -0.01], [-0.05, T * 0.8, zf * 0.98 + 0.012], [-0.012, T * 0.5, vz(T * 0.5) + 0.02], [0.012, T * 0.5, vz(T * 0.5) + 0.02], [0.05, T * 0.8, zf * 0.98 + 0.012], [0.06, T * 1.02, -0.01]], 4e-3, { seg: 14, radial: 4 }), "paint.accent");
      const id = sp.at({ p: [0, T * 0.42, vz(T * 0.42) + 0.024], r: [-0.12, 0, 0] });
      id.add(rbox(0.042, 0.062, 5e-3, 4e-3), "paint.white");
      id.add(bx(0.043, 0.014, 6e-3), "paint.accent", { p: [0, 0.022, 0] });
      id.add(bx(0.016, 0.02, 6e-3), "skin.mid", { p: [-8e-3, 0, 0] });
      id.add(bx(0.022, 6e-3, 6e-3), "ink", { p: [4e-3, -0.019, 0] });
      const gl = gear(c.b, R, "neck", "glasses");
      glasses(gl, R, "metal.gold");
      if (hairStyle !== "bald") fringe(gl, R, hair, c.rnd() < 0.5 ? 1 : -1);
      const pz = CURATE.present;
      const f = fist(c.b, R, "L", "tablet", armDir(pz, "L", [0, 0.75, -0.66]), armDir(pz, "L", [1, 0, 0])).at({ p: [-0.075, 0.05, 0.02] });
      f.add(rbox(0.209, 0.149, 0.01, 5e-3), "plastic.white");
      f.add(bx(0.17, 0.11, 2e-3), "plastic.dark", { p: [0, 0, -55e-4] });
      f.add(bx(0.18, 0.12, 2e-3), "glow.screen", { p: [0, 0, 55e-4] });
      f.add(bx(0.07, 0.05, 2e-3), "paint.white", { p: [-0.045, 0.02, 68e-4] });
      f.add(ellipsoid(0.011, 0.024, 8e-3, 6, 4), R.skin ?? "skin.light", { p: [0.093, 4e-3, 0.011], r: [0, 0, 0.3] });
      for (let i = 0; i < 3; i++) f.add(ellipsoid(0.01, 9e-3, 7e-3, 5, 3), R.skin ?? "skin.light", { p: [0.09, 0.03 - i * 0.02, -0.011] });
    }
  },
  // ================================================================ opponentAthlete
  opponentAthlete: {
    desc: "Opponent athlete NPC, 1.75 m, team-coloured kit: tennis (racket), football keeper (gloves), hockey goalie (helmet cage, pads, stick), baseball pitcher (cap, glove, ball), curling (broom), or a 9 cm foosball figure on its rod (axle); handR holds the gear, `tip` on the business end",
    category: "characters",
    tags: ["npc", "athlete", "opponent", "sport", "tennis", "goalkeeper", "goalie", "hockey", "pitcher", "baseball", "curling", "foosball", "rival"],
    variants: ["tennis", "keeper", "goalie", "pitcher", "curling", "foosball"],
    slots: { skin: "skin.tan", hair: "hair.black", team: "paint.primary", trim: "paint.white" },
    anchors: ["handR", "head"],
    budget: "character",
    states: {
      pose: {
        desc: "ready (sport stance), action (swing / dive / windup / sweep), idle, celebrate",
        default: "ready",
        values: ["ready", "action", "idle", "celebrate"],
        apply: (o, v, api) => {
          const map = {
            ready: { tennis: "ready", keeper: "keeperReady", goalie: "ready", pitcher: "ready", curling: "sweep" },
            action: { tennis: "swing", keeper: "celebrate", goalie: "swing", pitcher: "windup", curling: "sweep" }
          };
          applyPose(o, map[String(v)]?.[api.variant] ?? String(v), ATHLETE);
        }
      },
      expression: exprState("neutral")
    },
    gallery: {
      keeper: { variant: "keeper", seed: 3 },
      goalie: { variant: "goalie", seed: 4, slots: { team: "paint.secondary" } },
      pitcher: { variant: "pitcher", seed: 5, state: { pose: "action" } },
      curling: { variant: "curling", seed: 6, slots: { team: "paint.secondary" } },
      foosball: { variant: "foosball" },
      swing: { seed: 8, state: { pose: "action", expression: "angry" } }
    },
    build(c) {
      const v = c.variant;
      const team = c.m("team");
      const trim = c.m("trim");
      if (v === "foosball") {
        const b = c.b;
        b.add(lathe([[0, 0.034], [0.011, 0.036], [0.015, 0.05], [0.017, 0.066], [0.013, 0.076], [0, 0.077]], 16, 50).scale(1, 1, 0.75), team);
        b.add(lathe([[0.0112, 0.05], [0.0155, 0.053], [0.0162, 0.058], [0.0118, 0.06]], 16, 50).scale(1, 1, 0.75), trim);
        b.add(rbox(0.024, 0.03, 0.012, 4e-3), "paint.white", { p: [0, 0.024, 0] });
        b.add(rbox(0.026, 0.012, 0.024, 4e-3), "paint.dark", { p: [0, 6e-3, 4e-3] });
        b.add(sphere(0.012, 14, 10), M(c.slot("skin")), { p: [0, 0.088, 0] });
        b.add(sphere(0.0125, 14, 6).scale(1, 0.75, 1), M(c.slot("hair")), { p: [0, 0.091, -1e-3] });
        for (const s of [-1, 1]) {
          b.add(sphere(18e-4, 6, 4), "ink", { p: [s * 45e-4, 0.089, 0.0112] });
          b.add(ellipsoid(5e-3, 0.012, 6e-3, 8, 6), team, { p: [s * 0.017, 0.062, 0], r: [0, 0, s * 0.15] });
        }
        b.add(rod([-0.06, 0.066, 0], [0.06, 0.066, 0], 55e-4, 55e-4, 12), "metal.chrome");
        for (const s of [-1, 1]) b.add(cyl(75e-4, 8e-3, 12).rotateZ(Math.PI / 2), "metal.chrome", { p: [s * 0.064, 0.066, 0] });
        b.mark("axle", [0, 0.066, 0], [0, Math.PI / 2, 0]);
        b.mark("handR", [-0.02, 0.055, 0]);
        b.mark("head", [0, 0.088, 0]);
        b.mark("tip", [0, 6e-3, 0.016]);
        return;
      }
      const pick = pickOf(c.rnd);
      const R = npc(c, {
        hairStyle: v === "goalie" || v === "pitcher" || v === "curling" ? "crop" : pick(["short", "ponytail", "crop", "curly"]),
        top: v === "pitcher" ? "paint.white" : team,
        topStyle: v === "keeper" || v === "goalie" || v === "curling" ? "long" : "tee",
        accent: v === "keeper" ? trim : v === "goalie" ? trim : void 0,
        bottom: v === "pitcher" ? "paint.white" : v === "tennis" ? trim : v === "curling" || v === "goalie" ? "fabric.dark" : "#26272c",
        bottomStyle: v === "tennis" || v === "keeper" ? "shorts" : "trousers",
        shoes: v === "tennis" || v === "keeper" ? "plastic.white" : "rubber.black",
        build: 0.6,
        height: 1.86,
        hairMode: v === "goalie" ? "none" : "full",
        noEars: v === "goalie",
        noTorso: v === "goalie",
        expressions: ["neutral", "angry", "happy", "surprised"]
      });
      const sp = gear(c.b, R, "spine", "kit");
      const h = gear(c.b, R, "neck", "hat");
      const [rx, ry, rz] = R.head;
      if (v !== "tennis" && v !== "goalie") sp.add(torsoShell(R, 1.02, 0.6, 0.68, 18, false), v === "pitcher" ? team : trim);
      const ready = ATHLETE.ready;
      if (v === "tennis") {
        h.add(lathe([[rx * 1.06, R.hc[1] + ry * 0.3], [rx * 1.1, R.hc[1] + ry * 0.34], [rx * 1.1, R.hc[1] + ry * 0.5], [rx * 1.05, R.hc[1] + ry * 0.54], [rx * 1.05 * 0.97, R.hc[1] + ry * 0.54], [rx * 1.06 * 0.97, R.hc[1] + ry * 0.3], [rx * 1.06, R.hc[1] + ry * 0.3]], 16, 50).scale(1, 1, rz / rx), team);
        sp.add(torsoShell(R, 1.02, 0, 0.08, 18, false), team);
        racketProp(fist(c.b, R, "R", "racket", armDir(ready, "R", [-0.3, 0.75, 0.6]), armDir(ready, "R", [1, 0, 0])), team, "rubber.grip", "paint.white");
      } else if (v === "keeper") {
        for (const s of ["L", "R"]) {
          const g = fist(c.b, R, s, "glove", [0, 1, 0]);
          const lime = M(13037626, "satin");
          const m = s === "L" ? -1 : 1;
          g.add(rbox(0.05, 0.12, 0.12, 0.018), lime, { p: [0, -0.03, 0.01] });
          g.add(bx(0.054, 0.1, 0.1), "plastic.dark", { p: [m * 4e-3, -0.035, 0.01] });
          for (let i = 0; i < 4; i++) g.add(ellipsoid(0.021, 0.045 - Math.abs(i - 1.5) * 6e-3, 0.014, 6, 4), lime, { p: [0, -0.12 + Math.abs(i - 1.5) * 6e-3, -0.032 + i * 0.029] });
          g.add(ellipsoid(0.02, 0.038, 0.016, 6, 4), lime, { p: [m * 0.025, -0.03, 0.08], r: [0.5, 0, m * -0.5] });
          g.add(rbox(0.07, 0.05, 0.13, 0.02), c.m("team"), { p: [0, 0.05, 0.01] });
          g.add(bx(0.072, 0.014, 0.132), "paint.white", { p: [0, 0.035, 0.01] });
        }
        const wl = R.tr / (0.108 * R.H);
        const sr = 0.039 * R.H * wl;
        const L0 = R.shin - 0.025 * R.H;
        const shinR = (y) => {
          const t = Math.min(1, Math.max(0, (0.01 * R.H - y) / L0));
          return sr * (1.02 - 0.3 * t + 0.1 * bump(t, 0.04, 0.14) + 0.07 * bump(t, 0.35, 0.2));
        };
        for (const s of ["L", "R"]) {
          const l = gear(c.b, R, s === "L" ? "lowerLegL" : "lowerLegR", "sock");
          const ys = [-R.shin * 0.1, -R.shin * 0.45, -R.shin * 0.76];
          l.add(sweep([[0, ys[0], -3e-3 * R.H], [0, ys[1], -6e-3 * R.H], [0, ys[2], -3e-3 * R.H]], (t) => shinR(ys[0] + (ys[2] - ys[0]) * t) * 1.07 + 2e-3, { seg: 6, radial: 8, caps: true }), trim);
          l.add(sweep([[0, ys[0] - 0.012, -3e-3 * R.H], [0, ys[0] - 0.035, -4e-3 * R.H]], () => shinR(ys[0] - 0.02) * 1.1 + 3e-3, { seg: 1, radial: 8, caps: true }), team);
        }
        c.b.mark("tip", [0, 1.2, 0.3]);
      } else if (v === "goalie") {
        h.add(crown(R, 1.16, 1.75, 14), "plastic.white");
        h.add(lathe([[rx * 1.2, R.hc[1] + ry * 0.35], [rx * 1.24, R.hc[1] + ry * 0.4], [rx * 1.24, R.hc[1] + ry * 0.55], [rx * 1.2, R.hc[1] + ry * 0.6], [rx * 1.2 * 0.97, R.hc[1] + ry * 0.6], [rx * 1.2 * 0.97, R.hc[1] + ry * 0.35], [rx * 1.2, R.hc[1] + ry * 0.35]], 14, 40).scale(1, 1, rz / rx), team);
        const z0 = rz * 1.05;
        for (let i = -2; i <= 2; i++) h.add(rod([i * rx * 0.25, R.hc[1] - ry * 0.85, z0 * 1.02], [i * rx * 0.25, R.hc[1] + ry * 0.25, z0 * 1.08], 45e-4, 45e-4, 4), "metal.dark");
        for (let j = 0; j < 4; j++) {
          const y = R.hc[1] - ry * 0.8 + j * ry * 0.33;
          h.add(sweep([[-rx * 0.85, y, z0 * 0.6], [0, y, z0 * 1.08], [rx * 0.85, y, z0 * 0.6]], 45e-4, { seg: 6, radial: 4, caps: false }), "metal.dark");
        }
        h.add(sweep([[-rx * 1, R.hc[1] + ry * 0.28, z0 * 0.45], [-rx * 0.6, R.hc[1] + ry * 0.3, z0 * 1], [rx * 0.6, R.hc[1] + ry * 0.3, z0 * 1], [rx * 1, R.hc[1] + ry * 0.28, z0 * 0.45]], () => [ry * 0.14, 8e-3], { seg: 10, radial: 4 }), "plastic.dark");
        h.add(sweep([[-rx * 0.95, R.hc[1] - ry * 0.9, z0 * 0.5], [0, R.hc[1] - ry * 0.95, z0 * 1.04], [rx * 0.95, R.hc[1] - ry * 0.9, z0 * 0.5]], () => [0.012, 0.012], { seg: 8, radial: 4 }), "plastic.dark");
        sp.add(torsoShell(R, 1.12, -0.12, 0.98, 14), team);
        sp.add(torsoShell(R, 1.14, 0.55, 0.66, 14, false), trim);
        for (const s of ["L", "R"]) {
          const k = s === "L" ? 1 : -1;
          const l = gear(c.b, R, s === "L" ? "lowerLegL" : "lowerLegR", "pad");
          l.add(rbox(0.25, R.shin * 0.98, 0.08, 0.02), "plastic.white", { p: [k * 0.03, -R.shin * 0.5 + 0.01, 0.075] });
          for (const f of [0.3, 0.55, 0.8]) l.add(bx(0.235, 0.022, 0.012), team, { p: [k * 0.03, -R.shin * f, 0.118] });
          l.add(bx(0.03, R.shin * 0.9, 0.012), team, { p: [k * 0.03, -R.shin * 0.5, 0.119] });
          const u = gear(c.b, R, s === "L" ? "upperLegL" : "upperLegR", "pad");
          u.add(rbox(0.25, R.thigh * 0.6, 0.08, 0.02), "plastic.white", { p: [k * 0.03, -R.thigh * 0.68, 0.075] });
          u.add(bx(0.235, 0.022, 0.012), team, { p: [k * 0.03, -R.thigh * 0.62, 0.118] });
        }
        const gl = fist(c.b, R, "L", "catcher", [0, 1, 0]);
        gl.add(ellipsoid(0.15, 0.18, 0.07, 12, 8), "plastic.white", { p: [0.03, 0, 0.04] });
        gl.add(ellipsoid(0.12, 0.15, 0.025, 10, 6), team, { p: [0.03, 0, 0.1] });
        gl.add(rbox(0.13, 0.1, 0.12, 0.03), team, { p: [0, -0.12, 0] });
        const bl = gear(c.b, R, "handR", "blocker");
        bl.add(rbox(0.05, 0.39, 0.25, 0.02), "plastic.white", { p: [-0.055, -0.01, 0] });
        bl.add(bx(0.052, 0.04, 0.255), team, { p: [-0.055, 0.12, 0] });
        bl.add(bx(0.052, 0.04, 0.255), team, { p: [-0.055, -0.14, 0] });
        const st = fistWorldFrame(c.b, R, ready, "R", "stick");
        const ph = fistWorld(R, ready, "R");
        const heel = new Vector3(-0.04, 0.03, ph.z + 0.55);
        const d = heel.clone().sub(ph);
        const top = d.clone().multiplyScalar(-0.22);
        const mid = d.clone().multiplyScalar(0.55);
        const lv = (v2) => [v2.x, v2.y, v2.z];
        st.add(rod(lv(top), lv(mid), 0.015, 0.015, 6), "wood.light");
        st.add(rod(lv(top), lv(top.clone().lerp(mid, 0.2)), 0.018, 0.018, 6), "rubber.black");
        st.add(sweep([lv(mid), lv(d)], () => [0.032, 0.013], { seg: 1, radial: 4, caps: true }), "wood.dark");
        st.add(rbox(0.4, 0.024, 0.085, 0.01), "wood.dark", { p: [d.x + 0.19, d.y - 0.012, d.z + 0.03], r: [0, -0.15, 0] });
        st.add(bx(0.2, 0.026, 0.087), "paint.white", { p: [d.x + 0.25, d.y - 0.012, d.z + 0.04], r: [0, -0.15, 0] });
        st.mark("tip", [d.x + 0.3, d.y, d.z + 0.05]);
      } else if (v === "pitcher") {
        capPeak(h, R, team, team);
        for (let i = 0; i < 4; i++) sp.add(sphere(7e-3, 6, 4), team, { p: [0, R.torsoTop * (0.2 + i * 0.2), R.tr * 0.64 * 0.98] });
        const gl = fist(c.b, R, "L", "glove", [0, 1, 0]);
        const tan = M(12088378, "satin");
        gl.add(ellipsoid(0.08, 0.125, 0.05, 14, 10), tan, { p: [0, -0.02, 0.025] });
        gl.add(ellipsoid(0.034, 0.065, 0.032, 8, 6), tan, { p: [-0.058, 0, 0.045], r: [0, 0, 0.5] });
        gl.add(ellipsoid(0.05, 0.05, 0.012, 10, 6), M(5911584, "satin"), { p: [-0.02, 0.07, 0.06] });
        gl.add(ellipsoid(0.082, 0.04, 0.052, 12, 6), M(8014374, "satin"), { p: [0, 0.075, 0.02] });
        const bf = fist(c.b, R, "R", "ball", [0, 1, 0]);
        bf.add(sphere(0.045, 14, 10), "paint.white", { p: [0, -0.02, 0.055] });
        bf.add(torus(0.045, 35e-4, 4, 20), "paint.primary", { p: [0, -0.02, 0.055], r: [0.5, 0.3, 0] });
        bf.mark("tip", [0, -0.02, 0.055]);
      } else {
        beanie(h, R, team, trim);
        const front = 1.25;
        const hipH = R.shin + 0.012 + R.thigh * Math.cos(front);
        let sw = {
          r: { spine: [0.5, 0, 0], neck: [-0.45, 0, 0], upperLegL: [-front, 0, 0.12], lowerLegL: [front, 0, 0], upperLegR: [0.72, 0, -0.06], lowerLegR: [0.7, 0, 0] },
          drop: R.hipY - hipH
        };
        const head = new Vector3(-0.12, 0.05, 1.05);
        const gripR = new Vector3(-0.1, hipH + 0.08, 0.5);
        const ax = gripR.clone().sub(head).normalize();
        const gripL = gripR.clone().add(ax.clone().multiplyScalar(0.36));
        sw = reach(R, sw, "R", [gripR.x, gripR.y, gripR.z], [-1, 0.2, -0.3]);
        sw = reach(R, sw, "L", [gripL.x, gripL.y, gripL.z], [1, 0.3, -0.3]);
        c.b.p.g.userData.poses = { sweep: sw };
        const fw = fistWorld(R, sw, "R");
        const bf = fistWorldFrame(c.b, R, sw, "R", "broom");
        const rel = (v2) => [v2.x - fw.x, v2.y - fw.y, v2.z - fw.z];
        const top = gripL.clone().add(ax.clone().multiplyScalar(0.22));
        bf.add(rod(rel(head.clone().add(ax.clone().multiplyScalar(0.04))), rel(top), 0.014, 0.014, 10), "plastic.dark");
        bf.add(sphere(0.016, 8, 6), "rubber.black", { p: rel(top) });
        bf.add(rbox(0.46, 0.06, 0.085, 0.018), team, { p: rel(head.clone().add(new Vector3(0, 0.012, 0))) });
        bf.add(rbox(0.48, 0.03, 0.095, 0.012), "fabric.dark", { p: rel(new Vector3(head.x, 0.016, head.z)) });
        bf.add(rbox(0.05, 0.05, 0.05, 0.012), "plastic.dark", { p: rel(head.clone().add(new Vector3(0, 0.05, -0.01))) });
        bf.mark("tip", rel(new Vector3(head.x, 0, head.z)));
        const stn = c.b.part("stone", { p: [0.12, 0, 1.38] });
        stn.add(lathe([[1e-3, 0], [0.11, 4e-3], [0.145, 0.04], [0.145, 0.075], [0.12, 0.11], [1e-3, 0.112]], 18, 50), M(9080726, "satin"));
        stn.add(lathe([[0.143, 0.05], [0.148, 0.052], [0.148, 0.064], [0.143, 0.066]], 18, 40), trim);
        stn.add(sweep([[0, 0.11, -0.04], [0, 0.15, -0.02], [0, 0.155, 0.06], [0, 0.135, 0.1]], 0.014, { seg: 8, radial: 6, caps: "round" }), team);
      }
    }
  },
  // ================================================================ wizardOpponent
  wizardOpponent: {
    desc: "Wizard opponent NPC, 1.7 m (2.1 m with hat): long robe with gold trim, pointed hat, beard, glowing wand in handR (tip), glowing aura ring on the floor (aura state 0..1); poses idle / cast / channel / block",
    category: "characters",
    tags: ["npc", "wizard", "mage", "sorcerer", "spell", "duel", "magic", "fantasy", "opponent"],
    slots: { skin: "skin.light", robe: "fabric.dark", trim: "metal.gold", beard: "hair.grey", glow: "glow.interact" },
    anchors: ["handR", "head", "tip", "aura"],
    budget: "character",
    states: {
      pose: {
        desc: "cast, idle, channel (arms up, rising aura rings), block",
        default: "cast",
        values: ["cast", "idle", "channel", "block"],
        apply: (o, v) => {
          applyPose(o, String(v), WIZARD);
          showPart(o.getObjectByName("auraRise"), v === "channel");
        }
      },
      aura: {
        desc: "magic aura intensity 0..1 (0 hides it)",
        default: 0.7,
        range: [0, 1],
        apply: (o, v) => {
          const a = o.getObjectByName("aura");
          if (!a) return;
          const t = Math.max(0, Math.min(1, Number(v)));
          a.visible = t > 0.01;
          a.scale.set(0.6 + 0.4 * t, 0.4 + 0.6 * t, 0.6 + 0.4 * t);
        }
      },
      expression: exprState("angry")
    },
    gallery: { idle: { state: { pose: "idle", aura: 0, expression: "neutral" } }, channel: { slots: { robe: "fabric.velvet" }, state: { pose: "channel", expression: "surprised" } } },
    build(c) {
      const robe = c.m("robe");
      const trim = c.m("trim");
      const R = npc(c, { hairStyle: "long", hairMode: "none", hair: c.slot("beard"), top: robe, topStyle: "long", accent: trim, bottom: robe, shoes: "leather", build: 0.4, noThighs: true, noShins: true, noShoes: true, expressions: ["angry", "neutral", "surprised", "happy"] });
      const hp = gear(c.b, R, "hips", "robe");
      const top = 0.06 * R.H;
      const bot = 0.012 - R.pelvisY;
      const robeR = (th, v) => {
        const flare = R.pr * (1 + 0.62 * v ** 1.6);
        const fold = 1 + 0.07 * v * Math.cos(th * 8);
        return [Math.cos(th) * flare * fold, Math.sin(th) * flare * fold * 0.85];
      };
      hp.add(
        surface(32, 6, (u, v) => {
          const th = u * Math.PI * 2;
          const [x, z] = robeR(th, v);
          return [x, top + (bot - top) * v, z];
        }, { closedU: true }),
        doubleSided(robe)
      );
      const hem = [];
      for (let i = 0; i < 32; i++) {
        const th = -(i / 32) * Math.PI * 2;
        const [x, z] = robeR(th, 0.97);
        const k = 1 + 0.012 / Math.hypot(x, z);
        hem.push([x * k, bot + 0.035, z * k]);
      }
      hp.add(sweep(hem, () => [9e-3, 0.03], { closed: true, seg: 32, radial: 4 }), trim);
      const by = 0.035 * R.H;
      const br = R.pr * 1.04;
      const rope = [];
      for (let i = 0; i < 24; i++) {
        const a2 = i / 24 * Math.PI * 2;
        rope.push([Math.sin(a2) * br, by, Math.cos(a2) * br * 0.74]);
      }
      hp.add(sweep(rope, 9e-3, { closed: true, seg: 16, radial: 4 }), trim);
      const knot = [br * 0.35, by, br * 0.74 * 0.94];
      hp.add(sphere(0.018, 6, 4), trim, { p: knot });
      for (const [dx, len] of [[0, 0.3], [0.03, 0.24]]) {
        const e = [knot[0] + dx, by - len, knot[2] + 0.035];
        hp.add(sweep([knot, [knot[0] + dx * 0.5, by - len * 0.5, knot[2] + 0.03], e], 7e-3, { seg: 6, radial: 5 }), trim);
        hp.add(lathe([[0, -0.065], [0.018, -0.06], [0.016, -0.02], [4e-3, 0]], 8, 40), trim, { p: e });
      }
      for (const side of ["L", "R"]) {
        const sl = gear(c.b, R, side === "L" ? "lowerArmL" : "lowerArmR", "sleeve");
        sl.add(lathe([[0.09, -R.lowerArm * 0.6], [0.112, -R.lowerArm * 0.92], [0.12, -R.lowerArm * 0.9], [0.1, -R.lowerArm * 0.55], [0.082, -0.02], [0.075, 0.02]], 12, 50), doubleSided(robe));
        sl.add(lathe([[0.114, -R.lowerArm * 0.93], [0.125, -R.lowerArm * 0.92], [0.125, -R.lowerArm * 0.88], [0.121, -R.lowerArm * 0.86]], 12, 40), trim);
      }
      const h = gear(c.b, R, "neck", "hat");
      const [rx, ry, rz] = R.head;
      coneHat(h, R, robe, robe, { h: 0.44, brim: 2, bend: 0.14, base: 0.4 });
      h.add(lathe([[rx * 1.13, R.hc[1] + ry * 0.42], [rx * 1.16, R.hc[1] + ry * 0.45], [rx * 1.08, R.hc[1] + ry * 0.62], [rx * 1.04, R.hc[1] + ry * 0.62]], 24, 40), trim);
      const beard = c.slot("beard");
      h.add(sweep([[0, R.hc[1] - ry * 0.45, rz * 0.82], [0, R.hc[1] - ry * 1.05, rz * 0.82], [0, R.hc[1] - ry * 1.7, rz * 0.95]], (t) => [rx * (0.62 - 0.5 * t), rz * (0.3 - 0.18 * t)], { seg: 6, radial: 10, caps: ["round", "round"] }), beard);
      h.add(lathe([[rx * 1.06, R.hc[1] - ry * 0.4], [rx * 1.12, R.hc[1] + ry * 0.05], [rx * 1.1, R.hc[1] + ry * 0.45]], 14, 40, Math.PI * 0.62, Math.PI * 1.76).scale(1, 1, rz / rx), doubleSided(beard));
      h.add(surface(6, 3, (u, v) => {
        const a2 = Math.PI * (1.15 + u * 0.7);
        return [R.hc[0] + Math.cos(a2) * rx * 1.08, R.hc[1] - ry * 0.2 - v * ry * 1.3, R.hc[2] + Math.sin(a2) * rz * 1 - v * rz * 0.15];
      }), doubleSided(beard));
      for (const s of [-1, 1]) h.add(ellipsoid(rx * 0.25, ry * 0.08, rz * 0.12, 8, 4), beard, { p: [s * rx * 0.22, R.hc[1] - ry * 0.36, rz * 0.9], r: [0, 0, s * -0.3] });
      wandProp(fist(c.b, R, "R", "wand", [0, -0.8, 0.6]), "wood.dark", c.m("glow"));
      const a = c.b.part("aura");
      a.add(torus(0.55, 0.022, 4, 24), c.m("glow"), { r: [Math.PI / 2, 0, 0], p: [0, 0.022, 0] });
      a.add(torus(0.44, 0.012, 3, 24), c.m("glow"), { r: [Math.PI / 2, 0, 0], p: [0, 0.013, 0] });
      const rise = a.part("auraRise");
      rise.add(torus(0.5, 0.012, 3, 20), c.m("glow"), { r: [Math.PI / 2, 0, 0], p: [0, 0.55, 0] });
      rise.add(torus(0.42, 9e-3, 3, 18), c.m("glow"), { r: [Math.PI / 2, 0, 0], p: [0, 1.05, 0] });
      for (let i = 0; i < 7; i++) {
        const t = i / 7 * Math.PI * 2;
        a.add(faceted(sphere(0.016, 4, 2)), c.m("glow"), { p: [Math.cos(t) * 0.55, 0.036 + i * 37 % 3 * 6e-3, Math.sin(t) * 0.55], r: [0.4 * i, 0.7 * i, 0] });
      }
    }
  },
  // ================================================================ knight
  knight: {
    desc: "Knight / soldier NPC, 1.7 m: knight in full plate (cuirass, pauldrons, cuisses, knee cops, greaves, sabatons) with tabard, great helm, sword in handR and kite shield on the left arm, or an archer with hood, leather vest, quiver on a chest strap and a longbow in handL; poses guard / idle / attack / draw",
    category: "characters",
    tags: ["npc", "knight", "soldier", "archer", "medieval", "castle", "guard", "enemy", "armour", "sword", "bow"],
    variants: ["knight", "archer"],
    slots: { skin: "skin.light", hair: "hair.brown", steel: "metal.steel", tabard: "paint.primary", leather: "leather", trim: "metal.gold" },
    anchors: ["handR", "handL", "head"],
    budget: "character",
    states: {
      pose: {
        desc: "guard, idle (archer: bow held up in front), attack, draw (archer)",
        default: "guard",
        values: ["guard", "idle", "attack", "draw"],
        apply: (o, v, api) => {
          applyPose(o, String(v), api.variant === "archer" ? ARCHER : KNIGHT);
          const drawn = v === "draw" || v === "attack";
          showPart(o.getObjectByName("gear:handL:stringRest"), !drawn);
          showPart(o.getObjectByName("gear:handL:stringDrawn"), drawn);
        }
      },
      expression: exprState("angry")
    },
    gallery: { attack: { seed: 3, state: { pose: "attack" } }, archer: { variant: "archer", seed: 4, state: { pose: "draw" } }, archerIdle: { variant: "archer", seed: 9, slots: { tabard: "paint.secondary" }, state: { pose: "idle", expression: "neutral" } } },
    build(c) {
      const knight = c.variant === "knight";
      const steel = c.m("steel");
      const tabard = c.m("tabard");
      const leather = c.m("leather");
      const trim = c.m("trim");
      const R = npc(c, {
        hairStyle: knight ? "bald" : "short",
        top: knight ? M(8159369, "iron") : M(8363848, "cloth"),
        topStyle: "long",
        accent: knight ? steel : leather,
        bottom: knight ? M(7040888, "iron") : "#2b2622",
        shoes: knight ? steel : leather,
        build: 0.7,
        hairMode: "none",
        noEars: true,
        noTorso: true,
        noShins: knight,
        noShoes: knight,
        noThighs: knight,
        expressions: ["angry", "neutral", "surprised"]
      });
      const sp = gear(c.b, R, "spine", "armour");
      const h = gear(c.b, R, "neck", "helm");
      const T = R.torsoTop;
      const H = R.H;
      const w = R.tr / (0.108 * H);
      const [rx, ry, rz] = R.head;
      if (knight) {
        sp.add(torsoShell(R, 1.08, -0.12, 0.98, 14), steel);
        for (const s of [1, -1]) sp.add(rbox(R.tr * 1.05, T * 0.95, 0.012, 5e-3), tabard, { p: [0, T * 0.33, s * (R.tr * 0.64 * 1.1 + 6e-3)], r: [s * -0.04, 0, 0] });
        sp.add(bx(0.03, 0.13, 8e-3), trim, { p: [0, T * 0.5, R.tr * 0.64 * 1.1 + 0.014] });
        sp.add(bx(0.1, 0.03, 8e-3), trim, { p: [0, T * 0.55, R.tr * 0.64 * 1.1 + 0.014] });
        belt(gear(c.b, R, "hips", "belt"), R, leather, trim);
        const gamb = M(4864556, "cloth");
        for (const s of ["L", "R"]) {
          const k = s === "L" ? 1 : -1;
          const ua = gear(c.b, R, s === "L" ? "upperArmL" : "upperArmR", "pauldron");
          ua.add(sphere(0.085, 10, 5).scale(1, 0.75, 1), steel, { p: [k * 0.015, 0, 0] });
          ua.add(torus(0.085, 7e-3, 4, 12).rotateX(Math.PI / 2), trim, { p: [k * 0.015, -0.01, 0] });
          for (let i = 0; i < 4; i++) {
            const a = -0.8 + i / 3 * 1.6;
            ua.add(sphere(65e-4, 4, 3), "metal.brass", { p: [k * 0.015 + k * Math.cos(a) * 0.075, -0.025, Math.sin(a) * 0.075] });
          }
          const la = gear(c.b, R, s === "L" ? "lowerArmL" : "lowerArmR", "vambrace");
          la.add(lathe([[0.04, -R.lowerArm * 0.95], [0.046, -R.lowerArm * 0.85], [0.042, -0.04], [0.036, -0.02]], 10, 40), steel);
          la.add(lathe([[0.036, -0.045], [0.043, -0.03], [0.043, 0.012], [0.034, 0.025]], 10, 40), gamb);
          const tr = 0.05 * H * w;
          const ul = gear(c.b, R, s === "L" ? "upperLegL" : "upperLegR", "cuisse");
          ul.add(lathe([[tr * 0.9, -R.thigh * 0.95], [tr * 0.98, -R.thigh * 0.92], [tr * 1.12, -R.thigh * 0.5], [tr * 1.16, 0.01 * H], [tr * 1.02, 0.03 * H]], 10, 40).scale(1, 1, 0.95), steel);
          ul.add(lathe([[tr * 1.18, -R.thigh * 0.2], [tr * 1.2, -R.thigh * 0.18], [tr * 1.2, -R.thigh * 0.14], [tr * 1.17, -R.thigh * 0.12]], 10, 40), trim);
          const ll = gear(c.b, R, s === "L" ? "lowerLegL" : "lowerLegR", "greave");
          ll.add(sphere(0.06, 8, 5).scale(1, 0.9, 0.85), steel, { p: [0, 0, 0.022] });
          ll.add(lathe([[0.05, -0.045], [0.061, -0.03], [0.061, 0.035], [0.05, 0.05]], 10, 40), gamb);
          ll.add(lathe([[0.046, -R.shin + 0.05], [0.054, -R.shin * 0.75], [0.058, -R.shin * 0.45], [0.054, -0.05], [0.046, 0.02]], 10, 40), steel);
          ll.add(bx(0.012, R.shin * 0.8, 0.012), trim, { p: [0, -R.shin * 0.48, 0.056] });
          const fy = -R.shin + 2e-3;
          const shoe = sphere(1, 10, 5);
          deform(shoe, (q) => {
            const y = q.y < 0 ? q.y * 0.25 : q.y * (1 - 0.45 * Math.max(0, q.z));
            q.set(q.x * 0.037 * H * (1 - 0.15 * Math.max(0, -q.z)), y * 0.038 * H, q.z * 0.084 * H);
          });
          ll.add(shoe, steel, { p: [0, fy + 0.013 * H, 0.03 * H] });
          for (const f of [0.35, 0.6]) ll.add(bx(0.06, 8e-3, 0.012), M(4869461, "metal"), { p: [0, fy + 0.03 * H - f * 0.012 * H, 0.03 * H + f * 0.065 * H], r: [0.5, 0, 0] });
          ll.add(bx(0.068, 0.012, 0.15), "rubber.black", { p: [0, fy + 6e-3, 0.03 * H] });
        }
        sp.add(lathe([[R.tr * 0.5, T * 1], [R.tr * 0.62, T * 1.04], [R.tr * 0.5, T * 1.12], [R.tr * 0.4, T * 1.12]], 14, 40).scale(1, 1, 0.8), gamb);
        for (const s of [-1, 1]) for (let i = 0; i < 4; i++) sp.add(sphere(7e-3, 5, 3), "metal.brass", { p: [s * R.tr * 0.78, T * (0.15 + i * 0.2), R.tr * 0.64 * 0.85 + 0.012] });
        h.add(lathe([[0, R.hc[1] + ry * 1.12], [rx * 0.7, R.hc[1] + ry * 1], [rx * 1.08, R.hc[1] + ry * 0.55], [rx * 1.14, R.hc[1]], [rx * 1.1, R.hc[1] - ry * 0.7], [rx * 0.95, R.hc[1] - ry * 1.12], [rx * 0.8, R.hc[1] - ry * 1.14]].reverse(), 16, 45).scale(1, 1, rz / rx), steel);
        for (const s of [-1, 1]) h.add(bx(rx * 0.55, 0.018, 0.03), "ink", { p: [s * rx * 0.36, R.hc[1] + ry * 0.05, rz * 1.05], r: [0, s * 0.35, 0] });
        h.add(bx(0.02, ry * 1.9, 0.03), trim, { p: [0, R.hc[1] - ry * 0.05, rz * 1.1] });
        h.add(sweep([[0, R.hc[1] + ry * 1.08, 0.02], [0, R.hc[1] + ry * 1.4, -0.05], [0, R.hc[1] + ry * 1.3, -0.2], [0, R.hc[1] + ry * 0.8, -0.28]], (t) => 0.035 * (1 - 0.6 * t) + 0.01, { seg: 8, radial: 6 }), tabard);
        swordProp(fist(c.b, R, "R", "sword", [0, -0.1, 1]), M(14672872, "satin"), leather, trim);
        const shield = new Shape();
        shield.moveTo(-0.2, 0.18);
        shield.quadraticCurveTo(0, 0.24, 0.2, 0.18);
        shield.quadraticCurveTo(0.21, -0.15, 0, -0.42);
        shield.quadraticCurveTo(-0.21, -0.15, -0.2, 0.18);
        const sh = gear(c.b, R, "lowerArmL", "shield").at({ p: [0.075, -R.lowerArm * 0.55, 0], r: [0, Math.PI / 2, 0] });
        sh.add(extrude(shield, 0.02, { bevel: 8e-3, bevelSegs: 1, curveSegs: 6, warp: (q) => q.z += -0.25 * (q.x * q.x) }), tabard);
        sh.add(extrude(shield, 0.012, { bevel: 4e-3, bevelSegs: 1, curveSegs: 6, warp: (q) => q.z += -0.25 * (q.x * q.x) - 0.012 }).scale(1.06, 1.05, 1), steel);
        sh.add(bx(0.035, 0.42, 0.012), trim, { p: [0, -0.06, 0.02] });
        sh.add(bx(0.3, 0.035, 0.012), trim, { p: [0, 0.06, 0.018] });
      } else {
        sp.add(torsoShell(R, 1.11, -0.12, 0.86, 14), leather);
        sp.add(torsoShell(R, 1.05, 0.84, 1, 14), M(8363848, "cloth"));
        belt(gear(c.b, R, "hips", "belt"), R, leather, trim);
        h.add(crown(R, 1.18, 1.95, 14, 0.75), doubleSided(tabard));
        sp.add(rbox(R.tr * 1.7, T * 0.95, 0.016, 8e-3), tabard, { p: [0, T * 0.5, -R.tr * 0.64 * 1.12 - 0.01], r: [0.08, 0, 0] });
        const zq = -R.tr * 0.64 * 1.12 - 0.075;
        const q = sp.at({ p: [-0.06, T * 0.62, zq], r: [0.12, 0, 0.42] });
        q.add(cyl(0.05, 0.45, 12, 0.055), M(11039807, "satin"), { p: [0, -0.24, 0] });
        for (const y of [-0.2, 0.18]) q.add(torus(0.054, 6e-3, 4, 12).rotateX(Math.PI / 2), trim, { p: [0, y, 0] });
        for (let i = 0; i < 4; i++) {
          const x = (i % 2 - 0.5) * 0.04;
          const z = (i < 2 ? -1 : 1) * 0.016;
          q.add(rod([x, 0.15, z], [x, 0.36, z], 45e-4, 45e-4, 5), "wood.light");
          for (const r of [0, Math.PI / 2]) q.add(bx(4e-3, 0.075, 0.03), "paint.primary", { p: [x, 0.33, z], r: [0, r, 0] });
        }
        const strap = [];
        for (let i = 0; i <= 6; i++) {
          const t = i / 6;
          const y = T * (0.98 - 0.85 * t);
          const x = R.tr * (0.45 - 1.15 * t);
          const r = R.tr * torsoR(R, y) * 1.11 + 8e-3;
          const ph = Math.asin(Math.max(-0.95, Math.min(0.95, x / r)));
          strap.push([Math.sin(ph) * r, y, Math.cos(ph) * (R.tr * torsoR(R, y) * 1.11 * 0.68 + 8e-3)]);
        }
        strap.unshift([R.tr * 0.42, T * 1.04, -0.02]);
        strap.unshift([0.06, T * 0.82, zq + 0.03]);
        sp.add(sweep(strap, () => [0.02, 4e-3], { seg: 16, radial: 4 }), M(4008476, "cloth"));
        sp.add(torus(0.014, 4e-3, 4, 8), trim, { p: strap[5] });
        let draw = { r: { spine: [0, -0.55, 0], neck: [0, 0.5, 0], upperLegL: [-0.12, 0, 0.1], upperLegR: [0.1, 0, -0.1] } };
        const bowDir = [0.04, 0.02, 1];
        const [bu, bl] = armIK([void 0, draw.r.spine], bowDir, bowDir);
        draw = { r: { ...draw.r, upperArmL: bu, lowerArmL: bl } };
        const chin = [-0.035, R.o.neck[1] + R.hc[1] - R.head[1] * 0.75, R.head[2] * 0.55];
        draw = reach(R, draw, "R", chin, [-0.8, 0.25, -1]);
        c.b.p.g.userData.poses = { draw, attack: draw };
        const gripW = fistWorld(R, draw, "L");
        const nock = fistWorld(R, draw, "R").sub(gripW);
        const bw = fistWorldFrame(c.b, R, draw, "L", "bow");
        const tipZ = -0.11;
        const pts = [];
        for (let i = 0; i <= 10; i++) {
          const y = -0.7 + 1.4 * i / 10;
          pts.push([0, y, tipZ * (y / 0.7) ** 2]);
        }
        bw.add(sweep(pts, (t) => 0.014 * (1 - 0.55 * Math.abs(t - 0.5) * 2) + 4e-3, { seg: 14, radial: 5, caps: "round" }), "wood.mid");
        bw.add(rbox(0.032, 0.12, 0.034, 0.01), leather, { p: [0, 0, 0] });
        for (const y of [-0.7, 0.7]) bw.add(sphere(8e-3, 5, 3), "wood.dark", { p: [0, y, tipZ] });
        const strC = M(15788760, "satin");
        fistWorldFrame(c.b, R, draw, "L", "stringRest").add(rod([0, -0.7, tipZ], [0, 0.7, tipZ], 32e-4, 32e-4, 4), strC);
        const sd = fistWorldFrame(c.b, R, draw, "L", "stringDrawn");
        const nk = [nock.x, nock.y + 0.012, nock.z + 0.02];
        const tipsZ = tipZ + 0.03;
        sd.add(rod([0, -0.69, tipsZ], nk, 32e-4, 32e-4, 4), strC);
        sd.add(rod([0, 0.69, tipsZ], nk, 32e-4, 32e-4, 4), strC);
        const ad = new Vector3(0.012 - nk[0], 0.03 - nk[1], 0.02 - nk[2]).normalize();
        const tip = [0.012 + ad.x * 0.1, 0.03 + ad.y * 0.1, 0.02 + ad.z * 0.1];
        sd.add(rod(nk, tip, 4e-3, 4e-3, 5), "wood.light");
        const hd = sd.at({ p: tip, r: alongY([ad.x, ad.y, ad.z]) });
        hd.add(lathe([[0, 0], [9e-3, 4e-3], [0, 0.04]], 6, 0), "metal.steel");
        const fl = sd.at({ p: [nk[0] + ad.x * 0.06, nk[1] + ad.y * 0.06, nk[2] + ad.z * 0.06], r: alongY([ad.x, ad.y, ad.z]) });
        for (const r of [0, Math.PI * 0.67, Math.PI * 1.33]) fl.add(bx(2e-3, 0.07, 0.022), "paint.primary", { p: [Math.cos(r) * 9e-3, 0, Math.sin(r) * 9e-3], r: [0, -r, 0] });
        h.add(crown(R, 1.26, 1.18, 14), steel);
        h.add(lathe([[rx * 1.18, R.hc[1] + ry * 0.36], [rx * 1.62, R.hc[1] + ry * 0.2], [rx * 1.6, R.hc[1] + ry * 0.26], [rx * 1.18, R.hc[1] + ry * 0.46]], 18, 40).scale(1, 1, rz / rx), steel);
        h.add(lathe([[rx * 1.2, R.hc[1] + ry * 0.44], [rx * 1.25, R.hc[1] + ry * 0.47], [rx * 1.22, R.hc[1] + ry * 0.56], [rx * 1.17, R.hc[1] + ry * 0.56]], 18, 40).scale(1, 1, rz / rx), trim);
        const brL = gear(c.b, R, "lowerArmL", "bracer");
        brL.add(lathe([[0.034, -R.lowerArm * 0.92], [0.04, -R.lowerArm * 0.85], [0.042, -R.lowerArm * 0.3], [0.036, -R.lowerArm * 0.22]], 10, 40), steel);
      }
    }
  },
  // ================================================================ patrolGuard
  patrolGuard: {
    desc: "Security guard NPC, 1.7 m: light-blue shirt with navy epaulettes and trousers, peaked cap with silver badge, chest badge, radio, tan duty belt with holster and cuffs; flashlight in handR with a soft fading 0.5 m light cone (part `beam`, light state; no shadow; size / bounds include the beam, userData.figureSize is the body alone); eye anchor for view checks, flashlight anchor at the lens (+Z = beam)",
    category: "characters",
    tags: ["npc", "guard", "security", "patrol", "police", "heist", "stealth", "flashlight", "enemy"],
    slots: { skin: "skin.mid", hair: "hair.black", uniform: "fabric.dark", shirt: "fabric.light", trim: "metal.chrome", beam: "glow.warm" },
    anchors: ["eye", "flashlight", "handR", "head"],
    budget: "character",
    states: {
      pose: poseState(["patrol", "idle", "alert", "point"], {
        patrol: { r: { upperArmR: [-0.7, 0, -0.1], lowerArmR: [-0.5, 0, 0], upperArmL: [0.05, 0, 0.12], lowerArmL: [-0.2, 0, 0] } },
        alert: { r: { upperArmR: [-0.95, 0, -0.18], lowerArmR: [-0.75, 0.25, 0], upperArmL: [-0.3, 0, 0.2], lowerArmL: [-1.1, 0, 0], spine: [0, -0.25, 0], neck: [0.2, -0.08, 0], upperLegL: [-0.2, 0, 0.05], upperLegR: [0.15, 0, -0.05] } }
      }),
      light: {
        desc: "flashlight on / off (hides the beam and lens glow)",
        default: true,
        apply: (o, v) => {
          for (const n of ["beam", "lensGlow"]) {
            const p = o.getObjectByName(n);
            if (p) {
              p.visible = !!v;
              p.scale.setScalar(v ? 1 : 1e-4);
            }
          }
          const bm = o.getObjectByName("beam");
          if (bm) {
            const sc = bm.scale.x;
            bm.scale.setScalar(1e-4);
            o.updateMatrixWorld(true);
            o.userData.figureSize = new Box3().setFromObject(o, true).getSize(new Vector3());
            bm.scale.setScalar(sc);
            o.updateMatrixWorld(true);
          }
          bm?.traverse((m) => {
            const mesh = m;
            if (!mesh.isMesh) return;
            mesh.castShadow = false;
            mesh.receiveShadow = false;
            mesh.customDepthMaterial = NO_SHADOW;
            mesh.customDistanceMaterial = NO_SHADOW;
          });
        }
      },
      expression: exprState("neutral")
    },
    gallery: { alert: { seed: 4, state: { pose: "alert", expression: "surprised" } }, off: { seed: 7, state: { pose: "idle", light: false } } },
    build(c) {
      const uni = c.m("uniform");
      const shirt = c.m("shirt", "#b8cfe6");
      const trim = c.m("trim");
      const R = npc(c, { hairStyle: "crop", top: shirt, topStyle: "long", accent: shirt, bottom: uni, shoes: "rubber.black", build: 0.7, expressions: ["neutral", "surprised", "angry"] });
      const [rx, ry, rz] = R.head;
      const h = gear(c.b, R, "neck", "cap");
      const y0 = R.hc[1] + ry * 0.36;
      const k = 1.17;
      h.add(lathe([[rx * k, y0], [rx * (k + 0.03), y0 + 5e-3], [rx * (k + 0.05), y0 + ry * 0.36], [rx * (k - 0.02), y0 + ry * 0.4]], 16, 40).scale(1, 1, rz / rx), uni);
      h.add(lathe([[rx * 1, y0 + ry * 0.36], [rx * 1.42, y0 + ry * 0.55], [rx * 1.44, y0 + ry * 0.6], [rx * 1.3, y0 + ry * 0.66], [0, y0 + ry * 0.68]], 16, 40).scale(1, 1, rz / rx), uni);
      h.add(lathe([[rx * (k + 0.03), y0 + 4e-3], [rx * (k + 0.05), y0 + 8e-3], [rx * (k + 0.05), y0 + 0.03], [rx * (k + 0.03), y0 + 0.034]], 16, 40).scale(1, 1, rz / rx), "lacquer.black");
      h.add(ellipsoid(rx * 0.85, 7e-3, rz * 0.5, 12, 4), "lacquer.black", { p: [0, y0 + 6e-3, rz * 1.12], r: [-0.12, 0, 0] });
      h.add(bx(0.04, 0.045, 8e-3), trim, { p: [0, y0 + ry * 0.26, rz * 1.2] });
      const sp = gear(c.b, R, "spine", "kit");
      const T = R.torsoTop;
      const zf = R.tr * 0.68;
      const bd = sp.at({ p: [R.tr * 0.42, T * 0.68, zf * 0.92 + 8e-3], r: [-0.06, 0.45, 0] });
      const star = new Shape();
      for (let i = 0; i < 10; i++) {
        const a = i / 10 * Math.PI * 2;
        const r = i % 2 ? 0.014 : 0.03;
        if (i === 0) star.moveTo(Math.sin(a) * r, Math.cos(a) * r);
        else star.lineTo(Math.sin(a) * r, Math.cos(a) * r);
      }
      star.closePath();
      bd.add(extrude(star, 4e-3, { bevel: 15e-4, bevelSegs: 1 }), "metal.chrome");
      sp.add(bx(0.06, 0.014, 6e-3), "metal.chrome", { p: [-R.tr * 0.42, T * 0.78, zf * 0.9 + 6e-3], r: [0, -0.45, 0] });
      for (const s of [-1, 1]) sp.add(bx(0.075, 0.03, 8e-3), M(10336468, "cloth"), { p: [s * R.tr * 0.42, T * 0.6, zf * 0.92 + 3e-3], r: [0, s * 0.45, 0] });
      const rd = sp.at({ p: [-R.tr * 0.48, T * 0.84, zf * 0.82 + 0.022], r: [0, -0.5, 0] });
      rd.add(rbox(0.05, 0.085, 0.03, 7e-3), "plastic.dark");
      rd.add(rod([0.012, 0.04, 0], [0.012, 0.13, 0], 5e-3, 35e-4, 6), "rubber.black");
      for (let i = 0; i < 3; i++) rd.add(bx(0.03, 4e-3, 4e-3), "metal.chrome", { p: [0, -0.015 + i * 0.01, 0.015] });
      rd.add(sphere(5e-3, 6, 4), "glow.ok", { p: [-0.013, 0.03, 0.015] });
      for (const s of [-1, 1]) {
        const ep = sp.at({ p: [s * R.tr * 0.78, T * 1, 0], r: [0, 0, -s * 0.28] });
        ep.add(rbox(0.1, 0.014, 0.11, 5e-3), uni);
        ep.add(bx(0.012, 0.016, 0.112), trim, { p: [s * 0.035, 1e-3, 0] });
        ep.add(sphere(8e-3, 6, 4), trim, { p: [-s * 0.035, 9e-3, 0] });
      }
      const tie = new Shape();
      tie.moveTo(-0.012, 0);
      tie.lineTo(0.012, 0);
      tie.lineTo(0.02, -T * 0.42);
      tie.lineTo(0, -T * 0.47);
      tie.lineTo(-0.02, -T * 0.42);
      tie.closePath();
      sp.add(extrude(tie, 5e-3, { bevel: 15e-4, bevelSegs: 1 }), uni, { p: [0, T * 0.99, zf * 0.96 + 0.01], r: [-0.12, 0, 0] });
      const bh = gear(c.b, R, "hips", "belt");
      belt(bh, R, "leather", "metal.chrome");
      bh.add(rbox(0.06, 0.13, 0.05, 0.012), "leather", { p: [-R.pr * 1, -5e-3 * R.H, 0], r: [0, -1.2, 0] });
      bh.add(rbox(0.035, 0.05, 0.04, 8e-3), "rubber.black", { p: [-R.pr * 1.02, 0.045 * R.H, 0.01], r: [0, -1.2, 0] });
      bh.add(bx(0.07, 0.05, 0.035), "leather", { p: [R.pr * 0.95, 0.03 * R.H, 0.03], r: [0, 1.1, 0] });
      bh.add(torus(0.015, 3e-3, 4, 10), "metal.chrome", { p: [R.pr * 0.7, 0.012 * R.H, R.pr * 0.6], r: [0, 0.8, 0] });
      const f = fist(c.b, R, "R", "flashlight", [0, -0.98, -0.1]).at({ p: [0, -0.035, 0] });
      flashlightProp(f, "metal.dark", M(16774084, "lit"), "metal.chrome");
      f.part("lensGlow").add(disc(0.022, 14), c.m("beam"), { p: [0, 0.173, 0] });
      const beam = f.part("beam");
      const cone = lathe([[0.024, 0.175], [0.05, 0.3], [0.1, 0.5], [0.15, 0.675]], 16, 0);
      tint(cone, (_x, y) => 0.6 * Math.max(0, 1 - (y - 0.175) / 0.5) ** 1.5);
      beam.add(cone, beamMat(c.slot("beam")));
    }
  },
  // ================================================================ zombie
  zombie: {
    desc: "Zombie NPC, 1.7 m: grey-green skin, sunken eyes, moaning mouth, torn shirt and ripped trousers; seeded looks; poses shamble / reach / idle; head is the hit target",
    category: "characters",
    tags: ["npc", "zombie", "undead", "monster", "horror", "enemy", "halloween", "target", "wave"],
    slots: { skin: "skin.light", top: "fabric.secondary", bottom: "fabric.denim" },
    anchors: ["head", "handL", "handR"],
    budget: "character",
    states: {
      pose: {
        desc: "shamble, reach, idle (the gait state adds a hunch or a dragging leg on top)",
        default: "shamble",
        values: ["shamble", "reach", "idle"],
        apply: (o, v) => {
          o.userData.zPose = String(v);
          zombiePose(o);
        }
      },
      gait: {
        desc: "auto (seeded), upright, hunch (bent spine) or drag (right leg trails behind)",
        default: "auto",
        values: ["auto", "upright", "hunch", "drag"],
        apply: (o, v) => {
          o.userData.zGait = String(v);
          zombiePose(o);
        }
      },
      expression: exprState("surprised")
    },
    gallery: { look2: { seed: 12, state: { pose: "reach", expression: "angry", gait: "hunch" } }, look3: { seed: 29, state: { pose: "idle", expression: "sad", gait: "drag" } } },
    build(c) {
      c.b.p.g.userData.zAuto = ["upright", "hunch", "drag"][Math.floor(rng(c.seed + 77)() * 3) % 3];
      zombieBuild(c);
    }
  },
  // ================================================================ hiker
  hiker: {
    desc: "Stranded hiker NPC, 1.7 m: bright jacket, beanie, 45 cm backpack with a bedroll, trekking pole, boots and a chest harness; the hoisted pose shows a yellow rescue strop round the chest whose straps meet at a carabiner above the head (`winchHook`); poses wave / idle / hoisted / sit",
    category: "characters",
    tags: ["npc", "hiker", "stranded", "rescue", "backpacker", "trekker", "mountain", "helicopter"],
    slots: { skin: "skin.tan", hair: "hair.auburn", jacket: "paint.primary", pack: "fabric.dark", trim: "fabric.dark", strop: "paint.accent" },
    anchors: ["winchHook", "handL", "handR", "head"],
    budget: "character",
    states: {
      pose: {
        desc: "wave, idle, hoisted (arms up, rescue strop on), sit",
        default: "wave",
        values: ["wave", "idle", "hoisted", "sit"],
        apply: (o, v) => {
          applyPose(o, String(v), HIKER);
          const st = o.getObjectByName("gear:spine:strop");
          showPart(st, v === "hoisted");
          showPart(o.getObjectByName("gear:handL:pole"), v !== "hoisted" && v !== "sit");
        }
      },
      expression: exprState("surprised")
    },
    gallery: { hoisted: { seed: 4, state: { pose: "hoisted", expression: "happy" } } },
    build(c) {
      const R = npc(c, { hairStyle: "crop", hairMode: "none", top: "fabric.dark", topStyle: "jacket", accent: c.slot("jacket"), bottom: "#6b7a45", shoes: "leather", build: 0.55, expressions: ["surprised", "happy", "sad"] });
      beanie(gear(c.b, R, "neck", "hat"), R, c.m("trim"), c.m("jacket"));
      const sp = gear(c.b, R, "spine", "pack");
      const T = R.torsoTop;
      const H = R.H;
      const zb = -R.tr * 0.66 + 4e-3;
      const pw = R.tr * 1.35;
      const ph = 0.45;
      const pd = 0.2;
      const pc = T * 0.42;
      const pack = c.m("pack");
      const ptrim = M(14840874, "cloth");
      sp.add(rbox(pw, ph, pd, 0.04), pack, { p: [0, pc, zb - pd / 2] });
      sp.add(rbox(pw * 1.02, 0.09, pd * 1.04, 0.03), ptrim, { p: [0, pc + ph / 2 - 0.035, zb - pd / 2] });
      sp.add(rbox(pw * 0.7, ph * 0.38, 0.06, 0.02), pack, { p: [0, pc - ph * 0.15, zb - pd + 0.012] });
      sp.add(bx(pw * 0.72, 0.02, 0.064), ptrim, { p: [0, pc - ph * 0.15 + ph * 0.19, zb - pd + 0.012] });
      const ry0 = pc + ph / 2 + 0.06;
      sp.add(rod([-pw * 0.55, ry0, 0], [pw * 0.55, ry0, 0], 0.06, 0.06, 10), M(4161494, "cloth"), { p: [0, 0, zb - pd / 2] });
      for (const s of [-1, 1]) sp.add(torus(0.062, 6e-3, 4, 10), "fabric.dark", { p: [s * pw * 0.3, ry0, zb - pd / 2], r: [0, Math.PI / 2, 0] });
      for (const s of [-1, 1]) {
        const x = s * R.tr * 0.42;
        sp.add(sweep([[x, T * 0.86, zb - 0.01], [x, T * 1, -0.01], [x * 1.05, T * 0.86, R.tr * 0.62], [x * 1.12, T * 0.4, R.tr * 0.6]], () => [0.026, 7e-3], { seg: 10, radial: 4 }), "fabric.dark");
      }
      sp.add(torsoShell(R, 1.06, 0.5, 0.56, 14, false), "paint.accent");
      const zr = R.tr * torsoR(R, T * 0.58) * 1.06 * 0.64 + 3e-3;
      sp.add(torus(0.024, 55e-4, 5, 12), "metal.steel", { p: [0, T * 0.58, zr] });
      belt(gear(c.b, R, "hips", "belt"), R, "paint.accent", "metal.steel");
      const st = gear(c.b, R, "spine", "strop");
      const strop = c.m("strop", "#f2c230");
      const by = T * 0.74;
      const br = R.tr * torsoR(R, by) * 1.08 + 0.012;
      st.add(lathe([[br, by - 0.03], [br + 0.012, by - 0.02], [br + 0.012, by + 0.02], [br, by + 0.03]], 12, 40).scale(1, 1, 0.7), strop);
      const lift = 0.12;
      const neckY = R.o.neck[1] - R.o.spine[1];
      const headTop = neckY + R.hc[1] + R.head[1];
      const spineW = R.o.spine[1] + lift;
      let hoist = { r: { neck: [-0.25, 0, 0], upperLegL: [-0.4, 0, 0.06], lowerLegL: [0.75, 0, 0], upperLegR: [0.08, 0, -0.04], lowerLegR: [0.4, 0, 0] }, drop: -lift };
      for (const sd of ["L", "R"]) {
        const sx = sd === "L" ? 1 : -1;
        hoist = reach(R, hoist, sd, [sx * 0.075, spineW + headTop + 0.07, 0.035], [sx * 1, -0.2, 0.3]);
      }
      c.b.p.g.userData.poses = { hoisted: hoist };
      const hook = [0, headTop + 0.24, 0];
      for (const s of [-1, 1]) {
        const f = fistWorld(R, hoist, s > 0 ? "L" : "R");
        const fp = [f.x, f.y - spineW, f.z - 0.012];
        st.add(
          sweep([[s * 0.16, by, 0], [s * 0.17, neckY + 0.02, 0], [s * 0.15, neckY + R.hc[1], 0], [fp[0] + s * 0.01, fp[1] - 0.06, fp[2] * 0.5], fp, [fp[0] * 0.6, fp[1] + 0.07, fp[2] * 0.4], [s * 0.014, hook[1] - 0.04, 0]], () => [6e-3, 0.024], { seg: 10, radial: 4 }),
          strop
        );
      }
      st.add(sweep([[0, hook[1] + 0.08, 0], [0, hook[1] + 0.62, 0]], 8e-3, { seg: 1, radial: 5, caps: true }), M(14208952, "cloth"));
      st.add(torus(1, 7e-3, 4, 10).scale(0.024, 0.045, 1), M(14840874, "metal"), { p: [0, hook[1] - 0.012, 0] });
      st.add(bx(0.01, 0.03, 0.01), "metal.steel", { p: [0.014, hook[1] - 0.014, 0] });
      st.add(torus(0.026, 65e-4, 4, 10), "metal.steel", { p: [0, hook[1] + 0.058, 0], r: [0, Math.PI / 2, 0] });
      st.add(rod([0, hook[1] + 0.03, 0], [0, hook[1] + 0.034, 0], 8e-3, 8e-3, 6), "metal.steel");
      st.mark("winchHook", [0, hook[1] + 0.06, 0], [-Math.PI / 2, 0, 0]);
      const w = R.tr / (0.108 * H);
      for (const side of ["L", "R"]) {
        const l = gear(c.b, R, side === "L" ? "lowerLegL" : "lowerLegR", "boot");
        const sr = 0.039 * H * w;
        l.add(lathe([[sr * 0.86, -R.shin + 0.035 * H], [sr * 1.08, -R.shin + 0.05 * H], [sr * 1.12, -R.shin + 0.09 * H], [sr * 0.95, -R.shin + 0.1 * H]], 10, 40), "leather");
        l.add(lathe([[sr * 1.1, -R.shin + 0.08 * H], [sr * 1.14, -R.shin + 0.085 * H], [sr * 1.14, -R.shin + 0.095 * H], [sr * 1.1, -R.shin + 0.1 * H]], 10, 40), M(13119534, "cloth"));
        l.add(bx(0.07, 0.02, 0.165), "rubber.black", { p: [0, -R.shin + 6e-3, 0.032 * H] });
      }
      const wv = HIKER.wave;
      const hp = fistWorld(R, wv, "L");
      const pf = fistWorldFrame(c.b, R, wv, "L", "pole");
      const foot = [0.06, -hp.y + 0.022, 0.12];
      pf.add(rod([-foot[0] * 0.12, 0.12, -foot[2] * 0.12], foot, 65e-4, 6e-3, 6), M(4161494, "metal"));
      pf.add(rod([-foot[0] * 0.12, 0.12, -foot[2] * 0.12], [0, -0.06, 0], 0.015, 0.014, 6), "rubber.black");
      pf.add(torus(0.02, 4e-3, 4, 10), "paint.accent", { p: [-foot[0] * 0.12, 0.13, -foot[2] * 0.12], r: [0, Math.PI / 2, 0] });
      pf.add(cyl(0.04, 8e-3, 10, 0.03), "rubber.black", { p: [foot[0] * 0.9, foot[1] * 0.9, foot[2] * 0.9] });
      pf.add(rod([foot[0] * 0.9, foot[1] * 0.9, foot[2] * 0.9], foot, 5e-3, 3e-3, 5), "metal.steel");
      for (const side of ["L", "R"]) {
        const kn = gear(c.b, R, side === "L" ? "lowerLegL" : "lowerLegR", "patch");
        kn.add(ellipsoid(0.034 * H * w * 0.72, 0.045, 0.012, 8, 4), M(4870704, "cloth"), { p: [0, -0.02, 0.039 * H * w * 0.98], r: [-0.05, 0, 0] });
      }
    }
  },
  // ================================================================ passenger
  passenger: {
    desc: "Seated passenger / tourist NPC (1.7 m standing, sits at the seat anchor, shown on a simple bench that the bench state hides): tourist with sun hat, sunglasses and camera; photographer taking a photo; elder with flat cap and cardigan; poses sit / sitWave / sitPhoto / sitPoint / sitCane (elder leans on a cane)",
    category: "characters",
    tags: ["npc", "passenger", "tourist", "rider", "seated", "gondola", "boat", "bus", "visitor"],
    variants: ["tourist", "photographer", "elder"],
    slots: { skin: "skin.pale", hair: "hair.blond", shirt: "paint.secondary", hat: "straw" },
    anchors: ["seat", "handL", "handR", "head"],
    budget: "character",
    states: {
      pose: {
        desc: "sit, sitWave, sitPhoto, sitPoint, sitCane (elder: both hands rest on a cane)",
        default: "sit",
        values: ["sit", "sitWave", "sitPhoto", "sitPoint", "sitCane"],
        apply: (o, v) => {
          applyPose(o, String(v), SEATED);
          showPart(o.getObjectByName("gear:handR:cane"), v === "sitCane");
        }
      },
      bench: {
        desc: "show the simple wooden bench under the seat (default on; turn off when seating the passenger on your own seat / boat bench at the seat anchor)",
        default: true,
        apply: (o, v) => showPart(o.getObjectByName("bench"), !!v)
      },
      expression: exprState("happy")
    },
    gallery: { photographer: { variant: "photographer", seed: 6, state: { pose: "sitPhoto" } }, elder: { variant: "elder", seed: 2, state: { pose: "sitCane", expression: "delighted" } }, wave: { seed: 9, state: { pose: "sitWave" } } },
    build(c) {
      const v = c.variant;
      const pick = pickOf(c.rnd);
      const shirt = c.overridden("shirt") ? c.slot("shirt") : pick(BRIGHT);
      const R = npc(c, {
        hairStyle: v === "elder" ? "short" : pick(["bob", "short", "ponytail", "crop"]),
        hair: v === "elder" ? "hair.grey" : void 0,
        top: v === "elder" ? "#8a6a4a" : shirt,
        topStyle: v === "elder" ? "long" : "tee",
        accent: v === "elder" ? "#8a6a4a" : void 0,
        bottom: v === "elder" ? "#5a5f68" : pick(["#b9a27e", "#e8dcc0", "#46618c"]),
        bottomStyle: v === "elder" ? "trousers" : "shorts",
        shoes: pick(["#f4f4f0", "#7a4a2c", "#2a2b2f"]),
        expressions: ["happy", "neutral", "delighted", "surprised"]
      });
      const lap = (p, sides) => lapPose(R, p, 1, R.o.upperLegL[0] * 1.1, 0.62, sides);
      const sitD = R.hipY - (R.shin + 0.07 * R.thigh);
      const eyeY = R.o.neck[1] - sitD + R.hc[1] - 0.01;
      const camC = [0, eyeY - 0.01, R.head[2] + 0.06];
      let photo = { r: { ...SIT_LEGS, neck: [0.05, 0, 0] }, drop: "sit" };
      photo = reach(R, photo, "R", [camC[0] - 0.105, camC[1] - 0.01, camC[2] - 5e-3], [-0.6, -1, -0.2]);
      photo = reach(R, photo, "L", [camC[0] + 0.03, camC[1] - 0.085, camC[2] + 0.05], [0.7, -1, -0.2]);
      c.b.p.g.userData.poses = { sit: lap(SEATED.sit, ["L", "R"]), sitWave: lap(SEATED.sitWave, ["L"]), sitPoint: lap(SEATED.sitPoint, ["L"]), sitPhoto: photo };
      const h = gear(c.b, R, "neck", "hat");
      const [rx, ry, rz] = R.head;
      const camera = (b) => {
        b.add(rbox(0.168, 0.105, 0.07, 0.012), "plastic.dark");
        b.add(bx(0.17, 0.02, 0.072), "metal.brushed", { p: [0, 0.045, 0] });
        b.add(cyl(0.034, 0.063, 10), "metal.dark", { r: [Math.PI / 2, 0, 0], p: [0.017, -6e-3, 0.028] });
        b.add(torus(0.033, 6e-3, 4, 12), "metal.chrome", { p: [0.017, -6e-3, 0.092] });
        b.add(disc(0.027, 10), "glass.tinted", { r: [Math.PI / 2, 0, 0], p: [0.017, -6e-3, 0.093] });
        b.add(rbox(0.028, 0.017, 0.017, 5e-3), "metal.chrome", { p: [-0.056, 0.062, 0] });
      };
      const seatTop = R.shin + 0.07 * R.thigh - 0.045 * R.H;
      const bn = c.b.part("bench", { p: [0, 0, -0.02] });
      for (let i = 0; i < 4; i++) bn.add(bx(1.1, 0.032, 0.105), "wood.mid", { p: [0, seatTop - 0.016, -0.17 + i * 0.115] });
      for (let i = 0; i < 2; i++) bn.add(bx(1.1, 0.09, 0.028), "wood.mid", { p: [0, seatTop + 0.17 + i * 0.13, -0.27 - i * 0.02], r: [-0.12, 0, 0] });
      for (const sx of [-1, 1]) {
        bn.add(bx(0.045, seatTop - 0.032, 0.045), "metal.dark", { p: [sx * 0.48, (seatTop - 0.032) / 2, 0.17] });
        bn.add(bx(0.045, seatTop + 0.34, 0.045), "metal.dark", { p: [sx * 0.48, (seatTop + 0.34) / 2, -0.25], r: [-0.06, 0, 0] });
        bn.add(bx(0.035, 0.035, 0.46), "metal.dark", { p: [sx * 0.48, seatTop - 0.05, -0.04] });
      }
      if (v === "tourist") {
        h.add(crown(R, 1.14, 1.3), c.m("hat"));
        const by = R.hc[1] + ry * 0.33;
        h.add(lathe([[rx * 1.05, by - 4e-3], [rx * 1.92, by - 0.028], [rx * 1.9, by - 0.02], [rx * 1.05, by + 0.01]], 20, 40).scale(1, 1, rz / rx), c.m("hat"));
        h.add(lathe([[rx * 1.11, by + 5e-3], [rx * 1.12, by + 0.01], [rx * 1.06, by + 0.04], [rx * 1.05, by + 0.04]], 16, 40).scale(1, 1, rz / rx), "fabric.primary");
        glasses(h, R, "ink", "ink");
      } else if (v === "photographer") {
        capPeak(h, R, "fabric.dark", "fabric.dark");
      } else {
        h.add(crown(R, 1.12, 1.25), "#7a6a5a");
        h.add(ellipsoid(rx * 0.85, 0.01, rz * 0.55, 16, 6), "#7a6a5a", { p: [0, R.hc[1] + ry * 0.45, rz * 0.95], r: [0.3, 0, 0] });
        glasses(h, R, "metal.gold");
        shirtFront(gear(c.b, R, "spine", "shirt"), R, "#e8dcc0", 0.36);
        const cp = SEATED.sitCane;
        const hp = fistWorld(R, cp, "R");
        const cf = fistWorldFrame(c.b, R, cp, "R", "cane");
        const tip = [0.03, -hp.y + 5e-3, 0.1];
        cf.add(rod([0, 0.03, 0], tip, 0.015, 0.013, 8), "wood.mid");
        cf.add(torus(0.05, 0.015, 6, 10, Math.PI), "wood.mid", { p: [0, 0.03, -0.05], r: [0, Math.PI / 2, 0] });
        cf.add(torus(0.016, 4e-3, 4, 8), "metal.brass", { p: [0, 0, 0], r: [Math.PI / 2, 0, 0] });
        cf.add(cyl(0.014, 0.025, 8), "rubber.black", { p: [tip[0], tip[1], tip[2]] });
      }
      const T = R.torsoTop;
      const strapC = M(9062954, "satin");
      const onT = (x, y, lift) => {
        const rx0 = R.tr * torsoR(R, y) + lift;
        const rz0 = R.tr * torsoR(R, y) * 0.68 + lift;
        const kk = Math.min(0.97, Math.abs(x) / rx0);
        return [x, y, Math.sqrt(1 - kk * kk) * rz0];
      };
      if (v === "photographer") {
        const pf = fistWorld(R, photo, "R");
        const cam = fistWorldFrame(c.b, R, photo, "R", "camera").at({ p: [camC[0] - pf.x, camC[1] - pf.y, camC[2] - pf.z] });
        camera(cam);
        cam.add(sweep([[-0.08, 0, -0.01], [-0.1, -0.12, -0.03], [0, -0.2, -0.05], [0.1, -0.12, -0.03], [0.08, 0, -0.01]], 6e-3, { seg: 12, radial: 4 }), strapC);
      } else {
        const sp = gear(c.b, R, "spine", "camera");
        const zc = R.tr * torsoR(R, T * 0.5) * 0.68 + 0.04;
        camera(sp.at({ p: [0, T * 0.5, zc] }));
        sp.add(sweep([[-0.075, T * 0.53, zc - 0.012], onT(-0.08, T * 0.72, 0.012), onT(-0.07, T * 0.9, 0.012), [-0.05, T * 1.04, 0], [0, T * 1.06, -0.06], [0.05, T * 1.04, 0], onT(0.07, T * 0.9, 0.012), onT(0.08, T * 0.72, 0.012), [0.075, T * 0.53, zc - 0.012]], 65e-4, { seg: 22, radial: 4 }), strapC);
      }
    }
  },
  // ================================================================ crowdMember
  crowdMember: {
    desc: "Crowd member, low-poly (under 2k tris) as ONE vertex-coloured mesh for instancing (tint per instance), baked eyes, hair and fake AO on the legs: spectator (arms down or clapping, seeded; rarely one arm up), dancer, market-goer (with a paper bag) or seated audience member (seat anchor); seeded height 1.55-1.85 m and colours; audience sits on a baked bench; userData.instanceShapes lists per-instance scales (slim / broad / tall / short: width 0.9-1.1x, height +-6 %) for body-shape variety",
    category: "characters",
    tags: ["npc", "crowd", "audience", "spectator", "dancer", "shopper", "background", "lod", "instanced", "people"],
    variants: ["spectator", "dancer", "marketGoer", "audience"],
    budget: "crowd",
    gallery: { dancer: { variant: "dancer", seed: 4 }, marketGoer: { variant: "marketGoer", seed: 9 }, audience: { variant: "audience", seed: 13 }, spectator2: { seed: 22 } },
    build(c) {
      const pick = pickOf(c.rnd);
      const v = c.variant;
      const k = (1.55 + c.rnd() * 0.3) / 1.7;
      const skin = hex(pick(SKINS));
      const hair = hex(pick(HAIRS));
      const top = parseInt(pick(BRIGHT).slice(1), 16);
      const bottom = parseInt(pick(PANTS).slice(1), 16);
      const shoes = pick([16053488, 2763567, 8014380]);
      const seated = v === "audience";
      const dy = seated ? -0.4 : 0;
      const P = (x, y, z, up = false) => [x * k, (y + (up ? dy : 0)) * k, z * k];
      const add = (g, col, p, r) => c.b.add(vc(g, col), "vc.matte", p ? { p, r } : void 0);
      const addP = (g, f) => c.b.add(paint(g, f), "vc.matte");
      const dk = (col, f) => {
        const r = (col >> 16 & 255) * f;
        const g = (col >> 8 & 255) * f;
        const b = (col & 255) * f;
        return Math.round(r) << 16 | Math.round(g) << 8 | Math.round(b);
      };
      const cl = (x) => Math.min(1, Math.max(0, x));
      const legs = {
        stand: [
          [P(0.09, 0.86, 0), P(0.09, 0.47, 0.015), P(0.09, 0.09, 0), 0],
          [P(-0.09, 0.86, 0), P(-0.09, 0.47, 0.015), P(-0.09, 0.09, 0), 0]
        ],
        walk: [
          [P(0.09, 0.86, 0), P(0.09, 0.48, 0.1), P(0.09, 0.09, 0.15), -0.15],
          [P(-0.09, 0.86, 0), P(-0.09, 0.47, -0.06), P(-0.09, 0.13, -0.2), 0.45]
        ],
        // weight on the right leg, left knee bent out and forward with the foot pointed on its toe
        dance: [
          [P(0.1, 0.84, 0), P(0.23, 0.5, 0.15), P(0.19, 0.14, 0.07), 0.75],
          [P(-0.08, 0.88, 0), P(-0.1, 0.48, 0), P(-0.11, 0.09, 0), 0]
        ],
        sit: [
          [P(0.09, 0.47, 0), P(0.1, 0.47, 0.42), P(0.1, 0.09, 0.45), 0],
          [P(-0.09, 0.47, 0), P(-0.1, 0.47, 0.42), P(-0.1, 0.09, 0.45), 0]
        ]
      };
      const lg = legs[seated ? "sit" : v === "marketGoer" ? "walk" : v === "dancer" ? "dance" : "stand"];
      for (const [h, kn, an, toe] of lg) {
        addP(sweep([h, kn, an], (t) => (0.075 - 0.03 * t) * k, { seg: 4, radial: 6, caps: true }), (_x, y) => dk(bottom, 0.66 + 0.24 * cl(y / (0.86 * k))));
        const fp = [an[0], an[1] - 0.045 * k + toe * 0.03 * k, an[2] + 0.05 * k * Math.cos(toe)];
        add(ellipsoid(0.05 * k, 0.042 * k, 0.11 * k, 6, 4), dk(shoes, 0.7), fp, [toe, 0, 0]);
        add(ellipsoid(0.054 * k, 0.012 * k, 0.116 * k, 6, 3), shoes === 16053488 ? 3816256 : 14209212, [fp[0], fp[1] - 0.03 * k * Math.cos(toe), fp[2] - 0.03 * k * Math.sin(toe)], [toe, 0, 0]);
      }
      const torso = lathe([[1e-3, 0.86], [0.15, 0.87], [0.165, 1], [0.185, 1.24], [0.175, 1.36], [0.08, 1.43], [1e-3, 1.44]], 8, 50).scale(k, k, k * 0.62);
      c.b.add(paint(torso, (_x, y) => dk(top, 0.82 + 0.18 * cl((y - 0.86 * k) / (0.4 * k)))), "vc.matte", { p: [0, dy * k, 0] });
      add(ellipsoid(0.165 * k, 0.09 * k, 0.11 * k, 8, 5), bottom, P(0, seated ? 0.52 : 0.9, 0));
      add(cyl(0.045 * k, 0.12 * k, 6), skin, P(0, 1.4, 0, true));
      add(sphere(0.115 * k, 8, 6), skin, P(0, 1.58, 0, true));
      for (const s of [-1, 1]) add(ellipsoid(0.016 * k, 0.027 * k, 0.012 * k, 4, 3), dk(skin, 0.9), P(s * 0.112, 1.575, -5e-3, true));
      add(ellipsoid(0.017 * k, 0.026 * k, 0.02 * k, 4, 3), dk(skin, 0.9), P(0, 1.563, 0.108, true), [-0.25, 0, 0]);
      add(ellipsoid(0.026 * k, 75e-4 * k, 0.01 * k, 6, 2), 9059131, P(0, 1.522, 0.1, true), [0.15, 0, 0]);
      const long = c.rnd() < 0.45;
      const hc = P(0, 1.595, -4e-3, true);
      const front = 0.3;
      const sideC = long ? 0.6 : 0.48;
      const back = long ? 0.74 : 0.6;
      const hairG = surface(10, 4, (u, vv) => {
        const th = u * Math.PI * 2;
        const fz = Math.sin(th);
        const lock = 1 - Math.abs(Math.sin(th * 5)) ** 0.6;
        const pm = ((fz >= 0 ? front + (sideC - front) * (1 - fz) : sideC + (back - sideC) * -fz) + 0.06 * lock) * Math.PI;
        const ph = vv * pm;
        const rr = 0.126 * k * (1 + 0.03 * Math.cos(th * 5) * vv);
        return [hc[0] + Math.cos(th) * Math.sin(ph) * rr, hc[1] + Math.cos(ph) * rr * 1.04, hc[2] + Math.sin(th) * Math.sin(ph) * rr];
      }, { closedU: true });
      addP(hairG, (_x, y) => dk(hair, 0.62 + 0.38 * cl((y - hc[1] + 0.02 * k) / (0.12 * k))));
      add(ellipsoid(0.07 * k, 0.04 * k, 0.06 * k, 5, 3), hair, [hc[0] + 0.025 * k, hc[1] + 0.105 * k, hc[2] + 0.05 * k], [0.4, 0, -0.3]);
      if (long) add(ellipsoid(0.1 * k, 0.13 * k, 0.045 * k, 6, 4), dk(hair, 0.85), [hc[0], hc[1] - 0.1 * k, hc[2] - 0.085 * k], [0.15, 0, 0]);
      for (const s of [-1, 1]) {
        const ex = s * 0.042;
        const ez = Math.sqrt(0.115 ** 2 - ex ** 2 - 0.01 ** 2);
        add(sphere(0.019 * k, 5, 4).scale(1, 1.3, 0.6), 921362, P(ex, 1.59, ez - 2e-3, true));
        add(sphere(0.014 * k, 4, 2).scale(1.4, 0.4, 0.5), dk(hair, 0.8), P(ex, 1.625, ez - 6e-3, true));
      }
      const S = (s) => P(s * 0.2, 1.355, 0, true);
      const arms = {
        // right hand points up and out (disco), left hand on the hip
        dancer: [
          [S(1), P(0.36, 1.13, -0.03, true), P(0.2, 0.99, 0.05, true)],
          [S(-1), P(-0.34, 1.58, 0.05, true), P(-0.4, 1.83, 0.12, true)]
        ],
        // relaxed swing forward with a soft elbow; the trailing hand carries the bag
        marketGoer: [
          [S(1), P(0.24, 1.08, -0.04, true), P(0.25, 0.86, -0.06, true)],
          [S(-1), P(-0.23, 1.09, 0.07, true), P(-0.21, 0.92, 0.2, true)]
        ],
        audience: [
          [S(1), P(0.23, 1.1, 0.07, true), P(0.14, 0.99, 0.29, true)],
          [S(-1), P(-0.23, 1.1, 0.07, true), P(-0.14, 0.99, 0.29, true)]
        ]
      };
      const roll = c.rnd();
      const spect = roll > 0.88 ? "cheer" : roll > 0.45 ? "clap" : "down";
      const armSets = {
        // one arm up with a bent elbow, the other relaxed
        cheer: [
          [S(1), P(0.24, 1.08, 0.03, true), P(0.26, 0.86, 0.07, true)],
          [S(-1), P(-0.34, 1.55, 0.06, true), P(-0.3, 1.8, 0.1, true)]
        ],
        // elbows low at the sides, forearms rising to hands meeting in front of the chest
        clap: [
          [S(1), P(0.24, 1.09, 0.03, true), P(0.035, 1.31, 0.2, true)],
          [S(-1), P(-0.24, 1.09, 0.03, true), P(-0.035, 1.31, 0.2, true)]
        ],
        down: [
          [S(1), P(0.24, 1.08, 0.02, true), P(0.25, 0.86, 0.06, true)],
          [S(-1), P(-0.24, 1.08, 0.02, true), P(-0.25, 0.86, 0.06, true)]
        ]
      };
      const am = v === "spectator" ? armSets[spect] : arms[v] ?? armSets.down;
      const shortSleeve = c.rnd() < 0.55;
      const hands = [];
      for (const [sh, el, wr] of am) {
        const a = new Vector3(...sh);
        const e = new Vector3(...el);
        const w = new Vector3(...wr);
        add(sweep([sh, el, wr], (t) => (0.046 - 0.012 * t) * k, { seg: 4, radial: 6, caps: ["round", true] }), shortSleeve ? skin : top);
        const hemT = shortSleeve ? 0.55 : 0.92;
        const hem = shortSleeve ? a.clone().lerp(e, hemT) : e.clone().lerp(w, 0.85);
        const sl = shortSleeve ? [sh, [hem.x, hem.y, hem.z]] : [sh, el, [hem.x, hem.y, hem.z]];
        add(sweep(sl, (t) => (0.054 - 4e-3 * t) * k, { seg: shortSleeve ? 2 : 4, radial: 6, caps: ["round", true] }), shortSleeve ? top : dk(top, 0.92));
        const d = w.clone().sub(e).normalize();
        const hcn = w.clone().add(d.clone().multiplyScalar(0.035 * k));
        hands.push([[hcn.x, hcn.y, hcn.z], d]);
        add(ellipsoid(0.026 * k, 0.045 * k, 0.036 * k, 6, 4), skin, [hcn.x, hcn.y, hcn.z], alongY([d.x, d.y, d.z], [Math.sign(sh[0]), 0, 0]));
        const fw = new Vector3(0, 0, 1).sub(d.clone().multiplyScalar(d.z)).normalize();
        const tp = hcn.clone().add(fw.multiplyScalar(0.03 * k)).add(d.clone().multiplyScalar(-0.012 * k));
        add(ellipsoid(0.011 * k, 0.024 * k, 0.011 * k, 4, 3), dk(skin, 0.95), [tp.x, tp.y, tp.z], alongY([d.x, d.y, d.z]));
      }
      if (v === "marketGoer") {
        const [hp] = hands[0];
        const top0 = hp[1] - 0.11 * k;
        const bw = 0.2 * k;
        add(bx(0.1 * k, 0.24 * k, bw), 12884588, [hp[0] + 0.012 * k, top0 - 0.12 * k, hp[2]]);
        add(bx(0.102 * k, 0.03 * k, bw + 2e-3), top, [hp[0] + 0.012 * k, top0 - 0.05 * k, hp[2]]);
        for (const s of [-1, 1]) add(torus(0.065 * k, 5e-3 * k, 3, 6, Math.PI).scale(1, 1.6, 1), 6965806, [hp[0] + 0.012 * k + s * 0.03 * k, top0, hp[2]], [0, Math.PI / 2, 0]);
      }
      if (seated) {
        c.b.mark("seat", P(0, 0.45, -0.02));
        const wood = 9071178;
        const dark = 5914672;
        add(bx(0.46 * k, 0.04 * k, 0.42 * k), wood, P(0, 0.38, 0));
        for (const sx of [-1, 1]) {
          add(bx(0.035 * k, 0.36 * k, 0.035 * k), dark, P(sx * 0.2, 0.18, 0.18));
          add(bx(0.035 * k, 0.86 * k, 0.035 * k), dark, P(sx * 0.2, 0.43, -0.19));
        }
        add(bx(0.44 * k, 0.2 * k, 0.025 * k), wood, P(0, 0.72, -0.19));
        add(bx(0.4 * k, 0.03 * k, 0.025 * k), dark, P(0, 0.56, -0.19));
      }
      c.b.p.g.userData.instanceShapes = [
        { name: "slim", scale: [0.9, 1, 0.92] },
        { name: "broad", scale: [1.1, 1, 1.08] },
        { name: "tall", scale: [0.97, 1.06, 0.97] },
        { name: "short", scale: [1.03, 0.94, 1.03] }
      ];
    }
  },
  // ================================================================ playerWalker
  playerWalker: {
    desc: "Third-person demo figure, 1.7 m (prefer first person; use for demos): tightrope walker with a 3 m balance pole (separate part gear:handR:pole; bounds include it, userData.figureSize is the body alone), climber (helmet, harness, chalk bag, rope coil) or tree surgeon (hi-vis, smooth dome helmet with flip-up mesh visor and ear defenders, harness, climbing rope, chainsaw in handR); eye anchor for camera rigs",
    category: "characters",
    tags: ["player", "avatar", "walker", "tightrope", "acrobat", "climber", "tree surgeon", "arborist", "third person", "figure"],
    variants: ["tightrope", "climber", "treeSurgeon"],
    slots: { skin: "skin.light", hair: "hair.brown", suit: "paint.primary", helmet: "paint.accent" },
    anchors: ["eye", "handL", "handR", "head"],
    budget: "character",
    states: {
      pose: {
        desc: "action (balance / climb), idle, wave, cheer",
        default: "action",
        values: ["action", "idle", "wave", "cheer"],
        apply: (o, v) => {
          applyPose(o, String(v) === "action" ? o.userData.variant === "tightrope" ? "balance" : "climb" : String(v), WALK);
          showPart(o.getObjectByName("wire"), String(v) === "action");
          showPart(o.getObjectByName("fixedRope"), String(v) === "action");
          const pole = o.getObjectByName("gear:handR:pole");
          if (pole) {
            pole.scale.setScalar(1e-4);
            o.updateMatrixWorld(true);
            o.userData.figureSize = new Box3().setFromObject(o, true).getSize(new Vector3());
            pole.scale.setScalar(1);
            o.updateMatrixWorld(true);
          }
        }
      },
      expression: exprState("neutral")
    },
    gallery: { climber: { variant: "climber", seed: 3 }, treeSurgeon: { variant: "treeSurgeon", seed: 6, state: { pose: "idle" } } },
    build(c) {
      const v = c.variant;
      const suit = c.m("suit");
      const helmet = c.m("helmet");
      const R = npc(c, {
        hairStyle: v === "tightrope" ? "bun" : "crop",
        top: v === "treeSurgeon" ? "paint.accent" : suit,
        topStyle: "long",
        accent: v === "treeSurgeon" ? "paint.white" : void 0,
        bottom: v === "tightrope" ? suit : v === "climber" ? "#46618c" : "#3a3c44",
        shoes: v === "tightrope" ? "cotton" : "rubber.black",
        build: 0.45,
        hairMode: v === "tightrope" ? "full" : "none",
        expressions: ["neutral", "happy", "surprised"]
      });
      if (v === "tightrope") {
        let p = { r: { spine: [0.06, 0, 0.07], hips: [0, 0, -0.04], neck: [0.3, 0, -0.06], upperLegL: [-0.2, 0, -0.11], lowerLegL: [0.12, 0, 0], upperLegR: [0.18, 0, 0.13], lowerLegR: [0.1, 0, 0] }, drop: 0.06 };
        const gR = new Vector3(-0.27, 1.02, 0.36);
        const tilt = 0.12;
        const pd = new Vector3(Math.cos(tilt), Math.sin(tilt), 0);
        const gL = gR.clone().add(pd.clone().multiplyScalar(0.54));
        p = reach(R, p, "R", [gR.x, gR.y, gR.z], [-0.6, -1, -0.3]);
        p = reach(R, p, "L", [gL.x, gL.y, gL.z], [0.6, -1, -0.3]);
        c.b.p.g.userData.poses = { balance: p };
        const fw = fistWorld(R, p, "R");
        const f = fistWorldFrame(c.b, R, p, "R", "pole");
        const mid = gR.clone().add(pd.clone().multiplyScalar(0.27));
        const pts = [];
        for (let i = 0; i <= 10; i++) {
          const u = i / 10 * 2 - 1;
          const q = mid.clone().add(pd.clone().multiplyScalar(u * 1.1));
          q.y -= 0.09 * u * u;
          pts.push([q.x - fw.x, q.y - fw.y, q.z - fw.z]);
        }
        f.add(sweep(pts, 0.012, { seg: 16, radial: 8, caps: true }), "wood.light");
        for (const q of [pts[0], pts[10]]) f.add(sphere(0.035, 10, 8), "paint.white", { p: q });
        const wr = c.b.part("wire");
        wr.add(sweep([[0, 6e-3, -0.45], [0, 6e-3, 0.45]], 6e-3, { seg: 1, radial: 6, caps: true }), "metal.steel");
        const sp = gear(c.b, R, "spine", "sash");
        sp.add(torsoShell(R, 1.1, 0.02, 0.17, 18, false), "paint.white");
        for (const y of [0.02, 0.17]) sp.add(torsoShell(R, 1.12, y - 8e-3, y + 8e-3, 18, false), "metal.gold");
        return;
      }
      const h = gear(c.b, R, "neck", "helmet");
      const [rx, ry, rz] = R.head;
      h.add(crown(R, 1.2, 1.42, 16), helmet);
      h.add(lathe([[rx * 1.2, R.hc[1] + ry * 0.12], [rx * 1.27, R.hc[1] + ry * 0.16], [rx * 1.27, R.hc[1] + ry * 0.26], [rx * 1.22, R.hc[1] + ry * 0.3], [rx * 1.22 * 0.97, R.hc[1] + ry * 0.3], [rx * 1.2 * 0.97, R.hc[1] + ry * 0.12], [rx * 1.2, R.hc[1] + ry * 0.12]], 16, 40).scale(1, 1, rz / rx), "plastic.dark");
      for (const s of [-1, 0, 1]) h.add(bx(0.012, 8e-3, 0.09), "plastic.dark", { p: [s * rx * 0.28, R.hc[1] + ry * (s ? 1.19 : 1.24), -rz * 0.12], r: [0.12, 0, -s * 0.22] });
      let climb = { r: { ...WALK.climb.r } };
      climb = reach(R, climb, "R", [0.03, 1.6, 0.22], [-1, -0.4, -0.2]);
      climb = reach(R, climb, "L", [0.03, 1.88, 0.2], [1, -0.2, -0.2]);
      c.b.p.g.userData.poses = { climb };
      const fr = c.b.part("fixedRope", { p: [0.03, 0, 0.22] });
      fr.add(sweep([[0, 0.02, 0], [0.01, 1, 0], [0, 2.25, 0]], 0.011, { seg: 6, radial: 6, caps: true }), M(14172974, "cloth"));
      fr.add(sweep([[0, 0.02, 0], [0.08, 8e-3, 0.06], [0.2, 8e-3, 0.02]], 0.011, { seg: 6, radial: 6, caps: true }), M(14172974, "cloth"));
      const hp = gear(c.b, R, "hips", "harness");
      belt(hp, R, v === "climber" ? "paint.secondary" : "paint.dark", "metal.steel");
      for (const s of ["L", "R"]) {
        const u = gear(c.b, R, s === "L" ? "upperLegL" : "upperLegR", "loop");
        u.add(torus(0.05 * R.H * 0.95, 8e-3, 5, 16).rotateX(Math.PI / 2), v === "climber" ? "paint.secondary" : "paint.dark", { p: [0, -0.09, 5e-3] });
      }
      hp.add(torus(0.022, 5e-3, 5, 12), "metal.steel", { p: [0, 0.01, R.pr * 0.75 + 0.02] });
      if (v === "climber") {
        hp.add(cyl(0.04, 0.08, 12), "fabric.primary", { p: [0, 0, -R.pr * 0.75 - 0.04] });
        const sp = gear(c.b, R, "spine", "rope");
        sp.add(torus(R.tr * 1.1, 0.016, 6, 28), "fabric.accent", { p: [0, R.torsoTop * 0.6, 0], r: [Math.PI / 2, 0.75, 0], s: [1, 0.66, 1] });
      } else {
        const vy = R.hc[1] + ry * 0.62;
        h.add(sweep([[-rx * 1.08, vy, rz * 0.5], [-rx * 0.6, vy + ry * 0.08, rz * 1.12], [rx * 0.6, vy + ry * 0.08, rz * 1.12], [rx * 1.08, vy, rz * 0.5]], () => [ry * 0.3, 4e-3], { seg: 10, radial: 4 }), M(3159098, "metal"));
        h.add(sweep([[-rx * 1.1, vy - ry * 0.15, rz * 0.52], [-rx * 0.62, vy - ry * 0.07, rz * 1.15], [rx * 0.62, vy - ry * 0.07, rz * 1.15], [rx * 1.1, vy - ry * 0.15, rz * 0.52]], () => [0.012, 6e-3], { seg: 10, radial: 4 }), helmet);
        for (const s of [-1, 1]) {
          h.add(cyl(0.042, 0.035, 12).rotateZ(Math.PI / 2), M(14840874, "satin"), { p: [s * (rx * 1.02 + 0.017), R.hc[1] - ry * 0.05, 0] });
          h.add(cyl(0.03, 0.01, 10).rotateZ(Math.PI / 2), "plastic.dark", { p: [s * (rx * 1.02 + 0.038), R.hc[1] - ry * 0.05, 0] });
          h.add(sweep([[s * (rx * 1.04 + 0.02), R.hc[1] + 0.03, 0], [s * rx * 1.25, R.hc[1] + ry * 0.4, 0], [s * rx * 1.22, R.hc[1] + ry * 0.75, 0]], () => [0.012, 6e-3], { seg: 6, radial: 4 }), "plastic.dark");
        }
        const sp = gear(c.b, R, "spine", "stripes");
        for (const y of [0.25, 0.4]) sp.add(torsoShell(R, 1.03, y, y + 0.05, 14, false), "paint.white");
        sp.add(torus(R.tr * 1.1, 0.014, 5, 20), M(4161494, "cloth"), { p: [0, R.torsoTop * 0.6, 0], r: [Math.PI / 2, 0.75, 0], s: [1, 0.66, 1] });
        hp.add(sweep([[R.pr * 0.6, 0, R.pr * 0.6], [R.pr * 1.3, -0.1, 0.1], [R.pr * 1.2, -0.3, 0], [R.pr * 1, -0.12, -0.05]], 0.011, { seg: 10, radial: 5 }), M(4161494, "cloth"));
        const cs = fistWorldFrame(c.b, R, IDLE, "R", "saw");
        cs.add(rbox(0.11, 0.13, 0.26, 0.02), M(14840874, "satin"), { p: [0, -0.07, 0.03] });
        cs.add(rbox(0.112, 0.04, 0.12, 0.012), "plastic.dark", { p: [0, -0.025, -0.04] });
        cs.add(sweep([[0, -0.01, -0.06], [0, 0.03, -0.02], [0, 0.03, 0.09], [0, -0.01, 0.13]], 0.012, { seg: 8, radial: 5 }), "plastic.dark");
        const bar = cs.at({ p: [0, -0.1, 0.16], r: [0.35, 0, 0] });
        bar.add(rbox(0.01, 0.07, 0.4, 6e-3), "metal.chrome", { p: [0, 0, 0.2] });
        bar.add(bx(0.014, 0.05, 0.36), "metal.dark", { p: [0, 0, 0.19] });
        bar.add(bx(0.015, 0.012, 0.2), M(14840874, "satin"), { p: [0, 0, 0.16] });
        cs.mark("tip", [0, -0.1 - Math.sin(0.35) * 0.38, 0.16 + Math.cos(0.35) * 0.38]);
      }
    }
  },
  // ================================================================ snowman
  snowman: {
    desc: "Snowman, 1.5 m: three smooth blue-white snowballs with soft shading at the joints, coal eyes and buttons, carrot nose, twig arms; plain (top hat), scarf (beanie + scarf) or throwing (holds a snowball); throw state raises the right arm; head is the hit target",
    category: "characters",
    tags: ["snowman", "snow", "winter", "christmas", "snowball", "target", "npc"],
    variants: ["plain", "scarf", "throwing"],
    slots: { snow: "snow", coal: "ink", nose: "food.orange", hat: "lacquer.black", scarf: "fabric.primary", twig: "bark" },
    anchors: ["head", "handR", "hat"],
    heroScale: 1,
    states: {
      throw: {
        desc: "right arm raise 0..1 (throw wind-up)",
        default: 0,
        range: [0, 1],
        apply: (o, v) => {
          const a = o.getObjectByName("armR");
          if (a) a.rotation.set(0.5 * Number(v), 0, -1.7 * Number(v));
        }
      }
    },
    gallery: { scarf: { variant: "scarf" }, throwing: { variant: "throwing", state: { throw: 0.9 } } },
    build(c) {
      const b = c.b;
      const snow = c.m("snow", "#f4f8ff");
      const coal = c.m("coal");
      const twig = c.m("twig");
      const joints = [0, 0.62, 1.1];
      const ball = (r, y, seed, flat) => {
        const g = sphere(r, 24, 16);
        deform(g, (q) => {
          const n = 1 + 0.018 * Math.sin(q.x * 13 + seed) * Math.sin(q.y * 11 + seed * 0.7) + 0.012 * Math.sin(q.z * 17 - seed);
          q.set(q.x * n, q.y * 0.95 * n, q.z * n);
          if (q.y < -flat) q.y = -flat - (q.y + flat) * 0.1;
        });
        g.computeVertexNormals();
        tint(g, (_x, yy) => {
          const wy = yy + y;
          let k = 1;
          for (const j of joints) k = Math.min(k, 0.72 + 0.28 * Math.min(1, Math.abs(wy - j) / 0.09));
          return k;
        });
        b.add(g, snow, { p: [0, y, 0] });
      };
      ball(0.4, 0.34, c.seed, 0.34);
      ball(0.29, 0.86, c.seed + 1, 0.2);
      ball(0.2, 1.27, c.seed + 2, 0.15);
      const hy = 1.27;
      for (const s of [-1, 1]) b.add(faceted(sphere(0.022, 6, 4)), coal, { p: [s * 0.07, hy + 0.05, 0.18] });
      b.add(lathe([[0.03, 0], [0.024, 0.06], [0.012, 0.13], [0, 0.18]], 8, 0), c.m("nose"), { p: [0, hy, 0.18], r: [Math.PI / 2, 0, 0] });
      for (let i = 0; i < 5; i++) {
        const a = -0.5 + i / 4 * 1;
        b.add(faceted(sphere(0.013, 5, 4)), coal, { p: [Math.sin(a) * 0.09, hy - 0.08 + Math.abs(Math.sin(a)) * 0.04, 0.175 - Math.abs(a) * 0.02] });
      }
      for (const y of [0.97, 0.86, 0.74, 0.5]) {
        const ry = y < 0.6 ? y - 0.34 : y - 0.86;
        const rr = y < 0.6 ? 0.4 : 0.29;
        b.add(faceted(sphere(0.022, 6, 4)), coal, { p: [0, y, Math.sqrt(Math.max(0, rr * rr - ry * ry)) * 0.98] });
      }
      const twigArm = (bb, s) => {
        bb.add(rod([0, 0, 0], [s * 0.38, 0.2, 0.03], 0.016, 9e-3, 6), twig);
        bb.add(rod([s * 0.27, 0.14, 0.02], [s * 0.36, 0.3, 0.04], 8e-3, 5e-3, 5), twig);
        bb.add(rod([s * 0.36, 0.19, 0.03], [s * 0.46, 0.2, 0.06], 7e-3, 4e-3, 5), twig);
        bb.add(rod([s * 0.36, 0.19, 0.03], [s * 0.44, 0.29, 0.02], 7e-3, 4e-3, 5), twig);
      };
      twigArm(b.at({ p: [0.22, 0.95, 0] }), 1);
      const ar = b.part("armR", { p: [-0.22, 0.95, 0] });
      twigArm(ar, -1);
      ar.mark("handR", [-0.42, 0.24, 0.04]);
      if (c.variant === "throwing") ar.add(blob(0.05, { seed: 3, amp: 0.06, detail: 2, smoothDeg: 80 }), snow, { p: [-0.43, 0.29, 0.06] });
      const top = hy + 0.18;
      b.mark("head", [0, hy, 0]);
      b.mark("hat", [0, top, 0]);
      if (c.variant === "plain") {
        const hb = b.at({ p: [0, top - 0.02, 0], r: [0, 0, 0.12] });
        hb.add(lathe([[0, 0], [0.2, 0], [0.2, 0.015], [0.13, 0.02], [0.125, 0.22], [0, 0.225]], 22, 40), c.m("hat"));
        hb.add(lathe([[0.128, 0.03], [0.132, 0.03], [0.132, 0.07], [0.128, 0.07]], 22, 40), "paint.primary");
      } else {
        b.add(torus(0.17, 0.045, 8, 22).rotateX(Math.PI / 2).scale(1, 0.8, 1), c.m("scarf"), { p: [0, 1.11, 0] });
        b.add(rbox(0.08, 0.3, 0.035, 0.012), c.m("scarf"), { p: [0.1, 0.98, 0.21], r: [-0.35, 0, 0.12] });
        for (const yy of [0.88, 0.92]) b.add(rbox(0.082, 0.012, 0.037, 4e-3), "paint.white", { p: [0.1 + (yy - 0.98) * -0.04, yy, 0.21 + (yy - 0.98) * -0.33], r: [-0.35, 0, 0.12] });
        if (c.variant === "scarf") {
          const pts = [];
          for (let i = 0; i <= 6; i++) pts.push([Math.sin(1.4 * i / 6) * 0.205, Math.cos(1.4 * i / 6) * 0.205]);
          b.add(lathe(pts.reverse(), 18, 40), c.m("scarf"), { p: [0, hy + 0.02, -0.01], r: [-0.15, 0, 0] });
          b.add(blob(0.05, { seed: 2, amp: 0.15, detail: 1 }), "paint.white", { p: [0, hy + 0.24, -0.04] });
        } else {
          for (const s of [-1, 1]) b.add(rbox(0.07, 0.016, 0.02, 6e-3), coal, { p: [s * 0.07, hy + 0.1, 0.17], r: [0, 0, s * 0.35] });
        }
      }
    }
  },
  // ================================================================ trainingDummy
  trainingDummy: {
    desc: "Practice dummy / scarecrow, 1.7-1.9 m: patched burlap scarecrow with a stitched sack head, straw tufts and red / white target discs on a cross post, fencing dummy on a spring base with glowing target pads, or a free-standing boxing dummy (torso and head on a weighted base); pad0..pad3 strike points, hit state tilts it back",
    category: "characters",
    tags: ["dummy", "scarecrow", "training", "practice", "target", "fencing", "boxing", "farm", "punching"],
    variants: ["scarecrow", "fencing", "boxing"],
    slots: { cloth: "fabric.primary", pad: "glow.interact", base: "plastic.dark" },
    anchors: ["pad0", "pad1", "pad2", "pad3", "top"],
    states: {
      hit: {
        desc: "knock-back tilt 0..1 (animate it back to 0 after a hit)",
        default: 0,
        range: [0, 1],
        apply: (o, v) => {
          const u = o.getObjectByName("upper");
          if (u) u.rotation.x = -0.35 * Number(v);
        }
      },
      pads: {
        desc: "glowing target pads on / off (fencing and boxing)",
        default: true,
        apply: (o, v) => {
          const p = o.getObjectByName("padGlow");
          if (p) p.visible = !!v;
        }
      }
    },
    gallery: { fencing: { variant: "fencing" }, boxing: { variant: "boxing", state: { hit: 0.5 } } },
    build(c) {
      const v = c.variant;
      const b = c.b;
      const ring = (g2, p, n, r = 0.04) => {
        g2.add(torus(r, 8e-3, 6, 20), c.m("pad"), { p, r: aim(n) });
        g2.add(disc(r * 0.55, 16), c.m("pad"), { p, r: alongY(n) });
      };
      if (v === "scarecrow") {
        b.add(rbox(0.6, 0.06, 0.08, 0.012), "wood.dark", { p: [0, 0.03, 0] });
        b.add(rbox(0.08, 0.06, 0.6, 0.012), "wood.dark", { p: [0, 0.03, 0] });
        const u2 = b.part("upper");
        u2.add(rbox(0.07, 1.68, 0.07, 0.01), "wood.mid", { p: [0, 0.9, 0] });
        u2.add(rbox(1.3, 0.06, 0.06, 0.01), "wood.mid", { p: [0, 1.36, -0.02] });
        const cl = c.m("cloth", "#a98652");
        const leg = M(8348736, "matte");
        u2.add(lathe([[1e-3, 0.92], [0.16, 0.93], [0.18, 1.1], [0.2, 1.3], [0.17, 1.4], [0.06, 1.45], [1e-3, 1.46]], 14, 50).scale(1, 1, 0.62), cl);
        for (const s of [-1, 1]) u2.add(sweep([[s * 0.12, 1.37, 0], [s * 0.4, 1.36, 0.01], [s * 0.6, 1.35, 0]], (t) => 0.065 - 0.01 * t, { seg: 6, radial: 10, caps: [true, true] }), cl);
        const patch = (p, w, h, look, rz, ry = 0) => {
          const g2 = u2.at({ p, r: [0, ry, rz] });
          g2.add(bx(w, h, 6e-3), look);
          for (let k = 0; k < 4; k++) g2.add(bx(8e-3, 2e-3, 7e-3), "ink", { p: [-w / 2 + 6e-3 + k * (w - 0.012) / 3, h / 2 - 4e-3, 1e-3] });
          for (let k = 0; k < 4; k++) g2.add(bx(8e-3, 2e-3, 7e-3), "ink", { p: [-w / 2 + 6e-3 + k * (w - 0.012) / 3, -h / 2 + 4e-3, 1e-3] });
        };
        patch([0.09, 1.16, 0.12], 0.08, 0.07, "#c8302e", 0.15, 0.35);
        patch([-0.07, 1.33, 0.112], 0.06, 0.05, "#3f7fd6", -0.2, -0.2);
        patch([0.3, 1.36, 0.078], 0.07, 0.06, "#6aac46", 0.1);
        for (const y of [1.3, 1.18, 1.06]) u2.add(sphere(0.012, 6, 4), "wood.dark", { p: [0, y, 0.126] });
        for (const s of [-1, 1]) u2.add(sweep([[s * 0.08, 0.98, 0], [s * 0.1, 0.72, 0.02], [s * 0.11, 0.48, 0]], 0.064, { seg: 6, radial: 10, caps: [true, true] }), leg);
        patch([0.1, 0.7, 0.083], 0.06, 0.07, "#e2a63a", 0.1, 0.25);
        const ropeC = M(9071166, "matte");
        u2.add(torus(0.162, 0.014, 5, 20).rotateX(Math.PI / 2).scale(1, 1, 0.65), ropeC, { p: [0, 0.97, 0] });
        u2.add(sphere(0.026, 6, 4), ropeC, { p: [0.07, 0.97, 0.1] });
        for (const dx of [0, 0.03]) u2.add(rod([0.07 + dx * 0.3, 0.96, 0.105], [0.065 + dx, 0.84, 0.115], 0.01, 8e-3, 5), ropeC);
        const tuft = (p, dir, n = 9) => {
          const d = new Vector3(...dir).normalize();
          for (let i = 0; i < n; i++) {
            const a = i / n * Math.PI * 2;
            const off = new Vector3(Math.cos(a), Math.sin(a), Math.cos(a + 1)).multiplyScalar(0.3);
            const e = d.clone().add(off).normalize();
            u2.add(lathe([[0.02, 0], [0.012, 0.05], [0, 0.11 + i % 3 * 0.025]], 4, 0), i % 2 ? "straw" : M(12950085, "matte"), { p: [p[0] + Math.cos(a) * 0.028, p[1] + Math.sin(a) * 0.028, p[2]], r: alongY([e.x, e.y, e.z]) });
          }
        };
        tuft([0.6, 1.35, 0], [1, -0.2, 0]);
        tuft([-0.6, 1.35, 0], [-1, -0.2, 0]);
        tuft([0.11, 0.48, 0], [0.1, -1, 0.1]);
        tuft([-0.11, 0.48, 0], [-0.1, -1, 0.1]);
        tuft([0, 1.45, 0.02], [0, 1, 0.4], 7);
        const sackC = M(12755050, "matte");
        u2.add(blob([0.14, 0.16, 0.13], { seed: 3, amp: 0.06, detail: 2, smoothDeg: 60 }), sackC, { p: [0, 1.6, 0] });
        u2.add(lathe([[0.03, 1.44], [0.07, 1.47], [0.06, 1.5], [0.02, 1.5]], 10, 50), sackC);
        u2.add(torus(0.07, 0.013, 5, 14).rotateX(Math.PI / 2), M(9071166, "matte"), { p: [0, 1.47, 0] });
        for (let i = 0; i < 7; i++) {
          const a = -0.9 + i / 6 * 1.8;
          const r = 0.142;
          u2.add(bx(4e-3, 0.018, 4e-3), "ink", { p: [r * Math.sin(1.2) * 1, 1.6 + Math.sin(a) * 0.15, r * Math.cos(1.2) * Math.cos(a) * 0.95], r: [0, 1.2, 0.5] });
        }
        for (const s of [-1, 1]) for (const d of [-1, 1]) u2.add(bx(0.044, 8e-3, 8e-3), "ink", { p: [s * 0.05, 1.63, 0.124], r: [0, 0, d * 0.78] });
        for (let i = 0; i < 5; i++) u2.add(bx(6e-3, 0.022, 6e-3), "ink", { p: [-0.04 + i * 0.02, 1.55, 0.124 - Math.abs(i - 2) * 4e-3] });
        u2.add(bx(0.07, 6e-3, 6e-3), "ink", { p: [0, 1.55, 0.122] });
        patch([-0.085, 1.68, 0.1], 0.045, 0.04, "#c8302e", 0.3, -0.6);
        u2.add(lathe([[1e-3, 1.72], [0.3, 1.71], [0.3, 1.725], [0.12, 1.74], [0.11, 1.84], [1e-3, 1.85]], 20, 40), "straw", { r: [0, 0, 0.08] });
        u2.add(lathe([[0.118, 1.745], [0.122, 1.75], [0.12, 1.78], [0.116, 1.78]], 20, 40), "fabric.primary", { r: [0, 0, 0.08] });
        const target = (p, n, r) => {
          const t = u2.at({ p, r: aim(n) });
          t.add(cyl(r, 6e-3, 18).rotateX(Math.PI / 2), "paint.white", { p: [0, 0, -3e-3] });
          t.add(cyl(r * 0.7, 7e-3, 18).rotateX(Math.PI / 2), "paint.primary", { p: [0, 0, -3e-3] });
          t.add(cyl(r * 0.4, 8e-3, 14).rotateX(Math.PI / 2), "paint.white", { p: [0, 0, -3e-3] });
          t.add(cyl(r * 0.16, 9e-3, 10).rotateX(Math.PI / 2), "paint.primary", { p: [0, 0, -3e-3] });
        };
        target([0, 1.255, 0.127], [0, 0, 1], 0.065);
        target([0, 1.03, 0.118], [0, -0.1, 1], 0.055);
        target([-0.42, 1.36, 0.068], [0, 0, 1], 0.045);
        target([0.03, 1.69, 0.12], [0, 0.35, 1], 0.03);
        u2.mark("pad0", [0.03, 1.69, 0.125]);
        u2.mark("pad1", [0, 1.255, 0.132]);
        u2.mark("pad2", [0, 1.03, 0.123]);
        u2.mark("pad3", [-0.42, 1.36, 0.073]);
        u2.mark("top", [0, 1.85, 0]);
        return;
      }
      const base = c.m("base");
      if (v === "fencing") {
        b.add(lathe([[1e-3, 0], [0.28, 0], [0.29, 0.02], [0.27, 0.06], [0.06, 0.07], [1e-3, 0.07]], 28, 40), base);
        spring(b.at({ p: [0, 0.07, 0] }), { r: 0.045, len: 0.22, turns: 7, wire: 8e-3, look: "metal.chrome" });
        const u2 = b.part("upper", { p: [0, 0.29, 0] });
        u2.add(rod([0, 0, 0], [0, 0.75, 0], 0.022, 0.022, 10), "metal.chrome");
        u2.add(lathe([[1e-3, 0.68], [0.16, 0.69], [0.18, 0.85], [0.2, 1.05], [0.17, 1.17], [0.06, 1.2], [1e-3, 1.21]], 22, 50).scale(1, 1, 0.65), "cotton");
        u2.add(lathe([[0.17, 0.8], [0.185, 0.81], [0.185, 0.84], [0.17, 0.85]], 22, 40).scale(1, 1, 0.65), "paint.dark");
        u2.add(rod([0, 1.18, 0], [0, 1.27, 0], 0.04, 0.04, 10), "cotton");
        u2.add(lathe([[1e-3, 1.24], [0.11, 1.27], [0.13, 1.37], [0.12, 1.46], [0.07, 1.51], [1e-3, 1.52]], 18, 50).scale(1, 1, 1.05), M(2764083, "metal"));
        u2.add(lathe([[0.16, 1.18], [0.162, 1.188], [0.11, 1.252], [0.105, 1.24], [0.16, 1.18]], 18, 40), "cotton");
        const g2 = u2.part("padGlow");
        ring(g2, [0, 1.38, 0.138], [0, 0, 1]);
        ring(g2, [0, 1.02, 0.135], [0, 0, 1], 0.05);
        ring(g2, [0, 0.82, 0.122], [0, 0, 1]);
        ring(g2, [0.16, 0.95, 0.09], [0.8, 0, 0.6]);
        u2.mark("pad0", [0, 1.38, 0.14]);
        u2.mark("pad1", [0, 1.02, 0.14]);
        u2.mark("pad2", [0, 0.82, 0.125]);
        u2.mark("pad3", [0.16, 0.95, 0.095]);
        u2.mark("top", [0, 1.52, 0]);
        return;
      }
      b.add(lathe([[1e-3, 0], [0.3, 0], [0.31, 0.03], [0.29, 0.25], [0.2, 0.3], [1e-3, 0.3]], 28, 40), base);
      b.add(lathe([[0.302, 0.08], [0.31, 0.085], [0.305, 0.12], [0.297, 0.125]], 28, 40), "paint.accent");
      const u = b.part("upper", { p: [0, 0.3, 0] });
      u.add(rod([0, 0, 0], [0, 0.7, 0], 0.035, 0.03, 12), "metal.chrome");
      const sk = M(c.overridden("cloth") ? c.slot("cloth") : 11037500, "rubber");
      u.add(lathe([[0.04, 0.58], [0.13, 0.6], [0.135, 0.645], [0.1, 0.66]], 18, 40).scale(1, 1, 0.65), "rubber.black");
      u.add(lathe([[1e-3, 0.62], [0.12, 0.63], [0.17, 0.72], [0.2, 0.95], [0.23, 1.08], [0.14, 1.16], [0.06, 1.19], [1e-3, 1.2]], 22, 50).scale(1, 1, 0.6), sk);
      for (const s of [-1, 1]) u.add(ellipsoid(0.085, 0.06, 0.04, 12, 8), sk, { p: [s * 0.08, 1, 0.105] });
      for (let i = 0; i < 3; i++) for (const s of [-1, 1]) u.add(ellipsoid(0.035, 0.03, 0.02, 8, 6), sk, { p: [s * 0.04, 0.88 - i * 0.07, 0.1] });
      u.add(rod([0, 1.16, 0], [0, 1.25, 0], 0.05, 0.05, 12), sk);
      u.add(ellipsoid(0.1, 0.13, 0.11, 18, 14), sk, { p: [0, 1.33, 0] });
      for (const s of [-1, 1]) u.add(ellipsoid(0.014, 0.01, 6e-3, 8, 6), "ink", { p: [s * 0.035, 1.36, 0.103] });
      u.add(ellipsoid(0.018, 0.025, 0.02, 8, 6), sk, { p: [0, 1.32, 0.11] });
      u.add(rbox(0.04, 8e-3, 8e-3, 3e-3), "mouth.dark", { p: [0, 1.27, 0.1] });
      const g = u.part("padGlow");
      ring(g, [0, 1.4, 0.1], [0, 0.4, 1], 0.036);
      ring(g, [0, 1.235, 0.085], [0, -0.3, 1], 0.034);
      ring(g, [0, 0.98, 0.135], [0, 0, 1], 0.055);
      ring(g, [0, 0.8, 0.12], [0, 0, 1], 0.05);
      g.add(sphere(0.018, 8, 6), c.m("pad"), { p: [0, 0.04, 0.03] });
      u.mark("pad0", [0, 1.4, 0.105]);
      u.mark("pad1", [0, 1.235, 0.09]);
      u.mark("pad2", [0, 0.98, 0.14]);
      u.mark("pad3", [0, 0.8, 0.125]);
      u.mark("top", [0, 1.46, 0]);
    }
  },
  // ================================================================ robot
  robot: {
    desc: "Robot: 32 cm wind-up toy robot (tin, dial, key), 1.55 m factory robot (yellow, visor, clamp hands, hazard stripes) or 45 cm robot pet on wheels; parts head / armL / armR / legL / legR snap to mount0..mount4 with glowing sockets; assembly 0..4, eyes on / alert / off, wave",
    category: "characters",
    tags: ["robot", "toy", "android", "bot", "factory", "assembly", "pet", "droid", "workshop", "mech"],
    variants: ["toy", "factory", "pet"],
    slots: { body: "paint.primary", trim: "metal.steel", joint: "metal.dark", eyes: "glow.interact", accent: "paint.accent" },
    anchors: ["mount0", "mount1", "mount2", "mount3", "mount4", "eye"],
    budget: "medium",
    states: {
      assembly: {
        desc: "build stage 0..4: 0 torso only, 1 + legs (wheels), 2 + arms, 3 + head, 4 done; empty mounts show glowing sockets",
        default: 4,
        range: [0, 4],
        apply: (o, v) => {
          const n = Math.round(Number(v));
          const parts = [
            ["legL", 1, [3]],
            ["legR", 1, [4]],
            ["armL", 2, [1]],
            ["armR", 2, [2]],
            ["head", 3, [0]]
          ];
          for (const [name, need, socks] of parts) {
            const p = o.getObjectByName(name);
            if (p) {
              p.visible = n >= need;
              let gh = o.getObjectByName(`${name}:ghost`);
              if (!gh && n < need && p.parent) {
                gh = p.clone(true);
                gh.name = `${name}:ghost`;
                gh.traverse((m) => {
                  if (m !== gh) m.name = "";
                  m.visible = true;
                  const mesh = m;
                  if (mesh.isMesh) {
                    mesh.material = ghostMat();
                    mesh.castShadow = false;
                    mesh.customDepthMaterial = NO_SHADOW;
                    mesh.customDistanceMaterial = NO_SHADOW;
                  }
                });
                p.parent.add(gh);
              }
              if (gh) gh.visible = n < need;
            }
            for (const s of socks) {
              const so = o.getObjectByName(`socket${s}`);
              if (so) so.visible = n < need;
            }
          }
        }
      },
      eyes: {
        desc: "eye lights",
        default: "on",
        values: ["on", "alert", "off"],
        apply: (o, v) => {
          for (const e of ["on", "alert", "off"]) {
            const p = o.getObjectByName(`eyes:${e}`);
            if (p) p.visible = e === v;
          }
        }
      },
      wave: {
        desc: "right arm raise 0..1",
        default: 0,
        range: [0, 1],
        apply: (o, v) => {
          const a = o.getObjectByName("armR");
          if (a) a.rotation.z = -2.3 * Number(v);
        }
      }
    },
    gallery: {
      factory: { variant: "factory" },
      assembling: { variant: "factory", state: { assembly: 2, eyes: "off" } },
      pet: { variant: "pet", state: { wave: 0.6 } },
      toyWave: { slots: { body: "paint.secondary" }, state: { wave: 1, eyes: "alert" } }
    },
    build(c) {
      const v = c.variant;
      const b = c.b;
      const body0 = c.m("body", v === "factory" ? "paint.accent" : v === "pet" ? "plastic.white" : void 0);
      const trim = c.m("trim");
      const joint = c.m("joint");
      const accent = c.m("accent", v === "pet" ? "paint.secondary" : v === "factory" ? "paint.dark" : void 0);
      const socket = (i, p, r = 0.02) => {
        const s = b.part(`socket${i}`, { p });
        s.add(torus(r, r * 0.22, 6, 18).rotateX(Math.PI / 2), "glow.interact");
        s.p.g.visible = false;
        b.mark(`mount${i}`, p);
      };
      const eyes = (h2, pts, r, shape) => {
        for (const [e, look] of [["on", c.m("eyes")], ["alert", "glow.bad"], ["off", "plastic.dark"]]) {
          const g = h2.part(`eyes:${e}`);
          for (const p of pts) {
            if (shape === "disc") g.add(sphere(r, 12, 8).scale(1, 1, 0.45), look, { p });
            else g.add(rbox(r * 1.2, r * 2, r * 0.6, r * 0.55), look, { p });
          }
          if (e !== "on") g.p.g.visible = false;
        }
      };
      if (v === "pet") {
        b.add(lathe([[1e-3, 0.05], [0.09, 0.052], [0.125, 0.09], [0.13, 0.2], [0.115, 0.29], [0.06, 0.31], [1e-3, 0.31]], 24, 50), body0);
        b.add(lathe([[0.129, 0.15], [0.133, 0.155], [0.133, 0.185], [0.129, 0.19]], 24, 40), accent);
        b.add(sphere(0.03, 10, 8), joint, { p: [0, 0.03, -0.09] });
        b.add(rbox(0.07, 0.05, 0.01, 6e-3), "glow.ok", { p: [0, 0.22, 0.123] });
        for (const s of [-1, 1]) {
          const name = s > 0 ? "legL" : "legR";
          const w = b.part(name, { p: [s * 0.13, 0.06, 0.02] });
          w.add(torus(0.045, 0.017, 8, 20).rotateY(Math.PI / 2), "rubber.black");
          w.add(cyl(0.032, 0.03, 16).rotateZ(Math.PI / 2).translate(0.015, 0, 0), accent);
          w.mark("axle");
          socket(s > 0 ? 3 : 4, [s * 0.13, 0.06, 0.02]);
          const a = b.part(s > 0 ? "armL" : "armR", { p: [s * 0.125, 0.22, 0] });
          a.add(ellipsoid(0.022, 0.06, 0.03, 10, 8), accent, { p: [s * 0.015, -0.04, 0.01], r: [0, 0, s * 0.25] });
          socket(s > 0 ? 1 : 2, [s * 0.125, 0.22, 0], 0.016);
        }
        const h2 = b.part("head", { p: [0, 0.31, 0] });
        h2.add(cyl(0.03, 0.02, 12), joint);
        h2.add(lathe([[1e-3, 0.015], [0.08, 0.02], [0.11, 0.06], [0.11, 0.1], [0.08, 0.14], [1e-3, 0.15]], 24, 50).scale(1.15, 1, 1), body0);
        h2.add(sphere(1, 20, 12).scale(0.1, 0.055, 0.03), "plastic.dark", { p: [0, 0.085, 0.09] });
        eyes(h2, [[-0.035, 0.09, 0.115], [0.035, 0.09, 0.115]], 0.015, "pill");
        h2.add(rod([0, 0.15, 0], [0.02, 0.21, 0], 4e-3, 4e-3, 5), joint);
        h2.add(sphere(0.012, 8, 6), accent, { p: [0.02, 0.215, 0] });
        h2.mark("eye", [0, 0.09, 0.12]);
        socket(0, [0, 0.31, 0]);
        return;
      }
      const u = v === "factory" ? 1.55 / 0.33 : 1;
      const S = (x, y, z) => [x * u, y * u, z * u];
      b.add(rbox(0.13 * u, 0.12 * u, 0.085 * u, 0.014 * u), body0, { p: S(0, 0.185, 0) });
      b.add(rbox(0.09 * u, 0.03 * u, 0.07 * u, 8e-3 * u), joint, { p: S(0, 0.128, 0) });
      b.add(rbox(0.085 * u, 0.065 * u, 8e-3 * u, 4e-3 * u), v === "factory" ? "metal.dark" : trim, { p: S(0, 0.19, 0.043) });
      if (v === "toy") {
        b.add(lathe([[1e-3, 0], [0.014, 0], [0.014, 4e-3], [1e-3, 5e-3]], 16, 40), "paper.white", { p: S(-0.018, 0.2, 0.046), r: [Math.PI / 2, 0, 0] });
        b.add(rod([0, 0, 0], [8e-3, 7e-3, 0], 15e-4, 15e-4, 4), "ink", { p: S(-0.018, 0.2, 0.052) });
        b.add(sphere(7e-3, 8, 6), "glow.bad", { p: S(0.02, 0.205, 0.047) });
        b.add(sphere(7e-3, 8, 6), "glow.ok", { p: S(0.02, 0.18, 0.047) });
        b.add(rod([0, 0.19, -0.04], [0, 0.19, -0.065], 4e-3, 4e-3, 6), "metal.brass");
        for (const s of [-1, 1]) b.add(ellipsoid(0.018, 0.012, 3e-3, 10, 6), "metal.brass", { p: [s * 0.016, 0.19, -0.066] });
        for (let i = 0; i < 4; i++) b.add(sphere(4e-3, 6, 4), trim, { p: [i < 2 ? -0.056 : 0.056, i % 2 ? 0.14 : 0.23, 0.04] });
      } else {
        for (let i = 0; i < 6; i++) b.add(rbox(0.018 * u, 0.012 * u, 0.087 * u, 2e-3 * u), i % 2 ? accent : body0, { p: S(-0.05 + i * 0.02, 0.24, 0), r: [0, 0, 0.6] });
        b.add(lathe([[1e-3, 0], [0.012 * u, 0], [0.012 * u, 6e-3 * u], [1e-3, 8e-3 * u]], 16, 40), "glow.ok", { p: S(0, 0.2, 0.047), r: [Math.PI / 2, 0, 0] });
        for (let i = 0; i < 3; i++) b.add(rbox(0.05 * u, 4e-3 * u, 4e-3 * u, 15e-4 * u), "ink", { p: S(0, 0.17 - i * 8e-3, 0.048) });
      }
      for (const s of [-1, 1]) {
        const lp = S(s * 0.032, 0.12, 0);
        const l = b.part(s > 0 ? "legL" : "legR", { p: lp });
        if (v === "factory") {
          l.add(sphere(0.016 * u, 12, 8), joint);
          l.add(rod([0, 0, 0], [0, -0.096 * u, 0], 0.012 * u, 0.012 * u, 12), trim);
          l.add(rbox(0.036 * u, 0.05 * u, 0.04 * u, 8e-3 * u), body0, { p: [0, -0.045 * u, 0] });
        } else l.add(rbox(0.04 * u, 0.094 * u, 0.05 * u, 8e-3 * u), joint, { p: [0, -0.048 * u, 0] });
        l.add(rbox(0.055 * u, 0.028 * u, 0.075 * u, 8e-3 * u), v === "factory" ? "metal.dark" : body0, { p: [0, -0.106 * u, 0.01 * u] });
        socket(s > 0 ? 3 : 4, lp, 0.02 * u);
        const ap = S(s * 0.075, 0.232, 0);
        const a = b.part(s > 0 ? "armL" : "armR", { p: ap });
        a.add(sphere(0.019 * u, 12, 8), joint);
        a.add(rod([0, 0, 0], [s * 4e-3 * u, -0.08 * u, 0.01 * u], 0.01 * u, 9e-3 * u, 10), v === "factory" ? trim : joint);
        for (let i = 1; i < 4; i++) a.add(torus(0.012 * u, 3e-3 * u, 5, 12).rotateX(Math.PI / 2), v === "factory" ? joint : trim, { p: [s * 1e-3 * i * u, -0.02 * i * u, 25e-4 * i * u] });
        if (v === "factory") a.add(sphere(0.015 * u, 10, 8), joint, { p: [0, -0.05 * u, 6e-3 * u] });
        const arc = [];
        for (let i = 0; i <= 8; i++) arc.push([Math.cos(i / 8 * Math.PI) * 0.012 * u, Math.sin(i / 8 * Math.PI) * 0.012 * u, 0]);
        for (const f of [-1, 1]) a.add(sweep(arc, 35e-4 * u, { seg: 8, radial: 5, caps: "round" }), v === "factory" ? "metal.dark" : trim, { p: [s * 4e-3 * u + f * 4e-3 * u, -0.095 * u, 0.012 * u], r: [0, Math.PI / 2, f * -0.6 + Math.PI / 2] });
        socket(s > 0 ? 1 : 2, ap, 0.02 * u);
      }
      const hp = S(0, 0.245, 0);
      const h = b.part("head", { p: hp });
      h.add(cyl(0.016 * u, 0.016 * u, 12), joint);
      h.add(rbox(0.1 * u, 0.08 * u, 0.08 * u, 0.012 * u), body0, { p: [0, 0.055 * u, 0] });
      if (v === "factory") {
        h.add(rbox(0.085 * u, 0.032 * u, 0.012 * u, 6e-3 * u), "plastic.dark", { p: [0, 0.062 * u, 0.038 * u] });
        eyes(h, [[-0.02 * u, 0.062 * u, 0.045 * u], [0.02 * u, 0.062 * u, 0.045 * u]], 9e-3 * u, "pill");
        for (const s of [-1, 1]) h.add(cyl(0.016 * u, 0.012 * u, 14).rotateZ(Math.PI / 2), "metal.dark", { p: [(s * 0.053 + 6e-3) * u, 0.055 * u, 0] });
        h.add(lamp0(), "glow.hot", { p: [0, 0.094 * u, 0] });
      } else {
        eyes(h, [[-0.022, 0.062, 0.04], [0.022, 0.062, 0.04]], 0.012, "disc");
        for (let i = 0; i < 3; i++) h.add(rbox(0.04, 4e-3, 6e-3, 2e-3), trim, { p: [0, 0.035 - i * 8e-3, 0.04] });
        for (const s of [-1, 1]) h.add(cyl(0.012, 0.012, 12).rotateZ(Math.PI / 2), trim, { p: [s * 0.053 + 6e-3, 0.055, 0] });
        h.add(rod([0, 0.095, 0], [0, 0.135, 0], 25e-4, 25e-4, 5), trim);
        h.add(sphere(9e-3, 8, 6), "glow.bad", { p: [0, 0.138, 0] });
      }
      h.mark("eye", [0, 0.062 * u, 0.045 * u]);
      socket(0, hp, 0.022 * u);
      function lamp0() {
        return lathe([[1e-3, 0], [0.012 * u, 0], [0.012 * u, 0.012 * u], [1e-3, 0.02 * u]], 12, 40);
      }
    }
  },
  // ================================================================ littleAlien
  littleAlien: {
    desc: "Little alien, 0.6 m: flat-shaded blobby body, big glossy eyes, glowing antennae, stubby arms; green / purple / blue; mood state (happy / angry / surprised); head is the hit target",
    category: "characters",
    tags: ["alien", "martian", "creature", "space", "ufo", "monster", "target", "cute", "npc"],
    variants: ["green", "purple", "blue"],
    slots: { skin: "foliage.light", belly: "food.vanilla", glow: "glow.ok" },
    anchors: ["head", "eye"],
    heroScale: 1.3,
    states: {
      mood: {
        desc: "mouth / brow expression",
        default: "happy",
        values: ["happy", "angry", "surprised"],
        apply: (o, v) => {
          for (const m of ["happy", "angry", "surprised"]) {
            const p = o.getObjectByName(`mood:${m}`);
            if (p) p.visible = m === v;
          }
        }
      }
    },
    gallery: { purple: { variant: "purple", state: { mood: "angry" } }, blue: { variant: "blue", state: { mood: "surprised" } } },
    build(c) {
      const col = { green: "#86d05e", purple: "#a77ae0", blue: "#5fb8e8" }[c.variant] ?? "#86d05e";
      const skin = c.m("skin", col);
      const belly = c.m("belly");
      const b = c.b;
      const fb = (r, seed, amp = 0.06) => faceted(blob(r, { seed, amp, detail: 2 }));
      b.add(fb([0.15, 0.17, 0.13], c.seed), skin, { p: [0, 0.2, 0] });
      b.add(faceted(sphere(1, 10, 8)).scale(0.09, 0.1, 0.05), belly, { p: [0, 0.18, 0.095] });
      for (const s of [-1, 1]) {
        b.add(fb([0.06, 0.035, 0.08], c.seed + s), skin, { p: [s * 0.075, 0.03, 0.035] });
        b.add(faceted(sweep([[s * 0.11, 0.27, 0], [s * 0.19, 0.225, 0.03], [s * 0.225, 0.155, 0.06]], (t) => 0.036 - 0.01 * t, { seg: 4, radial: 7, caps: "round" })), skin);
        b.add(fb([0.036, 0.034, 0.034], c.seed + 5 + s, 0.1), skin, { p: [s * 0.23, 0.13, 0.066] });
        for (let i = -1; i <= 1; i++) b.add(faceted(sphere(0.013, 5, 4)), skin, { p: [s * (0.235 + Math.abs(i) * 8e-3), 0.1, 0.066 + i * 0.022] });
      }
      const hy = 0.46;
      b.add(fb([0.18, 0.14, 0.155], c.seed + 9, 0.05), skin, { p: [0, hy, 0] });
      for (const s of [-1, 1]) {
        const ep = [s * 0.068, hy + 0.02, 0.12];
        b.add(ellipsoid(0.048, 0.06, 0.032, 16, 12), "eye.white", { p: ep, r: [0, s * 0.3, 0] });
        b.add(ellipsoid(0.026, 0.036, 0.012, 12, 8), "ink", { p: [ep[0] + s * 4e-3, ep[1] - 4e-3, ep[2] + 0.026], r: [0, s * 0.3, 0] });
        b.add(sphere(7e-3, 6, 4), "eye.white", { p: [ep[0] + s * 4e-3 + 8e-3, ep[1] + 0.01, ep[2] + 0.037] });
        b.add(sweep([[s * 0.06, hy + 0.12, 0], [s * 0.1, hy + 0.2, 0], [s * 0.14, hy + 0.27, 0.02]], 7e-3, { seg: 6, radial: 6, caps: true }), skin);
        b.add(sphere(0.022, 10, 8), c.m("glow"), { p: [s * 0.14, hy + 0.285, 0.02] });
      }
      const mouthY = hy - 0.065;
      const mood = (name, vis) => {
        const g = b.part(`mood:${name}`);
        g.p.g.visible = vis;
        return g;
      };
      const smile = mood("happy", true);
      smile.add(sweep([[-0.05, mouthY + 0.012, 0.128], [0, mouthY - 0.012, 0.142], [0.05, mouthY + 0.012, 0.128]], 6e-3, { seg: 8, radial: 6, caps: "round" }), "ink");
      const angry = mood("angry", false);
      angry.add(sweep([[-0.04, mouthY - 0.01, 0.132], [0, mouthY + 6e-3, 0.142], [0.04, mouthY - 0.01, 0.132]], 6e-3, { seg: 8, radial: 6, caps: "round" }), "ink");
      for (const s of [-1, 1]) angry.add(rbox(0.055, 0.014, 0.022, 6e-3), "ink", { p: [s * 0.066, hy + 0.098, 0.103], r: [-0.65, s * 0.3, s * 0.35] });
      const sur = mood("surprised", false);
      sur.add(torus(0.016, 45e-4, 6, 14), "ink", { p: [0, mouthY - 4e-3, 0.14], s: [1, 1.3, 1] });
      sur.add(ellipsoid(0.015, 0.02, 6e-3, 10, 6), M(6957642, "satin"), { p: [0, mouthY - 4e-3, 0.137] });
      b.mark("head", [0, hy, 0]);
      b.mark("eye", [0, hy + 0.02, 0.15]);
    }
  }
};
export {
  lib37
};
