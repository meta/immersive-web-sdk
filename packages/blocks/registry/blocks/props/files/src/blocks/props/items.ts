/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type ColorRepresentation, CylinderGeometry, IcosahedronGeometry, Quaternion, SphereGeometry, TorusGeometry, Vector3 } from '@iwsdk/core';
import {
  box,
  ext,
  heartShape,
  lathe,
  mat,
  mix,
  noise3,
  P,
  PAL,
  PI,
  paint,
  polyShape,
  rbox,
  rod,
  starShape,
  TAU,
  tube,
  xf,
  type V3,
} from './core.js';
import type { PropDef } from './ctx.js';

/** Unit-sphere seam curve used by baseballs and tennis balls. */
function seam(r: number, n = 96): V3[] {
  const b = 0.22;
  const k = 2 * Math.sqrt(b * (1 - b));
  const pts: V3[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * TAU;
    pts.push([r * ((1 - b) * Math.cos(t) + b * Math.cos(3 * t)), r * k * Math.sin(2 * t), r * ((1 - b) * Math.sin(t) - b * Math.sin(3 * t))]);
  }
  return pts;
}

const ICO_DIRS = (() => {
  const g = new IcosahedronGeometry(1, 0);
  const p = g.getAttribute('position');
  const out: Vector3[] = [];
  for (let i = 0; i < p.count; i++) {
    const v = new Vector3().fromBufferAttribute(p, i).normalize();
    if (!out.some((u) => u.distanceTo(v) < 1e-3)) out.push(v);
  }
  g.dispose();
  return out;
})();

const BALL_R: Record<string, number> = { baseball: 0.037, basketball: 0.12, soccer: 0.11, tennis: 0.033, bowling: 0.108, beach: 0.2, paper: 0.04 };

export const items: Record<string, PropDef> = {
  bat: {
    desc: 'Baseball bat, 0.84 m, standing on its knob (+Y is the barrel).',
    parts: ['handle', 'tip'],
    build(o) {
      const r = new P();
      r.add(
        lathe(
          [
            [0, 0],
            [0.021, 0],
            [0.024, 0.006],
            [0.02, 0.016],
            [0.0125, 0.03],
            [0.012, 0.24],
            [0.016, 0.38],
            [0.026, 0.54],
            [0.032, 0.66],
            [0.033, 0.79],
            [0.03, 0.83],
            [0.02, 0.84],
            [0, 0.842],
          ],
          16,
          30,
        ),
        mat(o.c(PAL.woodL), 'satin'),
      );
      r.add(
        lathe(
          [
            [0, 0.03],
            [0.0136, 0.03],
            [0.0136, 0.22],
            [0, 0.22],
          ],
          14,
          30,
        ),
        mat(PAL.ink, 'rubber'),
      );
      r.mark('handle', [0, 0.12, 0]);
      r.mark('tip', [0, 0.84, 0]);
      return r;
    },
  },

  ball: {
    desc: 'Sports ball resting on y=0; spin `parts.ball` (pivot at the centre).',
    variants: ['soccer', 'basketball', 'baseball', 'tennis', 'bowling', 'beach', 'paper'],
    parts: ['ball'],
    build(o) {
      const v = o.variant;
      const R = BALL_R[v] ?? 0.11;
      const r = new P();
      const b = r.sub('ball', { p: [0, R, 0] });
      const vc = (f: 'satin' | 'gloss' | 'matte' | 'flat' | 'cloth' | 'rubber') => mat(0xffffff, f, true);
      if (v === 'basketball') {
        b.add(new SphereGeometry(R, 28, 18), mat(o.c(0xe8742c), 'rubber'));
        const line = mat(PAL.ink, 'matte');
        b.add(new TorusGeometry(R * 1.003, R * 0.022, 3, 40), line);
        b.add(new TorusGeometry(R * 1.003, R * 0.022, 3, 40), line, { r: [0, PI / 2, 0] });
        for (const s of [-1, 1]) {
          const a = 0.62;
          b.add(new TorusGeometry(R * Math.cos(a) * 1.003, R * 0.022, 3, 32), line, { p: [s * R * Math.sin(a), 0, 0], r: [0, PI / 2, 0] });
        }
        b.g.rotation.set(0.3, 0.5, 0.2);
      } else if (v === 'baseball' || v === 'tennis') {
        const base = v === 'baseball' ? o.c(PAL.white) : o.c(0xd4e157);
        b.add(new SphereGeometry(R, 24, 16), mat(base, v === 'tennis' ? 'cloth' : 'satin'));
        if (v === 'tennis') b.add(tube(seam(R * 1.004), R * 0.045, 96, 4, true), mat(PAL.white, 'matte'));
        else {
          const red = mat(PAL.red, 'matte');
          const pts = seam(R * 1.01, 40);
          b.add(tube(seam(R * 1.002, 96), R * 0.02, 96, 3, true), mat(0xe0d6c8, 'matte'));
          pts.forEach((p, i) => {
            const P = new Vector3(...p);
            const T = new Vector3(...pts[(i + 1) % pts.length]).sub(P).normalize();
            const S = new Vector3().crossVectors(T, P).normalize().multiplyScalar(R * 0.13);
            const t = T.multiplyScalar(R * 0.05);
            for (const k of [-1, 1]) {
              const a = P.clone().addScaledVector(S, k * 0.25);
              const e = P.clone().addScaledVector(S, k).add(t);
              b.add(rod(a.toArray() as unknown as V3, e.toArray() as unknown as V3, R * 0.018, R * 0.018, 3), red);
            }
          });
        }
        b.g.rotation.set(0.4, 0.3, 0);
      } else if (v === 'bowling') {
        const c1 = o.c(0x3b3f9e);
        b.add(
          paint(new SphereGeometry(R, 28, 18), (x, y, z) => mix(c1, 0x8a63d2, Math.pow(noise3(x * 30, y * 30, z * 30, 3), 2) * 1.4)),
          vc('gloss'),
        );
        const hole = mat(PAL.ink, 'matte');
        for (const [ax, ay] of [
          [0.25, 0.0],
          [0.45, -0.12],
          [0.45, 0.12],
        ]) {
          const d = new Vector3(Math.sin(ax) * Math.cos(ay), Math.cos(ax), Math.sin(ax) * Math.sin(ay)).normalize();
          const g = new CylinderGeometry(R * 0.11, R * 0.11, R * 0.1, 12);
          g.translate(0, R * 0.96, 0);
          g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d));
          b.add(g, hole);
        }
      } else if (v === 'beach') {
        const cols = [o.c(PAL.red), PAL.white, PAL.blue, PAL.yellow, PAL.white, PAL.leaf];
        for (let i = 0; i < 6; i++) b.add(new SphereGeometry(R, 6, 18, (i / 6) * TAU, TAU / 6, 0.16, PI - 0.32), mat(cols[i], 'gloss'));
        b.add(new SphereGeometry(R * 1.002, 12, 3, 0, TAU, 0, 0.2), mat(PAL.white, 'gloss'));
        b.add(new SphereGeometry(R * 1.002, 12, 3, 0, TAU, PI - 0.2, 0.2), mat(PAL.white, 'gloss'));
        b.g.rotation.set(0.5, 0, 0.4);
      } else if (v === 'paper') {
        const g = new IcosahedronGeometry(R, 2);
        const p = g.getAttribute('position');
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i);
          const y = p.getY(i);
          const z = p.getZ(i);
          const k = 0.72 + 0.5 * noise3(x * 90, y * 90, z * 90, o.seed);
          p.setXYZ(i, x * k, y * k, z * k);
        }
        g.computeVertexNormals();
        b.add(g, mat(o.c(0xf4f1e8), 'flat'));
      } else {
        // soccer: white sphere with black pentagon patches
        const g = new IcosahedronGeometry(R, 5);
        const pent = (x: number, y: number, z: number) => {
          const d = new Vector3(x, y, z).normalize();
          return ICO_DIRS.some((u) => u.dot(d) > 0.948) ? PAL.ink : o.c(PAL.white);
        };
        b.add(paint(g, pent, true), vc('satin'));
      }
      return r;
    },
  },

  paddle: {
    desc: 'Ping pong paddle, handle down, red face towards +Z.',
    parts: ['handle', 'blade'],
    build(o) {
      const r = new P();
      const blade = r.sub('blade', { p: [0, 0.165, 0] });
      blade.add(new CylinderGeometry(0.077, 0.077, 0.007, 32), mat(PAL.woodL, 'satin'), { r: [PI / 2, 0, 0] });
      blade.add(new CylinderGeometry(0.075, 0.075, 0.003, 32), mat(o.c(PAL.red), 'rubber'), { p: [0, 0, 0.005], r: [PI / 2, 0, 0] });
      blade.add(new CylinderGeometry(0.075, 0.075, 0.003, 32), mat(PAL.ink, 'rubber'), { p: [0, 0, -0.005], r: [PI / 2, 0, 0] });
      r.add(
        lathe(
          [
            [0, 0],
            [0.017, 0],
            [0.019, 0.006],
            [0.014, 0.03],
            [0.015, 0.075],
            [0.022, 0.095],
            [0.012, 0.1],
            [0, 0.1],
          ],
          12,
          35,
        ),
        mat(PAL.wood, 'satin'),
        { s: [1, 1, 0.7] },
      );
      r.mark('handle', [0, 0.05, 0]);
      return r;
    },
  },

  racket: {
    desc: 'Tennis racket, 0.68 m, handle down, strings facing +Z.',
    parts: ['handle', 'head'],
    build(o) {
      const r = new P();
      const frame = mat(o.c(PAL.blue), 'gloss');
      const rx = 0.125;
      const ry = 0.155;
      const cy = 0.36 + ry;
      const head = r.sub('head', { p: [0, cy, 0] });
      const ring: V3[] = [];
      for (let i = 0; i < 40; i++) ring.push([Math.cos((i / 40) * TAU) * rx, Math.sin((i / 40) * TAU) * ry, 0]);
      head.add(tube(ring, 0.009, 64, 6, true), frame);
      const str = mat(PAL.white, 'matte');
      for (let x = -0.1; x <= 0.1001; x += 0.02) {
        const h = 2 * ry * Math.sqrt(1 - (x / rx) ** 2);
        head.add(box(0.0018, h, 0.0018), str, { p: [x, 0, 0] });
      }
      for (let y = -0.13; y <= 0.1301; y += 0.02) {
        const w = 2 * rx * Math.sqrt(1 - (y / ry) ** 2);
        head.add(box(w, 0.0018, 0.0018), str, { p: [0, y, 0] });
      }
      for (const s of [-1, 1]) r.add(rod([s * 0.012, 0.2, 0], [s * 0.07, cy - ry * 0.82, 0], 0.008, 0.008, 6), frame);
      r.add(rod([-0.075, cy - ry * 0.8, 0], [0.075, cy - ry * 0.8, 0], 0.006, 0.006, 6), frame);
      r.add(lathe([[0, 0], [0.017, 0], [0.018, 0.012], [0.016, 0.2], [0, 0.2]], 8, 30), mat(PAL.ink, 'rubber'));
      r.add(rod([0, 0.19, 0], [0, 0.22, 0], 0.014, 0.012, 8), frame);
      r.mark('handle', [0, 0.1, 0]);
      return r;
    },
  },

  sponge: {
    desc: 'Kitchen / car-wash sponge with a scourer layer, 11 cm.',
    build(o) {
      const r = new P();
      r.add(rbox(0.11, 0.034, 0.07, 0.01), mat(o.c(PAL.yellow), 'cloth'), { p: [0, 0.017, 0] });
      for (let i = 0; i < 14; i++) r.add(new SphereGeometry(0.0025, 4, 3), mat(0xd9a92e, 'matte'), { p: [-0.05 + o.rnd() * 0.1, 0.006 + o.rnd() * 0.022, 0.0352], s: [1, 1, 0.3] });
      r.add(rbox(0.11, 0.012, 0.07, 0.004), mat(PAL.leafD, 'cloth'), { p: [0, 0.039, 0] });
      return r;
    },
  },

  nozzle: {
    desc: 'Garden hose spray nozzle (pistol grip) with a short hose. `holdTool(world, nozzle, { hand })` holds it pointing along the controller ray, and `fx.stream(parts.tip, { preset: \'hose\' })` then sprays and hits where the player points: pass no `direction`.',
    tool: { shape: 'nozzle', forward: [0, 0, 1] },
    parts: ['nozzle', 'tip', 'hose'],
    build(o) {
      const r = new P();
      const body = mat(o.c(PAL.orange), 'gloss');
      const brass = mat(PAL.gold, 'gold');
      const n = r.sub('nozzle', { p: [0, 0.42, 0.05] });
      const black = mat(PAL.ink, 'satin');
      // barrel along +Z with a brass spray head
      n.add(
        lathe(
          [
            [0, -0.07],
            [0.02, -0.07],
            [0.024, -0.06],
            [0.022, 0.05],
            [0, 0.05],
          ],
          16,
        ),
        body,
        { r: [PI / 2, 0, 0] },
      );
      n.add(
        lathe(
          [
            [0, 0.045],
            [0.027, 0.045],
            [0.03, 0.06],
            [0.028, 0.085],
            [0.018, 0.1],
            [0.012, 0.11],
            [0, 0.11],
          ],
          16,
        ),
        brass,
        { r: [PI / 2, 0, 0] },
      );
      for (let i = 0; i < 6; i++) n.add(rbox(0.004, 0.006, 0.03, 0.002), black, { p: [Math.cos((i / 6) * TAU) * 0.029, Math.sin((i / 6) * TAU) * 0.029, 0.07], r: [0, 0, (i / 6) * TAU] });
      // pistol grip, trigger lever and guard loop
      n.add(rbox(0.036, 0.14, 0.048, 0.017), body, { p: [0, -0.075, -0.05], r: [-0.28, 0, 0] });
      n.add(rbox(0.04, 0.05, 0.05, 0.016), black, { p: [0, -0.12, -0.065], r: [-0.28, 0, 0] });
      n.add(rbox(0.016, 0.1, 0.02, 0.007), black, { p: [0, -0.06, -0.008], r: [-0.22, 0, 0] });
      n.add(
        tube(
          [
            [0, -0.012, 0.035],
            [0, -0.07, 0.04],
            [0, -0.13, 0.0],
            [0, -0.145, -0.04],
          ],
          0.006,
          16,
          6,
        ),
        body,
      );
      n.add(rod([0, -0.14, -0.075], [0, -0.17, -0.085], 0.016, 0.016, 12), brass);
      n.mark('tip', [0, 0, 0.115]);
      const hose = r.sub('hose');
      hose.add(
        tube(
          [
            [0, 0.255, -0.035],
            [0, 0.19, -0.055],
            [0.01, 0.08, -0.09],
            [0.03, 0.012, -0.2],
            [0.12, 0.012, -0.36],
            [0.3, 0.012, -0.4],
          ],
          0.011,
          40,
          8,
        ),
        mat(PAL.leaf, 'satin'),
      );
      return r;
    },
  },

  shield: {
    desc: 'Round hand-held shield, 0.6 m, face towards +Z, standing on its rim.',
    parts: ['face', 'handle'],
    build(o) {
      const r = new P();
      const R = 0.3;
      const f = r.sub('face', { p: [0, R + 0.012, 0] });
      const main = o.c(PAL.red);
      const prof: [number, number][] = [
        [0, -0.012],
        [R - 0.01, -0.012],
        [R, 0.002],
        [0.24, 0.022],
        [0.17, 0.04],
        [0.1, 0.052],
        [0, 0.058],
      ];
      const face = paint(
        lathe(prof, 32, 25),
        (x, _y, z) => {
          const d = Math.hypot(x, z);
          return d > 0.241 ? main : d > 0.171 ? PAL.cream : d > 0.06 ? main : PAL.cream;
        },
        true,
      );
      f.add(face, mat(0xffffff, 'satin', true), { r: [PI / 2, 0, 0] });
      const steel = mat(PAL.steel, 'metal');
      f.add(new TorusGeometry(R, 0.013, 8, 48), steel);
      f.add(new SphereGeometry(0.06, 16, 8, 0, TAU, 0, PI / 2), steel, { p: [0, 0, 0.05], r: [PI / 2, 0, 0] });
      f.add(rbox(0.03, 0.14, 0.03, 0.01), mat(PAL.woodD, 'satin'), { p: [0, 0, -0.035] });
      for (const s of [-1, 1]) f.add(rbox(0.04, 0.02, 0.025, 0.006), steel, { p: [0, s * 0.075, -0.024] });
      f.mark('handle', [0, 0, -0.04]);
      return r;
    },
  },

  wrench: {
    desc: 'Combination wrench, 0.24 m, handle along +Y with the open jaw at the top; `parts.jaw` is the business end (loosen nuts, touch a bolt).',
    parts: ['handle', 'jaw'],
    tool: { shape: 'stick', forward: [0, 1, 0] },
    build(o) {
      const r = new P();
      const steel = mat(o.c(PAL.steel), 'metal');
      r.add(rbox(0.022, 0.2, 0.008, 0.003), steel, { p: [0, 0.11, 0] });
      const j = r.sub('jaw', { p: [0, 0.225, 0] });
      j.add(rbox(0.044, 0.03, 0.009, 0.004), steel);
      for (const sx of [-1, 1]) j.add(rbox(0.012, 0.03, 0.009, 0.003), steel, { p: [sx * 0.016, 0.022, 0] });
      r.add(new TorusGeometry(0.016, 0.006, 8, 18), steel, { p: [0, 0.0, 0] });
      r.mark('handle', [0, 0.09, 0]);
      return r;
    },
  },
  screwdriver: {
    desc: 'Screwdriver, 0.22 m, handle down, steel shaft and tip pointing +Y; `parts.tip` is the business end (drive screws, touch a fixing).',
    parts: ['handle', 'tip'],
    tool: { shape: 'stick', forward: [0, 1, 0] },
    build(o) {
      const r = new P();
      r.add(lathe([[0, 0], [0.014, 0], [0.017, 0.02], [0.016, 0.09], [0.011, 0.1], [0, 0.1]], 12, 30), mat(o.c(PAL.yellow), 'gloss'));
      r.add(rod([0, 0.1, 0], [0, 0.21, 0], 0.0035, 0.0035, 8), mat(PAL.steel, 'metal'));
      r.add(rbox(0.007, 0.012, 0.0015, 0.0005), mat(PAL.steel, 'metal'), { p: [0, 0.214, 0] });
      r.mark('handle', [0, 0.05, 0]);
      r.mark('tip', [0, 0.22, 0]);
      return r;
    },
  },
  oilCan: {
    desc: 'Motor oil jug, 0.24 m tall, handle on top, spout at +X; `parts.spout` is where oil pours from (tilt it over the engine).',
    parts: ['spout', 'handle'],
    build(o) {
      const r = new P();
      const body = mat(o.c(PAL.gold), 'gloss');
      r.add(rbox(0.13, 0.19, 0.07, 0.02), body, { p: [0, 0.095, 0] });
      r.add(rbox(0.11, 0.06, 0.072, 0.01), mat(PAL.ink, 'satin'), { p: [0, 0.08, 0] });
      r.add(tube([[-0.05, 0.19, 0], [-0.04, 0.235, 0], [0.02, 0.235, 0], [0.03, 0.19, 0]], 0.009, 12, 6), body);
      r.add(rod([0.045, 0.18, 0], [0.065, 0.225, 0], 0.014, 0.011, 12), body);
      r.add(rod([0.065, 0.225, 0], [0.07, 0.235, 0], 0.012, 0.012, 12), mat(PAL.red, 'gloss'));
      r.mark('spout', [0.07, 0.24, 0]);
      r.mark('handle', [-0.01, 0.235, 0]);
      return r;
    },
  },
  carKeys: {
    desc: 'Car key fob with a key and a ring, 0.09 m; hand it over, hang it on a hook or drop it in a tray.',
    parts: [],
    build(o) {
      const r = new P();
      r.add(rbox(0.032, 0.05, 0.014, 0.008), mat(o.c(PAL.ink), 'satin'), { p: [0, 0.025, 0] });
      for (const [y, c] of [[0.036, PAL.red], [0.02, PAL.grey]] as const) r.add(rbox(0.014, 0.008, 0.003, 0.002), mat(c, 'gloss'), { p: [0, y, 0.008] });
      r.add(rbox(0.012, 0.045, 0.003, 0.001), mat(PAL.steel, 'metal'), { p: [0, -0.022, 0] });
      r.add(new TorusGeometry(0.013, 0.0018, 6, 18), mat(PAL.steel, 'metal'), { p: [0, 0.062, 0] });
      return r;
    },
  },
  espressoMachine: {
    desc: 'Espresso machine, 0.42 m wide, front faces +Z; `parts.group` is the brew head (put a cup under it), `parts.wand` the steam wand, `parts.button` the brew button.',
    parts: ['group', 'wand', 'button'],
    build(o) {
      const r = new P();
      const body = mat(o.c(PAL.steel), 'metal');
      const dark = mat(PAL.ink, 'satin');
      r.add(rbox(0.42, 0.32, 0.34, 0.03), body, { p: [0, 0.2, 0] });
      r.add(rbox(0.42, 0.04, 0.3, 0.01), dark, { p: [0, 0.02, 0.02] });
      r.add(rbox(0.36, 0.015, 0.2, 0.004), mat(PAL.grey, 'metal'), { p: [0, 0.045, 0.1] });
      const g = r.sub('group', { p: [0, 0.27, 0.19] });
      g.add(rod([0, 0, 0], [0, -0.05, 0], 0.03, 0.028, 16), dark);
      g.add(rod([0, -0.05, 0], [0, -0.07, 0.06], 0.008, 0.008, 8), dark);
      r.add(rod([0.16, 0.3, 0.17], [0.18, 0.12, 0.22], 0.006, 0.005, 8), body);
      r.mark('wand', [0.18, 0.12, 0.22]);
      const b = r.sub('button', { p: [-0.13, 0.3, 0.172] });
      b.add(new CylinderGeometry(0.018, 0.018, 0.012, 16), mat(PAL.red, 'gloss'), { r: [PI / 2, 0, 0] });
      r.add(new CylinderGeometry(0.035, 0.035, 0.01, 20), mat(PAL.cream, 'gloss'), { p: [0.08, 0.3, 0.172], r: [PI / 2, 0, 0] });
      return r;
    },
  },
  coffeeGrinder: {
    desc: 'Coffee grinder, 0.36 m tall, bean hopper on top, spout at +Z; `parts.spout` is where grounds come out, `parts.button` starts it.',
    parts: ['spout', 'button'],
    build(o) {
      const r = new P();
      const body = mat(o.c(PAL.char), 'satin');
      r.add(rbox(0.14, 0.2, 0.18, 0.02), body, { p: [0, 0.1, 0] });
      r.add(lathe([[0, 0], [0.06, 0], [0.075, 0.12], [0, 0.12]], 16, 30), mat(0xc9e2f0, 'gloss'), { p: [0, 0.2, 0] });
      r.add(lathe([[0, 0.12], [0.03, 0.12], [0.04, 0.16], [0, 0.16]], 16, 30), mat(PAL.brown, 'matte'), { p: [0, 0.2, 0] });
      r.add(rbox(0.04, 0.03, 0.05, 0.005), mat(PAL.steel, 'metal'), { p: [0, 0.07, 0.11] });
      r.mark('spout', [0, 0.05, 0.13]);
      const b = r.sub('button', { p: [0.05, 0.15, 0.092] });
      b.add(new CylinderGeometry(0.012, 0.012, 0.01, 12), mat(PAL.leaf, 'gloss'), { r: [PI / 2, 0, 0] });
      return r;
    },
  },
  milkJug: {
    desc: 'Steel milk pitcher, 0.12 m tall, spout at +Z, handle at -Z; `parts.inside` is the milk level (scale its y to fill).',
    parts: ['inside'],
    tool: { shape: 'compact', forward: [0, 0, 1] },
    build(o) {
      const r = new P();
      const steel = mat(o.c(PAL.steel), 'metal');
      r.add(lathe([[0, 0], [0.042, 0], [0.045, 0.06], [0.04, 0.12], [0.038, 0.12], [0.042, 0.06], [0.039, 0.004], [0, 0.004]], 20, 30), steel);
      r.add(tube([[0, 0.1, -0.04], [0, 0.11, -0.07], [0, 0.03, -0.07], [0, 0.02, -0.04]], 0.006, 12, 6), steel);
      const inside = r.sub('inside', { p: [0, 0.005, 0] });
      inside.add(new CylinderGeometry(0.039, 0.039, 0.07, 18), mat(PAL.white, 'satin'), { p: [0, 0.035, 0] });
      return r;
    },
  },
  hammer: {
    desc: 'Claw hammer, 0.33 m, handle down, head across X.',
    parts: ['handle', 'head'],
    build(o) {
      const r = new P();
      r.add(
        lathe(
          [
            [0, 0],
            [0.014, 0],
            [0.016, 0.01],
            [0.013, 0.13],
            [0.011, 0.32],
            [0, 0.32],
          ],
          10,
          30,
        ),
        mat(PAL.woodL, 'satin'),
        { s: [1, 1, 0.75] },
      );
      r.add(lathe([[0, 0.004], [0.0175, 0.004], [0.0185, 0.012], [0.0158, 0.13], [0, 0.13]], 10, 30), mat(o.c(PAL.red), 'rubber'), { s: [1, 1, 0.78] });
      const h = r.sub('head', { p: [0, 0.31, 0] });
      const steel = mat(PAL.char, 'metal');
      h.add(rbox(0.05, 0.036, 0.03, 0.006), steel);
      h.add(rod([0.02, 0, 0], [0.065, 0, 0], 0.016, 0.019, 12), steel);
      h.add(rod([0.064, 0, 0], [0.07, 0, 0], 0.019, 0.017, 12), mat(PAL.steel, 'metal'));
      for (const s of [-1, 1]) h.add(rbox(0.07, 0.016, 0.01, 0.004), steel, { p: [-0.05, -0.012, s * 0.007], r: [0, 0, 0.45] });
      r.mark('handle', [0, 0.07, 0]);
      return r;
    },
  },

  sword: {
    desc: 'Cartoon sword, 0.87 m, hilt down, blade up.',
    parts: ['handle', 'blade', 'tip'],
    build(o) {
      const r = new P();
      const gold = mat(PAL.gold, 'gold');
      r.add(new SphereGeometry(0.022, 12, 10), gold, { p: [0, 0.022, 0] });
      r.add(lathe([[0, 0.035], [0.014, 0.035], [0.016, 0.1], [0.014, 0.17], [0, 0.17]], 10, 30), mat(PAL.brown, 'matte'));
      r.add(rbox(0.19, 0.026, 0.036, 0.012), gold, { p: [0, 0.18, 0] });
      for (const s of [-1, 1]) r.add(new SphereGeometry(0.017, 10, 8), gold, { p: [s * 0.1, 0.18, 0] });
      const bl = r.sub('blade', { p: [0, 0.19, 0] });
      bl.add(
        ext(
          polyShape([
            [-0.008, 0],
            [0.008, 0],
            [0.008, 0.6],
            [0, 0.66],
            [-0.008, 0.6],
          ]),
          0.002,
          0.0065,
          1,
          2,
          25,
        ),
        mat(o.c(0xdfe6ee), 'metal'),
        { s: [2.4, 1, 1] },
      );
      bl.add(rbox(0.006, 0.42, 0.012, 0.002), mat(PAL.grey, 'metal'), { p: [0, 0.25, 0] });
      r.mark('handle', [0, 0.1, 0]);
      r.mark('tip', [0, 0.86, 0]);
      return r;
    },
  },

  cup: {
    desc: 'Drinking cup: ceramic mug, paper cup or glass tumbler (~0.1 m).',
    variants: ['mug', 'paper', 'glass'],
    parts: ['inside'],
    build(o) {
      const r = new P();
      if (o.variant === 'paper') {
        r.add(
          lathe(
            [
              [0, 0],
              [0.028, 0],
              [0.045, 0.11],
              [0.047, 0.112],
              [0.044, 0.114],
              [0.043, 0.11],
              [0.027, 0.006],
              [0, 0.006],
            ],
            24,
          ),
          mat(PAL.white, 'satin'),
        );
        r.add(
          lathe(
            [
              [0.0322, 0.03],
              [0.0338, 0.03],
              [0.0428, 0.085],
              [0.0412, 0.085],
            ],
            24,
          ),
          mat(o.c(PAL.woodL), 'matte'),
        );
        r.mark('inside', [0, 0.006, 0]);
        return r;
      }
      const glass = o.variant === 'glass';
      const m = glass ? mat(o.c(0xd8ecf2), 'glass') : mat(o.c(PAL.coral), 'gloss');
      r.add(
        lathe(
          [
            [0, 0],
            [0.037, 0],
            [0.041, 0.005],
            [0.042, glass ? 0.11 : 0.095],
            [0.0395, glass ? 0.113 : 0.098],
            [0.037, glass ? 0.11 : 0.095],
            [0.036, 0.01],
            [0, 0.01],
          ],
          24,
        ),
        m,
      );
      if (!glass) r.add(new TorusGeometry(0.026, 0.0075, 8, 16, PI), m, { p: [0.04, 0.05, 0], r: [0, 0, -PI / 2] });
      r.mark('inside', [0, 0.01, 0]);
      return r;
    },
  },

  bottle: {
    desc: 'Bottle: water (translucent), soda (green glass) or wine.',
    variants: ['water', 'soda', 'wine'],
    build(o) {
      const r = new P();
      const v = o.variant;
      if (v === 'wine') {
        r.add(
          lathe(
            [
              [0, 0.01],
              [0.033, 0],
              [0.037, 0.008],
              [0.037, 0.2],
              [0.03, 0.235],
              [0.014, 0.26],
              [0.013, 0.3],
              [0, 0.3],
            ],
            20,
          ),
          mat(o.c(0x2f4f36), 'gloss'),
        );
        r.add(lathe([[0, 0.07], [0.0375, 0.07], [0.0375, 0.15], [0, 0.15]], 20), mat(PAL.cream, 'matte'));
        r.add(lathe([[0, 0.255], [0.0145, 0.255], [0.0145, 0.305], [0, 0.305]], 14), mat(0x7a1f2b, 'satin'));
        return r;
      }
      const soda = v === 'soda';
      const glassCol = soda ? o.c(0x5fa86b) : o.c(0x9fd3ea);
      r.add(
        lathe(
          [
            [0, 0.006],
            [0.03, 0],
            [0.033, 0.01],
            [0.033, soda ? 0.12 : 0.17],
            [0.028, soda ? 0.15 : 0.19],
            [0.013, soda ? 0.2 : 0.215],
            [0.012, soda ? 0.215 : 0.225],
            [0, soda ? 0.215 : 0.225],
          ],
          20,
        ),
        mat(glassCol, 'tinted'),
      );
      r.add(lathe([[0, 0.05], [0.0335, 0.05], [0.0335, 0.11], [0, 0.11]], 20), mat(soda ? PAL.red : PAL.white, 'satin'));
      const capY = soda ? 0.213 : 0.222;
      r.add(lathe([[0, capY], [0.0135, capY], [0.0135, capY + 0.016], [0, capY + 0.016]], 14), mat(soda ? PAL.gold : PAL.blue, soda ? 'gold' : 'gloss'));
      return r;
    },
  },

  can: {
    desc: 'Soda can, 12 cm.',
    build(o) {
      const r = new P();
      const alu = mat(PAL.steel, 'metal');
      r.add(
        lathe(
          [
            [0, 0.004],
            [0.024, 0],
            [0.033, 0.01],
            [0.033, 0.11],
            [0.026, 0.121],
            [0.0265, 0.123],
            [0.024, 0.123],
            [0.023, 0.119],
            [0, 0.119],
          ],
          24,
        ),
        alu,
      );
      r.add(lathe([[0, 0.014], [0.0333, 0.014], [0.0333, 0.105], [0, 0.105]], 24), mat(o.c(PAL.red), 'gloss'));
      r.add(lathe([[0, 0.05], [0.0336, 0.05], [0.0336, 0.062], [0, 0.062]], 24), mat(PAL.white, 'gloss'));
      r.add(rbox(0.012, 0.002, 0.02, 0.001), alu, { p: [0, 0.121, 0.006] });
      return r;
    },
  },

  book: {
    desc: 'Hardcover book lying flat (0.17 x 0.24 m) or a stack of four.',
    variants: ['closed', 'stack'],
    build(o) {
      const r = new P();
      const one = (c: ColorRepresentation, y: number, rot: number, s = 1) => {
        const cover = mat(c, 'satin');
        const t = { p: [0, y, 0] as V3, r: [0, rot, 0] as V3, s };
        r.add(xf(rbox(0.17, 0.004, 0.24, 0.0018), { p: [0, 0.002, 0] }), cover, t);
        r.add(xf(rbox(0.17, 0.004, 0.24, 0.0018), { p: [0, 0.03, 0] }), cover, t);
        r.add(xf(rbox(0.012, 0.032, 0.24, 0.005), { p: [-0.082, 0.016, 0] }), cover, t);
        r.add(xf(rbox(0.158, 0.025, 0.228, 0.002), { p: [0.002, 0.016, 0] }), mat(PAL.cream, 'matte'), t);
        return 0.032 * s;
      };
      if (o.variant === 'stack') {
        const cols: ColorRepresentation[] = [o.c(PAL.red), PAL.navy, PAL.yellow, PAL.teal];
        let y = 0;
        cols.forEach((c, i) => {
          y += one(c, y, (o.rnd() - 0.5) * 0.5, 1 - i * 0.07);
        });
        return r;
      }
      one(o.c(PAL.red), 0, 0);
      return r;
    },
  },

  coin: {
    desc: 'Gold game coin (12 cm) standing on its edge, star on both faces; spin `parts.coin`.',
    parts: ['coin'],
    build(o) {
      const r = new P();
      const R = 0.06;
      const c = r.sub('coin', { p: [0, R, 0] });
      const gold = mat(o.c(PAL.gold), 'gold');
      c.add(
        lathe(
          [
            [0, -0.005],
            [R - 0.008, -0.005],
            [R - 0.004, -0.008],
            [R, -0.006],
            [R, 0.006],
            [R - 0.004, 0.008],
            [R - 0.008, 0.005],
            [0, 0.005],
          ],
          32,
          35,
        ),
        gold,
        { r: [PI / 2, 0, 0] },
      );
      const star = (z: number) => c.add(ext(starShape(0.032, 0.014), 0.002, 0.0015, 1, 2), gold, { p: [0, 0, z] });
      star(0.005);
      star(-0.005);
      return r;
    },
  },

  gem: {
    desc: 'Faceted gem (~10 cm): brilliant cut, emerald cut or a pointed crystal; spin `parts.gem`.',
    variants: ['brilliant', 'emerald', 'crystal'],
    parts: ['gem'],
    build(o) {
      const r = new P();
      const v = o.variant;
      if (v === 'emerald') {
        const g = r.sub('gem', { p: [0, 0.055, 0] });
        const s = polyShape([
          [-0.035, -0.05],
          [0.035, -0.05],
          [0.05, -0.035],
          [0.05, 0.035],
          [0.035, 0.05],
          [-0.035, 0.05],
          [-0.05, 0.035],
          [-0.05, -0.035],
        ]);
        g.add(ext(s, 0.03, 0.016, 1, 1, 1), mat(o.c(0x2fbf71), 'gem'), { r: [0, 0, 0] });
        return r;
      }
      if (v === 'crystal') {
        const g = r.sub('gem', { p: [0, 0, 0] });
        g.add(
          lathe(
            [
              [0, 0],
              [0.035, 0.03],
              [0.035, 0.12],
              [0, 0.17],
            ],
            6,
            0,
          ),
          mat(o.c(PAL.purple), 'gem'),
        );
        g.add(lathe([[0, 0.01], [0.02, 0.03], [0.02, 0.08], [0, 0.11]], 6, 0), mat(o.c(PAL.purple), 'gem'), { p: [0.04, 0, 0.01], r: [0, 0, -0.4] });
        g.add(lathe([[0, 0.01], [0.018, 0.025], [0.018, 0.06], [0, 0.085]], 6, 0), mat(o.c(PAL.purple), 'gem'), { p: [-0.035, 0, -0.01], r: [0.2, 0, 0.45] });
        return r;
      }
      const g = r.sub('gem', { p: [0, 0, 0] });
      g.add(
        lathe(
          [
            [0, 0],
            [0.06, 0.06],
            [0.06, 0.068],
            [0.036, 0.095],
            [0, 0.095],
          ],
          10,
          0,
        ),
        mat(o.c(0xe8365a), 'gem'),
      );
      return r;
    },
  },

  star: {
    desc: 'Puffy gold star collectible (0.3 m), standing on two points, facing +Z; spin `parts.star`.',
    parts: ['star'],
    build(o) {
      const r = new P();
      const R = 0.15;
      const low = R * Math.cos(PI / 5);
      const s = r.sub('star', { p: [0, low + 0.016, 0] });
      s.add(ext(starShape(R, R * 0.45), 0.03, 0.016, 3, 2, 50), mat(o.c(PAL.gold), 'gold'));
      return r;
    },
  },

  heart: {
    desc: 'Puffy heart pickup (0.25 m) facing +Z; spin `parts.heart`.',
    parts: ['heart'],
    build(o) {
      const r = new P();
      const h = r.sub('heart', { p: [0, 0.03, 0] });
      h.add(ext(heartShape(0.24), 0.04, 0.03, 4, 16, 50), mat(o.c(PAL.red), 'gloss'));
      return r;
    },
  },

  trophy: {
    desc: 'Gold trophy cup on a two-tier base, 0.36 m.',
    build(o) {
      const r = new P();
      const gold = mat(o.c(PAL.gold), 'gold');
      r.add(rbox(0.17, 0.05, 0.17, 0.008), mat(PAL.ink, 'gloss'), { p: [0, 0.025, 0] });
      r.add(rbox(0.13, 0.045, 0.13, 0.008), mat(PAL.woodD, 'gloss'), { p: [0, 0.0725, 0] });
      r.add(rbox(0.08, 0.025, 0.004, 0.002), gold, { p: [0, 0.072, 0.066] });
      r.add(
        lathe(
          [
            [0, 0.095],
            [0.045, 0.095],
            [0.04, 0.105],
            [0.014, 0.115],
            [0.012, 0.16],
            [0.02, 0.17],
            [0.012, 0.18],
            [0.03, 0.2],
            [0.06, 0.24],
            [0.078, 0.3],
            [0.085, 0.345],
            [0.091, 0.35],
            [0.087, 0.355],
            [0.08, 0.345],
            [0.07, 0.3],
            [0, 0.235],
          ],
          32,
          35,
        ),
        gold,
      );
      for (const s of [-1, 1])
        r.add(new TorusGeometry(0.036, 0.008, 8, 18, PI * 1.1), gold, { p: [s * 0.072, 0.275, 0], r: [0, s > 0 ? 0 : PI, -PI * 0.55] });
      return r;
    },
  },

  target: {
    desc: 'Archery bullseye on an easel, or a standalone board; `parts.face` origin is the centre, `face.userData.ringRadii` for scoring.',
    variants: ['stand', 'board'],
    parts: ['face'],
    build(o) {
      const r = new P();
      const board = o.variant === 'board';
      const R = board ? 0.3 : 0.4;
      const cols = board ? [o.c(PAL.red), PAL.white, o.c(PAL.red), PAL.white, o.c(PAL.red)] : [PAL.white, PAL.ink, PAL.blue, o.c(PAL.red), PAL.yellow];
      const radii = [1, 0.8, 0.6, 0.4, 0.2].map((k) => k * R);
      const f = r.sub('face', board ? { p: [0, R + 0.025, 0] } : { p: [0, 1.02, 0.22], r: [-0.2, 0, 0] });
      const prof: [number, number][] = [[0, -0.04], [R + 0.02, -0.04], [R + 0.025, 0.0]];
      for (const rad of radii) prof.push([rad, 0.006], [rad - 0.0005, 0.006]);
      prof.push([0, 0.006]);
      const face = paint(
        lathe(prof, 48, 25),
        (x, y, z) => {
          const d = Math.hypot(x, z);
          if (y < 0.003 || d > R + 0.001) return board ? PAL.ink : PAL.sand;
          for (let i = radii.length - 1; i >= 0; i--) if (d < radii[i] - 0.0003) return cols[i];
          return cols[0];
        },
        true,
      );
      f.add(face, mat(0xffffff, 'matte', true), { r: [PI / 2, 0, 0] });
      f.g.userData.ringRadii = radii.slice().reverse();
      if (!board) {
        const wood = mat(PAL.wood, 'satin');
        r.add(rod([-0.35, 0, 0.3], [0, 1.45, 0.02], 0.025, 0.02, 8), wood);
        r.add(rod([0.35, 0, 0.3], [0, 1.45, 0.02], 0.025, 0.02, 8), wood);
        r.add(rod([0, 0, -0.45], [0, 1.4, 0.0], 0.025, 0.02, 8), wood);
        r.add(rbox(0.9, 0.05, 0.08, 0.012), wood, { p: [0, 0.6, 0.2] });
      }
      return r;
    },
  },

  arrow: {
    desc: 'Waypoint marker: a glowing arrow hovering over a ground ring (or a flat floor arrow pointing +Z).',
    variants: ['down', 'flat'],
    parts: ['arrow', 'ring'],
    build(o) {
      const r = new P();
      const col = o.c(0xffbf2e);
      if (o.variant === 'flat') {
        const a = r.sub('arrow', { p: [0, 0.012, 0], r: [-PI / 2, 0, 0] });
        a.add(
          ext(
            polyShape([
              [-0.07, -0.25],
              [0.07, -0.25],
              [0.07, 0.02],
              [0.16, 0.02],
              [0, 0.25],
              [-0.16, 0.02],
              [-0.07, 0.02],
            ]),
            0.012,
            0.006,
            2,
            2,
          ),
          mat(col, 'lit'),
        );
        return r;
      }
      const a = r.sub('arrow', { p: [0, 0.14, 0] });
      a.add(
        lathe(
          [
            [0, 0],
            [0.11, 0.15],
            [0.1, 0.165],
            [0.045, 0.15],
            [0.045, 0.36],
            [0.035, 0.375],
            [0, 0.375],
          ],
          20,
          35,
        ),
        mat(col, 'gloss'),
      );
      const ring = r.sub('ring');
      ring.add(new TorusGeometry(0.16, 0.014, 6, 40), mat(col, 'lit'), { p: [0, 0.014, 0], r: [PI / 2, 0, 0] });
      return r;
    },
  },
};

