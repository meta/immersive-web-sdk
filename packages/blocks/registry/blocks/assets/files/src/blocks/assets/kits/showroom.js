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
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  DoubleSide,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3
} from "@iwsdk/core";
import { merge, noise3, rbox, rod, xf } from "../core.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat, tint } from "../look.js";
const LED = 9428223;
const HERO_PIVOTS = /* @__PURE__ */ new Set(["doorL", "doorR", "doorL2", "doorR2", "hood", "trunk"]);
const NO_PIVOTS = /* @__PURE__ */ new Set();
function bake(root, keep) {
  root.updateMatrixWorld(true);
  const segs = /* @__PURE__ */ new Map();
  root.traverse((o) => {
    const mesh = o;
    if (!mesh.isMesh || o.isInstancedMesh || Array.isArray(mesh.material) || keep.has(o.name)) return;
    if (!mesh.visible || !mesh.material.visible) return;
    let seg = root;
    for (let p = mesh.parent; p && p !== root; p = p.parent) {
      if (!p.visible) return;
      if (seg === root && keep.has(p.name)) seg = p;
    }
    let byMat = segs.get(seg);
    if (!byMat) segs.set(seg, byMat = /* @__PURE__ */ new Map());
    const list = byMat.get(mesh.material) ?? [];
    list.push(mesh);
    byMat.set(mesh.material, list);
  });
  const inv = new Matrix4();
  const m4 = new Matrix4();
  for (const [seg, byMat] of segs) {
    inv.copy(seg.matrixWorld).invert();
    for (const [mat, meshes] of byMat) {
      if (meshes.length < 2) continue;
      const geos = meshes.map((m) => {
        m4.multiplyMatrices(inv, m.matrixWorld);
        const g = m.geometry.clone().applyMatrix4(m4);
        if (m4.determinant() < 0) flipWinding(g);
        return g;
      });
      const merged = new Mesh(merge(geos, !!mat.vertexColors), mat);
      merged.name = `${seg.name || "baked"}-merged`;
      merged.castShadow = meshes.some((m) => m.castShadow);
      merged.receiveShadow = true;
      for (const m of meshes) m.parent?.remove(m);
      seg.add(merged);
    }
  }
}
function flipWinding(g) {
  if (!g.index) {
    const n = g.getAttribute("position").count;
    const idx = [];
    for (let i = 0; i < n; i += 3) idx.push(i, i + 2, i + 1);
    g.setIndex(idx);
    return;
  }
  const a = g.index.array;
  for (let i = 0; i < a.length; i += 3) {
    const t = a[i + 1];
    a[i + 1] = a[i + 2];
    a[i + 2] = t;
  }
  g.index.needsUpdate = true;
}
const toLinear = (c) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
class Decals {
  constructor() {
    __publicField(this, "pos", []);
    __publicField(this, "col", []);
    __publicField(this, "idx", []);
  }
  /** Elliptical disc at c (radii rx / rz, yaw ry); colour by normalised radius t in 0..1. */
  disc(c, rx, rz, ry, f, rings = 6, seg = 40) {
    const base = this.pos.length / 3;
    const cs = Math.cos(ry);
    const sn = Math.sin(ry);
    for (let r = 0; r <= rings; r++) {
      const t = r / rings;
      const col = f(t);
      for (let s = 0; s < seg; s++) {
        const a = s / seg * Math.PI * 2;
        const lx = Math.cos(a) * rx * Math.max(t, 1e-3);
        const lz = Math.sin(a) * rz * Math.max(t, 1e-3);
        this.pos.push(c[0] + lx * cs + lz * sn, c[1], c[2] - lx * sn + lz * cs);
        this.col.push(...col);
      }
    }
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < seg; s++) {
        const a = base + r * seg + s;
        const b = base + r * seg + (s + 1) % seg;
        this.idx.push(a, b + seg, b, a, a + seg, b + seg);
      }
    }
    return this;
  }
  /** Flat annulus between radii r0 and r1; colour by t (0 inner .. 1 outer). */
  ring(c, r0, r1, f, rings = 4, seg = 72) {
    const base = this.pos.length / 3;
    for (let r = 0; r <= rings; r++) {
      const t = r / rings;
      const rr = r0 + (r1 - r0) * t;
      const col = f(t);
      for (let s = 0; s < seg; s++) {
        const a = s / seg * Math.PI * 2;
        this.pos.push(c[0] + Math.cos(a) * rr, c[1], c[2] + Math.sin(a) * rr);
        this.col.push(...col);
      }
    }
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < seg; s++) {
        const a = base + r * seg + s;
        const b = base + r * seg + (s + 1) % seg;
        this.idx.push(a, b, b + seg, a, b + seg, a + seg);
      }
    }
    return this;
  }
  /** Horizontal quad from corner p0 spanning u (x) and v (z) with nu x nv cells; colour by (s, t) in 0..1. */
  quad(p0, u, v, f, nu = 4, nv = 6) {
    const base = this.pos.length / 3;
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const s = i / nu;
        const t = j / nv;
        this.pos.push(p0[0] + u[0] * s + v[0] * t, p0[1], p0[2] + u[1] * s + v[1] * t);
        this.col.push(...f(s, t));
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = base + j * (nu + 1) + i;
        const c = a + nu + 1;
        this.idx.push(a, c, a + 1, a + 1, c, c + 1);
      }
    }
    return this;
  }
  /** additive = colours are display-space increments (the framebuffer adds sRGB-encoded output). */
  build(additive = false) {
    const g = new BufferGeometry();
    const col = new Float32Array(this.col);
    if (additive) {
      for (let i = 0; i < col.length; i++) if (i % 4 !== 3) col[i] = toLinear(col[i]);
    }
    g.setAttribute("position", new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute("color", new BufferAttribute(col, 4));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}
const shadowFalloff = (a) => (t) => [0, 0, 0, a * (1 - t * t) ** 1.5];
const glowMat = () => new MeshBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
const shadowMat = () => new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
function ropeLine(k, x0, x1, z, posts) {
  for (let i = 0; i < posts; i++) {
    const x = x0 + (x1 - x0) * i / (posts - 1);
    k.geo(new CylinderGeometry(0.15, 0.17, 0.03, 18).translate(x, 0.015, z), "metal.brass");
    k.geo(new CylinderGeometry(0.022, 0.026, 0.92, 10).translate(x, 0.49, z), "metal.brass");
    k.geo(new SphereGeometry(0.045, 12, 8).translate(x, 0.97, z), "metal.brass");
    if (i === posts - 1) continue;
    const xn = x0 + (x1 - x0) * (i + 1) / (posts - 1);
    const curve = new CatmullRomCurve3([new Vector3(x + 0.04, 0.9, z), new Vector3((x + xn) / 2, 0.72, z), new Vector3(xn - 0.04, 0.9, z)]);
    k.geo(new TubeGeometry(curve, 14, 0.018, 6), colorMat(9311778, "velvet"));
  }
}
function turntable(k, c, r, h) {
  const [x, y, z] = c;
  k.geo(new CylinderGeometry(r + 0.06, r + 0.1, h - 0.03, 64), colorMat(1908516, "gloss"), { p: [x, y + (h - 0.03) / 2, z] });
  k.geo(new TorusGeometry(r + 0.1, 0.016, 6, 96), colorMat(LED, "glow"), { p: [x, y + 0.02, z], r: [Math.PI / 2, 0, 0] });
  k.geo(new TorusGeometry(r + 0.06, 0.012, 6, 96), colorMat(LED, "glow"), { p: [x, y + h - 0.03, z], r: [Math.PI / 2, 0, 0] });
  const deck = new Group();
  deck.name = "turntableDeck";
  deck.position.set(x, y + h - 0.03, z);
  const topGeo = tint(xf(new CylinderGeometry(r, r, 0.03, 64), { p: [0, 0.015, 0] }), (px, _py, pz) => 0.9 + 0.1 * Math.hypot(px, pz) / r);
  const top = k.mesh("turntableTop", topGeo, colorMat(14672614, "satin"));
  top.castShadow = false;
  deck.add(top);
  const seams = [xf(new TorusGeometry(r * 0.35, 8e-3, 4, 48), { p: [0, 0.031, 0], r: [Math.PI / 2, 0, 0] })];
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    seams.push(xf(new BoxGeometry(r * 0.62, 4e-3, 0.014), { p: [Math.cos(a) * r * 0.67, 0.031, Math.sin(a) * r * 0.67], r: [0, -a, 0] }));
  }
  deck.add(k.mesh("turntableSeams", tint(merge(seams, false), () => 1), colorMat(9080985, "satin")));
  k.add(deck);
  return deck;
}
function specStand(k, p, ry) {
  const tilt = -0.75;
  const at = { p, r: [0, ry, 0] };
  const head = (g, lp) => xf(xf(xf(g, { p: lp }), { p: [0, 1.08, 0.04], r: [tilt, 0, 0] }), at);
  k.geo(xf(rbox(0.46, 0.025, 0.34, 0.01), { p: [0, 0.0125, 0], r: [0, ry, 0] }).translate(p[0], p[1], p[2]), "metal.dark");
  k.geo(xf(rod([0, 0.02, -0.05], [0, 1, 0.02], 0.03, 0.025, 10), at), "metal.brushed");
  k.geo(head(rbox(0.6, 0.42, 0.04, 0.012), [0, 0, 0]), "metal.dark");
  k.geo(head(new BoxGeometry(0.54, 0.36, 5e-3), [0, 0, 0.021]), colorMat(2056090, "screen"));
  const bars = [];
  for (let i = 0; i < 4; i++) {
    const len = 0.12 + 0.08 * (i * 3 % 4);
    bars.push(head(new BoxGeometry(len, 0.022, 3e-3), [-0.22 + len / 2, 0.11 - i * 0.07, 0.025]));
  }
  k.geo(merge(bars, false), colorMat(16777215, "glow"));
  k.geo(head(new BoxGeometry(0.1, 0.1, 3e-3), [0.17, -0.1, 0.025]), colorMat(LED, "glow"));
  return [p[0] + 0.06 * Math.sin(ry), p[1] + 1.1, p[2] + 0.06 * Math.cos(ry)];
}
function coveredCar(k, p, ry, look) {
  const g = new SphereGeometry(1, 56, 28);
  const pos = g.getAttribute("position");
  const W = 0.96;
  const L = 2.3;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    if (y < 0) {
      const r = Math.hypot(x, z) || 1;
      const flare = 1 + 0.04 * -y;
      x = x / r * flare;
      z = z / r * flare;
      y = 0.42 * (1 + y);
    } else {
      const cabin = 0.5 * Math.exp(-(((z + 0.15) / 0.38) ** 2)) * Math.max(0, 1 - Math.abs(x) * 0.7);
      const hood = 0.28 - 0.1 * Math.max(0, z) - 0.04 * Math.max(0, -z);
      y = 0.42 + y * (hood + cabin);
    }
    x = Math.sign(x) * Math.abs(x) ** 0.55;
    z = Math.sign(z) * Math.abs(z) ** 0.4;
    const wz = Math.abs(z) > 0.45 && Math.abs(z) < 0.85 && y < 0.6 ? Math.exp(-(((Math.abs(z) - 0.65) / 0.12) ** 2)) * 0.04 : 0;
    const wr = 0.012 * noise3(x * 6, y * 5, z * 3, 7);
    pos.setXYZ(i, x * (W + wz + wr), Math.max(0, y + wr * 0.6), z * L);
  }
  g.computeVertexNormals();
  k.geo(g, colorMat(look, "satin"), { p, r: [0, ry, 0] });
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    k.geo(xf(new CylinderGeometry(0.33, 0.33, 0.22, 20).rotateZ(Math.PI / 2).translate(sx * 0.8, 0.33, sz * 1.42), { p, r: [0, ry, 0] }), "rubber.black");
  }
}
function platform(k, c, w, d, h) {
  k.geo(rbox(w, h, d, 0.03), colorMat(2764083, "gloss"), { p: [c[0], h / 2, c[2]] });
  k.geo(new BoxGeometry(w - 0.06, 0.012, d - 0.06), colorMat(14277856, "gloss"), { p: [c[0], h + 6e-3, c[2]] });
  k.geo(new BoxGeometry(w + 0.01, 0.02, d + 0.01), colorMat(LED, "glow"), { p: [c[0], 0.03, c[2]] });
}
function trackRail(k, x0, x1, z, H, aim, heads) {
  k.bgGeo(new BoxGeometry(x1 - x0, 0.05, 0.06), "plastic.dark", { p: [(x0 + x1) / 2, H - 0.06, z] });
  const lenses = [];
  for (let i = 0; i < heads; i++) {
    const x = x0 + (i + 0.5) / heads * (x1 - x0);
    const pivot = new Vector3(x, H - 0.2, z);
    const dir = new Vector3(...aim(x, i)).sub(pivot).normalize();
    const back = pivot.clone().addScaledVector(dir, -0.06);
    const front = pivot.clone().addScaledVector(dir, 0.16);
    const lens = pivot.clone().addScaledVector(dir, 0.165);
    k.bgGeo(rod([x, H - 0.08, z], [x, H - 0.2, z], 0.012, 0.012, 6), "plastic.dark");
    k.bgGeo(rod([back.x, back.y, back.z], [front.x, front.y, front.z], 0.06, 0.072, 12), "plastic.dark");
    k.bgGeo(rod([front.x, front.y, front.z], [lens.x, lens.y, lens.z], 0.058, 0.058, 12), colorMat(16774886, "glow"));
    lenses.push([lens.x, lens.y, lens.z]);
  }
  return lenses;
}
function lightCones(k, beams, color, a) {
  const pos = [];
  const col = [];
  const idx = [];
  const seg = 18;
  const rings = 4;
  for (const [from, to, rEnd] of beams) {
    const A = new Vector3(...from);
    const B = new Vector3(...to);
    const axis = B.clone().sub(A);
    const len = axis.length();
    axis.normalize();
    const ux = new Vector3(0, 1, 0).cross(axis);
    if (ux.lengthSq() < 1e-6) ux.set(1, 0, 0);
    ux.normalize();
    const uz = axis.clone().cross(ux).normalize();
    const base = pos.length / 3;
    for (let r = 0; r <= rings; r++) {
      const t = r / rings;
      const rad = 0.06 + (rEnd - 0.06) * t;
      const f = a * (1 - t) ** 1.4;
      const c = A.clone().addScaledVector(axis, len * t);
      for (let s = 0; s < seg; s++) {
        const ang = s / seg * Math.PI * 2;
        const v = c.clone().addScaledVector(ux, Math.cos(ang) * rad).addScaledVector(uz, Math.sin(ang) * rad);
        pos.push(v.x, v.y, v.z);
        col.push(toLinear(color[0] * f), toLinear(color[1] * f), toLinear(color[2] * f));
      }
    }
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < seg; s++) {
        const p0 = base + r * seg + s;
        const p1 = base + r * seg + (s + 1) % seg;
        idx.push(p0, p1, p1 + seg, p0, p1 + seg, p0 + seg);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const m = new MeshBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false, toneMapped: false, side: DoubleSide });
  k.mesh("showroom-beams", g, m).receiveShadow = false;
}
function poleBanner(k, p, ry, color) {
  const at = { p, r: [0, ry, 0] };
  const L = (g, lp) => xf(xf(g, { p: lp }), at);
  k.geo(L(new CylinderGeometry(0.22, 0.24, 0.03, 24), [0, 0.015, 0]), "metal.chrome");
  k.geo(L(new CylinderGeometry(0.018, 0.018, 2.3, 8), [0, 1.15, 0]), "metal.chrome");
  k.geo(L(new CylinderGeometry(0.014, 0.014, 0.66, 6).rotateZ(Math.PI / 2), [0.31, 2.25, 0]), "metal.chrome");
  k.geo(L(new BoxGeometry(0.62, 1.5, 0.01), [0.31, 1.48, 0]), colorMat(color, "cloth"));
  k.geo(L(new BoxGeometry(0.5, 0.06, 0.012), [0.31, 1.95, 0]), colorMat(16777215, "glow"));
  k.geo(L(new BoxGeometry(0.36, 0.035, 0.012), [0.25, 1.82, 0]), colorMat(16777215, "glow"));
  k.geo(L(new BoxGeometry(0.62, 0.12, 0.012), [0.31, 0.8, 0]), colorMat(LED, "glow"));
}
function plaque(k, p, ry) {
  const at = { p, r: [0, ry, 0] };
  k.geo(xf(new CylinderGeometry(0.14, 0.15, 0.02, 20).translate(0, 0.01, 0), at), "metal.dark");
  k.geo(xf(new CylinderGeometry(0.025, 0.025, 0.95, 8).translate(0, 0.48, 0), at), "metal.brushed");
  const plate = (g, z) => xf(xf(g.translate(0, 0, z), { p: [0, 1, 0.02], r: [-0.6, 0, 0] }), at);
  k.geo(plate(rbox(0.42, 0.3, 0.025, 8e-3), 0), "metal.dark");
  k.geo(plate(new BoxGeometry(0.38, 0.26, 4e-3), 0.014), colorMat(15660024, "glow"));
  k.geo(plate(new BoxGeometry(0.22, 0.03, 4e-3).translate(-0.06, 0.08, 0), 0.017), "metal.dark");
}
const showroom = {
  showroom: {
    desc: "Car showroom: glossy tiled floor, hero sports car on a spinning LED turntable plinth under a halo light ring, spec stand, two side display bays with roped-off cars, promo wall screen and brand fascia, glass curtain wall, sales desk and a lounge corner",
    tags: ["showroom", "car", "dealership", "configurator", "vehicle", "auto", "display", "turntable", "plinth", "product", "retail", "indoor"],
    theme: "brightRetail",
    size: [16, 12],
    params: {
      spin: "turntable speed in rad/s (default 0.15; 0 = still); the deck and hero car turn when set.update(t) runs",
      car: "hero car variant: 'sports' (default), 'sedan', 'suv', 'van' or 'race'",
      color: "hero car body colour (hex or token, default deep red 0xb3121c)",
      openable: "hero car keeps its door / hood / trunk pivots for setAssetState (default true); false merges it fully for the fewest draw calls (wheels are always merged)"
    },
    spots: {
      player: "standing in front of the hero turntable, beside the spec stand",
      work: "hero turntable deck centre (top surface)",
      turntable: "hero turntable centre on the floor",
      spec: "spec stand screen centre (configurator controls)",
      customer: "visitor admiring the hero car, front-left of the plinth",
      queue: "customers waiting at the sales desk",
      ui: "big panel position left of the hero car, eye height",
      cars: "display car positions (list: hero, left bay, right bay; on their deck / platform tops)",
      desk: "sales desk top",
      salesperson: "behind the sales desk (feet)",
      door: "entrance doors on the front wall",
      lounge: "lounge sofa seat"
    },
    build(k) {
      const { w, d } = k;
      const H = 5;
      const back = -d / 2;
      const spin = Number(k.param("spin", 0.15));
      const carVariant = String(k.param("car", "sports"));
      const carColor = k.param("color", 11735580);
      const mr = k.mr;
      const shadows = new Decals();
      const glows = new Decals();
      const tR = mr ? 2.7 : 3;
      const tH = mr ? 0.1 : 0.2;
      const tc = mr ? [0, 0, -0.6] : [0, 0, -1.2];
      const deck = turntable(k, tc, tR, tH);
      const hero = k.asset("car", { p: [0, 0.03, 0] }, { variant: carVariant, color: carColor, params: { wheels: "sport" } });
      if (hero) {
        hero.position.set(0, 0.03, 0);
        deck.add(hero);
        bake(hero, k.param("openable", true) === false ? NO_PIVOTS : HERO_PIVOTS);
      }
      const heroShadow = new Mesh(new Decals().disc([0, 0.034, 0], 1.25, 2.55, 0, shadowFalloff(0.7)).build(), shadowMat());
      heroShadow.name = "heroShadow";
      deck.add(heroShadow);
      deck.rotation.y = -0.65;
      if (spin) k.animate((t) => deck.rotation.y = -0.65 + t * spin);
      k.spot("work", [tc[0], tH, tc[2]]);
      k.spot("turntable", tc);
      shadows.disc([tc[0], 0.016, tc[2]], tR + 0.55, tR + 0.55, 0, (t) => [0, 0, 0, t < 0.82 ? 0.5 : 0.5 * (1 - (t - 0.82) / 0.18) ** 2], 8, 72);
      glows.ring([tc[0], 0.018, tc[2]], tR + 0.1, tR + 0.4, (t) => {
        const f = 0.16 * (1 - t) ** 2.5;
        return [0.56 * f, 0.86 * f, f, 1];
      });
      const pz = tc[2] + tR + (mr ? 1.4 : 2.2);
      k.spot("player", [0, 0, pz], Math.PI);
      const sp = [1.65, 0, pz - 0.95];
      k.spot("spec", specStand(k, sp, k.yawTo(sp, [0, 0, pz + 0.6])));
      shadows.disc([sp[0], 0.016, sp[2]], 0.38, 0.32, 0, shadowFalloff(0.35));
      const cust = [tc[0] - tR - 0.5, 0, tc[2] + tR * 0.55];
      k.spot("customer", cust, k.yawTo(cust, tc));
      if (mr) {
        k.mesh("showroom-shadows", shadows.build(), shadowMat());
        k.spot("ui", [-tR + 0.2, 1.5, tc[2] + tR * 0.5]);
        k.spotList("cars", [[tc[0], tH, tc[2]]]);
        k.spot("desk", [sp[0], 1.1, sp[2]]);
        k.spot("salesperson", [-1, 0, pz - 0.4], Math.PI);
        k.spotList("queue", k.line([tR + 0.6, 0, tc[2] + 1.2], [0, 0, 0.7], 3));
        k.spot("door", [tR + 1.2, 0, pz]);
        k.spot("lounge", [-tR - 0.8, 0.45, pz - 1]);
        k.hemi(15922943, 6317680, 1);
        k.sun(16777215, 1.7, [0.4, 1, 0.5], { span: 4 });
        return;
      }
      k.spot("ui", [tc[0] - tR - 0.9, 1.8, tc[2] + 0.9]);
      const polished = new MeshStandardMaterial({ color: 16777215, roughness: 0.12, metalness: 0.05, vertexColors: true, envMapIntensity: 1.4 });
      polished.name = "showroom_polished_floor";
      k.shell({
        h: H,
        wall: 15000286,
        floor: polished,
        floorGeo: tileFloor(w, d, { tile: 1.2, colors: [11843774, 11383223, 12172738], grout: 9080726, gap: 4e-3, seed: k.seed }),
        ceiling: colorMat(7238782, "lit"),
        skirting: "metal.brushed"
      });
      for (const x of [-5.4, -2, 2, 5.4]) {
        k.bgGeo(new BoxGeometry(0.09, 0.02, d - 1.4), colorMat(16054271, "glow"), { p: [x, H - 0.012, 0] });
      }
      for (const z of [d / 2 - 1, back + 1]) k.bgGeo(new BoxGeometry(w - 1.4, 0.02, 0.09), colorMat(16054271, "glow"), { p: [0, H - 0.012, z] });
      k.bgGeo(new BoxGeometry(3.3, 0.015, d - 1.6), colorMat(8752020, "lit"), { p: [-3.7, H - 8e-3, 0] });
      k.bgGeo(new BoxGeometry(3.3, 0.015, d - 1.6), colorMat(8752020, "lit"), { p: [3.7, H - 8e-3, 0] });
      k.bgGeo(new BoxGeometry(w * 0.56, H - 0.6, 0.06), colorMat(2040360, "satin"), { p: [0, (H - 0.6) / 2, back + 0.03] });
      k.bgGeo(new BoxGeometry(w * 0.56, 0.03, 0.08), colorMat(LED, "glow"), { p: [0, H - 0.6, back + 0.05] });
      const sy = 1.75;
      const sz = back + 0.08;
      k.geo(rbox(3.3, 1.9, 0.06, 0.02), "plastic.dark", { p: [0, sy, sz] });
      k.geo(new BoxGeometry(3.16, 1.76, 0.01), colorMat(1454159, "screen"), { p: [0, sy, sz + 0.032] });
      k.geo(rbox(1.5, 0.22, 0.01, 0.1), colorMat(14038076, "glow"), { p: [0.55, sy - 0.32, sz + 0.04] });
      k.geo(rbox(0.75, 0.2, 0.01, 0.09), colorMat(14038076, "glow"), { p: [0.6, sy - 0.14, sz + 0.04] });
      k.geo(new CylinderGeometry(0.11, 0.11, 0.012, 16).rotateX(Math.PI / 2), "plastic.dark", { p: [0.05, sy - 0.44, sz + 0.046] });
      k.geo(new CylinderGeometry(0.11, 0.11, 0.012, 16).rotateX(Math.PI / 2), "plastic.dark", { p: [1.05, sy - 0.44, sz + 0.046] });
      k.geo(new BoxGeometry(2.6, 0.01, 0.01), colorMat(LED, "glow"), { p: [0, sy - 0.56, sz + 0.04] });
      k.geo(new BoxGeometry(1, 0.12, 0.01), colorMat(16777215, "glow"), { p: [-0.85, sy + 0.5, sz + 0.04] });
      k.geo(new BoxGeometry(0.7, 0.05, 0.01), colorMat(LED, "glow"), { p: [-1, sy + 0.32, sz + 0.04] });
      k.geo(new BoxGeometry(0.7, 0.05, 0.01), colorMat(LED, "glow"), { p: [-1, sy + 0.22, sz + 0.04] });
      const ey = 3.45;
      const ez = back + 0.1;
      k.geo(new TorusGeometry(0.36, 0.035, 8, 48), colorMat(LED, "glow"), { p: [0, ey, ez] });
      k.geo(new CylinderGeometry(0.33, 0.33, 0.03, 40).rotateX(Math.PI / 2), "plastic.dark", { p: [0, ey, ez - 0.01] });
      k.geo(rbox(0.07, 0.5, 0.04, 0.01), "metal.chrome", { p: [-0.1, ey + 0.02, ez + 0.02], r: [0, 0, 0.38] });
      k.geo(rbox(0.07, 0.5, 0.04, 0.01), "metal.chrome", { p: [0.1, ey + 0.02, ez + 0.02], r: [0, 0, -0.38] });
      for (const sx of [-1, 1]) {
        k.geo(new BoxGeometry(1.5, 0.16, 0.02), colorMat(16777215, "glow"), { p: [sx * 1.3, ey + 0.04, ez] });
        k.geo(new BoxGeometry(1.1, 0.04, 0.02), colorMat(LED, "glow"), { p: [sx * 1.1, ey - 0.13, ez] });
      }
      glows.quad([-1.6, 0.017, back + 0.1], [3.2, 0], [0, 1.5], (s, t) => {
        const f = 0.16 * (1 - t) ** 2 * Math.sin(Math.PI * s) ** 0.6;
        return [0.35 * f, 0.55 * f, f, 1];
      });
      const lx = -w / 2 + 0.02;
      k.bgGeo(new BoxGeometry(0.02, H - 0.5, d - 0.6), colorMat(14478583, "glow"), { p: [lx, 0.25 + (H - 0.5) / 2, 0] });
      for (let i = 0; i <= 6; i++) k.bgGeo(new BoxGeometry(0.08, H - 0.4, 0.07), "metal.dark", { p: [lx + 0.04, (H - 0.4) / 2 + 0.2, -d / 2 + 0.3 + i * ((d - 0.6) / 6)] });
      for (const y of [0.25, 2.6, H - 0.25]) k.bgGeo(new BoxGeometry(0.08, 0.08, d - 0.5), "metal.dark", { p: [lx + 0.04, y, 0] });
      for (let i = 0; i < 9; i++) {
        const z = -d / 2 + 0.8 + i * ((d - 1.6) / 8);
        const hh = 0.6 + i * 37 % 7 * 0.12;
        k.bgGeo(new BoxGeometry(0.01, hh, 1.1), colorMat(12110811, "glow"), { p: [lx + 0.012, 0.3 + hh / 2, z] });
      }
      glows.quad([lx + 0.1, 0.017, -d / 2 + 0.4], [2.4, 0], [0, d - 0.8], (s, t) => {
        const f = 0.12 * (1 - s) ** 2.2 * Math.min(1, Math.sin(Math.PI * t) * 3);
        return [0.86 * f, 0.92 * f, f, 1];
      }, 6, 4);
      const rx = w / 2 - 0.03;
      k.bgGeo(new BoxGeometry(0.04, 0.03, d - 1), colorMat(LED, "glow"), { p: [rx - 0.02, 3.3, 0] });
      const tones = [11735580, 2110298, 3046763];
      for (let i = 0; i < 3; i++) {
        const z = back + 1.6 + i * 2.1;
        k.bgGeo(new BoxGeometry(0.08, 1.15, 1.75), "metal.dark", { p: [rx - 0.04, 2.1, z] });
        k.bgGeo(new BoxGeometry(0.02, 1, 1.6), colorMat(16054008, "glow"), { p: [rx - 0.085, 2.1, z] });
        k.bgGeo(rbox(0.02, 0.28, 1.15, 0.12), colorMat(tones[i], "glow"), { p: [rx - 0.095, 1.95, z] });
        k.bgGeo(new BoxGeometry(0.02, 0.05, 0.9), colorMat(3159100, "flat"), { p: [rx - 0.095, 2.42, z] });
        glows.quad([rx - 0.05, 0.017, z - 0.8], [-1.6, 0], [0, 1.6], (s2, t2) => {
          const f = 0.14 * (1 - s2) ** 2 * Math.sin(Math.PI * t2);
          return [f, f, f, 1];
        });
      }
      k.bgGeo(new TorusGeometry(tR * 0.95, 0.05, 8, 96), colorMat(16777215, "glow"), { p: [tc[0], H - 1.1, tc[2]], r: [Math.PI / 2, 0, 0] });
      k.bgGeo(new TorusGeometry(tR * 0.95, 0.07, 8, 96), "metal.dark", { p: [tc[0], H - 1.05, tc[2]], r: [Math.PI / 2, 0, 0] });
      for (let i = 0; i < 4; i++) {
        const a = i / 4 * Math.PI * 2 + Math.PI / 4;
        const x = tc[0] + Math.cos(a) * tR * 0.95;
        const z = tc[2] + Math.sin(a) * tR * 0.95;
        k.bgGeo(rod([x, H - 1.05, z], [x, H, z], 6e-3, 6e-3, 4), "metal.dark");
      }
      const bays = [
        { x: -w / 2 + 3.2, variant: "cover", color: 10133672, ry: 0.5 },
        { x: w / 2 - 3.2, variant: "suv", color: 2110298, ry: -0.55 }
      ];
      const bz = back + 2.9;
      const cars = [[tc[0], tH, tc[2]]];
      const beams = [];
      for (const b of bays) {
        platform(k, [b.x, 0, bz], 3.4, 5.4, 0.12);
        if (b.variant === "cover") coveredCar(k, [b.x, 0.13, bz], b.ry, b.color);
        else {
          const car = k.asset("car", { p: [b.x, 0.13, bz], ry: b.ry }, { variant: b.variant, color: b.color, params: { wheels: "alloy" } });
          if (car) bake(car, NO_PIVOTS);
        }
        cars.push([b.x, 0.13, bz]);
        shadows.disc([b.x, 0.134, bz], 1.15, 2.5, b.ry, shadowFalloff(0.75));
        shadows.disc([b.x, 0.016, bz], 2.1, 3.1, 0, (t) => [0, 0, 0, t < 0.55 ? 0.35 : 0.35 * (1 - (t - 0.55) / 0.45) ** 2]);
        glows.disc([b.x, 0.135, bz], 1.75, 2.7, 0, (t) => {
          const f = 0.22 * (1 - t * t);
          return [f, 0.95 * f, 0.86 * f, 1];
        });
        glows.quad([b.x - 1.9, 0.017, bz + 2.71], [3.8, 0], [0, 0.5], (s2, t2) => {
          const f = 0.12 * (1 - t2) ** 2 * Math.min(1, Math.sin(Math.PI * s2) * 4);
          return [0.56 * f, 0.86 * f, f, 1];
        }, 8, 3);
        const lenses = trackRail(k, b.x - 1.6, b.x + 1.6, bz + 0.2, H, (x, i) => [b.x + (x - b.x) * 0.35, 0.6, bz + (i % 2 ? -1 : 1)], 4);
        for (const [i, l] of lenses.entries()) beams.push([l, [b.x + (l[0] - b.x) * 0.35, 0.14, bz + (i % 2 ? -1 : 1)], 0.75]);
        ropeLine(k, b.x - 1, b.x + 1, bz + 3.2, 3);
      }
      lightCones(k, beams, [1, 0.96, 0.88], 0.07);
      k.spotList("cars", cars);
      trackRail(k, -w / 2 + 1.5, w / 2 - 1.5, d / 2 - 2.2, H, (x) => [tc[0] + x * 0.25, 0.8, tc[2]], 8);
      poleBanner(k, [-3.6, 0, back + 1.2], 0.35, 11735580);
      poleBanner(k, [3, 0, back + 1.2], -0.35, 2110298);
      for (const b of bays) plaque(k, [b.x + Math.sign(b.x) * 1.95, 0, bz + 2.8], -Math.sign(b.x) * 0.5);
      const iz = pz - 1.58;
      k.geo(new CylinderGeometry(0.36, 0.36, 6e-3, 48), colorMat(1908516, "gloss"), { p: [0, 0.015, iz] });
      k.geo(new TorusGeometry(0.32, 0.012, 4, 64), colorMat(LED, "glow"), { p: [0, 0.018, iz], r: [Math.PI / 2, 0, 0] });
      k.geo(new BoxGeometry(0.05, 6e-3, 0.36), "metal.chrome", { p: [-0.068, 0.02, iz - 0.01], r: [0, 0.38, 0] });
      k.geo(new BoxGeometry(0.05, 6e-3, 0.36), "metal.chrome", { p: [0.068, 0.02, iz - 0.01], r: [0, -0.38, 0] });
      const z0 = tc[2] + tR + 0.35;
      for (const sx of [-1, 1]) {
        k.geo(new BoxGeometry(0.035, 6e-3, pz + 0.6 - z0), colorMat(LED, "glow"), { p: [sx * 1, 0.016, (z0 + pz + 0.6) / 2] });
        glows.quad([sx * 1 - 0.25, 0.017, z0], [0.5, 0], [0, pz + 0.6 - z0], (s2) => {
          const f = 0.07 * Math.sin(Math.PI * s2) ** 3;
          return [0.56 * f, 0.86 * f, f, 1];
        }, 6, 1);
      }
      glows.ring([0, 0.017, iz], 0.34, 0.6, (t) => {
        const f = 0.08 * (1 - t) ** 2;
        return [0.56 * f, 0.86 * f, f, 1];
      }, 3, 48);
      const dx = w / 2 - 2.4;
      const dz = d / 2 - 2.6;
      k.asset("shopCounter", { p: [dx, 0, dz], ry: -Math.PI / 2 }, { variant: "short" });
      k.solid([0.7, 0.95, 1.3], [dx, 0.475, dz]);
      k.spot("desk", [dx, 0.95, dz]);
      k.geo(new CylinderGeometry(0.1, 0.1, 0.012, 16), "metal.dark", { p: [dx + 0.12, 0.956, dz + 0.25] });
      k.geo(new BoxGeometry(0.03, 0.3, 0.03), "metal.dark", { p: [dx + 0.14, 1.1, dz + 0.25] });
      k.geo(rbox(0.03, 0.34, 0.56, 0.01), "plastic.dark", { p: [dx + 0.11, 1.28, dz + 0.25], r: [0, 0.35, 0] });
      k.geo(new BoxGeometry(4e-3, 0.3, 0.52), colorMat(2781102, "screen"), { p: [dx + 0.092, 1.28, dz + 0.244], r: [0, 0.35, 0] });
      k.asset("chair", { p: [dx + 0.9, 0, dz], ry: -Math.PI / 2 }, { variant: "office" });
      k.spot("salesperson", [dx + 0.75, 0, dz + 0.4], -Math.PI / 2);
      k.spotList("queue", k.line([dx - 0.85, 0, dz], [-0.75, 0, -0.35], 3));
      shadows.disc([dx, 0.016, dz], 0.6, 1, 0, shadowFalloff(0.35));
      const doorX = w / 2 - 5;
      k.bgGeo(new BoxGeometry(2.2, 2.6, 0.03), colorMat(13821682, "glow"), { p: [doorX, 1.3, d / 2 - 0.02] });
      for (const ox of [-1.12, 0, 1.12]) k.bgGeo(new BoxGeometry(0.07, 2.65, 0.07), "metal.dark", { p: [doorX + ox, 1.32, d / 2 - 0.05] });
      k.bgGeo(new BoxGeometry(2.3, 0.08, 0.08), "metal.dark", { p: [doorX, 2.64, d / 2 - 0.05] });
      k.spot("door", [doorX, 0, d / 2 - 0.6]);
      const lz = d / 2 - 2.6;
      const rugX = -w / 2 + 2.2;
      k.geo(rbox(1.8, 0.012, 2.6, 5e-3), colorMat(3817030, "cloth"), { p: [rugX, 0.018, lz] });
      k.geo(new BoxGeometry(1.5, 4e-3, 2.3), colorMat(6990276, "cloth"), { p: [rugX, 0.025, lz] });
      k.geo(new BoxGeometry(1.42, 5e-3, 2.22), colorMat(4869976, "cloth"), { p: [rugX, 0.026, lz] });
      k.asset("sofa", { p: [-w / 2 + 1.1, 0, lz], ry: Math.PI / 2 }, { variant: "three" });
      k.spot("lounge", [-w / 2 + 1.1, 0.46, lz]);
      k.asset("sideTable", { p: [-w / 2 + 2.4, 0, lz], ry: Math.PI / 2 }, { variant: "glass" });
      k.instances(
        "housePlant",
        [{ p: [-w / 2 + 0.6, 0, back + 0.6] }, { p: [w / 2 - 0.6, 0, back + 0.6] }, { p: [w / 2 - 0.6, 0, d / 2 - 0.6] }, { p: [-w / 2 + 0.6, 0, d / 2 - 0.6] }],
        { variant: "snake" }
      );
      if (k.density > 0.5) {
        for (const x of [-w / 2 + 3.4, w / 2 - 3.4]) {
          k.geo(rbox(0.45, H, 0.45, 0.02), "paint.white", { p: [x, H / 2, d / 2 - 4.4] });
          k.geo(new BoxGeometry(0.47, 0.02, 0.47), colorMat(LED, "glow"), { p: [x, 0.12, d / 2 - 4.4] });
          shadows.disc([x, 0.016, d / 2 - 4.4], 0.5, 0.5, 0, shadowFalloff(0.3));
        }
        k.solid([0.45, H, 0.45], [-w / 2 + 3.4, H / 2, d / 2 - 4.4]);
        k.solid([0.45, H, 0.45], [w / 2 - 3.4, H / 2, d / 2 - 4.4]);
      }
      k.mesh("showroom-shadows", shadows.build(), shadowMat()).receiveShadow = false;
      k.mesh("showroom-floor-glow", glows.build(true), glowMat()).receiveShadow = false;
      k.env({ sky: 16054267, horizon: 15133680, ground: 9080726, background: 5264734, fog: null, ibl: 0.85 });
      k.hemi(16185599, 8159368, 0.75);
      k.sun(16774376, 1.4, [-0.7, 1, 0.35], { span: 9 });
      k.lamp([tc[0], H - 1.3, tc[2]], 16777215, 18, 9, 1.6);
      for (const b of bays) k.lamp([b.x, H - 1, bz], 16773340, 11, 6.5, 1.5);
    }
  }
};
export {
  showroom
};
