/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, CircleGeometry, CylinderGeometry, MeshStandardMaterial, ShapeGeometry, TorusGeometry } from "@iwsdk/core";
import { anchorPosition, makeAsset } from "../asset.js";
import { lathe, polyShape, rbox, rod } from "../core.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat } from "../look.js";
import { windowFrame } from "../parts/arch.js";
import { labelPlate } from "../parts/controls.js";
const PI = Math.PI;
const ACC = [3112934, 4177762, 15883426, 15912750, 8538326, 15764004];
const acc = (i) => colorMat(ACC[(i % ACC.length + ACC.length) % ACC.length], "satin");
const RED = 13777710;
const SIGN_GREEN = 2071125;
const TEAL = 5218222;
const PANEL = 13949662;
const LIGHT = 15661055;
function anchor(obj, name, fallback) {
  if (!obj) return fallback;
  obj.updateMatrixWorld(true);
  const v = anchorPosition(obj, name);
  return v ? [v.x, v.y, v.z] : fallback;
}
function frame(p, ry) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  return (lx, ly, lz) => [p[0] + lx * c + lz * s, p[1] + ly, p[2] - lx * s + lz * c];
}
function fumeHood(k, x, back, w, ceiling) {
  const D = 0.8;
  const z = back + D / 2 + 0.02;
  const white = "paint.white";
  const panel = colorMat(PANEL, "satin");
  const steel = "metal.brushed";
  k.geo(rbox(w, 0.84, D - 0.04, 0.01), white, { p: [x, 0.42, z - 0.02] });
  k.geo(new BoxGeometry(w - 0.06, 0.08, D - 0.12), "plastic.dark", { p: [x, 0.04, z] });
  const nd = Math.max(2, Math.round(w / 0.6));
  const dw = (w - 0.06) / nd;
  for (let i = 0; i < nd; i++) {
    const dx = x - w / 2 + 0.03 + dw * (i + 0.5);
    k.geo(rbox(dw - 0.02, 0.68, 0.02, 6e-3), colorMat(TEAL, "satin"), { p: [dx, 0.47, z + D / 2 - 0.03] });
    k.geo(rbox(0.012, 0.12, 0.02, 5e-3), "metal.chrome", { p: [dx + (i % 2 ? -1 : 1) * (dw / 2 - 0.06), 0.66, z + D / 2 - 5e-3] });
  }
  k.geo(new BoxGeometry(0.16, 0.1, 4e-3), acc(3), { p: [x - w / 2 + 0.03 + dw / 2, 0.62, z + D / 2 - 0.018] });
  k.geo(rbox(w + 0.02, 0.04, D, 6e-3), "lacquer.black", { p: [x, 0.88, z] });
  for (const s of [-1, 1]) k.geo(rbox(0.09, 1.5, D, 0.01), white, { p: [x + s * (w / 2 - 0.045), 0.9 + 0.75, z] });
  k.geo(new BoxGeometry(w - 0.18, 1.42, 0.03), panel, { p: [x, 0.9 + 0.71, back + 0.06] });
  for (let i = 0; i < 3; i++) k.geo(new BoxGeometry(w - 0.24, 0.02, 6e-3), "plastic.grey", { p: [x, 1.1 + i * 0.45, back + 0.078] });
  k.geo(rbox(w, 0.55, D + 0.04, 0.012), white, { p: [x, 2.4 + 0.275, z] });
  k.geo(new BoxGeometry(w - 0.24, 0.015, 0.3), colorMat(LIGHT, "glow"), { p: [x, 2.39, z - 0.1] });
  k.geo(new BoxGeometry(w - 0.3, 0.9, 4e-3), colorMat(13625074, "lit"), { p: [x, 1.55, back + 0.078] });
  k.geo(rbox(0.22, 0.1, 0.02, 6e-3), "plastic.dark", { p: [x + w / 2 - 0.22, 2.55, z + D / 2 + 0.02] });
  k.geo(new BoxGeometry(0.1, 0.035, 4e-3), "glow.ok", { p: [x + w / 2 - 0.25, 2.555, z + D / 2 + 0.032] });
  k.geo(new CylinderGeometry(0.014, 0.014, 6e-3, 10).rotateX(PI / 2), "glow.bad", { p: [x + w / 2 - 0.15, 2.555, z + D / 2 + 0.032] });
  k.geo(new BoxGeometry(w - 0.4, 0.06, 4e-3), acc(3), { p: [x - 0.1, 2.5, z + D / 2 + 0.024] });
  const sw = w - 0.2;
  const y0 = 1.32;
  const sh = 0.78;
  const sz = z + D / 2 - 0.04;
  k.geo(new BoxGeometry(sw - 0.04, sh - 0.04, 8e-3), "glass.clear", { p: [x, y0 + sh / 2, sz] });
  k.geo(rbox(sw, 0.05, 0.035, 6e-3), steel, { p: [x, y0, sz] });
  k.geo(rbox(sw, 0.035, 0.03, 6e-3), steel, { p: [x, y0 + sh, sz] });
  for (const s of [-1, 1]) k.geo(rbox(0.03, sh, 0.03, 6e-3), steel, { p: [x + s * (sw / 2 - 0.015), y0 + sh / 2, sz] });
  k.geo(rod([x - sw / 2 + 0.15, y0 - 0.01, sz + 0.035], [x + sw / 2 - 0.15, y0 - 0.01, sz + 0.035], 0.012, 0.012, 10), "metal.chrome");
  k.geo(rbox(w - 0.18, 0.025, 0.06, 0.01), steel, { p: [x, 0.915, z + D / 2 - 0.04] });
  k.geo(new CylinderGeometry(0.13, 0.13, ceiling - 2.95, 18), "metal.steel", { p: [x - w / 4, (ceiling + 2.95) / 2, z - 0.1] });
  k.geo(new CylinderGeometry(0.15, 0.15, 0.04, 18), "metal.dark", { p: [x - w / 4, 2.97, z - 0.1] });
  k.solid([w, 2.95, D], [x, 1.475, z]);
  return { work: [x, 0.9, z + 0.05], light: [x, 2.2, z] };
}
function probe(id, name, opts, fallback) {
  try {
    const g = makeAsset(id, opts);
    g.updateMatrixWorld(true);
    const v = anchorPosition(g, name);
    return v ? [v.x, v.y, v.z] : fallback;
  } catch {
    return fallback;
  }
}
function safetyScreen(k, p, w, h) {
  const [x, y, z] = p;
  const steel = "metal.brushed";
  k.geo(new BoxGeometry(w - 0.03, h - 0.03, 6e-3), "glass.tinted", { p: [x, y + 0.04 + h / 2, z] });
  for (const s of [-1, 1]) {
    k.geo(rbox(0.024, h + 0.04, 0.024, 5e-3), steel, { p: [x + s * (w / 2), y + 0.02 + h / 2, z] });
    k.geo(rbox(0.04, 0.02, 0.2, 6e-3), steel, { p: [x + s * (w / 2), y + 0.01, z + 0.02] });
    for (const dz of [-0.07, 0.11]) k.geo(new CylinderGeometry(0.012, 0.012, 6e-3, 8), "rubber.black", { p: [x + s * (w / 2), y + 3e-3, z + dz] });
  }
  k.geo(rbox(w + 0.024, 0.024, 0.024, 5e-3), steel, { p: [x, y + 0.04 + h, z] });
  k.geo(rbox(w + 0.024, 0.02, 0.024, 5e-3), steel, { p: [x, y + 0.04, z] });
  labelPlate(k.b.at({ p: [x, y + 0.04 + h - 0.05, z + 5e-3] }), { w: 0.26, h: 0.06, text: "SAFETY SCREEN", bg: "#f2c230", fg: "#1e1f24", plate: false, name: "screenSign" });
}
function flame(k, p, s = 1) {
  const [x, y, z] = p;
  k.geo(new CylinderGeometry(2e-3 * s, 0.011 * s, 0.11 * s, 12, 1, true), colorMat(4161023, "glow"), { p: [x, y + 0.055 * s, z] });
  k.geo(new CylinderGeometry(1e-3 * s, 7e-3 * s, 0.045 * s, 10), colorMat(12577023, "glow"), { p: [x, y + 0.0225 * s, z] });
}
let shadowMat;
function contactShadow(k, p, rx, rz) {
  shadowMat ?? (shadowMat = new MeshStandardMaterial({ color: 0, transparent: true, opacity: 0.28, depthWrite: false, roughness: 1 }));
  for (const [f, y] of [[1, 2e-3], [0.72, 3e-3]]) {
    const m = k.mesh("contactShadow", new CircleGeometry(1, 28).rotateX(-PI / 2).scale(rx * f, 1, rz * f), shadowMat, { p: [p[0], p[1] + y, p[2]] });
    m.castShadow = false;
    m.renderOrder = 1;
  }
}
function standMark(k, p, yaw, size = 0.7) {
  const at = frame(p, yaw);
  const r = [0, yaw, 0];
  const t = 0.05;
  const y = 15e-4;
  for (const s of [-1, 1]) {
    k.geo(new BoxGeometry(size, 3e-3, t), acc(3), { p: at(0, y, s * (size / 2 - t / 2)), r });
    k.geo(new BoxGeometry(t, 3e-3, size), acc(3), { p: at(s * (size / 2 - t / 2), y, 0), r });
    k.geo(new CylinderGeometry(1, 1, 3e-3, 14).scale(0.045, 1, 0.075), "plastic.dark", { p: at(s * 0.09, y + 1e-3, -0.04), r });
    k.geo(new CylinderGeometry(1, 1, 3e-3, 12).scale(0.035, 1, 0.04), "plastic.dark", { p: at(s * 0.09, y + 1e-3, 0.09), r });
  }
}
function safetyShower(k, p, ry, ceiling) {
  const at = frame(p, ry);
  const r = [0, ry, 0];
  const green = colorMat(SIGN_GREEN, "satin");
  k.geo(new CylinderGeometry(0.025, 0.025, ceiling - 0.1, 10), green, { p: at(0, (ceiling - 0.1) / 2 + 0.1, 0.06), r });
  k.geo(new CylinderGeometry(0.06, 0.06, 0.1, 12), green, { p: at(0, 0.05, 0.06), r });
  k.geo(rod(at(0, 2.3, 0.06), at(0, 2.3, 0.5), 0.025, 0.025, 10), green);
  k.geo(lathe([[0, 0], [0.16, 0], [0.12, 0.08], [0.03, 0.1], [0, 0.1]], 18, 50), green, { p: at(0, 2.18, 0.5), r });
  k.geo(new CylinderGeometry(0.15, 0.15, 4e-3, 18), "metal.chrome", { p: at(0, 2.178, 0.5), r });
  k.geo(new CylinderGeometry(6e-3, 6e-3, 0.55, 6), "metal.chrome", { p: at(0.18, 1.98, 0.42), r });
  k.geo(new TorusGeometry(0.06, 0.01, 6, 3).rotateX(PI / 2).rotateZ(PI / 2), acc(3), { p: at(0.18, 1.66, 0.42), r });
  k.geo(rod(at(0, 1.05, 0.06), at(0, 1.05, 0.3), 0.02, 0.02, 10), green);
  k.geo(new CylinderGeometry(0.17, 0.1, 0.08, 20), green, { p: at(0, 1.05, 0.34), r });
  k.geo(new CylinderGeometry(0.15, 0.15, 5e-3, 20), "ceramic.white", { p: at(0, 1.09, 0.34), r });
  for (const sx of [-1, 1]) k.geo(new CylinderGeometry(0.016, 0.02, 0.05, 8), acc(3), { p: at(sx * 0.05, 1.12, 0.34), r });
  const s = 0.9;
  for (let i = 0; i < 4; i++) {
    const side = i < 2 ? i ? 1 : -1 : 0;
    const fb = i >= 2 ? i === 2 ? -1 : 1 : 0;
    const len = s;
    k.geo(new BoxGeometry(side ? 0.06 : len, 3e-3, side ? len : 0.06), acc(3), { p: at(side * (s / 2 - 0.03), 15e-4, 0.5 + fb * (s / 2 - 0.03)), r });
  }
  for (let i = 0; i < 5; i++) k.geo(new BoxGeometry(0.035, 35e-4, 0.07).rotateY(0.7), "plastic.dark", { p: at(-s / 2 + 0.12 + i * 0.165, 17e-4, 0.5 + s / 2 - 0.03), r });
  poster(k, at(0.2, 2.36, 0), ry, "eyewash", 0.26, 0.34);
}
function steelShelves(k, x, z, w, d, h, levels) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.geo(new CylinderGeometry(0.014, 0.014, h, 8), "metal.chrome", { p: [x + sx * (w / 2 - 0.02), h / 2, z + sz * (d / 2 - 0.02)] });
  const ys = [];
  for (let i = 0; i < levels; i++) {
    const y = 0.15 + i * ((h - 0.25) / (levels - 1));
    k.geo(rbox(w, 0.025, d, 6e-3), "metal.brushed", { p: [x, y, z] });
    k.geo(new BoxGeometry(w - 0.04, 0.03, 6e-3), "metal.chrome", { p: [x, y + 0.03, z + d / 2 - 0.01] });
    ys.push(y + 0.0125);
  }
  return ys;
}
function poster(k, p, ry, kind, w = 0.5, h = 0.7) {
  const at = frame(p, ry);
  const r = [0, ry, 0];
  const bg = kind === "eyewash" ? colorMat(SIGN_GREEN, "satin") : kind === "goggles" ? acc(0) : "paper.white";
  k.geo(new BoxGeometry(w + 0.03, h + 0.03, 0.012), "metal.dark", { p: at(0, h / 2, 6e-3), r });
  k.geo(new BoxGeometry(w, h, 4e-3), bg, { p: at(0, h / 2, 0.014), r });
  const ink = "ink";
  const z1 = 0.018;
  if (kind === "hazard" || kind === "flame") {
    const tri = (rr) => polyShape([[-rr, -rr * 0.58], [rr, -rr * 0.58], [0, rr * 1.15]]);
    const R = w * 0.36;
    k.geo(new ShapeGeometry(tri(R)), ink, { p: at(0, h * 0.5, z1), r });
    k.geo(new ShapeGeometry(tri(R * 0.8)), acc(3), { p: at(0, h * 0.5 + R * 0.04, z1 + 1e-3), r });
    if (kind === "hazard") {
      k.geo(new BoxGeometry(R * 0.14, R * 0.55, 2e-3), ink, { p: at(0, h * 0.5 + R * 0.3, z1 + 2e-3), r });
      k.geo(new BoxGeometry(R * 0.14, R * 0.14, 2e-3), ink, { p: at(0, h * 0.5 - R * 0.12, z1 + 2e-3), r });
    } else {
      const fl = [[-R * 0.22, -R * 0.25], [R * 0.22, -R * 0.25], [R * 0.16, R * 0.15], [R * 0.04, 0], [0, R * 0.5], [-R * 0.12, R * 0.1], [-R * 0.18, R * 0.2]];
      k.geo(new ShapeGeometry(polyShape(fl)), ink, { p: at(0, h * 0.5, z1 + 2e-3), r });
    }
    k.geo(new BoxGeometry(w * 0.86, h * 0.13, 2e-3), kind === "hazard" ? colorMat(RED, "satin") : acc(5), { p: at(0, h * 0.86, z1), r });
    for (let i = 0; i < 3; i++) k.geo(new BoxGeometry(w * (0.75 - i * 0.12), 0.014, 2e-3), ink, { p: at(0, h * (0.2 - i * 0.05), z1), r });
  } else if (kind === "goggles" || kind === "eyewash") {
    k.geo(new CylinderGeometry(w * 0.34, w * 0.34, 2e-3, 28).rotateX(PI / 2), "paper.white", { p: at(0, h * 0.58, z1), r });
    const g = bg;
    if (kind === "goggles") {
      for (const sx of [-1, 1]) k.geo(new TorusGeometry(w * 0.09, w * 0.025, 6, 18), g, { p: at(sx * w * 0.11, h * 0.58, z1 + 2e-3), r });
      k.geo(new BoxGeometry(w * 0.5, w * 0.03, 2e-3), g, { p: at(0, h * 0.6, z1 + 2e-3), r });
    } else {
      k.geo(new CylinderGeometry(w * 0.12, w * 0.07, 2e-3, 18).rotateX(PI / 2), g, { p: at(0, h * 0.52, z1 + 2e-3), r });
      for (const sx of [-1, 0, 1]) k.geo(new BoxGeometry(w * 0.025, w * 0.14, 2e-3), g, { p: at(sx * w * 0.07, h * 0.7, z1 + 2e-3), r: [0, ry, -sx * 0.4] });
    }
    for (let i = 0; i < 2; i++) k.geo(new BoxGeometry(w * (0.7 - i * 0.2), 0.02, 2e-3), "paper.white", { p: at(0, h * (0.17 - i * 0.07), z1), r });
  } else {
    const fam = [colorMat(RED, "satin"), acc(5), acc(0), acc(1), acc(3), acc(4), colorMat(TEAL, "satin"), acc(2)];
    const cols = 18;
    const cw = w * 0.92 / cols;
    const ch = cw * 1;
    const top = h * 0.88;
    k.geo(new BoxGeometry(w * 0.5, 0.035, 2e-3), ink, { p: at(0, h * 0.945, z1), r });
    const cell = new BoxGeometry(cw * 0.86, ch * 0.86, 3e-3);
    const add = (cx, row, f) => {
      k.geo(cell.clone(), fam[f], { p: at(-w * 0.46 + cw * (cx + 0.5), top - ch * (row + 0.5), z1), r });
    };
    for (let row = 0; row < 7; row++)
      for (let col = 0; col < cols; col++) {
        if (row === 0 && col > 0 && col < 17) continue;
        if (row < 3 && col > 1 && col < 12) continue;
        const f = col === 0 ? 0 : col === 1 ? 1 : col < 12 ? 2 : col === 17 ? 6 : col === 16 ? 5 : col < 14 ? 3 : 4;
        add(col, row, f);
      }
    for (let row = 0; row < 2; row++) for (let col = 3; col < 17; col++) add(col, row + 7.4, 7);
  }
}
function clockFace(k, p, ry) {
  const at = frame(p, ry);
  const r = [0, ry, 0];
  k.geo(new CylinderGeometry(0.17, 0.17, 0.04, 28).rotateX(PI / 2), "plastic.dark", { p: at(0, 0, 0.02), r });
  k.geo(new CylinderGeometry(0.15, 0.15, 4e-3, 28).rotateX(PI / 2), "paper.white", { p: at(0, 0, 0.042), r });
  k.geo(new BoxGeometry(0.012, 0.11, 3e-3), "ink", { p: at(0, 0.045, 0.046), r });
  k.geo(new BoxGeometry(0.014, 0.08, 3e-3), "ink", { p: at(0.028, -0.015, 0.047), r: [0, ry, -2.2] });
}
function shelfBottle(k, p, kind, ry) {
  const [x, y, z] = p;
  if (kind === 0 || kind === 1) {
    const tall = kind === 0 ? 0.11 : 0.09;
    const r = kind === 0 ? 0.028 : 0.032;
    const body = kind === 0 ? colorMat(9062934, "gloss") : acc(Math.floor(Math.abs(Math.sin(x * 91 + y * 13)) * 5));
    k.geo(lathe([[0, 0], [r, 0], [r, tall], [r * 0.45, tall + 0.02], [r * 0.45, tall + 0.028], [0, tall + 0.028]], 8, 50), body, { p: [x, y, z], r: [0, ry, 0] });
    k.geo(new CylinderGeometry(r + 1e-3, r + 1e-3, tall * 0.42, 8, 1, true), "paper.white", { p: [x, y + tall * 0.45, z], r: [0, ry, 0] });
    k.geo(new CylinderGeometry(r * 0.52, r * 0.52, 0.02, 8), kind === 0 ? "plastic.dark" : "paint.white", { p: [x, y + tall + 0.035, z] });
  } else if (kind === 2) {
    k.geo(new CylinderGeometry(0.035, 0.037, 0.12, 8), "paint.white", { p: [x, y + 0.06, z] });
    k.geo(new CylinderGeometry(0.02, 0.02, 0.025, 8), [colorMat(RED, "satin"), acc(3), acc(0)][Math.floor(Math.abs(Math.sin(x * 37 + y * 7)) * 3)], { p: [x, y + 0.13, z] });
    k.geo(new BoxGeometry(0.05, 0.035, 4e-3), acc(3), { p: [x, y + 0.06, z + 0.036] });
  } else {
    k.geo(new CylinderGeometry(0.042, 0.042, 0.075, 10), [acc(0), acc(3), "paper.white"][Math.floor(Math.abs(Math.sin(x * 53 + y * 11)) * 3)], { p: [x, y + 0.038, z] });
    k.geo(new CylinderGeometry(0.044, 0.044, 0.025, 10), "plastic.dark", { p: [x, y + 0.088, z] });
  }
}
function tubeRack(k, p, ry) {
  const at = frame(p, ry);
  const r = [0, ry, 0];
  k.geo(rbox(0.24, 0.012, 0.06, 3e-3), "paint.white", { p: at(0, 6e-3, 0), r });
  k.geo(rbox(0.24, 0.012, 0.06, 3e-3), "paint.white", { p: at(0, 0.09, 0), r });
  for (const sx of [-1, 1]) k.geo(rbox(0.012, 0.1, 0.06, 3e-3), "paint.white", { p: at(sx * 0.114, 0.05, 0), r });
  for (let i = 0; i < 6; i++) {
    const lx = -0.088 + i * 0.035;
    k.geo(new CylinderGeometry(8e-3, 8e-3, 0.15, 8, 1, true), "glass.clear", { p: at(lx, 0.085, 0), r });
    k.geo(new CylinderGeometry(72e-4, 72e-4, 0.06 + i % 3 * 0.015, 8), acc(i + 2), { p: at(lx, 0.04 + i % 3 * 75e-4, 0), r });
  }
}
function islandBench(k, x, z, w, d, fronts) {
  const H = 0.9;
  const body = "paint.white";
  k.geo(rbox(w - 0.04, H - 0.13, d - 0.08, 0.01), body, { p: [x, 0.1 + (H - 0.13) / 2, z] });
  k.geo(new BoxGeometry(w - 0.1, 0.1, d - 0.16), "plastic.dark", { p: [x, 0.05, z] });
  const n = Math.round(w / 0.45);
  const dw = (w - 0.06) / n;
  for (const side of [-1, 1])
    for (let i = 0; i < n; i++) {
      const dx = x - w / 2 + 0.03 + dw * (i + 0.5);
      const fz = z + side * (d / 2 - 0.035);
      k.geo(rbox(dw - 0.02, 0.6, 0.02, 6e-3), colorMat(fronts, "satin"), { p: [dx, 0.45, fz] });
      k.geo(rbox(0.1, 0.014, 0.02, 6e-3), "metal.chrome", { p: [dx, 0.7, fz + side * 0.012] });
    }
  k.geo(rbox(w, 0.035, d, 8e-3), "lacquer.black", { p: [x, H - 0.0175, z] });
  k.geo(rbox(w * 0.9, 0.08, 0.1, 0.01), colorMat(PANEL, "satin"), { p: [x, H + 0.04, z] });
  for (let i = 0; i < 4; i++) {
    const tx = x - w * 0.36 + i * w * 0.24;
    k.geo(new CylinderGeometry(0.012, 0.016, 0.07, 8), "metal.chrome", { p: [tx, H + 0.115, z] });
    k.geo(rbox(0.05, 0.012, 0.012, 4e-3), acc(3), { p: [tx, H + 0.14, z] });
  }
  return H;
}
function drawerUnit(k, p, ry) {
  const at = frame(p, ry);
  const r = [0, ry, 0];
  k.geo(rbox(0.9, 0.84, 0.6, 0.01), "paint.white", { p: at(0, 0.42, 0), r });
  for (let c = 0; c < 2; c++)
    for (let i = 0; i < 3; i++) {
      k.geo(rbox(0.42, 0.24, 0.02, 6e-3), colorMat(TEAL, "satin"), { p: at(-0.22 + c * 0.44, 0.2 + i * 0.26, 0.305), r });
      k.geo(rbox(0.14, 0.014, 0.02, 5e-3), "metal.chrome", { p: at(-0.22 + c * 0.44, 0.27 + i * 0.26, 0.32), r });
      k.geo(new BoxGeometry(0.07, 0.03, 4e-3), "paper.white", { p: at(-0.22 + c * 0.44, 0.22 + i * 0.26, 0.316), r });
    }
  k.geo(rbox(0.94, 0.03, 0.64, 6e-3), "lacquer.black", { p: at(0, 0.855, 0.01), r });
  return at(0, 0.87, 0);
}
function extinguisher(k, p, ry) {
  const at = frame(p, ry);
  const r = [0, ry, 0];
  k.geo(lathe([[0, 0], [0.075, 0], [0.078, 0.02], [0.078, 0.44], [0.05, 0.5], [0.02, 0.52], [0, 0.52]], 12, 50), colorMat(RED, "satin"), { p: at(0, 0.35, 0.1), r });
  k.geo(new BoxGeometry(0.12, 0.1, 45e-4), "paper.white", { p: at(0, 0.62, 0.178), r });
  k.geo(rbox(0.05, 0.06, 0.1, 0.01), "plastic.dark", { p: at(0, 0.9, 0.1), r });
  k.geo(rbox(0.16, 0.012, 0.03, 4e-3), "plastic.dark", { p: at(0.03, 0.94, 0.1), r: [0, ry, 0.2] });
  k.geo(rod(at(0.04, 0.88, 0.14), at(0.09, 0.45, 0.2), 0.011, 0.011, 8), "rubber.black");
  k.geo(rbox(0.12, 0.04, 0.03, 6e-3), "metal.dark", { p: at(0, 0.7, 0.015), r });
  k.geo(new BoxGeometry(0.22, 0.3, 4e-3), colorMat(RED, "satin"), { p: at(0, 1.25, 4e-3), r });
  k.geo(new BoxGeometry(0.1, 0.16, 2e-3), "paper.white", { p: at(0, 1.25, 7e-3), r });
}
function flaskGeo(k, p, r, liquid) {
  const [x, y, z] = p;
  k.geo(lathe([[0, 0], [r, 0], [r * 0.95, r * 0.25], [r * 0.32, r * 1.7], [r * 0.32, r * 2.3], [0, r * 2.3]], 12, 50), "glass.clear", { p: [x, y, z] });
  k.geo(lathe([[0, 0], [r * 0.92, 0], [r * 0.88, r * 0.25], [r * 0.55, r * 0.9], [0, r * 0.9]], 12, 50), typeof liquid === "number" ? acc(liquid) : liquid, { p: [x, y + 3e-3, z] });
}
function gasCylinder(k, p, body, shoulder) {
  const [x, y, z] = p;
  k.geo(lathe([[0, 0], [0.11, 0], [0.115, 0.03], [0.115, 1.25], [0.09, 1.35], [0.035, 1.4], [0, 1.4]], 14, 50), colorMat(body, "gloss"), { p: [x, y, z] });
  k.geo(new CylinderGeometry(0.117, 0.117, 0.1, 14, 1, true), colorMat(shoulder, "satin"), { p: [x, y + 1.2, z] });
  k.geo(new CylinderGeometry(0.03, 0.035, 0.08, 10), "metal.brass", { p: [x, y + 1.44, z] });
  k.geo(new CylinderGeometry(0.03, 0.03, 0.012, 10).rotateX(PI / 2), "metal.brass", { p: [x, y + 1.46, z + 0.04] });
  k.geo(new BoxGeometry(0.12, 0.16, 4e-3), "paper.white", { p: [x, y + 0.85, z + 0.116] });
}
function trolley(k, p, ry) {
  const at = frame(p, ry);
  const r = [0, ry, 0];
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      k.geo(new CylinderGeometry(0.014, 0.014, 0.82, 8), "metal.chrome", { p: at(sx * 0.37, 0.49, sz * 0.22), r });
      k.geo(new CylinderGeometry(0.035, 0.035, 0.03, 10).rotateZ(PI / 2), "rubber.black", { p: at(sx * 0.37, 0.04, sz * 0.22), r });
    }
  for (const y of [0.25, 0.86]) {
    k.geo(rbox(0.8, 0.02, 0.5, 6e-3), "metal.brushed", { p: at(0, y, 0), r });
    k.geo(rbox(0.8, 0.04, 0.012, 4e-3), "metal.brushed", { p: at(0, y + 0.02, 0.245), r });
    k.geo(rbox(0.8, 0.04, 0.012, 4e-3), "metal.brushed", { p: at(0, y + 0.02, -0.245), r });
  }
  k.geo(rod(at(0.42, 0.9, -0.2), at(0.42, 0.9, 0.2), 0.012, 0.012, 8), "metal.chrome");
  for (const sz of [-0.2, 0.2]) k.geo(rod(at(0.38, 0.86, sz), at(0.42, 0.9, sz), 0.01, 0.01, 6), "metal.chrome");
  return 0.87;
}
function sideCounter(k, p, ry, len) {
  const at = frame(p, ry);
  const r = [0, ry, 0];
  const D = 0.62;
  k.geo(rbox(len, 0.82, D - 0.04, 0.01), "paint.white", { p: at(0, 0.49, D / 2 - 0.02), r });
  k.geo(new BoxGeometry(len - 0.06, 0.08, D - 0.12), "plastic.dark", { p: at(0, 0.04, D / 2 - 0.04), r });
  const n = Math.round(len / 0.5);
  const dw = (len - 0.04) / n;
  for (let i = 0; i < n; i++) {
    const lx = -len / 2 + 0.02 + dw * (i + 0.5);
    k.geo(rbox(dw - 0.02, 0.66, 0.02, 6e-3), colorMat(TEAL, "satin"), { p: at(lx, 0.47, D - 0.03), r });
    k.geo(rbox(0.1, 0.014, 0.02, 5e-3), "metal.chrome", { p: at(lx, 0.74, D - 0.012), r });
  }
  k.geo(rbox(len + 0.02, 0.035, D + 0.02, 6e-3), "lacquer.black", { p: at(0, 0.9 - 0.0175, D / 2), r });
  k.solid(ry === 0 ? [len, 0.9, D] : [D, 0.9, len], at(0, 0.45, D / 2));
  return 0.9;
}
function hotPlate(k, p, ry) {
  const at = frame(p, ry);
  const r = [0, ry, 0];
  k.geo(rbox(0.2, 0.08, 0.3, 0.012), "paint.white", { p: at(0, 0.04, 0), r });
  k.geo(rbox(0.18, 0.012, 0.18, 4e-3), "lacquer.black", { p: at(0, 0.086, -0.04), r });
  k.geo(new TorusGeometry(0.055, 4e-3, 4, 24).rotateX(PI / 2), "glow.hot", { p: at(0, 0.093, -0.04), r });
  k.geo(new TorusGeometry(0.03, 3e-3, 4, 20).rotateX(PI / 2), "glow.hot", { p: at(0, 0.093, -0.04), r });
  k.geo(new BoxGeometry(0.07, 0.025, 4e-3), "glow.ok", { p: at(-0.04, 0.05, 0.151), r });
  for (const sx of [0.03, 0.07]) k.geo(new CylinderGeometry(0.014, 0.014, 0.02, 12).rotateX(PI / 2), "plastic.dark", { p: at(sx, 0.045, 0.158), r });
  k.geo(new CylinderGeometry(6e-3, 6e-3, 4e-3, 8).rotateX(PI / 2), "glow.bad", { p: at(-0.08, 0.05, 0.152), r });
  return at(0, 0.092, -0.04);
}
const labBench = {
  labBench: {
    desc: "School / research chemistry lab: epoxy lab bench with sink and gooseneck tap, titration burette, Bunsen burner, balance, hot plate and glassware; fume hood with lit chamber, steel shelves of reagent bottles and powder jars, periodic table and safety posters, eyewash station, lab coats by a sliding lab door, student island bench with stools, frosted windows and fluorescent ceiling panels",
    tags: ["lab", "laboratory", "chemistry", "science", "titration", "experiment", "school", "classroom", "beaker", "escape", "research", "indoor"],
    theme: "lab",
    size: [8, 7],
    spots: {
      player: "standing at the main lab bench (1.2 m back), facing the back wall",
      work: "main bench worktop under the burette, left of the sink (0.9 m)",
      customer: "lab partner / teacher at the right end of the main bench, facing the player",
      queue: "students waiting inside the door (feet)",
      ui: "clear wall above the main bench reagent shelf, eye height",
      sink: "sink drain point in the main bench",
      burette: "burette drip tip of the titration stand",
      flask: "titration flask mouth under the burette",
      burner: "Bunsen burner barrel top",
      balance: "balance pan",
      hotplate: "hot plate top",
      hood: "fume hood worktop centre",
      shelf: "reagent shelf points (bottle positions on shelf tops)",
      poster: "centre of the periodic-table poster (wall clue / info board)",
      door: "sliding lab door (feet), exit for escape games",
      rival: "second titration station on the student island bench (worktop point)",
      rivalPlayer: "where a rival / second player stands at the island bench (feet)",
      stools: "stool seat points",
      cabinet: "lab drawer unit top (hide clues in its drawers)"
    },
    build(k) {
      const { w, d } = k;
      const H = 3;
      const back = -d / 2;
      const right = w / 2;
      const left = -w / 2;
      k.shell({
        h: H,
        wall: 14410976,
        floor: "vc.satin",
        floorGeo: tileFloor(w, d, { tile: 0.5, colors: [14080980, 13489100, 14278102, 12897476], grout: 10134428, gap: 4e-3, seed: k.seed }),
        ceiling: 15922418,
        skirting: colorMat(3960696, "satin"),
        wainscot: { look: colorMat(11128777, "satin"), h: 0.9 }
      });
      if (!k.mr) {
        k.bgGeo(tileFloor(2.2, 0.75, { tile: [0.15, 0.075], colors: [16054262, 15397359, 16382970], grout: 12108479, gap: 3e-3, seed: 5, h: 6e-3, stagger: true }), "vc.gloss", { p: [0, 1.25, back + 8e-3], r: [PI / 2, 0, 0] });
        for (let x = -w / 2 + 1; x < w / 2; x += 1) k.bgGeo(new BoxGeometry(0.025, 0.02, d), "metal.brushed", { p: [x, H - 0.01, 0] });
        for (let z = -d / 2 + 1; z < d / 2; z += 1) k.bgGeo(new BoxGeometry(w, 0.02, 0.025), "metal.brushed", { p: [0, H - 0.01, z] });
        const troff = [[-2.5, -2.5], [0.5, -2.5], [-2.5, 0.5], [0.5, 0.5], [2.5, -1], [2.5, 2], [-0.5, 2], [-2.5, 2.5]];
        for (const [x, z] of troff) {
          if (Math.abs(x) > w / 2 - 0.5 || Math.abs(z) > d / 2 - 0.5) continue;
          k.bgGeo(new BoxGeometry(0.58, 0.03, 1.18), "metal.brushed", { p: [x, H - 0.02, z] });
          k.bgGeo(new BoxGeometry(0.5, 0.012, 1.1), colorMat(LIGHT, "glow"), { p: [x, H - 0.038, z] });
        }
        for (const z of [-2, -0.2, 1.6]) {
          if (Math.abs(z) > d / 2 - 0.8) continue;
          windowFrame(k.bg.at({ p: [left + 0.01, 1.3, z], r: [0, PI / 2, 0] }), { w: 1.3, h: 1.25, look: "paint.white", glass: colorMat(11131135, "glow"), sill: colorMat(PANEL, "satin") });
        }
      }
      const benchZ = back + 0.4;
      const bench = k.asset("labBench", { p: [0, 0, benchZ] }, { variant: "school", slots: { fronts: colorMat(TEAL, "satin") } });
      const ty = anchor(bench, "top", [0, 0.9, benchZ])[1];
      k.spot("sink", anchor(bench, "sink", [0.52, 0.7, benchZ - 0.02]));
      k.spot("work", [-0.2, ty, benchZ + 0.12]);
      k.spot("player", [-0.1, 0, benchZ + 1.25], PI);
      if (!k.mr) k.solid([1.82, 0.92, 0.78], [0, 0.46, benchZ]);
      safetyScreen(k, [0.56, ty, benchZ - 0.3], 0.56, 0.26);
      k.geo(new CylinderGeometry(0.02, 0.02, 0.012, 14), "metal.steel", { p: [-0.62, ty + 6e-3, benchZ - 0.3] });
      k.geo(new CylinderGeometry(0.011, 0.011, 0.1, 10), "metal.brass", { p: [-0.62, ty + 0.06, benchZ - 0.3] });
      k.geo(rod([-0.62, ty + 0.09, benchZ - 0.3], [-0.62, ty + 0.09, benchZ - 0.23], 7e-3, 5e-3, 8), "metal.brass");
      k.geo(rbox(0.06, 0.012, 0.016, 5e-3), acc(3), { p: [-0.62, ty + 0.115, benchZ - 0.3] });
      const sh = anchor(bench, "shelf0", [-0.05, ty + 0.43, benchZ - 0.275]);
      shelfBottle(k, [sh[0] - 0.4, sh[1], sh[2] + 0.01], 0, 0.2);
      shelfBottle(k, [sh[0] - 0.29, sh[1], sh[2] - 0.01], 1, 0);
      shelfBottle(k, [sh[0] + 0.03, sh[1], sh[2] + 0.02], 3, 0);
      tubeRack(k, [sh[0] - 0.68, sh[1], sh[2] + 0.04], 0);
      const islandZ = 0.85;
      const islandX = 0.1;
      const rigs = [[-0.2, ty, benchZ + 0.02]];
      if (!k.mr) rigs.push([islandX - 0.3, 0.9, islandZ - 0.08]);
      k.instances("buretteStand", rigs.map((p) => ({ p })), { state: { level: 0.75, color: "clear" } });
      const cartP = [-1.55, 0, -1.55];
      const cartRy = 0.35;
      const cat = frame(cartP, cartRy);
      const flaskPl = rigs.map((p) => ({ p: [p[0], p[1] + 0.028, p[2]] }));
      if (!k.mr) flaskPl.push({ p: cat(0.22, 0.87, 0.05) }, { p: cat(0.32, 0.87, -0.13) });
      k.instances("erlenmeyerFlask", flaskPl, { variant: "medium", state: { color: "pink", fill: 0.4 } });
      const tip = probe("buretteStand", "tip", {}, [0, 0.15, 0]);
      k.spot("burette", [rigs[0][0] + tip[0], ty + tip[1], rigs[0][2] + tip[2]]);
      k.spot("flask", [rigs[0][0] + tip[0], ty + 0.028, rigs[0][2] + tip[2]]);
      const BS = 1.3;
      const btop = probe("bunsenBurner", "top", {}, [0, 0.158, 0]);
      const burners = rigs.map((p) => [p[0] - 0.5, p[1], p[2] + 0.1]);
      k.instances("bunsenBurner", burners.map((p) => ({ p, ry: 0.3, s: BS })), { state: { flame: "off" } });
      for (const p of burners) flame(k, [p[0], p[1] + btop[1] * BS, p[2]], 1.25);
      k.spot("burner", [burners[0][0], ty + btop[1] * BS, burners[0][2]]);
      const bal = k.asset("labBalance", { p: [0.2, ty, benchZ + 0.12], ry: -0.15 }, { variant: "precision", state: { power: true } });
      k.spot("balance", anchor(bal, "pan", [0.2, ty + 0.08, benchZ + 0.1]));
      labelPlate(k.b.at({ p: [0.2, ty + 5e-4, benchZ + 0.33], r: [-PI / 2, 0, 0] }), { w: 0.16, h: 0.05, text: "BALANCE", bg: "#ffffff", fg: "#1e1f24", plate: false, name: "balanceTag" });
      tubeRack(k, [-0.5, ty, benchZ - 0.17], 0);
      shelfBottle(k, [0, ty, benchZ - 0.24], 1, 0);
      k.asset("safetyGoggles", { p: [0.72, ty, benchZ + 0.26], ry: -0.4 });
      shelfBottle(k, [0.08, ty, benchZ - 0.2], 0, 0.3);
      flaskGeo(k, [-0.42, ty, benchZ + 0.24], 0.04, 0);
      const hpt = hotPlate(k, [0.78, ty, benchZ - 0.08], -0.1);
      k.spot("hotplate", hpt);
      flaskGeo(k, hpt, 0.04, 1);
      if (k.mr) {
        k.spot("hood", [-0.84, ty, benchZ - 0.12]);
        k.spotList("shelf", [[sh[0] - 0.4, sh[1], sh[2]], [sh[0] - 0.29, sh[1], sh[2]], [sh[0] + 0.03, sh[1], sh[2]]]);
        k.spot("poster", [0.56, ty + 0.2, benchZ - 0.29]);
        k.spot("ui", [0, 1.75, benchZ - 0.1]);
        k.spot("door", [1.6, 0, benchZ + 1.2]);
        k.spot("rival", [0.4, ty, benchZ + 0.3]);
        k.spot("rivalPlayer", [0.8, 0, benchZ + 1.1], PI);
        const stoolP = [1.12, 0, benchZ + 0.5];
        k.spotList("stools", [[stoolP[0], 0.75, stoolP[2]]]);
        k.spot("cabinet", anchor(bench, "drawer0", [-0.6, 0.75, benchZ + 0.38]));
        k.spot("customer", [1.45, 0, benchZ + 0.75], -PI / 2);
        k.spotList("queue", [[1.8, 0, benchZ + 1.2], [2.2, 0, benchZ + 1.5]]);
        k.asset("stool", { p: stoolP, ry: 0.4 }, { variant: "bar" });
        contactShadow(k, [0, 0, benchZ + 0.02], 1.05, 0.5);
        contactShadow(k, stoolP, 0.26, 0.26);
        k.hemi(15923455, 6976880, 0.9);
        k.sun(16773596, 1.6, [0.3, 1, 0.6], { span: 2.5, target: [0, 0.9, benchZ] });
        return;
      }
      k.spot("ui", [0, 2.1, back + 0.3]);
      const hood = fumeHood(k, -2.55, back, 1.5, H);
      k.spot("hood", hood.work);
      flaskGeo(k, [-2.8, 0.9, back + 0.38], 0.06, 5);
      flaskGeo(k, [-2.5, 0.9, back + 0.5], 0.035, 4);
      shelfBottle(k, [-2.2, 0.9, back + 0.3], 0, 0);
      shelfBottle(k, [-2.08, 0.9, back + 0.36], 2, 0);
      k.lamp(hood.light, 15267071, 2.2, 3, 1.6);
      const shelfPts = [];
      const shelfX = 2.35;
      const sz = back + 0.24;
      const ys = steelShelves(k, shelfX, sz, 1.5, 0.42, 1.95, 5);
      for (const [li, y] of ys.entries()) {
        let x = shelfX - 0.66;
        while (x < shelfX + 0.66) {
          const r = k.rnd();
          const zz = sz + k.range(-0.06, 0.08);
          if (li === 0) {
            k.geo(rbox(0.36, 0.24, 0.3, 0.01), "cardboard", { p: [x + 0.18, y + 0.12, sz], r: [0, k.range(-0.08, 0.08), 0] });
            k.geo(new BoxGeometry(0.2, 0.08, 4e-3), "paper.white", { p: [x + 0.18, y + 0.14, sz + 0.152] });
            x += 0.42;
            continue;
          }
          if (r < 0.3 * (1.6 - Math.min(1.6, k.density))) {
            x += 0.09;
            continue;
          }
          const kind = li >= 3 ? r < 0.55 ? 0 : r < 0.8 ? 1 : 3 : r < 0.35 ? 2 : r < 0.7 ? 1 : 3;
          shelfBottle(k, [x, y, zz], kind, k.range(-0.6, 0.6));
          if (shelfPts.length < 12 && k.chance(0.3)) shelfPts.push([x, y, zz]);
          x += kind === 3 ? 0.1 : k.range(0.075, 0.095);
        }
      }
      k.spotList("shelf", shelfPts);
      k.solid([1.5, 1.95, 0.42], [shelfX, 0.975, sz]);
      poster(k, [-1.3, 1.35, back], 0, "hazard", 0.42, 0.6);
      poster(k, [1.25, 1.5, back], 0, "goggles", 0.4, 0.55);
      clockFace(k, [-1.25, 2.45, back], 0);
      poster(k, [right, 1, -1.7], -PI / 2, "periodic", 1.7, 1.15);
      k.spot("poster", [right - 0.02, 1.575, -1.7]);
      const cabTop = drawerUnit(k, [right - 0.32, 0, -1.7], -PI / 2);
      k.spot("cabinet", cabTop);
      k.solid([0.64, 0.9, 0.94], [right - 0.32, 0.45, -1.7]);
      k.asset("labMicroscope", { p: [right - 0.32, cabTop[1], -1.95], ry: -PI / 2 + 0.3 });
      const doorZ = Math.min(d / 2 - 0.9, 2.2);
      k.asset("door", { p: [right, 0, doorZ], ry: -PI / 2 }, { variant: "labSliding" });
      k.spot("door", [right - 0.2, 0, doorZ]);
      k.spotList("queue", k.line([right - 0.9, 0, doorZ - 0.1], [-0.55, 0, 0.35], 3));
      const hookZ = doorZ - 1.75;
      k.geo(rbox(0.03, 0.12, 0.9, 0.01), "wood.mid", { p: [right - 0.015, 1.86, hookZ + 0.2] });
      for (const dz of [0, 0.3, 0.55]) k.geo(rod([right - 0.03, 1.84, hookZ + dz], [right - 0.1, 1.88, hookZ + dz], 8e-3, 8e-3, 6), "metal.chrome");
      k.asset("labCoat", { p: [right - 0.12, 0.72, hookZ], ry: -PI / 2 });
      extinguisher(k, [right, 0, doorZ - 1.05], -PI / 2);
      poster(k, [2.35, 2.04, back], 0, "flame", 0.34, 0.46);
      safetyShower(k, [left + 0.02, 0, -1.15], PI / 2, H);
      poster(k, [left, 1.45, 0.7], PI / 2, "flame", 0.34, 0.46);
      const ctrZ0 = -0.7;
      const ctrZ1 = Math.min(d / 2 - 1, 2.3);
      const ctrTop = sideCounter(k, [left, 0, (ctrZ0 + ctrZ1) / 2], PI / 2, ctrZ1 - ctrZ0);
      k.instances("labMicroscope", [
        { p: [left + 0.32, ctrTop, ctrZ0 + 0.35], ry: PI / 2 + 0.2 },
        { p: [left + 0.32, ctrTop, ctrZ0 + 1.25], ry: PI / 2 - 0.1 }
      ]);
      tubeRack(k, [left + 0.3, ctrTop, ctrZ0 + 0.8], PI / 2);
      flaskGeo(k, [left + 0.42, ctrTop, ctrZ0 + 1.7], 0.05, 2);
      shelfBottle(k, [left + 0.2, ctrTop, ctrZ0 + 1.9], 2, 0);
      shelfBottle(k, [left + 0.22, ctrTop, ctrZ0 + 2.05], 0, 0.4);
      shelfBottle(k, [left + 0.3, ctrTop, ctrZ0 + 2.25], 3, 0);
      for (const [i, z] of [d / 2 - 0.6, d / 2 - 0.3].entries()) gasCylinder(k, [left + 0.2, 0, z], i ? 4029007 : 10134701, i ? 15922422 : 3108784);
      k.geo(rbox(0.04, 0.03, 0.6, 6e-3), "metal.dark", { p: [left + 0.04, 1, d / 2 - 0.45] });
      k.geo(new TorusGeometry(0.12, 8e-3, 5, 16, PI).rotateX(-PI / 2), "metal.dark", { p: [left + 0.2, 1, d / 2 - 0.6] });
      k.geo(new TorusGeometry(0.12, 8e-3, 5, 16, PI).rotateX(-PI / 2), "metal.dark", { p: [left + 0.2, 1, d / 2 - 0.3] });
      for (const [i, look] of [acc(3), acc(0), "metal.steel"].entries()) {
        const y = 2.62 + i * 0.09;
        k.geo(new CylinderGeometry(0.022, 0.022, w, 8).rotateZ(PI / 2), look, { p: [0, y, back + 0.06] });
        for (let x = -w / 2 + 0.6; x < w / 2; x += 1.2) k.geo(rbox(0.03, 0.06, 0.05, 5e-3), "metal.dark", { p: [x, y, back + 0.03] });
      }
      const tz = back + 1.05;
      k.geo(new BoxGeometry(1.7, 3e-3, 0.06), acc(3), { p: [-2.55, 15e-4, tz] });
      for (const sx of [-1, 1]) k.geo(new BoxGeometry(0.06, 3e-3, 0.25), acc(3), { p: [-2.55 + sx * 0.82, 15e-4, tz - 0.12] });
      const trTop = trolley(k, cartP, cartRy);
      k.instances("labBeaker", [{ p: cat(-0.25, trTop, -0.1) }, { p: cat(-0.1, trTop, 0.1) }, { p: cat(0.05, trTop, -0.12) }], { variant: "large", state: { color: "clear", fill: 0.5 } });
      tubeRack(k, cat(-0.15, 0.26, 0.05), cartRy);
      k.geo(rbox(0.36, 0.2, 0.3, 0.01), "cardboard", { p: cat(0.18, 0.36, 0), r: [0, cartRy + 0.1, 0] });
      k.geo(new BoxGeometry(0.2, 0.07, 4e-3), "paper.white", { p: cat(0.18, 0.38, 0.152), r: [0, cartRy + 0.1, 0] });
      k.solid([0.9, 0.9, 0.6], [cartP[0], 0.45, cartP[2]]);
      k.asset("bin", { p: [-1.35, 0, back + 0.3] }, { variant: "trash" });
      k.geo(rbox(0.3, 0.42, 0.3, 0.01), "cardboard", { p: [-1.35, 0.21, back + 0.75], r: [0, 0.15, 0] });
      labelPlate(k.b.at({ p: [-1.35 + 0, 0.3, back + 0.75 + 0.152], r: [0, 0.15, 0] }), { w: 0.24, h: 0.08, text: "BROKEN\nGLASS", bg: "#d23b2e", fg: "#ffffff", plate: false, name: "glassBin" });
      const iTop = islandBench(k, islandX, islandZ, 2, 0.9, 14852922);
      k.solid([2, 0.92, 0.9], [islandX, 0.46, islandZ]);
      k.spot("rival", [rigs[1][0], iTop, rigs[1][2] + 0.04]);
      k.spot("rivalPlayer", [rigs[1][0], 0, islandZ + 1.15], PI);
      tubeRack(k, [islandX + 0.45, iTop, islandZ - 0.2], 0.1);
      flaskGeo(k, [islandX + 0.2, iTop, islandZ - 0.25], 0.035, 3);
      const stoolPts = [];
      const stoolPl = [];
      for (const [i, x] of [-0.6, 0.15, 0.85].entries()) {
        stoolPl.push({ p: [islandX + x, 0, islandZ + 0.75], ry: i * 0.7 });
        stoolPts.push([islandX + x, 0.75, islandZ + 0.75]);
      }
      if (k.density > 0.5) {
        stoolPl.push({ p: [islandX - 0.5, 0, islandZ - 0.75], ry: 1.1 });
        stoolPts.push([islandX - 0.5, 0.75, islandZ - 0.75]);
      }
      k.instances("stool", stoolPl, { variant: "bar" });
      k.spotList("stools", stoolPts);
      const cust = [1.35, 0, benchZ + 0.75];
      const custYaw = k.yawTo(cust, [-0.1, 0, benchZ + 1.25]);
      k.spot("customer", cust, custYaw);
      standMark(k, cust, custYaw, 0.62);
      k.env({ sky: 15660799, horizon: 15134442, ground: 8160640, background: 1975849, fog: null, ibl: 0.42 });
      k.hemi(16054783, 7109236, 0.55);
      k.sun(16773856, 1.05, [-0.7, 1, 0.35], { span: 5 });
      k.lamp([-0.1, 2.5, benchZ + 0.75], 16768174, 5, 5, 1.6);
      k.lamp([0.3, 2.6, 1.2], 15397887, 2.2, 6, 1.5);
    }
  }
};
export {
  labBench
};
