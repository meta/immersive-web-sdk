/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Box3, BoxGeometry, CapsuleGeometry, Color, CylinderGeometry, SphereGeometry, TorusGeometry } from "@iwsdk/core";
import { anchorPosition } from "../asset.js";
import { box, lathe, merge, paint, rbox } from "../core.js";
import { colorMat } from "../look.js";
import { labelPlate } from "../parts/controls.js";
const PI = Math.PI;
const MINT = colorMat(9289638, "satin");
const GREEN = colorMat(3099198, "satin");
const CREAM = colorMat(16116434, "satin");
const CHERRY = colorMat(12073018, "satin");
const DARK = 2234902;
const WICKER = colorMat(12159566, "matte");
const DAYLIGHT = colorMat(14676223, "glow");
const STREET = colorMat(15324854, "glow");
const STREET_WIN = colorMat(10466242, "glow");
const CRUST = colorMat(13208126, "satin");
function at(p, ry, dx, dy, dz) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  return [p[0] + dx * c + dz * s, p[1] + dy, p[2] - dx * s + dz * c];
}
function put(k, g, look, p, ry = 0, tilt = 0) {
  if (tilt) g.rotateX(tilt);
  if (ry) g.rotateY(ry);
  g.translate(p[0], p[1], p[2]);
  k.geo(g, look);
}
function checkerFloor(w, d, tile, a, b, grout) {
  const geos = [];
  const ca = new Color(a);
  const cb = new Color(b);
  const nx = Math.ceil(w / tile);
  const nz = Math.ceil(d / tile);
  for (let ix = 0; ix < nx; ix++) {
    for (let iz = 0; iz < nz; iz++) {
      const x0 = -w / 2 + ix * tile;
      const z0 = -d / 2 + iz * tile;
      const x1 = Math.min(x0 + tile, w / 2);
      const z1 = Math.min(z0 + tile, d / 2);
      const g = box(x1 - x0 - 6e-3, 0.012, z1 - z0 - 6e-3);
      g.translate((x0 + x1) / 2, -6e-3, (z0 + z1) / 2);
      const c = ((ix + iz) % 2 ? cb : ca).clone().multiplyScalar(0.95 + (ix * 7 + iz * 13) % 5 / 5 * 0.08);
      geos.push(paint(g, () => c));
    }
  }
  const gr = box(w, 0.02, d);
  gr.translate(0, -0.022, 0);
  const gc = new Color(grout);
  geos.push(paint(gr, () => gc));
  return merge(geos, true);
}
function subwayTiles(w, h) {
  const geos = [];
  const tw = 0.3;
  const th = 0.15;
  const rows = Math.ceil(h / th);
  for (let r = 0; r < rows; r++) {
    const off = r % 2 * tw * 0.5;
    for (let x0 = -w / 2 - off; x0 < w / 2; x0 += tw) {
      const a = Math.max(x0, -w / 2);
      const b = Math.min(x0 + tw, w / 2);
      if (b - a < 0.02) continue;
      const g = box(b - a - 8e-3, 0.01, th - 8e-3);
      g.translate((a + b) / 2, 0, -h / 2 + r * th + th / 2);
      const c = new Color(16052714).multiplyScalar(0.95 + Math.abs(r * 7 + Math.round(x0 * 10)) % 5 * 0.012);
      geos.push(paint(g, () => c));
    }
  }
  const gr = box(w, 4e-3, h);
  gr.translate(0, -5e-3, 0);
  const gc = new Color(12433066);
  geos.push(paint(gr, () => gc));
  return merge(geos, true);
}
function baguette(k, p, ry, len = 0.6) {
  const g = new CapsuleGeometry(0.03, len - 0.06, 2, 7);
  g.rotateZ(PI / 2);
  g.scale(1, 0.8, 1);
  put(k, g, "food.bread", p, ry);
}
function boule(k, p, r, stretch = 1, ry = 0) {
  const g = new SphereGeometry(r, 9, 4, 0, PI * 2, 0, PI / 2);
  g.scale(stretch, 0.75, 1);
  put(k, g, "food.bread", p, ry);
}
function basket(k, p, w, h, d, ry = 0) {
  put(k, rbox(w, h, d, 0.015), WICKER, [p[0], p[1] + h / 2, p[2]], ry);
  put(k, new BoxGeometry(w - 0.03, 5e-3, d - 0.03), "fabric.light", [p[0], p[1] + h + 2e-3, p[2]], ry);
}
function breadRack(k, p, ry, w, title, loaves, seed, h = 2.15) {
  const dep = 0.42;
  const tilt = 0.2;
  const pts = [];
  put(k, new BoxGeometry(w, h, 0.02), "wood.mid", at(p, ry, 0, h / 2, 0.04), ry);
  for (const sx of [-1, 1]) put(k, rbox(0.04, h, dep, 6e-3), "wood.dark", at(p, ry, sx * (w / 2 - 0.02), h / 2, dep / 2 + 0.03), ry);
  put(k, rbox(w + 0.06, 0.06, dep + 0.04, 8e-3), "wood.dark", at(p, ry, 0, h + 0.03, dep / 2 + 0.03), ry);
  put(k, new BoxGeometry(w - 0.08, 0.1, 0.02), "wood.dark", at(p, ry, 0, 0.05, dep + 0.01), ry);
  const ys = h > 2 ? [0.62, 1, 1.38, 1.76] : [0.66, 1, 1.34];
  ys.forEach((y, i) => {
    put(k, new BoxGeometry(w - 0.08, 0.02, dep - 0.02), "wood.light", at(p, ry, 0, y, dep / 2 + 0.03), ry, tilt);
    const lipY = y - dep / 2 * Math.sin(tilt) + 0.02;
    put(k, new BoxGeometry(w - 0.08, 0.05, 0.015), "wood.dark", at(p, ry, 0, lipY, dep + 0.01), ry);
    const sy = y + 0.012;
    pts.push(at(p, ry, 0, sy, dep / 2 + 0.03));
    const n = Math.max(2, Math.round((w - 0.12) / 0.23));
    const kind = (i + seed) % 3;
    for (let j = 0; j < n; j++) {
      const dx = -w / 2 + 0.1 + (j + 0.5) * ((w - 0.2) / n);
      if (kind === 0) {
        loaves.push({ p: at(p, ry, dx, sy - 0.01, dep * 0.62), ry: ry + (j % 2 ? 0.08 : -0.06), rx: tilt });
        boule(k, at(p, ry, dx, sy + 0.03, dep * 0.28), 0.06, 1.5, ry);
      } else if (kind === 1) {
        boule(k, at(p, ry, dx - 0.04, sy - 0.02, dep * 0.68), 0.075, 1, ry);
        boule(k, at(p, ry, dx + 0.05, sy + 0.02, dep * 0.35), 0.065, 1.4, ry + 0.3);
      } else {
        baguette(k, at(p, ry, dx, sy + 0, dep * 0.7), ry + 0.04, 0.26);
        baguette(k, at(p, ry, dx + 0.01, sy + 0.04, dep * 0.45), ry - 0.05, 0.24);
      }
    }
  });
  const nb = Math.max(1, Math.floor(w / 0.42));
  for (let j = 0; j < nb; j++) {
    const dx = -w / 2 + (j + 0.5) * (w / nb);
    basket(k, at(p, ry, dx, 0.1, dep / 2 + 0.05), 0.32, 0.18, 0.28, ry);
    for (let m = 0; m < 5; m++) {
      const ox = (m % 3 - 1) * 0.07;
      const oz = (Math.floor(m / 3) - 0.5) * 0.08;
      const g = new CapsuleGeometry(0.026, 0.42, 2, 6);
      g.rotateZ(((m * 37 + j * 11) % 7 - 3) * 0.04);
      put(k, g, "food.bread", at(p, ry, dx + ox, 0.12 + 0.26, dep / 2 + 0.05 + oz), ry);
    }
  }
  if (!title) return pts;
  const sb = k.b.at({ p: at(p, ry, 0, h + 0.22, 0.08), r: [0, ry, 0] });
  labelPlate(sb, { w: Math.min(0.9, w - 0.1), h: 0.22, text: title, bg: "#2f4a3e", fg: "#f5e6c4", plate: "wood.dark" });
  return pts;
}
function pendant(k, x, z, ceiling, drop) {
  const y = ceiling - drop;
  k.geo(new CylinderGeometry(5e-3, 5e-3, drop, 5), DARK, { p: [x, ceiling - drop / 2, z] });
  k.geo(lathe([[0.02, 0.17], [0.04, 0.165], [0.15, 0.04], [0.18, 0], [0.17, 0], [0.14, 0.035], [0.03, 0.16], [0, 0.165]], 16), GREEN, { p: [x, y - 0.17, z] });
  k.geo(new SphereGeometry(0.06, 10, 8), "glow.warm", { p: [x, y - 0.175, z] });
  k.geo(new CylinderGeometry(0.15, 0.15, 4e-3, 16), "glow.warm", { p: [x, y - 0.168, z] });
}
function cakeStand(k, p, h, r, look = "ceramic.white") {
  k.geo(lathe([[r * 0.45, 0], [r * 0.4, 0.012], [r * 0.12, 0.03], [r * 0.1, h - 0.02], [r * 0.2, h - 0.012], [r, h - 0.01], [r, h], [0, h]], 18), look, { p });
  return p[1] + h;
}
function turntable(k, p) {
  k.geo(lathe([[0.1, 0], [0.1, 0.015], [0.04, 0.03], [0.03, 0.08], [0, 0.08]], 16), "metal.iron", { p });
  k.geo(new CylinderGeometry(0.15, 0.15, 0.012, 24), "ceramic.white", { p: [p[0], p[1] + 0.086, p[2]] });
  return p[1] + 0.092;
}
function cloche(k, p) {
  k.geo(new CylinderGeometry(0.13, 0.13, 0.015, 16), "wood.mid", { p: [p[0], p[1] + 75e-4, p[2]] });
  for (let i = 0; i < 5; i++) {
    const a = i * 1.26;
    k.geo(new CylinderGeometry(0.03, 0.03, 0.014, 10), i % 2 ? "food.strawberry" : "food.mint", { p: [p[0] + Math.cos(a) * 0.06, p[1] + 0.024, p[2] + Math.sin(a) * 0.06] });
  }
  k.geo(new SphereGeometry(0.115, 14, 6, 0, PI * 2, 0, PI / 2), "glass.clear", { p: [p[0], p[1] + 0.015, p[2]], s: [1, 1.2, 1] });
  k.geo(new SphereGeometry(0.016, 8, 5), "metal.brass", { p: [p[0], p[1] + 0.155, p[2]] });
}
function menuBoard(k, p, ry, w, h, title) {
  const r = [0, ry, 0];
  k.geo(rbox(w + 0.08, h + 0.08, 0.04, 0.01), "wood.dark", { p: at(p, ry, 0, 0, 0.02), r });
  k.geo(new BoxGeometry(w, h, 0.01), DARK, { p: at(p, ry, 0, 0, 0.045), r });
  const top = h / 2 - 0.26;
  const cw = (w - 0.16) / 2;
  for (let ci = 0; ci < 2; ci++) {
    const x0 = -w / 2 + 0.08 + ci * cw;
    k.geo(new BoxGeometry(cw * 0.5, 0.025, 4e-3), "food.lemon", { p: at(p, ry, x0 + cw * 0.27, top, 0.052), r });
    for (let i = 0; i < 5; i++) {
      const y = top - 0.09 - i * ((h - 0.42) / 5);
      const lw = cw * (0.4 + (i * 37 + ci * 11) % 7 * 0.04);
      k.geo(new BoxGeometry(lw, 0.014, 4e-3), "ceramic.white", { p: at(p, ry, x0 + lw / 2, y, 0.052), r });
      k.geo(new BoxGeometry(cw * 0.12, 0.014, 4e-3), "food.strawberry", { p: at(p, ry, x0 + cw * 0.84, y, 0.052), r });
    }
  }
  const lb = k.b.at({ p: at(p, ry, 0, h / 2 - 0.1, 0.052), r });
  labelPlate(lb, { w: w * 0.7, h: 0.14, text: title, bg: "#221a16", fg: "#f4efe2", plate: false });
}
function counterRun(k, x0, x1, cz, h = 0.95, dep = 0.64, solid = true) {
  const len = x1 - x0;
  const cx = (x0 + x1) / 2;
  const zb = cz + dep / 2;
  k.geo(new BoxGeometry(len, h - 0.04, 0.04), MINT, { p: [cx, (h - 0.04) / 2, cz - dep / 2 + 0.02] });
  k.geo(rbox(len + 0.02, 0.04, dep + 0.02, 0.01), "wood.light", { p: [cx, h - 0.02, cz] });
  k.geo(new BoxGeometry(len - 0.02, 0.1, 0.02), DARK, { p: [cx, 0.05, cz - dep / 2 - 5e-3] });
  k.geo(new BoxGeometry(len - 0.02, 0.1, 0.03), MINT, { p: [cx, 0.05, zb - 0.04] });
  k.geo(new BoxGeometry(len, 0.02, dep - 0.06), "wood.mid", { p: [cx, 0.11, cz] });
  k.geo(new BoxGeometry(len, 0.02, dep - 0.06), "wood.light", { p: [cx, 0.5, cz + 0.01] });
  k.geo(new BoxGeometry(len, 0.012, 0.03), DARK, { p: [cx, 0.06, zb - 0.02] });
  const n = Math.max(1, Math.round(len / 0.6));
  const bw = len / n;
  for (let i = 0; i <= n; i++) k.geo(new BoxGeometry(0.035, h - 0.04, dep - 0.03), MINT, { p: [x0 + i * bw + (i === 0 ? 0.0175 : i === n ? -0.0175 : 0), (h - 0.04) / 2, cz + 0.015] });
  const bays = [];
  for (let i = 0; i < n; i++) {
    const px = x0 + (i + 0.5) * bw;
    bays.push({ x: px, w: bw - 0.04 });
    k.geo(rbox(bw - 0.1, h - 0.36, 0.015, 4e-3), CREAM, { p: [px, 0.16 + (h - 0.36) / 2, cz - dep / 2 - 5e-3] });
  }
  if (solid) k.solid([len, h, dep], [cx, h / 2, cz]);
  return bays;
}
function flourSack(k, p, ry, s = 1) {
  put(k, rbox(0.26 * s, 0.3 * s, 0.17 * s, 0.06 * s), "paper.kraft", [p[0], p[1] + 0.15 * s, p[2]], ry);
  put(k, rbox(0.22 * s, 0.05 * s, 0.1 * s, 0.02 * s), "paper.kraft", [p[0], p[1] + 0.31 * s, p[2]], ry);
  put(k, new BoxGeometry(0.262 * s, 0.03 * s, 0.172 * s), 5996456, [p[0], p[1] + 0.12 * s, p[2]], ry);
}
function stockBays(k, bays, cz, crates, seed = 0) {
  bays.forEach((b, i) => {
    const z = cz + 0.06;
    const lo = (i + seed) % 3;
    const hi = (i * 2 + seed + 1) % 4;
    if (lo === 0) {
      flourSack(k, [b.x - b.w * 0.22, 0.12, z], 0.15);
      flourSack(k, [b.x + b.w * 0.2, 0.12, z + 0.02], -0.25, 0.92);
    } else if (lo === 1) {
      crates.push({ p: [b.x - 0.04, 0.12, z], ry: 0.05 });
      boule(k, [b.x - 0.04, 0.12 + 0.3, z - 0.05], 0.06, 1.4, 0.3);
    } else {
      for (let m = 0; m < 3; m++) k.geo(lathe([[0.07, 0], [0.14, 0.07], [0.15, 0.1], [0.14, 0.1], [0.13, 0.072], [0.065, 6e-3], [0, 6e-3]], 16), "metal.steel", { p: [b.x - b.w * 0.2, 0.12 + m * 0.035, z] });
      k.geo(rbox(0.2, 0.22, 0.2, 0.01), "paper.white", { p: [b.x + b.w * 0.23, 0.23, z + 0.02], r: [0, 0.2, 0] });
      k.geo(new BoxGeometry(0.202, 0.05, 0.202), 13649992, { p: [b.x + b.w * 0.23, 0.28, z + 0.02], r: [0, 0.2, 0] });
    }
    if (hi === 0) {
      for (let t = 0; t < 3; t++) k.geo(new BoxGeometry(0.42, 0.014, 0.32), "metal.brushed", { p: [b.x, 0.518 + t * 0.06, z], r: [0, t * 3 % 4 * 0.02, 0] });
      for (let a = 0; a < 3; a++) for (let c = 0; c < 2; c++) lowPastry(k, [b.x - 0.13 + a * 0.13, 0.645, z - 0.07 + c * 0.14], a + c, (i + c) % 2 ? 1 : 0);
    } else if (hi === 1) {
      k.geo(rbox(0.3, 0.13, 0.28, 4e-3), 15911375, { p: [b.x - 0.05, 0.575, z], r: [0, 0.08, 0] });
      k.geo(rbox(0.26, 0.11, 0.26, 4e-3), "paper.white", { p: [b.x - 0.04, 0.695, z], r: [0, -0.12, 0] });
      k.geo(new BoxGeometry(0.31, 0.015, 0.03), CHERRY, { p: [b.x - 0.05, 0.641, z], r: [0, 0.08, 0] });
    } else if (hi === 2) {
      for (let j = 0; j < 3; j++) jar(k, [b.x - 0.16 + j * 0.16, 0.51, z + j % 2 * 0.05], 0.15 + j % 2 * 0.05, j === 1 ? "food.chocolate" : "ceramic.white");
    } else {
      for (let f = 0; f < 8; f++) k.geo(new BoxGeometry(0.22, 8e-3, 0.3), f % 2 ? "paper.kraft" : "paper.white", { p: [b.x - 0.1, 0.515 + f * 9e-3, z], r: [0, f * 5 % 3 * 0.05, 0] });
      flourSack(k, [b.x + 0.15, 0.51, z], 0.4, 0.75);
    }
  });
}
function lowPastry(k, p, ry, kind) {
  const [x, y, z] = p;
  if (kind === 0) {
    put(k, new SphereGeometry(0.034, 8, 5).scale(1.25, 0.72, 1), CRUST, [x, y + 0.022, z], ry);
    for (const sx of [-1, 1]) put(k, new SphereGeometry(0.024, 7, 4).scale(1.3, 0.7, 0.9), CRUST, at([x, y, z], ry, sx * 0.045, 0.016, 0.012), ry - sx * 0.6);
  } else if (kind === 1) {
    put(k, new CylinderGeometry(0.042, 0.044, 0.032, 12), "food.bread", [x, y + 0.016, z], ry);
    put(k, new TorusGeometry(0.024, 8e-3, 4, 12).rotateX(PI / 2), "food.vanilla", [x, y + 0.033, z], ry);
  } else if (kind === 2) {
    put(k, new TorusGeometry(0.032, 0.017, 6, 12).rotateX(PI / 2), "food.bread", [x, y + 0.017, z], ry);
    put(k, new TorusGeometry(0.031, 0.013, 5, 12, PI * 2).rotateX(PI / 2), Math.round(x * 50 + z * 30) & 1 ? "food.strawberry" : "food.chocolate", [x, y + 0.026, z], ry);
  } else {
    put(k, new CylinderGeometry(0.032, 0.026, 0.04, 10, 1, true), "paper.white", [x, y + 0.02, z], ry);
    put(k, new SphereGeometry(0.038, 10, 5, 0, PI * 2, 0, PI / 2).scale(1, 0.8, 1), Math.round(x * 40) & 1 ? "food.chocolate" : CRUST, [x, y + 0.04, z], ry);
  }
}
function slatCrate(k, pl) {
  const { p } = pl;
  const ry = pl.ry ?? 0;
  const w = 0.42;
  const d = 0.32;
  const h = 0.26;
  put(k, new BoxGeometry(w - 0.02, 0.012, d - 0.02), "wood.mid", [p[0], p[1] + 6e-3, p[2]], ry);
  for (const sx of [-1, 1]) put(k, new BoxGeometry(0.018, h, d), "wood.dark", at(p, ry, sx * (w / 2 - 9e-3), h / 2, 0), ry);
  for (let r = 0; r < 3; r++) for (const sz of [-1, 1]) put(k, new BoxGeometry(w - 0.036, 0.055, 0.012), "wood.raw", at(p, ry, 0, 0.04 + r * 0.085, sz * (d / 2 - 6e-3)), ry);
}
function snapTo(obj, y) {
  if (!obj) return;
  obj.updateMatrixWorld(true);
  const bb = new Box3().setFromObject(obj, true);
  if (Number.isFinite(bb.min.y)) obj.position.y += y - bb.min.y;
}
function speedRack(k, p, ry, rolls) {
  const w = 0.5;
  const d = 0.66;
  const h = 1.7;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) put(k, new BoxGeometry(0.025, h, 0.025), "metal.brushed", at(p, ry, sx * w / 2, h / 2 + 0.06, sz * d / 2), ry);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) put(k, new CylinderGeometry(0.03, 0.03, 0.05, 8), DARK, at(p, ry, sx * w / 2, 0.025, sz * d / 2), ry);
  for (let i = 0; i < 7; i++) {
    const y = 0.3 + i * 0.2;
    put(k, new BoxGeometry(w - 0.02, 0.012, d - 0.02), "metal.steel", at(p, ry, 0, y, 0), ry);
    if (i < 6) {
      for (let a = 0; a < 3; a++) {
        for (let b = 0; b < 4; b++) {
          const rp = at(p, ry, -0.14 + a * 0.14, y + 6e-3, -0.24 + b * 0.16);
          if (i % 2) boule(k, rp, 0.05, 1, ry);
          else rolls.push(rp);
        }
      }
    }
  }
}
function saucer(k, p) {
  k.geo(new CylinderGeometry(0.075, 0.06, 0.01, 16), "ceramic.white", { p: [p[0], p[1] + 5e-3, p[2]] });
  k.geo(lathe([[0.03, 0], [0.045, 0.06], [0.041, 0.06], [0.027, 8e-3], [0, 8e-3]], 12), "ceramic.white", { p: [p[0], p[1] + 0.01, p[2]] });
  k.geo(new CylinderGeometry(0.04, 0.04, 3e-3, 12), "liquid.coffee", { p: [p[0], p[1] + 0.06, p[2]] });
}
function jar(k, p, h, fill) {
  k.geo(new CylinderGeometry(0.052, 0.052, h * 0.75, 12), fill, { p: [p[0], p[1] + h * 0.375, p[2]] });
  k.geo(new CylinderGeometry(0.058, 0.058, h, 12, 1, true), "glass.clear", { p: [p[0], p[1] + h / 2, p[2]] });
  k.geo(new CylinderGeometry(0.062, 0.062, 0.025, 12), "wood.mid", { p: [p[0], p[1] + h + 0.012, p[2]] });
}
function wallClockX(k, p) {
  k.geo(new CylinderGeometry(0.17, 0.17, 0.04, 20), "wood.dark", { p, r: [0, 0, PI / 2] });
  k.geo(new CylinderGeometry(0.15, 0.15, 0.01, 20), "ceramic.white", { p: [p[0] - 0.022, p[1], p[2]], r: [0, 0, PI / 2] });
  k.geo(new BoxGeometry(5e-3, 0.1, 0.012), DARK, { p: [p[0] - 0.03, p[1] + 0.04, p[2] - 0.02], r: [0.5, 0, 0] });
  k.geo(new BoxGeometry(5e-3, 0.07, 0.01), DARK, { p: [p[0] - 0.03, p[1] + 0.01, p[2] + 0.03], r: [-1.9, 0, 0] });
}
function wheatPrint(k, p) {
  k.geo(new BoxGeometry(0.03, 0.62, 0.48), "wood.dark", { p: [p[0] - 0.015, p[1], p[2]] });
  k.geo(new BoxGeometry(6e-3, 0.54, 0.4), CREAM, { p: [p[0] - 0.033, p[1], p[2]] });
  for (let i = 0; i < 7; i++) {
    const a = (i - 3) * 0.12;
    k.geo(new BoxGeometry(4e-3, 0.32, 8e-3), "food.bread", { p: [p[0] - 0.038, p[1] - 0.04, p[2] + Math.sin(a) * 0.12], r: [a, 0, 0] });
    k.geo(new SphereGeometry(0.018, 6, 4), "food.bread", { p: [p[0] - 0.038, p[1] + 0.12 + Math.cos(a) * 0.02, p[2] + Math.sin(a) * 0.28], s: [0.4, 2.2, 1] });
  }
  k.geo(new BoxGeometry(4e-3, 0.025, 0.2), CHERRY, { p: [p[0] - 0.04, p[1] - 0.08, p[2]] });
}
const bakery = {
  bakery: {
    desc: "Corner bakery: checker tile floor, mint panelled counter with a glass pastry case, cake-decorating turntable and a brass till, wooden bread racks of loaves and baguettes, chalk menu, deck oven, prep bench and proofing rack behind the counter, shop window with daylight, cafe table",
    tags: ["bakery", "bread", "cake", "pastry", "patisserie", "boulangerie", "shop", "counter", "decorating", "cafe", "indoor"],
    theme: "cozyWood",
    size: [7, 6],
    spots: {
      player: "behind the counter (staff side), facing the shop",
      work: "decorating turntable top on the centre counter (1.04 m)",
      customer: "in front of the counter by the till (a customer NPC stands here facing the register)",
      queue: "customers lined up towards the door (two more NPCs on the first points)",
      ui: "chalk menu board on the right wall (eye height)",
      till: "brass cash register on the right counter",
      case: "inside the glass pastry case (lower shelf centre)",
      cakeStand: "hero cake on its stand on the till counter, beside the register",
      oven: "deck oven door behind the counter",
      racks: "bread rack shelf points (two tall racks on the left wall, a low rack on the right wall)",
      prep: "prep bench top behind the counter (dough, mixing)",
      door: "shop door in the front wall",
      table: "cafe table top by the window"
    },
    build(k) {
      const { w, d } = k;
      const H = 3.1;
      const front = -d / 2;
      const back = d / 2;
      const cz = 0.35;
      if (k.mr) {
        const top2 = 0.95;
        const mBays = counterRun(k, -0.62, 1.88, 0, top2, 0.64, false);
        const mCrates = [];
        stockBays(k, mBays, 0, mCrates, 1);
        mCrates.forEach((c) => slatCrate(k, c));
        const tt = turntable(k, [0, top2, 0.06]);
        k.spot("work", [0, tt, 0.06]);
        snapTo(k.asset("mixingBowl", { p: [-0.4, top2, 0.16] }, { variant: "steel" }), top2);
        snapTo(k.asset("pipingBag", { p: [0.3, top2, 0.14], ry: -0.5, rx: PI / 2 }, { variant: "pink" }), top2);
        const rpos2 = [1.42, top2, 0.06];
        k.asset("cashRegister", { p: rpos2 }, { variant: "retro" });
        k.spot("till", [rpos2[0], rpos2[1] + 0.25, rpos2[2]]);
        const cs = cakeStand(k, [0.88, top2, -0.06], 0.12, 0.16);
        k.asset("cake", { p: [0.88, cs, -0.06] }, { variant: "two", state: { topping: "berries" } });
        k.spot("cakeStand", [0.88, cs, -0.06]);
        cloche(k, [-0.4, top2, -0.15]);
        k.spot("case", [-0.4, top2 + 0.02, -0.15]);
        basket(k, [0.45, top2, -0.14], 0.3, 0.08, 0.22, 0.1);
        for (let i = 0; i < 3; i++) baguette(k, [0.45 + (i - 1) * 0.06, top2 + 0.11 + i % 2 * 0.015, -0.14], PI / 2 + 0.1, 0.28);
        k.spotList("racks", [[0.45, top2 + 0.1, -0.14]]);
        const ov = k.asset("stove", { p: [-1.03, 0, 0.07] }, { variant: "range", state: { lit: true } });
        ov?.updateMatrixWorld(true);
        const od2 = ov && anchorPosition(ov, "door");
        k.spot("oven", od2 ? [od2.x, od2.y, od2.z] : [-1.03, 0.5, 0.45]);
        k.spot("prep", [-0.4, top2, 0.15]);
        k.spot("table", [0.6, top2, 0.1]);
        k.spot("player", [0.3, 0, 0.85], PI);
        k.spot("customer", [0.55, 0, -0.75], k.yawTo([0.55, 0, -0.75], rpos2));
        k.spotList("queue", [[0.95, 0, -1.35], [1.3, 0, -1.9], [1.6, 0, -2.45]]);
        k.spot("ui", [-0.9, 1.45, -0.1]);
        k.spot("door", [1.6, 0, -2.9]);
        k.hemi(16773856, 8413248, 1);
        k.sun(16773336, 1.4, [0.4, 1, 0.5], { span: 2.5 });
        k.lamp([0.3, 1.9, 0.2], 16761466, 2.5, 4);
        return;
      }
      k.shell({
        h: H,
        wall: CREAM,
        floor: "vc.satin",
        floorGeo: checkerFloor(w, d, 0.4, 15853264, 5914419, 3811874),
        ceiling: 16248540,
        skirting: "wood.dark",
        wainscot: { look: MINT, h: 1.05 }
      });
      for (let z = front + 0.4; z < back - 0.4; z += 0.6) {
        for (const sx of [-1, 1]) k.bgGeo(new BoxGeometry(0.012, 0.7, 0.48), GREEN, { p: [sx * (w / 2 - 0.026), 0.55, z + 0.25] });
      }
      for (let z = front + 0.8; z < back; z += 1.5) k.bgGeo(rbox(w, 0.16, 0.14, 0.012), "wood.dark", { p: [0, H - 0.08, z] });
      const wx0 = -w / 2 + 0.35;
      const wx1 = 1.15;
      const wcx = (wx0 + wx1) / 2;
      const ww = wx1 - wx0;
      const sill = 0.85;
      const wtop = 2.5;
      const fz = front + 0.012;
      k.bgGeo(new BoxGeometry(ww, wtop - sill, 0.01), DAYLIGHT, { p: [wcx, (sill + wtop) / 2, fz] });
      k.bgGeo(new BoxGeometry(ww, 0.95, 4e-3), STREET, { p: [wcx, sill + 0.475, fz + 7e-3] });
      for (let x = wx0 + 0.35; x < wx1 - 0.2; x += 0.62) {
        k.bgGeo(new BoxGeometry(0.3, 0.4, 4e-3), STREET_WIN, { p: [x, sill + 0.55, fz + 9e-3] });
      }
      k.bgGeo(new BoxGeometry(ww, 0.08, 4e-3), STREET_WIN, { p: [wcx, sill + 0.98, fz + 9e-3] });
      k.geo(rbox(ww + 0.12, 0.08, 0.1, 0.01), GREEN, { p: [wcx, wtop + 0.04, fz + 0.04] });
      k.geo(rbox(ww + 0.16, 0.05, 0.3, 0.01), "wood.mid", { p: [wcx, sill - 0.02, fz + 0.14] });
      k.geo(new BoxGeometry(ww + 0.12, 0.12, 0.08), GREEN, { p: [wcx, sill - 0.1, fz + 0.03] });
      for (let i = 0; i <= 4; i++) k.geo(new BoxGeometry(0.06, wtop - sill, 0.08), GREEN, { p: [wx0 + i * ww / 4, (sill + wtop) / 2, fz + 0.04] });
      k.geo(new BoxGeometry(ww, 0.05, 0.07), GREEN, { p: [wcx, 2.05, fz + 0.04] });
      const nsc = Math.round(ww / 0.22);
      for (let i = 0; i < nsc; i++) {
        const x = wx0 + (i + 0.5) * (ww / nsc);
        const look = i % 2 ? CREAM : CHERRY;
        const g = new CylinderGeometry(ww / nsc / 2, ww / nsc / 2, 0.02, 12, 1, false, PI / 2, PI);
        g.rotateX(PI / 2);
        put(k, g, look, [x, 2.48, fz + 0.12]);
        k.geo(new BoxGeometry(ww / nsc, 0.18, 0.02), look, { p: [x, 2.57, fz + 0.12] });
      }
      k.geo(rbox(ww - 0.3, 0.12, 0.34, 0.01), "wood.dark", { p: [wcx, sill + 0.06, fz + 0.2] });
      for (let i = 0; i < 5; i++) boule(k, [wx0 + 0.45 + i * 0.4, sill + 0.12, fz + 0.2 + (i % 2 - 0.5) * 0.08], 0.085, i % 2 ? 1.5 : 1, i * 0.7);
      const wcs = cakeStand(k, [wcx + 0.85, sill + 0.12, fz + 0.2], 0.16, 0.16);
      [0.13, 0.1, 0.07].forEach((r, i) => {
        k.geo(new CylinderGeometry(r, r, 0.08, 18), i === 1 ? "food.strawberry" : "food.vanilla", { p: [wcx + 0.85, wcs + 0.04 + i * 0.08, fz + 0.2] });
      });
      for (let i = 0; i < 6; i++) k.geo(new SphereGeometry(0.014, 6, 4), "food.cherry", { p: [wcx + 0.85 + Math.cos(i * 1.05) * 0.045, wcs + 0.247, fz + 0.2 + Math.sin(i * 1.05) * 0.045] });
      const dx = 2.15;
      k.bgGeo(new BoxGeometry(0.95, 2.2, 0.01), DAYLIGHT, { p: [dx, 1.1, fz] });
      k.geo(new BoxGeometry(0.85, 0.95, 0.04), GREEN, { p: [dx, 0.5, fz + 0.03] });
      k.geo(rbox(0.6, 0.6, 0.02, 0.01), MINT, { p: [dx, 0.5, fz + 0.055] });
      k.geo(new BoxGeometry(0.85, 0.08, 0.05), GREEN, { p: [dx, 2.16, fz + 0.03] });
      for (const sx of [-1, 1]) k.geo(new BoxGeometry(0.1, 2.25, 0.08), GREEN, { p: [dx + sx * 0.475, 1.12, fz + 0.04] });
      k.geo(new BoxGeometry(1.05, 0.1, 0.08), GREEN, { p: [dx, 2.25, fz + 0.04] });
      k.geo(new CylinderGeometry(0.012, 0.012, 0.3, 8), "metal.brass", { p: [dx - 0.33, 1.05, fz + 0.09] });
      k.geo(lathe([[0, 0], [0.04, 5e-3], [0.035, 0.05], [0.012, 0.07], [0, 0.072]], 10), "metal.brass", { p: [dx + 0.38, 2.06, fz + 0.1] });
      const ob = k.b.at({ p: [dx, 1.6, fz + 0.07] });
      labelPlate(ob, { w: 0.34, h: 0.14, text: "OPEN", bg: "#f5e6c4", fg: "#7a2a22", plate: "wood.dark" });
      k.geo(new BoxGeometry(1, 0.012, 0.6), 3878438, { p: [dx, 6e-3, front + 0.4] });
      k.spot("door", [dx, 0, front + 0.3]);
      const caseX = -1.45;
      const dcase = k.asset("displayCase", { p: [caseX, 0, cz], ry: PI }, { variant: "bakery" });
      k.solid([1.3, 1.1, 0.75], [caseX, 0.55, cz]);
      const top = 0.95;
      const crates = [];
      stockBays(k, counterRun(k, -w / 2, caseX - 0.66, cz), cz, crates, 2);
      stockBays(k, counterRun(k, caseX + 0.66, 2.85, cz), cz, crates, 0);
      k.geo(rbox(0.6, 0.85, 0.04, 8e-3), "wood.mid", { p: [3.17, 0.5, cz] });
      k.geo(new CylinderGeometry(0.02, 0.02, 0.85, 8), "metal.brass", { p: [2.87, 0.5, cz] });
      dcase?.updateMatrixWorld(true);
      const caseIn = dcase && anchorPosition(dcase, "shelf0");
      k.spot("case", caseIn ? [caseIn.x, caseIn.y, caseIn.z] : [caseX, 0.8, cz - 0.12]);
      const caseTop = dcase && anchorPosition(dcase, "top");
      const ctY = caseTop ? caseTop.y : 1.29;
      const ctZ = caseTop ? caseTop.z : cz + 0.2;
      cloche(k, [caseX - 0.3, ctY, ctZ]);
      k.asset("paperBag", { p: [caseX + 0.3, ctY, ctZ], ry: 0.3 }, { variant: "groceries" });
      const rowsDef = [[0.793, -0.3, 0], [0.793, -0.17, 1], [0.793, -0.05, 2], [1.022, -0.33, 3], [0.793, 0.28, 1]];
      rowsDef.forEach(([y, lz, kk], ri) => {
        for (let i = 0; i < 9; i++) {
          const lx = -0.55 + i * 1.1 / 8;
          lowPastry(k, [caseX - lx, y, cz - lz], (i * 0.7 + ri) % 6.28, (kk + Math.floor(i / 3)) % 4);
        }
      });
      const ttY = turntable(k, [0, top, cz + 0.06]);
      k.spot("work", [0, ttY, cz + 0.06]);
      k.geo(lathe([[0.06, 0], [0.13, 0.03], [0.17, 0.1], [0.165, 0.1], [0.125, 0.033], [0.057, 6e-3], [0, 6e-3]], 18), "metal.steel", { p: [-0.42, top, cz + 0.1] });
      k.geo(new SphereGeometry(0.12, 12, 4, 0, PI * 2, 0, PI / 2).scale(1, 0.4, 1), "food.vanilla", { p: [-0.42, top + 0.05, cz + 0.1] });
      k.geo(new CylinderGeometry(6e-3, 6e-3, 0.3, 6), "wood.raw", { p: [-0.36, top + 0.12, cz + 0.1], r: [0, 0, -0.6] });
      snapTo(k.asset("pipingBag", { p: [0.3, top, cz + 0.1], ry: -0.5, rx: PI / 2 }, { variant: "pink" }), top);
      snapTo(k.asset("spatula", { p: [0.22, top, cz + 0.2], ry: PI / 2 + 0.15, rx: PI / 2 }, { variant: "offset" }), top);
      jar(k, [-0.22, top, cz - 0.12], 0.16, "ceramic.white");
      const rpos = [1.45, top, cz + 0.06];
      k.asset("cashRegister", { p: rpos }, { variant: "retro" });
      k.spot("till", [rpos[0], rpos[1] + 0.25, rpos[2]]);
      const csY = cakeStand(k, [0.88, top, cz - 0.04], 0.14, 0.17);
      k.asset("cake", { p: [0.88, csY, cz - 0.04], ry: 0.5 }, { variant: "two", state: { topping: "berries" } });
      k.spot("cakeStand", [0.88, csY, cz - 0.04]);
      k.geo(new CylinderGeometry(0.05, 0.045, 0.13, 12, 1, true), "glass.clear", { p: [1.78, top + 0.065, cz - 0.15] });
      k.geo(new BoxGeometry(0.05, 0.04, 0.02), "paper.money", { p: [1.78, top + 0.03, cz - 0.15], r: [0.3, 0.4, 0] });
      basket(k, [-3.1, top, cz], 0.38, 0.12, 0.3, 0.1);
      for (let i = 0; i < 4; i++) baguette(k, [-3.1 + (i - 1.5) * 0.07, top + 0.16 + i % 2 * 0.02, cz], PI / 2 + 0.1, 0.36);
      basket(k, [-2.55, top, cz + 0.05], 0.34, 0.1, 0.28, -0.1);
      for (let i = 0; i < 3; i++) boule(k, [-2.65 + i * 0.1, top + 0.1, cz + 0.05 + (i % 2 - 0.5) * 0.06], 0.055);
      k.geo(rbox(0.26, 0.12, 0.26, 4e-3), 15911375, { p: [2.2, top + 0.06, cz + 0.08], r: [0, 0.1, 0] });
      k.geo(rbox(0.24, 0.1, 0.24, 4e-3), "paper.white", { p: [2.21, top + 0.17, cz + 0.08], r: [0, -0.15, 0] });
      k.geo(rbox(0.3, 0.14, 0.3, 4e-3), 15911375, { p: [2.58, top + 0.07, cz + 0.02], r: [0, -0.2, 0] });
      k.geo(new BoxGeometry(0.31, 0.015, 0.03), CHERRY, { p: [2.58, top + 0.141, cz + 0.02], r: [0, -0.2, 0] });
      k.spot("player", [0.15, 0, cz + 0.95], PI);
      const cust = [0.95, 0, cz - 0.8];
      const q = [[1.7, 0, cz - 1.15], [1.95, 0, cz - 2], [2.3, 0, cz - 2.6]];
      k.spot("customer", cust, k.yawTo(cust, rpos));
      k.spotList("queue", q);
      k.asset("customer", { p: cust, ry: k.yawTo(cust, rpos) }, { variant: "adult", seed: k.seed + 3, state: { expression: "happy" } });
      if (k.density > 0.5) {
        q.slice(0, 2).forEach((p, i) => k.instances("crowdMember", [{ p, ry: k.yawTo(p, [1.2, 0, cz]) }], { variant: i ? "spectator" : "marketGoer", seed: k.seed + 7 + i * 5 }));
      }
      const loaves = [];
      const rackPts = [];
      rackPts.push(...breadRack(k, [-w / 2, 0, -1.95], PI / 2, 1.2, "PAIN", loaves, 0));
      rackPts.push(...breadRack(k, [-w / 2, 0, -0.65], PI / 2, 1.2, "BREAD", loaves, 1));
      rackPts.push(...breadRack(k, [w / 2, 0, -0.95], -PI / 2, 1.3, "", loaves, 2, 1.55));
      for (const sx of [-1, 1]) k.solid([0.5, 2, 2.6], [sx * (w / 2 - 0.25), 1, -1.3]);
      k.spotList("racks", rackPts);
      if (loaves.length) k.instances("pastry", loaves, { variant: "loaf" });
      crates.forEach((c) => slatCrate(k, c));
      menuBoard(k, [w / 2, 2.2, -0.95], -PI / 2, 1.3, 0.8, "TODAY");
      wheatPrint(k, [w / 2, 1.75, -2.15]);
      k.spot("ui", [w / 2 - 0.9, 1.75, -1]);
      k.asset("pottedPlant", { p: [w / 2 - 0.4, 0, front + 0.45] }, { variant: "monstera" });
      wallClockX(k, [w / 2 - 0.02, 2.4, 1.6]);
      const tx = -1.75;
      const tz = front + 1.05;
      k.asset("table", { p: [tx, 0, tz] }, { variant: "round" });
      k.instances("chair", [{ p: [tx - 0.6, 0, tz + 0.1], ry: PI / 2 - 0.2 }, { p: [tx + 0.6, 0, tz - 0.05], ry: -PI / 2 + 0.3 }], { variant: "cafe" });
      k.spot("table", [tx, 0.75, tz]);
      saucer(k, [tx - 0.15, 0.75, tz + 0.05]);
      k.asset("pastry", { p: [tx + 0.14, 0.75, tz - 0.05], ry: 0.6 }, { variant: "croissant" });
      k.bgGeo(subwayTiles(w, 1.9), "vc.gloss", { p: [0, 1.07, back - 0.035], r: [-PI / 2, 0, 0] });
      const oven = k.asset("stove", { p: [-1.75, 0, back - 0.55], ry: PI }, { variant: "deckOven", state: { lit: true } });
      oven?.updateMatrixWorld(true);
      const od = oven && anchorPosition(oven, "door");
      k.spot("oven", od ? [od.x, od.y, od.z] : [-1.75, 1.2, back - 1.05]);
      k.solid([1.2, 1.7, 0.95], [-1.75, 0.85, back - 0.55]);
      const px = 0.95;
      const pz = back - 0.45;
      k.geo(rbox(1.7, 0.08, 0.7, 0.01), "wood.light", { p: [px, 0.88, pz] });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.geo(new BoxGeometry(0.06, 0.84, 0.06), "wood.dark", { p: [px + sx * 0.78, 0.42, pz + sz * 0.28] });
      k.geo(new BoxGeometry(1.6, 0.03, 0.6), "wood.mid", { p: [px, 0.18, pz] });
      k.solid([1.7, 0.92, 0.7], [px, 0.46, pz]);
      k.spot("prep", [px, 0.92, pz - 0.05]);
      k.geo(new BoxGeometry(0.6, 2e-3, 0.4), "paper.white", { p: [px - 0.2, 0.921, pz - 0.05] });
      for (let i = 0; i < 4; i++) boule(k, [px - 0.35 + i * 0.13, 0.92, pz + 0.12], 0.05);
      k.geo(new CylinderGeometry(0.03, 0.03, 0.32, 10), "wood.raw", { p: [px + 0.15, 0.95, pz - 0.12], r: [0, 0, PI / 2] });
      k.geo(lathe([[0.06, 0], [0.13, 0.05], [0.15, 0.11], [0.14, 0.11], [0.12, 0.055], [0.055, 0.012], [0, 0.012]], 16), MINT, { p: [px + 0.55, 0.92, pz] });
      boule(k, [px + 0.55, 0.94, pz], 0.1);
      for (let i = 0; i < 2; i++) k.geo(rbox(0.42, 0.55, 0.28, 0.08), "paper.kraft", { p: [px - 0.35 + i * 0.5, 0.2 + 0.275, pz + 0.05], r: [0, 0.1 - i * 0.2, 0] });
      k.geo(rbox(1.6, 0.03, 0.26, 6e-3), "wood.mid", { p: [px, 1.62, back - 0.16] });
      for (let i = 0; i < 5; i++) jar(k, [px - 0.6 + i * 0.3, 1.635, back - 0.16], 0.14 + i % 2 * 0.06, i % 3 === 0 ? "ceramic.white" : i % 3 === 1 ? "food.bread" : "food.chocolate");
      const rackRolls = [];
      speedRack(k, [2.9, 0, back - 0.55], 0, rackRolls);
      for (const r of rackRolls) {
        k.geo(new CylinderGeometry(0.045, 0.048, 0.035, 8, 1), "food.bread", { p: [r[0], r[1] + 0.0175, r[2]] });
        k.geo(new CylinderGeometry(0.038, 0.038, 4e-3, 8, 1, true), "ceramic.white", { p: [r[0], r[1] + 0.036, r[2]] });
      }
      k.solid([0.55, 1.8, 0.7], [2.9, 0.9, back - 0.55]);
      const sb = k.b.at({ p: [-1.75, 2.45, back - 0.03], r: [0, PI, 0] });
      labelPlate(sb, { w: 1.6, h: 0.32, text: "BOULANGERIE", bg: "#2f4a3e", fg: "#f5e6c4", plate: "metal.brass" });
      pendant(k, caseX, cz, H, 0.62);
      pendant(k, 0, cz, H, 0.62);
      pendant(k, 1.25, cz, H, 0.62);
      pendant(k, -1.75, front + 1.05, H, 0.9);
      pendant(k, 1.2, -1.5, H, 0.9);
      pendant(k, 0.4, back - 0.8, H, 0.8);
      k.env({ sky: 16771268, horizon: 16178356, ground: 7031344, background: 2760472, fog: null, ibl: 0.5 });
      k.hemi(16773336, 6965812, 0.6);
      k.sun(16773596, 1.2, [0.35, 1, -0.7], { span: 5 });
      k.lamp([0, 2.25, cz + 0.05], 16762499, 6.5, 6, 1.6);
      k.lamp([1.4, 2.3, -1.2], 16767400, 4.5, 6.5, 1.5);
      k.lamp([-0.8, 1.8, front + 0.6], 15135487, 4, 5, 1.5);
    }
  }
};
export {
  bakery
};
