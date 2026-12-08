/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * handle(): grips for tools and vessels. Every type sets a `grip` anchor
 * (rename with `anchor`, or false): +Y runs along the handle towards the
 * thumb / business end, +Z faces forward (see holdOptions in asset.ts).
 *
 * Frames:
 * - straight, wrapped, pommel, T, D: along +Y from y = 0 (butt) to y = len (where the head / blade goes).
 * - pistol: hangs down from the origin (top, where the body sits), raked back by `rake`.
 * - loop: from `a` to `b` (on the vessel wall), bulging along `out`.
 * - bail, arch: lugs at x = +-span / 2, y = 0, rising by `rise`.
 * - knob: small lid knob standing on y = 0.
 */

import { lathe, type V3 } from '../core.js';
import { type B, gripRot } from '../builder.js';
import { helix, sphere, sweep, torus } from '../geo.js';
import type { Look } from '../look.js';

export type HandleType = 'straight' | 'wrapped' | 'pommel' | 'pistol' | 'loop' | 'bail' | 'arch' | 'knob' | 'T' | 'D';

export interface HandleOpts {
  type: HandleType;
  look: Look;
  /** Wrap cord, ferrule / collar, overmold, bail grip sleeve. */
  accent?: Look;
  /** Length along the handle (default per type). */
  len?: number;
  /** Thickness radius (default per type). */
  r?: number;
  /** Oval section ratio (thickness / width) for straight handles, default 0.8. */
  oval?: number;
  /** loop: attach points and bulge direction / distance. */
  a?: V3;
  b?: V3;
  out?: V3;
  reach?: number;
  /** bail / arch / T / D: width between the ends and height of the arc. */
  span?: number;
  rise?: number;
  /** pistol: rake angle in radians (default 0.28). */
  rake?: number;
  /** Swell at the butt (straight), default true. */
  knob?: boolean;
  /** Ferrule / collar ring at the top end in the accent material. */
  ferrule?: boolean;
  /** Grip anchor name, or false. Default 'grip'. */
  anchor?: string | false;
  /** Forward direction for the grip anchor (default +Z). */
  forward?: V3;
  /** Where along the handle the grip anchor sits (0..1, default per type). */
  at?: number;
  /** Straight handles: S-curve amplitude towards +Z (m), like an axe haft. */
  bend?: number;
}

/** Add a handle. Returns the grip point in frame coordinates. */
export function handle(b: B, o: HandleOpts): V3 {
  const anchor = o.anchor === undefined ? 'grip' : o.anchor;
  const fwd = o.forward ?? [0, 0, 1];
  const mark = (p: V3, along: V3, forward: V3 = fwd) => {
    if (anchor) b.mark(anchor, p, gripRot(along, forward));
    return p;
  };
  switch (o.type) {
    case 'straight':
    case 'wrapped':
    case 'pommel': {
      const len = o.len ?? 0.12;
      const r = o.r ?? 0.014;
      const oval = o.oval ?? 0.8;
      const knob = o.knob !== false && o.type !== 'pommel';
      const bend = o.bend ?? 0;
      b.add(
        sweep(
          bend
            ? [
                [0, 0, bend * 0.9],
                [0, len * 0.3, bend * 0.1],
                [0, len * 0.65, -bend * 0.25],
                [0, len, 0],
              ]
            : [
                [0, 0, 0],
                [0, len * 0.5, 0],
                [0, len, 0],
              ],
          (t) => {
            const swell = knob ? 1 + 0.22 * Math.exp(-Math.pow(t / 0.07, 2)) : 1;
            const belly = 1 + 0.06 * Math.sin(Math.PI * Math.min(1, t * 1.2));
            const top = 1 - 0.12 * t;
            const k = swell * belly * top;
            return [r * k, r * k * oval];
          },
          { seg: 14, radial: 12, caps: ['round', true], up: [0, 0, 1] },
        ),
        o.look,
      );
      if (o.type === 'wrapped' && o.accent) {
        const y0 = len * 0.08;
        const y1 = len * 0.62;
        const turns = Math.round((y1 - y0) / (r * 0.75));
        const pts = helix(r * 1.04, y1 - y0, turns, turns * 8).map(([x, y, z]) => [x * oval, y + y0, z] as V3);
        b.add(sweep(pts, r * 0.2, { seg: turns * 8, radial: 4, caps: false }), o.accent);
      }
      if (o.type === 'pommel') {
        b.add(sphere(r * 1.45, 14, 10), o.accent ?? o.look, { p: [0, -r * 0.9, 0] });
        if (o.accent) {
          const pts = helix(r * 1.03, len * 0.9, Math.round(len / (r * 0.9)), Math.round(len / (r * 0.9)) * 8).map(([x, y, z]) => [x, y + len * 0.04, z] as V3);
          b.add(sweep(pts, r * 0.18, { seg: pts.length - 1, radial: 4, caps: false }), o.accent);
        }
      }
      if (o.ferrule && o.accent) {
        b.add(lathe([[r * 0.95, len - r * 1.6], [r * 1.12, len - r * 1.5], [r * 1.12, len - r * 0.1], [r * 0.9, len]], 14, 40), o.accent);
      }
      return mark([0, len * (o.at ?? 0.32), 0], [0, 1, 0]);
    }
    case 'pistol': {
      const len = o.len ?? 0.11;
      const r = o.r ?? 0.018;
      const rake = o.rake ?? 0.28;
      const dy = -Math.cos(rake);
      const dz = -Math.sin(rake);
      const pts: V3[] = [];
      for (let i = 0; i <= 4; i++) {
        const t = i / 4;
        pts.push([0, dy * len * t, dz * len * t + 0.006 * Math.sin(Math.PI * t)]);
      }
      const prof = (t: number): [number, number] => {
        const fingers = 1 + 0.05 * Math.sin(t * Math.PI * 4 + 0.6) * (t < 0.85 ? 1 : 0);
        const flare = 1 + 0.18 * Math.max(0, (t - 0.82) / 0.18);
        return [r * 0.72 * flare, r * 1.25 * fingers * flare];
      };
      b.add(sweep(pts, prof, { seg: 12, radial: 12, caps: [false, 'round'], up: [1, 0, 0] }), o.look);
      if (o.accent) {
        // rubber overmold on the back and sides
        b.add(
          sweep(
            pts.map(([x, y, z]) => [x, y, z - r * 0.18] as V3),
            (t) => {
              const [a, c] = prof(t);
              return [a * 1.06, c * 0.95];
            },
            { seg: 12, radial: 12, caps: false, up: [1, 0, 0], section: (a) => [Math.cos(a), Math.sin(a) < -0.2 ? -0.2 + (Math.sin(a) + 0.2) * 0.3 : Math.sin(a)] },
          ),
          o.accent,
        );
      }
      return mark([0, dy * len * (o.at ?? 0.45), dz * len * (o.at ?? 0.45)], [0, -dy, -dz]);
    }
    case 'loop': {
      const a = o.a ?? [0, 0.08, 0];
      const c = o.b ?? [0, 0.02, 0];
      const out = o.out ?? [1, 0, 0];
      const reach = o.reach ?? 0.035;
      const r = o.r ?? 0.006;
      const P = (base: V3, k: number, lift: number): V3 => [base[0] + out[0] * reach * k, base[1] + out[1] * reach * k + lift, base[2] + out[2] * reach * k];
      const mid: V3 = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2];
      const span = Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]);
      const pts: V3[] = [P(a, -0.15, 0), P(a, 0.55, span * 0.06), P(mid, 1, 0), P(c, 0.6, -span * 0.04), P(c, -0.15, 0)];
      b.add(sweep(pts, (t) => [r * (1 - 0.15 * Math.sin(Math.PI * t)), r * 1.25 * (1 - 0.1 * Math.sin(Math.PI * t))], { seg: 22, radial: 10, caps: true }), o.look);
      return mark(P(mid, 1, 0), [a[0] - c[0], a[1] - c[1], a[2] - c[2]], [-out[0], -out[1], -out[2]]);
    }
    case 'bail':
    case 'arch': {
      const span = o.span ?? 0.12;
      const rise = o.rise ?? span * 0.7;
      const r = o.r ?? (o.type === 'bail' ? 0.0035 : 0.009);
      const hx = span / 2;
      if (o.type === 'bail') {
        const pts: V3[] = [];
        for (let i = 0; i <= 16; i++) {
          const t = i / 16;
          const a = Math.PI * (1 - t);
          pts.push([Math.cos(a) * hx, Math.pow(Math.sin(a), 0.75) * rise, 0]);
        }
        b.add(sweep(pts, r, { seg: 40, radial: 8, caps: 'round' }), o.look);
        // eyelets at the lugs
        for (const s of [-1, 1]) b.add(torus(r * 2.2, r * 0.8, 6, 12), o.look, { p: [s * hx, 0, 0], r: [0, Math.PI / 2, 0] });
        if (o.accent) {
          const grip: V3[] = [];
          for (let i = 0; i <= 10; i++) {
            const t = 0.32 + (i / 10) * 0.36;
            const a = Math.PI * (1 - t);
            grip.push([Math.cos(a) * hx, Math.pow(Math.sin(a), 0.75) * rise, 0]);
          }
          b.add(sweep(grip, (t) => r * (2.6 - 0.5 * Math.pow(2 * t - 1, 2)), { seg: 16, radial: 10, caps: 'round' }), o.accent);
        }
        return mark([0, rise, 0], [1, 0, 0], [0, -1, 0]);
      }
      // rigid arch: posts and a thick grip bar
      const postR = r * 0.55;
      const pts: V3[] = [
        [-hx, 0, 0],
        [-hx * 0.98, rise * 0.75, 0],
        [-hx * 0.8, rise, 0],
        [hx * 0.8, rise, 0],
        [hx * 0.98, rise * 0.75, 0],
        [hx, 0, 0],
      ];
      b.add(sweep(pts, postR, { seg: 30, radial: 8, caps: 'round' }), o.accent ?? o.look);
      b.add(
        sweep(
          [
            [-hx * 0.72, rise, 0],
            [0, rise + r * 0.15, 0],
            [hx * 0.72, rise, 0],
          ],
          (t) => r * (1 - 0.18 * Math.pow(2 * t - 1, 2)),
          { seg: 14, radial: 12, caps: 'round' },
        ),
        o.look,
      );
      return mark([0, rise, 0], [1, 0, 0], [0, -1, 0]);
    }
    case 'knob': {
      const r = o.r ?? 0.012;
      const h = o.len ?? r * 1.4;
      b.add(lathe([[0, 0], [r * 0.55, 0], [r * 0.45, h * 0.4], [r, h * 0.7], [r * 0.85, h * 0.98], [0, h]], 14, 45), o.look);
      if (anchor && o.anchor) b.mark(anchor, [0, h, 0]);
      return [0, h, 0];
    }
    case 'T':
    case 'D': {
      const len = o.len ?? 0.1;
      const span = o.span ?? 0.11;
      const r = o.r ?? 0.012;
      if (o.type === 'T') {
        b.add(sweep([[0, 0, 0], [0, len, 0]], r * 0.9, { seg: 2, radial: 10, caps: false }), o.look);
        b.add(sweep([[-span / 2, len, 0], [0, len + r * 0.3, 0], [span / 2, len, 0]], (t) => r * (1.15 - 0.2 * Math.pow(2 * t - 1, 2)), { seg: 10, radial: 10, caps: 'round' }), o.accent ?? o.look);
        return mark([0, len, 0], [1, 0, 0]);
      }
      const hx = span / 2;
      const h = o.rise ?? span * 0.9;
      const pts: V3[] = [
        [-r * 0.5, 0, 0],
        [-hx, h * 0.45, 0],
        [-hx * 0.95, h, 0],
        [hx * 0.95, h, 0],
        [hx, h * 0.45, 0],
        [r * 0.5, 0, 0],
      ];
      b.add(sweep(pts, r * 0.75, { seg: 30, radial: 8, caps: true }), o.look);
      b.add(sweep([[-hx * 0.9, h, 0], [hx * 0.9, h, 0]], r, { seg: 2, radial: 10, caps: 'round' }), o.accent ?? o.look);
      return mark([0, h, 0], [1, 0, 0]);
    }
  }
}
