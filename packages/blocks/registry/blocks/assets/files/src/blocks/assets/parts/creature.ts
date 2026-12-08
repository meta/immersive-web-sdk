/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Creatures: quadruped() (dog, puppy, cat, fox, rabbit) with pivot parts,
 * wing(), fin(), tailChain() and insectBody(). Creatures face +Z, feet on y = 0.
 */

import { Color, type Object3D, Shape } from '@iwsdk/core';
import { paint, petal, type V3 } from '../core.js';
import { aim, type B } from '../builder.js';
import { ellipsoid, extrude, sphere, sweep } from '../geo.js';
import { doubleSided, type Look, tokenColor } from '../look.js';

export type Species = 'dog' | 'puppy' | 'cat' | 'fox' | 'rabbit';

interface SpeciesDef {
  len: number;
  h: number;
  head: number;
  snout: number;
  ear: 'flop' | 'point' | 'long';
  tail: number;
  legR: number;
  chunk: number;
}

const SPECIES: Record<Species, SpeciesDef> = {
  dog: { len: 0.72, h: 0.56, head: 0.11, snout: 0.09, ear: 'flop', tail: 0.32, legR: 0.034, chunk: 1 },
  puppy: { len: 0.38, h: 0.3, head: 0.085, snout: 0.045, ear: 'flop', tail: 0.12, legR: 0.026, chunk: 1.15 },
  cat: { len: 0.42, h: 0.27, head: 0.068, snout: 0.022, ear: 'point', tail: 0.3, legR: 0.018, chunk: 0.9 },
  fox: { len: 0.6, h: 0.38, head: 0.075, snout: 0.075, ear: 'point', tail: 0.38, legR: 0.02, chunk: 0.85 },
  rabbit: { len: 0.3, h: 0.22, head: 0.06, snout: 0.02, ear: 'long', tail: 0.04, legR: 0.02, chunk: 1.2 },
};

export interface QuadrupedOpts {
  species: Species;
  /** Coat, belly / muzzle and nose materials. */
  look: Look;
  belly?: Look;
  nose?: Look;
  /** Scale on the species size. */
  size?: number;
}

/**
 * A four-legged animal. Parts: body, neck (head), legFL/FR/BL/BR (shoulder / hip pivots), tail.
 * Anchors: head, mouth, back, eye, pawFL..pawBR.
 */
export function quadruped(b: B, o: QuadrupedOpts): SpeciesDef {
  const s = { ...SPECIES[o.species] };
  const k = o.size ?? 1;
  const L = s.len * k;
  const H = s.h * k;
  const belly = o.belly ?? o.look;
  const legLen = H * (o.species === 'rabbit' ? 0.35 : 0.55);
  const bodyY = legLen + H * 0.12;
  const br = (H - legLen) * 0.62 * s.chunk;
  const body = b.part('body', { p: [0, bodyY, 0] });
  body.add(
    sweep(
      [
        [0, 0, -L * 0.36],
        [0, br * 0.1, 0],
        [0, br * 0.15, L * 0.3],
      ],
      (t) => [br * (0.86 + 0.18 * Math.sin(Math.PI * t)) * 0.92, br * (0.9 + 0.15 * Math.sin(Math.PI * t))],
      { seg: 10, radial: 14, caps: 'round', up: [1, 0, 0] },
    ),
    o.look,
  );
  body.add(ellipsoid(br * 0.7, br * 0.5, L * 0.3, 12, 8), belly, { p: [0, -br * 0.45, L * 0.05] });
  // legs
  const legs: [string, number, number][] = [
    ['legFL', 1, L * 0.26],
    ['legFR', -1, L * 0.26],
    ['legBL', 1, -L * 0.3],
    ['legBR', -1, -L * 0.3],
  ];
  for (const [name, side, z] of legs) {
    const back = z < 0;
    const leg = body.part(name, { p: [side * br * 0.55, -br * 0.2, z] });
    const lr = s.legR * k * (back ? 1.15 : 1);
    const knee: V3 = back ? [0, -legLen * 0.45, -legLen * 0.12] : [0, -legLen * 0.5, legLen * 0.03];
    leg.add(sweep([[0, br * 0.3, 0], knee, [0, -(bodyY - br * 0.2) + lr * 1.2, back ? legLen * 0.02 : 0]], (t) => lr * (back ? 1.6 - 0.7 * t : 1.25 - 0.3 * t), { seg: 8, radial: 9, caps: [true, false] }), o.look);
    const pawY = -(bodyY - br * 0.2) + lr * 0.9;
    leg.add(ellipsoid(lr * 1.35, lr * 0.95, lr * 1.7, 10, 6), belly, { p: [0, pawY, lr * 0.6] });
    leg.mark(`paw${name.slice(3)}`, [0, pawY - lr * 0.9, lr * 0.6]);
  }
  // neck and head
  const neck = body.part('neck', { p: [0, br * 0.5, L * 0.3] });
  const hr = s.head * k;
  neck.add(sweep([[0, -br * 0.4, -br * 0.2], [0, hr * 0.6, hr * 0.3]], (t) => br * (0.62 - 0.22 * t), { seg: 4, radial: 10, caps: false }), o.look);
  const hc: V3 = [0, hr * 1.1, hr * 0.55];
  neck.add(ellipsoid(hr, hr * 0.92, hr * 1.02, 16, 12), o.look, { p: hc });
  const sn = s.snout * k;
  if (sn > 0.01) {
    neck.add(sweep([[0, hc[1] - hr * 0.2, hc[2] + hr * 0.5], [0, hc[1] - hr * 0.3, hc[2] + hr * 0.6 + sn]], (t) => [hr * (0.55 - 0.18 * t), hr * (0.45 - 0.12 * t)], { seg: 4, radial: 12, caps: [false, 'round'], up: [1, 0, 0] }), belly);
  } else {
    neck.add(ellipsoid(hr * 0.5, hr * 0.36, hr * 0.32, 10, 8), belly, { p: [0, hc[1] - hr * 0.3, hc[2] + hr * 0.78] });
  }
  const noseZ = hc[2] + hr * 0.6 + Math.max(sn, hr * 0.38);
  neck.add(ellipsoid(hr * 0.16, hr * 0.12, hr * 0.12, 10, 8), o.nose ?? 'ink', { p: [0, hc[1] - hr * 0.18, noseZ] });
  for (const side of [-1, 1]) {
    const ex = side * hr * 0.42;
    const eye: V3 = [ex, hc[1] + hr * 0.18, hc[2] + hr * 0.82];
    neck.add(ellipsoid(hr * 0.13, hr * 0.15, hr * 0.08, 10, 8), 'ink', { p: eye, r: aim([side * 0.35, 0.1, 1]) });
    neck.add(sphere(hr * 0.04, 6, 4), 'eye.white', { p: [eye[0] + hr * 0.04, eye[1] + hr * 0.06, eye[2] + hr * 0.07] });
    // ears
    if (s.ear === 'flop') {
      neck.add(ellipsoid(hr * 0.28, hr * 0.55, hr * 0.12, 10, 8), belly === o.look ? o.look : o.look, { p: [side * hr * 0.88, hc[1] + hr * 0.05, hc[2] - hr * 0.05], r: [0, 0, side * 0.35] });
    } else {
      const ear = new Shape();
      const ew = s.ear === 'long' ? hr * 0.32 : hr * 0.42;
      const eh = s.ear === 'long' ? hr * 1.6 : hr * 0.75;
      ear.moveTo(-ew, 0);
      ear.quadraticCurveTo(-ew * 0.6, eh * 0.7, 0, eh);
      ear.quadraticCurveTo(ew * 0.6, eh * 0.7, ew, 0);
      ear.closePath();
      neck.add(extrude(ear, hr * 0.08, { bevel: hr * 0.03 }), o.look, { p: [side * hr * 0.5, hc[1] + hr * 0.7, hc[2] - hr * 0.1], r: [-0.15, 0, -side * 0.3] });
    }
  }
  neck.mark('head', hc);
  neck.mark('eye', [0, hc[1] + hr * 0.18, hc[2] + hr * 0.9]);
  neck.mark('mouth', [0, hc[1] - hr * 0.45, noseZ - hr * 0.1]);
  // tail
  const tail = body.part('tail', { p: [0, br * 0.4, -L * 0.42] });
  const tl = s.tail * k;
  if (o.species === 'rabbit') tail.add(sphere(tl * 1.2, 10, 8), belly, { p: [0, 0, -tl * 0.3] });
  else {
    const fox = o.species === 'fox';
    tail.add(
      sweep(
        [
          [0, 0, 0],
          [0, tl * 0.35, -tl * 0.45],
          [0, tl * 0.75, -tl * 0.8],
        ],
        (t) => (fox ? s.legR * k * (1.2 + 1.6 * Math.sin(Math.PI * Math.min(1, t * 1.1))) : s.legR * k * (0.8 - 0.45 * t)),
        { seg: 8, radial: 8, caps: 'round' },
      ),
      o.look,
    );
  }
  body.mark('back', [0, br * 0.95, 0]);
  return s;
}

/** Sit / stand pose for a quadruped (rotations reset first). */
export function setQuadPose(root: Object3D, pose: 'stand' | 'sit' | 'lie'): void {
  const set = (n: string, x: number) => {
    const o = root.getObjectByName(n);
    if (o) o.rotation.set(x, 0, 0);
  };
  const body = root.getObjectByName('body');
  if (body && body.userData.baseY === undefined) body.userData.baseY = body.position.y;
  const by = (body?.userData.baseY as number) ?? 0;
  if (pose === 'stand') {
    ['legFL', 'legFR', 'legBL', 'legBR', 'neck', 'tail'].forEach((n) => set(n, 0));
    if (body) {
      body.rotation.set(0, 0, 0);
      body.position.y = by;
    }
  } else if (pose === 'sit') {
    if (body) {
      body.rotation.set(-0.55, 0, 0);
      body.position.y = by * 0.8;
    }
    set('legFL', 0.55);
    set('legFR', 0.55);
    set('legBL', -0.9);
    set('legBR', -0.9);
    set('neck', 0.45);
    set('tail', 0.6);
  } else {
    if (body) {
      body.rotation.set(0, 0, 0);
      body.position.y = by * 0.45;
    }
    set('legFL', -1.4);
    set('legFR', -1.4);
    set('legBL', 1.3);
    set('legBR', 1.3);
    set('neck', -0.1);
    set('tail', -0.3);
  }
  root.userData.pose = pose;
}

/** A wing on its own pivot part (default name wingL), extending along +X (side -1 mirrors to -X). Flap with rotation.z. */
export function wing(b: B, o: { type: 'bird' | 'insect' | 'butterfly' | 'bat'; span: number; look: Look; side?: 1 | -1; name?: string; at?: V3 }): B {
  const side = o.side ?? 1;
  const w = b.part(o.name ?? (side === 1 ? 'wingL' : 'wingR'), { p: o.at ?? [0, 0, 0] });
  const s = o.span;
  if (o.type === 'bird') {
    for (let i = 0; i < 5; i++) {
      const g = petal(s * (0.65 + i * 0.09), s * 0.22, { cup: 0.2, curl: 0.1, segU: 5, segV: 2, round: 0.5 });
      g.deleteAttribute('color');
      g.rotateZ(-side * (Math.PI / 2 + 0.15 - i * 0.12));
      w.add(g, doubleSided(o.look), { p: [0, 0, -i * s * 0.05] });
    }
  } else if (o.type === 'insect') {
    const g = ellipsoid(s * 0.5, s * 0.01, s * 0.2, 12, 4);
    w.add(g, 'glass.clear', { p: [side * s * 0.5, 0, -s * 0.1], r: [0, side * 0.3, 0] });
  } else if (o.type === 'butterfly') {
    w.add(ellipsoid(s * 0.5, s * 0.008, s * 0.38, 14, 4), doubleSided(o.look), { p: [side * s * 0.45, 0, s * 0.18] });
    w.add(ellipsoid(s * 0.36, s * 0.008, s * 0.3, 14, 4), doubleSided(o.look), { p: [side * s * 0.32, 0, -s * 0.25] });
  } else {
    const sh = new Shape();
    sh.moveTo(0, 0);
    sh.lineTo(s * 0.35, s * 0.25);
    sh.quadraticCurveTo(s * 0.5, s * 0.05, s * 0.65, s * 0.2);
    sh.quadraticCurveTo(s * 0.75, 0, s, s * 0.1);
    sh.quadraticCurveTo(s * 0.6, -s * 0.2, 0, -s * 0.12);
    sh.closePath();
    const g = extrude(sh, 0.002, { bevel: 0.001 });
    g.rotateX(-Math.PI / 2);
    if (side < 0) g.scale(-1, 1, 1);
    w.add(g, doubleSided(o.look));
  }
  return w;
}

/** A fin (dorsal / tail / side) extruded in the YZ plane, base at the origin. */
export function fin(b: B, o: { type: 'dorsal' | 'tail' | 'side'; size: number; look: Look }): void {
  const s = o.size;
  const sh = new Shape();
  if (o.type === 'tail') {
    sh.moveTo(0, 0);
    sh.quadraticCurveTo(-s * 0.5, s * 0.6, -s, s * 0.7);
    sh.quadraticCurveTo(-s * 0.75, 0, -s, -s * 0.7);
    sh.quadraticCurveTo(-s * 0.5, -s * 0.6, 0, 0);
  } else {
    sh.moveTo(-s * 0.5, 0);
    sh.quadraticCurveTo(-s * 0.3, s * 0.8, s * 0.3, s);
    sh.quadraticCurveTo(s * 0.1, s * 0.4, s * 0.5, 0);
    sh.closePath();
  }
  const g = extrude(sh, s * 0.05, { bevel: s * 0.02 });
  g.rotateY(Math.PI / 2);
  if (o.type === 'side') g.rotateZ(Math.PI / 2);
  b.add(g, o.look);
}

/** A segmented tail / tentacle: nested parts tail0..tail(n-1) along -Z; wiggle each rotation.y. */
export function tailChain(b: B, o: { n?: number; len: number; r: number; look: Look; name?: string }): B[] {
  const n = o.n ?? 5;
  const seg = o.len / n;
  const out: B[] = [];
  let parent = b;
  for (let i = 0; i < n; i++) {
    const p = parent.part(`${o.name ?? 'tail'}${i}`, { p: [0, 0, i === 0 ? 0 : -seg] });
    const r0 = o.r * (1 - i / n);
    const r1 = o.r * (1 - (i + 1) / n) + o.r * 0.08;
    p.add(sweep([[0, 0, 0], [0, 0, -seg * 1.05]], (t) => r0 + (r1 - r0) * t, { seg: 2, radial: 8, caps: i === n - 1 ? [false, 'round'] : false }), o.look);
    out.push(p);
    parent = p;
  }
  return out;
}

export type InsectType = 'bee' | 'ant' | 'beetle' | 'fly' | 'spider';

/** Insect body facing +Z with legs, antennae and (for bees / flies) wingL / wingR parts. Centred, legs reach y = 0. */
export function insectBody(b: B, o: { type: InsectType; size?: number; look?: Look; accent?: Look }): void {
  const s = o.size ?? (o.type === 'bee' ? 0.016 : o.type === 'spider' ? 0.03 : 0.012);
  const dark: Look = o.look ?? 'ink';
  const y = s * 0.55;
  if (o.type === 'bee') {
    const ab = ellipsoid(s * 0.55, s * 0.5, s * 0.75, 14, 10);
    const yel = tokenColor('paint.accent');
    const blk = new Color(0x2a2420);
    paint(ab, (_x, _y, z) => (Math.sin((z / s) * 9) > 0 ? yel : blk));
    b.add(ab, 'vc.satin', { p: [0, y, -s * 0.55] });
    b.add(ellipsoid(s * 0.42, s * 0.42, s * 0.42, 12, 8), o.accent ?? 'paint.accent', { p: [0, y, s * 0.15] });
  } else {
    const n = o.type === 'spider' ? 2 : 3;
    b.add(ellipsoid(s * 0.5, s * 0.42, s * (o.type === 'beetle' ? 0.8 : 0.62), 12, 8), dark, { p: [0, y, -s * 0.6] });
    if (n === 3) b.add(ellipsoid(s * 0.3, s * 0.28, s * 0.36, 10, 8), dark, { p: [0, y, 0.05 * s] });
  }
  b.add(sphere(s * 0.32, 10, 8), dark, { p: [0, y, s * 0.62] });
  for (const side of [-1, 1]) {
    b.add(sphere(s * 0.1, 6, 4), 'eye.white', { p: [side * s * 0.16, y + s * 0.12, s * 0.86] });
    b.add(sweep([[side * s * 0.1, y + s * 0.2, s * 0.8], [side * s * 0.3, y + s * 0.6, s * 1.05], [side * s * 0.42, y + s * 0.7, s * 1.3]], s * 0.03, { seg: 5, radial: 4 }), dark);
    const nLegs = o.type === 'spider' ? 4 : 3;
    for (let i = 0; i < nLegs; i++) {
      const z = s * (0.25 - i * 0.28);
      b.add(sweep([[side * s * 0.2, y, z], [side * s * 0.75, y + s * 0.35, z + s * 0.1 * (1 - i)], [side * s * 1.0, 0, z + s * 0.15 * (1 - i)]], s * 0.04, { seg: 6, radial: 4 }), dark);
    }
  }
  if (o.type === 'bee' || o.type === 'fly') {
    wing(b.at({ p: [s * 0.15, y + s * 0.4, 0] }), { type: 'insect', span: s * 1.4, look: 'glass.clear', side: 1 });
    wing(b.at({ p: [-s * 0.15, y + s * 0.4, 0] }), { type: 'insect', span: s * 1.4, look: 'glass.clear', side: -1 });
  }
}
