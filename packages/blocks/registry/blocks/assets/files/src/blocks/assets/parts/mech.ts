/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Moving mechanical parts. Each returns the named pivot part (a B) so callers
 * can add more to it; the Object3D of the same name rotates / slides it.
 * - wheel(): axle along X, centred on its pivot (spin rotation.x).
 * - gear(): faces +Z, axle along Z (spin rotation.z).
 * - door(): pivot on the hinge edge, swings about Y. lid(): pivot on the back edge, opens about X.
 * - drawer(): slides along +Z. hinge(): decorative barrel hinge along Y.
 */

import { lathe, rbox, rod, TAU, type V3 } from '../core.js';
import type { B } from '../builder.js';
import { cyl, extrude, sphere, torus } from '../geo.js';
import type { Look } from '../look.js';
import { Shape } from '@iwsdk/core';
import { handle } from './handle.js';

export type WheelStyle = 'car' | 'cart' | 'bike' | 'ship' | 'valve' | 'caster';

export interface WheelOpts {
  r: number;
  width?: number;
  style?: WheelStyle;
  /** Tyre / rim material (wood for cart and ship). */
  look: Look;
  /** Hub / spokes / metal band material. */
  rim?: Look;
  spokes?: number;
  /** Pivot part name (default 'wheel'). */
  name?: string;
  /** Placement of the pivot in the frame. */
  at?: V3;
}

/** A wheel on its own pivot part. */
export function wheel(b: B, o: WheelOpts): B {
  const w = b.part(o.name ?? 'wheel', { p: o.at ?? [0, 0, 0] });
  const r = o.r;
  const width = o.width ?? r * 0.35;
  const style = o.style ?? 'car';
  const rim = o.rim ?? 'metal.steel';
  const rx = (g: ReturnType<typeof lathe>) => g.rotateZ(Math.PI / 2);
  if (style === 'car' || style === 'caster') {
    const hw = width / 2;
    const tyre = lathe(
      [
        [r * 0.62, -hw * 0.9],
        [r * 0.9, -hw],
        [r * 0.98, -hw * 0.82],
        [r, -hw * 0.4],
        [r, hw * 0.4],
        [r * 0.98, hw * 0.82],
        [r * 0.9, hw],
        [r * 0.62, hw * 0.9],
      ],
      style === 'caster' ? 18 : 28,
      35,
    );
    // tread grooves as darker bands
    w.add(rx(tyre), o.look);
    const disc = lathe([[0, hw * 0.55], [r * 0.6, hw * 0.55], [r * 0.64, hw * 0.3], [r * 0.64, -hw * 0.3], [r * 0.6, -hw * 0.55], [0, -hw * 0.55]], 20, 40);
    w.add(rx(disc), rim);
    if (style === 'car') {
      const n = o.spokes ?? 5;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        w.add(rbox(width * 0.18, r * 0.36, r * 0.12, r * 0.04), 'metal.dark', { p: [hw * 0.56, Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36], r: [a, 0, 0] });
      }
      w.add(cyl(r * 0.16, width * 0.12, 12).rotateZ(-Math.PI / 2), rim, { p: [hw * 0.55, 0, 0] });
    }
  } else if (style === 'cart' || style === 'ship' || style === 'valve' || style === 'bike') {
    const ringR = style === 'bike' ? r * 0.98 : style === 'ship' ? r * 0.7 : r * 0.9;
    const tube = style === 'bike' ? r * 0.035 : style === 'valve' ? r * 0.09 : style === 'ship' ? r * 0.06 : r * 0.08;
    const ring = torus(ringR, tube, 8, 36);
    ring.scale(1, 1, style === 'cart' ? width / (tube * 2) : 1);
    ring.rotateY(Math.PI / 2);
    w.add(ring, o.look);
    if (style === 'cart') {
      const band = torus(ringR + tube * 0.9, tube * 0.35, 5, 36);
      band.scale(1, 1, (width * 1.05) / (tube * 0.7));
      band.rotateY(Math.PI / 2);
      w.add(band, rim);
    }
    if (style === 'bike') w.add(torus(r * 0.93, r * 0.025, 6, 36).rotateY(Math.PI / 2), rim);
    const n = o.spokes ?? (style === 'bike' ? 16 : style === 'ship' ? 8 : style === 'valve' ? 4 : 10);
    const hubR = style === 'bike' ? r * 0.05 : r * 0.16;
    const spokeR = style === 'bike' ? 0.0012 : style === 'ship' ? r * 0.04 : r * 0.045;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const outer = style === 'ship' ? r * 0.98 : ringR;
      w.add(rod([0, Math.cos(a) * hubR, Math.sin(a) * hubR], [0, Math.cos(a) * outer, Math.sin(a) * outer], spokeR, spokeR * (style === 'ship' ? 0.8 : 1), 6), style === 'bike' ? rim : o.look);
      if (style === 'ship') {
        const hr = r * 0.055;
        w.add(lathe([[0, 0], [hr, 0.0], [hr * 1.2, r * 0.08], [hr * 0.8, r * 0.16], [hr * 1.1, r * 0.22], [0, r * 0.25]], 8, 40), o.look, {
          p: [0, Math.cos(a) * r * 0.98, Math.sin(a) * r * 0.98],
          r: [a, 0, 0],
        });
      }
    }
    const hub = lathe([[0, -width * 0.5], [hubR, -width * 0.5], [hubR * 1.1, 0], [hubR, width * 0.5], [0, width * 0.5]], 14, 40);
    w.add(rx(hub), style === 'bike' ? rim : style === 'valve' ? o.look : rim);
  }
  w.mark('axle', [0, 0, 0]);
  return w;
}

export interface GearOpts {
  teeth: number;
  r: number;
  thickness?: number;
  look: Look;
  /** Centre hole radius (0 = none). */
  hole?: number;
  name?: string;
  at?: V3;
}

/** Extruded toothed gear facing +Z on its own pivot part. */
export function gear(b: B, o: GearOpts): B {
  const g = b.part(o.name ?? 'gear', { p: o.at ?? [0, 0, 0] });
  const n = o.teeth;
  const R = o.r;
  const tooth = Math.min(R * 0.18, ((TAU * R) / n) * 0.45);
  const s = new Shape();
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * TAU;
    const da = TAU / n;
    const pts: [number, number][] = [
      [a0, R - tooth],
      [a0 + da * 0.12, R - tooth],
      [a0 + da * 0.25, R],
      [a0 + da * 0.5, R],
      [a0 + da * 0.63, R - tooth],
      [a0 + da, R - tooth],
    ];
    pts.forEach(([a, rr], k) => {
      const x = Math.cos(a) * rr;
      const y = Math.sin(a) * rr;
      if (i === 0 && k === 0) s.moveTo(x, y);
      else s.lineTo(x, y);
    });
  }
  s.closePath();
  if (o.hole) {
    const h = new Shape();
    h.absarc(0, 0, o.hole, 0, TAU, true);
    s.holes.push(h);
  }
  const t = o.thickness ?? R * 0.25;
  g.add(extrude(s, t, { bevel: Math.min(0.002, t * 0.15), bevelSegs: 1, curveSegs: 12 }), o.look);
  g.mark('axle', [0, 0, 0]);
  return g;
}

export interface DoorOpts {
  w: number;
  h: number;
  t?: number;
  /** Which edge the hinge is on (seen from the front, +Z). Default 'left'. */
  side?: 'left' | 'right';
  look: Look;
  /** Panel and handle materials. */
  panel?: Look;
  handleLook?: Look;
  handleType?: 'knob' | 'bar' | 'none';
  name?: string;
  /** Position of the door's bottom centre in the frame. */
  at?: V3;
}

/** A hinged door leaf facing +Z; its pivot part sits on the hinge edge (rotate .y to open). */
export function door(b: B, o: DoorOpts): B {
  const t = o.t ?? 0.035;
  const side = o.side ?? 'left';
  const sx = side === 'left' ? 1 : -1;
  const at = o.at ?? [0, 0, 0];
  const d = b.part(o.name ?? 'door', { p: [at[0] - (sx * o.w) / 2, at[1], at[2]] });
  const f = Math.min(o.w, o.h) * 0.12;
  const leaf = d.at({ p: [(sx * o.w) / 2, 0, 0] });
  leaf.add(rbox(o.w, o.h, t, Math.min(0.006, t * 0.2)), o.look, { p: [0, o.h / 2, 0] });
  leaf.add(rbox(o.w - f * 2, o.h * 0.38, t * 0.4, 0.004), o.panel ?? o.look, { p: [0, o.h * 0.72, t * 0.42] });
  leaf.add(rbox(o.w - f * 2, o.h * 0.38, t * 0.4, 0.004), o.panel ?? o.look, { p: [0, o.h * 0.26, t * 0.42] });
  const hx = sx * (o.w / 2 - Math.max(0.05, o.w * 0.12));
  const ht = o.handleType ?? 'knob';
  if (ht === 'knob') {
    leaf.add(cyl(0.022, 0.012, 14).rotateX(Math.PI / 2), o.handleLook ?? 'metal.brass', { p: [hx, o.h * 0.47, t / 2] });
    leaf.add(sphere(0.026, 14, 10), o.handleLook ?? 'metal.brass', { p: [hx, o.h * 0.47, t / 2 + 0.05] });
    leaf.add(rod([hx, o.h * 0.47, t / 2], [hx, o.h * 0.47, t / 2 + 0.045], 0.008), o.handleLook ?? 'metal.brass');
  } else if (ht === 'bar') {
    handle(leaf.at({ p: [hx, o.h * 0.47 - 0.12, t / 2 + 0.03] }), { type: 'straight', len: 0.24, r: 0.012, look: o.handleLook ?? 'metal.steel', knob: false, anchor: false });
  }
  leaf.mark('handle', [hx, o.h * 0.47, t / 2 + 0.03]);
  return d;
}

export interface LidOpts {
  w: number;
  d: number;
  t?: number;
  look: Look;
  /** Lid pivot (back edge, bottom of the lid) in frame coords. */
  at?: V3;
  name?: string;
  /** Rounded edges radius. */
  r?: number;
}

/** A flat lid hinged on its back edge (rotate .x negative to open). Returns the pivot part. */
export function lid(b: B, o: LidOpts): B {
  const t = o.t ?? 0.012;
  const at = o.at ?? [0, 0, -o.d / 2];
  const l = b.part(o.name ?? 'lid', { p: at });
  l.add(rbox(o.w, t, o.d, o.r ?? Math.min(0.006, t * 0.4)), o.look, { p: [0, t / 2, o.d / 2] });
  l.mark('hinge', [0, 0, 0]);
  return l;
}

export interface DrawerOpts {
  w: number;
  h: number;
  d: number;
  look: Look;
  front?: Look;
  handleLook?: Look;
  /** Bottom centre of the drawer front face (frame coords). */
  at?: V3;
  name?: string;
}

/** A drawer that slides along +Z: open box with a front panel and a bar pull; marks `inside`. */
export function drawer(b: B, o: DrawerOpts): B {
  const at = o.at ?? [0, 0, 0];
  const dr = b.part(o.name ?? 'drawer', { p: at });
  const t = 0.012;
  dr.add(rbox(o.w, o.h, 0.02, 0.004), o.front ?? o.look, { p: [0, o.h / 2, -0.01] });
  dr.add(rbox(o.w - 0.02, 0.008, o.d - 0.02, 0.002), o.look, { p: [0, 0.012, -o.d / 2] });
  for (const s of [-1, 1]) dr.add(rbox(t, o.h * 0.8, o.d - 0.02, 0.002), o.look, { p: [s * (o.w / 2 - 0.01 - t / 2), o.h * 0.42, -o.d / 2] });
  dr.add(rbox(o.w - 0.02, o.h * 0.8, t, 0.002), o.look, { p: [0, o.h * 0.42, -o.d + 0.016] });
  handle(dr.at({ p: [-Math.min(0.06, o.w * 0.25), o.h * 0.55, 0.012], r: [0, 0, -Math.PI / 2] }), { type: 'straight', len: Math.min(0.12, o.w * 0.5), r: 0.006, look: o.handleLook ?? 'metal.steel', knob: false, anchor: false });
  dr.mark('inside', [0, 0.016, -o.d / 2]);
  return dr;
}

/** Decorative barrel hinge (knuckles along Y), standing on y = 0. */
export function hinge(b: B, o: { len: number; r?: number; look: Look }): void {
  const r = o.r ?? 0.004;
  const n = 3;
  for (let i = 0; i < n; i++) b.add(cyl(r, (o.len / n) * 0.92, 10), o.look, { p: [0, (i * o.len) / n, 0] });
}
