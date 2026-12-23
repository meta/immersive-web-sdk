/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Motion helpers for things that move: wander, seek, orbit, bob, spin, wiggle,
 * tween, popIn/popOut and pulse. Each call registers a behaviour on any
 * Object3D and returns a handle with `stop()` and settable params. One system,
 * `MotionSystem`, drives every behaviour from the frame loop:
 *
 *   world.registerSystem(MotionSystem);
 *   const h = wander(fish, { box: { center: [0, 1, -2], size: [2, 1, 1] } });
 *   h.speed = 0.6;
 *
 * Positions are in the object's parent space (world space for objects created
 * with `world.createTransformEntity(mesh)`). Movers that turn to face their
 * motion point the model's +Z axis forward. Angular speeds are radians/second.
 * Behaviours compose: orbit + bob, wander + bob + wiggle, tween + pulse.
 * A behaviour stops on its own when its object is removed from the scene.
 */

import {
  Box3,
  Color,
  createSystem,
  Euler,
  LocomotionSystem,
  Matrix4,
  Quaternion,
  Vector3,
} from '@iwsdk/core';
import type { Material, Mesh, Object3D } from '@iwsdk/core';

// ---------------------------------------------------------------------------
// Shared types and scratch objects (allocated once, reused every frame)

export type Vec3Like = Vector3 | readonly [number, number, number] | { x: number; y: number; z: number };
export type Ease = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'back' | 'bounce';

export interface MotionHandle {
  /** Remove the behaviour. The object keeps its current transform. */
  stop(): void;
  /** False once stopped (by you, by finishing, or because the object left the scene). */
  readonly active: boolean;
}

const UP = new Vector3(0, 1, 0);
const ZERO = new Vector3();
const _v1 = new Vector3();
const _v2 = new Vector3();
const _v3 = new Vector3();
const _q1 = new Quaternion();
const _m1 = new Matrix4();

function toVec3(v: Vec3Like, out = new Vector3()): Vector3 {
  if (Array.isArray(v)) {
    const a = v as readonly number[];
    return out.set(a[0], a[1], a[2]);
  }
  const o = v as { x: number; y: number; z: number };
  return out.set(o.x, o.y, o.z);
}

function damp(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}

function isInScene(obj: Object3D): boolean {
  let o: Object3D | null = obj;
  while (o.parent) o = o.parent;
  return (o as { isScene?: boolean }).isScene === true;
}

/** Turn `obj` toward `dir` (parent space) at `rate`. Model +Z faces forward. */
function faceDirection(obj: Object3D, dir: Vector3, rate: number, dt: number): void {
  if (dir.lengthSq() < 1e-8) return;
  _v3.copy(dir).normalize();
  if (Math.abs(_v3.y) > 0.98) return; // straight up/down: keep current heading
  _m1.lookAt(_v3, ZERO, UP);
  _q1.setFromRotationMatrix(_m1);
  obj.quaternion.slerp(_q1, rate <= 0 ? 1 : damp(rate, dt));
}

// ---------------------------------------------------------------------------
// Behaviour base and registry

abstract class Behaviour implements MotionHandle {
  active = true;
  private seen = false;
  constructor(public readonly object: Object3D) {}
  /** Return false when finished. */
  abstract tick(dt: number, time: number): boolean;
  stop(): void {
    if (!this.active) return;
    this.active = false;
    this.onStop();
  }
  protected onStop(): void {}
  /** @internal true once the object has been in the scene and then left it. */
  orphaned(): boolean {
    if (isInScene(this.object)) {
      this.seen = true;
      return false;
    }
    return this.seen;
  }
}

// Three phases so that composition is stable: movers first, then tweens
// (absolute writes), then pulse (multiplies whatever the others produced).
const movers: Behaviour[] = [];
const tweens: Behaviour[] = [];
const pulses: Behaviour[] = [];

let systemTicked = false;
let warnScheduled = false;
let motionWorld: { entityManager?: { getEntityByIndex(i: number): { dispose(o?: { disposeResources?: boolean }): void } | null } } | null =
  null;

function add<T extends Behaviour>(list: Behaviour[], b: T): T {
  list.push(b);
  if (!systemTicked && !warnScheduled && typeof setTimeout === 'function') {
    warnScheduled = true;
    setTimeout(() => {
      if (!systemTicked) {
        console.warn('[motion] behaviours registered but MotionSystem is not running: call world.registerSystem(MotionSystem)');
      }
    }, 3000);
  }
  return b;
}

function runList(list: Behaviour[], dt: number, time: number): void {
  let w = 0;
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    let keep = b.active;
    if (keep && b.orphaned()) {
      b.stop();
      keep = false;
    }
    if (keep && !b.tick(dt, time)) {
      b.stop();
      keep = false;
    }
    // A tick can stop a behaviour (callbacks); re-check.
    if (keep && b.active) list[w++] = b;
  }
  list.length = w;
}

// Seek temporarily takes over an object; wander on the same object pauses.
const steeringLocks = new Map<Object3D, number>();
function lock(obj: Object3D, d: number): void {
  const n = (steeringLocks.get(obj) ?? 0) + d;
  if (n <= 0) steeringLocks.delete(obj);
  else steeringLocks.set(obj, n);
}

// ---------------------------------------------------------------------------
// Ride: move the PLAYER (skis, sled, kart, kayak, mine cart, hoverboard)

export interface RideOptions {
  /** Starting speed (m/s). */
  speed?: number;
  /** Speed cap (default 12 m/s). */
  maxSpeed?: number;
  /** Constant acceleration along the heading (m/s^2): a downhill slope, an engine. Default 0. */
  accel?: number;
  /** Slow-down per second as a fraction of speed (default 0.15). */
  friction?: number;
  /** Steering: 'lean' (head sideways relative to the body), 'stick' (left thumbstick), or 'both' (default). */
  steer?: 'lean' | 'stick' | 'both';
  /** Full-lock turn rate (rad/s, default 0.9). */
  turnRate?: number;
  /**
   * Speeding up: 'swing' (both hands pulled back fast together: ski poles, a two-handed paddle; one hand or an up/down
   * pump also counts at 60%), 'stroke' (either hand, or an arm pump
   * pulled back on its own: a gondola oar, a canoe paddle switching sides, a punt pole, rowing one side), 'trigger'
   * (hold right trigger), 'none'. Default 'swing'. Keep a keyboard/button stroke as a desktop extra only.
   */
  push?: 'swing' | 'stroke' | 'trigger' | 'none';
  /** Speed added by a full push (default 1.6 m/s per stroke, or per second of trigger). */
  pushPower?: number;
  /**
   * Cab controls, read every frame: `throttle` 0..1 (a held.lever's value) drives the speed toward
   * `maxSpeed * throttle`; `steerBy` -1..1 (a held.wheel's angle / lock) steers. Both add to the stick/lean/trigger
   * input, so the grabbable lever and wheel in the cab really drive (round 35 tractor: the wheel and lever only
   * stored values the ride never read; it drove on the trigger and the judge found the cab controls fake).
   */
  throttle?: () => number;
  steerBy?: () => number;
  /** Ground height under (x, z): the rig follows it (a slope). Default: keep the current height. */
  groundY?: (x: number, z: number) => number;
  /** Starting heading (radians around Y, 0 = -Z). Default: the rig's current yaw. */
  heading?: number;
  /**
   * Vertical speed of the rig (m/s; negative falls), a number or a function read every frame: skydives,
   * parachutes, gliders, lifts. The rig stops at the ground (`groundY`, default 0) and `onLand` fires once
   * (round 8 skydive: the altitude was only a number while the floor stayed at the player's feet).
   */
  vertical?: number | (() => number);
  /**
   * A track to stay on (bobsled, kart, luge, slalom): centreline points in world space, start to finish. The rig
   * follows the track height, can never leave it sideways (hitting a wall pushes it back in, turns it along the
   * track and costs speed: `onWall`), and `onFinish` fires at the last point (round 11 bobsled: the sled flew over
   * the wall in 2-3 s and the crash ended every run).
   */
  track?: Vector3[];
  /** Half-width of the track (default 1.2 m). */
  trackWidth?: number;
  /** Speed kept after a wall hit (default 0.75). */
  wallBounce?: number;
}

export interface RideHandle extends MotionHandle {
  readonly speed: number;
  readonly heading: number;
  /** Steering input this frame, -1 (left) .. 1 (right). */
  readonly steering: number;
  /** Pause or resume moving (the player stays where they are). */
  running: boolean;
  /** True once a `vertical` ride reached the ground. */
  readonly landed: boolean;
  /** Called once when a `vertical` ride reaches the ground (with the landing x, z). */
  onLand(cb: (x: number, z: number) => void): void;
  /** Track rides: 0 at the first point, 1 at the last. */
  readonly progress: number;
  /** Track rides: called on every wall hit (with the speed before the hit). */
  onWall(cb: (speed: number) => void): void;
  /** Track rides: called once at the end of the track. */
  onFinish(cb: () => void): void;
  /** Set the speed (a boost, a crash). */
  setSpeed(v: number): void;
  /** Called for every push stroke (play a sound, spray snow). */
  onPush(cb: (power: number) => void): void;
}

interface RideState {
  opts: RideOptions;
  speed: number;
  heading: number;
  steering: number;
  running: boolean;
  stopped: boolean;
  lastGrip: { left: Vector3; right: Vector3 } | null;
  strokeCool: number;
  pushCbs: Array<(p: number) => void>;
  landCbs: Array<(x: number, z: number) => void>;
  landed: boolean;
  wallCbs: Array<(speed: number) => void>;
  finishCbs: Array<() => void>;
  progress: number;
  finished: boolean;
  wallCool: number;
  /** Current track segment (undefined until the first frame: then the whole track is searched). */
  seg?: number;
}
const rides: RideState[] = [];
const rideHead = new Vector3();
const rideLocal = new Vector3();
const rideFwd = new Vector3();

/**
 * Move the player through the world: the XR rig glides along its heading, steered by leaning (or the left stick)
 * and sped up by pole or paddle strokes (both hands pulled back fast) or the trigger, optionally following a
 * ground height. Use it whenever the request has the PLAYER ski, sled, drive, paddle or ride, instead of moving a
 * third-person model while the camera stays put (round 6 slalom: the skier rolled away and the XR view stayed at
 * the start). Needs `world` (call after World.create). Stop it at the finish with `handle.running = false`.
 */
export function ride(world: unknown, options: RideOptions = {}): RideHandle {
  rideWorld = world as typeof rideWorld;
  const player = rideWorld!.player;
  // A track ride starts ON the track: started from somewhere else (top of a ladder, a deck beside the cable), the
  // rig crawled along the side wall or sat behind the start (round 26 zip line: "clipped in", then the player ended
  // up 12 m off the course). Snap to the first point when the rig is not already within reach of the track.
  if (options.track && options.track.length > 1) {
    const pts = options.track;
    const reach = Math.max(2, 2 * (options.trackWidth ?? 1.2));
    let near = Infinity;
    for (let i = 0; i < pts.length - 1; i++) {
      trackAB.subVectors(pts[i + 1], pts[i]).setY(0);
      const len2 = trackAB.lengthSq();
      trackP.copy(player.position).sub(pts[i]).setY(0);
      const t = len2 > 0 ? Math.min(1, Math.max(0, trackP.dot(trackAB) / len2)) : 0;
      near = Math.min(near, trackP.addScaledVector(trackAB, -t).length());
    }
    if (near > reach) player.position.copy(pts[0]);
  }
  const st: RideState = {
    opts: options,
    speed: options.speed ?? 0,
    // On a track, face along the first segment unless told otherwise: starting sideways bumps the wall over and over
    // and the ride never gets going (round 14 dog sled: stuck on the start snowbank for 200 s).
    heading: options.heading ?? (options.track && options.track.length > 1
      ? Math.atan2(-(options.track[1].x - options.track[0].x), -(options.track[1].z - options.track[0].z))
      : player.rotation.y),
    steering: 0,
    running: true,
    stopped: false,
    lastGrip: null,
    strokeCool: 0,
    pushCbs: [],
    landCbs: [],
    landed: false,
    wallCbs: [],
    finishCbs: [],
    progress: 0,
    finished: false,
    wallCool: 0,
  };
  rides.push(st);
  return {
    get speed() { return st.speed; },
    get heading() { return st.heading; },
    get steering() { return st.steering; },
    get running() { return st.running; },
    set running(v: boolean) { st.running = v; },
    get active() { return !st.stopped; },
    setSpeed(v: number) { st.speed = v; },
    onPush(cb) { st.pushCbs.push(cb); },
    get landed() { return st.landed; },
    onLand(cb) { st.landCbs.push(cb); },
    get progress() { return st.progress; },
    onWall(cb) { st.wallCbs.push(cb); },
    onFinish(cb) { st.finishCbs.push(cb); },
    stop() { st.stopped = true; },
  } as RideHandle;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let rideWorld: any = null;

const trackA = new Vector3();
const trackAB = new Vector3();
const trackP = new Vector3();

/** Keep a track ride on its track: nearest centreline segment, clamp sideways, follow height, finish at the end. */
function followTrack(st: RideState, player: { position: Vector3 }, dt: number): void {
  const pts = st.opts.track!;
  const width = st.opts.trackWidth ?? 1.2;
  st.wallCool = Math.max(0, st.wallCool - dt);
  // Nearest segment in the XZ plane.
  let best = 0;
  let bestT = 0;
  let bestD = Infinity;
  let total = 0;
  const lengths: number[] = [];
  // Search only near the current segment (a little back, further ahead): a lap loop repeated N times overlaps
  // itself, and a global nearest search always snapped back to lap 1 (round 28 go-kart: the lap counter never left
  // 1/3 and the race never finished). Far off the window (a fresh start), fall back to the whole track.
  const lo = st.seg === undefined ? 0 : Math.max(0, st.seg - 2);
  const hi = st.seg === undefined ? pts.length - 2 : Math.min(pts.length - 2, st.seg + 6);
  for (let i = 0; i < pts.length - 1; i++) {
    trackAB.subVectors(pts[i + 1], pts[i]).setY(0);
    const len = trackAB.length();
    lengths.push(len);
    total += len;
    if (i < lo || i > hi) continue;
    trackP.copy(player.position).sub(pts[i]).setY(0);
    const t = len > 0 ? Math.min(1, Math.max(0, trackP.dot(trackAB) / (len * len))) : 0;
    const d = trackP.addScaledVector(trackAB, -t).length();
    if (d < bestD) {
      bestD = d;
      best = i;
      bestT = t;
    }
  }
  st.seg = best;
  const a = pts[best];
  const b = pts[best + 1];
  trackA.lerpVectors(a, b, bestT);
  trackAB.subVectors(b, a).setY(0).normalize();
  // Height follows the track (slopes, banked curves).
  player.position.y = trackA.y;
  // Sideways offset (signed) from the centreline.
  trackP.copy(player.position).sub(trackA).setY(0);
  const side = trackP.x * -trackAB.z + trackP.z * trackAB.x;
  if (Math.abs(side) > width) {
    const back = Math.sign(side) * (Math.abs(side) - width);
    player.position.x -= -trackAB.z * back;
    player.position.z -= trackAB.x * back;
    const along = Math.atan2(-trackAB.x, -trackAB.z);
    let dh = along - st.heading;
    while (dh > Math.PI) dh -= 2 * Math.PI;
    while (dh < -Math.PI) dh += 2 * Math.PI;
    st.heading += dh * 0.6;
    if (st.wallCool === 0) {
      const before = st.speed;
      st.speed *= st.opts.wallBounce ?? 0.75;
      st.wallCool = 0.4;
      for (const cb of st.wallCbs) cb(before);
    }
  }
  let done = 0;
  for (let i = 0; i < best; i++) done += lengths[i];
  done += lengths[best] * bestT;
  st.progress = total > 0 ? done / total : 0;
  if (!st.finished && best === pts.length - 2 && bestT >= 0.999) {
    st.finished = true;
    st.running = false;
    for (const cb of st.finishCbs) cb();
  }
}

/**
 * While a ride moves the rig, LocomotionSystem must be stopped: it copies its own (gravity) position onto the rig
 * every frame and undoes the ride (round 14 ski jump: the rig sat at the top of the in-run and never moved; same
 * cause as the v62 climb fix). When no ride is running any more, hand the position back and resume it.
 */
let rideLocoStopped = false;
function syncRideLocomotion(): void {
  if (!rideWorld) return;
  const loco = rideWorld.getSystem?.(LocomotionSystem) as
    | { isPaused?: boolean; stop?: () => void; play?: () => void; setPlayerPosition?: (p: Vector3) => void }
    | undefined;
  if (!loco) return;
  // A finished track ride keeps holding the rig until the app calls stop() (or starts another ride): resuming
  // locomotion at the end of a tunnel track pushed the rig up through the geometry (round 15 mine cart: the player
  // launched into the sky at the exit).
  const moving = rides.some((r) => !r.stopped && (r.running || r.finished));
  // Tell other rig movers (held.climb) that a ride owns the rig: climb resuming locomotion every frame while a ride
  // stopped it made the rig jitter between two positions (round 26 zip line after the ladder climb).
  (globalThis as Record<symbol, unknown>)[Symbol.for('iwsdk.blocks.rideHoldsRig')] = moving;
  if (moving && !loco.isPaused) {
    loco.stop?.();
    rideLocoStopped = true;
  } else if (!moving && rideLocoStopped) {
    loco.setPlayerPosition?.(rideWorld.player.position.clone());
    loco.play?.();
    rideLocoStopped = false;
  }
}

function updateRides(dt: number): void {
  syncRideLocomotion();
  if (!rideWorld || rides.length === 0) return;
  const player = rideWorld.player;
  const input = rideWorld.input?.xr;
  for (let i = rides.length - 1; i >= 0; i--) {
    const st = rides[i];
    if (st.stopped) { rides.splice(i, 1); continue; }
    if (!st.running) { st.lastGrip = null; continue; }
    const o = st.opts;
    // Steering: head offset sideways in the rig's frame, and/or the left thumbstick.
    let steer = 0;
    const mode = o.steer ?? 'both';
    if (mode !== 'stick') {
      rideWorld.player.head?.getWorldPosition?.(rideHead) ?? rideWorld.camera.getWorldPosition(rideHead);
      rideLocal.copy(rideHead);
      player.worldToLocal(rideLocal);
      steer += Math.max(-1, Math.min(1, rideLocal.x / 0.2));
    }
    if (mode !== 'lean' && input) {
      const pad = input.gamepads?.left;
      const x = pad?.getAxesValues?.('xr-standard-thumbstick')?.x ?? 0;
      if (Math.abs(x) > 0.15) steer += x;
    }
    if (o.steerBy) steer += Number(o.steerBy()) || 0;
    st.steering = Math.max(-1, Math.min(1, steer));
    st.heading -= st.steering * (o.turnRate ?? 0.9) * dt;
    // Pushing: both grips moving backwards (relative to the heading) fast = a pole/paddle stroke.
    st.strokeCool = Math.max(0, st.strokeCool - dt);
    const push = o.push ?? 'swing';
    rideFwd.set(-Math.sin(st.heading), 0, -Math.cos(st.heading));
    if (push === 'swing' || push === 'stroke') {
      const l = player.gripSpaces?.left?.getWorldPosition(new Vector3());
      const r = player.gripSpaces?.right?.getWorldPosition(new Vector3());
      if (l && r && st.lastGrip && dt > 0) {
        const back = (p: Vector3, q: Vector3) => -p.clone().sub(q).dot(rideFwd) / dt;
        const vl = back(l, st.lastGrip.left) + st.speed;
        const vr = back(r, st.lastGrip.right) + st.speed;
        // Pumping up/down also counts (bike pedals by arm pumps, handcars). Round 18 courier: a two-hand 'swing'
        // never fired for one arm at a time (emulator input moves one controller per command, and real players
        // rarely sync both hands), so a strong single-hand stroke or pump now counts at 60% power.
        const pump = (p: Vector3, q: Vector3) => Math.abs(p.y - q.y) / dt;
        const one = Math.max(vl, vr) > 1.0 || Math.max(pump(l, st.lastGrip.left), pump(r, st.lastGrip.right)) > 1.2;
        const both = Math.min(vl, vr) > 1.0;
        const stroke = push === 'stroke' ? one : both || one;
        if (stroke && st.strokeCool === 0) {
          const power = (o.pushPower ?? 1.6) * (push === 'swing' && !both ? 0.6 : 1);
          st.speed += power;
          st.strokeCool = 0.35;
          for (const cb of st.pushCbs) cb(power);
        }
      }
      if (l && r) st.lastGrip = { left: l, right: r };
    } else if (push === 'trigger' && input) {
      if (input.gamepads?.right?.getButtonPressed?.('xr-standard-trigger')) st.speed += (o.pushPower ?? 1.6) * dt;
    }
    if (o.throttle) {
      const t = Math.max(0, Math.min(1, Number(o.throttle()) || 0));
      const target = (o.maxSpeed ?? 12) * t;
      if (st.speed < target) st.speed = Math.min(target, st.speed + (o.pushPower ?? 1.6) * 2 * dt);
    }
    st.speed += (o.accel ?? 0) * dt;
    st.speed -= st.speed * (o.friction ?? 0.15) * dt;
    st.speed = Math.max(0, Math.min(o.maxSpeed ?? 12, st.speed));
    player.rotation.y = st.heading;
    player.position.addScaledVector(rideFwd, st.speed * dt);
    if (o.vertical !== undefined) {
      const vy = typeof o.vertical === 'function' ? o.vertical() : o.vertical;
      const ground = o.groundY ? o.groundY(player.position.x, player.position.z) : 0;
      player.position.y += vy * dt;
      if (player.position.y <= ground && vy <= 0) {
        player.position.y = ground;
        if (!st.landed) {
          st.landed = true;
          st.running = false;
          for (const cb of st.landCbs) cb(player.position.x, player.position.z);
        }
      }
    } else if (o.groundY) player.position.y = o.groundY(player.position.x, player.position.z);
    if (o.track && o.track.length > 1) followTrack(st, player, dt);
    // The rig moved: last grip samples are now relative to the new position.
    if (st.lastGrip) {
      st.lastGrip.left.addScaledVector(rideFwd, st.speed * dt);
      st.lastGrip.right.addScaledVector(rideFwd, st.speed * dt);
    }
  }
}

/** Behaviour clock in seconds. The behaviours outlive a reloaded MotionSystem, so their clock does too. */
let elapsed = 0;

/**
 * The single system that advances every motion behaviour and tween.
 * Register once: `world.registerSystem(MotionSystem)`.
 */
export class MotionSystem extends createSystem({}) {
  init(): void {
    motionWorld = this.world as unknown as typeof motionWorld;
  }

  update(delta: number): void {
    systemTicked = true;
    // Clamp so a tab switch or a long load does not teleport things.
    const dt = Math.min(Math.max(delta, 0), 0.1);
    elapsed += dt;
    // v96: movers see their own path (the keep-out push of the last frame is taken off first), then large movers are
    // pushed out of the space around the player's eyes; tweens (deliberate moves) and pulses come after.
    releaseKeepOut();
    runList(movers, dt, elapsed);
    applyKeepOut(dt);
    runList(tweens, dt, elapsed);
    runList(pulses, dt, elapsed);
    updateRides(dt);
  }
}

/** Stop every behaviour and tween on `obj` (and optionally its descendants). */
const steerHead = new Vector3();
/**
 * Read the player's steering for your own board / surf / skate / kart physics, -1 (left) .. 1 (right): head leaned
 * sideways relative to the rig (20 cm = full) and/or the left thumbstick. The same reading `ride` uses. XR gamepad
 * axes are `{ x, y }` objects, not arrays (round 13 snowboard: `axes[0]` was always undefined, so XR steering did
 * nothing and only the keyboard worked).
 */
export function steerInput(world: unknown, mode: 'lean' | 'stick' | 'both' = 'both'): number {
  const w = world as { player: Object3D & { head?: Object3D }; camera: Object3D; input?: { xr?: { gamepads?: Record<string, { getAxesValues?: (c: string) => { x: number; y: number } | undefined } | undefined> } } };
  let steer = 0;
  if (mode !== 'stick' && w.player) {
    (w.player.head ?? w.camera).getWorldPosition(steerHead);
    w.player.worldToLocal(steerHead);
    steer += Math.max(-1, Math.min(1, steerHead.x / 0.2));
  }
  if (mode !== 'lean') {
    const x = w.input?.xr?.gamepads?.left?.getAxesValues?.('xr-standard-thumbstick')?.x ?? 0;
    if (Math.abs(x) > 0.15) steer += x;
  }
  return Math.max(-1, Math.min(1, steer));
}

/** True while a controller button is held: 'trigger' or 'squeeze' on 'left' / 'right' (grab-the-board tricks, brakes). */
export function buttonHeld(world: unknown, hand: 'left' | 'right', button: 'trigger' | 'squeeze'): boolean {
  const w = world as { input?: { xr?: { gamepads?: Record<string, { getButtonPressed?: (c: string) => boolean; getButtonValue?: (c: string) => number } | undefined> } } };
  const pad = w.input?.xr?.gamepads?.[hand];
  const id = button === 'trigger' ? 'xr-standard-trigger' : 'xr-standard-squeeze';
  return !!(pad?.getButtonPressed?.(id) || (pad?.getButtonValue?.(id) ?? 0) > 0.5);
}

export function stopAll(obj: Object3D, deep = false): void {
  for (const list of [movers, tweens, pulses]) {
    for (const b of list) {
      if (b.object === obj) b.stop();
      else if (deep) {
        let p = b.object.parent;
        while (p && p !== obj) p = p.parent;
        if (p) b.stop();
      }
    }
  }
}

/** Number of live behaviours (handy for tests and leak checks). */
export function motionCount(): number {
  return movers.length + tweens.length + pulses.length;
}

// ---------------------------------------------------------------------------
// wander

export interface WanderOptions {
  /** Volume to stay inside, in the object's parent space. */
  box: Box3 | { center: Vec3Like; size: Vec3Like };
  /** Metres per second. Default 0.5. */
  speed?: number;
  /** How quickly the heading can change, radians per second. Default 1.5. */
  turnRate?: number;
  /** Limit climbing/diving and keep the model level (fish, birds). Default true. */
  keepUpright?: boolean;
  /** Rotate so +Z points along the motion. Default true. */
  faceMotion?: boolean;
  /** Random speed variation 0..1, makes flitting less robotic. Default 0.25. */
  speedJitter?: number;
  /**
   * v96: metres of clear space kept between the player's eyes and this object's surface while it moves, or false to let
   * it pass through the head. Default: automatic, for things 0.4 m or more across (max(0.6, 1.4 x half their size);
   * see configureKeepOut). Muse round 2: a sea turtle on an orbit filled the celebration frames and a ghost covered the
   * camera during the door shot.
   */
  keepOut?: number | false;
}

export class WanderHandle extends Behaviour {
  readonly box = new Box3();
  speed: number;
  turnRate: number;
  keepUpright: boolean;
  faceMotion: boolean;
  speedJitter: number;
  /** v96: metres kept clear of the eyes, false = none, undefined = automatic (see WanderOptions.keepOut). */
  keepOut: number | false | undefined;
  /** Current heading (unit vector, parent space). */
  readonly direction = new Vector3();
  private readonly desired = new Vector3();
  private readonly goal = new Vector3();
  private goalTimer = 0;
  private speedPhase = Math.random() * 100;
  private wasLocked = false;
  /** Once inside the box the wanderer is clamped to it; outside it steers back in. */
  private contained = false;

  constructor(obj: Object3D, o: WanderOptions) {
    super(obj);
    this.setBox(o.box);
    this.speed = o.speed ?? 0.5;
    this.turnRate = o.turnRate ?? 1.5;
    this.keepUpright = o.keepUpright ?? true;
    this.faceMotion = o.faceMotion ?? true;
    this.speedJitter = o.speedJitter ?? 0.25;
    this.keepOut = o.keepOut;
    this.direction.set(Math.random() - 0.5, (Math.random() - 0.5) * 0.3, Math.random() - 0.5).normalize();
    this.pickGoal();
  }

  /** Change the volume (also accepts `{ center, size }`). */
  setBox(box: Box3 | { center: Vec3Like; size: Vec3Like }): void {
    if ((box as Box3).isBox3) this.box.copy(box as Box3);
    else {
      const b = box as { center: Vec3Like; size: Vec3Like };
      this.box.setFromCenterAndSize(toVec3(b.center, _v1), toVec3(b.size, _v2));
    }
    this.contained = false;
  }

  private pickGoal(): void {
    const b = this.box;
    // Goals stay in the inner 70% so paths curve through the middle.
    this.goal.set(
      b.min.x + (0.15 + 0.7 * Math.random()) * (b.max.x - b.min.x),
      b.min.y + (0.15 + 0.7 * Math.random()) * (b.max.y - b.min.y),
      b.min.z + (0.15 + 0.7 * Math.random()) * (b.max.z - b.min.z),
    );
    this.goalTimer = 2 + Math.random() * 4;
  }

  tick(dt: number, time: number): boolean {
    const obj = this.object;
    if (steeringLocks.has(obj)) {
      this.wasLocked = true;
      return true;
    }
    const p = obj.position;
    const b = this.box;
    if (this.wasLocked) {
      // Resume from wherever seek left us, heading the way the model faces.
      this.wasLocked = false;
      this.direction.set(0, 0, 1).applyQuaternion(obj.quaternion).normalize();
      this.pickGoal();
      this.contained = false;
    }

    this.goalTimer -= dt;
    if (this.goalTimer <= 0 || p.distanceToSquared(this.goal) < 0.01) this.pickGoal();

    const desired = this.desired.subVectors(this.goal, p);
    const len = desired.length();
    if (len > 1e-6) desired.multiplyScalar(1 / len);

    // Steer away from walls inside a margin that scales with the box.
    if (!this.contained && b.containsPoint(p)) this.contained = true;
    const inside = this.contained;
    const sx = b.max.x - b.min.x;
    const sy = b.max.y - b.min.y;
    const sz = b.max.z - b.min.z;
    const mx = Math.max(Math.min(sx * 0.2, this.speed * 1.2), 1e-4);
    const my = Math.max(Math.min(sy * 0.2, this.speed * 1.2), 1e-4);
    const mz = Math.max(Math.min(sz * 0.2, this.speed * 1.2), 1e-4);
    desired.x += 2.5 * (Math.max(0, 1 - (p.x - b.min.x) / mx) - Math.max(0, 1 - (b.max.x - p.x) / mx));
    desired.y += 2.5 * (Math.max(0, 1 - (p.y - b.min.y) / my) - Math.max(0, 1 - (b.max.y - p.y) / my));
    desired.z += 2.5 * (Math.max(0, 1 - (p.z - b.min.z) / mz) - Math.max(0, 1 - (b.max.z - p.z) / mz));
    if (this.keepUpright) desired.y *= 0.6;
    if (desired.lengthSq() < 1e-8) desired.copy(this.direction);
    desired.normalize();

    // Turn the heading toward the desired direction at turnRate.
    const dir = this.direction;
    const turn = this.turnRate * (inside ? 1 : 3) * dt;
    const angle = dir.angleTo(desired);
    if (angle > 1e-5) {
      if (angle <= turn) dir.copy(desired);
      else {
        // Rotate dir toward desired by `turn` radians about their common axis.
        _v1.crossVectors(dir, desired);
        if (_v1.lengthSq() < 1e-10) _v1.set(0, 1, 0);
        _v1.normalize();
        dir.applyAxisAngle(_v1, turn);
      }
    }
    if (this.keepUpright) dir.y = Math.max(-0.45, Math.min(0.45, dir.y));
    dir.normalize();

    const jitter = 1 + this.speedJitter * Math.sin(time * 1.7 + this.speedPhase) * Math.sin(time * 0.63 + this.speedPhase * 2.1);
    const step = this.speed * jitter * dt;
    p.addScaledVector(dir, step);

    // Hard guarantee: once inside, never leave (clamped a hair inside so float32
    // transform storage cannot round it out). Outside (after a seek), steer back in.
    if (inside) {
      const e = 1e-4;
      if (p.x < b.min.x + e || p.x > b.max.x - e) { p.x = Math.min(Math.max(p.x, b.min.x + e), b.max.x - e); dir.x = -dir.x; }
      if (p.y < b.min.y + e || p.y > b.max.y - e) { p.y = Math.min(Math.max(p.y, b.min.y + e), b.max.y - e); dir.y = -dir.y; }
      if (p.z < b.min.z + e || p.z > b.max.z - e) { p.z = Math.min(Math.max(p.z, b.min.z + e), b.max.z - e); dir.z = -dir.z; }
    }

    if (this.faceMotion) faceDirection(obj, dir, 6, dt);
    return true;
  }
}

/** Smooth random swimming/flying inside a box (fish, birds, butterflies). */
export function wander(obj: Object3D, options: WanderOptions): WanderHandle {
  return add(movers, new WanderHandle(obj, options));
}

// ---------------------------------------------------------------------------
// seek

export interface SeekOptions {
  /** Metres per second. Default 1. */
  speed?: number;
  /** Arrival distance in metres. Default 0.05. */
  arrive?: number;
  /** Called once on arrival. The seek then ends (wander on the object resumes). */
  onArrive?: (obj: Object3D) => void;
  /** Rotate so +Z points at the target. Default true. */
  faceMotion?: boolean;
  /** Ease into the target over the last stretch. Default true. */
  slowDown?: boolean;
  /**
   * v96: see WanderOptions.keepOut. Automatic by default, and always off while the target is the player (camera, rig,
   * a hand) or a point inside the keep-out around the eyes: walking up to greet or serve the player stays possible.
   */
  keepOut?: number | false;
}

export class SeekHandle extends Behaviour {
  target: Vector3 | Object3D;
  speed: number;
  arrive: number;
  faceMotion: boolean;
  slowDown: boolean;
  onArrive?: (obj: Object3D) => void;
  arrived = false;
  /** v96: see SeekOptions.keepOut. */
  keepOut: number | false | undefined;
  private readonly tmp = new Vector3();
  private readonly dir = new Vector3();

  constructor(obj: Object3D, target: Vector3 | Object3D, o: SeekOptions) {
    super(obj);
    this.target = target;
    this.speed = o.speed ?? 1;
    this.arrive = o.arrive ?? 0.05;
    this.faceMotion = o.faceMotion ?? true;
    this.slowDown = o.slowDown ?? true;
    this.onArrive = o.onArrive;
    this.keepOut = o.keepOut;
    lock(obj, 1);
  }

  protected onStop(): void {
    lock(this.object, -1);
  }

  /** Current goal in the object's parent space. */
  goal(out: Vector3): Vector3 {
    const t = this.target as Object3D;
    if (t.isObject3D) {
      t.updateWorldMatrix(true, false);
      out.setFromMatrixPosition(t.matrixWorld);
      const parent = this.object.parent;
      if (parent) {
        parent.updateWorldMatrix(true, false);
        parent.worldToLocal(out);
      }
      return out;
    }
    return out.copy(this.target as Vector3);
  }

  tick(dt: number): boolean {
    const p = this.object.position;
    const goal = this.goal(this.tmp);
    const dir = this.dir.subVectors(goal, p);
    const dist = dir.length();
    if (dist <= this.arrive) {
      this.arrived = true;
      this.onArrive?.(this.object);
      return false;
    }
    dir.multiplyScalar(1 / dist);
    let v = this.speed;
    if (this.slowDown) v = Math.min(v, Math.max(dist * 4, this.speed * 0.35));
    p.addScaledVector(dir, Math.min(v * dt, dist));
    if (this.faceMotion) {
      _v2.copy(dir);
      _v2.y = Math.max(-0.6, Math.min(0.6, _v2.y));
      faceDirection(this.object, _v2, 8, dt);
    }
    return true;
  }
}

/**
 * Move to a point or follow an object, then call `onArrive`. Pauses any wander
 * on the same object until it arrives or is stopped.
 */
export function seek(obj: Object3D, target: Vector3 | Object3D, options: SeekOptions = {}): SeekHandle {
  return add(movers, new SeekHandle(obj, target, options));
}

// ---------------------------------------------------------------------------
// orbit, bob, spin, wiggle

export interface OrbitOptions {
  /** Point (parent space) or object to circle. Default origin. */
  center?: Vec3Like | Object3D;
  /** Metres. Default 1. */
  radius?: number;
  /** Radians per second (negative = other way). Default 0.6. */
  speed?: number;
  /** Orbit axis. Default +Y (a horizontal circle). */
  axis?: Vec3Like;
  /** Starting angle in radians. Default random. */
  phase?: number;
  /** Turn to face along the orbit. Default false. */
  faceMotion?: boolean;
  /** v96: see WanderOptions.keepOut. Off for an orbit around the player (centre on the camera or rig, or at the eyes). */
  keepOut?: number | false;
}

export class OrbitHandle extends Behaviour {
  readonly center = new Vector3();
  centerObject: Object3D | null = null;
  radius: number;
  speed: number;
  angle: number;
  faceMotion: boolean;
  /** v96: see OrbitOptions.keepOut. */
  keepOut: number | false | undefined;
  readonly axis = new Vector3();
  private readonly u = new Vector3();
  private readonly w = new Vector3();
  private readonly last = new Vector3();
  private readonly target = new Vector3();
  private started = false;

  constructor(obj: Object3D, o: OrbitOptions) {
    super(obj);
    const c = o.center as Object3D | undefined;
    if (c && (c as Object3D).isObject3D) this.centerObject = c;
    else if (o.center) toVec3(o.center as Vec3Like, this.center);
    this.radius = o.radius ?? 1;
    this.speed = o.speed ?? 0.6;
    this.angle = o.phase ?? Math.random() * Math.PI * 2;
    this.faceMotion = o.faceMotion ?? false;
    this.keepOut = o.keepOut;
    this.setAxis(o.axis ?? [0, 1, 0]);
  }

  setAxis(axis: Vec3Like): void {
    toVec3(axis, this.axis).normalize();
    // Build a basis (u, w) perpendicular to the axis.
    this.u.set(1, 0, 0);
    if (Math.abs(this.axis.dot(this.u)) > 0.9) this.u.set(0, 0, 1);
    this.u.addScaledVector(this.axis, -this.u.dot(this.axis)).normalize();
    this.w.crossVectors(this.u, this.axis).normalize();
  }

  tick(dt: number): boolean {
    this.angle += this.speed * dt;
    const c = this.centerObject;
    if (c) {
      c.updateWorldMatrix(true, false);
      this.center.setFromMatrixPosition(c.matrixWorld);
      const parent = this.object.parent;
      if (parent) {
        parent.updateWorldMatrix(true, false);
        parent.worldToLocal(this.center);
      }
    }
    const t = this.target
      .copy(this.center)
      .addScaledVector(this.u, Math.cos(this.angle) * this.radius)
      .addScaledVector(this.w, Math.sin(this.angle) * this.radius);
    const p = this.object.position;
    // Apply as a delta so other movers (bob) compose on top.
    if (!this.started) {
      this.started = true;
      p.copy(t);
    } else p.add(_v1.subVectors(t, this.last));
    this.last.copy(t);
    if (this.faceMotion) {
      _v2.copy(this.u).multiplyScalar(-Math.sin(this.angle)).addScaledVector(this.w, Math.cos(this.angle));
      if (this.speed < 0) _v2.negate();
      faceDirection(this.object, _v2, 0, dt);
    }
    return true;
  }
}

/** Circle a point or object. Composes with bob. */
export function orbit(obj: Object3D, options: OrbitOptions = {}): OrbitHandle {
  return add(movers, new OrbitHandle(obj, options));
}

// ---------------------------------------------------------------------------
// v96: keep large movers out of the player's face
//
// Muse round 2 (v95 kit): "in the V celebration frames the turtle swims into the camera and blocks most of the view"
// (coral reef s2: orbit(turtle, { radius: 5.2 }) passed through the head) and "a ghost covers the camera during D so
// the door opening is not visible" (haunted library s1: wander(ghost) in a box wider than the room). After the movers
// run, every object that wanders, orbits or seeks and is 0.4 m or more across is pushed out of a sphere around the eyes
// (its own half-size plus the clearance), radially, at most KEEP_OUT.maxPushSpeed m/s, and inside its wander box. The
// push is taken off again before the movers run, so their own paths, boxes and arrivals are unchanged. Not pushed:
// small things (fish, birds, butterflies, coins), anything attached to the player, an orbit around the player, a seek
// to the player or to a point next to the eyes (greeting, serving), objects with keepOut: false, tweens.

/** Global keep-out settings (configureKeepOut). */
const KEEP_OUT = { enabled: true, minSize: 0.4, maxPushSpeed: 2.5 };

/**
 * Turn the head keep-out on or off for every mover, or change the smallest size it applies to (metres across,
 * default 0.4) and how fast it may push (m/s, default 2.5).
 */
export function configureKeepOut(o: { enabled?: boolean; minSize?: number; maxPushSpeed?: number }): void {
  if (o.enabled !== undefined) KEEP_OUT.enabled = o.enabled;
  if (o.minSize !== undefined) KEEP_OUT.minSize = Math.max(0, o.minSize);
  if (o.maxPushSpeed !== undefined) KEEP_OUT.maxPushSpeed = Math.max(0.1, o.maxPushSpeed);
}

const keepOutOverrides = new WeakMap<Object3D, number | false>();
/**
 * Per object: `setKeepOut(npc, false)` lets it come right up to the player's face, `setKeepOut(dragon, 2)` keeps 2 m
 * clear whatever its behaviours say, `setKeepOut(obj, null)` goes back to the behaviours' setting.
 */
export function setKeepOut(obj: Object3D, value: number | false | null): void {
  if (value === null) keepOutOverrides.delete(obj);
  else keepOutOverrides.set(obj, value);
}

/** True when a head proximity() watcher targets `obj` or one of its parents (userData.proximityTarget). */
function reachable(obj: Object3D): boolean {
  for (let o: Object3D | null = obj; o; o = o.parent) if (o.userData?.proximityTarget === true) return true;
  return false;
}

/** Default clearance for an object of half-size r: it then fills at most ~50 degrees of the view. */
export function keepOutClearance(radius: number): number {
  return Math.max(0.6, 1.4 * radius);
}

interface Size {
  /** Half the largest side of its bounds, metres. */
  radius: number;
  /** Bounds centre relative to the object's origin, in its own axes (scale included). */
  centre: Vector3;
  scale: Vector3;
  measuredAt: number;
}
interface Guard {
  obj: Object3D;
  /** Push applied this frame (parent space). */
  offset: Vector3;
  /** Where the push left the object, to tell our own write from app code moving it. */
  written: Vector3;
  size: Size;
  /** Its own path: last bounds centre and smoothed horizontal velocity (parent space). */
  last: Vector3;
  vel: Vector3;
  hasLast: boolean;
  /** Bearing of the push from the head (horizontal unit vector) while it is near, else null; `spin` its turn sense. */
  side: Vector3 | null;
  spin: number;
  /** Turn sense chosen for a pass straight through the head (0: none). */
  through: number;
  /** Clearance in force (for debug), metres from the eyes to the bounds sphere. */
  keep: number;
  dist: number;
  frame: number;
}
const guards = new Map<Object3D, Guard>();
const sizes = new WeakMap<Object3D, Size>();
/** Orbits that circle the player, decided when the keep-out first sees them. */
const aroundPlayer = new WeakMap<OrbitHandle, boolean>();
let keepOutFrame = 0;
let keepOutTime = 0;
let keepOutPushes = 0;
const koHead = new Vector3();
const koH = new Vector3();
const koC = new Vector3();
const koV = new Vector3();
const koD = new Vector3();
const koWant = new Vector3();
const koSize = new Vector3();
const koBox = new Box3();
const koPos = new Vector3();
const koQuat = new Quaternion();
let koView = 0;

function keepOutWorld(): { camera?: Object3D; player?: Object3D } | null {
  return motionWorld as unknown as { camera?: Object3D; player?: Object3D } | null;
}

/** True when `obj` rides on the player (held, attached to the rig) or carries the camera (a ride). */
function attachedToPlayer(obj: Object3D, w: { camera?: Object3D; player?: Object3D }): boolean {
  for (let o: Object3D | null = obj; o; o = o.parent) if (o === w.player || o === w.camera) return true;
  for (let o: Object3D | null = w.camera ?? null; o; o = o.parent) if (o === obj) return true;
  return false;
}

/** True for the player's camera, rig or anything on them (hands, a held item). */
function isPlayerThing(t: Object3D, w: { camera?: Object3D; player?: Object3D }): boolean {
  for (let o: Object3D | null = t; o; o = o.parent) if (o === w.player || o === w.camera) return true;
  return false;
}

/** Half-size and bounds centre of `obj` in its own axes (rotation and position left out), cached for 5 s. */
function sizeOf(obj: Object3D, now: number): Size {
  let g = sizes.get(obj);
  if (g && g.scale.equals(obj.scale) && now - g.measuredAt <= 5) return g;
  if (!g) {
    g = { radius: 0, centre: new Vector3(), scale: new Vector3(), measuredAt: 0 };
    sizes.set(obj, g);
  }
  koPos.copy(obj.position);
  koQuat.copy(obj.quaternion);
  obj.position.set(0, 0, 0);
  obj.quaternion.identity();
  obj.updateMatrixWorld(true);
  koBox.setFromObject(obj);
  obj.position.copy(koPos);
  obj.quaternion.copy(koQuat);
  obj.updateMatrixWorld(true);
  if (koBox.isEmpty()) {
    g.radius = 0;
    g.centre.set(0, 0, 0);
  } else {
    koBox.getSize(koSize);
    g.radius = 0.5 * Math.max(koSize.x, koSize.y, koSize.z);
    koBox.getCenter(g.centre);
    // The box is in world space under the parent: express the centre in the parent's frame, then as an offset.
    if (obj.parent) obj.parent.worldToLocal(g.centre);
  }
  g.scale.copy(obj.scale);
  g.measuredAt = now;
  return g;
}

/** Put every pushed object back on its own path before the movers run (unless app code moved it meanwhile). */
function releaseKeepOut(): void {
  for (const [obj, g] of guards) {
    if (!isInScene(obj)) {
      guards.delete(obj);
      continue;
    }
    if (obj.position.distanceToSquared(g.written) < 1e-10) obj.position.sub(g.offset);
    else g.offset.set(0, 0, 0); // moved by app code: that is its new path
  }
}

/** Leave `obj` where it is seen (keep the push) and stop guarding it: no jump when a seek to the player takes over. */
function bake(obj: Object3D): void {
  const g = guards.get(obj);
  if (!g) return;
  obj.position.add(g.offset);
  guards.delete(obj);
}

/**
 * The push (parent space, horizontal) that keeps a bounds centre at `c` at least `keep` m from the eyes at `h`. Inside
 * a soft zone (1.5x the keep-out, in the horizontal plane at that height) the distance from the head is remapped from
 * r in [0, 1.5 Dh] to [Dh, 1.5 Dh] (Dh + 0.5 Dh (r / 1.5 Dh)^3: smooth where it joins the free path), along a
 * direction that follows the object's own bearing from the head at a bounded turn rate. So a path through the head
 * bends round it on one side, never through it, and a near miss is not flung across. Things above or below the
 * keep-out are left alone.
 */
function sidestep(g: Guard, c: Vector3, h: Vector3, keep: number, dt: number, out: Vector3, view: number): Vector3 {
  out.set(0, 0, 0);
  const dy = c.y - h.y;
  const ex = c.x - h.x;
  const ez = c.z - h.z;
  const r = Math.hypot(ex, ez);
  const dh = Math.abs(dy) < keep ? Math.sqrt(keep * keep - dy * dy) : 0;
  const soft = 1.5 * dh;
  if (!g.side) {
    if (r >= soft) return out;
    const sp = Math.hypot(g.vel.x, g.vel.z);
    if (r > 1e-3) g.side = new Vector3(ex / r, 0, ez / r);
    else if (sp > 1e-3) g.side = new Vector3(-g.vel.z / sp, 0, g.vel.x / sp);
    else g.side = new Vector3(1, 0, 0);
  }
  const sd = g.side;
  // Turn the push bearing toward the object's own bearing, at most `turn` rad this frame.
  let delta = 0;
  if (r > 1e-3) {
    const cur = Math.atan2(sd.z, sd.x);
    delta = Math.atan2(ez, ex) - cur;
    delta = Math.atan2(Math.sin(delta), Math.cos(delta));
    // A big swing (a pass at or near the head): go round through the side the player is looking at, so it glides by in
    // view instead of vanishing behind them, and keep that way round until it is past.
    if (Math.abs(delta) > 0.6 * Math.PI || g.through) {
      const pos = delta >= 0 ? delta : delta + 2 * Math.PI;
      const neg = delta <= 0 ? delta : delta - 2 * Math.PI;
      if (!g.through) {
        const near = (a: number) => Math.abs(Math.atan2(Math.sin(a - view), Math.cos(a - view)));
        g.through = near(cur + pos / 2) <= near(cur + neg / 2) ? 1 : -1;
      }
      delta = g.through > 0 ? pos : neg;
      if (Math.abs(delta) < Math.PI / 2) g.through = 0;
    }
    const far = r < soft ? dh + 0.5 * dh * Math.pow(r / soft, 3) : r;
    const own = Math.hypot(g.vel.x, g.vel.z);
    const turn = (Math.max(1.5, 2.5 * own) / Math.max(far, 0.3)) * dt;
    const stepA = Math.sign(delta) * Math.min(Math.abs(delta), turn);
    if (Math.abs(stepA) > 1e-6) g.spin = Math.sign(stepA);
    const a = cur + stepA;
    sd.set(Math.cos(a), 0, Math.sin(a));
    delta -= stepA;
  }
  const dist = r < soft ? dh + 0.5 * dh * Math.pow(r / soft, 3) : r;
  if (r >= soft && Math.abs(delta) < 1e-3) {
    g.side = null;
    g.spin = 0;
    g.through = 0;
    return out;
  }
  out.set(h.x + sd.x * dist - c.x, 0, h.z + sd.z * dist - c.z);
  return out;
}

interface Travel {
  value: number | false | undefined;
  wander?: WanderHandle;
  seek?: SeekHandle;
  orbit?: OrbitHandle;
}
/** Reused every frame (the motion system allocates nothing per frame). */
const travelling = new Map<Object3D, Travel>();
const travelPool: Travel[] = [];
let travelUsed = 0;

function applyKeepOut(dt: number): void {
  keepOutFrame++;
  keepOutTime += dt;
  const w = keepOutWorld();
  const cam = w?.camera;
  travelling.clear();
  travelUsed = 0;
  if (KEEP_OUT.enabled && cam && w) {
    for (const b of movers) {
      if (!b.active) continue;
      const isWander = b instanceof WanderHandle;
      const isSeek = b instanceof SeekHandle;
      const isOrbit = b instanceof OrbitHandle;
      if (!isWander && !isSeek && !isOrbit) continue;
      // A paused wander (a seek has the object) does not move it.
      if (isWander && steeringLocks.has(b.object)) continue;
      const v = (b as WanderHandle | SeekHandle | OrbitHandle).keepOut;
      let e = travelling.get(b.object);
      if (!e) {
        e = travelPool[travelUsed] ?? (travelPool[travelUsed] = { value: undefined });
        travelUsed++;
        e.value = undefined;
        e.wander = e.seek = e.orbit = undefined;
      }
      if (e.value !== false) e.value = v === false ? false : typeof v === 'number' ? Math.max(v, typeof e.value === 'number' ? e.value : 0) : e.value;
      if (isWander) e.wander = b as WanderHandle;
      if (isSeek) e.seek = b as SeekHandle;
      if (isOrbit) e.orbit = b as OrbitHandle;
      travelling.set(b.object, e);
    }
    cam.updateWorldMatrix(true, false);
    koHead.setFromMatrixPosition(cam.matrixWorld);
    const e = cam.matrixWorld.elements;
    koView = Math.atan2(-e[10], -e[8]); // bearing of the camera's level forward (-Z)
  }
  for (const [obj, e] of travelling) {
    const override = keepOutOverrides.get(obj);
    const setting = override !== undefined ? override : e.value;
    // A target of a head proximity() watcher (kit proximity.ts sets the flag) is something the player walks up to:
    // pushing it away would keep its trigger from ever firing. Only an explicit setKeepOut/keepOut number applies.
    if (setting === false || attachedToPlayer(obj, w!) || (typeof setting !== 'number' && reachable(obj))) {
      bake(obj);
      continue;
    }
    const size = sizeOf(obj, keepOutTime);
    const explicit = typeof setting === 'number';
    if (!explicit && 2 * size.radius < KEEP_OUT.minSize) {
      bake(obj);
      continue;
    }
    const clearance = explicit ? (setting as number) : keepOutClearance(size.radius);
    const keep = size.radius + clearance;
    koH.copy(koHead);
    if (obj.parent) {
      obj.parent.updateWorldMatrix(true, false);
      obj.parent.worldToLocal(koH);
    }
    // An orbit around the player (centred on the camera or rig, or at the eyes when it starts) is the point of it.
    if (e.orbit) {
      let around = aroundPlayer.get(e.orbit);
      if (around === undefined) {
        around = e.orbit.centerObject ? isPlayerThing(e.orbit.centerObject, w!) : e.orbit.center.distanceTo(koH) < 0.5;
        aroundPlayer.set(e.orbit, around);
      }
      if (around) {
        bake(obj);
        continue;
      }
    }
    // A seek to the player, or to a point next to the eyes, is a deliberate approach (greet, serve, hand over).
    if (e.seek) {
      const t = e.seek.target as Object3D;
      if ((t as Object3D).isObject3D ? isPlayerThing(t, w!) : false) {
        bake(obj);
        continue;
      }
      if (e.seek.goal(koWant).distanceTo(koH) < keep + 0.25) {
        bake(obj);
        continue;
      }
    }
    let g = guards.get(obj);
    if (!g) {
      g = { obj, offset: new Vector3(), written: new Vector3(), size, last: new Vector3(), vel: new Vector3(), hasLast: false, side: null, spin: 0, through: 0, keep: 0, dist: Infinity, frame: 0 };
      guards.set(obj, g);
    }
    g.size = size;
    // Bounds centre in the parent's frame, on the object's own path.
    koC.copy(size.centre).applyQuaternion(obj.quaternion).add(obj.position);
    if (g.hasLast && dt > 0) {
      koD.subVectors(koC, g.last).divideScalar(dt);
      koD.y = 0;
      g.vel.lerp(koD, damp(10, dt));
    }
    g.last.copy(koC);
    g.hasLast = true;
    sidestep(g, koC, koH, keep, dt, koWant, koView);
    // Follow the wanted push at a limited speed, so a teleport into a creature eases it away instead of jumping (the
    // bearing above already turns at a bounded rate; this only catches the head jumping).
    koD.subVectors(koWant, g.offset);
    const maxStep = (KEEP_OUT.maxPushSpeed + 2 * Math.hypot(g.vel.x, g.vel.z)) * dt;
    if (koD.length() > maxStep) koD.setLength(maxStep);
    g.offset.add(koD);
    obj.position.add(g.offset);
    // A wanderer never leaves its box, push or not.
    const wb = e.wander?.box;
    if (wb && !wb.isEmpty() && e.wander!.active) {
      koPos.copy(obj.position).sub(g.offset); // own path
      if (wb.containsPoint(koPos)) {
        obj.position.clamp(wb.min, wb.max);
        g.offset.subVectors(obj.position, koPos);
      }
    }
    if (g.offset.lengthSq() > 1e-8) keepOutPushes++;
    g.written.copy(obj.position);
    g.keep = clearance;
    koC.copy(size.centre).applyQuaternion(obj.quaternion).add(obj.position);
    g.dist = koC.distanceTo(koH) - size.radius;
    g.frame = keepOutFrame;
  }
  // Guards whose object stopped moving (no wander / orbit / seek left): keep it where it is seen.
  for (const [obj, g] of guards) if (g.frame !== keepOutFrame) bake(obj);
}

/**
 * The keep-out at work (tests, debug): one row per object it is pushing or watching, with its half-size, the clearance
 * in force and its current clearance from the eyes (metres, bounds sphere), plus the number of pushed frames.
 */
export function keepOutState(): { enabled: boolean; pushes: number; objects: { name: string; radius: number; keep: number; clearance: number; pushed: number }[] } {
  return {
    enabled: KEEP_OUT.enabled,
    pushes: keepOutPushes,
    objects: [...guards.values()].map((g) => ({ name: g.obj.name, radius: g.size.radius, keep: g.keep, clearance: g.dist, pushed: g.offset.length() })),
  };
}

export interface BobOptions {
  /** Metres. Default 0.05. */
  amplitude?: number;
  /** Angular frequency, radians per second (2 = one bob every ~3 s). Default 2. */
  speed?: number;
  /** Direction. Default +Y. */
  axis?: Vec3Like;
  /** Default random, so a row of collectibles does not move in lockstep. */
  phase?: number;
}

export class BobHandle extends Behaviour {
  amplitude: number;
  speed: number;
  phase: number;
  readonly axis = new Vector3();
  private last = 0;
  private t = 0;

  constructor(obj: Object3D, o: BobOptions) {
    super(obj);
    this.amplitude = o.amplitude ?? 0.05;
    this.speed = o.speed ?? 2;
    this.phase = o.phase ?? Math.random() * Math.PI * 2;
    toVec3(o.axis ?? [0, 1, 0], this.axis).normalize();
    this.last = 0;
  }

  tick(dt: number): boolean {
    this.t += dt;
    const off = this.amplitude * Math.sin(this.t * this.speed + this.phase) - this.amplitude * Math.sin(this.phase);
    this.object.position.addScaledVector(this.axis, off - this.last);
    this.last = off;
    return true;
  }

  protected onStop(): void {
    // Return to the rest position.
    this.object.position.addScaledVector(this.axis, -this.last);
    this.last = 0;
  }
}

/** Float gently up and down (additive, starts from the current position). */
export function bob(obj: Object3D, options: BobOptions = {}): BobHandle {
  return add(movers, new BobHandle(obj, options));
}

export interface SpinOptions {
  /** Radians per second. Default 1. */
  speed?: number;
  /** Local axis. Default +Y. */
  axis?: Vec3Like;
}

export class SpinHandle extends Behaviour {
  speed: number;
  readonly axis = new Vector3();
  constructor(obj: Object3D, o: SpinOptions) {
    super(obj);
    this.speed = o.speed ?? 1;
    toVec3(o.axis ?? [0, 1, 0], this.axis).normalize();
  }
  tick(dt: number): boolean {
    this.object.rotateOnAxis(this.axis, this.speed * dt);
    return true;
  }
}

/** Rotate continuously about a local axis. */
export function spin(obj: Object3D, options: SpinOptions = {}): SpinHandle {
  return add(movers, new SpinHandle(obj, options));
}

export interface WiggleOptions {
  /** Swing amplitude in radians. Default 0.4. */
  angle?: number;
  /** Angular frequency, radians per second. Default 8. */
  speed?: number;
  /** Local axis. Default +Y (a fish tail swinging side to side). */
  axis?: Vec3Like;
  phase?: number;
}

export class WiggleHandle extends Behaviour {
  angle: number;
  speed: number;
  phase: number;
  readonly axis = new Vector3();
  private last = 0;
  private t = 0;
  constructor(obj: Object3D, o: WiggleOptions) {
    super(obj);
    this.angle = o.angle ?? 0.4;
    this.speed = o.speed ?? 8;
    this.phase = o.phase ?? Math.random() * Math.PI * 2;
    toVec3(o.axis ?? [0, 1, 0], this.axis).normalize();
  }
  tick(dt: number): boolean {
    this.t += dt;
    const a = this.angle * Math.sin(this.t * this.speed + this.phase);
    this.object.rotateOnAxis(this.axis, a - this.last);
    this.last = a;
    return true;
  }
  protected onStop(): void {
    this.object.rotateOnAxis(this.axis, -this.last);
    this.last = 0;
  }
}

/** Swing back and forth about a local axis (fish tails, flags, wings). */
export function wiggle(part: Object3D, options: WiggleOptions = {}): WiggleHandle {
  return add(movers, new WiggleHandle(part, options));
}

// ---------------------------------------------------------------------------
// tween

export const EASE: Record<Ease, (t: number) => number> = {
  linear: (t) => t,
  easeIn: (t) => t * t * t,
  easeOut: (t) => 1 - (1 - t) * (1 - t) * (1 - t),
  easeInOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  back: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  bounce: (t) => {
    const n1 = 7.5625;
    const d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
};

export interface TweenTo {
  position?: Vec3Like;
  /** Euler angles in radians ([x, y, z] or a Euler), or a Quaternion. */
  rotation?: Vec3Like | Euler | Quaternion;
  /** Uniform number or per-axis. */
  scale?: number | Vec3Like;
  /** 0..1 on every mesh material below the object (made transparent as needed). */
  opacity?: number;
}

export interface TweenOptions {
  /** Seconds. Default 0.5. */
  duration?: number;
  ease?: Ease;
  /** Seconds before starting. Default 0. */
  delay?: number;
  onDone?: () => void;
}

export type TweenPromise = Promise<void> & { stop(): void; handle: TweenHandle };

const CH_POS = 1;
const CH_ROT = 2;
const CH_SCALE = 4;
const CH_OPACITY = 8;

type OpacityMaterial = Material & { opacity: number; transparent: boolean };

export class TweenHandle extends Behaviour {
  duration: number;
  ease: Ease;
  delay: number;
  channels = 0;
  /** True when the tween ran to the end (false if stopped or taken over). */
  finished = false;
  private t = 0;
  private begun = false;
  private readonly p0 = new Vector3();
  private readonly p1 = new Vector3();
  private readonly q0 = new Quaternion();
  private readonly q1 = new Quaternion();
  private readonly s0 = new Vector3();
  private readonly s1 = new Vector3();
  private o1 = 1;
  private mats: OpacityMaterial[] = [];
  private o0: number[] = [];
  private resolve!: () => void;
  readonly done: Promise<void>;
  private onDone?: () => void;

  constructor(obj: Object3D, to: TweenTo, o: TweenOptions) {
    super(obj);
    this.duration = Math.max(o.duration ?? 0.5, 1e-4);
    this.ease = o.ease ?? 'easeOut';
    this.delay = o.delay ?? 0;
    this.onDone = o.onDone;
    this.done = new Promise<void>((r) => (this.resolve = r));
    if (to.position) {
      this.channels |= CH_POS;
      toVec3(to.position, this.p1);
    }
    if (to.rotation) {
      this.channels |= CH_ROT;
      const r = to.rotation as Quaternion & Euler;
      if (r.isQuaternion) this.q1.copy(r);
      else if (r.isEuler) this.q1.setFromEuler(r);
      else {
        const v = toVec3(to.rotation as Vec3Like, _v1);
        this.q1.setFromEuler(new Euler(v.x, v.y, v.z));
      }
    }
    if (to.scale !== undefined) {
      this.channels |= CH_SCALE;
      if (typeof to.scale === 'number') this.s1.setScalar(to.scale);
      else toVec3(to.scale, this.s1);
    }
    if (to.opacity !== undefined) {
      this.channels |= CH_OPACITY;
      this.o1 = to.opacity;
    }
    // A newer tween takes over the channels it animates from older ones.
    for (const b of tweens) {
      if (b instanceof TweenHandle && b.object === obj && b.active) {
        b.channels &= ~this.channels;
        if (b.channels === 0) b.stop();
      }
    }
  }

  private begin(): void {
    const obj = this.object;
    this.p0.copy(obj.position);
    this.q0.copy(obj.quaternion);
    this.s0.copy(obj.scale);
    if (this.channels & CH_OPACITY) {
      obj.traverse((child) => {
        const m = (child as Mesh).material as OpacityMaterial | OpacityMaterial[] | undefined;
        if (!m) return;
        for (const mat of Array.isArray(m) ? m : [m]) {
          if (this.mats.includes(mat)) continue;
          this.mats.push(mat);
          this.o0.push(mat.opacity);
          if (!mat.transparent) {
            mat.transparent = true;
            mat.needsUpdate = true;
          }
        }
      });
    }
  }

  tick(dt: number): boolean {
    if (this.delay > 0) {
      this.delay -= dt;
      if (this.delay > 0) return true;
      dt = -this.delay;
    }
    if (!this.begun) {
      this.begun = true;
      this.begin();
    }
    this.t = Math.min(this.t + dt, this.duration);
    const k = EASE[this.ease](this.t / this.duration);
    const obj = this.object;
    const ch = this.channels;
    if (ch & CH_POS) obj.position.lerpVectors(this.p0, this.p1, k);
    if (ch & CH_ROT) obj.quaternion.slerpQuaternions(this.q0, this.q1, k);
    if (ch & CH_SCALE) obj.scale.lerpVectors(this.s0, this.s1, k);
    if (ch & CH_OPACITY) {
      for (let i = 0; i < this.mats.length; i++) {
        this.mats[i].opacity = Math.min(1, Math.max(0, this.o0[i] + (this.o1 - this.o0[i]) * k));
      }
    }
    if (this.t >= this.duration) {
      this.finished = true;
      return false;
    }
    return true;
  }

  protected onStop(): void {
    if (this.finished) this.onDone?.();
    this.resolve();
  }
}

/**
 * Animate position / rotation / scale / opacity to a target. Resolves when done
 * (or when stopped, or taken over by a newer tween on the same channels).
 */
export function tween(obj: Object3D, to: TweenTo, options: TweenOptions = {}): TweenPromise {
  const h = add(tweens, new TweenHandle(obj, to, options));
  const p = h.done as TweenPromise;
  p.stop = () => h.stop();
  p.handle = h;
  return p;
}

const restScale = new WeakMap<Object3D, Vector3>();

/** Grow from nothing to the object's scale with a little overshoot. */
export function popIn(obj: Object3D, options: { duration?: number; delay?: number; scale?: number | Vec3Like } = {}): TweenPromise {
  let target = restScale.get(obj);
  if (!target) {
    target = obj.scale.clone();
    if (target.lengthSq() < 1e-8) target.setScalar(1);
    restScale.set(obj, target);
  }
  if (options.scale !== undefined) {
    if (typeof options.scale === 'number') target.setScalar(options.scale);
    else toVec3(options.scale, target);
  }
  obj.scale.setScalar(1e-4);
  obj.visible = true;
  return tween(obj, { scale: target }, { duration: options.duration ?? 0.4, delay: options.delay, ease: 'back' });
}

/**
 * Shrink to nothing, then hide. `dispose: true` removes the object instead
 * (disposing its ECS entity if it has one); pass `disposeResources: false`
 * when the geometry/material is shared with other objects.
 */
export function popOut(
  obj: Object3D,
  options: { duration?: number; delay?: number; dispose?: boolean; disposeResources?: boolean } = {},
): TweenPromise {
  if (!restScale.has(obj)) restScale.set(obj, obj.scale.clone());
  const p = tween(obj, { scale: 1e-4 }, { duration: options.duration ?? 0.25, delay: options.delay, ease: 'easeIn' });
  const done = p.then(() => {
    if (!p.handle.finished) return; // interrupted by stop() or another tween
    if (options.dispose) disposeObject(obj, options.disposeResources ?? true);
    else obj.visible = false;
  }) as TweenPromise;
  done.stop = p.stop;
  done.handle = p.handle;
  return done;
}

/**
 * Remove an object and its behaviours: disposes its ECS entity if it has one,
 * else detaches it. Frees geometry/materials unless `disposeResources` is false.
 */
export function disposeObject(obj: Object3D, disposeResources = true): void {
  stopAll(obj, true);
  const idx = (obj as Object3D & { entityIdx?: number }).entityIdx;
  if (idx !== undefined && motionWorld?.entityManager) {
    const entity = motionWorld.entityManager.getEntityByIndex(idx);
    if (entity) {
      entity.dispose({ disposeResources });
      return;
    }
  }
  obj.removeFromParent();
  if (!disposeResources) return;
  obj.traverse((child) => {
    const mesh = child as Mesh;
    mesh.geometry?.dispose?.();
    const m = mesh.material as Material | Material[] | undefined;
    if (Array.isArray(m)) m.forEach((x) => x.dispose());
    else m?.dispose?.();
  });
}

// ---------------------------------------------------------------------------
// pulse

export interface PulseOptions {
  /** Extra scale at signal 1 (0.3 = 30% bigger). Default 0.25. 0 disables. */
  scale?: number;
  /** Glow colour at signal 1. Omit to leave emissive alone. */
  emissive?: Color | string | number;
  /** emissiveIntensity at signal 1. Default 1.5. */
  emissiveIntensity?: number;
  /** Smoothing rate (1/s); 0 = follow the signal exactly. Default 0. */
  smoothing?: number;
}

type EmissiveMaterial = Material & { emissive: Color; emissiveIntensity: number };

export class PulseHandle extends Behaviour {
  signal: () => number;
  scale: number;
  emissiveIntensity: number;
  smoothing: number;
  readonly emissive: Color | null;
  /** Last applied signal value (0..1). */
  value = 0;
  private readonly base = new Vector3();
  private readonly written = new Vector3();
  private mats: EmissiveMaterial[] = [];
  private baseIntensity: number[] = [];
  private baseEmissive: Color[] = [];

  constructor(obj: Object3D, signal: () => number, o: PulseOptions) {
    super(obj);
    this.signal = signal;
    this.scale = o.scale ?? 0.25;
    this.emissiveIntensity = o.emissiveIntensity ?? 1.5;
    this.smoothing = o.smoothing ?? 0;
    this.emissive = o.emissive !== undefined ? new Color(o.emissive) : null;
    this.base.copy(obj.scale);
    this.written.copy(obj.scale);
    if (this.emissive) {
      obj.traverse((child) => {
        const m = (child as Mesh).material as EmissiveMaterial | EmissiveMaterial[] | undefined;
        if (!m) return;
        for (const mat of Array.isArray(m) ? m : [m]) {
          if (!mat.emissive || this.mats.includes(mat)) continue;
          this.mats.push(mat);
          this.baseIntensity.push(mat.emissiveIntensity);
          this.baseEmissive.push(mat.emissive.clone());
          mat.emissive.copy(this.emissive!);
        }
      });
    }
  }

  tick(dt: number): boolean {
    let s = this.signal();
    s = s > 1 ? 1 : s < 0 || s !== s ? 0 : s;
    this.value = this.smoothing > 0 ? this.value + (s - this.value) * damp(this.smoothing, dt) : s;
    const obj = this.object;
    if (this.scale !== 0) {
      // Something else (a tween) wrote scale since last frame: adopt it as the base.
      if (!obj.scale.equals(this.written)) this.base.copy(obj.scale);
      obj.scale.copy(this.base).multiplyScalar(1 + this.scale * this.value);
      this.written.copy(obj.scale);
    }
    for (let i = 0; i < this.mats.length; i++) {
      this.mats[i].emissiveIntensity = this.emissiveIntensity * this.value;
    }
    return true;
  }

  protected onStop(): void {
    if (this.scale !== 0 && this.object.scale.equals(this.written)) this.object.scale.copy(this.base);
    for (let i = 0; i < this.mats.length; i++) {
      this.mats[i].emissive.copy(this.baseEmissive[i]);
      this.mats[i].emissiveIntensity = this.baseIntensity[i];
    }
  }
}

/**
 * Drive scale and/or emissive glow from a 0..1 signal every frame, e.g.
 * `pulse(mesh, () => music.levels.bass, { scale: 0.4, emissive: '#f0f' })`.
 * Materials are changed in place; give each pulsing mesh its own material if
 * they should not glow together.
 */
export function pulse(obj: Object3D, signal: () => number, options: PulseOptions = {}): PulseHandle {
  return add(pulses, new PulseHandle(obj, signal, options));
}
