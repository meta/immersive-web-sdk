/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BufferAttribute } from "@iwsdk/core";
import { aim, basis, gripRot } from "../builder.js";
import { box, lathe, noise3, rbox, rng, rod } from "../core.js";
import { blob, cbox, cyl, extrude, roundShape, sphere, surface, sweep, torus } from "../geo.js";
import { isToken, tint, tokenColor } from "../look.js";
import { dial, dialAngle, labelPlate } from "../parts/controls.js";
import { handle } from "../parts/handle.js";
import { foliage, fruit } from "../parts/nature.js";
import { plank, post } from "../parts/structure.js";
import { vessel } from "../parts/vessel.js";
function crate(b, w, h, d, look, seed) {
  const t = 0.012;
  const shade = (g, k2) => tint(g, () => 0.86 + 0.14 * ((Math.sin(seed * 7.1 + k2 * 3.7) + 1) / 2));
  b.add(shade(cbox(w, t, d, 4e-3), 0), look, { p: [0, t / 2, 0] });
  const slat = h * 0.4;
  let k = 1;
  for (const y of [t + slat / 2, h - slat / 2]) {
    for (const s of [-1, 1]) {
      b.add(shade(cbox(w, slat, t, 4e-3), k++), look, { p: [0, y, s * (d - t) / 2] });
      b.add(shade(cbox(t, slat, d - 2 * t, 4e-3), k++), look, { p: [s * (w - t) / 2, y, 0] });
    }
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cbox(0.02, h, 0.02, 5e-3), look, { p: [sx * (w - 0.02) / 2, h / 2, sz * (d - 0.02) / 2] });
}
function fruitPile(b, kind, w, d, y0, seed, r) {
  const rnd = rng(seed);
  const fr = r ?? (kind === "lemon" || kind === "lime" ? 0.036 : kind === "orange" ? 0.044 : 0.042);
  const nx = Math.max(2, Math.floor(w / (fr * 2.05)));
  const nz = Math.max(2, Math.floor(d / (fr * 2.05)));
  for (let layer = 0; layer < 2; layer++) {
    for (let i = 0; i < nx - layer; i++)
      for (let j = 0; j < nz - layer; j++) {
        const x = -w / 2 + fr * 1.05 + (i + layer * 0.5) * ((w - fr * 2.1) / Math.max(1, nx - 1));
        const z = -d / 2 + fr * 1.05 + (j + layer * 0.5) * ((d - fr * 2.1) / Math.max(1, nz - 1));
        if (layer === 1 && (Math.abs(x) > w * 0.3 || Math.abs(z) > d * 0.25)) continue;
        fruit(b.at({ p: [x + (rnd() - 0.5) * fr * 0.3, y0 + layer * fr * 1.3, z + (rnd() - 0.5) * fr * 0.3], r: [(rnd() - 0.5) * 0.6, rnd() * 6.28, (rnd() - 0.5) * 0.6] }), {
          kind,
          r: fr * (0.92 + rnd() * 0.16),
          seed: seed + i * 13 + j * 7 + layer,
          seg: 6,
          detail: layer === 1
        });
      }
  }
}
const market = {
  cashTin: {
    desc: "Cash tin, 25 cm: painted steel box with a hinged lid, carry handle and lock; black tray with coin cups (stacks of coins) and a note bin",
    category: "shop",
    tags: ["cash", "money", "till", "coins", "notes", "payment", "market", "box"],
    slots: { body: "paint.secondary", tray: "plastic.dark", metal: "metal.chrome", gold: "metal.brass", silver: "metal.steel", notes: "paper.money" },
    anchors: ["inside", "hinge", "grip", "slot0", "slot5"],
    budget: "medium",
    states: {
      open: {
        desc: "lid open 0..1",
        default: 1,
        range: [0, 1],
        apply: (obj, v) => {
          const l = obj.getObjectByName("lid");
          if (l) l.rotation.x = -1.92 * Number(v);
        }
      }
    },
    gallery: { closed: { state: { open: 0 } } },
    build(c) {
      const b = c.b;
      const W = 0.25;
      const D = 0.18;
      const H = 0.082;
      const body = c.m("body");
      const outer = roundShape([[-W / 2, -D / 2], [W / 2, -D / 2], [W / 2, D / 2], [-W / 2, D / 2]], 0.014, 4);
      outer.holes.push(roundShape([[-W / 2 + 4e-3, -D / 2 + 4e-3], [W / 2 - 4e-3, -D / 2 + 4e-3], [W / 2 - 4e-3, D / 2 - 4e-3], [-W / 2 + 4e-3, D / 2 - 4e-3]], 0.011, 4));
      b.add(extrude(outer, H - 4e-3, { bevel: 15e-4, bevelSegs: 1 }).rotateX(-Math.PI / 2), body, { p: [0, H / 2, 0] });
      b.add(rbox(W - 2e-3, 6e-3, D - 2e-3, 3e-3), body, { p: [0, 3e-3, 0] });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cyl(8e-3, 3e-3, 10), "rubber.black", { p: [sx * (W / 2 - 0.02), -2e-3, sz * (D / 2 - 0.02)] });
      const tray = c.m("tray");
      const ty = H - 0.03;
      for (const s of [-1, 1]) b.add(rbox(6e-3, 4e-3, D - 0.02, 1e-3), body, { p: [s * (W / 2 - 7e-3), ty - 4e-3, 0] });
      b.add(rbox(W - 0.012, 4e-3, D - 0.012, 2e-3), tray, { p: [0, ty, 0] });
      b.add(rbox(W - 0.012, 0.026, 3e-3, 12e-4), tray, { p: [0, ty + 0.013, -0.01] });
      const cups = 5;
      const cw = (W - 0.012) / cups;
      const cd = D / 2 - 6e-3;
      const cz = D / 4 - 4e-3;
      for (let i = 1; i < cups; i++) b.add(rbox(3e-3, 0.024, cd, 12e-4), tray, { p: [-W / 2 + 6e-3 + i * cw, ty + 0.012, cz] });
      const scoopR = cw / 2 - 15e-4;
      const scoop = surface(12, 1, (u, v) => {
        const a = Math.PI * (1 + u);
        return [Math.cos(a) * scoopR, scoopR + Math.sin(a) * scoopR * 0.85, (v - 0.5) * (cd - 2e-3)];
      }, { flip: true });
      const rnd = c.rnd;
      for (let i = 0; i < cups; i++) {
        const x = -W / 2 + 6e-3 + (i + 0.5) * cw;
        b.add(scoop.clone(), tray, { p: [x, ty + 2e-3, cz] });
        const gold = i % 2 === 0;
        const coin = gold ? c.m("gold") : c.m("silver");
        const cr = 85e-4 + i % 3 * 16e-4;
        const n = 3 + Math.floor(rnd() * 4);
        const floorY = ty + 2e-3 + scoopR * 0.15;
        for (let k = 0; k < n; k++) {
          const z = cz + cd / 2 - 8e-3 - k * 62e-4;
          b.add(cyl(cr, 21e-4, 10).rotateX(Math.PI / 2 - 0.35), coin, { p: [x + (rnd() - 0.5) * 2e-3, floorY + cr * 0.94, z] });
        }
        const m = 2 + Math.floor(rnd() * 4);
        for (let k = 0; k < m; k++) b.add(cyl(cr * 0.92, 21e-4, 10), gold ? c.m("silver") : c.m("gold"), { p: [x + (rnd() - 0.5) * 15e-4, floorY + 1e-3 + k * 22e-4, cz - cd / 2 + 0.013] });
        b.mark(`slot${i}`, [x, ty + 2e-3, cz]);
      }
      for (let i = 0; i < 3; i++) {
        const x = -0.07 + i * 0.07;
        const ang = (rnd() - 0.5) * 0.15;
        const sheets = 5 + i;
        for (let k = 0; k < sheets; k++) {
          const g = box(0.06, 13e-4, 0.068);
          tint(g, () => 0.9 + 0.1 * (k * 37 % 7) / 6);
          b.add(g, c.m("notes"), { p: [x + (rnd() - 0.5) * 3e-3, ty + 28e-4 + k * 17e-4, -0.05 + (rnd() - 0.5) * 3e-3], r: [0, ang + (rnd() - 0.5) * 0.06, 0] });
        }
        b.add(rbox(0.012, 17e-4 * sheets + 12e-4, 0.0695, 6e-4), "paper.white", { p: [x, ty + 2e-3 + 17e-4 * sheets / 2, -0.05], r: [0, ang, 0] });
      }
      b.mark("slot5", [0, ty + 2e-3, -0.05]);
      b.mark("inside", [0, ty + 2e-3, 0]);
      const LW = W + 4e-3;
      const LD = D + 4e-3;
      const LT = 0.016;
      const l = b.part("lid", { p: [0, H, -D / 2 - 2e-3] });
      l.mark("hinge", [0, 0, 0]);
      const skirt = roundShape([[-LW / 2, -LD / 2], [LW / 2, -LD / 2], [LW / 2, LD / 2], [-LW / 2, LD / 2]], 0.016, 4);
      skirt.holes.push(roundShape([[-LW / 2 + 3e-3, -LD / 2 + 3e-3], [LW / 2 - 3e-3, -LD / 2 + 3e-3], [LW / 2 - 3e-3, LD / 2 - 3e-3], [-LW / 2 + 3e-3, LD / 2 - 3e-3]], 0.013, 4));
      l.add(extrude(skirt, LT - 4e-3, { bevel: 15e-4, bevelSegs: 1 }).rotateX(-Math.PI / 2), body, { p: [0, (LT - 4e-3) / 2 + 15e-4, LD / 2] });
      l.add(rbox(LW - 1e-3, 4e-3, LD - 1e-3, 19e-4), body, { p: [0, LT - 2e-3, LD / 2] });
      l.add(tint(rbox(LW * 0.78, 4e-3, LD * 0.66, 18e-4), () => 0.94), body, { p: [0, LT + 12e-4, LD / 2] });
      const lip = roundShape([[-W / 2 + 55e-4, -D / 2 + 55e-4], [W / 2 - 55e-4, -D / 2 + 55e-4], [W / 2 - 55e-4, D / 2 - 55e-4], [-W / 2 + 55e-4, D / 2 - 55e-4]], 9e-3, 4);
      lip.holes.push(roundShape([[-W / 2 + 85e-4, -D / 2 + 85e-4], [W / 2 - 85e-4, -D / 2 + 85e-4], [W / 2 - 85e-4, D / 2 - 85e-4], [-W / 2 + 85e-4, D / 2 - 85e-4]], 7e-3, 4));
      l.add(tint(extrude(lip, 8e-3, { bevel: 8e-4, bevelSegs: 1 }), () => 0.85).rotateX(-Math.PI / 2), body, { p: [0, LT - 4e-3 - 4e-3 - 1e-3, LD / 2] });
      l.add(tint(rbox(LW * 0.7, 2e-3, LD * 0.58, 9e-4), () => 0.88), body, { p: [0, LT - 45e-4, LD / 2] });
      handle(l.at({ p: [0, LT + 78e-4, LD / 2 - 4e-3], r: [Math.PI / 2 - 0.12, 0, 0] }), { type: "arch", span: 0.11, rise: 0.018, r: 58e-4, look: c.m("tray"), accent: c.m("metal") });
      for (const s of [-1, 1]) {
        l.add(rbox(0.014, 4e-3, 0.014, 15e-4), c.m("metal"), { p: [s * 0.055, LT + 42e-4, LD / 2 - 4e-3] });
        l.add(sphere(42e-4, 10, 6), c.m("metal"), { p: [s * 0.055, LT + 75e-4, LD / 2 - 4e-3] });
      }
      l.add(cyl(8e-3, 4e-3, 14).rotateX(Math.PI / 2), c.m("metal"), { p: [0, LT * 0.45, LD + 15e-4] });
      l.add(rbox(16e-4, 6e-3, 2e-3, 5e-4), "ink", { p: [0, LT * 0.45, LD + 55e-4] });
      for (const s of [-1, 1]) {
        const hx = s * 0.075;
        b.add(cyl(35e-4, 0.032, 12).rotateZ(Math.PI / 2), c.m("metal"), { p: [hx, H, -D / 2 - 35e-4] });
        b.add(rbox(0.03, 0.016, 16e-4, 6e-4), c.m("metal"), { p: [hx, H - 9e-3, -D / 2 - 8e-4] });
        l.add(rbox(0.03, 0.011, 16e-4, 6e-4), c.m("metal"), { p: [hx, 65e-4, -8e-4] });
        for (const dx of [-9e-3, 9e-3]) {
          b.add(cyl(18e-4, 12e-4, 8).rotateX(Math.PI / 2), c.m("metal"), { p: [hx + dx, H - 0.011, -D / 2 - 18e-4] });
          l.add(cyl(18e-4, 12e-4, 8).rotateX(Math.PI / 2), c.m("metal"), { p: [hx + dx, 75e-4, -18e-4] });
        }
      }
    }
  },
  hangingScale: {
    desc: "Hanging market scale, 0.8 m: hook, enamel dial housing with a 0-10 kg face and needle, chains and a steel pan",
    category: "shop",
    tags: ["scale", "weigh", "market", "grocery", "produce", "balance", "kg"],
    slots: { body: "paint.primary", face: "paint.white", pan: "metal.brushed", metal: "metal.steel", needle: "paint.dark" },
    anchors: ["inside", "needle"],
    budget: "medium",
    states: {
      weight: {
        desc: "kilograms on the pan (0..10) -> needle angle, spring stretch and the produce load shown in the pan",
        default: 0,
        range: [0, 10],
        apply: (obj, v) => {
          var _a;
          const kg = Number(v);
          const n = obj.getObjectByName("needle");
          if (n) n.rotation.z = dialAngle(kg / 10, n.userData.sweep ?? Math.PI * 1.5);
          const h = obj.getObjectByName("hanger");
          if (h) h.position.y = ((_a = h.userData).y0 ?? (_a.y0 = h.position.y)) - 22e-4 * kg;
          const l = obj.getObjectByName("load");
          if (l) l.visible = kg > 0.2;
        }
      }
    },
    gallery: { weighing: { state: { weight: 3.5 } } },
    build(c) {
      const b = c.b;
      const metal = c.m("metal");
      const yc = 0.56;
      const R = 0.105;
      const d = 0.055;
      b.add(lathe([[0, -d / 2], [R * 0.94, -d / 2], [R, -d / 2 + 0.012], [R, d / 2 - 0.01], [R * 0.95, d / 2], [0, d / 2]], 28, 40).rotateX(Math.PI / 2), c.m("body"), { p: [0, yc, 0] });
      b.add(torus(R * 0.965, 75e-4, 5, 28), c.m("body"), { p: [0, yc, d / 2] });
      dial(b.at({ p: [0, yc, d / 2 - 1e-3] }), { r: R * 0.9, look: c.m("face"), rim: metal, needle: c.m("needle"), ticks: 10, zones: [[0.8, 1, "paint.primary"]], name: "needle" });
      labelPlate(b.at({ p: [0, yc - R * 0.42, d / 2 + 4e-3] }), { w: 0.05, h: 0.022, text: "kg", plate: false, bg: c.slot("face"), fg: "ink" });
      b.add(rod([0, yc + R - 4e-3, 0], [0, yc + R + 0.03, 0], 8e-3), metal);
      b.add(torus(0.018, 45e-4, 6, 16), metal, { p: [0, yc + R + 0.05, 0] });
      b.add(
        sweep(
          [
            [0, yc + R + 0.066, 0],
            [0, yc + R + 0.11, 0],
            [0, yc + R + 0.15, 0.012],
            [0, yc + R + 0.16, 0.04],
            [0, yc + R + 0.14, 0.058],
            [0, yc + R + 0.115, 0.05]
          ],
          5e-3,
          { seg: 14, radial: 8, caps: "round" }
        ),
        metal
      );
      b.mark("hang", [0, yc + R + 0.16, 0.035]);
      const hg = b.part("hanger");
      const eyeY = yc - R - 0.03;
      hg.add(rod([0, yc - R + 0.03, 0], [0, eyeY + 0.012, 0], 7e-3), metal);
      hg.add(torus(0.014, 4e-3, 8, 18), metal, { p: [0, eyeY, 0], r: [0, Math.PI / 2, 0] });
      vessel(hg, { profile: "pan", h: 0.045, r: 0.16, wall: 3e-3, look: c.m("pan"), lip: "roll", seg: 20 });
      const link = 0.046;
      const wire = 37e-4;
      const proto = torus(link * 0.28, wire, 5, 6).scale(1, (link * 0.5 - wire) / (link * 0.28), 1).rotateX(Math.PI / 2);
      for (let i = 0; i < 3; i++) {
        const a = i / 3 * Math.PI * 2 + Math.PI / 2;
        const rx = Math.cos(a);
        const rz = Math.sin(a);
        const lug = [rx * 0.166, 0.05, rz * 0.166];
        hg.add(torus(7e-3, 26e-4, 6, 12), metal, { p: lug, r: [0, -a, 0] });
        hg.add(rbox(0.012, 0.016, 4e-3, 15e-4).rotateY(Math.PI / 2 - a), metal, { p: [rx * 0.161, 0.041, rz * 0.161] });
        const A = [rx * 8e-3, eyeY - 0.012, rz * 8e-3];
        const B = [lug[0], lug[1] + 6e-3, lug[2]];
        const dir = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
        const len = Math.hypot(...dir);
        const nl = Math.max(2, Math.floor(len / (link - wire * 2.2)));
        const rot = aim(dir, [rx, 0, rz]);
        for (let k = 0; k < nl; k++) {
          const t = (k + 0.5) / nl;
          const g = proto.clone();
          if (k % 2) g.rotateZ(Math.PI / 2);
          hg.add(g, metal, { p: [A[0] + dir[0] * t, A[1] + dir[1] * t, A[2] + dir[2] * t], r: rot });
        }
      }
      proto.dispose();
      const load = hg.part("load");
      const spots = [[0, 0, 0], [0.07, 0, 0.025], [-0.065, 0, 0.03], [0.01, 0, -0.07]];
      spots.forEach(([x, y, z], i) => {
        fruit(load.at({ p: [x, 4e-3 + y, z], r: [i % 2 * 0.4, i * 1.3, i % 3 * 0.2] }), { kind: "tomato", r: 0.037, seed: 11 + i, seg: 8 });
      });
    }
  },
  paperBag: {
    desc: "Kraft paper grocery bag, 0.28 x 0.4 m: crisp folded box shape with gusset creases, gentle wrinkles and a printed band; groceries (baguette, celery, fruit), empty, or a shopping bag with twisted handles",
    category: "shop",
    tags: ["bag", "paper", "grocery", "shopping", "market", "takeaway", "produce"],
    variants: ["groceries", "empty", "handles"],
    slots: { paper: "paper.kraft", handles: "paper.kraft" },
    anchors: ["inside", "top", "grip"],
    gallery: { handles: { variant: "handles" } },
    build(c) {
      const b = c.b;
      const W = 0.28;
      const D = 0.17;
      const H = c.variant === "handles" ? 0.33 : 0.4;
      const a = W / 2;
      const d2 = D / 2;
      const paper = c.m("paper");
      const seed = c.seed;
      const nF = 10;
      const nS = 6;
      const NU = 2 * (nF + nS);
      const rim = (u, y, inset) => {
        let k = u * NU;
        const side = k < nF ? 0 : k < nF + nS ? 1 : k < 2 * nF + nS ? 2 : 3;
        k -= side === 0 ? 0 : side === 1 ? nF : side === 2 ? nF + nS : 2 * nF + nS;
        const s = k / (side % 2 === 0 ? nF : nS);
        const v = y / H;
        const along = side % 2 === 0 ? W : D;
        const edge = Math.min(s, 1 - s) * along;
        const fade = Math.min(1, edge / 0.03);
        let x;
        let z;
        let nx = 0;
        let nz = 0;
        if (side === 0) [x, z, nz] = [-a + s * W, d2, 1];
        else if (side === 2) [x, z, nz] = [a - s * W, -d2, -1];
        else {
          const fold = (6e-3 + 0.012 * v * v) * (1 - Math.abs(2 * s - 1));
          const sx = side === 1 ? 1 : -1;
          [x, z, nx] = [sx * (a - fold), side === 1 ? d2 - s * D : -d2 + s * D, sx];
        }
        const w = (noise3(x * 7 + 3, y * 6, z * 7, seed) - 0.5) * 7e-3 * (0.3 + 0.7 * v) * fade;
        return [(x + nx * w) * (1 - inset / a), y, (z + nz * w) * (1 - inset / d2)];
      };
      const crease = (u) => {
        const k = u * NU % 1;
        const side = Math.floor(u * NU);
        return side >= nF && side < nF + nS && Math.abs(side - nF - nS / 2 + 0.5) < 0.6 && Math.abs(k - 0.5) > 0.3 ? 0.88 : 1;
      };
      const wall = (y0, y1, rows, look, inset, flip, shade) => {
        const g = surface(NU, rows, (u, v) => rim(u, y0 + (y1 - y0) * v, inset), { closedU: true, flip });
        const cols = NU;
        const pos = g.getAttribute("position");
        const col = new Float32Array(pos.count * 3);
        for (let i = 0; i < pos.count; i++) {
          const f = shade(i % cols / cols, pos.getY(i));
          col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = f;
        }
        g.setAttribute("color", new BufferAttribute(col, 3));
        b.add(g, look);
      };
      const outShade = (u, y) => (0.86 + 0.14 * Math.min(1, y / H)) * crease(u) * (Math.abs(y - 0.035) < 4e-3 ? 0.9 : 1);
      const bandY0 = H * 0.78;
      const bandY1 = H * 0.84;
      wall(0, bandY0, 8, paper, 0, false, outShade);
      wall(bandY0, bandY1, 1, "paper.white", 0, false, () => 1);
      wall(bandY1, H, 2, paper, 0, false, outShade);
      wall(4e-3, H, 5, paper, 16e-4, true, (_u, y) => 0.5 + 0.38 * Math.min(1, y / H));
      b.add(surface(NU, 1, (u, v) => rim(u, H, v * 16e-4), { closedU: true }), paper);
      b.add(tint(rbox(W - 4e-3, 4e-3, D - 4e-3, 15e-4), (_x, y) => y > 0 ? 0.5 : 0.8), paper, { p: [0, 2e-3, 0] });
      b.mark("inside", [0, 4e-3, 0]);
      b.mark("top", [0, H, 0]);
      if (c.variant === "handles") {
        for (const s of [-1, 1]) {
          const pts = [];
          for (let i = 0; i <= 12; i++) {
            const t = i / 12;
            const lift = Math.sin(Math.PI * t);
            pts.push([(t - 0.5) * W * 0.44 * (1 - 0.15 * lift), H - 0.045 + lift * 0.135, s * (d2 - 6e-3 + lift * 0.012)]);
          }
          const cord = sweep(pts, 55e-4, { seg: 30, radial: 8, caps: true });
          tint(cord, (x, y, z) => Math.sin(Math.atan2(y - H, z - s * d2) * 2 + x * 900) > 0.2 ? 0.8 : 1);
          b.add(cord, c.m("handles"));
          b.add(tint(box(W * 0.62, 0.05, 12e-4), () => 0.82), paper, { p: [0, H - 0.04, s * (d2 - 28e-4)] });
        }
        b.mark("grip", [0, H + 0.09, 0], gripRot([1, 0, 0], [0, -1, 0]));
        return;
      }
      b.mark("grip", [0, H - 0.03, d2], gripRot([1, 0, 0], [0, 0, -1]));
      if (c.variant === "groceries") {
        const bread = sweep(
          [
            [-0.06, 0.08, -0.03],
            [-0.04, 0.3, -0.035],
            [-0.02, 0.52, -0.03]
          ],
          (t) => 0.028 * (1 - 0.3 * Math.pow(Math.abs(2 * t - 1), 4)),
          { seg: 14, radial: 10, caps: "round" }
        );
        tint(bread, (_x, y) => Math.sin(y * 70) > 0.75 ? 0.82 : 1);
        b.add(bread, "food.bread");
        const fill = blob([W / 2 - 0.016, 0.045, d2 - 0.014], { seed: seed + 5, amp: 0.15, detail: 2, smoothDeg: 50 });
        tint(fill, () => 0.72);
        b.add(fill, paper, { p: [0, H - 0.085, 0] });
        for (let i = 0; i < 5; i++) {
          const ox = 0.055 + i % 3 * 0.018;
          const oz = -0.02 + Math.floor(i / 2) * 0.02;
          const lean = (i - 2) * 0.012;
          const top = [ox + lean * 2.2, H + 0.1 + i % 2 * 0.02, oz + lean];
          const st = sweep([[ox, H - 0.1, oz], [ox + lean, H + 0.02, oz + lean * 0.5], top], (t) => 75e-4 * (1 - 0.35 * t), { seg: 8, radial: 8, caps: true });
          tint(st, (x, _y, z) => 0.78 + 0.22 * Math.abs(Math.sin(Math.atan2(z - oz, x - ox) * 3)));
          b.add(st, "food.greens");
          b.add(blob([0.02, 0.016, 0.018], { seed: seed + 20 + i, amp: 0.3, detail: 2, smoothDeg: 70 }), "food.greens", { p: [top[0], top[1] + 8e-3, top[2]] });
        }
        fruit(b.at({ p: [0, H - 0.03, 0.045], r: [0.3, 0.5, 0] }), { kind: "apple", r: 0.04 });
        fruit(b.at({ p: [-0.085, H - 0.04, 0.04], r: [-0.2, 0, 0.3] }), { kind: "orange", r: 0.038 });
      }
    }
  },
  marketStall: {
    desc: "Farmers market stall, 2.2 x 2.5 x 1.1 m: plank counter with a sign, striped scalloped awning, string lights, tiered crates of fruit with chalk price tags",
    category: "shop",
    tags: ["market", "stall", "booth", "produce", "fruit", "vendor", "farmers", "street food", "awning"],
    variants: ["fruit", "empty"],
    slots: { awning: "fabric.primary", stripe: "fabric.light", wood: "wood.mid", frame: "wood.dark", top: "wood.light", sign: "paint.white" },
    anchors: ["top", "tier0", "tier1", "label", "shelf0"],
    params: { sign: 'sign text (default "FRESH FRUIT")', prices: "array of 3 price strings for the chalk tags" },
    budget: "large",
    gallery: { empty: { variant: "empty", params: { sign: "OPEN" } }, neonNight: { theme: "neonNight", params: { sign: "NIGHT MARKET" } } },
    build(c) {
      const b = c.b;
      const W = 2;
      const D = 0.7;
      const CH = 0.9;
      const wood = c.m("wood");
      const frame = c.m("frame");
      const fz = D / 2 - 0.035;
      const bz = -D / 2 + 0.035;
      const px = W / 2 - 0.035;
      const backTop = 2.46;
      const frontTop = 2.17;
      const zb0 = bz - 0.06;
      const frontZ = fz + 0.3;
      const yAt = (z) => backTop + (z - zb0) / (frontZ - zb0) * (frontTop - backTop);
      const tilt = Math.atan2(backTop - frontTop, frontZ - zb0);
      for (const s of [-1, 1]) {
        post(b.at({ p: [s * px, 0, fz] }), yAt(fz) - 0.06, [0.07, 0.07], frame);
        post(b.at({ p: [s * px, 0, bz] }), yAt(bz) - 0.06, [0.07, 0.07], frame);
        const z0 = bz - 0.04;
        const z1 = frontZ - 0.01;
        const rl = Math.hypot(z1 - z0, yAt(z0) - yAt(z1));
        b.add(cbox(0.06, 0.05, rl, 8e-3), frame, { p: [s * px, (yAt(z0) + yAt(z1)) / 2 - 0.0375, (z0 + z1) / 2], r: [tilt, 0, 0] });
        for (const [pz, dir] of [[fz, -1], [bz, 1]]) {
          const top2 = yAt(pz) - 0.06;
          b.add(cbox(0.04, 0.04, 0.32, 6e-3), frame, { p: [s * px, top2 - 0.1, pz + dir * 0.1], r: [-dir * Math.PI / 4 + tilt * 0.5, 0, 0] });
          b.add(cbox(0.32, 0.04, 0.04, 6e-3), frame, { p: [s * (px - 0.1), top2 - 0.1, pz], r: [0, 0, s * Math.PI / 4] });
        }
      }
      for (const z of [fz, bz]) b.add(cbox(W + 0.12, 0.05, 0.06, 8e-3), frame, { p: [0, yAt(z) - 0.04 - 0.03 * Math.tan(tilt), z] });
      plank(b.at({ p: [0, CH, 0.01] }), { len: W + 0.12, w: D + 0.1, t: 0.045, look: c.m("top"), seed: 3, top: "top" });
      const n = 11;
      b.add(rbox(W - 0.1, CH - 0.1, 0.02, 4e-3), frame, { p: [0, CH / 2, fz + 2e-3] });
      for (let i = 0; i < n; i++) {
        const x = -W / 2 + 0.07 + (i + 0.5) * (W - 0.14) / n;
        plank(b.at({ p: [x, CH / 2, fz + 0.023], r: basis([0, 1, 0], [0, 0, 1], [1, 0, 0]) }), { len: CH - 0.1, w: (W - 0.14) / n - 9e-3, t: 0.022, look: wood, seed: 10 + i, axis: "x", wear: 0.5 });
      }
      for (const y of [0.05, CH - 0.06]) b.add(rbox(W - 0.06, 0.07, 0.03, 6e-3), frame, { p: [0, y + 0.035, fz + 0.045] });
      for (const s of [-1, 1]) {
        for (let k = 0; k < 4; k++) plank(b.at({ p: [s * (px + 0.04), 0.15 + k * 0.2, 0], r: [0, 0, s * Math.PI / 2] }), { len: D - 0.06, w: 0.19, t: 0.02, look: wood, seed: 30 + k + s, axis: "z" });
      }
      plank(b.at({ p: [0, 0.3, -0.02] }), { len: W - 0.08, w: D - 0.14, t: 0.03, look: wood, seed: 40, top: "shelf0" });
      const signLook = c.slot("sign");
      const dark = typeof signLook === "string" && isToken(signLook) ? tokenColor(signLook).getHSL({ h: 0, s: 0, l: 0 }).l < 0.4 : false;
      labelPlate(b.at({ p: [0, CH * 0.58, fz + 0.06] }), {
        w: 1.05,
        h: 0.26,
        text: c.param("sign", "FRESH FRUIT"),
        bg: signLook,
        fg: dark ? "glow.warm" : "ink",
        plate: frame,
        border: true,
        t: 0.025
      });
      const tube = [];
      for (let i = 0; i < 4; i++) {
        const [x0, y0] = [[-0.55, -0.155], [0.55, -0.155], [0.55, 0.155], [-0.55, 0.155]][i];
        tube.push([x0, CH * 0.58 + y0, fz + 0.068]);
      }
      b.add(sweep(tube, 7e-3, { seg: 8, radial: 6, closed: true, curve: "linear" }), "glow.warm");
      const Wa = W + 0.24;
      const th = 0.01;
      const stripes = 9;
      const per = 4;
      const nu = stripes * per;
      const nv = 6;
      const zAt = (v) => zb0 + (frontZ - zb0) * v;
      const skin = (dy) => (u, v) => [(u - 0.5) * Wa, yAt(zAt(v)) + dy, zAt(v)];
      const striped = (fn, cols, rows, flip, perS = per) => {
        b.add(surface(cols, rows, fn, { flip, keep: (i) => Math.floor(i / perS) % 2 === 0 }), c.m("awning"));
        b.add(surface(cols, rows, fn, { flip, keep: (i) => Math.floor(i / perS) % 2 === 1 }), c.m("stripe"));
      };
      striped(skin(0), nu, nv, true);
      striped(skin(-th), nu, nv, false);
      for (const s of [-1, 1]) b.add(surface(1, nv, (u, v) => [s * Wa / 2, yAt(zAt(v)) - u * th, zAt(v)], { flip: s > 0 }), c.m("awning"));
      striped((u, v) => [(u - 0.5) * Wa, yAt(zb0) - v * th, zb0], nu, 1, false);
      const drop = (len, h, sc, depth, at, out, cols, perS, flipOut) => {
        const hem = (u) => h - depth + depth * Math.sin(Math.PI * (u * sc % 1));
        const fn = (off) => (u, v) => {
          const [x, y, z] = at(u);
          const w = 5e-3 * Math.sin(u * len * 9) * v;
          return [x + out[0] * (off + w), y - v * hem(u), z + out[2] * (off + w)];
        };
        striped(fn(2e-3), cols, 3, flipOut, perS);
        striped(fn(-2e-3), cols, 3, !flipOut, perS);
        const pts = [];
        for (let i = 0; i <= cols; i++) pts.push(fn(0)(i / cols, 1));
        b.add(sweep(pts, 5e-3, { seg: cols, radial: 5, caps: true, curve: "linear" }), frame);
      };
      drop(Wa, 0.24, 9, 0.07, (u) => [(u - 0.5) * Wa, frontTop + 4e-3, frontZ], [0, 0, 1], 54, 6, true);
      for (const s of [-1, 1]) {
        drop(frontZ - zb0, 0.13, 4, 0.045, (u) => [s * Wa / 2, yAt(zAt(u)) + 4e-3, zAt(u)], [s, 0, 0], 24, 3, s < 0);
      }
      const railY = yAt(fz) - 0.06;
      const lights = [];
      for (let i = 0; i <= 16; i++) {
        const t = i / 16;
        lights.push([(t - 0.5) * 2 * (px - 0.05), railY - 0.012 - 0.16 * 4 * t * (1 - t), fz]);
      }
      b.add(sweep(lights, 4e-3, { seg: 32, radial: 5 }), "rubber.black");
      for (let i = 1; i < 16; i += 2) {
        const p = lights[i];
        b.add(cyl(9e-3, 0.02, 8), "plastic.dark", { p: [p[0], p[1] - 0.02, p[2]] });
        b.add(blob([0.024, 0.033, 0.024], { seed: i, amp: 0, detail: 1, smoothDeg: 80 }), "glow.warm", { p: [p[0], p[1] - 0.052, p[2]] });
      }
      b.add(cbox(W - 0.1, 0.01, 0.014, 3e-3), "glow.warm", { p: [0, railY - 5e-3, fz + 0.012] });
      const top = CH + 0.045;
      plank(b.at({ p: [0, top + 0.148, -0.17] }), { len: W - 0.2, w: 0.26, t: 0.025, look: c.m("top"), seed: 44 });
      plank(b.at({ p: [0, top + 0.074, -0.04], r: basis([1, 0, 0], [0, 0, -1], [0, 1, 0]) }), { len: W - 0.2, w: 0.148, t: 0.02, look: wood, seed: 45 });
      for (const s of [-1, 1]) plank(b.at({ p: [s * (W / 2 - 0.1), top + 0.074, -0.17], r: [0, 0, s * Math.PI / 2] }), { len: 0.24, w: 0.148, t: 0.02, look: wood, seed: 46 + s, axis: "z" });
      b.mark("tier0", [0, top, 0.12]);
      b.mark("tier1", [0, top + 0.1725, -0.17]);
      if (c.variant === "empty") {
        crate(b.at({ p: [-0.45, top + 0.1725, -0.17], r: [0, 0.06, 0] }), 0.55, 0.13, 0.24, wood, 71);
        crate(b.at({ p: [0.4, top + 0.1725, -0.17], r: [0, -0.04, 0] }), 0.55, 0.13, 0.24, wood, 72);
        crate(b.at({ p: [0.62, top, 0.12], r: [0, 0.1, 0] }), 0.5, 0.13, 0.32, wood, 73);
        crate(b.at({ p: [0.6, top + 0.13, 0.12], r: [0, -0.05, 0] }), 0.5, 0.13, 0.32, wood, 74);
        return;
      }
      const kinds = ["apple", "orange", "lemon"];
      const prices = c.param("prices", ["1.20", "0.90", "2 for 1"]);
      kinds.forEach((kind, i) => {
        const x = (i - 1) * 0.6;
        const cr = b.at({ p: [x, top + 0.035, 0.116], r: [0.22, 0, 0] });
        crate(cr, 0.5, 0.13, 0.32, wood, 50 + i);
        fruitPile(cr, kind, 0.46, 0.28, 0.045, 60 + i * 11);
        const tag = b.at({ p: [x + 0.17, top + 0.25, 0.22], r: [-0.25, 0, 0] });
        tag.add(rod([0, -0.16, -0.02], [0, -0.02, 0], 4e-3), c.m("top"));
        labelPlate(tag, { w: 0.14, h: 0.085, text: prices[i] ?? "", bg: "paint.dark", fg: "#f4f1ea", plate: c.m("top"), t: 0.01 });
      });
      b.add(rbox(1.3, 0.036, 0.04, 6e-3), wood, { p: [0, top + 0.1725 + 0.018, -0.27] });
      const back = ["appleGreen", "pear"];
      back.forEach((kind, i) => {
        const x = (i - 0.5) * 0.75;
        const cr = b.at({ p: [x, top + 0.19, -0.17], r: [0.15, 0, 0] });
        crate(cr, 0.55, 0.13, 0.24, wood, 70 + i);
        fruitPile(cr, kind, 0.5, 0.2, 0.045, 80 + i * 7);
      });
      foliage(b.at({ p: [0.8, top + 0.237, -0.18] }), { type: "leafy", r: 0.1, look: "food.greens", seed: 9, anchor: false });
      foliage(b.at({ p: [-0.8, top + 0.232, -0.17] }), { type: "leafy", r: 0.09, look: "foliage.dark", seed: 4, anchor: false });
    }
  }
};
export {
  market
};
