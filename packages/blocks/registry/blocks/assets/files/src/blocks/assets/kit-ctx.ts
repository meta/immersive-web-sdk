/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * KITS layer, authoring side: the KitCtx every kit's build(k) receives, plus the kit types.
 * World-free and DOM-free: buildKitScene() (kits.ts) runs a kit in node or a gallery, and
 * dressSet() adds the result to a World (colliders, sky, player start).
 *
 * Kit space: metres, ground at y = 0, origin = centre of the play area, the player starts on +Z looking
 * towards -Z (spots.player -> spots.work runs roughly along -Z). dressSet's `at` / `facing` move it.
 */

import {
  BackSide,
  Box3,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  type Light,
  Euler,
  Group,
  HemisphereLight,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  PointLight,
  Points,
  PointsMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
} from '@iwsdk/core';
import { assetDef, type AssetOptions, makeAsset } from './asset.js';
import { B } from './builder.js';
import { box, paint, rng, type Tf, type V3 } from './core.js';
import { M, type Look, type ThemeName } from './look.js';
import { terrain, type TerrainOpts } from './parts/nature.js';

// ------------------------------------------------------------------ types

/** 'minimal' (MR, low-end), 'normal', 'rich', or a number (0.3..2, 1 = normal). */
export type KitDensity = number | 'minimal' | 'normal' | 'rich';

/** Time of day for outdoor kits (see KitOptions.time). */
export type KitTime = 'day' | 'dusk' | 'night';

export interface KitOptions {
  /** Asset theme for everything the kit builds (default: the kit's own theme). */
  theme?: ThemeName;
  /** Play-area footprint [width x, depth z] in metres, or one number for a square (default per kit). */
  size?: number | [number, number];
  /** Layout / look variety (default 1). Same seed = same scene. */
  seed?: number;
  /** World position of the kit origin (default 0, 0, 0). */
  at?: Vector3 | V3;
  /** Yaw in radians applied around the origin (default 0: player looks towards -Z). */
  facing?: number;
  /** How much set dressing (default 'normal'). */
  density?: KitDensity;
  /** Add the floor collider (physics + locomotion). Default true (floating kits: locomotion only). */
  floor?: boolean;
  /** Passthrough MR: no ground, walls, sky, fog or backdrop; only a compact work footprint. */
  mr?: boolean;
  /** Kit-specific parameters (see kitInfo(id).params). */
  params?: Record<string, unknown>;
  /**
   * Time of day for outdoor kits: 'dusk' (sunset sky dome, low warm sun, dim cool fill, warm haze) or 'night' (night
   * sky with moon and stars, moonlight; lit lamps carry the scene). Default 'day': the kit as authored. Indoor kits
   * (with a ceiling) keep their own lights. Tinting DomeGradient afterwards is not enough, because an outdoor kit's
   * sky dome mesh covers it (Muse benchmark lantern garden: "a Japanese garden at dusk" stayed a sunny day).
   */
  time?: KitTime;
  /**
   * v96: pave the play area (the kit's floor footprint) with the surface the request names: 'stone', 'cobblestone',
   * 'wood', 'sand', 'marble', 'tile', 'grass', 'snow'... (kit/floor.ts FLOOR_KINDS; 'cobbled', 'wooden' work too). It
   * covers the kit's own ground and its ground markings; props, walls and scenery stay. Muse round 2 castle archery:
   * the archery range's lawn under a castle courtyard ("the floor is lawn rather than stone").
   */
  ground?: string;
}

/** Named activity spots in world space (after `at` / `facing`). Kits add their own names (chair, airlock, trail...). */
export interface KitSpots {
  /** Where the player starts (feet, y = ground). */
  player: Vector3;
  /** The main work point: put the activity object here (on the work surface when the kit has one). */
  work: Vector3;
  /** Where a customer / patient / opponent stands or sits. */
  customer: Vector3;
  /** Queue positions behind the customer (feet). */
  queue: Vector3[];
  /** A good place for a UI panel (panel centre, about eye height, clear of props). */
  ui: Vector3;
  [name: string]: Vector3 | Vector3[];
}

export interface KitEnv {
  /** Sky colour (top of the dome gradient). */
  sky: number;
  /** Horizon / equator colour. */
  horizon: number;
  /** Ground bounce colour. */
  ground: number;
  /** Scene background colour (non-XR and behind everything). */
  background: number;
  /** Linear fog, or null for none. */
  fog: { color: number; near: number; far: number } | null;
  /** Image-based light intensity for IBLGradient (0..1.5). */
  ibl: number;
}

/** A placed thing: position, yaw (radians) and uniform scale. */
export interface Place {
  p: V3;
  ry?: number;
  /** Tilt around X applied before the yaw (e.g. -PI / 2 lays a wall-mounted asset flat, back down). */
  rx?: number;
  s?: number;
}

/** Kit definition: one per id, in `kits/<id>.ts` (see KITS-API.md). */
export interface KitDef {
  /** One line: what the scene is and what it contains. */
  desc: string;
  tags?: readonly string[];
  /** Default asset theme. */
  theme?: ThemeName;
  /** Default footprint [w, d] in metres. */
  size?: [number, number];
  /** Floats in space: no physics floor; a locomotion-only walkway collider when the kit adds one. */
  floating?: boolean;
  /** Spot name -> meaning (documentation; kitInfo lists them, buildKitScene warns when one is missing). */
  spots: Readonly<Record<string, string>>;
  /** Documented kit params (name -> description), read with k.param(key, fallback). */
  params?: Readonly<Record<string, string>>;
  build(k: KitCtx): void;
}

export type KitCatalog = Record<string, KitDef>;

/** Collision box (kit space): centre + full size. */
export interface SolidBox {
  size: V3;
  pos: V3;
  /** Also a static physics body (default true). */
  physics?: boolean;
}

// ------------------------------------------------------------------ helpers

const DENSITY: Record<string, number> = { minimal: 0.35, normal: 1, rich: 1.6 };

export function densityValue(d: KitDensity | undefined): number {
  if (d === undefined) return 1;
  if (typeof d === 'number') return Math.max(0.1, Math.min(2.5, d));
  return DENSITY[d] ?? 1;
}

const _m = new Matrix4();
const _q = new Quaternion();
const _e = new Euler();
const _s = new Vector3();
const _p = new Vector3();

function placeMatrix(pl: Place, out = new Matrix4()): Matrix4 {
  _q.setFromEuler(_e.set(pl.rx ?? 0, pl.ry ?? 0, 0, 'YXZ'));
  _s.setScalar(pl.s ?? 1);
  return out.compose(_p.set(pl.p[0], pl.p[1], pl.p[2]), _q, _s);
}

/** Vertical gradient sphere (seen from inside), fog-free. Cheap: 32 x 16 segments, vertex colours. */
export function gradientSky(radius: number, top: number, horizon: number, bottom: number, sharp = 1.6): Mesh {
  const g = new SphereGeometry(radius, 32, 16);
  g.deleteAttribute('uv');
  const p = g.getAttribute('position');
  const col = new Float32Array(p.count * 3);
  const ct = new Color(top);
  const ch = new Color(horizon);
  const cb = new Color(bottom);
  const c = new Color();
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / radius;
    if (y >= 0) c.copy(ch).lerp(ct, Math.pow(y, 1 / sharp));
    else c.copy(ch).lerp(cb, Math.min(1, -y * 4));
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new BufferAttribute(col, 3));
  const m = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false, depthWrite: false }));
  m.name = 'kit-sky';
  m.renderOrder = -10;
  m.frustumCulled = false;
  m.castShadow = false;
  m.receiveShadow = false;
  return m;
}

/** Star points on a sphere shell (fog-free, size in pixels). */
export function starPoints(count: number, radius: number, seed = 1, opts: { size?: number; colors?: number[]; minY?: number } = {}): Points {
  const r = rng(seed * 7 + 3);
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const palette = (opts.colors ?? [0xffffff, 0xdfe8ff, 0xfff1d6, 0xcfdcff]).map((h) => new Color(h));
  const minY = opts.minY ?? -1;
  for (let i = 0; i < count; i++) {
    let x = 0;
    let y = 0;
    let z = 0;
    do {
      x = r() * 2 - 1;
      y = r() * 2 - 1;
      z = r() * 2 - 1;
    } while (x * x + y * y + z * z > 1 || x * x + y * y + z * z < 0.05);
    const l = Math.hypot(x, y, z);
    if (y / l < minY) y = -y;
    pos[i * 3] = (x / l) * radius;
    pos[i * 3 + 1] = (y / l) * radius;
    pos[i * 3 + 2] = (z / l) * radius;
    const c = palette[i % palette.length].clone().multiplyScalar(0.45 + 0.55 * Math.pow(r(), 2));
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('color', new BufferAttribute(col, 3));
  const pts = new Points(g, new PointsMaterial({ size: opts.size ?? 2, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false }));
  pts.name = 'kit-stars';
  pts.frustumCulled = false;
  pts.renderOrder = -9;
  return pts;
}

/**
 * Tiled / planked floor as one geometry: boxes of `tile` (or [tx, tz]) with a seeded colour per tile from
 * `colors`, over a darker grout slab. Use with look 'vc.satin' (or 'vc.matte'). Origin centre, top at y = 0.
 */
export function tileFloor(
  w: number,
  d: number,
  o: { tile: number | [number, number]; colors: number[]; grout?: number; gap?: number; seed?: number; stagger?: boolean; jitter?: number; h?: number },
): BufferGeometry {
  const [tx, tz] = typeof o.tile === 'number' ? [o.tile, o.tile] : o.tile;
  const gap = o.gap ?? 0.006;
  const h = o.h ?? 0.012;
  const r = rng((o.seed ?? 3) * 131 + 7);
  const geos: BufferGeometry[] = [];
  const nz = Math.ceil(d / tz);
  const palette = o.colors.map((c) => new Color(c));
  for (let iz = 0; iz < nz; iz++) {
    const z0 = -d / 2 + iz * tz;
    const zl = Math.min(tz, d / 2 - z0);
    const off = o.stagger ? (iz % 2) * tx * 0.5 + (r() - 0.5) * tx * 0.3 : 0;
    let x0 = -w / 2 - (off > 0 ? tx - off : 0);
    while (x0 < w / 2) {
      const a = Math.max(x0, -w / 2);
      const b = Math.min(x0 + tx, w / 2);
      if (b - a > gap * 2) {
        const g = box(b - a - gap, h, zl - gap);
        g.translate((a + b) / 2, -h / 2 + (r() - 0.5) * (o.jitter ?? 0), z0 + zl / 2);
        const c = palette[Math.floor(r() * palette.length)].clone().multiplyScalar(0.94 + r() * 0.12);
        paint(g, () => c);
        geos.push(g);
      }
      x0 += tx;
    }
  }
  const grout = box(w, 0.02, d);
  grout.translate(0, -h - 0.005, 0);
  const gc = new Color(o.grout ?? 0x3a3a3a);
  paint(grout, () => gc);
  geos.push(grout);
  // merge (position, normal, color)
  let n = 0;
  for (const g of geos) n += (g.index ? g.index.count : g.getAttribute('position').count);
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  let k = 0;
  for (const g0 of geos) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    const p = g.getAttribute('position');
    const nn = g.getAttribute('normal');
    const c = g.getAttribute('color');
    for (let i = 0; i < p.count; i++, k++) {
      pos.set([p.getX(i), p.getY(i), p.getZ(i)], k * 3);
      nor.set([nn.getX(i), nn.getY(i), nn.getZ(i)], k * 3);
      col.set([c.getX(i), c.getY(i), c.getZ(i)], k * 3);
    }
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(pos, 3));
  out.setAttribute('normal', new BufferAttribute(nor, 3));
  out.setAttribute('color', new BufferAttribute(col, 3));
  return out;
}

// ------------------------------------------------------------------ KitCtx

/**
 * What a kit's build(k) receives. Everything is in kit space (see the file header).
 * Static geometry goes through `k.b` (merged per material = few draw calls); library assets through
 * `k.asset` (one-offs) or `k.instances` (repeats: one InstancedMesh per material).
 */
export class KitCtx {
  readonly id: string;
  readonly theme: ThemeName;
  readonly seed: number;
  /** Seeded random in [0, 1). */
  readonly rnd: () => number;
  /** Footprint width (x) and depth (z) in metres. */
  readonly w: number;
  readonly d: number;
  /** Density multiplier (minimal 0.35, normal 1, rich 1.6). */
  readonly density: number;
  /** Passthrough MR: build only the compact work footprint (no ground, walls, sky, backdrop, fog). */
  readonly mr: boolean;
  /** Time of day (dressSet({ time })): outdoor kits get a matching sky dome, sun, fill and haze after build(). */
  readonly time: KitTime;
  /** Everything visible goes under this group. */
  readonly root = new Group();
  /** Hand tools the kit placed as dressing (knives, smokers, hammers...): dressSet removes them unless keepTools. */
  readonly _tools: Object3D[] = [];
  /** Merged static geometry (kit space); built and added to root when the kit finishes. */
  readonly b = new B();
  /** Merged background geometry that receives but casts no shadow (walls, ceilings, far scenery). */
  readonly bg = new B();
  /** Invisible collision meshes (kit space). */
  readonly colliders = new Group();

  /** @internal */ readonly _spots: Record<string, Vector3 | Vector3[]> = {};
  /** @internal */ readonly _yaw: Record<string, number> = {};
  /** @internal */ _env: KitEnv = { sky: 0x9fc4e8, horizon: 0xdfe8ef, ground: 0x6b5f50, background: 0xcfdbe6, fog: null, ibl: 0.6 };
  /** @internal */ readonly _lights: Light[] = [];
  /** @internal */ _floor: { size: [number, number]; centre: [number, number]; y: number; physics: boolean } | null = null;
  /** @internal */ readonly _solids: SolidBox[] = [];
  /** @internal */ _ground?: Mesh;
  /** @internal */ _ceiling?: number;
  /** @internal */ readonly _anim: ((t: number) => void)[] = [];
  /** @internal */ _skyDome = false;
  /** @internal */ _stars = false;
  private readonly params: Record<string, unknown>;
  private surface: (x: number, z: number) => number = () => 0;

  constructor(id: string, o: { theme: ThemeName; seed: number; w: number; d: number; density: number; mr: boolean; params?: Record<string, unknown>; time?: KitTime }) {
    this.id = id;
    this.time = o.time === 'dusk' || o.time === 'night' ? o.time : 'day';
    this.theme = o.theme;
    this.seed = o.seed;
    this.rnd = rng(o.seed * 7919 + 101);
    this.w = o.w;
    this.d = o.d;
    this.density = o.density;
    this.mr = o.mr;
    this.params = o.params ?? {};
    this.root.name = `kit:${id}`;
    this.colliders.name = 'kit-colliders';
  }

  // ---- randomness and density

  /** Kit param from dressSet({ params }). */
  param<T>(key: string, fallback: T): T {
    return key in this.params ? (this.params[key] as T) : fallback;
  }
  /** Uniform random in [a, b). */
  range(a: number, b: number): number {
    return a + (b - a) * this.rnd();
  }
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.rnd() * arr.length) % arr.length];
  }
  chance(p: number): boolean {
    return this.rnd() < p;
  }
  /** A count scaled by density (rounded, at least `min`). */
  n(count: number, min = 0): number {
    return Math.max(min, Math.round(count * this.density));
  }
  /** Ground height at (x, z) (terrain kits; 0 elsewhere). */
  surfaceAt(x: number, z: number): number {
    return this.surface(x, z);
  }
  /** Same point dropped onto the ground. */
  onGround(x: number, z: number, lift = 0): V3 {
    return [x, this.surface(x, z) + lift, z];
  }

  // ---- geometry and assets

  /** Add geometry to the merged static mesh (one draw call per material). */
  geo(g: BufferGeometry, look: Look, tf?: Tf): this {
    this.b.add(g, look, tf);
    return this;
  }

  /** Add geometry to the merged background mesh (no shadow casting: walls, ceilings, distant scenery). */
  bgGeo(g: BufferGeometry, look: Look, tf?: Tf): this {
    this.bg.add(g, look, tf);
    return this;
  }

  /** Add any Object3D at a place (kit space). Returns it. */
  add<T extends Object3D>(obj: T, pl?: Place): T {
    if (pl) {
      obj.position.set(pl.p[0], pl.p[1], pl.p[2]);
      if (pl.ry || pl.rx) obj.rotation.set(pl.rx ?? 0, pl.ry ?? 0, 0, 'YXZ');
      if (pl.s !== undefined) obj.scale.multiplyScalar(pl.s);
    }
    this.root.add(obj);
    return obj;
  }

  /** Place one library asset (makeAsset with the kit theme). Unknown ids warn and return undefined. */
  asset(id: string, pl: Place, opts: AssetOptions = {}): Group | undefined {
    try {
      const a = makeAsset(id, { theme: this.theme, ...opts });
      if (assetDef(id)?.tool) this._tools.push(a);
      return this.add(a, pl);
    } catch (error) {
      console.warn(`[kit ${this.id}] asset "${id}" failed:`, (error as Error).message);
      return undefined;
    }
  }

  /**
   * Many copies of one asset as InstancedMesh (one draw call per material, whatever the count).
   * Named parts / anchors / states are not kept: use it for dressing (trees, rails, crates, seats).
   */
  instances(id: string, places: readonly Place[], opts: AssetOptions = {}): Group | undefined {
    if (!places.length) return undefined;
    let src: Group;
    try {
      src = makeAsset(id, { theme: this.theme, ...opts });
    } catch (error) {
      console.warn(`[kit ${this.id}] asset "${id}" failed:`, (error as Error).message);
      return undefined;
    }
    return this.add(instanceObject(src, places, `inst:${id}`));
  }

  /** A standalone (unmerged) mesh: water, screens, anything animated. */
  mesh(name: string, g: BufferGeometry, look: Look | Material, pl?: Place): Mesh {
    const mat = typeof look === 'object' && (look as Material).isMaterial ? (look as Material) : M(look as Look);
    const m = new Mesh(g, mat);
    m.name = name;
    m.castShadow = !mat.transparent;
    m.receiveShadow = true;
    return this.add(m, pl);
  }

  /**
   * A row of buildings / stalls along X with their fronts on the line z = `front`, facing +Z (facing 1) or -Z (-1).
   * Widths come from each asset's bounds; items cycle until x1 is reached. Returns the placed groups.
   */
  row(items: readonly { id: string; variant?: string; opts?: AssetOptions }[], o: { x0: number; x1: number; front: number; facing: 1 | -1; gap?: number; y?: number; seed?: number }): Group[] {
    const out: Group[] = [];
    let x = o.x0;
    let i = 0;
    const box = new Box3();
    while (x < o.x1 && i < 64) {
      const it = items[i % items.length];
      let g: Group;
      try {
        g = makeAsset(it.id, { theme: this.theme, variant: it.variant, seed: (o.seed ?? this.seed) * 31 + i, ...it.opts });
      } catch (error) {
        console.warn(`[kit ${this.id}] asset "${it.id}" failed:`, (error as Error).message);
        i++;
        continue;
      }
      g.updateMatrixWorld(true);
      box.setFromObject(g);
      const width = box.max.x - box.min.x;
      const z = o.facing === 1 ? o.front - box.max.z : o.front + box.max.z;
      g.position.set(o.facing === 1 ? x - box.min.x : x + box.max.x, o.y ?? 0, z);
      if (o.facing === -1) g.rotation.y = Math.PI;
      this.root.add(g);
      out.push(g);
      x += width + (o.gap ?? 0.1);
      i++;
    }
    return out;
  }

  /** Declare an indoor ceiling height (room shells set it; caves and tunnels call it). */
  ceiling(h: number): void {
    this._ceiling = h;
  }

  /** Register a per-frame animation (handle.update(t) / KitScene.animate(t) call it with seconds). */
  animate(fn: (t: number) => void): void {
    this._anim.push(fn);
  }

  // ---- spots

  /** Set a named spot (kit space). `yaw`: which way someone standing there faces (radians, 0 = +Z). */
  spot(name: string, p: V3, yaw?: number): Vector3 {
    const v = new Vector3(p[0], p[1], p[2]);
    this._spots[name] = v;
    if (yaw !== undefined) this._yaw[name] = yaw;
    return v;
  }
  /** Set a list spot (queue, seats, trail...). */
  spotList(name: string, ps: readonly V3[]): Vector3[] {
    const vs = ps.map((p) => new Vector3(p[0], p[1], p[2]));
    this._spots[name] = vs;
    return vs;
  }
  /** Yaw that faces from a towards b (for spot yaws and asset placement). */
  yawTo(a: V3, b: V3): number {
    return Math.atan2(b[0] - a[0], b[2] - a[2]);
  }
  /** Points on a straight queue line from `start` stepping by `step` (V3 per step). */
  line(start: V3, step: V3, n: number): V3[] {
    return Array.from({ length: n }, (_, i) => [start[0] + step[0] * i, start[1] + step[1] * i, start[2] + step[2] * i] as V3);
  }

  // ---- environment and lights

  /** Sky / fog / IBL colours (dressSet applies them to the world; MR ignores them). */
  env(e: Partial<KitEnv>): void {
    this._env = { ...this._env, ...e };
  }

  /** Hemisphere light (sky, ground, intensity). */
  hemi(sky: number, ground: number, intensity = 1): HemisphereLight {
    const h = new HemisphereLight(sky, ground, intensity);
    h.name = 'kit-hemi';
    this.root.add(h);
    this._lights.push(h);
    return h;
  }

  /** Key directional light with shadows fitted to `span` metres around `target`. */
  sun(color: number, intensity: number, dir: V3, o: { span?: number; target?: V3; shadow?: boolean } = {}): DirectionalLight {
    const span = o.span ?? Math.max(this.w, this.d) * 0.7;
    const t = o.target ?? [0, 0, 0];
    const l = new DirectionalLight(color, intensity);
    l.name = 'kit-key';
    const dv = new Vector3(...dir).normalize();
    l.position.set(t[0] + dv.x * span * 2, t[1] + dv.y * span * 2, t[2] + dv.z * span * 2);
    l.target.position.set(t[0], t[1], t[2]);
    if (o.shadow !== false) {
      l.castShadow = true;
      l.shadow.mapSize.set(2048, 2048);
      const c = l.shadow.camera;
      c.left = -span;
      c.right = span;
      c.top = span;
      c.bottom = -span;
      c.near = 0.1;
      c.far = span * 5;
      l.shadow.bias = -0.0004;
      l.shadow.normalBias = 0.03;
    }
    this.root.add(l);
    this.root.add(l.target);
    this._lights.push(l);
    return l;
  }

  /** Point light (lamps, lanterns, screens). Kits should keep to about 6. */
  lamp(p: V3, color: number, intensity: number, distance = 8, decay = 2): PointLight {
    const l = new PointLight(color, intensity, distance, decay);
    l.name = 'kit-lamp';
    l.position.set(p[0], p[1], p[2]);
    this.root.add(l);
    this._lights.push(l);
    return l;
  }

  // ---- ground, walls, backdrop

  /** Floor collider (kit space): physics box + locomotion slab. Ground helpers call it for you. */
  floor(w = this.w, d = this.d, centre: [number, number] = [0, 0], o: { y?: number; physics?: boolean } = {}): void {
    this._floor = { size: [w, d], centre, y: o.y ?? 0, physics: o.physics ?? true };
  }

  /** Invisible collision box (walls, counters the player should not walk through). */
  solid(size: V3, pos: V3, physics = true): void {
    this._solids.push({ size, pos, physics });
  }

  /** Flat ground: a slab of `look` (or a tileFloor geometry with a vc look), centred at `centre` [x, z]. Registers the floor collider. */
  flatGround(look: Look, w = this.w, d = this.d, g?: BufferGeometry, centre: [number, number] = [0, 0]): Mesh | undefined {
    if (this.mr) return undefined;
    const geo = g ?? new BoxGeometry(w, 0.04, d).translate(0, -0.02, 0);
    const m = this.mesh('kit-ground', geo, look, { p: [centre[0], 0, centre[1]] });
    m.castShadow = false;
    this._ground = m;
    this.floor(w, d, centre);
    return m;
  }

  /**
   * Terrain ground (low-poly heightfield with colour patches, see parts/nature terrain). Keeps a flat play
   * area of `flatRadius` around the origin; k.surfaceAt follows it. Locomotion walks the real surface.
   */
  terrain(o: TerrainOpts): Mesh | undefined {
    if (this.mr) return undefined;
    const tb = new B();
    const info = terrain(tb, o);
    this.surface = info.surfaceAt;
    const g = tb.p.build({});
    const mesh = g.children.find((c) => (c as Mesh).isMesh) as Mesh | undefined;
    if (!mesh) return undefined;
    mesh.name = 'kit-ground';
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    this.root.add(mesh);
    this._ground = mesh;
    const [W, D] = typeof o.size === 'number' ? [o.size, o.size] : o.size;
    // locomotion follows the relief: an invisible copy of the terrain in the collider group
    const walk = new Mesh(mesh.geometry, new MeshBasicMaterial({ visible: false }));
    walk.name = 'kit-walk-surface';
    this.colliders.add(walk);
    this.floor(Math.min(W, this.w * 1.5), Math.min(D, this.d * 1.5));
    return mesh;
  }

  /**
   * Room shell: floor (look or tileFloor geometry), four walls with a skirting board, optional wainscot band
   * and ceiling; solid colliders on every wall. Walls face inward. Skipped in MR.
   */
  shell(o: {
    h: number;
    wall: Look;
    floor: Look;
    floorGeo?: BufferGeometry;
    ceiling?: Look | false;
    skirting?: Look;
    wainscot?: { look: Look; h: number };
    w?: number;
    d?: number;
    t?: number;
  }): void {
    if (this.mr) return;
    const w = o.w ?? this.w;
    const d = o.d ?? this.d;
    const t = o.t ?? 0.15;
    const h = o.h;
    if (o.ceiling !== false) this._ceiling = h;
    this.flatGround(o.floor, w, d, o.floorGeo);
    const walls: [V3, V3][] = [
      [[w + 2 * t, h, t], [0, h / 2, -d / 2 - t / 2]],
      [[w + 2 * t, h, t], [0, h / 2, d / 2 + t / 2]],
      [[t, h, d], [-w / 2 - t / 2, h / 2, 0]],
      [[t, h, d], [w / 2 + t / 2, h / 2, 0]],
    ];
    for (const [s, p] of walls) {
      this.bgGeo(new BoxGeometry(s[0], s[1], s[2]), o.wall, { p });
      this.solid(s, p);
    }
    const ring = (hh: number, y: number, depth: number, look: Look) => {
      this.bgGeo(new BoxGeometry(w, hh, depth), look, { p: [0, y, -d / 2 + depth / 2] });
      this.bgGeo(new BoxGeometry(w, hh, depth), look, { p: [0, y, d / 2 - depth / 2] });
      this.bgGeo(new BoxGeometry(depth, hh, d - 2 * depth), look, { p: [-w / 2 + depth / 2, y, 0] });
      this.bgGeo(new BoxGeometry(depth, hh, d - 2 * depth), look, { p: [w / 2 - depth / 2, y, 0] });
    };
    if (o.wainscot) {
      ring(o.wainscot.h, o.wainscot.h / 2, 0.02, o.wainscot.look);
      ring(0.04, o.wainscot.h, 0.035, o.skirting ?? o.wainscot.look);
    }
    ring(0.12, 0.06, 0.03, o.skirting ?? 'paint.white');
    if (o.ceiling !== false) {
      this.bgGeo(new BoxGeometry(w + 2 * t, 0.1, d + 2 * t), o.ceiling ?? 'paint.white', { p: [0, h + 0.05, 0] });
    }
  }

  /** Gradient sky sphere (outdoor kits; skipped in MR). Also sets env sky / horizon / background. */
  sky(top: number, horizon: number, bottom: number, radius = 150): Mesh | undefined {
    if (this.time !== 'day') [top, horizon, bottom] = TIME_LOOK[this.time].sky;
    this.env({ sky: top, horizon, background: horizon });
    if (this.mr) return undefined;
    return this.add(gradientSky(radius, top, horizon, bottom));
  }

  /** Stars on a far shell (space / night kits; skipped in MR). */
  stars(count: number, radius = 140, o: { size?: number; minY?: number } = {}): Points | undefined {
    if (this.mr) return undefined;
    this._stars = true;
    return this.add(starPoints(count, radius, this.seed, o));
  }

  /** Library backdrop assets (skyDome / horizonRing / mountain...) placed far away; skipped in MR. */
  backdrop(id: string, pl: Place, opts: AssetOptions = {}): Group | undefined {
    if (this.mr) return undefined;
    if (id === 'skyDome') {
      this._skyDome = true;
      // A daytime dome follows the requested time of day (a sunset or night dome stays as the kit chose it).
      if (this.time !== 'day' && (opts.variant ?? 'day') === 'day') opts = { ...opts, variant: this.time === 'night' ? 'night' : 'sunset' };
    }
    const g = this.asset(id, pl, { ao: false, ...opts });
    g?.traverse((o) => {
      const m = o as Mesh;
      if (m.isMesh) {
        m.castShadow = false;
        m.receiveShadow = false;
      }
    });
    return g;
  }
}

// ------------------------------------------------------------------ time of day

/** Outdoor looks for KitOptions.time: gradient sky (top, horizon, bottom), env, sun and fill. */
const TIME_LOOK: Record<'dusk' | 'night', {
  sky: [number, number, number];
  env: Omit<KitEnv, 'fog'> & { fog: { color: number; near: number; far: number } };
  sun: { color: number; max: number; dir: V3 | null };
  hemi: { sky: number; ground: number; max: number };
}> = {
  dusk: {
    sky: [0x2c3a78, 0xf2955f, 0x2a2430],
    env: { sky: 0x34407e, horizon: 0xf09a66, ground: 0x2c2620, background: 0x5a4a6e, ibl: 0.42, fog: { color: 0x8c6a78, near: 22, far: 95 } },
    // Low warm sun from the side: long shadows and a lit horizon.
    sun: { color: 0xffa45c, max: 1.25, dir: [0.75, 0.32, -0.5] },
    hemi: { sky: 0x6a6aa8, ground: 0x3a2c2a, max: 0.5 },
  },
  night: {
    sky: [0x050a1e, 0x1a2648, 0x070910],
    env: { sky: 0x070d24, horizon: 0x1c2a4c, ground: 0x0a0b10, background: 0x070b18, ibl: 0.2, fog: { color: 0x0e1426, near: 18, far: 80 } },
    sun: { color: 0x9fb4ff, max: 0.35, dir: null },
    hemi: { sky: 0x22305a, ground: 0x0a0a12, max: 0.28 },
  },
};

/**
 * Re-light a built outdoor kit for its time of day (called by buildKitScene after build()). Lights only ever get
 * dimmer (a kit that is already dark stays dark); lamps (k.lamp) are left alone, so lit lanterns read at night.
 */
export function applyTimeOfDay(k: KitCtx): void {
  if (k.time === 'day' || k.mr || k._ceiling !== undefined) return;
  const look = TIME_LOOK[k.time];
  k.env({ ...look.env, fog: k._env.fog ? { ...look.env.fog, near: Math.min(look.env.fog.near, k._env.fog.near), far: Math.min(look.env.fog.far, k._env.fog.far) } : look.env.fog });
  for (const light of k._lights) {
    if ((light as DirectionalLight).isDirectionalLight) {
      const sun = light as DirectionalLight;
      sun.color.setHex(look.sun.color);
      sun.intensity = Math.min(sun.intensity, look.sun.max);
      if (look.sun.dir) {
        const target = sun.target.position;
        const reach = sun.position.distanceTo(target);
        sun.position.copy(target).addScaledVector(new Vector3(...look.sun.dir).normalize(), reach);
      }
    } else if ((light as HemisphereLight).isHemisphereLight) {
      const hemi = light as HemisphereLight;
      hemi.color.setHex(look.hemi.sky);
      hemi.groundColor.setHex(look.hemi.ground);
      hemi.intensity = Math.min(hemi.intensity, look.hemi.max);
    }
  }
  if (k.time === 'night' && !k._skyDome && !k._stars) k.stars(Math.round(600 * Math.max(0.5, k.density)));
}

/** Turn a built object into instanced copies (one InstancedMesh per mesh). Exported for kit authors. */
export function instanceObject(src: Object3D, places: readonly Place[], name = 'instances'): Group {
  const out = new Group();
  out.name = name;
  src.updateMatrixWorld(true);
  const pm = new Matrix4();
  src.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh || !m.visible || m.name === 'hit') return;
    let vis = true;
    for (let p: Object3D | null = m; p; p = p.parent) if (!p.visible) vis = false;
    if (!vis) return;
    const im = new InstancedMesh(m.geometry, m.material, places.length);
    im.name = m.name || name;
    im.castShadow = m.castShadow;
    im.receiveShadow = m.receiveShadow;
    places.forEach((pl, i) => {
      placeMatrix(pl, pm);
      im.setMatrixAt(i, _m.multiplyMatrices(pm, m.matrixWorld));
    });
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    out.add(im);
  });
  return out;
}
