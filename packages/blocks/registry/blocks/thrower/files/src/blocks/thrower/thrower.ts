/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  createComponent,
  createSystem,
  DistanceGrabbable,
  Entity,
  Grabbed,
  Mesh,
  MeshStandardMaterial,
  MovementMode,
  OneHandGrabbable,
  PhysicsBody,
  PhysicsManipulation,
  PhysicsShape,
  PhysicsSystem,
  PhysicsShapeType,
  PhysicsState,
  SphereGeometry,
  Types,
  Vector3,
  type Object3D,
} from '@iwsdk/core';
import { exposeDebug } from '../kit/debug.js';
import { setThrowAssist } from '../kit/held-physics.js';
import { emit, on } from '../kit/events.js';
import { firstTagged, tagged } from '../kit/tags.js';
import { hitCenter, hitTarget, liveTargets, targetsNear } from '../targets/targets.js';

/**
 * A grabbable, physical object that damages targets it flies into. The
 * thrower keeps a rack of them topped up at nodes tagged `ball_rack`.
 */
export const Projectile = createComponent(
  'Projectile',
  {
    radius: { type: Types.Float32, default: 0.06 },
    /** Minimum speed (m/s) for a contact to count as a hit. */
    minHitSpeed: { type: Types.Float32, default: 1.2 },
    /** Seconds after release before it returns to the rack. */
    returnAfter: { type: Types.Float32, default: 5 },
    released: { type: Types.Float32, default: -1 },
    rackIndex: { type: Types.Int32, default: -1 },
  },
  'Thrown object that hits targets.',
);

export interface ThrowerOptions {
  /** Balls kept on each rack. */
  perRack: number;
  /** Build one throwable. Default: a glossy ball. */
  createProjectile: () => Object3D;
  radius: number;
  /** Spacing between rack slots along the rack's local X axis. */
  spacing: number;
  /** Usable width of a rack surface; balls are packed closer to fit inside it. */
  rackWidth: number;
  /** Gravity multiplier for throwables; < 1 gives flatter, more forgiving throws (darts). */
  gravityFactor: number;
  /**
   * Extra hit radius (m) for thrown objects against targets. VR throws are
   * imprecise; a few centimetres of forgiveness makes near-misses count.
   */
  hitAssist: number;
  /**
   * Aim assist (degrees): a real throw whose direction passes within this angle of a live target (up to 15 m away)
   * is bent onto it, keeping the throw's own horizontal speed. Emulators and first-time players rarely land a
   * throw at 5-10 m without it (round 5 snowball fight: 0 of 11). 0 turns it off.
   */
  aimAssist: number;
  /** Bounce and grip of throwables: bean bags and rings want low restitution and high friction. */
  restitution: number;
  friction: number;
  /** Spin damping; raise it (2-5) so flat things like bags and rings settle instead of rolling. */
  angularDamping: number;
}

const options: ThrowerOptions = {
  perRack: 3,
  radius: 0.06,
  spacing: 0.16,
  rackWidth: 0.8,
  gravityFactor: 1,
  hitAssist: 0.08,
  aimAssist: 15,
  restitution: 0.45,
  friction: 0.6,
  angularDamping: 0.05,
  createProjectile: () =>
    new Mesh(
      new SphereGeometry(0.06, 24, 16),
      new MeshStandardMaterial({ color: 0xff7a3d, roughness: 0.35, metalness: 0.05 }),
    ),
};

const assistDir = new Vector3();
const assistTo = new Vector3();
/** The velocity that lands a throw on the live target nearest its aim, or null when none is close enough. */
let lastAssist: Record<string, unknown> = {};
function aimAssisted(from: Vector3, v: Vector3): Vector3 | null {
  const horizontal = Math.hypot(v.x, v.z);
  lastAssist = { v: v.toArray().map((x) => +x.toFixed(2)), horizontal: +horizontal.toFixed(2), targets: liveTargets().length, deg: options.aimAssist };
  if (options.aimAssist <= 0) return null;
  if (horizontal < 1.5) return null; // a drop or a lob straight up, not a throw at something
  assistDir.set(v.x, 0, v.z).normalize();
  const limit = Math.cos((options.aimAssist * Math.PI) / 180);
  let best: Vector3 | null = null;
  let bestCos = limit;
  for (const target of liveTargets()) {
    hitCenter(target, assistTo);
    const dx = assistTo.x - from.x;
    const dz = assistTo.z - from.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.5 || d > 15) continue;
    const c = (dx * assistDir.x + dz * assistDir.z) / d;
    if (c > bestCos) {
      bestCos = c;
      best = assistTo.clone();
    }
  }
  lastAssist.best = best?.toArray().map((x) => +x.toFixed(2)) ?? null;
  if (!best) return null;
  const dx = best.x - from.x;
  const dz = best.z - from.z;
  const d = Math.hypot(dx, dz);
  const t = d / horizontal;
  const g = 9.81 * options.gravityFactor;
  return new Vector3((dx / d) * horizontal, (best.y - from.y) / t + 0.5 * g * t, (dz / d) * horizontal);
}

export function configureThrower(next: Partial<ThrowerOptions>): void {
  Object.assign(options, next);
}

/**
 * Local rack offsets: as many balls per row as fit on a rackWidth-wide
 * surface (overhanging by at most a radius), extra balls in rows behind.
 */
function rackOffsets(): Array<[number, number]> {
  const spacing = Math.max(options.spacing, options.radius * 2.02);
  const perRow = Math.max(1, Math.min(options.perRack, Math.floor((options.rackWidth + options.radius) / spacing)));
  const offsets: Array<[number, number]> = [];
  for (let i = 0; i < options.perRack; i++) {
    const row = Math.floor(i / perRow);
    const inRow = Math.min(perRow, options.perRack - row * perRow);
    offsets.push([((i % perRow) - (inRow - 1) / 2) * spacing, row]);
  }
  // Center the rows on the rack node so they stay on its surface.
  const rows = Math.ceil(options.perRack / perRow);
  return offsets.map(([x, row]) => [x, (row - (rows - 1) / 2) * spacing]);
}

const lastPosition = new WeakMap<Entity, Vector3>();
/** Seconds each released projectile has stayed below SETTLED_SPEED. */
const stillFor = new WeakMap<Entity, number>();
const velocity = new Vector3();
const position = new Vector3();
const sample = new Vector3();
/** Projectiles farther than this from the origin (meters) return to the rack. */
const OUT_OF_BOUNDS = 40;
/** Hand speed (m/s) at which a held throwable hits targets it passes through. */
const HELD_HIT_SPEED = 0.8;
/** Below this speed (m/s) a released projectile counts as settled and may return to the rack. */
const SETTLED_SPEED = 0.3;
/** v89: physics runs in a worker (IWSDK 1.2), so a frame can arrive before the next body transform and read as
 *  speed 0; a ball must stay slow this long to count as settled (r31 aim e2e: a ball rolling 1.6 m/s went back at 5 s). */
const SETTLED_SECONDS = 0.3;

export class ThrowerSystem extends createSystem({
  projectiles: { required: [Projectile] },
  held: { required: [Projectile, Grabbed] },
}) {
  private slots: Vector3[] = [];

  init(): void {
    setThrowAssist((entity, from, v) => (entity.hasComponent(Projectile) ? aimAssisted(from, v) : null));
    this.cleanupFuncs.push(() => setThrowAssist(null));
    exposeDebug('thrower', {
      /** Lob one resting ball into the first goal_zone over `seconds`. */
      lob: (seconds = 1.1) => this.lob(seconds),
      /** Drop a resting ball from just above a goal_zone (index into all goals, default the first). */
      drop: (index = 0) => this.drop(index),
      /** Throw a resting ball at the nearest live Target, arriving after `seconds`. */
      throwAtTarget: (seconds = 0.5) => this.throwAtTarget(seconds),
      /** Throw a resting ball so it lands on world point (x, y, z) after `seconds`; counts as a throw. */
      throwAt: (x: number, y: number, z: number, seconds = 1.1) => this.launchAt(new Vector3(x, y, z), seconds),
      /** What the aim assist saw on the last release. */
      lastAssist: () => lastAssist,
      balls: () =>
        [...this.queries.projectiles.entities].map((e) => ({
          p: e.object3D?.getWorldPosition(new Vector3()).toArray().map((v) => +v.toFixed(2)),
          released: +(e.getValue(Projectile, 'released') ?? -1).toFixed(2),
        })),
    });
    this.cleanupFuncs.push(
      // Entities are pooled and reused after dispose(): a fresh ball must not inherit the
      // last position of the one it replaces (a phantom swing on its first frame).
      this.queries.projectiles.subscribe('disqualify', (entity) => (lastPosition.delete(entity), stillFor.delete(entity))),
      // Throw velocity and the held-body fix live in kit/held-physics.ts;
      // here a release only arms hit detection and the return timer.
      this.queries.held.subscribe('disqualify', (entity) => {
        entity.setValue(Projectile, 'released', 0);
        emit('throw', { entity });
      }),
      on('reset', () => this.restockAll()),
    );
    // Racks come from the scene, which may load after systems init. After a reload the balls are still where the
    // player left them, in flight or in a hand: only find the rack slots again.
    queueMicrotask(() => {
      if (this.queries.projectiles.entities.size === 0) this.restockAll();
      else this.slots = this.rackSlots();
    });
  }

  private rackSlots(): Vector3[] {
    const racks = tagged('ball_rack');
    const slots: Vector3[] = [];
    for (const rack of racks.length ? racks : []) {
      const object = rack.object3D;
      if (!object) continue;
      object.updateWorldMatrix(true, false);
      for (const [offset, back] of rackOffsets()) {
        slots.push(new Vector3(offset, options.radius + 0.01, back).applyMatrix4(object.matrixWorld));
      }
    }
    if (slots.length === 0 && !firstTagged('ball_rack')) {
      // No rack in the scene: keep balls in front of the player at waist height.
      for (const [offset, back] of rackOffsets()) {
        slots.push(new Vector3(offset, 0.95, -0.45 + back));
      }
    }
    return slots;
  }

  private createBall(index: number, at: Vector3): void {
    const object = options.createProjectile();
    object.position.copy(at);
    const entity = this.world.createTransformEntity(object);
    entity.addComponent(Projectile, { radius: options.radius, rackIndex: index });
    entity.addComponent(OneHandGrabbable, {});
    entity.addComponent(DistanceGrabbable, { movementMode: MovementMode.MoveTowardsTarget });
    entity.addComponent(PhysicsShape, {
      shape: PhysicsShapeType.Sphere,
      dimensions: [options.radius, 0, 0],
      restitution: options.restitution,
      friction: options.friction,
      density: 0.8,
    });
    entity.addComponent(PhysicsBody, {
      state: PhysicsState.Dynamic,
      linearDamping: 0.05,
      angularDamping: options.angularDamping,
      gravityFactor: options.gravityFactor,
    });
  }

  private returnToRack(entity: Entity): void {
    const index = entity.getValue(Projectile, 'rackIndex') ?? -1;
    const slot = this.slots[index];
    entity.dispose();
    if (slot) this.createBall(index, slot);
  }

  /** Launch a resting ball on a ballistic arc into the first goal_zone. Test hook. */
  lob(seconds: number): boolean {
    const goal = firstTagged('goal_zone')?.object3D;
    return goal ? this.launchAt(goal.getWorldPosition(new Vector3()), seconds) : false;
  }

  /** Throw a resting ball at the nearest live Target. Test hook. */
  throwAtTarget(seconds: number): boolean {
    const ball = this.restingBall()?.object3D;
    if (!ball) return false;
    const from = ball.getWorldPosition(new Vector3());
    const center = new Vector3();
    let best: Vector3 | undefined;
    for (const target of liveTargets()) {
      hitCenter(target, center);
      if (!best || center.distanceTo(from) < best.distanceTo(from)) best = center.clone();
    }
    return best ? this.launchAt(best, seconds) : false;
  }

  private restingBall(): Entity | undefined {
    return [...this.queries.projectiles.entities].find(
      (e) => !e.hasComponent(Grabbed) && (e.getValue(Projectile, 'released') ?? -1) < 0,
    );
  }

  private launchAt(to: Vector3, seconds: number): boolean {
    const ball = this.restingBall();
    if (!ball?.object3D) return false;
    const from = ball.object3D.getWorldPosition(new Vector3());
    const v = to.clone().sub(from).divideScalar(seconds);
    v.y += 0.5 * 9.81 * options.gravityFactor * seconds;
    ball.setValue(Projectile, 'released', 0);
    ball.addComponent(PhysicsManipulation, { linearVelocity: [v.x, v.y, v.z] });
    emit('throw', { entity: ball });
    return true;
  }

  /** Place a resting ball 0.5 m above a goal_zone (several cups: pick by index) and let it fall. Test hook. */
  drop(index = 0): boolean {
    const goal = tagged('goal_zone')[index]?.object3D;
    const ball = this.restingBall();
    const physics = this.world.getSystem(PhysicsSystem);
    if (!goal || !ball?.object3D || !physics) return false;
    const above = goal.getWorldPosition(new Vector3()).add(new Vector3(0, 0.5, 0));
    ball.object3D.position.copy(above);
    physics.setBodyTransform(ball, { position: above, quaternion: ball.object3D.quaternion });
    ball.setValue(Projectile, 'released', 0);
    return true;
  }

  restockAll(): void {
    // v95: a ball in the hand stays there (its slot is refilled when it comes back): the first grab can start the
    // round (game-state's first action), and that round's reset must not take the ball out of the hand that started it.
    const inHand = new Set<number>();
    for (const entity of [...this.queries.projectiles.entities]) {
      if (entity.hasComponent(Grabbed)) inHand.add(entity.getValue(Projectile, 'rackIndex') ?? -1);
      else entity.dispose();
    }
    this.slots = this.rackSlots();
    this.slots.forEach((slot, index) => !inHand.has(index) && this.createBall(index, slot));
  }

  /** Swept test from `previous` to `position`: a fast dart can cross a whole balloon in one frame. */
  private sweepHits(entity: Entity, previous: Vector3, position: Vector3): void {
    const radius = entity.getValue(Projectile, 'radius') ?? 0.06;
    const steps = Math.min(24, Math.max(1, Math.ceil(previous.distanceTo(position) / radius)));
    const hit = new Set<Entity>();
    for (let i = 1; i <= steps; i++) {
      sample.lerpVectors(previous, position, i / steps);
      for (const target of targetsNear(sample, radius + options.hitAssist)) {
        if (hit.has(target)) continue;
        hit.add(target);
        hitTarget(target, sample.clone(), 'none');
      }
    }
  }

  update(delta: number): void {
    for (const entity of [...this.queries.projectiles.entities]) {
      const object = entity.object3D;
      if (!object) continue;
      object.getWorldPosition(position);
      const previous = lastPosition.get(entity);
      if (previous && delta > 0) velocity.copy(position).sub(previous).divideScalar(delta);
      else velocity.set(0, 0, 0);
      lastPosition.set(entity, position.clone());

      // Out of bounds (fell through the world or flung off, even mid-grab):
      // always comes back, or the rack slowly empties.
      if (position.y < -2 || position.lengthSq() > OUT_OF_BOUNDS * OUT_OF_BOUNDS || !Number.isFinite(position.y)) {
        this.returnToRack(entity);
        continue;
      }

      if (entity.hasComponent(Grabbed)) {
        // A held dart pokes balloons too (a swipe, not a resting hand).
        if (previous && velocity.length() >= HELD_HIT_SPEED) this.sweepHits(entity, previous, position);
        continue;
      }
      const released = entity.getValue(Projectile, 'released') ?? -1;
      if (released < 0) continue;
      entity.setValue(Projectile, 'released', released + delta);

      if (previous && velocity.length() >= (entity.getValue(Projectile, 'minHitSpeed') ?? 1.2)) {
        this.sweepHits(entity, previous, position);
      }
      // Return once it has settled. A ball still rolling (a bowling ball takes ~6 s to reach pins 18 m
      // away) keeps going until it stops, capped at 4x returnAfter so a slow drifter still comes back.
      const returnAfter = entity.getValue(Projectile, 'returnAfter') ?? 5;
      const age = released + delta;
      const still = velocity.length() < SETTLED_SPEED ? (stillFor.get(entity) ?? 0) + delta : 0;
      stillFor.set(entity, still);
      if (age > returnAfter && (still >= SETTLED_SECONDS || age > returnAfter * 4)) {
        this.returnToRack(entity);
      }
    }
  }
}
