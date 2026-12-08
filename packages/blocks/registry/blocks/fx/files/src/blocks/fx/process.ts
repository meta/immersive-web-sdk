/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * processState(obj, opts): a cooking, brewing, charging or growing step shown on the object itself, big enough to
 * read from 1-1.5 m in a headset (and in a still frame):
 *   - fill: a liquid surface fitted to the container (a kit asset's own interior, or measured from any mesh) that
 *     rises, falls and changes colour;
 *   - contents: noodles, chunks, balls or a mound that appear in it and change colour raw -> cooked -> burnt;
 *   - bubbles (a rolling boil), steam and smoke from the shared fx particle pools (no extra draw calls);
 *   - a progress ring above the object, facing the player: it fills while a step runs, turns green with a tick when
 *     done and red with a cross when burnt.
 *
 *   const pot = processState(potAsset, { fill: 0.7, tint: '#d8c7a0' });
 *   pot.contents('noodles');                       // the noodles show in the pot
 *   pot.run(6, { onDone: () => ready(), burnAfter: 20, onBurnt: () => ruined() });
 *   pot.stage('idle');                             // bubbles, steam and ring off
 *
 * Muse round 2 ramen stall: the pot's `fill` went 0.7 -> 1 under its closed lid and the strainer looked the same raw
 * and cooked, so the judges saw "static pot shots with no visible noodles or timer".
 * Cheap on Quest: one ring quad, one liquid mesh and one contents mesh per handle, updated in place every frame
 * without allocating; bubbles, steam and smoke use the fx block's pooled particles.
 */

import {
  BufferAttribute,
  BufferGeometry,
  Color,
  type ColorRepresentation,
  Group,
  type Material,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  Quaternion,
  Raycaster,
  ShaderMaterial,
  Vector3,
} from '@iwsdk/core';
import { exposeDebug } from '../kit/debug.js';
import { addFxTicker, type FxSystem, fxParticles, popText } from './fx.js';

// ---------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------

export type ContentsKind = 'noodles' | 'chunks' | 'balls' | 'mound';

export interface ContentsSpec {
  /** noodles (ramen, spaghetti, udon), chunks (vegetables, meat, potions' bits), balls (dumplings, eggs, meatballs), mound (rice, oats, sand, soil). */
  kind: ContentsKind;
  /** Colour before cooking (doneness 0). Default per kind. */
  raw?: ColorRepresentation;
  /** Colour when done (doneness 1). */
  cooked?: ColorRepresentation;
  /** Colour when burnt or overdone (doneness 2). */
  burnt?: ColorRepresentation;
  /** Share of the surface they cover, 0.3..1 (default 0.9). */
  amount?: number;
}

export type RingMark = 'none' | 'check' | 'cross' | 'warn';

/** One look of the object: what a stage shows. Every field is optional; missing fields keep their current value. */
export interface ProcessLook {
  /** Liquid level 0..1 of the inside (0 = empty). Animates to the new level. */
  fill?: number;
  /** Liquid colour. Animates to it. */
  tint?: ColorRepresentation;
  /** What sits in it; false removes it. */
  contents?: ContentsKind | ContentsSpec | false;
  /** Contents colour: 0 raw .. 1 cooked .. 2 burnt. */
  doneness?: number;
  /** Rolling boil 0..1: bubbles on the surface and a frothier, lighter liquid. */
  bubbles?: number;
  /** Steam 0..1 rising from the top. */
  steam?: number;
  /** Dark smoke 0..1 (burning). */
  smoke?: number;
  /** Show the progress ring above the object. */
  ring?: boolean;
  /** Colour of the filled part of the ring. */
  ringColor?: ColorRepresentation;
  /** Symbol in the middle of the ring. */
  mark?: RingMark;
  /** Floating text when this stage starts ('DONE!'). */
  say?: string;
  /** Colour of `say` (CSS). */
  sayColor?: string;
}

export interface ProcessOptions extends ProcessLook {
  /** Name in console notes and `__iwsdkBlocks.process` (default: the object's name). */
  name?: string;
  /** Named looks for `stage(name)`, merged over the cooking presets (idle, heating, boiling, cooking, done, burnt). */
  stages?: Record<string, ProcessLook>;
  /** Stage to start in (default 'idle'). */
  stage?: string;
  /** Ring diameter in metres (default: 0.6 x the object's width, 0.15-0.26 m: about 75-90 px of a 1200 px, 90 degree view at 1.2 m). */
  ringSize?: number;
  /** Extra height of the ring above the object's top, metres (default 0.05). */
  ringLift?: number;
  /** Warn once in the console when the top of the object is hidden from the player's view (default true). */
  checkView?: boolean;
}

export interface RunOptions {
  /** Called once when progress reaches 1 (the `done` stage starts). */
  onDone?: () => void;
  /** Seconds after done until it burns (default: never). The ring turns orange and pulses in the last 40 %. */
  burnAfter?: number;
  /** Called once when it burns (the `burnt` stage starts). */
  onBurnt?: () => void;
  /** Called every frame while running with the progress 0..1. */
  onProgress?: (progress: number) => void;
  /** Progress to start from (default 0). */
  from?: number;
  /** Stage names used while running, when done and when burnt (defaults 'cooking', 'done', 'burnt'). */
  stage?: string;
  done?: string;
  burnt?: string;
}

export interface ProcessHandle {
  readonly object: Object3D;
  /** Ring progress 0..1. */
  readonly progress: number;
  /** Current stage name. */
  readonly stageName: string;
  /** A timed run() is counting. */
  readonly running: boolean;
  /** run() reached 1 (and has not burnt). */
  readonly done: boolean;
  /** run() burnt. */
  readonly burnt: boolean;
  /** Set the ring progress 0..1 (shows the ring). In the `cooking` stage it also moves the contents colour raw -> cooked. */
  set(progress: number): ProcessHandle;
  /** Apply a named look (presets: idle, heating, boiling, cooking, done, burnt; plus opts.stages). Your own call also cancels a run's pending burn (and the run itself unless it is the run's stage). */
  stage(name: string): ProcessHandle;
  /** A timed step: `cooking` for `seconds` (ring fills), then `done`, then `burnt` after `burnAfter` seconds. */
  run(seconds: number, opts?: RunOptions): ProcessHandle;
  /** Stop a run's timers (the stage stays). */
  stop(): ProcessHandle;
  /** Animate the liquid level to 0..1 over `seconds` (default 0.6). */
  fill(level: number, seconds?: number): ProcessHandle;
  /** Animate the liquid colour over `seconds` (default 0.6). */
  tint(color: ColorRepresentation, seconds?: number): ProcessHandle;
  /** Show contents (noodles, chunks, balls, mound) or remove them (false). */
  contents(kind: ContentsKind | ContentsSpec | false): ProcessHandle;
  /** Contents colour: 0 raw .. 1 cooked .. 2 burnt. */
  doneness(value: number): ProcessHandle;
  bubbles(intensity: number): ProcessHandle;
  steam(intensity: number): ProcessHandle;
  smoke(intensity: number): ProcessHandle;
  /** Show or hide the ring (optionally with a colour and mark). */
  ring(on: boolean, color?: ColorRepresentation, mark?: RingMark): ProcessHandle;
  /** A plain snapshot (stage, progress, fill, contents, doneness, bubbles, steam, smoke, ring) for panels, tests and the console. */
  debug(): Record<string, unknown>;
  /** Remove everything this handle added (the object itself stays). */
  dispose(): void;
}

// ---------------------------------------------------------------------------
// Presets
// ---------------------------------------------------------------------------

const AMBER = 0xffb02e;
const GREEN = 0x3ee06b;
const ORANGE = 0xff7a1a;
const RED = 0xff3b30;

/** Cooking presets every handle knows; `opts.stages` adds or overrides. */
export const PROCESS_STAGES: Readonly<Record<string, ProcessLook>> = {
  idle: { bubbles: 0, steam: 0, smoke: 0, ring: false },
  heating: { bubbles: 0.35, steam: 0.3, smoke: 0, ring: false },
  boiling: { bubbles: 1, steam: 0.7, smoke: 0, ring: false },
  cooking: { bubbles: 1, steam: 0.85, smoke: 0, ring: true, ringColor: AMBER, mark: 'none' },
  done: { bubbles: 0.6, steam: 0.6, smoke: 0, ring: true, ringColor: GREEN, mark: 'check', doneness: 1, say: 'DONE!', sayColor: '#7dff8a' },
  burnt: { bubbles: 0.15, steam: 0, smoke: 1, ring: true, ringColor: RED, mark: 'cross', doneness: 2, say: 'BURNT!', sayColor: '#ff6b5b' },
};
const ALIASES: Record<string, string> = { ready: 'done', overdone: 'burnt', overcooked: 'burnt', ruined: 'burnt', off: 'idle', boil: 'boiling', cook: 'cooking' };

const CONTENT_COLORS: Record<ContentsKind, [number, number, number]> = {
  noodles: [0xece4cf, 0xf5bd30, 0x74461f],
  chunks: [0xe0614a, 0x9c5a2c, 0x35210f],
  balls: [0xf4efe4, 0xf2c97a, 0x6a4322],
  mound: [0xf5f1e8, 0xfdf4dc, 0x5a391a],
};

// ---------------------------------------------------------------------------
// Container measurement
// ---------------------------------------------------------------------------

/** Interior of a container in its own (lathe) space: radius by height, floor and the highest fill level. */
interface Interior {
  pts: Array<[number, number]>;
  floorY: number;
  maxY: number;
  inset: number;
}

/** Parts that are contents or effects, never the container wall. */
const NOT_WALL = /^(liquid|surface|fill|food|noodles|broth|steam|bubbles|drips|contents|stream|flame|hit|lid|chashu|egg|nori|naruto|scallions|corn|label)$/;

/** Steam, sprays, flames and invisible colliders are not the object's top (the ring sits above the object itself). */
const EFFECT = /^(steam|stream|flame|drips|smoke|bubbles|hit|potExtras)$/;
function effectPart(o: Object3D, root: Object3D): boolean {
  for (let p: Object3D | null = o; p && p !== root; p = p.parent) if (EFFECT.test(p.name) || !p.visible) return true;
  return false;
}

function radiusAt(pts: Array<[number, number]>, y: number): number {
  if (!pts.length) return 0;
  if (y <= pts[0][1]) return pts[0][0];
  for (let i = 1; i < pts.length; i++) {
    if (y <= pts[i][1]) {
      const [r0, y0] = pts[i - 1];
      const [r1, y1] = pts[i];
      return r0 + ((r1 - r0) * (y - y0)) / Math.max(1e-9, y1 - y0);
    }
  }
  return pts[pts.length - 1][0];
}

/** A kit asset built with vessel() + liquid(): its liquid mesh carries the interior profile. */
function assetLiquid(obj: Object3D): Mesh | null {
  let found: Mesh | null = null;
  obj.traverse((o) => {
    const m = o as Mesh;
    if (!found && m.isMesh && m.userData?.liquid && !m.userData.processPart) found = m;
  });
  return found;
}

/**
 * Measure an open container from its triangles (obj-local space): slice the walls at ten heights and take the
 * nearest wall in eight directions from the vertical axis through the box centre. Null for a closed or solid object.
 */
function measureInterior(obj: Object3D): { interior: Interior; axis: [number, number]; top: number; halfWidth: number } | null {
  obj.updateMatrixWorld(true);
  const inv = new Matrix4().copy(obj.matrixWorld).invert();
  const m = new Matrix4();
  const tris: number[] = [];
  const v = new Vector3();
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  const skipped = (o: Object3D): boolean => {
    for (let p: Object3D | null = o; p && p !== obj; p = p.parent) if (NOT_WALL.test(p.name) || p.userData?.processPart) return true;
    return false;
  };
  obj.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || !mesh.visible || skipped(mesh)) return;
    const mats = ([] as Material[]).concat(mesh.material as Material | Material[]);
    if (mats.every((mt) => mt.transparent && mt.opacity < 0.6)) return;
    const pos = mesh.geometry.getAttribute('position');
    if (!pos) return;
    m.multiplyMatrices(inv, mesh.matrixWorld);
    const index = mesh.geometry.getIndex();
    const count = index ? index.count : pos.count;
    for (let i = 0; i < count && tris.length < 9 * 120000; i++) {
      v.fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(m);
      tris.push(v.x, v.y, v.z);
      if (v.x < minX) minX = v.x;
      if (v.y < minY) minY = v.y;
      if (v.z < minZ) minZ = v.z;
      if (v.x > maxX) maxX = v.x;
      if (v.y > maxY) maxY = v.y;
      if (v.z > maxZ) maxZ = v.z;
    }
  });
  if (!tris.length) return null;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  const height = maxY - minY;
  const halfWidth = Math.min(maxX - minX, maxZ - minZ) / 2;
  // Floor: the highest surface the vertical axis through the middle crosses. Near the top = a lid or a solid object.
  let floor = -Infinity;
  for (let t = 0; t < tris.length; t += 9) {
    const y = verticalHit(tris, t, cx, cz);
    if (y !== null && y > floor) floor = y;
  }
  if (floor === -Infinity) floor = minY;
  const depth = maxY - floor;
  if (depth < Math.max(0.02, height * 0.2)) return null; // closed top or a solid object
  const pts: Array<[number, number]> = [];
  // a first slice just above the floor: a flat floor meets the wall there, a round bottom is narrow there
  const heights = [Math.min(depth * 0.03, Math.max(0.002, depth * 0.01))];
  for (let k = 0; k < 10; k++) heights.push(depth * (0.04 + (0.94 * k) / 9));
  for (const dh of heights) {
    const y = floor + dh;
    let r = Infinity;
    for (let d = 0; d < 8; d++) {
      const a = (d / 8) * Math.PI * 2;
      const hit = sliceRay(tris, y, cx, cz, Math.cos(a), Math.sin(a));
      if (hit < r) r = hit;
    }
    if (!Number.isFinite(r)) r = halfWidth;
    pts.push([Math.max(0, r), y]);
  }
  return {
    interior: { pts, floorY: floor + 0.0015, maxY: floor + depth * 0.9, inset: 0.002 },
    axis: [cx, cz],
    top: maxY,
    halfWidth,
  };
}

/** Height where the vertical line (x, z) crosses triangle t, or null. */
function verticalHit(tr: number[], t: number, x: number, z: number): number | null {
  const ax = tr[t], ay = tr[t + 1], az = tr[t + 2];
  const bx = tr[t + 3], by = tr[t + 4], bz = tr[t + 5];
  const cx = tr[t + 6], cy = tr[t + 7], cz = tr[t + 8];
  const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
  if (Math.abs(d) < 1e-12) return null;
  const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
  const l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
  const l3 = 1 - l1 - l2;
  if (l1 < 0 || l2 < 0 || l3 < 0) return null;
  return l1 * ay + l2 * by + l3 * cy;
}

/** Distance from (x, z) along (dx, dz) to the nearest wall crossing height y, Infinity if none. */
function sliceRay(tr: number[], y: number, x: number, z: number, dx: number, dz: number): number {
  let best = Infinity;
  const p: number[] = [0, 0, 0, 0];
  for (let t = 0; t < tr.length; t += 9) {
    let n = 0;
    for (let e = 0; e < 3; e++) {
      const i = t + e * 3;
      const j = t + ((e + 1) % 3) * 3;
      const y0 = tr[i + 1], y1 = tr[j + 1];
      if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
        const k = (y - y0) / (y1 - y0);
        if (n < 4) {
          p[n] = tr[i] + (tr[j] - tr[i]) * k;
          p[n + 1] = tr[i + 2] + (tr[j + 2] - tr[i + 2]) * k;
        }
        n += 2;
      }
    }
    if (n < 4) continue;
    // segment p0-p1 against the ray from (x, z)
    const sx = p[2] - p[0], sz = p[3] - p[1];
    const den = dx * sz - dz * sx;
    if (Math.abs(den) < 1e-12) continue;
    const qx = p[0] - x, qz = p[1] - z;
    const tRay = (qx * sz - qz * sx) / den;
    const u = (qx * dz - qz * dx) / den;
    if (tRay > 1e-4 && u >= 0 && u <= 1 && tRay < best) best = tRay;
  }
  return best;
}

// ---------------------------------------------------------------------------
// Geometry (built once per handle; updated in place)
// ---------------------------------------------------------------------------

const K_RINGS = 14;
const SEG = 32;

/** A liquid volume with a fixed vertex count: side rings at fixed heights collapse onto the surface above the level. */
function liquidGeometry(): BufferGeometry {
  const nSide = K_RINGS * SEG;
  const n = nSide + SEG + 1;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));
  const normal = new Float32Array(n * 3);
  const color = new Float32Array(n * 3);
  for (let k = 0; k < K_RINGS; k++) {
    for (let s = 0; s < SEG; s++) {
      const a = (s / SEG) * Math.PI * 2;
      const i = (k * SEG + s) * 3;
      normal[i] = Math.cos(a);
      normal[i + 2] = Math.sin(a);
      color[i] = color[i + 1] = color[i + 2] = 0.78;
    }
  }
  for (let i = nSide; i < n; i++) {
    normal[i * 3 + 1] = 1;
    color[i * 3] = color[i * 3 + 1] = color[i * 3 + 2] = 1;
  }
  g.setAttribute('normal', new BufferAttribute(normal, 3));
  g.setAttribute('color', new BufferAttribute(color, 3));
  const idx: number[] = [];
  for (let k = 0; k < K_RINGS - 1; k++) {
    for (let s = 0; s < SEG; s++) {
      const a = k * SEG + s;
      const b = k * SEG + ((s + 1) % SEG);
      const c = (k + 1) * SEG + s;
      const d = (k + 1) * SEG + ((s + 1) % SEG);
      idx.push(a, c, b, b, c, d);
    }
  }
  const center = nSide + SEG;
  for (let s = 0; s < SEG; s++) idx.push(center, nSide + ((s + 1) % SEG), nSide + s);
  g.setIndex(idx);
  return g;
}

function updateLiquid(g: BufferGeometry, inside: Interior, level: number): number {
  const pos = g.getAttribute('position') as BufferAttribute;
  const P = pos.array as Float32Array;
  const yTop = inside.floorY + (inside.maxY - inside.floorY) * level;
  for (let k = 0; k < K_RINGS; k++) {
    const y = Math.min(yTop, inside.floorY + ((inside.maxY - inside.floorY) * k) / (K_RINGS - 1));
    const r = Math.max(0, radiusAt(inside.pts, y) - inside.inset);
    for (let s = 0; s < SEG; s++) {
      const a = (s / SEG) * Math.PI * 2;
      const i = (k * SEG + s) * 3;
      P[i] = Math.cos(a) * r;
      P[i + 1] = y;
      P[i + 2] = Math.sin(a) * r;
    }
  }
  const rTop = Math.max(0, radiusAt(inside.pts, yTop) - inside.inset);
  const base = K_RINGS * SEG;
  for (let s = 0; s < SEG; s++) {
    const a = (s / SEG) * Math.PI * 2;
    const i = (base + s) * 3;
    P[i] = Math.cos(a) * rTop;
    P[i + 1] = yTop;
    P[i + 2] = Math.sin(a) * rTop;
  }
  const c = (base + SEG) * 3;
  P[c] = 0;
  P[c + 1] = yTop - Math.min(0.002, rTop * 0.03);
  P[c + 2] = 0;
  pos.needsUpdate = true;
  g.computeBoundingSphere();
  return rTop;
}

/** Deterministic random for contents layouts. */
function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

interface GeoBuf {
  pos: number[];
  nor: number[];
  col: number[];
  idx: number[];
}

function pushTube(buf: GeoBuf, pts: Vector3[], radius: number, shade: number): void {
  const ring = 5;
  const base = buf.pos.length / 3;
  const t = new Vector3();
  const nrm = new Vector3();
  const bin = new Vector3();
  const up = new Vector3(0, 1, 0);
  for (let i = 0; i < pts.length; i++) {
    t.subVectors(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
    nrm.crossVectors(t, up);
    if (nrm.lengthSq() < 1e-6) nrm.set(1, 0, 0);
    nrm.normalize();
    bin.crossVectors(nrm, t).normalize();
    for (let k = 0; k < ring; k++) {
      const a = (k / ring) * Math.PI * 2;
      const ox = Math.cos(a) * nrm.x + Math.sin(a) * bin.x;
      const oy = Math.cos(a) * nrm.y + Math.sin(a) * bin.y;
      const oz = Math.cos(a) * nrm.z + Math.sin(a) * bin.z;
      buf.pos.push(pts[i].x + ox * radius, pts[i].y + oy * radius, pts[i].z + oz * radius);
      buf.nor.push(ox, oy, oz);
      buf.col.push(shade, shade, shade);
    }
  }
  for (let i = 0; i < pts.length - 1; i++) {
    for (let k = 0; k < ring; k++) {
      const a = base + i * ring + k;
      const b = base + i * ring + ((k + 1) % ring);
      const c = a + ring;
      const d = b + ring;
      buf.idx.push(a, b, c, b, d, c);
    }
  }
}

function pushBox(buf: GeoBuf, cx: number, cy: number, cz: number, s: number, rot: number, tilt: number, shade: number): void {
  const q = new Quaternion().setFromAxisAngle(new Vector3(Math.sin(tilt), Math.cos(tilt), 0.3).normalize(), rot);
  const faces: Array<[number[], number[]]> = [
    [[1, 0, 0], [0, 1, 0]],
    [[-1, 0, 0], [0, 1, 0]],
    [[0, 1, 0], [0, 0, 1]],
    [[0, -1, 0], [0, 0, 1]],
    [[0, 0, 1], [0, 1, 0]],
    [[0, 0, -1], [0, 1, 0]],
  ];
  const n = new Vector3();
  const u = new Vector3();
  const w = new Vector3();
  const p = new Vector3();
  for (const [nn, uu] of faces) {
    n.fromArray(nn);
    u.fromArray(uu);
    w.crossVectors(n, u);
    const base = buf.pos.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      p.copy(n).add(u.clone().multiplyScalar(a)).add(w.clone().multiplyScalar(b)).multiplyScalar(s / 2).applyQuaternion(q);
      buf.pos.push(cx + p.x, cy + p.y, cz + p.z);
      const nq = n.clone().applyQuaternion(q);
      buf.nor.push(nq.x, nq.y, nq.z);
      const f = shade * (nn[1] > 0 ? 1.06 : nn[1] < 0 ? 0.8 : 0.93);
      buf.col.push(f, f, f);
    }
    buf.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

function pushSphere(buf: GeoBuf, cx: number, cy: number, cz: number, r: number, sy: number, shade: number): void {
  const W = 10;
  const H = 7;
  const base = buf.pos.length / 3;
  for (let j = 0; j <= H; j++) {
    const v = (j / H) * Math.PI;
    for (let i = 0; i <= W; i++) {
      const u = (i / W) * Math.PI * 2;
      const x = Math.sin(v) * Math.cos(u);
      const y = Math.cos(v);
      const z = Math.sin(v) * Math.sin(u);
      buf.pos.push(cx + x * r, cy + y * r * sy, cz + z * r);
      buf.nor.push(x, y, z);
      const f = shade * (0.86 + 0.18 * (y * 0.5 + 0.5));
      buf.col.push(f, f, f);
    }
  }
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const a = base + j * (W + 1) + i;
      const b = a + W + 1;
      buf.idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
}

function pushDome(buf: GeoBuf, h: number, noise: () => number, shade: number): void {
  const R = 10;
  const S = 28;
  const base = buf.pos.length / 3;
  for (let j = 0; j <= R; j++) {
    const r = (j / R) * 0.97;
    for (let s = 0; s <= S; s++) {
      const a = (s / S) * Math.PI * 2;
      const y = h * (1 - Math.pow(r, 1.7)) + (j > 0 && j < R ? (noise() - 0.5) * h * 0.25 : 0) - 0.05;
      buf.pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
      const ny = 1 / Math.sqrt(1 + (1.7 * h * Math.pow(Math.max(r, 1e-3), 0.7)) ** 2);
      const nr = Math.sqrt(Math.max(0, 1 - ny * ny));
      buf.nor.push(Math.cos(a) * nr, ny, Math.sin(a) * nr);
      const f = shade * (0.9 + 0.1 * noise());
      buf.col.push(f, f, f);
    }
  }
  for (let j = 0; j < R; j++) {
    for (let s = 0; s < S; s++) {
      const a = base + j * (S + 1) + s;
      const b = a + S + 1;
      buf.idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
}

/** Contents in unit space: a disc of radius 1 at y = 0 (the surface), heights in the same unit. */
function contentsGeometry(kind: ContentsKind, seed: number): BufferGeometry {
  const buf: GeoBuf = { pos: [], nor: [], col: [], idx: [] };
  const rnd = rng(seed);
  if (kind === 'noodles') {
    // a pale nest under wavy strands: reads as a mass of noodles from across a counter
    pushDome(buf, 0.2, rnd, 0.92);
    for (let i = 0; i < 26; i++) {
      const cx = (rnd() - 0.5) * 0.9;
      const cz = (rnd() - 0.5) * 0.9;
      const rr = 0.22 + rnd() * 0.3;
      const a0 = rnd() * Math.PI * 2;
      const sweep = Math.PI * (1.1 + rnd() * 0.9);
      const pts: Vector3[] = [];
      for (let k = 0; k <= 16; k++) {
        const a = a0 + (sweep * k) / 16;
        let x = cx + Math.cos(a) * rr + Math.sin(k * 0.9 + i) * 0.04;
        let z = cz + Math.sin(a) * rr + Math.cos(k * 0.7 + i) * 0.04;
        const d = Math.hypot(x, z);
        if (d > 0.9) {
          x *= 0.9 / d;
          z *= 0.9 / d;
        }
        const y = 0.2 * (1 - Math.pow(Math.min(1, Math.hypot(x, z)), 1.7)) - 0.01 + 0.035 * Math.sin(k * 1.3 + i);
        pts.push(new Vector3(x, y, z));
      }
      pushTube(buf, pts, 0.042, 0.88 + rnd() * 0.2);
    }
  } else if (kind === 'chunks') {
    for (let i = 0; i < 18; i++) {
      const a = i * 2.39996 + rnd() * 0.4;
      const r = 0.78 * Math.sqrt((i + 0.5) / 18);
      pushBox(buf, Math.cos(a) * r, 0.02 + rnd() * 0.06, Math.sin(a) * r, 0.2 + rnd() * 0.1, rnd() * 6, rnd() * 3, 0.85 + rnd() * 0.25);
    }
  } else if (kind === 'balls') {
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996;
      const r = i === 0 ? 0 : 0.7 * Math.sqrt(i / (n - 1));
      pushSphere(buf, Math.cos(a) * r, 0.04, Math.sin(a) * r, 0.2 + rnd() * 0.05, 0.85, 0.9 + rnd() * 0.15);
    }
  } else {
    pushDome(buf, 0.34, rnd, 1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(buf.pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(buf.nor), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(buf.col), 3));
  g.setIndex(buf.idx);
  g.computeBoundingSphere();
  return g;
}

// ---------------------------------------------------------------------------
// Ring
// ---------------------------------------------------------------------------

const RING_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv * 2.0 - 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const RING_FRAG = /* glsl */ `
uniform float uProgress;
uniform vec3 uColor;
uniform float uMark;
uniform float uAlpha;
varying vec2 vUv;
float seg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}
void main() {
  float r = length(vUv);
  if (r > 1.0) discard;
  vec4 col = vec4(0.04, 0.05, 0.07, 0.82);
  float band = smoothstep(0.6, 0.64, r) * (1.0 - smoothstep(0.9, 0.94, r));
  float ang = atan(vUv.x, vUv.y);
  float t = (ang < 0.0 ? ang + 6.2831853 : ang) / 6.2831853;
  float on = uProgress >= 0.999 ? 1.0 : step(t, uProgress);
  col.rgb = mix(col.rgb, mix(vec3(0.24, 0.26, 0.3), uColor, on), band);
  col.a = mix(col.a, 1.0, band);
  float edge = smoothstep(0.95, 0.975, r);
  col.rgb = mix(col.rgb, vec3(1.0), edge * 0.9);
  col.a = max(col.a, edge);
  float d = 1.0;
  if (uMark > 0.5 && uMark < 1.5) d = min(seg(vUv, vec2(-0.3, 0.02), vec2(-0.08, -0.22)), seg(vUv, vec2(-0.08, -0.22), vec2(0.32, 0.24)));
  else if (uMark > 1.5 && uMark < 2.5) d = min(seg(vUv, vec2(-0.24, -0.24), vec2(0.24, 0.24)), seg(vUv, vec2(-0.24, 0.24), vec2(0.24, -0.24)));
  else if (uMark > 2.5) d = min(seg(vUv, vec2(0.0, 0.3), vec2(0.0, -0.04)), length(vUv - vec2(0.0, -0.24)) - 0.02);
  float mk = 1.0 - smoothstep(0.075, 0.105, d);
  col.rgb = mix(col.rgb, uColor, mk);
  col.a = max(col.a, mk);
  gl_FragColor = vec4(col.rgb, col.a * uAlpha);
  #include <colorspace_fragment>
}`;

const MARKS: Record<RingMark, number> = { none: 0, check: 1, cross: 2, warn: 3 };

function makeRing(size: number): Mesh {
  const material = new ShaderMaterial({
    vertexShader: RING_VERT,
    fragmentShader: RING_FRAG,
    uniforms: { uProgress: { value: 0 }, uColor: { value: new Color(AMBER) }, uMark: { value: 0 }, uAlpha: { value: 1 } },
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  material.name = 'fx_process_ring';
  const mesh = new Mesh(new PlaneGeometry(size, size), material);
  mesh.name = 'process-ring';
  mesh.renderOrder = 7;
  mesh.raycast = () => {};
  mesh.userData.processPart = true;
  mesh.visible = false;
  return mesh;
}

// ---------------------------------------------------------------------------
// Handle
// ---------------------------------------------------------------------------

const handles = new Set<ProcessImpl>();
const byObject = new WeakMap<Object3D, ProcessImpl>();
let unsubscribe: (() => void) | null = null;

const tmpV = new Vector3();
const tmpV2 = new Vector3();
const tmpQ = new Quaternion();
const tmpColor = new Color();
const WHITE = new Color(1, 1, 1);
const GREEN_C = new Color(GREEN);
const ORANGE_C = new Color(ORANGE);
const STEAM = new Color(0xf2f7ff);
const SMOKE = new Color(0x3d3a38);
const raycaster = new Raycaster();

function rand(a: number, b: number): number {
  return a + Math.random() * (b - a);
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function inScene(o: Object3D): boolean {
  let p: Object3D | null = o;
  while (p) {
    if (!p.visible) return false;
    if (!p.parent) return (p as { isScene?: boolean }).isScene === true;
    p = p.parent;
  }
  return false;
}

class ProcessImpl implements ProcessHandle {
  readonly name: string;
  progress = 0;
  stageName = 'idle';
  running = false;
  done = false;
  burnt = false;
  private stages: Record<string, ProcessLook>;
  /** Container space: the lathe axis is x = z = 0, heights are the interior's. */
  private readonly space = new Group();
  private interior: Interior | null = null;
  private readonly topY: number;
  private readonly halfWidth: number;
  private liquid: Mesh | null = null;
  private liquidMat: MeshStandardMaterial | null = null;
  private assetLiquid: Mesh | null = null;
  private level = 0;
  private levelFrom = 0;
  private levelTo = 0;
  private levelT = 1;
  private levelDur = 0.6;
  private surfaceR = 0;
  private readonly tintNow = new Color(0xd9c8a0);
  private readonly tintFrom = new Color();
  private readonly tintTo = new Color();
  private tintT = 1;
  private tintDur = 0.6;
  private contentsMesh: Mesh | null = null;
  private contentsMat: MeshStandardMaterial | null = null;
  private contentsSpec: ContentsSpec | null = null;
  private readonly cRaw = new Color();
  private readonly cCooked = new Color();
  private readonly cBurnt = new Color();
  private donenessNow = 0;
  private bubbleLevel = 0;
  private steamLevel = 0;
  private smokeLevel = 0;
  private bubbleAcc = 0;
  private steamAcc = 0;
  private smokeAcc = 0;
  private readonly ringMesh: Mesh;
  private ringOn = false;
  private readonly ringColor = new Color(AMBER);
  private ringMark: RingMark = 'none';
  private readonly ringLift: number;
  private readonly ringSize: number;
  private runSeconds = 0;
  private runOpts: RunOptions = {};
  private burnClock = -1;
  private viewChecked = false;
  private viewDelay = 0;
  private readonly checkView: boolean;
  private pulse = 0;
  /** True while run() or the timer itself changes the stage (an app's own stage() call cancels the timer). */
  private timed = false;

  constructor(
    readonly object: Object3D,
    opts: ProcessOptions,
  ) {
    this.name = opts.name ?? (object.name || (object.userData?.asset as string | undefined) || 'object');
    this.stages = { ...PROCESS_STAGES, ...(opts.stages ?? {}) };
    this.checkView = opts.checkView !== false;
    this.space.name = 'process-space';
    this.space.userData.processPart = true;
    object.updateMatrixWorld(true);
    // 1) a kit asset's own interior (vessel + liquid), 2) measured from the mesh, 3) no interior (top only)
    const own = assetLiquid(object);
    let top = 0;
    let halfWidth = 0.1;
    if (own) {
      const d = own.userData.liquid as { pts: Array<[number, number]>; floorY: number; maxY: number; inset: number };
      this.interior = { pts: d.pts.map(([r, y]) => [r, y] as [number, number]), floorY: d.floorY, maxY: d.maxY, inset: d.inset ?? 0.0015 };
      this.assetLiquid = own;
      const parent = own.parent ?? object;
      parent.add(this.space);
      this.space.position.copy(own.position);
      this.space.quaternion.copy(own.quaternion);
      this.space.scale.copy(own.scale);
      const lvl = Number(own.userData.level ?? 0.6);
      this.level = this.levelFrom = this.levelTo = own.visible ? clamp01(lvl) : 0;
      const mats = ([] as Material[]).concat(own.material as Material | Material[]);
      const c = (mats[mats.length - 1] as MeshStandardMaterial | undefined)?.color;
      if (c) this.tintNow.copy(c);
    } else {
      const measured = measureInterior(object);
      object.add(this.space);
      if (measured) {
        this.interior = measured.interior;
        this.space.position.set(measured.axis[0], 0, measured.axis[1]);
        top = measured.top;
        halfWidth = measured.halfWidth;
      }
    }
    // top of the object and its width in container space
    this.space.updateMatrixWorld(true);
    const inv = new Matrix4().copy(this.space.matrixWorld).invert();
    let maxY = -Infinity;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    const m = new Matrix4();
    object.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh || mesh.userData.processPart || !mesh.geometry || effectPart(mesh, object)) return;
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const bb = mesh.geometry.boundingBox!;
      m.multiplyMatrices(inv, mesh.matrixWorld);
      for (let i = 0; i < 8; i++) {
        tmpV.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).applyMatrix4(m);
        maxY = Math.max(maxY, tmpV.y);
        minX = Math.min(minX, tmpV.x);
        maxX = Math.max(maxX, tmpV.x);
        minZ = Math.min(minZ, tmpV.z);
        maxZ = Math.max(maxZ, tmpV.z);
      }
    });
    if (!Number.isFinite(maxY)) maxY = top;
    // a kit vessel's rim, not its bail or long handle, is where the ring sits above
    const rim = this.interior ? object.getObjectByName('rim') : undefined;
    if (rim) {
      rim.updateWorldMatrix(true, false);
      const rimY = tmpV.setFromMatrixPosition(rim.matrixWorld).applyMatrix4(inv).y;
      if (rimY < maxY) maxY = rimY + Math.min(0.03, maxY - rimY);
    }
    this.topY = maxY;
    const width = Number.isFinite(maxX) ? Math.max(maxX - minX, maxZ - minZ) : halfWidth * 2;
    this.halfWidth = this.interior ? radiusAt(this.interior.pts, this.interior.maxY) : Math.max(0.04, Math.min(maxX - minX, maxZ - minZ) / 2 || halfWidth);
    this.ringSize = opts.ringSize ?? Math.min(0.26, Math.max(0.15, width * 0.6));
    this.ringLift = opts.ringLift ?? 0.05;
    this.ringMesh = makeRing(this.ringSize);
    this.openLid();
    if (this.assetLiquid && this.level > 0.001) this.ensureLiquid();
    this.stage(opts.stage ?? 'idle');
    this.applyLook(opts, true);
  }

  // ------------------------------------------------------------------ public API

  set(progress: number): ProcessHandle {
    this.progress = clamp01(progress);
    if (!this.ringOn) this.ring(true);
    if (this.stageName === 'cooking') this.setDoneness(this.progress);
    return this;
  }

  stage(name: string): ProcessHandle {
    const key = this.stages[name] ? name : ALIASES[name] && this.stages[ALIASES[name]] ? ALIASES[name] : null;
    if (!key) {
      console.warn(`[fx] processState(${this.name}): unknown stage "${name}" (stages: ${Object.keys(this.stages).join(', ')})`);
      return this;
    }
    // the app moving on (stage('idle') after draining, stage('boiling') for the next batch) cancels a pending burn
    if (!this.timed) {
      this.burnClock = -1;
      if (key !== (this.runOpts.stage ?? 'cooking')) this.running = false;
    }
    this.stageName = key;
    const look = this.stages[key];
    if (key === 'done' || key === 'burnt') this.progress = 1;
    this.applyLook(look, false);
    if (look.say) this.say(look.say, look.sayColor);
    return this;
  }

  run(seconds: number, opts: RunOptions = {}): ProcessHandle {
    this.runSeconds = Math.max(0.05, seconds);
    this.runOpts = opts;
    this.running = true;
    this.done = false;
    this.burnt = false;
    this.burnClock = -1;
    this.pulse = 0;
    this.timed = true;
    this.stage(opts.stage ?? 'cooking');
    this.timed = false;
    this.progress = clamp01(opts.from ?? 0);
    if (this.stageName === 'cooking' && this.contentsSpec) this.setDoneness(this.progress);
    this.ring(true);
    return this;
  }

  stop(): ProcessHandle {
    this.running = false;
    this.burnClock = -1;
    return this;
  }

  fill(level: number, seconds = 0.6): ProcessHandle {
    if (!this.interior) {
      console.warn(`[fx] processState(${this.name}): fill needs an open container (a kit vessel asset, or a mesh with an inside); this object has none`);
      return this;
    }
    this.ensureLiquid();
    this.levelFrom = this.level;
    this.levelTo = clamp01(level);
    this.levelDur = Math.max(0, seconds);
    this.levelT = this.levelDur > 0 ? 0 : 1;
    if (this.levelDur === 0) this.setLevel(this.levelTo);
    return this;
  }

  tint(color: ColorRepresentation, seconds = 0.6): ProcessHandle {
    if (this.interior && this.level > 0.001) this.ensureLiquid();
    this.tintFrom.copy(this.tintNow);
    this.tintTo.set(color);
    this.tintDur = Math.max(0, seconds);
    this.tintT = this.tintDur > 0 ? 0 : 1;
    if (this.tintDur === 0) this.tintNow.copy(this.tintTo);
    this.paintLiquid();
    return this;
  }

  contents(kind: ContentsKind | ContentsSpec | false): ProcessHandle {
    if (kind === false) {
      if (this.contentsMesh) this.contentsMesh.visible = false;
      this.contentsSpec = null;
      return this;
    }
    const spec: ContentsSpec = typeof kind === 'string' ? { kind } : kind;
    if (!CONTENT_COLORS[spec.kind]) {
      console.warn(`[fx] processState(${this.name}): unknown contents "${spec.kind}" (noodles, chunks, balls, mound)`);
      return this;
    }
    if (!this.interior && !this.contentsSpec) {
      console.warn(`[fx] processState(${this.name}): contents need an open container; they sit on the object's top instead`);
    }
    const [raw, cooked, burnt] = CONTENT_COLORS[spec.kind];
    this.cRaw.set(spec.raw ?? raw);
    this.cCooked.set(spec.cooked ?? cooked);
    this.cBurnt.set(spec.burnt ?? burnt);
    const rebuild = !this.contentsMesh || this.contentsSpec?.kind !== spec.kind;
    this.contentsSpec = spec;
    if (rebuild) {
      if (this.contentsMesh) {
        this.contentsMesh.geometry.dispose();
        this.contentsMesh.removeFromParent();
      }
      this.contentsMat ??= new MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0 });
      this.contentsMat.name = 'fx_process_contents';
      this.contentsMesh = new Mesh(contentsGeometry(spec.kind, 7), this.contentsMat);
      this.contentsMesh.name = 'process-contents';
      this.contentsMesh.userData.processPart = true;
      this.contentsMesh.castShadow = false;
      this.contentsMesh.raycast = () => {};
      this.space.add(this.contentsMesh);
    }
    this.contentsMesh!.visible = true;
    this.placeContents();
    this.setDoneness(this.donenessNow);
    return this;
  }

  doneness(value: number): ProcessHandle {
    this.setDoneness(value);
    return this;
  }

  bubbles(intensity: number): ProcessHandle {
    this.bubbleLevel = clamp01(intensity);
    if (this.bubbleLevel > 0 && !this.interior) {
      console.warn(`[fx] processState(${this.name}): bubbles need an open container with liquid; use steam or smoke on solid objects`);
    }
    this.paintLiquid();
    return this;
  }

  steam(intensity: number): ProcessHandle {
    this.steamLevel = clamp01(intensity);
    return this;
  }

  smoke(intensity: number): ProcessHandle {
    this.smokeLevel = clamp01(intensity);
    return this;
  }

  ring(on: boolean, color?: ColorRepresentation, mark?: RingMark): ProcessHandle {
    this.ringOn = on;
    if (color !== undefined) this.ringColor.set(color);
    if (mark !== undefined) this.ringMark = mark;
    const u = (this.ringMesh.material as ShaderMaterial).uniforms;
    (u.uColor.value as Color).copy(this.ringColor);
    u.uMark.value = MARKS[this.ringMark] ?? 0;
    if (!on) this.ringMesh.visible = false;
    return this;
  }

  dispose(): void {
    handles.delete(this);
    byObject.delete(this.object);
    this.space.removeFromParent();
    this.ringMesh.removeFromParent();
    this.ringMesh.geometry.dispose();
    (this.ringMesh.material as Material).dispose();
    this.liquid?.geometry.dispose();
    this.liquidMat?.dispose();
    this.contentsMesh?.geometry.dispose();
    this.contentsMat?.dispose();
    if (this.assetLiquid) this.assetLiquid.visible = this.level > 0.001;
    if (!handles.size && unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
  }

  // ------------------------------------------------------------------ internals

  /** @internal Apply look fields (processState() called again on the same object). */
  applyLook(look: ProcessLook, initial: boolean): void {
    if (look.tint !== undefined) this.tint(look.tint, initial ? 0 : 0.6);
    if (look.fill !== undefined) this.fill(look.fill, initial ? 0 : 0.6);
    if (look.contents !== undefined) this.contents(look.contents);
    if (look.doneness !== undefined) this.setDoneness(look.doneness);
    if (look.bubbles !== undefined) this.bubbles(look.bubbles);
    if (look.steam !== undefined) this.steam(look.steam);
    if (look.smoke !== undefined) this.smoke(look.smoke);
    if (look.ring !== undefined || look.ringColor !== undefined || look.mark !== undefined) {
      this.ring(look.ring ?? this.ringOn, look.ringColor, look.mark);
    }
  }

  /** A closed lid (a kit asset's `lid` state 0) hides everything: take it off, once, with a console note. */
  private openLid(): void {
    const states = this.object.userData?.states as Record<string, unknown> | undefined;
    const lid = this.object.getObjectByName('lid');
    if (!lid || !states || !('lid' in states) || Number(states.lid) > 0.5) return;
    const setState = this.object.userData.setState as ((k: string, v: unknown) => void) | undefined;
    if (setState) setState('lid', 1);
    else lid.visible = false;
    console.info(`[fx] processState(${this.name}): its lid was closed (lid 0 hides the inside), so it is now off (lid 1)`);
  }

  private ensureLiquid(): void {
    if (this.liquid || !this.interior) return;
    this.liquidMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0 });
    this.liquidMat.name = 'fx_process_liquid';
    this.liquid = new Mesh(liquidGeometry(), this.liquidMat);
    this.liquid.name = 'process-liquid';
    this.liquid.userData.processPart = true;
    this.liquid.castShadow = false;
    this.liquid.raycast = () => {};
    this.space.add(this.liquid);
    if (this.assetLiquid) this.assetLiquid.visible = false;
    this.setLevel(this.level);
    this.paintLiquid();
  }

  private setLevel(level: number): void {
    this.level = clamp01(level);
    if (this.liquid && this.interior) {
      this.surfaceR = updateLiquid(this.liquid.geometry, this.interior, this.level);
      this.liquid.visible = this.level > 0.001;
    } else if (this.interior) {
      this.surfaceR = radiusAt(this.interior.pts, this.surfaceY());
    }
    this.placeContents();
  }

  private surfaceY(): number {
    if (!this.interior) return this.topY;
    return this.interior.floorY + (this.interior.maxY - this.interior.floorY) * this.level;
  }

  private placeContents(): void {
    const mesh = this.contentsMesh;
    if (!mesh || !this.contentsSpec) return;
    const amount = Math.min(1, Math.max(0.3, this.contentsSpec.amount ?? 0.9));
    if (this.interior) {
      const y = Math.max(this.surfaceY(), this.interior.floorY + 0.01);
      const r = Math.max(0.01, radiusAt(this.interior.pts, y) - this.interior.inset) * amount;
      mesh.position.set(0, y, 0);
      mesh.scale.set(r, r, r);
    } else {
      const r = this.halfWidth * amount;
      mesh.position.set(0, this.topY, 0);
      mesh.scale.set(r, r, r);
    }
  }

  private setDoneness(v: number): void {
    this.donenessNow = Math.min(2, Math.max(0, v));
    const mat = this.contentsMat;
    if (!mat) return;
    const d = this.donenessNow;
    if (d <= 1) mat.color.copy(this.cRaw).lerp(this.cCooked, d);
    else mat.color.copy(this.cCooked).lerp(this.cBurnt, d - 1);
    mat.emissive.copy(mat.color).multiplyScalar(0.16);
  }

  private paintLiquid(): void {
    const mat = this.liquidMat;
    if (!mat) return;
    // a rolling boil is frothier and lighter
    mat.color.copy(this.tintNow).lerp(WHITE, 0.2 * this.bubbleLevel);
    mat.emissive.copy(mat.color).multiplyScalar(0.3);
  }

  private say(text: string, color?: string): void {
    this.anchorWorld(tmpV2);
    tmpV2.y += this.ringSize * 0.75;
    popText(tmpV2, text, { color: color ?? '#ffffff', size: Math.max(0.07, this.ringSize * 0.55), duration: 1.4, rise: 0.18 });
  }

  /** World position of the ring centre. */
  private anchorWorld(out: Vector3): Vector3 {
    out.set(0, this.topY, 0).applyMatrix4(this.space.matrixWorld);
    out.y += this.ringLift + this.ringSize * 0.5;
    return out;
  }

  /** World centre of the liquid surface (or the top) and its world radius. */
  private surfaceWorld(out: Vector3): number {
    const y = this.interior ? this.surfaceY() : this.topY;
    out.set(0, y, 0).applyMatrix4(this.space.matrixWorld);
    const s = this.space.matrixWorld.getMaxScaleOnAxis();
    const r = this.interior ? (this.surfaceR || radiusAt(this.interior.pts, y)) : this.halfWidth;
    return r * s;
  }

  /** @internal Per frame, from the FxSystem ticker. */
  tick(dt: number, fx: FxSystem): void {
    const alive = inScene(this.object);
    // animate level and tint
    if (this.levelT < 1) {
      this.levelT = Math.min(1, this.levelT + dt / Math.max(1e-3, this.levelDur));
      const k = this.levelT * this.levelT * (3 - 2 * this.levelT);
      this.setLevel(this.levelFrom + (this.levelTo - this.levelFrom) * k);
    }
    if (this.tintT < 1) {
      this.tintT = Math.min(1, this.tintT + dt / Math.max(1e-3, this.tintDur));
      this.tintNow.copy(this.tintFrom).lerp(this.tintTo, this.tintT);
      this.paintLiquid();
    }
    // timed run
    if (this.running) {
      this.progress = Math.min(1, this.progress + dt / this.runSeconds);
      if (this.stageName === 'cooking' && this.contentsSpec) this.setDoneness(this.progress);
      this.call(this.runOpts.onProgress, this.progress);
      if (this.progress >= 1) {
        this.running = false;
        this.done = true;
        this.timed = true;
        this.stage(this.runOpts.done ?? 'done');
        this.timed = false;
        this.burnClock = (this.runOpts.burnAfter ?? 0) > 0 ? 0 : -1;
        this.call(this.runOpts.onDone);
      }
    } else if (this.burnClock >= 0 && this.done && !this.burnt) {
      this.burnClock += dt;
      const window = this.runOpts.burnAfter ?? 0;
      const warn = window * 0.6;
      if (this.burnClock >= window) {
        this.burnClock = -1;
        this.burnt = true;
        this.done = false;
        this.timed = true;
        this.stage(this.runOpts.burnt ?? 'burnt');
        this.timed = false;
        this.call(this.runOpts.onBurnt);
      } else if (this.burnClock > warn) {
        const k = (this.burnClock - warn) / Math.max(1e-3, window - warn);
        ((this.ringMesh.material as ShaderMaterial).uniforms.uColor.value as Color).copy(GREEN_C).lerp(ORANGE_C, k);
        this.pulse += dt * (6 + 6 * k);
      }
    }
    if (!alive) {
      this.ringMesh.visible = false;
      return;
    }
    this.space.updateWorldMatrix(true, false);
    // ring: billboard above the object
    if (this.ringOn) {
      if (this.ringMesh.parent !== fx.scene) fx.scene.add(this.ringMesh);
      this.ringMesh.visible = true;
      this.anchorWorld(this.ringMesh.position);
      fx.camera.getWorldQuaternion(tmpQ);
      this.ringMesh.quaternion.copy(tmpQ);
      const u = (this.ringMesh.material as ShaderMaterial).uniforms;
      u.uProgress.value = this.progress;
      const throb = this.burnClock >= 0 && this.pulse > 0 ? 0.5 + 0.5 * Math.sin(this.pulse) : 1;
      u.uAlpha.value = 0.78 + 0.22 * throb;
      this.ringMesh.scale.setScalar(1 + (1 - throb) * 0.06);
    } else {
      this.ringMesh.visible = false;
    }
    // particles
    const density = fxParticles.density();
    if (this.bubbleLevel > 0 && this.interior && this.level > 0.02) this.emitBubbles(dt * density);
    if (this.steamLevel > 0) this.emitPuffs(dt * density, false);
    if (this.smokeLevel > 0) this.emitPuffs(dt * density, true);
    if (this.checkView && !this.viewChecked && (this.ringOn || this.bubbleLevel > 0 || this.contentsSpec || this.liquid)) {
      this.viewDelay += dt;
      if (this.viewDelay > 1) this.checkInView(fx);
    }
  }

  private call<T extends unknown[]>(fn: ((...a: T) => void) | undefined, ...args: T): void {
    if (!fn) return;
    try {
      fn(...args);
    } catch (error) {
      console.error(`[fx] processState(${this.name}) callback failed`, error);
    }
  }

  private emitBubbles(dt: number): void {
    const r = this.surfaceWorld(tmpV);
    const scale = r / 0.12;
    this.bubbleAcc += this.bubbleLevel * 75 * scale * scale * dt;
    let n = Math.floor(this.bubbleAcc);
    if (n <= 0) return;
    this.bubbleAcc -= n;
    n = Math.min(n, 30);
    const s = fxParticles.spec();
    tmpColor.copy(this.tintNow).lerp(WHITE, 0.8);
    s.r = tmpColor.r;
    s.g = tmpColor.g;
    s.b = tmpColor.b;
    s.shape = fxParticles.SHAPE_RING;
    s.fade = fxParticles.FADE_LATE;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random()) * r * 0.86;
      s.px = tmpV.x + Math.cos(a) * d;
      s.py = tmpV.y + 0.004;
      s.pz = tmpV.z + Math.sin(a) * d;
      s.vx = 0;
      s.vy = rand(0.015, 0.05);
      s.vz = 0;
      s.life = rand(0.3, 0.75);
      s.size = r * rand(0.05, 0.12);
      s.sizeEnd = s.size * 1.45;
      s.alpha = 0.95;
      s.gravity = 0;
      s.drag = 0;
      s.stretch = 0;
      fxParticles.spawn(s);
    }
  }

  private emitPuffs(dt: number, smoke: boolean): void {
    const level = smoke ? this.smokeLevel : this.steamLevel;
    const r = Math.max(0.05, this.surfaceWorld(tmpV));
    tmpV.set(0, this.topY, 0).applyMatrix4(this.space.matrixWorld);
    const scale = Math.min(2, r / 0.12);
    const rate = (smoke ? 14 : 18) * level * (0.5 + 0.5 * scale);
    if (smoke) this.smokeAcc += rate * dt;
    else this.steamAcc += rate * dt;
    let n = Math.floor(smoke ? this.smokeAcc : this.steamAcc);
    if (n <= 0) return;
    if (smoke) this.smokeAcc -= n;
    else this.steamAcc -= n;
    n = Math.min(n, 8);
    const s = fxParticles.spec();
    const c = smoke ? SMOKE : STEAM;
    s.r = c.r;
    s.g = c.g;
    s.b = c.b;
    s.shape = fxParticles.SHAPE_DOT;
    s.fade = fxParticles.FADE_INOUT;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random()) * r * 0.6;
      s.px = tmpV.x + Math.cos(a) * d;
      s.py = tmpV.y + 0.01;
      s.pz = tmpV.z + Math.sin(a) * d;
      s.vx = rand(-0.04, 0.04);
      s.vy = smoke ? rand(0.16, 0.28) : rand(0.22, 0.38);
      s.vz = rand(-0.04, 0.04);
      s.life = smoke ? rand(1.8, 2.6) : rand(1.3, 2.1);
      s.size = r * (smoke ? 0.4 : 0.32);
      s.sizeEnd = r * (smoke ? 1.6 : 1.15);
      s.alpha = smoke ? 0.55 : 0.3 + 0.12 * level;
      s.gravity = smoke ? 0.02 : 0.05;
      s.drag = 0.4;
      s.stretch = 0;
      fxParticles.spawn(s);
    }
  }

  /** Once: is the top of the object in clear view of the player's eyes? Kit decor and other props often hide it. */
  private checkInView(fx: FxSystem): void {
    this.viewChecked = true;
    const cam = fx.camera.getWorldPosition(new Vector3());
    const pts: Vector3[] = [];
    const r = this.interior ? Math.max(0.02, radiusAt(this.interior.pts, this.surfaceY()) * 0.6) : this.halfWidth * 0.6;
    const y = this.interior ? Math.max(this.surfaceY(), this.interior.floorY) : this.topY;
    for (const [x, z] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) pts.push(new Vector3(x, y, z).applyMatrix4(this.space.matrixWorld));
    let blocked = 0;
    let by = '';
    for (const p of pts) {
      const dir = p.clone().sub(cam);
      const dist = dir.length();
      if (dist < 1e-3) continue;
      raycaster.set(cam, dir.divideScalar(dist));
      raycaster.far = dist - 0.01;
      const hits = raycaster.intersectObjects(fx.scene.children, true);
      const rig = fx.camera.parent;
      const hit = hits.find((h) => {
        const o = h.object as Mesh;
        // the player's own hands, controllers and rays, effects, labels and invisible colliders never count
        if (h.distance < 0.25 || !o.isMesh || o.userData?.processPart || /steam|smoke|mist|fog|particles/i.test(o.name)) return false;
        const mats = ([] as Material[]).concat((o.material as Material | Material[]) ?? []);
        if (mats.length && mats.every((m) => !m.visible || (m.transparent && m.opacity < 0.9))) return false;
        for (let q: Object3D | null = o; q; q = q.parent) if (q === this.object || !q.visible || (rig && q === rig && rig !== fx.scene)) return false;
        return true;
      });
      if (hit) {
        blocked++;
        by ||= hit.object.name || hit.object.parent?.name || 'scenery';
      }
    }
    if (blocked >= 3) {
      console.warn(
        `[fx] processState(${this.name}): its inside is hidden from the player's eyes (${blocked} of 5 sight lines blocked by "${by}"), so nobody sees the fill, contents or bubbles. Move it into clear view in front of the player (a kit's decor pots, a counter edge or a sign can be in the way)`,
      );
    }
  }

  debug(): Record<string, unknown> {
    return {
      name: this.name,
      stage: this.stageName,
      progress: +this.progress.toFixed(3),
      running: this.running,
      done: this.done,
      burnt: this.burnt,
      fill: this.interior ? +this.level.toFixed(3) : null,
      contents: this.contentsSpec?.kind ?? null,
      doneness: +this.donenessNow.toFixed(3),
      bubbles: this.bubbleLevel,
      steam: this.steamLevel,
      smoke: this.smokeLevel,
      ring: this.ringOn,
      ringVisible: this.ringMesh.visible,
      interior: this.interior ? (this.assetLiquid ? 'asset' : 'measured') : 'none',
    };
  }
}

/**
 * Show a process on the object itself: fill, contents, bubbles, steam, smoke and a progress ring (see the module
 * comment). One handle per object: calling it again returns the same handle with the new options applied.
 * Needs the fx block's FxSystem (registered by registerBlocks).
 */
export function processState(obj: Object3D, opts: ProcessOptions = {}): ProcessHandle {
  const existing = byObject.get(obj);
  if (existing) {
    if (opts.stage) existing.stage(opts.stage);
    existing.applyLook(opts, false);
    return existing;
  }
  const h = new ProcessImpl(obj, opts);
  handles.add(h);
  byObject.set(obj, h);
  unsubscribe ??= addFxTicker((dt, fx) => {
    for (const p of handles) p.tick(dt, fx);
  });
  return h;
}

/** Every live handle (tests, debug). */
export function processHandles(): readonly ProcessHandle[] {
  return [...handles];
}

exposeDebug('process', {
  get list() {
    return [...handles].map((h) => h.debug());
  },
});
