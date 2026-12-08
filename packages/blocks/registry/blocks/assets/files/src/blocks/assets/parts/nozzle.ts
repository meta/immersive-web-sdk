/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * nozzleTip(): spray and squeeze tips growing along +Y from the origin. Sets
 * `tip` at the end and `aim` (+Z = spray direction, i.e. along the nozzle).
 * spout(): a tapered pouring spout from a vessel wall to its lip; sets `spout`
 * (+Z = pour direction along the end of the spout).
 */

import { Vector3 } from '@iwsdk/core';
import { lathe, type V3 } from '../core.js';
import { aim, type B } from '../builder.js';
import { cyl, sweep, torus } from '../geo.js';
import type { Look } from '../look.js';

export type NozzleType = 'hose' | 'fireHose' | 'spray' | 'horn' | 'sprayCan' | 'piping' | 'glue' | 'rose';

export interface NozzleOpts {
  type: NozzleType;
  look: Look;
  /** Secondary material (rubber grip, brass band, actuator). */
  accent?: Look;
  /** Scale factor on the default size. */
  size?: number;
  anchors?: boolean;
}

/** Add a nozzle growing along +Y. Returns the tip point. */
export function nozzleTip(b: B, o: NozzleOpts): V3 {
  const k = o.size ?? 1;
  let tipY = 0;
  switch (o.type) {
    case 'hose':
    case 'fireHose': {
      const L = (o.type === 'fireHose' ? 0.3 : 0.12) * k;
      const R = (o.type === 'fireHose' ? 0.03 : 0.016) * k;
      b.add(
        lathe(
          [
            [0, 0],
            [R, 0],
            [R, L * 0.12],
            [R * 0.86, L * 0.16],
            [R * 0.8, L * 0.55],
            [R * 0.45, L * 0.94],
            [R * 0.38, L],
            [0, L],
          ],
          18,
          40,
        ),
        o.look,
      );
      if (o.accent) {
        b.add(cyl(R * 1.06, L * 0.1, 18), o.accent, { p: [0, L * 0.02, 0] });
        for (const y of [0.3, 0.42]) b.add(torus(R * 0.82, R * 0.08, 6, 18), o.accent, { p: [0, L * y, 0], r: [Math.PI / 2, 0, 0] });
      }
      tipY = L;
      break;
    }
    case 'spray': {
      // trigger-sprayer head: shroud, nozzle and a trigger
      const s = 0.012 * k;
      b.add(lathe([[0, 0], [s * 1.6, 0], [s * 1.5, s * 1.6], [s * 1.1, s * 2.2], [0, s * 2.3]], 14, 40), o.look);
      b.add(cyl(s * 0.35, s * 2.2, 10, s * 0.28), o.look, { p: [0, s * 2.1, 0], r: [Math.PI / 2, 0, 0] });
      tipY = s * 2.2;
      if (o.anchors !== false) {
        b.mark('tip', [0, s * 2.1, s * 2.2]);
        b.mark('aim', [0, s * 2.1, s * 2.2]);
      }
      return [0, s * 2.1, s * 2.2];
    }
    case 'horn': {
      const L = 0.16 * k;
      b.add(lathe([[0, 0], [0.012 * k, 0], [0.016 * k, L * 0.3], [0.035 * k, L * 0.92], [0.038 * k, L], [0.03 * k, L], [0.0, L * 0.6]], 18, 40), o.look);
      tipY = L;
      break;
    }
    case 'sprayCan': {
      const s = 0.02 * k;
      b.add(lathe([[0, 0], [s, 0], [s * 0.98, s * 0.5], [s * 0.7, s * 0.9], [0, s]], 16, 40), o.look);
      b.add(cyl(s * 0.42, s * 0.6, 12), o.accent ?? o.look, { p: [0, s * 0.85, 0] });
      tipY = s * 1.45;
      break;
    }
    case 'piping': {
      const L = 0.03 * k;
      const n = 8;
      const pts: [number, number][] = [[0, 0], [0.011 * k, 0], [0.004 * k, L], [0, L]];
      const g = lathe(pts, n * 2, 20);
      const p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const a = Math.atan2(p.getZ(i), p.getX(i));
        const f = 1 + 0.18 * Math.cos(a * n);
        p.setXYZ(i, p.getX(i) * f, p.getY(i), p.getZ(i) * f);
      }
      g.computeVertexNormals();
      b.add(g, o.look);
      tipY = L;
      break;
    }
    case 'glue': {
      const L = 0.032 * k;
      b.add(lathe([[0, 0], [0.012 * k, 0], [0.012 * k, L * 0.25], [0.008 * k, L * 0.35], [0.0045 * k, L * 0.82], [0.0018 * k, L], [0, L]], 16, 40), o.look);
      tipY = L;
      break;
    }
    case 'rose': {
      const R = 0.035 * k;
      b.add(lathe([[0, 0], [0.01 * k, 0], [R * 0.95, R * 0.9], [R, R * 1.05], [R * 0.6, R * 1.12], [0, R * 1.15]], 18, 40), o.look);
      tipY = R * 1.1;
      break;
    }
  }
  if (o.anchors !== false) {
    b.mark('tip', [0, tipY, 0]);
    b.mark('aim', [0, tipY, 0], [-Math.PI / 2, 0, 0]);
  }
  return [0, tipY, 0];
}

export interface SpoutOpts {
  /** Root on the vessel wall and lip position (frame coords). */
  from: V3;
  to: V3;
  /** Radius at the root and at the lip. */
  r0: number;
  r1: number;
  look: Look;
  /** Extra control point offset that bends the spout (e.g. [0, -0.02, 0.01] for a swan neck). */
  bend?: V3;
  /** Anchor name (default 'spout'), or false. */
  anchor?: string | false;
}

/** A tapered spout tube with a rolled lip. Returns the pour direction. */
export function spout(b: B, o: SpoutOpts): V3 {
  const A = new Vector3(...o.from);
  const C = new Vector3(...o.to);
  const mid = A.clone().lerp(C, 0.5);
  if (o.bend) mid.add(new Vector3(...o.bend));
  const pts: V3[] = [
    [A.x, A.y, A.z],
    [mid.x, mid.y, mid.z],
    [C.x, C.y, C.z],
  ];
  b.add(sweep(pts, (t) => o.r0 + (o.r1 - o.r0) * Math.pow(t, 0.8), { seg: 16, radial: 12, caps: false }), o.look);
  const dir = C.clone().sub(mid).normalize();
  // lip ring and a dark opening so it reads as hollow
  const ring = torus(o.r1 * 0.95, Math.max(0.0012, o.r1 * 0.16), 6, 14);
  b.add(ring, o.look, { p: [C.x, C.y, C.z], r: aim([dir.x, dir.y, dir.z]) });
  const cap = cyl(o.r1 * 0.92, 0.0006, 12);
  cap.rotateX(Math.PI / 2);
  b.add(cap, 'ink', { p: [C.x - dir.x * 0.001, C.y - dir.y * 0.001, C.z - dir.z * 0.001], r: aim([dir.x, dir.y, dir.z]) });
  if (o.anchor !== false) b.mark(o.anchor ?? 'spout', [C.x, C.y, C.z], aim([dir.x, dir.y, dir.z]));
  return [dir.x, dir.y, dir.z];
}
