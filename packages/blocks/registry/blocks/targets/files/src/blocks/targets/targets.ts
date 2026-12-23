/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  createComponent,
  createSystem,
  Entity,
  Box3,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Ray,
  SphereGeometry,
  Sphere,
  Types,
  Vector3,
} from '@iwsdk/core';
import { game } from '../game-state/game-state.js';
import { exposeDebug } from '../kit/debug.js';
import { emit, on, type Hand } from '../kit/events.js';
import { headPosition } from '../kit/pose.js';
import { addPenalty, addScore, registerMiss } from '../score/score.js';
import { despawn } from '../spawner/spawner.js';

/** Emerge targets stop this far from the head (meters). */
const EMERGE_REACH = 0.72;
const UP = new Vector3(0, 1, 0);

export const TargetMotion = {
  None: 'none',
  Bob: 'bob',
  Strafe: 'strafe',
  Approach: 'approach',
  Orbit: 'orbit',
  /** Float upward with a gentle sway (balloons, bubbles, lanterns). */
  Rise: 'rise',
  /** Float off its wall/surface toward the player and hover within arm's reach (touch games). */
  Emerge: 'emerge',
} as const;

/**
 * Something the player hits for points. Hit detection is geometric (a sphere
 * of `radius` around the entity), so it works for rays, thrown objects and
 * hands without physics callbacks.
 */
export const Target = createComponent(
  'Target',
  {
    points: { type: Types.Int32, default: 10, help: 'Negative = penalty (bomb); never breaks the combo.' },
    radius: { type: Types.Float32, default: 0.2, min: 0, label: 'Hit radius (m)', help: '0 = fit the model bounds.' },
    hp: { type: Types.Int32, default: 1 },
    motion: { type: Types.Enum, enum: TargetMotion, default: TargetMotion.None },
    speed: { type: Types.Float32, default: 0.6, help: 'm/s for strafe/approach, Hz for bob/orbit.' },
    amplitude: { type: Types.Float32, default: 0.25, help: 'Meters for bob/strafe/orbit.' },
    lifetime: { type: Types.Float32, default: 0, help: 'Seconds before it leaves. 0 = stays.' },
    missOnExpire: { type: Types.Boolean, default: true },
    fly: { type: Types.Boolean, default: false, help: 'Approach flies at the head in 3D (asteroids, birds) instead of walking.' },
    fireInterval: { type: Types.Float32, default: 0, min: 0, help: 'Seconds between shots at the player (snowballs, bolts). 0 = never fires.' },
    fireSpeed: { type: Types.Float32, default: 4, min: 0, help: 'Projectile speed (m/s); shots fly straight at where the head was, so players can dodge.' },
    age: { type: Types.Float32, default: 0 },
    fireTimer: { type: Types.Float32, default: 0 },
    dying: { type: Types.Float32, default: 0 },
    originX: { type: Types.Float32, default: 0 },
    originY: { type: Types.Float32, default: 0 },
    originZ: { type: Types.Float32, default: 0 },
  },
  'Hittable object that awards points.',
);

const targets = new Set<Entity>();
/** Hit-sphere center in each target's local space (model bounds center). */
const localCenter = new WeakMap<Entity, Vector3>();
const box = new Box3();
const inverse = new Matrix4();

/**
 * Measure a target's model once: hit tests are centered on its bounds (not
 * its origin, which is often at the feet) and radius 0 fits the bounds. The
 * box is taken in local space, so pop-in scale animations do not skew it.
 */
function measure(entity: Entity): void {
  const object = entity.object3D;
  if (!object) return;
  object.updateWorldMatrix(true, true);
  box.setFromObject(object);
  if (box.isEmpty()) return;
  box.applyMatrix4(inverse.copy(object.matrixWorld).invert());
  localCenter.set(entity, box.getCenter(new Vector3()));
  const size = box.getSize(new Vector3());
  if ((entity.getValue(Target, 'radius') ?? 0) <= 0) {
    // Tall models (zombies, people) get a capsule, so fit the radius to the width.
    const width = Math.max(size.x, size.z);
    const radius = size.y > width * 1.5 ? (width / 2) * 0.95 : (Math.max(size.x, size.y, size.z) / 2) * 0.85;
    entity.setValue(Target, 'radius', Math.max(0.05, radius));
  }
  const radius = entity.getValue(Target, 'radius') ?? 0.2;
  localHalfSpan.set(entity, Math.max(0, size.y / 2 - radius));
}

/** World-space center of a target's hit volume. */
export function hitCenter(entity: Entity, out: Vector3): Vector3 {
  const center = localCenter.get(entity);
  return center ? entity.object3D!.localToWorld(out.copy(center)) : entity.object3D!.getWorldPosition(out);
}

/**
 * Centers of the spheres making up a target's hit volume: one sphere for
 * compact targets, a vertical stack (a capsule) for tall ones, so a shot at
 * a zombie's head or legs counts as well as one at its chest.
 */
function hitSpheres(entity: Entity, visit: (center: Vector3, radius: number) => boolean | void): void {
  const radius = entity.getValue(Target, 'radius') ?? 0.2;
  const span = localHalfSpan.get(entity) ?? 0;
  const center = localCenter.get(entity) ?? ORIGIN;
  const steps = span > 0 ? Math.ceil((2 * span) / radius) : 0;
  for (let i = 0; i <= steps; i++) {
    const y = steps ? -span + (2 * span * i) / steps : 0;
    if (visit(entity.object3D!.localToWorld(probe.set(center.x, center.y + y, center.z)), radius)) return;
  }
}
const sphere = new Sphere();
const probe = new Vector3();
const ORIGIN = new Vector3();
/** Local half-height of a target's capsule axis (0 for compact targets). */
const localHalfSpan = new WeakMap<Entity, number>();
const hitPoint = new Vector3();
const tmp = new Vector3();

/** Damage a target. Returns true when this hit destroyed it. */
export function hitTarget(entity: Entity, at?: Vector3, hand: Hand = 'none', damage = 1): boolean {
  if (!entity.hasComponent(Target) || (entity.getValue(Target, 'dying') ?? 0) > 0) return false;
  const hp = (entity.getValue(Target, 'hp') ?? 1) - damage;
  entity.setValue(Target, 'hp', hp);
  const position = at ?? entity.object3D!.getWorldPosition(new Vector3());
  if (hp > 0) {
    entity.object3D?.scale.multiplyScalar(0.9);
    emit('hit', { target: entity, points: 0, at: position, hand });
    return false;
  }
  const points = entity.getValue(Target, 'points') ?? 0;
  let awarded = points;
  if (points >= 0) {
    awarded = addScore(points, position);
  } else {
    addPenalty(points, position);
  }
  entity.setValue(Target, 'dying', 0.0001);
  emit('hit', { target: entity, points: awarded, at: position, hand });
  return true;
}

/** Closest target hit by a ray, with the hit point, or null. */
export function raycastTargets(
  origin: Vector3,
  direction: Vector3,
  maxDistance = 50,
): { entity: Entity; point: Vector3; distance: number } | null {
  const ray = new Ray(origin, direction);
  let best: { entity: Entity; point: Vector3; distance: number } | null = null;
  for (const entity of targets) {
    if (!entity.active || !entity.object3D || (entity.getValue(Target, 'dying') ?? 0) > 0) continue;
    hitSpheres(entity, (center, radius) => {
      sphere.set(center, radius);
      if (!ray.intersectSphere(sphere, hitPoint)) return;
      const distance = hitPoint.distanceTo(origin);
      if (distance > maxDistance || (best && distance >= best.distance)) return;
      best = { entity, point: hitPoint.clone(), distance };
    });
  }
  return best;
}

/** Live targets whose hit sphere overlaps a sphere at `point`. */
export function targetsNear(point: Vector3, radius = 0): Entity[] {
  const hits: Entity[] = [];
  for (const entity of targets) {
    if (!entity.active || !entity.object3D || (entity.getValue(Target, 'dying') ?? 0) > 0) continue;
    hitSpheres(entity, (center, r) => {
      const reach = r + radius;
      if (center.distanceToSquared(point) > reach * reach) return false;
      hits.push(entity);
      return true;
    });
  }
  return hits;
}

export function liveTargets(): Entity[] {
  return [...targets].filter((e) => e.active && !(e.getValue(Target, 'dying') ?? 0));
}

const DEATH_TIME = 0.18;

/** A shot fired by a target (Target.fireInterval) at the player. */
interface Projectile {
  object: Object3D;
  velocity: Vector3;
  age: number;
}
const projectiles: Projectile[] = [];
/** A projectile this close to the head hits the player (meters). */
const PLAYER_HIT_RADIUS = 0.3;
const PROJECTILE_LIFETIME = 8;
/**
 * Pacing so several shooters do not overwhelm a new player (playtest v9: an idle snowball round
 * was lost in 8 s): no shots in the first seconds of a round, at least this long between any two
 * shots, and a short safe window after each hit on the player.
 */
// Round 6 MR laser tag (both reps): drones firing every few seconds each, aimed dead at the head, killed an idle
// player in 15-30 s and no judge ever saw wave 3. Defaults now give an idle player about half a minute and a
// moving one far longer; configureEnemyFire({ minGap, openingGrace, spread }) tunes them.
let OPENING_GRACE = 4;
let MIN_SHOT_GAP = 2.5;
const HIT_GRACE = 1.5;
/** Aim error at the head (metres, uniform in a disc): about half the shots miss a player who stands still. */
let AIM_SPREAD = 0.45;
let lastShotAt = -Infinity;
let safeUntil = -Infinity;
let createProjectile: () => Object3D = () =>
  new Mesh(new SphereGeometry(0.07, 14, 10), new MeshStandardMaterial({ color: 0xff5a3c, emissive: 0xff5a3c, emissiveIntensity: 0.6 }));

/**
 * Look of the shots targets fire at the player (default: a small glowing ball).
 * `configureEnemyFire({ create: () => snowballMesh() })`.
 */
export function configureEnemyFire(options: {
  create?: () => Object3D;
  /** Seconds between any two enemy shots (default 2.5). */
  minGap?: number;
  /** Seconds at the start of a round with no enemy fire (default 4). */
  openingGrace?: number;
  /** Aim error at the head in metres (default 0.45; 0 = every shot is aimed dead on). */
  spread?: number;
}): void {
  if (options.create) createProjectile = options.create;
  if (options.minGap !== undefined) MIN_SHOT_GAP = options.minGap;
  if (options.openingGrace !== undefined) OPENING_GRACE = options.openingGrace;
  if (options.spread !== undefined) AIM_SPREAD = options.spread;
}

/** Shots currently in flight, for deflecting or shooting them down (see kit SweptPoint). */
export function liveProjectiles(): Object3D[] {
  return projectiles.map((p) => p.object);
}

/** Remove a shot in flight (deflected, blocked or shot down); emits 'projectile-destroyed'. */
export function destroyProjectile(object: Object3D): boolean {
  const index = projectiles.findIndex((p) => p.object === object);
  if (index < 0) return false;
  projectiles.splice(index, 1);
  object.removeFromParent();
  emit('projectile-destroyed', { at: object.position.clone() });
  return true;
}

export class TargetSystem extends createSystem({
  targets: { required: [Target] },
}) {
  private head = new Vector3();
  private toward = new Vector3();

  init(): void {
    exposeDebug('targets', {
      live: () => liveTargets().length,
      /** World positions of live targets, rounded to cm. */
      positions: () =>
        liveTargets().map((e) => e.object3D?.getWorldPosition(new Vector3()).toArray().map((v) => Math.round(v * 100) / 100)),
      hitAll: () => liveTargets().filter((e) => (e.getValue(Target, 'points') ?? 0) > 0).map((e) => hitTarget(e)).length,
    });
    const track = (entity: Entity) => {
      targets.add(entity);
      if (!localCenter.has(entity)) measure(entity);
      // Moving since before a reload: keep the origin its motion is based on.
      if ((entity.getValue(Target, 'age') ?? 0) > 0) return;
      const p = entity.object3D?.position;
      if (p) {
        entity.setValue(Target, 'originX', p.x);
        entity.setValue(Target, 'originY', p.y);
        entity.setValue(Target, 'originZ', p.z);
      }
    };
    // Scene-authored targets can exist before this system registers.
    for (const entity of this.queries.targets.entities) track(entity);
    for (const { object } of projectiles) this.scene.add(object);
    this.cleanupFuncs.push(
      // game.elapsed restarts each round, so the pacing clocks must too.
      on('reset', () => {
        lastShotAt = -Infinity;
        safeUntil = -Infinity;
      }),
      this.queries.targets.subscribe('qualify', track),
      // Entities are pooled and reused after dispose(): drop per-entity state with the entity.
      this.queries.targets.subscribe('disqualify', (entity) => {
        targets.delete(entity);
        localCenter.delete(entity);
        localHalfSpan.delete(entity);
      }),
      () => {
        targets.clear();
        // Shots in flight carry on after a reload.
        for (const { object } of projectiles) object.removeFromParent();
      },
    );
  }

  private remove(entity: Entity): void {
    targets.delete(entity);
    despawn(entity);
  }

  update(delta: number): void {
    // Substitutes a standing eye height until the headset reports a pose, so
    // head-relative motion (Emerge, Approach) never aims at the floor.
    headPosition(this.player.head, this.head);
    for (const entity of [...this.queries.targets.entities]) {
      const object = entity.object3D;
      if (!object) continue;
      const dying = entity.getValue(Target, 'dying') ?? 0;
      if (dying > 0) {
        const t = dying + delta;
        entity.setValue(Target, 'dying', t);
        object.scale.setScalar(Math.max(0.001, 1 + t * 4) * (1 - t / DEATH_TIME));
        if (t >= DEATH_TIME) this.remove(entity);
        continue;
      }
      const age = (entity.getValue(Target, 'age') ?? 0) + delta;
      entity.setValue(Target, 'age', age);
      const speed = entity.getValue(Target, 'speed') ?? 0.6;
      const amplitude = entity.getValue(Target, 'amplitude') ?? 0.25;
      const ox = entity.getValue(Target, 'originX') ?? 0;
      const oy = entity.getValue(Target, 'originY') ?? 0;
      const oz = entity.getValue(Target, 'originZ') ?? 0;
      switch (entity.getValue(Target, 'motion')) {
        case TargetMotion.Bob:
          object.position.y = oy + Math.sin(age * speed * Math.PI * 2) * amplitude;
          break;
        case TargetMotion.Strafe:
          object.position.x = ox + Math.sin(age * speed) * amplitude * 4;
          break;
        case TargetMotion.Rise:
          object.position.set(
            ox + Math.sin(age * 1.3 + oz) * amplitude * 0.4,
            oy + age * speed,
            oz + Math.cos(age * 1.1 + ox) * amplitude * 0.2,
          );
          break;
        case TargetMotion.Orbit:
          object.position.set(
            ox + Math.cos(age * speed * Math.PI * 2) * amplitude,
            oy,
            oz + Math.sin(age * speed * Math.PI * 2) * amplitude,
          );
          break;
        case TargetMotion.Emerge: {
          // Each target settles at its own spot within reach: toward the wall
          // it came from, spread sideways and in height by its index, and
          // beyond where resting hands sit, so players have to reach for it.
          const spread = ((entity.index * 0.618034) % 1) - 0.5;
          this.toward.set(ox - this.head.x, 0, oz - this.head.z);
          if (this.toward.lengthSq() < 1e-6) this.toward.set(0, 0, -1);
          this.toward.normalize().applyAxisAngle(UP, spread * 1.2);
          tmp.copy(this.head).addScaledVector(this.toward, EMERGE_REACH);
          // Around shoulder height: low enough to reach, above hands resting at the waist (playtest v8).
          tmp.y = Math.max(0.8, this.head.y - 0.15 + spread * 0.4);
          this.toward.copy(tmp).sub(object.position);
          const distance = this.toward.length();
          if (distance > 0.01) object.position.addScaledVector(this.toward.normalize(), Math.min(speed * delta, distance));
          object.position.y += Math.sin(age * 2.4) * amplitude * delta;
          tmp.copy(this.head);
          tmp.y = object.position.y;
          object.lookAt(tmp);
          break;
        }
        case TargetMotion.Approach: {
          const fly = entity.getValue(Target, 'fly') ?? false;
          this.toward.copy(this.head).sub(object.position);
          if (!fly) this.toward.y = 0;
          const distance = this.toward.length();
          // Walkers reach you at 0.6 m (horizontal). Fliers must get to the face: at 0.6 m + radius
          // a shield held at a natural 0.45 m never got the chance to block (v23 meteor shield).
          if (distance < (fly ? 0.25 + (entity.getValue(Target, 'radius') ?? 0.2) : 0.6)) {
            emit('reached', { entity });
            game.loseLife();
            entity.setValue(Target, 'dying', 0.0001);
            break;
          }
          object.position.addScaledVector(this.toward.normalize(), speed * delta);
          tmp.copy(this.head);
          if (!fly) tmp.y = object.position.y;
          object.lookAt(tmp);
          break;
        }
      }
      const fireInterval = entity.getValue(Target, 'fireInterval') ?? 0;
      if (fireInterval > 0 && game.playing) {
        const timer = (entity.getValue(Target, 'fireTimer') ?? 0) + delta;
        const now = game.elapsed;
        // A shooter held back by the pacing keeps its full timer and fires when allowed.
        if (timer >= fireInterval && now >= OPENING_GRACE && now - lastShotAt >= MIN_SHOT_GAP) {
          entity.setValue(Target, 'fireTimer', 0);
          lastShotAt = now;
          this.fire(entity);
        } else entity.setValue(Target, 'fireTimer', Math.min(timer, fireInterval));
      }
      const lifetime = entity.getValue(Target, 'lifetime') ?? 0;
      if (lifetime > 0 && age >= lifetime) {
        if (entity.getValue(Target, 'missOnExpire') && (entity.getValue(Target, 'points') ?? 0) > 0) {
          const at = object.getWorldPosition(new Vector3());
          registerMiss(at);
          emit('miss', { at, hand: 'none', reason: 'expired' });
        }
        entity.setValue(Target, 'dying', 0.0001);
      }
    }
    this.updateProjectiles(delta);
  }

  private fire(entity: Entity): void {
    const object = entity.object3D;
    if (!object) return;
    const shot = createProjectile();
    hitCenter(entity, shot.position);
    const aim = this.head.clone();
    if (AIM_SPREAD > 0) {
      const a = Math.random() * Math.PI * 2;
      const r = AIM_SPREAD * Math.sqrt(Math.random());
      aim.x += Math.cos(a) * r;
      aim.y += Math.sin(a) * r * 0.6;
    }
    const velocity = aim.sub(shot.position).normalize().multiplyScalar(entity.getValue(Target, 'fireSpeed') ?? 4);
    this.scene.add(shot);
    projectiles.push({ object: shot, velocity, age: 0 });
    emit('enemy-fire', { entity, at: shot.position.clone() });
  }

  private updateProjectiles(delta: number): void {
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      p.age += delta;
      // Swept test so a fast shot cannot skip past the head between frames.
      const from = tmp.copy(p.object.position);
      p.object.position.addScaledVector(p.velocity, delta);
      const segment = this.toward.copy(p.object.position).sub(from);
      const t = segment.lengthSq() > 0 ? Math.min(1, Math.max(0, this.head.clone().sub(from).dot(segment) / segment.lengthSq())) : 0;
      const closest = from.addScaledVector(segment, t);
      if (closest.distanceTo(this.head) < PLAYER_HIT_RADIUS && game.playing) {
        projectiles.splice(i, 1);
        p.object.removeFromParent();
        if (game.elapsed < safeUntil) continue;
        safeUntil = game.elapsed + HIT_GRACE;
        emit('player-hit', { at: p.object.position.clone() });
        game.loseLife();
      } else if (p.age > PROJECTILE_LIFETIME || !game.playing) {
        projectiles.splice(i, 1);
        p.object.removeFromParent();
      }
    }
  }
}
