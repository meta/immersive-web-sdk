/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  Vector3
} from "@iwsdk/core";
import { anchorPosition } from "../asset.js";
import { lathe, noise3, paint, rbox, rod } from "../core.js";
import { blob } from "../geo.js";
import { colorMat } from "../look.js";
const sstep = (a, b, t) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
};
const CX = 1.5;
const CZ = -15;
const RIM = 41;
const rimHeight = (a) => 9.6 + 1.7 * Math.sin(a * 3 + 1.2) + 1 * Math.sin(a * 7 + 0.4) + 0.5 * Math.sin(a * 13);
function craterHeight(x, z, seed) {
  const d = Math.hypot(x - CX, z - CZ);
  const a = Math.atan2(z - CZ, x - CX);
  const rimH = rimHeight(a);
  let y;
  if (d < RIM) {
    const t = d / RIM;
    const wall = Math.pow(sstep(0.6, 1, t), 2.3);
    const terrace = 0.9 * sstep(0.8, 0.85, t) * (1 - sstep(0.89, 0.95, t));
    y = rimH * wall + terrace + 3.6 * Math.exp(-Math.pow(d / 4.6, 2)) + 1.2 * Math.exp(-Math.pow(d / 9, 2));
  } else y = rimH * Math.exp(-Math.pow((d - RIM) / 8, 1.3));
  const calm = 0.35 + 0.65 * sstep(6, 22, Math.hypot(x, z - 2));
  y += calm * ((noise3(x * 0.06, 0, z * 0.06, seed) - 0.5) * 1.2 + (noise3(x * 0.22, 1, z * 0.22, seed + 1) - 0.5) * 0.3);
  return y;
}
const glow = (color) => colorMat(color, "glow");
function concat(parts) {
  const arrs = parts.map((p) => (p.index ? p.toNonIndexed() : p).getAttribute("position").array);
  const pos = new Float32Array(arrs.reduce((s, a) => s + a.length, 0));
  let o = 0;
  for (const a of arrs) {
    pos.set(a, o);
    o += a.length;
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
function crystal(len, r) {
  const body = new CylinderGeometry(r, r * 1.1, len * 0.7, 6);
  body.translate(0, len * 0.35, 0);
  const tip = new ConeGeometry(r, len * 0.3, 6, 1, true);
  tip.translate(0, len * 0.85, 0);
  return concat([body, tip]);
}
function crystalSite(k, at, size, main, accent) {
  const base = blob([0.55 * size, 0.28 * size, 0.5 * size], { seed: Math.floor(k.rnd() * 99), amp: 0.3, detail: 1 });
  paint(base, (_x, y) => new Color(4008486).multiplyScalar(0.8 + 0.5 * Math.max(0, y / (0.28 * size))), true);
  k.geo(base, "vc.flat", { p: [at[0], at[1] - 0.05, at[2]] });
  const n = 6 + Math.floor(k.rnd() * 4);
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2 + k.rnd() * 0.5;
    const rr = i === 0 ? 0 : (0.08 + k.rnd() * 0.22) * size;
    const len = (0.35 + k.rnd() * 0.55) * size * (i === 0 ? 1.5 : 1);
    const tilt = i === 0 ? 0.08 : 0.3 + k.rnd() * 0.45;
    k.geo(crystal(len, (0.05 + k.rnd() * 0.04) * size * (i === 0 ? 1.4 : 1)), i % 3 === 2 ? accent : main, {
      p: [at[0] + Math.cos(a) * rr, at[1] + 0.05 * size, at[2] + Math.sin(a) * rr],
      r: [Math.sin(a) * tilt, 0, -Math.cos(a) * tilt]
    });
  }
}
function groundRing(k, cx, cz, r0, r1, look, seg = 40) {
  const pos = [];
  const idx = [];
  for (let i = 0; i <= seg; i++) {
    const a = i / seg * Math.PI * 2;
    for (const r of [r0, r1]) {
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      pos.push(x, k.surfaceAt(x, z) + 0.05, z);
    }
    if (i < seg) {
      const b = i * 2;
      idx.push(b, b + 1, b + 3, b, b + 3, b + 2);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  k.bgGeo(g, look);
}
function ruts(k, ctrl, gauge = 1.9, w = 0.42) {
  const curve = new CatmullRomCurve3(ctrl.map(([x, z]) => new Vector3(x, 0, z)));
  const len = curve.getLength();
  const n = Math.max(8, Math.round(len / 0.14));
  const pos = [];
  const col = [];
  const idx = [];
  const p = new Vector3();
  const t = new Vector3();
  const dark = new Color(7221789);
  const mid = new Color(9060646);
  const ground = new Color(11819055);
  for (const side of [-1, 1]) {
    const base = pos.length / 3;
    for (let i = 0; i <= n; i++) {
      curve.getPointAt(i / n, p);
      curve.getTangentAt(i / n, t);
      const sx = -t.z;
      const sz = t.x;
      const l = Math.hypot(sx, sz) || 1;
      const fade = sstep(0, 0.06, i / n) * sstep(1, 0.9, i / n);
      for (const s of [-0.5, 0.5]) {
        const o = side * gauge * 0.5 + s * w;
        const x = p.x + sx / l * o;
        const z = p.z + sz / l * o;
        pos.push(x, k.surfaceAt(x, z) + 0.05, z);
        const c = (i % 2 ? dark : mid).clone().lerp(ground, 1 - fade);
        col.push(c.r, c.g, c.b);
      }
      if (i < n) {
        const a = base + i * 2;
        idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  k.bgGeo(g, "vc.flat");
}
function rock(k, p, r, flat = 0.6, detail = 1) {
  const g = blob([r * (0.8 + k.rnd() * 0.5), r * flat, r * (0.8 + k.rnd() * 0.5)], { seed: Math.floor(k.rnd() * 1e3), amp: 0.32, freq: 1.4, detail });
  const dark = k.chance(0.35);
  const c0 = new Color(dark ? 4927271 : 9325100);
  const c1 = new Color(dark ? 7029044 : 12612678);
  paint(g, (x, y) => c0.clone().lerp(c1, sstep(-r * 0.3, r * 0.6, y) * 0.8 + 0.2 * noise3(x * 3, y * 3, 0, 4)), true);
  k.geo(g, "vc.flat", { p: [p[0], p[1] - r * flat * 0.3, p[2]], r: [0, k.rnd() * 6.28, 0] });
}
function craterMap(k, at, s, pin, done) {
  const map = k.asset("marsCrater", { p: at, s });
  map?.updateMatrixWorld(true);
  const sites = [];
  for (let i = 0; i < 4; i++) {
    const v = map && anchorPosition(map, "site" + i);
    sites.push(v ? [v.x, v.y, v.z] : [at[0] + (i - 1.5) * 2.5 * s, at[1] + 0.05 * s, at[2]]);
  }
  const order = [3, 1, 0, 2];
  for (let j = 0; j < order.length; j++) {
    const a = sites[order[j]];
    k.geo(rod([a[0], a[1], a[2]], [a[0], a[1] + 1.4 * s, a[2]], 0.04 * s, 0.04 * s, 5), "metal.dark");
    k.geo(new SphereGeometry(0.12 * s, 8, 6), j < 2 ? done : pin, { p: [a[0], a[1] + 1.45 * s, a[2]] });
    if (j < order.length - 1) {
      const b = sites[order[j + 1]];
      for (let q = 1; q < 4; q++) {
        const f = q / 4;
        const y = Math.max(a[1], b[1]) + 0.9 * s;
        k.geo(new SphereGeometry(0.05 * s, 6, 4), pin, { p: [a[0] + (b[0] - a[0]) * f, y, a[2] + (b[2] - a[2]) * f] });
      }
    }
  }
  return sites;
}
function planningTable(k, tx, tz, pin, done) {
  const TH = 0.92;
  k.geo(rbox(1.3, 0.05, 0.86, 0.015), "paint.white", { p: [tx, TH - 0.025, tz] });
  k.geo(rbox(1.34, 0.04, 0.9, 0.01), "metal.dark", { p: [tx, TH - 0.07, tz] });
  k.geo(rbox(1.24, 0.012, 0.012, 4e-3), pin, { p: [tx, TH - 0.04, tz + 0.455] });
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      k.geo(rod([tx + sx * 0.58, 0, tz + sz * 0.36], [tx + sx * 0.6, TH - 0.08, tz + sz * 0.38], 0.022, 0.022, 6), "metal.brushed");
      k.geo(new CylinderGeometry(0.06, 0.07, 0.03, 10), "rubber.black", { p: [tx + sx * 0.58, 0.015, tz + sz * 0.36] });
    }
  k.geo(rbox(1.1, 0.03, 0.03, 5e-3), "metal.dark", { p: [tx, 0.25, tz] });
  const sites = craterMap(k, [tx, TH + 2e-3, tz - 0.02], 0.072, pin, done);
  k.asset("crystalCluster", { p: [tx + 0.52, TH, tz + 0.28], ry: 0.6 }, { variant: "amethyst" });
  k.asset("rockHammer", { p: [tx - 0.5, TH + 0.015, tz + 0.3], rx: -Math.PI / 2, ry: 0.4 }, { variant: "pick" });
  k.asset("spaceHelmet", { p: [tx - 0.47, TH, tz - 0.27], ry: 0.5 });
  k.spot("work", [tx, TH, tz]);
  k.spot("map", [tx, TH + 0.01, tz - 0.02]);
  k.spotList("mapSites", sites);
  return sites;
}
function missionBanner(k, x, z, ry) {
  const y = k.surfaceAt(x, z);
  const H = 2.4;
  const W = 0.9;
  const BH = 0.6;
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  const at = (u, v, f = 0) => [x + u * c + f * s, y + v, z - u * s + f * c];
  k.geo(rod([x, y - 0.05, z], [x, y + H, z], 0.022, 0.02, 8), "metal.brushed");
  k.geo(new CylinderGeometry(0.12, 0.15, 0.06, 12), "metal.dark", { p: [x, y + 0.03, z] });
  k.geo(new SphereGeometry(0.035, 8, 6), "metal.brushed", { p: [x, y + H + 0.02, z] });
  k.geo(rod(at(0, H - 0.04), at(W + 0.04, H - 0.04), 0.01, 0.01, 5), "metal.brushed");
  const cy = H - 0.07 - BH / 2;
  k.geo(rbox(W, BH, 0.012, 4e-3), "paint.white", { p: at(W / 2 + 0.02, cy), r: [0, ry, 0] });
  k.geo(rbox(W - 0.06, BH - 0.06, 0.018, 4e-3), colorMat(2903942, "matte"), { p: at(W / 2 + 0.02, cy), r: [0, ry, 0] });
  for (const f of [0.012, -0.012]) {
    k.geo(new CylinderGeometry(0.13, 0.13, 8e-3, 20).rotateX(Math.PI / 2), colorMat(14708794, "matte"), { p: at(W / 2 + 0.02, cy, f), r: [0, ry, 0] });
    k.geo(rbox(0.5, 0.022, 6e-3, 2e-3), "paint.white", { p: at(W / 2 + 0.02, cy, f * 1.6), r: [0, ry, 0.35] });
  }
}
const marsCrater = {
  marsCrater: {
    desc: "Mars crater floor expedition camp: rust-red terrain inside a steep, continuous terraced crater rim with a central peak, glowing crystal sample sites with target rings and light beams, rock fields, rover wheel ruts and a planned waypoint route, a six-wheel rover parked by a planning table with a 3D crater map, a habitat lander with airlock, ramp and deck walkway, solar array, comms mast and mission banner, hazy butterscotch dust sky with a low sun, Phobos, Deimos, a distant dust devil and mesas",
    tags: ["mars", "crater", "rover", "planet", "space", "red planet", "crystal", "exploration", "astronaut", "sci-fi", "desert", "outdoor"],
    theme: "space",
    size: [40, 40],
    spots: {
      player: "standing at the planning table at camp, looking out over the crater floor",
      work: "planning table top centre: the 3D crater map (0.92 m)",
      map: "crater map centre on the table (click waypoints here)",
      mapSites: "sample sites on the table map (list, map scale)",
      customer: "fellow astronaut beside the rover",
      queue: "crew line at the foot of the habitat airlock ramp",
      ui: "left of the planning table, eye height",
      rover: "rover parking spot (ground, rover faces -Z); in MR the mini rover parked on the table beside the map",
      seat: "rover driver seat (ride along); in MR just above the mini rover",
      sites: "crystal sample sites on the crater floor (list, ground; site 2 is on the central peak)",
      waypoints: "planned route for the rover from its parking spot through the sites (list, ground)",
      tracks: "existing rover ruts from the parking spot towards site 1 (list, ground)",
      habitat: "foot of the habitat airlock ramp",
      peak: "crater central peak summit",
      rim: "point on the crater rim crest straight ahead"
    },
    build(k) {
      const glowMain = glow(11824383);
      const glowAccent = glow(6288127);
      const beaconCyan = glow(1023958);
      const beaconOrange = glow(16747050);
      const doneGreen = glow(7077770);
      if (k.mr) {
        const sites2 = planningTable(k, 0, 0, beaconCyan, doneGreen);
        k.spot("player", [0, 0, 1.15], Math.PI);
        k.spotList("sites", sites2);
        k.spotList("waypoints", [sites2[3], sites2[1], sites2[0], sites2[2]]);
        k.spotList("tracks", [sites2[3], sites2[0]]);
        k.spot("peak", sites2[0]);
        k.spot("rim", [0, 0.98, -0.3]);
        k.asset("marsRover", { p: [0.5, 0.92, -0.26], ry: Math.PI + 0.5, s: 0.035 });
        k.spot("rover", [0.5, 0.92, -0.26]);
        k.spot("seat", [0.5, 0.97, -0.26]);
        k.instances("scifiCrate", [{ p: [1.45, 0, -0.15], ry: 0.2 }]);
        k.asset("oxygenTank", { p: [-0.95, 0, 0.2] });
        k.spot("customer", [1, 0, 0.75], -Math.PI / 2 - 0.4);
        k.spotList("queue", [[1.4, 0, 1.2], [1.8, 0, 1.5], [2.2, 0, 1.8]]);
        k.spot("ui", [-0.95, 1.5, -0.1]);
        k.spot("habitat", [-1.2, 0, -0.6]);
        k.lamp([0, 1.4, 0], 8379647, 0.8, 2.5, 2);
        k.hemi(16178368, 8013360, 1);
        k.sun(16773340, 1.8, [-0.5, 0.8, 0.4], { span: 2 });
        return;
      }
      const T = 140;
      const ground = k.terrain({ size: T, res: 100, height: (x, z) => craterHeight(x, z, k.seed + 5), flatRadius: 6, edgeDip: 1.5, palette: "mars", seed: k.seed + 5 });
      const h = (x, z) => k.surfaceAt(x, z);
      if (ground) {
        const rust = new Color(11690813);
        const dust = new Color(13802092);
        const dark = new Color(9192488);
        const basalt = new Color(5059114);
        paint(
          ground.geometry,
          (x, y, z) => {
            const big = noise3(x * 0.06 + 7, 0, z * 0.06, k.seed + 3);
            const fine = noise3(x * 0.9, y, z * 0.9, k.seed + 4);
            const sl = Math.hypot(h(x + 0.5, z) - h(x - 0.5, z), h(x, z + 0.5) - h(x, z - 0.5));
            const d = Math.hypot(x - CX, z - CZ);
            const c = rust.clone().lerp(dust, sstep(0.42, 0.68, big));
            const band = sstep(0.55, 0.95, Math.sin(z * 0.35 + x * 0.12 + 2.5 * noise3(x * 0.05, 1, z * 0.05, k.seed + 8)));
            c.lerp(dust.clone().multiplyScalar(1.08), 0.35 * band);
            c.lerp(dark, 0.45 * sstep(0.35, 1.1, sl));
            const strata = Math.sin(y * 2.2 + noise3(x * 0.1, 3, z * 0.1, 5) * 2);
            c.lerp(strata > 0 ? dust : basalt, 0.55 * sstep(1.5, 3, y) * sstep(0.3, 0.8, sl) * Math.abs(strata));
            c.lerp(basalt, 0.75 * sstep(0.74, 0.79, noise3(x * 0.12 + 3, 5, z * 0.12, k.seed + 11)));
            c.lerp(dust, 0.5 * sstep(2.5, 0, Math.abs(d - RIM)));
            c.lerp(dust, 0.3 * sstep(7, 2, Math.hypot(x + 1.5, z - 2)));
            return c.multiplyScalar(0.95 + 0.07 * fine);
          },
          false
        );
        ground.geometry.getAttribute("color").needsUpdate = true;
        const walk = k.colliders.children.find((c) => c.name === "kit-walk-surface");
        if (walk) {
          const cg = new PlaneGeometry(T, T, 44, 44);
          cg.deleteAttribute("uv");
          cg.rotateX(-Math.PI / 2);
          const cp = cg.getAttribute("position");
          for (let i = 0; i < cp.count; i++) cp.setY(i, h(cp.getX(i), cp.getZ(i)));
          cg.computeVertexNormals();
          cg.computeBoundingBox();
          cg.computeBoundingSphere();
          walk.geometry = cg;
        }
      }
      k.bgGeo(new CylinderGeometry(150, 150, 0.2, 40), colorMat(10769711, "flat"), { p: [0, -0.4, 0] });
      const HAZE = 13210476;
      k.sky(10907472, HAZE, 11564624, 160);
      const sunDir = new Vector3(-0.8, 0.27, 0.32).normalize();
      k.mesh("mars-sun", new SphereGeometry(2.4, 16, 10), new MeshBasicMaterial({ color: 16774884, fog: false }), { p: [sunDir.x * 140, sunDir.y * 140, sunDir.z * 140] });
      k.mesh("mars-sun-halo", new SphereGeometry(7, 16, 10), new MeshBasicMaterial({ color: 16767400, transparent: true, opacity: 0.22, fog: false, depthWrite: false, blending: AdditiveBlending }), { p: [sunDir.x * 141, sunDir.y * 141, sunDir.z * 141] });
      const moonMat = (c) => new MeshStandardMaterial({ color: c, roughness: 1, metalness: 0, flatShading: true, fog: false });
      k.mesh("phobos", blob([1.6, 1.15, 1.25], { seed: 4, amp: 0.25, detail: 2 }), moonMat(13284514), { p: [46, 64, -120] });
      k.mesh("deimos", blob([0.7, 0.55, 0.6], { seed: 9, amp: 0.2, detail: 1 }), moonMat(14206644), { p: [-38, 48, -128] });
      const mesa = new Color(10112558);
      const fogC = new Color(HAZE);
      for (let i = 0; i < 14; i++) {
        const a = i / 14 * Math.PI * 2 + k.rnd() * 0.25;
        const r = 108 + k.rnd() * 18;
        const rb = 10 + k.rnd() * 14;
        const hh = 6 + k.rnd() * 13;
        const g = lathe([[rb * 1.35, -2], [rb * 1.12, hh * 0.18], [rb * 0.86, hh * 0.55], [rb * 0.74, hh * 0.92], [rb * 0.7, hh], [rb * 0.4, hh + 0.4], [0, hh + 0.5]], 28, 0);
        g.deleteAttribute("uv");
        const pa = g.getAttribute("position");
        for (let v = 0; v < pa.count; v++) {
          const x = pa.getX(v);
          const y = pa.getY(v);
          const z = pa.getZ(v);
          const j = 1 + (noise3(x * 0.08 + i, y * 0.1, z * 0.08, 7) - 0.5) * 0.45;
          pa.setXYZ(v, x * j, y, z * j);
        }
        g.computeVertexNormals();
        paint(g, (_x, y) => mesa.clone().multiplyScalar(0.85 + 0.15 * Math.sin(y * 0.9 + i)).lerp(fogC, 0.35), false);
        k.bgGeo(g, "vc.matte", { p: [Math.cos(a) * r, -1, Math.sin(a) * r], s: [1, 1, 0.7 + k.rnd() * 0.5] });
      }
      {
        const pts = [];
        for (let i = 0; i <= 10; i++) {
          const f = i / 10;
          pts.push([0.5 + 2.6 * Math.pow(f, 1.6), f * 17]);
        }
        const g = lathe(pts, 18, 0);
        const pa = g.getAttribute("position");
        for (let v = 0; v < pa.count; v++) {
          const y = pa.getY(v);
          pa.setX(v, pa.getX(v) + Math.sin(y * 0.28) * 0.9);
          pa.setZ(v, pa.getZ(v) + Math.cos(y * 0.21) * 0.6);
        }
        const dx = -24;
        const dz = -31;
        const devil = k.mesh("dust-devil", g, new MeshBasicMaterial({ color: 14263676, transparent: true, opacity: 0.2, depthWrite: false, side: DoubleSide }), { p: [dx, h(dx, dz) - 0.3, dz] });
        devil.renderOrder = 2;
        k.animate((t) => {
          devil.rotation.y = t * 0.9;
        });
      }
      const tx = -0.45;
      const tz = 1.75;
      const TH = 0.92;
      planningTable(k, tx, tz, beaconCyan, doneGreen);
      k.spot("player", [tx + 0.3, 0, tz + 1], Math.PI);
      k.spot("ui", [tx - 1.15, 1.65, tz - 0.2]);
      k.lamp([tx, TH + 0.5, tz - 0.1], 8379647, 1.6, 3.5, 2);
      k.instances("scifiCrate", [{ p: [-2.75, 0, 0], ry: 0.45 }, { p: [-2.7, 0.58, 0.05], ry: 0.25 }]);
      const roverP = k.onGround(4.3, -1.4);
      const rover = k.asset("marsRover", { p: roverP, ry: Math.PI + 0.55 });
      rover?.updateMatrixWorld(true);
      k.spot("rover", roverP);
      const seat = rover && anchorPosition(rover, "seat");
      k.spot("seat", seat ? [seat.x, seat.y, seat.z] : [roverP[0], roverP[1] + 1.1, roverP[2]]);
      k.spot("customer", k.onGround(2.6, -0.4), k.yawTo([2.6, 0, -0.4], [tx + 0.3, 0, tz + 1]));
      const peakTop = k.onGround(CX, CZ);
      const sites = [k.onGround(-2.6, -10.5), k.onGround(7, -11), peakTop, k.onGround(-10, -16)];
      k.spotList("sites", sites);
      k.spot("peak", peakTop);
      const siteSize = [1.8, 2, 2.6, 2.2];
      sites.forEach((s, i) => crystalSite(k, s, siteSize[i], i === 2 ? glowAccent : glowMain, i === 2 ? glowMain : glowAccent));
      const clusters = [];
      for (const s of sites)
        for (let i = 0; i < 3; i++) {
          const a = k.rnd() * 6.28;
          const x = s[0] + Math.cos(a) * 1.5;
          const z = s[2] + Math.sin(a) * 1.5;
          clusters.push({ p: k.onGround(x, z, -0.02), ry: k.rnd() * 6, s: 3.5 + k.rnd() * 2 });
        }
      const outcrops = [[-5.6, -8.4], [3.2, -8.2], [9.4, -13.2], [-7.6, -13.4], [-1.2, -16.5], [5.6, -16.8], [-12.6, -10.5], [10.8, -7.4]];
      for (const [x, z] of outcrops) {
        crystalSite(k, k.onGround(x, z), 0.7 + k.rnd() * 0.4, k.chance(0.6) ? glowMain : glowAccent, glowAccent);
        clusters.push({ p: k.onGround(x + 0.7, z + 0.3, -0.02), ry: k.rnd() * 6, s: 2.5 + k.rnd() * 1.5 });
      }
      k.instances("crystalCluster", clusters, { variant: "amethyst" });
      const ringMat = glow(12946687);
      const beams = [];
      for (const s of sites) {
        groundRing(k, s[0], s[2], 2.15, 2.4, ringMat);
        groundRing(k, s[0], s[2], 2.75, 2.85, beaconCyan, 32);
        const b = new CylinderGeometry(0.18, 0.4, 16, 10, 1, true);
        b.translate(s[0], s[1] + 8, s[2]);
        beams.push(b);
      }
      k.mesh("site-beams", concat(beams), new MeshBasicMaterial({ color: 12619007, transparent: true, opacity: 0.1, depthWrite: false, blending: AdditiveBlending, side: DoubleSide }));
      for (const s of sites) {
        const x = s[0] + 1.8;
        const z = s[2] + 0.9;
        const y = h(x, z);
        k.geo(rod([x, y - 0.1, z], [x, y + 1.9, z], 0.022, 0.018, 6), "metal.brushed");
        k.geo(rbox(0.45, 0.28, 0.01, 4e-3), "paint.primary", { p: [x + 0.23, y + 1.65, z] });
        k.geo(new SphereGeometry(0.05, 8, 6), beaconOrange, { p: [x, y + 1.95, z] });
      }
      const trackA = [[10.5, 8.5], [8.6, 4.4], [6.4, 1.6], [4.9, -0.4], [4.3, -1.4]];
      const trackB = [[4.9, -3.2], [5.4, -5.6], [5.9, -8], [6, -9.6]];
      ruts(k, trackA);
      ruts(k, trackB);
      k.spotList("tracks", trackB.map(([x, z]) => k.onGround(x, z)));
      const wps = [k.onGround(2.4, -4.6), k.onGround(0.4, -7.6), sites[0], k.onGround(-6.6, -13.2), sites[3], k.onGround(-5.2, -19), sites[2], k.onGround(5.6, -13.8), sites[1]];
      k.spotList("waypoints", wps);
      {
        const route = new CatmullRomCurve3([new Vector3(roverP[0] - 0.95, 0, roverP[2] - 1.55), ...wps.map((w) => new Vector3(w[0], 0, w[2]))]);
        const L = route.getLength();
        const p = new Vector3();
        const t = new Vector3();
        for (let d = 0.6; d < L; d += 0.9) {
          route.getPointAt(d / L, p);
          route.getTangentAt(d / L, t);
          if (sites.some((s) => Math.hypot(s[0] - p.x, s[2] - p.z) < 2.9)) continue;
          k.geo(rbox(0.14, 0.02, 0.5, 6e-3), beaconCyan, { p: [p.x, h(p.x, p.z) + 0.07, p.z], r: [0, Math.atan2(t.x, t.z), 0] });
        }
      }
      for (const w of wps) {
        if (sites.includes(w)) continue;
        const [x, y, z] = w;
        for (let i = 0; i < 3; i++) {
          const a = i / 3 * Math.PI * 2;
          k.geo(rod([x + Math.cos(a) * 0.22, y - 0.02, z + Math.sin(a) * 0.22], [x, y + 0.6, z], 0.012, 0.012, 4), "metal.dark");
        }
        k.geo(rod([x, y + 0.6, z], [x, y + 1.25, z], 0.018, 0.018, 5), "metal.brushed");
        k.geo(new SphereGeometry(0.11, 12, 8), beaconCyan, { p: [x, y + 1.33, z] });
        k.geo(new CylinderGeometry(0.15, 0.15, 0.02, 14), "paint.white", { p: [x, y + 1.22, z] });
        k.geo(new CylinderGeometry(0.32, 0.32, 0.012, 16), beaconCyan, { p: [x, y + 0.03, z] });
      }
      const hx = 14.2;
      const hz = -3.6;
      const hy = h(hx, hz);
      const body = hy + 1.05;
      const camp = [7, 2];
      const toCamp = new Vector3(camp[0] - hx, 0, camp[1] - hz).normalize();
      const ux = toCamp.x;
      const uz = toCamp.z;
      const yawX = Math.atan2(-uz, ux);
      const along = (u, v = 0) => [hx + ux * u - uz * v, hz + uz * u + ux * v];
      k.geo(new CylinderGeometry(1.9, 1.9, 2.3, 28), "paint.white", { p: [hx, body + 1.15, hz] });
      k.geo(new CylinderGeometry(1.93, 1.93, 0.22, 28), "metal.dark", { p: [hx, body + 0.5, hz] });
      k.geo(new CylinderGeometry(1.94, 1.94, 0.08, 28), "paint.primary", { p: [hx, body + 1.95, hz] });
      k.geo(lathe([[1.9, 0], [1.75, 0.45], [1.3, 0.85], [0.7, 1.05], [0, 1.1]], 28), "paint.white", { p: [hx, body + 2.3, hz] });
      k.geo(new CylinderGeometry(1.5, 1.2, 0.5, 20), "metal.gold", { p: [hx, body - 0.2, hz] });
      for (let i = 0; i < 4; i++) {
        const a = Math.atan2(uz, ux) + Math.PI / 4 + i * Math.PI / 2;
        const ox = Math.cos(a);
        const oz = Math.sin(a);
        k.geo(rod([hx + ox * 1.5, body + 0.4, hz + oz * 1.5], [hx + ox * 2.5, hy + 0.08, hz + oz * 2.5], 0.07, 0.06, 8), "metal.brushed");
        k.geo(new CylinderGeometry(0.32, 0.36, 0.08, 14), "metal.dark", { p: [hx + ox * 2.5, hy + 0.04, hz + oz * 2.5] });
      }
      for (const off of [-1, 1, 2.6]) {
        const ang = Math.atan2(uz, ux) + off;
        const p = [hx + Math.cos(ang) * 1.9, body + 1.45, hz + Math.sin(ang) * 1.9];
        k.geo(new CylinderGeometry(0.3, 0.3, 0.06, 18), "metal.dark", { p, r: [0, -ang, Math.PI / 2] });
        k.geo(new CylinderGeometry(0.22, 0.22, 0.07, 18), "glow.warm", { p, r: [0, -ang, Math.PI / 2] });
      }
      const [ax, az] = along(2.55);
      k.geo(new CylinderGeometry(0.82, 0.82, 1.7, 20), "paint.white", { p: [ax, body + 0.85, az], r: [0, yawX, Math.PI / 2] });
      for (const u of [1.95, 3.1]) {
        const [rx, rz] = along(u);
        k.geo(new CylinderGeometry(0.87, 0.87, 0.12, 20), "metal.dark", { p: [rx, body + 0.85, rz], r: [0, yawX, Math.PI / 2] });
      }
      k.geo(rbox(1.6, 0.06, 0.06, 0.01), beaconOrange, { p: [ax, body + 1.66, az], r: [0, yawX, 0] });
      {
        const face = (u, rr, len, look, seg = 24, dy = 0, dv = 0) => {
          const [fx, fz] = along(u, dv);
          k.geo(new CylinderGeometry(rr, rr, len, seg), look, { p: [fx, body + 0.85 + dy, fz], r: [0, yawX, Math.PI / 2] });
        };
        face(3.22, 0.9, 0.1, "metal.dark");
        face(3.25, 0.8, 0.08, colorMat(15250986, "satin"));
        face(3.29, 0.66, 0.08, "paint.white");
        face(3.33, 0.17, 0.03, "metal.dark", 16, 0.3);
        face(3.34, 0.13, 0.03, "glow.warm", 16, 0.3);
        face(3.34, 0.2, 0.04, "metal.brushed", 12, -0.12);
        face(3.36, 0.05, 0.06, "metal.dark", 8, -0.12);
        face(3.3, 0.05, 0.04, doneGreen, 8, 0.78, 0.6);
      }
      const r0 = 3.5;
      const r1 = 6;
      const sill = body + 0.1;
      {
        const [mx2, mz2] = along((r0 + r1) / 2);
        const yEnd = h(...along(r1));
        const slope = Math.atan2(sill - yEnd, r1 - r0);
        const len = Math.hypot(r1 - r0, sill - yEnd);
        k.geo(rbox(len, 0.06, 1.05, 0.01), "metal.dark", { p: [mx2, (sill + yEnd) / 2, mz2], r: [0, yawX, -slope] });
        for (let i = 1; i < 8; i++) {
          const f = i / 8;
          const [sx, sz] = along(r0 + (r1 - r0) * f);
          k.geo(rbox(0.04, 0.02, 1, 5e-3), "metal.brushed", { p: [sx, sill + (yEnd - sill) * f + 0.035, sz], r: [0, yawX, 0] });
        }
        for (const v of [-0.55, 0.55]) {
          const [a0x, a0z] = along(r0, v);
          const [a1x, a1z] = along(r1, v);
          k.geo(rod([a0x, sill + 0.9, a0z], [a1x, yEnd + 0.9, a1z], 0.02, 0.02, 6), "metal.brushed");
          for (const f of [0, 0.5, 1]) {
            const [px, pz] = along(r0 + (r1 - r0) * f, v);
            const py = sill + (yEnd - sill) * f;
            k.geo(rod([px, py, pz], [px, py + 0.9, pz], 0.018, 0.018, 5), "metal.brushed");
          }
        }
      }
      const deckEnd = 7;
      for (let u = r1 + 0.42; u < deckEnd + 0.1; u += 0.78) {
        const [px, pz] = along(u);
        const py = h(px, pz);
        k.geo(rbox(0.74, 0.06, 1.1, 0.01), "metal.dark", { p: [px, py + 0.03, pz], r: [0, yawX, 0] });
        k.geo(rbox(0.6, 0.012, 0.95, 4e-3), "metal.brushed", { p: [px, py + 0.066, pz], r: [0, yawX, 0] });
        for (const v of [-0.58, 0.58]) {
          const [lx, lz] = along(u, v);
          k.geo(rbox(0.12, 0.03, 0.04, 5e-3), glowAccent, { p: [lx, py + 0.05, lz], r: [0, yawX, 0] });
        }
      }
      k.spot("habitat", k.onGround(...along(r1 + 0.6)));
      k.spotList("queue", [k.onGround(...along(r1 + 0.9, 1)), k.onGround(...along(r1 + 1.6, 1.25)), k.onGround(...along(r1 + 2.3, 1.5))]);
      missionBanner(k, -2.5, -1.5, 0.35);
      k.geo(rod([hx, body + 3.3, hz], [hx, body + 4, hz], 0.05, 0.05, 6), "metal.dark");
      k.geo(lathe([[0, 0], [0.35, 0.05], [0.7, 0.2], [0.72, 0.24], [0.68, 0.24], [0.34, 0.09], [0, 0.04]], 20), "paint.white", { p: [hx, body + 4, hz], r: [0.6, 0, -0.5] });
      const panel = colorMat(1911378, "gloss");
      for (let i = 0; i < 3; i++) {
        const px = 16.6 + i * 1.5;
        const pz = -8.8 + i * 0.6;
        const py = h(px, pz);
        k.geo(rod([px, py, pz], [px, py + 1.1, pz], 0.04, 0.04, 6), "metal.brushed");
        k.geo(rbox(1.3, 0.04, 2, 0.01), panel, { p: [px, py + 1.25, pz], r: [0.45, 0.3, 0] });
        k.geo(rbox(1.34, 0.03, 2.04, 0.01), "metal.dark", { p: [px, py + 1.22, pz], r: [0.45, 0.3, 0] });
      }
      const mx = 18.6;
      const mz = 0.2;
      const my = h(mx, mz);
      k.geo(rod([mx, my, mz], [mx, my + 5.2, mz], 0.06, 0.035, 6), "metal.brushed");
      for (let i = 0; i < 3; i++) {
        const a = i / 3 * Math.PI * 2 + 0.4;
        k.geo(rod([mx, my + 3.5, mz], [mx + Math.cos(a) * 2, my, mz + Math.sin(a) * 2], 8e-3, 8e-3, 3), "metal.dark");
      }
      k.geo(new SphereGeometry(0.09, 10, 8), glow(16726570), { p: [mx, my + 5.3, mz] });
      const allTrack = [...trackA, ...trackB];
      const deckPts = [];
      for (let u = 0; u <= deckEnd; u += 1) deckPts.push(along(u));
      const clear = (x, z, r) => {
        if (Math.hypot(x - tx, z - tz) < 3 + r) return false;
        if (Math.hypot(x - roverP[0], z - roverP[2]) < 2.6 + r) return false;
        if (Math.hypot(x - hx, z - hz) < 3 + r) return false;
        if (Math.hypot(x - 18.1, z + 8.2) < 3 + r) return false;
        for (const [px, pz] of deckPts) if (Math.hypot(x - px, z - pz) < 1.2 + r) return false;
        for (const [ax2, az2] of allTrack) if (Math.hypot(x - ax2, z - az2) < 1.7 + r) return false;
        for (const w of wps) if (Math.hypot(x - w[0], z - w[2]) < 0.9 + r) return false;
        for (const s of sites) if (Math.hypot(x - s[0], z - s[2]) < 2 + r) return false;
        return true;
      };
      const steep = (x, z) => Math.abs(h(x + 1, z) - h(x - 1, z)) + Math.abs(h(x, z + 1) - h(x, z - 1)) > 0.9;
      let placed = 0;
      for (let tries = 0; placed < k.n(30) && tries < 700; tries++) {
        const a = k.rnd() * 6.28;
        const r = 8 + Math.pow(k.rnd(), 0.7) * 26;
        const x = CX + Math.cos(a) * r;
        const z = CZ + 9 + Math.sin(a) * r;
        const s = 0.6 + k.rnd() * 1.3;
        if (!clear(x, z, s) || steep(x, z)) continue;
        rock(k, k.onGround(x, z), s, 0.55 + k.rnd() * 0.25);
        placed++;
      }
      const clusterAt = (cx, cz, n, big) => {
        for (let i = 0; i < n; i++) {
          const a = k.rnd() * 6.28;
          const d = Math.pow(k.rnd(), 0.8) * (0.6 + big);
          const x = cx + Math.cos(a) * d;
          const z = cz + Math.sin(a) * d;
          const s = i === 0 ? big : 0.08 + Math.pow(k.rnd(), 1.8) * big * 0.6;
          if (!clear(x, z, s * 0.4) || steep(x, z)) continue;
          rock(k, k.onGround(x, z), s, 0.5 + k.rnd() * 0.3, s > 0.3 ? 1 : 0);
        }
      };
      for (const s of sites)
        for (let i = 0; i < 3; i++) {
          const a = i / 3 * Math.PI * 2 + k.rnd() * 1.4;
          const d = 3.2 + k.rnd() * 1.6;
          clusterAt(s[0] + Math.cos(a) * d, s[2] + Math.sin(a) * d, k.n(7), 0.45 + k.rnd() * 0.5);
        }
      for (const tr of [trackA, trackB])
        for (let i = 0; i < tr.length - 1; i++) {
          const [x0, z0] = tr[i];
          const [x1, z1] = tr[i + 1];
          const dl = Math.hypot(x1 - x0, z1 - z0) || 1;
          const side = i % 2 ? 1 : -1;
          const o = 2.4 + k.rnd() * 1.4;
          clusterAt((x0 + x1) / 2 + -(z1 - z0) / dl * o * side, (z0 + z1) / 2 + (x1 - x0) / dl * o * side, k.n(6), 0.3 + k.rnd() * 0.4);
        }
      for (let i = 1; i < wps.length; i++) {
        if (sites.includes(wps[i])) continue;
        clusterAt(wps[i][0] + 1.8, wps[i][2] - 0.6, k.n(5), 0.35 + k.rnd() * 0.3);
      }
      for (let i = 0; i < k.n(10); i++) {
        const a = k.rnd() * 6.28;
        const r = 7 + k.rnd() * 18;
        clusterAt(Math.cos(a) * r, Math.sin(a) * r - 7, k.n(6), 0.4 + k.rnd() * 0.7);
      }
      placed = 0;
      for (let tries = 0; placed < k.n(150) && tries < 2e3; tries++) {
        const a = k.rnd() * 6.28;
        const r = 2.5 + Math.pow(k.rnd(), 1.3) * 28;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r - 3;
        const s = 0.07 + Math.pow(k.rnd(), 2) * 0.4;
        if (!clear(x, z, s * 0.5)) continue;
        rock(k, k.onGround(x, z), s, 0.5 + k.rnd() * 0.3, s > 0.22 ? 1 : 0);
        placed++;
      }
      placed = 0;
      for (let tries = 0; placed < k.n(260) && tries < 3e3; tries++) {
        const cx = (k.rnd() - 0.5) * 40;
        const cz = 4 - k.rnd() * 30;
        if (noise3(cx * 0.15, 2, cz * 0.15, k.seed + 21) < 0.5) continue;
        const s = 0.04 + k.rnd() * 0.08;
        if (!clear(cx, cz, 0)) continue;
        rock(k, k.onGround(cx, cz), s, 0.45, 0);
        placed++;
      }
      let best = -56;
      for (let z = -40; z > -68; z -= 0.5) if (h(0, z) > h(0, best)) best = z;
      k.spot("rim", k.onGround(0, best));
      k.env({ sky: 10907472, horizon: HAZE, ground: 8011816, background: HAZE, fog: { color: HAZE, near: 22, far: 175 }, ibl: 0.5 });
      k.hemi(15319968, 6960674, 0.8);
      k.sun(16765600, 2.8, [sunDir.x, sunDir.y, sunDir.z], { span: 22, target: [0, 0, -5] });
    }
  }
};
export {
  marsCrater
};
