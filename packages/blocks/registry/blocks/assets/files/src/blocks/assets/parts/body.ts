/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * body(): a chunky "toy" humanoid (head about 1/5.7 of the height) built from
 * pivot parts, so poses are plain rotations:
 *   hips > spine > neck (head, hair, face:<expression>)
 *              > upperArmL/R > lowerArmL/R (hand, anchor handL/R)
 *        > upperLegL/R > lowerLegL/R (shoe)
 * Faces +Z, feet on y = 0; L is the character's left (+X).
 * Anchors: handL, handR, head, hat, mouth, eye, overhead, bubble, seat.
 * setPose(), setExpression() and animateBody() drive it.
 */

import { Shape, type Object3D } from '@iwsdk/core';
import { lathe, rbox, rng, type V3 } from '../core.js';
import { aim, type B } from '../builder.js';
import { blob, ellipsoid, extrude, sphere, surface, sweep } from '../geo.js';
import { doubleSided, type Look, tint } from '../look.js';

export const POSES = ['idle', 'holdOut', 'wave', 'sit', 'point', 'cheer'] as const;
export type Pose = (typeof POSES)[number];
export const EXPRESSIONS = ['neutral', 'happy', 'delighted', 'impatient', 'angry', 'sad', 'surprised', 'thinking'] as const;
export type Expression = (typeof EXPRESSIONS)[number];
export const HAIR_STYLES = ['short', 'crop', 'bob', 'bun', 'ponytail', 'curly', 'long', 'bald'] as const;
export type HairStyle = (typeof HAIR_STYLES)[number];

export interface BodyOpts {
  /** Standing height in metres (default 1.7; child 1.15). */
  height?: number;
  child?: boolean;
  skin: Look;
  hair: Look;
  hairStyle?: HairStyle;
  top: Look;
  topStyle?: 'tee' | 'long' | 'apron' | 'jacket';
  bottom: Look;
  bottomStyle?: 'trousers' | 'shorts' | 'skirt';
  shoes: Look;
  /** Apron / jacket inner / collar colour. */
  accent?: Look;
  /** 0 slim .. 1 broad. */
  build?: number;
  /** Expressions to build (default all; the first is shown). */
  expressions?: readonly Expression[];
  seed?: number;
}

/** Joint layout for a height (shared by body(), setPose and animateBody). */
function layout(H: number, child: boolean, build: number) {
  const hs = child ? 1.2 : 1;
  const w = 0.92 + build * 0.16;
  return {
    H,
    hipY: H * (child ? 0.45 : 0.49),
    pelvisY: H * (child ? 0.48 : 0.52),
    waistY: H * (child ? 0.54 : 0.585),
    shoulderY: H * (child ? 0.73 : 0.79),
    neckY: H * (child ? 0.755 : 0.815),
    head: [0.075 * H * hs, 0.088 * H * hs, 0.08 * H * hs] as V3,
    shoulderX: 0.118 * H * w,
    hipX: 0.055 * H * w,
    upperArm: 0.165 * H * (child ? 0.92 : 1),
    lowerArm: 0.15 * H * (child ? 0.92 : 1),
    thigh: H * (child ? 0.2 : 0.22),
    shin: H * (child ? 0.19 : 0.215),
    w,
  };
}

/** Add a humanoid. Returns the layout (joint heights) for callers that place props. */
export function body(b: B, o: BodyOpts): ReturnType<typeof layout> {
  const child = !!o.child;
  const H = o.height ?? (child ? 1.15 : 1.7);
  const L = layout(H, child, o.build ?? 0.5);
  const seed = o.seed ?? 1;
  const skin = o.skin;
  const topStyle = o.topStyle ?? 'tee';
  const bottomStyle = o.bottomStyle ?? 'trousers';
  const jacket = topStyle === 'jacket';
  // jacket: torso and sleeves in the jacket (accent) colour, the shirt (top) shows in the open front and collar
  const sleeve = jacket ? o.accent ?? o.top : o.top;

  // ---- hips (pelvis + legs)
  const hips = b.part('hips', { p: [0, L.pelvisY, 0] });
  hips.p.g.userData.sitDrop = L.hipY - (L.shin + 0.07 * L.thigh);
  const pr = 0.092 * H * L.w;
  const pelvis = lathe(
    [
      [0, -0.07 * H],
      [pr * 0.7, -0.068 * H],
      [pr * 0.98, -0.035 * H],
      [pr, 0.01 * H],
      [pr * 0.93, 0.07 * H],
      [0, 0.075 * H],
    ],
    20,
    60,
  );
  pelvis.scale(1, 1, 0.66);
  hips.add(pelvis, o.bottom);
  if (bottomStyle === 'skirt') {
    hips.add(
      // profile runs up the outside (inner fold first) so the outer surface is the front face
      lathe(
        [
          [pr * 0.9, -0.05 * H],
          [pr * 1.45, -0.18 * H],
          [pr * 1.5, -0.17 * H],
          [pr * 1.2, -0.06 * H],
          [pr * 0.97, 0.02 * H],
        ],
        24,
        60,
      ).scale(1, 1, 0.74),
      doubleSided(o.bottom),
    );
  }
  for (const s of [1, -1] as const) {
    const side = s === 1 ? 'L' : 'R';
    const up = hips.part(`upperLeg${side}`, { p: [s * L.hipX, L.hipY - L.pelvisY, 0] });
    const tr = 0.05 * H * L.w;
    const thighLook = bottomStyle === 'trousers' ? o.bottom : bottomStyle === 'shorts' ? o.bottom : skin;
    if (bottomStyle === 'shorts') {
      up.add(sweep([[0, 0.02 * H, 0], [0, -L.thigh * 0.55, 0]], (t) => tr * (1.08 - 0.1 * t), { seg: 4, radial: 10, caps: [true, true] }), o.bottom);
      up.add(sweep([[0, -L.thigh * 0.5, 0], [0, -L.thigh, 0]], (t) => tr * (0.86 - 0.1 * t), { seg: 4, radial: 10, caps: [false, 'round'] }), skin);
    } else {
      up.add(sweep([[0, 0.02 * H, 0], [0, -L.thigh * 0.5, 0.004 * H], [0, -L.thigh, 0]], (t) => tr * (1 - 0.22 * t), { seg: 6, radial: 10, caps: [true, 'round'] }), thighLook);
    }
    const low = up.part(`lowerLeg${side}`, { p: [0, -L.thigh, 0] });
    const sr = 0.039 * H * L.w;
    low.add(sweep([[0, 0.01 * H, 0], [0, -L.shin * 0.45, -0.006 * H], [0, -L.shin + 0.035 * H, 0]], (t) => sr * (1 - 0.25 * t + 0.08 * Math.sin(Math.PI * t)), { seg: 6, radial: 10, caps: ['round', true] }), bottomStyle === 'trousers' ? o.bottom : skin);
    // shoe: a rounded clog-like form with a flat sole, toe sloping down, and a rubber sole rim
    const fy = -L.shin + 0.002;
    const shoe = sphere(1, 12, 8);
    const sp = shoe.getAttribute('position');
    for (let i = 0; i < sp.count; i++) {
      let x = sp.getX(i) * 0.034 * H;
      let y = sp.getY(i);
      const z = sp.getZ(i);
      y = y < 0 ? y * 0.25 : y * (1 - 0.45 * Math.max(0, z));
      x *= 1 - 0.12 * Math.max(0, -z);
      sp.setXYZ(i, x, y * 0.034 * H, z * 0.078 * H);
    }
    shoe.computeVertexNormals();
    low.add(shoe, o.shoes, { p: [0, fy + 0.012 * H, 0.032 * H] });
    const sole = sphere(1, 12, 4);
    const sq = sole.getAttribute('position');
    for (let i = 0; i < sq.count; i++) sq.setXYZ(i, sq.getX(i) * 0.036 * H, Math.max(-0.4, Math.min(0.4, sq.getY(i))) * 0.012 * H, sq.getZ(i) * 0.081 * H);
    sole.computeVertexNormals();
    low.add(sole, 'rubber.black', { p: [0, fy + 0.005 * H, 0.032 * H] });
  }

  // ---- spine (torso, arms, neck)
  const spine = hips.part('spine', { p: [0, L.waistY - L.pelvisY, 0] });
  const tr = 0.108 * H * L.w;
  const torsoTop = L.shoulderY - L.waistY + 0.035 * H;
  const torsoProf: [number, number][] = [
    [0, -0.045 * H],
    [tr * 0.9, -0.05 * H],
    [tr * 0.94, -0.042 * H],
    [tr * 0.9, -0.03 * H],
    [tr * 0.89, 0],
    [tr * 0.96, torsoTop * 0.45],
    [tr * 1.02, torsoTop * 0.78],
    [tr * 0.92, torsoTop * 0.94],
    [tr * 0.55, torsoTop * 1.02],
    [0.03 * H, torsoTop * 1.04],
    [0, torsoTop * 1.04],
  ];
  const torso = lathe(torsoProf, 20, 60);
  torso.scale(1, 1, 0.68);
  tint(torso, (_x, y) => 0.9 + 0.1 * Math.min(1, Math.max(0, y / torsoTop)));
  spine.add(torso, sleeve);
  if (topStyle === 'apron') {
    // a shell that follows the torso front, then hangs straight down to mid-thigh
    const rAt = (y: number) => {
      for (let i = 1; i < torsoProf.length; i++) {
        const [r1, y1] = torsoProf[i];
        const [r0, y0] = torsoProf[i - 1];
        if (y <= y1 && y1 > y0) return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
      }
      return tr * 0.9;
    };
    const yTop = torsoTop * 0.86;
    const yBot = -0.16 * H;
    const apron = surface(
      14,
      12,
      (u, v) => {
        const y = yBot + (yTop - yBot) * v;
        const yy = Math.max(-0.03 * H, y);
        const half = y > torsoTop * 0.42 ? 0.48 : 0.78;
        const ph = (u * 2 - 1) * half;
        const r = rAt(yy) + 0.004 * H;
        const flare = y < -0.03 * H ? (-0.03 * H - y) * 0.12 : 0;
        return [Math.sin(ph) * r * (1 + flare * 4), y, Math.cos(ph) * r * 0.68 + flare + 0.002 * H];
      },
      {},
    );
    spine.add(apron, doubleSided(o.accent ?? 'fabric.light'));
    const strap: V3[] = [];
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * (i / 10);
      strap.push([Math.cos(a) * tr * 0.5, yTop + Math.sin(a) * 0.05 * H, Math.sin(a) * -0.03 * H + tr * 0.36 * (1 - Math.sin(a))]);
    }
    spine.add(sweep(strap, 0.006 * H, { seg: 14, radial: 5 }), o.accent ?? 'fabric.light');
  }
  if (jacket) {
    // open front: the shirt shows as a strip down the jacket front
    spine.add(rbox(tr * 0.42, torsoTop * 0.85, 0.01, 0.004), o.top, { p: [0, torsoTop * 0.46, tr * 0.67] });
  }
  // collar ring
  spine.add(lathe([[0.034 * H, torsoTop * 0.98], [0.04 * H, torsoTop * 1.01], [0.036 * H, torsoTop * 1.06], [0.03 * H, torsoTop * 1.05]], 16, 50), jacket ? o.top : o.accent ?? o.top);

  for (const s of [1, -1] as const) {
    const side = s === 1 ? 'L' : 'R';
    const ua = spine.part(`upperArm${side}`, { p: [s * L.shoulderX, L.shoulderY - L.waistY, 0] });
    const ar = 0.034 * H * L.w;
    const short = topStyle === 'tee' || topStyle === 'apron';
    ua.add(sweep([[0, 0.012 * H, 0], [0, -L.upperArm * (short ? 0.5 : 1), 0]], (t) => ar * (1.12 - 0.12 * t), { seg: 4, radial: 10, caps: ['round', short ? true : 'round'] }), sleeve);
    if (short) ua.add(sweep([[0, -L.upperArm * 0.45, 0], [0, -L.upperArm, 0]], (t) => ar * (0.88 - 0.08 * t), { seg: 4, radial: 10, caps: [false, 'round'] }), skin);
    const la = ua.part(`lowerArm${side}`, { p: [0, -L.upperArm, 0] });
    const fr = 0.029 * H * L.w;
    la.add(sweep([[0, 0, 0], [0, -L.lowerArm, 0]], (t) => fr * (1 - 0.18 * t), { seg: 4, radial: 10, caps: ['round', true] }), short ? skin : sleeve);
    if (!short) la.add(sweep([[0, -L.lowerArm * 0.82, 0], [0, -L.lowerArm, 0]], fr * 0.98, { seg: 2, radial: 10, caps: true }), o.accent ?? sleeve);
    // mitten hand with a thumb
    const hy = -L.lowerArm - 0.034 * H;
    la.add(ellipsoid(0.025 * H, 0.042 * H, 0.034 * H, 10, 7), skin, { p: [0, hy, 0.003 * H] });
    la.add(ellipsoid(0.012 * H, 0.025 * H, 0.013 * H, 6, 5), skin, { p: [-s * 0.014 * H, hy + 0.012 * H, 0.026 * H], r: [0.5, 0, s * 0.5] });
    la.mark(`hand${side}`, [0, hy - 0.004 * H, 0.01 * H]);
  }

  // ---- neck and head
  const neck = spine.part('neck', { p: [0, L.neckY - L.waistY, 0] });
  neck.add(sweep([[0, -0.03 * H, 0], [0, 0.05 * H, 0]], 0.03 * H * (child ? 1.1 : 1), { seg: 2, radial: 12, caps: false }), skin);
  const [rx, ry, rz] = L.head;
  const hc: V3 = [0, 0.09 * H * (child ? 1.12 : 1), 0];
  const headG = lathe(
    [
      [0, -ry],
      [rx * 0.45, -ry * 0.94],
      [rx * 0.82, -ry * 0.62],
      [rx * 0.98, -ry * 0.15],
      [rx, ry * 0.2],
      [rx * 0.86, ry * 0.68],
      [rx * 0.5, ry * 0.94],
      [0, ry],
    ],
    24,
    80,
  );
  headG.scale(1, 1, rz / rx);
  neck.add(headG, skin, { p: hc });
  // ears and nose
  for (const s of [-1, 1]) neck.add(ellipsoid(rx * 0.16, ry * 0.24, rx * 0.12, 6, 5), skin, { p: [hc[0] + s * rx * 0.97, hc[1] - ry * 0.05, hc[2] - rz * 0.05] });
  const surf = (x: number, y: number): V3 => {
    const k = 1 - (x / rx) ** 2 - (y / ry) ** 2;
    return [hc[0] + x, hc[1] + y, hc[2] + rz * Math.sqrt(Math.max(0, k))];
  };
  const normalAt = (p: V3): V3 => [(p[0] - hc[0]) / (rx * rx), (p[1] - hc[1]) / (ry * ry), (p[2] - hc[2]) / (rz * rz)];
  const nosePt = surf(0, -ry * 0.2);
  neck.add(ellipsoid(rx * 0.12, ry * 0.1, rx * 0.11, 8, 6), skin, { p: nosePt });
  neck.mark('head', hc);
  neck.mark('hat', [hc[0], hc[1] + ry * 1.04, hc[2]]);
  neck.mark('eye', surf(0, ry * 0.02));
  neck.mark('mouth', surf(0, -ry * 0.48));
  neck.mark('overhead', [hc[0], hc[1] + ry + 0.12 * H, hc[2]]);
  neck.mark('bubble', [hc[0] + rx * 2.2, hc[1] + ry * 1.3, hc[2]]);

  // ---- hair
  hair(neck, o.hairStyle ?? 'short', o.hair, hc, L.head, seed);

  // ---- faces (one part per expression; setExpression toggles them)
  const exprs = o.expressions ?? EXPRESSIONS;
  exprs.forEach((e, i) => {
    const f = neck.part(`face:${e}`);
    face(f, e, { surf, normalAt, rx, ry, H });
    if (i > 0) f.p.g.visible = false;
  });
  hips.mark('seat', [0, L.hipY - L.pelvisY - 0.045 * H, -0.02 * H]);
  return L;
}

// ------------------------------------------------------------------ hair

function hair(b: B, style: HairStyle, look: Look, hc: V3, head: V3, seed: number): void {
  if (style === 'bald') return;
  const [rx, ry, rz] = head;
  const m = doubleSided(look);
  const cover: Record<Exclude<HairStyle, 'bald'>, [front: number, side: number, back: number, vol: number, bumps: number]> = {
    short: [0.3, 0.44, 0.6, 1.07, 0.02],
    crop: [0.27, 0.42, 0.55, 1.03, 0.01],
    bob: [0.24, 0.7, 0.74, 1.13, 0.02],
    bun: [0.3, 0.45, 0.58, 1.06, 0.015],
    ponytail: [0.29, 0.47, 0.6, 1.06, 0.015],
    curly: [0.34, 0.5, 0.64, 1.14, 0.09],
    long: [0.26, 0.72, 0.8, 1.12, 0.02],
  };
  const [front, sideC, back, vol, bumps] = cover[style];
  // curly keeps the finer grid for its 9-lobe bumps; the smooth styles read the same at 30 x 8
  const nu = style === 'curly' ? 36 : 30;
  const nv = 8;
  const phiMax = (th: number) => {
    // th: 0 = +X, PI/2 = front (+Z), -PI/2 = back
    const fz = Math.sin(th);
    const a = fz >= 0 ? front + (sideC - front) * (1 - fz) : sideC + (back - sideC) * -fz;
    return a * Math.PI;
  };
  const hp = (u: number, v: number): V3 => {
    const th = u * Math.PI * 2;
    const ph = v * phiMax(th);
    const n = 1 + bumps * Math.sin(th * 9 + seed) * Math.sin(ph * 7);
    const flare = style === 'bob' || style === 'long' ? 1 + 0.08 * Math.pow(v, 3) : 1;
    return [Math.cos(th) * Math.sin(ph) * rx * vol * n * flare + hc[0], Math.cos(ph) * ry * vol * n + hc[1] + ry * 0.03, Math.sin(th) * Math.sin(ph) * rz * vol * n * flare + hc[2] - rz * 0.03];
  };
  const g = surface(nu, nv, hp, { closedU: true });
  tint(g, (_x, y) => 0.85 + 0.15 * Math.min(1, Math.max(0, (y - hc[1]) / ry)));
  b.add(g, m);
  // rounded hairline rim so the cap reads as thick hair, not a shell
  const rim: V3[] = [];
  for (let i = 0; i < 36; i++) rim.push(hp(i / 36, 1));
  b.add(sweep(rim, ry * 0.055, { seg: 36, radial: 4, closed: true }), look);
  if (style === 'bun') b.add(blob(rx * 0.42, { seed, amp: 0.08, detail: 1, smoothDeg: 70 }), look, { p: [hc[0], hc[1] + ry * 0.92, hc[2] - rz * 0.45] });
  if (style === 'ponytail') {
    b.add(
      sweep(
        [
          [hc[0], hc[1] + ry * 0.35, hc[2] - rz * 1.0],
          [hc[0], hc[1] - ry * 0.1, hc[2] - rz * 1.25],
          [hc[0], hc[1] - ry * 0.75, hc[2] - rz * 1.15],
        ],
        (t) => rx * (0.24 - 0.12 * t + 0.05 * Math.sin(Math.PI * t)),
        { seg: 8, radial: 8, caps: 'round' },
      ),
      look,
    );
  }
  if (style === 'long') {
    b.add(
      surface(
        10,
        6,
        (u, v) => {
          const a = Math.PI * (1.15 + u * 0.7);
          return [hc[0] + Math.cos(a) * rx * 1.08, hc[1] - ry * 0.4 - v * ry * 1.25, hc[2] + Math.sin(a) * rz * 0.95 - v * rz * 0.12];
        },
        {},
      ),
      m,
    );
  }
  if (style === 'curly') {
    const rnd = rng(seed);
    for (let i = 0; i < 9; i++) {
      const th = rnd() * Math.PI * 2;
      if (Math.sin(th) > 0.6) continue;
      const ph = 0.25 + rnd() * 0.3;
      b.add(sphere(rx * 0.22, 8, 6), look, {
        p: [hc[0] + Math.cos(th) * Math.sin(ph * Math.PI) * rx * 1.08, hc[1] + Math.cos(ph * Math.PI) * ry * 1.08, hc[2] + Math.sin(th) * Math.sin(ph * Math.PI) * rz * 1.04],
      });
    }
  }
}

// ------------------------------------------------------------------ faces

interface FaceGeo {
  surf: (x: number, y: number) => V3;
  normalAt: (p: V3) => V3;
  rx: number;
  ry: number;
  H: number;
}

const FACE: Record<Expression, { brow: [dy: number, tilt: number]; eye: 'open' | 'arc' | 'half' | 'wide'; mouth: number | 'open' | 'o' | 'side'; look?: [number, number]; blush?: boolean; browOne?: boolean }> = {
  neutral: { brow: [0, 0], eye: 'open', mouth: 0.15 },
  happy: { brow: [0.02, 0.05], eye: 'open', mouth: 0.75, blush: true },
  delighted: { brow: [0.05, 0.1], eye: 'arc', mouth: 'open', blush: true },
  impatient: { brow: [-0.04, -0.12], eye: 'half', mouth: 'side' },
  angry: { brow: [-0.05, -0.45], eye: 'open', mouth: -0.6 },
  sad: { brow: [0.02, 0.4], eye: 'open', mouth: -0.45, look: [0, -0.15] },
  surprised: { brow: [0.12, 0.08], eye: 'wide', mouth: 'o' },
  thinking: { brow: [0.04, 0], eye: 'open', mouth: 'side', look: [0.25, 0.3], browOne: true },
};

function face(b: B, e: Expression, f: FaceGeo): void {
  const d = FACE[e];
  const { rx, ry, H } = f;
  const ink = 'ink';
  const place = (x: number, y: number, lift: number): { p: V3; r: V3 } => {
    const p = f.surf(x, y);
    const n = f.normalAt(p);
    const l = Math.hypot(n[0], n[1], n[2]);
    return { p: [p[0] + (n[0] / l) * lift, p[1] + (n[1] / l) * lift, p[2] + (n[2] / l) * lift], r: aim([n[0], n[1], n[2]]) };
  };
  const ex = rx * 0.38;
  const ey = -ry * 0.02;
  for (const s of [-1, 1]) {
    // eyes
    const lx = (d.look?.[0] ?? 0) * rx * 0.08;
    const ly = (d.look?.[1] ?? 0) * ry * 0.08;
    if (d.eye === 'arc') {
      const pts: V3[] = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        const x = s * ex + (t - 0.5) * rx * 0.3;
        const y = ey - ry * 0.02 + Math.sin(Math.PI * t) * ry * 0.09;
        const q = place(x, y, 0.0015);
        pts.push(q.p);
      }
      b.add(sweep(pts, 0.0042 * H, { seg: 8, radial: 5, caps: 'round' }), ink);
    } else {
      const sy = d.eye === 'wide' ? 1.3 : d.eye === 'half' ? 0.62 : 1;
      const sx = d.eye === 'wide' ? 1.12 : 1;
      const q = place(s * ex + lx, ey + ly + (d.eye === 'half' ? -ry * 0.03 : 0), 0.0015);
      b.add(ellipsoid(0.0125 * H * sx, 0.018 * H * sy, 0.006 * H, 10, 7), ink, q);
      const g = place(s * ex + lx + 0.005 * H, ey + ly + 0.007 * H * sy, 0.0052 * H);
      b.add(sphere(0.0038 * H, 6, 4), 'eye.white', g);
      if (d.eye === 'half') {
        const lid = place(s * ex, ey + 0.006 * H, 0.003 * H);
        b.add(ellipsoid(0.016 * H, 0.0022 * H, 0.0022 * H, 10, 4), ink, lid);
      }
    }
    // brows
    if (!(d.browOne && s < 0)) {
      const tilt = d.brow[1] * -s;
      const by = ry * (0.3 + d.brow[0]) + (d.browOne ? ry * 0.06 : 0);
      const q = place(s * ex, by, 0.0025);
      const r: V3 = [q.r[0], q.r[1], q.r[2]];
      const brow = ellipsoid(0.015 * H, 0.0036 * H, 0.0025 * H, 8, 4);
      brow.rotateZ(tilt);
      b.add(brow, 'hair.black', { p: q.p, r });
    }
    if (d.blush) {
      const q = place(s * rx * 0.55, -ry * 0.3, 0.001);
      b.add(ellipsoid(0.017 * H, 0.009 * H, 0.002 * H, 8, 5), 'blush', q);
    }
  }
  // mouth
  const my = -ry * 0.47;
  if (typeof d.mouth === 'number' || d.mouth === 'side') {
    const curve = typeof d.mouth === 'number' ? d.mouth : 0.1;
    const off = d.mouth === 'side' ? rx * 0.12 : 0;
    const wdt = d.mouth === 'side' ? rx * 0.22 : rx * (0.3 + Math.abs(curve) * 0.08);
    const pts: V3[] = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8 - 0.5;
      const x = off + t * wdt;
      const y = my + (d.mouth === 'side' ? t * ry * 0.06 : 0) - curve * ry * 0.12 * (1 - 4 * t * t);
      pts.push(place(x, y, 0.0015).p);
    }
    b.add(sweep(pts, 0.0042 * H, { seg: 8, radial: 5, caps: 'round' }), 'mouth.dark');
  } else {
    const s = new Shape();
    if (d.mouth === 'open') {
      const w = rx * 0.2;
      s.moveTo(-w, 0);
      s.quadraticCurveTo(0, 0.012 * H, w, 0);
      s.quadraticCurveTo(w * 0.9, -0.05 * H, 0, -0.052 * H);
      s.quadraticCurveTo(-w * 0.9, -0.05 * H, -w, 0);
    } else {
      s.absellipse(0, 0, rx * 0.085, ry * 0.12, 0, Math.PI * 2, false, 0);
    }
    const q = place(0, my + (d.mouth === 'open' ? ry * 0.06 : 0), 0.001);
    const g = extrude(s, 0.003, { bevel: 0.0012, bevelSegs: 1, curveSegs: 6, warp: (v) => (v.z -= (v.x * v.x) / (2 * rx) + (v.y * v.y) / (2 * ry)) });
    b.add(g, 'mouth.dark', q);
    if (d.mouth === 'open') {
      const t = new Shape();
      const w = rx * 0.15;
      t.moveTo(-w, -0.002 * H);
      t.lineTo(w, -0.002 * H);
      t.lineTo(w * 0.9, -0.009 * H);
      t.lineTo(-w * 0.9, -0.009 * H);
      t.closePath();
      b.add(extrude(t, 0.002, { bevel: 0.0008, bevelSegs: 1, warp: (v) => (v.z -= (v.x * v.x) / (2 * rx)) }), 'eye.white', { p: [q.p[0], q.p[1], q.p[2] + 0.0018], r: q.r });
    }
  }
}

// ------------------------------------------------------------------ poses

type Rot = [number, number, number];
const POSE_DATA: Record<Pose, Partial<Record<string, Rot | number>>> = {
  idle: { upperArmL: [0, 0, 0.1], upperArmR: [0, 0, -0.1], lowerArmL: [-0.18, 0, 0], lowerArmR: [-0.18, 0, 0] },
  holdOut: { upperArmL: [-0.5, 0, 0.1], upperArmR: [-0.5, 0, -0.1], lowerArmL: [-1.05, 0.15, 0], lowerArmR: [-1.05, -0.15, 0], neck: [0.1, 0, 0] },
  wave: { upperArmL: [0, 0, 0.12], upperArmR: [-0.2, 0, -2.45], lowerArmL: [-0.15, 0, 0], lowerArmR: [0, 0, 0.55], neck: [0, 0, 0.08] },
  sit: {
    upperLegL: [-1.5, 0, 0.04],
    upperLegR: [-1.5, 0, -0.04],
    lowerLegL: [1.45, 0, 0],
    lowerLegR: [1.45, 0, 0],
    upperArmL: [-0.35, 0, 0.12],
    upperArmR: [-0.35, 0, -0.12],
    lowerArmL: [-0.9, 0, 0],
    lowerArmR: [-0.9, 0, 0],
    drop: 1,
  },
  point: { upperArmL: [0, 0, 0.1], upperArmR: [-1.45, 0, -0.15], lowerArmL: [-0.15, 0, 0], lowerArmR: [-0.1, 0, 0], neck: [0, -0.15, 0] },
  cheer: { upperArmL: [0, 0, 2.6], upperArmR: [0, 0, -2.6], lowerArmL: [0, 0, 0.3], lowerArmR: [0, 0, -0.3], neck: [-0.1, 0, 0] },
};

const JOINTS = ['hips', 'spine', 'neck', 'upperArmL', 'upperArmR', 'lowerArmL', 'lowerArmR', 'upperLegL', 'upperLegR', 'lowerLegL', 'lowerLegR'];

/** Pose a body() (rotations reset first). `sit` lowers the hips so the seat anchor is at chair height (0.45 m for 1.7 m). */
export function setPose(root: Object3D, pose: Pose): void {
  const d = POSE_DATA[pose] ?? POSE_DATA.idle;
  for (const j of JOINTS) {
    const o = root.getObjectByName(j);
    if (!o) continue;
    const r = (d[j] as Rot | undefined) ?? [0, 0, 0];
    o.rotation.set(r[0], r[1], r[2]);
  }
  const hips = root.getObjectByName('hips');
  if (hips) {
    if (hips.userData.baseY === undefined) hips.userData.baseY = hips.position.y;
    hips.position.y = (hips.userData.baseY as number) - (d.drop ? ((hips.userData.sitDrop as number | undefined) ?? 0) : 0);
  }
  root.userData.pose = pose;
}

/** Show one expression face (the others are hidden). */
export function setExpression(root: Object3D, e: Expression): void {
  let found = false;
  root.traverse((o) => {
    if (o.name.startsWith('face:')) {
      o.visible = o.name === `face:${e}`;
      found ||= o.visible;
    }
  });
  if (!found) root.traverse((o) => o.name === 'face:neutral' && (o.visible = true));
  root.userData.expression = e;
}

/** Procedural motion on top of the current pose: 'walk' cycle, 'idle' breathing, 'wave' hand, 'talk' nod. t in seconds. */
export function animateBody(root: Object3D, action: 'walk' | 'idle' | 'wave' | 'talk', t: number): void {
  const get = (n: string) => root.getObjectByName(n);
  if (action === 'walk') {
    const s = Math.sin(t * 6);
    const c = Math.cos(t * 6);
    get('upperLegL')?.rotation.set(s * 0.5, 0, 0.02);
    get('upperLegR')?.rotation.set(-s * 0.5, 0, -0.02);
    get('lowerLegL')?.rotation.set(Math.max(0, -c) * 0.7, 0, 0);
    get('lowerLegR')?.rotation.set(Math.max(0, c) * 0.7, 0, 0);
    get('upperArmL')?.rotation.set(-s * 0.4, 0, 0.08);
    get('upperArmR')?.rotation.set(s * 0.4, 0, -0.08);
    get('lowerArmL')?.rotation.set(-0.3, 0, 0);
    get('lowerArmR')?.rotation.set(-0.3, 0, 0);
    const hips = get('hips');
    if (hips) {
      if (hips.userData.baseY === undefined) hips.userData.baseY = hips.position.y;
      hips.position.y = (hips.userData.baseY as number) + Math.abs(c) * 0.02;
    }
  } else if (action === 'idle') {
    const s = Math.sin(t * 1.6);
    const sp = get('spine');
    if (sp) sp.rotation.x = s * 0.015;
    const n = get('neck');
    if (n) n.rotation.y = Math.sin(t * 0.5) * 0.12;
  } else if (action === 'wave') {
    const la = get('lowerArmR');
    if (la) la.rotation.z = -0.55 + Math.sin(t * 9) * 0.35;
  } else if (action === 'talk') {
    const n = get('neck');
    if (n) n.rotation.x = Math.sin(t * 7) * 0.05;
  }
}
