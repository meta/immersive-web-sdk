/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * SCENE KITS: one call replaces the grey void with a themed, lit, walkable setting dressed with library assets,
 * and returns named activity spots for the game code.
 *
 *   const set = dressSet(world, 'dentalSurgery');
 *   tool.position.copy(set.spots.work);            // the activity object on the work surface
 *   patient.position.copy(set.spots.chair);        // kit-specific spots
 *   panel at set.spots.ui; customers at set.spots.customer / set.spots.queue[i]
 *
 * buildKitScene(id, opts) is the world-free half (node, galleries, tests); dressSet adds it to a World:
 * scaffold cleared, colliders (static physics floor + LocomotionEnvironment), sky / fog / IBL, player start.
 * Kits live one per file in kits/<id>.ts and are listed in kits/categories.ts (see KITS-API.md).
 */

import {
  BoxGeometry,
  Color,
  createSystem,
  DomeGradient,
  type Entity,
  Fog,
  Group,
  IBLGradient,
  LocomotionEnvironment,
  LocomotionSystem,
  type Light,
  type Material,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  PhysicsBody,
  PhysicsShape,
  PhysicsShapeType,
  PhysicsState,
  Quaternion,
  Vector3,
  type World,
} from '@iwsdk/core';
import { type V3 } from './core.js';
import { getTheme, safeMaterialNames } from './look.js';
import { applyTimeOfDay, densityValue, KitCtx, type KitCatalog, type KitDef, type KitEnv, type KitOptions, type KitSpots, type SolidBox } from './kit-ctx.js';
import { KIT_FILES } from './kits/categories.js';
import { floorKind, floorOverlay } from '../kit/floor.js';

export type { KitCatalog, KitDef, KitDensity, KitEnv, KitOptions, KitSpots, KitTime, Place, SolidBox } from './kit-ctx.js';
export { gradientSky, instanceObject, KitCtx, starPoints, tileFloor } from './kit-ctx.js';

// ------------------------------------------------------------------ registry

const KITS = new Map<string, KitDef>();

/** Register (or replace) a kit. */
export function defineKit(id: string, def: KitDef): void {
  if (KITS.has(id) && KITS.get(id) !== def) console.warn(`defineKit: "${id}" is defined twice; the later definition wins`);
  KITS.set(id, def);
}

/** Register every kit of a catalog (a kit file's export). */
export function defineKits(catalog: KitCatalog): void {
  for (const [id, def] of Object.entries(catalog)) defineKit(id, def);
}

export interface KitInfo {
  id: string;
  desc: string;
  tags: string[];
  theme: string;
  size: [number, number];
  floating: boolean;
  spots: Record<string, string>;
  params: Record<string, string>;
  /** One-line summary for docs and planners. */
  line: string;
}

/** Kit ids, optionally filtered by a search word (id, description, tags). */
export function listKits(filter?: string): string[] {
  const ids = [...KITS.keys()];
  if (!filter) return ids;
  const q = filter.toLowerCase();
  return ids.filter((id) => {
    const d = KITS.get(id)!;
    return id.toLowerCase().includes(q) || d.desc.toLowerCase().includes(q) || (d.tags ?? []).some((t) => t.toLowerCase().includes(q));
  });
}

/** Description, default size and theme, spot names (with meanings) and params of a kit. */
export function kitInfo(id: string): KitInfo {
  const d = requireKit(id);
  const size = d.size ?? [10, 10];
  const spots = { ...d.spots };
  return {
    id,
    desc: d.desc,
    tags: [...(d.tags ?? [])],
    theme: d.theme ?? 'casual',
    size,
    floating: !!d.floating,
    spots,
    params: { ...(d.params ?? {}) },
    line: `${id}: ${d.desc} (${size[0]}x${size[1]} m${d.floating ? ', floating' : ''}); spots ${Object.keys(spots).join(', ')}`,
  };
}

function requireKit(id: string): KitDef {
  const d = KITS.get(id);
  if (!d) throw new Error(`dressSet: unknown kit "${id}". Known: ${[...KITS.keys()].join(', ')}`);
  return d;
}

// ------------------------------------------------------------------ world-free build

/** The world-free result of a kit (kit space unless `at` / `facing` were given, then world space). */
export interface KitScene {
  id: string;
  /** Visible scene (lights included). */
  root: Group;
  spots: KitSpots;
  /** Yaw (radians, 0 = facing +Z) for spots that have a facing (customer, chair...). */
  spotYaw: Record<string, number>;
  ground?: Mesh;
  /** Ceiling height of indoor kits (undefined outdoors). */
  ceiling?: number;
  env: KitEnv;
  lights: Light[];
  /** Floor collider in kit space (null: none). */
  floor: { size: [number, number]; centre: [number, number]; y: number; physics: boolean } | null;
  solids: SolidBox[];
  /** Invisible collision meshes (child of root): floor slab, walls, walkable terrain. */
  colliders: Group;
  /** Hand-tool assets placed as dressing (removed by dressSet unless keepTools). */
  tools: Object3D[];
  /** Advance animations (water, flicker) to t seconds. */
  animate(t: number): void;
  /** Free geometry (materials are shared look materials and stay cached). */
  dispose(): void;
}

function toV3(v: Vector3 | V3 | undefined): Vector3 {
  if (!v) return new Vector3();
  return v instanceof Vector3 ? v.clone() : new Vector3(v[0], v[1], v[2]);
}

/** Build a kit without a World (gallery, node tests). Lights are inside root; apply env yourself. */
export function buildKitScene(kitId: string, opts: KitOptions = {}): KitScene {
  const def = requireKit(kitId);
  const [w, d] = typeof opts.size === 'number' ? [opts.size, opts.size] : (opts.size ?? def.size ?? [10, 10]);
  const theme = opts.theme ?? def.theme ?? getTheme();
  const k = new KitCtx(kitId, { theme, seed: opts.seed ?? 1, w, d, density: densityValue(opts.density ?? (opts.mr ? 'minimal' : undefined)), mr: !!opts.mr, params: opts.params, time: opts.time });
  def.build(k);
  // v94: dusk / night re-light outdoor kits (sky dome variant, sun, fill, haze); 'day' keeps the kit as authored.
  applyTimeOfDay(k);
  // merged static geometry
  const merged = k.b.p.build({});
  merged.name = 'kit-static';
  k.root.add(merged);
  const bg = k.bg.p.build({});
  bg.name = 'kit-shell';
  bg.traverse((o) => {
    o.castShadow = false;
  });
  k.root.add(bg);
  if (def.floating && k._floor) k._floor.physics = false;
  // v96: the surface the request names over the play area (opts.ground), above the kit's ground markings.
  if (opts.ground && !k.mr && !def.floating) {
    const kind = floorKind(String(opts.ground));
    if (kind) {
      const fl = k._floor;
      const paving = floorOverlay(kind, fl?.size[0] ?? w, fl?.size[1] ?? d, fl?.centre ?? [0, 0], (fl?.y ?? 0) + 0.013);
      k.root.add(paving);
    } else console.warn(`[kit ${kitId}] unknown ground "${opts.ground}": keeping the kit's own ground`);
  }
  if (opts.floor === false || k.mr) k._floor = null;
  // collision meshes: floor slab + solids (invisible; LocomotionEnvironment merges every mesh under it)
  const hidden = new MeshBasicMaterial({ visible: false });
  if (k._floor) {
    const f = k._floor;
    const slab = new Mesh(new BoxGeometry(f.size[0], 0.2, f.size[1]), hidden);
    slab.position.set(f.centre[0], f.y - 0.1, f.centre[1]);
    slab.name = 'kit-floor-slab';
    k.colliders.add(slab);
  }
  if (!k.mr) {
    for (const s of k._solids) {
      const m = new Mesh(new BoxGeometry(s.size[0], s.size[1], s.size[2]), hidden);
      m.position.set(s.pos[0], s.pos[1], s.pos[2]);
      m.name = 'kit-solid';
      k.colliders.add(m);
    }
  }
  if (k.mr) k.colliders.clear();
  k.root.add(k.colliders);
  // spots: defaults so game code never gets undefined
  const sp = k._spots;
  const v = (name: string, fb: V3) => (sp[name] instanceof Vector3 ? (sp[name] as Vector3) : new Vector3(...fb));
  const spots = { ...sp } as KitSpots;
  spots.player = v('player', [0, 0, d * 0.3]);
  spots.work = v('work', [0, 0.9, spots.player.z - 1]);
  spots.customer = v('customer', [0, 0, spots.work.z - 1]);
  spots.ui = v('ui', [-0.8, 1.45, spots.player.z - 1.3]);
  spots.queue = Array.isArray(sp.queue) ? (sp.queue as Vector3[]) : [1, 2, 3].map((i) => spots.customer.clone().add(new Vector3(0, 0, -0.9 * i)));
  if (!k.mr) for (const name of Object.keys(def.spots)) if (!(name in spots)) console.warn(`[kit ${kitId}] declared spot "${name}" was not set`);
  // Kit code builds some materials itself: keep every name a GLSL identifier (see shaderSafeName in look.ts).
  safeMaterialNames(k.root);
  // shadows: everything static receives, props cast
  k.root.traverse((o) => {
    const m = o as Mesh;
    if (m.isMesh && m.name !== 'kit-sky') m.receiveShadow = true;
  });
  // optional world transform
  const at = toV3(opts.at);
  const facing = opts.facing ?? 0;
  k.root.position.copy(at);
  k.root.rotation.y = facing;
  k.root.updateMatrixWorld(true);
  if (opts.at || facing) {
    for (const [name, val] of Object.entries(spots)) {
      if (Array.isArray(val)) spots[name] = val.map((p) => p.clone().applyMatrix4(k.root.matrixWorld));
      else spots[name] = (val as Vector3).clone().applyMatrix4(k.root.matrixWorld);
    }
    for (const name of Object.keys(k._yaw)) k._yaw[name] += facing;
  }
  const anim = k._anim;
  return {
    id: kitId,
    root: k.root,
    spots,
    spotYaw: { ...k._yaw },
    ground: k._ground,
    ceiling: k._ceiling,
    env: { ...k._env },
    lights: [...k._lights],
    floor: k._floor,
    solids: k.mr ? [] : [...k._solids],
    colliders: k.colliders,
    tools: [...k._tools],
    animate(t: number) {
      for (const fn of anim) fn(t);
    },
    dispose() {
      k.root.traverse((o) => {
        const m = o as Object3D & { geometry?: { dispose(): void }; isInstancedMesh?: boolean; dispose?: () => void };
        m.geometry?.dispose();
        if (m.isInstancedMesh) m.dispose?.();
      });
      hidden.dispose();
    },
  };
}

// ------------------------------------------------------------------ world

/** What dressSet returns. */
export interface KitHandle {
  id: string;
  /** Root Object3D (everything visible; at `at`, rotated by `facing`). */
  root: Group;
  /** Activity spots in world space. */
  spots: KitSpots;
  /** Facing (world yaw, radians) of spots that have one: turn an NPC with `npc.rotation.y = set.spotYaw.customer`. */
  spotYaw: Record<string, number>;
  /** Visible ground mesh (undefined in MR and for floating kits without a deck). */
  ground?: Mesh;
  /** Root entity. */
  entity: Entity;
  /** Entity carrying LocomotionEnvironment (undefined without colliders). */
  collider?: Entity;
  env: KitEnv;
  /** Call from a system's update with elapsed seconds (water waves, flicker). Optional. */
  update(t: number): void;
  /** Remove the set (colliders, physics, fog) and free geometry. */
  dispose(): void;
}

/** Scaffold demo nodes removed by dressSet (same list as room.clearScaffold). */
const SCAFFOLD_NODES = ['studio-floor', 'stage', 'grab-plinth', 'select-plinth', 'spin-plinth', 'robot', 'welcome-panel', 'gallery-set', 'sideboard-set'];

function removeSceneNode(world: World, id: string): void {
  const w = world as unknown as { getSceneObject?: (id: string) => Object3D | undefined; entityManager: { getEntityByIndex(i: number): Entity | undefined } };
  const object = w.getSceneObject?.(id);
  if (!object) return;
  const entities: Entity[] = [];
  object.traverse((o) => {
    const idx = (o as Object3D & { entityIdx?: number }).entityIdx;
    if (typeof idx !== 'number') return;
    const e = w.entityManager.getEntityByIndex(idx);
    if (e && e.active !== false && !entities.includes(e)) entities.push(e);
  });
  if (!entities.length) {
    object.visible = false;
    return;
  }
  for (const e of entities.reverse()) {
    try {
      e.dispose({ disposeResources: false });
    } catch {
      if (e.object3D) e.object3D.visible = false;
    }
  }
}

function rgba(c: number): [number, number, number, number] {
  return [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255, 1];
}

function applyEnv(world: World, env: KitEnv): void {
  const scene = world.scene as unknown as { background: unknown; fog: unknown };
  scene.background = new Color(env.background);
  scene.fog = env.fog ? new Fog(env.fog.color, env.fog.near, env.fog.far) : null;
  const level = world.activeLevel?.value;
  if (!level) return;
  try {
    const sky = rgba(env.sky);
    const eq = rgba(env.horizon);
    const gr = rgba(env.ground);
    if (level.hasComponent(DomeGradient)) {
      level.getVectorView(DomeGradient, 'sky').set(sky);
      level.getVectorView(DomeGradient, 'equator').set(eq);
      level.getVectorView(DomeGradient, 'ground').set(gr);
      level.setValue(DomeGradient, 'intensity', 1);
    } else level.addComponent(DomeGradient, { sky, equator: eq, ground: gr });
    if (level.hasComponent(IBLGradient)) {
      level.getVectorView(IBLGradient, 'sky').set(sky);
      level.getVectorView(IBLGradient, 'equator').set(eq);
      level.getVectorView(IBLGradient, 'ground').set(gr);
      level.setValue(IBLGradient, 'intensity', env.ibl);
    } else level.addComponent(IBLGradient, { sky, equator: eq, ground: gr, intensity: env.ibl });
  } catch (error) {
    console.warn('[kit] could not set the sky colours:', error);
  }
}

/**
 * Dress the scene with a kit: ground + backdrop (or walls), set dressing, lights, colliders and spots.
 * Options: theme, size, seed, at, facing, density ('minimal' | 'normal' | 'rich' | number), floor (default true),
 * mr (passthrough: only a compact work footprint, no floor / walls / sky), params, time ('day' | 'dusk' | 'night':
 * re-lights an outdoor kit for the request's time of day), ground ('stone', 'cobblestone', 'wood', 'sand', ...: paves
 * the play area with the surface the request names), plus
 * placePlayer (default true: move the player to spots.player facing spots.work), clearScaffold (default true),
 * replaceSceneLights (default true outside MR).
 */
export function dressSet(
  world: World,
  kitId: string,
  opts: KitOptions & { placePlayer?: boolean; clearScaffold?: boolean; replaceSceneLights?: boolean; keepTools?: boolean } = {},
): KitHandle {
  const mr = !!opts.mr;
  if (opts.clearScaffold !== false) {
    for (const id of SCAFFOLD_NODES) removeSceneNode(world, id);
    // The scaffold scene can finish loading after setup: sweep its demo nodes again.
    for (const ms of [250, 800, 2000, 5000]) setTimeout(() => SCAFFOLD_NODES.forEach((id) => removeSceneNode(world, id)), ms);
  }
  if (opts.replaceSceneLights ?? !mr) for (const id of ['key-light', 'fill-light']) removeSceneNode(world, id);
  const ks = buildKitScene(kitId, opts);
  const root = ks.root;
  // Decorative copies of hand tools (a knife beside the frame, a smoker on the bench) look exactly like the app's own
  // interactive tools and soak up the player's clicks (round 17 beekeeper got stuck on a decoy knife). Drop them.
  if (!opts.keepTools) for (const t of ks.tools) t.removeFromParent();
  const entity = world.createTransformEntity(root);
  let collider: Entity | undefined;
  const extra: Entity[] = [];
  if (!mr && ks.colliders.children.length) {
    collider = world.createTransformEntity(ks.colliders, { parent: entity });
    root.updateMatrixWorld(true);
    collider.addComponent(LocomotionEnvironment, { type: 'static' });
  }
  // static physics: top-level entities with world transforms (bodies under a moved parent do not follow it)
  const physBox = (size: V3, local: V3) => {
    const m = new Mesh(new BoxGeometry(size[0], size[1], size[2]), new MeshBasicMaterial({ visible: false }));
    m.name = 'kit-physics';
    m.position.set(local[0], local[1], local[2]).applyMatrix4(root.matrixWorld);
    m.quaternion.copy(root.quaternion);
    const e = world.createTransformEntity(m);
    e.addComponent(PhysicsShape, { shape: PhysicsShapeType.Box, dimensions: [size[0], size[1], size[2]], friction: 0.8, restitution: 0.2 });
    e.addComponent(PhysicsBody, { state: PhysicsState.Static });
    extra.push(e);
  };
  root.updateMatrixWorld(true);
  if (!mr && ks.floor?.physics) physBox([ks.floor.size[0], 0.2, ks.floor.size[1]], [ks.floor.centre[0], ks.floor.y - 0.1, ks.floor.centre[1]]);
  if (!mr) for (const s of ks.solids) if (s.physics !== false) physBox(s.size, s.pos);
  // v94: moving parts with collision boxes (windmill sails) get kinematic bodies that turn with them.
  const moving = kinematicColliders(world, root);
  if (!mr) applyEnv(world, ks.env);
  if (opts.placePlayer !== false) {
    const start = ks.spots.player.clone();
    const loco = world.getSystem(LocomotionSystem);
    if (loco) loco.setPlayerPosition(start);
    else world.player.position.copy(start);
    const dx = ks.spots.work.x - start.x;
    const dz = ks.spots.work.z - start.z;
    world.player.rotation.y = Math.hypot(dx, dz) > 0.1 ? Math.atan2(-dx, -dz) : (opts.facing ?? 0);
  }
  return {
    id: kitId,
    root,
    spots: ks.spots,
    spotYaw: ks.spotYaw,
    ground: ks.ground,
    entity,
    collider,
    env: ks.env,
    update: (t) => ks.animate(t),
    dispose() {
      moving.dispose();
      try {
        for (const e of extra) if (e.active !== false) e.dispose({ disposeResources: true });
        if (collider && collider.active !== false) collider.dispose({ disposeResources: true });
        if (entity.active !== false) entity.dispose({ disposeResources: false });
      } catch (error) {
        console.warn('[kit] dispose failed:', error);
      }
      ks.dispose();
      if (!mr) (world.scene as unknown as { fog: unknown }).fog = null;
    },
  };
}

// ------------------------------------------------------------------ moving colliders

interface Follower {
  marker: Object3D;
  holder: Object3D;
}
const FOLLOWERS = new Set<Follower>();
const _fp = new Vector3();
const _fq = new Quaternion();
const _fs = new Vector3();

/**
 * Keeps kinematic collider bodies on the moving parts they belong to (IWSDK moves a kinematic body to its Object3D's
 * world pose every frame). Registered once per world by kinematicColliders().
 */
export class KinematicColliderSystem extends createSystem({}) {
  update(): void {
    for (const f of FOLLOWERS) {
      f.marker.updateWorldMatrix(true, false);
      f.marker.matrixWorld.decompose(_fp, _fq, _fs);
      f.holder.position.copy(_fp);
      f.holder.quaternion.copy(_fq);
    }
  }
}

/** What kinematicColliders returns. */
export interface MovingColliders {
  /** One kinematic body per collision box. */
  entities: Entity[];
  /** Remove the bodies (dressSet's dispose() calls it). */
  dispose(): void;
}

/**
 * Physics for the moving parts of assets under `root`: every collision box an asset declares on a moving part
 * (P.collider, e.g. the four sails of miniGolfWindmill / miniGolfObstacle 'windmill') becomes a kinematic box body
 * that follows the part, whoever turns it (set.update(t), setAssetState, game code). dressSet does this for its kit;
 * call it yourself for a standalone makeAsset windmill once it is in the scene:
 *   const mill = makeAsset('miniGolfObstacle', { variant: 'windmill' }); world.createTransformEntity(mill);
 *   kinematicColliders(world, mill);
 * Without it the sails were visual only and never blocked a ball (Muse benchmark desk mini golf, both runs).
 */
export function kinematicColliders(world: World, root: Object3D, opts: { restitution?: number; friction?: number } = {}): MovingColliders {
  const markers: Object3D[] = [];
  root.traverse((o) => {
    if (Array.isArray(o.userData?.collider)) markers.push(o);
  });
  const entities: Entity[] = [];
  const mine: Follower[] = [];
  if (markers.length) {
    const w = world as unknown as { getSystem?: (s: unknown) => unknown; registerSystem?: (s: unknown) => unknown };
    if (w.registerSystem && !w.getSystem?.(KinematicColliderSystem)) w.registerSystem(KinematicColliderSystem);
    root.updateMatrixWorld(true);
    for (const marker of markers) {
      const [sx, sy, sz] = marker.userData.collider as [number, number, number];
      marker.matrixWorld.decompose(_fp, _fq, _fs);
      const holder = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ visible: false }));
      holder.name = 'kit-moving-collider';
      holder.position.copy(_fp);
      holder.quaternion.copy(_fq);
      const e = world.createTransformEntity(holder);
      e.addComponent(PhysicsShape, {
        shape: PhysicsShapeType.Box,
        dimensions: [sx * Math.abs(_fs.x), sy * Math.abs(_fs.y), sz * Math.abs(_fs.z)],
        restitution: opts.restitution ?? 0.5,
        friction: opts.friction ?? 0.3,
      });
      e.addComponent(PhysicsBody, { state: PhysicsState.Kinematic });
      entities.push(e);
      const f = { marker, holder };
      FOLLOWERS.add(f);
      mine.push(f);
    }
  }
  return {
    entities,
    dispose() {
      for (const f of mine) FOLLOWERS.delete(f);
      for (const e of entities) {
        try {
          if (e.active !== false) e.dispose({ disposeResources: true });
        } catch (error) {
          console.warn('[kit] moving collider dispose failed:', error);
        }
      }
    },
  };
}

/** Materials a kit scene uses (for debugging / custom disposal). */
export function kitMaterials(scene: KitScene): Set<Material> {
  const s = new Set<Material>();
  scene.root.traverse((o) => {
    const m = (o as Mesh).material;
    for (const x of [m].flat()) if (x) s.add(x as Material);
  });
  return s;
}

// built-in kits (one file per kit, listed in kits/categories.ts); a missing export is skipped, not fatal
KIT_FILES.forEach((catalog, i) => {
  if (catalog && typeof catalog === 'object') defineKits(catalog);
  else console.warn(`kits: catalog #${i} in kits/categories.ts is missing (check its export name)`);
});
