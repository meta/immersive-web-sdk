/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  Box3,
  createComponent,
  createSystem,
  DistanceGrabbable,
  Entity,
  MovementMode,
  Object3D,
  Quaternion,
  Grabbed,
  OneHandGrabbable,
  PhysicsBody,
  PhysicsManipulation,
  PhysicsShape,
  PhysicsShapeType,
  PhysicsState,
  PhysicsSystem,
  Types,
  Vector3,
} from '@iwsdk/core';
import { playCue } from '../kit/sfx.js';
import { firstTagged } from '../kit/tags.js';

/** Remembers where an object started so `resetToys()` can put it back. */
export const Resettable = createComponent(
  'Resettable',
  {
    position: { type: Types.Vec3, default: [0, 0, 0] },
    quaternion: { type: Types.Vec4, default: [0, 0, 0, 1] },
    captured: { type: Types.Boolean, default: false },
  },
  'Start pose restored by resetToys().',
);

/** Marks an object created by the dispenser. */
export const Toy = createComponent(
  'Toy',
  { kind: { type: Types.String, default: '' } },
  'Dispensed physics toy.',
);

export interface ToyDefinition {
  create(): Object3D;
  shape?: (typeof PhysicsShapeType)[keyof typeof PhysicsShapeType];
  /** Shape dimensions, see PhysicsShape. Omit for Auto. */
  dimensions?: [number, number, number];
  density?: number;
  restitution?: number;
  friction?: number;
  /** Slows sliding/flying (default 0.1). */
  linearDamping?: number;
  /** Stops balls rolling forever on the floor (default 0.6). */
  angularDamping?: number;
  /**
   * 'distance' (default): the ray pulls the toy to the hand (DistanceGrabbable MoveTowardsTarget).
   * 'near': grab it where it is with a squeeze or pinch (OneHandGrabbable). One grab type per toy:
   * core keeps a single grab handle per entity, so adding both left only the last one working.
   */
  grab?: 'distance' | 'near';
}

const toys = new Map<string, ToyDefinition>();
let systemRef: ToyBoxSystem | null = null;
let maxToys = 40;
/**
 * Free-flying toys are capped to this speed (m/s). Grab tracking jumps (or an
 * emulator teleporting a controller) otherwise hand bodies huge velocities that
 * blast neighbours off the table and launch released toys out of the world.
 */
let maxSpeed = 8;

export function setMaxToySpeed(metersPerSecond: number): void {
  maxSpeed = metersPerSecond;
}

export function registerToy(name: string, definition: ToyDefinition): void {
  toys.set(name, definition);
}

export function setMaxToys(count: number): void {
  maxToys = count;
}

/** Make any entity a grabbable physics toy (adds grab + body + shape). */
export function makeToy(entity: Entity, definition: Partial<ToyDefinition> = {}): void {
  const hasGrab = entity.hasComponent(OneHandGrabbable) || entity.hasComponent(DistanceGrabbable);
  if (!hasGrab && definition.grab === 'near') entity.addComponent(OneHandGrabbable, {});
  else if (!hasGrab) entity.addComponent(DistanceGrabbable, { movementMode: MovementMode.MoveTowardsTarget });
  if (!entity.hasComponent(PhysicsShape)) {
    entity.addComponent(PhysicsShape, {
      shape: definition.shape ?? PhysicsShapeType.Auto,
      dimensions: definition.dimensions ?? [0, 0, 0],
      density: definition.density ?? 1,
      restitution: definition.restitution ?? 0.2,
      friction: definition.friction ?? 0.6,
    });
  }
  if (!entity.hasComponent(PhysicsBody)) {
    entity.addComponent(PhysicsBody, {
      state: PhysicsState.Dynamic,
      linearDamping: definition.linearDamping ?? 0.1,
      angularDamping: definition.angularDamping ?? 0.6,
    });
  }
  if (!entity.hasComponent(Resettable)) entity.addComponent(Resettable);
}

/**
 * Spawn a toy at the node tagged `toy_spawn` (or `at`). Returns null when the
 * toy limit is reached. Oldest dispensed toys are not recycled automatically.
 */
export function dispenseToy(name?: string, at?: Vector3): Entity | null {
  return systemRef?.dispense(name, at) ?? null;
}

/** Number of dispensed toys currently alive. */
export function toyCount(): number {
  return systemRef?.queries.toys.entities.size ?? 0;
}

/** Put every Resettable back where it started and clear dispensed toys. */
export function resetToys(): void {
  systemRef?.resetAll();
}

// ---------------------------------------------------------------------------
// Parts: static pieces the player places, moves and rotates (ramps, track,
// walls, dominoes' base, golf obstacles) that balls and toys collide with.
// ---------------------------------------------------------------------------

export interface PartOptions {
  /** Collider shape (default Auto: from the mesh). Box/Sphere/Cylinder need `dimensions`. */
  shape?: (typeof PhysicsShapeType)[keyof typeof PhysicsShapeType];
  dimensions?: [number, number, number];
  restitution?: number;
  friction?: number;
  /** Snap the position to this grid (metres) when the player lets go. 0 = no snapping (default 0.05). */
  grid?: number;
  /** Axis `rotatePart` turns around by default: 'y' for parts on a table, 'z' for parts on an upright board. */
  rotateAxis?: 'x' | 'y' | 'z';
  /** 'distance' (default): ray grab pulls it to the hand; 'near': squeeze/pinch where it is; false: not grabbable. */
  grab?: 'distance' | 'near' | false;
}

interface PartRecord {
  collider: Entity;
  grid: number;
  axis: 'x' | 'y' | 'z';
  synced: boolean;
  lastPos: Vector3;
  lastQuat: Quaternion;
}
const parts = new Map<Entity, PartRecord>();
const AXES = { x: new Vector3(1, 0, 0), y: new Vector3(0, 1, 0), z: new Vector3(0, 0, 1) };
const partPos = new Vector3();
const partQuat = new Quaternion();
const turn = new Quaternion();

/**
 * Make an entity a placeable part: the player grabs and moves the visible
 * object, and an invisible static collider follows it whenever it is let go,
 * so marbles and toys roll over the part where it now is. Use for anything a
 * player builds with that other things collide with. Do not give the entity
 * its own PhysicsBody (a static body would pin it in place).
 */
export function makePart(entity: Entity, opts: PartOptions = {}): void {
  const object = entity.object3D;
  if (!object || parts.has(entity)) return;
  const hasGrab = entity.hasComponent(OneHandGrabbable) || entity.hasComponent(DistanceGrabbable);
  if (!hasGrab && opts.grab === 'near') entity.addComponent(OneHandGrabbable, {});
  else if (!hasGrab && opts.grab !== false) entity.addComponent(DistanceGrabbable, { movementMode: MovementMode.MoveTowardsTarget });
  const proxy = object.clone(true);
  proxy.visible = false;
  object.getWorldPosition(proxy.position);
  object.getWorldQuaternion(proxy.quaternion);
  const collider = systemRef!.world.createTransformEntity(proxy);
  collider.addComponent(PhysicsShape, {
    shape: opts.shape ?? PhysicsShapeType.Auto,
    dimensions: opts.dimensions ?? [0, 0, 0],
    restitution: opts.restitution ?? 0.15,
    friction: opts.friction ?? 0.6,
  });
  collider.addComponent(PhysicsBody, { state: PhysicsState.Static });
  parts.set(entity, {
    collider,
    grid: opts.grid ?? 0.05,
    axis: opts.rotateAxis ?? 'y',
    synced: false,
    lastPos: proxy.position.clone(),
    lastQuat: proxy.quaternion.clone(),
  });
}

/** Turn a part by `degrees` around its rotate axis (or `axis`); its collider turns with it. */
export function rotatePart(entity: Entity, degrees = 45, axis?: 'x' | 'y' | 'z'): void {
  const record = parts.get(entity);
  const object = entity.object3D;
  if (!record || !object) return;
  turn.setFromAxisAngle(AXES[axis ?? record.axis], (degrees * Math.PI) / 180);
  object.quaternion.premultiply(turn);
  record.synced = false;
}

/** Remove a part and its collider. */
export function removePart(entity: Entity): void {
  const record = parts.get(entity);
  if (!record) return;
  parts.delete(entity);
  if (record.collider.active) record.collider.dispose();
  if (entity.active) entity.dispose();
}

/** Every placed part (for counting against a part limit, or clearing a level). */
export function allParts(): Entity[] {
  return [...parts.keys()];
}

function syncParts(physics: PhysicsSystem | undefined): void {
  for (const [entity, record] of parts) {
    const object = entity.object3D;
    if (!entity.active || !object) {
      parts.delete(entity);
      if (record.collider.active) record.collider.dispose();
      continue;
    }
    if (entity.hasComponent(Grabbed)) continue; // follow on release
    object.getWorldPosition(partPos);
    object.getWorldQuaternion(partQuat);
    const moved = partPos.distanceToSquared(record.lastPos) > 1e-8 || Math.abs(partQuat.dot(record.lastQuat)) < 0.999999;
    if (record.synced && !moved) continue;
    if (moved && record.grid > 0 && object.parent) {
      const g = record.grid;
      object.position.set(Math.round(object.position.x / g) * g, Math.round(object.position.y / g) * g, Math.round(object.position.z / g) * g);
      object.getWorldPosition(partPos);
    }
    const proxy = record.collider.object3D!;
    proxy.position.copy(partPos);
    proxy.quaternion.copy(partQuat);
    record.lastPos.copy(partPos);
    record.lastQuat.copy(partQuat);
    // The body exists a frame or two after the entity: keep trying until it takes.
    if (physics && record.collider.getValue(PhysicsBody, '_engineBody')) {
      physics.setBodyTransform(record.collider, { position: partPos, quaternion: partQuat });
      record.synced = true;
    }
  }
}

// ---------------------------------------------------------------------------
// Pucks: things that slide on a table (air hockey, shuffleboard, curling, pool).
// ---------------------------------------------------------------------------

export interface PuckOptions {
  /** Height of the puck's centre above the floor: it is held at this height (no hopping onto rails). */
  surfaceY: number;
  /** Table centre (world x, z): a stalled puck is nudged towards it. */
  center?: { x: number; z: number };
  /** Below this speed (m/s) for `stallSeconds` the puck gets a nudge (default 0.15 m/s, 1.5 s). 0 = never. */
  minSpeed?: number;
  stallSeconds?: number;
  /** Speed cap (default 6 m/s): emulator and grab jumps otherwise fire it through a rail. */
  maxSpeed?: number;
  restitution?: number;
  friction?: number;
  /** Slow-down per second (default 0.15). */
  damping?: number;
}

interface PuckRecord {
  opts: Required<Omit<PuckOptions, 'center'>> & { center: { x: number; z: number } | null };
  stalled: number;
}
const pucks = new Map<Entity, PuckRecord>();
const puckV = new Vector3();

/**
 * Make a dynamic puck that slides on a table and never gets stuck: it is held at `surfaceY` (no gravity, no
 * tipping onto a rail), its speed is capped, and when it sits still against a rail or in a corner it gets a
 * nudge towards the table centre (round 6 air hockey: a hand-made puck stalled on the rails and no goal was ever
 * scored). Hit it with a held mallet (a dynamic or kinematic body) and give the rails static bodies.
 */
export function makePuck(entity: Entity, opts: PuckOptions): void {
  if (!entity.hasComponent(PhysicsShape)) {
    entity.addComponent(PhysicsShape, {
      shape: PhysicsShapeType.Auto,
      dimensions: [0, 0, 0],
      restitution: opts.restitution ?? 0.9,
      friction: opts.friction ?? 0.02,
      density: 0.6,
    });
  }
  if (!entity.hasComponent(PhysicsBody)) {
    entity.addComponent(PhysicsBody, {
      state: PhysicsState.Dynamic,
      gravityFactor: 0,
      linearDamping: opts.damping ?? 0.15,
      angularDamping: 2,
    });
  }
  pucks.set(entity, {
    opts: {
      surfaceY: opts.surfaceY,
      center: opts.center ?? null,
      minSpeed: opts.minSpeed ?? 0.15,
      stallSeconds: opts.stallSeconds ?? 1.5,
      maxSpeed: opts.maxSpeed ?? 6,
      restitution: opts.restitution ?? 0.9,
      friction: opts.friction ?? 0.02,
      damping: opts.damping ?? 0.15,
    },
    stalled: 0,
  });
}

/** Put a puck back at (x, z) on its table, at rest (after a goal). */
export function resetPuck(entity: Entity, x: number, z: number): void {
  const record = pucks.get(entity);
  const object = entity.object3D;
  if (!record || !object) return;
  object.position.set(x, record.opts.surfaceY, z);
  object.quaternion.identity();
  systemRef?.world.getSystem(PhysicsSystem)?.setBodyTransform(entity, { position: object.position, quaternion: object.quaternion }, { resetVelocity: true });
  record.stalled = 0;
}

function updatePucks(physics: PhysicsSystem | undefined, delta: number): void {
  for (const [entity, record] of pucks) {
    const object = entity.object3D;
    if (!entity.active || !object) {
      pucks.delete(entity);
      continue;
    }
    if (entity.hasComponent(PhysicsManipulation) || entity.hasComponent(Grabbed)) continue;
    const o = record.opts;
    const v = entity.getVectorView(PhysicsBody, '_linearVelocity');
    puckV.set(v[0], 0, v[2]);
    const speed = puckV.length();
    let fix: [number, number, number] | null = null;
    // Off the surface (hopped onto a rail) or tilted: put it flat back on the table.
    if (Math.abs(object.position.y - o.surfaceY) > 0.01 || Math.abs(v[1]) > 0.05) {
      object.position.y = o.surfaceY;
      object.quaternion.identity();
      physics?.setBodyTransform(entity, { position: object.position, quaternion: object.quaternion });
      fix = [puckV.x, 0, puckV.z];
    }
    if (speed > o.maxSpeed) {
      puckV.setLength(o.maxSpeed);
      fix = [puckV.x, 0, puckV.z];
    }
    if (o.minSpeed > 0 && speed < o.minSpeed) {
      record.stalled += delta;
      if (record.stalled > o.stallSeconds) {
        record.stalled = 0;
        const c = o.center ?? { x: object.position.x, z: object.position.z - 1 };
        puckV.set(c.x - object.position.x, 0, c.z - object.position.z);
        if (puckV.lengthSq() < 1e-4) puckV.set(Math.random() - 0.5, 0, Math.random() - 0.5);
        puckV.setLength(0.8);
        fix = [puckV.x, 0, puckV.z];
      }
    } else {
      record.stalled = 0;
    }
    if (fix) entity.addComponent(PhysicsManipulation, { linearVelocity: fix });
  }
}

// ---------------------------------------------------------------------------
// Kick and save: balls the player strikes with a hand (or foot tracker) swing, and shots the computer takes.
// ---------------------------------------------------------------------------

export interface KickOptions {
  /** Ball radius (default from the mesh bounds, else 0.11 m). */
  radius?: number;
  /** Ball speed per m/s of hand speed (default 2.2: a 4 m/s swing kicks at about 9 m/s). */
  power?: number;
  /** Extra upward speed as a fraction of the kick speed (default 0.25, so kicks lift off the ground). */
  lift?: number;
  /** Slowest hand swing that counts as a kick (default 1 m/s). */
  minHandSpeed?: number;
  /** A hand touching the ball while it flies faster than this is a save, not a kick (default 3 m/s). */
  saveSpeed?: number;
  onKick?: (velocity: Vector3, hand: 'left' | 'right') => void;
  /** The player stopped a fast ball with a hand (keeper save): it bounces back softly. */
  onSave?: (speed: number, hand: 'left' | 'right') => void;
}

interface KickRecord {
  opts: KickOptions;
  radius: number;
  cool: number;
  /** Ball position last frame: saves test the whole path since then (a 12 m/s shot moves 0.4-0.7 m a frame). */
  last?: Vector3;
}
const kickables = new Map<Entity, KickRecord>();
const handLast: Record<'left' | 'right', Vector3 | null> = { left: null, right: null };
const handVel: Record<'left' | 'right', Vector3> = { left: new Vector3(), right: new Vector3() };
const kickTmp = new Vector3();
const ballPos = new Vector3();

/**
 * A ball the player kicks or punches with a real swing (football, volleyball serve, penalty kick): a hand moving
 * through it at 1+ m/s sends it off along the swing with physics, and a hand meeting a fast incoming ball is a save
 * (`onSave`). Pair with `kickAt` for the computer's shots and a `goal-zone` for goals. Round 9 penalty shootout:
 * shots and saves by clicking a 3x3 goal grid, with no ball flight, lost to arrow-key shots that flew.
 */
export function makeKickable(entity: Entity, opts: KickOptions = {}): void {
  if (!entity.hasComponent(PhysicsShape)) {
    entity.addComponent(PhysicsShape, { shape: PhysicsShapeType.Sphere, dimensions: [opts.radius ?? 0.11, 0, 0], restitution: 0.6, friction: 0.5, density: 0.4 });
  }
  if (!entity.hasComponent(PhysicsBody)) {
    entity.addComponent(PhysicsBody, { state: PhysicsState.Dynamic, linearDamping: 0.2, angularDamping: 0.5 });
  }
  let radius = opts.radius ?? 0.11;
  const obj = entity.object3D;
  if (!opts.radius && obj) {
    const box = new Box3().setFromObject(obj);
    if (!box.isEmpty()) radius = Math.max(0.03, box.getSize(new Vector3()).length() / (2 * Math.sqrt(3)));
  }
  kickables.set(entity, { opts, radius, cool: 0 });
}

/**
 * The computer's shot: launch `entity` so it arrives at `target` (world) in about `distance / speed` seconds on a
 * ballistic arc (gravity included). Use it for the AI striker, a pitcher, a serve.
 */
export function kickAt(entity: Entity, target: Vector3, speed = 10): void {
  const obj = entity.object3D;
  if (!obj) return;
  obj.getWorldPosition(ballPos);
  const d = kickTmp.copy(target).sub(ballPos);
  const t = Math.max(0.25, d.length() / speed);
  const v: [number, number, number] = [d.x / t, d.y / t + 0.5 * 9.81 * t, d.z / t];
  entity.addComponent(PhysicsManipulation, { linearVelocity: v });
}

const segTmp = new Vector3();
/** Distance from point p to segment a-b. */
function segPointDistance(a: Vector3, b: Vector3, p: Vector3): number {
  const ab = segTmp.copy(b).sub(a);
  const len2 = ab.lengthSq();
  const t = len2 > 1e-9 ? Math.min(1, Math.max(0, p.clone().sub(a).dot(ab) / len2)) : 0;
  return a.clone().addScaledVector(ab, t).distanceTo(p);
}

function updateKicks(world: { player: { gripSpaces: Record<'left' | 'right', Object3D> } }, delta: number): void {
  if (kickables.size === 0 || delta <= 0) return;
  for (const hand of ['left', 'right'] as const) {
    const p = world.player.gripSpaces[hand].getWorldPosition(new Vector3());
    const last = handLast[hand];
    if (last) handVel[hand].lerp(p.clone().sub(last).multiplyScalar(1 / delta), 0.5);
    handLast[hand] = p;
  }
  for (const [entity, rec] of kickables) {
    const obj = entity.object3D;
    if (!entity.active || !obj) {
      kickables.delete(entity);
      continue;
    }
    rec.cool = Math.max(0, rec.cool - delta);
    if (rec.cool > 0 || entity.hasComponent(PhysicsManipulation) || entity.hasComponent(Grabbed)) {
      rec.last = obj.getWorldPosition(new Vector3());
      continue;
    }
    obj.getWorldPosition(ballPos);
    const prev = rec.last ?? ballPos.clone();
    rec.last = ballPos.clone();
    const v = entity.getVectorView(PhysicsBody, '_linearVelocity');
    const ballSpeed = Math.hypot(v[0], v[1], v[2]);
    for (const hand of ['right', 'left'] as const) {
      const hp = handLast[hand];
      if (!hp) continue;
      // v75: swept test. Round 21 goalkeeper rep b counted 0/40 saves with the glove in the ball's path: at 12 m/s
      // and 18-30 fps the ball jumped past the 0.2 m sphere between frames.
      const near = ballSpeed > (rec.opts.saveSpeed ?? 3) ? segPointDistance(prev, ballPos, hp) : hp.distanceTo(ballPos);
      if (near > rec.radius + 0.1) continue;
      const hv = handVel[hand];
      if (ballSpeed > (rec.opts.saveSpeed ?? 3)) {
        entity.addComponent(PhysicsManipulation, { linearVelocity: [-v[0] * 0.25 + hv.x * 0.5, Math.abs(v[1]) * 0.2 + 0.5, -v[2] * 0.25 + hv.z * 0.5] });
        rec.cool = 0.4;
        playCue('hit');
        rec.opts.onSave?.(ballSpeed, hand);
        break;
      }
      const hs = hv.length();
      if (hs < (rec.opts.minHandSpeed ?? 1)) continue;
      const kick = hv.clone().multiplyScalar(rec.opts.power ?? 2.2);
      kick.y = Math.max(kick.y, 0) + kick.length() * (rec.opts.lift ?? 0.25);
      if (kick.length() > 25) kick.setLength(25);
      entity.addComponent(PhysicsManipulation, { linearVelocity: kick.toArray() });
      rec.cool = 0.4;
      playCue('hit');
      rec.opts.onKick?.(kick, hand);
      break;
    }
  }
}

const velocity = new Vector3();

/** Which toy comes next when dispense() gets no name; outlives a reloaded system, as the toys do. */
let spawnIndex = 0;

export class ToyBoxSystem extends createSystem({
  resettable: { required: [Resettable] },
  toys: { required: [Toy] },
  bodies: { required: [Resettable, PhysicsBody], excluded: [Grabbed] },
}) {
  init(): void {
    systemRef = this;
    // Scene entities can exist before this system registers.
    for (const entity of this.queries.resettable.entities) this.capture(entity);
    this.cleanupFuncs.push(
      this.queries.resettable.subscribe('qualify', (entity) => this.capture(entity)),
    );
  }

  private capture(entity: Entity): void {
    const object = entity.object3D;
    if (!object || entity.getValue(Resettable, 'captured')) return;
    entity.getVectorView(Resettable, 'position').set(object.position.toArray());
    entity.getVectorView(Resettable, 'quaternion').set(object.quaternion.toArray());
    entity.setValue(Resettable, 'captured', true);
  }

  dispense(name?: string, at?: Vector3): Entity | null {
    if (this.queries.toys.entities.size >= maxToys) return null;
    const names = [...toys.keys()];
    if (names.length === 0) return null;
    const kind = name ?? names[spawnIndex++ % names.length];
    const definition = toys.get(kind);
    if (!definition) return null;
    const object = definition.create();
    const spawnNode = firstTagged('toy_spawn')?.object3D;
    const position = at ?? spawnNode?.getWorldPosition(new Vector3()) ?? new Vector3(0, 1.3, -0.6);
    object.position.copy(position);
    // Spread repeated dispenses at the spawn node; an explicit `at` is exact (a marble start, a chute).
    if (!at) object.position.add(new Vector3((Math.random() - 0.5) * 0.1, 0, (Math.random() - 0.5) * 0.1));
    const entity = this.world.createTransformEntity(object);
    entity.addComponent(Toy, { kind });
    makeToy(entity, definition);
    playCue('pop');
    return entity;
  }

  resetAll(): void {
    for (const toy of [...this.queries.toys.entities]) toy.dispose();
    for (const entity of this.queries.resettable.entities) {
      if (!entity.object3D || !entity.getValue(Resettable, 'captured')) continue;
      const p = entity.getVectorView(Resettable, 'position');
      const q = entity.getVectorView(Resettable, 'quaternion');
      entity.object3D.position.set(p[0], p[1], p[2]);
      entity.object3D.quaternion.set(q[0], q[1], q[2], q[3]);
      // Teleport the body and clear its linear and angular velocity, so a
      // ball that was rolling stays put at its start spot.
      this.world.getSystem(PhysicsSystem)?.setBodyTransform(
        entity,
        { position: entity.object3D.position, quaternion: entity.object3D.quaternion },
        { resetVelocity: true },
      );
    }
    playCue('click');
  }

  update(delta: number): void {
    syncParts(this.world.getSystem(PhysicsSystem));
    updatePucks(this.world.getSystem(PhysicsSystem), delta);
    updateKicks(this.world as never, delta);
    for (const entity of this.queries.bodies.entities) {
      if (entity.hasComponent(PhysicsManipulation)) continue;
      const v = entity.getVectorView(PhysicsBody, '_linearVelocity');
      velocity.set(v[0], v[1], v[2]);
      if (velocity.length() <= maxSpeed) continue;
      velocity.setLength(maxSpeed);
      entity.addComponent(PhysicsManipulation, { linearVelocity: velocity.toArray() });
    }
  }
}
