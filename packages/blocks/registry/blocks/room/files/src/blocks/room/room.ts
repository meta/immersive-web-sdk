/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * room block: one call gives a WebXR app a themed, lit, walkable space.
 *
 *   clearScaffold(world);
 *   const room = buildRoom(world, { style: 'club' });
 *   const spot = room.randomFloorPoint(1);       // spawn things on the floor
 *   const poster = room.wallPoint('back', 0.5, 1.6); // or on a wall
 *
 * Collision: the floor slab, walls (or the park fence) and any solid fixtures
 * are invisible boxes under one child entity that carries
 * LocomotionEnvironment { type: 'static' }. The locomotor merges every Mesh
 * under that entity's Object3D (visible or not) into its collision mesh, and
 * the player capsule (radius 0.5 m, 0 to 2 m tall) slides along them, so the
 * player stops about 0.5 m from a wall. Visual meshes live elsewhere so
 * decoration never ends up in the collision mesh.
 */

import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DomeGradient,
  DoubleSide,
  type Entity,
  Fog,
  Group,
  HemisphereLight,
  IBLGradient,
  IcosahedronGeometry,
  type Light,
  LocomotionEnvironment,
  LocomotionSystem,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  PhysicsBody,
  PhysicsShape,
  PhysicsShapeType,
  PhysicsState,
  PlaneGeometry,
  PointLight,
  RepeatWrapping,
  SphereGeometry,
  SpotLight,
  SRGBColorSpace,
  type Texture,
  TorusGeometry,
  Vector3,
  type World,
} from '@iwsdk/core';
import { applyFloor, floorKind, type FloorKind } from '../kit/floor.js';

// ------------------------------------------------------------------ public types

export const ROOM_STYLES = [
  'shop',
  'office',
  'club',
  'gym',
  'gallery',
  'kitchen',
  'garage',
  'cafe',
  'classroom',
  'arena',
  'park',
  'space',
  'living',
  'seabed',
] as const;

export type RoomStyle = (typeof ROOM_STYLES)[number];

/** Wall sides, seen from inside. `front` is +Z (where the player starts), `back` is -Z. */
export type WallSide = 'front' | 'back' | 'left' | 'right';

export interface RoomOptions {
  style: RoomStyle;
  /** Interior [width (x), depth (z)] in metres. Defaults per style. */
  size?: [number, number];
  /** Wall height in metres (park: fence height). Defaults per style. */
  height?: number;
  /** Add a ceiling (default true indoors, ignored for park). */
  ceiling?: boolean;
  /** Open doorway with a short vestibule ending in a closed door. Default 'none'. */
  doorway?: 'none' | 'front' | 'back';
  /** Room centre [x, z] in world space. Default [0, 0]. */
  centre?: [number, number];
  /** Player start [x, z] in world space. Default: 1.5 m inside the front wall, facing the centre. */
  playerStart?: [number, number];
  /** Optional sign text on the back wall, e.g. 'FLOWER SHOP'. */
  sign?: string;
  /**
   * v96: the floor surface the request names, replacing the style's own: 'stone', 'cobblestone', 'wood', 'parquet',
   * 'sand', 'marble', 'tile', 'grass', 'dirt', 'gravel', 'snow', 'ice', 'concrete', 'carpet', 'metal', 'brick',
   * 'tatami', 'asphalt' or 'clay' (kit/floor.ts FLOOR_KINDS; words such as 'cobbled' or 'wooden' work too). Muse round
   * 2 castle archery: "the floor is lawn rather than stone".
   */
  floor?: FloorKind | string;
  /** Remove the scaffold's own key/fill lights (scene nodes `key-light`, `fill-light`). Default true. */
  replaceSceneLights?: boolean;
  /**
   * Interior walls that split the room into several rooms (a house, flat or office). Each wall spans the room at
   * `x` (running front to back) or `z` (running left to right), in metres from the room centre, with open doorways
   * centred at `doors` (positions along the wall from the centre; default one doorway in the middle). Doorways are
   * `doorWidth` wide (default 1.2 m, enough for smooth locomotion). Walls block the player like the outer walls.
   * Example, a 12x10 house with four rooms: `partitions: [{ x: 0, doors: [-2.5, 2.5] }, { z: 0, doors: [-3, 3] }]`.
   */
  partitions?: { x?: number; z?: number; doors?: number[]; doorWidth?: number }[];
  /**
   * Make the room dark (haunted house, cave, night-time escape): true, or a light level 0..1 (default when true
   * 0.06). Its lamps, glowing panels and the sky light are turned down so a flashlight (held.flashlight) or a
   * candle is what lights it (round 6 haunted house: the "dark house" was brightly lit).
   */
  dark?: boolean | number;
}

export interface WallPoint {
  /** World position on the inner wall surface (1 cm proud of it). */
  position: Vector3;
  /** World-space unit normal pointing into the room. */
  normal: Vector3;
  /** Y rotation (radians) that makes a plane / object face into the room. */
  rotationY: number;
}

export interface RoomBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface RoomHandle {
  /** Root entity; everything the room made is under it. */
  entity: Entity;
  /** Root Object3D (at the room centre, floor level y = 0). */
  root: Group;
  /** Visible floor mesh. */
  floor: Mesh;
  /** Visible wall (or fence) meshes. */
  walls: Mesh[];
  /** Entity with LocomotionEnvironment (invisible floor slab, walls, solid fixtures). */
  collider: Entity;
  style: RoomStyle;
  /** Inner faces of the walls in world space. */
  bounds: RoomBounds;
  /** Wall height (park: fence height). */
  height: number;
  /** Random world point on the floor (y = 0), at least `margin` metres (default 0.6) from the walls. */
  randomFloorPoint(margin?: number): Vector3;
  /** Point on a wall: u 0..1 runs left to right as seen from inside, height in metres. */
  wallPoint(side: WallSide, u: number, height: number): WallPoint;
  /** Remove the room (collision too) and free its GPU resources. */
  dispose(): void;
}

// ------------------------------------------------------------------ helpers

type Rand = () => number;

function rng(seed: number): Rand {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function hex(c: number, k = 1): string {
  const col = new Color(c);
  col.r = Math.min(1, col.r * k);
  col.g = Math.min(1, col.g * k);
  col.b = Math.min(1, col.b * k);
  return `#${col.getHexString()}`;
}

function rgb(c: number): [number, number, number, number] {
  return [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255, 1];
}

type Paint = (ctx: CanvasRenderingContext2D, w: number, h: number, rand: Rand) => void;

function noise(ctx: CanvasRenderingContext2D, w: number, h: number, rand: Rand, n: number, alpha: number, px = 2) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = rand() < 0.5 ? `rgba(0,0,0,${alpha})` : `rgba(255,255,255,${alpha})`;
    ctx.fillRect(rand() * w, rand() * h, px, px);
  }
}

// ---- tiling painters (UVs are in metres / tile, so these repeat seamlessly)

const P = {
  planks:
    (base: number, rows = 5, variance = 0.16): Paint =>
    (ctx, w, h, rand) => {
      const rh = h / rows;
      for (let r = 0; r < rows; r++) {
        const joints = [rand() * w, rand() * w];
        const tones = [0, 1, 2].map(() => 1 - variance / 2 + rand() * variance);
        for (let seg = 0; seg < 3; seg++) {
          ctx.fillStyle = hex(base, tones[seg]);
          const x0 = seg === 0 ? 0 : seg === 1 ? Math.min(...joints) : Math.max(...joints);
          const x1 = seg === 0 ? Math.min(...joints) : seg === 1 ? Math.max(...joints) : w;
          ctx.fillRect(x0, r * rh, x1 - x0, rh);
        }
        ctx.strokeStyle = 'rgba(0,0,0,0.07)';
        ctx.lineWidth = 1;
        for (let g = 0; g < 9; g++) {
          const y = r * rh + rand() * rh;
          ctx.beginPath();
          ctx.moveTo(0, y);
          for (let x = 0; x <= w; x += 32) ctx.lineTo(x, y + Math.sin(x * 0.02 + g) * 2);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(0, r * rh, w, 2);
        for (const j of joints) ctx.fillRect(j, r * rh, 2, rh);
      }
    },
  tiles:
    (a: number, b: number | null, grout: number, n: number, speckle = 0): Paint =>
    (ctx, w, h, rand) => {
      const cw = w / n;
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const c = b !== null && (x + y) % 2 ? b : a;
          ctx.fillStyle = hex(c, 0.96 + rand() * 0.08);
          ctx.fillRect(x * cw, y * cw, cw, cw);
        }
      if (speckle) noise(ctx, w, h, rand, speckle, 0.12, 3);
      ctx.fillStyle = hex(grout);
      for (let i = 0; i < n; i++) {
        ctx.fillRect(i * cw, 0, 3, h);
        ctx.fillRect(0, i * cw, w, 3);
      }
    },
  carpet:
    (base: number): Paint =>
    (ctx, w, h, rand) => {
      ctx.fillStyle = hex(base);
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = hex(base, 0.92);
      ctx.fillRect(0, 0, w / 2, h / 2);
      ctx.fillRect(w / 2, h / 2, w / 2, h / 2);
      noise(ctx, w, h, rand, 14000, 0.1, 2);
    },
  concrete:
    (base: number, joints = true): Paint =>
    (ctx, w, h, rand) => {
      ctx.fillStyle = hex(base);
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const r = 20 + rand() * 90;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        const dark = rand() < 0.5;
        g.addColorStop(0, dark ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.06)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
      noise(ctx, w, h, rand, 9000, 0.08, 2);
      if (joints) {
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(0, 0, w, 2);
        ctx.fillRect(0, 0, 2, h);
      }
    },
  brick:
    (base: number, mortar: number, rows = 8, cols = 4, variance = 0.2): Paint =>
    (ctx, w, h, rand) => {
      ctx.fillStyle = hex(mortar);
      ctx.fillRect(0, 0, w, h);
      const bh = h / rows;
      const bw = w / cols;
      for (let r = 0; r < rows; r++) {
        const off = r % 2 ? bw / 2 : 0;
        for (let c = -1; c < cols; c++) {
          ctx.fillStyle = hex(base, 1 - variance / 2 + rand() * variance);
          const x = c * bw + off;
          ctx.fillRect(x + 3, r * bh + 3, bw - 6, bh - 6);
        }
      }
      noise(ctx, w, h, rand, 5000, 0.07, 2);
    },
  grass:
    (base: number): Paint =>
    (ctx, w, h, rand) => {
      ctx.fillStyle = hex(base);
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 12000; i++) {
        ctx.strokeStyle = hex(base, 0.7 + rand() * 0.6);
        const x = rand() * w;
        const y = rand() * h;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rand() - 0.5) * 4, y - 3 - rand() * 6);
        ctx.stroke();
      }
    },
  plaster:
    (base: number): Paint =>
    (ctx, w, h, rand) => {
      ctx.fillStyle = hex(base);
      ctx.fillRect(0, 0, w, h);
      noise(ctx, w, h, rand, 5000, 0.025, 3);
    },
  panels:
    (base: number, n = 2, rivets = true): Paint =>
    (ctx, w, h, rand) => {
      const cw = w / n;
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const x0 = x * cw;
          const y0 = y * cw;
          ctx.fillStyle = hex(base, 0.94 + rand() * 0.12);
          ctx.fillRect(x0, y0, cw, cw);
          ctx.fillStyle = 'rgba(255,255,255,0.18)';
          ctx.fillRect(x0, y0, cw, 3);
          ctx.fillRect(x0, y0, 3, cw);
          ctx.fillStyle = 'rgba(0,0,0,0.45)';
          ctx.fillRect(x0, y0 + cw - 4, cw, 4);
          ctx.fillRect(x0 + cw - 4, y0, 4, cw);
          if (rivets) {
            ctx.fillStyle = 'rgba(0,0,0,0.35)';
            for (const [rx, ry] of [[14, 14], [cw - 18, 14], [14, cw - 18], [cw - 18, cw - 18]]) {
              ctx.beginPath();
              ctx.arc(x0 + rx, y0 + ry, 4, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          if (rand() < 0.35) {
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            for (let s = 0; s < 6; s++) ctx.fillRect(x0 + cw * 0.3, y0 + cw * 0.35 + s * 10, cw * 0.4, 4);
          }
        }
    },
  rubber:
    (base: number, flecks: number[]): Paint =>
    (ctx, w, h, rand) => {
      ctx.fillStyle = hex(base);
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 5000; i++) {
        ctx.fillStyle = hex(flecks[Math.floor(rand() * flecks.length)]);
        ctx.fillRect(rand() * w, rand() * h, 3, 3);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(0, 0, w, 2);
      ctx.fillRect(0, 0, 2, h);
    },
  stripes:
    (a: number, b: number, n = 8): Paint =>
    (ctx, w, h, rand) => {
      const sw = w / n;
      for (let i = 0; i < n; i++) {
        ctx.fillStyle = hex(i % 2 ? b : a);
        ctx.fillRect(i * sw, 0, sw, h);
      }
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      for (let i = 0; i < n; i++) ctx.fillRect(i * sw + sw / 2, 0, 2, h);
      noise(ctx, w, h, rand, 3000, 0.03, 2);
    },
  hazard:
    (): Paint =>
    (ctx, w, h) => {
      ctx.fillStyle = '#f2c230';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#1d1d1f';
      for (let x = -h; x < w + h; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, h);
        ctx.lineTo(x + 32, h);
        ctx.lineTo(x + 32 + h, 0);
        ctx.lineTo(x + h, 0);
        ctx.fill();
      }
    },
  corrugated:
    (base: number): Paint =>
    (ctx, w, h) => {
      for (let y = 0; y < h; y += 32) {
        const g = ctx.createLinearGradient(0, y, 0, y + 32);
        g.addColorStop(0, hex(base, 1.15));
        g.addColorStop(0.5, hex(base, 0.85));
        g.addColorStop(1, hex(base, 1.15));
        ctx.fillStyle = g;
        ctx.fillRect(0, y, w, 32);
      }
    },
};

// ------------------------------------------------------------------ style table

interface TexDef {
  paint: Paint;
  /** Metres covered by one texture tile. */
  tile: number;
  roughness?: number;
  metalness?: number;
}

type Accent = [color: number, intensity: number, fx: number, y: number, fz: number];

interface StyleSpec {
  info: string;
  size: [number, number];
  height: number;
  ceiling: boolean;
  outdoor?: boolean;
  floor: TexDef;
  wall: TexDef;
  ceilingColor: number;
  wainscot?: { tex: TexDef; height: number; rail?: number };
  trim: number;
  /** Dome sky, equator, ground. */
  sky: [number, number, number];
  ibl: number;
  hemi: [sky: number, ground: number, intensity: number];
  key: [color: number, intensity: number];
  accents: Accent[];
  windows?: { sides: WallSide[]; count: number; view: 'day' | 'city' | 'night'; width?: number };
  lights: 'panels' | 'strips' | 'tubes' | 'pendants' | 'none';
  lightTint?: number;
  /** Outdoor rim: wooden fence (park) or a low ring of rocks (seabed). */
  rim?: 'fence' | 'rocks';
  /** Scene fog [colour, near, far] (seabed: the water haze that hides the edge of the world). */
  fog?: [color: number, near: number, far: number];
  decorate?: (k: Kit) => void;
}

const STYLES: Record<RoomStyle, StyleSpec> = {
  shop: {
    info: 'Bright retail store: pale stone tiles, white walls, coral accent band, wall shelving, light strips.',
    size: [10, 12],
    height: 3.4,
    ceiling: true,
    floor: { paint: P.tiles(0xd9d0c3, null, 0xb3aa9c, 2, 2500), tile: 1.2, roughness: 0.35 },
    wall: { paint: P.plaster(0xf7f5f1), tile: 2 },
    ceilingColor: 0xfbfaf8,
    trim: 0x3a3d44,
    sky: [0xcfe3f5, 0xf2efe9, 0xe7e1d8],
    ibl: 0.35,
    hemi: [0xffffff, 0xb9b0a3, 0.95],
    key: [0xfff6e8, 1.2],
    accents: [
      [0xffe2c4, 6, -0.3, 2.9, -0.3],
      [0xffe2c4, 6, 0.3, 2.9, 0.3],
    ],
    lights: 'strips',
    decorate: (k) => {
      k.band(2.35, 2.6, k.mat(0xe86a5c, 0.6));
      for (const side of ['left', 'right'] as WallSide[]) {
        const L = k.len(side);
        for (let s = 1.5; s < L - 1.2; s += 2.4) k.shelfUnit(side, s, 2.0, [0x6aa3c8, 0xe8b04a, 0x8fc28a, 0xd97a8e]);
      }
      k.counter('back', k.len('back') * 0.78, 2.2, 0.7, 1.0, 0x2e3138, 0xd8d3ca);
    },
  },
  office: {
    info: 'Modern office: blue-grey carpet tiles, city windows, ceiling light panels, whiteboard and plants.',
    size: [10, 10],
    height: 3,
    ceiling: true,
    floor: { paint: P.carpet(0x5d6875), tile: 1, roughness: 0.95 },
    wall: { paint: P.plaster(0xe9eaec), tile: 2 },
    ceilingColor: 0xf3f3f3,
    trim: 0x4a4f57,
    sky: [0x9cc4e8, 0xd6e4f0, 0x8a8f96],
    ibl: 0.3,
    hemi: [0xf4f8ff, 0x9a9488, 1.3],
    key: [0xffffff, 1.4],
    accents: [[0xdfeaff, 4, 0, 2.6, 0]],
    windows: { sides: ['left'], count: 3, view: 'city', width: 2.2 },
    lights: 'panels',
    decorate: (k) => {
      k.wallQuadAt('back', k.len('back') / 2, 1.45, k.len('back'), 2.9, k.mat(0x2f7f86, 0.9), 0.012);
      k.board('right', k.len('right') / 2, 1.5, 2.4, 1.2, 0xfafafa, 0x9aa0a8, '');
      for (const [fx, fz] of [[-0.42, -0.42], [0.42, -0.42], [0.42, 0.38]]) k.plant(fx * k.w, fz * k.d);
      for (const fx of [-0.2, 0.2]) for (const fz of [-0.25, 0.05]) k.desk(fx * k.w, fz * k.d);
    },
  },
  club: {
    info: 'Night club: dark glossy floor, glowing dance floor, neon strips, DJ booth and coloured lights. Good for music.',
    size: [12, 12],
    height: 4.5,
    ceiling: true,
    floor: { paint: P.tiles(0x17161c, null, 0x0b0b0e, 2), tile: 1, roughness: 0.22, metalness: 0.2 },
    wall: { paint: P.panels(0x23202c, 3, false), tile: 1.5, roughness: 0.9 },
    ceilingColor: 0x0d0c11,
    trim: 0x0a0a0d,
    sky: [0x0a0814, 0x140d22, 0x050507],
    ibl: 0.08,
    hemi: [0x6a5a9a, 0x1a1222, 0.9],
    key: [0xb59cff, 0.5],
    accents: [
      [0xff2bd6, 30, -0.33, 3.2, -0.3],
      [0x21e6ff, 30, 0.33, 3.2, -0.3],
      [0x8c3bff, 25, 0, 3.4, 0.25],
      [0xff6a2b, 14, 0, 2.2, -0.45],
    ],
    lights: 'none',
    decorate: (k) => {
      k.neonRing(k.h - 0.25, 0xff2bd6);
      k.neonRing(0.12, 0x21e6ff);
      k.danceFloor(0, -k.d * 0.1, Math.min(6, k.w * 0.5), Math.min(5, k.d * 0.4));
      const bw = Math.min(3, k.w * 0.3);
      k.solidBox([bw, 1.1, 1], [0, 0.55, -k.d / 2 + 0.7], k.mat(0x1b1a22, 0.5, 0.4));
      k.box([bw, 0.08, 1.02], [0, 1.0, -k.d / 2 + 0.7], k.glow(0xff2bd6, 2));
      k.box([bw * 0.9, 0.06, 0.02], [0, 0.6, -k.d / 2 + 1.21], k.glow(0x21e6ff, 2));
      for (const sx of [-1, 1]) {
        const x = sx * (bw / 2 + 0.9);
        k.solidBox([1, 2.2, 0.9], [x, 1.1, -k.d / 2 + 0.6], k.mat(0x111114, 0.7));
        for (const y of [0.6, 1.55]) {
          const cone = new Mesh(new CircleGeometry(0.32, 32), k.mat(0x2a2a30, 0.4, 0.3));
          cone.position.set(x, y, -k.d / 2 + 1.06);
          k.add(cone);
        }
      }
    },
  },
  gym: {
    info: 'Fitness gym: speckled rubber floor, mirror wall, two-tone walls, fluorescent tubes, weight racks.',
    size: [12, 14],
    height: 4.5,
    ceiling: true,
    floor: { paint: P.rubber(0x2b2d31, [0x4a4e55, 0x1a1b1e, 0x3c6f9e]), tile: 1, roughness: 0.9 },
    wall: { paint: P.plaster(0xeef0f2), tile: 2 },
    wainscot: { tex: { paint: P.plaster(0x2f5d8a), tile: 2 }, height: 1.4, rail: 0xf2c230 },
    ceilingColor: 0xd9dcdf,
    trim: 0x1d1f23,
    sky: [0xc8d8e8, 0xe6ecf2, 0x8c9096],
    ibl: 0.3,
    hemi: [0xf2f6ff, 0x777b80, 1.4],
    key: [0xffffff, 1.5],
    accents: [[0xffffff, 6, 0, 3.6, 0]],
    lights: 'tubes',
    decorate: (k) => {
      const L = k.len('right');
      const mw = Math.min(L - 2, 8);
      k.wallQuadAt('right', L / 2, 1.5, mw, 2.2, new MeshBasicMaterial({ map: k.imageTex('mirror', 512, 256, paintMirror) }), 0.07);
      k.windowFrame('right', L / 2, 1.5, mw, 2.2, 0xb8bec6, 0.05);
      k.sign('back', k.len('back') / 2, 2.9, 'FITNESS', 0.5, '#2f5d8a');
      for (const s of [k.len('left') * 0.3, k.len('left') * 0.62]) k.weightRack('left', s);
      for (const fz of [-0.15, 0.2]) k.floorDecal(0, fz * k.d, 2.2, 1.4, k.mat(0x1f4f78, 0.8), 0.014);
    },
  },
  gallery: {
    info: 'Art gallery: white walls, pale polished concrete, framed artworks under spot lights, a bench.',
    size: [12, 14],
    height: 4.2,
    ceiling: true,
    floor: { paint: P.concrete(0xc9c6c0), tile: 2.5, roughness: 0.3 },
    wall: { paint: P.plaster(0xfbfbfa), tile: 2 },
    ceilingColor: 0xf6f6f5,
    trim: 0xe2e0dc,
    sky: [0xe9eef3, 0xf5f4f2, 0xd8d5d0],
    ibl: 0.3,
    hemi: [0xffffff, 0xcfcac2, 1.1],
    key: [0xfffaf0, 0.9],
    accents: [],
    lights: 'strips',
    decorate: (k) => {
      let spots = 0;
      const hang = (side: WallSide, s: number, w: number, h: number, seed: number) => {
        k.art(side, s, 1.65, w, h, seed);
        if (spots++ < 4) k.spotOn(side, s, 1.65, 0xfff3dc, 40);
      };
      hang('back', k.len('back') / 2, 2.4, 1.6, 3);
      for (const side of ['left', 'right'] as WallSide[]) {
        const L = k.len(side);
        hang(side, L * 0.32, 1.3, 1.6, side === 'left' ? 7 : 11);
        hang(side, L * 0.68, 1.6, 1.1, side === 'left' ? 19 : 23);
      }
      k.solidBox([2.2, 0.45, 0.6], [0, 0.225, 0], k.mat(0x2c2c2e, 0.6));
      k.box([2.3, 0.05, 0.65], [0, 0.47, 0], k.mat(0xa0784f, 0.5));
    },
  },
  kitchen: {
    info: 'Home kitchen: checkerboard floor, subway-tile walls, counter with cabinets, fridge, pendant lights.',
    size: [7, 7],
    height: 2.9,
    ceiling: true,
    floor: { paint: P.tiles(0xf1eee8, 0x2a2b2f, 0x9a958c, 4), tile: 1.2, roughness: 0.4 },
    wall: { paint: P.plaster(0xf4efe4), tile: 2 },
    wainscot: { tex: { paint: P.brick(0xf8f8f6, 0xc9cbcc, 8, 4, 0.04), tile: 0.6, roughness: 0.25 }, height: 1.3, rail: 0x7aa59a },
    ceilingColor: 0xfbf9f5,
    trim: 0x7aa59a,
    sky: [0xbfe0f7, 0xf1ece2, 0xd6cfc2],
    ibl: 0.35,
    hemi: [0xfffaf0, 0xc9bfae, 1.3],
    key: [0xfff3df, 1.5],
    accents: [[0xffd9a8, 5, 0, 2.2, -0.15]],
    windows: { sides: ['left'], count: 1, view: 'day', width: 1.6 },
    lights: 'pendants',
    decorate: (k) => {
      const L = k.len('back');
      k.counter('back', L / 2 + 0.4, L - 2.2, 0.65, 0.92, 0x7aa59a, 0xe9e5dc);
      for (let s = 1.6; s < L - 0.6; s += 0.8) {
        const p = k.wallPos('back', s, 1.95, 0.18);
        k.box([0.76, 0.7, 0.34], [p.x, p.y, p.z], k.mat(0x7aa59a, 0.6));
      }
      const f = k.wallPos('back', 0.5, 1.0, 0.38);
      k.solidBox([0.85, 2.0, 0.75], [f.x, f.y, f.z], k.mat(0xdfe2e4, 0.3, 0.5));
      k.box([0.03, 0.7, 0.03], [f.x + 0.32, 1.3, f.z + 0.39], k.mat(0x777b80, 0.3, 0.9));
    },
  },
  garage: {
    info: 'Garage / wash bay: concrete floor with bay lines and drain, block walls with hazard band, roller door, tyres.',
    size: [9, 12],
    height: 4.5,
    ceiling: true,
    floor: { paint: P.concrete(0x8e8d8a), tile: 3, roughness: 0.6 },
    wall: { paint: P.brick(0xb9b8b3, 0x8f8e8a, 6, 3, 0.08), tile: 1.6, roughness: 0.95 },
    wainscot: { tex: { paint: P.hazard(), tile: 0.8 }, height: 0.45 },
    ceilingColor: 0x9b9c9e,
    trim: 0x2c2c2e,
    sky: [0xb9cbe0, 0xd8dde2, 0x77736d],
    ibl: 0.3,
    hemi: [0xeef3f8, 0x6e6a64, 1.4],
    key: [0xf4f8ff, 1.6],
    accents: [[0xdfe9ff, 6, 0, 3.8, 0]],
    lights: 'tubes',
    decorate: (k) => {
      const L = k.len('back');
      const dw = Math.min(L - 2, 4);
      k.wallQuadAt('back', L / 2, 1.85, dw, 3.7, k.texMat('roller', { paint: P.corrugated(0xc4c7cb), tile: 1 }, 0.5, 0.6), 0.016);
      k.wallQuadAt('back', L / 2, 3.82, dw + 0.3, 0.25, k.mat(0x3a3c40, 0.5, 0.5), 0.03);
      k.bayLines(dw);
      k.board('left', k.len('left') * 0.5, 1.5, 2.6, 1.2, 0xc29a62, 0x5a4428, '');
      for (const [i, s] of [[0, 0.22], [1, 0.3]] as [number, number][]) {
        const p = k.wallPos('right', k.len('right') * s, 0, 0.5);
        for (let t = 0; t < 3 - i; t++) {
          const tyre = new Mesh(new TorusGeometry(0.3, 0.12, 12, 24), k.mat(0x18181a, 0.85));
          tyre.rotation.x = Math.PI / 2;
          tyre.position.set(p.x, 0.12 + t * 0.24, p.z);
          tyre.castShadow = true;
          k.add(tyre);
        }
      }
    },
  },
  cafe: {
    info: 'Cosy cafe: dark wood floor, brick walls over wood panelling, counter with menu board, warm pendant lights.',
    size: [9, 10],
    height: 3.2,
    ceiling: true,
    floor: { paint: P.planks(0x6b4a32, 6), tile: 1.4, roughness: 0.55 },
    wall: { paint: P.brick(0xa45a3f, 0xd8cbbb, 10, 4), tile: 1.2, roughness: 0.95 },
    wainscot: { tex: { paint: P.planks(0x4a3222, 1, 0.08), tile: 1 }, height: 1.0, rail: 0x2f1f15 },
    ceilingColor: 0x3a2d26,
    trim: 0x2f1f15,
    sky: [0xf2c79a, 0xf7e4cf, 0x6b5545],
    ibl: 0.22,
    hemi: [0xffe6c7, 0x5a4434, 1.0],
    key: [0xffd8a8, 1.1],
    accents: [
      [0xffb46b, 8, -0.25, 2.3, 0.1],
      [0xffb46b, 8, 0.25, 2.3, 0.1],
    ],
    windows: { sides: ['left'], count: 2, view: 'day', width: 1.6 },
    lights: 'pendants',
    decorate: (k) => {
      const L = k.len('back');
      k.counter('back', L / 2, L * 0.55, 0.7, 1.05, 0x4a3222, 0x2c2c2e);
      const m = k.wallPos('back', L / 2 - 0.3, 1.28, 0.4);
      k.box([0.5, 0.45, 0.4], [m.x, m.y, m.z], k.mat(0xb8bcc2, 0.25, 0.9));
      k.board('back', L / 2, 2.3, 2.2, 0.9, 0x23302a, 0x3a2a1c, 'MENU');
      for (const [fx, fz] of [[-0.25, 0.05], [0.25, 0.05]]) k.cafeTable(fx * k.w, fz * k.d);
    },
  },
  classroom: {
    info: 'School classroom: speckled lino tiles, two-tone walls, chalkboard, windows, a clock, ceiling panels.',
    size: [9, 10],
    height: 3.2,
    ceiling: true,
    floor: { paint: P.tiles(0xd8d1bf, 0xc7bfa9, 0xb5ad98, 2, 6000), tile: 0.6, roughness: 0.5 },
    wall: { paint: P.plaster(0xf4ecd2), tile: 2 },
    wainscot: { tex: { paint: P.plaster(0x9cbfa7), tile: 2 }, height: 1.1, rail: 0x6e5a3e },
    ceilingColor: 0xf7f6f1,
    trim: 0x6e5a3e,
    sky: [0xa9d3f5, 0xe7eef2, 0xb7b09c],
    ibl: 0.32,
    hemi: [0xfffbf0, 0xb9b09a, 1.3],
    key: [0xfff7e6, 1.5],
    accents: [[0xfff3dd, 4, 0, 2.8, 0]],
    windows: { sides: ['left'], count: 3, view: 'day', width: 1.6 },
    lights: 'panels',
    decorate: (k) => {
      k.board('back', k.len('back') / 2, 1.6, Math.min(4, k.w - 2), 1.3, 0x2d4a3a, 0x7a5c3a, 'Welcome!');
      k.clock('right', k.len('right') / 2, 2.45);
      const d = k.wallPos('back', k.len('back') * 0.78, 0.38, 1.2);
      k.solidBox([1.4, 0.76, 0.7], [d.x, d.y, d.z], k.mat(0x8a6a48, 0.6));
    },
  },
  arena: {
    info: 'Indoor sports hall: maple court with lines, padded walls, high trussed ceiling, scoreboard and a hoop.',
    size: [20, 28],
    height: 9,
    ceiling: true,
    floor: { paint: P.planks(0xc99a62, 8, 0.1), tile: 1.6, roughness: 0.35 },
    wall: { paint: P.brick(0xd5d8dc, 0xb9bdc2, 6, 3, 0.04), tile: 1.8, roughness: 0.9 },
    wainscot: { tex: { paint: P.panels(0x2b5aa8, 1, false), tile: 1.2 }, height: 2.4, rail: 0xf2c230 },
    ceilingColor: 0x6b7078,
    trim: 0x1d2a44,
    sky: [0xc9d8ea, 0xe6ebf0, 0x8d8f92],
    ibl: 0.3,
    hemi: [0xf6f9ff, 0x9a8a72, 1.5],
    key: [0xffffff, 1.6],
    accents: [
      [0xffffff, 25, -0.25, 7, -0.25],
      [0xffffff, 25, 0.25, 7, 0.25],
    ],
    lights: 'panels',
    decorate: (k) => {
      k.courtLines();
      for (let z = -k.d / 2 + 3; z < k.d / 2; z += 5) k.box([k.w, 0.35, 0.35], [0, k.h - 0.6, z], k.mat(0x3d4148, 0.5, 0.6));
      const sb = k.wallPos('back', k.len('back') / 2, 6.2, 0.15);
      k.box([4.5, 1.8, 0.3], [sb.x, sb.y, sb.z], k.mat(0x111216, 0.5));
      k.wallQuadAt('back', k.len('back') / 2, 6.2, 4.1, 1.4, new MeshBasicMaterial({ map: k.imageTex('score', 512, 176, paintScoreboard) }), 0.32);
      k.hoop();
    },
  },
  park: {
    info: 'Outdoor park: grass, open sky, low wooden fence that holds the player in, trees and benches outside it.',
    size: [24, 24],
    height: 1.1,
    ceiling: false,
    outdoor: true,
    floor: { paint: P.grass(0x5f9a3e), tile: 2, roughness: 1 },
    wall: { paint: P.planks(0x9a7448, 1, 0.1), tile: 1 },
    ceilingColor: 0xffffff,
    trim: 0x6e5230,
    sky: [0x3f8fe0, 0xcfe6f7, 0x6f8f4f],
    ibl: 0.5,
    hemi: [0xbfe0ff, 0x4f6b35, 1.6],
    key: [0xfff1d6, 2.6],
    accents: [],
    lights: 'none',
    decorate: (k) => k.parkScenery(),
  },
  // v95: underwater requests got the park style (Muse round 2 coral reef s1: "a sand plaza with a fence, low-poly
  // trees and grass behind ... reads as a park, not a reef"; s2 hid the park's trees and fence by hand and laid its own
  // sand and water dome). A sea floor of its own: rippled sand, a rock rim, water haze on every side, light shafts.
  seabed: {
    info: 'Underwater sea floor: rippled sand, blue-green water haze on every side, light shafts from the surface, rocks, coral and kelp outside a low rock rim that holds the player in.',
    size: [16, 16],
    height: 0.7,
    ceiling: false,
    outdoor: true,
    rim: 'rocks',
    floor: { paint: P.concrete(0xc4a874, false), tile: 3, roughness: 1 },
    wall: { paint: P.concrete(0x6e7b80, false), tile: 2 },
    ceilingColor: 0xffffff,
    trim: 0x5b6a70,
    sky: [0x0a4a6e, 0x1f88aa, 0x0b3446],
    ibl: 0.45,
    hemi: [0xa8e4ff, 0x4a5a48, 1.2],
    key: [0xfff4dc, 1.6],
    accents: [],
    lights: 'none',
    fog: [0x135f7e, 5, 34],
    decorate: (k) => k.seabedScenery(),
  },
  space: {
    info: 'Sci-fi station: dark metal deck plates, panelled walls, cyan light strips, a big starfield window.',
    size: [10, 12],
    height: 3.6,
    ceiling: true,
    floor: { paint: P.panels(0x3a4250, 2), tile: 1.2, roughness: 0.45, metalness: 0.5 },
    wall: { paint: P.panels(0x9aa3b0, 2), tile: 1.4, roughness: 0.5, metalness: 0.3 },
    ceilingColor: 0x4b5260,
    trim: 0x1b1f27,
    sky: [0x03040a, 0x0a1022, 0x020205],
    ibl: 0.2,
    hemi: [0xbfe6ff, 0x1e2430, 0.9],
    key: [0xe6f4ff, 0.9],
    accents: [
      [0x37e3ff, 10, -0.35, 2.5, 0],
      [0x37e3ff, 10, 0.35, 2.5, 0],
      [0x7a5cff, 8, 0, 2.5, -0.35],
    ],
    lights: 'strips',
    lightTint: 0xd8f6ff,
    decorate: (k) => {
      k.neonRing(0.08, 0x37e3ff);
      k.neonRing(k.h - 0.1, 0x37e3ff);
      const L = k.len('back');
      const ww = Math.min(L - 2, 6);
      k.wallQuadAt('back', L / 2, 1.8, ww, 1.8, new MeshBasicMaterial({ map: k.imageTex('stars', 1024, 320, paintStars) }), 0.016);
      k.windowFrame('back', L / 2, 1.8, ww, 1.8, 0x2a303b, 0.12);
      const c = k.wallPos('back', L / 2, 0.45, 0.5);
      k.solidBox([ww * 0.7, 0.9, 0.6], [c.x, c.y, c.z], k.mat(0x2a303b, 0.4, 0.6));
      k.box([ww * 0.66, 0.02, 0.4], [c.x, 0.91, c.z], k.glow(0x37e3ff, 1.2));
    },
  },
  living: {
    info: 'Cosy living room: warm oak floor, striped wallpaper over white panelling, rug, fireplace, sofa, lamps.',
    size: [7, 8],
    height: 2.8,
    ceiling: true,
    floor: { paint: P.planks(0xa2724a, 5), tile: 1.5, roughness: 0.55 },
    wall: { paint: P.stripes(0x9fb59a, 0xaec3a8, 8), tile: 1.2 },
    wainscot: { tex: { paint: P.panels(0xf3efe6, 1, false), tile: 0.9 }, height: 0.9, rail: 0xf3efe6 },
    ceilingColor: 0xf8f4ec,
    trim: 0xf3efe6,
    sky: [0xf5c992, 0xf8e8d0, 0x8a7560],
    ibl: 0.25,
    hemi: [0xfff0dc, 0x6e5848, 1.1],
    key: [0xffe0b8, 1.3],
    accents: [[0xffc48a, 6, 0.3, 1.6, 0.2]],
    windows: { sides: ['right'], count: 1, view: 'day', width: 1.5 },
    lights: 'pendants',
    decorate: (k) => {
      k.rug(0, -0.05 * k.d, Math.min(3, k.w * 0.45), Math.min(2.2, k.d * 0.3));
      k.fireplace();
      k.sofa('left', k.len('left') * 0.45);
      k.plant(k.w / 2 - 0.5, -k.d / 2 + 0.5);
      k.art('left', k.len('left') * 0.45, 1.75, 1.1, 0.7, 5);
    },
  },
};

/** One-line description of a style, for docs and prompts. */
export function roomInfo(style: RoomStyle): string {
  return STYLES[style]?.info ?? 'Unknown style';
}

// ------------------------------------------------------------------ image painters (non-tiling)

const paintWindowView =
  (view: 'day' | 'city' | 'night'): Paint =>
  (ctx, w, h, rand) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    if (view === 'night') {
      g.addColorStop(0, '#0b1230');
      g.addColorStop(1, '#2a2350');
    } else {
      g.addColorStop(0, '#6fb0ea');
      g.addColorStop(0.7, '#cfe6f7');
      g.addColorStop(1, '#eef4f6');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    if (view === 'day') {
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      for (let i = 0; i < 6; i++) {
        const x = rand() * w;
        const y = rand() * h * 0.45;
        for (let j = 0; j < 4; j++) {
          ctx.beginPath();
          ctx.arc(x + j * 18, y + Math.sin(j) * 6, 16 + rand() * 10, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.fillStyle = '#7fae5a';
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 16) ctx.lineTo(x, h * 0.8 - Math.sin(x * 0.02) * 14 - rand() * 4);
      ctx.lineTo(w, h);
      ctx.fill();
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = hex(0x4f8a3a, 0.8 + rand() * 0.4);
        ctx.beginPath();
        ctx.arc(rand() * w, h * 0.8, 20 + rand() * 24, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      for (let x = 0; x < w; ) {
        const bw = 30 + rand() * 60;
        const bh = h * (0.25 + rand() * 0.55);
        ctx.fillStyle = view === 'night' ? '#151a2c' : hex(0x8a98a8, 0.8 + rand() * 0.3);
        ctx.fillRect(x, h - bh, bw, bh);
        ctx.fillStyle = view === 'night' ? 'rgba(255,220,140,0.8)' : 'rgba(255,255,255,0.35)';
        for (let wy = h - bh + 8; wy < h - 6; wy += 12)
          for (let wx = x + 5; wx < x + bw - 6; wx += 10) if (rand() < 0.6) ctx.fillRect(wx, wy, 5, 6);
        x += bw + 4;
      }
    }
  };

const paintMirror: Paint = (ctx, w, h) => {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#c9d4de');
  g.addColorStop(0.5, '#e8eef3');
  g.addColorStop(1, '#b7c3ce');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  for (const [x, sw] of [[0.18, 0.06], [0.27, 0.02], [0.62, 0.08], [0.74, 0.03]]) {
    ctx.beginPath();
    ctx.moveTo(w * x, 0);
    ctx.lineTo(w * (x + sw), 0);
    ctx.lineTo(w * (x + sw - 0.12), h);
    ctx.lineTo(w * (x - 0.12), h);
    ctx.fill();
  }
};

const paintStars: Paint = (ctx, w, h, rand) => {
  ctx.fillStyle = '#02030a';
  ctx.fillRect(0, 0, w, h);
  const neb = ctx.createRadialGradient(w * 0.3, h * 0.4, 0, w * 0.3, h * 0.4, w * 0.35);
  neb.addColorStop(0, 'rgba(120,60,200,0.35)');
  neb.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = neb;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.3 + rand() * 0.7})`;
    const s = rand() < 0.05 ? 2.5 : 1.2;
    ctx.fillRect(rand() * w, rand() * h, s, s);
  }
  const px = w * 0.78;
  const py = h * 0.62;
  const pr = h * 0.42;
  const pg = ctx.createRadialGradient(px - pr * 0.4, py - pr * 0.4, pr * 0.1, px, py, pr);
  pg.addColorStop(0, '#ffd59a');
  pg.addColorStop(0.6, '#d0703f');
  pg.addColorStop(1, '#3a1a14');
  ctx.fillStyle = pg;
  ctx.beginPath();
  ctx.arc(px, py, pr, 0, Math.PI * 2);
  ctx.fill();
};

const paintScoreboard: Paint = (ctx, w, h) => {
  ctx.fillStyle = '#08090c';
  ctx.fillRect(0, 0, w, h);
  ctx.font = `700 ${h * 0.55}px monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ff3b30';
  ctx.fillText('00', w * 0.18, h * 0.55);
  ctx.fillText('00', w * 0.82, h * 0.55);
  ctx.fillStyle = '#ffcc00';
  ctx.fillText('12:00', w * 0.5, h * 0.55);
  ctx.font = `600 ${h * 0.16}px sans-serif`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText('HOME', w * 0.18, h * 0.14);
  ctx.fillText('GUEST', w * 0.82, h * 0.14);
};

const paintArt =
  (seed: number): Paint =>
  (ctx, w, h) => {
    const rand = rng(seed * 977 + 13);
    const palettes = [
      ['#f2e8d5', '#e06c4f', '#2f5d8a', '#f2c230', '#1f1f24'],
      ['#e9efe9', '#7aa59a', '#d97a8e', '#284b63', '#f4a261'],
      ['#1d1e2c', '#f2545b', '#f3f7f0', '#5c80bc', '#e8c547'],
    ];
    const pal = palettes[seed % palettes.length];
    ctx.fillStyle = pal[0];
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 9; i++) {
      ctx.fillStyle = pal[1 + Math.floor(rand() * (pal.length - 1))];
      ctx.globalAlpha = 0.75 + rand() * 0.25;
      const kind = rand();
      if (kind < 0.4) {
        ctx.beginPath();
        ctx.arc(rand() * w, rand() * h, 20 + rand() * w * 0.25, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind < 0.8) {
        ctx.fillRect(rand() * w * 0.8, rand() * h * 0.8, 30 + rand() * w * 0.4, 20 + rand() * h * 0.3);
      } else {
        ctx.lineWidth = 6 + rand() * 12;
        ctx.strokeStyle = ctx.fillStyle;
        ctx.beginPath();
        ctx.moveTo(rand() * w, rand() * h);
        ctx.quadraticCurveTo(rand() * w, rand() * h, rand() * w, rand() * h);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  };

// ------------------------------------------------------------------ the kit used by builders

const SIDES: WallSide[] = ['back', 'front', 'left', 'right'];
const ROT: Record<WallSide, number> = { back: 0, front: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 };

interface Rect {
  s0: number;
  s1: number;
  y0: number;
  y1: number;
}

const DOOR_W = 1.6;
const DOOR_H = 2.3;
const WALL_T = 0.3;

class Kit {
  readonly group = new Group();
  readonly solid = new Group();
  readonly walls: Mesh[] = [];
  readonly textures: Texture[] = [];
  readonly materials = new Map<string, Material>();
  readonly lights: Light[] = [];
  readonly rand: Rand;
  floor!: Mesh;
  private texCache = new Map<string, Texture>();

  constructor(
    readonly spec: StyleSpec,
    readonly w: number,
    readonly d: number,
    readonly h: number,
    readonly doorway: 'none' | 'front' | 'back',
    seed: number,
  ) {
    this.rand = rng(seed);
    this.group.name = 'room-visuals';
    this.solid.name = 'room-collision';
  }

  // ---- materials and textures

  tex(key: string, def: TexDef): Texture {
    let t = this.texCache.get(key);
    if (!t) {
      t = this.makeCanvas(512, 512, def.paint, 7 + key.length * 31);
      t.wrapS = t.wrapT = RepeatWrapping;
      this.texCache.set(key, t);
    }
    return t;
  }

  imageTex(key: string, w: number, h: number, paint: Paint): Texture {
    let t = this.texCache.get(key);
    if (!t) {
      t = this.makeCanvas(w, h, paint, 101 + key.length * 17);
      this.texCache.set(key, t);
    }
    return t;
  }

  private makeCanvas(w: number, h: number, paint: Paint, seed: number): CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    paint(canvas.getContext('2d')!, w, h, rng(seed));
    const t = new CanvasTexture(canvas);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    this.textures.push(t);
    return t;
  }

  texMat(key: string, def: TexDef, roughness?: number, metalness?: number): MeshStandardMaterial {
    const m = new MeshStandardMaterial({
      map: this.tex(key, def),
      roughness: roughness ?? def.roughness ?? 0.85,
      metalness: metalness ?? def.metalness ?? 0,
    });
    this.materials.set(`tex:${key}:${this.materials.size}`, m);
    return m;
  }

  mat(color: number, roughness = 0.75, metalness = 0): MeshStandardMaterial {
    const key = `std:${color}:${roughness}:${metalness}`;
    let m = this.materials.get(key) as MeshStandardMaterial | undefined;
    if (!m) {
      m = new MeshStandardMaterial({ color, roughness, metalness });
      this.materials.set(key, m);
    }
    return m;
  }

  /** Unlit glowing material (light panels, neon). */
  glow(color: number, k = 1): MeshBasicMaterial {
    const key = `glow:${color}:${k}`;
    let m = this.materials.get(key) as MeshBasicMaterial | undefined;
    if (!m) {
      const c = new Color(color).multiplyScalar(k);
      m = new MeshBasicMaterial({ color: c });
      this.materials.set(key, m);
    }
    return m;
  }

  // ---- geometry

  add<T extends Object3D>(o: T): T {
    this.group.add(o);
    return o;
  }

  box(size: [number, number, number], at: [number, number, number], m: Material, rotY = 0, shadow = true): Mesh {
    const mesh = new Mesh(new BoxGeometry(...size), m);
    mesh.position.set(...at);
    mesh.rotation.y = rotY;
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    return this.add(mesh);
  }

  /** Visible box that also blocks the player. */
  solidBox(size: [number, number, number], at: [number, number, number], m: Material, rotY = 0): Mesh {
    this.collider(size, at, rotY);
    return this.box(size, at, m, rotY);
  }

  /** Invisible collision box. */
  collider(size: [number, number, number], at: [number, number, number], rotY = 0): void {
    const mesh = new Mesh(new BoxGeometry(...size));
    mesh.position.set(...at);
    mesh.rotation.y = rotY;
    mesh.visible = false;
    mesh.raycast = () => {};
    this.solid.add(mesh);
  }

  /** Plane with UVs in metres / tile so a shared repeating texture lines up. */
  quad(width: number, height: number, u0: number, v0: number, tile: number, m: Material): Mesh {
    const g = new PlaneGeometry(width, height);
    const uv = g.getAttribute('uv');
    const pos = g.getAttribute('position');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (u0 + pos.getX(i) + width / 2) / tile, (v0 + pos.getY(i) + height / 2) / tile);
    const mesh = new Mesh(g, m);
    mesh.receiveShadow = true;
    return mesh;
  }

  len(side: WallSide): number {
    return side === 'back' || side === 'front' ? this.w : this.d;
  }

  /** Root-local point on a wall: s metres from the left end (seen from inside), height y, inset into the room. */
  wallPos(side: WallSide, s: number, y: number, inset = 0): Vector3 {
    const L = this.len(side);
    const rot = ROT[side];
    const dx = Math.cos(rot);
    const dz = -Math.sin(rot);
    const nx = Math.sin(rot);
    const nz = Math.cos(rot);
    const cx = side === 'left' ? -this.w / 2 : side === 'right' ? this.w / 2 : 0;
    const cz = side === 'back' ? -this.d / 2 : side === 'front' ? this.d / 2 : 0;
    const t = s - L / 2;
    return new Vector3(cx + dx * t + nx * inset, y, cz + dz * t + nz * inset);
  }

  wallQuadAt(side: WallSide, s: number, y: number, width: number, height: number, m: Material, inset = 0.005, tile = 0): Mesh {
    const mesh = tile
      ? this.quad(width, height, s - width / 2, y - height / 2, tile, m)
      : new Mesh(new PlaneGeometry(width, height), m);
    mesh.position.copy(this.wallPos(side, s, y, inset));
    mesh.rotation.y = ROT[side];
    mesh.receiveShadow = true;
    return this.add(mesh);
  }

  /** Wall rectangles not taken by the doorway. */
  wallRects(side: WallSide): Rect[] {
    const L = this.len(side);
    if (this.doorway !== side || this.spec.outdoor) return [{ s0: 0, s1: L, y0: 0, y1: this.h }];
    const a = L / 2 - DOOR_W / 2;
    const b = L / 2 + DOOR_W / 2;
    return [
      { s0: 0, s1: a, y0: 0, y1: this.h },
      { s0: b, s1: L, y0: 0, y1: this.h },
      { s0: a, s1: b, y0: DOOR_H, y1: this.h },
    ];
  }

  bandRects(side: WallSide, y0: number, y1: number): Rect[] {
    const out: Rect[] = [];
    for (const r of this.wallRects(side)) {
      const a = Math.max(r.y0, y0);
      const b = Math.min(r.y1, y1);
      if (b > a + 1e-3) out.push({ s0: r.s0, s1: r.s1, y0: a, y1: b });
    }
    return out;
  }

  /** A horizontal band around all walls (accent stripes, wainscot). */
  band(y0: number, y1: number, m: Material, inset = 0.012, tile = 0): Mesh[] {
    const out: Mesh[] = [];
    for (const side of SIDES)
      for (const r of this.bandRects(side, y0, y1))
        out.push(this.wallQuadAt(side, (r.s0 + r.s1) / 2, (r.y0 + r.y1) / 2, r.s1 - r.s0, r.y1 - r.y0, m, inset, tile));
    return out;
  }

  /** Thin trim boxes along every wall at height y (skirting, rails, neon). */
  trimRing(y: number, height: number, depth: number, m: Material, shadow = false): void {
    for (const side of SIDES)
      for (const r of this.bandRects(side, y - height / 2, y + height / 2)) {
        const p = this.wallPos(side, (r.s0 + r.s1) / 2, y, depth / 2);
        this.box([r.s1 - r.s0, height, depth], [p.x, p.y, p.z], m, ROT[side], shadow);
      }
  }

  neonRing(y: number, color: number): void {
    this.trimRing(y, 0.05, 0.05, this.glow(color, 1.6));
  }

  windowFrame(side: WallSide, s: number, y: number, w: number, h: number, color: number, t = 0.08): void {
    const m = this.mat(color, 0.5, 0.2);
    const rot = ROT[side];
    const put = (ds: number, dy: number, sw: number, sh: number) => {
      const p = this.wallPos(side, s + ds, y + dy, 0.04);
      this.box([sw, sh, 0.08], [p.x, p.y, p.z], m, rot, false);
    };
    put(0, h / 2 + t / 2, w + t * 2, t);
    put(0, -h / 2 - t / 2, w + t * 2, t);
    put(-w / 2 - t / 2, 0, t, h);
    put(w / 2 + t / 2, 0, t, h);
  }

  window(side: WallSide, s: number, y: number, w: number, h: number, view: 'day' | 'city' | 'night'): void {
    const m = new MeshBasicMaterial({ map: this.imageTex(`view-${view}`, 512, 384, paintWindowView(view)) });
    this.materials.set(`win:${side}:${s}`, m);
    this.wallQuadAt(side, s, y, w, h, m, 0.015);
    this.windowFrame(side, s, y, w, h, 0xf2f2f0);
    const mullion = this.wallPos(side, s, y, 0.045);
    this.box([0.05, h, 0.05], [mullion.x, mullion.y, mullion.z], this.mat(0xf2f2f0, 0.5), ROT[side], false);
    const sill = this.wallPos(side, s, y - h / 2 - 0.1, 0.1);
    this.box([w + 0.3, 0.05, 0.2], [sill.x, sill.y, sill.z], this.mat(0xf2f2f0, 0.5), ROT[side]);
  }

  sign(side: WallSide, s: number, y: number, text: string, height: number, color = '#2d3036', inset = 0.025): void {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    const px = 128;
    const font = `700 ${px}px 'Helvetica Neue', Arial, sans-serif`;
    ctx.font = font;
    canvas.width = Math.ceil(ctx.measureText(text).width) + 48;
    canvas.height = px + 48;
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);
    const t = new CanvasTexture(canvas);
    t.colorSpace = SRGBColorSpace;
    this.textures.push(t);
    const scale = height / px;
    const m = new MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, side: DoubleSide });
    this.materials.set(`sign:${text}:${side}:${s}`, m);
    const mesh = this.wallQuadAt(side, s, y, canvas.width * scale, canvas.height * scale, m, inset);
    mesh.raycast = () => {};
  }

  board(side: WallSide, s: number, y: number, w: number, h: number, face: number, frame: number, text: string): void {
    const p = this.wallPos(side, s, y, 0.03);
    this.box([w + 0.12, h + 0.12, 0.05], [p.x, p.y, p.z], this.mat(frame, 0.6), ROT[side], false);
    this.wallQuadAt(side, s, y, w, h, this.mat(face, face > 0xa00000 ? 0.3 : 0.95), 0.068);
    if (text) this.sign(side, s, y + h * 0.18, text, h * 0.28, face > 0xa00000 ? '#2d3036' : '#f1f1ea', 0.085);
    const tray = this.wallPos(side, s, y - h / 2 - 0.06, 0.08);
    this.box([w * 0.9, 0.03, 0.08], [tray.x, tray.y, tray.z], this.mat(frame, 0.6), ROT[side], false);
  }

  art(side: WallSide, s: number, y: number, w: number, h: number, seed: number): void {
    const p = this.wallPos(side, s, y, 0.03);
    this.box([w + 0.1, h + 0.1, 0.05], [p.x, p.y, p.z], this.mat(0x1d1d1f, 0.5), ROT[side], false);
    const m = new MeshStandardMaterial({ map: this.imageTex(`art${seed}`, 512, Math.round((512 * h) / w), paintArt(seed)), roughness: 0.8 });
    this.materials.set(`art:${seed}:${side}`, m);
    this.wallQuadAt(side, s, y, w, h, m, 0.068);
  }

  spotOn(side: WallSide, s: number, y: number, color: number, intensity: number): void {
    const target = this.wallPos(side, s, y, 0);
    const from = this.wallPos(side, s, this.h - 0.15, 1.6);
    const spot = new SpotLight(color, intensity, 0, 0.42, 0.55, 2);
    spot.position.copy(from);
    spot.target.position.copy(target);
    this.add(spot);
    this.add(spot.target);
    this.lights.push(spot);
    this.box([0.12, 0.18, 0.12], [from.x, this.h - 0.1, from.z], this.mat(0x1d1d1f, 0.4, 0.5), 0, false);
  }

  shelfUnit(side: WallSide, s: number, w: number, colors: number[]): void {
    const rot = ROT[side];
    const depth = 0.45;
    const c = this.wallPos(side, s, 1.1, depth / 2 + 0.01);
    this.collider([w, 2.2, depth], [c.x, c.y, c.z], rot);
    const wood = this.mat(0xd8c3a0, 0.6);
    const back = this.wallPos(side, s, 1.1, 0.02);
    this.box([w, 2.2, 0.03], [back.x, back.y, back.z], this.mat(0xf2efe9, 0.8), rot, false);
    for (const ds of [-w / 2, w / 2]) {
      const p = this.wallPos(side, s + ds, 1.1, depth / 2);
      this.box([0.04, 2.2, depth], [p.x, p.y, p.z], wood, rot);
    }
    for (const y of [0.15, 0.7, 1.25, 1.8]) {
      const p = this.wallPos(side, s, y, depth / 2);
      this.box([w, 0.04, depth], [p.x, p.y, p.z], wood, rot);
      for (let x = -w / 2 + 0.2; x < w / 2 - 0.15; x += 0.3 + this.rand() * 0.15) {
        const bh = 0.15 + this.rand() * 0.25;
        const q = this.wallPos(side, s + x, y + 0.02 + bh / 2, 0.15 + this.rand() * 0.1);
        this.box([0.2, bh, 0.2], [q.x, q.y, q.z], this.mat(colors[Math.floor(this.rand() * colors.length)], 0.6), rot);
      }
    }
  }

  counter(side: WallSide, s: number, w: number, depth: number, height: number, body: number, top: number): void {
    const rot = ROT[side];
    const c = this.wallPos(side, s, height / 2, depth / 2 + 0.01);
    this.solidBox([w, height - 0.04, depth], [c.x, (height - 0.04) / 2, c.z], this.mat(body, 0.6), rot);
    this.box([w + 0.04, 0.04, depth + 0.04], [c.x, height - 0.02, c.z], this.mat(top, 0.35, 0.1), rot);
  }

  plant(x: number, z: number): void {
    this.collider([0.6, 1.2, 0.6], [x, 0.6, z]);
    const pot = new Mesh(new CylinderGeometry(0.22, 0.17, 0.45, 20), this.mat(0xe9e4dc, 0.6));
    pot.position.set(x, 0.225, z);
    pot.castShadow = true;
    this.add(pot);
    for (let i = 0; i < 4; i++) {
      const leaf = new Mesh(new IcosahedronGeometry(0.2 + this.rand() * 0.12, 0), this.mat(0x3f7f45, 0.8));
      leaf.position.set(x + (this.rand() - 0.5) * 0.25, 0.7 + i * 0.16, z + (this.rand() - 0.5) * 0.25);
      leaf.castShadow = true;
      this.add(leaf);
    }
  }

  weightRack(side: WallSide, s: number): void {
    const rot = ROT[side];
    const c = this.wallPos(side, s, 0.5, 0.35);
    this.collider([1.8, 1.0, 0.7], [c.x, c.y, c.z], rot);
    const steel = this.mat(0x2a2c30, 0.4, 0.7);
    for (const ds of [-0.85, 0.85]) {
      const p = this.wallPos(side, s + ds, 0.5, 0.35);
      this.box([0.06, 1.0, 0.6], [p.x, p.y, p.z], steel, rot);
    }
    for (const y of [0.3, 0.75]) {
      const p = this.wallPos(side, s, y, 0.35);
      this.box([1.76, 0.04, 0.5], [p.x, p.y, p.z], steel, rot);
      for (let i = 0; i < 5; i++) {
        const q = this.wallPos(side, s - 0.65 + i * 0.32, y + 0.09, 0.35);
        const bell = new Mesh(new CylinderGeometry(0.07, 0.07, 0.36, 12), this.mat(i % 2 ? 0xc0392b : 0x1d1d1f, 0.5, 0.3));
        bell.position.copy(q);
        bell.rotation.set(Math.PI / 2, rot, 0, 'YXZ');
        bell.castShadow = true;
        this.add(bell);
      }
    }
  }

  floorDecal(x: number, z: number, w: number, d: number, m: Material, y = 0.012): Mesh {
    const mesh = new Mesh(new PlaneGeometry(w, d), m);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    mesh.raycast = () => {};
    return this.add(mesh);
  }

  danceFloor(x: number, z: number, w: number, d: number): void {
    const n = 8;
    const t = this.imageTex('dance', 512, 512, (ctx, cw, ch, rand) => {
      const cols = ['#ff2bd6', '#21e6ff', '#8c3bff', '#ffe14d', '#ff6a2b'];
      const s = cw / n;
      ctx.fillStyle = '#050507';
      ctx.fillRect(0, 0, cw, ch);
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          ctx.fillStyle = cols[Math.floor(rand() * cols.length)];
          ctx.globalAlpha = 0.35 + rand() * 0.65;
          ctx.fillRect(i * s + 4, j * s + 4, s - 8, s - 8);
        }
      ctx.globalAlpha = 1;
    });
    const m = new MeshStandardMaterial({ map: t, emissiveMap: t, emissive: new Color(0xffffff), emissiveIntensity: 0.9, roughness: 0.3 });
    this.materials.set('dance', m);
    this.floorDecal(x, z, w, d, m, 0.014);
  }

  rug(x: number, z: number, w: number, d: number): void {
    const t = this.imageTex('rug', 512, 384, (ctx, cw, ch, rand) => {
      ctx.fillStyle = '#8c3b2e';
      ctx.fillRect(0, 0, cw, ch);
      ctx.strokeStyle = '#e8d3a8';
      ctx.lineWidth = 10;
      ctx.strokeRect(22, 22, cw - 44, ch - 44);
      ctx.lineWidth = 4;
      ctx.strokeRect(44, 44, cw - 88, ch - 88);
      ctx.fillStyle = '#2f4a6a';
      ctx.beginPath();
      ctx.ellipse(cw / 2, ch / 2, cw * 0.22, ch * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e8d3a8';
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(cw / 2 + Math.cos(a) * cw * 0.3, ch / 2 + Math.sin(a) * ch * 0.3, 10, 0, Math.PI * 2);
        ctx.fill();
      }
      noise(ctx, cw, ch, rand, 8000, 0.08, 2);
    });
    const m = new MeshStandardMaterial({ map: t, roughness: 1 });
    this.materials.set('rug', m);
    this.floorDecal(x, z, w, d, m, 0.014);
  }

  bayLines(doorWidth: number): void {
    const yellow = this.mat(0xf2c230, 0.6);
    const len = this.d * 0.7;
    for (const sx of [-1, 1]) this.floorDecal((sx * (doorWidth + 0.2)) / 2, -this.d / 2 + len / 2 + 0.3, 0.12, len, yellow, 0.014);
    this.floorDecal(0, -this.d / 2 + len + 0.3, doorWidth + 0.32, 0.12, yellow, 0.014);
    const grate = this.imageTex('grate', 256, 64, (ctx, w, h) => {
      ctx.fillStyle = '#2a2a2c';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#0c0c0d';
      for (let x = 8; x < w - 8; x += 12) ctx.fillRect(x, 8, 6, h - 16);
    });
    const m = new MeshStandardMaterial({ map: grate, roughness: 0.5, metalness: 0.6 });
    this.materials.set('grate', m);
    this.floorDecal(0, -this.d / 2 + len / 2 + 0.3, 1.6, 0.4, m, 0.018);
  }

  courtLines(): void {
    const cw = Math.min(this.w - 3, 15);
    const cd = Math.min(this.d - 3, 26);
    const W = 1024;
    const H = Math.round((W * cd) / cw);
    const t = this.imageTex('court', W, H, (ctx, w, h) => {
      const sx = w / cw;
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = 0.09 * sx;
      ctx.strokeRect(ctx.lineWidth, ctx.lineWidth, w - ctx.lineWidth * 2, h - ctx.lineWidth * 2);
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 1.8 * sx, 0, Math.PI * 2);
      ctx.stroke();
      for (const end of [0, h]) {
        const dir = end === 0 ? 1 : -1;
        ctx.fillStyle = 'rgba(176,58,46,0.5)';
        ctx.fillRect(w / 2 - 2.45 * sx, end === 0 ? 0 : h - 5.8 * sx, 4.9 * sx, 5.8 * sx);
        ctx.beginPath();
        ctx.arc(w / 2, end + dir * 1.575 * sx, 6.75 * sx, dir > 0 ? 0 : Math.PI, dir > 0 ? Math.PI : Math.PI * 2);
        ctx.stroke();
      }
    });
    const m = new MeshStandardMaterial({ map: t, transparent: true, roughness: 0.35, depthWrite: false });
    this.materials.set('court', m);
    this.floorDecal(0, 0, cw, cd, m, 0.014);
  }

  hoop(): void {
    const z = -this.d / 2;
    this.collider([0.4, 3.2, 0.4], [0, 1.6, z + 0.25]);
    this.box([0.15, 3.2, 0.15], [0, 1.6, z + 0.2], this.mat(0x2a2c30, 0.4, 0.6));
    this.box([0.15, 0.15, 1.1], [0, 3.15, z + 0.75], this.mat(0x2a2c30, 0.4, 0.6));
    this.box([1.8, 1.05, 0.05], [0, 3.4, z + 1.3], new MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, roughness: 0.1 }));
    this.box([0.6, 0.45, 0.06], [0, 3.25, z + 1.3], this.mat(0xffffff, 0.4), 0, false);
    const rim = new Mesh(new TorusGeometry(0.23, 0.02, 8, 24), this.mat(0xff5a1f, 0.4, 0.5));
    rim.rotation.x = Math.PI / 2;
    rim.position.set(0, 3.05, z + 1.58);
    this.add(rim);
  }

  clock(side: WallSide, s: number, y: number): void {
    const t = this.imageTex('clock', 256, 256, (ctx, w) => {
      ctx.fillStyle = '#fbfbf8';
      ctx.beginPath();
      ctx.arc(w / 2, w / 2, w / 2 - 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#2d3036';
      ctx.stroke();
      ctx.fillStyle = '#2d3036';
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ctx.fillRect(w / 2 + Math.cos(a) * w * 0.38 - 4, w / 2 + Math.sin(a) * w * 0.38 - 4, 8, 8);
      }
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(w / 2, w / 2);
      ctx.lineTo(w / 2, w * 0.2);
      ctx.moveTo(w / 2, w / 2);
      ctx.lineTo(w * 0.68, w * 0.56);
      ctx.stroke();
    });
    const m = new MeshBasicMaterial({ map: t, transparent: true });
    this.materials.set('clock', m);
    const mesh = new Mesh(new CircleGeometry(0.22, 32), m);
    mesh.position.copy(this.wallPos(side, s, y, 0.02));
    mesh.rotation.y = ROT[side];
    this.add(mesh);
  }

  desk(x: number, z: number): void {
    this.collider([1.6, 0.75, 0.8], [x, 0.375, z]);
    this.box([1.6, 0.04, 0.8], [x, 0.74, z], this.mat(0xe8e2d6, 0.5));
    for (const sx of [-1, 1]) this.box([0.04, 0.72, 0.7], [x + sx * 0.76, 0.36, z], this.mat(0x3a3d44, 0.4, 0.6));
    this.box([0.6, 0.36, 0.03], [x, 1.0, z - 0.2], this.mat(0x16181c, 0.3, 0.3));
    this.box([0.56, 0.32, 0.005], [x, 1.0, z - 0.183], this.glow(0x6fa8dc, 0.9), 0, false);
    this.box([0.05, 0.16, 0.05], [x, 0.82, z - 0.22], this.mat(0x3a3d44, 0.4, 0.6));
    const chair = new Mesh(new CylinderGeometry(0.24, 0.24, 0.08, 16), this.mat(0x2b2f36, 0.8));
    chair.position.set(x, 0.48, z + 0.62);
    chair.castShadow = true;
    this.add(chair);
    this.box([0.46, 0.5, 0.06], [x, 0.78, z + 0.86], this.mat(0x2b2f36, 0.8));
    this.box([0.05, 0.44, 0.05], [x, 0.22, z + 0.62], this.mat(0x777b80, 0.4, 0.7));
  }

  cafeTable(x: number, z: number): void {
    this.collider([0.8, 0.75, 0.8], [x, 0.375, z]);
    const top = new Mesh(new CylinderGeometry(0.4, 0.4, 0.04, 28), this.mat(0x2b2b2d, 0.4, 0.2));
    top.position.set(x, 0.74, z);
    top.castShadow = true;
    this.add(top);
    const leg = new Mesh(new CylinderGeometry(0.04, 0.2, 0.72, 12), this.mat(0x1d1d1f, 0.4, 0.6));
    leg.position.set(x, 0.36, z);
    leg.castShadow = true;
    this.add(leg);
    for (const a of [0, Math.PI]) {
      const sx = x + Math.cos(a) * 0.65;
      const seat = new Mesh(new CylinderGeometry(0.2, 0.2, 0.05, 20), this.mat(0x6b4a32, 0.6));
      seat.position.set(sx, 0.46, z);
      seat.castShadow = true;
      this.add(seat);
      const sl = new Mesh(new CylinderGeometry(0.025, 0.025, 0.45, 8), this.mat(0x1d1d1f, 0.4, 0.6));
      sl.position.set(sx, 0.225, z);
      this.add(sl);
    }
  }

  fireplace(): void {
    const L = this.len('back');
    const c = this.wallPos('back', L / 2, 0.6, 0.25);
    this.collider([1.8, 1.2, 0.5], [c.x, c.y, c.z]);
    const stone = this.mat(0xe9e2d4, 0.8);
    this.box([1.8, 0.12, 0.6], [c.x, 1.2, c.z + 0.05], this.mat(0xf3efe6, 0.6));
    this.box([0.35, 1.14, 0.5], [c.x - 0.72, 0.57, c.z], stone);
    this.box([0.35, 1.14, 0.5], [c.x + 0.72, 0.57, c.z], stone);
    this.box([1.1, 0.35, 0.5], [c.x, 0.97, c.z], stone);
    this.box([1.1, 0.8, 0.05], [c.x, 0.4, c.z - 0.22], this.mat(0x1a1412, 0.9), 0, false);
    this.box([0.8, 0.12, 0.25], [c.x, 0.08, c.z], this.mat(0x4a2e1e, 0.9));
    const flame = new Mesh(new ConeGeometry(0.22, 0.45, 12), this.glow(0xff8a2b, 1.4));
    flame.position.set(c.x, 0.36, c.z);
    this.add(flame);
    const core = new Mesh(new ConeGeometry(0.12, 0.3, 10), this.glow(0xffd36b, 1.5));
    core.position.set(c.x, 0.3, c.z + 0.05);
    this.add(core);
    const fire = new PointLight(0xff8a3b, 6, 0, 2);
    fire.position.set(c.x, 0.5, c.z + 0.45);
    this.add(fire);
    this.lights.push(fire);
    this.art('back', L / 2, 1.85, 1.0, 0.6, 2);
  }

  sofa(side: WallSide, s: number): void {
    const rot = ROT[side];
    const fabric = this.mat(0x34506b, 0.95);
    const c = this.wallPos(side, s, 0.4, 0.47);
    this.collider([2.2, 0.85, 0.9], [c.x, c.y, c.z], rot);
    this.box([2.2, 0.42, 0.9], [c.x, 0.21, c.z], fabric, rot);
    const back = this.wallPos(side, s, 0.62, 0.12);
    this.box([2.2, 0.8, 0.22], [back.x, 0.42 + 0.2, back.z], fabric, rot);
    for (const ds of [-1.0, 1.0]) {
      const a = this.wallPos(side, s + ds, 0.55, 0.47);
      this.box([0.2, 0.6, 0.9], [a.x, 0.3, a.z], fabric, rot);
    }
    for (const ds of [-0.45, 0.45]) {
      const q = this.wallPos(side, s + ds, 0.5, 0.48);
      this.box([0.85, 0.14, 0.7], [q.x, 0.49, q.z], this.mat(0x3e5d7a, 0.95), rot);
    }
    const lamp = this.wallPos(side, s + 1.5, 0, 0.3);
    this.box([0.06, 1.5, 0.06], [lamp.x, 0.75, lamp.z], this.mat(0x2d2a26, 0.4, 0.6));
    const shade = new Mesh(new CylinderGeometry(0.16, 0.24, 0.3, 20, 1, true), this.glow(0xffe2b8, 1.0));
    shade.position.set(lamp.x, 1.55, lamp.z);
    this.add(shade);
  }

  /** Rocks, coral and kelp outside the rim (and a few just inside it), plus light shafts from the surface. */
  seabedScenery(): void {
    const { w, d } = this;
    const R = Math.max(w, d) / 2;
    const rock = [0x6d6a62, 0x7d786c, 0x5e6466];
    const coral = [0xff6f91, 0xff9a3c, 0xb06cff, 0x2fd1c1, 0xffd23f, 0xe8505b];
    const kelp = this.mat(0x5e8a2e, 0.8);
    const blob = (r: number, color: number, x: number, z: number, squash = 0.6) => {
      const m = new Mesh(new IcosahedronGeometry(r, 1), this.mat(color, 0.95));
      m.scale.set(1, squash, 1);
      m.position.set(x, r * squash * 0.6, z);
      m.rotation.y = this.rand() * Math.PI;
      this.add(m);
    };
    const coralAt = (x: number, z: number, s: number) => {
      const c = coral[Math.floor(this.rand() * coral.length)];
      const kind = this.rand();
      if (kind < 0.4) {
        // Branching coral: a fan of tapered tubes.
        for (let b = 0; b < 5; b++) {
          const a = (b / 5) * Math.PI * 2 + this.rand();
          const len = (0.35 + this.rand() * 0.35) * s;
          const m = new Mesh(new CylinderGeometry(0.02 * s, 0.05 * s, len, 6), this.mat(c, 0.7));
          m.position.set(x + Math.cos(a) * 0.08 * s, len / 2, z + Math.sin(a) * 0.08 * s);
          m.rotation.set(Math.sin(a) * 0.45, 0, Math.cos(a) * 0.45);
          this.add(m);
        }
      } else if (kind < 0.75) {
        blob(0.28 * s, c, x, z, 0.7); // brain coral dome
      } else {
        // Tube sponges.
        for (let t = 0; t < 4; t++) {
          const hgt = (0.25 + this.rand() * 0.35) * s;
          const m = new Mesh(new CylinderGeometry(0.06 * s, 0.05 * s, hgt, 8, 1, true), this.mat(c, 0.8));
          m.position.set(x + (this.rand() - 0.5) * 0.25 * s, hgt / 2, z + (this.rand() - 0.5) * 0.25 * s);
          this.add(m);
        }
      }
    };
    // Outside the rim: rocks, coral and kelp all around, so every look-around reads as a reef.
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2 + this.rand() * 0.25;
      const r = R + 1 + this.rand() * 14;
      const x = Math.cos(a) * r * (w / (2 * R));
      const z = Math.sin(a) * r * (d / (2 * R));
      const pick = i % 3;
      if (pick === 0) blob(0.5 + this.rand() * 1.2, rock[i % rock.length], x, z);
      else if (pick === 1) coralAt(x, z, 1.2 + this.rand() * 1.6);
      else {
        for (let f = 0; f < 4; f++) {
          const hgt = 1.4 + this.rand() * 2.2;
          const m = new Mesh(new BoxGeometry(0.1, hgt, 0.015), kelp);
          m.position.set(x + (this.rand() - 0.5) * 0.6, hgt / 2, z + (this.rand() - 0.5) * 0.6);
          m.rotation.set((this.rand() - 0.5) * 0.25, this.rand() * Math.PI, (this.rand() - 0.5) * 0.25);
          this.add(m);
        }
      }
    }
    // A few small corals just inside the rim (close-ups), clear of the start spot near the front.
    for (let i = 0; i < 8; i++) {
      const side = (['left', 'right', 'back'] as WallSide[])[i % 3];
      const p = this.wallPos(side, this.len(side) * (0.2 + this.rand() * 0.6), 0, 0.6 + this.rand() * 0.5);
      coralAt(p.x, p.z, 0.8 + this.rand() * 0.5);
    }
    // Light shafts from the surface: soft additive cones, never in the way (no raycast, no shadow).
    const shaft = new MeshBasicMaterial({ color: 0xbdf3ff, transparent: true, opacity: 0.07, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false });
    // Never around the player: from inside a shaft the floor outside its base reads as a lighter disc.
    const startZ = d / 2 - 1.5;
    for (let i = 0, tries = 0; i < 9 && tries < 200; tries++) {
      const x = (this.rand() - 0.5) * w * 1.6;
      const z = (this.rand() - 0.5) * d * 1.6;
      const r = 1.2 + this.rand() * 1.4;
      if (Math.hypot(x, z - startZ) < r + 2.5) continue;
      i++;
      const m = new Mesh(new ConeGeometry(r, 14, 12, 1, true), shaft);
      m.position.set(x, 7, z);
      m.rotation.set((this.rand() - 0.5) * 0.3, 0, (this.rand() - 0.5) * 0.3);
      m.raycast = () => {};
      m.castShadow = false;
      m.receiveShadow = false;
      m.renderOrder = 2;
      this.add(m);
    }
  }

  parkScenery(): void {
    const { w, d } = this;
    const wood = this.mat(0x8a6440, 0.85);
    const leaf = [0x3f7f3a, 0x4e8f42, 0x36703a, 0x5b9a4a];
    // Trees outside the fence.
    const R = Math.max(w, d) / 2;
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + this.rand() * 0.2;
      const r = R + 3 + this.rand() * 12;
      const x = Math.cos(a) * r * (w / (2 * R)) * 1.1;
      const z = Math.sin(a) * r * (d / (2 * R)) * 1.1;
      const s = 0.8 + this.rand() * 0.8;
      const trunk = new Mesh(new CylinderGeometry(0.12 * s, 0.18 * s, 2 * s, 8), this.mat(0x6b4a30, 0.9));
      trunk.position.set(x, s, z);
      trunk.castShadow = true;
      this.add(trunk);
      const pine = this.rand() < 0.4;
      const crown = new Mesh(
        pine ? new ConeGeometry(1.2 * s, 3 * s, 10) : new IcosahedronGeometry(1.4 * s, 1),
        this.mat(leaf[i % leaf.length], 0.9),
      );
      crown.position.set(x, pine ? 2.8 * s : 2.6 * s, z);
      crown.castShadow = true;
      this.add(crown);
    }
    // Benches just inside the fence (solid), and a gravel path.
    for (const side of ['left', 'right'] as WallSide[]) {
      const rot = ROT[side];
      const c = this.wallPos(side, this.len(side) / 2, 0.25, 0.75);
      this.collider([1.6, 0.9, 0.6], [c.x, 0.45, c.z], rot);
      this.box([1.6, 0.06, 0.45], [c.x, 0.45, c.z], wood, rot);
      const bk = this.wallPos(side, this.len(side) / 2, 0.75, 0.5);
      this.box([1.6, 0.35, 0.05], [bk.x, 0.72, bk.z], wood, rot);
      for (const ds of [-0.7, 0.7]) {
        const l = this.wallPos(side, this.len(side) / 2 + ds, 0.22, 0.75);
        this.box([0.06, 0.44, 0.45], [l.x, 0.22, l.z], this.mat(0x2d2d30, 0.5, 0.6), rot);
      }
    }
    const path = this.imageTex('path', 512, 512, (ctx, cw, ch, rand) => {
      ctx.clearRect(0, 0, cw, ch);
      ctx.strokeStyle = '#cdb88f';
      ctx.lineWidth = cw * 0.07;
      ctx.beginPath();
      ctx.ellipse(cw / 2, ch / 2, cw * 0.38, ch * 0.38, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cw / 2, ch);
      ctx.lineTo(cw / 2, ch * 0.88);
      ctx.stroke();
      ctx.globalCompositeOperation = 'source-atop';
      noise(ctx, cw, ch, rand, 20000, 0.15, 2);
    });
    const pm = new MeshStandardMaterial({ map: path, transparent: true, roughness: 1, depthWrite: false });
    this.materials.set('path', pm);
    this.floorDecal(0, 0, w, d, pm, 0.016);
  }
}

// ------------------------------------------------------------------ builders

function buildShell(k: Kit, wantCeiling: boolean): void {
  const { spec, w, d, h } = k;
  const floorDef = spec.floor;
  const floorMat = k.texMat('floor', floorDef);
  const wallMat = k.texMat('wall', spec.wall);

  // Floor (visual) and floor slab (collision). Park ground extends past the fence.
  const ext = spec.outdoor ? 60 : 0;
  const fw = w + ext * 2;
  const fd = d + ext * 2;
  const floor = k.quad(fw, fd, -fw / 2, -fd / 2, floorDef.tile, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.name = 'room-floor';
  k.add(floor);
  k.floor = floor;
  k.collider([w + WALL_T * 2 + (spec.outdoor ? 4 : 0), 0.2, d + WALL_T * 2 + (spec.outdoor ? 4 : 0)], [0, -0.1, 0]);

  if (spec.outdoor) {
    buildFence(k);
    return;
  }

  // Walls: visual quads + invisible thick collision boxes.
  const wsH = spec.wainscot?.height ?? 0;
  for (const side of SIDES) {
    for (const r of k.wallRects(side)) {
      const s = (r.s0 + r.s1) / 2;
      const y = (r.y0 + r.y1) / 2;
      for (const v of k.bandRects(side, wsH, h).filter((b) => b.s0 === r.s0 && b.s1 === r.s1)) {
        const mesh = k.wallQuadAt(side, s, (v.y0 + v.y1) / 2, v.s1 - v.s0, v.y1 - v.y0, wallMat, 0, spec.wall.tile);
        mesh.name = `room-wall-${side}`;
        k.walls.push(mesh);
      }
      const c = k.wallPos(side, s, y, -WALL_T / 2);
      k.collider([r.s1 - r.s0 + WALL_T * 2, r.y1 - r.y0, WALL_T], [c.x, c.y, c.z], ROT[side]);
    }
  }

  if (spec.wainscot) {
    const ws = spec.wainscot;
    for (const m of k.band(0, ws.height, k.texMat('wainscot', ws.tex), 0, ws.tex.tile)) k.walls.push(m);
    if (ws.rail !== undefined) k.trimRing(ws.height, 0.05, 0.03, k.mat(ws.rail, 0.5));
  }
  k.trimRing(0.06, 0.12, 0.025, k.mat(spec.trim, 0.55, 0.1));
  k.trimRing(h - 0.04, 0.08, 0.04, k.mat(spec.ceilingColor, 0.8));

  if (spec.windows) {
    const win = spec.windows;
    const ww = win.width ?? 1.4;
    const wh = Math.min(1.5, h - 1.4);
    const wy = Math.max(1.0 + wh / 2, Math.min(h - 0.5 - wh / 2, 1.65));
    for (const side of win.sides) {
      const L = k.len(side);
      for (let i = 0; i < win.count; i++) k.window(side, (L * (i + 0.5)) / win.count, wy, ww, wh, win.view);
    }
  }

  if (k.doorway !== 'none') buildVestibule(k, wallMat, floorMat);

  if (wantCeiling) {
    const ceil = k.quad(w, d, 0, 0, 4, k.mat(spec.ceilingColor, 0.95));
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = h;
    ceil.raycast = () => {};
    k.add(ceil);
    buildCeilingLights(k);
  }
}

function buildVestibule(k: Kit, wallMat: Material, floorMat: Material): void {
  const side = k.doorway as 'front' | 'back';
  const sign = side === 'front' ? 1 : -1;
  const z0 = (sign * k.d) / 2;
  const depth = 1.8;
  const vw = DOOR_W + 0.6;
  const zc = z0 + sign * (depth / 2);
  const vh = DOOR_H + 0.4;
  const floor = k.quad(vw, depth, 0, 0, k.spec.floor.tile, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0.001, zc);
  floor.name = 'room-vestibule-floor';
  k.add(floor);
  k.collider([vw + 0.6, 0.2, depth + 0.6], [0, -0.1, zc]);
  for (const sx of [-1, 1]) {
    const m = new Mesh(new PlaneGeometry(depth, vh), wallMat);
    m.position.set((sx * vw) / 2, vh / 2, zc);
    m.rotation.y = (-sx * Math.PI) / 2;
    m.receiveShadow = true;
    k.add(m);
    k.collider([WALL_T, vh, depth + 0.4], [sx * (vw / 2 + WALL_T / 2), vh / 2, zc]);
  }
  const ceil = new Mesh(new PlaneGeometry(vw, depth), k.mat(k.spec.ceilingColor, 0.95));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set(0, vh, zc);
  k.add(ceil);
  const endZ = z0 + sign * depth;
  const end = new Mesh(new PlaneGeometry(vw, vh), wallMat);
  end.position.set(0, vh / 2, endZ);
  end.rotation.y = side === 'front' ? Math.PI : 0;
  k.add(end);
  k.collider([vw + 0.6, vh, WALL_T], [0, vh / 2, endZ + sign * (WALL_T / 2)]);
  // Closed double door at the end, and a frame round the opening.
  const doorMat = k.mat(0x5a4030, 0.6);
  for (const sx of [-1, 1]) {
    k.box([0.58, 2.1, 0.05], [sx * 0.3, 1.05, endZ - sign * 0.03], doorMat, 0, false);
    k.box([0.03, 0.3, 0.05], [sx * 0.05, 1.05, endZ - sign * 0.08], k.mat(0xc9a35a, 0.3, 0.9), 0, false);
  }
  const frame = k.mat(k.spec.trim, 0.55);
  for (const sx of [-1, 1]) k.box([0.1, DOOR_H, WALL_T + 0.04], [(sx * (DOOR_W + 0.1)) / 2, DOOR_H / 2, z0 + sign * (WALL_T / 2 - 0.02)], frame, 0, false);
  k.box([DOOR_W + 0.2, 0.1, WALL_T + 0.04], [0, DOOR_H + 0.05, z0 + sign * (WALL_T / 2 - 0.02)], frame, 0, false);
  const light = new PointLight(0xfff0d8, 3, 0, 2);
  light.position.set(0, vh - 0.3, zc);
  k.add(light);
  k.lights.push(light);
}

function buildFence(k: Kit): void {
  const { w, d, h } = k;
  if (k.spec.rim === 'rocks') {
    // A low ring of rocks (seabed): the same invisible 1.6 m collision as the fence.
    const tones = [0x6e7b80, 0x7a756a, 0x5f686c];
    for (const side of SIDES) {
      const L = k.len(side);
      const n = Math.max(3, Math.round(L / 0.9));
      for (let i = 0; i <= n; i++) {
        const r = 0.28 + k.rand() * 0.22;
        const p = k.wallPos(side, (L * i) / n, 0, 0.05);
        const m = new Mesh(new IcosahedronGeometry(r, 1), k.mat(tones[i % tones.length], 0.95));
        m.scale.set(1, (h / r) * 0.55, 1);
        m.position.set(p.x, r * m.scale.y * 0.5, p.z);
        m.rotation.y = k.rand() * Math.PI;
        k.add(m);
        k.walls.push(m);
      }
      const c = k.wallPos(side, L / 2, 0.8, -WALL_T / 2);
      k.collider([L + WALL_T * 2, 1.6, WALL_T], [c.x, c.y, c.z], ROT[side]);
    }
    return;
  }
  const wood = k.mat(0x9a7448, 0.85);
  for (const side of SIDES) {
    const L = k.len(side);
    const rot = ROT[side];
    const n = Math.max(2, Math.round(L / 2));
    for (let i = 0; i <= n; i++) {
      const p = k.wallPos(side, (L * i) / n, h / 2, 0);
      k.box([0.12, h + 0.1, 0.12], [p.x, (h + 0.1) / 2, p.z], wood, rot);
    }
    for (const y of [h * 0.45, h * 0.9]) {
      const p = k.wallPos(side, L / 2, y, 0);
      const rail = k.box([L, 0.1, 0.05], [p.x, y, p.z], wood, rot);
      k.walls.push(rail);
    }
    // Invisible collision: 1.6 m high so the player capsule (0..2 m) always hits it.
    const c = k.wallPos(side, L / 2, 0.8, -WALL_T / 2);
    k.collider([L + WALL_T * 2, 1.6, WALL_T], [c.x, c.y, c.z], rot);
  }
  void w;
  void d;
}

function buildCeilingLights(k: Kit): void {
  const { w, d, h, spec } = k;
  const mode = spec.lights;
  if (mode === 'none') return;
  if (mode === 'panels') {
    const nx = Math.max(1, Math.round(w / 3));
    const nz = Math.max(1, Math.round(d / 3));
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const x = -w / 2 + (w * (i + 0.5)) / nx;
        const z = -d / 2 + (d * (j + 0.5)) / nz;
        k.box([1.2, 0.03, 0.6], [x, h - 0.015, z], k.glow(0xffffff, 1.05), 0, false);
        k.box([1.28, 0.02, 0.68], [x, h - 0.005, z], k.mat(0xd0d0d0, 0.6), 0, false);
      }
  } else if (mode === 'strips') {
    const n = Math.max(2, Math.round(w / 3));
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + (w * (i + 0.5)) / n;
      k.box([0.12, 0.03, d - 1.5], [x, h - 0.015, 0], k.glow(spec.lightTint ?? 0xfff6e6, 1.1), 0, false);
    }
  } else if (mode === 'tubes') {
    const nx = Math.max(2, Math.round(w / 3));
    const nz = Math.max(2, Math.round(d / 3.5));
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const x = -w / 2 + (w * (i + 0.5)) / nx;
        const z = -d / 2 + (d * (j + 0.5)) / nz;
        k.box([0.18, 0.06, 1.3], [x, h - 0.25, z], k.mat(0xcfd3d6, 0.5, 0.5), 0, false);
        const tube = new Mesh(new CylinderGeometry(0.03, 0.03, 1.2, 8), k.glow(0xf2f8ff, 1.2));
        tube.rotation.x = Math.PI / 2;
        tube.position.set(x, h - 0.3, z);
        k.add(tube);
        k.box([0.01, 0.25, 0.01], [x, h - 0.12, z], k.mat(0x555555, 0.5), 0, false);
      }
  } else if (mode === 'pendants') {
    const pts: [number, number][] = [];
    const nx = Math.max(1, Math.round(w / 3));
    const nz = Math.max(1, Math.round(d / 3.5));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) pts.push([-w / 2 + (w * (i + 0.5)) / nx, -d / 2 + (d * (j + 0.5)) / nz]);
    for (const [x, z] of pts) {
      // Keep the shade above head height (bulb >= ~2.3 m): an 0.8 m drop in a 2.8 m room hung the lamp at eye level
      // and filled a standing player's view (round-3 spell duel playtest).
      const drop = Math.max(0.15, Math.min(0.8, h - 2.45));
      k.box([0.012, drop, 0.012], [x, h - drop / 2, z], k.mat(0x222222, 0.5), 0, false);
      const shade = new Mesh(new ConeGeometry(0.22, 0.22, 20, 1, true), k.mat(0x2d2d30, 0.5, 0.4));
      (shade.material as MeshStandardMaterial).side = DoubleSide;
      shade.position.set(x, h - drop - 0.05, z);
      k.add(shade);
      const bulb = new Mesh(new SphereGeometry(0.08, 16, 12), k.glow(0xffe2b0, 1.3));
      bulb.position.set(x, h - drop - 0.14, z);
      k.add(bulb);
    }
  }
}

// ------------------------------------------------------------------ public API

function buildLights(k: Kit): void {
  const { spec, w, d, h } = k;
  const [hs, hg, hi] = spec.hemi;
  const hemi = new HemisphereLight(hs, hg, hi);
  hemi.position.set(0, h, 0);
  k.add(hemi);
  k.lights.push(hemi);

  const key = new DirectionalLight(spec.key[0], spec.key[1]);
  const span = Math.max(w, d) / 2 + 1;
  key.position.set(w * 0.25, Math.max(h, 4) * 2.2, d * 0.35);
  key.target.position.set(0, 0, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -span;
  key.shadow.camera.right = span;
  key.shadow.camera.top = span;
  key.shadow.camera.bottom = -span;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = Math.max(h, 4) * 5 + span * 2;
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.02;
  k.add(key);
  k.add(key.target);
  k.lights.push(key);

  for (const [color, intensity, fx, y, fz] of spec.accents) {
    const p = new PointLight(color, intensity, 0, 2);
    p.position.set(fx * w, Math.min(y, h - 0.2), fz * d);
    k.add(p);
    k.lights.push(p);
  }
}

function setSky(world: World, spec: StyleSpec): void {
  const level = world.activeLevel?.value;
  if (!level) return;
  const [sky, equator, ground] = spec.sky;
  try {
    if (level.hasComponent(DomeGradient)) {
      level.getVectorView(DomeGradient, 'sky').set(rgb(sky));
      level.getVectorView(DomeGradient, 'equator').set(rgb(equator));
      level.getVectorView(DomeGradient, 'ground').set(rgb(ground));
      level.setValue(DomeGradient, 'intensity', 1);
    } else {
      level.addComponent(DomeGradient, { sky: rgb(sky), equator: rgb(equator), ground: rgb(ground) });
    }
    if (level.hasComponent(IBLGradient)) {
      level.getVectorView(IBLGradient, 'sky').set(rgb(sky));
      level.getVectorView(IBLGradient, 'equator').set(rgb(equator));
      level.getVectorView(IBLGradient, 'ground').set(rgb(ground));
      level.setValue(IBLGradient, 'intensity', spec.ibl);
    } else {
      level.addComponent(IBLGradient, { sky: rgb(sky), equator: rgb(equator), ground: rgb(ground), intensity: spec.ibl });
    }
  } catch (error) {
    console.warn('[room] could not set the sky colours:', error);
  }
}

/** Dispose an authored scene node and every entity under it (children first). Safe if missing. */
function removeSceneNode(world: World, id: string): boolean {
  const object = world.getSceneObject(id);
  if (!object) return false;
  const entities: Entity[] = [];
  object.traverse((o) => {
    const idx = (o as Object3D & { entityIdx?: number }).entityIdx;
    if (typeof idx !== 'number') return;
    const e = world.entityManager.getEntityByIndex(idx) as Entity | undefined;
    if (e && e.active !== false && !entities.includes(e)) entities.push(e);
  });
  if (entities.length === 0) {
    object.visible = false;
    return true;
  }
  for (const e of entities.reverse()) {
    try {
      e.dispose({ disposeResources: false });
    } catch {
      if (e.object3D) e.object3D.visible = false;
    }
  }
  return true;
}

/** Scene node ids of the scaffold's demo content. */
export const SCAFFOLD_NODES = [
  'studio-floor',
  'stage',
  'grab-plinth',
  'select-plinth',
  'spin-plinth',
  'robot',
  'welcome-panel',
  'gallery-set',
  'sideboard-set',
];

/**
 * Remove the scaffold demo content (studio floor, stage, robot, welcome panel,
 * station plinths and their props, decor sets). Nodes that are already gone
 * are skipped. Pass `{ lights: true }` to also remove the scaffold key and
 * fill lights (buildRoom does that by default). Returns the ids removed.
 */
export function clearScaffold(world: World, opts: { lights?: boolean; extra?: string[] } = {}): string[] {
  const ids = [...SCAFFOLD_NODES, ...(opts.extra ?? []), ...(opts.lights ? ['key-light', 'fill-light'] : [])];
  const removed: string[] = [];
  for (const id of ids) {
    try {
      if (removeSceneNode(world, id)) removed.push(id);
    } catch (error) {
      console.warn(`[room] could not remove scene node "${id}":`, error);
    }
  }
  // The scaffold scene file can finish loading after setup runs, so its demo nodes (plinths, robot) would appear
  // later and stay (round 16-17: leftover Grab/Select/Spin plinths in photo studio, yoga, pottery). Sweep again.
  for (const ms of [250, 800, 2000, 5000]) {
    setTimeout(() => {
      for (const id of ids) {
        try {
          removeSceneNode(world, id);
        } catch {
          /* gone */
        }
      }
    }, ms);
  }
  return removed;
}

/** Interior walls with doorway gaps; visible boxes that also block locomotion. */
function buildPartitions(k: Kit, parts: NonNullable<RoomOptions['partitions']>): void {
  const T = 0.12;
  const mat = k.mat(0xeeeae2, 0.85);
  const trim = k.mat(0x8a7a66, 0.6);
  for (const p of parts) {
    const alongZ = p.x !== undefined;
    const at = alongZ ? (p.x as number) : (p.z ?? 0);
    const len = alongZ ? k.d : k.w;
    const dw = Math.max(0.9, p.doorWidth ?? 1.2);
    const doors = (p.doors ?? [0]).map((c) => Math.max(-len / 2 + dw / 2, Math.min(len / 2 - dw / 2, c))).sort((m, n) => m - n);
    // Solid spans between doorway gaps.
    let s0 = -len / 2;
    const spans: [number, number][] = [];
    for (const c of doors) {
      if (c - dw / 2 > s0 + 0.01) spans.push([s0, c - dw / 2]);
      s0 = Math.max(s0, c + dw / 2);
    }
    if (len / 2 > s0 + 0.01) spans.push([s0, len / 2]);
    const place = (a: number, b: number, y0: number, y1: number, m: Material, solid: boolean) => {
      const mid = (a + b) / 2;
      const size: [number, number, number] = alongZ ? [T, y1 - y0, b - a] : [b - a, y1 - y0, T];
      const pos: [number, number, number] = alongZ ? [at, (y0 + y1) / 2, mid] : [mid, (y0 + y1) / 2, at];
      if (solid) k.solidBox(size, pos, m);
      else k.box(size, pos, m);
    };
    for (const [a, b] of spans) place(a, b, 0, k.h, mat, true);
    // Lintel over each doorway (above head height) and a thin trim line along the floor.
    const top = Math.min(k.h, 2.2);
    for (const c of doors) if (k.h - top > 0.05) place(c - dw / 2, c + dw / 2, top, k.h, mat, false);
    for (const [a, b] of spans) place(a, b, 0, 0.1, trim, false);
  }
}

/** Build a themed, lit, walkable room. See USAGE.md. */
export function buildRoom(world: World, opts: RoomOptions): RoomHandle {
  const style: RoomStyle = STYLES[opts.style] ? opts.style : 'shop';
  if (style !== opts.style) console.warn(`[room] unknown style "${opts.style}", using "shop"`);
  const spec = STYLES[style];
  const [w, d] = opts.size ?? spec.size;
  const h = opts.height ?? spec.height;
  const [cx, cz] = opts.centre ?? [0, 0];
  const doorway = spec.outdoor ? 'none' : (opts.doorway ?? 'none');
  const wantCeiling = !spec.outdoor && (opts.ceiling ?? spec.ceiling);

  if (opts.replaceSceneLights !== false) {
    for (const id of ['key-light', 'fill-light']) removeSceneNode(world, id);
  }

  const k = new Kit(spec, w, d, h, doorway, ROOM_STYLES.indexOf(style) * 7919 + 17);
  buildShell(k, wantCeiling);
  buildLights(k);
  spec.decorate?.(k);
  if (opts.partitions?.length && !spec.outdoor) buildPartitions(k, opts.partitions);
  if (opts.sign) k.sign('back', w / 2, Math.min(h - 0.5, 2.6), opts.sign, Math.min(0.4, h * 0.1), spec.lights === 'none' || style === 'space' ? '#ffffff' : '#2d3036');
  setSky(world, spec);
  if (spec.fog) {
    const [color, near, far] = spec.fog;
    (world.scene as unknown as { fog: unknown }).fog = new Fog(color, near, far);
  }

  if (opts.dark) {
    const level = typeof opts.dark === 'number' ? Math.max(0, Math.min(1, opts.dark)) : 0.06;
    k.group.traverse((o) => {
      const light = o as unknown as { isLight?: boolean; intensity: number };
      if (light.isLight) light.intensity *= level;
      const mesh = o as unknown as { material?: unknown };
      for (const m of [mesh.material].flat() as Array<{ emissiveIntensity?: number } | undefined>) {
        if (m && typeof m.emissiveIntensity === 'number') m.emissiveIntensity *= level;
      }
    });
    const scene = world.scene as unknown as { background: unknown; environmentIntensity?: number };
    scene.background = new Color(0x04050a);
    if (typeof scene.environmentIntensity === 'number') scene.environmentIntensity = level;
  }

  const root = new Group();
  root.name = `room-${style}`;
  root.position.set(cx, 0, cz);
  root.add(k.group);
  const entity = world.createTransformEntity(root);
  const collider = world.createTransformEntity(k.solid, { parent: entity });
  root.updateMatrixWorld(true);
  collider.addComponent(LocomotionEnvironment, { type: 'static' });
  if (opts.floor) {
    const kind = floorKind(String(opts.floor));
    if (kind) root.traverse((o) => (o.name === 'room-floor' || o.name === 'room-vestibule-floor') && applyFloor(o as Mesh, kind));
    else console.warn(`[room] unknown floor "${opts.floor}": keeping the ${style} floor`);
  }
  // A physics floor too: the locomotion slab only holds the player, so dynamic bodies (candy, balls, blocks) fell
  // through every room floor (round 12 piñata: all 24 candies dropped to y = -2500 and none could be collected).
  const floorSlab = new Mesh(new BoxGeometry(w, 0.2, d), new MeshBasicMaterial({ visible: false }));
  floorSlab.name = 'room-physics-floor';
  // Top-level entity with a world position: physics bodies under a moved parent node do not follow it.
  floorSlab.position.set(cx, -0.1, cz);
  const floorEntity = world.createTransformEntity(floorSlab);
  floorEntity.addComponent(PhysicsShape, { shape: PhysicsShapeType.Box, dimensions: [w, 0.2, d], friction: 0.8, restitution: 0.2 });
  floorEntity.addComponent(PhysicsBody, { state: PhysicsState.Static });

  const bounds: RoomBounds = { minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 };

  // Player start: locomotion API (teleports the locomotor), yaw towards the centre.
  const [px, pz] = opts.playerStart ?? [cx, cz + d / 2 - Math.min(1.5, d * 0.2)];
  const start = new Vector3(px, 0, pz);
  const loco = world.getSystem(LocomotionSystem);
  if (loco) loco.setPlayerPosition(start);
  else world.player.position.copy(start);
  const dx = cx - px;
  const dz = cz - pz;
  world.player.rotation.y = Math.hypot(dx, dz) > 0.2 ? Math.atan2(-dx, -dz) : 0;

  const rand = Math.random;
  const handle: RoomHandle = {
    entity,
    root,
    floor: k.floor,
    walls: k.walls,
    collider,
    style,
    bounds,
    height: h,
    randomFloorPoint(margin = 0.6) {
      const m = Math.min(margin, w / 2 - 0.05, d / 2 - 0.05);
      return new Vector3(bounds.minX + m + rand() * (w - 2 * m), 0, bounds.minZ + m + rand() * (d - 2 * m));
    },
    wallPoint(side, u, height) {
      const L = k.len(side);
      const local = k.wallPos(side, Math.min(1, Math.max(0, u)) * L, height, 0.01);
      const rot = ROT[side];
      return {
        position: local.add(root.position),
        normal: new Vector3(Math.sin(rot), 0, Math.cos(rot)),
        rotationY: rot,
      };
    },
    dispose() {
      try {
        if (collider.active !== false) collider.dispose({ disposeResources: true });
        if (entity.active !== false) entity.dispose({ disposeResources: true });
      } catch (error) {
        console.warn('[room] dispose failed:', error);
      }
      for (const t of k.textures) t.dispose();
      for (const m of k.materials.values()) m.dispose();
    },
  };
  return handle;
}
