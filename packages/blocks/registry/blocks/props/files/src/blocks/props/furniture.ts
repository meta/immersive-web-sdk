/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, CircleGeometry, IcosahedronGeometry, PlaneGeometry, Shape, SphereGeometry, TorusGeometry } from '@iwsdk/core';
import { box, ext, lathe, mat, P, PAL, PI, polyShape, rbox, rod, rrectShape, tube, xf } from './core.js';
import type { PropDef } from './ctx.js';

const taperLeg = (h: number, r0: number, r1: number) =>
  lathe(
    [
      [0, 0],
      [r1, 0],
      [r1 * 1.08, 0.006],
      [r0, h - 0.01],
      [r0 * 1.04, h],
      [0, h],
    ],
    10,
    40,
  );

export const furniture: Record<string, PropDef> = {
  table: {
    desc: 'Dining / cafe table, 0.75 m high; place items on the top marker.',
    variants: ['square', 'round'],
    parts: ['top'],
    build(o) {
      const r = new P();
      const wood = mat(o.c(PAL.wood), 'satin');
      if (o.variant === 'round') {
        r.add(
          lathe(
            [
              [0, 0.715],
              [0.44, 0.715],
              [0.455, 0.725],
              [0.458, 0.738],
              [0.448, 0.75],
              [0, 0.75],
            ],
            40,
          ),
          wood,
        );
        r.add(
          lathe(
            [
              [0, 0],
              [0.27, 0],
              [0.275, 0.018],
              [0.22, 0.036],
              [0.06, 0.07],
              [0.038, 0.2],
              [0.036, 0.6],
              [0.06, 0.68],
              [0.16, 0.715],
              [0, 0.715],
            ],
            28,
          ),
          mat(PAL.ink, 'satin'),
        );
      } else {
        r.add(rbox(1.2, 0.045, 0.8, 0.014), wood, { p: [0, 0.7275, 0] });
        const dark = mat(PAL.woodD, 'satin');
        for (const x of [-0.52, 0.52]) for (const z of [-0.32, 0.32]) r.add(taperLeg(0.705, 0.03, 0.021), dark, { p: [x, 0, z] });
        for (const z of [-0.33, 0.33]) r.add(rbox(1.0, 0.07, 0.022, 0.006), dark, { p: [0, 0.67, z] });
        for (const x of [-0.53, 0.53]) r.add(rbox(0.022, 0.07, 0.6, 0.006), dark, { p: [x, 0.67, 0] });
      }
      r.mark('top', [0, 0.75, 0]);
      return r;
    },
  },

  desk: {
    desc: 'Office desk with a drawer pedestal, 1.4 x 0.75 x 0.7 m.',
    parts: ['top', 'drawer0', 'drawer1', 'drawer2'],
    build(o) {
      const r = new P();
      const top = mat(PAL.woodL, 'satin');
      const body = mat(PAL.cream, 'satin');
      const accent = mat(o.c(PAL.teal), 'satin');
      const steel = mat(PAL.steel, 'metal');
      r.add(rbox(1.4, 0.04, 0.7, 0.012), top, { p: [0, 0.73, 0] });
      r.add(rbox(0.04, 0.71, 0.64, 0.01), body, { p: [-0.66, 0.355, 0] });
      r.add(rbox(0.42, 0.71, 0.64, 0.012), body, { p: [0.47, 0.355, 0] });
      r.add(rbox(0.9, 0.32, 0.02, 0.006), body, { p: [-0.2, 0.52, -0.27] });
      for (let i = 0; i < 3; i++) {
        const d = r.sub(`drawer${i}`, { p: [0.47, 0.13 + i * 0.22, 0.32] });
        d.add(rbox(0.38, 0.2, 0.024, 0.008), accent, { p: [0, 0, 0.012] });
        d.add(rbox(0.14, 0.016, 0.016, 0.007), steel, { p: [0, 0.05, 0.032] });
      }
      r.mark('top', [0, 0.75, 0]);
      return r;
    },
  },

  counter: {
    desc: 'Shop / bar counter 1.6 x 1.0 x 0.6 m with a wood top; customer side faces +Z.',
    parts: ['top'],
    build(o) {
      const r = new P();
      const body = mat(o.c(PAL.cream), 'satin');
      const slat = mat(PAL.woodL, 'satin');
      const topM = mat(PAL.woodD, 'satin');
      r.add(rbox(1.54, 0.08, 0.5, 0.01), mat(PAL.ink, 'matte'), { p: [0, 0.04, 0] });
      r.add(rbox(1.6, 0.88, 0.56, 0.02), body, { p: [0, 0.52, 0] });
      for (let i = 0; i < 11; i++) r.add(rbox(0.12, 0.7, 0.02, 0.008), slat, { p: [-0.7 + i * 0.14, 0.5, 0.285] });
      r.add(rbox(1.5, 0.04, 0.03, 0.01), slat, { p: [0, 0.88, 0.29] });
      r.add(rbox(1.72, 0.05, 0.7, 0.015), topM, { p: [0, 0.975, 0.03] });
      r.mark('top', [0, 1.0, 0.03]);
      return r;
    },
  },

  shelf: {
    desc: 'Bookcase (1.8 m, stocked with books) or a single wall shelf on brackets.',
    variants: ['bookcase', 'wall'],
    parts: ['shelf0', 'shelf1', 'shelf2', 'shelf3', 'shelf4'],
    build(o) {
      const r = new P();
      const wood = mat(o.c(PAL.wood), 'satin');
      if (o.variant === 'wall') {
        r.add(rbox(0.8, 0.03, 0.22, 0.008), wood, { p: [0, 0.165, 0] });
        const iron = mat(PAL.ink, 'satin');
        for (const x of [-0.28, 0.28]) {
          r.add(rbox(0.02, 0.15, 0.02, 0.005), iron, { p: [x, 0.075, -0.1] });
          r.add(rbox(0.02, 0.02, 0.19, 0.005), iron, { p: [x, 0.14, -0.005] });
          r.add(rod([x, 0.02, -0.1], [x, 0.14, 0.06], 0.006, 0.006, 6), iron);
        }
        r.mark('shelf0', [0, 0.18, 0]);
        return r;
      }
      const W = 0.9;
      const H = 1.8;
      const D = 0.32;
      const t = 0.025;
      for (const s of [-1, 1]) r.add(rbox(t, H, D, 0.006), wood, { p: [s * (W / 2 - t / 2), H / 2, 0] });
      r.add(rbox(W + 0.02, t, D + 0.01, 0.008), wood, { p: [0, H - t / 2, 0] });
      r.add(rbox(W - 2 * t, 0.08, D - 0.02, 0.006), wood, { p: [0, 0.04, 0.005] });
      r.add(rbox(W - 2 * t, H - 0.03, 0.01, 0.002), mat(PAL.woodD, 'matte'), { p: [0, H / 2, -D / 2 + 0.006] });
      const levels = [0.08, 0.42, 0.76, 1.1, 1.44];
      for (let i = 1; i < levels.length; i++) r.add(rbox(W - 2 * t, t, D - 0.02, 0.005), wood, { p: [0, levels[i] - t / 2, 0.005] });
      levels.forEach((y, i) => r.mark(`shelf${i}`, [0, y, 0.01]));
      const bookCols = [PAL.red, PAL.navy, PAL.yellow, PAL.teal, PAL.cream, PAL.coral, PAL.leafD, PAL.purple, PAL.orange];
      for (const li of [0, 1, 3]) {
        let x = -W / 2 + t + 0.02;
        const stop = W / 2 - t - 0.04 - o.rnd() * 0.25;
        while (x < stop) {
          const bw = 0.022 + o.rnd() * 0.022;
          const bh = 0.2 + o.rnd() * 0.08;
          const bd = 0.17 + o.rnd() * 0.06;
          const col = bookCols[Math.floor(o.rnd() * bookCols.length)];
          r.add(box(bw, bh, bd), mat(col, 'satin'), { p: [x + bw / 2, levels[li] + bh / 2, 0.02] });
          x += bw + 0.002;
        }
      }
      // a vase and a small stack on the remaining shelves
      r.add(
        lathe(
          [
            [0, 0],
            [0.04, 0],
            [0.06, 0.06],
            [0.05, 0.13],
            [0.03, 0.16],
            [0.034, 0.18],
            [0.028, 0.18],
            [0.024, 0.16],
            [0, 0.16],
          ],
          16,
        ),
        mat(PAL.terracotta, 'gloss'),
        { p: [0.2, levels[2], 0.01] },
      );
      for (let i = 0; i < 3; i++)
        r.add(rbox(0.22 - i * 0.02, 0.035, 0.16, 0.004), mat(bookCols[i + 3], 'satin'), { p: [-0.18, levels[2] + 0.0175 + i * 0.035, 0.01], r: [0, i * 0.12, 0] });
      r.add(new IcosahedronGeometry(0.06, 1), mat(PAL.leaf, 'flat'), { p: [-0.2, levels[4] + 0.08, 0], s: [1, 0.8, 1] });
      r.add(
        lathe(
          [
            [0, 0],
            [0.045, 0],
            [0.055, 0.07],
            [0, 0.07],
          ],
          12,
        ),
        mat(PAL.cream, 'gloss'),
        { p: [-0.2, levels[4], 0] },
      );
      return r;
    },
  },

  stand: {
    desc: 'Market / display stand: angled tray, tiered steps, or a market stall with a striped awning.',
    variants: ['angled', 'tiered', 'market'],
    parts: ['top', 'tier0', 'tier1', 'tier2'],
    build(o) {
      const r = new P();
      const wood = mat(PAL.wood, 'satin');
      const light = mat(PAL.woodL, 'satin');
      const accent = mat(o.c(PAL.teal), 'satin');
      if (o.variant === 'tiered') {
        const tiers = [0.95, 0.65, 0.35];
        tiers.forEach((h, i) => {
          const z = -0.3 + i * 0.3;
          r.add(rbox(1.2, h - 0.03, 0.3, 0.012), accent, { p: [0, (h - 0.03) / 2, z] });
          r.add(rbox(1.24, 0.035, 0.32, 0.01), light, { p: [0, h - 0.0175, z + 0.005] });
          for (let k = 0; k < 3; k++) r.add(rbox(1.21, 0.012, 0.012, 0.004), wood, { p: [0, 0.1 + k * ((h - 0.2) / 2), z + 0.152] });
          r.mark(`tier${i}`, [0, h, z]);
        });
        r.mark('top', [0, 0.95, -0.3]);
        return r;
      }
      const tilt = 0.32;
      const yc = 0.86;
      const D = 0.7;
      const top = r.sub('top', { p: [0, yc, 0], r: [tilt, 0, 0] });
      top.add(rbox(1.2, 0.035, D, 0.01), light);
      top.add(rbox(1.24, 0.1, 0.03, 0.01), accent, { p: [0, 0.035, D / 2] });
      top.add(rbox(1.24, 0.1, 0.03, 0.01), accent, { p: [0, 0.035, -D / 2] });
      for (const s of [-1, 1]) top.add(rbox(0.03, 0.1, D, 0.01), accent, { p: [s * 0.605, 0.035, 0] });
      for (const s of [-0.2, 0.2]) top.add(rbox(0.02, 0.05, D - 0.02, 0.006), wood, { p: [s, 0.03, 0] });
      const dy = Math.sin(tilt) * (D / 2 - 0.04);
      const dz = Math.cos(tilt) * (D / 2 - 0.04);
      for (const x of [-0.56, 0.56]) {
        r.add(rbox(0.05, yc + dy, 0.05, 0.01), wood, { p: [x, (yc + dy) / 2, -dz] });
        r.add(rbox(0.05, yc - dy, 0.05, 0.01), wood, { p: [x, (yc - dy) / 2, dz] });
        r.add(rbox(0.035, 0.035, 2 * dz, 0.008), wood, { p: [x, 0.22, 0] });
      }
      r.add(rbox(1.12, 0.025, 2 * dz, 0.008), light, { p: [0, 0.25, 0] });
      if (o.variant === 'market') {
        const H = 2.1;
        for (const x of [-0.6, 0.6]) {
          r.add(rbox(0.05, H, 0.05, 0.01), wood, { p: [x, H / 2, -dz - 0.03] });
          r.add(rbox(0.04, H - 0.25, 0.04, 0.01), wood, { p: [x, (H - 0.25) / 2, dz + 0.03] });
        }
        const stripeA = mat(o.c(PAL.red), 'satin');
        const stripeB = mat(PAL.cream, 'satin');
        const n = 8;
        const aw = 1.36 / n;
        for (let i = 0; i < n; i++) {
          const x = -0.68 + aw * (i + 0.5);
          const m = i % 2 ? stripeB : stripeA;
          r.add(rbox(aw, 0.02, 1.05, 0.006), m, { p: [x, H - 0.12, 0.05], r: [0.24, 0, 0] });
          r.add(new CircleGeometry(aw / 2, 12, PI, PI), m, { p: [x, H - 0.25, 0.58] });
          r.add(new CircleGeometry(aw / 2, 12, 0, PI), m, { p: [x, H - 0.25, 0.579], r: [0, PI, PI] });
          r.add(rbox(aw, 0.1, 0.01, 0.003), m, { p: [x, H - 0.2, 0.58] });
        }
      }
      return r;
    },
  },

  chair: {
    desc: 'Chair facing +Z, seat at 0.45 m (wood with cushion, or office chair).',
    variants: ['wood', 'office'],
    parts: ['seat'],
    build(o) {
      const r = new P();
      if (o.variant === 'office') {
        const cush = mat(o.c(PAL.char), 'cloth');
        const black = mat(PAL.ink, 'satin');
        const steel = mat(PAL.steel, 'metal');
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * PI * 2;
          r.add(rbox(0.3, 0.03, 0.045, 0.012), black, { p: [Math.cos(a) * 0.15, 0.07, Math.sin(a) * 0.15], r: [0, -a, 0] });
          r.add(new SphereGeometry(0.028, 10, 8), black, { p: [Math.cos(a) * 0.29, 0.028, Math.sin(a) * 0.29] });
        }
        r.add(lathe([[0, 0.06], [0.04, 0.06], [0.03, 0.1], [0, 0.1]], 14), black);
        r.add(rod([0, 0.08, 0], [0, 0.42, 0], 0.022, 0.018, 12), steel);
        const seat = r.sub('seat', { p: [0, 0.46, 0] });
        seat.add(rbox(0.5, 0.09, 0.48, 0.04), cush);
        seat.add(rbox(0.36, 0.03, 0.3, 0.01), black, { p: [0, -0.05, 0] });
        r.add(rbox(0.46, 0.52, 0.08, 0.04), cush, { p: [0, 0.86, -0.26], r: [-0.12, 0, 0] });
        r.add(rbox(0.06, 0.32, 0.04, 0.015), black, { p: [0, 0.56, -0.25], r: [-0.1, 0, 0] });
        for (const s of [-1, 1]) {
          r.add(rbox(0.04, 0.18, 0.04, 0.012), black, { p: [s * 0.25, 0.58, -0.02] });
          r.add(rbox(0.07, 0.03, 0.26, 0.014), black, { p: [s * 0.25, 0.68, 0.0] });
        }
        return r;
      }
      const wood = mat(PAL.wood, 'satin');
      const cush = mat(o.c(PAL.coral), 'cloth');
      for (const x of [-0.19, 0.19]) for (const z of [-0.18, 0.18]) r.add(taperLeg(0.43, 0.02, 0.016), wood, { p: [x, 0, z] });
      const seat = r.sub('seat', { p: [0, 0.45, 0] });
      seat.add(rbox(0.45, 0.04, 0.43, 0.012), wood);
      seat.add(rbox(0.4, 0.045, 0.38, 0.02), cush, { p: [0, 0.035, 0.01] });
      for (const x of [-0.19, 0.19]) r.add(rbox(0.035, 0.48, 0.035, 0.01), wood, { p: [x, 0.69, -0.195], r: [-0.08, 0, 0] });
      for (const [y, h] of [
        [0.76, 0.06],
        [0.88, 0.1],
      ])
        r.add(rbox(0.4, h, 0.025, 0.008), wood, { p: [0, y, -0.205 - (y - 0.45) * 0.08], r: [-0.08, 0, 0] });
      return r;
    },
  },

  stool: {
    desc: 'Round stool: bar height (0.75 m) with foot ring, or low (0.45 m).',
    variants: ['bar', 'low'],
    parts: ['seat'],
    build(o) {
      const r = new P();
      const low = o.variant === 'low';
      const H = low ? 0.45 : 0.75;
      const R = low ? 0.17 : 0.19;
      const legs = mat(low ? PAL.wood : PAL.ink, low ? 'satin' : 'metal');
      const seat = r.sub('seat', { p: [0, H - 0.06, 0] });
      seat.add(
        lathe(
          [
            [0, 0],
            [R - 0.02, 0],
            [R, 0.015],
            [R + 0.004, 0.04],
            [R - 0.02, 0.06],
            [0, 0.062],
          ],
          28,
        ),
        mat(o.c(low ? PAL.woodL : PAL.orange), low ? 'satin' : 'cloth'),
      );
      const n = low ? 3 : 4;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * PI * 2 + PI / 4;
        r.add(rod([Math.cos(a) * (R + 0.04), 0, Math.sin(a) * (R + 0.04)], [Math.cos(a) * (R - 0.06), H - 0.06, Math.sin(a) * (R - 0.06)], 0.016, 0.014, 8), legs);
      }
      if (!low) {
        const fy = 0.27;
        const fr = R + 0.04 - (0.1 * fy) / (H - 0.06) - 0.002;
        r.add(new TorusGeometry(fr, 0.009, 6, 32), mat(PAL.steel, 'metal'), { p: [0, fy, 0], r: [PI / 2, 0, 0] });
      }
      return r;
    },
  },

  sofa: {
    desc: 'Two-seat sofa facing +Z, 1.9 m wide, seat at 0.45 m.',
    parts: ['seat'],
    build(o) {
      const r = new P();
      const fab = mat(o.c(PAL.teal), 'cloth');
      const feet = mat(PAL.woodD, 'satin');
      for (const x of [-0.85, 0.85]) for (const z of [-0.33, 0.33]) r.add(taperLeg(0.08, 0.025, 0.018), feet, { p: [x, 0, z] });
      r.add(rbox(1.84, 0.24, 0.82, 0.05), fab, { p: [0, 0.2, 0] });
      for (const s of [-1, 1]) r.add(rbox(0.2, 0.56, 0.86, 0.08), fab, { p: [s * 0.86, 0.36, 0] });
      r.add(rbox(1.84, 0.52, 0.22, 0.08), fab, { p: [0, 0.54, -0.32] });
      for (const s of [-1, 1]) {
        r.add(rbox(0.74, 0.15, 0.62, 0.06), fab, { p: [s * 0.37, 0.39, 0.07] });
        r.add(rbox(0.72, 0.4, 0.17, 0.07), fab, { p: [s * 0.37, 0.62, -0.17], r: [-0.18, 0, 0] });
      }
      r.add(rbox(0.36, 0.34, 0.1, 0.06), mat(PAL.yellow, 'cloth'), { p: [0.55, 0.6, -0.07], r: [-0.25, -0.25, 0.12] });
      r.mark('seat', [0, 0.47, 0.07]);
      return r;
    },
  },

  bench: {
    desc: 'Park bench with iron frame, or a plain wooden bench. Faces +Z.',
    variants: ['park', 'plain'],
    parts: ['seat'],
    build(o) {
      const r = new P();
      const wood = mat(o.c(PAL.wood), 'satin');
      if (o.variant === 'plain') {
        r.add(rbox(1.4, 0.06, 0.38, 0.015), wood, { p: [0, 0.44, 0] });
        for (const x of [-0.58, 0.58]) r.add(rbox(0.08, 0.41, 0.34, 0.012), mat(PAL.woodD, 'satin'), { p: [x, 0.205, 0] });
        r.mark('seat', [0, 0.47, 0]);
        return r;
      }
      for (let i = 0; i < 4; i++) r.add(rbox(1.5, 0.03, 0.085, 0.01), wood, { p: [0, 0.44, -0.16 + i * 0.105] });
      for (let i = 0; i < 3; i++) r.add(rbox(1.5, 0.085, 0.025, 0.01), wood, { p: [0, 0.6 + i * 0.11, -0.25 - i * 0.03], r: [-0.25, 0, 0] });
      const iron = mat(PAL.ink, 'satin');
      for (const x of [-0.62, 0.62]) {
        r.add(rod([x, 0, 0.2], [x, 0.43, 0.15], 0.018, 0.018, 8), iron);
        r.add(rod([x, 0, -0.2], [x, 0.43, -0.2], 0.018, 0.018, 8), iron);
        r.add(rod([x, 0.43, -0.2], [x, 0.86, -0.32], 0.016, 0.016, 8), iron);
        r.add(rbox(0.035, 0.03, 0.44, 0.01), iron, { p: [x, 0.42, -0.01] });
        r.add(
          tube(
            [
              [x + Math.sign(x) * 0.03, 0.43, 0.2],
              [x + Math.sign(x) * 0.04, 0.62, 0.17],
              [x + Math.sign(x) * 0.04, 0.64, 0.0],
              [x + Math.sign(x) * 0.03, 0.62, -0.22],
            ],
            0.014,
            12,
            6,
          ),
          iron,
        );
      }
      r.mark('seat', [0, 0.46, 0]);
      return r;
    },
  },

  floorLamp: {
    desc: 'Floor lamp, 1.65 m, with a warm glowing shade.',
    parts: ['shade', 'bulb'],
    build(o) {
      const r = new P();
      const metal = mat(PAL.ink, 'satin');
      r.add(
        lathe(
          [
            [0, 0],
            [0.16, 0],
            [0.166, 0.012],
            [0.15, 0.028],
            [0.03, 0.04],
            [0, 0.04],
          ],
          28,
        ),
        metal,
      );
      r.add(rod([0, 0.03, 0], [0, 1.36, 0], 0.012, 0.011, 10), mat(PAL.gold, 'gold'));
      const shade = r.sub('shade', { p: [0, 1.3, 0] });
      shade.add(
        lathe(
          [
            [0.194, 0.0],
            [0.204, 0.0],
            [0.134, 0.3],
            [0.124, 0.3],
          ],
          28,
          30,
        ),
        mat(o.c(PAL.cream), 'lit'),
      );
      r.sub('bulb', { p: [0, 1.4, 0] }).add(new SphereGeometry(0.04, 14, 10), mat(0xfff1c8, 'glow'));
      r.add(rod([0, 1.36, 0], [0, 1.4, 0], 0.014, 0.014, 10), metal);
      return r;
    },
  },

  plant: {
    desc: 'Potted plant: leafy, cactus or snake plant in a terracotta pot.',
    variants: ['leafy', 'cactus', 'snake'],
    parts: ['pot', 'foliage'],
    build(o) {
      const r = new P();
      const potCol = o.variant === 'snake' ? PAL.cream : PAL.terracotta;
      const pot = r.sub('pot');
      pot.add(
        lathe(
          [
            [0, 0],
            [0.1, 0],
            [0.106, 0.008],
            [0.13, 0.2],
            [0.152, 0.205],
            [0.155, 0.25],
            [0.14, 0.252],
            [0.132, 0.215],
            [0, 0.215],
          ],
          24,
        ),
        mat(potCol, 'satin'),
      );
      pot.add(lathe([[0, 0.226], [0.136, 0.226], [0.136, 0.232], [0, 0.236]], 20), mat(PAL.soil, 'matte'));
      const f = r.sub('foliage', { p: [0, 0.23, 0] });
      const g1 = mat(o.c(PAL.leaf), 'satin');
      const g2 = mat(PAL.leafD, 'satin');
      if (o.variant === 'cactus') {
        const cac = mat(o.c(0x5e9e57), 'satin');
        const col = (h: number, rad: number) =>
          lathe(
            [
              [0, 0],
              [rad, 0],
              [rad, h - rad * 0.8],
              [rad * 0.7, h - rad * 0.2],
              [0, h],
            ],
            10,
            30,
          );
        f.add(col(0.42, 0.065), cac);
        f.add(col(0.12, 0.035), cac, { p: [0.05, 0.16, 0], r: [0, 0, -PI / 2] });
        f.add(col(0.16, 0.035), cac, { p: [0.15, 0.16, 0] });
        f.add(col(0.1, 0.03), cac, { p: [-0.045, 0.22, 0], r: [0, 0, PI / 2] });
        f.add(col(0.11, 0.03), cac, { p: [-0.13, 0.22, 0] });
        f.add(new SphereGeometry(0.025, 10, 8), mat(PAL.pink, 'satin'), { p: [0, 0.425, 0], s: [1, 0.7, 1] });
        return r;
      }
      if (o.variant === 'snake') {
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * PI * 2 + o.rnd();
          const len = 0.38 + o.rnd() * 0.22;
          const leaf = ext(polyShape([[-0.03, 0], [0.03, 0], [0.035, len * 0.7], [0, len], [-0.035, len * 0.7]]), 0.008, 0.004, 1, 4);
          f.add(leaf, mat(i % 2 ? o.c(0x3d7a3f) : 0x4f8f45, 'satin'), { p: [Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05], r: [Math.sin(a) * 0.18, -a, Math.cos(a) * 0.18] });
        }
        return r;
      }
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * PI * 2 + o.rnd() * 0.4;
        const tilt = 0.35 + (i % 3) * 0.3 + o.rnd() * 0.15;
        const len = 0.26 + o.rnd() * 0.1;
        const stem = [Math.cos(a) * Math.sin(tilt) * len * 0.6, Math.cos(tilt) * len * 0.6 + 0.02, Math.sin(a) * Math.sin(tilt) * len * 0.6] as const;
        f.add(rod([0, 0, 0], stem, 0.005, 0.004, 5), g2);
        f.add(new SphereGeometry(1, 12, 8), i % 2 ? g1 : g2, {
          p: [stem[0] * 1.45, stem[1] * 1.2 + 0.03, stem[2] * 1.45],
          r: [0, -a, -tilt - 0.5],
          s: [0.11, 0.012, 0.05],
        });
      }
      return r;
    },
  },

  crate: {
    desc: 'Wooden slatted crate (0.5 m cube) or an open fruit crate.',
    variants: ['closed', 'open'],
    parts: ['inside'],
    build(o) {
      const r = new P();
      const wood = mat(o.c(PAL.woodL), 'satin');
      const dark = mat(PAL.wood, 'satin');
      const open = o.variant === 'open';
      const W = open ? 0.6 : 0.5;
      const H = open ? 0.28 : 0.5;
      const D = open ? 0.4 : 0.5;
      const n = open ? 2 : 3;
      const sh = (H - 0.04) / n - 0.015;
      for (let i = 0; i < n; i++) {
        const y = 0.03 + sh / 2 + i * (sh + 0.015);
        for (const s of [-1, 1]) {
          r.add(rbox(W - 0.01, sh, 0.02, 0.006), wood, { p: [0, y, s * (D / 2 - 0.01)] });
          r.add(rbox(0.02, sh, D - 0.03, 0.006), wood, { p: [s * (W / 2 - 0.01), y, 0] });
        }
      }
      for (const x of [-1, 1]) for (const z of [-1, 1]) r.add(rbox(0.045, H, 0.045, 0.008), dark, { p: [x * (W / 2 - 0.0225), H / 2, z * (D / 2 - 0.0225)] });
      r.add(rbox(W - 0.03, 0.02, D - 0.03, 0.005), dark, { p: [0, 0.02, 0] });
      if (!open) {
        for (let i = 0; i < 3; i++) r.add(rbox(W, 0.022, D / 3 - 0.012, 0.006), wood, { p: [0, H - 0.011, -D / 3 + i * (D / 3)] });
        for (const z of [-1, 1]) r.add(rbox(Math.hypot(W, H) - 0.1, 0.05, 0.016, 0.006), dark, { p: [0, H / 2, z * (D / 2 + 0.008)], r: [0, 0, z * Math.atan2(H, W)] });
      } else {
        for (const s of [-1, 1]) r.add(rbox(0.012, 0.035, 0.1, 0.006), mat(PAL.woodD, 'matte'), { p: [s * (W / 2 + 0.001), H - 0.05, 0] });
      }
      r.mark('inside', [0, 0.03, 0]);
      return r;
    },
  },

  barrel: {
    desc: 'Wooden barrel with iron hoops, 0.85 m.',
    build(o) {
      const r = new P();
      const H = 0.85;
      const prof: [number, number][] = [[0, 0.004]];
      const rad = (y: number) => 0.24 + 0.05 * Math.sin((PI * y) / H);
      for (let i = 0; i <= 10; i++) prof.push([rad((i / 10) * H), (i / 10) * H]);
      prof.push([rad(H) - 0.02, H], [rad(H) - 0.02, H - 0.025], [0, H - 0.025]);
      r.add(lathe(prof, 14, 20), mat(o.c(PAL.wood), 'satin'));
      const iron = mat(PAL.char, 'metal');
      for (const y of [0.08, 0.26, H - 0.26, H - 0.08]) r.add(new TorusGeometry(rad(y) + 0.002, 0.009, 6, 28), iron, { p: [0, y, 0], r: [PI / 2, 0, 0] });
      return r;
    },
  },

  bucket: {
    desc: 'Metal pail with a wire handle (open top, can hold things, e.g. flowers).',
    parts: ['handle', 'inside'],
    build(o) {
      const r = new P();
      const body = o.custom ? mat(o.c(PAL.steel), 'gloss') : mat(PAL.steel, 'brushed');
      r.add(
        lathe(
          [
            [0, 0],
            [0.105, 0],
            [0.11, 0.01],
            [0.15, 0.29],
            [0.144, 0.29],
            [0.104, 0.016],
            [0, 0.016],
          ],
          28,
        ),
        body,
      );
      const steel = mat(PAL.steel, 'metal');
      r.add(new TorusGeometry(0.149, 0.007, 6, 32), steel, { p: [0, 0.29, 0], r: [PI / 2, 0, 0] });
      for (const s of [-1, 1]) r.add(new SphereGeometry(0.014, 8, 6), steel, { p: [s * 0.142, 0.255, 0], s: [0.6, 1, 1] });
      const h = r.sub('handle', { p: [0, 0.255, 0], r: [-0.25, 0, 0] });
      h.add(new TorusGeometry(0.15, 0.0035, 5, 24, PI), steel);
      r.mark('inside', [0, 0.016, 0]);
      return r;
    },
  },

  bin: {
    desc: 'Waste bin, open top: office (0.36 m) or kitchen pedal bin (0.6 m, lid open).',
    variants: ['office', 'kitchen'],
    parts: ['inside', 'lid'],
    build(o) {
      const r = new P();
      if (o.variant === 'kitchen') {
        const body = mat(o.c(PAL.steel), 'brushed');
        r.add(
          lathe(
            [
              [0, 0],
              [0.155, 0],
              [0.16, 0.01],
              [0.16, 0.56],
              [0.153, 0.56],
              [0.153, 0.02],
              [0, 0.02],
            ],
            28,
          ),
          body,
        );
        r.add(lathe([[0, 0], [0.162, 0], [0.163, 0.04], [0, 0.04]], 28), mat(PAL.ink, 'satin'));
        const lid = r.sub('lid', { p: [0, 0.56, -0.16], r: [-1.2, 0, 0] });
        lid.add(
          lathe(
            [
              [0, 0],
              [0.164, 0],
              [0.164, 0.012],
              [0.12, 0.03],
              [0, 0.035],
            ],
            28,
          ),
          body,
          { p: [0, 0, 0.16] },
        );
        r.add(rbox(0.1, 0.02, 0.07, 0.008), mat(PAL.ink, 'satin'), { p: [0, 0.03, 0.18] });
        r.mark('inside', [0, 0.02, 0]);
        return r;
      }
      const body = mat(o.c(PAL.char), 'satin');
      r.add(
        lathe(
          [
            [0, 0],
            [0.115, 0],
            [0.12, 0.008],
            [0.15, 0.35],
            [0.144, 0.35],
            [0.114, 0.014],
            [0, 0.014],
          ],
          24,
        ),
        body,
      );
      r.add(new TorusGeometry(0.149, 0.008, 6, 32), mat(PAL.grey, 'satin'), { p: [0, 0.35, 0], r: [PI / 2, 0, 0] });
      r.add(new TorusGeometry(0.122, 0.006, 6, 32), mat(PAL.grey, 'satin'), { p: [0, 0.012, 0], r: [PI / 2, 0, 0] });
      r.mark('inside', [0, 0.014, 0]);
      return r;
    },
  },

  cabinet: {
    desc: 'Low cabinet 0.8 x 0.9 x 0.45 m with two hinged doors (or four drawers).',
    variants: ['doors', 'drawers'],
    parts: ['top', 'doorL', 'doorR'],
    build(o) {
      const r = new P();
      const W = 0.8;
      const H = 0.9;
      const D = 0.45;
      const body = mat(o.c(PAL.sage), 'satin');
      const brass = mat(PAL.gold, 'gold');
      r.add(rbox(W - 0.06, 0.07, D - 0.06, 0.008), mat(PAL.woodD, 'matte'), { p: [0, 0.035, 0] });
      r.add(rbox(W, H - 0.1, D, 0.015), body, { p: [0, 0.07 + (H - 0.1) / 2, 0] });
      r.add(rbox(W + 0.03, 0.03, D + 0.03, 0.01), mat(PAL.wood, 'satin'), { p: [0, H - 0.015, 0] });
      const fh = H - 0.14;
      if (o.variant === 'drawers') {
        for (let i = 0; i < 4; i++) {
          const d = r.sub(`drawer${i}`, { p: [0, 0.09 + (fh / 4) * (i + 0.5), D / 2] });
          d.add(rbox(W - 0.04, fh / 4 - 0.015, 0.02, 0.008), body, { p: [0, 0, 0.01] });
          d.add(rbox(0.16, 0.015, 0.015, 0.006), brass, { p: [0, 0, 0.03] });
        }
      } else {
        for (const s of [-1, 1]) {
          const d = r.sub(s < 0 ? 'doorL' : 'doorR', { p: [s * (W / 2 - 0.02), 0.08 + fh / 2, D / 2] });
          d.add(rbox(W / 2 - 0.03, fh, 0.02, 0.008), body, { p: [-s * (W / 4 - 0.015), 0, 0.01] });
          d.add(rbox(W / 2 - 0.11, fh - 0.1, 0.012, 0.006), mat(o.c(PAL.sage), 'gloss'), { p: [-s * (W / 4 - 0.015), 0, 0.022] });
          d.add(new SphereGeometry(0.014, 10, 8), brass, { p: [-s * (W / 2 - 0.08), 0.05, 0.035] });
        }
      }
      r.mark('top', [0, H, 0]);
      return r;
    },
  },

  rug: {
    desc: 'Flat patterned rug, 2 x 1.4 m rectangle or 1.6 m round.',
    variants: ['rect', 'round'],
    build(o) {
      const r = new P();
      const a = mat(o.c(PAL.terracotta), 'cloth');
      const b = mat(PAL.cream, 'cloth');
      const c = mat(PAL.navy, 'cloth');
      if (o.variant === 'round') {
        const rings: [number, typeof a][] = [
          [0.8, a],
          [0.7, b],
          [0.62, a],
          [0.4, c],
          [0.3, b],
          [0.15, a],
        ];
        rings.forEach(([rad, m], i) => r.add(lathe([[0, 0], [rad, 0], [rad, 0.006 + i * 0.0015], [0, 0.006 + i * 0.0015]], 48, 30), m));
        return r;
      }
      const layer = (w: number, h: number, m: typeof a, i: number, rot = 0) =>
        r.add(ext(rrectShape(w, h, 0.04), 0.004, 0.002, 1, 4), m, { p: [0, 0.004 + i * 0.0018, 0], r: [-PI / 2, 0, rot] });
      layer(2, 1.4, a, 0);
      layer(1.8, 1.2, b, 1);
      layer(1.7, 1.1, a, 2);
      layer(0.5, 0.5, c, 3, PI / 4);
      layer(0.3, 0.3, b, 4, PI / 4);
      const fringe = mat(PAL.cream, 'cloth');
      for (const s of [-1, 1]) for (let i = 0; i < 22; i++) r.add(new BoxGeometry(0.06, 0.004, 0.012), fringe, { p: [s * 1.025, 0.002, -0.63 + i * 0.06] });
      for (const s of [-1, 1]) {
        r.add(ext(rrectShape(0.24, 0.24, 0.02), 0.004, 0.002, 1, 4), c, { p: [s * 0.55, 0.0094, 0], r: [-PI / 2, 0, PI / 4] });
      }
      return r;
    },
  },

  frame: {
    desc: 'Picture frame 0.5 x 0.4 m facing +Z (wall art, colour panel or mirror). Swap `parts.panel.material` to show an image.',
    variants: ['art', 'plain', 'mirror'],
    parts: ['panel'],
    build(o) {
      const r = new P();
      const W = 0.5;
      const H = 0.4;
      const b = 0.045;
      const outer = rrectShape(W, H, 0.01);
      const hole = rrectShape(W - 2 * b, H - 2 * b, 0.002);
      outer.holes.push(hole);
      r.add(ext(outer, 0.02, 0.008, 2, 4), mat(PAL.woodD, 'satin'), { p: [0, H / 2, 0.012] });
      r.add(rbox(W - 0.02, H - 0.02, 0.01, 0.003), mat(PAL.ink, 'matte'), { p: [0, H / 2, -0.002] });
      const pw = W - 2 * b;
      const ph = H - 2 * b;
      if (o.variant === 'mirror') {
        r.mesh('panel', new PlaneGeometry(pw, ph), mat(0xdfe8ee, 'metal'), { p: [0, H / 2, 0.006] });
        return r;
      }
      if (o.variant === 'plain') {
        r.mesh('panel', new PlaneGeometry(pw, ph), mat(o.c(PAL.cream), 'matte'), { p: [0, H / 2, 0.006] });
        return r;
      }
      r.mesh('panel', new PlaneGeometry(pw, ph), mat(o.c(0xf6d9a8), 'matte'), { p: [0, H / 2, 0.006] });
      // rolling hills
      const hill = (y0: number, amp: number, ph0: number) => {
        const s = new Shape();
        s.moveTo(-pw / 2, -ph / 2);
        for (let i = 0; i <= 16; i++) {
          const x = -pw / 2 + (i / 16) * pw;
          s.lineTo(x, y0 + amp * Math.sin((i / 16) * PI * 2 + ph0));
        }
        s.lineTo(pw / 2, -ph / 2);
        s.closePath();
        return s;
      };
      r.add(new CircleGeometry(0.045, 20), mat(PAL.coral, 'matte'), { p: [0.08, H / 2 + 0.04, 0.007] });
      r.add(xf(ext(hill(-0.02, 0.025, 0.5), 0.0005, 0, 1, 4)), mat(PAL.sage, 'matte'), { p: [0, H / 2, 0.008] });
      r.add(xf(ext(hill(-0.06, 0.02, 2.3), 0.0005, 0, 1, 4)), mat(PAL.leafD, 'matte'), { p: [0, H / 2, 0.009] });
      return r;
    },
  },

  screen: {
    desc: 'TV on a foot stand (1 m) or desk monitor (0.6 m), facing +Z. `parts.display` is a UV-mapped plane for a texture.',
    variants: ['tv', 'monitor'],
    parts: ['display'],
    build(o) {
      const r = new P();
      const tv = o.variant !== 'monitor';
      const W = tv ? 1.0 : 0.6;
      const H = tv ? 0.58 : 0.36;
      const black = mat(o.c(PAL.ink), 'gloss');
      const cy = tv ? 0.42 : 0.31;
      r.add(rbox(W, H, 0.04, 0.012), black, { p: [0, cy, 0] });
      r.add(rbox(W * 0.7, H * 0.7, 0.04, 0.02), black, { p: [0, cy, -0.025] });
      r.mesh('display', new PlaneGeometry(W - 0.03, H - 0.03), mat(0x3d6fb0, 'screen'), { p: [0, cy, 0.0225] });
      if (tv) {
        r.add(rbox(0.42, 0.018, 0.22, 0.008), black, { p: [0, 0.009, 0] });
        r.add(rbox(0.07, 0.14, 0.03, 0.01), black, { p: [0, 0.08, -0.02] });
      } else {
        r.add(lathe([[0, 0], [0.11, 0], [0.112, 0.01], [0.1, 0.016], [0, 0.016]], 24), black);
        r.add(rbox(0.05, 0.22, 0.025, 0.01), black, { p: [0, 0.12, -0.04] });
      }
      return r;
    },
  },

  speaker: {
    desc: 'Bookshelf speaker 0.25 x 0.4 m facing +Z; pulse `parts.woofer` to the beat.',
    parts: ['woofer'],
    build(o) {
      const r = new P();
      r.add(rbox(0.25, 0.4, 0.26, 0.02), mat(o.c(PAL.woodD), 'satin'), { p: [0, 0.2, 0] });
      r.add(rbox(0.23, 0.38, 0.01, 0.006), mat(PAL.ink, 'matte'), { p: [0, 0.2, 0.128] });
      const cone = (rad: number) =>
        lathe(
          [
            [0, 0],
            [rad * 1.08, 0],
            [rad * 1.08, 0.012],
            [rad, 0.02],
            [rad * 0.85, 0.022],
            [rad * 0.25, 0.01],
            [0, 0.012],
          ],
          24,
          40,
        );
      const w = r.sub('woofer', { p: [0, 0.14, 0.133] });
      w.add(cone(0.08), mat(PAL.char, 'satin'), { p: [0, 0, -0.012], r: [PI / 2, 0, 0] });
      w.add(new SphereGeometry(0.025, 14, 8, 0, PI * 2, 0, PI / 2), mat(PAL.grey, 'satin'), { r: [PI / 2, 0, 0], s: [1, 0.5, 1] });
      w.add(new TorusGeometry(0.088, 0.006, 6, 28), mat(PAL.grey, 'metal'));
      r.add(new SphereGeometry(0.022, 14, 8, 0, PI * 2, 0, PI / 2), mat(PAL.grey, 'metal'), { p: [0, 0.31, 0.133], r: [PI / 2, 0, 0], s: [1, 0.6, 1] });
      r.add(new TorusGeometry(0.03, 0.005, 6, 20), mat(PAL.char, 'satin'), { p: [0, 0.31, 0.134] });
      return r;
    },
  },
};
