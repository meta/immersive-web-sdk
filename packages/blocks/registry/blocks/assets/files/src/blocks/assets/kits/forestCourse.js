/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, BufferAttribute, BufferGeometry, ConeGeometry, CylinderGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry, TorusGeometry } from "@iwsdk/core";
import { anchorPosition } from "../asset.js";
import { noise3, rbox, rod, tube } from "../core.js";
import { colorMat } from "../look.js";
const BARK = colorMat(5980208, "matte");
const BARK_DARK = colorMat(4600358, "matte");
const NEEDLES = colorMat(3828284, "leaf");
const NEEDLES_DARK = colorMat(2839858, "leaf");
const CABLE = colorMat(12896976, "metal");
const ROPE = colorMat(13481610, "cloth");
const SAFETY = colorMat(16742943, "satin");
const RING_YELLOW = colorMat(16765471, "satin");
const NET = colorMat(2763306, "cloth");
function sagLine(a, b, sag, n = 16) {
  const out = [];
  for (let i = 0; i <= n; i++) out.push(sagAt(a, b, sag, i / n));
  return out;
}
function lerp3(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
function sagAt(a, b, sag, t) {
  const p = lerp3(a, b, t);
  return [p[0], p[1] - sag * 4 * t * (1 - t), p[2]];
}
function walkBox(k, size, pos, ry = 0) {
  if (k.mr) return;
  const m = new Mesh(new BoxGeometry(size[0], size[1], size[2]), new MeshBasicMaterial({ visible: false }));
  m.position.set(pos[0], pos[1], pos[2]);
  m.rotation.y = ry;
  m.name = "kit-walk-deck";
  k.colliders.add(m);
}
function courseTree(k, x, z, h, seed) {
  const y0 = k.surfaceAt(x, z) - 0.2;
  const r0 = 0.34 + 0.05 * Math.sin(seed);
  k.geo(rod([x, y0, z], [x, y0 + h * 0.92, z], r0, 0.08, 10), seed % 2 ? BARK : BARK_DARK);
  for (let i = 0; i < 5; i++) {
    const a = seed + i / 5 * Math.PI * 2;
    k.geo(rod([x, y0 + 0.75, z], [x + Math.cos(a) * 0.75, y0 + 0.12, z + Math.sin(a) * 0.75], 0.16, 0.06, 5), BARK_DARK);
  }
  for (let i = 0; i < 3; i++) {
    const a = seed * 1.7 + i * 2.1;
    const y = y0 + h * (0.28 + i * 0.07);
    k.geo(rod([x, y, z], [x + Math.cos(a) * 0.9, y + 0.35, z + Math.sin(a) * 0.9], 0.05, 0.015, 4), BARK_DARK);
  }
  const tiers = 6;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const cy = y0 + h * (0.66 + t * 0.28);
    const r = 2.1 * (1 - t * 0.7) + 0.25 * Math.sin(seed + i);
    const g = new ConeGeometry(r, h * 0.16, 9, 1, true);
    g.rotateY(seed + i * 0.7);
    k.geo(g, i % 2 ? NEEDLES : NEEDLES_DARK, { p: [x, cy, z] });
  }
}
const CONIFER = [colorMat(2905394, "leaf"), colorMat(3893818, "leaf"), colorMat(2377516, "leaf")];
function conifer(k, x, z, h, tone, far) {
  const y0 = k.surfaceAt(x, z) - 0.1;
  const add = far ? k.bgGeo.bind(k) : k.geo.bind(k);
  add(rod([x, y0, z], [x, y0 + h * 0.35, z], h * 0.025, h * 0.018, 5), BARK_DARK);
  for (let i = 0; i < 3; i++) {
    const r = h * (0.24 - i * 0.055);
    const g = new ConeGeometry(r, h * (0.42 - i * 0.06), 6, 1, true);
    g.rotateY(x * 3 + i);
    add(g, CONIFER[(tone + i) % 3], { p: [x, y0 + h * (0.38 + i * 0.2), z] });
  }
}
function pathRibbon(k, pts, width) {
  const pos = [];
  const col = [];
  const idx = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    const tx = b[0] - a[0];
    const tz = b[2] - a[2];
    const l = Math.hypot(tx, tz) || 1;
    const sx = -tz / l;
    const sz = tx / l;
    for (const s of [-1, -0.4, 0.4, 1]) {
      const w = width * 0.5 * (1 + 0.15 * Math.sin(i * 1.7 + s));
      const x = pts[i][0] + sx * s * w;
      const z = pts[i][2] + sz * s * w;
      pos.push(x, k.surfaceAt(x, z) + (Math.abs(s) > 0.5 ? 0.02 : 0.04), z);
      const v = 0.9 + 0.1 * noise3(x * 3, 0, z * 3, 3);
      if (Math.abs(s) > 0.5) col.push(0.36 * v, 0.33 * v, 0.2 * v);
      else col.push(0.5 * v, 0.4 * v, 0.27 * v);
    }
    if (i < n - 1) {
      const o = i * 4;
      for (let j = 0; j < 3; j++) idx.push(o + j, o + j + 4, o + j + 1, o + j + 1, o + j + 4, o + j + 5);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  k.bgGeo(g, "vc.matte");
}
const FERN = [colorMat(5212732, "leaf"), colorMat(3961908, "leaf")];
function fern(k, p, size, rot) {
  for (let i = 0; i < 7; i++) {
    const a = rot + i / 7 * Math.PI * 2;
    const g = new ConeGeometry(0.07 * size * 1.6, size, 3, 1, true);
    g.scale(1, 1, 0.25);
    g.translate(0, size / 2, 0);
    g.rotateX(0.9 + i % 2 * 0.25);
    g.rotateY(a);
    k.geo(g, FERN[i % 2], { p: [p[0], p[1] + 0.02, p[2]] });
  }
}
function deck(k, o) {
  const [cx, y, cz] = o.c;
  const s = o.size;
  const h = s / 2;
  const boards = Math.round(s / 0.2);
  for (let i = 0; i < boards; i++) {
    const off = -h + (i + 0.5) * (s / boards);
    const look = i % 3 === 0 ? "wood.light" : i % 3 === 1 ? "wood.mid" : "wood.raw";
    if (o.plank === "z") k.geo(new BoxGeometry(s / boards - 0.02, 0.05, s), look, { p: [cx + off, y - 0.025, cz] });
    else k.geo(new BoxGeometry(s, 0.05, s / boards - 0.02), look, { p: [cx, y - 0.025, cz + off] });
  }
  const jh = Math.min(0.2, y);
  k.geo(rbox(s + 0.1, jh, 0.1, 0.01), "wood.dark", { p: [cx, y - jh / 2 - 0.05, cz - h] });
  k.geo(rbox(s + 0.1, jh, 0.1, 0.01), "wood.dark", { p: [cx, y - jh / 2 - 0.05, cz + h] });
  k.geo(rbox(0.1, jh, s, 0.01), "wood.dark", { p: [cx - h, y - jh / 2 - 0.05, cz] });
  k.geo(rbox(0.1, jh, s, 0.01), "wood.dark", { p: [cx + h, y - jh / 2 - 0.05, cz] });
  for (const [sx, sz] of o.posts === false ? [] : [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const px = cx + sx * (h - 0.06);
    const pz = cz + sz * (h - 0.06);
    const g = k.surfaceAt(px, pz) - 0.2;
    k.geo(rod([px, g, pz], [px, y + 1.15, pz], 0.09, 0.075, 8), "wood.dark");
    if (y - g > 1.4) {
      k.geo(rod([px, y - 1, pz], [px - sx * 0.8, y - 0.2, pz], 0.045, 0.045, 5), "wood.mid");
      k.geo(rod([px, y - 1, pz], [px, y - 0.2, pz - sz * 0.8], 0.045, 0.045, 5), "wood.mid");
    }
    k.geo(new CylinderGeometry(0.085, 0.085, 0.08, 8), SAFETY, { p: [px, y + 1.19, pz] });
  }
  if (o.trunk) {
    const [tx, tz] = o.trunk;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      k.geo(rod([tx + dx * 0.3, y - 1.4, tz + dz * 0.3], [cx + dx * (h - 0.1), y - 0.2, cz + dz * (h - 0.1)], 0.05, 0.05, 5), "wood.mid");
    }
    k.geo(new CylinderGeometry(0.36, 0.36, 0.14, 12, 1, true), "metal.dark", { p: [tx, y + 0.1, tz] });
  }
  const open = o.open ?? "";
  const sides = [
    ["n", [cx - h + 0.06, 0, cz - h + 0.06], [cx + h - 0.06, 0, cz - h + 0.06]],
    ["s", [cx - h + 0.06, 0, cz + h - 0.06], [cx + h - 0.06, 0, cz + h - 0.06]],
    ["w", [cx - h + 0.06, 0, cz - h + 0.06], [cx - h + 0.06, 0, cz + h - 0.06]],
    ["e", [cx + h - 0.06, 0, cz - h + 0.06], [cx + h - 0.06, 0, cz + h - 0.06]]
  ];
  for (const [id, a, b] of o.rails === false ? [] : sides) {
    if (open.includes(id.toUpperCase())) continue;
    const isOpen = open.includes(id);
    const runs = isOpen ? [[a, lerp3(a, b, 0.32)], [lerp3(a, b, 0.68), b]] : [[a, b]];
    for (const [p, q] of runs) {
      const post = isOpen ? q === b ? p : q : lerp3(p, q, 0.5);
      k.geo(rod([post[0], y, post[2]], [post[0], y + 1.1, post[2]], 0.045, 0.04, 6), "wood.dark");
      for (const hy of [0.55, 1.05]) {
        const pts = sagLine([p[0], y + hy, p[2]], [q[0], y + hy, q[2]], 0.04, 6);
        k.geo(tube(pts, 0.016, 6, 5), ROPE);
      }
    }
  }
  walkBox(k, [s, 0.2, s], [cx, y - 0.1, cz]);
}
function ladderGeo(k, foot, top, width = 0.5) {
  const dx = top[0] - foot[0];
  const dz = top[2] - foot[2];
  const l = Math.hypot(dx, dz) || 1;
  const px = -dz / l * width * 0.5;
  const pz = dx / l * width * 0.5;
  k.geo(rod([foot[0] + px, foot[1], foot[2] + pz], [top[0] + px, top[1], top[2] + pz], 0.035, 0.035, 6), "wood.mid");
  k.geo(rod([foot[0] - px, foot[1], foot[2] - pz], [top[0] - px, top[1], top[2] - pz], 0.035, 0.035, 6), "wood.mid");
  const len = Math.hypot(top[1] - foot[1], l);
  const rungs = Math.floor(len / 0.3);
  for (let i = 1; i <= rungs; i++) {
    const p = lerp3(foot, top, i / (rungs + 0.6));
    k.geo(rod([p[0] + px, p[1], p[2] + pz], [p[0] - px, p[1], p[2] - pz], 0.022, 0.022, 5), "wood.light");
  }
}
function ropeBridge(k, a, b, sag, width = 0.9) {
  const dx = b[0] - a[0];
  const dz = b[2] - a[2];
  const l = Math.hypot(dx, dz);
  const ux = dx / l;
  const uz = dz / l;
  const px = -uz * width * 0.5;
  const pz = ux * width * 0.5;
  const n = Math.round(l / 0.3);
  const ry = Math.atan2(-uz, ux);
  const deckPts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = sagAt(a, b, sag, t);
    deckPts.push(p);
    if (i === 0 || i === n) continue;
    const look = i % 4 === 0 ? "wood.dark" : i % 2 ? "wood.mid" : "wood.light";
    k.geo(new BoxGeometry(0.22, 0.04, width + 0.08), look, { p: [p[0], p[1] - 0.02, p[2]], r: [0, ry, 0] });
    if (i % 2 === 0) {
      const hy = 1.1 - sag * 0.65 * 4 * t * (1 - t);
      k.geo(rod([p[0] + px, p[1], p[2] + pz], [p[0] + px, p[1] + hy, p[2] + pz], 8e-3, 8e-3, 3), ROPE);
      k.geo(rod([p[0] - px, p[1], p[2] - pz], [p[0] - px, p[1] + hy, p[2] - pz], 8e-3, 8e-3, 3), ROPE);
    }
  }
  for (const sgn of [1, -1]) {
    const ox = px * sgn;
    const oz = pz * sgn;
    const foot = sagLine([a[0] + ox, a[1] - 0.03, a[2] + oz], [b[0] + ox, b[1] - 0.03, b[2] + oz], sag, 14);
    const hand = sagLine([a[0] + ox, a[1] + 1.1, a[2] + oz], [b[0] + ox, b[1] + 1.1, b[2] + oz], sag * 0.35, 14);
    k.geo(tube(foot, 0.02, 24, 5), ROPE);
    k.geo(tube(hand, 0.022, 24, 5), ROPE);
  }
  const segs = 6;
  for (let i = 0; i < segs; i++) {
    const p = sagAt(a, b, sag, (i + 0.5) / segs);
    walkBox(k, [l / segs + 0.05, 0.12, width], [p[0], p[1] - 0.06, p[2]], ry);
  }
  return deckPts;
}
function hangTrolley(k, at, ry) {
  const tr = k.asset("ziplineTrolley", { p: at, ry });
  let grip = [at[0], at[1] - 0.6, at[2]];
  if (tr) {
    tr.updateMatrixWorld(true);
    const c = anchorPosition(tr, "cable");
    if (c) tr.position.y += at[1] - c.y;
    tr.updateMatrixWorld(true);
    const g = anchorPosition(tr, "grip");
    if (g) grip = [g.x, g.y, g.z];
  }
  return grip;
}
function forestRidge(k, base, seed) {
  const pos = [];
  const col = [];
  const tri = (a, b, c, ca, cb, cc) => {
    pos.push(...a, ...b, ...c);
    col.push(...ca, ...cb, ...cc);
  };
  const ring = (r, a, y) => [Math.cos(a) * r, y, Math.sin(a) * r];
  const ng = 48;
  const gIn = [0.2, 0.3, 0.16];
  const gOut = [0.24, 0.33, 0.2];
  for (let i = 0; i < ng; i++) {
    const a0 = i / ng * Math.PI * 2;
    const a1 = (i + 1) / ng * Math.PI * 2;
    const p0 = ring(38, a0, base - 0.4);
    const p1 = ring(38, a1, base - 0.4);
    const q0 = ring(66, a0, base - 0.2);
    const q1 = ring(66, a1, base - 0.2);
    tri(p0, q1, p1, gIn, gOut, gIn);
    tri(p0, q0, q1, gIn, gOut, gOut);
  }
  const band = (r0, depth, n, hAt, low, high, teeth) => {
    for (let i = 0; i < n; i++) {
      const a0 = i / n * Math.PI * 2;
      const a1 = (i + 1) / n * Math.PI * 2;
      const h0 = hAt(a0);
      const h1 = hAt(a1);
      const b0 = ring(r0, a0, base - 0.5);
      const b1 = ring(r0, a1, base - 0.5);
      const t0 = ring(r0 + depth, a0, base + h0);
      const t1 = ring(r0 + depth, a1, base + h1);
      tri(b0, t1, b1, low, high, low);
      tri(b0, t0, t1, low, high, high);
      if (teeth) {
        const am = (a0 + a1) / 2;
        const tip = ring(r0 + depth, am, base + (h0 + h1) / 2 + 1.6 + 1.4 * noise3(Math.cos(am) * 9, 0, Math.sin(am) * 9, seed));
        tri(t0, tip, t1, high, high, high);
      }
    }
  };
  const hh = (amp, f, s) => (a) => amp * (0.55 + 0.6 * noise3(Math.cos(a) * f, Math.sin(a) * f, 1, s));
  band(64, 4, 120, hh(9, 2.2, seed), [0.12, 0.24, 0.13], [0.2, 0.34, 0.2], true);
  band(76, 5, 64, hh(22, 1.4, seed + 7), [0.32, 0.44, 0.36], [0.5, 0.6, 0.55], false);
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.computeVertexNormals();
  k.bgGeo(g, "vc.flat");
}
function lightenDark(obj, minL, tint) {
  const hsl = { h: 0, s: 0, l: 0 };
  obj.traverse((o) => {
    const m = o;
    if (!m.isMesh || !(m.material instanceof MeshStandardMaterial)) return;
    m.material.color.getHSL(hsl);
    if (hsl.l >= minL) return;
    const c = m.material.clone();
    c.color.lerp(colorMat(tint, "matte").color, 0.45);
    m.material = c;
  });
}
function segDist(x, z, a, b) {
  const dx = b[0] - a[0];
  const dz = b[2] - a[2];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t);
}
const forestCourse = {
  forestCourse: {
    desc: "Treetop adventure course on a forested hill: launch deck and gantry on the brow, timber platforms bolted round giant trunks, a long zip line across the valley with a trolley at the launch gate, a sagging plank rope bridge, a hanging-ring traverse, ladders, an arborist tree with marked branches and a ground camp with helmets, ropes and saws; dappled daylight with soft green haze",
    tags: ["zipline", "zip line", "ropes course", "treetop", "adventure park", "rope bridge", "rings", "platform", "tree surgeon", "arborist", "climbing", "forest", "woods", "campfire", "camping", "wilderness", "survival", "outdoor"],
    theme: "nature",
    size: [32, 40],
    spots: {
      player: "on the launch deck at the brow of the hill, facing the gate and the valley",
      work: "zip line trolley T-handle at the launch gate (grab here)",
      customer: "course instructor on the start platform beside the gate",
      queue: "riders waiting on the hilltop path behind the launch deck (ground)",
      ui: "left of the launch gate, eye height",
      zipStart: "zip line cable anchor on the tree behind the launch deck",
      zipEnd: "zip line cable anchor on the landing tree",
      zipline: "points along the zip line cable (list, start -> landing, use for the ride path)",
      landing: "landing platform deck centre (feet)",
      platforms: "deck centres of every platform (list, feet): launch, bridge, rings, landing",
      bridge: "rope bridge tread centre line (list, launch deck -> bridge platform)",
      rings: "hanging ring centres of the ring traverse (list, grab points)",
      ladder: "foot of the ladder up to the bridge platform (valley floor, on the terrain ~11 m below the deck)",
      surgeonTree: "trunk base of the arborist tree (ground)",
      branches: "branch points on the arborist tree to cut / climb (list)",
      ground: "hilltop gear camp in front of the helmet rack (feet)"
    },
    build(k) {
      if (k.mr) {
        const y = 0.12;
        const gzM = -0.55;
        deck(k, { c: [0, y, 0.2], size: 1.6, trunk: null, open: "N", posts: false, rails: false });
        for (const x of [-0.75, 0.75]) {
          k.geo(rod([x, 0, gzM], [x, 2.5, gzM], 0.06, 0.05, 8), "wood.dark");
          k.geo(new CylinderGeometry(0.075, 0.075, 0.1, 10), "metal.dark", { p: [x, y + 0.9, gzM] });
        }
        k.geo(rbox(1.7, 0.12, 0.12, 0.01), "wood.dark", { p: [0, 2.36, gzM] });
        k.geo(rbox(1.44, 0.06, 0.06, 0.02), SAFETY, { p: [0, y + 0.9, gzM] });
        k.geo(rbox(0.9, 0.18, 0.025, 0.01), colorMat(3103290, "satin"), { p: [0, 2.14, gzM - 0.02] });
        k.geo(rod([0, 0, 1.3], [0, 2.6, 1.3], 0.08, 0.07, 8), "wood.dark");
        k.geo(rod([0, 0, -2.05], [0, 2.5, -2.05], 0.07, 0.06, 8), "wood.dark");
        const za = [0, 2.55, 1.3];
        const zb = [0, 2.4, -2.05];
        k.geo(tube(sagLine(za, zb, 0.03, 8), 9e-3, 12, 5), CABLE);
        const grip = hangTrolley(k, sagAt(za, zb, 0.03, 0.5), Math.PI);
        const bA = [0, y, -0.62];
        const bB = [0, y, -1.62];
        const bridge = ropeBridge(k, bA, bB, 0.04, 0.6);
        for (const x of [-0.3, 0.3]) k.geo(rod([x, 0, -1.66], [x, y + 1.15, -1.66], 0.035, 0.03, 6), "wood.dark");
        deck(k, { c: [0, y, -1.86], size: 0.5, trunk: null, posts: false, rails: false });
        const ringsM = [];
        for (const x of [-0.5, 0.5]) {
          const c = [x, 1.9, gzM];
          k.geo(rod([x, 2.3, gzM], [x, c[1] + 0.2, gzM], 8e-3, 8e-3, 4), ROPE);
          const ring = new TorusGeometry(0.2, 0.032, 8, 20);
          ring.rotateY(Math.PI / 2);
          k.geo(ring, x < 0 ? SAFETY : RING_YELLOW, { p: c });
          ringsM.push(c);
        }
        const gb = { x: 1.25, z: 0.2, ry: -0.5 };
        const bc = Math.cos(gb.ry);
        const bs = Math.sin(gb.ry);
        const onB = (dx, dy, dz) => [gb.x + dx * bc + dz * bs, dy, gb.z - dx * bs + dz * bc];
        k.geo(rbox(0.5, 0.05, 1.2, 0.01), "wood.mid", { p: onB(0, 0.72, 0), r: [0, gb.ry, 0] });
        for (const [dx, dz] of [[-0.2, -0.55], [0.2, -0.55], [-0.2, 0.55], [0.2, 0.55]]) k.geo(rod(onB(dx, 0, dz), onB(dx, 0.7, dz), 0.025, 0.025, 6), "wood.dark");
        k.asset("crate", { p: onB(0, 0.745, -0.3), ry: gb.ry + Math.PI / 2 }, { variant: "wood" });
        k.asset("helmet", { p: onB(0, 1.1, -0.3), ry: gb.ry + 2.4 }, { variant: "bike" });
        k.asset("climbingRope", { p: onB(0.02, 0.745, 0.25), ry: gb.ry + 1.1 });
        k.asset("pruningSaw", { p: onB(0, 0.76, 0.48), rx: -Math.PI / 2, ry: gb.ry + 1.4 }, { variant: "bowSaw" });
        k.asset("woodLog", { p: [-1, 0, -0.9], ry: 0.4 }, { variant: "stump" });
        k.spot("work", grip);
        k.spot("player", [0, y, 0.75], Math.PI);
        k.spot("customer", [0.8, 0, -0.9], k.yawTo([0.8, 0, -0.9], [0, 0, 0.75]));
        k.spotList("queue", [[1.4, 0, 1.2], [1.9, 0, 1.7], [2.4, 0, 2.2]]);
        k.spot("ui", [-0.95, 1.45, -0.2]);
        k.spot("zipStart", za);
        k.spot("zipEnd", zb);
        k.spotList("zipline", sagLine(za, zb, 0.03, 8));
        k.spot("landing", [0, y, -1.86]);
        k.spotList("platforms", [[0, y, 0.2], [0, y, -1.86]]);
        k.spotList("bridge", [bridge[1], bridge[bridge.length - 2]]);
        k.spotList("rings", ringsM);
        k.spot("ladder", [0, 0, 1.2]);
        k.spot("surgeonTree", [-1, 0, -0.9]);
        k.spotList("branches", [[-1, 0.45, -0.9], [-1, 1.4, -0.9]]);
        k.spot("ground", onB(-0.6, 0, 0));
        k.hemi(15398116, 6969920, 1);
        k.sun(16773334, 1.8, [0.4, 0.9, 0.5], { span: 3 });
        return;
      }
      k.backdrop("skyDome", { p: [0, -12, 0] }, { variant: "day" });
      forestRidge(k, -13, k.seed + 11);
      const S = Math.max(k.w, k.d) + 44;
      const half = S / 2;
      const hill = (x, z) => Math.hypot(x + 1, Math.max(0, z - 3.5) * 0.35 + Math.min(0, z - 3.5));
      const sstep = (a, b, v) => {
        const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
        return t * t * (3 - 2 * t);
      };
      const height = (x, z) => {
        const r = hill(x, z);
        const roll = (noise3(x * 0.07, 0, z * 0.07, k.seed + 5) - 0.5) * 2.2 + (noise3(x * 0.22, 2, z * 0.22, k.seed + 9) - 0.5) * 0.7;
        const mound = 3.2 * Math.exp(-((x + 3) ** 2 + (z + 28) ** 2) / 50);
        return -11 * sstep(3.6, 8.5, r) + mound + roll * sstep(4, 8, r);
      };
      k.terrain({ size: S, res: 46, height, palette: "forest", edgeDip: 2, seed: k.seed + 2 });
      k.floor(9, 9, [-1, 2.5]);
      const A = { x: 0, z: 0.1, y: 0.3 };
      const Bp = { x: 7.6, z: -4.2, y: 0.1 };
      const Cp = { x: 7, z: -10.4, y: -0.4 };
      const L = { x: -3, z: -28, y: k.surfaceAt(-3, -28) + 2.4 };
      const T0 = { x: 0, z: 3.4 };
      courseTree(k, T0.x, T0.z, 17, 1);
      courseTree(k, Bp.x, Bp.z, 19, 2);
      courseTree(k, Cp.x, Cp.z, 19, 3);
      courseTree(k, L.x, L.z, 15, 4);
      deck(k, { c: [A.x, A.y, A.z], size: 3.4, trunk: null, open: "Nes" });
      deck(k, { c: [Bp.x, Bp.y, Bp.z], size: 2.8, trunk: [Bp.x, Bp.z], open: "wsn" });
      deck(k, { c: [Cp.x, Cp.y, Cp.z], size: 2.8, trunk: [Cp.x, Cp.z], open: "ns" });
      deck(k, { c: [L.x, L.y, L.z], size: 3.2, trunk: [L.x, L.z], open: "s", plank: "z" });
      k.spotList("platforms", [[A.x, A.y, A.z], [Bp.x, Bp.y, Bp.z], [Cp.x, Cp.y, Cp.z], [L.x, L.y, L.z]]);
      k.spot("landing", [L.x, L.y, L.z]);
      for (let i = 0; i < 2; i++) k.geo(rbox(1, 0.1, 0.32, 0.02), "wood.mid", { p: [A.x + 0.9, 0.05 + i * 0.1, A.z + 1.95 - i * 0.12] });
      const lf = k.onGround(Bp.x, Bp.z + 3.2);
      ladderGeo(k, lf, [Bp.x, Bp.y + 0.9, Bp.z + 1.42], 0.55);
      k.spot("ladder", lf);
      ladderGeo(k, k.onGround(Cp.x, Cp.z - 3), [Cp.x, Cp.y + 0.9, Cp.z - 1.42], 0.55);
      ladderGeo(k, k.onGround(L.x, L.z + 3), [L.x, L.y + 0.9, L.z + 1.62], 0.55);
      const zipStart = [T0.x, A.y + 4.45, T0.z];
      const zipEnd = [L.x, L.y + 2.4, L.z];
      const zsag = 0.8;
      const zipPts = sagLine(zipStart, zipEnd, zsag, 48);
      k.geo(tube(zipPts, 0.024, 96, 5), CABLE);
      for (let i = 1; i < 8; i++) k.geo(new SphereGeometry(0.11, 8, 6), i % 2 ? SAFETY : "paint.white", { p: sagAt(zipStart, zipEnd, zsag, 0.12 + i * 0.1) });
      k.spot("zipStart", zipStart);
      k.spot("zipEnd", zipEnd);
      k.spotList("zipline", zipPts.filter((_, i) => i % 4 === 0));
      k.geo(new CylinderGeometry(0.38, 0.38, 0.2, 12, 1, true), "metal.steel", { p: zipStart });
      k.geo(new CylinderGeometry(0.34, 0.34, 0.2, 12, 1, true), "metal.steel", { p: zipEnd });
      k.geo(new CylinderGeometry(0.1, 0.1, 0.5, 10), SAFETY, { p: sagAt(zipStart, zipEnd, zsag, 0.93), r: [Math.PI / 2, 0, 0] });
      const gz = A.z - 1.55;
      const tg = (T0.z - gz) / (T0.z - L.z);
      const cg = sagAt(zipStart, zipEnd, zsag, tg);
      const gx = cg[0];
      const beamY = cg[1] - 0.12;
      for (const x of [-1.6, 1.6]) {
        k.geo(rod([gx + x, k.surfaceAt(gx + x, gz) - 0.3, gz], [gx + x, beamY + 0.75, gz], 0.1, 0.085, 8), "wood.dark");
        k.geo(rod([gx + x, beamY - 0.8, gz], [gx + x - Math.sign(x) * 0.5, beamY - 0.06, gz], 0.04, 0.04, 5), "wood.mid");
        k.geo(new CylinderGeometry(0.11, 0.11, 0.1, 10), SAFETY, { p: [gx + x, beamY + 0.78, gz] });
      }
      k.geo(rbox(3.45, 0.18, 0.18, 0.02), "wood.dark", { p: [gx, beamY, gz] });
      k.geo(rbox(0.3, 0.1, 0.24, 0.02), "metal.steel", { p: [gx, beamY + 0.12, gz] });
      k.geo(rbox(2.4, 0.36, 0.03, 0.01), colorMat(3103290, "satin"), { p: [gx, beamY + 0.42, gz - 0.06] });
      k.geo(rbox(2.25, 0.05, 0.035, 0.01), "paint.accent", { p: [gx, beamY + 0.42, gz - 0.07] });
      k.geo(rbox(3.2, 0.07, 0.07, 0.02), SAFETY, { p: [gx, A.y + 0.95, gz - 0.02] });
      for (const x of [-1.6, 1.6]) k.geo(new CylinderGeometry(0.115, 0.115, 0.12, 10), "metal.dark", { p: [gx + x, A.y + 0.95, gz] });
      const tt = (T0.z - (gz - 0.3)) / (T0.z - L.z);
      const ryZip = Math.atan2(zipEnd[0] - zipStart[0], zipEnd[2] - zipStart[2]);
      k.spot("work", hangTrolley(k, sagAt(zipStart, zipEnd, zsag, tt), ryZip));
      k.spot("player", [A.x, A.y, A.z + 0.1], Math.PI);
      const cust = [A.x - 1, A.y, gz + 0.45];
      k.spot("customer", cust, k.yawTo(cust, [A.x, A.y, A.z + 0.1]));
      k.spot("ui", [gx - 1.25, A.y + 1.6, gz + 0.2]);
      const hr = { x: A.x - 1.25, z: A.z + 1.4 };
      for (const dx of [-0.38, 0.38]) k.geo(rod([hr.x + dx, A.y, hr.z], [hr.x + dx, A.y + 1.25, hr.z], 0.03, 0.03, 6), "wood.dark");
      for (const hy of [0.6, 1.2]) k.geo(rbox(0.86, 0.04, 0.3, 0.01), "wood.mid", { p: [hr.x, A.y + hy, hr.z] });
      const deckHelmets = [
        { p: [hr.x - 0.2, A.y + 1.22, hr.z], ry: 0.4 },
        { p: [hr.x + 0.15, A.y + 0.62, hr.z], ry: -0.3 }
      ];
      k.asset("climbingRope", { p: [A.x + 0.55, A.y, gz + 0.35], ry: 0.7 });
      k.geo(rbox(0.42, 0.26, 0.03, 0.01), "paint.white", { p: [gx - 1.6 + 0.12, A.y + 1.45, gz + 0.12], r: [0, 0, 0] });
      k.geo(rbox(0.36, 0.06, 0.035, 0.01), SAFETY, { p: [gx - 1.6 + 0.12, A.y + 1.52, gz + 0.12] });
      k.geo(rbox(0.3, 0.035, 0.035, 0.01), "paint.dark", { p: [gx - 1.6 + 0.12, A.y + 1.4, gz + 0.12] });
      const ba = [A.x + 1.7, A.y, A.z + 0.05];
      const bb = [Bp.x - 1.4, Bp.y, Bp.z];
      k.spotList("bridge", ropeBridge(k, ba, bb, 0.5).filter((_, i) => i % 2 === 0));
      const ux = (Cp.x - Bp.x) / Math.hypot(Cp.x - Bp.x, Cp.z - Bp.z);
      const uz = (Cp.z - Bp.z) / Math.hypot(Cp.x - Bp.x, Cp.z - Bp.z);
      const ra = [Bp.x + ux * 1.4, Bp.y + 2.7, Bp.z + uz * 1.4];
      const rb = [Cp.x - ux * 1.4, Cp.y + 2.7, Cp.z - uz * 1.4];
      k.geo(tube(sagLine(ra, rb, 0.12, 10), 0.016, 20, 5), CABLE);
      k.geo(tube(sagLine([ra[0], Bp.y, ra[2]], [rb[0], Cp.y, rb[2]], 0.2, 10), 0.016, 20, 5), CABLE);
      const rings = [];
      const nr = 6;
      const ringYaw = Math.atan2(ux, uz);
      for (let i = 1; i <= nr; i++) {
        const top = sagAt(ra, rb, 0.12, i / (nr + 1));
        const drop = 0.55 + i % 2 * 0.1;
        const c = [top[0], top[1] - drop - 0.21, top[2]];
        k.geo(rod(top, [c[0], c[1] + 0.21, c[2]], 0.012, 0.012, 4), ROPE);
        const ring = new TorusGeometry(0.21, 0.035, 8, 20);
        ring.rotateY(ringYaw + Math.PI / 2);
        k.geo(ring, i % 2 ? SAFETY : RING_YELLOW, { p: c });
        rings.push(c);
      }
      k.spotList("rings", rings);
      const na = [ra[0], Bp.y - 1.7, ra[2]];
      const nb = [rb[0], Cp.y - 1.7, rb[2]];
      const nx = -uz;
      const nz = ux;
      for (let i = 0; i <= 10; i++) {
        const p = sagAt(na, nb, 0.3, i / 10);
        k.geo(rod([p[0] - nx * 0.9, p[1], p[2] - nz * 0.9], [p[0] + nx * 0.9, p[1], p[2] + nz * 0.9], 9e-3, 9e-3, 3), NET);
      }
      for (const o of [-0.9, -0.3, 0.3, 0.9]) k.geo(tube(sagLine([na[0] + nx * o, na[1], na[2] + nz * o], [nb[0] + nx * o, nb[1], nb[2] + nz * o], 0.3, 10), 0.01, 16, 3), NET);
      k.instances("rock", [
        { p: k.onGround(-3.4, -2.6, -1.6), ry: 2.6, s: 0.9 },
        { p: k.onGround(3.6, -2.2, -1.8), ry: -2.4, s: 0.8 },
        { p: k.onGround(-1.2, -4.6, -2.2), ry: 3.1, s: 1 }
      ], { variant: "cliff" });
      const st = { x: -4.9, z: 0.9 };
      const sy = k.surfaceAt(st.x, st.z);
      const surgeon = k.asset("tree", { p: [st.x, sy - 0.05, st.z], ry: 2.2, s: 1.3 }, { variant: "climbable", seed: k.seed + 4 });
      if (surgeon) lightenDark(surgeon, 0.2, 9071182);
      k.spot("surgeonTree", [st.x, sy, st.z]);
      const branches = [];
      if (surgeon) {
        surgeon.updateMatrixWorld(true);
        for (let i = 0; i < 8; i++) {
          const b = anchorPosition(surgeon, `branch${i}`);
          if (b) branches.push([b.x, b.y, b.z]);
        }
      }
      k.spotList("branches", branches.length ? branches : [[st.x, sy + 3, st.z], [st.x, sy + 4.5, st.z]]);
      k.asset("ladder", { p: [st.x + 0.75, sy, st.z + 0.6], ry: -0.9, rx: -0.28 }, { variant: "wood" });
      k.asset("woodLog", { p: k.onGround(st.x + 1.6, st.z + 1.9), ry: 0.8 }, { variant: "stump" });
      const gc = { x: -3.9, z: 4.2 };
      const gy = k.surfaceAt(gc.x, gc.z);
      k.spot("ground", [gc.x, gy, gc.z - 0.9]);
      const ryC = 0.5;
      const cs = Math.sin(ryC);
      const cc = Math.cos(ryC);
      const at = (dx, dy, dz) => [gc.x + dx * cc + dz * cs, gy + dy, gc.z - dx * cs + dz * cc];
      k.geo(rbox(2.2, 0.06, 0.5, 0.01), "wood.mid", { p: at(0, 0.85, 0), r: [0, ryC, 0] });
      k.geo(rbox(2.2, 0.06, 0.4, 0.01), "wood.mid", { p: at(0, 0.35, 0.02), r: [0, ryC, 0] });
      for (const dx of [-1, 1]) {
        k.geo(rod(at(dx, -0.1, 0.2), at(dx, 1.95, 0.2), 0.05, 0.045, 6), "wood.dark");
        k.geo(rod(at(dx, -0.1, -0.2), at(dx, 0.9, -0.2), 0.04, 0.04, 6), "wood.dark");
      }
      k.geo(rbox(2.6, 0.04, 1, 0.01), colorMat(4156218, "satin"), { p: at(0, 1.98, 0), r: [-0.2, ryC, 0] });
      k.instances("helmet", [...deckHelmets, ...[-0.45, 0.4].map((dx, i) => ({ p: at(dx, 0.88, -0.05), ry: ryC + Math.PI + 0.3 * i }))], { variant: "bike" });
      k.asset("pruningSaw", { p: at(0.85, 0.88, 0.1), rx: -Math.PI / 2, ry: ryC + 1.4 }, { variant: "bowSaw" });
      k.asset("signboard", { p: k.onGround(1.9, 2.4), ry: -0.5 }, { variant: "aFrame", params: { text: "HELMETS ON" } });
      k.asset("infoSign", { p: k.onGround(-1.4, 2.3), ry: 0.3 }, { variant: "trailSign", params: { text: "ZIP LINE", text2: "BRIDGE" } });
      const trail = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        trail.push([A.x + 0.9 + Math.sin(t * 2.4) * 0.8 - t * 0.4, 0, A.z + 9.5 - t * 7.3]);
      }
      pathRibbon(k, trail, 1.1);
      pathRibbon(k, [[gc.x + 0.4, 0, gc.z - 0.9], [gc.x + 1.6, 0, gc.z - 0.2], [A.x - 0.4, 0, A.z + 3.2], [A.x + 0.5, 0, A.z + 3.6]], 0.8);
      k.spotList("queue", [0, 1, 2].map((i) => k.onGround(A.x + 0.9 + i * 0.3, A.z + 2.6 + i * 0.75)));
      const keepOut = (x, z) => {
        for (const p of [A, Bp, Cp, L, T0]) if (Math.hypot(x - p.x, z - p.z) < 3) return true;
        if (hill(x, z) < 6) return true;
        if (Math.hypot(x - st.x, z - st.z) < 3) return true;
        if (segDist(x, z, ba, bb) < 2.2 || segDist(x, z, ra, rb) < 2.4) return true;
        const t = Math.max(0, Math.min(1, (A.z - z) / (A.z - L.z)));
        if (z < A.z && z > L.z && Math.abs(x - (A.x + (L.x - A.x) * t)) < 1.2 + 1.2 * (1 - t)) return true;
        return false;
      };
      const zipT = (z) => Math.max(0, Math.min(1, (T0.z - z) / (T0.z - L.z)));
      const zipTop = (z) => sagAt(zipStart, zipEnd, zsag, zipT(z))[1];
      const zipClear = (x, z, top, r) => {
        if (z > T0.z || z < L.z + 2) return true;
        const cx = zipStart[0] + (zipEnd[0] - zipStart[0]) * zipT(z);
        return Math.abs(x - cx) > r + 0.8 || top < zipTop(z) - 0.8;
      };
      const pines = [];
      const tall = [];
      const R = half - 2;
      let fill = 0;
      for (let tries = 0; tries < 6e3 && fill < k.n(270); tries++) {
        const x = k.range(-R, R);
        const z = k.range(-R, R);
        if (keepOut(x, z)) continue;
        const y = k.surfaceAt(x, z);
        const dist = Math.hypot(x - A.x, z - A.z);
        const near = dist < 15;
        const cap = z < A.z + 1 && dist < 24 ? A.y + 0.4 + Math.max(0, dist - 10) * 0.5 - y : 99;
        let h = 7 + k.rnd() * 6;
        if (h > cap) h = cap;
        if (h < 3) continue;
        if (!zipClear(x, z, y + h * 1.05, h * 0.26)) h = Math.min(h, zipTop(z) - 0.8 - y);
        if (h < 3) continue;
        const r = k.rnd();
        if (r < 0.05 && tall.length < k.n(9) && dist > 12 && zipClear(x, z, y + 20, 2.6)) tall.push([x, y, z]);
        else if (near && r < 0.4 && pines.length < k.n(26) && cap > 8 && zipClear(x, z, y + 12, 2.4)) pines.push({ p: [x, y - 0.15, z], ry: k.rnd() * 6.28, s: Math.min(cap / 6, 1.3 + k.rnd() * 0.7) });
        else {
          conifer(k, x, z, h, Math.floor(k.rnd() * 3), !near);
          fill++;
        }
      }
      tall.forEach((p, i) => courseTree(k, p[0], p[2], 14 + i % 4 * 1.5, 10 + i));
      for (let i = 0; i < k.n(9); i++) {
        const a = Math.PI * (0.15 + i / 8 * 0.7) + k.range(-0.1, 0.1);
        const x = -1 + Math.cos(a) * 7.5;
        const z = 4 + Math.sin(a) * 7.5;
        pines.push({ p: [x, k.surfaceAt(x, z) - 0.15, z], ry: k.rnd() * 6, s: 1.2 + k.rnd() * 0.5 });
      }
      k.instances("tree", pines, { variant: "pine", seed: 3 });
      const bushes = [];
      const rocks = [];
      const shrooms = [];
      for (let i = 0; i < k.n(46); i++) {
        const a = k.rnd() * Math.PI * 2;
        const rr = 2.5 + Math.pow(k.rnd(), 1.4) * 16;
        const x = -1 + Math.cos(a) * rr;
        const z = 1 + Math.sin(a) * rr;
        if (Math.abs(x - A.x) < 2.1 && Math.abs(z - A.z) < 2.1) continue;
        if (Math.hypot(x - gc.x, z - gc.z) < 1.6) continue;
        const p = k.onGround(x, z, -0.03);
        const r = k.rnd();
        if (r < 0.45) {
          fern(k, p, 0.5 + k.rnd() * 0.4, k.rnd() * 6);
        } else if (r < 0.68) {
          if (bushes.length < k.n(4)) bushes.push({ p, ry: k.rnd() * 6, s: 0.6 + k.rnd() * 0.5 });
        } else if (r < 0.86 && rocks.length < k.n(4)) rocks.push({ p: [x, p[1] - 0.15, z], ry: k.rnd() * 6, s: 0.4 + k.rnd() * 0.7 });
        else if (shrooms.length < k.n(2)) shrooms.push({ p, ry: k.rnd() * 6, s: 1.6 });
      }
      k.instances("bush", bushes, { variant: "green" });
      k.instances("rock", rocks, { variant: "boulder" });
      k.instances("mushroom", shrooms, { variant: "cluster" });
      k.instances("woodLog", [{ p: k.onGround(-1.5, -12), ry: 0.4 }, { p: k.onGround(4.5, -17), ry: 2 }], { variant: "log" });
      k.env({ sky: 10275048, horizon: 14083792, ground: 4872756, background: 13163723, fog: { color: 13031618, near: 16, far: 85 }, ibl: 0.7 });
      k.hemi(15003903, 4872754, 0.75);
      k.sun(16772300, 2, [-0.45, 0.8, 0.35], { span: 24 });
    }
  }
};
export {
  forestCourse
};
