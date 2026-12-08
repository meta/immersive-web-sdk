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
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  OctahedronGeometry,
  PlaneGeometry,
  Vector3
} from "@iwsdk/core";
import { anchorPosition, makeAsset } from "../asset.js";
import { noise3, rod } from "../core.js";
import { colorMat, doubleSided, M } from "../look.js";
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const rgb = (c) => {
  const k = new Color(c);
  return [k.r, k.g, k.b];
};
function pathRibbon(k, curve, width) {
  const n = 140;
  const pos = [];
  const col = [];
  const idx = [];
  const t = new Vector3();
  const p = new Vector3();
  const lanes = [-1, -0.82, 0.82, 1];
  for (let i = 0; i <= n; i++) {
    curve.getPointAt(i / n, p);
    curve.getTangentAt(i / n, t);
    const l = Math.hypot(t.x, t.z) || 1;
    const sx = -t.z / l;
    const sz = t.x / l;
    for (const s of lanes) {
      const x = p.x + sx * s * width * 0.5;
      const z = p.z + sz * s * width * 0.5;
      const edge = Math.abs(s) > 0.9;
      pos.push(x, k.surfaceAt(x, z) + (edge ? 0.025 : 0.055), z);
      const v = 0.94 + 0.1 * noise3(x * 3, 0, z * 3, 11);
      if (edge) col.push(0.3 * v, 0.24 * v, 0.15 * v);
      else col.push(0.58 * v, 0.47 * v, 0.31 * v);
    }
    if (i < n) {
      const a = i * 4;
      for (let j = 0; j < 3; j++) idx.push(a + j, a + j + 1, a + j + 5, a + j, a + j + 5, a + j + 4);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  k.bgGeo(g, "vc.matte");
}
function blanketGeo(w, d, cell, a, b) {
  const nx = Math.round(w / cell);
  const nz = Math.round(d / cell);
  const pos = [];
  const col = [];
  const ca = rgb(a);
  const cb = rgb(b);
  const mix = ca.map((v, i) => (v + cb[i]) / 2);
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const x0 = -w / 2 + i * cell;
      const z0 = -d / 2 + j * cell;
      const c = i % 2 && j % 2 ? ca : i % 2 || j % 2 ? mix : cb;
      pos.push(x0, 0, z0, x0, 0, z0 + cell, x0 + cell, 0, z0 + cell, x0, 0, z0, x0 + cell, 0, z0 + cell, x0 + cell, 0, z0);
      for (let v = 0; v < 6; v++) col.push(c[0], c[1], c[2]);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.computeVertexNormals();
  return g;
}
function sampleCurve(curve, n) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const p = curve.getPointAt(i / n);
    out.push([p.x, p.z]);
  }
  return out;
}
function lowTree(k, x, z, s, leaf) {
  const y = k.surfaceAt(x, z) - 0.05;
  const h = (2.2 + k.rnd() * 0.8) * s;
  k.geo(rod([x, y, z], [x, y + h, z], 0.16 * s, 0.09 * s, 6), "bark");
  const blobs = 3 + (k.rnd() < 0.5 ? 1 : 0);
  for (let i = 0; i < blobs; i++) {
    const r = (1.2 - i * 0.18) * s * (0.85 + k.rnd() * 0.3);
    const g = new IcosahedronGeometry(r, 0);
    const pa = g.getAttribute("position");
    const sd = k.seed + Math.floor(x * 13 + z * 7) + i;
    for (let v = 0; v < pa.count; v++) {
      const px = pa.getX(v);
      const py = pa.getY(v);
      const pz = pa.getZ(v);
      const f = 0.85 + 0.3 * noise3(px * 1.7 + 3, py * 1.7, pz * 1.7, sd);
      pa.setXYZ(v, px * f, py * f * 0.85, pz * f);
    }
    g.computeVertexNormals();
    const a = k.rnd() * Math.PI * 2;
    const off = i === 0 ? 0 : 0.6 * s;
    k.geo(g, colorMat(leaf, "flat"), { p: [x + Math.cos(a) * off, y + h + r * 0.55 + i * 0.35 * s, z + Math.sin(a) * off] });
  }
}
function grassClumps(k, pts, color, tall = 1) {
  const pos = [];
  const nor = [];
  for (const [x, z] of pts) {
    const y = k.mr ? 0 : k.surfaceAt(x, z) - 0.01;
    const n = 4 + Math.floor(k.rnd() * 3);
    for (let i = 0; i < n; i++) {
      const a = k.rnd() * Math.PI;
      const h = (0.14 + k.rnd() * 0.18) * tall;
      const w = 0.025;
      const cx = x + (k.rnd() - 0.5) * 0.18;
      const cz = z + (k.rnd() - 0.5) * 0.18;
      const lean = (k.rnd() - 0.5) * 0.12;
      const dx = Math.cos(a) * w;
      const dz = Math.sin(a) * w;
      pos.push(cx - dx, y, cz - dz, cx + dx, y, cz + dz, cx + lean * Math.sin(a), y + h, cz - lean * Math.cos(a));
      for (let j = 0; j < 3; j++) nor.push(0, 1, 0);
    }
  }
  if (!pos.length) return;
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3));
  k.bgGeo(g, doubleSided(colorMat(color, "matte")));
}
function flowerDots(k, pts, colors, hMin = 0.22, hVar = 0.25) {
  const mats = colors.map((c) => colorMat(c, "matte"));
  for (const [x, z] of pts) {
    const y = k.mr ? 0 : k.surfaceAt(x, z);
    const h = hMin + k.rnd() * hVar;
    const m = mats[Math.floor(k.rnd() * mats.length)];
    k.bgGeo(new OctahedronGeometry(0.05 + k.rnd() * 0.02, 0), m, { p: [x, y + h, z], s: [1, 0.55, 1] });
  }
}
function bakeAsset(k, cache, id, pl, opts, onAnchors) {
  let a;
  try {
    a = makeAsset(id, { theme: k.theme, ...opts });
  } catch (error) {
    console.warn(`[kit ${k.id}] asset "${id}" failed:`, error.message);
    return;
  }
  a.position.set(pl.p[0], pl.p[1], pl.p[2]);
  a.rotation.set(pl.rx ?? 0, pl.ry ?? 0, 0, "YXZ");
  if (pl.s !== void 0) a.scale.setScalar(pl.s);
  a.updateMatrixWorld(true);
  onAnchors?.(a);
  const keep = [];
  a.traverse((o) => {
    const m = o;
    if (!m.isMesh || m.name === "hit") return;
    for (let p = m; p; p = p.parent) if (!p.visible) return;
    const mat = m.material;
    if (Array.isArray(mat) || m.isInstancedMesh || mat.map) {
      keep.push(m);
      return;
    }
    const sm = mat;
    const key = [
      sm.color?.getHexString(),
      sm.emissive?.getHexString(),
      sm.emissiveIntensity,
      sm.roughness,
      sm.metalness,
      sm.vertexColors,
      sm.transparent,
      sm.opacity,
      sm.side,
      sm.flatShading
    ].join("|");
    let shared = cache.get(key);
    if (!shared) {
      shared = sm;
      cache.set(key, sm);
    }
    const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
    if (shared.transparent) k.bgGeo(g, shared);
    else k.geo(g, shared);
  });
  for (const m of keep) {
    const c = m.clone();
    m.matrixWorld.decompose(c.position, c.quaternion, c.scale);
    k.add(c);
  }
}
function hillRing(k) {
  const seg = 96;
  const layers = [
    { r: 78, hMin: 12, hMax: 28, top: 11126973, foot: 9877923, sd: 31 },
    { r: 58, hMin: 5, hMax: 15, top: 7906414, foot: 6262608, sd: 17 }
  ];
  const pos = [];
  const col = [];
  const idx = [];
  for (const L of layers) {
    const base = pos.length / 3;
    const ct = rgb(L.top);
    const cf = rgb(L.foot);
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * Math.PI * 2;
      const cx = Math.cos(a);
      const sz = Math.sin(a);
      const n1 = noise3(cx * 1.6 + 5, 0, sz * 1.6, L.sd);
      const n2 = noise3(cx * 5 + 2, 1, sz * 5, L.sd + 1);
      const h = L.hMin + (L.hMax - L.hMin) * (0.65 * n1 + 0.35 * n2);
      pos.push(cx * L.r, -1.2, sz * L.r, cx * L.r, h, sz * L.r);
      col.push(...cf, ...ct);
    }
    for (let i = 0; i < seg; i++) {
      const a0 = base + i * 2;
      idx.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2);
    }
  }
  const gb = pos.length / 3;
  const gIn = rgb(7972432);
  const gOut = rgb(10469258);
  for (let i = 0; i <= seg; i++) {
    const a = i / seg * Math.PI * 2;
    pos.push(Math.cos(a) * 26, -0.45, Math.sin(a) * 26, Math.cos(a) * 80, -0.6, Math.sin(a) * 80);
    col.push(...gIn, ...gOut);
  }
  for (let i = 0; i < seg; i++) {
    const a0 = gb + i * 2;
    idx.push(a0, a0 + 2, a0 + 1, a0 + 1, a0 + 2, a0 + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const nr = g.getAttribute("normal");
  for (let i = 0; i < nr.count; i++) nr.setXYZ(i, 0, 1, 0);
  k.bgGeo(g, "vc.matte");
  const fir = colorMat(6130274, "flat");
  for (let i = 0; i < k.n(110); i++) {
    const a = k.rnd() * Math.PI * 2;
    const r = 50 + k.rnd() * 6;
    const h = 5 + k.rnd() * 6;
    k.bgGeo(new ConeGeometry(h * 0.28, h, 5, 1), fir, { p: [Math.cos(a) * r, h / 2 - 0.6, Math.sin(a) * r], r: [0, k.rnd() * 6, 0] });
  }
}
function flowerBed(k, c, r) {
  k.geo(new CylinderGeometry(r + 0.09, r + 0.12, 0.15, 22, 1), colorMat(12104358, "flat"), { p: [c[0], c[1] + 0.045, c[2]] });
  k.geo(new CylinderGeometry(r * 0.75, r, 0.1, 22, 1), colorMat(7031346, "matte"), { p: [c[0], c[1] + 0.12, c[2]] });
}
function bocceCourt(k, c, w, l, yaw) {
  const y = c[1];
  k.geo(new BoxGeometry(w, 0.04, l), colorMat(13809804, "matte"), { p: [c[0], y + 0.02, c[2]], r: [0, yaw, 0] });
  const stripe = colorMat(12888186, "matte");
  const cs = Math.cos(yaw);
  const sn = Math.sin(yaw);
  for (let i = 1; i < 6; i++) {
    const lx = -w / 2 + i / 6 * w;
    k.bgGeo(new BoxGeometry(0.035, 4e-3, l - 0.2), stripe, { p: [c[0] + cs * lx, y + 0.042, c[2] - sn * lx], r: [0, yaw, 0] });
  }
  const t = 0.1;
  const bh = 0.14;
  const timber = colorMat(9068600, "satin");
  const sides = [
    [-(w / 2 + t / 2), 0, t, l + 2 * t],
    [w / 2 + t / 2, 0, t, l + 2 * t],
    [0, -(l / 2 + t / 2), w, t],
    [0, l / 2 + t / 2, w, t]
  ];
  for (const [lx, lz, sw, sd] of sides) {
    k.geo(new BoxGeometry(sw, bh, sd), timber, { p: [c[0] + cs * lx + sn * lz, y + bh / 2, c[2] - sn * lx + cs * lz], r: [0, yaw, 0] });
  }
  k.geo(new BoxGeometry(w, 6e-3, 0.04), colorMat(16052712, "matte"), { p: [c[0], y + 0.045, c[2]], r: [0, yaw, 0] });
}
function teePad(k, c, yaw, mr) {
  const w = mr ? 0.5 : 1.2;
  const l = mr ? 0.9 : 2.4;
  k.geo(new BoxGeometry(w, 0.08, l), colorMat(13223355, "matte"), { p: [c[0], c[1] + 0.035, c[2]], r: [0, yaw, 0] });
  k.geo(new BoxGeometry(w * 0.86, 0.01, 0.06), colorMat(15921386, "matte"), { p: [c[0] + Math.sin(yaw) * l * 0.42, c[1] + 0.08, c[2] + Math.cos(yaw) * l * 0.42], r: [0, yaw, 0] });
  const side = w / 2 + 0.25;
  const sx = c[0] - Math.cos(yaw) * side + Math.sin(yaw) * l * 0.4;
  const sz = c[2] + Math.sin(yaw) * side + Math.cos(yaw) * l * 0.4;
  const s = mr ? 0.55 : 1;
  k.geo(rod([sx, c[1] - 0.05, sz], [sx, c[1] + 0.62 * s, sz], 0.035 * s, 0.035 * s, 6), "wood.mid");
  k.geo(new BoxGeometry(0.36 * s, 0.26 * s, 0.03 * s), colorMat(3111493, "satin"), { p: [sx, c[1] + 0.7 * s, sz], r: [0.25, yaw, 0] });
  k.geo(new CylinderGeometry(0.075 * s, 0.075 * s, 0.01 * s, 14), colorMat(16184296, "satin"), {
    p: [sx - Math.sin(yaw) * 0.02 * s, c[1] + 0.71 * s, sz - Math.cos(yaw) * 0.02 * s],
    r: [Math.PI / 2 + 0.25, yaw, 0]
  });
}
const parkMeadow = {
  parkMeadow: {
    desc: "Sunny park meadow: rolling grass with an open mown lawn for frisbee and pets, a timber-edged bocce court, a disc-golf tee pad and basket, a winding gravel path with benches and lamps, a picnic table, a duck pond with reeds, a wildflower bee meadow with hives, flower beds, oak and cherry trees and hazy hills under a bright sky",
    tags: ["park", "meadow", "lawn", "grass", "picnic", "frisbee", "disc golf", "bocce", "pet", "dog", "bees", "beekeeping", "flowers", "pond", "bench", "outdoor", "summer"],
    theme: "nature",
    size: [30, 30],
    spots: {
      player: "standing at the picnic table, facing the lawn",
      work: "picnic table top (0.75 m)",
      customer: "park visitor on the lawn, facing the player",
      queue: "people waiting along the path (feet points)",
      ui: "right of the picnic table, eye height",
      lawn: "centre of the open mown lawn (games, pets, throws)",
      tee: "disc-golf tee pad (feet, facing the basket)",
      basket: "disc-golf basket (base)",
      bocce: "pallino / jack ball on the bocce court",
      pet: "dog sitting beside the table",
      hives: "beehive tops in the wildflower meadow (list)",
      meadow: "centre of the wildflower patch in front of the hives",
      pond: "pond water centre (surface)",
      benches: "park bench seats along the path (list)",
      path: "path centre line (list, on the ground)"
    },
    build(k) {
      const S = Math.max(k.w, k.d);
      const cache = /* @__PURE__ */ new Map();
      const pondC = [7.2, -2.5];
      const meadowC = [-4.3, -3.4];
      const lawnCtr = [1.2, -3.8];
      const courtC = [-0.8, -3.1];
      const inLawn = (x, z, m = 0) => Math.hypot(x - lawnCtr[0], (z - lawnCtr[1]) * 1.1) < 4.4 + m;
      const inMeadow = (x, z, m = 0) => Math.hypot((x - meadowC[0]) / 1.9, (z - meadowC[1]) / 1.7) < 1 + m;
      const inCourt = (x, z, m = 0) => Math.abs(x - courtC[0]) < 1.1 + m && Math.abs(z - courtC[1]) < 2.5 + m;
      const height = (x, z) => {
        const r = Math.hypot(x, z + 2);
        const hill = smooth(11, 26, r) * (1.6 + 3.2 * noise3(x * 0.07, 0, z * 0.07, k.seed + 7));
        const roll = smooth(5, 12, r) * 0.35 * (noise3(x * 0.25, 1, z * 0.25, k.seed + 3) - 0.5);
        const pondFlat = smooth(4.2, 7, Math.hypot(x - pondC[0], z - pondC[1]));
        return (hill + roll) * pondFlat;
      };
      if (!k.mr) {
        k.sky(6135782, 14216439, 10470010);
        hillRing(k);
        const TS = S + 34;
        const ground = k.terrain({ size: TS, res: 48, height, palette: "grass", edgeDip: 0.8, seed: k.seed + 1 });
        if (ground) {
          const res = 60;
          const g = new PlaneGeometry(TS, TS, res, res);
          g.deleteAttribute("uv");
          g.rotateX(-Math.PI / 2);
          const p = g.getAttribute("position");
          const col = new Float32Array(p.count * 3);
          const lawnC = rgb(9225558);
          const grassC = rgb(7647304);
          const roughC = rgb(6265404);
          for (let i = 0; i < p.count; i++) {
            const x = p.getX(i);
            const z = p.getZ(i);
            p.setY(i, k.surfaceAt(x, z));
            const lawn = 1 - smooth(-0.6, 0.8, Math.hypot(x - lawnCtr[0], (z - lawnCtr[1]) * 1.1) - 5.2);
            const rough = smooth(0.35, 0.75, noise3(x * 0.09, 3, z * 0.09, k.seed + 21));
            const v = 0.95 + 0.08 * noise3(x * 0.4, 5, z * 0.4, k.seed + 23);
            for (let c = 0; c < 3; c++) {
              const base = grassC[c] + (roughC[c] - grassC[c]) * rough;
              col[i * 3 + c] = (base + (lawnC[c] - base) * lawn) * v;
            }
          }
          g.setAttribute("color", new BufferAttribute(col, 3));
          g.computeVertexNormals();
          ground.geometry = g;
          ground.material = M("vc.matte");
        }
      }
      const G = (x, z) => k.mr ? [x, 0, z] : k.onGround(x, z);
      const lift = (p, dy) => [p[0], p[1] + dy, p[2]];
      const tableZ = k.mr ? 0 : 3.2;
      const tableX = 0;
      const tableP = G(tableX, tableZ);
      const table = k.asset("table", { p: tableP }, { variant: "picnic" });
      table?.updateMatrixWorld(true);
      const top = table && anchorPosition(table, "top");
      const topY = top ? top.y : tableP[1] + 0.75;
      k.spot("work", [tableX, topY, tableZ]);
      const playerP = k.mr ? [0, 0, 1.15] : G(0, tableZ + 1.25);
      k.spot("player", playerP, Math.PI);
      k.spot("ui", k.mr ? [0.95, 1.35, 0.2] : [1.7, tableP[1] + 1.6, tableZ - 0.2]);
      k.asset("flyingDisc", { p: [tableX - 0.35, topY, tableZ + 0.05], ry: 0.4 }, { variant: "frisbee" });
      k.asset("flyingDisc", { p: [tableX - 0.3, topY + 0.03, tableZ + 0.1], ry: 1.4 }, { variant: "golf" });
      if (k.mr) k.asset("beeSmoker", { p: [tableX + 0.05, topY, tableZ - 0.2], ry: 0.8 });
      const petP = k.mr ? [-1.45, 0, 1.05] : G(1.9, tableZ + 0.75);
      const petYaw = k.yawTo(petP, playerP);
      k.asset("dog", { p: petP, ry: petYaw }, { variant: "retriever", state: { pose: "sit" } });
      k.spot("pet", petP, petYaw);
      const lawnP = k.mr ? [0, 0, -1.2] : G(lawnCtr[0], lawnCtr[1]);
      k.spot("lawn", lawnP);
      const basketP = k.mr ? [0.95, 0, -1.9] : G(3, -2.9);
      const teeP = k.mr ? [1.15, 0, 0.5] : G(0.85, 0.7);
      const teeYaw = Math.atan2(basketP[0] - teeP[0], basketP[2] - teeP[2]);
      teePad(k, teeP, teeYaw, k.mr);
      k.spot("tee", [teeP[0], teeP[1] + 0.08, teeP[2]], teeYaw);
      k.asset("discGolfBasket", { p: basketP, ry: 0.3 });
      k.spot("basket", basketP);
      if (!k.mr) {
        const fx = basketP[0] + 0.55;
        const fz = basketP[2] - 0.2;
        k.geo(rod([fx, basketP[1] - 0.05, fz], [fx, basketP[1] + 2.3, fz], 0.02, 0.018, 6), colorMat(15921906, "satin"));
        const flag = new BufferGeometry();
        flag.setAttribute("position", new BufferAttribute(new Float32Array([fx, basketP[1] + 2.28, fz, fx, basketP[1] + 1.86, fz, fx + 0.55, basketP[1] + 2.1, fz + 0.12]), 3));
        flag.computeVertexNormals();
        k.geo(flag, doubleSided(colorMat(16738842, "matte")));
      }
      const courtP = k.mr ? [-0.2, 0, -1.65] : G(courtC[0], courtC[1]);
      if (k.mr) bocceCourt(k, courtP, 0.75, 1.3, 0);
      else bocceCourt(k, courtP, 2.2, 5, 0);
      const jack = k.mr ? [-0.12, 0.04, -1.95] : lift(G(courtC[0] + 0.15, courtC[1] - 1.3), 0.04);
      k.asset("ball", { p: jack }, { variant: "pallino" });
      k.spot("bocce", jack);
      const bocce = k.mr ? [[-0.3, -1.85], [0.02, -2.05], [-0.35, -1.25]] : [[courtC[0] + 0.45, courtC[1] - 1.1], [courtC[0] - 0.3, courtC[1] - 1.6], [courtC[0] + 0, courtC[1] - 0.6], [courtC[0] - 0.6, courtC[1] + 2.1]];
      k.instances("ball", bocce.map(([x, z], i) => ({ p: lift(G(x, z), 0.04), ry: i })), { variant: "bocce" });
      if (k.mr) {
        k.asset("grass", { p: [-1.3, 0, -1.2] }, { variant: "patch" });
        const hive = k.asset("beehive", { p: [-1.35, 0, -1.55], ry: 0 }, { variant: "langstroth" });
        hive?.updateMatrixWorld(true);
        const ht = hive && anchorPosition(hive, "top");
        k.spotList("hives", [ht ? [ht.x, ht.y, ht.z] : [-1.35, 0.82, -1.55]]);
        k.spot("meadow", [-1.3, 0, -0.95]);
        k.instances("flower", [
          { p: [-1.75, 0, -1], ry: 0.4, s: 0.9 },
          { p: [-0.95, 0, -0.85], ry: 2.1, s: 0.8 }
        ], { variant: "wildflowers" });
        const dots2 = [];
        for (let i = 0; i < 26; i++) dots2.push([-1.3 + (k.rnd() - 0.5) * 1, -1.15 + (k.rnd() - 0.5) * 0.8]);
        flowerDots(k, dots2.filter(([x, z]) => Math.hypot(x + 1.35, z + 1.55) > 0.35), [16774880, 16765503, 11832038, 16740193], 0.12, 0.14);
        k.spot("customer", [0.75, 0, -1.3], k.yawTo([0.75, 0, -1.3], playerP));
        k.spotList("queue", [[1.25, 0, -1.1], [1.55, 0, -0.6], [1.85, 0, -0.1]]);
        k.spot("pond", [1.4, 0, -1.4]);
        k.spotList("benches", [[1.4, 0.45, 0.4]]);
        k.spotList("path", [[1.3, 0, 1], [1.3, 0, -1], [1.3, 0, -2]]);
        k.hemi(15398143, 8034906, 1);
        k.sun(16773590, 1.8, [0.5, 0.9, 0.4], { span: 3 });
        return;
      }
      const ctrl = [[-4.5, 0, 14], [-3.7, 0, 8], [-4.6, 0, 3], [-7, 0, -1.5], [-7.2, 0, -6.5], [-3.8, 0, -10.5], [1.5, 0, -11.8], [7, 0, -11], [11.5, 0, -7.5], [15, 0, -5]];
      const curve = new CatmullRomCurve3(ctrl.map((p) => new Vector3(p[0], 0, p[2])));
      pathRibbon(k, curve, 2);
      const pathPts = [];
      for (let i = 0; i <= 24; i++) {
        const p = curve.getPointAt(i / 24);
        pathPts.push(G(p.x, p.z));
      }
      k.spotList("path", pathPts);
      const pathS = sampleCurve(curve, 100);
      const nearPath = (x, z, r) => pathS.some(([px, pz]) => Math.hypot(px - x, pz - z) < r);
      const benchSeats = [];
      const benches = [];
      const lamps = [];
      for (const u of [0.13, 0.6]) {
        const p = curve.getPointAt(u);
        const t = curve.getTangentAt(u);
        const l = Math.hypot(t.x, t.z);
        let nx = t.z / l;
        let nz = -t.x / l;
        if ((lawnCtr[0] - p.x) * nx + (lawnCtr[1] - p.z) * nz < 0) {
          nx = -nx;
          nz = -nz;
        }
        const bx = p.x + nx * 1.5;
        const bz = p.z + nz * 1.5;
        const yaw = Math.atan2(nx, nz);
        benches.push({ p: G(bx, bz), ry: yaw });
        benchSeats.push([bx, k.surfaceAt(bx, bz) + 0.45, bz]);
        lamps.push({ p: G(p.x - nx * 1.45, p.z - nz * 1.45), ry: yaw });
      }
      k.instances("bench", benches, { variant: "plain" });
      k.spotList("benches", benchSeats);
      k.instances("streetLamp", lamps, { variant: "park" });
      k.asset("infoSign", { p: G(-2.4, 6), ry: 0.5 }, { variant: "trailSign", params: { text: "POND", text2: "MEADOW", text3: "PICNIC" } });
      const cust = G(1.1, -1.6);
      const custYaw = k.yawTo(cust, playerP);
      k.spot("customer", cust, custYaw);
      k.asset("crowdMember", { p: cust, ry: custYaw }, { variant: "marketGoer", seed: k.seed + 5 });
      const visitor = curve.getPointAt(0.52);
      k.asset("crowdMember", { p: G(visitor.x + 0.3, visitor.z), ry: 2.2 }, { variant: "spectator", seed: k.seed + 9 });
      k.spotList("queue", [0.2, 0.24, 0.28].map((u) => {
        const p = curve.getPointAt(u);
        return G(p.x + 0.4, p.z);
      }));
      const pondP = G(pondC[0], pondC[1]);
      k.asset("waterBody", { p: pondP, ry: 0.5 }, { variant: "pond" });
      k.spot("pond", [pondP[0], pondP[1] + 0.02, pondP[2]]);
      k.instances("pondPlants", [
        { p: G(pondC[0] + 3.3, pondC[1] + 1.2), ry: 1, s: 1 },
        { p: G(pondC[0] - 1, pondC[1] - 3.3), ry: 0.4, s: 0.9 }
      ], { variant: "cattail" });
      k.instances("duck", [{ p: [pondC[0] - 0.8, pondP[1] - 0.05, pondC[1] + 0.6], ry: 2.2 }], { variant: "mallard" });
      k.spot("meadow", G(meadowC[0], meadowC[1]));
      const hives = [];
      const hiveDefs = [
        [meadowC[0] - 0.7, meadowC[1] - 1, 0.55, "langstroth"],
        [meadowC[0] + 0.8, meadowC[1] - 1.1, 0.2, "skep"]
      ];
      hiveDefs.forEach(([x, z, ry, v], i) => {
        const p = G(x, z);
        bakeAsset(k, cache, "beehive", { p, ry }, { variant: v, seed: i + 1 }, (h) => {
          const ht = anchorPosition(h, "top");
          hives.push(ht ? [ht.x, ht.y, ht.z] : [p[0], p[1] + 0.82, p[2]]);
        });
      });
      k.spotList("hives", hives);
      const fence = [];
      for (let i = 0; i < 2; i++) fence.push({ p: G(meadowC[0] - 1.6 + i * 2.05, meadowC[1] - 2.5), ry: 0 });
      k.instances("fenceSegment", fence, { variant: "picket" });
      const offLimits = (x, z) => nearPath(x, z, 1.25) || Math.hypot(x - pondC[0], z - pondC[1]) < 4.1 || Math.hypot(x, z - tableZ) < 1.8 || inCourt(x, z, 0.25) || Math.hypot(x - teeP[0], z - teeP[2]) < 1.6;
      const nearHive = (x, z) => hiveDefs.some(([hx, hz]) => Math.hypot(hx - x, hz - z) < 0.45);
      const dots = [];
      for (let i = 0; i < k.n(420); i++) {
        const a = k.rnd() * Math.PI * 2;
        const r = Math.sqrt(k.rnd()) * 1.08;
        const x = meadowC[0] + Math.cos(a) * r * 1.9;
        const z = meadowC[1] + Math.sin(a) * r * 1.7;
        if (nearHive(x, z) || offLimits(x, z)) continue;
        dots.push([x, z]);
      }
      flowerDots(k, dots, [16774880, 16765503, 11832038, 16740193, 16230608, 9419007]);
      const sparse = [];
      for (let i = 0; i < k.n(200); i++) {
        const x = k.range(-14, 14);
        const z = k.range(-14, 10);
        if (inLawn(x, z, 0.6) || inMeadow(x, z) || offLimits(x, z)) continue;
        sparse.push([x, z]);
      }
      flowerDots(k, sparse, [16774880, 16765503, 11832038, 16740193, 16230608]);
      const tallGrass = [];
      for (let i = 0; i < k.n(140); i++) {
        const a = k.rnd() * Math.PI * 2;
        const r = Math.sqrt(k.rnd()) * 1.1;
        const x = meadowC[0] + Math.cos(a) * r * 1.9;
        const z = meadowC[1] + Math.sin(a) * r * 1.7;
        if (nearHive(x, z) || offLimits(x, z)) continue;
        tallGrass.push([x, z]);
      }
      grassClumps(k, tallGrass, 6989116, 1.8);
      k.instances("butterfly", [
        { p: lift(G(meadowC[0] - 0.2, meadowC[1] + 0.3), 0.8), ry: 0.8, s: 1.4 },
        { p: lift(G(-2.3, 2.4), 0.9), ry: 2.4, s: 1.4 }
      ], { variant: "monarch" });
      const beds = [[-2.4, 2.4, 0.5], [3, 1.9, 0.5], [4.3, 0, 0.5]];
      const tulips = [];
      beds.forEach(([bx, bz, br]) => {
        const c = G(bx, bz);
        flowerBed(k, c, br);
        for (let i = 0; i < k.n(14); i++) {
          const a = k.rnd() * 6.28;
          const r = Math.sqrt(k.rnd()) * (br - 0.1);
          const pl = { p: [bx + Math.cos(a) * r, c[1] + 0.15, bz + Math.sin(a) * r], ry: k.rnd() * 6.28, s: 1.15 + k.rnd() * 0.3 };
          tulips.push(pl);
        }
      });
      k.instances("flower", tulips, { variant: "tulip" });
      const daisies = [];
      for (let i = 0; i < k.n(6); i++) daisies.push({ p: G(-1.2 - k.rnd() * 0.7, 4 + k.rnd() * 0.6), ry: k.rnd() * 6.28 });
      k.instances("flower", daisies, { variant: "daisy" });
      const clumps = [];
      for (let i = 0; i < k.n(900); i++) {
        const x = k.range(-16, 16);
        const z = k.range(-16, 13);
        if (inLawn(x, z) || inMeadow(x, z) || inCourt(x, z, 0.3) || nearPath(x, z, 1.05) || Math.hypot(x - pondC[0], z - pondC[1]) < 3.6) continue;
        if (beds.some(([bx, bz, br]) => Math.hypot(bx - x, bz - z) < br + 0.1)) continue;
        if (Math.abs(x - teeP[0]) < 1 && Math.abs(z - teeP[2]) < 1.5) continue;
        clumps.push([x, z]);
      }
      grassClumps(k, clumps, 6134327);
      const bushes = [
        { p: G(5.4, 1.7), ry: 0.4, s: 1 },
        { p: G(-3.8, 0.3), ry: 1.9, s: 0.9 }
      ];
      for (let tries = 0; bushes.length < k.n(5) && tries < 800; tries++) {
        const a = k.rnd() * Math.PI * 2;
        const r = 8.5 + k.rnd() * 5;
        const x = Math.cos(a) * r;
        const z = -2 + Math.sin(a) * r;
        if (nearPath(x, z, 1.8) || Math.hypot(x - pondC[0], z - pondC[1]) < 4.5 || inMeadow(x, z, 0.6)) continue;
        if (z > 6 && Math.abs(x) < 4) continue;
        bushes.push({ p: G(x, z), ry: k.rnd() * 6.28, s: 0.8 + k.rnd() * 0.5 });
      }
      k.instances("bush", bushes, { variant: "green" });
      k.instances("rock", [
        { p: G(pondC[0] - 3.4, pondC[1] + 1.8), ry: 0.4, s: 0.6 },
        { p: G(pondC[0] - 2.9, pondC[1] + 2.6), ry: 1.4, s: 0.4 },
        { p: G(-9, 1), ry: 2, s: 0.7 },
        { p: G(5.5, -9.5), ry: 0.6, s: 0.8 }
      ], { variant: "boulder" });
      k.asset("tree", { p: G(-8.4, 4.2), ry: 0.6, s: 1.25 }, { variant: "oak", seed: 2 });
      k.instances("tree", [
        { p: G(10.8, -9.2), ry: 1.2, s: 1.05 },
        { p: G(-3.2, -7.8), ry: 2.6, s: 0.95 }
      ], { variant: "cherry", seed: 4 });
      const leaves = [6265916, 4950582, 7843140, 4160053];
      const want = k.n(62);
      let placed = 0;
      for (let tries = 0; placed < want && tries < 3e3; tries++) {
        const a = k.rnd() * Math.PI * 2;
        const r = 12.5 + Math.pow(k.rnd(), 0.8) * (S / 2 + 6);
        const x = Math.cos(a) * r;
        const z = -2 + Math.sin(a) * r;
        if (nearPath(x, z, 2.2)) continue;
        if (z > 9 && Math.abs(x) < 5) continue;
        lowTree(k, x, z, 0.9 + k.rnd() * 0.6, leaves[placed % leaves.length]);
        placed++;
      }
      const pines = [];
      for (let i = 0; i < k.n(9); i++) {
        const a = k.rnd() * Math.PI * 2;
        const r = 20 + k.rnd() * 6;
        const x = Math.cos(a) * r;
        const z = -2 + Math.sin(a) * r;
        if (!nearPath(x, z, 2.5)) pines.push({ p: [x, k.surfaceAt(x, z) - 0.1, z], ry: k.rnd() * 6, s: 1 + k.rnd() * 0.5 });
      }
      k.instances("tree", pines, { variant: "pine", seed: 9 });
      const bl = G(-1.9, 0.35);
      k.bgGeo(blanketGeo(1.8, 1.4, 0.2, 14172732, 16446438), "vc.matte", { p: [bl[0], bl[1] + 0.03, bl[2]], r: [0, 0.35, 0] });
      k.env({ sky: 8370158, horizon: 14281975, ground: 7313992, background: 13625077, fog: { color: 14084595, near: 25, far: 95 }, ibl: 0.8 });
      k.hemi(14676223, 6258490, 0.9);
      k.sun(16773328, 2.4, [-0.5, 0.75, 0.45], { span: 18 });
    }
  }
};
export {
  parkMeadow
};
