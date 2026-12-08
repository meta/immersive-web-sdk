/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, MeshBasicMaterial, SphereGeometry } from "@iwsdk/core";
import { anchorPosition } from "../asset.js";
import { lathe, rbox, rod } from "../core.js";
import { tileFloor } from "../kit-ctx.js";
import { colorMat } from "../look.js";
import { windowFrame } from "../parts/arch.js";
import { cloth } from "../parts/cloth.js";
const PI = Math.PI;
const FABRICS = [
  2042436,
  2899548,
  3882822,
  5922662,
  8004656,
  10172974,
  13215339,
  12096090,
  4151866,
  7044938,
  15260868,
  14205856,
  9067068,
  4877194,
  3108714,
  12999226,
  7228014,
  14267466,
  15854816,
  9383759
];
function vc(g, hex, capShade = 1, axis = 1) {
  const n = g.getAttribute("normal");
  const cnt = g.getAttribute("position").count;
  const arr = new Float32Array(cnt * 3);
  const lin = (v) => Math.pow(v / 255, 2.2);
  const r = lin(hex >> 16 & 255);
  const gg = lin(hex >> 8 & 255);
  const b = lin(hex & 255);
  for (let i = 0; i < cnt; i++) {
    const nv = n ? [n.getX(i), n.getY(i), n.getZ(i)][axis] : 0;
    const f = Math.abs(nv) > 0.7 ? capShade : 1;
    arr[i * 3] = r * f;
    arr[i * 3 + 1] = gg * f;
    arr[i * 3 + 2] = b * f;
  }
  g.setAttribute("color", new BufferAttribute(arr, 3));
  return g;
}
function roll(k, x, y, z, r, len, col) {
  k.geo(vc(new CylinderGeometry(r, r, len, 14), col, 0.78), "vc.matte", { p: [x, y, z], r: [PI / 2, 0, 0] });
  k.geo(vc(new CylinderGeometry(r * 0.28, r * 0.28, len + 0.02, 8), 11569754, 0.7), "vc.matte", { p: [x, y, z], r: [PI / 2, 0, 0] });
}
function foldStack(k, p, n, w = 0.3, d = 0.24) {
  let y = p[1];
  for (let i = 0; i < n; i++) {
    const h = k.range(0.035, 0.055);
    k.geo(vc(rbox(w + k.range(-0.02, 0.02), h, d, 0.012), k.pick(FABRICS), 0.9), "vc.matte", { p: [p[0] + k.range(-0.012, 0.012), y + h / 2, p[2]], r: [0, k.range(-0.06, 0.06), 0] });
    y += h;
  }
}
function jacket(k, p, col, ry = 0) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  const tf = (q, r = [0, 0, 0]) => ({ p: [p[0] + c * q[0] + s * q[2], p[1] + q[1], p[2] - s * q[0] + c * q[2]], r: [r[0], r[1] + ry, r[2]] });
  k.geo(new CylinderGeometry(4e-3, 4e-3, 0.06, 5), "metal.brass", tf([0, -0.03, 0]));
  k.geo(rbox(0.42, 0.025, 0.03, 0.01), "wood.mid", tf([0, -0.07, 0]));
  const dark = (col >> 16 & 255) * 0.55 << 16 | (col >> 8 & 255) * 0.55 << 8 | (col & 255) * 0.55;
  k.geo(vc(rbox(0.44, 0.32, 0.12, 0.04), col), "vc.matte", tf([0, -0.24, 0]));
  k.geo(vc(rbox(0.4, 0.4, 0.11, 0.04), col), "vc.matte", tf([0, -0.58, 0]));
  k.geo(vc(rbox(0.09, 0.58, 0.1, 0.035), col), "vc.matte", tf([-0.235, -0.38, 0], [0, 0, 0.06]));
  k.geo(vc(rbox(0.09, 0.58, 0.1, 0.035), col), "vc.matte", tf([0.235, -0.38, 0], [0, 0, -0.06]));
  k.geo(vc(rbox(0.16, 0.05, 0.13, 0.02), dark), "vc.matte", tf([0, -0.1, 0]));
}
function rail(k, x, z0, z1, h) {
  for (const z of [z0, z1]) {
    k.geo(rod([x, 0.05, z], [x, h, z], 0.014, 0.014, 8), "metal.chrome");
    k.geo(rod([x - 0.25, 0.05, z], [x + 0.25, 0.05, z], 0.014, 0.014, 6), "metal.chrome");
    for (const dx of [-0.25, 0.25]) k.geo(new SphereGeometry(0.025, 8, 6), "rubber.black", { p: [x + dx, 0.025, z] });
  }
  k.geo(rod([x, h, z0 - 0.03], [x, h, z1 + 0.03], 0.012, 0.012, 8), "metal.chrome");
}
function cuttingTable(k, p, w, d, h, dress) {
  const [x, , z] = p;
  k.geo(rbox(w, 0.05, d, 0.012), "wood.dark", { p: [x, h - 0.025, z] });
  k.geo(new BoxGeometry(w - 0.08, 4e-3, d - 0.08), colorMat(6253128, "matte"), { p: [x, h - 1e-3, z] });
  k.geo(rbox(w - 0.1, 0.1, d - 0.1, 0.01), "wood.mid", { p: [x, h - 0.1, z] });
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const lx = x + sx * (w / 2 - 0.09);
      const lz = z + sz * (d / 2 - 0.09);
      k.geo(lathe([[0.04, 0], [0.035, 0.06], [0.028, 0.2], [0.04, 0.3], [0.03, 0.42], [0.032, h - 0.16], [0.042, h - 0.12], [0.03, h - 0.1], [0, h - 0.1]], 10), "wood.mid", { p: [lx, 0, lz] });
    }
  k.geo(rbox(w - 0.2, 0.03, d - 0.2, 8e-3), "wood.mid", { p: [x, 0.2, z] });
  const ex = x + w / 2 + 0.08;
  for (const sz of [-1, 1]) k.geo(rbox(0.1, 0.03, 0.02, 6e-3), "metal.brass", { p: [ex - 0.04, h - 0.12, z + sz * (d / 2 - 0.02)] });
  k.geo(vc(new CylinderGeometry(0.06, 0.06, d - 0.06, 18), 13148782, 0.85), "vc.matte", { p: [ex, h - 0.12, z], r: [PI / 2, 0, 0] });
  k.geo(new BoxGeometry(0.62, 3e-3, d - 0.12), colorMat(14729358, "matte"), { p: [x + w / 2 - 0.34, h + 25e-4, z] });
  if (!dress) return;
  for (let i = 0; i < 3; i++) roll(k, x - 0.5 + i * 0.2, 0.3, z, 0.08, 0.7, FABRICS[(i * 5 + 3) % FABRICS.length]);
  foldStack(k, [x + 0.45, 0.215, z], 4, 0.4, 0.3);
}
function pendant(k, x, z, ceil, drop) {
  const y = ceil - drop;
  k.geo(new CylinderGeometry(5e-3, 5e-3, drop, 5), "metal.brass", { p: [x, ceil - drop / 2, z] });
  k.geo(lathe([[0.02, 0.16], [0.04, 0.15], [0.15, 0.03], [0.17, 0], [0.165, 0], [0.14, 0.025], [0.035, 0.14], [0, 0.15]], 20), colorMat(2054724, "gloss", true), { p: [x, y - 0.16, z] });
  k.geo(new SphereGeometry(0.045, 10, 8), "glow.warm", { p: [x, y - 0.15, z] });
  return [x, y - 0.25, z];
}
function lin3(hex) {
  const f = (v) => Math.pow(v / 255, 2.2);
  return [f(hex >> 16 & 255), f(hex >> 8 & 255), f(hex & 255)];
}
function salonMirror(k, F, fry) {
  const mw = 0.5;
  const mh = 1.8;
  const zb = -0.35 - 0.25;
  const wa = 0.6;
  const gw = mw - 0.06;
  const gh = mh - 0.06;
  const panes = [[0, zb, 0]];
  for (const s of [-1, 1]) panes.push([s * (mw / 2 + Math.cos(wa) * mw / 2 + 0.01), zb + Math.sin(wa) * mw / 2 + 0.01, -s * wa]);
  const rot = (x, z, a) => [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)];
  const bands = [[0, 5912608], [0.5, 8014890], [0.62, 10119738], [0.98, 9067060], [1.04, 3810324], [1.1, 3101766], [1.62, 3826e3], [1.78, 14207920], [2, 15129798]];
  const colAt = (h) => {
    let i = 0;
    while (i < bands.length - 2 && h > bands[i + 1][0]) i++;
    const [h0, c0] = bands[i];
    const [h1, c1] = bands[i + 1];
    const t = Math.max(0, Math.min(1, (h - h0) / (h1 - h0)));
    const a = lin3(c0);
    const b = lin3(c1);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  };
  const silver = lin3(14673898);
  const nx = 12;
  const ny = 28;
  const pos = [];
  const col = [];
  const idx = [];
  panes.forEach(([px, pz, pry], pi) => {
    const base = pos.length / 3;
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        const u = i / nx - 0.5;
        const v = j / ny;
        const lx = u * gw;
        const ly = 0.09 + v * gh;
        const [ax, az] = rot(lx, 0.0195, pry);
        const [wx, wz] = rot(px + ax, pz + az, fry);
        pos.push(F[0] + wx, F[1] + ly, F[2] + wz);
        const c = colAt(ly * 0.92 + 0.12 + u * 0.06 * (pi === 0 ? 0 : pi === 1 ? 1 : -1));
        const d = lx * 0.9 + ly * 0.42 - (pi === 0 ? 0.72 : pi === 1 ? 0.55 : 0.9);
        const streak = Math.max(0, 1 - Math.abs(d) / 0.1) * 0.5 + Math.max(0, 1 - Math.abs(d - 0.16) / 0.03) * 0.3;
        const edge = 1 - 0.12 * Math.pow(Math.abs(u) * 2, 4);
        for (let q = 0; q < 3; q++) col.push(Math.min(1, (c[q] * 0.8 + silver[q] * 0.1) * edge + streak * 0.32));
      }
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const a = base + j * (nx + 1) + i;
        const b = a + 1;
        const c2 = a + nx + 1;
        const d2 = c2 + 1;
        idx.push(a, b, d2, a, d2, c2);
      }
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = k.mesh("mirrorGlass", g, new MeshBasicMaterial({ vertexColors: true }));
  m.castShadow = false;
  const [cx, cz] = rot(0, zb + 0.0195, fry);
  return [F[0] + cx, 1, F[2] + cz];
}
function drapedCloth(k, c, lenX, dz, edgeX, hang, hex) {
  const nu = 40;
  const nv = 14;
  const x1 = c[0] + lenX / 2;
  const flat = x1 - edgeX;
  const r = 0.02;
  const arc = PI / 2 * r;
  const total = flat + arc + hang;
  const pos = [];
  const idx = [];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const s = i / nu * total;
      const zl = (j / nv - 0.5) * dz;
      let x;
      let y;
      let z = c[2] + zl;
      if (s <= flat) {
        x = x1 - s;
        const rip = 22e-4 * Math.sin(x * 11 + zl * 5) * Math.sin(zl * 9 + 1.3) + 15e-4 * Math.sin(x * 23 - zl * 3);
        const fadeIn = Math.min(1, s / 0.08, (flat - s) / 0.06);
        y = c[1] + 3e-3 + Math.max(0, rip) * fadeIn + 4e-3 * Math.max(0, 1 - (flat - s) / 0.25) * (0.5 + 0.5 * Math.sin(zl * 18));
      } else if (s <= flat + arc) {
        const a = (s - flat) / r;
        x = edgeX - Math.sin(a) * r;
        y = c[1] + 3e-3 - r + Math.cos(a) * r;
      } else {
        const t = s - flat - arc;
        const fold = Math.min(1, t / 0.12);
        x = edgeX - r - fold * (0.012 + 0.014 * Math.sin(zl * 26 + 0.6));
        y = c[1] + 3e-3 - r - t;
        z += fold * 0.012 * Math.cos(zl * 26);
      }
      pos.push(x, y, z);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      const b = a + 1;
      const c2 = a + nu + 1;
      const d2 = c2 + 1;
      idx.push(a, b, c2, b, d2, c2);
    }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  k.geo(g, colorMat(hex, "cloth", true));
  k.geo(new BoxGeometry(flat - 0.04, 2e-3, 0.012), colorMat(12100218, "matte"), { p: [x1 - flat / 2, c[1] + 45e-4, c[2] - dz / 2 + 0.012] });
}
const tailorShop = {
  tailorShop: {
    desc: "Bespoke tailor shop: plank floor, bottle-green striped walls over oak wainscot, a cubby wall of cloth rolls under a lit fascia, central cutting table with chalked cloth, shears, tape and pins, fitting pedestal with a three-panel mirror on a round rug, dress forms, treadle sewing machine with a thread wall, rail of suits, shop window with a display mannequin, counter with brass till, curtained changing booth",
    tags: ["tailor", "sewing", "fitting", "clothes", "fashion", "boutique", "fabric", "dressmaker", "suit", "shop", "indoor"],
    theme: "cozyWood",
    size: [7, 6],
    spots: {
      player: "tailor standing at the cutting table (facing the bolt wall)",
      work: "cutting table top in front of the player (0.9 m)",
      customer: "customer standing on the fitting pedestal (faces the tailor)",
      queue: "customers waiting inside the front door",
      ui: "eye-height space right of the cutting table",
      fitting: "fitting pedestal top (same as customer)",
      mirror: "three-panel mirror centre behind the pedestal",
      sewing: "sewing machine needle (left wall)",
      till: "brass till on the counter",
      counter: "counter top (front right)",
      rack: "hanger points along the garment rail (right wall)",
      bolts: "cloth roll cubby fronts on the back wall",
      mannequin: "dress form by the fitting area (feet)",
      door: "front door centre"
    },
    build(k) {
      const { w, d } = k;
      const H = 3.1;
      const back = -d / 2;
      const front = d / 2;
      const L = -w / 2;
      const R = w / 2;
      const tableP = k.mr ? [0, 0, -0.35] : [0.55, 0, -0.85];
      const tableW = k.mr ? 1.4 : 2;
      const tableD = k.mr ? 0.8 : 1;
      const TH = 0.9;
      k.shell({
        h: H,
        wall: 3101766,
        floor: "vc.satin",
        floorGeo: tileFloor(w, d, { tile: [0.7, 0.12], colors: [9067060, 8014890, 9856316, 7226406], grout: 3810324, stagger: true, gap: 3e-3, seed: k.seed }),
        ceiling: 14207402,
        skirting: "wood.dark",
        wainscot: { look: "wood.mid", h: 1 }
      });
      if (!k.mr) {
        const stripe = colorMat(2640445, "matte");
        const sh = H - 1.1;
        for (let x = L + 0.2; x < R; x += 0.3) {
          k.bgGeo(new BoxGeometry(0.1, sh, 4e-3), stripe, { p: [x, 1.04 + sh / 2, back + 3e-3] });
          k.bgGeo(new BoxGeometry(0.1, sh, 4e-3), stripe, { p: [x, 1.04 + sh / 2, front - 3e-3] });
        }
        for (let z = back + 0.2; z < front; z += 0.3) {
          k.bgGeo(new BoxGeometry(4e-3, sh, 0.1), stripe, { p: [L + 3e-3, 1.04 + sh / 2, z] });
          k.bgGeo(new BoxGeometry(4e-3, sh, 0.1), stripe, { p: [R - 3e-3, 1.04 + sh / 2, z] });
        }
        const crown = colorMat(15985366, "satin");
        k.bgGeo(new BoxGeometry(w, 0.12, 0.08), crown, { p: [0, H - 0.06, back + 0.04] });
        k.bgGeo(new BoxGeometry(w, 0.12, 0.08), crown, { p: [0, H - 0.06, front - 0.04] });
        k.bgGeo(new BoxGeometry(0.08, 0.12, d), crown, { p: [L + 0.04, H - 0.06, 0] });
        k.bgGeo(new BoxGeometry(0.08, 0.12, d), crown, { p: [R - 0.04, H - 0.06, 0] });
        for (let z = back + 0.45; z < front - 0.2; z += 0.7) {
          k.bgGeo(rbox(0.02, 0.6, 0.5, 0.01), "wood.dark", { p: [L + 0.025, 0.5, z] });
          k.bgGeo(rbox(0.02, 0.6, 0.5, 0.01), "wood.dark", { p: [R - 0.025, 0.5, z] });
        }
      }
      cuttingTable(k, tableP, tableW, tableD, TH, !k.mr || k.density > 0.5);
      const [tx, , tz] = tableP;
      const ox = tx - (k.mr ? 0.25 : 0.5);
      const edgeX = tx - tableW / 2;
      const clothX1 = ox + 0.7;
      drapedCloth(k, [(clothX1 + edgeX) / 2, TH, tz - 0.02], clothX1 - edgeX, 0.66, edgeX, 0.3, 2899548);
      const chalk = colorMat(16052454, "matte");
      for (const [cx, cz, cl, cr] of [[0, -0.1, 0.55, 0], [0.28, 0, 0.4, PI / 2], [0.45, -0.12, 0.3, 0.6], [0, 0.14, 0.5, 0]])
        k.geo(new BoxGeometry(cl, 2e-3, 6e-3), chalk, { p: [ox + cx, TH + 7e-3, tz + cz], r: [0, cr, 0] });
      const kraft = colorMat(14268810, "matte");
      k.geo(new BoxGeometry(0.36, 2e-3, 0.24), kraft, { p: [ox + 0.45, TH + 8e-3, tz + 0.12], r: [0, -0.25, 0] });
      k.geo(new BoxGeometry(0.22, 2e-3, 0.3), kraft, { p: [ox - 0.05, TH + 8e-3, tz - 0.18], r: [0, 0.3, 0] });
      k.geo(rbox(0.9, 6e-3, 0.035, 2e-3), "wood.raw", { p: [ox + 0.15, TH + 0.012, tz + 0.3], r: [0, -0.05, 0] });
      k.geo(new BoxGeometry(0.05, 8e-3, 0.05), colorMat(5935056, "matte"), { p: [ox - 0.25, TH + 0.01, tz + 0.2], r: [0, 0.7, 0] });
      k.asset("scissors", { p: [ox + 0.05, TH + 8e-3, tz + 0.18], rx: -PI / 2, ry: 0.9 }, { variant: "tailor", state: { open: 0.4 } });
      k.asset("tapeMeasure", { p: [ox - 0.4, TH + 8e-3, tz + 0.05], ry: 0.6 }, { variant: "tailor", state: { extend: 0.5 } });
      k.asset("pinCushion", { p: [ox + 0.85, TH, tz + 0.25] });
      if (!k.mr || k.density > 0.5) k.asset("clothBolt", { p: [tx + 0.55, TH, tz - tableD / 2 + 0.12], ry: PI }, { variant: "velvet" });
      k.spot("work", [ox + 0.1, TH + 0.01, tz + 0.12]);
      k.spot("player", [ox, 0, tz + tableD / 2 + 0.85], PI);
      const F = k.mr ? [-1.1, 0, -0.45] : [-1.15, 0, -1.85];
      const fry = k.mr ? 0.55 : 0.35;
      const stand = k.asset("fittingStand", { p: F, ry: fry }, { variant: "salon" });
      stand?.updateMatrixWorld(true);
      const so = stand && anchorPosition(stand, "standOn");
      const standOn = so ? [so.x, so.y, so.z] : [F[0], 0.22, F[2]];
      k.spot("customer", standOn, fry);
      k.spot("fitting", standOn);
      k.spot("mirror", salonMirror(k, F, fry));
      const formP = k.mr ? [-0.45, 0, -1.2] : [-2.1, 0, -1.15];
      k.spot("mannequin", formP, k.mr ? 0.25 : PI / 2);
      if (k.mr) {
        k.asset("mannequin", { p: formP, ry: 0.25 }, { variant: "dressForm" });
        const mm = k.asset("sewingMachine", { p: [tx - 0.4, TH, tz - 0.2], ry: 0.15 }, { variant: "vintage" });
        mm?.updateMatrixWorld(true);
        const mn = mm && anchorPosition(mm, "needle");
        k.spot("sewing", mn ? [mn.x, mn.y, mn.z] : [tx - 0.54, TH + 0.11, tz - 0.18]);
        const rx = 1.15;
        rail(k, rx, -1.3, -0.5, 1.72);
        const mrRack = [];
        for (let i = 0; i < 5; i++) {
          const z = -1.2 + i * 0.15;
          mrRack.push([rx, 1.72, z]);
          if (i !== 2) jacket(k, [rx, 1.72, z], [2042436, 5922662, 0, 2899548, 7031346][i], 0.04 * (i - 2));
        }
        k.asset("garment", { p: [rx, 1.7 - 0.74, -0.9] }, { variant: "shirt", slots: { cloth: 15659252 } });
        k.spotList("rack", mrRack);
        const mc = k.asset("shopCounter", { p: [1.3, 0, 0.4], ry: PI / 2 }, { variant: "short" });
        mc?.updateMatrixWorld(true);
        const mrg = mc && anchorPosition(mc, "register");
        const mrp = mrg ? [mrg.x, mrg.y, mrg.z] : [1.25, 0.95, 0.6];
        k.asset("cashRegister", { p: mrp, ry: -PI / 2 }, { variant: "retro" });
        k.spot("till", mrp);
        k.spot("counter", [1.3, 0.95, 0.2]);
        foldStack(k, [1.3, 0.95, 0.1], 3, 0.28, 0.22);
        k.spotList("queue", [[1.95, 0, 0.4], [2.3, 0, 0.8], [2.6, 0, 1.2]]);
        k.spot("ui", [0.55, 1.45, 0.25]);
        k.spotList("bolts", [[tx + 0.55, TH + 0.07, tz - tableD / 2 + 0.12]]);
        k.spot("door", [2.6, 0, 1.7]);
        k.hemi(16773340, 6967360, 1);
        k.sun(16773336, 1.5, [0.4, 1, 0.6], { span: 3 });
        return;
      }
      k.instances("mannequin", [{ p: formP, ry: 0.6 }, { p: [-1.75, 0, 2.45], ry: PI - 0.4 }], { variant: "dressForm" });
      const rings = [[1, 13214282], [0.94, 7216938], [0.7, 9054773], [0.65, 13214282], [0.61, 7216938]];
      rings.forEach(([r, c], i) => k.geo(vc(new CylinderGeometry(r, r, 6e-3, 48), c), "vc.matte", { p: [F[0] - 0.05, 3e-3 + i * 15e-4, F[2] + 0.2] }));
      k.asset("floorLamp", { p: [F[0] - 0.85, 0, F[2] - 0.7], ry: 0.6 }, { variant: "brass", state: { on: 1 } });
      k.asset("frame", { p: [L + 5e-3, 1.6, 0.3], ry: PI / 2 }, { variant: "ornate" });
      k.asset("sideTable", { p: [-3.05, 0, 1.75], ry: 0.3 }, { variant: "round" });
      k.asset("hat", { p: [-3.05, 0.55, 1.75], ry: 0.9 }, { variant: "topHat" });
      const bx0 = -0.25;
      const cols = 6;
      const cw = 0.5;
      const bx1 = bx0 + cols * cw;
      const bDepth = 0.42;
      const bz = back + bDepth / 2;
      const rows = 4;
      const rh = 0.44;
      const y0 = 0.78;
      k.geo(rbox(bx1 - bx0 + 0.06, 0.76, bDepth + 0.04, 0.01), "wood.dark", { p: [(bx0 + bx1) / 2, 0.38, bz + 0.02] });
      for (let i = 0; i < cols; i++) {
        const cx = bx0 + cw / 2 + i * cw;
        for (const y of [0.55, 0.2]) {
          k.geo(rbox(cw - 0.04, 0.3, 0.02, 8e-3), "wood.mid", { p: [cx, y, bz + bDepth / 2 + 0.035] });
          k.geo(rbox(0.1, 0.018, 0.02, 6e-3), "metal.brass", { p: [cx, y + 0.08, bz + bDepth / 2 + 0.05] });
        }
      }
      k.geo(new BoxGeometry(bx1 - bx0, rows * rh, 0.02), "wood.dark", { p: [(bx0 + bx1) / 2, y0 + rows * rh / 2, back + 0.01] });
      for (let i = 0; i <= cols; i++) k.geo(rbox(0.03, rows * rh + 0.03, bDepth, 5e-3), "wood.dark", { p: [bx0 + i * cw, y0 + rows * rh / 2, bz] });
      for (let j = 0; j <= rows; j++) k.geo(rbox(bx1 - bx0 + 0.03, 0.03, bDepth, 5e-3), "wood.dark", { p: [(bx0 + bx1) / 2, y0 + j * rh, bz] });
      k.geo(rbox(bx1 - bx0 + 0.14, 0.08, bDepth + 0.08, 0.01), "wood.dark", { p: [(bx0 + bx1) / 2, y0 + rows * rh + 0.055, bz + 0.03] });
      const boltPts = [];
      for (let i = 0; i < cols; i++)
        for (let j = 0; j < rows; j++) {
          const cx = bx0 + cw / 2 + i * cw;
          const cy = y0 + j * rh + 0.015;
          boltPts.push([cx, cy + 0.12, bz + bDepth / 2]);
          if ((i + j * 3) % 5 === 4) {
            let py = cy;
            for (let q = 0; q < 6; q++) {
              const ph = k.range(0.045, 0.06);
              k.geo(vc(rbox(0.42, ph, bDepth - 0.06, 0.02), k.pick(FABRICS), 0.85), "vc.matte", { p: [cx + k.range(-0.015, 0.015), py + ph / 2, bz], r: [0, k.range(-0.04, 0.04), 0] });
              py += ph;
            }
            continue;
          }
          const r = k.range(0.068, 0.076);
          for (let q = 0; q < 3; q++) roll(k, cx - 2 * r - 0.01 + q * (2 * r + 0.01), cy + r, bz + k.range(-0.02, 0.03), r, bDepth - 0.04, k.pick(FABRICS));
          for (let q = 0; q < 2; q++) roll(k, cx - r - 5e-3 + q * (2 * r + 0.01), cy + r + 1.75 * r, bz + k.range(-0.02, 0.03), r, bDepth - 0.04, k.pick(FABRICS));
        }
      k.spotList("bolts", boltPts);
      k.asset("signboard", { p: [(bx0 + bx1) / 2, y0 + rows * rh + 0.12, back + 0.02] }, { variant: "fascia", params: { text: "BESPOKE TAILORING" }, state: { lit: 1 } });
      const lampP = pendant(k, tx - 0.5, tz, H, 0.95);
      pendant(k, tx + 0.5, tz, H, 0.95);
      k.lamp([tx, lampP[1], tz], 16763274, 5.5, 6, 1.6);
      const sx = L + 0.33;
      const sz = -0.75;
      k.geo(rbox(0.6, 0.04, 1.15, 0.01), "wood.mid", { p: [sx, 0.76, sz] });
      k.geo(rbox(0.5, 0.12, 0.4, 0.01), "wood.dark", { p: [sx, 0.68, sz + 0.3] });
      for (const dz of [-0.48, 0.48]) {
        k.geo(rbox(0.5, 0.05, 0.05, 0.01), "metal.iron", { p: [sx, 0.05, sz + dz] });
        k.geo(rod([sx - 0.2, 0.06, sz + dz], [sx - 0.05, 0.72, sz + dz], 0.018, 0.018, 6), "metal.iron");
        k.geo(rod([sx + 0.2, 0.06, sz + dz], [sx + 0.05, 0.72, sz + dz], 0.018, 0.018, 6), "metal.iron");
        k.geo(new CylinderGeometry(0.12, 0.12, 0.02, 16, 1, true), "metal.iron", { p: [sx, 0.38, sz + dz], r: [PI / 2, 0, 0] });
      }
      k.geo(rbox(0.36, 0.02, 0.6, 6e-3), "metal.iron", { p: [sx + 0.05, 0.1, sz], r: [0, 0, 0.15] });
      const mach = k.asset("sewingMachine", { p: [sx, 0.78, sz - 0.1], ry: PI / 2 }, { variant: "vintage", state: { fabric: 1 } });
      mach?.updateMatrixWorld(true);
      const nd = mach && anchorPosition(mach, "needle");
      k.spot("sewing", nd ? [nd.x, nd.y, nd.z] : [sx, 0.9, sz]);
      k.asset("chair", { p: [sx + 0.62, 0, sz - 0.05], ry: -PI / 2 + 0.25 }, { variant: "wood" });
      k.asset("tableLamp", { p: [sx - 0.1, 0.78, sz + 0.35], ry: PI / 2 + 0.4 }, { variant: "desk", state: { on: 1 } });
      const tz0 = sz - 0.55;
      k.geo(rbox(0.03, 0.75, 1.1, 0.01), "wood.light", { p: [L + 0.02, 1.62, sz] });
      for (let r = 0; r < 5; r++)
        for (let c = 0; c < 9; c++) {
          const z = tz0 + 0.1 + c * 0.112;
          const y = 1.33 + r * 0.14;
          k.geo(new CylinderGeometry(4e-3, 4e-3, 0.07, 4), "wood.dark", { p: [L + 0.06, y, z], r: [0, 0, PI / 2] });
          k.geo(vc(new CylinderGeometry(0.022, 0.022, 0.05, 10), k.pick(FABRICS), 0.75, 1), "vc.satin", { p: [L + 0.075, y + 0.03, z] });
        }
      const cbx = -2.4;
      const cbz = back + 1.2;
      k.geo(rbox(0.05, 2.25, cbz - back, 0.01), "wood.dark", { p: [cbx, 1.125, (back + cbz) / 2] });
      for (const py of [0.5, 1.45]) k.geo(rbox(0.07, py < 1 ? 0.7 : 1, cbz - back - 0.3, 0.01), "wood.mid", { p: [cbx + 0.01, py, (back + cbz) / 2] });
      k.geo(rod([L, 2.2, cbz], [cbx, 2.2, cbz], 0.012, 0.012, 8), "metal.brass");
      cloth(k.b.at({ p: [(L + cbx) / 2 - 0.05, 2.17, cbz] }), { w: 0.95, h: 2.05, look: "fabric.velvet", wave: 0.05, waves: 7, seed: 4, res: [20, 10] });
      k.asset("frame", { p: [L + 5e-3, 1.3, back + 0.6], ry: PI / 2 }, { variant: "mirror" });
      rail(k, R - 0.45, -2.75, -1.35, 1.72);
      const rackPts = [];
      for (let i = 0; i < 9; i++) {
        const z = -2.65 + i * 0.15;
        rackPts.push([R - 0.45, 1.72, z]);
        if (i % 3 !== 1) jacket(k, [R - 0.45, 1.72, z], k.pick([2042436, 3882822, 5922662, 2899548, 7031346, 8025190]), k.range(-0.08, 0.08));
      }
      k.instances("garment", [1, 4, 7].map((i) => ({ p: [R - 0.45, 1.7 - 0.74, -2.65 + i * 0.15] })), { variant: "shirt", slots: { cloth: 15659252 } });
      k.spotList("rack", rackPts);
      const wz = -0.25;
      const wb = k.b.at({ p: [R - 0.01, 0.55, wz], r: [0, -PI / 2, 0] });
      windowFrame(wb, { w: 1.9, h: 1.95, look: "wood.painted", glass: colorMat(14478591, "glow"), sill: "wood.mid" });
      k.geo(rbox(0.75, 0.3, 1.5, 0.02), "wood.dark", { p: [R - 0.42, 0.15, wz] });
      k.geo(rbox(0.77, 0.03, 1.52, 0.01), "metal.brass", { p: [R - 0.42, 0.31, wz] });
      k.asset("mannequin", { p: [R - 0.45, 0.32, wz - 0.3], ry: -PI / 2 - 0.5 }, { variant: "full" });
      k.asset("hat", { p: [R - 0.4, 0.32, wz + 0.45], ry: 0.5 }, { variant: "fedora" });
      k.asset("curtains", { p: [R - 0.12, 0.1, wz], ry: -PI / 2 }, { variant: "window", state: { open: 0.85 } });
      k.lamp([R - 0.9, 1.3, wz], 15003647, 3, 6, 1.5);
      const ctr = k.asset("shopCounter", { p: [2.3, 0, 1.45] }, { variant: "short" });
      ctr?.updateMatrixWorld(true);
      const reg = ctr && anchorPosition(ctr, "register");
      const regP = reg ? [reg.x, reg.y, reg.z] : [2.1, 0.95, 1.37];
      k.asset("cashRegister", { p: regP, ry: PI }, { variant: "retro" });
      k.spot("till", regP);
      k.spot("counter", [2.6, 0.95, 1.45]);
      foldStack(k, [2.65, 0.95, 1.45], 3, 0.28, 0.22);
      k.asset("shoppingBag", { p: [2.75, 0.95, 1.3], ry: -0.3 }, { variant: "paper" });
      const dx = 0.95;
      k.geo(new BoxGeometry(1, 2.15, 0.06), "wood.dark", { p: [dx, 1.075, front - 0.02] });
      k.geo(new BoxGeometry(0.8, 1, 0.02), colorMat(11125464, "glow"), { p: [dx, 1.55, front - 0.05] });
      for (const gy of [1.3, 1.8]) k.geo(new BoxGeometry(0.8, 0.03, 0.03), "wood.dark", { p: [dx, gy, front - 0.06] });
      for (const ox2 of [-0.55, 0.55]) k.geo(rbox(0.1, 2.3, 0.1, 0.01), "wood.painted", { p: [dx + ox2, 1.15, front - 0.05] });
      k.geo(rbox(1.2, 0.12, 0.1, 0.01), "wood.painted", { p: [dx, 2.3, front - 0.05] });
      k.geo(new SphereGeometry(0.03, 8, 6), "metal.brass", { p: [dx - 0.38, 1, front - 0.08] });
      k.asset("signboard", { p: [dx, 1.38, front - 0.075], ry: PI }, { variant: "neon", scale: 0.7, params: { text: "OPEN" }, state: { lit: 1 } });
      k.asset("bench", { p: [-0.75, 0, front - 0.22], ry: PI }, { variant: "plain" });
      k.asset("frame", { p: [-2.9, 0.75, front - 5e-3], ry: PI }, { variant: "mirror" });
      k.spot("door", [dx, 0, front - 0.2]);
      k.spotList("queue", [[dx - 0.1, 0, front - 0.75], [dx - 0.75, 0, front - 0.6], [dx - 1.35, 0, front - 0.5]]);
      for (const y of [1.1, 1.5, 1.9]) {
        k.geo(rbox(1.2, 0.03, 0.32, 6e-3), "wood.dark", { p: [-0.75, y, front - 0.16] });
        for (let q = 0; q < 3; q++) foldStack(k, [-1.15 + q * 0.4, y + 0.015, front - 0.17], 3 + (q + Math.round(y * 10)) % 3);
      }
      k.asset("housePlant", { p: [R - 0.35, 0, front - 0.35] }, { variant: "snake" });
      k.spot("ui", [tx + 1.45, 1.55, tz + 0.2]);
      k.env({ sky: 16773336, horizon: 15785152, ground: 5913126, background: 1976868, fog: null, ibl: 0.45 });
      k.hemi(16773338, 4864554, 0.7);
      k.sun(16773336, 1.3, [0.7, 1, 0.3], { span: 5 });
      if (k.density > 0.5) k.lamp([F[0], 2.4, F[2] + 0.4], 16766624, 4, 5, 1.6);
    }
  }
};
export {
  tailorShop
};
