/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, MeshStandardMaterial, NearestFilter, PlaneGeometry, RingGeometry, SRGBColorSpace, Shape } from "@iwsdk/core";
import { B, gripRot } from "../builder.js";
import { crease, lathe, noise3, rbox, rod } from "../core.js";
import { blob, cbox, cyl, deform, disc, ellipsoid, extrude, grain, faceted, mirror, rboxN, roundShape, sphere, surface, sweep, torus } from "../geo.js";
import { doubleSided, M, shaderSafeName, tint, tokenColor } from "../look.js";
import { button, knob, labelPlate, screenFace } from "../parts/controls.js";
import { flame } from "../parts/fx.js";
import { handle } from "../parts/handle.js";
import { wheel } from "../parts/mech.js";
import { foliage } from "../parts/nature.js";
import { liquid, setLiquidLevel, vessel } from "../parts/vessel.js";
const PI = Math.PI;
const TAU = Math.PI * 2;
function bx(b, w, h, d, look, p, r = 5e-3, rot) {
  b.add(rbox(w, h, d, r), look, { p, r: rot });
}
function wbx(b, w, h, d, look, p, axis = "x", r = 5e-3, seed = 3, tone = 1) {
  const len = axis === "x" ? w : axis === "y" ? h : d;
  const n = Math.max(1, Math.min(12, Math.round(len / 0.15)));
  const g = rboxN(w, h, d, r, axis === "x" ? n : 1, axis === "y" ? n : 1, axis === "z" ? n : 1);
  grain(g, { axis, strength: 0.12, seed, scale: 26, ends: [-len / 2, len / 2] });
  tint(g, (x, y, z) => {
    const along = axis === "x" ? x : axis === "y" ? y : z;
    return tone * (Math.abs(along) > len / 2 - Math.min(4e-3, r * 0.8) ? 0.66 : 1);
  });
  b.add(g, look, { p });
}
function faceZ(g) {
  g.rotateX(PI / 2);
  return g;
}
function axleWheel(b, at, o) {
  const w = b.part(o.name, { p: at });
  const { r } = o;
  const hw = o.width / 2;
  const rx = (g) => g.rotateZ(-PI / 2);
  w.add(rx(lathe([[r * 0.62, -hw * 0.9], [r * 0.9, -hw], [r * 0.98, -hw * 0.82], [r, -hw * 0.4], [r, hw * 0.4], [r * 0.98, hw * 0.82], [r * 0.9, hw], [r * 0.62, hw * 0.9], [r * 0.62, -hw * 0.9]], 24, 35)), o.tyre);
  w.add(rx(lathe([[0, -hw * 0.55], [r * 0.6, -hw * 0.55], [r * 0.64, -hw * 0.3], [r * 0.64, hw * 0.3], [r * 0.6, hw * 0.55], [0, hw * 0.55]], 20, 40)), o.hub);
  if (o.spokes) {
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * TAU;
      w.add(rbox(o.width * 0.18, r * 0.36, r * 0.12, r * 0.04), o.spokes, { p: [hw * 0.56, Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36], r: [a, 0, 0] });
    }
    w.add(cyl(r * 0.16, o.width * 0.12, 12).rotateZ(-PI / 2), o.hub, { p: [hw * 0.5, 0, 0] });
  }
  w.mark("axle", [0, 0, 0]);
  return w;
}
function vis(obj, name, v) {
  obj.traverse((o) => {
    if (o.name === name) o.visible = v;
  });
}
function swapLook(obj, name, on) {
  obj.traverse((o) => {
    const m = o;
    if (!m.isMesh || o.name !== name || !m.userData.looks) return;
    const [a, b] = m.userData.looks;
    m.material = M(a === void 0 ? "paint.white" : on ? a : b);
  });
}
function shadeHex(look, f) {
  if (typeof look === "object") return look.color.clone().multiplyScalar(f).getHex();
  if (typeof look === "number") return tokenColor("fabric.light").clone().setHex(look).multiplyScalar(f).getHex();
  try {
    return tokenColor(look).clone().multiplyScalar(f).getHex();
  } catch {
    return 8421504;
  }
}
function sqPt(a, hx, hz, n = 5) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const p = 2 / n;
  return [hx * Math.sign(c) * Math.pow(Math.abs(c), p), hz * Math.sign(s) * Math.pow(Math.abs(s), p)];
}
function sqLathe(w, d, prof, n = 5, seg = 48) {
  const g = surface(
    seg,
    prof.length - 1,
    (u, v) => {
      const j = Math.round(v * (prof.length - 1));
      const [s, y] = prof[j];
      const [x, z] = sqPt(u * TAU, Math.max(5e-4, w / 2 - s), Math.max(5e-4, d / 2 - s), n);
      return [x, y, z];
    },
    { closedU: true, flip: true }
  );
  return crease(g, 50);
}
function iconGeo(kind, s, t = 3e-3) {
  const out = [];
  const ex = (pts, r = 0.02) => out.push(extrude(roundShape(pts.map(([x, y]) => [x * s, y * s]), r * s, 2), t, { bevel: t * 0.3, bevelSegs: 1 }));
  if (kind === "recycling") {
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * TAU;
      const arrow = [
        [-0.3, -0.06],
        [0.1, -0.06],
        [0.1, -0.15],
        [0.32, 0],
        [0.1, 0.15],
        [0.1, 0.06],
        [-0.3, 0.06]
      ];
      ex(
        arrow.map(([x, y]) => {
          const px = x;
          const py = y - 0.24;
          return [px * Math.cos(a) - py * Math.sin(a), px * Math.sin(a) + py * Math.cos(a)];
        }),
        0.01
      );
    }
  } else if (kind === "paper") {
    ex([[-0.3, -0.42], [0.3, -0.42], [0.3, 0.24], [0.12, 0.42], [-0.3, 0.42]], 0.01);
  } else if (kind === "glass") {
    ex([[-0.18, -0.45], [0.18, -0.45], [0.18, 0.08], [0.06, 0.22], [0.06, 0.45], [-0.06, 0.45], [-0.06, 0.22], [-0.18, 0.08]], 0.02);
  } else if (kind === "compost") {
    const pts = [];
    for (let i = 0; i <= 8; i++) {
      const tt = i / 8;
      pts.push([Math.sin(tt * PI) * 0.28, -0.36 + tt * 0.78]);
    }
    for (let i = 7; i >= 1; i--) {
      const tt = i / 8;
      pts.push([-Math.sin(tt * PI) * 0.28, -0.36 + tt * 0.78]);
    }
    ex(pts.map(([x, y]) => [x * Math.cos(-0.5) - y * Math.sin(-0.5), x * Math.sin(-0.5) + y * Math.cos(-0.5)]), 5e-3);
    ex([[-0.24, -0.46], [-0.18, -0.48], [-0.1, -0.26], [-0.16, -0.24]], 5e-3);
  } else {
    ex([[-0.22, -0.42], [0.22, -0.42], [0.28, 0.18], [-0.28, 0.18]], 0.03);
    ex([[-0.34, 0.24], [0.34, 0.24], [0.34, 0.32], [-0.34, 0.32]], 0.01);
    ex([[-0.08, 0.34], [0.08, 0.34], [0.08, 0.42], [-0.08, 0.42]], 0.01);
  }
  return out;
}
function bendPlane(mesh, w, h, dz, segX = 24, segY = 1) {
  const g = new PlaneGeometry(w, h, segX, segY);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + dz(p.getX(i), p.getY(i)));
  g.computeVertexNormals();
  const col = mesh.geometry.getAttribute("color");
  if (col) g.setAttribute("color", new BufferAttribute(new Float32Array(p.count * 3).fill(1), 3));
  mesh.geometry.dispose();
  mesh.geometry = g;
  return mesh;
}
function strip(b, w, h, look, p, rot, t = 15e-4) {
  b.add(rbox(w, h, t, Math.min(t * 0.45, w / 2, h / 2)), look, { p, r: rot });
}
const TEX_MATS = /* @__PURE__ */ new Map();
function texMat(key, w, h, fn, glow = 0, rough = 0.35, nearest = false) {
  const k = `${key}|${glow}|${rough}|${nearest}`;
  let m = TEX_MATS.get(k);
  if (m) return m;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, bb] = fn((x + 0.5) / w, (y + 0.5) / h);
      const i = (y * w + x) * 4;
      data[i] = Math.round(255 * Math.min(1, Math.max(0, r)));
      data[i + 1] = Math.round(255 * Math.min(1, Math.max(0, g)));
      data[i + 2] = Math.round(255 * Math.min(1, Math.max(0, bb)));
      data[i + 3] = 255;
    }
  }
  const tex = new DataTexture(data, w, h);
  tex.colorSpace = SRGBColorSpace;
  if (nearest) tex.magFilter = NearestFilter;
  tex.needsUpdate = true;
  m = new MeshStandardMaterial({ color: 16777215, map: tex, roughness: rough, metalness: 0 });
  if (glow > 0) {
    m.emissive = new Color(16777215);
    m.emissiveMap = tex;
    m.emissiveIntensity = glow;
  }
  m.name = shaderSafeName(`texMat_${key}`);
  TEX_MATS.set(k, m);
  return m;
}
function gridGeo(nu, nv, fn) {
  const pos = [];
  const uv = [];
  const idx = [];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      pos.push(...fn(i / nu, j / nv));
      uv.push(i / nu, j / nv);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      idx.push(a, a + nu + 1, a + 1, a + 1, a + nu + 1, a + nu + 2);
    }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const mixc = (a, b2, t) => [a[0] + (b2[0] - a[0]) * t, a[1] + (b2[1] - a[1]) * t, a[2] + (b2[2] - a[2]) * t];
const inRect = (u, v, x0, y0, x1, y1) => u >= x0 && u <= x1 && v >= y0 && v <= y1;
function standbyMat() {
  return texMat("standby", 64, 36, (u, v) => {
    const base = mixc([0.07, 0.085, 0.11], [0.15, 0.17, 0.21], v);
    const d = u * 0.8 + v - 0.95;
    const streak = Math.exp(-(d * d) / 6e-3) * 0.16 + Math.exp(-((d - 0.22) * (d - 0.22)) / 2e-3) * 0.07;
    return [base[0] + streak, base[1] + streak, base[2] + streak * 1.15];
  }, 0, 0.12);
}
function uiMat(style) {
  const [w, h] = style === "phone" ? [36, 72] : [96, 54];
  return texMat(`ui-${style}`, w, h, (u, v) => {
    if (style === "cinema") {
      const sky = mixc([0.95, 0.62, 0.38], [0.32, 0.45, 0.8], v);
      const sun = Math.hypot((u - 0.68) * 1.8, v - 0.42) < 0.07 ? 0.35 : 0;
      const hill = v < 0.28 + 0.08 * Math.sin(u * 7) + 0.05 * Math.sin(u * 17 + 1);
      return hill ? mixc([0.1, 0.16, 0.14], [0.18, 0.26, 0.2], v / 0.4) : [sky[0] + sun, sky[1] + sun * 0.9, sky[2] + sun * 0.4];
    }
    const dark = style === "phone";
    let c = dark ? mixc([0.05, 0.07, 0.16], [0.22, 0.14, 0.38], v) : mixc([0.12, 0.32, 0.55], [0.35, 0.72, 0.85], v);
    const wave = Math.sin(u * 5 + v * 3) * 0.04;
    c = [c[0] + wave, c[1] + wave, c[2] + wave];
    if (style === "tv") {
      for (let i = 0; i < 5; i++) if (inRect(u, v, 0.06 + i * 0.18, 0.18, 0.2 + i * 0.18, 0.42)) c = mixc(c, i === 1 ? [0.95, 0.6, 0.3] : [0.85, 0.9, 0.95], i === 1 ? 0.75 : 0.35);
      if (inRect(u, v, 0.06, 0.62, 0.5, 0.7)) c = mixc(c, [1, 1, 1], 0.7);
      if (inRect(u, v, 0.06, 0.55, 0.36, 0.58)) c = mixc(c, [1, 1, 1], 0.4);
    } else if (style === "desktop") {
      if (inRect(u, v, 0.1, 0.25, 0.55, 0.8)) c = inRect(u, v, 0.1, 0.74, 0.55, 0.8) ? [0.85, 0.87, 0.9] : mixc(c, [0.96, 0.97, 0.98], 0.85);
      for (let k = 0; k < 5; k++) if (inRect(u, v, 0.13, 0.62 - k * 0.07, 0.48 - k % 2 * 0.12, 0.645 - k * 0.07)) c = [0.55, 0.58, 0.64];
      if (inRect(u, v, 0.48, 0.15, 0.85, 0.6)) c = inRect(u, v, 0.48, 0.54, 0.85, 0.6) ? [0.8, 0.82, 0.86] : mixc(c, [0.2, 0.22, 0.28], 0.85);
      if (inRect(u, v, 0.3, 0.02, 0.7, 0.08)) c = mixc(c, [0.9, 0.92, 0.95], 0.5);
      for (let k = 0; k < 5; k++) if (inRect(u, v, 0.33 + k * 0.075, 0.03, 0.37 + k * 0.075, 0.07)) c = [[0.95, 0.4, 0.3], [0.3, 0.7, 0.95], [0.4, 0.85, 0.45], [0.98, 0.78, 0.3], [0.7, 0.5, 0.9]][k];
    } else {
      if (inRect(u, v, 0.3, 0.78, 0.7, 0.86)) c = mixc(c, [1, 1, 1], 0.85);
      for (let r = 0; r < 4; r++)
        for (let k = 0; k < 4; k++)
          if (inRect(u, v, 0.1 + k * 0.215, 0.36 + r * 0.1, 0.25 + k * 0.215, 0.43 + r * 0.1)) c = mixc(c, [[0.95, 0.45, 0.35], [0.35, 0.75, 0.95], [0.45, 0.85, 0.5], [0.98, 0.8, 0.35]][(r + k) % 4], 0.8);
      if (inRect(u, v, 0.06, 0.04, 0.94, 0.14)) c = mixc(c, [0.8, 0.85, 0.95], 0.25);
    }
    return c;
  }, 0.85, 0.3);
}
const SCREEN_OFF = 1382430;
function screenOn(obj, on) {
  swapLook(obj, "display", on);
  vis(obj, "standby", !on);
}
function curvedPlane(w, h, sag, seg = 32) {
  const g = new PlaneGeometry(w, h, seg, 1);
  const R = w * w / (8 * sag) + sag / 2;
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const a = p.getX(i) / R;
    p.setX(i, Math.sin(a) * R);
    p.setZ(i, R - Math.cos(a) * R);
  }
  g.computeVertexNormals();
  return g;
}
const partA = {
  screen: {
    desc: 'Screen: 55" TV on a pedestal stand, 27" desk monitor, 55 / 65 / 75" wall-mounted TV (back on z = 0, bottom edge y = 0), 8 m curved cinema screen with black masking, 2 m tripod projector screen. The `display` mesh has UVs for a video / canvas texture; state on',
    category: "furniture",
    tags: ["tv", "television", "monitor", "screen", "display", "cinema", "projector", "home cinema", "movie night", "karaoke", "wall tv"],
    variants: ["tv", "monitor", "wall55", "wall65", "wall75", "cinema", "projector"],
    slots: { body: "plastic.dark", stand: "metal.dark", accent: "metal.chrome" },
    anchors: ["display"],
    params: { inches: "diagonal size in inches for tv / monitor / wall variants (default from the variant)" },
    states: {
      on: { desc: "screen lit (wallpaper / UI or film frame) or standby (dark blue-grey glass with a reflection; white matte for cinema / projector)", default: false, apply: (obj, v) => screenOn(obj, !!v) }
    },
    gallery: {
      tvOn: { state: { on: true } },
      monitor: { variant: "monitor", state: { on: true } },
      wall55: { variant: "wall55" },
      wall65: { variant: "wall65" },
      wall75: { variant: "wall75" },
      cinema: { variant: "cinema", state: { on: true } },
      projector: { variant: "projector" }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const body = c.m("body");
      const stand = c.m("stand");
      const acc = c.m("accent");
      const set = (m, onLook, offLook) => {
        m.userData.looks = [onLook, offLook];
      };
      if (v === "cinema") {
        const W2 = 8;
        const H2 = 3.35;
        const sag = 0.35;
        const y0 = 1;
        const scr2 = b.mesh("display", curvedPlane(W2, H2, sag), "paint.white", { p: [0, y0 + H2 / 2, 0.12] });
        set(scr2, uiMat("cinema"), M(15329764, "matte"));
        b.add(curvedPlane(W2 + 1.1, H2 + 0.95, sag, 24), doubleSided(M(6974322, "cloth")), { p: [0, y0 + H2 / 2, 0.1] });
        const R = W2 * W2 / (8 * sag) + sag / 2;
        const zOf = (x) => R - Math.cos(x / R) * R + 0.12;
        const mask = M(1447450, "cloth");
        const n = 16;
        for (let i = 0; i < n; i++) {
          const xa = -W2 / 2 + W2 * i / n;
          const xb = -W2 / 2 + W2 * (i + 1) / n;
          const xm = (xa + xb) / 2;
          const ang = -Math.asin(xm / R);
          for (const yy of [y0 - 0.12, y0 + H2 + 0.12]) bx(b, W2 / n + 0.02, 0.24, 0.03, mask, [Math.sin(xm / R) * R, yy, zOf(xm) - 5e-3], 8e-3, [0, ang, 0]);
        }
        for (const s of [-1, 1]) {
          const xx = s * W2 / 2;
          const px = Math.sin(xx / R) * R;
          bx(b, 0.3, H2 + 0.48, 0.03, mask, [px + s * 0.14, y0 + H2 / 2, zOf(xx) - 5e-3], 8e-3, [0, -Math.asin(xx / R), 0]);
          bx(b, 0.12, y0 + H2 + 0.3, 0.12, stand, [px * 0.96, (y0 + H2 + 0.3) / 2, zOf(xx * 0.96) - 0.1], 0.01);
          bx(b, 0.16, 0.05, 1, stand, [px * 0.96, 0.025, zOf(xx * 0.96) - 0.25], 0.01);
        }
        for (const yy of [y0 + 0.3, y0 + H2 - 0.3]) {
          for (let i = 0; i < 8; i++) {
            const xa = -W2 / 2 + W2 * i / 8;
            const xb = -W2 / 2 + W2 * (i + 1) / 8;
            b.add(rod([Math.sin(xa / R) * R, yy, zOf(xa) - 0.07], [Math.sin(xb / R) * R, yy, zOf(xb) - 0.07], 0.03, 0.03, 8), stand);
          }
        }
        b.mark("display", [0, y0 + H2 / 2, 0.121]);
        return;
      }
      if (v === "projector") {
        const W2 = 2;
        const H2 = 1.125;
        const top = 2.15;
        const pz = -0.15;
        for (let i = 0; i < 3; i++) {
          const a = i / 3 * TAU + PI / 2;
          const l = [Math.cos(a) * 0.55, 0.012, Math.sin(a) * 0.55 + pz];
          b.add(rod([0, 0.62, pz], l, 0.012, 0.01, 8), stand);
          b.add(sphere(0.022, 10, 8).scale(1, 0.55, 1), "rubber.black", { p: l });
        }
        b.add(rod([0, 0.5, pz], [0, top + 0.08, pz], 0.018, 0.016, 10), stand);
        b.add(cyl(0.03, 0.08, 12), acc, { p: [0, 0.58, pz] });
        const caseY = top - H2 - 0.1;
        b.add(rod([-W2 / 2 - 0.08, caseY, -0.08], [W2 / 2 + 0.08, caseY, -0.08], 0.045, 0.045, 16), "paint.dark");
        for (const s of [-1, 1]) b.add(cyl(0.05, 0.03, 16).translate(0, -0.015, 0).rotateZ(PI / 2), acc, { p: [s * (W2 / 2 + 0.09), caseY, -0.08] });
        bx(b, 0.08, 0.12, 0.08, stand, [0, caseY, pz + 0.01], 8e-3);
        const sy = caseY + 0.05 + H2 / 2;
        const scr2 = b.mesh("display", new PlaneGeometry(W2, H2), "paint.white", { p: [0, sy, -0.07] });
        set(scr2, uiMat("cinema"), M(15855852, "matte"));
        b.add(rbox(W2 + 0.08, H2 + 0.1, 4e-3, 15e-4), M(4868946, "matte"), { p: [0, sy, -0.0745] });
        bx(b, W2 + 0.06, 0.03, 0.02, "paint.dark", [0, sy + H2 / 2 + 0.06, -0.075], 6e-3);
        b.add(rod([0, sy + H2 / 2 + 0.06, -0.085], [0, top + 0.05, pz], 8e-3, 8e-3, 6), acc);
        b.mark("display", [0, sy, -0.069]);
        return;
      }
      const inches = Number(c.param("inches", v === "monitor" ? 27 : v === "wall65" ? 65 : v === "wall75" ? 75 : 55));
      const diag = inches * 0.0254;
      const W = diag * 16 / Math.hypot(16, 9);
      const H = diag * 9 / Math.hypot(16, 9);
      const bezel = v === "monitor" ? 9e-3 : 0.011;
      const depth = v === "monitor" ? 0.018 : 0.026;
      const shell = c.overridden("body") ? body : M(7369852, "satin");
      const cover = c.overridden("body") ? body : M(10133158, "satin");
      const coverD = v === "monitor" ? 0.03 : 0.022;
      let y;
      let z = 0;
      if (v === "monitor") {
        y = 0.12 + H / 2;
        b.add(lathe([[0, 0], [0.11, 0], [0.115, 6e-3], [0.1, 0.012], [0, 0.013]], 32, 40).scale(1, 1, 0.72), stand, { p: [0, 0, -0.03] });
        bx(b, 0.05, y - 5e-3, 0.022, stand, [0, y / 2 + 4e-3, -0.075], 8e-3);
        b.add(torus(0.013, 45e-4, 6, 14), "plastic.dark", { p: [0, 0.17, -0.063] });
      } else if (v === "tv") {
        y = 0.1 + H / 2;
        for (const sx of [-1, 1]) {
          const fx = sx * W * 0.36;
          const top = [fx, 0.1 + 0.03, -depth * 0.5];
          for (const sz of [-1, 1]) {
            const foot = [fx + sx * 0.035, 8e-3, sz * 0.12 - 0.01];
            b.add(rod(top, foot, 0.011, 9e-3, 10), stand);
            b.add(sphere(0.014, 10, 6).scale(1.3, 0.5, 1.3), "rubber.black", { p: foot });
          }
        }
      } else {
        y = H / 2 + bezel;
        z = 0.093 + depth;
        bx(b, 0.4, 0.3, 0.012, stand, [0, y, 6e-3], 4e-3);
        for (const s of [-1, 1]) bx(b, 0.03, 0.42, 0.03, stand, [s * 0.15, y, 0.026], 4e-3);
        for (const s of [-1, 1]) bx(b, 0.03, 0.03, 0.04, stand, [s * 0.15, y, 0.058], 6e-3);
      }
      const f = b.at({ p: [0, y, z] });
      const scr = screenFace(f, { w: W, h: H, bezel, look: shell, depth });
      set(scr, uiMat(v === "monitor" ? "desktop" : "tv"), standbyMat());
      const cw = (W + bezel * 2) * 0.92;
      const ch = (H + bezel * 2) * 0.92;
      f.add(rbox(cw, ch, coverD, Math.min(0.03, coverD * 0.45)), cover, { p: [0, 0, -depth - 2e-3 - coverD / 2] });
      f.add(rbox(cw - 4e-3, ch - 4e-3, 24e-4, 2e-3), M(2763825, "matte"), { p: [0, 0, -depth - 1e-3] });
      const bz = -depth - 2e-3 - coverD;
      const vesa = Math.min(0.2, cw * 0.3);
      f.add(rbox(vesa + 0.03, vesa + 0.03, 4e-3, 3e-3), "metal.dark", { p: [0, -ch * 0.04, bz - 15e-4] });
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) f.add(cyl(6e-3, 4e-3, 8).rotateX(PI / 2), "metal.chrome", { p: [sx * vesa / 2, -ch * 0.04 + sy * vesa / 2, bz - 4e-3] });
      const nv = Math.max(6, Math.round(cw / 0.06));
      for (const row of [0, 1]) for (let i = 0; i < nv; i++) f.add(cbox(0.035, 6e-3, 3e-3), M(2500652, "matte"), { p: [-cw * 0.36 + cw * 0.72 * i / (nv - 1), ch / 2 - 0.035 - row * 0.016, bz - 8e-4] });
      if (v === "monitor") f.add(rbox(0.07, 0.09, 0.02, 6e-3), stand, { p: [0, -0.02, bz - 9e-3] });
      labelPlate(f.at({ p: [cw * 0.28, -ch * 0.3, bz - 12e-4], r: [0, PI, 0] }), { w: 0.06, h: 0.03, text: "MODEL", bg: "#d8dade", fg: "#2a2c31", plate: false });
      bx(f, 0.05, 5e-3, 3e-3, acc, [0, -H / 2 - bezel * 0.5, 5e-4], 12e-4);
      const led = f.part("standby", { p: [W / 2 - 0.02, -H / 2 - bezel * 0.5, 12e-4] });
      led.add(sphere(22e-4, 8, 6), "glow.bad");
      b.mark("display", [0, y, z + 1e-3]);
    }
  },
  // ---------------------------------------------------------------- containers
  bin: {
    desc: "Waste bin 70 cm with a hinged flip lid (state lid) and a colour-coded icon + label: trash (dark grey), recycling (blue, chasing arrows), paper (yellow), glass (green), compost (brown); or a 30 cm wire office wastebasket. Anchors inside, lid",
    category: "furniture",
    tags: ["bin", "trash", "garbage", "rubbish", "recycling", "waste", "litter", "compost", "wastebasket", "beach cleanup", "sorting"],
    variants: ["trash", "recycling", "paper", "glass", "compost", "office"],
    slots: { body: "plastic.dark", lid: "plastic.grey", icon: "plastic.white", metal: "metal.dark" },
    anchors: ["inside", "lid"],
    heroScale: 1.1,
    budget: "medium",
    states: {
      lid: {
        desc: "lid open 0..1",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const l = obj.getObjectByName("lid");
          if (l) l.rotation.x = -1.9 * Number(v);
        }
      }
    },
    gallery: {
      trash: { variant: "trash", state: { lid: 0.3 } },
      recycling: { variant: "recycling", state: { lid: 0.6 } },
      paper: { variant: "paper" },
      glass: { variant: "glass" },
      compost: { variant: "compost" },
      office: { variant: "office" }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      if (v === "office") {
        const metal = c.m("metal");
        const H2 = 0.3;
        const r0 = 0.11;
        const r1 = 0.14;
        b.add(lathe([[0, 0], [r0, 0], [r0 + 2e-3, 0.012], [0, 0.012]], 32, 40), metal);
        for (let i = 0; i <= 6; i++) {
          const t = i / 6;
          const y = 0.012 + t * (H2 - 0.012);
          b.add(torus(r0 + (r1 - r0) * (y / H2), i === 6 ? 4e-3 : 22e-4, 6, 40).rotateX(PI / 2), metal, { p: [0, y, 0] });
        }
        for (let i = 0; i < 30; i++) {
          const a = i / 30 * TAU;
          b.add(rod([Math.cos(a) * r0, 6e-3, Math.sin(a) * r0], [Math.cos(a) * r1, H2, Math.sin(a) * r1], 18e-4, 18e-4, 6), metal);
        }
        b.add(blob(0.035, { seed: 4, amp: 0.3, detail: 1 }), "paper.white", { p: [0.02, 0.045, -0.01] });
        b.mark("inside", [0, 0.014, 0]);
        b.part("lid", { p: [0, H2, 0] }).mark("rim");
        return;
      }
      const COL = { trash: 6975094, recycling: 3108816, paper: 15777578, glass: 3119698, compost: 8016434 };
      const LBL = { trash: "TRASH", recycling: "RECYCLE", paper: "PAPER", glass: "GLASS", compost: "COMPOST" };
      const body = c.m("body", M(COL[v] ?? COL.trash, "plastic"));
      const lidLook = c.m("lid", v === "trash" ? "plastic.grey" : M(shadeHex(M(COL[v], "plastic"), 0.78), "plastic"));
      const W = 0.42;
      const D = 0.42;
      const H = 0.7;
      const tb = 0.035;
      const wall = 6e-3;
      b.add(
        sqLathe(W, D, [
          [W / 2, 0],
          [tb + 0.012, 0],
          [tb, 0.012],
          [0, H - 0.03],
          [-4e-3, H - 0.02],
          [-4e-3, H],
          [wall, H],
          [tb + wall, 0.03],
          [W / 2, 0.03]
        ]),
        body
      );
      const band = M(shadeHex(M(COL[v] ?? COL.trash, "plastic"), 0.82), "plastic");
      b.add(sqLathe(W + 0.012, D + 0.012, [[6e-3, H - 0.075], [0, H - 0.068], [0, H - 0.042], [6e-3, H - 0.035], [0.012, H - 0.04], [0.012, H - 0.07]], 5, 48), band);
      const rib = (x, z, ry) => {
        const y0 = 0.05;
        const y1 = H - 0.09;
        const inset = (y) => tb * (1 - y / H);
        const a = Math.atan2(tb, H);
        const ym = (y0 + y1) / 2;
        const f = b.at({ p: [x, ym, z], r: [0, ry, 0] });
        f.add(rbox(0.024, y1 - y0, 0.02, 75e-4), body, { p: [0, 0, -inset(ym) - 4e-3], r: [a, 0, 0] });
      };
      for (const k of [-1, 1]) {
        rib(W / 2, k * 0.12, PI / 2);
        rib(-W / 2, k * 0.12, -PI / 2);
      }
      for (const k of [-1, 0, 1]) rib(k * 0.11, -D / 2, PI);
      for (const s of [-1, 1]) bx(b, 0.03, 0.035, 0.16, body, [s * (W / 2 + 8e-3), H - 0.1, 0], 0.01);
      const lp = b.part("lid", { p: [0, H, -D / 2 - 0.01] });
      const lg = sqLathe(W + 0.024, D + 0.024, [
        [(W + 0.024) / 2, 6e-3],
        [0.03, 6e-3],
        [8e-3, -4e-3],
        [8e-3, -0.03],
        [0, -0.028],
        [0, 0],
        [8e-3, 0.018],
        [0.04, 0.03],
        [(W + 0.024) / 2, 0.034]
      ]);
      lp.add(lg, lidLook, { p: [0, 0, D / 2 + 0.01] });
      bx(lp, 0.16, 0.022, 0.03, lidLook, [0, -0.012, D + 0.028], 8e-3);
      lp.mark("handle", [0, 0, D + 0.04]);
      for (const s of [-1, 1]) lp.add(cyl(0.012, 0.06, 12).rotateZ(PI / 2), c.m("metal"), { p: [s * 0.12, 0, -4e-3] });
      const tilt = Math.atan2(tb, H);
      const zf = (y) => D / 2 - tb * (1 - y / H) + 1e-3;
      const icY = H * 0.62;
      const fr = b.at({ p: [0, icY, zf(icY)], r: [tilt, 0, 0] });
      fr.add(faceZ(cyl(0.1, 6e-3, 36)), c.m("icon"), { p: [0, 0, -2e-3] });
      for (const g of iconGeo(v, 0.16, 3e-3)) fr.add(g, body, { p: [0, 0, 35e-4] });
      const lbY = H * 0.29;
      const sIn = tb * (1 - lbY / H);
      const zs = (x) => {
        const hx = W / 2 - sIn;
        const hz = D / 2 - sIn;
        return hz * Math.pow(1 - Math.pow(Math.min(1, Math.abs(x) / hx), 5), 0.2);
      };
      const lbW = 0.26;
      const lm = labelPlate(b.at({ p: [0, lbY, zf(lbY)], r: [tilt, 0, 0] }), { w: lbW, h: 0.07, text: LBL[v] ?? "TRASH", bg: "#f4f1ea", fg: `#${(COL[v] ?? COL.trash).toString(16).padStart(6, "0")}`, plate: false });
      bendPlane(lm, lbW, 0.07, (x) => zs(x) - zs(0));
      b.add(cyl(9e-3, W - 0.03, 12).rotateZ(PI / 2), c.m("metal"), { p: [(W - 0.03) / 2, 0.05, -D / 2 + 0.03] });
      for (const s of [-1, 1]) axleWheel(b, [s * (W / 2 - 0.012), 0.05, -D / 2 + 0.03], { r: 0.05, width: 0.032, tyre: "rubber.black", hub: c.m("metal"), name: s < 0 ? "wheelL" : "wheelR" });
      b.mark("inside", [0, 0.034, 0]);
    }
  },
  crate: {
    desc: "Crate 50 x 32 x 33 cm: wooden slatted fruit crate with hand holes, or a stackable plastic crate with a vented grid; removable lid (state lid). Anchors inside, lid, top",
    category: "furniture",
    tags: ["crate", "box", "storage", "fruit crate", "wooden crate", "market", "warehouse", "factory", "container"],
    variants: ["wood", "plastic"],
    slots: { wood: "wood.raw", plastic: "plastic.secondary", trim: "wood.mid", metal: "metal.steel" },
    anchors: ["inside", "lid", "top"],
    states: {
      lid: {
        desc: "lid on (0) .. lifted off and set aside (1)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          var _a;
          const l = obj.getObjectByName("lid");
          if (!l) return;
          const t = Number(v);
          l.visible = t < 0.999;
          l.position.y = ((_a = l.userData).y0 ?? (_a.y0 = l.position.y)) + 0.12 * Math.sin(Math.min(1, t) * PI * 0.5);
          l.rotation.z = -0.35 * t;
        }
      }
    },
    gallery: { plastic: { variant: "plastic" }, open: { state: { lid: 1 } } },
    build(c) {
      const b = c.b;
      const W = 0.5;
      const D = 0.32;
      const H = 0.33;
      if (c.variant === "plastic") {
        const pl = c.m("plastic");
        const t = 0.012;
        bx(b, W, t, D, pl, [0, t / 2, 0], 4e-3);
        for (const [w, d, x, z, rot] of [
          [W, t, 0, D / 2 - t / 2, 0],
          [W, t, 0, -D / 2 + t / 2, 0],
          [D - 2 * t, t, W / 2 - t / 2, 0, PI / 2],
          [D - 2 * t, t, -W / 2 + t / 2, 0, PI / 2]
        ]) {
          const f = b.at({ p: [x, 0, z], r: [0, rot, 0] });
          void d;
          const end = rot !== 0;
          bx(f, w, 0.05, t, pl, [0, 0.025, 0], 4e-3);
          const topH = end ? 0.1 : 0.05;
          if (end) {
            const sx = 0.06;
            const y0 = H - topH;
            bx(f, w, 0.012, t, pl, [0, y0 + 6e-3, 0], 4e-3);
            bx(f, w, 0.06, t, pl, [0, H - 0.03, 0], 4e-3);
            for (const k of [-1, 1]) bx(f, w / 2 - sx, 0.03, t, pl, [k * (sx + (w / 2 - sx) / 2), y0 + 0.012 + 0.014, 0], 3e-3);
          } else bx(f, w, topH, t, pl, [0, H - topH / 2 + 5e-3, 0], 4e-3);
          const by0 = 0.045;
          const by1 = H - topH + 5e-3;
          const nb = Math.round(w / 0.045);
          for (let i = 0; i <= nb; i++) bx(f, 0.018, by1 - by0, t * 0.9, pl, [-w / 2 + 9e-3 + (w - 0.018) * i / nb, (by0 + by1) / 2, 0], 4e-3);
          bx(f, w - 0.02, 0.014, t * 0.9, pl, [0, (by0 + by1) / 2, 0], 4e-3);
        }
        b.add(sqLathe(W + 0.012, D + 0.012, [[6e-3, H - 0.02], [0, H - 0.012], [0, H], [0.012, H], [0.012, H - 0.02]], 8, 40), pl);
        const lid = b.part("lid", { p: [0, H, 0] });
        lid.add(rbox(W + 0.016, 6e-3, D + 0.016, 25e-4), M(shadeHex(pl, 0.8), "plastic"), { p: [0, 3e-3, 0] });
        lid.add(sqLathe(W + 0.03, D + 0.03, [[7e-3, -0.016], [0, -0.014], [0, 0.012], [7e-3, 0.012], [7e-3, -0.016]], 8, 40), pl);
        const LW = W + 0.016;
        const LD = D + 0.016;
        const sw = 0.018;
        const sLen = D - 0.04;
        for (const s of [-1, 1]) bx(lid, LW, 0.016, (LD - sLen) / 2, pl, [0, 8e-3, s * (LD / 2 - (LD - sLen) / 4)], 4e-3);
        const xs = [-LW / 2, ...[-2, -1, 0, 1, 2].flatMap((i) => [i * 0.08 - sw / 2, i * 0.08 + sw / 2]), LW / 2];
        for (let k = 0; k < xs.length; k += 2) bx(lid, xs[k + 1] - xs[k], 0.016, sLen + 4e-3, pl, [(xs[k] + xs[k + 1]) / 2, 8e-3, 0], 3e-3);
        lid.mark("top", [0, 0.016, 0]);
      } else {
        const wood = c.m("wood");
        const trim = c.m("trim");
        const ps = 0.035;
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) wbx(b, ps, H - 2e-3, ps, trim, [sx * (W / 2 - ps / 2), H / 2, sz * (D / 2 - ps / 2)], "y", 5e-3, 7 + sx + sz * 2);
        const sl = 0.075;
        for (const sz of [-1, 1]) {
          for (let i = 0; i < 3; i++) wbx(b, W, sl, 0.012, wood, [0, 0.01 + sl / 2 + i * ((H - 0.02 - sl) / 2), sz * (D / 2 + 6e-3)], "x", 4e-3, 11 + i * 3 + sz, 0.92 + 0.16 * c.rnd());
        }
        for (const sx of [-1, 1]) {
          for (let i = 0; i < 3; i++) wbx(b, 0.012, sl, D + 0.024, wood, [sx * (W / 2 + 6e-3), 0.01 + sl / 2 + i * ((H - 0.02 - sl) / 2), 0], "z", 4e-3, 21 + sx + i * 4, 0.92 + 0.16 * c.rnd());
        }
        bx(b, W - 0.012, 4e-3, D - 0.012, "wood.dark", [0, 6e-3, 0], 1e-3);
        for (let i = 0; i < 4; i++) wbx(b, W - 0.01, 0.01, D / 4 - 4e-3, wood, [0, 0.013, -D / 2 + D / 4 * (i + 0.5)], "x", 3e-3, 31 + i);
        for (const sz of [-1, 1]) for (let i = 0; i < 3; i++) for (const sx of [-1, 1]) b.add(faceZ(cyl(4e-3, 2e-3, 6)), c.m("metal"), { p: [sx * (W / 2 - ps / 2), 0.01 + sl / 2 + i * ((H - 0.02 - sl) / 2), sz * (D / 2 + 0.013)], r: [sz < 0 ? PI : 0, 0, 0] });
        strip(b, 0.16, 0.04, "wood.dark", [0, 0.01 + sl / 2 + (H - 0.02 - sl) / 2, D / 2 + 0.0128]);
        const lid = b.part("lid", { p: [0, H, 0] });
        for (let i = 0; i < 3; i++) wbx(lid, W + 0.024, 0.012, D / 3 - 6e-3, wood, [0, 6e-3, -D / 3 + D / 3 * i], "x", 4e-3, 41 + i, 0.92 + 0.16 * c.rnd());
        for (const sx of [-1, 1]) wbx(lid, 0.05, 0.012, D - 0.02, trim, [sx * (W / 2 - 0.05), 0.018, 0], "z", 4e-3, 47 + sx);
        lid.mark("top", [0, 0.024, 0]);
      }
      b.mark("inside", [0, 0.02, 0]);
    }
  },
  barrel: {
    desc: "Barrel: oak barrel 88 cm with bulged staves and three iron hoops, or a blue 200 L steel drum with rolling ribs; removable top head (state lid). Anchors inside, lid, top",
    category: "furniture",
    tags: ["barrel", "cask", "keg", "oil drum", "drum", "storage", "pirate", "tavern", "factory", "cellar"],
    variants: ["wood", "drum"],
    slots: { body: "wood.mid", hoop: "metal.iron", drum: "paint.secondary" },
    anchors: ["inside", "lid", "top"],
    states: {
      lid: {
        desc: "top head in place (0) .. lifted aside (1)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          var _a, _b;
          const l = obj.getObjectByName("lid");
          if (!l) return;
          const t = Number(v);
          const y0 = (_a = l.userData).y0 ?? (_a.y0 = l.position.y);
          const x0 = (_b = l.userData).x0 ?? (_b.x0 = l.position.x);
          const rr = l.userData.rr ?? 0.25;
          const side = l.userData.side ?? 0.29;
          const xt = side + rr - 0.02;
          const yt = 0;
          const k = t * t * (3 - 2 * t);
          l.position.x = x0 + (xt - x0) * k;
          l.position.y = y0 + (yt - y0) * k + Math.sin(t * PI) * 0.2;
          l.rotation.z = 0;
        }
      }
    },
    gallery: { drum: { variant: "drum" }, open: { state: { lid: 1 } } },
    build(c) {
      const b = c.b;
      if (c.variant === "drum") {
        const R2 = 0.29;
        const H2 = 0.88;
        const look = c.m("drum");
        b.add(lathe([[0, 0.012], [R2 - 8e-3, 0.012], [R2, 0], [R2 + 4e-3, 0.012], [R2, 0.024], [R2, H2 - 0.024], [R2 + 4e-3, H2 - 0.012], [R2, H2], [R2 - 0.01, H2 - 4e-3], [R2 - 0.012, H2 - 0.02], [0, H2 - 0.02]], 40, 40), look);
        for (const y of [H2 / 3, 2 * H2 / 3]) b.add(torus(R2, 8e-3, 8, 40).rotateX(PI / 2), look, { p: [0, y, 0] });
        for (const y of [8e-3, H2 - 6e-3]) b.add(torus(R2 - 2e-3, 0.01, 8, 48).rotateX(PI / 2), look, { p: [0, y, 0] });
        const lid2 = b.part("lid", { p: [0, H2 - 0.02, 0] });
        lid2.p.g.userData.rr = R2 - 0.014;
        lid2.p.g.userData.side = R2 + 0.01;
        lid2.add(cyl(R2 - 0.014, 8e-3, 40), M(shadeHex(look, 0.85), "satin"));
        for (const [x, r] of [[0.17, 0.034], [-0.17, 0.022]]) {
          lid2.add(cyl(r + 8e-3, 0.012, 16), M(3026998, "rubber"), { p: [x, 4e-3, 0.04] });
          lid2.add(cyl(r, 0.022, 6), "metal.steel", { p: [x, 6e-3, 0.04] });
          lid2.add(cyl(r * 0.45, 0.026, 12), "metal.dark", { p: [x, 6e-3, 0.04] });
        }
        lid2.mark("top", [0, 0.012, 0]);
        b.add(lathe([[R2 + 15e-4, H2 * 0.33], [R2 + 15e-4, H2 * 0.62]], 24, 40, -0.7, 1.4), doubleSided("paint.white"));
        const rl = R2 + 25e-4;
        const lm = labelPlate(b.at({ p: [0, H2 * 0.52, rl - 7e-4] }), { w: 0.2, h: 0.07, text: "OIL 200L", bg: "#f3efe6", fg: "#1e1f24", plate: false });
        bendPlane(lm, 0.2, 0.07, (x) => Math.sqrt(rl * rl - x * x) - rl);
        b.add(rbox(0.05, 0.05, 6e-3, 2e-3), "paint.accent", { p: [0, H2 * 0.41, R2 + 8e-4], r: [0, 0, PI / 4] });
        b.add(rbox(0.034, 0.034, 2e-3, 15e-4), "ink", { p: [0, H2 * 0.41, R2 + 42e-4], r: [0, 0, PI / 4] });
        b.mark("inside", [0, 0.02, 0]);
        return;
      }
      const R = 0.29;
      const H = 0.88;
      const wood = c.m("body");
      const hoop = c.m("hoop");
      const prof = (y) => R * (0.8 + 0.2 * Math.sin(y / H * PI));
      const pts = [];
      for (let i = 0; i <= 12; i++) pts.push([prof(i / 12 * H), i / 12 * H]);
      const wallT = 0.02;
      const rows = [[prof(0) - 0.012, 0]];
      for (let i = 0; i <= 12; i++) rows.push([prof(i / 12 * H), i / 12 * H]);
      for (let i = 12; i >= 0; i--) {
        const y = 0.03 + i / 12 * (H - 0.03);
        rows.push([prof(y) - wallT, y]);
      }
      const g = surface(
        48,
        rows.length - 1,
        (u, vv) => {
          const [r, y] = rows[Math.round(vv * (rows.length - 1))];
          const a = u * TAU;
          return [Math.cos(a) * r, y, Math.sin(a) * r];
        },
        { closedU: true, flip: true }
      );
      tint(g, (x, y, z) => {
        const a = (Math.atan2(z, x) / TAU + 1) % 1;
        const k = Math.floor(a * 16);
        const f = a * 16 % 1;
        const seam = f < 0.06 || f > 0.94 ? 0.62 : 1;
        return seam * (0.88 + 0.12 * (k * 7 % 3) / 2) * (0.94 + 0.06 * noise3(x * 30, y * 6, z * 30, k));
      });
      b.add(g, wood);
      b.add(lathe([[0, 6e-3], [prof(0) - 0.012, 6e-3], [prof(0) - 0.012, 0.03], [0, 0.03]], 32, 40), wood);
      const lid = b.part("lid", { p: [0, H - 0.03, 0] });
      lid.p.g.userData.rr = prof(H) - 0.02;
      lid.p.g.userData.side = prof(0.3) + 8e-3;
      const hg = cyl(prof(H) - 0.02, 0.014, 32);
      tint(hg, (x) => 0.85 + 0.15 * Math.abs(Math.sin(x * 22)));
      lid.add(hg, M(shadeHex(wood, 1.05), "satin"));
      lid.add(lathe([[prof(H) - 0.02, 0], [prof(H) - 0.014, 4e-3], [prof(H) - 0.014, 0.01], [prof(H) - 0.02, 0.014], [prof(H) - 0.03, 0.014], [prof(H) - 0.03, 0]], 40, 40), "wood.dark");
      lid.add(cyl(0.022, 8e-3, 16), "wood.dark", { p: [0.12, 75e-4, 0.04] });
      lid.mark("top", [0, 0.014, 0]);
      for (const [y, w] of [[0.07, 0.04], [0.26, 0.03], [H - 0.26, 0.03], [H - 0.07, 0.04]]) {
        b.add(lathe([[prof(y - w / 2) - 3e-3, y - w / 2], [prof(y - w / 2) + 6e-3, y - w / 2 + 2e-3], [prof(y + w / 2) + 6e-3, y + w / 2 - 2e-3], [prof(y + w / 2) - 3e-3, y + w / 2]], 48, 40), hoop);
      }
      b.add(faceZ(cyl(0.025, 0.012, 16)), "wood.dark", { p: [0, H / 2, R - 0.011] });
      b.mark("inside", [0, 0.03, 0]);
    }
  },
  bucket: {
    desc: "Bucket 27 cm: galvanised steel pail with rolled rim, bands and a wire bail with wooden grip, or a plastic pail; fill state with water. Anchors inside, surface, grip",
    category: "furniture",
    tags: ["bucket", "pail", "water", "cleaning", "mop", "garden", "farm", "well"],
    variants: ["steel", "plastic"],
    slots: { body: "metal.brushed", grip: "wood.mid", water: "liquid.water" },
    anchors: ["inside", "surface", "grip"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    budget: "medium",
    states: { fill: { desc: "water level 0..1", default: 0.6, range: [0, 1], apply: (obj, v) => setLiquidLevel(obj, Number(v)) } },
    gallery: { plastic: { variant: "plastic", state: { fill: 0 } } },
    build(c) {
      const b = c.b;
      const plastic = c.variant === "plastic";
      const look = c.m("body", plastic ? "plastic.primary" : void 0);
      const H = 0.27;
      const R = 0.15;
      const v = vessel(b, { profile: "bucket", h: H, r: R, wall: 3e-3, lip: "roll", look, seg: 28 });
      const water = c.overridden("water") ? c.m("water") : M(7253712, "liquid");
      liquid(b, v, { look: water, surface: c.overridden("water") ? water : M(11853552, "liquid"), level: 0.6, margin: 0.1 });
      b.add(torus(v.outerR(v.rimY) + 1e-3, 4e-3, 8, 48).rotateX(PI / 2), look, { p: [0, v.rimY - 3e-3, 0] });
      b.add(lathe([[v.outerR(0) + 12e-4, 0], [v.outerR(0.022) + 12e-4, 0.022], [v.outerR(0.026), 0.026]], 40, 40), M(shadeHex(look, 0.62), plastic ? "plastic" : "brushed"));
      if (!plastic) for (const y of [0.075, 0.2]) b.add(torus(v.outerR(y) + 1e-3, 3e-3, 6, 40).rotateX(PI / 2), look, { p: [0, y, 0] });
      for (const s of [-1, 1]) b.add(cyl(0.016, 6e-3, 12).rotateZ(PI / 2), look, { p: [s * (v.outerR(H - 0.02) + 3e-3), H - 0.02, 0] });
      handle(b.at({ p: [0, H - 0.02, 0] }), { type: "bail", span: (v.outerR(H - 0.02) + 6e-3) * 2, rise: plastic ? 0.13 : 0.15, r: plastic ? 55e-4 : 35e-4, look: plastic ? M(shadeHex(look, 0.85), "plastic") : look, accent: plastic ? M(shadeHex(look, 0.7), "plastic") : c.m("grip") });
    }
  },
  // ---------------------------------------------------------------- boxes and mail
  cardboardBox: {
    desc: "Corrugated cardboard box with four hinged top flaps (parts flap0..3: front, back, left, right), packing tape over the seam, printed this-way-up arrows: small 30 cm, medium 45 cm, flat-pack 120 x 60 x 10 cm. States open (flaps), window (cut-out in the front wall, cardboard fort), drawn (marker doodles). Anchors flap0..3, tapeLine (+Z along the seam), inside, top",
    category: "furniture",
    tags: ["cardboard box", "box", "carton", "moving", "parcel", "package", "fort", "flat pack", "shipping", "delivery"],
    variants: ["medium", "small", "flatPack"],
    slots: { card: "cardboard", tape: "paper.kraft", ink: "ink", marker: "paint.primary" },
    anchors: ["flap0", "flap1", "flap2", "flap3", "tapeLine", "inside", "top"],
    states: {
      open: {
        desc: "flaps open 0 (taped shut) .. 1 (splayed open); the tape hides once opened",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const t = Number(v);
          const a = 2.05 * t;
          const set = (n, ax, s, k) => {
            const f = obj.getObjectByName(n);
            if (f) f.rotation[ax] = s * a * k;
          };
          set("flap0", "x", 1, 1);
          set("flap1", "x", -1, 1);
          set("flap2", "z", 1, 0.96);
          set("flap3", "z", -1, 0.96);
          vis(obj, "tape", t < 0.02);
        }
      },
      window: { desc: "cut-out window in the front wall", default: false, apply: (obj, v) => (vis(obj, "wallFront", !v), vis(obj, "wallWindow", !!v)) },
      drawn: { desc: "marker doodles (door, bricks, flag) drawn on the walls", default: false, apply: (obj, v) => vis(obj, "doodles", !!v) }
    },
    gallery: {
      open: { state: { open: 1 } },
      fort: { state: { open: 1, window: true, drawn: true } },
      small: { variant: "small" },
      flatPack: { variant: "flatPack" }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const [W, H, D] = v === "small" ? [0.3, 0.2, 0.22] : v === "flatPack" ? [1.2, 0.1, 0.6] : [0.45, 0.35, 0.35];
      const card = c.m("card");
      const inner = M(shadeHex(card, 0.86), "matte");
      const t = 5e-3;
      const r = 2e-3;
      bx(b, W, t, D, inner, [0, t / 2, 0], r);
      const wf = b.part("wallFront");
      bx(wf, W, H, t, card, [0, H / 2, D / 2 - t / 2], r);
      const ww = b.part("wallWindow");
      const hw = Math.min(W * 0.42, 0.22);
      const hh = Math.min(H * 0.38, 0.14);
      const hy = H * 0.58;
      bx(ww, W, hy - hh / 2, t, card, [0, (hy - hh / 2) / 2, D / 2 - t / 2], r);
      bx(ww, W, H - hy - hh / 2, t, card, [0, H - (H - hy - hh / 2) / 2, D / 2 - t / 2], r);
      for (const s of [-1, 1]) bx(ww, (W - hw) / 2, hh + 2e-3, t, card, [s * (hw / 2 + (W - hw) / 4), hy, D / 2 - t / 2], r);
      for (const s of [-1, 1]) bx(ww, hw, 2e-3, t * 0.9, inner, [0, hy + s * (hh / 2 - 1e-3), D / 2 - t / 2], 8e-4);
      for (const s of [-1, 1]) bx(ww.at({ p: [s * hw / 2, hy, D / 2], r: [0, s * 1.15, 0] }), hw / 2 - 4e-3, hh - 4e-3, t, card, [-s * (hw / 4), 0, t / 2], r);
      ww.p.g.visible = false;
      bx(b, W, H, t, card, [0, H / 2, -D / 2 + t / 2], r);
      for (const s of [-1, 1]) bx(b, t, H, D - 2 * t + 1e-3, card, [s * (W / 2 - t / 2), H / 2, 0], r);
      const fd = D / 2 - 2e-3;
      const f0 = b.part("flap0", { p: [0, H + t * 1.5, D / 2] });
      bx(f0, W, t, fd, card, [0, 0, -fd / 2], r);
      bx(f0, W, t * 2.5, t, card, [0, -t * 0.75, -t / 2], t * 0.45);
      const f1 = b.part("flap1", { p: [0, H + t * 1.5, -D / 2] });
      bx(f1, W, t, fd, card, [0, 0, fd / 2], r);
      bx(f1, W, t * 2.5, t, card, [0, -t * 0.75, t / 2], t * 0.45);
      const sd = Math.min(D / 2, W / 2) - 4e-3;
      const f2 = b.part("flap2", { p: [-W / 2, H + t * 0.5, 0] });
      bx(f2, sd, t * 0.9, D - 0.01, inner, [sd / 2, 0, 0], r);
      bx(f2, t, t * 1.5, D - 2 * t, card, [t / 2, -t * 0.25, 0], t * 0.45);
      const f3 = b.part("flap3", { p: [W / 2, H + t * 0.5, 0] });
      bx(f3, sd, t * 0.9, D - 0.01, inner, [-sd / 2, 0, 0], r);
      bx(f3, t, t * 1.5, D - 2 * t, card, [-t / 2, -t * 0.25, 0], t * 0.45);
      const tp = b.part("tape");
      const tl = c.overridden("tape") ? c.m("tape") : M(10119730, "plastic");
      const tw = Math.min(0.05, W * 0.16);
      strip(tp, tw, W + 4e-3, tl, [0, H + t * 2 + 8e-4, 0], [PI / 2, 0, PI / 2]);
      for (const s of [-1, 1]) strip(tp, tw, 0.07, tl, [0, H - 0.03, s * (D / 2 + 8e-4)]);
      b.mark("tapeLine", [0, H + t * 2 + 16e-4, 0], [0, PI / 2, 0]);
      const ink = c.m("ink");
      const as = Math.min(1, H / 0.35) * 0.8;
      const side = b.at({ p: [W / 2 + 8e-4, H * 0.7, -D * 0.25], r: [0, PI / 2, 0] });
      for (const s of [-1, 1]) {
        side.add(extrude(roundShape([[-8e-3, -0.03], [8e-3, -0.03], [8e-3, 5e-3], [0.02, 5e-3], [0, 0.03], [-0.02, 5e-3], [-8e-3, 5e-3]].map(([x, y]) => [x * as, y * as]), 1e-3, 1), 1e-3, { bevel: 0 }), ink, { p: [s * 0.028 * as, 0, 0] });
      }
      const lw = Math.min(0.13, W * 0.32);
      const lh = Math.min(0.075, H * 0.24);
      const lx = W * 0.22;
      const ly = H * 0.26;
      strip(b, lw + 4e-3, lh + 4e-3, "paper.white", [lx, ly, D / 2 + 8e-4]);
      const sl = b.mesh("shipLabel", new PlaneGeometry(lw, lh), "paper.white", { p: [lx, ly, D / 2 + 17e-4] });
      sl.material = texMat("shipLabel", 64, 40, (u, vv) => {
        const line2 = [0.78, 0.66, 0.54].some((y, i) => Math.abs(vv - y) < 0.035 && u > 0.08 && u < 0.78 - i * 0.12);
        const bar = vv > 0.1 && vv < 0.38 && u > 0.08 && u < 0.92 && Math.floor(u * 64) % 3 !== 1 && Math.floor(u * 64) % 7 !== 3;
        return line2 || bar ? [0.12, 0.12, 0.14] : [0.97, 0.97, 0.95];
      }, 0, 0.8, true);
      if (v === "flatPack") {
        const top = b.at({ p: [-W * 0.25, H + t * 2 + 9e-4, 0], r: [-PI / 2, 0, 0] });
        const L = (w, h, x, y) => strip(top, w, h, ink, [x, y, 0], void 0, 8e-4);
        L(8e-3, 0.36, -0.1, 0);
        L(8e-3, 0.36, 0.1, 0);
        for (let i = 0; i < 4; i++) L(0.2, 8e-3, 0, -0.176 + i * 0.117);
      }
      const dd = b.part("doodles");
      const mk = c.m("marker");
      const line = (pts, fr) => {
        for (let i = 0; i + 1 < pts.length; i++) {
          const [x0, y0] = pts[i];
          const [x1, y1] = pts[i + 1];
          const len = Math.hypot(x1 - x0, y1 - y0);
          fr.add(rbox(len + 5e-3, 5e-3, 16e-4, 7e-4), mk, { p: [(x0 + x1) / 2, (y0 + y1) / 2, 0], r: [0, 0, Math.atan2(y1 - y0, x1 - x0)] });
        }
      };
      const fz = dd.at({ p: [0, 0, D / 2 + 12e-4] });
      const dw = Math.min(0.12, W * 0.24);
      const dh = Math.min(0.2, H * 0.36);
      const dx = -W / 2 + dw / 2 + 0.03;
      const arcPts = [[dx - dw / 2, 0.01, 0], [dx - dw / 2, dh - dw / 2, 0]];
      for (let i = 1; i < 8; i++) arcPts.push([dx - dw / 2 * Math.cos(i / 8 * PI), dh - dw / 2 + dw / 2 * Math.sin(i / 8 * PI), 0]);
      arcPts.push([dx + dw / 2, dh - dw / 2, 0], [dx + dw / 2, 0.01, 0]);
      line(arcPts, fz.at({}));
      dd.add(sphere(6e-3, 6, 4), mk, { p: [dx + dw * 0.3, dh * 0.45, D / 2 + 2e-3] });
      const lf = dd.at({ p: [-W / 2 - 12e-4, 0, 0], r: [0, -PI / 2, 0] });
      for (let row = 0; row < 4; row++) {
        const y = H * (0.2 + row * 0.18);
        line([[-D / 2 + 0.02, y, 0], [D / 2 - 0.02, y, 0]], lf);
        for (let k = 0; k < 3; k++) {
          const x = -D / 2 + 0.02 + (D - 0.04) * (k + (row % 2 ? 0.5 : 0.25)) / 3;
          line([[x, y, 0], [x, y + H * 0.18 - 4e-3, 0]], lf);
        }
      }
      b.mark("inside", [0, t, 0]);
      b.mark("top", [0, H + t * 2, 0]);
      f0.mark("flap0", [0, t / 2, -fd / 2]);
      f1.mark("flap1", [0, t / 2, fd / 2]);
      f2.mark("flap2", [sd / 2, t / 2, 0]);
      f3.mark("flap3", [-sd / 2, t / 2, 0]);
    }
  },
  parcel: {
    desc: "Mail item: letter (22 x 11 cm envelope with stamp and address block), small kraft parcel tied with twine (25 x 18 x 10 cm), big parcel (50 x 40 x 35 cm box with tape cross, shipping label with barcode and a FRAGILE sticker). Label text param; anchors label, top",
    category: "furniture",
    tags: ["parcel", "package", "letter", "envelope", "mail", "post", "delivery", "drone delivery", "mail sorting", "shipping"],
    variants: ["smallParcel", "letter", "bigParcel"],
    slots: { paper: "paper.kraft", card: "cardboard", tape: "paper.kraft", twine: "straw", stamp: "paint.primary", envelope: "paper.white" },
    anchors: ["label", "top"],
    params: { text: "address / label text (default per variant)" },
    gallery: { letter: { variant: "letter" }, bigParcel: { variant: "bigParcel" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const flat = (fr) => fr.at({ r: [-PI / 2, 0, 0] });
      if (v === "letter") {
        const W2 = 0.22;
        const D2 = 0.11;
        const T = 9e-3;
        const env = c.m("envelope");
        const eg = rboxN(W2, T, D2, 15e-4, 10, 1, 6);
        deform(eg, (q) => {
          const k = Math.pow(Math.max(0, 1 - Math.pow(2 * q.x / W2, 10)) * Math.max(0, 1 - Math.pow(2 * q.z / D2, 10)), 0.5);
          q.y = q.y > 0 ? -T / 2 + 3e-3 + (T - 3e-3) * k : q.y;
        });
        b.add(eg, env, { p: [0, T / 2 + 12e-4, 0] });
        const flapG = extrude(roundShape([[-W2 / 2 + 4e-3, D2 / 2 - 4e-3], [W2 / 2 - 4e-3, D2 / 2 - 4e-3], [0, -D2 * 0.12]], 4e-3, 1), 16e-4, { bevel: 0 });
        b.add(flapG, M(shadeHex(env, 0.84), "paper"), { p: [0, 16e-4, 0], r: [PI / 2, 0, 0] });
        const amY = 46e-4;
        for (let i = 0; i < 14; i++) {
          const x = -W2 / 2 + 8e-3 + i * (W2 - 0.016) / 13;
          for (const sz of [-1, 1]) b.add(cbox(8e-3, 12e-4, 4e-3), i % 2 ? "paint.primary" : "fabric.denim", { p: [x, amY, sz * (D2 / 2 - 4e-3)], r: [0, 0.6 * sz, 0] });
        }
        const top = flat(b.at({ p: [0, T + 16e-4, 0] }));
        strip(top, 0.026, 0.03, c.m("stamp"), [W2 / 2 - 0.022, D2 / 2 - 0.024, 0], void 0, 8e-4);
        strip(top, 0.018, 0.022, "paper.white", [W2 / 2 - 0.022, D2 / 2 - 0.024, 5e-4], void 0, 6e-4);
        strip(top, 0.012, 0.012, c.m("stamp"), [W2 / 2 - 0.022, D2 / 2 - 0.022, 9e-4], void 0, 4e-4);
        for (let i = 0; i < 3; i++) strip(top, 0.04, 15e-4, "ink", [W2 / 2 - 0.06, D2 / 2 - 0.016 - i * 6e-3, 5e-4], void 0, 5e-4);
        labelPlate(top.at({ p: [-0.025, -8e-3, 4e-4] }), { w: 0.12, h: 0.066, text: String(c.param("text", "J. Smith\n12 Elm St")), bg: "#fbfaf6", fg: "#1e1f24", plate: false });
        b.mark("label", [-0.025, T + 1e-3, 8e-3], [-PI / 2, 0, 0]);
        b.mark("top", [0, T, 0]);
        return;
      }
      if (v === "smallParcel") {
        const W2 = 0.25;
        const H2 = 0.1;
        const D2 = 0.18;
        const paper = c.m("paper");
        const g2 = rboxN(W2, H2, D2, 8e-3, 3, 1, 3);
        tint(g2, (x, y, z) => 0.92 + 0.08 * noise3(x * 40, y * 40, z * 40, 3));
        b.add(g2, paper, { p: [0, H2 / 2, 0] });
        for (const s of [-1, 1]) {
          const tri = extrude(roundShape([[-D2 / 2 + 0.01, H2 * 0.1], [D2 / 2 - 0.01, H2 * 0.1], [0, H2 * 0.62]], 4e-3, 1), 12e-4, { bevel: 0 });
          b.add(tri, M(shadeHex(paper, 0.88), "paper"), { p: [s * (W2 / 2 + 6e-4), 0, 0], r: [0, PI / 2, 0] });
        }
        const tw = c.m("twine");
        const loop = (w, d, rot) => {
          const pts = [];
          const hw = w / 2 + 2e-3;
          const hh = H2 / 2 + 2e-3;
          for (const [x, y] of [[-hw, -H2 / 2 + 18e-4], [hw, -H2 / 2 + 18e-4], [hw, hh], [-hw, hh]]) pts.push([x, y, 0]);
          b.add(sweep(pts, 18e-4, { closed: true, curve: "linear", seg: 24, radial: 5 }), tw, { p: [0, H2 / 2, 0], r: rot });
          void d;
        };
        loop(W2, D2, [0, 0, 0]);
        loop(D2, W2, [0, PI / 2, 0]);
        for (const s of [-1, 1]) b.add(torus(0.014, 22e-4, 5, 14), tw, { p: [s * 0.014, H2 + 0.012, 0], r: [0, 0, s * 0.5] });
        b.add(sphere(4e-3, 8, 6), tw, { p: [0, H2 + 4e-3, 0] });
        labelPlate(flat(b.at({ p: [-W2 * 0.22, H2 + 25e-4, D2 * 0.2] })), { w: 0.08, h: 0.05, text: String(c.param("text", "PRIORITY")), bg: "#fbfaf6", fg: "#c0392b", plate: false });
        b.mark("label", [-W2 * 0.22, H2 + 3e-3, D2 * 0.2], [-PI / 2, 0, 0]);
        b.mark("top", [0, H2, 0]);
        return;
      }
      const W = 0.5;
      const H = 0.35;
      const D = 0.4;
      const card = c.m("card");
      const g = rboxN(W, H, D, 6e-3, 2, 2, 2);
      tint(g, (x, y, z) => 0.95 + 0.05 * noise3(x * 20, y * 20, z * 20, 9));
      b.add(g, card, { p: [0, H / 2, 0] });
      strip(b, W - 4e-3, 3e-3, M(shadeHex(card, 0.7), "matte"), [0, H + 4e-4, 0], [-PI / 2, 0, 0], 8e-4);
      const tl = M(shadeHex(c.m("tape"), 0.92), "gloss");
      strip(b, 0.05, W + 3e-3, tl, [0, H + 1e-3, 0], [-PI / 2, 0, PI / 2]);
      strip(b, 0.05, D + 3e-3, tl, [0, H + 16e-4, 0], [-PI / 2, 0, 0]);
      for (const s of [-1, 1]) strip(b, 0.05, 0.09, tl, [0, H - 0.044, s * (D / 2 + 1e-3)]);
      for (const s of [-1, 1]) strip(b, 0.05, 0.09, tl, [s * (W / 2 + 1e-3), H - 0.044, 0], [0, PI / 2, 0]);
      const lb = flat(b.at({ p: [W * 0.22, H + 22e-4, D * 0.12] }));
      labelPlate(lb.at({ p: [0, 0.025, 0] }), { w: 0.14, h: 0.06, text: String(c.param("text", "SHIP TO:\nA. Lee")), bg: "#ffffff", fg: "#1e1f24", plate: "paper.white", t: 12e-4 });
      strip(lb, 0.148, 0.05, "paper.white", [0, -0.03, -2e-4], void 0, 12e-4);
      for (let i = 0; i < 18; i++) {
        const w = 15e-4 + i * 7 % 3 * 12e-4;
        strip(lb, w, 0.032, "ink", [-0.06 + i * 68e-4, -0.032, 6e-4], void 0, 4e-4);
      }
      labelPlate(b.at({ p: [-W * 0.18, H * 0.55, D / 2 + 1e-3] }), { w: 0.16, h: 0.06, text: "FRAGILE", bg: "#d8322a", fg: "#ffffff", plate: false });
      b.mark("label", [W * 0.22, H + 3e-3, D * 0.12 - 0.025], [-PI / 2, 0, 0]);
      b.mark("top", [0, H, 0]);
    }
  },
  pigeonholes: {
    desc: "Pigeonhole sorting rack 0.98 x 0.6 x 0.32 m (tabletop / wall unit): 4 x 3 wooden cubbies with a back panel, plinth and brass-framed name labels under each slot. Anchors slot0..slotN (row-major from top-left, on the cubby floor), top; params cols, rows, labels; state filled shows letters in some slots",
    category: "furniture",
    tags: ["pigeonholes", "mail sorting", "sorting rack", "cubbies", "post office", "mailroom", "shelf", "letters"],
    slots: { wood: "wood.light", back: "wood.mid", label: "paper.white", trim: "metal.brass" },
    anchors: ["slot0", "slot11", "top"],
    params: { cols: "columns (default 4)", rows: "rows (default 3)", labels: "array of slot label strings (default A1, A2 ...)" },
    states: { filled: { desc: "letters and parcels sitting in some slots", default: false, apply: (obj, v) => vis(obj, "mail", !!v) } },
    gallery: { filled: { state: { filled: true } } },
    build(c) {
      const b = c.b;
      const cols = Math.max(1, Math.round(Number(c.param("cols", 4))));
      const rows = Math.max(1, Math.round(Number(c.param("rows", 3))));
      const labels = c.param("labels", null);
      const cw = 0.225;
      const ch = 0.16;
      const t = 0.016;
      const D = 0.32;
      const base = 0.05;
      const W = cols * cw + (cols + 1) * t;
      const H = base + rows * ch + (rows + 1) * t;
      const wood = c.m("wood");
      const backLook = c.overridden("back") ? c.m("back") : M(shadeHex(wood, 0.78), "satin");
      wbx(b, W - 0.02, base, D - 0.03, wood, [0, base / 2, -5e-3], "x", 6e-3, 3, 0.9);
      wbx(b, W, H - base, 0.01, backLook, [0, base + (H - base) / 2, -D / 2 + 5e-3], "x", 3e-3, 5);
      for (let r = 0; r <= rows; r++) wbx(b, W + (r === rows ? 0.012 : 0), t + (r === rows ? 4e-3 : 0), D + (r === rows ? 0.01 : 0), wood, [0, base + t / 2 + r * (ch + t) + (r === rows ? 2e-3 : 0), r === rows ? 2e-3 : 0], "x", r === rows ? 7e-3 : 4e-3, 11 + r);
      for (let k = 0; k <= cols; k++) wbx(b, t, rows * ch + t * 0.2, D - 4e-3, wood, [-W / 2 + t / 2 + k * (cw + t), base + t + (rows * ch + (rows - 1) * t) / 2 + 0, 0], "y", 4e-3, 21 + k);
      for (let r = 0; r < rows - 1; r++) for (let k = 0; k <= cols; k++) wbx(b, t, t, D - 4e-3, wood, [-W / 2 + t / 2 + k * (cw + t), base + t / 2 + (r + 1) * (ch + t), 0], "y", 4e-3, 41);
      const mail = b.part("mail");
      let i = 0;
      for (let r = 0; r < rows; r++) {
        for (let k = 0; k < cols; k++) {
          const x = -W / 2 + t + cw / 2 + k * (cw + t);
          const yFloor = base + t + (rows - 1 - r) * (ch + t);
          b.mark(`slot${i}`, [x, yFloor, 0]);
          const txt = labels?.[i] ?? String(i + 1);
          const lf = b.at({ p: [x, yFloor - t / 2, D / 2 + 15e-4] });
          lf.add(rbox(0.044, 0.0145, 2e-3, 8e-4), c.m("trim"));
          labelPlate(lf.at({ p: [0, 0, 12e-4] }), { w: 0.038, h: 0.0115, text: txt, bg: "#fbf6e6", fg: "#1e1f24", plate: false });
          const n = (i * 5 + 3) % 4;
          const papers = ["paper.white", "paper.kraft", M(9417692, "paper")];
          if (n > 0) {
            for (let m = 0; m < n; m++) {
              const lw = 0.19 - m * 0.014;
              const ld = 0.12 + m * 0.01;
              mail.add(rbox(lw, 4e-3, ld, 15e-4), papers[(i + m) % 3], { p: [x + (m - 1) * 8e-3, yFloor + 2e-3 + m * 42e-4, D / 2 + 0.035 + m * 6e-3 - ld / 2], r: [0, (m - 1) * 0.06, 0] });
            }
          }
          if (i === 6 && rows * cols > 6) mail.add(rbox(0.16, 0.08, 0.14, 6e-3), "cardboard", { p: [x, yFloor + 0.04, 0.02] });
          i++;
        }
      }
      b.mark("top", [0, H, 0]);
    }
  }
};
function drapeFn(H, w, amp, hem, sag, seed) {
  return (p) => {
    const t = Math.max(0, Math.min(1, -p.y / H));
    p.z += amp * Math.sin(p.x * TAU / 0.32 + seed) * (0.35 + 0.65 * t) + amp * 0.4 * Math.sin(p.x * TAU / 0.13 + seed * 2) * t + hem * t * t;
    const u = 2 * p.x / w;
    p.y -= sag * Math.max(0, 1 - u * u);
  };
}
const R_WICKER = 0.22;
function garment(b, kind, look, trim, seed, slope = 0) {
  const geos = [];
  const trims = [];
  const xf = (g, p, r = [0, 0, 0]) => g.rotateX(r[0]).rotateY(r[1]).rotateZ(r[2]).translate(p[0], p[1], p[2]);
  const put = (g, p, r) => geos.push(xf(g, p, r));
  const tr = (g, l, p, r) => trims.push([xf(g, p, r), l]);
  const dark = M(shadeHex(look, 0.78), "cloth");
  const light = M(shadeHex(look, 1.06), "cloth");
  let H = 0.7;
  let fn = drapeFn(0.7, 0.5, 0.01, 0.03, 0.015, seed);
  if (kind === "shirt") {
    H = 0.72;
    fn = drapeFn(H, 0.5, 0.011, 0.035, 0.018, seed);
    put(rboxN(0.5, 0.68, 0.016, 6e-3, 10, 10, 1), [0, -0.36, 0]);
    for (const s of [-1, 1]) put(rboxN(0.2, 0.15, 0.014, 5e-3, 4, 3, 1), [s * 0.31, -0.1, 0], [0, 0, s * -0.55]);
    tr(rbox(0.17, 0.035, 0.022, 8e-3), light, [0, -0.012, 1e-3]);
    for (const s of [-1, 1]) tr(extrude(roundShape([[0, 0], [s * 0.1, 4e-3], [s * 0.035, -0.075]], 6e-3, 2), 5e-3, { bevel: 15e-4, bevelSegs: 1 }), light, [s * 6e-3, -0.02, 85e-4]);
    tr(rbox(0.026, 0.6, 4e-3, 15e-4), dark, [0, -0.39, 85e-4]);
    for (let i = 0; i < 5; i++) tr(cyl(6e-3, 4e-3, 8).rotateX(PI / 2), trim, [0, -0.12 - i * 0.11, 0.012]);
    tr(rbox(0.1, 0.11, 4e-3, 3e-3), M(shadeHex(look, 0.9), "cloth"), [-0.13, -0.2, 95e-4]);
    tr(rbox(0.1, 0.012, 5e-3, 2e-3), dark, [-0.13, -0.15, 0.01]);
  } else if (kind === "trousers") {
    H = 0.98;
    fn = drapeFn(H, 0.42, 8e-3, 0.03, 0.012, seed);
    put(rboxN(0.4, 0.22, 0.017, 6e-3, 6, 3, 1), [0, -0.17, 0]);
    for (const s of [-1, 1]) put(rboxN(0.18, 0.76, 0.016, 6e-3, 3, 10, 1), [s * 0.1, -0.58, 0], [0, 0, s * 0.03]);
    tr(rboxN(0.43, 0.065, 0.026, 9e-3, 6, 1, 1), dark, [0, -0.033, 0]);
    for (const x of [-0.17, -0.06, 0.06, 0.17]) tr(rbox(0.012, 0.055, 6e-3, 2e-3), dark, [x, -0.035, 0.014]);
    tr(cyl(9e-3, 5e-3, 10).rotateX(PI / 2), trim, [0, -0.033, 0.015]);
    tr(rbox(4e-3, 0.16, 3e-3, 1e-3), dark, [0.012, -0.15, 95e-4]);
    for (const s of [-1, 1]) tr(rbox(4e-3, 0.66, 3e-3, 1e-3), dark, [s * 0.1 + s * 0.012, -0.62, 9e-3], [0, 0, s * 0.03]);
    for (const s of [-1, 1]) tr(rbox(0.18, 0.03, 0.021, 8e-3), dark, [s * 0.1 + s * 0.028, -0.95, 0], [0, 0, s * 0.03]);
  } else if (kind === "towel") {
    H = 0.7;
    fn = drapeFn(H, 0.5, 0.012, 0.025, 0.02, seed);
    put(rboxN(0.5, 0.7, 0.014, 6e-3, 10, 10, 1), [0, -0.35, 0]);
    for (const y of [-0.08, -0.62]) tr(rboxN(0.504, 0.04, 0.017, 7e-3, 10, 1, 1), trim, [0, y, 0]);
    for (const y of [-0.035, -0.665]) tr(rboxN(0.504, 0.012, 0.016, 5e-3, 10, 1, 1), trim, [0, y, 0]);
  } else {
    H = 0.3;
    fn = drapeFn(H, 0.1, 2e-3, 0.01, 0, seed);
    const path = [[0, 0, 0], [0, -0.1, 0], [4e-3, -0.19, 0], [0.04, -0.245, 0], [0.11, -0.258, 0], [0.165, -0.25, 0]];
    geos.push(sweep(path, (t) => [t < 0.55 ? 0.043 - t * 0.012 : 0.036 + (t - 0.55) * 0.012, 0.012], { seg: 28, radial: 12, up: [0, 0, 1], caps: [true, "round"] }));
    for (let i = 0; i < 5; i++) tr(cyl(0.0445, 6e-3, 16).scale(1, 1, 0.32), i % 2 ? dark : trim, [0, -6e-3 - i * 8e-3, 0]);
    tr(sphere(0.03, 12, 8).scale(1.1, 0.75, 0.42), trim, [0.012, -0.235, 0]);
    tr(sphere(0.03, 12, 8).scale(1, 0.8, 0.42), trim, [0.16, -0.25, 0]);
  }
  if (slope > 0) {
    const f0 = fn;
    fn = (p) => {
      f0(p);
      p.y -= slope * Math.min(Math.abs(p.x), 0.3);
    };
  }
  const merged = mergeGeos(geos);
  deform(merged, fn);
  const m = b.mesh("garment", merged, look);
  m.userData.looks = [M(shadeHex(look, 0.42), "cloth"), look];
  for (const [g, l] of trims) b.add(deform(g, fn), l);
  return H;
}
function mergeGeos(geos) {
  let nv = 0;
  let ni = 0;
  for (const g of geos) {
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    nv += g.getAttribute("position").count;
    ni += g.index ? g.index.count : g.getAttribute("position").count;
  }
  const pos = new Float32Array(nv * 3);
  const nor = new Float32Array(nv * 3);
  const idx = [];
  let vo = 0;
  for (const g of geos) {
    const p = g.getAttribute("position");
    const n = g.getAttribute("normal");
    for (let i = 0; i < p.count; i++) {
      pos.set([p.getX(i), p.getY(i), p.getZ(i)], (vo + i) * 3);
      nor.set([n.getX(i), n.getY(i), n.getZ(i)], (vo + i) * 3);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + vo);
    else for (let i = 0; i < p.count; i++) idx.push(i + vo);
    vo += p.count;
  }
  void ni;
  const out = new BufferGeometry();
  out.setAttribute("position", new BufferAttribute(pos, 3));
  out.setAttribute("normal", new BufferAttribute(nor, 3));
  out.setIndex(idx);
  return out;
}
const wetState = {
  desc: "wet (darker cloth, drips) or dry",
  default: false,
  apply: (obj, v) => {
    swapLook(obj, "garment", !!v);
    vis(obj, "drips", !!v);
  }
};
function drips(b, pts, patch, pr = 0.3, zs = 0.6) {
  const d = b.part("drips");
  for (const p of pts) {
    d.add(sphere(8e-3, 10, 8).scale(1, 1.4, 1), M(8373482, "gloss"), { p });
    d.add(cyl(6e-4, 0.012, 6, 4e-3), M(8373482, "gloss"), { p: [p[0], p[1] + 8e-3, p[2]] });
  }
  const patches = !patch ? [] : Array.isArray(patch[0]) ? patch : [patch];
  patches.forEach((pp, i) => {
    const g = disc(pr, 28);
    deform(g, (q) => {
      const a = Math.atan2(q.z, q.x);
      const k = 1 + 0.18 * Math.sin(a * 3 + 1 + i * 2) + 0.1 * Math.sin(a * 7 + i);
      q.x *= k;
      q.z *= k * zs;
    });
    d.add(g, M(5003878, "water"), { p: pp });
  });
}
const GARMENT_LOOK = {
  shirt: ["fabric.light", "plastic.white"],
  trousers: ["fabric.denim", "metal.brass"],
  towel: ["fabric.secondary", "fabric.light"],
  sock: ["fabric.primary", "fabric.light"]
};
const partB = {
  washingMachine: {
    desc: "Front-loading washing machine 60 x 85 x 60 cm: white cabinet, round porthole door (part door, hinged left) with tinted glass and rubber seal, perforated drum (part drum), detergent drawer, program dial, display and buttons. States door 0..1, running (drum spins via spin 0..1, status lamp). Anchors door, drum, inside, top",
    category: "furniture",
    tags: ["washing machine", "washer", "laundry", "appliance", "laundromat", "utility room", "laundry day"],
    variants: ["white", "graphite"],
    slots: { body: "paint.white", trim: "plastic.grey", glass: "glass.tinted", drum: "metal.brushed", accent: "glow.interact" },
    anchors: ["door", "drum", "inside", "top"],
    states: {
      door: {
        desc: "door open 0..1 (swings left, about 110 degrees)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const d = obj.getObjectByName("door");
          if (d) d.rotation.y = -1.75 * Number(v);
        }
      },
      running: { desc: "cycle running: status lamp lit", default: false, apply: (obj, v) => swapLook(obj, "status", !!v) },
      spin: {
        desc: "drum rotation in turns (animate 0..1 repeatedly)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const d = obj.getObjectByName("drum");
          if (d) d.rotation.z = Number(v) * TAU;
        }
      }
    },
    gallery: { open: { state: { door: 1 } }, graphite: { variant: "graphite", state: { running: true } } },
    build(c) {
      const b = c.b;
      const W = 0.6;
      const H = 0.85;
      const D = 0.6;
      const graphite = c.variant === "graphite";
      const body = graphite && !c.overridden("body") ? M(4869718, "satin") : c.m("body");
      const trim = graphite && !c.overridden("trim") ? M(3026998, "plastic") : c.m("trim");
      const r = 0.02;
      const cy = 0.4;
      const R = 0.2;
      for (const s of [-1, 1]) bx(b, 0.02, H - 0.03, D - 0.02, body, [s * (W / 2 - 0.01), 0.03 + (H - 0.03) / 2, -0.01], r * 0.5);
      bx(b, W - 0.03, H - 0.05, 0.02, body, [0, 0.03 + (H - 0.05) / 2, -D / 2 + 0.01], 6e-3);
      bx(b, W, 0.025, D, body, [0, H - 0.0125, 0], 8e-3);
      bx(b, W - 0.04, 0.05, D - 0.06, trim, [0, 0.025, -0.02], 8e-3);
      const kick = M(shadeHex(body, 0.55), "plastic");
      bx(b, W - 8e-3, 0.045, 0.014, kick, [0, 0.0275, D / 2 - 0.012], 5e-3);
      for (let i = 0; i < 6; i++) b.add(cbox(0.05, 4e-3, 2e-3), M(2105894, "matte"), { p: [-0.2 + i * 0.08, 0.028, D / 2 - 45e-4] });
      const seam = M(shadeHex(body, 0.6), "matte");
      for (const s of [-1, 1]) {
        b.add(cbox(W - 0.06, 12e-4, 2e-3), seam, { p: [0, H + 2e-4, s * (D / 2 - 0.03)] });
        b.add(cbox(2e-3, 12e-4, D - 0.06), seam, { p: [s * (W / 2 - 0.03), H + 2e-4, 0] });
      }
      const fs = new Shape();
      const hw = W / 2 - 2e-3;
      fs.moveTo(-hw, 0.05);
      fs.lineTo(hw, 0.05);
      fs.lineTo(hw, H - 0.15);
      fs.lineTo(-hw, H - 0.15);
      fs.closePath();
      const hole = new Shape();
      hole.absarc(0, cy, R + 0.02, 0, TAU, true);
      fs.holes.push(hole);
      b.add(extrude(fs, 0.016, { bevel: 3e-3, curveSegs: 32 }), body, { p: [0, 0, D / 2 - 0.012] });
      bx(b, W, 0.125, 0.03, trim, [0, H - 0.025 - 0.0625, D / 2 - 0.015], 8e-3);
      bx(b, 0.18, 0.09, 8e-3, M(2500652, "matte"), [-W / 2 + 0.11, H - 0.088, D / 2 + 1e-3], 4e-3);
      bx(b, 0.17, 0.08, 0.014, body, [-W / 2 + 0.11, H - 0.088, D / 2 + 5e-3], 6e-3);
      bx(b, 0.09, 0.016, 8e-3, trim, [-W / 2 + 0.11, H - 0.112, D / 2 + 0.013], 4e-3);
      for (let i = 0; i < 3; i++) b.add(cbox(0.012, 0.012, 2e-3), M(8028296, "matte"), { p: [-W / 2 + 0.06 + i * 0.022, H - 0.066, D / 2 + 0.0125] });
      b.add(rbox(0.11, 0.04, 4e-3, 3e-3), M(1054236, "gloss"), { p: [0.03, H - 0.086, D / 2 + 15e-4] });
      b.add(rbox(0.07, 0.018, 2e-3, 2e-3), "glow.screen", { p: [0.03, H - 0.086, D / 2 + 35e-4] });
      knob(b.at({ p: [0.19, H - 0.088, D / 2 + 1e-3] }), { r: 0.03, look: "plastic.white", pointer: c.m("accent"), skirt: "metal.chrome", name: "dial" });
      for (let i = 0; i < 3; i++) button(b.at({ p: [-0.02 + i * 0.035 - 0.03, H - 0.125 + 0, D / 2 + 1e-3] }), { r: 8e-3, look: "plastic.white", ring: false, name: `btn${i}` });
      const st = b.mesh("status", sphere(5e-3, 10, 8), "glow.ok", { p: [0.1, H - 0.066, D / 2 + 2e-3] });
      st.userData.looks = ["glow.ok", M(3821632, "plastic")];
      const dr = b.part("drum", { p: [0, cy, 0] });
      const dg = lathe([[R + 0.03, 0.02], [R + 0.01, 0], [R, -0.02], [R, -0.38], [0, -0.4]], 40, 40);
      tint(dg, (x, y, z) => {
        const a = Math.atan2(z, x);
        return Math.sin(a * 24) > 0.6 && Math.sin(y * 120) > 0.6 ? 0.45 : 1;
      });
      dr.add(dg.rotateX(PI / 2), c.m("drum"), { p: [0, 0, D / 2 - 0.02] });
      for (let i = 0; i < 3; i++) {
        const a = i / 3 * TAU;
        dr.add(rbox(0.03, 0.025, 0.3, 0.01), c.m("drum"), { p: [Math.cos(a) * (R - 0.012), Math.sin(a) * (R - 0.012), D / 2 - 0.2], r: [0, 0, a] });
      }
      b.add(torus(R + 0.012, 0.016, 8, 40), "rubber.black", { p: [0, cy, D / 2 - 4e-3] });
      b.mark("drum", [0, cy, 0.1]);
      b.mark("inside", [0, cy - R + 0.02, 0.05]);
      const RD = R + 0.05;
      for (const sy of [-1, 1]) bx(b, 0.03, 0.04, 0.02, trim, [-RD - 0.01, cy + sy * 0.1, D / 2 + 2e-3], 5e-3);
      const door = b.part("door", { p: [-RD, cy, D / 2 + 6e-3] });
      for (const sy of [-1, 1]) door.add(cyl(8e-3, 0.045, 10), "metal.chrome", { p: [0, sy * 0.1 - 0.0225, 0.012] });
      const df = door.at({ p: [RD, 0, 0] });
      df.add(lathe([[RD - 0.035, 0], [RD, 0], [RD + 4e-3, 0.02], [RD - 0.01, 0.045], [RD - 0.04, 0.05], [R - 8e-3, 0.047], [R - 8e-3, 0], [RD - 0.035, 0]], 48, 40).rotateX(PI / 2), trim);
      df.add(torus(RD - 0.015, 8e-3, 8, 48), "metal.chrome", { p: [0, 0, 0.044] });
      df.add(lathe([[R - 5e-3, 0.045], [R - 0.03, 0], [R - 0.06, -0.045], [0, -0.06]], 32, 60).rotateX(PI / 2), c.m("glass"), { p: [0, 0, 0] });
      df.add(rbox(0.035, 0.11, 0.03, 0.012), trim, { p: [RD - 0.02, 0, 0.045] });
      door.mark("door", [RD * 2 - 0.02, 0, 0.06]);
      b.mark("top", [0, H, 0]);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(0.02, 0.012, 10), "rubber.black", { p: [sx * (W / 2 - 0.05), 0, sz * (D / 2 - 0.06)] });
    }
  },
  laundryBasket: {
    desc: "Laundry basket: rectangular plastic basket 60 x 28 x 42 cm with vent slots and hand holes, or a round wicker hamper 45 cm; state full heaps folded / crumpled garments (whites or colours). Anchors inside, grip, grip2",
    category: "furniture",
    tags: ["laundry basket", "hamper", "washing", "clothes", "laundry day", "basket"],
    variants: ["plastic", "wicker"],
    slots: { body: "plastic.secondary", wicker: "straw", clothes: "fabric.light", clothes2: "fabric.primary", clothes3: "fabric.denim" },
    anchors: ["inside", "grip", "grip2"],
    budget: "medium",
    states: { full: { desc: "a heap of clothes in the basket", default: true, apply: (obj, v) => vis(obj, "clothes", !!v) } },
    params: { whites: "boolean: all-white load (default false: mixed colours)" },
    gallery: { wicker: { variant: "wicker" }, empty: { state: { full: false } } },
    build(c) {
      const b = c.b;
      const whites = !!c.param("whites", false);
      const cols = whites ? ["cotton", "fabric.light", "paper.white"] : [c.slot("clothes"), c.slot("clothes2"), c.slot("clothes3")];
      let topY;
      let hx;
      let hz;
      if (c.variant === "wicker") {
        const R = R_WICKER;
        const H = 0.42;
        const v = vessel(b, {
          profile: [[0.86, 0], [0.9, 0.03], [1, 1]],
          h: H,
          r: R,
          wall: 8e-3,
          look: c.m("wicker"),
          tint: (x, y, z) => {
            const a = Math.atan2(z, x);
            const row = Math.floor(y * 60);
            return 0.82 + 0.18 * (Math.sin(a * 40 + row % 2 * PI) > 0 ? 1 : 0.5);
          },
          anchors: false
        });
        b.add(torus(R + 4e-3, 0.012, 8, 40).rotateX(PI / 2), M(shadeHex("straw", 0.8), "matte"), { p: [0, H, 0] });
        for (const s of [-1, 1]) b.add(torus(0.05, 8e-3, 6, 16, PI), M(shadeHex("straw", 0.75), "matte"), { p: [s * (R + 4e-3), H - 0.01, 0], r: [0, PI / 2, 0] });
        const NS = 24;
        for (let i = 0; i < NS; i++) {
          const a = i / NS * TAU;
          const pts = [];
          for (let k = 0; k <= 4; k++) {
            const y = 0.02 + k / 4 * (H - 0.04);
            pts.push([Math.cos(a) * (v.outerR(y) + 3e-3), y, Math.sin(a) * (v.outerR(y) + 3e-3)]);
          }
          b.add(sweep(pts, 45e-4, { seg: 4, radial: 4 }), M(shadeHex("straw", 0.72), "matte"));
        }
        for (let y = 0.05, row = 0; y < H - 0.02; y += 0.045, row++) {
          const ring = surface(NS * 2, 1, (u, vv) => {
            const a = u * TAU;
            const r = v.outerR(y) + 4e-3 + 4e-3 * Math.cos(a * NS + row * PI);
            const yy = y + (vv - 0.5) * 0.03;
            return [Math.cos(a) * r, yy, Math.sin(a) * r];
          }, { closedU: true, flip: true });
          b.add(ring, M(shadeHex("straw", row % 2 ? 0.86 : 0.95), "matte"));
        }
        topY = H;
        hx = R + 0.01;
        hz = 0;
      } else {
        const W = 0.6;
        const D = 0.42;
        const H = 0.28;
        const look = c.m("body");
        const g = sqLathe(W, D, [[W / 2, 0], [0.04, 0], [0.032, 0.01], [0, H - 0.02], [-6e-3, H - 0.01], [-6e-3, H], [6e-3, H], [0.038, 0.012], [W / 2, 0.012]], 6, 56);
        b.add(g, look);
        for (const s of [-1, 1]) b.add(rbox(0.012, 0.035, 0.13, 8e-3), "plastic.dark", { p: [s * (W / 2 - 4e-3), H - 0.04, 0] });
        const tilt = Math.atan2(0.032, H - 0.03);
        for (const s of [-1, 1])
          for (const y of [0.09, 0.17])
            for (let i = 0; i < 6; i++) {
              const x = -0.1625 + i * 0.065;
              const inset = 0.032 * (1 - (y - 0.01) / (H - 0.03));
              const zw = (D / 2 - inset) * Math.pow(1 - Math.pow(Math.abs(x) / (W / 2 - inset), 6), 1 / 6);
              b.add(rbox(0.05, 0.022, 4e-3, 12e-4), "plastic.dark", { p: [x, y, s * zw], r: [s * tilt, 0, 0] });
            }
        topY = H;
        hx = W / 2;
        hz = 0;
      }
      const cl = b.part("clothes");
      const wk = c.variant === "wicker";
      const slab2 = (w, d, t, look, p, ry, drape2, seed) => {
        const g = rboxN(w, t, d, t * 0.45, 8, 1, 6);
        deform(g, (q) => {
          const u = 2 * q.x / w;
          const v = 2 * q.z / d;
          q.y += -drape2 * (u * u * 0.7 + v * v * 0.3) + 4e-3 * Math.sin(q.x * 40 + seed) * Math.cos(q.z * 30 + seed);
        });
        cl.add(g, look, { p, r: [0, ry, (c.rnd() - 0.5) * 0.08] });
      };
      const sw = wk ? 0.27 : 0.36;
      const sd = wk ? 0.22 : 0.26;
      const y0 = topY - 0.1;
      cl.add(rbox(wk ? 0.3 : 0.5, 0.06, wk ? 0.3 : 0.34, 0.025), cols[2], { p: [0, y0 - 0.03, 0] });
      slab2(sw, sd, 0.035, cols[0], [-0.02, y0 + 0.02, 0.01], 0.15, 0.012, 1);
      slab2(sw * 0.9, sd * 0.95, 0.03, cols[1], [0.03, y0 + 0.052, -0.01], -0.25, 0.015, 2);
      slab2(sw * 0.8, sd * 0.85, 0.028, cols[2], [-0.01, y0 + 0.082, 0.015], 0.5, 0.02, 3);
      slab2(sw * 0.7, sd * 0.7, 0.026, cols[0], [0.05, y0 + 0.108, 0], -0.1, 0.03, 4);
      const rimX = wk ? R_WICKER : 0.3;
      const sx = wk ? Math.SQRT1_2 : 0.55;
      const sleeve = [
        [0.05, y0 + 0.09, 0],
        [rimX * 0.75 * sx, topY + 0.02, (wk ? rimX * Math.SQRT1_2 : 0.21) * 0.75],
        [(rimX + 0.012) * sx, topY + 0.018, wk ? (rimX + 0.012) * Math.SQRT1_2 : 0.215],
        [(rimX + 0.03) * sx, topY - 0.05, wk ? (rimX + 0.03) * Math.SQRT1_2 : 0.235],
        [(rimX + 0.03) * sx + 0.01, topY - 0.13, wk ? (rimX + 0.035) * Math.SQRT1_2 : 0.24]
      ];
      cl.add(sweep(sleeve, (t) => 0.022 - t * 6e-3, { seg: 20, radial: 8 }), cols[1]);
      const e = sleeve[sleeve.length - 1];
      cl.add(cyl(0.018, 0.02, 10), M(shadeHex(cols[1], 0.8), "cloth"), { p: [e[0], e[1] - 0.012, e[2]] });
      b.mark("inside", [0, 0.02, 0]);
      b.mark("grip", [-hx, topY - 0.03, hz], gripRot([0, 0, 1], [1, 0, 0]));
      b.mark("grip2", [hx, topY - 0.03, hz], gripRot([0, 0, -1], [-1, 0, 0]));
    }
  },
  clothesline: {
    desc: "Clothesline 2.6 m: two steel T-posts with a sagging rope line, wooden pegs, and hanging laundry (shirt, trousers, towel, socks) that turns darker and drips when wet. Anchors linePeg0..linePeg7 (peg points along the line, free ones for more garments); state wet",
    category: "furniture",
    tags: ["clothesline", "washing line", "laundry", "pegs", "garden", "laundry day", "drying"],
    slots: { post: "metal.steel", rope: "cotton", peg: "wood.raw" },
    anchors: ["linePeg0", "linePeg7"],
    states: { wet: wetState, laundry: { desc: "garments hanging on the line", default: true, apply: (obj, v) => vis(obj, "laundry", !!v) } },
    gallery: { wet: { state: { wet: true } } },
    build(c) {
      const b = c.b;
      const L = 2.6;
      const top = 1.75;
      const post = c.m("post");
      for (const s of [-1, 1]) {
        b.add(rod([s * L / 2, 0, 0], [s * L / 2, top + 0.05, 0], 0.022, 0.02, 12), post);
        b.add(rod([s * L / 2, top, -0.2], [s * L / 2, top, 0.2], 0.016, 0.016, 10), post);
        for (const ry of [PI / 4, -PI / 4]) b.add(rbox(0.46, 0.03, 0.04, 8e-3), "paint.dark", { p: [s * L / 2, 0.015, 0], r: [0, ry, 0] });
        for (let k = 0; k < 4; k++) {
          const a = PI / 4 + k * PI / 2;
          b.add(cyl(0.022, 6e-3, 10), "rubber.black", { p: [s * L / 2 + Math.cos(a) * 0.21, 0, Math.sin(a) * 0.21] });
        }
        b.add(cyl(0.04, 0.1, 14, 0.03), "paint.dark", { p: [s * L / 2, 0.02, 0] });
        b.add(sphere(0.024, 10, 8), post, { p: [s * L / 2, top + 0.05, 0] });
      }
      const sag = 0.12;
      const line = (z) => {
        const pts = [];
        for (let i = 0; i <= 16; i++) {
          const t = i / 16;
          pts.push([-L / 2 + L * t, top - 0.01 - sag * 4 * t * (1 - t), z]);
        }
        b.add(sweep(pts, 55e-4, { seg: 32, radial: 6 }), c.m("rope"));
      };
      line(0.18);
      line(-0.18);
      const yAt = (x) => {
        const t = (x + L / 2) / L;
        return top - 0.01 - sag * 4 * t * (1 - t);
      };
      const peg = c.m("peg");
      const pegsX = [-1.13, -0.57, -0.25, 0.23, 0.32, 0.88, 0.98, 1.14];
      const sorted = [...pegsX].sort((a, z) => a - z);
      sorted.forEach((x, i) => {
        const y = yAt(x);
        for (const s of [-1, 1]) b.add(rbox(0.016, 0.085, 9e-3, 3e-3), peg, { p: [x, y - 0.018, 0.18 + s * 0.0125] });
        b.add(torus(75e-4, 18e-4, 4, 10), "metal.steel", { p: [x, y - 0.012, 0.18], r: [0, PI / 2, 0] });
        b.mark(`linePeg${i}`, [x, y, 0.18]);
      });
      const lb = b.part("laundry");
      const hang = (kind, x, seed) => {
        const [l, t] = GARMENT_LOOK[kind];
        const y = yAt(x) - 6e-3;
        const h = garment(lb.at({ p: [x, y, 0.18], s: GS }), kind, l, t, seed) * GS + 0.02;
        return { y, h };
      };
      const GS = 1.15;
      const sh = hang("shirt", -0.85, 1);
      const tr = hang("trousers", -0.01, 2);
      const tw = hang("towel", 0.6, 3);
      hang("sock", 0.98, 4);
      hang("sock", 1.14, 5);
      const hz = 0.18 + 0.04;
      drips(
        lb,
        // drops bead right on the hems; a narrow damp strip on the ground under the line
        [
          [-0.85, sh.y - sh.h + 0.012, hz],
          [-0.72, sh.y - sh.h + 0.014, hz],
          [-0.98, sh.y - sh.h + 0.016, hz],
          [-0.11, tr.y - tr.h + 0.012, hz],
          [0.1, tr.y - tr.h + 0.012, hz],
          [0.6, tw.y - tw.h + 0.012, hz],
          [0.48, tw.y - tw.h + 0.014, hz],
          [0.72, tw.y - tw.h + 0.016, hz]
        ],
        [-0.05, 2e-3, 0.24],
        1.12,
        0.2
      );
    }
  },
  garment: {
    desc: "Single garment hanging from its top edge (anchor hang): shirt 72 cm, jeans 98 cm, striped towel 70 cm, sock 30 cm; slot cloth recolours (whites / colours); states wet (darker, drips) and folded (a folded stack instead)",
    category: "furniture",
    tags: ["laundry", "clothes", "shirt", "trousers", "jeans", "towel", "sock", "garment", "washing", "tailor"],
    variants: ["shirt", "trousers", "towel", "sock"],
    slots: { cloth: "fabric.light", trim: "plastic.white" },
    anchors: ["hang", "top"],
    states: {
      wet: wetState,
      folded: {
        desc: "folded flat on y = 0 instead of hanging",
        default: false,
        apply: (obj, v) => {
          for (const [n, on] of [["hanging", !v], ["folded", !!v]]) {
            const o = obj.getObjectByName(n);
            if (!o) continue;
            o.visible = on;
            o.scale.setScalar(on ? 1 : 1e-4);
          }
        }
      }
    },
    gallery: {
      trousers: { variant: "trousers" },
      towel: { variant: "towel" },
      towelWet: { variant: "towel", state: { wet: true } },
      sock: { variant: "sock" },
      folded: { state: { folded: true } },
      trousersFolded: { variant: "trousers", state: { folded: true } }
    },
    build(c) {
      const b = c.b;
      const kind = c.variant;
      const [l0, t0] = GARMENT_LOOK[kind];
      const look = c.m("cloth", l0);
      const trim = c.m("trim", t0);
      const Hs = { shirt: 0.72, trousers: 0.98, towel: 0.7, sock: 0.3 };
      const H = Hs[kind] + (kind === "sock" ? 6e-3 : 0.022);
      const hg = b.part("hanging");
      garment(hg.at({ p: [0, H, 0] }), kind, look, trim, c.seed % 7, kind === "shirt" ? 0.12 : 0);
      const chrome = "metal.chrome";
      const wood = "wood.mid";
      let hangY = H + 0.104;
      const hook = (y0) => {
        const pts = [[0, y0, 0], [0, H + 0.05, 0]];
        for (let i = 0; i <= 12; i++) {
          const a = -PI / 2 + i / 12 * PI * 1.65;
          pts.push([0.026 * Math.cos(a), H + 0.077 + 0.026 * Math.sin(a), 0]);
        }
        hg.add(sweep(pts, 24e-4, { seg: 30, radial: 6, caps: true }), chrome);
      };
      if (kind === "shirt") {
        hook(H - 0.01);
        hg.add(rbox(0.028, 0.02, 0.02, 6e-3), wood, { p: [0, H + 4e-3, 0] });
      } else if (kind === "trousers") {
        hg.add(rod([-0.22, H + 0.04, 0], [0.22, H + 0.04, 0], 4e-3, 4e-3, 8), chrome);
        for (const s of [-1, 1]) {
          hg.add(rod([s * 0.15, H + 0.04, 0], [s * 0.15, H + 0.012, 0], 3e-3, 3e-3, 6), chrome);
          for (const z of [-1, 1]) hg.add(rbox(0.026, 0.04, 5e-3, 2e-3), "plastic.dark", { p: [s * 0.15, H - 2e-3, z * 0.0155] });
          hg.add(rbox(0.026, 8e-3, 0.036, 3e-3), "plastic.dark", { p: [s * 0.15, H + 0.016, 0] });
        }
        hook(H + 0.04);
      } else if (kind === "towel") {
        hg.add(rod([-0.23, H + 8e-3, 0], [0.23, H + 8e-3, 0], 8e-3, 8e-3, 10), wood);
        for (const s of [-1, 1]) hg.add(rod([s * 0.23, H + 8e-3, 0], [0, H + 0.05, 0], 7e-3, 7e-3, 8), wood);
        hook(H + 0.05);
      } else {
        for (const z of [-1, 1]) hg.add(rbox(0.014, 0.075, 7e-3, 25e-4), wood, { p: [0, H + 0.012, z * 0.0105] });
        hg.add(torus(6e-3, 15e-4, 4, 10), chrome, { p: [0, H + 0.02, 0], r: [0, PI / 2, 0] });
        hangY = H + 0.05;
      }
      drips(hg, kind === "sock" ? [[0.16, 0.012, 0.012], [0.1, 8e-3, 0.03]] : [[0.05, 0.012, 0.045], [-0.1, 8e-3, 0.07], [0.15, 0.011, 0.05], [-0.18, 8e-3, 0.09]], [0.02, 1e-3, 0.08], kind === "sock" ? 0.12 : 0.3);
      hg.mark("hang", [0, hangY, 0]);
      const fd = b.part("folded");
      const [fw, fdp] = kind === "sock" ? [0.11, 0.07] : kind === "towel" ? [0.3, 0.22] : kind === "trousers" ? [0.28, 0.36] : [0.3, 0.24];
      const fh = kind === "sock" ? 0.032 : 0.054;
      const lt = fh / 3;
      const fdark = M(shadeHex(look, 0.8), "cloth");
      for (let i = 0; i < 3; i++) {
        const g = rboxN(fw - i * 6e-3, lt * 1.02, fdp - i * 8e-3, lt * 0.48, 4, 1, 4);
        deform(g, (q) => q.y += 2e-3 * Math.sin(q.x * 30 + i) * Math.cos(q.z * 20));
        fd.add(g, i === 1 ? fdark : look, { p: [(i - 1) * 3e-3, lt * (i + 0.5), (1 - i) * 3e-3] });
      }
      const top = fh;
      if (kind === "shirt") {
        fd.add(torus(0.055, 9e-3, 6, 16, PI).scale(1, 1, 0.8), M(shadeHex(look, 1.04), "cloth"), { p: [0, top + 1e-3, -fdp / 2 + 0.065], r: [PI / 2, 0, PI] });
        for (const s of [-1, 1]) fd.add(extrude(roundShape([[0, 0], [s * 0.06, 0], [s * 0.02, -0.05]], 5e-3, 1), 5e-3, { bevel: 15e-4, bevelSegs: 1 }), M(shadeHex(look, 1.04), "cloth"), { p: [s * 4e-3, top + 1e-3, -fdp / 2 + 0.065], r: [-PI / 2, 0, 0] });
        fd.add(rbox(0.024, 3e-3, fdp * 0.5, 1e-3), fdark, { p: [0, top + 15e-4, 0.03] });
        for (let i = 0; i < 3; i++) fd.add(cyl(6e-3, 3e-3, 8), trim, { p: [0, top + 2e-3, -0.01 + i * 0.045] });
      } else if (kind === "towel") {
        for (const z of [-fdp / 2 + 0.04, fdp / 2 - 0.04]) fd.add(rbox(fw + 4e-3, fh * 0.98, 0.035, 8e-3), trim, { p: [0, fh / 2, z] });
      } else if (kind === "trousers") {
        fd.add(rbox(fw - 0.01, 6e-3, 0.05, 2e-3), fdark, { p: [0, top + 2e-3, -fdp / 2 + 0.03] });
        fd.add(cyl(8e-3, 4e-3, 10), trim, { p: [0, top + 4e-3, -fdp / 2 + 0.03] });
      } else {
        fd.add(rbox(fw * 0.4, 4e-3, fdp + 4e-3, 15e-4), trim, { p: [fw * 0.25, top - 1e-3, 0] });
      }
      fd.mark("folded", [0, top, 0]);
      b.mark("top", [0, H, 0]);
    }
  },
  sewingMachine: {
    desc: "Sewing machine 42 x 32 x 20 cm: vintage black-and-gold (or modern white) cast body with bed, pillar, arm and head, handwheel on the right (part handwheel), needle bar with presser foot (part needleBar), chrome needle plate, spool pin with a thread spool. States stitch 0..1 (needle down), fabric (cloth under the foot). Anchors needle (needle tip), bed (needle plate), handwheel",
    category: "furniture",
    tags: ["sewing machine", "tailor", "sew", "stitch", "seamstress", "fabric", "craft", "tailor fitting"],
    variants: ["vintage", "modern"],
    slots: { body: "lacquer.black", decal: "metal.gold", base: "wood.dark", chrome: "metal.chrome", thread: "fabric.primary", fabric: "fabric.secondary" },
    anchors: ["needle", "bed", "handwheel"],
    budget: "medium",
    states: {
      stitch: {
        desc: "needle bar travel 0 (up) .. 1 (down through the fabric); animate for sewing",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          var _a;
          const n = obj.getObjectByName("needleBar");
          if (n) n.position.y = ((_a = n.userData).y0 ?? (_a.y0 = n.position.y)) - 0.014 * Number(v);
          const w = obj.getObjectByName("handwheel");
          if (w) w.rotation.x = Number(v) * PI;
        }
      },
      fabric: { desc: "a piece of fabric under the presser foot", default: true, apply: (obj, v) => vis(obj, "fabric", !!v) }
    },
    gallery: { modern: { variant: "modern", state: { fabric: false } } },
    build(c) {
      const b = c.b;
      const modern = c.variant === "modern";
      const body = modern ? c.m("body", "plastic.white") : c.overridden("body") ? c.m("body") : M(2894899, "lacquer");
      const decal = c.m("decal", modern ? "plastic.secondary" : void 0);
      const chrome = c.m("chrome");
      const base = modern ? 0 : 0.035;
      if (!modern) wbx(b, 0.44, base, 0.22, c.m("base"), [0, base / 2, 0], "x", 8e-3, 4);
      const bedH = 0.04;
      const by = base + bedH;
      bx(b, 0.4, bedH, 0.18, body, [0, base + bedH / 2, 0], 0.012);
      const prof = [
        [0.06, 0],
        [0.17, 0],
        [0.17, 0.17],
        [0.15, 0.2],
        [-0.15, 0.2],
        [-0.17, 0.18],
        [-0.17, 0.09],
        [-0.1, 0.09],
        [-0.1, 0.12],
        [0.06, 0.12]
      ];
      const arm = extrude(roundShape(prof, [0.01, 0.01, 0.03, 0.03, 0.03, 0.02, 0.01, 0.01, 0.03, 0.03], 3), 0.09, { bevel: 0.01, bevelSegs: 2, curveSegs: 6 });
      b.add(arm, body, { p: [0, by, -0.02] });
      if (!modern) {
        strip(b, 0.22, 5e-3, decal, [-0, by + 0.185, 0.0352]);
        strip(b, 0.22, 5e-3, decal, [-0, by + 0.135, 0.0352]);
        strip(b, 5e-3, 0.1, decal, [0.13, by + 0.07, 0.0352]);
        labelPlate(b.at({ p: [0, by + 0.16, 0.0362] }), { w: 0.1, h: 0.02, text: "SEWMASTER", bg: "#2c2c33", fg: "#e9b949", plate: false });
        const swirl = (cx, cy, r, z, dir) => {
          const pts = [];
          for (let i = 0; i <= 18; i++) {
            const t = i / 18;
            const a = dir * t * 2.6 * PI;
            const rr = r * (1 - 0.8 * t);
            pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, z]);
          }
          b.add(sweep(pts, (t) => 16e-4 * (1 - 0.6 * t), { seg: 24, radial: 4 }), decal);
          b.add(sweep([[cx + r, cy, z], [cx + r * 1.6, cy - r * 0.9, z], [cx + r * 1.2, cy - r * 2, z]], 12e-4, { seg: 8, radial: 4 }), decal);
        };
        for (const [z, m] of [[0.0362, 1], [-0.0762, -1]]) {
          swirl(0.115, by + 0.075, 0.022, z, m);
          swirl(0.13, by + 0.035, 0.014, z, -m);
          swirl(-0.13, by + 0.17, 0.016, z, m);
          if (z < 0) {
            for (const yy of [0.185, 0.135]) strip(b, 0.22, 5e-3, decal, [0, by + yy, z]);
          }
        }
      } else {
        bx(b, 0.1, 0.05, 6e-3, M(1054236, "gloss"), [0.08, by + 0.15, 0.036], 4e-3);
        b.add(rbox(0.07, 0.026, 2e-3, 2e-3), "glow.screen", { p: [0.08, by + 0.15, 0.0395] });
        strip(b, 0.3, 0.01, decal, [-0, by + 0.195, 0.0352]);
        for (let i = 0; i < 3; i++) button(b.at({ p: [0.04 + i * 0.03, by + 0.105, 0.035] }), { r: 6e-3, look: decal, ring: false, name: `btn${i}` });
        b.add(rbox(0.04, 3e-3, 0.03, 12e-4), M(16773590, "glow"), { p: [-0.08, by + 0.1185, -0.012] });
        b.add(disc(0.035, 20).scale(1, 1, 0.8), M(16773590, "lit"), { p: [-0.12, by + 35e-4, 0.02] });
      }
      b.add(rbox(0.08, 3e-3, 0.07, 12e-4), chrome, { p: [-0.135, by + 12e-4, 0.02] });
      for (const x of [-0.145, -0.125]) b.add(rbox(4e-3, 15e-4, 0.02, 6e-4), "metal.dark", { p: [x, by + 3e-3, 0.02] });
      b.mark("bed", [-0.135, by + 3e-3, 0.02]);
      const nb = b.part("needleBar", { p: [-0.135, by + 0.09, 0.02] });
      nb.add(rod([0, 0, 0], [0, 0.05, 0], 35e-4, 35e-4, 8), chrome);
      nb.add(rbox(0.012, 0.012, 0.012, 3e-3), chrome, { p: [0, 2e-3, 0] });
      nb.add(rod([0, -2e-3, 0], [0, -0.06, 0], 9e-4, 6e-4, 6), chrome);
      nb.mark("needle", [0, -0.06, 0]);
      b.add(rod([-0.122, by + 0.02, 0.01], [-0.122, by + 0.14, 0.01], 3e-3, 3e-3, 8), chrome);
      b.add(rbox(0.012, 4e-3, 0.026, 15e-4), chrome, { p: [-0.13, by + 0.012, 0.022] });
      if (modern) axleWheel(b, [0.19, by + 0.15, 0], { r: 0.05, width: 0.022, tyre: "plastic.grey", hub: chrome, spokes: "metal.dark", name: "handwheel" });
      else wheel(b.at({ p: [0.19, by + 0.15, -0] }), { r: 0.05, width: 0.022, style: "valve", look: chrome, rim: chrome, name: "handwheel" });
      b.mark("handwheel", [0.2, by + 0.15, 0]);
      b.add(rod([0.07, by + 0.2, -0], [0.07, by + 0.27, -0], 25e-4, 25e-4, 6), chrome);
      b.add(lathe([[0, 0], [0.016, 0], [0.016, 4e-3], [0.012, 6e-3], [0.012, 0.034], [0.016, 0.036], [0.016, 0.04], [0, 0.04]], 20, 40), c.m("thread"), { p: [0.07, by + 0.205, 0] });
      b.add(sweep([[0.07, by + 0.24, 0], [-0.02, by + 0.215, 0.03], [-0.12, by + 0.2, 0.04], [-0.135, by + 0.12, 0.03]], 8e-4, { seg: 20, radial: 3 }), c.m("thread"));
      const fb = b.part("fabric");
      fb.add(deform(rboxN(0.2, 3e-3, 0.13, 1e-3, 6, 1, 4), (p) => p.y += 4e-3 * Math.sin(p.x * 30)), doubleSided(c.m("fabric")), { p: [-0.1, by + 6e-3, 0.012], r: [0, 0.15, 0] });
    }
  },
  fittingStand: {
    desc: "Tailor fitting pedestal: round (or octagonal) platform 70 cm wide, 22 cm high with a carpeted velvet top, wooden skirt and brass band, standing in a 96 cm lower step tier (11 cm, carpet tread, brass nosing); salon variant adds a 1.8 m three-panel mirror behind and a brass grab pole. Anchors standOn (top centre), top",
    category: "furniture",
    tags: ["fitting stand", "pedestal", "tailor", "platform", "podium", "dress fitting", "boutique", "plinth"],
    variants: ["round", "octagon", "salon"],
    slots: { top: "fabric.velvet", wood: "wood.dark", trim: "metal.brass" },
    anchors: ["standOn", "top"],
    gallery: { octagon: { variant: "octagon" }, salon: { variant: "salon" } },
    build(c) {
      const b = c.b;
      const seg = c.variant === "octagon" ? 8 : 48;
      const R = 0.35;
      const H = 0.22;
      const wood = c.m("wood");
      const g = lathe([[0, 0], [R - 0.01, 0], [R, 0.012], [R, H - 0.03], [R - 0.012, H - 0.018], [0, H - 0.018]], seg, 40, PI / seg);
      tint(g, (x, y, z) => 0.92 + 0.08 * Math.sin(Math.atan2(z, x) * 30 + y * 40));
      b.add(g, wood);
      b.add(lathe([[R - 4e-3, 0.15], [R + 4e-3, 0.152], [R + 4e-3, 0.164], [R - 4e-3, 0.166]], seg, 40, PI / seg), c.m("trim"));
      b.add(lathe([[0, H - 0.02], [R - 0.016, H - 0.02], [R - 0.012, H - 8e-3], [R - 0.022, H], [0, H]], seg, 40, PI / seg), c.m("top"));
      b.add(lathe([[R - 0.014, H - 0.02], [R + 2e-3, H - 0.022], [R + 2e-3, H - 0.012], [R - 0.014, H - 0.01]], seg, 40, PI / seg), c.m("trim"));
      const RS = R + 0.13;
      const HS = 0.11;
      const sg = lathe([[R - 0.03, 0], [RS - 0.01, 0], [RS, 0.01], [RS, HS - 0.016], [RS - 0.012, HS - 0.012], [R - 0.03, HS - 0.012]], seg, 40, PI / seg);
      tint(sg, (x, y, z) => 0.9 + 0.08 * Math.sin(Math.atan2(z, x) * 36 + y * 40));
      b.add(sg, wood);
      b.add(lathe([[R - 0.02, HS - 0.014], [RS - 0.016, HS - 0.014], [RS - 0.012, HS - 4e-3], [RS - 0.022, HS], [R - 0.02, HS]], seg, 40, PI / seg), c.m("top"));
      b.add(lathe([[RS - 0.014, HS - 0.016], [RS + 3e-3, HS - 0.018], [RS + 3e-3, HS - 6e-3], [RS - 0.014, HS - 4e-3]], seg, 40, PI / seg), c.m("trim"));
      b.add(lathe([[RS - 4e-3, 0.03], [RS + 4e-3, 0.032], [RS + 4e-3, 0.044], [RS - 4e-3, 0.046]], seg, 40, PI / seg), c.m("trim"));
      if (c.variant === "salon") {
        const mh = 1.8;
        const mw = 0.5;
        const frameL = c.m("wood");
        const glass = M(14083822, "chrome");
        const panel = (x, z, ry) => {
          const f = b.at({ p: [x, 0, z], r: [0, ry, 0] });
          f.add(rbox(mw, mh, 0.03, 0.01), frameL, { p: [0, 0.06 + mh / 2, 0] });
          f.add(rbox(mw - 0.06, mh - 0.06, 4e-3, 2e-3), glass, { p: [0, 0.06 + mh / 2, 0.016] });
          const mg = f.mesh("mirror", new PlaneGeometry(mw - 0.07, mh - 0.07), "paint.white", { p: [0, 0.06 + mh / 2, 0.0185] });
          mg.material = mirrorMat();
          mg.receiveShadow = false;
          f.add(rbox(mw * 0.9, 0.04, 0.012, 4e-3), c.m("trim"), { p: [0, 0.06 + mh - 0.06, 0.02] });
          f.add(rbox(mw - 0.08, 0.04, 0.05, 0.012), frameL, { p: [0, 0.05, 0] });
          for (const sx of [-1, 1]) for (const sz of [-1, 1]) f.add(sphere(0.026, 12, 8).scale(1, 0.8, 1), frameL, { p: [sx * (mw / 2 - 0.06), 0.022, sz * 0.07] });
          for (const sx of [-1, 1]) f.add(rbox(0.05, 0.035, 0.18, 0.012), frameL, { p: [sx * (mw / 2 - 0.06), 0.04, 0] });
        };
        const zb = -R - 0.25;
        panel(0, zb, 0);
        const wa = 0.6;
        for (const s of [-1, 1]) panel(s * (mw / 2 + Math.cos(wa) * mw / 2 + 0.01), zb + Math.sin(wa) * mw / 2 + 0.01, -s * wa);
        const px = -R * 0.68;
        const pz = -R * 0.4;
        b.add(cyl(0.035, 0.012, 16), c.m("trim"), { p: [px, H, pz] });
        b.add(rod([px, H, pz], [px, H + 1.05, pz], 0.014, 0.014, 12), c.m("trim"));
        b.add(sphere(0.026, 14, 10), c.m("trim"), { p: [px, H + 1.07, pz] });
      }
      b.mark("standOn", [0, H, 0]);
      b.mark("top", [0, H, 0]);
    }
  },
  clothBolt: {
    desc: "Bolt of fabric: 90 cm roll on a cardboard tube (or a 60 cm flat board bolt) with the loose end draped to the floor in broad soft folds; six colours (red, teal, yellow, navy, denim, velvet) or sharp 2 cm red gingham; slot fabric recolours. Anchors top, edge (loose end)",
    category: "furniture",
    tags: ["cloth bolt", "fabric", "textile", "roll", "tailor", "haberdashery", "sewing", "upholstery"],
    variants: ["red", "teal", "yellow", "navy", "denim", "velvet", "gingham", "board"],
    slots: { fabric: "fabric.primary", core: "cardboard" },
    anchors: ["top", "edge"],
    gallery: {
      teal: { variant: "teal" },
      yellow: { variant: "yellow" },
      navy: { variant: "navy" },
      denim: { variant: "denim" },
      velvet: { variant: "velvet" },
      gingham: { variant: "gingham" },
      board: { variant: "board", slots: { fabric: "fabric.secondary" } }
    },
    build(c) {
      const b = c.b;
      const COL = { red: "fabric.primary", teal: "fabric.secondary", yellow: "fabric.accent", navy: "fabric.dark", denim: "fabric.denim", velvet: "fabric.velvet", gingham: "fabric.light", board: "fabric.primary" };
      const look = c.m("fabric", COL[c.variant] ?? "fabric.primary");
      const gingham = c.variant === "gingham";
      const board = c.variant === "board";
      const cell = 0.02;
      const checks = (nu, nv) => texMat(`gingham${nu}x${nv}`, nu, nv, (u, v) => {
        const a = Math.floor(u * nu) % 2;
        const bb = Math.floor(v * nv) % 2;
        return a && bb ? [0.72, 0.1, 0.14] : a || bb ? [0.93, 0.55, 0.57] : [0.98, 0.97, 0.95];
      }, 0, 0.95, true);
      const L = board ? 0.6 : 0.9;
      const R = 0.07;
      const denim = c.variant === "denim" && !c.overridden("fabric");
      const velvet = c.variant === "velvet";
      const twill = (nu, nv) => texMat(`twill${nu}x${nv}`, nu * 4, nv * 4, (u, v) => {
        const k = (Math.floor(u * nu * 4) + Math.floor(v * nv * 4)) % 4;
        const hx = tokenColor("fabric.denim").getHex();
        const f = (k < 2 ? 1.12 : 0.84) / 255;
        return [(hx >> 16 & 255) * f, (hx >> 8 & 255) * f, (hx & 255) * f];
      }, 0, 0.95);
      const patterned = gingham || denim;
      const pat = (nu, nv) => gingham ? checks(nu, nv) : twill(nu, nv);
      const sheen = (g, cy) => {
        if (velvet) tint(g, (x, y, z) => 0.62 + 0.55 * Math.pow(Math.max(0, (Math.atan2(y - cy, z) + 0.2) / PI + 0.5), 2.2));
        return g;
      };
      const endLook = gingham ? M(13130336, "cloth") : M(shadeHex(look, 0.8), "cloth");
      const darkEnd = gingham ? M(9312802, "cloth") : M(shadeHex(look, 0.45), "cloth");
      let prof = [];
      let topY;
      let x0;
      const dropToFloor = (z, y) => {
        const fr = 0.04;
        const n = Math.max(2, Math.round((y - fr) / 0.02));
        for (let i = 1; i <= n; i++) prof.push([z + 4e-3 * Math.sin(i / n * PI), y - (y - fr - 3e-3) * i / n]);
        for (let i = 1; i <= 6; i++) {
          const a = i / 6 * (PI / 2);
          prof.push([z + fr - fr * Math.cos(a), 3e-3 + fr - fr * Math.sin(a)]);
        }
      };
      if (board) {
        const T = 0.065;
        const Dd = 0.22;
        const g = gridGeo(24, 16, (u, v) => {
          const a = -v * TAU;
          const [sx, sy] = sqPt(a, Dd / 2, T / 2, 6);
          return [(u - 0.5) * L, T / 2 + sy, sx];
        });
        if (patterned) b.mesh("boltCloth", g, pat(30, 12));
        else b.add(sheen(g, T / 2), look);
        const outline = (hz, hy) => {
          const pts = [];
          for (let i = 0; i < 40; i++) pts.push(sqPt(i / 40 * TAU, hz, hy, 6));
          return pts;
        };
        const sh = new Shape();
        outline(Dd / 2 + 4e-4, T / 2 + 4e-4).forEach(([x, y], i) => i ? sh.lineTo(x, y) : sh.moveTo(x, y));
        for (const s of [-1, 1]) {
          b.add(extrude(sh, 3e-3, { bevel: 0 }).translate(0, 0, -3e-3).rotateY(s * PI / 2), endLook, { p: [s * (L / 2 + 15e-4), T / 2, 0] });
          for (const k of [0.82, 0.62, 0.42]) {
            const ring = new Shape();
            outline(Dd / 2 * k + 1e-3, T / 2 * k + 1e-3).forEach(([x, y], i) => i ? ring.lineTo(x, y) : ring.moveTo(x, y));
            const hole = new Shape();
            outline(Dd / 2 * k - 1e-3, T / 2 * k - 1e-3).forEach(([x, y], i) => i ? hole.lineTo(x, y) : hole.moveTo(x, y));
            ring.holes.push(hole);
            b.add(extrude(ring, 8e-4, { bevel: 0 }).rotateY(s * PI / 2), darkEnd, { p: [s * (L / 2 + 15e-4), T / 2, 0] });
          }
          b.add(rbox(0.03, 6e-3, Dd - 0.01, 25e-4), c.m("core"), { p: [s * (L / 2), T / 2, 0] });
        }
        const zt = Dd / 2 - 0.012;
        for (let i = 0; i <= 6; i++) {
          const t = i / 6;
          prof.push([-Dd / 2 + 0.03 + (zt + Dd / 2 - 0.03) * t, T + 6e-4 + 12e-4 * t]);
        }
        for (let i = 1; i <= 5; i++) {
          const a = i / 5 * (PI / 2);
          prof.push([zt + Math.sin(a) * 0.0145, T - 0.0125 + Math.cos(a) * 0.0145]);
        }
        dropToFloor(zt + 0.0145, T - 0.0125);
        topY = T;
        x0 = L - 0.06;
      } else {
        const g = gridGeo(40, 32, (u, v) => {
          const a = -v * TAU;
          return [(u - 0.5) * L, R + Math.sin(a) * R, Math.cos(a) * R];
        });
        if (patterned) b.mesh("boltCloth", g, pat(45, 22));
        else b.add(sheen(g, R), look);
        for (const s of [-1, 1]) {
          b.add(cyl(R + 8e-4, 3e-3, 40).translate(0, -3e-3, 0).rotateZ(-s * PI / 2), endLook, { p: [s * (L / 2 + 15e-4), R, 0] });
          for (const rr of [0.036, 0.05, 0.062]) {
            const ring = new RingGeometry(rr - 11e-4, rr + 11e-4, 40);
            ring.deleteAttribute("uv");
            b.add(ring.rotateY(s * PI / 2), darkEnd, { p: [s * (L / 2 + 19e-4), R, 0] });
          }
          b.add(cyl(0.022, 0.06, 20).translate(0, -0.03, 0).rotateZ(PI / 2), c.m("core"), { p: [s * (L / 2 - 6e-3), R, 0] });
          b.add(cyl(0.0165, 4e-3, 16).translate(0, -2e-3, 0).rotateZ(PI / 2), M(3812382, "matte"), { p: [s * (L / 2 + 0.023), R, 0] });
        }
        const nArc = 14;
        for (let i = 0; i <= nArc; i++) {
          const t = i / nArc;
          const a = PI * 0.8 - t * PI * 0.8;
          const rr = R + 8e-4 + 24e-4 * Math.min(1, t * 2);
          prof.push([Math.cos(a) * rr, R + Math.sin(a) * rr]);
        }
        dropToFloor(R + 32e-4, R);
        topY = 2 * R;
        x0 = L - 0.06;
      }
      const nFloor = 10;
      const zF = prof[prof.length - 1][0];
      for (let i = 1; i <= nFloor; i++) prof.push([zF + i * 0.026, 3e-3]);
      const nProf = prof.length - 1;
      const sheet = gridGeo(28, nProf, (u, v) => {
        const k = Math.round(v * nProf);
        const [z, y] = prof[k];
        const x = (u - 0.5) * x0;
        const fl = Math.max(0, (k - (nProf - nFloor)) / nFloor);
        const fold = fl * (0.5 + 0.5 * Math.sin(u * PI * 2.6 + 0.6)) * 0.022 * Math.min(1, fl * 3);
        const edge = Math.pow(fl, 3) * (0.012 * Math.sin(u * PI * 3.3 + 1) + 6e-3 * Math.sin(u * PI * 7.1 + 2));
        return [x, y + fold, z + fl * 0.01 * Math.sin(u * PI * 2.6) + edge];
      });
      if (patterned) {
        const m = b.mesh("looseEnd", sheet, pat(Math.round(x0 / cell), Math.round(nProf * 0.026 / cell)));
        m.material = m.material.clone();
        m.material.side = DoubleSide;
      } else b.add(sheen(sheet, R), doubleSided(look));
      b.mark("top", [0, topY, 0]);
      b.mark("edge", [0, 4e-3, prof[nProf][0]]);
    }
  }
};
function mirrorMat() {
  return texMat("mirror", 32, 64, (u, v) => {
    const base = mixc([0.5, 0.55, 0.58], [0.82, 0.88, 0.92], v);
    const d = u * 0.6 + v - 0.8;
    const st = Math.exp(-(d * d) / 4e-3) * 0.12 + Math.exp(-((d - 0.18) * (d - 0.18)) / 15e-4) * 0.08;
    return [(base[0] + st) * 0.8, (base[1] + st) * 0.8, (base[2] + st) * 0.8];
  }, 0.6, 0.08);
}
function drape(w, h, folds, depth, seed, tie = 0) {
  const nu = Math.max(16, folds * 6);
  const g = surface(
    nu,
    10,
    (u, v) => {
      let x = u * w;
      const y = -v * h;
      if (tie > 0) {
        const k = Math.exp(-Math.pow((v - 0.6) / 0.22, 2));
        x *= 1 - tie * k * 0.7;
      }
      const fl = Math.max(0, (v - 0.75) / 0.25);
      x *= 1 + 0.15 * fl * fl;
      const jit = 0.7 + 0.6 * noise3(u * folds * 0.9, 0.3, seed * 1.7, seed + 5);
      const bunch = tie > 0 ? 1 + 1.4 * tie * Math.exp(-Math.pow((v - 0.6) / 0.3, 2)) : 1;
      const z = depth * jit * bunch * Math.sin(u * folds * TAU + seed + 0.6 * noise3(u * 3, v * 2, seed, 1)) * (1 + 0.6 * v) + 0.015 * noise3(u * 4, v * 3, seed, seed);
      return [x, y, z];
    },
    { flip: true }
  );
  tint(g, (x, y, z) => (0.8 + 0.2 * Math.max(0, Math.min(1, z / depth * 0.5 + 0.5))) * (x > w * 0.975 ? 0.62 : 1));
  return g;
}
function clockHands(obj, hours) {
  const h = (hours % 12 + 12) % 12;
  const m = h % 1 * 60;
  const set = (n, a) => {
    const o = obj.getObjectByName(n);
    if (o) o.rotation.z = -a;
  };
  set("hourHand", h / 12 * TAU);
  set("minuteHand", m / 60 * TAU);
  set("secondHand", m * 60 % 60 / 60 * TAU + 0.6);
}
const partC = {
  fireplace: {
    desc: "Fireplace 1.4 x 1.2 x 0.45 m (back on z = 0): stone, brick or painted surround with a wooden mantel shelf, sooty firebox with logs, grate and flames (part fire), stone hearth. State lit (layered flames + glowing ember bed). Mantel with a two-step moulding, candlesticks and a clock. Anchors fire, light (warm point-light position), top (mantel), hearth",
    category: "furniture",
    tags: ["fireplace", "hearth", "mantel", "fire", "living room", "cozy", "cabin", "christmas", "chimney"],
    variants: ["stone", "brick", "white"],
    slots: { surround: "stone.light", mantel: "wood.dark", hearth: "stone.dark", soot: "metal.iron", log: "bark" },
    anchors: ["fire", "top", "hearth", "light"],
    states: {
      lit: {
        desc: "fire burning",
        default: true,
        apply: (obj, v) => {
          vis(obj, "fire", !!v);
          swapLook(obj, "embers", !!v);
        }
      }
    },
    gallery: { brick: { variant: "brick" }, white: { variant: "white", state: { lit: false } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const W = 1.4;
      const H = 1.12;
      const D = 0.4;
      const surround = c.m("surround", v === "brick" ? "stone.brick" : v === "white" ? "paint.white" : void 0);
      const soot = c.m("soot");
      const ow = 0.72;
      const oh = 0.66;
      const hy = 0.08;
      bx(b, W + 0.2, hy, D + 0.3, c.m("hearth"), [0, hy / 2, (D + 0.3) / 2], 0.012);
      b.mark("hearth", [0, hy, D + 0.1]);
      const z = D / 2;
      if (v === "white") {
        for (const s of [-1, 1]) {
          bx(b, (W - ow) / 2, H - hy, D, surround, [s * (ow / 2 + (W - ow) / 4), hy + (H - hy) / 2, z], 0.012);
          bx(b, 0.09, H - hy - 0.12, 0.03, surround, [s * (ow / 2 + 0.12), hy + (H - hy - 0.12) / 2 + 0.04, D + 0.012], 0.01);
        }
        bx(b, ow + 0.01, H - hy - oh, D, surround, [0, hy + oh + (H - hy - oh) / 2, z], 0.012);
        bx(b, ow * 0.7, 0.1, 0.03, surround, [0, hy + oh + 0.17, D + 0.012], 0.01);
      } else {
        const rows = v === "brick" ? 14 : 7;
        const rh = (H - hy) / rows;
        for (let r = 0; r < rows; r++) {
          const y = hy + rh * (r + 0.5);
          const inOpen = y < hy + oh;
          const segs = inOpen ? [[-W / 2, -ow / 2], [ow / 2, W / 2]] : [[-W / 2, W / 2]];
          for (const [x0, x1] of segs) {
            const bw = v === "brick" ? 0.22 : 0.3;
            const off = r % 2 ? bw / 2 : 0;
            let x = x0;
            let k = 0;
            while (x < x1 - 0.01) {
              let xe = Math.min(x1, x0 + (k + 1) * bw - off);
              if (x1 - xe < bw * 0.3) xe = x1;
              const ww = xe - x;
              const outer2 = Math.abs(xe) > W / 2 - 1e-3 || Math.abs(x) > W / 2 - 1e-3;
              const cuts = !outer2 ? [D] : r % 2 ? [D * 0.25, D * 0.5, D * 0.25] : [D * 0.5, D * 0.5];
              let zc = z - D / 2;
              cuts.forEach((dd, ci) => {
                const f = 0.88 + 0.14 * noise3(x * 9, y * 9 + ci, r, 3);
                const g = rbox(ww - 0.01, rh - 0.01, dd - (cuts.length > 1 ? 0.01 : 0), v === "brick" ? 6e-3 : 0.018);
                tint(g, () => f);
                b.add(g, surround, { p: [(x + xe) / 2, y, zc + dd / 2 + (v === "stone" ? (noise3(x * 5, y * 5, 1, 1) - 0.5) * 0.02 : 0)] });
                zc += dd;
              });
              x = xe;
              k++;
            }
          }
        }
        const mortar = M(shadeHex("stone.light", 0.7), "matte");
        for (const s of [-1, 1]) bx(b, (W - ow) / 2 - 0.02, H - hy - 0.01, D - 0.04, mortar, [s * (ow / 2 + (W - ow) / 4), hy + (H - hy) / 2, z - 0.01], 5e-3);
        bx(b, ow + 0.02, H - hy - oh - 0.01, D - 0.04, mortar, [0, hy + oh + (H - hy - oh) / 2, z - 0.01], 5e-3);
      }
      const brick = M(8014392, "matte");
      const sootG = (g, y0, h) => tint(g, (x, y) => {
        const t = Math.min(1, Math.max(0, (y - y0) / h));
        const joint = Math.abs((y - y0) % 0.065 - 0.0325) > 0.03 ? 0.7 : 1;
        return Math.max(0.12, 1 - Math.pow(t, 0.8) * 0.9 - Math.max(0, 0.25 - Math.abs(x)) * 0.8 * t) * joint;
      });
      const backW = ow * 0.7;
      const bg = rboxN(backW, oh, 0.02, 4e-3, 4, 12, 1);
      sootG(bg, -oh / 2, oh);
      b.add(bg, brick, { p: [0, hy + oh / 2, 0.03] });
      const splay = Math.atan2((ow - backW) / 2, D - 0.06);
      const sideLen = Math.hypot((ow - backW) / 2, D - 0.06);
      for (const s of [-1, 1]) {
        const sg = rboxN(0.02, oh, sideLen, 4e-3, 1, 12, 4);
        sootG(sg, -oh / 2, oh);
        b.add(sg, brick, { p: [s * (backW / 2 + (ow - backW) / 4), hy + oh / 2, 0.03 + (D - 0.06) / 2], r: [0, s * splay, 0] });
      }
      bx(b, ow, 0.02, D - 0.02, M(1841689, "matte"), [0, hy + oh - 0.01, D / 2], 4e-3);
      bx(b, ow, 0.012, D - 0.04, M(2762276, "matte"), [0, hy + 6e-3, D / 2], 4e-3);
      const gy = hy + 0.07;
      const iron = "metal.iron";
      for (let i = 0; i < 7; i++) {
        const x = -0.24 + i * 0.08;
        b.add(rod([x, gy - 0.05, 0.12], [x, gy - 0.05, 0.3], 6e-3, 6e-3, 6), iron);
        b.add(rod([x, gy - 0.05, 0.3], [x, gy + 0.03, 0.32], 6e-3, 6e-3, 6), iron);
      }
      b.add(rod([-0.27, gy - 0.05, 0.3], [0.27, gy - 0.05, 0.3], 9e-3, 9e-3, 8), iron);
      b.add(rod([-0.27, gy + 0.03, 0.32], [0.27, gy + 0.03, 0.32], 8e-3, 8e-3, 8), iron);
      b.add(rod([-0.27, gy - 0.05, 0.12], [0.27, gy - 0.05, 0.12], 8e-3, 8e-3, 8), iron);
      for (const sx of [-1, 1]) for (const z2 of [0.12, 0.3]) b.add(rod([sx * 0.25, hy + 0.012, z2], [sx * 0.25, gy - 0.05, z2], 8e-3, 7e-3, 6), iron);
      for (const sx of [-1, 1]) b.add(sphere(0.016, 10, 8), iron, { p: [sx * 0.27, gy + 0.035, 0.32] });
      const log = c.m("log");
      const logs = [
        [[-0.24, gy - 0.01, 0.18], [0.22, gy, 0.26]],
        [[-0.2, gy, 0.28], [0.25, gy - 0.01, 0.17]],
        [[-0.08, gy + 0.06, 0.17], [0.12, gy + 0.07, 0.29]],
        [[-0.25, gy + 0.03, 0.24], [-0.02, gy + 0.09, 0.2]],
        [[0.04, gy + 0.08, 0.22], [0.24, gy + 0.03, 0.25]]
      ];
      for (const [a, e2] of logs) {
        b.add(rod(a, e2, 0.045, 0.04, 8), log);
        b.add(faceZ(cyl(0.04, 4e-3, 8)), "wood.raw", { p: e2, r: [0, Math.atan2(e2[0] - a[0], e2[2] - a[2]), 0] });
      }
      const em = b.mesh("embers", blob([0.24, 0.03, 0.1], { seed: 3, amp: 0.35, detail: 1 }), "glow.hot", { p: [0, hy + 0.025, 0.22] });
      em.userData.looks = [M(16734746, "glow"), M(3814964, "flat")];
      for (let i = 0; i < 9; i++) {
        const cm = b.mesh("embers", blob(0.022 + i % 3 * 6e-3, { seed: 10 + i, amp: 0.4, detail: 0 }), "glow.hot", { p: [-0.2 + i * 0.05, gy - 0.035 + i % 2 * 0.01, 0.16 + i * 7 % 5 * 0.03] });
        cm.userData.looks = [M(i % 2 ? 16756794 : 16738847, "glow"), M(4538428, "flat")];
      }
      const fire = b.part("fire", { p: [0, gy + 0.04, 0.23] });
      const tongue = (r, h) => lathe([[0, 0], [r * 0.6, h * 0.07], [r, h * 0.26], [r * 0.82, h * 0.5], [r * 0.38, h * 0.8], [r * 0.08, h * 0.97], [0, h]], 10, 70);
      const outer = [[-0.16, 0.05, 0.22, -0.2], [-0.05, 0.065, 0.34, 0.05], [0.07, 0.06, 0.3, -0.1], [0.18, 0.045, 0.2, 0.25]];
      for (const [x, r, h, lean] of outer) fire.add(tongue(r, h), "glow.hot", { p: [x, 0, -0.03], r: [0, 0, lean] });
      const inner = [[-0.11, 0.035, 0.15, -0.1], [0, 0.045, 0.2, 0.06], [0.12, 0.035, 0.14, 0.15]];
      for (const [x, r, h, lean] of inner) fire.add(tongue(r, h), M(16769658, "glow"), { p: [x, 0, 0.03], r: [0, 0, lean] });
      fire.add(tongue(0.02, 0.09), M(16774864, "glow"), { p: [0, 0, 0.06] });
      b.mark("fire", [0, gy + 0.1, 0.24]);
      b.mark("light", [0, gy + 0.2, 0.3]);
      const mantel = c.m("mantel");
      wbx(b, W + 0.16, 0.07, D + 0.12, mantel, [0, H + 0.035, (D + 0.12) / 2 - 0], "x", 0.012, 5);
      wbx(b, W + 0.08, 0.03, D + 0.07, mantel, [0, H - 0.015, (D + 0.07) / 2], "x", 0.01, 6, 0.9);
      wbx(b, W + 0.02, 0.025, D + 0.03, mantel, [0, H - 0.0425, (D + 0.03) / 2], "x", 8e-3, 8, 0.82);
      const mt = H + 0.07;
      for (const sx of [-1, 1]) {
        const cx = sx * (W / 2 - 0.12);
        b.add(lathe([[0, 0], [0.045, 0], [0.045, 8e-3], [0.015, 0.02], [0.012, 0.15], [0.025, 0.16], [0.012, 0.17], [0, 0.17]], 16, 40), "metal.brass", { p: [cx, mt, D / 2 + 0.08] });
        b.add(cyl(0.011, 0.12, 12), "food.vanilla", { p: [cx, mt + 0.17, D / 2 + 0.08] });
      }
      bx(b, 0.16, 0.2, 0.08, c.m("mantel"), [0, mt + 0.1, D / 2 + 0.02], 0.02);
      b.add(faceZ(cyl(0.055, 4e-3, 24)), "paint.white", { p: [0, mt + 0.115, D / 2 + 0.06] });
      b.add(torus(0.056, 5e-3, 6, 24), "metal.brass", { p: [0, mt + 0.115, D / 2 + 0.064] });
      for (const [a, l] of [[0.9, 0.035], [-1.6, 0.045]]) b.add(cbox(4e-3, l, 2e-3), "ink", { p: [Math.sin(a) * l * 0.5, mt + 0.115 + Math.cos(a) * l * 0.5, D / 2 + 0.065], r: [0, 0, -a] });
      for (const s of [-1, 1]) wbx(b, 0.08, 0.14, 0.08, mantel, [s * (W / 2 - 0.08), H - 0.07, D + 0.04], "y", 0.01, 7);
      b.mark("top", [0, H + 0.07, D / 2 + 0.06]);
    }
  },
  curtains: {
    desc: "Curtains on a rod: window pair 1.6 x 2.2 m with tie-backs, stage drapes 6 x 4 m in red velvet with a swagged valance and gold fringe, cinema wall curtain 8 x 3.6 m. Halves are parts curtainL / curtainR (pivot at the outer edge); state open 0..1 gathers them to the sides. Anchors top, centre",
    category: "furniture",
    tags: ["curtains", "drapes", "stage curtain", "cinema", "theatre", "window", "velvet", "stage", "proscenium"],
    variants: ["window", "stage", "cinema"],
    slots: { cloth: "fabric.secondary", rod: "metal.brass", trim: "metal.gold" },
    anchors: ["top", "centre"],
    states: {
      open: {
        desc: "open 0 (closed) .. 1 (gathered at the sides)",
        default: 0.6,
        range: [0, 1],
        apply: (obj, v) => {
          const s = 1 - 0.78 * Number(v);
          for (const n of ["curtainL", "curtainR"]) {
            const o = obj.getObjectByName(n);
            if (o) o.scale.x = s;
          }
          const tied = Number(v) > 0.25;
          obj.traverse((o) => {
            if (o.name === "drapeTied") o.visible = tied;
            if (o.name === "drapeLoose") o.visible = !tied;
          });
        }
      }
    },
    gallery: { stage: { variant: "stage", state: { open: 0 } }, cinema: { variant: "cinema", state: { open: 0.3 } }, closed: { state: { open: 0 } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const [W, H] = v === "stage" ? [6, 4] : v === "cinema" ? [8, 3.6] : [1.6, 2.2];
      const cloth2 = doubleSided(c.m("cloth", v === "window" ? void 0 : v === "stage" ? "fabric.velvet" : M(6956080, "velvet")));
      const rod0 = c.m("rod", v === "window" ? void 0 : "metal.dark");
      const top = H + (v === "window" ? 0.25 : 0.4);
      const z = 0.12;
      if (v === "window") {
        b.add(rod([-W / 2 - 0.15, top, z], [W / 2 + 0.15, top, z], 0.014, 0.014, 12), rod0);
        for (const s of [-1, 1]) {
          b.add(sphere(0.03, 12, 10), rod0, { p: [s * (W / 2 + 0.17), top, z] });
          b.add(rod([s * (W / 2 + 0.05), top, 0], [s * (W / 2 + 0.05), top, z], 8e-3, 8e-3, 8), rod0);
          b.add(faceZ(cyl(0.025, 0.01, 12)), rod0, { p: [s * (W / 2 + 0.05), top, 0] });
        }
        for (let i = 0; i < 16; i++) b.add(torus(0.022, 3e-3, 4, 12), rod0, { p: [-W / 2 + W * (i + 0.5) / 16, top, z], r: [0, PI / 2, 0] });
      }
      const half = W / 2 + (v === "window" ? 0.12 : 0.05);
      const folds = Math.round(half / (v === "window" ? 0.12 : 0.25));
      const dep = v === "window" ? 0.035 : 0.07;
      const ht = v === "window" ? top - 0.022 : top;
      const zL = v === "window" ? z - dep * 0.8 : z;
      const zR = v === "window" ? z + dep * 0.8 : z + dep * 1.6;
      const trackD = 0.1 + dep * 1.6;
      const zFront = z + dep * 0.8 + trackD / 2;
      if (v !== "window") bx(b, W + 0.3, 0.08, trackD, "paint.dark", [0, top + 0.04, z + dep * 0.8], 0.01);
      for (const s of [-1, 1]) {
        const p = b.part(s < 0 ? "curtainL" : "curtainR", { p: [s * (W / 2 + (v === "window" ? 0.08 : 0)), ht, s < 0 ? zL : zR] });
        const mx = (g) => s < 0 ? g : mirror(g, "x");
        if (v === "window") {
          p.part("drapeLoose").add(mx(drape(half, ht - 0.01, folds, dep, s > 0 ? 1 : 2, 0)), cloth2);
          const tp = p.part("drapeTied");
          const tie = 0.72;
          tp.add(mx(drape(half, ht - 0.01, folds, dep, s > 0 ? 1 : 2, tie)), cloth2);
          const yT = 1 - ht;
          const wT = half * (1 - tie * 0.7);
          const band = [];
          for (let i = 0; i < 20; i++) {
            const a = i / 20 * TAU;
            band.push([-s * (wT / 2 + (wT / 2 + 0.012) * Math.cos(a)), yT + 0.01 * Math.sin(a * 2), Math.sin(a) * dep * 2.2]);
          }
          tp.add(sweep(band, 7e-3, { closed: true, seg: 40, radial: 6 }), c.m("trim", "metal.brass"));
          tp.add(sphere(0.022, 10, 8).scale(1, 1.6, 1), c.m("trim", "metal.brass"), { p: [-s * 0.01, yT - 0.05, dep * 2.2] });
          const zw = -(s < 0 ? zL : zR);
          tp.add(rod([s * 4e-3, yT, zw], [s * 4e-3, yT, 0], 5e-3, 5e-3, 6), rod0);
          tp.add(faceZ(cyl(0.015, 8e-3, 10)), rod0, { p: [s * 4e-3, yT, zw] });
        } else p.add(mx(drape(half, ht - 0.01, folds, dep, s > 0 ? 1 : 2, 0)), cloth2);
        if (v !== "window") {
          const hw = half * 1.1;
          const fb = rboxN(hw, 0.05, 0.03, 8e-3, 12, 1, 1);
          tint(fb, (x) => Math.sin(x * 120) > 0 ? 1 : 0.78);
          p.add(fb, c.m("trim"), { p: [-s * hw / 2, -(ht - 0.01) + 0.07, dep * 0.4] });
          const nst = Math.round(hw / 0.05);
          for (let i = 0; i < nst; i++) p.add(cbox(0.012, 0.06, 0.012), M(shadeHex(c.slot("trim"), 0.8), "gold"), { p: [-s * (0.025 + i * 0.05), -(ht - 0.01) + 0.03, dep * 0.4] });
        }
      }
      if (v === "stage") {
        const nsw = 5;
        for (let i = 0; i < nsw; i++) {
          const x0 = -W / 2 + W * i / nsw;
          const sw = b.at({ p: [x0 + W / nsw / 2, top + 0.02, zFront + 0.025] });
          const pts = [];
          for (let k = 0; k <= 12; k++) {
            const t = k / 12;
            pts.push([(t - 0.5) * (W / nsw), -0.35 * Math.sin(t * PI), 0]);
          }
          const g = surface(12, 4, (u, vv) => {
            const p0 = pts[Math.round(u * 12)];
            return [p0[0], p0[1] * (0.3 + 0.7 * vv) - vv * 0.25, 0.04 * Math.sin(vv * PI) + 0.05 * Math.sin(u * PI)];
          }, { flip: true });
          tint(g, (x, y) => 0.8 + 0.2 * Math.sin(y * 30));
          sw.add(g, cloth2);
          sw.add(sweep(pts.map(([x, y]) => [x, y * 1 - 0.25, 0.01]), 0.02, { seg: 24, radial: 6 }), c.m("trim"));
        }
        bx(b, W + 0.3, 0.2, 0.06, cloth2, [0, top + 0.08, zFront + 0.025], 0.02);
        for (let i = 0; i <= nsw; i++) b.add(sphere(0.06, 10, 8).scale(1, 1.6, 1), c.m("trim"), { p: [-W / 2 + W * i / nsw, top - 0.1, zFront + 0.065] });
      }
      if (v === "cinema") {
        const pz = zFront + 0.035;
        bx(b, W + 0.4, 0.5, 0.07, cloth2, [0, top - 0.17, pz], 0.025);
        for (const y of [top - 0.4, top + 0.06]) b.add(rod([-W / 2 - 0.2, y, pz + 0.036], [W / 2 + 0.2, y, pz + 0.036], 0.012, 0.012, 8), c.m("trim"));
        for (const s of [-1, 1]) {
          bx(b, 0.06, 0.5, pz + 0.035, cloth2, [s * (W / 2 + 0.2 - 0.03), top - 0.17, (pz + 0.035) / 2], 0.02);
          bx(b, 0.08, 0.06, 0.09, "metal.dark", [s * (W / 2 + 0.05), top + 0.04, 0.045], 8e-3);
        }
      }
      b.mark("top", [0, top, z]);
      b.mark("centre", [0, H / 2, z]);
    }
  },
  wallClock: {
    desc: "Wall clock 32 cm (back on z = 0, bottom edge y = 0): office (black rim), kitchen (wooden rim, cream face), station (red, bold ticks); hour, minute and second hand parts pivot about +Z at the centre. State time (hours 0..12, e.g. 10.25). Anchors hands (pivot), face",
    category: "furniture",
    tags: ["clock", "wall clock", "time", "classroom", "office", "kitchen", "station", "timer"],
    variants: ["office", "kitchen", "station"],
    slots: { rim: "plastic.dark", face: "paint.white", hands: "ink", second: "paint.primary" },
    anchors: ["hands", "face"],
    states: { time: { desc: "time of day in hours on the 12 h dial", default: 10.15, range: [0, 12], apply: (obj, v) => clockHands(obj, Number(v)) } },
    gallery: { kitchen: { variant: "kitchen", state: { time: 3.5 } }, station: { variant: "station", state: { time: 7.75 } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const R = 0.16;
      const rim = c.m("rim", v === "kitchen" ? "wood.mid" : v === "station" ? "paint.primary" : void 0);
      const face = c.m("face", v === "kitchen" ? "food.vanilla" : void 0);
      const C = [0, R, 0];
      const f = b.at({ p: C, r: [PI / 2, 0, 0] });
      f.add(lathe([[R - 0.012, 0], [R, 0], [R + 4e-3, 0.02], [R, 0.04], [R - 0.012, 0.045], [R - 0.012, 0]], 48, 40).rotateX(PI), rim, { p: [0, 0.045, 0] });
      b.add(faceZ(cyl(R - 4e-3, 6e-3, 40)), rim, { p: [C[0], C[1], 0] });
      const ff = b.at({ p: [C[0], C[1], 0.012] });
      ff.add(faceZ(cyl(R - 8e-3, 4e-3, 48)), face);
      for (let i = 0; i < 60; i++) {
        const a = i / 60 * TAU;
        const big = i % 5 === 0;
        const L = big ? v === "station" ? 0.026 : 0.02 : 7e-3;
        const wd = big ? v === "station" ? 8e-3 : 5e-3 : 18e-4;
        const rr = R - 0.02 - L / 2;
        ff.add(cbox(wd, L, 15e-4), c.m("hands"), { p: [Math.sin(a) * rr, Math.cos(a) * rr, 45e-4], r: [0, 0, -a] });
      }
      if (v === "kitchen") {
        labelPlate(ff.at({ p: [0, -0.072, 45e-4] }), { w: 0.05, h: 0.011, text: "QUARTZ", bg: "#f6e7c1", fg: "#5a3825", plate: false });
        for (const [txt, a] of [["12", 0], ["3", 0.25], ["6", 0.5], ["9", 0.75]]) {
          const rr = R - 0.058;
          labelPlate(ff.at({ p: [Math.sin(a * TAU) * rr, Math.cos(a * TAU) * rr, 45e-4] }), { w: 0.036, h: 0.03, text: txt, bg: "#f6e7c1", fg: "#3a2418", plate: false, font: 'bold %spx Georgia, "Times New Roman", serif' });
        }
      }
      b.add(faceZ(cyl(R - 6e-3, 2e-3, 40)), M(14676725, "glass"), { p: [C[0], C[1], 0.038] });
      const hz = 0.012 + 6e-3;
      const hand = (name, len, w, look, dz, tail = 0.02) => {
        const p = b.part(name, { p: [C[0], C[1], hz + dz] });
        p.add(extrude(roundShape([[-w / 2, -tail], [w / 2, -tail], [w * 0.3, len], [-w * 0.3, len]], w * 0.3, 1), 15e-4, { bevel: 0 }), look);
        return p;
      };
      hand("hourHand", R * 0.5, 0.012, c.m("hands"), 0);
      hand("minuteHand", R * 0.78, 8e-3, c.m("hands"), 3e-3);
      const sh = hand("secondHand", R * 0.85, 42e-4, c.m("second"), 6e-3, 0.035);
      sh.add(faceZ(cyl(6e-3, 3e-3, 12)), c.m("second"));
      b.add(faceZ(cyl(4e-3, 0.012, 10)), "metal.brass", { p: [C[0], C[1], hz - 2e-3] });
      b.mark("hands", [C[0], C[1], hz]);
      b.mark("face", [C[0], C[1], 0.016]);
    }
  },
  whiteboard: {
    desc: "Writing board with a `surface` mesh (UVs, for drawing textures): wall whiteboard 1.8 x 1.2 m with aluminium frame, marker tray, markers and eraser; mobile whiteboard on a castered stand (1.9 m); wall chalkboard with a wooden frame and chalk ledge; A-frame chalk menu board (pub, cafe). Anchors surface (board centre, +Z out), tray",
    category: "furniture",
    tags: ["whiteboard", "chalkboard", "blackboard", "menu board", "classroom", "office", "meeting", "trivia", "darts scoreboard", "a-frame"],
    variants: ["wall", "mobile", "chalk", "menu"],
    slots: { board: "paint.white", frame: "metal.brushed", chalkboard: "paint.dark", wood: "wood.mid", marker: "plastic.primary", marker2: "plastic.secondary" },
    anchors: ["surface", "tray"],
    gallery: { mobile: { variant: "mobile" }, chalk: { variant: "chalk" }, menu: { variant: "menu" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const chalk = v === "chalk" || v === "menu";
      const boardLook = chalk ? M(shadeHex(c.slot("chalkboard"), 0.9), "matte") : c.m("board", M(16250868, "gloss"));
      const frame = chalk ? c.m("wood") : c.m("frame");
      const boardAt = (fr, W2, H2) => {
        const fw = chalk ? 0.045 : 0.025;
        fr.add(rbox(W2, H2, 0.012, 4e-3), M(11844032, "matte"), { p: [0, 0, -6e-3] });
        fr.add(rbox(W2 - 0.04, H2 - 0.04, 2e-3, 1e-3), M(9343898, "matte"), { p: [0, 0, -0.0125] });
        for (const sy of [-1, 1]) fr.add(rbox(W2 * 0.5, 0.05, 0.01, 3e-3), "metal.dark", { p: [0, sy * H2 * 0.3, -0.018] });
        for (const sy of [-1, 1]) for (const sx of [-1, 1]) fr.add(cyl(8e-3, 4e-3, 8).rotateX(PI / 2), "metal.chrome", { p: [sx * W2 * 0.2, sy * H2 * 0.3, -0.0235] });
        const s = fr.mesh("surface", new PlaneGeometry(W2 - fw * 2 + 4e-3, H2 - fw * 2 + 4e-3), boardLook, { p: [0, 0, 4e-4] });
        s.receiveShadow = true;
        for (const sy of [-1, 1]) fr.add(rbox(W2, fw, 0.022, 6e-3), frame, { p: [0, sy * (H2 / 2 - fw / 2), 4e-3] });
        for (const sx of [-1, 1]) fr.add(rbox(fw, H2 - fw * 2 + 2e-3, 0.022, 6e-3), frame, { p: [sx * (W2 / 2 - fw / 2), 0, 4e-3] });
        if (!chalk) for (const sx of [-1, 1]) for (const sy of [-1, 1]) fr.add(rbox(0.04, 0.04, 0.026, 8e-3), "plastic.grey", { p: [sx * (W2 / 2 - 0.012), sy * (H2 / 2 - 0.012), 5e-3] });
        const ty = -H2 / 2 - 0.015;
        fr.add(rbox(W2 * (chalk ? 1 : 0.6), 0.02, 0.07, 6e-3), frame, { p: [0, ty, 0.035] });
        fr.add(rbox(W2 * (chalk ? 1 : 0.6), 0.03, 8e-3, 3e-3), frame, { p: [0, ty + 0.012, 0.068] });
        if (chalk) {
          for (let i = 0; i < 3; i++) fr.add(rod([-0.2 + i * 0.07, ty + 0.017, 0.03], [-0.13 + i * 0.07, ty + 0.017, 0.045], 5e-3, 5e-3, 6), i === 1 ? "paint.accent" : "paint.white");
          fr.add(rbox(0.12, 0.03, 0.05, 8e-3), "wood.raw", { p: [0.25, ty + 0.025, 0.035] });
          fr.add(rbox(0.12, 0.012, 0.05, 4e-3), "fabric.dark", { p: [0.25, ty + 0.015, 0.035] });
        } else {
          const mk = [c.m("marker"), c.m("marker2"), "plastic.dark"];
          mk.forEach((m, i) => {
            fr.add(rod([-0.25 + i * 0.07, ty + 0.018, 0.03], [-0.25 + i * 0.07 + 0.12, ty + 0.018, 0.03], 8e-3, 8e-3, 8).rotateY(0), "plastic.white");
            fr.add(rod([-0.25 + i * 0.07 + 0.12, ty + 0.018, 0.03], [-0.25 + i * 0.07 + 0.15, ty + 0.018, 0.03], 9e-3, 9e-3, 8), m);
          });
          fr.add(rbox(0.13, 0.03, 0.05, 0.01), "plastic.dark", { p: [0.2, ty + 0.025, 0.035] });
          fr.add(rbox(0.13, 0.012, 0.05, 4e-3), "fabric.light", { p: [0.2, ty + 0.014, 0.035] });
          const stroke = (pts, look) => fr.add(sweep(pts.map(([x, y]) => [x * W2, y * H2, 22e-4]), 2e-3, { seg: Math.max(6, pts.length * 4), radial: 4, caps: "round" }), look);
          const m1 = c.m("marker");
          const m2 = c.m("marker2");
          const wav = [];
          for (let i = 0; i <= 16; i++) wav.push([-0.42 + i * 0.025, 0.33 + 0.025 * Math.sin(i * 1.9) + (i % 4 === 0 ? 0.02 : 0)]);
          stroke(wav, m1);
          stroke([[-0.42, 0.25], [0, 0.255]], m1);
          for (let k = 0; k < 3; k++) {
            const y = 0.1 - k * 0.15;
            stroke([[-0.4, y - 0.04], [-0.35, y - 0.04], [-0.35, y + 0.04], [-0.4, y + 0.04], [-0.4, y - 0.04]], "ink");
            if (k < 2) stroke([[-0.395, y], [-0.38, y - 0.03], [-0.34, y + 0.06]], m2);
            const ln = [];
            for (let i = 0; i <= 8; i++) ln.push([-0.31 + i * 0.03, y + 0.012 * Math.sin(i * 2.3 + k)]);
            stroke(ln, "ink");
          }
          stroke([[0.1, 0.25], [0.1, -0.3], [0.42, -0.3]], "ink");
          stroke([[0.12, -0.25], [0.2, -0.1], [0.27, -0.16], [0.36, 0.08], [0.4, 0.15]], m2);
          stroke([[0.36, 0.15], [0.4, 0.15], [0.4, 0.1]], m2);
        }
        fr.mark("tray", [0, ty + 0.01, 0.035]);
      };
      if (v === "wall" || v === "chalk") {
        const [W2, H2] = v === "wall" ? [1.8, 1.2] : [1.2, 0.9];
        const fr = b.at({ p: [0, 0.06 + H2 / 2, 0.025] });
        boardAt(fr, W2, H2);
        b.mark("surface", [0, 0.06 + H2 / 2, 0.0255]);
        if (v === "chalk") {
          for (let i = 1; i < 4; i++) fr.add(rbox(5e-3, H2 * 0.7, 8e-4, 2e-4), M(15263456, "matte"), { p: [-W2 / 2 + W2 * i / 4, -0.04, 12e-4] });
          fr.add(rbox(W2 * 0.86, 5e-3, 8e-4, 2e-4), M(15263456, "matte"), { p: [0, H2 * 0.3, 12e-4] });
        }
        return;
      }
      if (v === "mobile") {
        const W2 = 1.5;
        const H2 = 1;
        const cy = 1.3;
        const frm = c.m("frame");
        for (const s of [-1, 1]) {
          b.add(rod([s * (W2 / 2 + 0.05), 0.12, 0], [s * (W2 / 2 + 0.05), 1.9, 0], 0.018, 0.018, 10), frm);
          b.add(rod([s * (W2 / 2 + 0.05), 0.12, -0.3], [s * (W2 / 2 + 0.05), 0.12, 0.3], 0.018, 0.018, 10), frm);
          for (const zz of [-0.3, 0.3]) {
            const cx = s * (W2 / 2 + 0.05);
            axleWheel(b, [cx, 0.04, zz], { r: 0.04, width: 0.014, tyre: "rubber.black", hub: "metal.steel", name: `caster${s}${zz}` });
            b.add(rod([cx, 0.12, zz], [cx, 0.088, zz], 0.01, 0.01, 6), "metal.steel");
            b.add(rbox(0.032, 8e-3, 0.03, 2e-3), "metal.steel", { p: [cx, 0.088, zz] });
            for (const fx of [-1, 1]) b.add(rbox(4e-3, 0.052, 0.024, 15e-4), "metal.steel", { p: [cx + fx * 0.0125, 0.062, zz] });
          }
          b.add(rod([s * (W2 / 2 + 0.05), cy, 0], [s * (W2 / 2 - 0.01), cy, 0.022], 8e-3, 8e-3, 8), frm);
          b.add(cyl(0.022, 0.06, 10), "plastic.dark", { p: [s * (W2 / 2 + 0.05), cy - 0.03, 0] });
        }
        b.add(rod([-W2 / 2 - 0.05, 0.3, 0], [W2 / 2 + 0.05, 0.3, 0], 0.014, 0.014, 8), frm);
        const fr = b.at({ p: [0, cy, 0.03] });
        boardAt(fr, W2, H2);
        b.mark("surface", [0, cy, 0.0305]);
        return;
      }
      const W = 0.6;
      const H = 0.9;
      const lean = 0.2;
      const wood = c.m("wood");
      for (const s of [-1, 1]) {
        const fr = b.at({ p: [0, H / 2 + 0.03, s * 0.104], r: [-s * lean, s < 0 ? PI : 0, 0] });
        boardAt(fr, W, H);
        for (const sx of [-1, 1]) fr.add(rbox(0.04, 0.12, 0.03, 6e-3), wood, { p: [sx * (W / 2 - 0.02), -H / 2 - 0.02, 0] });
      }
      b.add(rod([-W / 2, H + 0.012, 0], [W / 2, H + 0.012, 0], 8e-3, 8e-3, 8), "metal.brass");
      const fz = b.at({ p: [0, H / 2 + 0.03, 0.104], r: [-lean, 0, 0] });
      labelPlate(fz.at({ p: [0, H * 0.32, 2e-3] }), { w: 0.4, h: 0.09, text: "MENU", bg: "#2a2d33", fg: "#f4f1ea", plate: false });
      for (let i = 0; i < 5; i++) {
        fz.add(rbox(0.26 - i % 2 * 0.05, 0.012, 8e-4, 3e-4), M(15263456, "matte"), { p: [-0.07, H * 0.15 - i * 0.09, 14e-4] });
        fz.add(rbox(0.06, 0.012, 8e-4, 3e-4), i % 2 ? "paint.accent" : M(15263456, "matte"), { p: [0.18, H * 0.15 - i * 0.09, 14e-4] });
      }
      b.mark("surface", [0, H / 2 + 0.03, 0.114]);
    }
  },
  speaker: {
    desc: "Loudspeaker: bookshelf speaker 32 cm (wood veneer, woofer + tweeter, bass port), floor-standing tower 1.0 m with three drivers, PA speaker 70 cm on a tripod stand (1.8 m). Woofer cone is part cone (pump scale.z for bass). Anchors top, cone",
    category: "furniture",
    tags: ["speaker", "loudspeaker", "hifi", "audio", "pa", "party", "karaoke", "podcast", "dj", "home cinema"],
    variants: ["bookshelf", "tower", "pa"],
    slots: { cab: "wood.dark", front: "plastic.dark", cone: "rubber.black", trim: "metal.chrome" },
    anchors: ["top", "cone"],
    gallery: { tower: { variant: "tower" }, pa: { variant: "pa" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const pa = v === "pa";
      const [W, H, D] = v === "tower" ? [0.22, 1, 0.3] : pa ? [0.4, 0.66, 0.36] : [0.2, 0.32, 0.25];
      const y0 = pa ? 1.12 : v === "tower" ? 0.04 : 0;
      const cab = c.m("cab", pa ? "plastic.dark" : void 0);
      const front = c.m("front");
      const g = pa ? rboxN(W, H, D, 0.03, 1, 3, 1) : rboxN(W, H, D - 0.012, 6e-3, 1, 3, 1);
      if (!pa) grain(g, { axis: "y", strength: 0.1, scale: 30 });
      b.add(g, cab, { p: [0, y0 + H / 2, pa ? 0 : -6e-3] });
      if (!pa) {
        const bf = cbox(W, H, 0.014, 7e-3);
        grain(bf, { axis: "y", strength: 0.1, scale: 30 });
        b.add(bf, cab, { p: [0, y0 + H / 2, D / 2 - 9e-3] });
        const rz = -D / 2;
        b.add(rbox(0.07, 0.09, 6e-3, 3e-3), "metal.dark", { p: [0, y0 + 0.08, rz - 2e-3] });
        for (const [x, col] of [[-0.016, "paint.primary"], [0.016, "ink"]]) {
          b.add(cyl(8e-3, 0.016, 12).rotateX(-PI / 2), col, { p: [x, y0 + 0.07, rz - 4e-3] });
          b.add(cyl(4e-3, 0.024, 8).rotateX(-PI / 2), "metal.brass", { p: [x, y0 + 0.07, rz - 4e-3] });
        }
        labelPlate(b.at({ p: [0, y0 + 0.105, rz - 52e-4], r: [0, PI, 0] }), { w: 0.05, h: 0.012, text: "8 OHM", bg: "#5a5f68", fg: "#e8ecf0", plate: false });
        const py = y0 + H - (v === "tower" ? 0.25 : 0.1);
        b.add(torus(0.026, 6e-3, 8, 24), "plastic.dark", { p: [0, py, rz - 1e-3] });
        b.add(faceZ(cyl(0.024, 4e-3, 20)), M(789518, "matte"), { p: [0, py, rz + 1e-3] });
      }
      if (!pa) b.add(rbox(W - 0.024, H - 0.024, 8e-3, 4e-3), front, { p: [0, y0 + H / 2, D / 2 - 2e-3] });
      const driver = (y, r, name) => {
        const fz = D / 2 + 2e-3;
        b.add(torus(r, r * 0.08, 6, 32), c.m("trim"), { p: [0, y, fz] });
        const tgt = name ? b.part(name, { p: [0, y, fz] }) : b.at({ p: [0, y, fz] });
        tgt.add(lathe([[r * 0.95, 0], [r * 0.6, -r * 0.25], [r * 0.25, -r * 0.35], [0, -r * 0.3]], 28, 60).rotateX(-PI / 2).scale(1, 1, -1), c.m("cone"));
        tgt.add(sphere(r * 0.28, 14, 10).scale(1, 1, 0.5), pa ? "metal.dark" : "plastic.dark", { p: [0, 0, -r * 0.12] });
      };
      if (pa) {
        driver(y0 + H * 0.36, 0.15, "cone");
        b.add(rbox(0.22, 0.09, 0.04, 0.02), "metal.dark", { p: [0, y0 + H * 0.8, D / 2 - 5e-3] });
        const grille = texMat("paGrille", 64, 96, (u, vv) => {
          const gx = u * 40 % 1;
          const row = Math.floor(vv * 60);
          const gy = vv * 60 % 1;
          const ox = row % 2 ? 0.5 : 0;
          const d = Math.hypot((gx + ox) % 1 - 0.5, gy - 0.5);
          return d < 0.3 ? [0.05, 0.05, 0.06] : [0.42, 0.44, 0.48];
        }, 0, 0.55);
        const gm = b.mesh("grille", new PlaneGeometry(W - 0.05, H - 0.05), grille, { p: [0, y0 + H / 2, D / 2 + 0.017] });
        gm.castShadow = false;
        grille.map.magFilter = NearestFilter;
        for (const sy of [-1, 1]) b.add(rbox(W - 0.03, 0.016, 0.02, 4e-3), "metal.dark", { p: [0, y0 + H / 2 + sy * (H / 2 - 0.022), D / 2 + 0.01] });
        for (const sx of [-1, 1]) b.add(rbox(0.016, H - 0.03, 0.02, 4e-3), "metal.dark", { p: [sx * (W / 2 - 0.022), y0 + H / 2, D / 2 + 0.01] });
        for (const sx of [-1, 1]) for (const sy of [0, 1]) for (const sz of [-1, 1]) b.add(sphere(0.033, 10, 8), M(9080728, "metal"), { p: [sx * (W / 2 - 0.018), y0 + 0.018 + sy * (H - 0.036), sz * (D / 2 - 0.018)] });
        for (const sx of [-1, 1]) {
          b.add(rbox(6e-3, 0.07, 0.17, 0.02), M(1052948, "matte"), { p: [sx * (W / 2 + 5e-4), y0 + H * 0.62, 0] });
          b.add(rod([sx * (W / 2 - 2e-3), y0 + H * 0.62 + 0.012, -0.06], [sx * (W / 2 - 2e-3), y0 + H * 0.62 + 0.012, 0.06], 8e-3, 8e-3, 8), "metal.dark");
        }
        bx(b, 0.12, 0.03, 0.03, "metal.dark", [0, y0 + H + 0.01, 0], 0.012);
        labelPlate(b.at({ p: [0, y0 + 0.045, D / 2 + 0.0185] }), { w: 0.1, h: 0.025, text: "PA-12", bg: "#2e3038", fg: "#ffffff", plate: false, t: 2e-3 });
        b.add(rod([0, 0.5, 0], [0, y0 + 0.02, 0], 0.018, 0.018, 10), "metal.dark");
        b.add(rod([0, 0.3, 0], [0, 0.6, 0], 0.024, 0.024, 10), "metal.dark");
        b.add(cyl(0.04, 0.05, 10), "plastic.dark", { p: [0, y0 - 0.03, 0] });
        for (let i = 0; i < 3; i++) {
          const a = i / 3 * TAU + PI / 6;
          const foot = [Math.cos(a) * 0.55, 0.01, Math.sin(a) * 0.55];
          b.add(rod([0, 0.42, 0], foot, 0.012, 0.012, 6), "metal.dark");
          b.add(rod([0, 0.6, 0], [foot[0] * 0.5, 0.21, foot[2] * 0.5], 8e-3, 8e-3, 6), "metal.dark");
          b.add(sphere(0.02, 8, 6).scale(1, 0.5, 1), "rubber.black", { p: foot });
        }
      } else if (v === "tower") {
        driver(y0 + H - 0.08, 0.022);
        driver(y0 + H - 0.22, 0.07, "cone");
        driver(y0 + H - 0.4, 0.07);
        b.add(faceZ(cyl(0.025, 4e-3, 16)), "ink", { p: [0, y0 + 0.15, D / 2 + 1e-3] });
        bx(b, W + 0.06, 0.03, D + 0.06, "metal.dark", [0, 0.025, 0], 8e-3);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(8e-3, 0.012, 10, 2e-3).rotateX(PI), "metal.chrome", { p: [sx * (W / 2 + 0.01), 0.012, sz * (D / 2 + 0.01)] });
      } else {
        driver(y0 + H - 0.065, 0.02);
        driver(y0 + 0.13, 0.065, "cone");
        b.add(faceZ(cyl(0.016, 4e-3, 14)), "ink", { p: [0, y0 + 0.035, D / 2 + 1e-3] });
      }
      b.mark("top", [0, y0 + H, 0]);
    }
  },
  housePlant: {
    desc: "Potted house plant: monstera / leafy bush 90 cm in a terracotta pot, snake plant 70 cm in a white ceramic pot, fern 50 cm, small succulent 15 cm in a cup pot; soil surface. Anchors top, soil",
    category: "furniture",
    tags: ["plant", "house plant", "pot", "potted plant", "monstera", "snake plant", "fern", "succulent", "decor", "office", "living room"],
    variants: ["leafy", "snake", "fern", "succulent"],
    slots: { pot: "ceramic.terracotta", leaf: "foliage.leaf", soil: "soil" },
    anchors: ["top", "soil"],
    gallery: { snake: { variant: "snake" }, fern: { variant: "fern" }, succulent: { variant: "succulent" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const [ph, pr] = v === "succulent" ? [0.08, 0.055] : v === "fern" ? [0.2, 0.13] : v === "snake" ? [0.26, 0.13] : [0.3, 0.17];
      const pot = c.m("pot", v === "snake" ? "ceramic.white" : v === "succulent" ? "ceramic.glaze" : void 0);
      const so = 6e-3;
      b.add(lathe([[0, 0], [pr * 1.1, 0], [pr * 1.15, 0.014], [pr * 1.12, 0.018], [pr * 1.06, 8e-3], [0, so]], v === "succulent" ? 20 : 28, 40), M(shadeHex(pot, 0.7), "ceramic"));
      const vi = vessel(b.at({ p: [0, so, 0] }), { profile: "planter", h: ph, r: pr, look: pot, inner: "soil", anchors: false, seg: v === "succulent" ? 20 : void 0 });
      b.add(torus(vi.outerR(ph) + 2e-3, 6e-3, 6, v === "succulent" ? 24 : 40).rotateX(PI / 2), pot, { p: [0, so + ph - 6e-3, 0] });
      b.add(lathe([[vi.outerR(0) + 12e-4, so], [vi.outerR(0.025) + 12e-4, so + 0.025], [vi.outerR(0.03), so + 0.03]], v === "succulent" ? 20 : 32, 40), M(shadeHex(pot, 0.5), "matte"));
      const sy = so + ph * 0.86;
      b.add(disc(vi.innerR(ph * 0.86) - 1e-3, 24), c.m("soil"), { p: [0, sy, 0] });
      for (let i = 0; i < 5; i++) b.add(blob(pr * 0.08, { seed: i, amp: 0.3, detail: 0 }), c.m("soil"), { p: [Math.cos(i * 2.4) * pr * 0.4, sy, Math.sin(i * 2.4) * pr * 0.4] });
      b.mark("soil", [0, sy, 0]);
      const leaf = c.m("leaf");
      let top = sy;
      if (v === "leafy") {
        const n = 9;
        for (let i = 0; i < n; i++) {
          const a = i / n * TAU + c.rnd() * 0.5;
          const h = 0.32 + c.rnd() * 0.3;
          const out = 0.12 + c.rnd() * 0.15;
          const tip = [Math.cos(a) * out, sy + h, Math.sin(a) * out];
          b.add(sweep([[0, sy, 0], [tip[0] * 0.4, sy + h * 0.6, tip[2] * 0.4], tip], 5e-3, { seg: 8, radial: 5 }), "foliage.dark");
          const lf = extrude(roundShape([[0, -0.02], [0.12, 0.06], [0.14, 0.16], [0.06, 0.22], [0, 0.18], [-0.06, 0.22], [-0.14, 0.16], [-0.12, 0.06]], 0.03, 3), 4e-3, { bevel: 1e-3, deg: 0 });
          deform(lf, (p) => p.z -= 0.25 * p.y * p.y * 4 * 0.5 - 0.06 * Math.abs(p.x) * 2);
          const sc = 0.8 + c.rnd() * 0.5;
          lf.scale(sc, sc, sc);
          b.add(lf, i % 3 ? leaf : "foliage.dark", { p: tip, r: [-0.9 + c.rnd() * 0.4, -a + PI / 2, 0] });
          top = Math.max(top, tip[1] + 0.2 * sc);
        }
      } else if (v === "snake") {
        for (let i = 0; i < 9; i++) {
          const a = i / 9 * TAU + c.rnd();
          const rr = pr * 0.45 * c.rnd();
          const h = 0.3 + c.rnd() * 0.25;
          const g = lathe([[0, 0], [0.028, 0], [0.03, h * 0.4], [0.018, h * 0.85], [0, h]], 6, 0);
          g.scale(1, 1, 0.22);
          const g2 = deform(g, (p) => p.x += Math.sin(p.y * 8) * 8e-3);
          tint(g2, (x, y) => (Math.sin(y * 70 + x * 30) > 0.4 ? 0.7 : 1) * (Math.abs(x) > 0.024 ? 1.3 : 1));
          b.add(g2, i % 2 ? "foliage.dark" : leaf, { p: [Math.cos(a) * rr, sy - 0.01, Math.sin(a) * rr], r: [(c.rnd() - 0.5) * 0.3, a, (c.rnd() - 0.5) * 0.3] });
          top = Math.max(top, sy + h);
        }
      } else if (v === "fern") {
        const n = 13;
        for (let i = 0; i < n; i++) {
          const a = i / n * TAU + c.rnd() * 0.4;
          const L = 0.26 + c.rnd() * 0.12;
          const rise = 0.18 + c.rnd() * 0.12;
          const spine = (t) => {
            const d = t * L;
            const y = sy + rise * Math.sin(t * PI * 0.75) - t * t * 0.12;
            return [Math.cos(a) * d, y, Math.sin(a) * d];
          };
          const g = surface(
            2,
            14,
            (u, vv) => {
              const p0 = spine(vv);
              const w = 0.055 * Math.pow(Math.sin(Math.min(1, vv * 1.05) * PI), 0.7) * (1 - 0.3 * vv);
              const k = (u - 0.5) * 2;
              const px = -Math.sin(a) * k * w;
              const pz = Math.cos(a) * k * w;
              return [p0[0] + px, p0[1] - Math.abs(k) * w * 0.35 + 4e-3, p0[2] + pz];
            },
            {}
          );
          const fg = faceted(g);
          tint(fg, (x, y, z) => {
            const d = Math.hypot(x, z);
            return Math.sin(d / L * 70) > 0 ? 1 : 0.78;
          });
          b.add(fg, doubleSided(i % 3 ? leaf : "foliage.light"));
          top = Math.max(top, sy + rise + 0.02);
        }
      } else {
        for (let ring = 0; ring < 3; ring++) {
          const n = 6 + ring * 2;
          for (let i = 0; i < n; i++) {
            const a = i / n * TAU + ring * 0.4;
            const L = 0.035 - ring * 8e-3;
            const g = ellipsoid(0.012 - ring * 2e-3, 5e-3, L, 6, 4);
            g.translate(0, 0, L);
            b.add(crease(g, 0), ring === 2 ? "foliage.light" : leaf, { p: [0, so + ph - 2e-3 + ring * 8e-3, 0], r: [-0.4 - ring * 0.35, a, 0] });
          }
        }
        b.add(cyl(0.012, so + ph - sy + 4e-3, 8), "foliage.dark", { p: [0, sy, 0] });
        top = so + ph + 0.045;
      }
      b.mark("top", [0, top, 0]);
    }
  },
  tableLamp: {
    desc: "Table lamp: ceramic-base lamp 52 cm with a drum shade and harp, or an adjustable desk (anglepoise) lamp 45 cm with a spring arm and metal head. Bulb is mesh bulb; state on. Anchors bulb, top",
    category: "furniture",
    tags: ["lamp", "table lamp", "desk lamp", "anglepoise", "light", "bedside", "office", "living room", "study"],
    variants: ["classic", "desk"],
    slots: { base: "ceramic.glaze", shade: "fabric.light", metal: "metal.brass", desk: "paint.primary", bulb: "glow.warm" },
    anchors: ["bulb", "top", "lightPool"],
    states: {
      on: {
        desc: "light on: bulb and shade lining glow warm (anchor lightPool marks the lit table spot); off: grey shade, cold bulb",
        default: true,
        apply: (obj, v) => {
          for (const n of ["bulb", "shadeInner", "shadeOuter"]) swapLook(obj, n, !!v);
        }
      }
    },
    gallery: { desk: { variant: "desk" }, off: { state: { on: false } } },
    build(c) {
      const b = c.b;
      if (c.variant === "desk") {
        const paint = c.m("desk");
        b.add(lathe([[0, 0], [0.08, 0], [0.082, 0.01], [0.07, 0.025], [0, 0.028]], 28, 40), paint);
        b.add(cyl(0.015, 0.03, 12), "metal.chrome", { p: [0, 0.025, 0] });
        const j1 = [0, 0.05, 0];
        const j2 = [0, 0.3, -0.06];
        const j3 = [0, 0.42, 0.14];
        for (const s of [-1, 1]) {
          b.add(rod([s * 0.012, j1[1], j1[2]], [s * 0.012, j2[1], j2[2]], 5e-3, 5e-3, 6), paint);
          b.add(rod([s * 0.012, j2[1], j2[2]], [s * 0.012, j3[1], j3[2]], 5e-3, 5e-3, 6), paint);
        }
        b.add(sweep([[0, 0.07, 0.02], [0, 0.18, -0.01], [0, 0.28, -0.04]], 4e-3, { seg: 12, radial: 5 }), "metal.chrome");
        for (const j of [j1, j2, j3]) b.add(cyl(0.012, 0.034, 10).rotateZ(PI / 2), "metal.chrome", { p: [0.017, j[1], j[2]] });
        const hd = b.at({ p: j3, r: [0.9, 0, 0] });
        hd.add(lathe([[0.02, 0], [0.03, 0.02], [0.07, 0.1], [0.072, 0.105], [0.066, 0.105], [0.064, 0.1], [0.025, 0.022], [0.018, 0]], 28, 40).rotateX(PI), paint, { p: [0, 0, 0] });
        hd.add(cyl(0.02, 0.02, 12), paint, { p: [0, 0, 0] });
        const bl2 = b.mesh("bulb", sphere(0.025, 12, 8), c.m("bulb"), { p: [j3[0], j3[1] - 0.045, j3[2] + 0.03] });
        bl2.userData.looks = [c.slot("bulb"), M(15921126, "gloss")];
        b.mark("bulb", [j3[0], j3[1] - 0.045, j3[2] + 0.03]);
        b.mark("top", [0, 0.47, 0.1]);
        b.mark("lightPool", [0, 0, 0.2]);
        return;
      }
      vessel(b, { profile: "jar", h: 0.24, r: 0.075, look: c.m("base"), solid: true, anchors: false });
      const metal = c.m("metal");
      b.add(cyl(0.012, 0.05, 12), metal, { p: [0, 0.24, 0] });
      b.add(cyl(0.016, 0.04, 12), metal, { p: [0, 0.29, 0] });
      const bl = b.mesh("bulb", sphere(0.028, 14, 10).scale(1, 1.25, 1), c.m("bulb"), { p: [0, 0.36, 0] });
      bl.userData.looks = [M(16773328, "glow"), M(15921126, "gloss")];
      for (const a of [0, PI]) b.add(rod([Math.cos(a) * 0.016, 0.31, Math.sin(a) * 0.016], [Math.cos(a) * 0.06, 0.45, Math.sin(a) * 0.06], 2e-3, 2e-3, 5), metal);
      b.add(sphere(8e-3, 8, 6), metal, { p: [0, 0.465, 0] });
      const shadeLook = c.m("shade");
      const so = b.mesh("shadeOuter", lathe([[0.17, 0], [0.171, 6e-3], [0.13, 0.2], [0.129, 0.206]], 40, 30), shadeLook, { p: [0, 0.27, 0] });
      so.userData.looks = [M(shadeHex(shadeLook, 1), "lit"), M(10657689, "cloth")];
      const si = b.mesh("shadeInner", lathe([[0.1675, 2e-3], [0.1275, 0.204]], 40, 30), "glow.warm", { p: [0, 0.27, 0] });
      si.userData.looks = [doubleSided(M(16767392, "glow")), doubleSided(M(9210244, "cloth"))];
      b.add(lathe([[0.1725, -2e-3], [0.1735, 4e-3], [0.1695, 0.012], [0.1665, 0.012], [0.1665, -2e-3]], 40, 40), metal, { p: [0, 0.27, 0] });
      b.add(lathe([[0.1315, 0.194], [0.1305, 0.2075], [0.1265, 0.2075], [0.1265, 0.194]], 40, 40), metal, { p: [0, 0.27, 0] });
      b.mark("lightPool", [0, 0, 0]);
      b.add(rod([0, 0.46, 0], [0, 0.476, 0], 3e-3, 3e-3, 4), metal);
      b.add(sweep([[0.05, 0.01, -0.06], [0.12, 5e-3, -0.12], [0.3, 5e-3, -0.15]], 3e-3, { seg: 8, radial: 5 }), "rubber.black");
      b.mark("bulb", [0, 0.36, 0]);
      b.mark("top", [0, 0.48, 0]);
    }
  }
};
function lanternLit(obj, on) {
  swapLook(obj, "paper", on);
  vis(obj, "flame", on);
}
function lanternFold(obj, f) {
  var _a;
  const body = obj.getObjectByName("body");
  if (!body) return;
  const H = body.userData.h ?? 0.3;
  const stack = obj.getObjectByName("foldStack");
  const sh = stack?.userData.h ?? H * 0.15;
  const k = 1 - (1 - sh / H) * f;
  const done = !!stack && f > 0.95;
  body.scale.y = done ? 1e-4 : k;
  body.visible = !done;
  const cs = obj.getObjectByName("candleSet");
  if (cs) cs.visible = !done;
  if (stack) {
    stack.visible = done;
    stack.scale.setScalar(done ? 1 : 1e-4);
  }
  const top = obj.getObjectByName("topCap");
  if (top) top.position.y = ((_a = top.userData).y0 ?? (_a.y0 = top.position.y)) - H * (1 - k);
}
const GLOW_MATS = /* @__PURE__ */ new Map();
function glowPaper(hex, e) {
  const key = `${hex}|${e}`;
  let m = GLOW_MATS.get(key);
  if (!m) {
    m = new MeshStandardMaterial({ color: hex, emissive: new Color(hex), emissiveIntensity: e, roughness: 0.9, metalness: 0, vertexColors: true, side: DoubleSide });
    GLOW_MATS.set(key, m);
  }
  return m;
}
const FLAME_OUTER = new MeshStandardMaterial({ color: 16747050, emissive: new Color(16742954), emissiveIntensity: 1.3, transparent: true, opacity: 0.55, depthWrite: false, roughness: 1 });
function candleFlame(b, s) {
  const f = b.part("flame");
  const drop = (r, h) => lathe([[0, 0], [r * 0.6, h * 0.08], [r, h * 0.3], [r * 0.75, h * 0.6], [r * 0.3, h * 0.87], [0, h]], 12, 70);
  f.add(drop(s * 0.12, s * 0.6), M(16773552, "glow"), { p: [0, s * 0.05, 0] });
  f.add(drop(s * 0.08, s * 0.22), M(6982911, "glow"), { p: [0, 0, 0] });
  f.add(drop(s * 0.23, s), FLAME_OUTER);
  f.mark("top", [0, s, 0]);
}
function candleMelt(obj, m) {
  var _a;
  const wax = obj.getObjectByName("wax");
  const top = obj.getObjectByName("wickTop");
  if (!wax || !top) return;
  const h = wax.userData.h ?? 0.1;
  const s = 1 - 0.65 * m;
  wax.scale.y = s;
  top.position.y = ((_a = top.userData).y0 ?? (_a.y0 = top.position.y)) - h * (1 - s);
}
const VASE_PROFILE = {
  classic: { p: "vase", h: 0.3, r: 0.1 },
  bud: { p: [[0.5, 0], [0.55, 0.03], [1, 0.25], [0.92, 0.45], [0.36, 0.75], [0.3, 0.92], [0.42, 1]], h: 0.22, r: 0.045 },
  round: { p: [[0.5, 0], [0.56, 0.03], [0.92, 0.25], [1, 0.5], [0.86, 0.78], [0.42, 0.92], [0.4, 0.96], [0.46, 1]], h: 0.24, r: 0.12 },
  cylinder: { p: [[0.95, 0], [1, 0.02], [1, 0.98], [0.98, 1]], h: 0.3, r: 0.07 }
};
const partD = {
  paperLantern: {
    desc: "Paper lantern hung from a loop (y = 0 at the tassel / bottom): round ribbed Chinese lantern 40 cm with gold caps and tassel, tall white chochin 50 cm with black bands, square wooden-frame lantern with paper panels. Candle with flame inside; states lit (paper glows) and folded (accordion collapse, part body). Anchors inside, candle, surface (paintable front), hang",
    category: "furniture",
    tags: ["lantern", "paper lantern", "chinese lantern", "chochin", "night market", "festival", "mid-autumn", "lights", "decoration"],
    variants: ["round", "tall", "square"],
    slots: { paper: "fabric.primary", trim: "metal.gold", frame: "wood.dark", tassel: "fabric.accent" },
    anchors: ["inside", "candle", "surface", "hang"],
    budget: "medium",
    states: {
      lit: { desc: "candle burning, paper glowing", default: true, apply: (obj, v) => lanternLit(obj, !!v) },
      folded: { desc: "collapsed flat 0..1 (round / tall)", default: 0, range: [0, 1], apply: (obj, v) => lanternFold(obj, Number(v)) }
    },
    gallery: { tall: { variant: "tall", state: { lit: false } }, square: { variant: "square" }, folded: { state: { folded: 1, lit: false } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const paperLook = c.m("paper", v === "tall" ? "paper.white" : v === "square" ? "paper.white" : void 0);
      const lit = glowPaper(shadeHex(paperLook, 1), 0.55);
      const trim = c.m("trim", v === "square" ? c.slot("frame") : v === "tall" ? "lacquer.black" : void 0);
      const y0 = v === "round" ? 0.16 : 0.04;
      let H;
      if (v === "square") {
        H = 0.34;
        const W = 0.22;
        const fr = c.m("frame");
        const body = b.part("body", { p: [0, y0, 0] });
        body.p.g.userData.h = H;
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) wbx(body, 0.018, H, 0.018, fr, [sx * W / 2, H / 2, sz * W / 2], "y", 4e-3, 3);
        for (const y of [9e-3, H - 9e-3, H * 0.5]) {
          for (const s of [-1, 1]) {
            bx(body, W, 0.014, 0.014, fr, [0, y, s * W / 2], 3e-3);
            bx(body, 0.014, 0.014, W, fr, [s * W / 2, y, 0], 3e-3);
          }
        }
        const panel = (rot) => {
          const m = body.mesh("paper", new PlaneGeometry(W - 0.012, H - 0.02), doubleSided(paperLook), { p: [Math.sin(rot) * (W / 2 - 2e-3), H / 2, Math.cos(rot) * (W / 2 - 2e-3)], r: [0, rot, 0] });
          m.userData.looks = [lit, doubleSided(paperLook)];
        };
        for (let i = 0; i < 4; i++) panel(i * PI / 2);
        bx(body, W + 0.06, 0.02, W + 0.06, fr, [0, H + 0.01, 0], 6e-3);
        bx(b, W + 0.03, 0.02, W + 0.03, fr, [0, y0 - 0.01, 0], 6e-3);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx(b, 0.02, 0.04, 0.02, fr, [sx * (W / 2 + 5e-3), y0 - 0.03, sz * (W / 2 + 5e-3)], 4e-3);
        const tc = b.part("topCap", { p: [0, y0 + H + 0.02, 0] });
        tc.add(rod([0, 0, 0], [0, 0.08, 0], 6e-3, 6e-3, 6), fr);
        tc.add(torus(0.025, 4e-3, 6, 14), "metal.iron", { p: [0, 0.1, 0] });
        tc.mark("hang", [0, 0.125, 0]);
        const mf = body.at({ p: [0, H / 2, W / 2 + 5e-4] });
        mf.add(sweep([[-0.08, -0.1, 0], [-0.02, -0.02, 0], [0.04, 0.03, 0], [0.08, 0.1, 0]], 3e-3, { seg: 10, radial: 4 }), "ink");
        for (const [x, y] of [[-0.03, -0.01], [0.03, 0.05], [0.06, 0.02], [-0.05, -0.06]]) mf.add(faceZ(cyl(0.012, 8e-4, 5)), "foliage.flower", { p: [x, y, 0] });
        b.mark("surface", [0, y0 + H / 2, W / 2 + 1e-3]);
      } else {
        const round = v === "round";
        H = round ? 0.32 : 0.46;
        const R = round ? 0.2 : 0.14;
        const ro = round ? 0.06 : 0.09;
        const pts = [];
        const N = 36;
        for (let i = 0; i <= N; i++) {
          const t = i / N;
          const env = round ? Math.pow(Math.sin(t * PI), 0.6) : Math.pow(Math.sin(t * PI), 0.35);
          const rib = 1 - 0.035 * Math.abs(Math.sin(t * PI * (round ? 11 : 15)));
          pts.push([Math.max(ro, R * env) * rib, t * H]);
        }
        const g = lathe(pts, 32, 70);
        if (!round) tint(g, (x, y) => Math.abs(y - H * 0.18) < 0.025 || Math.abs(y - H * 0.82) < 0.025 ? 0.15 : 1);
        const body = b.part("body", { p: [0, y0, 0] });
        body.p.g.userData.h = H;
        const pm = body.mesh("paper", g, doubleSided(paperLook));
        pm.userData.looks = [lit, doubleSided(paperLook)];
        const fs = b.part("foldStack", { p: [0, y0, 0] });
        const nr = round ? 7 : 9;
        const pitch = 75e-4;
        fs.p.g.userData.h = nr * pitch + 4e-3;
        for (let i = 0; i < nr; i++) {
          fs.add(torus(R * (i % 2 ? 0.93 : 1) - 6e-3, 55e-4, 5, 32).rotateX(PI / 2).scale(1, 0.8, 1), doubleSided(i % 2 ? M(shadeHex(paperLook, 0.6), "matte") : paperLook), { p: [0, 6e-3 + i * pitch, 0] });
        }
        fs.add(cyl(R * 0.93 - 8e-3, nr * pitch, 32), doubleSided(paperLook), { p: [0, 4e-3, 0] });
        if (round) for (let i = 0; i < 8; i++) {
          const a = i / 8 * TAU;
          const cp = pts.filter((_, k) => k % 2 === 0).map(([, y]) => {
            const r = Math.max(ro, R * Math.pow(Math.sin(y / H * PI), 0.6)) + 12e-4;
            return [Math.cos(a) * r, y, Math.sin(a) * r];
          });
          body.add(sweep(cp, 18e-4, { seg: 32, radial: 4 }), trim);
        }
        b.add(lathe([[0, -0.02], [ro + 0.01, -0.02], [ro + 0.014, 0], [ro + 0.01, 0.02], [ro, 0.022], [0, 0.022]], 24, 40), trim, { p: [0, y0, 0] });
        const tc = b.part("topCap", { p: [0, y0 + H, 0] });
        tc.add(lathe([[0, -0.022], [ro, -0.022], [ro + 0.01, -0.02], [ro + 0.014, 0], [ro + 0.01, 0.02], [0, 0.02]], 24, 40), trim);
        tc.add(torus(0.02, 3e-3, 6, 14), trim, { p: [0, 0.045, 0] });
        tc.add(rod([0, 0.02, 0], [0, 0.03, 0], 3e-3, 3e-3, 4), trim);
        tc.mark("hang", [0, 0.065, 0]);
        if (round) {
          b.add(rod([0, y0 - 0.02, 0], [0, y0 - 0.05, 0], 4e-3, 4e-3, 6), trim);
          b.add(sphere(0.012, 10, 8), trim, { p: [0, y0 - 0.055, 0] });
          for (let i = 0; i < 14; i++) {
            const a = i / 14 * TAU;
            b.add(rod([Math.cos(a) * 6e-3, y0 - 0.06, Math.sin(a) * 6e-3], [Math.cos(a) * 0.016, 3e-3, Math.sin(a) * 0.016], 22e-4, 18e-4, 4), c.m("tassel"));
          }
        } else {
          b.add(cyl(ro + 6e-3, 0.02, 24), trim, { p: [0, y0 - 0.04, 0] });
          b.add(cyl(ro - 0.02, 0.02, 24), trim, { p: [0, 0, 0] });
        }
        b.mark("surface", [0, y0 + H / 2, R]);
      }
      const cy = y0 + 0.02;
      const cs = b.part("candleSet");
      cs.add(cyl(0.025, 4e-3, 14), "metal.iron", { p: [0, cy - 4e-3, 0] });
      cs.add(cyl(0.016, 0.06, 14), "food.vanilla", { p: [0, cy, 0] });
      cs.add(rod([0, cy + 0.06, 0], [0, cy + 0.07, 0], 12e-4, 1e-3, 4), "ink");
      flame(cs.at({ p: [0, cy + 0.066, 0] }), { size: 0.035 });
      b.mark("candle", [0, cy + 0.06, 0]);
      b.mark("inside", [0, cy, 0]);
    }
  },
  candle: {
    desc: "Candle: pillar 7 x 10 cm with a melted pool and drips, or a 25 cm taper in a brass chamberstick with finger loop. Wax slot (3 suggested colours: cream food.vanilla, red paint.primary, sage ceramic.celadon). States lit, melt 0..1 (wax part shortens, wickTop part follows). Anchors wick, flame, grip (taper)",
    category: "furniture",
    tags: ["candle", "pillar candle", "taper", "candlestick", "wax", "candle workshop", "flame", "birthday", "romantic", "altar"],
    variants: ["pillar", "taper"],
    slots: { wax: "food.vanilla", holder: "metal.brass", wick: "ink" },
    anchors: ["wick", "flame"],
    states: {
      lit: { desc: "flame on", default: true, apply: (obj, v) => vis(obj, "flame", !!v) },
      melt: { desc: "burnt down 0..1", default: 0, range: [0, 1], apply: (obj, v) => candleMelt(obj, Number(v)) }
    },
    gallery: {
      red: { slots: { wax: "paint.primary" }, state: { melt: 0.5 } },
      sage: { slots: { wax: "ceramic.celadon" }, state: { lit: false } },
      taper: { variant: "taper" },
      taperRed: { variant: "taper", slots: { wax: "paint.primary" }, state: { melt: 0.4 } }
    },
    build(c) {
      const b = c.b;
      const wax = c.m("wax");
      const taper = c.variant === "taper";
      let base = 0;
      if (taper) {
        const holder = c.m("holder");
        b.add(lathe([[0, 0], [0.07, 0], [0.072, 6e-3], [0.068, 0.014], [0.02, 0.016], [0.014, 0.03], [0.016, 0.06], [0.02, 0.064], [0.014, 0.066], [0, 0.066]], 32, 40), holder);
        b.add(torus(0.0155, 36e-4, 8, 24), holder, { p: [0.083, 0.02, 0] });
        b.add(rbox(0.022, 3e-3, 0.016, 12e-4), holder, { p: [0.076, 0.0375, 0], r: [0, 0, -0.25] });
        b.mark("grip", [0.083, 0.02, 0], [0, -PI / 2, 0]);
        base = 0.062;
      }
      const R = taper ? 0.011 : 0.035;
      const H = taper ? 0.25 : 0.1;
      const wp = b.part("wax", { p: [0, base, 0] });
      wp.p.g.userData.h = H;
      if (taper) wp.add(lathe([[0, 0], [R, 0], [R, H * 0.8], [R * 0.9, H * 0.97], [R * 0.5, H], [0, H]], 16, 40), wax);
      else {
        const prof = [[0, 0], [R - 2e-3, 0], [R, 3e-3]];
        for (let k = 0; k < 10; k++) prof.push([R, H - 0.052 + k * 52e-4]);
        prof.push([R, H - 4e-3], [R - 3e-3, H], [R - 8e-3, H - 3e-3], [R * 0.4, H - 8e-3], [0, H - 9e-3]);
        const g = lathe(prof, 56, 0);
        const dr = [0, 1, 2, 3, 4].map((i) => ({ a: i * 1.37 + 0.4, L: 0.02 + i * 3 % 5 * 5e-3, w: 36e-4 + i % 2 * 8e-4 }));
        deform(g, (p) => {
          const r = Math.hypot(p.x, p.z);
          if (r < R - 35e-4 || p.y < 4e-3 || p.y > H - 7e-3) return;
          const a = Math.atan2(p.z, p.x);
          let bump = 0;
          for (const d of dr) {
            let da = Math.abs(a - d.a) % TAU;
            if (da > PI) da = TAU - da;
            const s = (H - 8e-3 - p.y) / d.L;
            if (s < -0.15 || s > 1.15) continue;
            const w = d.w * (1 - 0.45 * Math.min(1, Math.max(0, s)));
            const along = s < 0 ? Math.exp(-((s / 0.15) ** 2)) : s > 1 ? Math.exp(-(((s - 1) / 0.12) ** 2)) * 1.15 : 1 + 0.15 * Math.max(0, s - 0.8) / 0.2;
            bump = Math.max(bump, 18e-4 * along * Math.exp(-((da * R / w) ** 2)));
          }
          if (bump > 0) {
            p.x *= (r + bump) / r;
            p.z *= (r + bump) / r;
          }
        });
        g.computeVertexNormals();
        wp.add(g, wax);
      }
      const topY = base + (taper ? H : H - 9e-3);
      const wt = b.part("wickTop", { p: [0, topY, 0] });
      wt.add(rod([0, 0, 0], [1e-3, 0.012, 0], 11e-4, 9e-4, 5), c.m("wick"));
      candleFlame(wt.at({ p: [0, 8e-3, 0] }), taper ? 0.028 : 0.026);
      wt.mark("wick", [0, 0.012, 0]);
      wt.mark("flame", [0, 0.025, 0]);
    }
  },
  candleMould: {
    desc: "Candle-making mould 15 cm: clear polycarbonate pillar mould (fill level visible from the side) in a metal base ring, wick threaded up the middle and held by a wooden wick bar, fill state with molten wax that coats the wall above it. Anchors inside, surface, wick",
    category: "lab",
    tags: ["candle mould", "candle making", "wax", "mold", "candle workshop", "craft"],
    slots: { metal: "metal.steel", wax: "paint.primary", bar: "wood.raw" },
    anchors: ["inside", "surface", "wick"],
    states: { fill: { desc: "molten wax level 0..1 (1 = 1.5 cm below the rim)", default: 1, range: [0, 1], apply: (obj, v) => setLiquidLevel(obj, Number(v)) } },
    gallery: { empty: { state: { fill: 0 } }, half: { state: { fill: 0.5 }, slots: { wax: "ceramic.celadon" } } },
    build(c) {
      const b = c.b;
      const metal = c.m("metal");
      b.add(lathe([[0, 0], [0.068, 0], [0.07, 4e-3], [0.066, 8e-3], [0.05, 9e-3], [0.046, 0.016], [0, 0.016]], 32, 40), metal);
      const by = 0.016;
      const clear = M(15003380, "glass");
      const v = vessel(b.at({ p: [0, by, 0] }), { profile: [[1, 0], [1, 1]], h: 0.15, r: 0.04, wall: 18e-4, look: clear, lip: "roll" });
      const wax = c.m("wax");
      const margin = 0.015 / (v.rimY - v.floorY);
      liquid(b.at({ p: [0, by, 0] }), v, { look: M(shadeHex(wax, 0.85), "satin"), surface: M(shadeHex(wax, 1.2), "satin"), level: 1, margin });
      b.add(lathe([[v.outerR(0) - 1e-3, 0], [v.outerR(0) + 5e-3, 0], [v.outerR(0) + 6e-3, 2e-3], [v.outerR(0) + 6e-3, 0.022], [v.outerR(0) + 2e-3, 0.024], [v.outerR(0) - 1e-3, 0.024]], 32, 40), metal, { p: [0, by - 2e-3, 0] });
      const top = by + v.rimY;
      b.add(cyl(6e-3, 3e-3, 10), "metal.dark", { p: [0, by + v.floorY, 0] });
      b.add(rod([0, by + v.floorY, 0], [0, top + 0.03, 0], 11e-4, 11e-4, 4), "ink");
      const barY = top + 16e-4 + 4e-3;
      b.add(rbox(0.11, 8e-3, 0.014, 3e-3), c.m("bar"), { p: [0, barY, 0] });
      b.add(rbox(8e-3, 0.016, 0.018, 2e-3), "metal.chrome", { p: [0, barY + 6e-3, 0] });
      b.mark("wick", [0, barY + 4e-3, 0]);
    }
  },
  waxPot: {
    desc: "Wax melting / pouring pot 18 cm: brushed-steel pitcher with a pinched pour lip formed from the rim, a riveted flat steel strap handle with a wooden grip, melt-level bands and a wax drip down the outside below the lip; fill state with molten wax (slots wax + waxLight for the lighter surface / drip). Anchors inside, surface, spout, grip",
    category: "lab",
    tags: ["wax pot", "pouring pitcher", "melting pot", "candle making", "wax", "candle workshop", "craft"],
    slots: { metal: "metal.brushed", handle: "wood.dark", wax: "paint.accent", waxLight: "food.vanilla" },
    anchors: ["inside", "surface", "spout", "grip"],
    tool: { shape: "compact", forward: [0, 0, 1] },
    states: { fill: { desc: "molten wax level 0..1", default: 0.6, range: [0, 1], apply: (obj, v) => setLiquidLevel(obj, Number(v)) } },
    gallery: { full: { state: { fill: 1 }, slots: { wax: "food.vanilla", waxLight: "paint.white" } } },
    build(c) {
      const b = c.b;
      const metal = c.m("metal");
      const H = 0.18;
      const R = 0.07;
      const v = vessel(new B(), { profile: "beaker", h: H, r: R, wall: 2e-3, look: metal, lip: "roll", seg: 24, anchors: false });
      const dense = (pts) => {
        const out = [];
        pts.forEach((q, i) => {
          if (i > 0) {
            const [r0, y0] = pts[i - 1];
            for (let k = 0; k < 5; k++) {
              const y = H - 0.045 + k * 9e-3;
              if (y > y0 + 2e-3 && y < q[1] - 2e-3) out.push([r0 + (q[0] - r0) * (y - y0) / (q[1] - y0), y]);
            }
          }
          out.push(q);
        });
        return out;
      };
      const prof = [[0, 0], ...dense(v.outer), [v.outer[v.outer.length - 1][0] + 2e-3, v.rimY + 2e-3], ...dense(v.inner).reverse(), [0, v.floorY]];
      const g = lathe(prof, 28, 40, PI);
      const lipK = (x, y, z) => {
        const a = Math.atan2(x, z);
        const t = Math.max(0, Math.min(1, (y - (H - 0.045)) / 0.045));
        return Math.exp(-Math.pow(a / 0.55, 2)) * t * t;
      };
      deform(g, (q) => {
        const k = lipK(q.x, q.y, q.z);
        q.z += k * 0.028;
        q.y += k * 0.01;
        q.x *= 1 - k * 0.2;
      });
      b.add(g, metal);
      const spoutTip = [0, H + 0.01, R + 0.028];
      b.mark("spout", spoutTip, [-0.5, 0, 0]);
      b.mark("inside", [0, v.floorY, 0]);
      const waxLook = c.m("wax");
      const waxLight = c.m("waxLight");
      liquid(b, v, { look: waxLook, surface: waxLight, level: 0.6, margin: 0.1 });
      for (const y of [0.04, 0.12]) b.add(torus(v.outerR(y) + 4e-4, 16e-4, 4, 28).rotateX(PI / 2), metal, { p: [0, y, 0] });
      const dz = (y) => v.outerR(y) - 4e-4;
      const dp = [[4e-3, H - 0.012, dz(H - 0.012) + 0.012], [6e-3, H - 0.04, dz(H - 0.04)], [3e-3, H - 0.07, dz(H - 0.07)], [5e-3, H - 0.085, dz(H - 0.085)]];
      b.add(sweep(dp, (t) => [18e-4, 55e-4 * (1 - 0.5 * t)], { seg: 10, radial: 6, caps: "round", up: [0, 0, 1] }), waxLook);
      const strap = [[0, 0.15, -v.outerR(0.15) + 1e-3], [0, 0.155, -R - 0.03], [0, 0.13, -R - 0.06], [0, 0.07, -R - 0.06], [0, 0.045, -R - 0.03], [0, 0.04, -v.outerR(0.04) + 1e-3]];
      b.add(sweep(strap, () => [8e-3, 12e-4], { seg: 20, radial: 6, up: [1, 0, 0], caps: true }), "metal.steel");
      for (const [y] of [[0.15], [0.04]]) {
        for (const x of [-45e-4, 45e-4]) b.add(sphere(22e-4, 8, 6).scale(1, 1, 0.6), "metal.chrome", { p: [x, y, -v.outerR(y) - 15e-4] });
      }
      b.add(sweep([[0, 0.125, -R - 0.06], [0, 0.075, -R - 0.06]], 0.011, { seg: 4, radial: 10, caps: "round" }), c.m("handle"));
      b.mark("grip", [0, 0.1, -R - 0.06], gripRot([0, 1, 0], [0, 0, 1]));
    }
  },
  vase: {
    desc: "Vase with a glaze slot: classic baluster 30 cm, bud vase 22 cm, round ginger-jar 24 cm, straight cylinder 30 cm; optional bouquet (state flowers). Anchors inside, rim, top",
    category: "furniture",
    tags: ["vase", "flower vase", "pottery", "ceramic", "flowers", "sideboard", "florist", "decor", "living room"],
    variants: ["classic", "bud", "round", "cylinder"],
    slots: { glaze: "ceramic.glaze", band: "metal.gold", stem: "foliage.dark", bloom: "foliage.flower", bloom2: "paint.accent" },
    anchors: ["inside", "rim", "top"],
    budget: "medium",
    states: { flowers: { desc: "bouquet in the vase", default: true, apply: (obj, v) => vis(obj, "flowers", !!v) } },
    gallery: {
      bud: { variant: "bud", slots: { glaze: "ceramic.white" } },
      round: { variant: "round", slots: { glaze: "ceramic.celadon" }, state: { flowers: false } },
      cylinder: { variant: "cylinder", slots: { glaze: "glass.tinted" } }
    },
    build(c) {
      const b = c.b;
      const pr = VASE_PROFILE[c.variant] ?? VASE_PROFILE.classic;
      const glaze = c.m("glaze");
      const vi = vessel(b, {
        profile: pr.p,
        h: pr.h,
        r: pr.r,
        wall: Math.min(6e-3, pr.r * 0.08),
        look: glaze,
        footLook: "ceramic.clay",
        footHeight: 6e-3,
        tint: (x, y, z) => 0.92 + 0.08 * Math.sin(y * 50 + Math.atan2(z, x) * 3)
      });
      if (c.variant === "cylinder") {
        liquid(b, vi, { look: M(8372176, "water"), surface: M(12116718, "water"), level: 0.62, margin: 0.06 });
        const edge = M(4160106, "tinted");
        b.add(torus(vi.outerR(pr.h) - 2e-3, 3e-3, 6, 36).rotateX(PI / 2), edge, { p: [0, pr.h - 2e-3, 0] });
        b.add(cyl(vi.outerR(3e-3) + 6e-4, 0.012, 36), edge);
      }
      const by = pr.h * (c.variant === "cylinder" ? 0.85 : 0.6);
      b.add(torus(vi.outerR(by) + 8e-4, 22e-4, 5, 40).rotateX(PI / 2), c.m("band"), { p: [0, by, 0] });
      const fl = b.part("flowers");
      const n = c.variant === "bud" ? 2 : 6;
      const rimR = vi.innerR(pr.h - 5e-3) * 0.6;
      let top = pr.h;
      for (let i = 0; i < n; i++) {
        const a = i / n * TAU + c.rnd() * 0.6;
        const tilt = n === 2 ? 0.25 : 0.35 + c.rnd() * 0.2;
        const len = (c.variant === "bud" ? 0.18 : 0.24) + c.rnd() * 0.1;
        const s = [Math.cos(a) * rimR * 0.5, pr.h * 0.5, Math.sin(a) * rimR * 0.5];
        const e = [Math.cos(a) * (rimR + Math.sin(tilt) * len), pr.h + Math.cos(tilt) * len * 0.8, Math.sin(a) * (rimR + Math.sin(tilt) * len)];
        const neck = [s[0] * 1.2, pr.h, s[2] * 1.2];
        fl.add(sweep([s, neck, e], 35e-4, { seg: 10, radial: 5 }), c.m("stem"));
        const hd = fl.at({ p: e, r: [Math.sin(a) * tilt, 0, -Math.cos(a) * tilt] });
        foliage(hd, { type: "petalRing", r: 0.054, count: 9, look: i % 2 ? doubleSided(c.m("bloom2")) : c.m("bloom"), anchor: false });
        hd.add(sphere(0.016, 10, 8), "paint.accent");
        const lf = extrude(roundShape([[0, 0], [0.014, 0.03], [0, 0.06], [-0.014, 0.03]], 7e-3, 2), 15e-4, { bevel: 0, deg: 0 });
        const lp = [neck[0] + (e[0] - neck[0]) * 0.35, neck[1] + (e[1] - neck[1]) * 0.35 + 0.01, neck[2] + (e[2] - neck[2]) * 0.35];
        fl.add(lf, c.m("stem"), { p: lp, r: [0, -a, -0.8] });
        top = Math.max(top, e[1] + 0.02);
      }
      b.mark("top", [0, top, 0]);
    }
  },
  laptop: {
    desc: "Laptop 32 x 22 cm: aluminium base with a dark keyboard (key grid) and trackpad, lid part lid hinged at the back with a `display` mesh (UVs) and logo. States open 0..1, on. Anchors display, keyboard, top",
    category: "furniture",
    tags: ["laptop", "notebook", "computer", "office", "desk", "study", "podcast", "hacker", "work"],
    slots: { body: "metal.brushed", keys: "plastic.dark", logo: "metal.chrome" },
    anchors: ["display", "keyboard", "top"],
    states: {
      open: {
        desc: "lid open 0 (closed) .. 1 (about 110 degrees)",
        default: 1,
        range: [0, 1],
        apply: (obj, v) => {
          const l = obj.getObjectByName("lid");
          if (l) l.rotation.x = -1.92 * Number(v);
        }
      },
      on: { desc: "screen lit", default: true, apply: (obj, v) => swapLook(obj, "display", !!v) }
    },
    gallery: { closed: { state: { open: 0 } } },
    build(c) {
      const b = c.b;
      const W = 0.32;
      const D = 0.22;
      const T = 0.016;
      const body = c.m("body");
      b.add(rbox(W, T, D, 6e-3), body, { p: [0, T / 2, 0] });
      b.add(rbox(W - 0.03, 15e-4, 0.105, 2e-3), c.m("keys"), { p: [0, T + 2e-4, -0.035] });
      const kw = 0.0175;
      for (let r = 0; r < 5; r++) {
        for (let k = 0; k < 14; k++) {
          const x = -W / 2 + 0.022 + k * (kw + 2e-3) + kw / 2;
          if (x > W / 2 - 0.02) continue;
          b.add(cbox(kw, 2e-3, kw * 0.95, 2e-3), "plastic.dark", { p: [x, T + 12e-4, -0.08 + r * (kw + 2e-3)] });
        }
      }
      b.add(cbox(0.1, 2e-3, kw * 0.95, 2e-3), "plastic.dark", { p: [0, T + 12e-4, -0.08 + 5 * (kw + 2e-3)] });
      b.add(rbox(0.1, 1e-3, 0.06, 4e-3), M(shadeHex(body, 0.9), "brushed"), { p: [0, T + 3e-4, 0.065] });
      b.mark("keyboard", [0, T + 2e-3, -0.035]);
      b.mark("top", [0, T, 0]);
      for (const sx of [-1, 1]) b.add(cyl(55e-4, 0.06, 14).rotateZ(PI / 2), M(shadeHex(body, 0.55), "metal"), { p: [sx * 0.085 + 0.03, T + 5e-4, -D / 2 + 3e-3] });
      const lid = b.part("lid", { p: [0, T + 5e-4, -D / 2 + 3e-3] });
      lid.add(rbox(W, 7e-3, D - 4e-3, 35e-4), body, { p: [0, 35e-4, D / 2 - 2e-3] });
      lid.add(faceZ(cyl(0.012, 8e-4, 20)).rotateX(PI), c.m("logo"), { p: [0, 72e-4, D / 2] });
      const sf = lid.at({ p: [0, -3e-4, D / 2 + 6e-3], r: [PI / 2, 0, 0] });
      const scr = sf.mesh("display", new PlaneGeometry(W - 0.024, D - 0.04), "glow.screen");
      scr.userData.looks = [uiMat("desktop"), standbyMat()];
      sf.add(rbox(W - 6e-3, D - 0.01, 8e-4, 3e-3), "plastic.dark", { p: [0, 0, -6e-4] });
      sf.mark("display", [0, 0, 1e-3]);
    }
  },
  penCup: {
    desc: "Desk pen cup 10 cm (metal mesh or ceramic) holding pens, pencils and a ruler. Anchors inside, top",
    category: "furniture",
    tags: ["pen cup", "pencil holder", "desk", "office", "stationery", "pens", "classroom"],
    variants: ["mesh", "ceramic"],
    slots: { cup: "metal.dark", pen: "plastic.secondary", pen2: "plastic.primary", pencil: "paint.accent" },
    anchors: ["inside", "top"],
    gallery: { ceramic: { variant: "ceramic" } },
    build(c) {
      const b = c.b;
      const mesh = c.variant === "mesh";
      const H = 0.1;
      const R = 0.038;
      if (mesh) {
        const cup = c.overridden("cup") ? c.m("cup") : M(8159884, "brushed");
        b.add(cyl(R, 4e-3, 24), cup);
        const g = lathe([[R, 4e-3], ...Array.from({ length: 14 }, (_, i) => [R, 4e-3 + (i + 1) * (H - 4e-3) / 14]), [R - 15e-4, H], [R - 15e-4, 4e-3]], 44, 40);
        tint(g, (x, y, z) => Math.sin(Math.atan2(z, x) * 22) * Math.sin(y * 440) > 0.15 ? 0.3 : 1);
        b.add(g, cup);
        b.add(torus(R, 2e-3, 5, 32).rotateX(PI / 2), cup, { p: [0, H, 0] });
      } else vessel(b, { profile: "mug", h: H, r: R, look: c.m("cup", "ceramic.white"), anchors: false });
      const items = [
        [c.m("pen"), 0.012, 0.01, 0.15, "pen"],
        [c.m("pen2"), -0.014, 8e-3, 0.15, "pen"],
        [c.m("pencil"), 0, -0.016, 0.18, "pencil"],
        [c.m("pencil"), -0.01, -6e-3, 0.17, "pencil"],
        ["wood.light", 0.016, -0.01, 0.2, "ruler"]
      ];
      items.forEach(([look, x, z, L, kind], i) => {
        const tilt = [z * 6, 0, -x * 6];
        const fr = b.at({ p: [x, 6e-3, z], r: tilt });
        if (kind === "ruler") {
          fr.add(rbox(0.025, L, 3e-3, 1e-3), look, { p: [0, L / 2, 0] });
          for (let k = 0; k < 12; k++) fr.add(cbox(8e-3, 12e-4, 5e-4), "ink", { p: [-8e-3, 0.1 + k * 8e-3, 16e-4] });
        } else if (kind === "pencil") {
          fr.add(cyl(35e-4, L - 0.015, 6), look);
          fr.add(cyl(35e-4, 0.015, 6, 8e-4), "wood.raw", { p: [0, L - 0.015, 0] });
          fr.add(cyl(36e-4, 8e-3, 8), "metal.steel", { p: [0, -2e-3, 0] });
        } else {
          fr.add(cyl(45e-4, L, 10), look);
          fr.add(cyl(48e-4, 0.03, 10), "plastic.dark", { p: [0, L - 0.03, 0] });
          fr.add(rbox(2e-3, 0.03, 4e-3, 1e-3), "metal.chrome", { p: [0, L - 0.025, 55e-4] });
        }
        void i;
      });
      b.mark("inside", [0, 6e-3, 0]);
      b.mark("top", [0, H, 0]);
    }
  },
  stapler: {
    desc: "Desk stapler 17 x 4 x 4.6 cm: dark base plate with a chrome anvil, dark hinge block at the rear, gently arched coloured top arm (part arm, pivots at the hinge) with a chrome staple channel and nose; 3.5 mm gap at the nose; state press 0..1 closes it. Anchors grip, tip (stapling point)",
    category: "furniture",
    tags: ["stapler", "office", "desk", "stationery", "paper", "school"],
    slots: { arm: "plastic.primary", metal: "metal.chrome", base: "plastic.dark" },
    anchors: ["grip", "tip"],
    tool: { shape: "compact", forward: [0, -1, 0] },
    states: {
      press: {
        desc: "arm pressed down 0..1 (closes the 3.5 mm nose gap)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const a = obj.getObjectByName("arm");
          if (a) a.rotation.x = 0.022 * Number(v);
        }
      }
    },
    build(c) {
      const b = c.b;
      const L = 0.17;
      const metal = c.m("metal");
      const base = c.m("base");
      const bt = 8e-3;
      b.add(rbox(0.042, bt, L, 3e-3), base, { p: [0, bt / 2 + 2e-3, 0] });
      for (const sx of [-1, 1]) for (const z of [-L / 2 + 0.02, L / 2 - 0.02]) b.add(cyl(4e-3, 2e-3, 8), "rubber.black", { p: [sx * 0.014, 0, z] });
      const ay = bt + 2e-3;
      b.add(rbox(0.028, 3e-3, 0.03, 1e-3), metal, { p: [0, ay + 15e-4, L / 2 - 0.022] });
      b.add(cbox(0.012, 8e-4, 8e-3), "metal.dark", { p: [0, ay + 3e-3, L / 2 - 0.022] });
      const hz = -L / 2 + 0.01;
      bx(b, 0.034, 0.026, 0.02, M(2500396, "plastic"), [0, ay + 0.013, hz], 4e-3);
      b.add(cyl(3e-3, 0.04, 8).rotateZ(PI / 2), metal, { p: [0.02, ay + 0.022, hz] });
      const py = ay + 0.022;
      const arm = b.part("arm", { p: [0, py, hz] });
      const al = L - 0.012;
      const noseY = ay + 3e-3 + 35e-4 - py;
      const prof = [
        [-0.01, -8e-3],
        [0.04, -9e-3],
        [0.1, noseY + 2e-3],
        [al - 6e-3, noseY],
        [al, noseY + 4e-3],
        [al, noseY + 0.014],
        [al - 0.03, 6e-3],
        [0.1, 0.0115],
        [0.05, 0.0135],
        [0.01, 0.0115],
        [-0.012, 4e-3]
      ];
      const ag = extrude(roundShape(prof, 4e-3, 3), 0.034, { bevel: 3e-3, bevelSegs: 2 });
      ag.rotateY(-PI / 2);
      arm.add(ag, c.m("arm"));
      const ang = Math.atan2(noseY + 2e-3 - -9e-3, 0.1 - 0.04);
      arm.add(rbox(0.026, 5e-3, al - 0.03, 15e-4), metal, { p: [0, (noseY - 8e-3) / 2 - 1e-3, al / 2 + 5e-3], r: [-ang * 0.6, 0, 0] });
      arm.add(rbox(0.03, 0.012, 4e-3, 15e-4), metal, { p: [0, noseY + 7e-3, al - 1e-3] });
      arm.mark("grip", [0, 0.016, L * 0.55], gripRot([0, 0, 1], [0, 1, 0]));
      arm.mark("tip", [0, noseY, al - 0.01]);
    }
  },
  paperStack: {
    desc: "Stack of A4 paper (21 x 29.7 cm, 3 cm high) with a few skewed loose sheets and a binder clip, or loose sheets in a two-tier office letter tray. Anchors top, shelf0, shelf1 (tray)",
    category: "furniture",
    tags: ["paper", "paper stack", "documents", "office", "desk", "letter tray", "paperwork", "printer paper"],
    variants: ["stack", "tray"],
    slots: { paper: "paper.white", clip: "ink", tray: "plastic.dark" },
    anchors: ["top"],
    gallery: { tray: { variant: "tray" } },
    build(c) {
      const b = c.b;
      const W = 0.21;
      const D = 0.297;
      const paper = c.m("paper");
      const stack = (fr, h, n) => {
        const nb = 5;
        for (let k = 0; k < nb; k++) {
          const hh = h / nb;
          const g = cbox(W, hh, D, 6e-4);
          tint(g, (x, y) => 0.88 + 0.12 * Math.abs(Math.sin(y * 900)));
          fr.add(g, paper, { p: [(c.rnd() - 0.5) * 7e-3, hh * (k + 0.5), (c.rnd() - 0.5) * 7e-3], r: [0, (c.rnd() - 0.5) * 0.03, 0] });
        }
        for (let i = 0; i < n; i++) fr.add(rbox(W, 8e-4, D, 3e-4), i % 2 ? paper : M(16184298, "paper"), { p: [(c.rnd() - 0.5) * 0.02, h + 4e-4 + i * 9e-4, (c.rnd() - 0.5) * 0.02], r: [0, (c.rnd() - 0.5) * 0.15, 0] });
        for (let k = 0; k < 9; k++) fr.add(cbox(W * (k % 3 === 2 ? 0.45 : 0.7), 3e-4, 4e-3), M(10133159, "paper"), { p: [-W * 0.05, h + n * 9e-4 + 8e-4, -D / 2 + 0.05 + k * 0.022] });
        return h + n * 9e-4;
      };
      if (c.variant === "tray") {
        const tray = c.overridden("tray") ? c.m("tray") : M(4605518, "plastic");
        const TW = W + 0.04;
        const TD = D + 0.03;
        for (let t = 0; t < 2; t++) {
          const y = 5e-3 + t * 0.075;
          bx(b, TW, 6e-3, TD, tray, [0, y, 0], 3e-3);
          for (const s of [-1, 1]) bx(b, 6e-3, 0.05, TD, tray, [s * (TW / 2 - 3e-3), y + 0.025, 0], 2e-3);
          bx(b, TW, 0.05, 6e-3, tray, [0, y + 0.025, -TD / 2 + 3e-3], 2e-3);
          bx(b, TW, 0.02, 6e-3, tray, [0, y + 0.01, TD / 2 - 3e-3], 2e-3);
          b.mark(`shelf${t}`, [0, y + 3e-3, 0]);
          stack(b.at({ p: [0, y + 3e-3, 0] }), t ? 0.012 : 0.02, 3);
        }
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(rod([sx * (TW / 2 - 0.01), 8e-3, sz * (TD / 2 - 0.01)], [sx * (TW / 2 - 0.01), 0.08, sz * (TD / 2 - 0.01)], 4e-3, 4e-3, 6), "metal.chrome");
        b.mark("top", [0, 0.155, 0]);
        return;
      }
      const top = stack(b, 0.03, 4);
      const cz = D / 2;
      const clip = extrude(roundShape([[-0.016, 4e-3], [0.014, -9e-3], [-0.016, -0.022]], 3e-3, 2), 0.05, { bevel: 12e-4, bevelSegs: 1 });
      clip.rotateY(-PI / 2);
      b.add(clip, c.m("clip"), { p: [0, top, cz] });
      for (const s of [-1, 1]) b.add(sweep([[s * 0.017, top + 2e-3, cz - 4e-3], [s * 0.017, top + 0.03, cz - 0.012], [s * 0.017, top + 0.05, cz - 0.03]], 16e-4, { seg: 10, radial: 5 }), "metal.chrome");
      b.add(sweep([[-0.017, top + 0.05, cz - 0.03], [0, top + 0.052, cz - 0.031], [0.017, top + 0.05, cz - 0.03]], 16e-4, { seg: 6, radial: 5 }), "metal.chrome");
      b.mark("top", [0, top, 0]);
    }
  },
  phone: {
    desc: "Phone: smartphone 15 x 7 cm lying screen-up (display mesh with UVs, camera bump, side buttons), or an office desk phone with a corded handset on its cradle, keypad and small display. State on. Anchors display, grip (smartphone / handset), keypad (desk)",
    category: "furniture",
    tags: ["phone", "smartphone", "mobile", "cell phone", "desk phone", "telephone", "office", "call"],
    variants: ["smartphone", "desk"],
    slots: { body: "plastic.dark", accent: "metal.chrome", key: "plastic.grey" },
    anchors: ["display", "grip"],
    budget: "medium",
    tool: { shape: "compact", forward: [0, 0, -1] },
    states: { on: { desc: "screen lit", default: true, apply: (obj, v) => swapLook(obj, "display", !!v) } },
    gallery: { desk: { variant: "desk" } },
    build(c) {
      const b = c.b;
      const body = c.m("body");
      if (c.variant === "smartphone") {
        const W2 = 0.072;
        const T = 8e-3;
        const L = 0.15;
        const lift = 18e-4;
        b.add(rbox(W2, T, L, 35e-4), c.m("accent"), { p: [0, lift + T / 2, 0] });
        b.add(rbox(W2 - 2e-3, 1e-3, L - 2e-3, 3e-3), body, { p: [0, lift + T - 2e-4, 0] });
        const scr2 = b.mesh("display", new PlaneGeometry(W2 - 6e-3, L - 8e-3), "glow.screen", { p: [0, lift + T + 4e-4, 0], r: [-PI / 2, 0, 0] });
        scr2.userData.looks = [uiMat("phone"), standbyMat()];
        b.add(rbox(0.012, 6e-4, 4e-3, 15e-4), "ink", { p: [0, lift + T + 7e-4, -L / 2 + 8e-3] });
        const bz = -L / 2 + 0.02;
        const bxp = -W2 / 2 + 0.019;
        b.add(rbox(0.03, lift + 1e-3, 0.03, 7e-3), M(shadeHex(body, 1.6), "satin"), { p: [bxp, (lift + 1e-3) / 2, bz] });
        for (const [x, z] of [[-7e-3, -7e-3], [7e-3, -7e-3], [-7e-3, 7e-3]]) {
          b.add(cyl(52e-4, 4e-4, 14), "metal.chrome", { p: [bxp + x, -1e-4, bz + z] });
          b.add(cyl(36e-4, 6e-4, 14), M(723984, "gloss"), { p: [bxp + x, -2e-4, bz + z] });
        }
        b.add(cyl(2e-3, 4e-4, 8), M(16773832, "satin"), { p: [bxp + 7e-3, -1e-4, bz + 7e-3] });
        for (const [z, l] of [[-0.03, 0.02], [0, 0.012], [0.016, 0.012]]) b.add(rbox(2e-3, 3e-3, l, 8e-4), c.m("accent"), { p: [z === -0.03 ? W2 / 2 + 6e-4 : -W2 / 2 - 6e-4, lift + T / 2, z] });
        b.mark("display", [0, lift + T + 5e-4, 0], [-PI / 2, 0, 0]);
        b.mark("grip", [0, lift + T / 2, 0.02], gripRot([0, 0, -1], [0, 1, 0]));
        return;
      }
      const W = 0.2;
      const D = 0.18;
      const prof = [[-D / 2, 0], [D / 2, 0], [D / 2, 0.035], [-D / 2, 0.075]];
      b.add(extrude(roundShape(prof, 0.01, 3), W, { bevel: 5e-3 }).rotateY(PI / 2), body);
      const slope = Math.atan2(0.04, D);
      const top = b.at({ p: [0.04, 0.056, 0], r: [-PI / 2 + slope, 0, 0] });
      for (let r = 0; r < 4; r++) for (let k = 0; k < 3; k++) top.add(rbox(0.019, 0.015, 6e-3, 3e-3), c.m("key"), { p: [-0.024 + k * 0.024, -0.04 + r * 0.019, 3e-3] });
      top.add(rbox(0.07, 0.025, 3e-3, 2e-3), M(1054236, "gloss"), { p: [0, 0.05, 15e-4] });
      const scr = top.mesh("display", new PlaneGeometry(0.06, 0.018), "glow.screen", { p: [0, 0.05, 33e-4] });
      scr.userData.looks = ["glow.screen", M(SCREEN_OFF, "gloss")];
      b.mark("keypad", [0.04, 0.06, 0]);
      b.mark("display", [0.04, 0.07, -0.05]);
      const hs = b.at({ p: [-0.055, 0.075, 0], r: [-slope, 0, 0] });
      hs.add(rbox(0.045, 0.025, 0.12, 0.012), body, { p: [0, 0.012, 0] });
      for (const s of [-1, 1]) hs.add(rbox(0.055, 0.03, 0.05, 0.014), body, { p: [0, 6e-3, s * 0.07] });
      b.mark("grip", [-0.055, 0.1, 0], gripRot([0, 0, 1], [0, 1, 0]));
      const c0 = [-0.075, 0.068, 0.095];
      const c1 = [-0.13, 0.012, 0.07];
      const c2 = [-0.104, 0.02, -0.02];
      const coil = [];
      const n = 110;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const a = t * 22 * TAU;
        const base = t < 0.5 ? [c0[0] + (c1[0] - c0[0]) * t * 2, c0[1] + (c1[1] - c0[1]) * t * 2, c0[2] + (c1[2] - c0[2]) * t * 2] : [c1[0] + (c2[0] - c1[0]) * (t - 0.5) * 2, c1[1] + (c2[1] - c1[1]) * (t - 0.5) * 2, c1[2] + (c2[2] - c1[2]) * (t - 0.5) * 2];
        const rr = 55e-4 * Math.min(1, t * 12, (1 - t) * 12);
        coil.push([base[0] + Math.cos(a) * rr, Math.max(6e-3, base[1] + Math.sin(a) * rr), base[2]]);
      }
      b.add(sweep(coil, 2e-3, { seg: 300, radial: 4 }), M(shadeHex(body, 2.2), "plastic"));
      b.add(rbox(6e-3, 0.012, 0.012, 2e-3), M(1381914, "plastic"), { p: [-0.101, 0.02, -0.02] });
    }
  },
  fan: {
    desc: "Electric fan: pedestal fan 1.3 m or desk fan 42 cm; round base with speed buttons, pole, motor head (part head, oscillates about Y), wire cage and three blades (part blades, spin about Z). States spin (turns), oscillate (-1..1), on. Anchors blades, head",
    category: "furniture",
    tags: ["fan", "electric fan", "pedestal fan", "desk fan", "office", "summer", "cooling", "wind"],
    variants: ["pedestal", "desk"],
    slots: { body: "plastic.white", blade: "plastic.secondary", cage: "metal.chrome", button: "plastic.grey" },
    anchors: ["blades", "head"],
    budget: "medium",
    states: {
      spin: {
        desc: "blade rotation in turns (animate 0..1 repeatedly)",
        default: 0.05,
        range: [0, 1],
        apply: (obj, v) => {
          const b = obj.getObjectByName("blades");
          if (b) b.rotation.z = Number(v) * TAU;
        }
      },
      oscillate: {
        desc: "head yaw -1 (left) .. 1 (right), about 35 degrees",
        default: 0,
        range: [-1, 1],
        apply: (obj, v) => {
          const h = obj.getObjectByName("head");
          if (h) h.rotation.y = 0.6 * Number(v);
        }
      },
      on: { desc: "power lamp lit", default: true, apply: (obj, v) => swapLook(obj, "power", !!v) }
    },
    gallery: { desk: { variant: "desk", state: { oscillate: 0.6 } } },
    build(c) {
      const b = c.b;
      const desk = c.variant === "desk";
      const body = c.m("body");
      const cage = c.m("cage");
      const R = desk ? 0.15 : 0.22;
      const poleH = desk ? 0.2 : 1.05;
      const baseR = desk ? 0.11 : 0.2;
      if (desk) {
        b.add(lathe([[0, 0], [baseR, 0], [baseR + 5e-3, 0.012], [baseR * 0.9, 0.035], [0.04, 0.045], [0, 0.046]], 32, 40), body);
        for (let i = 0; i < 3; i++) button(b.at({ p: [-0.03 + i * 0.03, 0.03, baseR * 0.82], r: [-0.5, 0, 0] }), { r: 9e-3, look: c.m("button"), ring: false, name: `speed${i}` });
      } else {
        b.add(lathe([[0, 0], [baseR - 0.01, 0], [baseR, 8e-3], [baseR, 0.026], [baseR - 0.012, 0.036], [0.05, 0.04], [0, 0.04]], 40, 40), M(3816772, "satin"));
        b.add(torus(baseR - 0.012, 4e-3, 6, 40).rotateX(PI / 2), "rubber.black", { p: [0, 4e-3, 0] });
        b.add(lathe([[0, 0.038], [0.05, 0.038], [0.045, 0.06], [0.028, 0.065], [0, 0.065]], 20, 40), body);
        const cz2 = baseR * 0.62;
        const con = b.at({ p: [0, 0.036, cz2] });
        con.add(rbox(0.13, 0.034, 0.07, 0.01), body, { p: [0, 0.017, 0] });
        for (let i = 0; i < 3; i++) button(con.at({ p: [-0.035 + i * 0.035, 0.019, 0.0355] }), { r: 9e-3, look: c.m("button"), ring: false, name: `speed${i}` });
      }
      const pw = b.mesh("power", sphere(4e-3, 8, 6), "glow.ok", desk ? { p: [0.065, 0.032, baseR * 0.8] } : { p: [0.052, 0.055, baseR * 0.62 + 0.0355] });
      pw.userData.looks = ["glow.ok", M(3821632, "plastic")];
      b.add(rod([0, 0.04, 0], [0, poleH, 0], desk ? 0.016 : 0.018, desk ? 0.014 : 0.014, 12), desk ? body : "metal.chrome");
      if (!desk) b.add(cyl(0.024, 0.04, 12), body, { p: [0, poleH * 0.55, 0] });
      const hy = poleH + 0.06;
      const head = b.part("head", { p: [0, hy, 0] });
      head.add(cyl(0.022, 0.05, 12), body, { p: [0, -0.06, 0] });
      const hd = head.at({ p: [0, 0, 0.045] });
      hd.add(rbox(0.05, 0.03, 0.06, 0.01), body, { p: [0, -5e-3, -0.045] });
      hd.add(lathe([[0, -0.115], [0.035, -0.114], [0.052, -0.105], [0.065, -0.075], [0.066, -0.05], [0.06, -0.01], [0.03, 0], [0, 0]], 28, 40).rotateX(PI / 2), body, { p: [0, 0.02, 0] });
      for (const zz of [-0.08, -0.06]) hd.add(torus(0.0655, 22e-4, 4, 28), M(shadeHex(body, 0.7), "plastic"), { p: [0, 0.02, zz] });
      hd.add(faceZ(cyl(0.024, 4e-3, 16)), M(shadeHex(body, 0.6), "plastic"), { p: [0, 0.02, -0.118] });
      hd.add(sphere(0.012, 10, 8), c.m("button"), { p: [0, 0.075, -0.09] });
      const cz = 0.06;
      const cf = hd.at({ p: [0, 0.02, cz] });
      cf.add(torus(R, 4e-3, 6, 40), body, { p: [0, 0, 0] });
      for (const rr of [R * 0.35, R * 0.6, R * 0.82]) {
        cf.add(torus(rr, 17e-4, 4, 28), cage, { p: [0, 0, 0.05 * (1 - rr / R) + 4e-3] });
        cf.add(torus(rr, 17e-4, 4, 28), cage, { p: [0, 0, -0.06 + 0.02 * (1 - rr / R)] });
      }
      const nw = 20;
      for (let i = 0; i < nw; i++) {
        const a = i / nw * TAU;
        const pts = (zs) => [[Math.cos(a) * 0.04, Math.sin(a) * 0.04, zs * 0.055], [Math.cos(a) * R * 0.6, Math.sin(a) * R * 0.6, zs * 0.034], [Math.cos(a) * R, Math.sin(a) * R, 0]];
        cf.add(sweep(pts(1), 17e-4, { seg: 4, radial: 4, caps: true }), cage);
        cf.add(sweep(pts(-1.15), 17e-4, { seg: 4, radial: 4, caps: true }), cage);
      }
      cf.add(faceZ(cyl(0.04, 6e-3, 20)), body, { p: [0, 0, 0.054] });
      cf.add(faceZ(cyl(0.025, 2e-3, 20)), c.m("blade"), { p: [0, 0, 0.06] });
      cf.add(faceZ(cyl(0.035, 0.02, 16)), body, { p: [0, 0, -0.08] });
      const bl = hd.part("blades", { p: [0, 0.02, cz - 0.02] });
      bl.add(faceZ(cyl(0.03, 0.025, 16)), c.m("blade"), { p: [0, 0, -0.012] });
      for (let i = 0; i < 3; i++) {
        const a = i / 3 * TAU;
        const sh = roundShape([[0.02, -0.02], [R * 0.6, -R * 0.32], [R * 0.9, -R * 0.12], [R * 0.88, R * 0.15], [0.02, 0.025]], R * 0.12, 3);
        const g = extrude(sh, 3e-3, { bevel: 1e-3 });
        deform(g, (p) => p.z += p.y / R * 0.04);
        bl.add(g, c.m("blade"), { r: [0, 0, a] });
      }
      hd.mark("blades", [0, 0.02, cz]);
      b.mark("head", [0, hy, 0]);
    }
  }
};
const lib311b = { ...partA, ...partB, ...partC, ...partD };
export {
  lib311b
};
