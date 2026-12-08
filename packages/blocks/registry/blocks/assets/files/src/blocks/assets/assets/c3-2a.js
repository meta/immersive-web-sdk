/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BufferAttribute, Color, Group, Mesh, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, Shape } from "@iwsdk/core";
import { aim, basis, gripRot } from "../builder.js";
import { box, lathe, merge, paint, PI, rbox, rod, TAU } from "../core.js";
import { blob, cyl, deform, ellipsoid, rboxN, extrude, grain, roundShape, sphere, surface, sweep, torus } from "../geo.js";
import { M, tint } from "../look.js";
import { blade } from "../parts/blade.js";
import { button, dial, knob, labelPlate, lamp } from "../parts/controls.js";
import { flame, puffs } from "../parts/fx.js";
import { handle } from "../parts/handle.js";
import { liquid, setLiquidLevel, vessel } from "../parts/vessel.js";
const flatRing = (R, r, radial = 6, tub = 32) => torus(R, r, radial, tub).rotateX(PI / 2);
const faceZ = (g) => g.rotateX(PI / 2);
function show(obj, name, on) {
  obj.traverse((o) => {
    if (o.name === name) o.visible = on;
  });
}
function showPrefix(obj, prefix, on) {
  obj.traverse((o) => {
    if (o.name.startsWith(prefix)) o.visible = on;
  });
}
function rotPart(obj, name, axis, a) {
  const p = obj.getObjectByName(name);
  if (p) p.rotation[axis] = a;
}
function liftPart(obj, name, dy, tilt = 0) {
  const p = obj.getObjectByName(name);
  if (!p) return;
  if (p.userData.y0 === void 0) p.userData.y0 = p.position.y;
  p.position.y = p.userData.y0 + dy;
  p.rotation.z = tilt;
}
function slidePart(obj, name, dz) {
  const p = obj.getObjectByName(name);
  if (!p) return;
  if (p.userData.z0 === void 0) p.userData.z0 = p.position.z;
  p.position.z = p.userData.z0 + dz;
}
function wrapLabel(b, o) {
  const n = o.wrap ?? 0;
  const W = n ? TAU * o.R : o.w;
  const m = labelPlate(b.at({ p: [0, o.y, o.R] }), { w: n ? W / n : o.w, h: o.h, text: o.text, bg: o.bg, fg: o.fg, plate: false });
  const g = new PlaneGeometry(W, o.h, n ? 40 : 12, 1);
  const p = g.getAttribute("position");
  const nr = g.getAttribute("normal");
  for (let i = 0; i < p.count; i++) {
    const a = p.getX(i) / o.R;
    p.setXYZ(i, Math.sin(a) * o.R, p.getY(i), Math.cos(a) * o.R - o.R);
    nr.setXYZ(i, Math.sin(a), 0, Math.cos(a));
  }
  if (n) {
    const uv = g.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * n + (n % 2 ? 0 : 0.5));
    const mat = m.material;
    if (mat.map) {
      const t = mat.map.clone();
      t.wrapS = RepeatWrapping;
      t.needsUpdate = true;
      mat.map = t;
    }
  }
  g.setAttribute("color", new BufferAttribute(new Float32Array(p.count * 3).fill(1), 3));
  m.geometry.dispose();
  m.geometry = g;
}
function ribbedCap(r, h, n = 18) {
  const seg = n * 2;
  return deform(lathe([[r * 0.96, -15e-4], [r, 0], [r, h * 0.9], [r * 0.93, h], [r * 0.5, h + 4e-4], [0, h + 4e-4]], seg, 0), (q) => {
    const k = Math.round((Math.atan2(q.x, q.z) + TAU) % TAU / (TAU / seg));
    if (k % 2 === 0 && Math.hypot(q.x, q.z) > r * 0.98) {
      q.x *= 1.055;
      q.z *= 1.055;
    }
  });
}
function plateGeo(R, h, t = 6e-3, well = 0.55) {
  return lathe(
    [
      [0, 2e-3],
      [R * 0.4, 2e-3],
      [R * 0.42, 0],
      [R * 0.47, 0],
      [R * 0.52, t * 0.5],
      [R * 0.96, h * 0.8],
      [R, h],
      [R * 0.985, h + 15e-4],
      [R * 0.94, h - 5e-4],
      [R * well, t + 1e-3],
      [R * (well - 0.05), t],
      [0, t]
    ],
    R > 0.1 ? 44 : 32,
    40
  );
}
function openBox(b, w, h, d, t, outer, inner, y0 = 0) {
  const r = Math.min(6e-3, t * 0.3);
  b.add(rbox(t, h, d, r), outer, { p: [-(w - t) / 2, y0 + h / 2, 0] });
  b.add(rbox(t, h, d, r), outer, { p: [(w - t) / 2, y0 + h / 2, 0] });
  b.add(rbox(w - t * 2 + 4e-3, t, d, r), outer, { p: [0, y0 + t / 2, 0] });
  b.add(rbox(w - t * 2 + 4e-3, t, d, r), outer, { p: [0, y0 + h - t / 2, 0] });
  b.add(rbox(w - t * 2 + 4e-3, h - t * 2 + 4e-3, t, r), outer, { p: [0, y0 + h / 2, -(d - t) / 2] });
  const L = 3e-3;
  const iw = w - 2 * t;
  const ih = h - 2 * t;
  const id = d - t - 6e-3;
  const zc = t / 2 - 3e-3;
  for (const s of [-1, 1]) b.add(rbox(L, ih, id, 1e-3), inner, { p: [s * (iw / 2 - L / 2), y0 + h / 2, zc] });
  b.add(rbox(iw - 2e-3, L, id, 1e-3), inner, { p: [0, y0 + t + L / 2, zc] });
  b.add(rbox(iw - 2e-3, L, id, 1e-3), inner, { p: [0, y0 + h - t - L / 2, zc] });
  b.add(rbox(iw - 2e-3, ih - 2e-3, L, 1e-3), inner, { p: [0, y0 + h / 2, -d / 2 + t + L / 2] });
}
function barHandle(b, p, len, look, off = 0.035, r = 0.01, vertical = false) {
  const [x, y, z] = p;
  if (vertical) {
    handle(b.at({ p: [x, y - len / 2, z + off] }), { type: "straight", len, r, look, knob: false, anchor: false, oval: 1 });
    for (const s of [-1, 1]) b.add(rod([x, y + s * len * 0.4, z], [x, y + s * len * 0.4, z + off], r * 0.6, r * 0.6, 8), look);
  } else {
    handle(b.at({ p: [x - len / 2, y, z + off], r: [0, 0, -PI / 2] }), { type: "straight", len, r, look, knob: false, anchor: false, oval: 1 });
    for (const s of [-1, 1]) b.add(rod([x + s * len * 0.4, y, z], [x + s * len * 0.4, y, z + off], r * 0.6, r * 0.6, 8), look);
  }
}
function archBand(wo, ho, wi, hi) {
  const s = new Shape();
  s.moveTo(-wo / 2, 0);
  s.lineTo(-wo / 2, ho - wo / 2);
  s.absarc(0, ho - wo / 2, wo / 2, PI, 0, true);
  s.lineTo(wo / 2, 0);
  s.lineTo(wi / 2, 0);
  s.lineTo(wi / 2, hi - wi / 2);
  s.absarc(0, hi - wi / 2, wi / 2, 0, PI, false);
  s.lineTo(-wi / 2, 0);
  s.closePath();
  return s;
}
function archShape(w, h) {
  const s = new Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, h - w / 2);
  s.absarc(0, h - w / 2, w / 2, 0, PI, false);
  s.closePath();
  return s;
}
function gasRing(b, name, at, R, look) {
  const f = b.part(name, { p: at });
  const n = 10;
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU;
    f.add(lathe([[0, 0], [8e-3, 3e-3], [6e-3, 0.018], [0, 0.032]], 6, 70), look, { p: [Math.cos(a) * R, 0, Math.sin(a) * R], r: [Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4] });
  }
}
function flatLiquid(obj, name = "liquid") {
  obj.traverse((o) => {
    const m = o;
    if (o.name !== name || !m.isMesh) return;
    if (!m.userData.noRecv) {
      m.userData.noRecv = true;
      Object.defineProperty(m, "receiveShadow", { get: () => false, set: () => {
      }, configurable: true });
    }
    const mats = m.material;
    if (Array.isArray(mats) && mats[1] && !mats[1].userData.soft) {
      const sd = mats[0].clone();
      sd.emissive.copy(sd.color).multiplyScalar(0.3);
      sd.userData.soft = true;
      const sm = mats[1].clone();
      sm.emissive.copy(sm.color).multiplyScalar(0.42);
      sm.userData.soft = true;
      m.material = [sd, sm];
    }
    const g = m.geometry;
    const gr = g.groups[1];
    if (!gr) return;
    const p = g.getAttribute("position");
    const n = g.getAttribute("normal");
    let y = -Infinity;
    for (let i = gr.start; i < gr.start + gr.count; i++) y = Math.max(y, p.getY(i));
    for (let i = gr.start; i < gr.start + gr.count; i++) {
      p.setY(i, y);
      n.setXYZ(i, 0, 1, 0);
    }
    p.needsUpdate = true;
    n.needsUpdate = true;
  });
}
const fillState = (desc, def) => ({
  desc,
  default: def,
  range: [0, 1],
  apply: (obj, v) => {
    setLiquidLevel(obj, Number(v));
    flatLiquid(obj);
  }
});
// ------------------------------------------------------------------ cooking pot process states (v96)
// Muse round 2 ramen stall: both apps cooked in a cookingPot with `lid: 0` (the lid ON: lid is "open 0..1" across the
// catalog) and moved `fill` 0.7 -> 1 under it; there was no state for a boil, the noodles or doneness, so the judges saw
// "static pot shots with no visible noodles or timer". The lid now defaults to off, and boil / steam / contents /
// cooked show the process on the pot itself, readable from 1-1.5 m.
const POT_CONTENTS = ["none", "noodles", "pasta", "dumplings", "vegetables", "eggs"];
const POT_COLORS = {
  noodles: [15918786, 16172101, 8015906],
  pasta: [15790246, 15911002, 8015906],
  dumplings: [16053476, 15911290, 6964002],
  vegetables: [6205515, 4028202, 2299927],
  eggs: [16447473, 16380117, 7031330]
};
const potWarned = /* @__PURE__ */ new WeakSet();
const POT_WHITE = /* @__PURE__ */ new Color(16777215);
const potC1 = /* @__PURE__ */ new Color();
const potC2 = /* @__PURE__ */ new Color();
function potLiquid(o) {
  let m = null;
  o.traverse((c) => {
    if (!m && c.isMesh && c.name === "liquid" && c.userData.liquid) m = c;
  });
  return m;
}
function potSurface(o) {
  const m = potLiquid(o);
  if (!m) return null;
  const d = m.userData.liquid;
  const level = Number(m.userData.level ?? 0);
  const y = d.floorY + (d.maxY - d.floorY) * level;
  let r = d.pts[d.pts.length - 1][0];
  for (let i = 1; i < d.pts.length; i++) {
    if (y <= d.pts[i][1]) {
      const [r0, y0] = d.pts[i - 1];
      const [r1, y1] = d.pts[i];
      r = r0 + (r1 - r0) * (y - y0) / Math.max(1e-9, y1 - y0);
      break;
    }
  }
  return { y: y + m.position.y, r: Math.max(0.01, r - d.inset), level, mesh: m };
}
function potExtras(o) {
  let g = o.getObjectByName("potExtras");
  if (!g) {
    g = new Group();
    g.name = "potExtras";
    const m = potLiquid(o);
    (m?.parent ?? o).add(g);
  }
  const s = potSurface(o);
  if (s) {
    g.position.y = s.y;
    g.userData.r = s.r;
    g.visible = s.level > 1e-3 || o.userData.states?.contents !== "none";
  }
  return g;
}
function potBoilGeo(r, n, seed) {
  const geos = [];
  let k = seed;
  const rnd = () => (k = (k * 16807 + 11) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + rnd() * 0.5;
    const d = r * 0.86 * Math.sqrt((i + 0.5) / n);
    const br = r * (0.035 + rnd() * 0.045);
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (i % 3 === 2) geos.push(paint(flatRing(br, br * 0.18, 4, 12).translate(x, 2e-3, z), () => 16316664));
    else geos.push(paint(sphere(br, 8, 4).scale(1, 0.55, 1).translate(x, 0, z), () => 16119285));
  }
  return merge(geos, true);
}
function potBoil(o, v) {
  const g = potExtras(o);
  const r = g.userData.r ?? 0.1;
  for (const [lvl, n, seed] of [[1, 10, 3], [2, 12, 11]]) {
    let p = g.getObjectByName(`boil${lvl}`);
    if (!p && v > 0) {
      p = new Mesh(potBoilGeo(r, n, seed), M("vc.gloss"));
      p.name = `boil${lvl}`;
      p.castShadow = false;
      g.add(p);
    }
    if (p) p.visible = lvl === 1 ? v > 0.05 : v > 0.55;
  }
  const m = potLiquid(o);
  const mats = m && Array.isArray(m.material) ? m.material : null;
  if (mats && mats[1]) {
    const top = mats[1];
    if (!top.userData.boilBase) top.userData.boilBase = top.color.clone();
    top.color.copy(top.userData.boilBase).lerp(POT_WHITE, 0.22 * clamp01v(v));
    top.emissive.copy(top.color).multiplyScalar(0.42);
  }
}
function clamp01v(v) {
  return Math.min(1, Math.max(0, Number(v) || 0));
}
function potContentsGeo(kind, r, seed) {
  const geos = [];
  let k = seed;
  const rnd = () => (k = (k * 16807 + 11) % 2147483647) / 2147483647;
  if (kind === "noodles" || kind === "pasta") {
    geos.push(paint(lathe([[0, 0.12 * r], [r * 0.45, 0.1 * r], [r * 0.8, 0.04 * r], [r * 0.94, -0.03 * r], [0, -0.03 * r]], 28, 60), () => 15790320));
    const n = kind === "noodles" ? 18 : 26;
    for (let i = 0; i < n; i++) {
      if (kind === "noodles") {
        const cx = (rnd() - 0.5) * r * 0.9, cz = (rnd() - 0.5) * r * 0.9;
        const rr = r * (0.22 + rnd() * 0.3);
        const a0 = rnd() * TAU, sw = PI * (1.1 + rnd() * 0.9);
        const pts = [];
        for (let j = 0; j <= 10; j++) {
          const a = a0 + sw * j / 10;
          let x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
          const dd = Math.hypot(x, z);
          if (dd > r * 0.9) {
            x *= r * 0.9 / dd;
            z *= r * 0.9 / dd;
          }
          pts.push([x, r * (0.12 * (1 - Math.min(1, Math.hypot(x, z) / r) ** 2) + 0.03 + 0.03 * Math.sin(j * 1.3 + i)), z]);
        }
        geos.push(paint(sweep(pts, r * 0.045, { seg: 14, radial: 5, caps: true }), () => 15132390 + (i % 3) * 65793));
      } else {
        const a = i * 2.39996, d = r * 0.8 * Math.sqrt((i + 0.5) / n);
        geos.push(paint(cyl(r * 0.05, r * 0.24, 8).rotateZ(PI / 2).rotateY(rnd() * TAU).translate(Math.cos(a) * d, r * 0.06, Math.sin(a) * d), () => 15132390));
      }
    }
  } else if (kind === "dumplings" || kind === "eggs") {
    const n = kind === "eggs" ? 5 : 8;
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996, d = i === 0 ? 0 : r * 0.62 * Math.sqrt(i / (n - 1));
      const s = r * (kind === "eggs" ? 0.26 : 0.22);
      const g = kind === "eggs" ? ellipsoid(s * 0.78, s, s * 0.78, 12, 8).rotateZ(PI / 2) : blob([s, s * 0.7, s * 0.85], { seed: i + 1, amp: 0.12, detail: 2, smoothDeg: 80 });
      geos.push(paint(g.rotateY(rnd() * TAU).translate(Math.cos(a) * d, s * 0.25, Math.sin(a) * d), () => 16777215));
    }
  } else {
    for (let i = 0; i < 16; i++) {
      const a = i * 2.39996 + rnd(), d = r * 0.78 * Math.sqrt((i + 0.5) / 16);
      const s = r * (0.17 + rnd() * 0.08);
      geos.push(paint(rbox(s, s * 0.8, s, s * 0.15).rotateY(rnd() * TAU).rotateX(rnd()).translate(Math.cos(a) * d, s * 0.2, Math.sin(a) * d), () => 13421772 + (i % 4) * 1052688));
    }
  }
  return merge(geos, true);
}
function potContents(o, kind) {
  const g = potExtras(o);
  for (const k of POT_CONTENTS) {
    const p = g.getObjectByName(`contents:${k}`);
    if (p) p.visible = k === kind;
  }
  if (kind === "none" || !POT_COLORS[kind]) return;
  if (!g.getObjectByName(`contents:${kind}`)) {
    const mat = M("vc.satin").clone();
    mat.name = `${mat.name}_pot`;
    const p = new Mesh(potContentsGeo(kind, g.userData.r ?? 0.1, 7), mat);
    p.name = `contents:${kind}`;
    p.castShadow = false;
    g.add(p);
  }
  potCooked(o, Number(o.userData.states?.cooked ?? 0), kind);
}
function potCooked(o, v, kind = o.userData.states?.contents) {
  const g = o.getObjectByName("potExtras");
  const p = g?.getObjectByName(`contents:${kind}`);
  const cols = POT_COLORS[kind];
  if (!p || !cols) return;
  const d = Math.min(2, Math.max(0, Number(v) || 0));
  const c = d <= 1 ? potC1.set(cols[0]).lerp(potC2.set(cols[1]), d) : potC1.set(cols[1]).lerp(potC2.set(cols[2]), d - 1);
  p.material.color.copy(c);
  if (p.material.emissive) p.material.emissive.copy(c).multiplyScalar(0.15);
}
/** Two soft plumes rising from the rim, built on first use (the `steam` state shows and scales them). */
function potSteam(o, v) {
  let st = o.getObjectByName("steam");
  if (!st && v > 0.05) {
    const m = potLiquid(o);
    const d = m?.userData.liquid;
    const r = d ? d.pts[d.pts.length - 1][0] : 0.1;
    const rimY = (d ? d.maxY / 0.88 : 0.2) + (m?.position.y ?? 0);
    const geos = [];
    for (let k = 0; k < 3; k++) {
      const a = k / 3 * TAU + 0.6;
      const bx = Math.cos(a) * r * 0.45, bz = Math.sin(a) * r * 0.45;
      for (let i = 0; i < 5; i++) {
        const t = i / 4;
        const rr = r * (0.09 + 0.2 * t);
        geos.push(blob([rr * 1.2, rr * 0.9, rr * 1.05], { seed: k * 7 + i + 1, amp: 0.18, detail: 2, smoothDeg: 85 }).translate(bx + Math.sin(t * 2.6 + k) * r * 0.3 * t, rr * 0.5 + t * r * 2.3, bz + Math.cos(t * 2.2 + k) * r * 0.2 * t));
      }
    }
    st = new Mesh(merge(geos, false), M("steam"));
    st.name = "steam";
    st.castShadow = false;
    st.position.y = rimY;
    (m?.parent ?? o).add(st);
  }
  if (!st) return;
  st.visible = v > 0.05;
  st.scale.set(1, 0.4 + 0.6 * clamp01v(v), 1);
}
function potLidWarn(o, what) {
  const lid = Number(o.userData.states?.lid ?? 1);
  if (lid > 0.5 || potWarned.has(o)) return;
  potWarned.add(o);
  console.warn(`cookingPot: ${what} sits under a closed lid (lid ${lid}: the lid is ON and hides the inside). Use lid: 1 (off, the default) or setAssetState(pot, 'lid', 1) so the player sees it`);
}
function placePart(obj, name, on, p, r = [0, 0, 0]) {
  const o = obj.getObjectByName(name);
  if (!o) return;
  if (!o.userData.pose0) o.userData.pose0 = { p: o.position.toArray(), r: [o.rotation.x, o.rotation.y, o.rotation.z] };
  const z = o.userData.pose0;
  const pp = on ? p : z.p;
  const rr = on ? r : z.r;
  o.position.set(pp[0], pp[1], pp[2]);
  o.rotation.set(rr[0], rr[1], rr[2]);
}
function noShadow(obj, name) {
  obj.traverse((o) => {
    if (o.name !== name) return;
    o.traverse((m) => {
      if (m.isMesh && !m.userData.noShadow) {
        m.userData.noShadow = true;
        Object.defineProperty(m, "castShadow", { get: () => false, set: () => {
        }, configurable: true });
      }
    });
  });
}
const SMOKE = new MeshStandardMaterial({ color: 15329770, emissive: 6974058, transparent: true, opacity: 0.32, roughness: 1, metalness: 0, depthWrite: false });
const FROST = new MeshStandardMaterial({ color: 12904443, emissive: 1846326, transparent: true, opacity: 0.55, roughness: 0.12, metalness: 0, vertexColors: true, depthWrite: false });
const FROST_CORE = new MeshStandardMaterial({ color: 16777215, emissive: 4870744, transparent: true, opacity: 0.38, roughness: 0.7, metalness: 0, depthWrite: false });
function knifeBlade(b, o) {
  const { len: L, w: W, t } = o;
  const yan = o.style === "yanagiba";
  const bellyStart = yan ? 0.78 : 0.6;
  const tipX = yan ? 0.03 * W : 0.1 * W;
  const edgeX = (y) => {
    const u = (y / L - bellyStart) / (1 - bellyStart);
    if (u <= 0) return W;
    return tipX + (W - tipX) * Math.sqrt(Math.max(0, 1 - u * u));
  };
  const spineX = (y) => yan ? tipX * Math.max(0, (y / L - 0.9) / 0.1) : tipX * Math.max(0, (y / L - 0.72) / 0.28) ** 2;
  const pts = [[0, 0], [W, 0]];
  for (let i = 1; i <= 14; i++) {
    const y = L * (bellyStart + (1 - bellyStart) * i / 14) - (i === 14 ? 1e-4 : 0);
    pts.push([edgeX(y), y]);
  }
  for (let i = 1; i <= 6; i++) {
    const y = L * (1 - i / 6 * 0.3);
    pts.push([spineX(y), y]);
  }
  const radius = pts.map((_, i) => i < 2 ? W * 0.03 : 0);
  const thick = (x, y) => {
    const e = Math.max(1e-4, edgeX(y));
    return Math.max(0.12, 1 - 0.88 * Math.min(1, Math.max(0, x / e)) ** 1.4);
  };
  const g = extrude(roundShape(pts, radius, 2), t, {
    bevel: 3e-4,
    bevelSegs: 1,
    deg: 30,
    warp: (q) => {
      if (yan) {
        const e = Math.max(1e-4, edgeX(q.y));
        const f = q.x / e;
        if (q.z > 0 && f > 0.62) q.z *= Math.max(0.1, 1 - (f - 0.62) / 0.38);
      } else q.z *= thick(q.x, q.y);
    }
  });
  tint(g, (x, y, z) => {
    const d = edgeX(y) - x;
    if (d < 3e-3) return 1.25;
    if (yan) {
      const f = x / Math.max(1e-4, edgeX(y));
      if (z > 0 && Math.abs(f - 0.62) < 0.035) return 0.5;
      return z > 0 && f > 0.62 ? 0.95 : 0.7;
    }
    return x < W * 0.12 ? 0.55 : 0.68;
  });
  b.add(g, o.look);
  return { edgeX, tipX };
}
function steelShine(x, y, z) {
  const g = (d, w) => Math.exp(-(d * d) / w);
  const a = Math.atan2(x, z);
  return 1.08 + 0.5 * g(a - 0.55, 0.05) + 0.25 * g(a + 0.35, 0.03) - 0.3 * g(a - 1.6, 0.25) - 0.25 * g(a + 2.2, 0.4) + 0.04 * Math.sin(y * 60);
}
const GAS_BLUE = M(5213439, "glow");
const hash = (k) => (Math.sin(k * 12.9898) * 43758.5453 % 1 + 1) % 1;
const CUPS = ["mug", "paper", "glass", "espresso", "latte", "party", "cocktail", "coupe"];
const BOTTLES = ["water", "soda", "wine", "juice", "liquor", "syrup", "oil"];
const lib32a = {
  // ================================================================ P0
  cookingPot: {
    desc: "Cooking pot that shows its cooking: 26 cm steel stock pot (two side handles), 18 cm saucepan (long handle, glass lid) or 48 cm iron cauldron on legs with a bail. States fill (soup level), lid (0 = on and hiding the inside, 1 = off, the default), boil (bubbles and froth), steam, contents (noodles, pasta, dumplings, vegetables, eggs at the surface) and cooked (their colour raw > cooked > burnt); fx processState(pot) adds a progress ring, live bubbles and a timer",
    category: "kitchen",
    tags: ["pot", "stockpot", "saucepan", "cauldron", "soup", "cook", "boil", "potion"],
    variants: ["stock", "saucepan", "cauldron"],
    slots: { body: "metal.steel", handle: "plastic.dark", soup: "liquid.juice" },
    anchors: ["inside", "surface", "rim", "grip"],
    budget: "medium",
    heroScale: 1.2,
    ao: 0.4,
    states: {
      fill: {
        desc: "soup level 0..1",
        default: 0.6,
        range: [0, 1],
        apply: (obj, v) => {
          setLiquidLevel(obj, Number(v));
          flatLiquid(obj);
          potExtras(obj);
          if (Number(v) > 0 && obj.userData.states?.lid !== void 0) potLidWarn(obj, `fill ${v}`);
        }
      },
      lid: {
        desc: "lid 0 = ON (closed: hides the soup, boil and contents) .. 0.5 = slid aside on the rim, a crescent vent gap .. 1 = off (default: the inside shows)",
        default: 1,
        range: [0, 1],
        apply: (obj, v, api) => {
          const p = obj.getObjectByName("lid");
          if (!p) return;
          if (p.userData.x0 === void 0) p.userData.x0 = p.position.x;
          const t = Number(v);
          p.visible = t <= 0.75;
          p.position.x = t > 0.75 ? p.userData.x0 : p.userData.x0 - Math.min(1, t / 0.5) * 0.3 * (api.variant === "saucepan" ? 0.09 : 0.13);
        }
      },
      boil: {
        desc: "rolling boil 0..1: bubbles and froth on the surface (more above 0.55), a lighter surface",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          potBoil(obj, Number(v));
          if (Number(v) > 0) potLidWarn(obj, `boil ${v}`);
        }
      },
      steam: { desc: "steam rising over the pot 0..1", default: 0, range: [0, 1], apply: (obj, v) => potSteam(obj, Number(v)) },
      contents: {
        desc: "what cooks in it, at the soup surface: none, noodles, pasta, dumplings, vegetables, eggs (colour from `cooked`)",
        default: "none",
        values: POT_CONTENTS,
        apply: (obj, v) => {
          potContents(obj, String(v));
          if (v !== "none") potLidWarn(obj, `contents ${v}`);
        }
      },
      cooked: { desc: "contents doneness 0 raw .. 1 cooked .. 2 burnt (their colour)", default: 0, range: [0, 2], apply: (obj, v) => potCooked(obj, Number(v)) }
    },
    gallery: {
      closed: { state: { lid: 0 } },
      ajar: { state: { lid: 0.5 } },
      boiling: { state: { boil: 1, steam: 1, fill: 0.75 } },
      noodles: { state: { boil: 1, steam: 0.8, fill: 0.75, contents: "noodles", cooked: 1 } },
      saucepan: { variant: "saucepan", state: { boil: 0.6 } },
      cauldron: { variant: "cauldron", state: { fill: 0.85, boil: 1 } }
    },
    build(c) {
      const b = c.b;
      if (c.variant === "cauldron") {
        const iron = c.m("body", "metal.iron");
        const legH = 0.07;
        const H = 0.34;
        const bb = b.at({ p: [0, legH, 0] });
        const v2 = vessel(bb, { profile: "cauldron", h: H, r: 0.24, wall: 0.012, look: iron, lip: "roll", seg: 40 });
        flatLiquid(liquid(bb, v2, { look: c.m("soup", "liquid.tea"), surface: c.overridden("soup") ? void 0 : M(9425226, "glow"), level: 0.6, margin: 0.06 }));
        for (let i = 0; i < 3; i++) {
          const a = i / 3 * TAU + PI / 2;
          b.add(rod([Math.cos(a) * 0.08, legH + 0.03, Math.sin(a) * 0.08], [Math.cos(a) * 0.15, 0.012, Math.sin(a) * 0.15], 0.022, 0.015, 8), iron);
          b.add(sphere(0.018, 8, 6), iron, { p: [Math.cos(a) * 0.15, 0.012, Math.sin(a) * 0.15] });
        }
        const yb = legH + H * 0.86;
        const span = 2 * v2.outerR(H * 0.86) + 0.02;
        const hx = span / 2;
        const arch = (t0, t1, n) => Array.from({ length: n + 1 }, (_, i) => {
          const a = PI * (1 - (t0 + (t1 - t0) * i / n));
          return [Math.cos(a) * hx, yb + Math.sin(a) * 0.2, 0];
        });
        b.add(sweep(arch(0, 1, 24), 6e-3, { seg: 48, radial: 8, caps: "round", up: [0, 0, 1] }), iron);
        b.add(sweep(arch(0.36, 0.64, 8), (t) => 0.0135 - 3e-3 * (2 * t - 1) ** 2, { seg: 16, radial: 10, caps: "round", up: [0, 0, 1] }), c.m("handle", "wood.dark"));
        b.mark("grip", [0, yb + 0.2, 0], gripRot([1, 0, 0], [0, -1, 0]));
        for (const s of [-1, 1]) {
          b.add(rbox(0.026, 0.04, 0.03, 8e-3), iron, { p: [s * (hx - 0.012), yb - 4e-3, 0] });
          b.add(torus(0.011, 45e-4, 6, 12), iron, { p: [s * hx, yb, 0], r: [0, PI / 2, 0] });
        }
        b.add(flatRing(v2.outerR(H * 0.55) + 2e-3, 7e-3, 6, 48), c.m("metal.dark"), { p: [0, legH + H * 0.55, 0] });
        return;
      }
      const stock = c.variant === "stock";
      const h = stock ? 0.24 : 0.1;
      const r = stock ? 0.13 : 0.09;
      const steel = c.m("body");
      const band = h * 0.15;
      const v = vessel(b, {
        profile: "pot",
        h,
        r,
        wall: 3e-3,
        look: steel,
        inner: c.m("metal.brushed"),
        lip: "roll",
        seg: 40,
        footLook: c.m("metal.dark"),
        footHeight: stock ? band * 0.55 : 0.012,
        tint: (_x, y) => 0.72 + 0.28 * Math.min(1, Math.max(0, (y - band * 0.4) / (band * 1.6)))
      });
      flatLiquid(liquid(b, v, { look: c.m("soup"), level: 0.6, margin: 0.15 }));
      b.add(flatRing(v.outerR(band * 0.55) + 6e-4, 18e-4, 5, 40), c.m("metal.chrome"), { p: [0, stock ? band * 0.55 : 0.012, 0] });
      if (stock) {
        const hy = h * 0.8;
        for (const s of [1, -1]) {
          handle(b, { type: "loop", a: [s * r * 0.98, hy, -0.035], b: [s * r * 0.98, hy, 0.035], out: [s, 0, 0], reach: 0.03, r: 6e-3, look: c.m("handle"), anchor: s > 0 ? "grip" : "grip2", forward: [0, 1, 0] });
          b.add(rbox(4e-3, 0.028, 0.1, 18e-4), c.m("metal.brushed"), { p: [s * (r + 12e-4), hy, 0] });
          for (const z of [-0.035, 0.035]) b.add(sphere(48e-4, 10, 6).scale(0.6, 1, 1), c.m("metal.chrome"), { p: [s * (r + 34e-4), hy, z] });
        }
      } else {
        const L = 0.17;
        const ang = 0.18;
        const y0 = h * 0.75;
        handle(b.at({ p: [r + L * Math.cos(ang), y0 + L * Math.sin(ang), 0], r: [0, 0, PI / 2 + ang] }), { type: "straight", len: L, r: 0.011, oval: 1.3, look: c.m("handle"), forward: [1, 0, 0] });
        b.add(rbox(0.035, 0.02, 0.024, 6e-3), steel, { p: [r + 0.01, y0, 0] });
        for (const z of [-7e-3, 7e-3]) b.add(sphere(42e-4, 10, 6).scale(0.6, 1, 1), c.m("metal.chrome"), { p: [v.outerR(y0) + 2e-3, y0, z] });
      }
      const lidP = b.part("lid", { p: [-r, h + 3e-3, 0] });
      const lid = lidP.at({ p: [r, 0, 0] });
      const dome = stock ? 0.032 : 0.022;
      lid.add(lathe([[0, 2e-3], [r * 0.92, 2e-3], [r * 0.985, 0], [r * 1.02, 1e-3], [r * 1.025, 4e-3], [r * 0.9, dome * 0.45], [r * 0.5, dome * 0.9], [0, dome]], 40, 40), stock ? steel : c.m("glass.clear"));
      if (!stock) lid.add(flatRing(r * 1.01, 32e-4, 6, 40), steel, { p: [0, 3e-3, 0] });
      lid.add(cyl(0.017, 4e-3, 20), c.m("metal.chrome"), { p: [0, dome - 4e-3, 0] });
      lid.add(lathe([[0, 0], [9e-3, 0], [75e-4, 6e-3], [85e-4, 0.011], [0.0155, 0.017], [0.017, 0.021], [0.0155, 0.0245], [0.01, 0.0265], [0, 0.027]], 24, 50), c.m("handle"), { p: [0, dome - 5e-4, 0] });
    }
  },
  fryingPan: {
    desc: "Frying pan (28 cm, non-stick, long handle), cast-iron reversible griddle (46 x 26 cm, ridged half, silicone tab sleeve) or flat round comal (32 cm)",
    category: "kitchen",
    tags: ["pan", "skillet", "griddle", "comal", "fry", "pancake", "flip", "tortilla"],
    variants: ["pan", "griddle", "comal"],
    slots: { body: "metal.brushed", coat: "plastic.dark", handle: "rubber.black" },
    anchors: ["grip", "surface"],
    tool: { shape: "stick", forward: [-1, 0, 0] },
    heroScale: 1.2,
    gallery: { griddle: { variant: "griddle" }, comal: { variant: "comal" } },
    build(c) {
      const b = c.b;
      const castTab = (len, w0, w1, t, hole) => {
        const sh = roundShape([[0, -w0 / 2], [len, -w1 / 2], [len, w1 / 2], [0, w0 / 2]], [2e-3, w1 * 0.45, w1 * 0.45, 2e-3], 5);
        if (hole > 0) {
          const hp = new Shape();
          hp.absarc(len * 0.58, 0, hole, 0, TAU, true);
          sh.holes.push(hp);
        }
        return extrude(sh, t, { bevel: 15e-4, bevelSegs: 1, curveSegs: 10 }).rotateX(-PI / 2);
      };
      if (c.variant === "griddle") {
        const iron = c.m("body", "metal.iron");
        const W = 0.46;
        const D = 0.26;
        const plate = rboxN(W, 0.012, D, 4e-3, 6, 1, 4);
        tint(plate, (x, _y, z) => 0.82 + 0.25 * Math.min(1, Math.max(Math.abs(x) / (W / 2), Math.abs(z) / (D / 2))) ** 3);
        b.add(plate, iron, { p: [0, 6e-3, 0] });
        for (const s of [-1, 1]) {
          b.add(rbox(W, 0.022, 9e-3, 35e-4), iron, { p: [0, 0.011, s * (D / 2 - 45e-4)] });
          b.add(rbox(9e-3, 0.022, D, 35e-4), iron, { p: [s * (W / 2 - 45e-4), 0.011, 0] });
        }
        const x0 = -W / 2 + 9e-3;
        const x1 = -0.01;
        const n = Math.floor((x1 - x0) / 0.0215);
        const pts = [[x0, 0]];
        for (let i = 0; i < n; i++) {
          const a = x0 + i * 0.0215;
          pts.push([a + 6e-3, 0], [a + 85e-4, 7e-3], [a + 0.013, 7e-3], [a + 0.0155, 0]);
        }
        pts.push([x1, 0]);
        const rad = pts.map((_, k) => k === 0 || k === pts.length - 1 ? 0 : 12e-4);
        const ridges = extrude(roundShape(pts, rad, 2), D - 0.02, { bevel: 0, curveSegs: 4, deg: 50 });
        tint(ridges, (_x, y) => y > 55e-4 ? 1.35 : 0.8);
        b.add(ridges, iron, { p: [0, 0.0115, 0] });
        b.add(castTab(0.05, 0.09, 0.06, 9e-3, 0.011), iron, { p: [-W / 2 + 2e-3, 0.012, 0], r: [0, PI, 0] });
        b.add(castTab(0.05, 0.09, 0.06, 9e-3, 0), iron, { p: [W / 2 - 2e-3, 0.012, 0] });
        const sleeve = sweep([[W / 2 + 6e-3, 0.0125, 0], [W / 2 + 0.03, 0.0125, 0], [W / 2 + 0.058, 0.0125, 0]], (t) => [0.0105 - 15e-4 * t, 0.05 - 0.012 * t], { seg: 12, radial: 16, caps: "round" });
        tint(sleeve, (x) => Math.sin((x - W / 2) * 520) > 0.6 ? 0.82 : 1);
        b.add(sleeve, c.m("handle", "rubber.accent"));
        b.mark("grip", [W / 2 + 0.035, 0.014, 0], gripRot([-1, 0, 0], [0, 1, 0]));
        b.mark("surface", [0.08, 0.012, 0]);
        return;
      }
      if (c.variant === "comal") {
        const iron = c.m("body", "metal.iron");
        const R = 0.16;
        const disc = lathe([[0, 0], [R * 0.94, 0], [R * 0.99, 4e-3], [R, 0.012], [R * 0.975, 0.013], [R * 0.95, 7e-3], [R * 0.6, 62e-4], [R * 0.3, 6e-3], [0, 6e-3]], 48, 40);
        tint(disc, (x, y, z) => {
          const rr = Math.hypot(x, z) / R;
          return y > 55e-4 ? 0.72 + 0.3 * rr * rr + 0.05 * Math.sin(rr * 40) : 1;
        });
        b.add(disc, iron);
        for (const s of [1, -1]) b.add(castTab(0.045, 0.07, 0.05, 7e-3, 9e-3), iron, { p: [s * (R - 6e-3), 85e-4, 0], r: [0, s > 0 ? 0 : PI, 0] });
        b.mark("grip", [R + 0.03, 9e-3, 0], gripRot([0, 0, 1], [0, 1, 0]));
        b.mark("grip2", [-R - 0.03, 9e-3, 0], gripRot([0, 0, -1], [0, 1, 0]));
        b.mark("surface", [0, 6e-3, 0]);
        return;
      }
      const r = 0.14;
      const h = 0.048;
      const v = vessel(b, { profile: "pan", h, r, wall: 4e-3, look: c.m("body"), inner: c.m("coat"), seg: 36 });
      const L = 0.19;
      const ang = 0.2;
      const y0 = h * 0.72;
      handle(b.at({ p: [r + L * Math.cos(ang), y0 + L * Math.sin(ang), 0], r: [0, 0, PI / 2 + ang] }), { type: "straight", len: L, r: 0.012, oval: 1.35, look: c.m("handle"), forward: [1, 0, 0], at: 0.45 });
      b.add(rbox(0.04, 0.024, 0.03, 7e-3), c.m("body"), { p: [r + 0.012, y0 + 2e-3, 0], r: [0, 0, ang] });
      for (const z of [-8e-3, 8e-3]) b.add(sphere(35e-4, 8, 6), c.m("metal.chrome"), { p: [v.outerR(y0) + 1e-3, y0 + 2e-3, z] });
      b.mark("surface", [0, v.floorY, 0]);
    }
  },
  stove: {
    desc: "Cooking range or oven: 76 cm home range (4 gas burners, oven with drop-down door), wood-fired pizza oven (terracotta dome, brick arch, flame) or 2-deck bakery oven; lit and door states",
    category: "kitchen",
    tags: ["stove", "oven", "range", "cooker", "pizza oven", "deck oven", "bakery", "burner", "hob"],
    variants: ["range", "pizzaOven", "deckOven"],
    slots: { body: "paint.white", enamel: "metal.dark", trim: "metal.brushed" },
    anchors: ["top", "burner0", "burner1", "burner2", "burner3", "inside", "door"],
    budget: "large",
    heroScale: 1,
    ao: 0.5,
    states: {
      door: {
        desc: "oven door open 0..1 (drops down towards +Z)",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          rotPart(obj, "door", "x", Number(v) * 1.45);
          rotPart(obj, "door2", "x", Number(v) * 1.45);
        }
      },
      lit: {
        desc: "burners / fire / oven heat on",
        default: false,
        apply: (obj, v) => {
          showPrefix(obj, "flame", !!v);
          show(obj, "heat", !!v);
          showPrefix(obj, "lampOn", !!v);
          show(obj, "lampOff", !v);
        }
      }
    },
    gallery: {
      lit: { state: { lit: true, door: 1 } },
      pizzaOven: { variant: "pizzaOven", state: { lit: true, door: 1 } },
      deckOven: { variant: "deckOven", state: { lit: true } }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      if (v === "pizzaOven") {
        const stone = c.m("stone.light");
        const brick = c.m("stone.brick");
        const hy = 0.93;
        b.add(rbox(1.1, 0.85, 1, 0.02), stone, { p: [0, 0.425, 0] });
        b.add(rbox(0.8, 0.4, 0.02, 6e-3), c.m("ink"), { p: [0, 0.36, 0.495] });
        const logs = [[-0.24, 0.22], [-0.08, 0.22], [0.08, 0.22], [0.24, 0.22], [-0.16, 0.34], [0, 0.34], [0.16, 0.34], [-0.08, 0.46], [0.08, 0.46]];
        for (const [x, y] of logs) {
          b.add(faceZ(cyl(0.06, 0.1, 9)), c.m("bark"), { p: [x, y, 0.42] });
          b.add(faceZ(cyl(0.05, 4e-3, 9)), c.m("wood.raw"), { p: [x, y, 0.52] });
        }
        b.add(rbox(1.18, 0.08, 1.08, 0.012), c.m("stone.dark"), { p: [0, 0.89, 0] });
        const pts = [[0, 0]];
        for (let i = 0; i <= 12; i++) {
          const t = i / 12 * (PI / 2);
          pts.push([0.52 * Math.cos(t), 0.48 * Math.sin(t)]);
        }
        const dg = lathe(pts, 40, 50);
        tint(dg, (x, y, z) => 0.9 + 0.1 * Math.sin(x * 31 + z * 23) * Math.sin(y * 27));
        b.add(dg, c.m("ceramic.terracotta"), { p: [0, hy, 0] });
        b.add(flatRing(0.52, 0.025, 6, 48), brick, { p: [0, hy + 0.02, 0] });
        b.add(extrude(archBand(0.6, 0.44, 0.44, 0.31), 0.2, { bevel: 6e-3, curveSegs: 12 }), brick, { p: [0, hy, 0.52] });
        b.add(extrude(archShape(0.45, 0.32), 0.01, { bevel: 0, curveSegs: 12 }), c.m("ink"), { p: [0, hy, 0.44] });
        b.add(extrude(archBand(0.54, 0.4, 0.44, 0.31), 4e-3, { bevel: 0, curveSegs: 12 }), M(2827554, "matte"), { p: [0, hy + 5e-4, 0.6235] });
        b.add(rbox(0.5, 0.012, 0.03, 4e-3), M(2827554, "matte"), { p: [0, hy + 4e-3, 0.61] });
        flame(b.at({ p: [-0.09, hy, 0.48] }), { size: 0.2, name: "flame0" });
        flame(b.at({ p: [0.06, hy, 0.47] }), { size: 0.13, name: "flame1" });
        const heat2 = b.part("heat");
        for (let i = 0; i < 6; i++) heat2.add(blob(0.022, { seed: i + 3, detail: 0 }), "glow.hot", { p: [-0.15 + i * 0.05, hy + 0.012, 0.47 + i % 2 * 0.02] });
        heat2.add(rbox(0.42, 6e-3, 0.2, 2e-3), "glow.hot", { p: [0, hy + 4e-3, 0.52] });
        heat2.add(extrude(archBand(0.432, 0.306, 0.41, 0.29), 0.19, { bevel: 0, curveSegs: 12 }), "glow.warm", { p: [0, hy + 1e-3, 0.525] });
        heat2.add(extrude(archShape(0.43, 0.3), 4e-3, { bevel: 0, curveSegs: 12 }), "glow.warm", { p: [0, hy + 1e-3, 0.448] });
        b.add(rod([0, hy + 0.4, 0.52], [0, hy + 0.86, 0.52], 0.055, 0.05, 14), c.m("metal.dark"));
        b.add(lathe([[0, 0], [0.09, 0], [0.02, 0.06], [0, 0.065]], 14, 40), c.m("metal.dark"), { p: [0, hy + 0.85, 0.52] });
        const d2 = b.part("door", { p: [0, hy, 0.63] });
        d2.add(extrude(archShape(0.47, 0.34), 0.012, { bevel: 2e-3, curveSegs: 12 }), c.m("metal.dark"), { p: [0, 0, 7e-3] });
        barHandle(d2, [0, 0.18, 0.013], 0.16, c.m("wood.dark"), 0.03, 9e-3);
        d2.mark("door", [0, 0.18, 0.045]);
        b.mark("inside", [0, hy, 0]);
        b.mark("top", [0, hy, 0.58]);
        [[-0.18, -0.1], [0.18, -0.1], [-0.18, 0.18], [0.18, 0.18]].forEach(([x, z], i) => b.mark(`burner${i}`, [x, hy, z]));
        return;
      }
      if (v === "deckOven") {
        const steel = c.m("trim");
        const dark2 = c.m("enamel");
        const D2 = 0.86;
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(rbox(0.05, 0.5, 0.05, 8e-3), steel, { p: [sx * 0.57, 0.25, sz * 0.38] });
        b.add(rbox(1.16, 0.025, 0.8, 6e-3), steel, { p: [0, 0.16, 0] });
        for (let k = 0; k < 3; k++) b.add(rbox(0.6, 0.01, 0.4, 3e-3), c.m("metal.chrome"), { p: [-0.15, 0.18 + k * 0.012, 0] });
        for (let k = 0; k < 2; k++) {
          const y0 = 0.5 + k * 0.42;
          const ob = b.at({ p: [-0.12, 0, 0] });
          openBox(ob, 0.96, 0.42, D2, 0.045, steel, dark2, y0);
          ob.add(rbox(0.86, 0.015, D2 - 0.08, 4e-3), c.m("stone.light"), { p: [0, y0 + 0.056, 0] });
          const d2 = b.part(k === 0 ? "door" : "door2", { p: [-0.12, y0 + 0.045, D2 / 2] });
          d2.add(rbox(0.92, 0.33, 0.04, 8e-3), steel, { p: [0, 0.165, 0.02] });
          d2.add(rbox(0.56, 0.15, 6e-3, 4e-3), c.m("metal.dark"), { p: [0, 0.15, 0.041] });
          d2.add(rbox(0.5, 0.11, 4e-3, 3e-3), c.m("lacquer.black"), { p: [0, 0.15, 0.0432] });
          d2.part("heat").add(rbox(0.48, 0.09, 3e-3, 2e-3), "glow.warm", { p: [0, 0.15, 0.0455] });
          barHandle(d2, [0, 0.27, 0.04], 0.6, c.m("wood.dark"), 0.035, 0.011);
          if (k === 1) d2.mark("door", [0, 0.27, 0.075]);
          b.mark(`burner${k * 2}`, [-0.35, y0 + 0.064, 0]);
          b.mark(`burner${k * 2 + 1}`, [0.11, y0 + 0.064, 0]);
          if (k === 1) b.mark("inside", [-0.12, y0 + 0.064, 0]);
          for (const j of [0, 1]) knob(b.at({ p: [0.48 + (j - 0.5) * 0.09, y0 + 0.27, D2 / 2 + 3e-3] }), { r: 0.02, look: c.m("plastic.dark"), name: `knob${k}${j}` });
          lamp(b, { r: 8e-3, look: "glow.ok", name: k === 0 ? "lampOn" : "lampOn2", at: [0.45, y0 + 0.14, D2 / 2 + 3e-3] });
        }
        b.add(rbox(0.24, 0.84, D2, 8e-3), steel, { p: [0.48, 0.92, 0] });
        b.add(rbox(0.2, 0.8, 6e-3, 3e-3), c.m("paint.dark"), { p: [0.48, 0.92, D2 / 2] });
        b.add(rbox(1.2, 0.07, D2 + 0.01, 0.01), steel, { p: [0, 1.375, 0] });
        b.add(rbox(1.18, 0.016, 6e-3, 3e-3), c.m("paint.primary"), { p: [0, 1.375, D2 / 2 + 6e-3] });
        b.add(rod([0.3, 1.41, -0.25], [0.3, 1.62, -0.25], 0.05, 0.05, 16), steel);
        b.add(lathe([[0, 0], [0.08, 0], [0.055, 0.035], [0, 0.04]], 16, 40), c.m("metal.dark"), { p: [0.3, 1.63, -0.25] });
        b.add(flatRing(0.052, 6e-3, 5, 16), c.m("paint.primary"), { p: [0.3, 1.44, -0.25] });
        lamp(b, { r: 8e-3, look: "glow.bad", name: "lampOff", at: [0.51, 1.25, D2 / 2 + 3e-3] });
        const heat2 = b.part("heat");
        for (let k = 0; k < 2; k++) heat2.add(rbox(0.8, 8e-3, 0.02, 3e-3), "glow.hot", { p: [-0.12, 0.5 + k * 0.42 + 0.36, -D2 / 2 + 0.08] });
        b.add(rbox(1, 0.7, 0.01, 4e-3), c.m("paint.dark"), { p: [0, 0.92, -D2 / 2 - 4e-3] });
        for (let i = 0; i < 6; i++) b.add(box(0.6, 0.012, 6e-3), c.m("ink"), { p: [0, 0.75 + i * 0.06, -D2 / 2 - 9e-3] });
        b.mark("top", [0, 1.41, 0]);
        return;
      }
      const W = 0.76;
      const D = 0.64;
      const body = c.m("body");
      const dark = c.m("enamel");
      const trim = c.m("trim");
      b.add(rbox(W, 0.15, D - 0.02, 8e-3), body, { p: [0, 0.075, -0.01] });
      b.add(rbox(W - 0.04, 0.11, 0.02, 6e-3), body, { p: [0, 0.075, D / 2 - 5e-3] });
      barHandle(b, [0, 0.11, D / 2 + 5e-3], 0.3, trim, 0.025, 8e-3);
      openBox(b, W, 0.54, D, 0.03, body, dark, 0.15);
      b.add(rbox(W, 0.18, D, 8e-3), body, { p: [0, 0.78, 0] });
      b.add(rbox(W + 4e-3, 0.03, D + 4e-3, 6e-3), dark, { p: [0, 0.885, 0] });
      for (let i = 0; i < 9; i++) b.add(rod([-0.33 + i * 0.0825, 0.37, -0.27], [-0.33 + i * 0.0825, 0.37, 0.27], 3e-3, 3e-3, 5), c.m("metal.chrome"));
      for (const z of [-0.27, 0.27]) b.add(rod([-0.34, 0.37, z], [0.34, 0.37, z], 4e-3, 4e-3, 5), c.m("metal.chrome"));
      const heat = b.part("heat");
      heat.add(rbox(0.5, 6e-3, 0.02, 2e-3), "glow.hot", { p: [0, 0.2, -0.2] });
      heat.add(rbox(0.06, 0.03, 6e-3, 3e-3), "glow.warm", { p: [0.25, 0.63, -0.28] });
      const iron = c.m("metal.iron");
      const B4 = [[-0.18, 0.13, 0.05], [0.18, 0.13, 0.04], [-0.18, -0.15, 0.04], [0.18, -0.15, 0.055]];
      B4.forEach(([x, z, rr], i) => {
        b.add(lathe([[0, 0], [rr, 0], [rr * 0.95, 0.012], [rr * 0.8, 0.016], [0, 0.016]], 20, 40), trim, { p: [x, 0.9, z] });
        b.add(cyl(rr * 0.75, 6e-3, 20), iron, { p: [x, 0.916, z] });
        b.add(flatRing(0.085, 4e-3, 5, 24), iron, { p: [x, 0.93, z] });
        for (let k = 0; k < 4; k++) {
          const a = k / 4 * TAU + PI / 4;
          b.add(rod([x + Math.cos(a) * 0.03, 0.93, z + Math.sin(a) * 0.03], [x + Math.cos(a) * 0.09, 0.93, z + Math.sin(a) * 0.09], 4e-3, 4e-3, 5), iron);
          b.add(rod([x + Math.cos(a) * 0.085, 0.9, z + Math.sin(a) * 0.085], [x + Math.cos(a) * 0.085, 0.93, z + Math.sin(a) * 0.085], 4e-3, 4e-3, 5), iron);
        }
        gasRing(b, `flame${i}`, [x, 0.914, z], rr * 0.92, GAS_BLUE);
        b.mark(`burner${i}`, [x, 0.934, z]);
      });
      [-0.27, -0.12, 0.12, 0.27].forEach((x, i) => knob(b.at({ p: [x, 0.79, D / 2] }), { r: 0.021, look: c.m("plastic.dark"), pointer: trim, name: `knob${i}` }));
      lamp(b, { r: 6e-3, look: "glow.hot", name: "lampOn", at: [0, 0.81, D / 2] });
      lamp(b, { r: 6e-3, look: c.m("plastic.grey"), name: "lampOff", at: [0, 0.81, D / 2 + 5e-4] });
      b.add(rbox(W, 0.12, 0.05, 0.01), trim, { p: [0, 0.96, -D / 2 + 0.025] });
      b.add(rbox(0.12, 0.04, 4e-3, 2e-3), "glow.screen", { p: [0, 0.97, -D / 2 + 0.051] });
      b.add(rbox(W - 0.06, 0.74, 8e-3, 3e-3), c.m("paint.dark"), { p: [0, 0.48, -D / 2 - 3e-3] });
      for (let i = 0; i < 7; i++) b.add(box(0.4, 0.012, 5e-3), c.m("ink"), { p: [0, 0.62 + i * 0.035, -D / 2 - 75e-4] });
      b.add(rod([0.25, 0.25, -D / 2 - 6e-3], [0.25, 0.25, -D / 2 - 0.05], 0.012, 0.012, 10), c.m("metal.brass"));
      for (const s of [-1, 1]) {
        b.add(rbox(6e-3, 0.06, D - 0.04, 3e-3), c.m("paint.dark"), { p: [s * (W / 2 + 1e-3), 0.03, -0.01] });
        b.add(rbox(6e-3, 0.86, 0.018, 3e-3), trim, { p: [s * (W / 2 + 1e-3), 0.48, D / 2 - 0.012] });
        b.add(rbox(6e-3, 0.02, D - 0.06, 3e-3), trim, { p: [s * (W / 2 + 1e-3), 0.885, -0.01] });
      }
      const d = b.part("door", { p: [0, 0.155, D / 2] });
      d.add(rbox(W - 0.02, 0.52, 0.04, 8e-3), body, { p: [0, 0.26, 0.02] });
      d.add(rbox(0.48, 0.24, 6e-3, 4e-3), c.m("lacquer.black"), { p: [0, 0.27, 0.041] });
      barHandle(d, [0, 0.47, 0.04], 0.56, trim, 0.035, 0.011);
      d.mark("door", [0, 0.47, 0.075]);
      b.mark("inside", [0, 0.183, 0]);
      b.mark("top", [0, 0.934, 0]);
    }
  },
  kitchenKnife: {
    desc: "Kitchen knife: 32 cm chef knife (riveted handle, bolster), 30 cm cleaver or 40 cm sushi yanagiba (ho-wood handle, horn collar); upright, edge +Z",
    category: "kitchen",
    tags: ["knife", "chef knife", "cleaver", "yanagiba", "sushi", "cut", "slice", "chop"],
    variants: ["chef", "cleaver", "yanagiba"],
    slots: { blade: "metal.steel", handle: "wood.dark", trim: "metal.chrome" },
    anchors: ["grip", "edge", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1.3,
    gallery: { cleaver: { variant: "cleaver" }, yanagiba: { variant: "yanagiba" } },
    build(c) {
      const b = c.b;
      const K = {
        chef: { shape: "knife", len: 0.2, w: 0.046, hl: 0.12, hr: 0.0105, off: 0.36 },
        cleaver: { shape: "cleaver", len: 0.18, w: 0.09, hl: 0.115, hr: 0.012, off: 0.2 },
        yanagiba: { shape: "knife", len: 0.27, w: 0.032, hl: 0.135, hr: 0.0105, off: 0.45 }
      };
      const k = K[c.variant] ?? K.chef;
      const yan = c.variant === "yanagiba";
      const hr = yan ? 0.012 : k.hr * 1.35;
      const hOval = yan ? 0.8 : 0.7;
      handle(b, { type: "straight", len: k.hl, r: hr, oval: hOval, look: c.m("handle", yan ? "wood.light" : "wood.dark"), accent: c.m("lacquer.black"), ferrule: yan, knob: !yan, at: 0.45 });
      if (!yan) {
        for (const t of [0.2, 0.5, 0.8]) {
          const kk = (1 + 0.22 * Math.exp(-Math.pow(t / 0.07, 2))) * (1 + 0.06 * Math.sin(PI * Math.min(1, t * 1.2))) * (1 - 0.12 * t);
          const hx = hr * hOval * kk + 4e-4;
          b.add(rod([-hx, t * k.hl, 0], [hx, t * k.hl, 0], 28e-4, 28e-4, 10), c.m("trim"));
        }
        b.add(lathe([[0, 0], [k.hr * 1.08, 0], [k.hr * 1.2, 7e-3], [k.hr * 0.9, 0.016], [0, 0.017]], 18, 40), c.m("blade"), { p: [0, k.hl - 3e-3, 0], s: c.variant === "cleaver" ? [0.8, 1, 1.6] : [0.8, 1, 1.95] });
      }
      const y0 = k.hl + (yan ? 0 : 0.01);
      const bf = b.at({ p: [0, y0, -k.w * k.off], r: basis([0, 0, 1], [0, 1, 0], [-1, 0, 0]) });
      if (c.variant === "cleaver") {
        blade(bf, { shape: k.shape, len: k.len, w: k.w, look: c.m("blade"), body: 0.3 });
        return;
      }
      const kb = knifeBlade(bf, { len: k.len, w: k.w, t: yan ? 32e-4 : 28e-4, look: c.m("blade"), style: yan ? "yanagiba" : "chef" });
      b.mark("edge", [0, y0 + k.len * 0.4, k.w * (1 - k.off)], aim([0, 0, 1]));
      b.mark("tip", [0, y0 + k.len, kb.tipX - k.w * k.off]);
    }
  },
  spatula: {
    desc: "Spatula: 32 cm slotted turner, 31 cm offset icing spatula or 95 cm wooden pizza peel; upright, business edge up",
    category: "kitchen",
    tags: ["spatula", "turner", "flipper", "offset spatula", "icing", "pizza peel", "peel", "flip"],
    variants: ["turner", "offset", "pizzaPeel"],
    slots: { blade: "metal.steel", handle: "plastic.dark", trim: "metal.brushed" },
    anchors: ["grip", "edge"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1.3,
    gallery: { offset: { variant: "offset" }, pizzaPeel: { variant: "pizzaPeel" } },
    build(c) {
      const b = c.b;
      if (c.variant === "pizzaPeel") {
        const wood = c.m("handle", "wood.light");
        const hl2 = 0.56;
        handle(b, { type: "straight", len: hl2, r: 0.016, oval: 0.85, look: wood, accent: c.m("trim"), ferrule: true, at: 0.25 });
        b.mark("grip2", [0, hl2 * 0.75, 0], gripRot([0, 1, 0], [0, 0, 1]));
        const pts = [[-0.03, 0], [0.03, 0], [0.16, 0.08], [0.17, 0.37], [-0.17, 0.37], [-0.16, 0.08]];
        const g = extrude(roundShape(pts, [0.01, 0.01, 0.05, 0.03, 0.03, 0.05], 4), 0.01, { bevel: 2e-3, warp: (q) => q.z *= 1 - 0.55 * Math.min(1, Math.max(0, q.y / 0.37)) });
        grain(g, { axis: "y", scale: 28, strength: 0.14 });
        b.add(g, wood, { p: [0, hl2 - 5e-3, 0] });
        b.add(rod([0, 0.025, -0.02], [0, 0.025, 0.02], 6e-3, 6e-3, 8), c.m("ink"));
        b.mark("edge", [0, hl2 + 0.36, 0], aim([0, 1, 0]));
        b.mark("top", [0, hl2 + 0.2, 6e-3]);
        return;
      }
      if (c.variant === "offset") {
        const hl2 = 0.11;
        handle(b, { type: "straight", len: hl2, r: 0.012, oval: 0.8, look: c.m("handle", "wood.mid"), accent: c.m("trim"), ferrule: true });
        b.add(sweep([[0, hl2 - 4e-3, 0], [0, hl2 + 0.012, 3e-3], [0, hl2 + 0.022, 0.016], [0, hl2 + 0.03, 0.018]], () => [12e-4, 7e-3], { seg: 10, radial: 6, up: [0, 0, 1] }), c.m("blade"));
        const L = 0.2;
        const w = 0.03;
        const bb2 = b.at({ p: [0, hl2 + 0.028, 0.018] });
        const g = extrude(roundShape([[-w / 2, 0], [w / 2, 0], [w / 2, L], [-w / 2, L]], [2e-3, 2e-3, w * 0.48, w * 0.48], 6), 14e-4, { bevel: 4e-4 });
        tint(g, (_x, y) => y > L * 0.85 ? 1 : 0.8);
        bb2.add(g, c.m("blade"));
        bb2.mark("edge", [0, L, 0], aim([0, 1, 0]));
        bb2.mark("tip", [0, L, 0]);
        return;
      }
      const hl = 0.15;
      handle(b, { type: "straight", len: hl, r: 0.011, oval: 0.75, look: c.m("handle"), accent: c.m("trim"), ferrule: true });
      b.add(rod([0, hl * 0.08, -0.012], [0, hl * 0.08, 0.012], 4e-3, 4e-3, 8), c.m("ink"));
      const bb = b.at({ p: [0, hl - 4e-3, 0], r: [0.32, 0, 0] });
      blade(bb, { shape: "spatula", len: 0.17, w: 0.085, t: 18e-4, look: c.m("blade"), body: 0.25 });
      for (let i = 0; i < 4; i++) bb.add(rbox(6e-3, 0.055, 28e-4, 12e-4), c.m("ink"), { p: [(i - 1.5) * 0.016, 0.17 * 0.7, 0] });
    }
  },
  ladle: {
    desc: "Ladle (36 cm, 9 cm steel bowl, S-bend neck, hanging hook), ice cream scoop (20 cm, 6 cm hemisphere, thumb-lever release band) or shallow oval pizza sauce spoon (24 cm); upright, bowl at the top opening +Z",
    category: "kitchen",
    tags: ["ladle", "soup", "ice cream scoop", "scoop", "sauce spoon", "spoodle", "serve", "pizza sauce"],
    variants: ["ladle", "scoop", "sauceSpoon"],
    slots: { body: "metal.steel", handle: "plastic.dark", sauce: "food.cherry" },
    anchors: ["grip", "inside"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1.3,
    gallery: { scoop: { variant: "scoop" }, sauceSpoon: { variant: "sauceSpoon" } },
    build(c) {
      const b = c.b;
      const steel = c.m("body");
      if (c.variant === "scoop") {
        const hl2 = 0.13;
        const R2 = 0.03;
        handle(b, { type: "straight", len: hl2, r: 0.013, oval: 0.8, look: c.m("handle", "metal.brushed"), accent: c.m("plastic.primary"), at: 0.4 });
        b.add(sweep([[0, hl2 - 0.01, 0], [0, hl2 + 0.01, 2e-3], [0, hl2 + 0.025, 4e-3]], () => [6e-3, 4e-3], { seg: 8, radial: 8 }), steel);
        const cy = hl2 + 0.025 + R2;
        const bb2 = b.at({ p: [0, cy, 6e-3], r: [PI / 2, 0, 0] }).at({ p: [0, -R2, 0] });
        const prof2 = [];
        for (let i = 0; i <= 6; i++) {
          const a = i / 6 * (PI / 2);
          prof2.push([Math.max(0.02, Math.sin(a)), 1 - Math.cos(a)]);
        }
        vessel(bb2, { profile: prof2, h: R2, r: R2, wall: 22e-4, look: steel, seg: 22 });
        const band = [];
        for (let i = 0; i <= 12; i++) {
          const a = -PI / 2 + i / 12 * PI;
          const rr = R2 - 28e-4;
          band.push([Math.sin(a) * rr * 0.98, cy + Math.cos(a) * 0, 6e-3 - Math.cos(a) * rr * 0.98]);
        }
        b.add(sweep(band, () => [35e-4, 8e-4], { seg: 16, radial: 4, up: [0, 1, 0] }), c.m("metal.chrome"));
        b.add(faceZ(cyl(8e-3, 0.012, 14)), c.m("metal.chrome"), { p: [0, cy - R2 - 4e-3, -4e-3] });
        b.add(sweep([[0, cy - R2 - 4e-3, -8e-3], [0, hl2 - 5e-3, -0.0145], [0, hl2 - 0.03, -0.015]], () => [2e-3, 6e-3], { seg: 10, radial: 6, up: [0, 0, 1] }), c.m("metal.chrome"));
        b.add(rbox(0.016, 0.02, 4e-3, 18e-4), c.m("rubber.accent"), { p: [0, hl2 - 0.03, -0.0172] });
        b.mark("thumb", [0, hl2 - 0.03, -0.0195]);
        return;
      }
      const sauce = c.variant === "sauceSpoon";
      const R = sauce ? 0.036 : 0.045;
      const depth = sauce ? 0.014 : 0.045;
      const hl = sauce ? 0.17 : 0.27;
      const neckDz = sauce ? 0.022 : 0.05;
      const neckDy = sauce ? 0.014 : 0.024;
      const zr = -neckDz;
      const shaft = sauce ? [[0, 6e-3, -2e-3], [0, 0.03, 0], [0, hl * 0.6, 0], [0, hl - 0.01, 0], [0, hl + neckDy * 0.5, zr * 0.5], [0, hl + neckDy, zr], [0, hl + neckDy + 6e-3, zr]] : [
        [0, 0.03, -0.024],
        [0, 0.012, -0.026],
        [0, 2e-3, -0.016],
        [0, 4e-3, -3e-3],
        [0, 0.022, 0],
        [0, hl * 0.6, 0],
        [0, hl - 0.012, 0],
        [0, hl + neckDy * 0.4, zr * 0.5],
        [0, hl + neckDy, zr],
        [0, hl + neckDy + 8e-3, zr]
      ];
      b.add(sweep(shaft, () => [33e-4, 68e-4], { seg: 40, radial: 8, up: [0, 0, 1] }), steel);
      handle(b.at({ p: [0, 0.035, 5e-4] }), { type: "straight", len: hl * 0.42, r: 72e-4, oval: 1.5, look: c.m("handle"), knob: false, at: 0.5 });
      const sc = sauce ? 1.3 : 1;
      const rimC = [0, hl + neckDy + R * sc, zr];
      const prof = sauce ? [[0.84, 0], [0.9, 0.2, 1], [1, 1]] : [[0.2, 0], [0.55, 0.08], [0.86, 0.36], [1, 1]];
      const bb = b.at({ p: rimC, r: [PI / 2, 0, 0], s: [1, 1, sc] }).at({ p: [0, -depth, 0] });
      const v = vessel(bb, { profile: prof, h: depth, r: R, wall: 18e-4, look: steel, seg: 28 });
      if (sauce) flatLiquid(liquid(bb, v, { look: c.m("sauce"), level: 0.6, margin: 0.15 }));
      b.mark("hang", [0, 0.012, -0.02]);
    }
  },
  plate: {
    desc: "Plate or tray: 27 cm dinner plate (coloured rim), 45 x 32 cm serving tray, 27 cm wooden sushi geta or 30 cm gold cake board with doily",
    category: "kitchen",
    tags: ["plate", "dish", "tray", "serving tray", "geta", "sushi board", "cake board", "platter"],
    variants: ["dinner", "tray", "geta", "cakeBoard"],
    slots: { body: "ceramic.white", rim: "ceramic.glaze", tray: "plastic.primary" },
    anchors: ["top"],
    heroScale: 1.3,
    gallery: { tray: { variant: "tray" }, geta: { variant: "geta" }, cakeBoard: { variant: "cakeBoard" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      if (v === "tray") {
        const W = 0.45;
        const D = 0.32;
        const L = c.m("tray");
        b.add(rbox(W, 8e-3, D, 3e-3), L, { p: [0, 4e-3, 0] });
        for (const s of [-1, 1]) {
          b.add(rbox(W, 0.024, 8e-3, 35e-4), L, { p: [0, 0.012, s * (D / 2 - 4e-3)] });
          b.add(rbox(8e-3, 0.024, D, 35e-4), L, { p: [s * (W / 2 - 4e-3), 0.012, 0] });
          const tab = roundShape([[0, -0.065], [0.042, -0.055], [0.042, 0.055], [0, 0.065]], [4e-3, 0.012, 0.012, 4e-3], 4);
          tab.holes.push(roundShape([[0.03, 0.04], [0.016, 0.04], [0.016, -0.04], [0.03, -0.04]], 6e-3, 4));
          b.add(extrude(tab, 8e-3, { bevel: 15e-4, bevelSegs: 1 }).rotateX(PI / 2), L, { p: [s * (W / 2 - 8e-3), 0.02, 0], r: [0, s > 0 ? 0 : PI, 0] });
        }
        b.add(rbox(W - 0.04, 2e-3, D - 0.04, 1e-3), c.m("paper.white"), { p: [0, 9e-3, 0] });
        b.mark("top", [0, 0.01, 0]);
        return;
      }
      if (v === "geta") {
        const g = rbox(0.27, 0.02, 0.13, 4e-3);
        grain(g, { axis: "x", strength: 0.12 });
        b.add(g, c.m("wood.light"), { p: [0, 0.03, 0] });
        for (const s of [-1, 1]) b.add(rbox(0.018, 0.022, 0.13, 3e-3), c.m("wood.dark"), { p: [s * 0.09, 0.011, 0] });
        b.mark("top", [0, 0.04, 0]);
        return;
      }
      if (v === "cakeBoard") {
        b.add(cyl(0.15, 0.012, 48), c.m("metal.gold"));
        const s = new Shape();
        const n = 36;
        for (let i = 0; i <= n * 4; i++) {
          const a = i / (n * 4) * TAU;
          const rr = 0.135 + 8e-3 * Math.abs(Math.sin(a * n / 2));
          if (i === 0) s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
          else s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        b.add(extrude(s, 15e-4, { bevel: 0, curveSegs: 4 }).rotateX(-PI / 2), c.m("paper.white"), { p: [0, 0.0128, 0] });
        b.mark("top", [0, 0.0136, 0]);
        return;
      }
      const R = 0.135;
      const foot = [[0, 7e-3], [R * 0.36, 7e-3], [R * 0.38, 15e-4], [R * 0.4, 0], [R * 0.45, 0], [R * 0.48, 4e-3], [R * 0.75, 0.01], [R * 0.95, 0.016], [R, 0.0185]];
      const rim = [[R, 0.0185], [R * 1.003, 0.0205], [R * 0.99, 0.0222], [R * 0.95, 0.0215], [R * 0.86, 0.0198]];
      const well = [[R * 0.86, 0.0198], [R * 0.72, 0.0176], [R * 0.63, 0.0125], [R * 0.58, 98e-4], [R * 0.52, 88e-4], [0, 88e-4]];
      b.add(lathe(foot, 48, 40), c.m("body"));
      b.add(lathe(rim, 48, 40), c.m("rim"));
      b.add(tint(lathe(well, 48, 40), (x, _y, z) => 0.92 + 0.08 * Math.min(1, Math.hypot(x, z) / (R * 0.7))), c.m("body"));
      b.mark("top", [0, 9e-3, 0]);
    }
  },
  cup: {
    desc: "Cup family with fill state: ceramic mug, paper takeaway cup (sleeve, lid), glass tumbler, espresso and latte cups on saucers, red party cup, martini glass, coupe",
    category: "kitchen",
    tags: ["cup", "mug", "coffee", "tea", "glass", "espresso", "latte", "party cup", "solo cup", "beer pong", "cocktail", "martini", "coupe", "drink"],
    variants: CUPS,
    slots: { body: "ceramic.white", drink: "liquid.coffee", accent: "paint.white" },
    anchors: ["grip", "inside", "rim"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.4,
    states: { fill: fillState("drink level 0..1", 0.75) },
    gallery: { ...Object.fromEntries(CUPS.slice(1).map((v) => [v, { variant: v }])), latte: { variant: "latte", state: { fill: 0.95 } } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const glass = c.m("glass.clear");
      if (v === "cocktail" || v === "coupe") {
        const stemH = v === "cocktail" ? 0.09 : 0.1;
        const r0 = v === "cocktail" ? 0.06 * 0.08 : 0.055 * 0.2;
        b.add(lathe([[0, 0], [0.038, 0], [0.0392, 25e-4], [0.033, 48e-4], [0.012, 65e-4], [52e-4, 0.012], [34e-4, 0.025], [3e-3, stemH * 0.6], [36e-4, stemH - 0.014], [r0 * 0.75, stemH - 7e-3], [r0, stemH - 4e-3], [0, stemH - 3e-3]], 28, 40), glass);
        const bb2 = b.at({ p: [0, stemH - 4e-3, 0] });
        const prof = v === "cocktail" ? [[0.08, 0], [0.54, 0.5], [1, 1]] : [[0.2, 0], [0.55, 0.15], [0.86, 0.45], [1, 1]];
        const ves2 = vessel(bb2, { profile: prof, h: v === "cocktail" ? 0.08 : 0.045, r: v === "cocktail" ? 0.06 : 0.055, wall: 18e-4, floor: v === "cocktail" ? 0.014 : 7e-3, look: glass, seg: 32 });
        liquid(bb2, ves2, { look: c.m("drink", v === "cocktail" ? M(15659218, "water") : M(15246908, "water", false)), level: 0.75, margin: 0.1 });
        if (v === "cocktail") {
          const op = [0.012, stemH + 0.04, 0];
          b.add(ellipsoid(85e-4, 68e-4, 68e-4, 14, 10), M(8227884, "gloss"), { p: op, r: [0, 0, 0.98] });
          b.add(sphere(32e-4, 8, 6), M(13119534, "gloss"), { p: [op[0] + 52e-4, op[1] + 72e-4, 0] });
          b.add(rod([4e-3, stemH + 0.028, 0], [0.05, stemH + 0.1, 0], 12e-4, 12e-4, 6), c.m("wood.raw"));
          b.add(sphere(22e-4, 8, 6), c.m("paint.primary"), { p: [0.05, stemH + 0.1, 0] });
        }
        b.mark("grip", [0, stemH * 0.5, 0], gripRot([0, 1, 0], [0, 0, 1]));
        return;
      }
      let base = 0;
      if (v === "espresso" || v === "latte") {
        b.add(plateGeo(v === "espresso" ? 0.06 : 0.08, 0.012, 5e-3, 0.45), c.m("body"));
        base = 5e-3;
      }
      const S = {
        mug: { h: 0.095, r: 0.042, prof: "mug", look: c.m("body", "paint.primary"), inner: c.m("ceramic.white"), handle: true },
        paper: { h: 0.12, r: 0.045, prof: "cup", look: c.m("body", "paper.white"), inner: c.m("paper.white"), handle: false },
        // the point just above the 12 mm glass base gives the inner wall (and the drink) a flat floor instead of a cone
        glass: { h: 0.1, r: 0.038, prof: [[0.86, 0], [0.9, 0.02], [0.9122, 0.14], [1, 1]], look: glass, inner: glass, handle: false },
        espresso: { h: 0.055, r: 0.031, prof: [[0.7, 0], [0.75, 0.04], [0.95, 0.5], [1, 1]], look: c.m("body"), inner: c.m("ceramic.white"), handle: true },
        latte: { h: 0.075, r: 0.055, prof: [[0.55, 0], [0.6, 0.04], [0.88, 0.45], [1, 1]], look: c.m("body", "ceramic.celadon"), inner: c.m("ceramic.white"), handle: true },
        party: {
          h: 0.12,
          r: 0.047,
          // extra point low on the first band keeps vessel()'s inner floor radius inside the tapered outer wall
          prof: [[0.7, 0], [0.7111, 0.03], [0.8, 0.27, 1], [0.85, 0.29, 1], [0.9, 0.54, 1], [0.95, 0.56, 1], [1, 1]],
          look: c.m("body", "plastic.primary"),
          inner: c.m("plastic.white"),
          handle: false
        }
      };
      const s = S[v] ?? S.mug;
      const bb = b.at({ p: [0, base, 0] });
      const thin = v === "paper" || v === "party";
      const ves = vessel(bb, { profile: s.prof, h: s.h, r: s.r, wall: thin ? 12e-4 : v === "glass" ? 22e-4 : 4e-3, floor: v === "glass" ? 8e-3 : void 0, look: s.look, inner: s.inner, seg: v === "party" ? 24 : 30 });
      const drink = v === "glass" ? "liquid.water" : v === "party" ? "liquid.juice" : "liquid.coffee";
      liquid(bb, ves, { look: c.m("drink", drink), surface: v === "latte" ? M(14201994, "liquid") : v === "espresso" ? M(11565637, "liquid") : void 0, level: 0.75, margin: v === "latte" ? 0.04 : 0.1 });
      if (s.handle) {
        const hh = s.h;
        handle(bb, { type: "loop", a: [ves.outerR(hh * 0.82) - 2e-3, hh * 0.82, 0], b: [ves.outerR(hh * 0.25) - 2e-3, hh * 0.25, 0], out: [1, 0, 0], reach: v === "mug" ? 0.03 : 0.02, r: v === "mug" ? 48e-4 : 4e-3, look: s.look });
      } else b.mark("grip", [s.r * 0.9, base + s.h * 0.45, 0], gripRot([0, 1, 0], [-1, 0, 0]));
      if (v === "paper") {
        b.add(lathe([[ves.outerR(0.04) - 7e-4, 0.04], [ves.outerR(0.04) + 14e-4, 0.04], [ves.outerR(0.088) + 14e-4, 0.088], [ves.outerR(0.088) - 7e-4, 0.088]], 30, 60), c.m("cardboard"));
        b.add(lathe([[0, s.h - 4e-3], [s.r * 1.04, s.h - 5e-3], [s.r * 1.05, s.h + 3e-3], [s.r * 0.92, s.h + 6e-3], [s.r * 0.86, s.h + 0.013], [0, s.h + 0.013]], 32, 40), c.m("plastic.white"));
        b.add(rbox(0.012, 4e-3, 6e-3, 18e-4), c.m("ink"), { p: [0, s.h + 0.0135, s.r * 0.65] });
      }
      if (v === "mug") b.add(lathe([[ves.outerR(0.06) - 15e-4, 0.06], [ves.outerR(0.06) + 6e-4, 0.06], [ves.outerR(0.072) + 6e-4, 0.072], [ves.outerR(0.072) - 15e-4, 0.072]], 30, 60), c.m("accent"));
      if (v === "party") b.add(flatRing(ves.outerR(s.h) - 2e-4, 17e-4, 6, 24), s.look, { p: [0, s.h - 12e-4, 0] });
    }
  },
  bottle: {
    desc: "Bottle family with wrap-around label, cap and fill: 22 cm water, contour cola, 30 cm wine, juice, liquor (speed pourer), diner syrup dispenser (chrome flip-top) and olive oil (cork pourer); recolour the drink slot for juice / liquor flavours",
    category: "kitchen",
    tags: ["bottle", "water", "soda", "wine", "juice", "liquor", "spirits", "syrup", "oil", "bar", "cocktail", "ring toss"],
    variants: BOTTLES,
    slots: { glass: "glass.clear", drink: "liquid.water", cap: "plastic.secondary", label: "paper.white" },
    anchors: ["grip", "spout", "inside", "label"],
    params: { label: "label text (default per variant: H2O, COLA, VINO, JUS, RUM, SYRUP, OLIO)" },
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.3,
    states: {
      fill: fillState("liquid level 0..1 (1 = up to the shoulder)", 0.75),
      open: { desc: "cap removed", default: false, apply: (obj, v) => show(obj, "cap", !v) }
    },
    gallery: {
      ...Object.fromEntries(BOTTLES.slice(1).map((v) => [v, { variant: v }])),
      juiceApple: { variant: "juice", slots: { drink: "food.appleGreen" }, params: { label: "APPLE" } },
      liquorBlue: { variant: "liquor", slots: { drink: "#2f7fd6" }, params: { label: "CURACAO" } }
    },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const BT = {
        water: { h: 0.22, r: 0.033, prof: [[0.95, 0], [1, 0.06], [0.94, 0.21, 1], [0.94, 0.47, 1], [1, 0.62], [0.45, 0.86], [0.4, 1]], glass: "glass.clear", drink: "liquid.water", cap: "plastic.secondary", label: "paint.secondary", text: "H2O", ly: 0.34 },
        // pale "Georgia green" contour glass so the dark cola reads through it
        soda: { h: 0.24, r: 0.032, prof: [[0.95, 0], [1, 0.06], [0.88, 0.18, 1], [0.88, 0.42, 1], [1, 0.52], [0.62, 0.74], [0.38, 0.88], [0.36, 1]], glass: M(13626075, "glass"), drink: M(2757386, "liquid"), cap: "paint.primary", label: "paint.primary", text: "COLA", ly: 0.3 },
        wine: { h: 0.3, r: 0.038, prof: [[0.95, 0], [1, 0.02], [1, 0.6], [0.86, 0.71], [0.34, 0.83], [0.3, 0.9], [0.3, 1]], glass: M(3103290, "tinted"), drink: M(5967646, "liquid"), cap: "lacquer.red", label: "paper.white", text: "VINO", ly: 0.35 },
        juice: { h: 0.18, r: 0.036, prof: [[0.95, 0], [1, 0.03], [1, 0.7], [0.8, 0.82], [0.6, 0.88], [0.58, 1]], glass: "glass.clear", drink: M(16094750, "liquid"), cap: "paint.accent", label: "paint.white", text: "JUS", ly: 0.38 },
        liquor: { h: 0.27, r: 0.042, prof: [[0.96, 0], [1, 0.02], [1, 0.64], [0.92, 0.7], [0.36, 0.76], [0.3, 0.8], [0.3, 1]], glass: "glass.clear", drink: M(12745260, "liquid"), cap: "rubber.black", label: "paper.white", text: "RUM", ly: 0.36 },
        // squat diner dispenser jar under a chrome flip-top
        syrup: { h: 0.135, r: 0.042, prof: [[0.95, 0], [1, 0.04], [1, 0.8], [0.9, 0.9], [0.78, 0.95], [0.78, 1]], glass: "glass.clear", drink: M(10111508, "liquid"), cap: "metal.chrome", label: "paint.white", text: "SYRUP", ly: 0.42, lh: 0.042 },
        // clear glass so the golden-green oil and its fill line read
        oil: { h: 0.28, r: 0.035, prof: [[0.95, 0], [1, 0.02], [1, 0.6], [0.8, 0.7], [0.33, 0.84], [0.3, 1]], glass: M(15266008, "glass"), drink: M(12100642, "liquid"), cap: "wood.light", label: "paper.white", text: "OLIO", ly: 0.33 }
      };
      const s = BT[v] ?? BT.water;
      const ves = vessel(b, { profile: s.prof, h: s.h, r: s.r, wall: 2e-3, look: c.m("glass", s.glass), lip: "roll", seg: v === "soda" || v === "water" ? 18 : 22 });
      flatLiquid(liquid(b, ves, { look: c.m("drink", s.drink), level: 0.75, margin: v === "syrup" ? 0.16 : 0.22 }));
      const ly = s.h * s.ly;
      const lh = s.lh ?? Math.max(0.05, s.h * 0.22);
      let Rg = 0;
      for (let k = 0; k <= 8; k++) Rg = Math.max(Rg, ves.outerR(ly - lh / 2 + lh * k / 8));
      const R = Rg + 5e-4;
      const y0 = ly - lh / 2;
      const y1 = ly + lh / 2;
      const band = c.m("label", s.label);
      b.add(lathe([[Rg - 12e-4, y0], [R, y0], [R, y1], [Rg - 12e-4, y1]], 32, 60), band);
      const bc = band.color;
      const light = bc.r * 0.3 + bc.g * 0.59 + bc.b * 0.11 > 0.6;
      const text = String(c.param("label", s.text));
      wrapLabel(b, { y: ly, R: R + 3e-4, w: 0, h: lh - 6e-3, text: `  ${text}  `, bg: `#${bc.getHexString()}`, fg: light ? v === "liquor" ? "#8a1c1c" : "#1e1f24" : "#fbf8f0", wrap: text.length <= 3 ? 3 : 2 });
      const nr = ves.outerR(s.h);
      const capL = c.m("cap", s.cap);
      const cap = b.part("cap", { p: [0, s.h, 0] });
      if (v === "syrup") {
        cap.add(ribbedCap(nr * 1.1, 0.012, 20), capL, { p: [0, -8e-3, 0] });
        cap.add(lathe([[nr * 1.03, 4e-3], [nr * 0.95, 0.011], [nr * 0.6, 0.017], [0, 0.0185]], 24, 40), capL);
        cap.add(rod([0, 8e-3, nr * 0.55], [0, 0.026, nr * 1.45], 65e-4, 45e-4, 12), capL);
        cap.add(rbox(0.016, 25e-4, 0.03, 1e-3), capL, { p: [0, 0.024, nr * 1], r: [-0.32, 0, 0] });
        cap.add(rbox(0.012, 3e-3, 0.026, 12e-4), capL, { p: [0, 0.026, -nr * 1.05], r: [0.5, 0, 0] });
        cap.add(rod([-7e-3, 0.018, -nr * 0.55], [7e-3, 0.018, -nr * 0.55], 22e-4, 22e-4, 8), capL);
        cap.mark("spout", [0, 0.026, nr * 1.45], aim([0, 0.55, 0.83]));
      } else if (v === "liquor" || v === "oil") {
        const oil = v === "oil";
        cap.add(lathe([[0, -0.02], [nr * 0.7, -0.02], [nr * 0.84, -0.016], [nr * 0.74, -0.0145], [nr * 0.88, -9e-3], [nr * 0.76, -75e-4], [nr * 0.92, -2e-3], [nr * 1.14, 0], [nr * 1.16, 4e-3], [nr * 1.06, 9e-3], [55e-4, 0.011], [0, 0.011]], 16, 40), capL);
        const dir = oil ? [0, 0.82, 0.57] : [0, 0.55, 0.83];
        const L = oil ? 0.045 : 0.055;
        const tip = [0, 9e-3 + dir[1] * L, dir[2] * L];
        cap.add(rod([0, 6e-3, 0], tip, 42e-4, 28e-4, 12), c.m(oil ? "metal.steel" : "metal.chrome"));
        cap.add(flatRing(44e-4, 11e-4, 5, 14).rotateX(Math.atan2(dir[2], dir[1])), c.m("metal.chrome"), { p: [0, 9e-3 + dir[1] * 0.012, dir[2] * 0.012] });
        cap.add(rod([-55e-4, 8e-3, -2e-3], [-55e-4, 0.022, -4e-3], 12e-4, 12e-4, 6), c.m("metal.chrome"));
        cap.mark("spout", tip, aim(dir));
      } else if (v === "wine") {
        cap.add(lathe([[nr * 1.02, -0.07], [nr * 1.06, -0.068], [nr * 1.06, 2e-3], [0, 3e-3]], 20, 40), capL);
        b.mark("spout", [0, s.h + 3e-3, 0], aim([0, 1, 0]));
      } else {
        const ch = v === "soda" ? 8e-3 : 0.018;
        cap.add(ribbedCap(nr * 1.12, ch, v === "soda" ? 21 : 18), capL, { p: [0, -2e-3, 0] });
        b.mark("spout", [0, s.h + 2e-3, 0], aim([0, 1, 0]));
      }
      b.mark("grip", [s.r * 0.95, s.h * 0.4, 0], gripRot([0, 1, 0], [-1, 0, 0]));
    }
  },
  // ================================================================ P0 tea set (teaBowl, kettle and chasen are foundation-owned)
  chashaku: {
    desc: "Chashaku bamboo matcha scoop, 18 cm: shaft tapering from a narrow butt to an 11 mm shallow scoop bent up 30 deg at the tip, dark node ridge (fushi) at mid-length, a little matcha heaped in the scoop; lies flat on its back, tip towards +X",
    category: "kitchen",
    tags: ["tea", "matcha", "scoop", "chashaku", "japanese", "ceremony", "bamboo"],
    slots: { body: "bamboo", powder: "food.matcha" },
    anchors: ["grip", "tip"],
    tool: { shape: "stick", forward: [1, 0, 0] },
    heroScale: 2,
    build(c) {
      const L = 0.18;
      const b = c.b.at({ p: [-L / 2, 28e-4, 0], r: basis([0, 0, 1], [1, 0, 0], [0, 1, 0]) });
      const path = [[0, 0, 0], [0, L * 0.5, 0], [0, L * 0.8, 5e-4], [0, L * 0.86, 15e-4], [0, L * 0.92, 45e-4], [0, L * 0.97, 8e-3], [0, L, 0.0105]];
      const round = (t) => Math.sqrt(Math.max(0.04, 1 - Math.max(0, (t - 0.955) / 0.045) ** 2));
      const halfW = (t) => round(t) * (t < 0.8 ? 22e-4 + 13e-4 * (t / 0.8) : 35e-4 + (55e-4 - 35e-4) * Math.min(1, (t - 0.8) / 0.12));
      const g = sweep(path, (t) => [(t > 0.8 ? 22e-4 : 14e-4 + 5e-4 * (t / 0.8)) * Math.sqrt(round(t)), halfW(t)], {
        seg: 44,
        radial: 12,
        up: [0, 0, 1],
        // concave (scooped) cross-section: the +Z face rises at the edges and dips in the middle; round back
        section: (a) => {
          const sn = Math.sin(a);
          return [sn < 0 ? sn : sn - 0.85 * sn * sn, -Math.cos(a)];
        }
      });
      tint(g, (_x, y) => 0.9 + 0.1 * Math.sin(y * 300) * Math.sin(y * 71));
      b.add(g, c.m("body"));
      b.add(ellipsoid(42e-4, 2e-3, 28e-4, 14, 6), M(8018476, "satin"), { p: [0, L * 0.5, 0] });
      b.add(blob(38e-4, { seed: 4, detail: 1, amp: 0.2 }), c.m("powder"), { p: [0, L * 0.948, 68e-4], r: [0.4, 0, 0], s: [1, 1.1, 0.42] });
      b.mark("grip", [0, L * 0.3, 0], gripRot([0, 1, 0], [0, 0, 1]));
      b.mark("tip", [0, L, 0.0105]);
    }
  },
  natsume: {
    desc: "Natsume lacquered matcha tea caddy, 7 cm jujube shape (rounded shoulders and base), lid seam at 70 % height, gold rim line, matcha inside (black or red lacquer); open state sets the lid upside-down beside it",
    category: "kitchen",
    tags: ["tea", "matcha", "caddy", "natsume", "tin", "japanese", "ceremony", "lacquer"],
    variants: ["black", "red"],
    slots: { body: "lacquer.black", trim: "metal.gold", powder: "food.matcha" },
    anchors: ["inside", "grip"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 2,
    states: { open: { desc: "lid off, resting upside-down beside the caddy", default: false, apply: (obj, v) => placePart(obj, "lid", !!v, [0.082, 0.0214, 0.018], [PI, 0, 0]) } },
    gallery: { red: { variant: "red", state: { open: true } } },
    build(c) {
      const b = c.b;
      const lac = c.m("body", c.variant === "red" ? "lacquer.red" : "lacquer.black");
      const R = 0.036;
      const H = 0.071;
      const split = H * 0.7;
      const v = vessel(b, {
        profile: [[0.8, 0], [0.86, 0.035], [0.93, 0.17], [0.98, 0.36], [1, 0.62], [0.985, 0.84], [0.955, 1]],
        h: split,
        r: R,
        wall: 3e-3,
        look: lac,
        inner: c.m(c.variant === "red" ? "lacquer.black" : "lacquer.red"),
        lip: "flat",
        seg: 24
      });
      const rs = R * 0.955;
      b.add(lathe([[rs, split], [rs - 3e-3, split]], 24, 40), lac);
      const py = v.floorY + 0.022;
      const pr = v.innerR(py) - 8e-4;
      const pw = [[0, v.floorY + 3e-4]];
      for (let k = 0; k <= 4; k++) {
        const y = v.floorY + 3e-4 + (py - v.floorY - 3e-4) * k / 4;
        pw.push([Math.max(1e-3, v.innerR(y) - 8e-4), y]);
      }
      b.add(lathe([...pw, [pr * 0.7, py + 2e-3], [0, py + 28e-4]], 12, 70), c.m("powder"));
      const lid = b.part("lid", { p: [0, split, 0] });
      lid.add(
        lathe(
          [
            [rs - 45e-4, -4e-3],
            [rs - 45e-4, 0],
            [rs, 0],
            [rs * 0.99, 6e-3],
            [R * 0.9, 0.012],
            [R * 0.82, 0.0172],
            [R * 0.62, 0.0205],
            [0, 0.0213],
            [0, 2e-3],
            [rs - 55e-4, 2e-3],
            [rs - 55e-4, -4e-3],
            [rs - 45e-4, -4e-3]
          ],
          24,
          40
        ),
        lac
      );
      lid.add(flatRing(rs + 3e-4, 8e-4, 4, 28), c.m("trim"), { p: [0, 12e-4, 0] });
      lid.add(flatRing(R * 0.5, 7e-4, 4, 24), c.m("trim"), { p: [0, 0.0211, 0] });
      b.mark("grip", [R, split * 0.6, 0], gripRot([0, 1, 0], [-1, 0, 0]));
    }
  },
  // ================================================================ P1
  grill: {
    desc: "Grill with lit state: 85 cm charcoal grill on legs (rod grate, coals, embers, flames) or 80 cm commercial flat-top griddle (steel plate, knobs, splash guard)",
    category: "kitchen",
    tags: ["grill", "bbq", "barbecue", "charcoal", "flat top", "griddle", "plancha", "burger", "restaurant"],
    variants: ["charcoal", "flatTop"],
    slots: { body: "paint.dark", grate: "metal.steel", trim: "wood.mid" },
    anchors: ["surface", "slot0", "slot1", "slot2", "slot3", "slot4", "slot5"],
    budget: "medium",
    heroScale: 1,
    states: {
      lit: {
        desc: "coals glowing / burners on",
        default: false,
        apply: (obj, v) => {
          showPrefix(obj, "flame", !!v);
          show(obj, "heat", !!v);
          show(obj, "lampOn", !!v);
          show(obj, "lampOff", !v);
          noShadow(obj, "smoke");
        }
      }
    },
    gallery: { lit: { state: { lit: true } }, flatTop: { variant: "flatTop", state: { lit: true } } },
    build(c) {
      const b = c.b;
      const slots = (y, w, d) => {
        for (let i = 0; i < 6; i++) b.mark(`slot${i}`, [(i % 3 - 1) * w, y, (Math.floor(i / 3) - 0.5) * d]);
        b.mark("surface", [0, y, 0]);
      };
      if (c.variant === "flatTop") {
        const steel = c.m("metal.brushed");
        const W2 = 0.8;
        const D2 = 0.6;
        b.add(rbox(W2, 0.78, D2, 0.01), steel, { p: [0, 0.43, 0] });
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(0.02, 0.04, 10), c.m("rubber.black"), { p: [sx * (W2 / 2 - 0.05), 0, sz * (D2 / 2 - 0.05)] });
        for (const s of [-1, 1]) {
          b.add(rbox(0.36, 0.5, 0.012, 5e-3), steel, { p: [s * 0.19, 0.34, D2 / 2 + 6e-3] });
          barHandle(b, [s * 0.05, 0.45, D2 / 2 + 0.012], 0.16, c.m("metal.chrome"), 0.025, 7e-3, true);
        }
        b.add(rbox(W2 - 0.02, 0.1, 0.012, 4e-3), c.m("body"), { p: [0, 0.71, D2 / 2 + 6e-3] });
        [-0.27, -0.09, 0.09, 0.27].forEach((x, i) => knob(b.at({ p: [x, 0.71, D2 / 2 + 0.012] }), { r: 0.02, look: c.m("plastic.dark"), pointer: c.m("paint.accent"), name: `knob${i}` }));
        b.add(rbox(W2 + 0.01, 0.025, D2, 6e-3), c.m("metal.dark"), { p: [0, 0.832, 0] });
        b.add(rbox(W2 + 0.01, 0.14, 0.012, 4e-3), steel, { p: [0, 0.914, -D2 / 2 + 6e-3] });
        for (const s of [-1, 1]) b.add(extrude(roundShape([[0, 0], [D2, 0], [D2, 0.03], [0, 0.14]], 4e-3), 0.012), steel, { p: [s * (W2 / 2 + 0.011), 0.845, -D2 / 2], r: [0, -PI / 2, 0] });
        b.add(rbox(W2 - 0.06, 0.03, 0.05, 5e-3), steel, { p: [0, 0.83, D2 / 2 + 0.02] });
        lamp(b, { r: 7e-3, look: "glow.ok", name: "lampOn", at: [0.36, 0.71, D2 / 2 + 0.012] });
        lamp(b, { r: 7e-3, look: "glow.bad", name: "lampOff", at: [0.36, 0.71, D2 / 2 + 0.0125] });
        const heat2 = b.part("heat");
        puffs(heat2.at({ p: [0.12, 0.925, 0] }), { n: 4, r: 0.03, rise: 0.22, look: SMOKE, name: "smoke" });
        slots(0.845, 0.24, 0.24);
        return;
      }
      const body = c.m("body");
      const W = 0.62;
      const D = 0.42;
      const y0 = 0.6;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(rbox(0.035, y0 + 0.02, 0.035, 8e-3), body, { p: [sx * (W / 2 - 0.04), (y0 + 0.02) / 2, sz * (D / 2 - 0.04)] });
      const lx = W / 2 - 0.04;
      const lz = D / 2 - 0.04;
      for (const s of [-1, 1]) b.add(rbox(0.016, 0.016, 2 * lz, 4e-3), body, { p: [s * lx, 0.184, 0] });
      for (const s of [-1, 1]) b.add(rbox(2 * lx, 0.016, 0.016, 4e-3), body, { p: [0, 0.184, s * lz] });
      for (let i = 0; i < 5; i++) {
        const sl = rbox(2 * lx - 0.036, 0.016, (2 * lz - 0.05) / 5 - 8e-3, 4e-3);
        grain(sl, { axis: "x", seed: i + 1 });
        tint(sl, () => 0.92 + 0.12 * hash(i + 21));
        b.add(sl, c.m("trim"), { p: [0, 0.2, -lz + 0.025 + (i + 0.5) * (2 * lz - 0.05) / 5] });
      }
      const H = 0.22;
      b.add(rbox(W, 0.02, D, 8e-3), body, { p: [0, y0 + 0.01, 0] });
      for (const s of [-1, 1]) {
        b.add(rbox(W, H, 0.02, 8e-3), body, { p: [0, y0 + H / 2, s * (D / 2 - 0.01)] });
        b.add(rbox(0.02, H, D, 8e-3), body, { p: [s * (W / 2 - 0.01), y0 + H / 2, 0] });
        handle(b.at({ p: [s * (W / 2 + 0.04), y0 + 0.16, -0.09], r: [PI / 2, 0, 0] }), { type: "straight", len: 0.18, r: 0.012, look: c.m("trim"), knob: false, anchor: false });
        for (const z of [-0.07, 0.07]) b.add(rod([s * W / 2, y0 + 0.16, z], [s * (W / 2 + 0.04), y0 + 0.16, z], 5e-3, 5e-3, 6), c.m("grate"));
      }
      for (let i = 0; i < 5; i++) b.add(box(0.012, 0.03, 3e-3), c.m("ink"), { p: [-0.06 + i * 0.03, y0 + 0.075, D / 2 + 5e-4] });
      b.add(rbox(0.1, 0.044, 4e-3, 15e-4), c.m("metal.brushed"), { p: [0.035, y0 + 0.075, D / 2 + 3e-3] });
      for (let i = 0; i < 3; i++) b.add(box(0.012, 0.03, 2e-3), c.m("ink"), { p: [5e-3 + i * 0.03, y0 + 0.075, D / 2 + 51e-4] });
      b.add(rbox(0.012, 0.022, 0.016, 4e-3), c.m("trim"), { p: [0.092, y0 + 0.075, D / 2 + 0.01] });
      for (let i = 0; i < 3; i++) for (const s of [-1, 1]) b.add(box(4e-3, 0.012, 0.05), c.m("ink"), { p: [s * (W / 2 + 5e-4), y0 + 0.06 + i * 0.03, 0.1] });
      const rimL = c.m("metal.brushed");
      for (const s of [-1, 1]) {
        b.add(rbox(W + 0.012, 0.014, 0.03, 5e-3), rimL, { p: [0, y0 + H + 4e-3, s * (D / 2 - 9e-3)] });
        b.add(rbox(0.03, 0.014, D + 0.012, 5e-3), rimL, { p: [s * (W / 2 - 9e-3), y0 + H + 4e-3, 0] });
      }
      b.add(rbox(W * 0.62, 0.035, D * 0.7, 6e-3), rimL, { p: [0, y0 - 0.032, 0] });
      b.add(rbox(W * 0.6, 4e-3, D * 0.68, 2e-3), c.m("stone.dark"), { p: [0, y0 - 0.0135, 0] });
      for (const z of [-0.12, 0.12]) b.add(rbox(0.02, 0.016, 0.02, 4e-3), c.m("metal.dark"), { p: [0, y0 - 8e-3, z] });
      barHandle(b, [0, y0 - 0.032, D * 0.35], 0.12, c.m("trim"), 0.02, 6e-3);
      const cy = y0 + 0.1;
      b.add(rbox(W - 0.08, 0.012, D - 0.08, 4e-3), c.m("metal.dark"), { p: [0, cy, 0] });
      const heat = b.part("heat");
      heat.add(rbox(W - 0.1, 6e-3, D - 0.1, 2e-3), "glow.hot", { p: [0, cy + 9e-3, 0] });
      for (let i = 0; i < 34; i++) {
        const x = (hash(i) - 0.5) * (W - 0.12);
        const z = (hash(i + 50) - 0.5) * (D - 0.12);
        const yy = cy + 0.02 + hash(i + 9) * 0.012;
        b.add(blob(0.022, { seed: i, detail: 0, amp: 0.3 }), c.m("stone.dark"), { p: [x, yy, z] });
        if (i % 2 === 0) heat.add(blob(0.016, { seed: i + 7, detail: 0, amp: 0.3 }), "glow.hot", { p: [x + 0.012, yy + 0.012, z + 0.01] });
      }
      const fl = [[-0.18, 0.02, 0.1], [-0.05, -0.08, 0.08], [0.08, 0.06, 0.11], [0.2, -0.04, 0.07], [0, 0.1, 0.06]];
      fl.forEach(([x, z, sz], i) => flame(b.at({ p: [x, cy + 0.05, z] }), { size: sz + 0.04, name: `flame${i}` }));
      const gy = y0 + H - 0.02;
      for (let i = 0; i < 15; i++) b.add(rod([-W / 2 + 0.03, gy, -D / 2 + 0.03 + i * ((D - 0.06) / 14)], [W / 2 - 0.03, gy, -D / 2 + 0.03 + i * ((D - 0.06) / 14)], 3e-3, 3e-3, 5), c.m("grate"));
      for (const x of [-W / 2 + 0.035, 0, W / 2 - 0.035]) b.add(rod([x, gy - 6e-3, -D / 2 + 0.025], [x, gy - 6e-3, D / 2 - 0.025], 4e-3, 4e-3, 5), c.m("grate"));
      slots(gy + 3e-3, 0.17, 0.18);
    }
  },
  fridge: {
    desc: "Refrigerator with door state: 1.78 m single (top freezer), 0.9 m wide French-door with freezer drawer, or glass-door drinks cooler (lit sign, stocked cans); shelves inside",
    category: "kitchen",
    tags: ["fridge", "refrigerator", "freezer", "cooler", "drinks fridge", "kitchen", "appliance"],
    variants: ["single", "double", "drinks"],
    slots: { body: "paint.white", liner: "plastic.white", handle: "metal.chrome", sign: "paint.primary" },
    anchors: ["doorL", "inside", "shelf0", "shelf1", "shelf2"],
    budget: "large",
    heroScale: 1,
    ao: 0.5,
    states: {
      door: {
        desc: "doors open 0..1",
        default: 0,
        range: [0, 1],
        apply: (obj, v) => {
          const a = Number(v) * 1.6;
          rotPart(obj, "doorL", "y", -a);
          rotPart(obj, "doorR", "y", a);
          rotPart(obj, "freezer", "y", -a);
          slidePart(obj, "freezerDrawer", Number(v) * 0.35);
        }
      }
    },
    gallery: { open: { state: { door: 0.8 } }, double: { variant: "double" }, drinks: { variant: "drinks" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      const drinks = v === "drinks";
      const W = v === "double" ? 0.9 : drinks ? 0.62 : 0.7;
      const H = drinks ? 1.62 : 1.72;
      const D = 0.68;
      const y0 = 0.08;
      const body = c.m("body", drinks ? M(6054251, "satin") : "paint.white");
      const liner = c.m("liner");
      const hLook = c.m("handle");
      const t = 0.035;
      b.add(rbox(W - 0.04, y0, D - 0.06, 6e-3), c.m("plastic.dark"), { p: [0, y0 / 2, -0.02] });
      b.add(rbox(W - 0.02, y0 - 0.012, 0.012, 4e-3), c.m("plastic.dark"), { p: [0, y0 / 2 + 4e-3, D / 2 - 0.03] });
      for (let i = 0; i < 9; i++) b.add(box(0.012, y0 - 0.04, 4e-3), c.m("ink"), { p: [(i - 4) * (W - 0.12) / 8, y0 / 2 + 4e-3, D / 2 - 0.0225] });
      openBox(b, W, H, D, t, body, liner, y0);
      b.add(rbox(W - 0.1, H - 0.2, 8e-3, 3e-3), c.m("paint.dark"), { p: [0, y0 + H / 2, -D / 2 - 4e-3] });
      for (let i = 0; i < 12; i++) b.add(rod([-(W / 2 - 0.08), y0 + 0.16 + i * ((H - 0.32) / 11), -D / 2 - 0.013], [W / 2 - 0.08, y0 + 0.16 + i * ((H - 0.32) / 11), -D / 2 - 0.013], 4e-3, 4e-3, 6), c.m("metal.dark"));
      for (const x of [-(W / 2 - 0.08), W / 2 - 0.08]) b.add(rod([x, y0 + 0.12, -D / 2 - 0.012], [x, y0 + H - 0.12, -D / 2 - 0.012], 6e-3, 6e-3, 6), c.m("metal.dark"));
      if (!drinks) b.add(tint(rbox(W - 0.012, 0.02, D - 0.05, 8e-3), () => 0.9), body, { p: [0, y0 + H + 6e-3, -0.012] });
      if (drinks) for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(rbox(0.02, H - 0.02, 0.02, 6e-3), c.m("metal.brushed"), { p: [sx * (W / 2 - 6e-3), y0 + H / 2, sz * (D / 2 - 6e-3)] });
      const ix = W / 2 - t - 3e-3;
      const shelf = (y, k) => {
        b.add(rbox(ix * 2 - 4e-3, 6e-3, D - t - 0.06, 2e-3), drinks ? c.m("metal.chrome") : c.m("glass.clear"), { p: [0, y, -0.01] });
        b.add(rbox(ix * 2 - 4e-3, 0.014, 8e-3, 3e-3), c.m("plastic.grey"), { p: [0, y, D / 2 - 0.045] });
        b.mark(`shelf${k}`, [0, y + 3e-3, 0]);
      };
      b.add(rbox(0.12, 0.012, 0.03, 4e-3), "glow.warm", { p: [0, y0 + H - t - 0.01, -0.1] });
      const door = (name, w, h, yb, hingeX, side, glass, hLen, hY) => {
        const p = b.part(name, { p: [hingeX, yb, D / 2] });
        const leaf = p.at({ p: [side * w / 2, 0, 0] });
        if (glass) {
          const f = 0.05;
          leaf.add(rbox(f, h, 0.05, 8e-3), body, { p: [-w / 2 + f / 2, h / 2, 0.025] });
          leaf.add(rbox(f, h, 0.05, 8e-3), body, { p: [w / 2 - f / 2, h / 2, 0.025] });
          leaf.add(rbox(w - 2 * f + 4e-3, f, 0.05, 8e-3), body, { p: [0, f / 2, 0.025] });
          leaf.add(rbox(w - 2 * f + 4e-3, f, 0.05, 8e-3), body, { p: [0, h - f / 2, 0.025] });
          leaf.add(rbox(w - f * 2 + 0.01, h - f * 2 + 0.01, 0.01, 2e-3), c.m("glass.clear"), { p: [0, h / 2, 0.025] });
        } else {
          leaf.add(rbox(w - 6e-3, h - 6e-3, 8e-3, 3e-3), c.m("rubber.black"), { p: [0, h / 2, 4e-3] });
          leaf.add(rbox(w, h, 0.046, 0.012), body, { p: [0, h / 2, 0.031] });
          leaf.add(rbox(w - 0.09, h - 0.08, 0.02, 6e-3), liner, { p: [0, h / 2, -8e-3] });
          leaf.add(rbox(0.08, 0.018, 4e-3, 2e-3), hLook, { p: [0, h - 0.06, 0.0545] });
          leaf.add(box(0.066, 8e-3, 1e-3), c.m("ink"), { p: [0, h - 0.06, 0.0565] });
          for (let i = 0; i < Math.floor(h / 0.4); i++) leaf.add(rbox(w - 0.13, 0.06, 0.05, 6e-3), liner, { p: [0, 0.15 + i * 0.38, -0.04] });
        }
        const hx = side * (w / 2 - 0.045);
        barHandle(leaf, [hx, hY, 0.05], hLen, hLook, 0.034, 0.0145, true);
        leaf.mark(name === "doorL" ? "handleL" : name === "doorR" ? "handleR" : "handleTop", [hx, hY, 0.08]);
      };
      if (v === "single") {
        const yd = y0 + H - 0.46;
        b.add(rbox(ix * 2, 0.04, D - t, 6e-3), liner, { p: [0, yd, t / 2] });
        shelf(y0 + 0.4, 0);
        shelf(y0 + 0.75, 1);
        shelf(y0 + 1, 2);
        b.add(rbox(ix * 2 - 0.02, 0.2, D - 0.12, 0.01), c.m("plastic.grey"), { p: [0, y0 + t + 0.105, -0.02] });
        door("doorL", W - 4e-3, yd - y0 - 0.01, y0 + 5e-3, -W / 2 + 2e-3, 1, false, 0.5, 0.75);
        door("freezer", W - 4e-3, y0 + H - yd - 0.012, yd + 8e-3, -W / 2 + 2e-3, 1, false, 0.28, 0.17);
        b.mark("inside", [0, y0 + t + 3e-3, 0]);
        return;
      }
      if (v === "double") {
        const yd = y0 + 0.58;
        b.add(rbox(ix * 2, 0.04, D - t, 6e-3), liner, { p: [0, yd, t / 2] });
        shelf(yd + 0.32, 0);
        shelf(yd + 0.62, 1);
        shelf(yd + 0.9, 2);
        const hw = W / 2 - 4e-3;
        door("doorL", hw, y0 + H - yd - 0.012, yd + 8e-3, -W / 2 + 2e-3, 1, false, 0.6, 0.55);
        door("doorR", hw, y0 + H - yd - 0.012, yd + 8e-3, W / 2 - 2e-3, -1, false, 0.6, 0.55);
        const dr = b.part("freezerDrawer", { p: [0, y0 + 5e-3, D / 2] });
        dr.add(rbox(W - 4e-3, yd - y0 - 0.015, 0.05, 0.012), body, { p: [0, (yd - y0) / 2, 0.025] });
        dr.add(rbox(W - 0.1, yd - y0 - 0.12, D - 0.14, 0.01), c.m("plastic.grey"), { p: [0, (yd - y0) / 2, -D / 2 + 0.05] });
        barHandle(dr, [0, yd - y0 - 0.08, 0.05], 0.6, hLook, 0.034, 0.0145);
        b.mark("inside", [0, yd + 0.023, 0]);
        return;
      }
      b.add(rbox(W, 0.22, D, 0.012), c.m("sign"), { p: [0, y0 + H + 0.11, 0] });
      labelPlate(b.at({ p: [0, y0 + H + 0.11, D / 2 + 1e-3] }), { w: W - 0.08, h: 0.12, text: "COLD DRINKS", bg: "#fff4d6", fg: "#c8302e", plate: false });
      for (const s of [-1, 1]) b.add(rbox(0.012, H - 2 * t - 0.04, 0.012, 4e-3), "glow.warm", { p: [s * (ix - 0.01), y0 + H / 2, D / 2 - 0.06] });
      const cans = [c.m("paint.primary"), c.m("paint.secondary"), c.m("paint.accent"), c.m("plastic.white")];
      const ys = [y0 + t + 3e-3, y0 + 0.42, y0 + 0.8, y0 + 1.18];
      ys.forEach((y, k) => {
        if (k > 0) shelf(y, k - 1);
        for (let i = 0; i < 5; i++)
          for (let j = 0; j < 2; j++) {
            const cx = -ix + 0.05 + i * ((ix * 2 - 0.1) / 4);
            const prof = j === 0 ? [[0, 0], [0.028, 0], [0.033, 0.012], [0.033, 0.105], [0.026, 0.122], [0, 0.122]] : (i + k) % 2 ? [[0, 0], [0.029, 0], [0.031, 0.01], [0.031, 0.15], [0.014, 0.2], [0.012, 0.235], [0, 0.236]] : [[0, 0], [0.027, 0], [0.029, 0.01], [0.029, 0.11], [0.013, 0.15], [0.011, 0.175], [0, 0.176]];
            b.add(lathe(prof, 12, 40), cans[(k + i + j) % 4], { p: [cx, y + 3e-3, 0.16 - j * 0.12] });
          }
      });
      door("doorL", W - 4e-3, H - 0.01, y0 + 5e-3, -W / 2 + 2e-3, 1, true, 0.6, 0.9);
      b.mark("inside", [0, y0 + t + 3e-3, 0]);
    }
  },
  cuttingBoard: {
    desc: "Cutting board, 42 x 28 cm on rubber feet: edge-glued 3-plank wood board with a juice groove, or coloured HACCP plastic with a hanging hole",
    category: "kitchen",
    tags: ["cutting board", "chopping board", "board", "prep", "sushi", "cook"],
    variants: ["wood", "plastic"],
    slots: { board: "wood.mid", feet: "rubber.black" },
    anchors: ["top"],
    heroScale: 1.2,
    gallery: { plastic: { variant: "plastic" } },
    build(c) {
      const b = c.b;
      const L = 0.42;
      const W = 0.28;
      const plastic = c.variant === "plastic";
      const T = plastic ? 0.014 : 0.026;
      const s = roundShape([[-L / 2, -W / 2], [L / 2, -W / 2], [L / 2, W / 2], [-L / 2, W / 2]], 0.022, 5);
      if (plastic) {
        const hole = new Shape();
        hole.absarc(L / 2 - 0.035, 0, 0.016, 0, TAU, true);
        s.holes.push(hole);
      }
      const g = extrude(s, T, { bevel: 3e-3, bevelSegs: 1, curveSegs: 12, deg: 35 }).rotateX(-PI / 2);
      if (plastic) {
        const pl = c.m("board", "plastic.secondary");
        const yc = 6e-3 + T / 2 + 3e-3;
        b.add(g, pl, { p: [0, yc, 0] });
        for (const s2 of [-1, 1]) b.add(flatRing(0.0175, 18e-4, 6, 24), pl, { p: [L / 2 - 0.035, yc + s2 * (T / 2 + 18e-4), 0] });
        const gs = roundShape([[-L / 2 + 0.018, -W / 2 + 0.018], [L / 2 - 0.06, -W / 2 + 0.018], [L / 2 - 0.06, W / 2 - 0.018], [-L / 2 + 0.018, W / 2 - 0.018]], 0.014, 5);
        gs.holes.push(roundShape([[-L / 2 + 0.023, W / 2 - 0.023], [L / 2 - 0.065, W / 2 - 0.023], [L / 2 - 0.065, -W / 2 + 0.023], [-L / 2 + 0.023, -W / 2 + 0.023]], 0.01, 5));
        const ch = extrude(gs, 6e-4, { bevel: 0, curveSegs: 6 }).rotateX(-PI / 2);
        tint(ch, () => 0.78);
        b.add(ch, pl, { p: [0, yc + T / 2 + 3e-3 + 2e-4, 0] });
      } else {
        const tones = [[1, 0.95, 0.88], [0.82, 0.74, 0.66], [1.08, 1.04, 0.96], [0.9, 0.84, 0.76]];
        const TT = T + 6e-3;
        const pw = W / 4;
        const pg = rboxN(L, TT, W, 4e-3, 4, 1, 32);
        grain(pg, { axis: "x", scale: 24, strength: 0.2, seed: 2, ends: [-L / 2, L / 2] });
        tint(pg, (_x, _y, z) => tones[Math.min(3, Math.max(0, Math.floor((z + W / 2) / pw)))]);
        const yb = 6e-3;
        b.add(pg, c.m("board", "wood.mid"), { p: [0, yb + TT / 2, 0] });
        const glue = M(4861984, "matte");
        for (let k = 1; k < 4; k++) {
          const z = -W / 2 + k * pw;
          b.add(box(L - 8e-3, 4e-4, 11e-4), glue, { p: [0, yb + TT + 1e-4, z] });
          for (const s2 of [-1, 1]) b.add(box(4e-4, TT - 6e-3, 11e-4), glue, { p: [s2 * (L / 2 + 1e-4), yb + TT / 2, z] });
        }
        const gs = roundShape([[-L / 2 + 0.02, -W / 2 + 0.02], [L / 2 - 0.02, -W / 2 + 0.02], [L / 2 - 0.02, W / 2 - 0.02], [-L / 2 + 0.02, W / 2 - 0.02]], 0.014, 5);
        gs.holes.push(roundShape([[-L / 2 + 0.025, W / 2 - 0.025], [L / 2 - 0.025, W / 2 - 0.025], [L / 2 - 0.025, -W / 2 + 0.025], [-L / 2 + 0.025, -W / 2 + 0.025]], 0.01, 5));
        b.add(extrude(gs, 8e-4, { bevel: 0, curveSegs: 6 }).rotateX(-PI / 2), M(5913122, "matte"), { p: [0, yb + TT + 2e-4, 0] });
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(0.011, 7e-3, 12), c.m("feet"), { p: [sx * (L / 2 - 0.04), 0, sz * (W / 2 - 0.035)] });
      b.mark("top", [0, 6e-3 + T + 6e-3, 0]);
    }
  },
  mixingBowl: {
    desc: "Mixing bowl, 28 cm, with batter fill state: brushed steel (rolled rim, hanging tab) or ceramic (glazed outside, white inside and band)",
    category: "kitchen",
    tags: ["mixing bowl", "bowl", "batter", "dough", "bake", "cook", "whisk"],
    variants: ["steel", "ceramic"],
    slots: { body: "metal.brushed", inner: "metal.steel", batter: "food.vanilla" },
    anchors: ["inside", "surface", "rim", "grip"],
    budget: "medium",
    heroScale: 1.2,
    states: { fill: fillState("batter level 0..1", 0.45) },
    gallery: { ceramic: { variant: "ceramic" } },
    build(c) {
      const b = c.b;
      const ceramic = c.variant === "ceramic";
      const v = vessel(b, {
        profile: "mixingBowl",
        h: 0.12,
        r: 0.14,
        wall: ceramic ? 7e-3 : 18e-4,
        look: c.m("body", ceramic ? "ceramic.glaze" : "metal.brushed"),
        inner: c.m("inner", ceramic ? "ceramic.white" : "metal.steel"),
        lip: ceramic ? "round" : "roll",
        foot: ceramic ? "ring" : "flat",
        seg: 44
      });
      liquid(b, v, { look: c.m("batter"), level: 0.45, margin: 0.1 });
      if (ceramic) b.add(flatRing(v.outerR(0.09) + 8e-4, 25e-4, 6, 48), c.m("ceramic.white"), { p: [0, 0.09, 0] });
      else {
        b.add(flatRing(v.outerR(v.rimY) + 12e-4, 24e-4, 8, 56), c.m("metal.chrome"), { p: [0, v.rimY - 6e-4, 0] });
        b.add(flatRing(v.outerR(4e-3) - 2e-3, 35e-4, 6, 44), c.m("metal.steel"), { p: [0, 35e-4, 0] });
        const tab = roundShape([[0, -0.014], [0.026, -0.011], [0.026, 0.011], [0, 0.014]], [2e-3, 8e-3, 8e-3, 2e-3], 4);
        const th = new Shape();
        th.absarc(0.016, 0, 48e-4, 0, TAU, true);
        tab.holes.push(th);
        b.add(extrude(tab, 25e-4, { bevel: 8e-4, bevelSegs: 1 }).rotateX(PI / 2), c.m("inner"), { p: [v.outerR(v.rimY) - 3e-3, v.rimY - 12e-4, 0] });
      }
      b.mark("grip", [v.outerR(v.rimY), v.rimY - 8e-3, 0], gripRot([0, 0, 1], [-1, 0, 0]));
    }
  },
  whisk: {
    desc: "Balloon whisk, 30 cm: steel wire loops on a plastic handle; upright, wires at the top",
    category: "kitchen",
    tags: ["whisk", "beater", "balloon whisk", "whip", "bake", "batter", "cream"],
    slots: { wire: "metal.chrome", handle: "plastic.primary", trim: "metal.steel" },
    anchors: ["grip", "tip"],
    tool: { shape: "stick", forward: [0, 1, 0] },
    heroScale: 1.4,
    build(c) {
      const b = c.b;
      const hl = 0.12;
      handle(b, { type: "straight", len: hl, r: 0.012, oval: 1, look: c.m("handle") });
      b.add(lathe([[0.0108, 0], [0.0125, 3e-3], [0.0105, 0.03], [6e-3, 0.04], [0, 0.041]], 16, 40), c.m("trim"), { p: [0, hl - 5e-3, 0] });
      b.add(torus(6e-3, 22e-4, 6, 12), c.m("trim"), { p: [0, -4e-3, 0] });
      const base = hl + 0.03;
      const L = 0.17;
      const R = 0.034;
      const n = 5;
      for (let k = 0; k < n; k++) {
        const rot = k / n * PI;
        const pts = [];
        for (let i = 0; i < 28; i++) {
          const phi = i / 28 * TAU;
          const x = R * Math.sin(phi) * Math.sqrt(0.5 - 0.5 * Math.cos(phi)) * 1.05;
          const y = base + L / 2 * (1 - Math.cos(phi));
          pts.push([x * Math.cos(rot), y, x * Math.sin(rot)]);
        }
        b.add(sweep(pts, 13e-4, { seg: 40, radial: 5, closed: true }), c.m("wire"));
      }
      b.mark("tip", [0, base + L, 0]);
    }
  },
  cocktailShaker: {
    desc: "Cocktail shaker, 24-30 cm polished steel: three-piece cobbler (strainer top, knurled cap) or Boston tin with an inverted pint mixing glass; open state",
    category: "kitchen",
    tags: ["shaker", "cocktail", "bar", "bartender", "cobbler", "boston", "mix"],
    variants: ["cobbler", "boston"],
    slots: { body: "metal.steel", trim: "metal.chrome", drink: "glass.tinted" },
    anchors: ["grip", "inside", "spout"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 1.4,
    states: {
      open: {
        desc: "cap (cobbler) or mixing glass (Boston, set down upright) taken off and placed beside the tin",
        default: false,
        apply: (obj, v) => {
          placePart(obj, "cap", !!v, [0.088, 0.0182, 0.02], [0, 0.5, PI / 2]);
          placePart(obj, "glass", !!v, [0.1, 0, 0.02], [0, 0, 0]);
        }
      }
    },
    gallery: { boston: { variant: "boston" }, open: { state: { open: true } }, bostonOpen: { variant: "boston", state: { open: true } } },
    build(c) {
      const b = c.b;
      const steel = c.m("body");
      const shine = steelShine;
      if (c.variant === "boston") {
        const h2 = 0.17;
        const v2 = vessel(b, { profile: [[0.78, 0], [0.82, 0.02], [1, 1]], h: h2, r: 0.046, wall: 15e-4, look: steel, lip: "roll", seg: 32, tint: shine });
        flatLiquid(liquid(b, v2, { look: c.m("drink"), level: 0.5 }));
        b.add(flatRing(v2.outerR(0.012) + 4e-4, 12e-4, 5, 32), steel, { p: [0, 0.012, 0] });
        const gp = b.part("glass", { p: [0, h2 + 0.115, 3e-3], r: [PI + 0.04, 0, 0] });
        vessel(gp, { profile: [[0.76, 0], [0.8, 0.03], [1, 1]], h: 0.15, r: 0.0425, wall: 3e-3, look: c.m("glass.clear"), anchors: false, seg: 28 });
        b.mark("spout", [0, h2 + 4e-3, 0.046], aim([0, 0.6, 0.8]));
        b.mark("grip", [0.046, h2 * 0.45, 0], gripRot([0, 1, 0], [-1, 0, 0]));
        return;
      }
      const h = 0.15;
      const v = vessel(b, { profile: [[0.84, 0], [0.88, 0.02], [1, 1]], h, r: 0.047, wall: 15e-4, look: steel, lip: "flat", seg: 32, tint: shine });
      flatLiquid(liquid(b, v, { look: c.m("drink"), level: 0.5 }));
      const top = lathe([[0.0455, h - 0.012], [0.0482, h - 0.0115], [0.0486, h - 9e-3], [0.0482, h - 6e-3], [0.0482, h + 0.012], [0.03, h + 0.05], [0.016, h + 0.062], [0.015, h + 0.068], [0, h + 0.068]], 32, 40);
      tint(top, shine);
      b.add(top, steel);
      const sy = h + 0.0682;
      b.add(cyl(16e-4, 4e-4, 6), c.m("ink"), { p: [0, sy, 0] });
      for (let i = 0; i < 7; i++) {
        const a = i / 7 * TAU;
        b.add(cyl(14e-4, 4e-4, 6), c.m("ink"), { p: [Math.cos(a) * 85e-4, sy - 1e-4, Math.sin(a) * 85e-4] });
      }
      const cap = b.part("cap", { p: [0, h + 0.064, 0] });
      const shell = lathe([[0, 0.025], [0.012, 0.024], [0.0165, 0.02], [0.0165, 0], [0.0175, 0], [0.018, 0.02], [0.0172, 0.0235], [0.013, 0.0285], [6e-3, 0.0298], [0, 0.03]], 24, 40);
      tint(shell, shine);
      cap.add(shell, steel);
      const knurl = deform(lathe([[0.0171, 4e-3], [0.0184, 45e-4], [0.0184, 0.0125], [0.0174, 0.013]], 48, 0), (q) => {
        const k = Math.round((Math.atan2(q.x, q.z) + TAU) % TAU / (TAU / 48));
        if (k % 2 === 0 && Math.hypot(q.x, q.z) > 0.0182) q.multiplyScalar(1).set(q.x * 1.04, q.y, q.z * 1.04);
      });
      cap.add(knurl, c.m("trim"));
      b.mark("spout", [0, h + 0.068, 0], aim([0, 1, 0]));
      b.mark("grip", [0.047, h * 0.5, 0], gripRot([0, 1, 0], [-1, 0, 0]));
    }
  },
  iceBucket: {
    desc: "Ice bucket, 20 cm brushed steel with brass ring handles, heaped with ice cubes; fill state",
    category: "kitchen",
    tags: ["ice bucket", "ice", "bar", "bartender", "champagne", "cooler"],
    slots: { body: "metal.brushed", trim: "metal.brass", ice: "glass.clear" },
    anchors: ["inside", "surface", "grip"],
    budget: "medium",
    heroScale: 1.2,
    states: {
      fill: {
        desc: "ice level 0..1",
        default: 0.9,
        range: [0, 1],
        apply: (obj, v) => {
          const f = Number(v);
          liftPart(obj, "ice", -(1 - f) * 0.13);
          const sc = 1 - (1 - f) * 0.14;
          obj.getObjectByName("ice")?.scale.set(sc, 1, sc);
          show(obj, "ice", f > 0.02);
        }
      }
    },
    gallery: { half: { state: { fill: 0.4 } } },
    build(c) {
      const b = c.b;
      const h = 0.2;
      const r = 0.1;
      const v = vessel(b, { profile: "bucket", h, r, wall: 3e-3, look: c.m("body"), inner: c.m("metal.steel"), lip: "roll", seg: 40, tint: steelShine });
      for (const s of [-1, 1]) {
        b.add(rbox(0.012, 0.03, 0.026, 5e-3), c.m("body"), { p: [s * (v.outerR(h * 0.78) + 4e-3), h * 0.78, 0] });
        b.add(torus(0.024, 35e-4, 6, 20).rotateY(PI / 2), c.m("trim"), { p: [s * (v.outerR(h * 0.72) + 0.012), h * 0.7, 0] });
      }
      b.add(flatRing(v.outerR(0.02) + 8e-4, 2e-3, 5, 40), c.m("trim"), { p: [0, 0.02, 0] });
      const ice = b.part("ice");
      const top = h - 0.014;
      ice.add(cyl(v.innerR(top - 0.035) - 2e-3, 0.03, 28), c.m("snow"), { p: [0, top - 0.035, 0] });
      ice.mark("surface", [0, top + 0.01, 0]);
      let k = 0;
      for (let ring = 0; ring < 3; ring++) {
        const n = ring === 0 ? 1 : ring * 7;
        for (let i = 0; i < n; i++) {
          const a = i / n * TAU + ring;
          const d = ring * 0.03;
          const h3 = hash(k + 3);
          ice.add(rbox(0.026, 0.026, 0.026, 5e-3), c.m("ice"), { p: [Math.cos(a) * d, top + 8e-3 - ring * 8e-3 + h3 * 4e-3, Math.sin(a) * d], r: [h3 * 1.2, k * 0.7, h3 * 0.6] });
          k++;
        }
      }
      b.mark("grip", [v.outerR(h * 0.72) + 0.012, h * 0.62, 0], gripRot([0, 0, 1], [-1, 0, 0]));
    }
  },
  iceCube: {
    desc: "Ice: 2.8 cm rounded cube or 6 cm whisky sphere in frosted pale-blue semi-clear ice with a soft cloudy core and whiter edges",
    category: "kitchen",
    tags: ["ice", "ice cube", "cube", "drink", "bar", "cold"],
    variants: ["cube", "sphere"],
    slots: { ice: "glass.clear", core: "snow" },
    anchors: ["grip"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 2.5,
    states: {
      // not user-facing: keeps the translucent ice from stamping a solid shadow block under itself
      frost: { desc: "internal: frosted ice look (always on)", default: true, apply: (obj) => (noShadow(obj, "ice"), void 0) }
    },
    gallery: { sphere: { variant: "sphere" } },
    build(c) {
      const b = c.b;
      const iceLook = c.overridden("ice") ? c.m("ice") : FROST;
      const coreLook = c.overridden("core") ? c.m("core") : FROST_CORE;
      const p = b.part("ice");
      if (c.variant === "sphere") {
        const R = 0.03;
        const g2 = sphere(R, 22, 16);
        tint(g2, (_x, y) => 0.95 + 0.12 * Math.abs(y) / R);
        p.add(g2, iceLook, { p: [0, R, 0] });
        p.add(blob(R * 0.4, { seed: 3, detail: 2, amp: 0.25, smoothDeg: 80 }), coreLook, { p: [0, R, 0] });
        b.mark("grip", [0, R, 0], gripRot([0, 1, 0], [0, 0, 1]));
        return;
      }
      const S = 0.028;
      const g = rboxN(S, S, S, 3e-3, 3, 3, 3);
      tint(g, (x, y, z) => {
        const e = [Math.abs(x), Math.abs(y), Math.abs(z)].filter((v) => v > S * 0.4).length;
        return e >= 2 ? 1.12 : 0.94;
      });
      p.add(g, iceLook, { p: [0, S / 2, 0] });
      p.add(blob(S * 0.2, { seed: 5, detail: 2, amp: 0.25, smoothDeg: 80 }), coreLook, { p: [0, S / 2, 0], s: [1, 1.2, 1] });
      b.mark("grip", [0, S / 2, 0], gripRot([0, 1, 0], [0, 0, 1]));
    }
  },
  garnish: {
    desc: "Drink / dessert garnishes: lime wedge, lemon wheel, maraschino cherry, mint sprig, paper cocktail umbrella (2-10 cm)",
    category: "kitchen",
    tags: ["garnish", "lime", "lemon", "cherry", "mint", "umbrella", "cocktail", "bar", "ice cream topping"],
    variants: ["limeWedge", "lemonWheel", "cherry", "mint", "umbrella"],
    slots: { fruit: "foliage.leaf", leaf: "foliage.leaf", canopy: "paint.primary" },
    anchors: ["grip"],
    tool: { shape: "compact", forward: [0, 1, 0] },
    heroScale: 2.5,
    gallery: { lemonWheel: { variant: "lemonWheel" }, cherry: { variant: "cherry" }, mint: { variant: "mint" }, umbrella: { variant: "umbrella" } },
    build(c) {
      const b = c.b;
      const v = c.variant;
      if (v === "limeWedge") {
        const R = 0.025;
        const k = 1.2;
        const ang = PI / 3.5;
        const prof = [];
        for (let i = 0; i <= 12; i++) prof.push([R * Math.sin(i / 12 * PI), -R * k * Math.cos(i / 12 * PI)]);
        const rind = lathe(prof, 8, 40, -ang, ang);
        tint(rind, (x, y, z) => 0.92 + 0.08 * Math.sin(x * 900 + z * 700) * Math.sin(y * 800));
        const us = [0, 0.1, 0.11, 0.5, 0.82, 0.83, 0.93, 0.94, 1];
        const T = [];
        for (let s = 0; s < 7; s++) T.push(s / 7, s / 7 + 0.012, s / 7 + 0.07);
        T.push(1);
        const side = (phi, flip) => paint(
          surface(us.length - 1, T.length - 1, (u2, w) => {
            const rho = us[Math.round(u2 * (us.length - 1))];
            const t = T[Math.round(w * (T.length - 1))] * PI;
            const rr = R * Math.sin(t) * rho;
            return [rr * Math.sin(phi), -R * k * Math.cos(t) * rho, rr * Math.cos(phi)];
          }, { flip }),
          (x, y, z) => {
            const rr = Math.hypot(x, z);
            const rho = Math.hypot(rr / R, y / (R * k));
            if (rho > 0.94) return 5209890;
            if (rho > 0.83) return 15659734;
            if (rho < 0.105) return 15134664;
            const t = Math.atan2(rr / R, -y / (R * k)) / PI;
            const f = t * 7 % 1;
            return f < 0.07 ? 15332047 : f < 0.6 ? 10932053 : 10274892;
          },
          true
        );
        const tf = (g) => g.rotateZ(-PI / 2).rotateY(PI).translate(0, 0, R / 2);
        b.add(tf(rind), c.m("fruit"));
        b.add(tf(side(0, true)), "vc.satin");
        b.add(tf(side(-ang, false)), "vc.satin");
        b.mark("grip", [0, R * 0.3, 0], gripRot([0, 1, 0], [0, 0, 1]));
        return;
      }
      if (v === "lemonWheel") {
        const R = 0.03;
        const t = 5e-3;
        const a0 = 0.035;
        const rings = [0, 0.11, 0.12, 0.45, 0.8, (R - 32e-4) / R, (R - 31e-4) / R, (R - 19e-4) / R, (R - 18e-4) / R, 1];
        const A = [];
        for (let s = 0; s < 10; s++) A.push(s / 10, s / 10 + 0.01, s / 10 + 0.032, s / 10 + 0.055, s / 10 + 0.078);
        A.push(1);
        const ang = (u2) => a0 + A[Math.round(u2 * (A.length - 1))] * (TAU - 2 * a0);
        b.add(surface(A.length - 1, 1, (u2, w) => [Math.cos(ang(u2)) * R, w * t, Math.sin(ang(u2)) * R], { flip: true }), c.m("fruit", "food.lemon"));
        const face = (y, flip) => paint(
          surface(A.length - 1, rings.length - 1, (u2, w) => {
            const a = ang(u2);
            const rr = R * rings[Math.round(w * (rings.length - 1))];
            return [Math.cos(a) * rr, y, Math.sin(a) * rr];
          }, { flip }),
          (x, _y, z) => {
            const rr = Math.hypot(x, z);
            if (rr > R - 18e-4) return 15120412;
            if (rr > R - 31e-4) return 16512736;
            if (rr < R * 0.11) return 16446680;
            const a = (Math.atan2(z, x) + TAU) % TAU;
            const f = ((a - a0) / (TAU - 2 * a0) * 10 + 10) % 1;
            return f < 0.1 ? 16512214 : f < 0.55 ? 16178266 : 15979084;
          },
          true
        );
        b.add(face(t, false), "vc.satin");
        b.add(face(0, true), "vc.satin");
        for (const a of [a0, -a0]) b.add(box(R, t * 0.98, 4e-4), M(15980640, "satin"), { p: [Math.cos(a) * R * 0.5, t / 2, Math.sin(a) * R * 0.5], r: [0, -a, 0] });
        b.mark("grip", [0, t / 2, R], gripRot([0, 1, 0], [0, 0, -1]));
        return;
      }
      if (v === "cherry") {
        const cp2 = [[0, 12e-4], [4e-3, 3e-4], [78e-4, 16e-4], [0.0108, 45e-4], [0.0124, 85e-4], [0.0126, 0.0118], [0.0115, 0.0158], [9e-3, 0.0192], [58e-4, 0.0212], [28e-4, 0.0214], [12e-4, 0.0205], [0, 0.0196]];
        b.add(lathe(cp2, 22, 70), c.m("fruit", "food.cherry"));
        b.add(sweep([[0, 0.0192, 0], [15e-4, 0.03, 0], [7e-3, 0.045, 2e-3], [0.015, 0.056, 4e-3]], (u2) => 11e-4 - 3e-4 * u2, { seg: 12, radial: 6 }), c.m("foliage.dry"));
        b.mark("grip", [0.012, 0.05, 3e-3], gripRot([0, 1, 0], [0, 0, 1]));
        return;
      }
      if (v === "mint") {
        const leaf = M(`#${c.m("leaf").color.getHexString()}`, "satin");
        b.add(sweep([[0, 0, 0], [2e-3, 0.03, 0], [0, 0.068, 2e-3]], (u2) => 13e-4 - 5e-4 * u2, { seg: 10, radial: 4 }), c.m("foliage.dark"));
        const mintLeaf = (len, wid, seed) => {
          const nu = 14;
          const nv = 4;
          const at = (u2, w, back2) => {
            const i = Math.round(u2 * nu);
            const vv = w * 2 - 1;
            const edge = Math.abs(vv) > 0.99;
            const tooth = edge && i > 1 && i < nu ? i % 2 ? 1.1 : 0.94 : 1;
            const wd = wid * Math.pow(Math.max(0, Math.sin(PI * Math.pow(u2, 0.8))), 0.75) * tooth;
            const pucker = 5e-4 * Math.sin(u2 * 19 + seed) * Math.cos(vv * 2.4) * (1 - Math.abs(vv));
            const y0 = len * u2;
            const z0 = -0.35 * vv * vv * (wd / 2) + pucker - (back2 ? 4e-4 * (1 - vv * vv) * Math.sin(PI * u2) : 0);
            const a = 0.45 * u2;
            return [vv * wd / 2, y0 * Math.cos(a) - z0 * Math.sin(a), y0 * Math.sin(a) * 0.9 + z0 * Math.cos(a)];
          };
          const front = surface(nu, nv, (u2, w) => at(u2, w, false), { flip: true });
          const back = surface(nu, nv, (u2, w) => at(u2, w, true));
          tint(front, (x) => 0.86 + 0.3 * Math.max(0, 1 - Math.abs(x) / 12e-4));
          tint(back, (x) => 1.12 + 0.2 * Math.max(0, 1 - Math.abs(x) / 12e-4));
          return [front, back];
        };
        const nodes = [[0.02, 0.026, 0], [0.038, 0.022, PI / 2], [0.053, 0.017, 0.15], [0.064, 0.011, PI / 2 + 0.2]];
        nodes.forEach(([y, len, rotY], n2) => {
          for (const s of [-1, 1]) {
            const k = n2 * 2 + (s > 0 ? 1 : 0);
            const L = len * (0.88 + 0.24 * hash(k + 11));
            for (const g of mintLeaf(L, L * 0.62, k)) {
              g.rotateZ(s * (0.85 + 0.35 * hash(k + 3))).rotateY(rotY + (hash(k + 7) - 0.5) * 0.4);
              b.add(g, leaf, { p: [0, y, 0] });
            }
          }
        });
        b.mark("grip", [0, 8e-3, 0], gripRot([0, 1, 0], [0, 0, 1]));
        return;
      }
      const u = b.at({ r: [0, 0, 0.25] });
      u.add(rod([0, 0, 0], [0, 0.1, 0], 13e-4, 13e-4, 6), c.m("wood.raw"));
      const n = 10;
      const cp = [[0, 0], [0.012, -22e-4], [0.024, -55e-4], [0.035, -98e-4], [0.045, -0.0155]];
      for (let i = 0; i < n; i++) {
        const look = i % 2 ? "paper.white" : c.slot("canopy");
        u.add(lathe([...cp].reverse(), 2, 0, i / n * TAU, TAU / n), look, { p: [0, 0.1, 0] });
        u.add(tint(lathe(cp.map(([r, y]) => [r, y - 4e-4]), 2, 0, i / n * TAU, TAU / n), () => 1.45), look, { p: [0, 0.1, 0] });
        u.add(lathe([[0.045, -0.016], [0.0452, -0.0158], [0.045, -0.0155]], 2, 0, i / n * TAU, TAU / n), look, { p: [0, 0.1, 0] });
        const a = i / n * TAU;
        u.add(rod([0, 0.084, 0], [Math.sin(a) * 0.04, 0.0855, Math.cos(a) * 0.04], 5e-4, 5e-4, 4), c.m("wood.raw"));
      }
      u.add(cyl(24e-4, 4e-3, 8), c.m("wood.raw"), { p: [0, 0.082, 0] });
      u.add(sphere(19e-4, 8, 6), c.m("wood.raw"), { p: [0, 0.1004, 0] });
      u.mark("grip", [0, 0.03, 0], gripRot([0, 1, 0], [0, 0, 1]));
    }
  },
  espressoMachine: {
    desc: "Espresso machine, 42 cm: group head with portafilter, steam wand, pressure gauge, two lit drink buttons, drip tray with cup spot, cup-warmer rail, rear vents; brewing state shows twin coffee streams into a cup and a lit lamp",
    category: "kitchen",
    tags: ["espresso", "coffee machine", "barista", "cafe", "portafilter", "latte", "coffee"],
    slots: { body: "paint.primary", steel: "metal.brushed", chrome: "metal.chrome", grip: "wood.dark" },
    anchors: ["group", "wand", "button", "button2", "cup"],
    budget: "medium",
    heroScale: 1,
    ao: 0.5,
    states: {
      brewing: {
        desc: "coffee running from the portafilter",
        default: false,
        apply: (obj, v) => {
          show(obj, "stream", !!v);
          show(obj, "brewCup", !!v);
          show(obj, "lampOn", !!v);
          show(obj, "lampOff", !v);
        }
      }
    },
    gallery: { brewing: { state: { brewing: true } } },
    build(c) {
      const b = c.b;
      const W = 0.42;
      const D = 0.44;
      const steel = c.m("steel");
      const chrome = c.m("chrome");
      const body = c.m("body");
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(0.015, 0.012, 10), c.m("rubber.black"), { p: [sx * (W / 2 - 0.04), 0, sz * (D / 2 - 0.04)] });
      b.add(rbox(W, 0.04, D, 8e-3), steel, { p: [0, 0.032, 0] });
      for (const s of [-1, 1]) b.add(rbox(0.035, 0.37, D, 0.01), body, { p: [s * (W / 2 - 0.0175), 0.237, 0] });
      b.add(rbox(W - 0.07, 0.37, D * 0.52, 6e-3), steel, { p: [0, 0.237, -D * 0.24] });
      const zf = D / 2;
      b.add(rbox(W - 0.07, 0.15, D * 0.5, 6e-3), steel, { p: [0, 0.347, D * 0.25] });
      b.add(rbox(W - 0.074, 0.13, 6e-3, 3e-3), c.m("paint.dark"), { p: [0, 0.347, zf] });
      for (const s of [-1, 1]) b.add(rod([s * 0.17, 0.455, -0.19], [s * 0.17, 0.455, 0.19], 5e-3, 5e-3, 8), chrome);
      for (const z of [-0.19, 0.19]) b.add(rod([-0.17, 0.455, z], [0.17, 0.455, z], 5e-3, 5e-3, 8), chrome);
      for (const x of [-0.17, 0, 0.17]) for (const z of [-0.19, 0.19]) b.add(rod([x, 0.422, z], [x, 0.457, z], 45e-4, 45e-4, 8), chrome);
      b.add(rbox(W - 0.08, 0.025, D * 0.46, 5e-3), chrome, { p: [0, 0.064, D * 0.24] });
      for (let i = 0; i < 9; i++) b.add(box(6e-3, 2e-3, D * 0.4), c.m("ink"), { p: [-0.12 + i * 0.03, 0.0775, D * 0.24] });
      const zg = D * 0.3;
      b.mark("cup", [0, 0.078, zg]);
      b.add(lathe([[0.04, 0], [0.042, 0.03], [0.05, 0.05], [0, 0.05]], 24, 40), chrome, { p: [0, 0.222, zg] });
      const pf = b.part("portafilter", { p: [0, 0.2, zg] });
      pf.add(lathe([[0, -0.03], [0.03, -0.03], [0.036, -5e-3], [0.04, 0.02], [0, 0.02]], 22, 40), chrome);
      for (const x of [-8e-3, 8e-3]) pf.add(rod([x, -0.03, 0], [x, -0.042, 0], 3e-3, 25e-4, 8), chrome);
      handle(pf.at({ r: [0, -0.6, 0] }).at({ p: [0, -0.012, 0.165], r: [-PI / 2 - 0.12, 0, 0] }), { type: "straight", len: 0.13, r: 0.013, oval: 0.85, look: c.m("grip"), accent: chrome, ferrule: true, forward: [0, 0, 1] });
      b.mark("group", [0, 0.158, zg], aim([0, -1, 0]));
      const COFFEE = M(4860436, "satin");
      const st = b.part("stream");
      for (const x of [-8e-3, 8e-3]) st.add(rod([x, 0.158, zg], [x * 0.7, 0.118, zg], 26e-4, 21e-4, 8), M(6961690, "gloss"));
      const cupP = b.part("brewCup", { p: [0, 0.078, zg] });
      cupP.add(lathe([[0, 0], [0.022, 0], [0.024, 3e-3], [0.031, 0.04], [0.032, 0.044], [0.029, 0.044], [0.0235, 9e-3], [0, 9e-3]], 24, 40), c.m("ceramic.white"));
      cupP.add(cyl(0.0275, 2e-3, 20), COFFEE, { p: [0, 0.035, 0] });
      const hp = [];
      for (let i = 0; i <= 10; i++) {
        const a = -0.7 * PI + i / 10 * 1.4 * PI;
        hp.push([0.0332 + Math.cos(a) * 0.0105, 0.024 + Math.sin(a) * 0.0105, 0]);
      }
      cupP.add(sweep(hp, 26e-4, { seg: 16, radial: 8, caps: "round" }), c.m("ceramic.white"));
      const wx = W / 2 - 0.07;
      b.add(sweep([[wx, 0.27, zf - 0.03], [wx + 0.02, 0.24, zf + 0.02], [wx + 0.03, 0.16, zf + 0.035], [wx + 0.032, 0.11, zf + 0.04]], 55e-4, { seg: 16, radial: 8 }), chrome);
      b.mark("wand", [wx + 0.032, 0.105, zf + 0.04], aim([0, -1, 0]));
      knob(b.at({ p: [wx + 0.02, 0.32, zf + 3e-3] }), { r: 0.017, look: c.m("grip"), name: "steamKnob" });
      dial(b.at({ p: [-0.1, 0.36, zf + 3e-3] }), { r: 0.034, look: "paint.white", rim: chrome, zones: [[0.55, 0.8, "glow.ok"], [0.8, 1, "glow.bad"]], name: "needle" });
      button(b.at({ p: [0.012, 0.325, zf + 3e-3] }), { r: 0.014, look: "plastic.white", ring: "glow.interact", name: "button" });
      button(b.at({ p: [0.068, 0.325, zf + 3e-3] }), { r: 0.014, look: "plastic.white", ring: "glow.interact", name: "button2" });
      lamp(b, { r: 9e-3, look: "glow.ok", rim: chrome, name: "lampOn", at: [0.04, 0.385, zf + 3e-3] });
      lamp(b, { r: 9e-3, look: c.m("plastic.grey"), rim: chrome, name: "lampOff", at: [0.04, 0.385, zf + 35e-4] });
      b.add(rbox(W - 0.1, 0.2, 6e-3, 3e-3), c.m("paint.dark"), { p: [0, 0.25, -D / 2 - 2e-3] });
      for (let i = 0; i < 8; i++) b.add(box(W - 0.14, 8e-3, 4e-3), c.m("ink"), { p: [0, 0.17 + i * 0.022, -D / 2 - 5e-3] });
      for (const s of [-1, 1]) for (let i = 0; i < 6; i++) b.add(box(4e-3, 8e-3, 0.16), c.m("paint.dark"), { p: [s * (W / 2 + 5e-4), 0.15 + i * 0.024, -0.08] });
      b.add(rbox(W - 0.06, 6e-3, D - 0.06, 2e-3), c.m("metal.brushed"), { p: [0, 0.425, 0] });
      for (let i = 0; i < 7; i++) b.add(box(W - 0.1, 2e-3, 6e-3), c.m("ink"), { p: [0, 0.4285, -0.15 + i * 0.05] });
      labelPlate(b.at({ p: [0, 0.29, zf + 35e-4] }), { w: 0.12, h: 0.022, text: "ESPRESSO", bg: "#2e3038", fg: "#f3efe6", plate: false });
    }
  }
};
export {
  lib32a
};
