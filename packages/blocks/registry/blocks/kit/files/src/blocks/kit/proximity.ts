/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * "The player is near X" and "the hand reaches X": proximity triggers that measure from the head (the camera's world
 * position, so walking up, leaning in, a teleport and a stick move all count) or from the hands (a tracked hand's grip
 * and index tip, a controller's grip and tip), never from `world.player.position`.
 *
 * ```ts
 * proximity(world, fish, { name: 'fish scatter', radius: 1.5, onEnter: (f) => scatter(f) });
 * proximity(world, pearls, { name: 'pearls', radius: 0.7, once: true, onEnter: (p, i) => collect(i) }); // walk onto one
 * proximity(world, pearls, { name: 'pearl reach', radius: 0.15, from: 'hands', once: true, onEnter: (p, i) => collect(i) });
 * ```
 *
 * Muse round 2 coral reef ("schools of fish that ... scatter when I get close"), v95 kit: s2 measured the pearl pickup
 * and the scatter from `world.player.position`, the locomotion rig, which moves only on a teleport or a stick move, so
 * walking up to a school did nothing; s1 measured from the head but put every school centre on a 2.6-4.0 m circle
 * around the head each frame, so no fish ever came closer than 1.71 m while they scattered inside 1.15 m. Judges of
 * both: "the fish don't scatter". A watcher that never fires although the player moved toward its targets, or whose
 * targets move with the player, logs one console warning with its radius and the closest approach.
 */

import { createSystem, Object3D, Vector3, type World } from '@iwsdk/core';
import { exposeDebug } from './debug.js';
import type { HandSide } from './hands.js';
import { headPosition } from './pose.js';

/** Where distance is measured from: the head (default), the hands, or whichever of them is nearer. */
export type ProximityFrom = 'head' | 'hands' | 'either';
/** What came near: the head or one hand. */
export type ProximityBy = 'head' | HandSide;
/** An object (its world position), a fixed world point, or an IWSDK entity (its object3D). */
export type ProximityTarget = Object3D | Vector3 | { object3D?: Object3D | null };
/** One target, a list (read every frame, so pushes and splices count) or a function returning the current list. */
export type ProximityTargets<T extends ProximityTarget = ProximityTarget> = T | readonly T[] | (() => readonly T[]);

export interface ProximityInfo<T extends ProximityTarget = ProximityTarget> {
  /** Distance in metres when it fired, measured the watcher's way (on the floor plane or 3D). */
  distance: number;
  /** What came near: 'head', 'left' or 'right'. */
  by: ProximityBy;
  /** The target's world position at that moment (a copy). */
  position: Vector3;
  watcher: ProximityWatcher<T>;
}

export interface ProximityOptions<T extends ProximityTarget = ProximityTarget> {
  /** Fires when the distance drops to this (metres). Make it larger than the closest the target ever gets. */
  radius: number;
  /** A target counts as left once farther than this (hysteresis, so it does not flicker). Default radius + 20% (>= 0.1 m). */
  exitRadius?: number;
  /** 'head' (default): the player walking, leaning or teleporting up to it. 'hands': a hand reaching it. 'either'. */
  from?: ProximityFrom;
  /**
   * Measure on the floor plane, ignoring height. Default: true from the head (a pearl on the sand counts when you stand
   * over it; the eyes are 1.4 m above it), false from the hands (the hand has to really reach it).
   */
  horizontal?: boolean;
  /** Each target fires onEnter at most once (and onExit once after it) until `reset()`: pickups. */
  once?: boolean;
  /** Hidden targets (visible false on them or a parent) are skipped, so a collected pearl never fires again. */
  includeHidden?: boolean;
  /** Shown in warnings and `__iwsdkBlocks.proximity`. */
  name?: string;
  /** Start disabled (`watcher.enabled = true` later). */
  enabled?: boolean;
  onEnter?: (target: T, index: number, info: ProximityInfo<T>) => void;
  onExit?: (target: T, index: number, info: ProximityInfo<T>) => void;
}

export interface ProximityWatcher<T extends ProximityTarget = ProximityTarget> {
  readonly name: string;
  radius: number;
  exitRadius: number;
  /** While false nothing fires and nothing is measured. */
  enabled: boolean;
  /** Is this target inside now (no argument: is any)? */
  inside(target?: T): boolean;
  /** This target's distance now (no argument: the nearest target's); Infinity when not measured. */
  distance(target?: T): number;
  /** The nearest any target has come since the start (or `reset()`), the watcher's way of measuring. */
  readonly closest: number;
  /** Enters so far (all targets). */
  readonly enters: number;
  /** Replace the targets. */
  setTargets(targets: ProximityTargets<T>): void;
  /** Forget who is inside and re-arm `once` targets (a Restart); the closest approach starts over. */
  reset(): void;
  /** Stop watching for good. */
  stop(): void;
}

/** A watcher that never fired is checked after this long (seconds) ... */
const WARN_AFTER = 5;
/** ... and once the head has moved this far (metres, teleports included) ... */
const WARN_HEAD_TRAVEL = 1;
/** ... and the closest approach has not improved (by 5 cm) for this long. */
const WARN_SETTLED = 2;
/** Targets whose centre moved with the head at least this much (regression slope) are tied to the player. */
const FOLLOW_SLOPE = 0.6;
/** The player got this much closer than at the start: they went toward the targets ... */
const APPROACH = 1;
/** ... and came within this many radii (at least radius + 0.5 m) without getting inside: a near miss. */
const NEAR_MISS = 2;

type MemberState = { inside: boolean; entered: boolean; exited: boolean; distance: number; by: ProximityBy; dy: number; seen: number };
type Points = { head: Vector3; hands: Record<HandSide, Vector3[]> };
/** What ProximitySystem drives. */
interface Ticking {
  tick(points: Points, dt: number, dhx: number, dhz: number): void;
  /** The XR session started or ended: the head jumped between the desktop view and the headset pose. */
  restartCoverage(): void;
  debug(): Record<string, unknown>;
}

const HANDS: HandSide[] = ['left', 'right'];

class Watcher<T extends ProximityTarget> implements ProximityWatcher<T>, Ticking {
  readonly name: string;
  radius: number;
  exitRadius: number;
  enabled: boolean;
  readonly from: ProximityFrom;
  readonly horizontalHead: boolean;
  readonly horizontalHands: boolean;
  private source: ProximityTargets<T>;
  private readonly states = new Map<T, MemberState>();
  private frame = 0;
  private stopped = false;
  private enterCount = 0;
  private exitCount = 0;
  private nearest = Infinity;
  private nearestBy: ProximityBy = 'head';
  // Coverage: did the player ever get close, and do the targets move with the player?
  private elapsed = 0;
  private headTravel = 0;
  private startNearest = Infinity;
  private closestSeen = Infinity;
  private closestDy = 0;
  private closestBy: ProximityBy = 'head';
  /** Seconds since the closest approach last improved by 5 cm (from `settleMark`, so a slow walk-up counts). */
  private sinceClosest = 0;
  private settleMark = Infinity;
  private sumDot = 0;
  private sumHead2 = 0;
  private readonly lastCentre = new Vector3();
  private lastCount = -1;
  private everShown = false;
  private warned = false;
  private warnedHidden = false;
  warning = '';
  private failed = false;

  constructor(
    private readonly system: ProximitySystem,
    targets: ProximityTargets<T>,
    private readonly opts: ProximityOptions<T>,
  ) {
    this.name = opts.name ?? `proximity ${system.watchers.length + 1}`;
    if (!(Number(opts.radius) > 0)) throw new Error(`proximity "${this.name}": radius must be a positive number of metres`);
    this.radius = Number(opts.radius);
    this.exitRadius = Math.max(this.radius, opts.exitRadius ?? this.radius + Math.max(0.1, this.radius * 0.2));
    this.enabled = opts.enabled ?? true;
    this.from = opts.from === 'hands' || opts.from === 'either' ? opts.from : 'head';
    this.horizontalHead = opts.horizontal ?? true;
    this.horizontalHands = opts.horizontal ?? false;
    this.source = targets;
  }

  get closest(): number {
    return this.closestSeen;
  }

  get enters(): number {
    return this.enterCount;
  }

  inside(target?: T): boolean {
    if (target !== undefined) return !!this.states.get(target)?.inside;
    for (const s of this.states.values()) if (s.inside) return true;
    return false;
  }

  distance(target?: T): number {
    if (target !== undefined) return this.states.get(target)?.distance ?? Infinity;
    return this.nearest;
  }

  setTargets(targets: ProximityTargets<T>): void {
    this.source = targets;
  }

  reset(): void {
    this.states.clear();
    this.nearest = Infinity;
    this.restartCoverage();
  }

  restartCoverage(): void {
    this.startNearest = Infinity;
    this.closestSeen = Infinity;
    this.sinceClosest = 0;
    this.settleMark = Infinity;
    this.elapsed = 0;
    this.headTravel = 0;
    this.sumDot = 0;
    this.sumHead2 = 0;
    this.lastCount = -1;
  }

  stop(): void {
    this.stopped = true;
    const i = this.system.watchers.indexOf(this);
    if (i >= 0) this.system.watchers.splice(i, 1);
  }

  /** The current target list, as given (indexes passed to the callbacks are indexes into it; empty slots are skipped). */
  private list(): readonly (T | null | undefined)[] {
    const s = this.source as unknown;
    if (typeof s === 'function') {
      try {
        return (s as () => readonly T[])() ?? [];
      } catch (error) {
        this.fail('targets()', error);
        return [];
      }
    }
    if (Array.isArray(s)) return s as T[];
    return s == null ? [] : [s as T];
  }

  /** One frame. `points` are this frame's head and tracked hand positions; (dhx, dhz) the head's move since the last. */
  tick(points: Points, dt: number, dhx: number, dhz: number): void {
    if (this.stopped || !this.enabled) return;
    const frame = ++this.frame;
    const list = this.list();
    this.elapsed += dt;
    const moved = Math.hypot(dhx, dhz);
    this.headTravel += moved;
    let nearest = Infinity;
    let nearestBy: ProximityBy = 'head';
    let nearestDy = 0;
    let shown = 0;
    let cx = 0;
    let cz = 0;
    for (let i = 0; i < list.length; i++) {
      const target = list[i];
      if (target == null) continue;
      let state = this.states.get(target);
      if (!state) {
        state = { inside: false, entered: false, exited: false, distance: Infinity, by: 'head', dy: 0, seen: frame };
        this.states.set(target, state);
      }
      state.seen = frame;
      // The player is meant to walk up to a head watcher's targets: tell the motion block's head keep-out (v96, it
      // pushes big wanderers out of the player's face) to leave them reachable, or a trigger inside the keep-out
      // distance could never fire. `setKeepOut(obj, metres)` in the app still forces a clearance.
      if (this.from !== 'hands') markReachable(target);
      const position = targetPosition(target, this.opts.includeHidden === true, scratch);
      if (!position) {
        // Not there (hidden): it cannot be near. It leaves quietly, so a collected pearl never fires onExit or onEnter.
        state.inside = false;
        state.distance = Infinity;
        continue;
      }
      shown++;
      cx += position.x;
      cz += position.z;
      this.measure(points, position, state);
      if (state.distance < nearest) {
        nearest = state.distance;
        nearestBy = state.by;
        nearestDy = state.dy;
      }
      if (!state.inside && state.distance <= this.radius) {
        state.inside = true;
        this.enterCount++;
        if (!(this.opts.once && state.entered)) {
          state.entered = true;
          if (this.opts.onEnter) this.call('onEnter', () => this.opts.onEnter!(target, i, this.info(state!, position)));
        }
      } else if (state.inside && state.distance > this.exitRadius) {
        state.inside = false;
        this.exitCount++;
        if (!(this.opts.once && state.exited)) {
          state.exited = true;
          if (this.opts.onExit) this.call('onExit', () => this.opts.onExit!(target, i, this.info(state!, position)));
        }
      }
      if (this.stopped) return;
    }
    // Targets that left the list: forget them (a pooled object that comes back starts fresh).
    if (this.states.size > list.length) for (const [t, s] of this.states) if (s.seen !== frame) this.states.delete(t);
    this.nearest = nearest;
    this.nearestBy = nearestBy;
    this.cover(shown, cx, cz, nearest, nearestBy, nearestDy, dt, dhx, dhz, list.length);
  }

  /** Distance from the nearest measuring point, which point it was, and the height difference (target - point). */
  private measure(points: Points, p: Vector3, state: MemberState): void {
    let best = Infinity;
    let by: ProximityBy = 'head';
    let dy = 0;
    if (this.from !== 'hands') {
      const h = points.head;
      best = this.horizontalHead ? Math.hypot(p.x - h.x, p.z - h.z) : p.distanceTo(h);
      dy = p.y - h.y;
    }
    if (this.from !== 'head') {
      for (const side of HANDS) {
        for (const q of points.hands[side]) {
          const d = this.horizontalHands ? Math.hypot(p.x - q.x, p.z - q.z) : p.distanceTo(q);
          if (d < best) {
            best = d;
            by = side;
            dy = p.y - q.y;
          }
        }
      }
    }
    state.distance = best;
    state.by = by;
    state.dy = dy;
  }

  private info(state: MemberState, position: Vector3): ProximityInfo<T> {
    return { distance: state.distance, by: state.by, position: position.clone(), watcher: this };
  }

  private call(kind: string, fn: () => void): void {
    try {
      fn();
    } catch (error) {
      this.fail(kind, error);
    }
  }

  private fail(kind: string, error: unknown): void {
    if (this.failed) return;
    this.failed = true;
    console.error(`[proximity] "${this.name}" ${kind} threw (later errors are not logged)`, error);
  }

  /**
   * Coverage. A trigger that can never fire looks fine in code: the targets keep away from the head (they are placed
   * around the player every frame), the radius is below their closest approach, or a 3D test from the head cannot
   * reach something on the floor. Track the closest approach and whether the targets move with the head, and say so once.
   */
  private cover(shown: number, cx: number, cz: number, nearest: number, by: ProximityBy, dy: number, dt: number, dhx: number, dhz: number, total: number): void {
    if (shown > 0) {
      this.everShown = true;
      if (!Number.isFinite(this.startNearest)) this.startNearest = nearest;
      if (nearest < this.settleMark - 0.05) {
        this.settleMark = nearest;
        this.sinceClosest = 0;
      } else {
        this.sinceClosest += dt;
      }
      if (nearest < this.closestSeen) {
        this.closestSeen = nearest;
        this.closestDy = dy;
        this.closestBy = by;
      }
      cx /= shown;
      cz /= shown;
      // How much of the head's motion the targets' centre followed (least-squares slope over every frame).
      if (shown === this.lastCount) {
        this.sumDot += (cx - this.lastCentre.x) * dhx + (cz - this.lastCentre.z) * dhz;
        this.sumHead2 += dhx * dhx + dhz * dhz;
      }
      this.lastCentre.set(cx, 0, cz);
    }
    this.lastCount = shown;
    if (!this.warnedHidden && !this.everShown && total > 0 && this.elapsed >= WARN_AFTER) {
      this.warnedHidden = true;
      this.warn(
        `[proximity] "${this.name}" watches ${total} target${total === 1 ? '' : 's'} that ${total === 1 ? 'is' : 'are all'} hidden (visible false on it or a parent), and hidden targets never trigger. Pass the visible object, a Group or a Vector3 as the target, or set includeHidden: true.`,
      );
    }
    if (this.warned || this.enterCount > 0) return;
    if (this.elapsed < WARN_AFTER || this.headTravel < WARN_HEAD_TRAVEL || this.sinceClosest < WARN_SETTLED) return;
    if (!(this.closestSeen > this.radius) || !Number.isFinite(this.closestSeen)) return;
    const follows = this.sumHead2 > 1e-6 && this.sumDot / this.sumHead2 >= FOLLOW_SLOPE;
    const height = this.closestBy === 'head' && !this.horizontalHead && Math.abs(this.closestDy) >= this.radius;
    const approached =
      this.startNearest - this.closestSeen >= APPROACH && this.closestSeen <= Math.max(this.radius * NEAR_MISS, this.radius + 0.5);
    if (!follows && !height && !approached) return;
    this.warned = true;
    const m = (v: number) => `${v.toFixed(2)} m`;
    const how = this.from === 'hands' ? 'from the hands' : this.from === 'either' ? 'from the head or a hand' : `from the head${this.horizontalHead ? ', on the floor plane' : ''}`;
    let text = `[proximity] "${this.name}" never fired: radius ${m(this.radius)} (${how}), but the closest any target came is ${m(this.closestSeen)}, after the head moved ${m(this.headTravel)}.`;
    if (follows) {
      text += ` The targets move with the player: when the head moves they move along (placed relative to the head or camera every frame?), so walking up to them can never trigger it. Give them fixed places or paths in the world the player can walk to (the start spot, not the head), or make the radius larger than ${m(this.closestSeen)}.`;
    } else if (height) {
      text += ` Most of that gap is height (the target is ${m(Math.abs(this.closestDy))} ${this.closestDy < 0 ? 'below' : 'above'} the eyes): measure on the floor plane (leave out horizontal: false) or from the hands (from: 'either').`;
    } else {
      text += ` The player came ${m(this.startNearest - this.closestSeen)} closer but never inside the radius: make the radius larger than the closest approach, or put the targets where the player can get within ${m(this.radius)}.`;
    }
    this.warn(text);
  }

  private warn(text: string): void {
    this.warning = text;
    console.warn(text);
  }

  debug(): Record<string, unknown> {
    let inside = 0;
    for (const s of this.states.values()) if (s.inside) inside++;
    const r = (v: number) => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);
    return {
      name: this.name,
      radius: this.radius,
      exitRadius: this.exitRadius,
      from: this.from,
      horizontal: this.from === 'hands' ? this.horizontalHands : this.horizontalHead,
      enabled: this.enabled && !this.stopped,
      targets: this.states.size,
      inside,
      enters: this.enterCount,
      exits: this.exitCount,
      distance: r(this.nearest),
      by: this.nearestBy,
      closest: r(this.closestSeen),
      closestBy: this.closestBy,
      headTravel: r(this.headTravel),
      follows: this.sumHead2 > 1e-6 ? r(this.sumDot / this.sumHead2) : null,
      warning: this.warning,
    };
  }
}

const scratch = new Vector3();

/** Flags an object as something the player walks up to (read by the motion block's keep-out). */
function markReachable(target: ProximityTarget): void {
  const object = (target as Object3D).isObject3D ? (target as Object3D) : (target as { object3D?: Object3D | null }).object3D;
  if (object && !(target as Vector3).isVector3 && object.userData && object.userData.proximityTarget !== true) {
    object.userData.proximityTarget = true;
  }
}

/** World position of a target, or null when it is hidden (and hidden ones are skipped) or not a target. */
function targetPosition(target: ProximityTarget, includeHidden: boolean, out: Vector3): Vector3 | null {
  if ((target as Vector3).isVector3) return out.copy(target as Vector3);
  const object = (target as Object3D).isObject3D ? (target as Object3D) : (target as { object3D?: Object3D | null }).object3D;
  if (!object) return null;
  if (!includeHidden) for (let o: Object3D | null = object; o; o = o.parent) if (!o.visible) return null;
  return object.getWorldPosition(out);
}

/** Tracked hands only: a side with no input source, or whose hand lost tracking, has no position. */
function trackedHands(world: World): Record<HandSide, boolean> {
  const input = (world as { input?: { xr?: unknown } }).input?.xr as
    | { getPrimaryInputSource?: (side: HandSide) => unknown; untrackedPrimary?: Record<HandSide, boolean> }
    | undefined;
  const presenting = !!world.renderer?.xr?.isPresenting;
  const out = { left: false, right: false };
  if (!presenting || !input) return out;
  for (const side of HANDS) out[side] = !!input.getPrimaryInputSource?.(side) && !input.untrackedPrimary?.[side];
  return out;
}

/** World positions of a hand's grip and fingertip (a controller's grip and tip), only for tracked hands. */
function handPoints(world: World, side: HandSide, out: Vector3[]): Vector3[] {
  const player = world.player as unknown as {
    gripSpaces?: Record<HandSide, Object3D>;
    indexTipSpaces?: Record<HandSide, Object3D>;
  };
  let n = 0;
  for (const space of [player.gripSpaces?.[side], player.indexTipSpaces?.[side]]) {
    // A space that was never posed sits at the rig's origin (the floor under the player): not a hand.
    if (!space || space.position.lengthSq() < 1e-10) continue;
    out[n] ??= new Vector3();
    space.getWorldPosition(out[n++]);
  }
  out.length = n;
  return out;
}

/** Watchers per world, kept outside the system so they outlive a reload. */
const watchersOf = new WeakMap<World, Ticking[]>();

/** Measures every watcher once per frame. Registered by the first `proximity()` call (priority -0.4, see there). */
export class ProximitySystem extends createSystem({}) {
  watchers: Ticking[] = [];
  private readonly points: Points = { head: new Vector3(), hands: { left: [], right: [] } };
  private readonly lastHead = new Vector3();
  private hasHead = false;
  private presenting: boolean | null = null;

  init(): void {
    this.watchers = watchersOf.get(this.world) ?? this.watchers;
    watchersOf.set(this.world, this.watchers);
    const system = this;
    exposeDebug('proximity', {
      get watchers() {
        return system.watchers.map((w) => w.debug());
      },
      get head() {
        const h = system.points.head;
        return { x: h.x, y: h.y, z: h.z };
      },
      get hands() {
        const out: Record<string, { x: number; y: number; z: number }[]> = {};
        for (const side of HANDS) out[side] = system.points.hands[side].map((p) => ({ x: p.x, y: p.y, z: p.z }));
        return out;
      },
    });
  }

  update(delta: number): void {
    if (this.watchers.length === 0) return;
    const dt = Math.min(Math.max(Number(delta) || 0, 0), 0.1);
    const presenting = !!this.world.renderer?.xr?.isPresenting;
    if (presenting !== this.presenting) {
      // Entering XR moves the camera from the desktop view to the headset pose (about 1 m): not the player walking.
      if (this.presenting !== null) for (const watcher of this.watchers) watcher.restartCoverage();
      this.presenting = presenting;
      this.hasHead = false;
    }
    const head = headPosition(this.world.camera, this.points.head);
    const tracked = trackedHands(this.world);
    for (const side of HANDS) {
      if (tracked[side]) handPoints(this.world, side, this.points.hands[side]);
      else this.points.hands[side].length = 0;
    }
    const dhx = this.hasHead ? head.x - this.lastHead.x : 0;
    const dhz = this.hasHead ? head.z - this.lastHead.z : 0;
    this.lastHead.copy(head);
    this.hasHead = true;
    for (const watcher of [...this.watchers]) watcher.tick(this.points, dt, dhx, dhz);
  }
}

function system(world: World): ProximitySystem {
  let s = world.getSystem(ProximitySystem);
  if (!s) {
    // After IWSDK's input and locomotion (hand spaces and the rig are this frame's) and first-action, before game
    // systems (0): a game system sees this frame's enters.
    world.registerSystem(ProximitySystem, { priority: -0.4 });
    s = world.getSystem(ProximitySystem)!;
  }
  return s;
}

/**
 * Watch one or more targets and call `onEnter` when the player gets within `radius` (and `onExit` when they leave
 * beyond `exitRadius`), per target: each fish of a school scatters on its own. Measured from the head by default
 * (camera world position: physical walking, leaning, teleports and stick moves all count), or from the hands.
 */
export function proximity<T extends ProximityTarget>(
  world: World,
  targets: ProximityTargets<T>,
  options: ProximityOptions<T>,
): ProximityWatcher<T> {
  const s = system(world);
  const watcher = new Watcher<T>(s, targets, options);
  s.watchers.push(watcher);
  return watcher;
}

const probe = new Vector3();
const headProbe = new Vector3();
const handProbe: Vector3[] = [];

/** Distance from the head (camera world position) to a target; on the floor plane unless `horizontal: false`. */
export function distanceFromHead(world: World, target: ProximityTarget, opts: { horizontal?: boolean } = {}): number {
  const p = targetPosition(target, true, probe);
  if (!p) return Infinity;
  const h = headPosition(world.camera, headProbe);
  return opts.horizontal === false ? p.distanceTo(h) : Math.hypot(p.x - h.x, p.z - h.z);
}

/** Is the head within `radius` of the target (floor plane unless `horizontal: false`)? */
export function nearHead(world: World, target: ProximityTarget, radius: number, opts: { horizontal?: boolean } = {}): boolean {
  return distanceFromHead(world, target, opts) <= radius;
}

/** The tracked hand nearest the target (grip or fingertip, 3D) and its distance, or null when no hand is tracked. */
export function nearestHand(world: World, target: ProximityTarget): { hand: HandSide; distance: number } | null {
  const p = targetPosition(target, true, probe);
  if (!p) return null;
  const tracked = trackedHands(world);
  let best: { hand: HandSide; distance: number } | null = null;
  for (const side of HANDS) {
    if (!tracked[side]) continue;
    for (const q of handPoints(world, side, handProbe)) {
      const d = p.distanceTo(q);
      if (!best || d < best.distance) best = { hand: side, distance: d };
    }
  }
  return best;
}

/** Which tracked hand is within `radius` of the target ('left' / 'right'), or null. */
export function handNear(world: World, target: ProximityTarget, radius: number): HandSide | null {
  const hit = nearestHand(world, target);
  return hit && hit.distance <= radius ? hit.hand : null;
}
