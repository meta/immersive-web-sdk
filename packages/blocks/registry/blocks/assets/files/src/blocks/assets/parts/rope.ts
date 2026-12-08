/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * rope() / cable(): a tube along a catenary or a spline (rope can be 3 twisted strands).
 * chain(): linked torus chain along a path. spring(): helix coil along +Y.
 */

import { CatmullRomCurve3, Vector3 } from '@iwsdk/core';
import type { V3 } from '../core.js';
import { aim, type B } from '../builder.js';
import { catenary, helix, sweep, torus } from '../geo.js';
import type { Look } from '../look.js';

export interface RopeOpts {
  /** End points (catenary between them) or an explicit path. */
  a?: V3;
  b?: V3;
  pts?: V3[];
  /** Sag at the middle in metres (catenary). */
  sag?: number;
  r?: number;
  look: Look;
  /** Twisted 3-strand rope: turns per metre (0 = smooth cable). */
  twist?: number;
  /** Samples along the path (default from length). */
  seg?: number;
  /** End anchor names, e.g. ['a', 'b'], or false. Default false. */
  ends?: [string, string] | false;
}

function pathOf(o: RopeOpts): V3[] {
  if (o.pts) return o.pts;
  return catenary(o.a ?? [0, 0, 0], o.b ?? [1, 0, 0], o.sag ?? 0, 16);
}

/** Rope or cable. Returns the path used. */
export function rope(b: B, o: RopeOpts): V3[] {
  const pts = pathOf(o);
  const r = o.r ?? 0.006;
  const curve = new CatmullRomCurve3(
    pts.map((p) => new Vector3(...p)),
    false,
    'centripetal',
  );
  const L = curve.getLength();
  const seg = o.seg ?? Math.max(8, Math.min(160, Math.round(L / Math.max(0.01, r * 2.5))));
  if (o.twist && o.twist > 0) {
    const turns = o.twist * L;
    const n = Math.max(seg, Math.round(turns * 10));
    const frames = curve.computeFrenetFrames(n, false);
    for (let k = 0; k < 3; k++) {
      const strand: V3[] = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const p = curve.getPointAt(t);
        const ph = t * turns * Math.PI * 2 + (k * Math.PI * 2) / 3;
        const N = frames.normals[i];
        const Bv = frames.binormals[i];
        const off = r * 0.42;
        strand.push([p.x + (N.x * Math.cos(ph) + Bv.x * Math.sin(ph)) * off, p.y + (N.y * Math.cos(ph) + Bv.y * Math.sin(ph)) * off, p.z + (N.z * Math.cos(ph) + Bv.z * Math.sin(ph)) * off]);
      }
      b.add(sweep(strand, r * 0.6, { seg: n, radial: 5, caps: true, curve: 'linear' }), o.look);
    }
  } else {
    b.add(sweep(pts, r, { seg, radial: r > 0.01 ? 10 : 7, caps: true }), o.look);
  }
  if (o.ends) {
    b.mark(o.ends[0], pts[0]);
    b.mark(o.ends[1], pts[pts.length - 1]);
  }
  return pts;
}

/** Smooth cable (rope without twist). */
export function cable(b: B, o: Omit<RopeOpts, 'twist'>): V3[] {
  return rope(b, { ...o, twist: 0 });
}

export interface ChainOpts {
  a?: V3;
  b?: V3;
  pts?: V3[];
  sag?: number;
  /** Outer link length (default 0.03) and wire radius (default link / 9). */
  link?: number;
  wire?: number;
  look: Look;
  ends?: [string, string] | false;
}

/** Linked chain along a path. Returns the number of links. */
export function chain(b: B, o: ChainOpts): number {
  const pts = pathOf({ ...o, look: o.look });
  const link = o.link ?? 0.03;
  const wire = o.wire ?? link / 9;
  const curve = new CatmullRomCurve3(
    pts.map((p) => new Vector3(...p)),
    false,
    'centripetal',
  );
  const L = curve.getLength();
  const pitch = link - wire * 2.2;
  const n = Math.max(1, Math.floor(L / pitch));
  const proto = link < 0.05 ? torus(link * 0.28, wire, 4, 6) : torus(link * 0.28, wire, 6, 12);
  proto.scale(1, (link * 0.5 - wire) / (link * 0.28), 1);
  // the long axis of the link is +Y; aim() turns +Z, so rotate the prototype so its long axis is +Z
  proto.rotateX(Math.PI / 2);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const p = curve.getPointAt(t);
    const d = curve.getTangentAt(t);
    const up: V3 = Math.abs(d.y) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const r = aim([d.x, d.y, d.z], up);
    const g = proto.clone();
    if (i % 2) g.rotateZ(Math.PI / 2);
    b.add(g, o.look, { p: [p.x, p.y, p.z], r });
  }
  proto.dispose();
  if (o.ends) {
    b.mark(o.ends[0], pts[0]);
    b.mark(o.ends[1], pts[pts.length - 1]);
  }
  return n;
}

/** Helix coil standing on y = 0. */
export function spring(b: B, o: { r: number; len: number; turns: number; wire?: number; look: Look }): void {
  const pts = helix(o.r, o.len, o.turns);
  b.add(sweep(pts, o.wire ?? o.r * 0.12, { seg: pts.length * 2, radial: 6, caps: true }), o.look);
}
