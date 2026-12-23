/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { emit } from './events.js';
import {
  createSystem,
  Entity,
  Grabbed,
  PhysicsBody,
  PhysicsManipulation,
  PhysicsState,
  PhysicsSystem,
  Vector3,
} from '@iwsdk/core';

/** Tracking spikes must not launch objects out of the arena. */
const MAX_THROW_SPEED = 11;
/**
 * Release velocity is the fastest hand displacement over any THROW_WINDOW
 * span in the last PEAK_SECONDS before letting go. Per-frame deltas are
 * unusable: frame times jitter (a 5 ms frame after a 120 ms one turns 2 cm of
 * hand motion into a 4 m/s spike), so each estimate spans several frames.
 * Taking the peak, not the final span, keeps throws strong when the hand
 * slows down just before release, as real throws do.
 */
const THROW_WINDOW = 0.08;
const PEAK_SECONDS = 0.25;
/**
 * A late release still throws: when the hand made a decisive swing (at least
 * LATE_THROW_SPEED) and then held still within REST_DRIFT of where it stopped,
 * opening the hand up to LATE_RELEASE_SECONDS after the swing throws with that
 * swing. Players often let go a beat after the arm stops, and emulated or
 * scripted input (a release step after the swing step, 10-15 fps headless
 * frames) usually does; with only PEAK_SECONDS those throws dropped at the
 * player's feet. Slow carries and a hand that moved on after the swing keep
 * the PEAK_SECONDS rule, and a longer rest just drops.
 */
const LATE_RELEASE_SECONDS = 0.75;
const LATE_THROW_SPEED = 2;
const REST_DRIFT = 0.05;
/** Trail history kept while held (seconds). */
const TRAIL_SECONDS = LATE_RELEASE_SECONDS + 0.25;

/** Recent hand-driven positions of a held body (system clock time). */
const heldTrail = new WeakMap<Entity, Array<{ t: number; p: Vector3 }>>();
/** Seconds of updates so far; timestamps heldTrail, so it outlives a reloaded system just like the trails. */
let clock = 0;
const pendingThrow = new Map<Entity, Vector3>();
const position = new Vector3();

/**
 * Stable grab-and-throw for every grabbable dynamic physics body (thrower
 * balls, toy-box toys, your own props).
 *
 * While held, the body is pinned to the hand. Core drives held dynamic bodies
 * with a target transform that overshoots when one frame runs several physics
 * steps (low frame rates, the emulator); the error grows each frame until the
 * body swings around the hand at 100+ m/s and knocks nearby bodies through the
 * floor (T296694541). Teleporting it to the held pose with zero velocity
 * leaves that target nothing to correct.
 *
 * On release the body is thrown with the hand's peak velocity over a
 * THROW_WINDOW span just before letting go (or before the hand came to rest
 * after a decisive swing); a release without real motion just drops it.
 */
/**
 * Optional throw assist: given a released body, where it left the hand and its release velocity, return a
 * corrected velocity (or null to keep it). The thrower block registers one that bends a throw aimed near a target.
 */
export type ThrowAssist = (entity: Entity, from: Vector3, velocity: Vector3) => Vector3 | null;
let throwAssist: ThrowAssist | null = null;
export function setThrowAssist(assist: ThrowAssist | null): void {
  throwAssist = assist;
}

/**
 * Minimum speed for a deliberate throw of this body (m/s). A release that measured real forward motion but is slower
 * keeps its direction and is boosted to this speed. For rolled and launched objects (bowling balls, slingshot stones,
 * curling stones, skee balls) where laggy input or a short swing otherwise makes the object creep or drop
 * (round 20: bowling and slingshot builds never reached the pins or the castle). A release with no measurable motion
 * still just drops. Pass 0 to clear.
 */
const minThrow = new WeakMap<Entity, number>();
export function setMinThrowSpeed(entity: Entity, speed: number): void {
  if (speed > 0) minThrow.set(entity, speed);
  else minThrow.delete(entity);
}

export class HeldPhysicsSystem extends createSystem({
  held: { required: [PhysicsBody, Grabbed] },
}) {
  init(): void {
    this.cleanupFuncs.push(this.queries.held.subscribe('disqualify', (entity) => this.release(entity)));
  }

  private release(entity: Entity): void {
    const trail = heldTrail.get(entity) ?? [];
    heldTrail.delete(entity);
    const object = entity.object3D;
    if (!object || !isDynamic(entity)) return;
    // The body can sit at a stale pose when the grab ends; pin it to where
    // the hand let go, then throw on the next update (after the grab
    // system's own release).
    this.world.getSystem(PhysicsSystem)?.setBodyTransform(entity, {
      position: object.position,
      quaternion: object.quaternion,
    });
    let velocity = releaseVelocity(trail);
    const floor = minThrow.get(entity);
    if (floor) {
      // Floored bodies (bowling balls, slingshot stones): a deliberate push in the last 0.8 s counts even if the hand
      // stopped before letting go (laggy input, short swing). Throw along that push at max(floor, its speed).
      const push = peakSpan(trail, 0.8);
      if (push && push.length() > 0.5 && (!velocity || velocity.length() < floor)) velocity = push.setLength(Math.max(floor, push.length()));
    }
    // Too short to measure (grabbed and let go within a frame or two): just drop it.
    if (!velocity) {
      emit('released', { entity, velocity: null });
      return;
    }
    if (velocity.length() > MAX_THROW_SPEED) velocity.setLength(MAX_THROW_SPEED);
    pendingThrow.set(entity, velocity);
    emit('released', { entity, velocity: velocity.clone() });
  }

  update(delta: number): void {
    clock += delta;
    for (const [entity, velocity] of pendingThrow) {
      pendingThrow.delete(entity);
      if (!entity.active || entity.hasComponent(Grabbed)) continue;
      const from = entity.object3D?.getWorldPosition(new Vector3());
      const assisted = from && throwAssist ? throwAssist(entity, from, velocity) : null;
      if (assisted) velocity.copy(assisted);
      entity.addComponent(PhysicsManipulation, { linearVelocity: [velocity.x, velocity.y, velocity.z] });
    }
    const physics = this.world.getSystem(PhysicsSystem);
    if (!physics) return;
    for (const entity of this.queries.held.entities) {
      const object = entity.object3D;
      if (!object || !isDynamic(entity)) continue;
      let trail = heldTrail.get(entity);
      if (!trail) heldTrail.set(entity, (trail = []));
      trail.push({ t: clock, p: object.getWorldPosition(position).clone() });
      while (trail.length > 2 && clock - trail[0].t > TRAIL_SECONDS) trail.shift();
      physics.setBodyTransform(entity, { position: object.position, quaternion: object.quaternion });
    }
  }
}

/**
 * Throw velocity from a held trail: the peak THROW_WINDOW span starting in the
 * last PEAK_SECONDS or, when the hand came to rest after a decisive swing, the
 * peak span that ends once the rest has begun, at most LATE_RELEASE_SECONDS
 * before letting go, whichever is faster. Null when the trail is too short.
 */
/** Fastest THROW_WINDOW span within the last `seconds` of the trail (null if the trail is too short). */
function peakSpan(trail: ReadonlyArray<{ t: number; p: Vector3 }>, seconds: number): Vector3 | null {
  const last = trail[trail.length - 1];
  if (!last) return null;
  let best: Vector3 | null = null;
  for (let a = 0; a < trail.length; a++) {
    if (last.t - trail[a].t > seconds) continue;
    const b = trail.findIndex((point, k) => k > a && point.t - trail[a].t >= THROW_WINDOW);
    if (b < 0) break;
    const span = trail[b].p.clone().sub(trail[a].p).divideScalar(trail[b].t - trail[a].t);
    if (!best || span.lengthSq() > best.lengthSq()) best = span;
  }
  return best;
}

function releaseVelocity(trail: ReadonlyArray<{ t: number; p: Vector3 }>): Vector3 | null {
  const last = trail[trail.length - 1];
  if (!last) return null;
  // First sample of the final rest: every sample from here on is within REST_DRIFT of the release point.
  let rest = trail.length - 1;
  while (rest > 0 && trail[rest - 1].p.distanceTo(last.p) <= REST_DRIFT) rest--;
  let recent: Vector3 | null = null;
  let late: Vector3 | null = null;
  for (let a = 0; a < trail.length; a++) {
    // The first sample at least THROW_WINDOW after `a` closes the span.
    const b = trail.findIndex((point, k) => k > a && point.t - trail[a].t >= THROW_WINDOW);
    if (b < 0) break;
    const span = trail[b].p.clone().sub(trail[a].p).divideScalar(trail[b].t - trail[a].t);
    if (last.t - trail[a].t <= PEAK_SECONDS && (!recent || span.lengthSq() > recent.lengthSq())) recent = span;
    const settled = b >= rest && last.t - trail[b].t <= LATE_RELEASE_SECONDS;
    if (settled && (!late || span.lengthSq() > late.lengthSq())) late = span;
  }
  if (late && late.length() >= LATE_THROW_SPEED && (!recent || late.lengthSq() > recent.lengthSq())) return late;
  return recent;
}

function isDynamic(entity: Entity): boolean {
  return (entity.getValue(PhysicsBody, 'state') ?? PhysicsState.Dynamic) === PhysicsState.Dynamic;
}
