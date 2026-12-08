/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * head(): striking heads. Canonical frame: the handle top enters the head at
 * the origin from below (handle along -Y), the head's long axis runs along Z
 * with the striking face towards +Z. Sets `strike` (+Z = striking direction)
 * and, for claw hammers, `claw`.
 */

import { lathe, rbox, rod, type V3 } from '../core.js';
import type { B } from '../builder.js';
import { blob, ellipsoid, sweep } from '../geo.js';
import { type Look, tint } from '../look.js';

export type HeadType = 'claw' | 'ballPeen' | 'crossPeen' | 'sledge' | 'mallet' | 'rubberMallet' | 'pestle' | 'gong' | 'tenderiser';

export interface HeadOpts {
  type: HeadType;
  look: Look;
  /** Face / wrap / rubber material. */
  accent?: Look;
  /** Overall head length along Z (default per type). */
  size?: number;
  anchors?: boolean;
}

/** Add a striking head. Returns the strike point. */
export function head(b: B, o: HeadOpts): V3 {
  const t = o.type;
  let strike: V3 = [0, 0, 0.05];
  const face = o.accent ?? o.look;
  if (t === 'claw' || t === 'ballPeen' || t === 'crossPeen' || t === 'sledge') {
    const L = o.size ?? (t === 'sledge' ? 0.2 : 0.12);
    const r = L * (t === 'sledge' ? 0.2 : 0.15);
    // body around the eye
    b.add(rbox(r * 1.6, r * 2.4, r * 2.2, r * 0.25), o.look, { p: [0, 0, 0] });
    // striking side: waisted neck to a round face
    const neck = lathe(
      [
        [0, 0],
        [r * 0.95, 0],
        [r * 0.72, L * 0.18],
        [r * 0.9, L * 0.38],
        [r * 1.02, L * 0.43],
        [r * 0.9, L * 0.45],
        [0, L * 0.45],
      ],
      16,
      40,
    );
    neck.rotateX(Math.PI / 2);
    b.add(neck, o.look, { p: [0, 0, r * 0.6] });
    strike = [0, 0, r * 0.6 + L * 0.45];
    if (t === 'claw') {
      for (const s of [-1, 1]) {
        b.add(
          sweep(
            [
              [s * r * 0.35, 0, -r * 0.6],
              [s * r * 0.4, -r * 0.4, -L * 0.3],
              [s * r * 0.42, -r * 1.6, -L * 0.48],
            ],
            (u) => [r * 0.32 * (1 - u * 0.65), r * 0.75 * (1 - u * 0.5)],
            { seg: 10, radial: 6, caps: true, up: [0, 1, 0] },
          ),
          o.look,
        );
      }
      if (o.anchors !== false) b.mark('claw', [0, -r * 1.6, -L * 0.48]);
    } else if (t === 'ballPeen') {
      const ball = lathe([[0, 0], [r * 0.7, 0], [r * 0.55, L * 0.15], [r * 0.85, L * 0.3], [r * 0.5, L * 0.4], [0, L * 0.42]], 14, 50);
      ball.rotateX(-Math.PI / 2);
      b.add(ball, o.look, { p: [0, 0, -r * 0.6] });
    } else {
      // cross peen / sledge back: tapering wedge or a second face
      if (t === 'sledge') {
        const back = neck.clone();
        back.rotateY(Math.PI);
        b.add(back, o.look, { p: [0, 0, -r * 0.6] });
      } else b.add(rbox(r * 0.5, r * 2.0, L * 0.4, r * 0.15), o.look, { p: [0, 0, -r * 0.6 - L * 0.18] });
    }
    // polished faces
    b.add(lathe([[0, 0], [r * 0.98, 0], [r * 0.98, 0.002], [0, 0.003]], 16, 40).rotateX(Math.PI / 2), face, { p: [0, 0, strike[2] - 0.0005] });
  } else if (t === 'mallet' || t === 'rubberMallet') {
    const L = o.size ?? 0.13;
    const r = L * 0.32;
    const g = lathe(
      [
        [0, -L / 2],
        [r * 0.92, -L / 2],
        [r, -L / 2 + r * 0.12],
        [r, L / 2 - r * 0.12],
        [r * 0.92, L / 2],
        [0, L / 2],
      ],
      18,
      40,
    );
    g.rotateX(Math.PI / 2);
    if (t === 'mallet') tint(g, (_x, _y, z) => 1 - 0.12 * (Math.abs(z) > L / 2 - 0.004 ? 1 : 0));
    b.add(g, t === 'rubberMallet' ? face : o.look);
    strike = [0, 0, L / 2];
  } else if (t === 'pestle') {
    const L = o.size ?? 0.16;
    const g = lathe([[0, 0], [L * 0.17, 0.004], [L * 0.2, L * 0.12], [L * 0.1, L * 0.5], [L * 0.08, L * 0.95], [0, L]], 16, 50);
    g.rotateX(Math.PI);
    b.add(g, o.look, { p: [0, L, 0] });
    strike = [0, 0, 0];
  } else if (t === 'gong') {
    const r = o.size ?? 0.035;
    b.add(blob(r, { seed: 4, amp: 0.05, detail: 2, smoothDeg: 70 }), face, { p: [0, r * 0.7, 0] });
    strike = [0, r * 0.7, r];
  } else if (t === 'tenderiser') {
    const L = o.size ?? 0.11;
    const r = L * 0.3;
    b.add(rbox(r * 1.8, r * 1.8, L, r * 0.2), o.look);
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++) b.add(rod([i * r * 0.32, j * r * 0.32, L / 2 - 0.001], [i * r * 0.32, j * r * 0.32, L / 2 + r * 0.22], r * 0.12, 0.0008, 4), o.look);
    strike = [0, 0, L / 2 + r * 0.2];
  }
  if (o.anchors !== false) b.mark('strike', strike);
  return strike;
}

/** A bulb / ball (pestle end, gong beater, swab tip) helper: an ellipsoid standing on y = 0. */
export function bulb(b: B, rx: number, ry: number, look: Look): void {
  b.add(ellipsoid(rx, ry, rx, 14, 10), look, { p: [0, ry, 0] });
}
