/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
import {
  AdditiveBlending,
  BoxGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  Vector3
} from "@iwsdk/core";
import { anchorPosition } from "../asset.js";
import { merge, paint, rbox, rod, xf } from "../core.js";
import { tileFloor } from "../kit-ctx.js";
const MAGENTA = 16723892;
const CYAN = 2287359;
const VIOLET = 9063423;
const AMBER = 16756782;
const LIME = 6160234;
const PALETTE = [MAGENTA, CYAN, VIOLET, AMBER];
class Batch {
  constructor() {
    __publicField(this, "geos", []);
  }
  add(g, color, tf, scale = 1) {
    const c = new Color();
    xf(g, tf);
    paint(g, (x, y, z) => {
      const v = typeof color === "number" ? color : color(x, y, z);
      c.set(v).multiplyScalar(scale);
      return c;
    });
    this.geos.push(g);
  }
  /** Geometry already vertex-painted in its local space: only transform it. */
  raw(g, tf) {
    this.geos.push(xf(g, tf));
  }
  flush(k, name, additive) {
    if (!this.geos.length) return void 0;
    const g = merge(this.geos, true);
    const m = additive ? new MeshBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false }) : new MeshBasicMaterial({ vertexColors: true, fog: false });
    const mesh = k.mesh(name, g, m);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    if (additive) mesh.renderOrder = 2;
    this.geos = [];
    return mesh;
  }
}
function neonLine(neon, halo, pts, color, r = 0.012) {
  for (let i = 0; i < pts.length - 1; i++) {
    neon.add(rod(pts[i], pts[i + 1], r, r, 5), color);
    halo?.add(rod(pts[i], pts[i + 1], r * 4, r * 4, 5), color, void 0, 0.16);
  }
  if (pts.length < 16) for (let i = 1; i < pts.length - 1; i++) neon.add(new SphereGeometry(r, 5, 3), color, { p: pts[i] });
}
const GLYPHS = {
  P: [[[0, 0], [0, 1.4], [0.7, 1.4], [0.9, 1.2], [0.9, 0.9], [0.7, 0.7], [0, 0.7]]],
  U: [[[0, 1.4], [0, 0.2], [0.2, 0], [0.7, 0], [0.9, 0.2], [0.9, 1.4]]],
  L: [[[0, 1.4], [0, 0], [0.85, 0]]],
  S: [[[0.9, 1.25], [0.75, 1.4], [0.15, 1.4], [0, 1.25], [0, 0.85], [0.15, 0.7], [0.75, 0.7], [0.9, 0.55], [0.9, 0.15], [0.75, 0], [0.15, 0], [0, 0.15]]],
  E: [[[0.9, 1.4], [0, 1.4], [0, 0], [0.9, 0]], [[0, 0.7], [0.65, 0.7]]],
  B: [[[0, 0], [0, 1.4], [0.65, 1.4], [0.85, 1.2], [0.85, 0.9], [0.65, 0.7], [0, 0.7]], [[0.65, 0.7], [0.9, 0.5], [0.9, 0.2], [0.7, 0], [0, 0]]],
  A: [[[0, 0], [0, 1], [0.45, 1.4], [0.9, 1], [0.9, 0]], [[0, 0.6], [0.9, 0.6]]],
  R: [[[0, 0], [0, 1.4], [0.7, 1.4], [0.9, 1.2], [0.9, 0.9], [0.7, 0.7], [0, 0.7], [0.9, 0]]],
  X: [[[0, 0], [0.9, 1.4]], [[0, 1.4], [0.9, 0]]],
  I: [[[0.45, 0], [0.45, 1.4]]],
  T: [[[0, 1.4], [0.9, 1.4]], [[0.45, 1.4], [0.45, 0]]]
};
function neonWord(neon, halo, text, origin, right, h, color, r = 0.018) {
  const s = h / 1.4;
  let cx = 0;
  for (const ch of text) {
    for (const stroke of GLYPHS[ch] ?? []) {
      const pts = stroke.map(([u, v]) => [origin[0] + right[0] * (cx + u * s), origin[1] + v * s, origin[2] + right[2] * (cx + u * s)]);
      neonLine(neon, halo, pts, color, r);
    }
    cx += 1.25 * s;
  }
}
function varyCrowd(k, g, tints) {
  if (!g) return;
  const ims = g.children.filter((o) => o.isInstancedMesh);
  if (!ims.length) return;
  const n = ims[0].count;
  const m = new Matrix4();
  const s = new Matrix4();
  const white = new Color(1, 1, 1);
  const shapes = Array.from({ length: n }, () => ({ w: k.range(0.9, 1.1), h: k.range(0.94, 1.06), c: new Color(k.pick(tints)).lerp(white, k.range(0.35, 0.7)) }));
  for (const im of ims) {
    for (let i = 0; i < n; i++) {
      im.getMatrixAt(i, m);
      m.multiply(s.makeScale(shapes[i].w, shapes[i].h, shapes[i].w));
      im.setMatrixAt(i, m);
      im.setColorAt(i, shapes[i].c);
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
  }
}
function pixelGrid(k, name, nx, ny, cw, ch, gap, pl, horizontal) {
  const geos = [];
  for (let iy = 0; iy < ny; iy++)
    for (let ix = 0; ix < nx; ix++) {
      const g2 = new PlaneGeometry(cw - gap, ch - gap);
      g2.translate((ix + 0.5) * cw - nx * cw / 2, (iy + 0.5) * ch - ny * ch / 2, 0);
      if (horizontal) g2.rotateX(-Math.PI / 2);
      geos.push(g2);
    }
  const g = merge(geos, true);
  const mesh = k.mesh(name, g, new MeshBasicMaterial({ vertexColors: true, fog: false }), pl);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  const col = g.getAttribute("color");
  return {
    mesh,
    set(ix, iy, c) {
      const o = (iy * nx + ix) * 4;
      for (let v = 0; v < 4; v++) col.setXYZ(o + v, c.r, c.g, c.b);
    },
    commit() {
      col.needsUpdate = true;
    }
  };
}
function beam(k, mat, from, to, color, spread = 0.32) {
  const dir = new Vector3(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
  const len = dir.length();
  const g = new ConeGeometry(spread * len * 0.25, len, 14, 1, true);
  g.translate(0, -len / 2, 0);
  const c = new Color();
  const base = new Color(color);
  paint(g, (_x, y) => {
    const t = Math.min(1, -y / len);
    return c.copy(base).multiplyScalar(0.24 * Math.pow(1 - t, 1.8) + 0.015);
  });
  const m = k.mesh("club-beam", g, mat, { p: from });
  m.quaternion.setFromUnitVectors(new Vector3(0, -1, 0), dir.normalize());
  m.castShadow = false;
  m.receiveShadow = false;
  m.renderOrder = 3;
  return m;
}
function truss(k, a, b, s = 0.29) {
  const dx = b[0] - a[0];
  const dz = b[2] - a[2];
  const len = Math.hypot(dx, dz);
  const ux = dx / len;
  const uz = dz / len;
  const px = -uz;
  const pz = ux;
  const h = s / 2;
  const corner = (t, sy, sp) => [a[0] + ux * t + px * sp * h, a[1] + sy * h, a[2] + uz * t + pz * sp * h];
  const chords = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  for (const [sy, sp] of chords) k.geo(rod(corner(0, sy, sp), corner(len, sy, sp), 0.024, 0.024, 6), "metal.steel");
  const n = Math.max(2, Math.round(len / s));
  const step = len / n;
  for (let i = 0; i < n; i++) {
    const t0 = i * step;
    const t1 = t0 + step;
    const flip = i % 2 ? 1 : -1;
    k.geo(rod(corner(t0, 1, flip), corner(t1, 1, -flip), 9e-3, 9e-3, 4), "metal.steel");
    k.geo(rod(corner(t0, -1, flip), corner(t1, -1, -flip), 9e-3, 9e-3, 4), "metal.steel");
    k.geo(rod(corner(t0, flip, 1), corner(t1, -flip, 1), 9e-3, 9e-3, 4), "metal.steel");
    k.geo(rod(corner(t0, flip, -1), corner(t1, -flip, -1), 9e-3, 9e-3, 4), "metal.steel");
  }
}
function djBooth(k, neon, halo, x, z, w) {
  const D = 0.8;
  const H = 1;
  k.geo(rbox(w, H - 0.04, D, 0.02), "paint.dark", { p: [x, (H - 0.04) / 2, z] });
  k.geo(rbox(w + 0.08, 0.05, D + 0.1, 0.012), "metal.dark", { p: [x, H - 0.025, z] });
  const fz = z - D / 2 - 0.012;
  neon.add(new BoxGeometry(w - 0.12, H - 0.22, 0.01), (px) => new Color(MAGENTA).lerp(new Color(CYAN), (px - x + w / 2) / w).multiplyScalar(0.55), { p: [x, H / 2, fz + 4e-3] });
  const slats = Math.round(w / 0.09);
  for (let i = 0; i <= slats; i++) k.geo(new BoxGeometry(0.035, H - 0.2, 0.035), "lacquer.black", { p: [x - w / 2 + 0.06 + i * (w - 0.12) / slats, H / 2, fz - 0.012] });
  neonLine(neon, halo, [[x - w / 2 - 0.04, H - 0.052, fz - 0.045], [x + w / 2 + 0.04, H - 0.052, fz - 0.045]], CYAN, 9e-3);
  neon.add(new BoxGeometry(w + 0.02, 0.02, 0.02), MAGENTA, { p: [x, 0.03, fz - 0.03] }, 0.9);
  k.geo(new CylinderGeometry(0.2, 0.2, 0.04, 28), "lacquer.black", { p: [x, H / 2, fz - 0.05], r: [Math.PI / 2, 0, 0] });
  const ring = [];
  for (let i = 0; i <= 28; i++) ring.push([x + Math.cos(i / 28 * Math.PI * 2) * 0.16, H / 2 + Math.sin(i / 28 * Math.PI * 2) * 0.16, fz - 0.075]);
  neonLine(neon, halo, ring, MAGENTA, 0.012);
  neonLine(neon, null, [[x - 0.07, H / 2 - 0.07, fz - 0.075], [x - 0.07, H / 2 + 0.07, fz - 0.075], [x + 0.07, H / 2 - 0.07, fz - 0.075], [x + 0.07, H / 2 + 0.07, fz - 0.075]], CYAN, 9e-3);
  neon.add(new BoxGeometry(w, 0.012, 0.012), VIOLET, { p: [x, H - 0.04, z + D / 2 + 0.05] }, 0.6);
  k.solid([w, H, D], [x, H / 2, z]);
  return H;
}
function recordCrate(k, cx, cz, ry) {
  const tf = (p) => ({ p: [cx + p[0] * Math.cos(ry) + p[2] * Math.sin(ry), p[1], cz - p[0] * Math.sin(ry) + p[2] * Math.cos(ry)], r: [0, ry, 0] });
  const sleeves = [];
  k.geo(rbox(0.38, 0.03, 0.54, 8e-3), "wood.mid", tf([0, 0.015, 0]));
  for (const sx of [-1, 1]) for (const y of [0.08, 0.2]) k.geo(rbox(0.02, 0.08, 0.54, 5e-3), "wood.mid", tf([sx * 0.18, y, 0]));
  for (const sz of [-1, 1]) k.geo(rbox(0.38, sz < 0 ? 0.14 : 0.26, 0.02, 5e-3), "wood.mid", tf([0, sz < 0 ? 0.07 : 0.13, sz * 0.26]));
  for (let i = 0; i < 14; i++) {
    const col = k.pick([MAGENTA, CYAN, VIOLET, AMBER, 15921128, 1710626, 14172202]);
    const g = paint(new BoxGeometry(0.31, 0.31, 6e-3), () => col);
    sleeves.push(xf(g, { p: [0, 0.18, -0.22 + i * 0.033], r: [-0.18, 0, 0] }));
  }
  k.geo(merge(sleeves, true), "vc.satin", tf([0, 0, 0]));
}
const club = {
  club: {
    desc: "Night club: DJ booth with two-deck turntables, pad controller and headphones facing an animated LED dance floor, instanced dancing crowd, LED visualizer wall, neon PULSE / BAR signs, PA stacks and line arrays, box truss with moving-head beams in haze, mirror ball, amber-backlit bar with stools and bottles on the right wall, tall cocktail tables, warm lounge with sofas, velvet ropes, EXIT door",
    tags: ["club", "nightclub", "dj", "disco", "dance", "party", "rave", "music", "visualizer", "neon", "concert", "night", "indoor"],
    theme: "neonNight",
    size: [14, 12],
    spots: {
      player: "DJ standing behind the booth, looking over the decks at the dance floor",
      work: "DJ decks top (turntable console centre, about 1.1 m)",
      decks: "left and right platter centres (list)",
      customer: "clubber at the booth front requesting a track",
      queue: "clubbers waiting at the booth front (list)",
      ui: "above the left booth wing, eye height, facing the DJ",
      dancefloor: "centre of the LED dance floor (feet)",
      crowd: "dancer feet positions on the floor (list)",
      screen: "centre of the LED visualizer wall behind the dance floor",
      speakers: "speaker woofer points (list)",
      lights: "moving-head fixture lens points on the truss (list)",
      mirrorBall: "mirror ball centre",
      bar: "bar counter top on the left wall (serve point)",
      lounge: "lounge sofa seat on the right wall",
      door: "entrance door centre on the right wall"
    },
    build(k) {
      const { w, d } = k;
      const H = 4.4;
      const back = -d / 2;
      const neon = new Batch();
      const halo = k.mr ? null : new Batch();
      const boothW = k.mr ? 1.7 : 2.6;
      const boothZ = k.mr ? 0 : d / 2 - 2.5;
      k.shell({
        h: H,
        wall: 5128048,
        floor: "vc.gloss",
        floorGeo: tileFloor(w, d, { tile: 1, colors: [2762290, 3156794, 2433324], grout: 1118230, gap: 0.01, seed: k.seed }),
        ceiling: 723471,
        skirting: "lacquer.black"
      });
      const top = djBooth(k, neon, halo, 0, boothZ, boothW);
      const decks = k.asset("turntable", { p: [0, top, boothZ + 0.08] }, { variant: "dj", state: { spin: 0.3, play: 1 } });
      decks?.updateMatrixWorld(true);
      const dt = decks && anchorPosition(decks, "top");
      k.spot("work", dt ? [dt.x, dt.y, dt.z] : [0, top + 0.13, boothZ + 0.08]);
      k.spotList("decks", [[-0.34, top + 0.13, boothZ + 0.08], [0.34, top + 0.13, boothZ + 0.08]]);
      k.asset("headphones", { p: [boothW / 2 - 0.3, top, boothZ + 0.12], ry: -0.6, rx: -Math.PI / 2 }, { variant: "overEar" });
      if (k.mr) k.asset("mixer", { p: [-boothW / 2 + 0.3, top, boothZ + 0.1], ry: 0.25 }, { variant: "pads" });
      else {
        const lx2 = -boothW / 2 + 0.38;
        const lz = boothZ + 0.05;
        k.geo(rbox(0.3, 0.012, 0.22, 4e-3), "metal.brushed", { p: [lx2, top + 6e-3, lz + 0.05], r: [0, 0.3, 0] });
        k.geo(rbox(0.3, 0.2, 0.01, 4e-3), "metal.brushed", { p: [lx2 - 0.02, top + 0.1, lz - 0.07], r: [-0.25, 0.3, 0] });
        neon.add(new PlaneGeometry(0.27, 0.17), (_x, y) => new Color(2759248).lerp(new Color(CYAN), Math.floor((y - top) * 60) % 2 * 0.35), { p: [lx2 - 0.016, top + 0.1, lz - 0.062], r: [-0.25, 0.3, 0] });
      }
      k.spot("player", [0, 0, boothZ + (k.mr ? 1 : 1.1)], Math.PI);
      if (k.mr) {
        k.asset("speakerStack", { p: [-boothW / 2 - 0.4, 0, boothZ], ry: Math.PI }, { variant: "monitor" });
        k.asset("speakerStack", { p: [boothW / 2 + 0.4, 0, boothZ], ry: Math.PI }, { variant: "monitor" });
        recordCrate(k, boothW / 2 + 0.4, boothZ + 0.55, -0.5);
        k.instances("speaker", [{ p: [-1.65, 0, boothZ + 0.15], ry: 0.4 + Math.PI }, { p: [1.65, 0, boothZ + 0.15], ry: -0.4 + Math.PI }], { variant: "pa" });
        k.spot("customer", [0.5, 0, boothZ - 1], 0);
        k.spotList("queue", [[-0.4, 0, boothZ - 1.3], [-0.9, 0, boothZ - 1.7]]);
        k.spot("ui", [-0.9, 1.5, boothZ - 0.3]);
        k.spot("dancefloor", [0, 0.01, boothZ - 1.8]);
        const mat = pixelGrid(k, "club-ledMat", 6, 5, 0.3, 0.3, 0.02, { p: [0, 8e-3, boothZ - 1.8] }, true);
        const mc = new Color();
        const mpal = PALETTE.map((h) => new Color(h));
        let mStep = -1;
        const drawMat = (t) => {
          const st = Math.floor(t * 4);
          if (st === mStep) return;
          mStep = st;
          for (let iz = 0; iz < 5; iz++)
            for (let ix = 0; ix < 6; ix++) {
              const r = Math.floor(Math.hypot(ix - 2.5, iz - 2) * 0.9);
              mc.copy(mpal[(ix + iz + Math.floor(st / 8)) % 4]).multiplyScalar((r - st + 64) % 3 === 0 ? 0.95 : 0.3);
              mat.set(ix, iz, mc);
            }
          mat.commit();
        };
        drawMat(1.37);
        k.animate(drawMat);
        const mring = [];
        for (let i = 0; i <= 40; i++) mring.push([Math.cos(i / 40 * Math.PI * 2) * 1.25, 0.015, boothZ - 1.8 + Math.sin(i / 40 * Math.PI * 2) * 1.1]);
        neonLine(neon, null, mring, CYAN, 0.012);
        k.spotList("crowd", [[0.6, 0, boothZ - 1.8], [-0.6, 0, boothZ - 2.1], [0, 0, boothZ - 2.4]]);
        k.spot("screen", [0, 1.4, boothZ - 0.45]);
        k.spotList("speakers", [[-boothW / 2 - 0.4, 0.25, boothZ - 0.1], [boothW / 2 + 0.4, 0.25, boothZ - 0.1], [-1.65, 1.5, boothZ], [1.65, 1.5, boothZ]]);
        k.spotList("lights", [[-0.6, 1.25, boothZ + 0.3], [0.6, 1.25, boothZ + 0.3]]);
        k.spot("mirrorBall", [0, 2, boothZ - 1.5]);
        k.spot("bar", [boothW / 2 - 0.2, top, boothZ + 0.1]);
        k.spot("lounge", [-1.4, 0.45, boothZ + 0.6]);
        k.spot("door", [1.6, 0, boothZ + 1]);
        neon.flush(k, "club-neon", false);
        k.hemi(14207231, 4206672, 1);
        k.sun(16773368, 1.4, [0.4, 1, 0.6], { span: 3 });
        return;
      }
      recordCrate(k, boothW / 2 + 0.35, boothZ + 0.85, -0.6);
      const spk = [];
      const stacks = [];
      for (const sx of [-1, 1]) {
        const px = sx * (boothW / 2 + 1.3);
        const pz = boothZ + 0.3;
        const ry = Math.PI + sx * 0.18;
        stacks.push({ p: [px, 0, pz], ry });
        spk.push([px, 0.5, pz - 0.35]);
        k.solid([0.7, 1.8, 0.7], [px, 0.9, pz]);
        const cs = Math.cos(ry);
        const sn = Math.sin(ry);
        const at = (lx2, y, lz) => [px + lx2 * cs + lz * sn, y, pz - lx2 * sn + lz * cs];
        const col = sx < 0 ? MAGENTA : CYAN;
        const hx = 0.335;
        const hz = 0.345;
        for (const [lx2, lz] of [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]]) neonLine(neon, halo, [at(lx2, 0.03, lz), at(lx2, 1.74, lz)], col, 7e-3);
        neonLine(neon, halo, [at(-hx, 1.745, -hz), at(hx, 1.745, -hz), at(hx, 1.745, hz), at(-hx, 1.745, hz), at(-hx, 1.745, -hz)], col, 7e-3);
        for (const y of [0.58, 1.16]) neonLine(neon, null, [at(-hx, y, -hz - 4e-3), at(hx, y, -hz - 4e-3)], col, 6e-3);
      }
      k.instances("speakerStack", stacks, { variant: "neon" });
      const sw = 7.2;
      const sh = 2.4;
      const sy = 0.95 + sh / 2;
      const tops = [];
      for (const sx of [-1, 1]) {
        const px = sx * (sw / 2 + 0.55);
        tops.push({ p: [px, 0, back + 1.5], ry: -sx * 0.35 });
        spk.push([px, 1.5, back + 1.6]);
      }
      k.instances("speaker", tops, { variant: "pa" });
      k.spotList("speakers", spk);
      for (const sx of [-1, 1]) {
        const posts = [0, 1, 2].map((i) => [sx * (boothW / 2 + 1.75 + i * 1), 0, boothZ - 0.25]);
        for (const [x, , z] of posts) {
          k.geo(new CylinderGeometry(0.14, 0.16, 0.03, 16), "metal.brass", { p: [x, 0.015, z] });
          k.geo(new CylinderGeometry(0.022, 0.022, 0.92, 8), "metal.brass", { p: [x, 0.47, z] });
          k.geo(new SphereGeometry(0.04, 10, 6), "metal.brass", { p: [x, 0.95, z] });
        }
        for (let i = 0; i < posts.length - 1; i++) {
          const a = posts[i];
          const b = posts[i + 1];
          const pts = [];
          for (let j = 0; j <= 6; j++) {
            const t = j / 6;
            pts.push([a[0] + (b[0] - a[0]) * t, 0.88 - 0.16 * Math.sin(t * Math.PI), a[2]]);
          }
          for (let j = 0; j < 6; j++) k.geo(rod(pts[j], pts[j + 1], 0.018, 0.018, 6), "fabric.velvet");
        }
      }
      const fw = 7;
      const fd = 6.5;
      const fz = boothZ - 0.8 - fd / 2;
      k.geo(new BoxGeometry(fw + 0.3, 0.05, fd + 0.3), "metal.dark", { p: [0, 0.01, fz] });
      neon.add(new BoxGeometry(fw + 0.34, 0.012, 0.03), CYAN, { p: [0, 0.03, fz + fd / 2 + 0.16] }, 0.8);
      neon.add(new BoxGeometry(fw + 0.34, 0.012, 0.03), CYAN, { p: [0, 0.03, fz - fd / 2 - 0.16] }, 0.8);
      const nx = 14;
      const nz = 13;
      const floor = pixelGrid(k, "club-ledFloor", nx, nz, fw / nx, fd / nz, 0.035, { p: [0, 0.04, fz] }, true);
      k.spot("dancefloor", [0, 0.04, fz]);
      k.geo(rbox(sw + 0.24, sh + 0.24, 0.12, 0.02), "lacquer.black", { p: [0, sy, back + 0.07] });
      const cols = 36;
      const rows = 14;
      const screen = pixelGrid(k, "club-ledWall", cols, rows, sw / cols, sh / rows, 0.022, { p: [0, sy, back + 0.135] }, false);
      k.spot("screen", [0, sy, back + 0.14]);
      const pulseH = 0.62;
      const pulseW = (4 * 1.25 + 0.9) * (pulseH / 1.4);
      neonWord(neon, halo, "PULSE", [-pulseW / 2, sy + sh / 2 + 0.2, back + 0.06], [1, 0, 0], pulseH, MAGENTA, 0.024);
      k.geo(rbox(sw + 1.2, 0.35, 1.1, 0.02), "paint.dark", { p: [0, 0.175, back + 0.55] });
      neon.add(new BoxGeometry(sw + 1.2, 0.025, 0.02), MAGENTA, { p: [0, 0.33, back + 1.11] });
      k.solid([sw + 1.2, 0.35, 1.1], [0, 0.175, back + 0.55]);
      const c = new Color();
      const pal = PALETTE.map((h) => new Color(h));
      const deep = new Color(2756704);
      let lastStep = -1;
      const drawFrame = (t) => {
        const step = Math.floor(t * 4);
        if (step === lastStep) return;
        lastStep = step;
        const beat = step % 8;
        for (let iz = 0; iz < nz; iz++)
          for (let ix = 0; ix < nx; ix++) {
            const dx = ix - (nx - 1) / 2;
            const dz2 = iz - (nz - 1) / 2;
            const r = Math.floor(Math.hypot(dx, dz2 * 1.1) * 0.8);
            const ring = (r - beat + 64) % 4;
            const pc = pal[(Math.floor((ix + iz) / 2) + Math.floor(step / 8)) % pal.length];
            c.copy(pc).multiplyScalar(ring === 0 ? 0.95 : ring === 1 ? 0.42 : (ix + iz) % 2 ? 0.16 : 0.24);
            floor.set(ix, iz, c);
          }
        floor.commit();
        for (let ix = 0; ix < cols; ix++) {
          const u = ix / (cols - 1);
          const mirror = Math.abs(u - 0.5) * 2;
          const env = 0.3 + 0.7 * Math.abs(Math.cos(mirror * 2.4 - step * 0.37)) * (0.65 + 0.35 * Math.sin(step * 1.7 + mirror * 6));
          const bh = Math.max(1, Math.round(env * rows));
          for (let iy = 0; iy < rows; iy++) {
            const v = iy / (rows - 1);
            if (iy < bh) c.copy(pal[1]).lerp(pal[0], v).lerp(pal[2], mirror * 0.3);
            else if (iy === bh) c.set(16777215);
            else c.copy(deep).multiplyScalar(0.55 + 0.45 * (1 - v));
            screen.set(ix, iy, c);
          }
        }
        screen.commit();
      };
      drawFrame(1.37);
      const ty = H - 0.55;
      const tx = fw / 2 + 0.2;
      const tz0 = fz - fd / 2 - 0.1;
      const tz1 = fz + fd / 2 + 0.1;
      truss(k, [-tx, ty, tz0], [tx, ty, tz0]);
      truss(k, [-tx, ty, tz1], [tx, ty, tz1]);
      truss(k, [-tx, ty, tz0], [-tx, ty, tz1]);
      truss(k, [tx, ty, tz0], [tx, ty, tz1]);
      for (const [x, z] of [[-tx, tz0], [tx, tz0], [-tx, tz1], [tx, tz1]]) k.bgGeo(rod([x, ty, z], [x, H, z], 0.012, 0.012, 4), "metal.dark");
      const beamMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false });
      const lens = [];
      const beams = [];
      const heads = [
        [-tx, tz0 + 0.8, MAGENTA],
        [-tx, fz, CYAN],
        [-tx, tz1 - 0.8, VIOLET],
        [tx, tz0 + 0.8, CYAN],
        [tx, fz, MAGENTA],
        [tx, tz1 - 0.8, AMBER],
        [-1.6, tz0, VIOLET],
        [1.6, tz0, MAGENTA]
      ];
      const nHeads = Math.min(heads.length, k.n(heads.length, 4));
      heads.slice(0, nHeads).forEach(([x, z, col], i) => {
        const hy = ty - 0.2;
        k.geo(rbox(0.22, 0.08, 0.22, 0.02), "paint.dark", { p: [x, ty - 0.19, z] });
        k.geo(new CylinderGeometry(0.1, 0.12, 0.24, 12), "paint.dark", { p: [x, hy - 0.16, z] });
        neon.add(new CylinderGeometry(0.075, 0.075, 0.01, 12), col, { p: [x, hy - 0.285, z] });
        const l = [x, hy - 0.29, z];
        lens.push(l);
        const tgt = [x * 0.15 + k.range(-1.2, 1.2), 0, fz + k.range(-2, 2)];
        const m = beam(k, beamMat, l, tgt, col, 0.3);
        beams.push({ m, q: m.quaternion.clone(), ph: i * 1.3 });
      });
      k.spotList("lights", lens);
      const mbY = 2.75;
      const mbZ = fz - 1.7;
      const mbR = 0.4;
      k.bgGeo(rod([0, H, mbZ], [0, mbY + mbR, mbZ], 8e-3, 8e-3, 4), "metal.dark");
      const ballGeo = paint(
        new SphereGeometry(mbR, 22, 14),
        (_x, y) => {
          if (k.chance(0.12)) return new Color(k.pick(PALETTE)).multiplyScalar(0.9);
          const lit = 0.35 + 0.65 * Math.max(0, y / mbR) * 0.6 + k.range(0, 0.5);
          return new Color(15262975).multiplyScalar(Math.min(1.1, lit));
        },
        true
      );
      const ball = k.mesh("club-mirrorBall", ballGeo, new MeshBasicMaterial({ vertexColors: true, fog: false }), { p: [0, mbY, mbZ] });
      ball.castShadow = false;
      k.spot("mirrorBall", [0, mbY, mbZ]);
      for (const ry of [0, Math.PI / 2]) {
        const g = new CircleGeometry(mbR * 2.6, 20);
        paint(g, (x, y) => c.set(14207231).multiplyScalar(0.22 * Math.pow(Math.max(0, 1 - Math.hypot(x, y) / (mbR * 2.6)), 2)));
        halo?.raw(g, { p: [0, mbY, mbZ], r: [0, ry, 0] });
      }
      beam(k, beamMat, [0.9, ty - 0.2, tz1], [0, mbY, mbZ], 16777215, 0.12);
      k.geo(new CylinderGeometry(0.06, 0.08, 0.18, 10), "paint.dark", { p: [0.9, ty - 0.12, tz1] });
      const lzY = H - 0.18;
      for (let i = 0; i < 7; i++) {
        const a = [0, lzY, back + 0.2];
        const b = [-5 + i * 10 / 6, H - 0.4 - i % 2 * 0.7, boothZ - 1.5];
        halo?.add(rod(a, b, 6e-3, 0.02, 4), LIME, void 0, 0.5);
      }
      k.geo(rbox(0.3, 0.12, 0.2, 0.02), "paint.dark", { p: [0, lzY, back + 0.2] });
      if (k.density > 0.4) {
        const n = k.n(150);
        for (let i = 0; i < n; i++) {
          const side = k.rnd();
          let tf;
          if (side < 0.32) tf = { p: [-w / 2 + 0.03, k.range(1.3, H - 0.2), k.range(-d / 2 + 0.3, d / 2 - 0.3)], r: [0, Math.PI / 2, 0] };
          else if (side < 0.64) tf = { p: [w / 2 - 0.03, k.range(1.3, H - 0.2), k.range(-d / 2 + 0.3, d / 2 - 0.3)], r: [0, -Math.PI / 2, 0] };
          else tf = { p: [k.range(-w / 2 + 0.3, w / 2 - 0.3), H - 0.03, k.range(-d / 2 + 0.3, d / 2 - 0.3)], r: [Math.PI / 2, 0, 0] };
          const r = k.range(0.05, 0.11);
          const g = new CircleGeometry(r, 8);
          const tint = new Color(k.chance(0.65) ? 16777215 : k.pick(PALETTE)).multiplyScalar(k.range(0.35, 0.7));
          paint(g, (x, y) => Math.hypot(x, y) < r * 0.2 ? tint : 0);
          halo?.raw(g, tf);
        }
      }
      const crowd = [];
      const dancers = [];
      const want = k.n(18, 8);
      for (let tries = 0; dancers.length < want && tries < 800; tries++) {
        const x = k.range(-fw / 2 + 0.4, fw / 2 - 0.4);
        const z = k.range(fz - fd / 2 + 0.4, fz + fd / 2 - 0.3);
        if (z > boothZ - 3 + Math.abs(x) * 0.25) continue;
        if (crowd.some((p) => Math.hypot(p[0] - x, p[2] - z) < 0.66)) continue;
        crowd.push([x, 0.04, z]);
        dancers.push({ p: [x, 0.04, z], ry: k.range(-0.7, 0.7) });
      }
      k.spotList("crowd", crowd);
      const half = Math.ceil(dancers.length / 2);
      varyCrowd(k, k.instances("crowdMember", dancers.slice(0, half), { variant: "dancer", seed: k.seed * 5 + 1 }), PALETTE);
      varyCrowd(k, k.instances("crowdMember", dancers.slice(half), { variant: "dancer", seed: k.seed * 5 + 9 }), [16777215, MAGENTA, CYAN, 16769162]);
      k.spot("customer", [0.55, 0.04, boothZ - 0.95], 0);
      k.spotList("queue", [[-0.45, 0.04, boothZ - 1.35], [-0.95, 0.04, boothZ - 1.85], [-1.3, 0.04, boothZ - 2.4]]);
      k.spot("ui", [-boothW / 2 + 0.15, 1.95, boothZ - 0.35]);
      const rx = w / 2;
      const bx = rx - 1.55;
      const barZ = -0.6;
      const barTop = 1.08;
      const barL = 4.4;
      k.geo(rbox(0.62, barTop - 0.05, barL, 0.02), "paint.dark", { p: [bx, (barTop - 0.05) / 2, barZ] });
      for (let z = barZ - barL / 2 + 0.1; z < barZ + barL / 2 - 0.05; z += 0.2) k.geo(new BoxGeometry(0.03, barTop - 0.25, 0.1), "fabric.dark", { p: [bx - 0.32, (barTop - 0.05) / 2 + 0.04, z] });
      k.geo(rbox(0.8, 0.05, barL + 0.1, 0.015), "lacquer.black", { p: [bx - 0.06, barTop - 0.025, barZ] });
      k.geo(rod([bx - 0.48, 0.22, barZ - barL / 2], [bx - 0.48, 0.22, barZ + barL / 2], 0.022, 0.022, 8), "metal.brass");
      k.solid([0.8, barTop, barL], [bx, barTop / 2, barZ]);
      k.spot("bar", [bx - 0.05, barTop, barZ]);
      neonLine(neon, halo, [[bx - 0.36, 0.06, barZ - barL / 2], [bx - 0.36, 0.06, barZ + barL / 2]], MAGENTA, 0.012);
      neonLine(neon, halo, [[bx - 0.47, barTop - 0.065, barZ - barL / 2 - 0.02], [bx - 0.47, barTop - 0.065, barZ + barL / 2 + 0.02]], AMBER, 9e-3);
      const wx = rx - 0.02;
      neon.add(new BoxGeometry(0.02, 1.5, barL - 0.2), (_x, y) => new Color(AMBER).multiplyScalar(0.18 + 0.55 * Math.pow(Math.max(0, (y - 1) / 1.5), 1.3)), { p: [wx - 0.01, 1.75, barZ] });
      for (const sz of [-1, 1]) neonLine(neon, halo, [[wx - 0.03, 1, barZ + sz * (barL / 2 - 0.05)], [wx - 0.03, 2.55, barZ + sz * (barL / 2 - 0.05)]], AMBER, 0.012);
      k.geo(rbox(0.45, 0.9, barL, 0.02), "paint.dark", { p: [wx - 0.25, 0.45, barZ] });
      const glassCols = [8010258, 3107370, 14214376, 2771594, 11565600, 5904938];
      const bottles = [];
      for (const [i, y] of [1.22, 1.72].entries()) {
        k.geo(rbox(0.3, 0.035, barL - 0.2, 8e-3), "glass.tinted", { p: [wx - 0.17, y - 0.02, barZ] });
        for (let z = barZ - barL / 2 + 0.2; z < barZ + barL / 2 - 0.2; z += 0.12 + k.rnd() * 0.06) {
          if (!k.chance(0.85 - i * 0.1)) continue;
          const hgt = k.range(0.2, 0.3);
          const col = k.pick(glassCols);
          const bx0 = wx - 0.17 + k.range(-0.05, 0.05);
          bottles.push(xf(paint(new CylinderGeometry(0.034, 0.034, hgt * 0.68, 6), () => col), { p: [bx0, y + hgt * 0.34, z] }));
          bottles.push(xf(paint(new CylinderGeometry(0.012, 0.032, hgt * 0.32, 6), () => col), { p: [bx0, y + hgt * 0.84, z] }));
          bottles.push(xf(paint(new CylinderGeometry(0.014, 0.014, 0.025, 5), () => 14205040), { p: [bx0, y + hgt + 0.012, z] }));
        }
      }
      k.geo(merge(bottles, true), "vc.gloss");
      neonWord(neon, halo, "BAR", [wx - 0.06, 2.8, barZ - 0.85], [0, 0, 1], 0.55, AMBER, 0.022);
      const stools = [];
      for (let i = 0; i < 5; i++) stools.push({ p: [bx - 0.8, 0, barZ - 1.8 + i * 0.9], ry: k.rnd() * 6 });
      k.instances("stool", stools, { variant: "bar" });
      const drink = (x, y, z, col) => {
        k.geo(new CylinderGeometry(0.036, 0.03, 0.11, 10, 1, true), "glass.clear", { p: [x, y + 0.055, z] });
        k.geo(new CylinderGeometry(0.03, 0.03, 6e-3, 10), "glass.clear", { p: [x, y + 3e-3, z] });
        neon.add(new CylinderGeometry(0.031, 0.027, 0.07, 8), col, { p: [x, y + 0.04, z] }, 0.75);
      };
      [[-1.3, MAGENTA], [0.1, CYAN], [1.2, AMBER]].forEach(([dz2, col]) => drink(bx - k.range(0.15, 0.3), barTop, barZ + dz2 + k.range(-0.15, 0.15), col));
      const standing = [];
      if (k.density > 0.4)
        for (const [x, z, ry] of [
          [bx - 0.95, barZ - 1.35, Math.PI / 2 - 0.3],
          [bx - 1, barZ + 0.9, Math.PI / 2 + 0.2],
          [bx - 1.5, barZ + 0.25, Math.PI / 2 - 0.6],
          [4.15, 3.35, 0.9],
          [5.3, 4.2, -2.4]
        ])
          standing.push({ p: [x, 0, z], ry });
      if (standing.length) varyCrowd(k, k.instances("crowdMember", standing, { variant: "spectator", seed: k.seed * 3 + 2 }), [16777215, VIOLET, AMBER]);
      for (const [x, z, col] of [[4.6, 3, MAGENTA], [5.75, 4.55, CYAN], [4, 4.9, VIOLET]]) {
        k.geo(new CylinderGeometry(0.24, 0.27, 0.03, 18), "metal.dark", { p: [x, 0.015, z] });
        k.geo(new CylinderGeometry(0.03, 0.03, 1.05, 8), "metal.chrome", { p: [x, 0.55, z] });
        k.geo(new CylinderGeometry(0.32, 0.32, 0.035, 22), "lacquer.black", { p: [x, 1.08, z] });
        const rim = [];
        for (let i = 0; i <= 24; i++) rim.push([x + Math.cos(i / 24 * Math.PI * 2) * 0.325, 1.075, z + Math.sin(i / 24 * Math.PI * 2) * 0.325]);
        neonLine(neon, halo, rim, col, 7e-3);
        drink(x + 0.08, 1.1, z - 0.05, col);
        k.solid([0.6, 1.1, 0.6], [x, 0.55, z]);
      }
      neonLine(neon, halo, [[rx - 0.04, 1.6, 2.2], [rx - 0.04, 1.6, 5.6]], MAGENTA, 0.012);
      neonLine(neon, halo, [[rx - 0.04, 0.4, 3.9], [rx - 0.04, 3.6, 3.9]], CYAN, 0.014);
      k.asset("sofa", { p: [rx - 0.55, 0, -4.35], ry: -Math.PI / 2 }, { variant: "three" });
      k.asset("sofa", { p: [rx - 2, 0, back + 0.55], ry: 0 }, { variant: "two" });
      k.asset("table", { p: [rx - 1.65, 0, -4.2] }, { variant: "tea" });
      k.asset("cup", { p: [rx - 1.7, 0.38, -4.1] }, { variant: "coupe", state: { fill: 0.7 } });
      k.spot("lounge", [rx - 0.65, 0.46, -4.35]);
      neonLine(neon, halo, [[rx - 0.04, 2, -2.8], [rx - 0.04, 2, -5.9]], AMBER, 0.012);
      for (const z of [-3.2, -5.4]) {
        k.geo(new CylinderGeometry(0.09, 0.06, 0.2, 12), "metal.brass", { p: [rx - 0.1, 1.55, z] });
        neon.add(new CylinderGeometry(0.075, 0.075, 0.01, 12), 16765578, { p: [rx - 0.1, 1.655, z] });
      }
      const lx = -w / 2;
      const dz = d / 2 - 1.4;
      k.geo(new BoxGeometry(0.06, 2.2, 1.1), 526091, { p: [lx + 0.02, 1.1, dz] });
      k.geo(rbox(0.1, 2.3, 0.1, 0.01), "metal.dark", { p: [lx + 0.05, 1.15, dz - 0.6] });
      k.geo(rbox(0.1, 2.3, 0.1, 0.01), "metal.dark", { p: [lx + 0.05, 1.15, dz + 0.6] });
      k.geo(rbox(0.1, 0.1, 1.3, 0.01), "metal.dark", { p: [lx + 0.05, 2.3, dz] });
      neon.add(new BoxGeometry(0.03, 0.18, 0.42), 866836, { p: [lx + 0.03, 2.5, dz] });
      neonWord(neon, null, "EXIT", [lx + 0.05, 2.44, dz + 0.17], [0, 0, -1], 0.11, LIME, 6e-3);
      k.spot("door", [lx + 0.1, 0, dz]);
      neonLine(neon, halo, [[lx + 0.04, 2.15, -5.5], [lx + 0.04, 2.15, 3.6]], CYAN, 0.012);
      for (const [y, cols4] of [[H - 0.08, [VIOLET, MAGENTA, CYAN, VIOLET]], [0.14, [MAGENTA, VIOLET, VIOLET, CYAN]]]) {
        neonLine(neon, halo, [[-w / 2, y, back + 0.05], [w / 2, y, back + 0.05]], cols4[0], 0.014);
        neonLine(neon, halo, [[-w / 2, y, d / 2 - 0.05], [w / 2, y, d / 2 - 0.05]], cols4[1], 0.014);
        neonLine(neon, halo, [[-w / 2 + 0.05, y, -d / 2], [-w / 2 + 0.05, y, d / 2]], cols4[2], 0.014);
        neonLine(neon, halo, [[w / 2 - 0.05, y, -d / 2], [w / 2 - 0.05, y, d / 2]], cols4[3], 0.014);
      }
      for (const sx of [-1, 1])
        for (let i = 0; i < 6; i++) {
          const x = sx * (sw / 2 + 0.95 + i * 0.28);
          k.geo(rbox(0.08, 3.4, 0.16, 0.01), i % 2 ? "fabric.dark" : "paint.dark", { p: [x, 1.95, back + 0.08] });
          if (i % 2 === 0) neon.add(new BoxGeometry(0.012, 3.2, 0.012), sx < 0 ? MAGENTA : CYAN, { p: [x + 0.14 * sx, 1.95, back + 0.04] }, 0.7);
        }
      for (const [cx, r, col] of [[-3.5, 0.55, CYAN], [-2.7, 0.35, MAGENTA], [3.2, 0.6, VIOLET]]) {
        const pts = [];
        for (let i = 0; i <= 30; i++) pts.push([cx + Math.cos(i / 30 * Math.PI * 2) * r, 2.4 + Math.sin(i / 30 * Math.PI * 2) * r, d / 2 - 0.04]);
        neonLine(neon, halo, pts, col, 0.016);
      }
      const wash = (cx, cz, ry, wdt, col, hgt = 2.6, amt = 0.3) => {
        const g = new PlaneGeometry(wdt, hgt, 6, 4);
        g.translate(0, hgt / 2, 0);
        const cc = new Color();
        paint(g, (x, y) => cc.set(col).multiplyScalar(amt * Math.pow(1 - y / hgt, 1.5) * Math.pow(Math.max(0, 1 - Math.abs(x) / (wdt / 2)), 0.7)));
        halo?.raw(g, { p: [cx, 0, cz], r: [0, ry, 0] });
      };
      for (const [z, col, amt] of [[-4.3, AMBER, 0.42], [-0.6, AMBER, 0.34], [1.9, VIOLET, 0.3], [4.4, MAGENTA, 0.32]]) wash(rx - 0.03, z, -Math.PI / 2, 2.6, col, 3, amt);
      for (const [z, col] of [[-4.6, CYAN], [-1.5, VIOLET], [1.6, MAGENTA], [4.6, CYAN]]) wash(lx + 0.03, z, Math.PI / 2, 2.6, col, 3);
      for (const [x, col] of [[-5.5, MAGENTA], [5.5, CYAN]]) wash(x, back + 0.03, 0, 2.6, col, 3.8, 0.36);
      for (const [x, col] of [[-3, CYAN], [0, VIOLET], [3, MAGENTA]]) wash(x, d / 2 - 0.03, Math.PI, 2.6, col);
      for (const [hy, col, amt] of [[2.3, VIOLET, 0.07], [3.1, MAGENTA, 0.06]]) {
        const g = new PlaneGeometry(fw + 3, fd + 3, 10, 10);
        g.rotateX(-Math.PI / 2);
        const cc = new Color();
        paint(g, (x, _y, z) => cc.set(col).multiplyScalar(amt * Math.max(0, 1 - Math.hypot(x / ((fw + 3) / 2), z / ((fd + 3) / 2)))));
        halo?.raw(g, { p: [0, hy, fz] });
      }
      for (const [z, col, amt] of [[fz - 2.2, VIOLET, 0.075], [fz - 0.4, MAGENTA, 0.05], [fz + 1.4, CYAN, 0.04]]) {
        const hw = fw / 2 + 1.5;
        const g = new PlaneGeometry(hw * 2, 3.8, 12, 8);
        g.translate(0, 1.9, 0);
        const cc = new Color();
        paint(g, (x, y) => cc.set(col).multiplyScalar(amt * Math.pow(Math.max(0, 1 - Math.abs(x) / hw), 1.2) * Math.sin(Math.PI * Math.min(1, y / 3.8)) * (0.6 + 0.4 * (y / 3.8))));
        halo?.raw(g, { p: [0, 0, z] });
      }
      for (const [x, col] of [[-2.2, VIOLET], [2.2, MAGENTA]]) {
        const len = ty - 0.3;
        const g = new ConeGeometry(1.6, len, 18, 4, true);
        g.translate(0, -len / 2, 0);
        const cc = new Color();
        paint(g, (_x, y) => cc.set(col).multiplyScalar(0.05 * Math.pow(Math.min(1, -y / len), 0.6) * (1 - Math.min(1, -y / len) * 0.5)));
        halo?.raw(g, { p: [x, ty - 0.2, fz - 0.6] });
      }
      neon.flush(k, "club-neon", false);
      halo?.flush(k, "club-halo", true);
      const sway = new Quaternion();
      const axis = new Vector3();
      k.animate((t) => {
        drawFrame(t);
        ball.rotation.y = t * 0.5;
        for (const b of beams) {
          axis.set(Math.sin(t * 0.7 + b.ph), 0, Math.cos(t * 0.5 + b.ph)).normalize();
          sway.setFromAxisAngle(axis, 0.28 * Math.sin(t * 0.9 + b.ph));
          b.m.quaternion.copy(sway).multiply(b.q);
        }
      });
      k.env({ sky: 2759242, horizon: 1708080, ground: 657424, background: 460300, fog: { color: 2496070, near: 3, far: 24 }, ibl: 0.45 });
      k.hemi(10124543, 3809368, 1.5);
      k.sun(14207231, 0.7, [0.3, 1, 0.5], { span: 8 });
      k.lamp([0, 2.8, fz], MAGENTA, 10, 9, 1.6);
      k.lamp([0, 2.2, back + 1.6], CYAN, 6, 7, 1.6);
      k.lamp([bx - 0.6, 2.6, -2.2], AMBER, 8, 7.5, 1.5);
    }
  }
};
export {
  club
};
