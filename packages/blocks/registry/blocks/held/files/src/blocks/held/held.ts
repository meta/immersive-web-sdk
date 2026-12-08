/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Tools held in the hand: bats, rackets, sponges, hose nozzles, shields,
 * hammers, wands, bouquets. Attach any Object3D to a controller grip (or a
 * tracked hand's grip), then ask for swing hits, surface rubbing, blocked
 * projectiles and trigger state. Hit tests are swept between frames, so a
 * fast swing that crosses a ball inside one frame step still hits.
 *
 * ```ts
 * const bat = holdTool(world, batMesh, { hand: 'right' });
 * bat.swingHit([ball], (target, point, velocity) => ballVelocity.copy(velocity));
 * ```
 */

import {
  Box3,
  BoxGeometry,
  MeshBasicMaterial,
  MeshStandardMaterial,
  CylinderGeometry,
  SpotLight,
  createSystem,
  Euler,
  Group,
  LocomotionSystem,
  Matrix4,
  Mesh,
  Object3D,
  Plane,
  Quaternion,
  Ray,
  PokeInteractable,
  PhysicsBody,
  PhysicsManipulation,
  PhysicsState,
  RayInteractable,
  Raycaster,
  Sphere,
  Vector3,
  type Entity,
  type World,
} from '@iwsdk/core';
import type { Hand } from '../kit/events.js';
import { noteAction } from '../kit/first-action.js';
import { pulse } from '../kit/haptics.js';
// Pinch teleport (kit/hand-teleport.ts) leaves a hand alone while it holds a tool or its pinch grabbed a control.
import { claimHand, handClaimed as kitHandClaimed, releaseHand, usePinch } from '../kit/hands.js';
import { playCue } from '../kit/sfx.js';
import { warnIfTiny } from '../kit/size.js';

export type HandSide = 'left' | 'right';
type Vec3Like = { x: number; y: number; z: number };

/** Default shapes pick grip offsets; `auto` guesses from the bounding box. */
export type ToolShape = 'auto' | 'stick' | 'compact' | 'shield' | 'nozzle';

export interface HoldOptions {
  hand?: HandSide;
  /**
   * Exact placement of the object relative to the grip space. When given,
   * the object is put there as-is (no automatic handle offset).
   */
  grip?: { position?: Vec3Like; rotation?: Euler | Quaternion | Vec3Like };
  /** Tool tip: a child Object3D, or a point in the object's local space. Default: far end of the long axis (or the center for compact tools). */
  tip?: Object3D | Vector3;
  shape?: ToolShape;
  /**
   * `grip` (default) follows the grip pose: the fist, so a bat or hammer
   * angles up from the hand as when really held. `ray` keeps the tool's
   * forward on the pointing ray (default for nozzles: spray goes where the
   * laser points).
   */
  aim?: 'grip' | 'ray';
  /** Controller vibration on hits and contact. Default true. */
  haptics?: boolean;
}

export type TargetList = readonly Object3D[] | (() => readonly Object3D[]);

export interface SwingOptions {
  /** Target radius override (meters). Default: from its bounding sphere. */
  radius?: number;
  /** Minimum speed at the contact point (m/s), tool or target relative to the tool. Default 0.2. */
  minSpeed?: number;
  /** Seconds before the same target can be hit again. Default 0.3. */
  cooldown?: number;
  /**
   * A target with a dynamic PhysicsBody is knocked away by the hit: the kit sets its velocity to the tool's
   * contact velocity times this factor (light ball off a heavy paddle/putter/mallet: ~1.6). `false` leaves the
   * body alone. Skipped when your callback already set a velocity (PhysicsManipulation). Default 1.6.
   */
  impart?: number | false;
}

export interface RubOptions {
  /** Extra contact distance (meters). Default 0.01. */
  margin?: number;
  /** Movement below this per frame (meters) is ignored as jitter. Default 0.0005. */
  minStep?: number;
}

export interface DrawOptions {
  /** Ink color. Default 0x111111. */
  color?: number;
  /** Stroke width (meters). Default 0.004. */
  width?: number;
  /** How far off the surface the tip still writes (meters). Default 0.012. */
  reach?: number;
  /** Called after each new ink segment with the surface and its stroke count so far. */
  onInk?: (surface: Object3D, strokes: number) => void;
}

const INK_GEOMETRY = new CylinderGeometry(0.5, 0.5, 1, 6);
const INK_UP = new Vector3(0, 1, 0);
/** Lifting the tip off the surface starts a new stroke; so does a jump longer than this (m) in one frame. */
const STROKE_GAP_METERS = 0.06;

/** Remove every ink stroke drawn on `surface` (new note, wipe the board). */
export function clearInk(surface: Object3D): void {
  for (const child of [...surface.children]) if (child.userData.ink) child.removeFromParent();
  surface.userData.inkStrokes = 0;
}

/** Number of separate strokes drawn on `surface` (a written word has several). */
export function inkStrokes(surface: Object3D): number {
  return (surface.userData.inkStrokes as number | undefined) ?? 0;
}

export type SwingCallback = (target: Object3D, point: Vector3, velocity: Vector3) => void;
export type RubCallback = (target: Object3D, amount: number, point: Vector3) => void;
export type BlockCallback = (projectile: Object3D, point: Vector3, normal: Vector3) => void;

/** Placement used when the tool's long axis points along the grip's -Z. */
const GRIP_FORWARD = new Vector3(0, 0, -1);
const MAX_HIT_SPEED = 30;
/** A fast swing is tested as up to this many sub-poses per frame, so the swept path follows the arc. */
const MAX_SUBSTEPS = 16;
const STEP_ANGLE = (10 * Math.PI) / 180;
const STEP_TRAVEL = 0.04;
/** Tip travel in one frame beyond this (meters) is a tracking jump (session start, recenter, teleport), not a swing. */
const TRACKING_JUMP = 1;

const v1 = new Vector3();
const v2 = new Vector3();
const v3 = new Vector3();
const v4 = new Vector3();
const box = new Box3();
const ray = new Ray();
const sphere = new Sphere();
const m1 = new Matrix4();

/** World bounding sphere of an object (meshes use their geometry sphere, not the inflated AABB). */
export function worldSphere(obj: Object3D, out: Sphere = sphere): Sphere {
  obj.updateWorldMatrix(true, false);
  const mesh = obj as Mesh;
  if (mesh.isMesh && mesh.geometry && mesh.children.length === 0) {
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
    out.copy(mesh.geometry.boundingSphere!).applyMatrix4(mesh.matrixWorld);
    return out;
  }
  box.setFromObject(obj);
  if (box.isEmpty()) {
    out.center.setFromMatrixPosition(obj.matrixWorld);
    out.radius = 0.05;
    return out;
  }
  box.getCenter(out.center);
  box.getSize(v1);
  out.radius = Math.max(v1.x, v1.y, v1.z) * 0.5;
  return out;
}

/** Bounding box of `obj`'s meshes in `obj`'s own local space. */
function localBounds(obj: Object3D, out: Box3): Box3 {
  out.makeEmpty();
  obj.updateWorldMatrix(true, true);
  const inverse = new Matrix4().copy(obj.matrixWorld).invert();
  const part = new Box3();
  obj.traverse((child) => {
    const mesh = child as Mesh;
    if (!mesh.isMesh || !mesh.geometry || mesh.userData.fxOutline || mesh.userData.ink) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    part.copy(mesh.geometry.boundingBox!).applyMatrix4(m1.multiplyMatrices(inverse, mesh.matrixWorld));
    out.union(part);
  });
  if (out.isEmpty()) out.setFromCenterAndSize(new Vector3(), new Vector3(0.05, 0.05, 0.05));
  return out;
}

interface Listener {
  kind: 'swing' | 'rub' | 'block';
  targets: TargetList;
  cb: SwingCallback | RubCallback | BlockCallback;
  radius?: number;
  minSpeed: number;
  cooldown: number;
  margin: number;
  minStep: number;
  lastHit: Map<Object3D, number>;
  prevCenter: Map<Object3D, Vector3>;
  rubAccum: number;
  impart?: number | false;
}

const tools = new Set<HeldTool>();
const pickables = new Set<PickableImpl>();
/**
 * Hands whose toggle-mode tool was dropped by a press this frame, and the pickable it was. The same press may then
 * pick another pickable in near reach (swap the brush for the shard it uncovered); without it the press only dropped
 * the tool, and a held pinch never starts again (v92 archaeology dig: the brush hand could not take the shard).
 */
const toggleDrops = new Map<HandSide, PickableImpl>();
const systemWorlds = new WeakSet<World>();

/**
 * v96: one console warning for a pickable or pressable too small to see from 1-1.5 m (kit/size.ts), measured on the
 * first frame it is in the scene, at its final scale. Muse round 2: "keys are tiny and hard to spot", "pearls are
 * tiny crystals".
 */
const sizeChecks: Array<{ obj: Object3D; kind: 'pickable' | 'pressable'; waited: number }> = [];
function queueSizeCheck(obj: Object3D, kind: 'pickable' | 'pressable'): void {
  sizeChecks.push({ obj, kind, waited: 0 });
}
function runSizeChecks(): void {
  for (let i = sizeChecks.length - 1; i >= 0; i--) {
    const c = sizeChecks[i];
    if (!c.obj.parent) {
      if (++c.waited > 900) sizeChecks.splice(i, 1); // never placed (a pooled spare): give up
      continue;
    }
    sizeChecks.splice(i, 1);
    try {
      warnIfTiny(c.obj, c.kind, c.obj.name);
    } catch {
      // a size check never breaks the game
    }
  }
}

function ensureSystem(world: World): void {
  if (systemWorlds.has(world)) return;
  systemWorlds.add(world);
  if (!world.getSystem(HeldSystem)) world.registerSystem(HeldSystem);
}

/** Release (throw) velocity: the fastest tip motion over any THROW_WINDOW span in the last PEAK_SECONDS, as kit
 * held-physics does. The emulator and slow frames often let go after the hand has stopped, when the smoothed
 * per-frame velocity has already decayed to ~0 (v27 shuffleboard: no throw ever registered). The window is wider
 * than kit held-physics' base 0.25 s (kit also accepts a release up to 0.75 s after a decisive swing the hand
 * rests after): emulated hands often open the pinch ~0.2 s after an eased swing ends. */
const THROW_WINDOW = 0.08;
const PEAK_SECONDS = 0.4;
const MAX_RELEASE_SPEED = 12;

export class HeldTool {
  /** Smoothed tip velocity (m/s, world). After release it holds the release (throw) velocity. */
  readonly tipVelocity = new Vector3();
  /** Peak tip velocity over the last moments before release (m/s, world); use it to throw what was held. */
  readonly releaseVelocity = new Vector3();
  private trail: Array<{ t: number; p: Vector3 }> = [];
  private frameCallbacks: Array<() => void> = [];
  /** Tip position this frame (world). */
  readonly tipPosition = new Vector3();
  /** Smoothed tip speed (m/s). */
  speed = 0;
  hand: HandSide;
  /** True while the trigger (or pinch) is held on this tool's hand. */
  triggerHeld = false;
  /** True while the squeeze (grip) button is held on this tool's hand. */
  squeezeHeld = false;
  readonly object: Object3D;
  /** The group parented to the grip space; the object sits inside it. */
  readonly mount = new Group();
  /**
   * ECS-managed objects (made with world.createTransformEntity) cannot live under the hand mount: the
   * TransformSystem re-parents them to the level root every frame (v27: held pucks and bells sat at the origin and
   * never moved). They stay where they are and follow this invisible stand-in, which is placed in the mount.
   */
  private proxy: Object3D | null = null;
  /** Tool bounds in the object's local space (used for hit and contact tests). */
  readonly localBox = new Box3();
  readonly shape: Exclude<ToolShape, 'auto'>;
  released = false;
  haptics: boolean;
  aim: 'grip' | 'ray';
  /** Local direction the tool points, from a prop's tool hint. */
  private forwardHint: Vector3 | null = null;

  private readonly world: World;
  private readonly tipLocal = new Vector3();
  private tipObject: Object3D | null = null;
  private readonly prevTip = new Vector3();
  private readonly prevMatrix = new Matrix4();
  private readonly curMatrix = new Matrix4();
  private readonly prevInverse = new Matrix4();
  private readonly curInverse = new Matrix4();
  /** Tool poses interpolated across the frame (index 0 = last frame, `steps` = now). */
  private readonly stepMatrix: Matrix4[] = Array.from({ length: MAX_SUBSTEPS + 1 }, () => new Matrix4());
  private readonly stepInverse: Matrix4[] = Array.from({ length: MAX_SUBSTEPS + 1 }, () => new Matrix4());
  private steps = 1;
  private valid = false;
  private clock = 0;
  private listeners: Listener[] = [];
  private triggerCallbacks: Array<(pressed: boolean) => void> = [];
  private readonly homeParent: Object3D | null;
  private readonly homePosition = new Vector3();
  private readonly homeQuaternion = new Quaternion();
  private readonly homeScale = new Vector3();
  private readonly userGrip: HoldOptions['grip'];
  private readonly worldBox = new Box3();
  /** Raycast functions switched off while held (restored on release). */
  private readonly mutedRaycasts = new Map<Object3D, Object3D['raycast']>();

  constructor(world: World, object: Object3D, opts: HoldOptions = {}) {
    this.world = world;
    this.object = object;
    this.hand = opts.hand ?? 'right';
    this.haptics = opts.haptics ?? true;
    this.userGrip = opts.grip;
    this.homeParent = object.parent;
    this.homePosition.copy(object.position);
    this.homeQuaternion.copy(object.quaternion);
    this.homeScale.copy(object.scale);
    this.mount.name = 'held-tool-mount';
    // A tool in the hand must not catch that hand's pointer ray: with it raycastable, a held smoker or frame sat in
    // front of every panel button (round-4 beekeeping: 'Sell jars' did nothing while a tool was held).
    object.traverse((o) => {
      this.mutedRaycasts.set(o, o.raycast);
      o.raycast = () => {};
    });

    // Bounds without the object's own placement (it is re-placed in the mount).
    const saved = { p: object.position.clone(), q: object.quaternion.clone(), parent: object.parent };
    saved.parent?.remove(object);
    object.position.set(0, 0, 0);
    object.quaternion.identity();
    localBounds(object, this.localBox);
    object.position.copy(saved.p);
    object.quaternion.copy(saved.q);
    saved.parent?.add(object);

    const hinted = object.userData.toolShape as Exclude<ToolShape, 'auto'> | undefined;
    this.shape = opts.shape && opts.shape !== 'auto' ? opts.shape : (hinted ?? classify(this.localBox));
    const hintedForward = object.userData.toolForward as [number, number, number] | undefined;
    if (hintedForward) this.forwardHint = new Vector3(...hintedForward).normalize();
    const axis = longAxis(this.localBox, this.shape);
    if (opts.tip instanceof Object3D) this.tipObject = opts.tip;
    else if (opts.tip) this.tipLocal.copy(opts.tip);
    else defaultTip(this.localBox, this.shape, axis, this.tipLocal, this.forwardHint);

    const managed = (object as { entityIdx?: number }).entityIdx !== undefined;
    const placed = managed ? (this.proxy = new Object3D()) : object;
    if (this.proxy) this.proxy.scale.copy(object.scale);
    this.mount.add(placed);
    if (this.userGrip) {
      const p = this.userGrip.position;
      placed.position.set(p?.x ?? 0, p?.y ?? 0, p?.z ?? 0);
      const r = this.userGrip.rotation;
      if (r instanceof Quaternion) placed.quaternion.copy(r);
      else if (r instanceof Euler) placed.quaternion.setFromEuler(r);
      else if (r) placed.quaternion.setFromEuler(new Euler(r.x, r.y, r.z));
      else placed.quaternion.identity();
    } else {
      defaultPlacement(this.localBox, this.shape, axis, placed, this.forwardHint);
    }
    this.aim = opts.aim ?? (this.shape === 'nozzle' ? 'ray' : 'grip');
    // fx.stream on this tool (or its tip) sprays along the controller ray: where the player points, whatever
    // way the model was built (round 5: a +Z nozzle and a -Z stream default sprayed 37 degrees off and hit nothing).
    if (this.aim === 'ray') {
      const ray = () => this.world.player.raySpaces[this.hand];
      object.userData.iwsdkAimRay = ray;
      if (this.tipObject) this.tipObject.userData.iwsdkAimRay = ray;
    }
    this.attachToHand();
    tools.add(this);
    ensureSystem(world);
  }

  /** Rotate the mount so the grip-attached tool points along the target ray. */
  private alignToRay(): void {
    const player = this.world.player;
    const grip = player.gripSpaces[this.hand];
    const raySpace = player.raySpaces[this.hand];
    grip.getWorldQuaternion(q2).invert();
    raySpace.getWorldQuaternion(q3);
    this.mount.quaternion.multiplyQuaternions(q2, q3);
  }

  private attachToHand(): void {
    const space = this.world.player.gripSpaces[this.hand];
    space.add(this.mount);
    this.valid = false;
    claimHand(this.hand, this);
  }

  /** Move the tool to the other hand. */
  setHand(hand: HandSide): void {
    if (this.released) return;
    this.hand = hand;
    this.attachToHand();
  }

  /** Forget the last pose (after teleporting, so the jump is not a swing). */
  reset(): void {
    this.valid = false;
    this.tipVelocity.set(0, 0, 0);
    this.speed = 0;
    this.trail = [];
  }

  private computeReleaseVelocity(): void {
    const trail = this.trail;
    const last = trail[trail.length - 1];
    let best: Vector3 | null = null;
    if (last) {
      for (let a = 0; a < trail.length; a++) {
        if (last.t - trail[a].t > PEAK_SECONDS) continue;
        const b = trail.findIndex((point, k) => k > a && point.t - trail[a].t >= THROW_WINDOW);
        if (b < 0) break;
        const span = trail[b].p.clone().sub(trail[a].p).divideScalar(trail[b].t - trail[a].t);
        if (!best || span.lengthSq() > best.lengthSq()) best = span;
      }
    }
    if (!best) best = this.tipVelocity.clone();
    if (best.length() > MAX_RELEASE_SPEED) best.setLength(MAX_RELEASE_SPEED);
    this.releaseVelocity.copy(best);
  }

  /**
   * Let go. With `returnHome` the object goes back to where it was before
   * `holdTool` (its original parent and pose); otherwise it stays where the
   * hand left it, in world space.
   */
  release(returnHome = false): void {
    if (this.released) return;
    this.computeReleaseVelocity();
    this.tipVelocity.copy(this.releaseVelocity);
    this.speed = this.releaseVelocity.length();
    this.released = true;
    tools.delete(this);
    releaseHand(this);
    const object = this.object;
    for (const [o, fn] of this.mutedRaycasts) o.raycast = fn;
    this.mutedRaycasts.clear();
    if (returnHome && this.homeParent) {
      this.homeParent.add(object);
      object.position.copy(this.homePosition);
      object.quaternion.copy(this.homeQuaternion);
      object.scale.copy(this.homeScale);
    } else {
      const parent = this.homeParent ?? this.world.scene;
      parent.attach(object);
    }
    this.mount.removeFromParent();
    if (this.triggerHeld) for (const cb of this.triggerCallbacks) cb(false);
    this.triggerHeld = false;
    this.listeners = [];
    this.triggerCallbacks = [];
    this.frameCallbacks = [];
  }

  /** Swept tool-vs-target hits. `cb` gets the contact point and the tool's velocity there. */
  swingHit(targets: TargetList, cb: SwingCallback, opts: SwingOptions = {}): () => void {
    return this.listen({
      kind: 'swing',
      targets,
      cb,
      radius: opts.radius,
      minSpeed: opts.minSpeed ?? 0.2,
      cooldown: opts.cooldown ?? 0.3,
      margin: 0,
      minStep: 0,
      impart: opts.impart ?? 1.6,
    });
  }

  /** Contact while the tool moves along a target: `amount` is meters moved in contact this frame. */
  rub(targets: TargetList | Object3D, cb: RubCallback, opts: RubOptions = {}): () => void {
    return this.listen({
      kind: 'rub',
      targets: targets instanceof Object3D ? [targets] : targets,
      cb,
      minSpeed: 0,
      cooldown: 0,
      margin: opts.margin ?? 0.01,
      minStep: opts.minStep ?? 0.0005,
    });
  }

  /** Projectiles stopped by the tool (shields). `normal` faces the side the projectile came from. */
  block(projectiles: TargetList, cb: BlockCallback, opts: { radius?: number; cooldown?: number } = {}): () => void {
    return this.listen({
      kind: 'block',
      targets: projectiles,
      cb,
      radius: opts.radius,
      minSpeed: 0,
      cooldown: opts.cooldown ?? 0.2,
      margin: 0,
      minStep: 0,
    });
  }

  /**
   * Write or draw with the tool's tip (pen, marker, chalk, quill, brush): wherever the tip touches a surface it
   * leaves ink, as meshes parented to the surface in its own space, so ink moves with the note/page/board when it is
   * carried and stays on it. Use `inkStrokes(surface)` to tell a written word from a blank, `clearInk(surface)` to
   * wipe. Set the tool's tip (`holdTool(..., { tip })` or the pickable's) at the writing end.
   */
  draw(surfaces: TargetList | Object3D, opts: DrawOptions = {}): () => void {
    const list = surfaces instanceof Object3D ? [surfaces] : surfaces;
    const reach = opts.reach ?? 0.012;
    const width = opts.width ?? 0.004;
    const material = new MeshBasicMaterial({ color: opts.color ?? 0x111111 });
    const last = new Map<Object3D, Vector3>();
    const local = new Vector3();
    const bounds = new Box3();
    const onFrame = (): void => {
      const targets = typeof list === 'function' ? list() : list;
      for (const surface of targets) {
        if (!surface.parent || !surface.visible) continue;
        localBounds(surface, bounds);
        if (bounds.isEmpty()) continue;
        surface.updateWorldMatrix(true, false);
        local.copy(this.tipPosition).applyMatrix4(m1.copy(surface.matrixWorld).invert());
        const scale = surface.matrixWorld.getMaxScaleOnAxis() || 1;
        const onFace = inkPoint(bounds, local, new Vector3());
        if (onFace.distanceTo(local) * scale > reach) {
          last.delete(surface); // lifted: the next touch starts a new stroke
          continue;
        }
        const prev = last.get(surface);
        last.set(surface, onFace);
        if (!prev || prev.distanceTo(onFace) * scale > STROKE_GAP_METERS) {
          surface.userData.inkStrokes = inkStrokes(surface) + 1;
          continue;
        }
        const length = prev.distanceTo(onFace);
        if (length * scale < 0.0015) {
          last.set(surface, prev); // keep the segment start until the tip has really moved
          continue;
        }
        const seg = new Mesh(INK_GEOMETRY, material);
        seg.userData.ink = true;
        seg.raycast = () => {}; // ink never catches a grab or a ray
        seg.position.copy(prev).add(onFace).multiplyScalar(0.5);
        seg.quaternion.setFromUnitVectors(INK_UP, v2.copy(onFace).sub(prev).normalize());
        seg.scale.set(width / scale, length + width / scale, width / scale);
        surface.add(seg);
        if (this.haptics) pulse(this.world, this.hand, 0.15, 10);
        safeCall(() => opts.onInk?.(surface, inkStrokes(surface)));
      }
    };
    this.frameCallbacks.push(onFrame);
    return () => {
      const i = this.frameCallbacks.indexOf(onFrame);
      if (i >= 0) this.frameCallbacks.splice(i, 1);
    };
  }

  /** Called with `true` when the trigger (or pinch) goes down and `false` when it comes up. */
  onTrigger(cb: (pressed: boolean) => void): () => void {
    this.triggerCallbacks.push(cb);
    return () => {
      const i = this.triggerCallbacks.indexOf(cb);
      if (i >= 0) this.triggerCallbacks.splice(i, 1);
    };
  }

  private listen(partial: Omit<Listener, 'lastHit' | 'prevCenter' | 'rubAccum'>): () => void {
    const listener: Listener = { ...partial, lastHit: new Map(), prevCenter: new Map(), rubAccum: 0 };
    this.listeners.push(listener);
    return () => {
      const i = this.listeners.indexOf(listener);
      if (i >= 0) this.listeners.splice(i, 1);
    };
  }

  /** Put the ECS-managed object where the hand-mounted proxy is (world pose, kept in its own parent). */
  private followProxy(): void {
    const proxy = this.proxy!;
    const object = this.object;
    proxy.updateWorldMatrix(true, false);
    const parent = object.parent;
    if (parent) {
      parent.updateWorldMatrix(true, false);
      followM.copy(parent.matrixWorld).invert().multiply(proxy.matrixWorld);
    } else followM.copy(proxy.matrixWorld);
    followM.decompose(object.position, object.quaternion, followS);
    object.updateMatrixWorld(true);
  }

  /** @internal Called by HeldSystem each frame. */
  update(delta: number): void {
    if (this.released) return;
    this.clock += delta;
    this.updateInput();
    if (this.aim === 'ray') this.alignToRay();
    else this.mount.quaternion.identity();
    if (this.proxy) this.followProxy();
    const object = this.proxy ?? this.object;
    object.updateWorldMatrix(true, false);
    this.prevMatrix.copy(this.curMatrix);
    this.prevInverse.copy(this.curInverse);
    this.prevTip.copy(this.tipPosition);
    this.curMatrix.copy(object.matrixWorld);
    this.curInverse.copy(this.curMatrix).invert();
    if (this.tipObject) this.tipObject.getWorldPosition(this.tipPosition);
    else this.tipPosition.copy(this.tipLocal).applyMatrix4(this.curMatrix);
    // The hand jumping from the origin to the controller when XR starts swept through whatever stood in between
    // (strike e2e: a hit on the bar before any swing). Restart the sweep from here instead.
    if (this.valid && this.tipPosition.distanceToSquared(this.prevTip) > TRACKING_JUMP * TRACKING_JUMP) this.valid = false;
    if (!this.valid) {
      this.prevMatrix.copy(this.curMatrix);
      this.prevInverse.copy(this.curInverse);
      this.prevTip.copy(this.tipPosition);
      this.valid = true;
      for (const l of this.listeners) l.prevCenter.clear();
      return;
    }
    // Wall-clock stamps: the ECS delta is clamped on slow frames, so clock time can lag real hand motion.
    const now = performance.now() / 1000;
    this.trail.push({ t: now, p: this.tipPosition.clone() });
    while (this.trail.length > 2 && now - this.trail[0].t > PEAK_SECONDS + THROW_WINDOW) this.trail.shift();
    if (delta > 0) {
      v1.copy(this.tipPosition).sub(this.prevTip).divideScalar(delta);
      this.tipVelocity.lerp(v1, 0.6);
      this.speed = this.tipVelocity.length();
    }
    this.worldBox.copy(this.localBox).applyMatrix4(this.curMatrix);
    if (this.listeners.some((l) => l.kind !== 'rub')) this.buildSubsteps();
    // Index loop (no per-frame copy); a callback may unsubscribe its own listener.
    for (let i = this.listeners.length - 1; i >= 0; i--) {
      const listener = this.listeners[i];
      if (!listener) continue;
      if (listener.kind === 'rub') this.updateRub(listener, delta);
      else this.updateSwept(listener, delta);
    }
    for (let i = this.frameCallbacks.length - 1; i >= 0; i--) this.frameCallbacks[i]?.();
  }

  /** Interpolate the tool pose across the frame so big rotations sweep an arc, not a chord. */
  private buildSubsteps(): void {
    this.prevMatrix.decompose(pPos, pQuat, pScale);
    this.curMatrix.decompose(cPos, cQuat, cScale);
    const angle = pQuat.angleTo(cQuat);
    const travel = this.tipPosition.distanceTo(this.prevTip);
    const steps = Math.min(MAX_SUBSTEPS, Math.max(1, Math.ceil(Math.max(angle / STEP_ANGLE, travel / STEP_TRAVEL))));
    this.steps = steps;
    this.stepMatrix[0].copy(this.prevMatrix);
    this.stepInverse[0].copy(this.prevInverse);
    for (let k = 1; k < steps; k++) {
      const t = k / steps;
      iPos.lerpVectors(pPos, cPos, t);
      iQuat.slerpQuaternions(pQuat, cQuat, t);
      iScale.lerpVectors(pScale, cScale, t);
      this.stepMatrix[k].compose(iPos, iQuat, iScale);
      this.stepInverse[k].copy(this.stepMatrix[k]).invert();
    }
    this.stepMatrix[steps].copy(this.curMatrix);
    this.stepInverse[steps].copy(this.curInverse);
  }

  private updateInput(): void {
    const input = this.world.input.xr;
    const select = input.getSelectState(this.hand);
    const pressed = !!select?.active;
    const pad = input.gamepads[this.hand];
    this.squeezeHeld = !!pad?.getButtonPressed('xr-standard-squeeze');
    if (pressed !== this.triggerHeld) {
      this.triggerHeld = pressed;
      for (const cb of this.triggerCallbacks.slice()) {
        try {
          cb(pressed);
        } catch (error) {
          console.error('[held] trigger callback failed', error);
        }
      }
    }
  }

  /**
   * Swept test in the tool's own frame: the target's motion relative to the
   * tool between the last frame and this one becomes a segment, tested
   * against the tool's box grown by the target radius. Tool rotation and
   * target motion are both covered, so nothing tunnels.
   */
  private updateSwept(listener: Listener, delta: number): void {
    const targets = typeof listener.targets === 'function' ? listener.targets() : listener.targets;
    const scale = Math.max(1e-6, v4.setFromMatrixScale(this.curMatrix).x);
    for (const target of targets) {
      if (!target.parent || target === this.object) continue;
      const s = worldSphere(target);
      const radius = listener.radius ?? s.radius;
      let prev = listener.prevCenter.get(target);
      if (!prev) {
        prev = s.center.clone();
        listener.prevCenter.set(target, prev);
      }
      const last = listener.lastHit.get(target);
      const cooling = last !== undefined && this.clock - last < listener.cooldown;
      // A jump of meters in one frame is a teleport (respawn), not motion.
      if (cooling || prev.distanceToSquared(s.center) > 4) {
        prev.copy(s.center);
        continue;
      }
      box.copy(this.localBox).expandByScalar(radius / scale);
      // Target center in tool-local space at each sub-pose; test each piece.
      let hitLocal: Vector3 | null = null;
      let hitStep = this.steps;
      const a = v1;
      const b = v2;
      for (let k = 1; k <= this.steps && !hitLocal; k++) {
        a.lerpVectors(prev, s.center, (k - 1) / this.steps).applyMatrix4(this.stepInverse[k - 1]);
        b.lerpVectors(prev, s.center, k / this.steps).applyMatrix4(this.stepInverse[k]);
        if (box.containsPoint(a)) {
          hitLocal = v3.copy(a); // resting contact; the speed check below filters it
        } else {
          const length = a.distanceTo(b);
          if (length > 1e-7) {
            ray.origin.copy(a);
            ray.direction.copy(b).sub(a).divideScalar(length);
            const p = ray.intersectBox(box, v3);
            if (p && p.distanceTo(a) <= length) hitLocal = p;
          } else if (box.containsPoint(b)) hitLocal = v3.copy(b);
        }
        hitStep = k;
      }
      prev.copy(s.center);
      if (!hitLocal) continue;
      // Contact point on the tool surface at that sub-pose, and the tool's velocity there.
      this.localBox.clampPoint(hitLocal, hitLocal);
      const point = new Vector3().copy(hitLocal).applyMatrix4(this.stepMatrix[hitStep]);
      const before = v4.copy(hitLocal).applyMatrix4(this.stepMatrix[hitStep - 1]);
      const velocity = new Vector3()
        .copy(point)
        .sub(before)
        .divideScalar(Math.max(delta / this.steps, 1e-4));
      if (velocity.length() > MAX_HIT_SPEED) velocity.setLength(MAX_HIT_SPEED);
      if (listener.kind === 'swing') {
        // Relative speed counts too: a pitched ball meeting a still bat is a bunt.
        const relative = (a.distanceTo(b) * scale) / Math.max(delta / this.steps, 1e-4);
        if (Math.max(velocity.length(), relative) < listener.minSpeed) continue;
        listener.lastHit.set(target, this.clock);
        if (this.haptics) pulse(this.world, this.hand, Math.min(1, 0.4 + velocity.length() * 0.08), 45);
        safeCall(() => (listener.cb as SwingCallback)(target, point, velocity));
        // Only a moving tool drives the body (a ball meeting a still paddle keeps what your callback gives it).
        if (listener.impart && velocity.length() >= listener.minSpeed) impartHit(this.world, target, velocity, listener.impart);
      } else {
        listener.lastHit.set(target, this.clock);
        const normal = blockNormal(this.localBox, a, this.curMatrix);
        if (this.haptics) pulse(this.world, this.hand, 0.9, 70);
        safeCall(() => (listener.cb as BlockCallback)(target, point, normal));
      }
    }
  }

  private updateRub(listener: Listener, _delta: number): void {
    const targets = typeof listener.targets === 'function' ? listener.targets() : listener.targets;
    const step = this.tipPosition.distanceTo(this.prevTip);
    if (step > 0.5) return; // tracking jump, not rubbing
    for (const target of targets) {
      if (!target.parent || !target.visible) continue;
      box.setFromObject(target);
      if (box.isEmpty()) continue;
      box.expandByScalar(listener.margin);
      if (!box.intersectsBox(this.worldBox)) continue;
      if (step < listener.minStep) continue;
      const point = box.clampPoint(this.tipPosition, rubPoint); // reused: copy it if you keep it
      listener.rubAccum += step;
      if (this.haptics && listener.rubAccum > 0.02) {
        listener.rubAccum = 0;
        pulse(this.world, this.hand, 0.3, 15);
      }
      safeCall(() => (listener.cb as RubCallback)(target, step, point));
    }
  }
}

/**
 * A held tool has no collider, so the physics worker never sees it hit anything: a swing through a resting dynamic
 * ball (golf, table tennis, air hockey, croquet) left it where it was. Hand the swept hit to physics as a velocity.
 */
function impartHit(world: World, target: Object3D, velocity: Vector3, factor: number): void {
  let o: Object3D | null = target;
  while (o && (o as { entityIdx?: number }).entityIdx === undefined) o = o.parent;
  const idx = (o as { entityIdx?: number } | null)?.entityIdx;
  const entity = idx === undefined ? undefined : world.entityManager.getEntityByIndex(idx);
  if (!entity?.hasComponent(PhysicsBody) || entity.hasComponent(PhysicsManipulation)) return;
  if ((entity.getValue(PhysicsBody, 'state') ?? PhysicsState.Dynamic) !== PhysicsState.Dynamic) return;
  const v = v4.copy(velocity).multiplyScalar(factor);
  if (v.length() > MAX_HIT_SPEED) v.setLength(MAX_HIT_SPEED);
  entity.addComponent(PhysicsManipulation, { linearVelocity: [v.x, v.y, v.z] });
}

/** Nearest point on the surface's box face to a local tip position (the tip pushed into a note writes on its face). */
function inkPoint(bounds: Box3, p: Vector3, out: Vector3): Vector3 {
  if (!bounds.containsPoint(p)) return bounds.clampPoint(p, out);
  out.copy(p);
  const d = [p.x - bounds.min.x, bounds.max.x - p.x, p.y - bounds.min.y, bounds.max.y - p.y, p.z - bounds.min.z, bounds.max.z - p.z];
  const i = d.indexOf(Math.min(...d));
  if (i === 0) out.x = bounds.min.x;
  else if (i === 1) out.x = bounds.max.x;
  else if (i === 2) out.y = bounds.min.y;
  else if (i === 3) out.y = bounds.max.y;
  else if (i === 4) out.z = bounds.min.z;
  else out.z = bounds.max.z;
  return out;
}

function safeCall(fn: () => void): void {
  try {
    fn();
  } catch (error) {
    console.error('[held] callback failed', error);
  }
}

/** Shield normal: the tool's thinnest local axis, signed toward where the projectile came from. */
function blockNormal(localBox: Box3, fromLocal: Vector3, matrix: Matrix4): Vector3 {
  const size = localBox.getSize(new Vector3());
  const center = localBox.getCenter(new Vector3());
  const n = new Vector3();
  if (size.x <= size.y && size.x <= size.z) n.set(Math.sign(fromLocal.x - center.x) || 1, 0, 0);
  else if (size.y <= size.z) n.set(0, Math.sign(fromLocal.y - center.y) || 1, 0);
  else n.set(0, 0, Math.sign(fromLocal.z - center.z) || 1);
  return n.transformDirection(matrix);
}

function classify(localBox: Box3): Exclude<ToolShape, 'auto'> {
  const size = localBox.getSize(new Vector3());
  const dims = [size.x, size.y, size.z].sort((a, b) => a - b);
  if (dims[2] > dims[1] * 2.2) return size.z === dims[2] ? 'nozzle' : 'stick';
  if (dims[0] < dims[1] * 0.25) return 'shield';
  return 'compact';
}

/** Local axis (0=x, 1=y, 2=z) along the tool's length. */
function longAxis(localBox: Box3, shape: Exclude<ToolShape, 'auto'>): number {
  const size = localBox.getSize(new Vector3());
  if (shape === 'nozzle') return 2;
  if (shape === 'shield') return size.x <= size.y && size.x <= size.z ? 0 : size.y <= size.z ? 1 : 2; // thin axis
  if (size.y >= size.x && size.y >= size.z) return 1;
  return size.x >= size.z ? 0 : 2;
}

/** Unit vector from handle to tip in the object's local space. */
function toolDirection(shape: Exclude<ToolShape, 'auto'>, axis: number, out: Vector3): Vector3 {
  out.set(0, 0, 0);
  if (shape === 'nozzle' || (shape === 'stick' && axis === 2)) out.z = -1;
  else out.setComponent(axis, 1);
  return out;
}

function defaultTip(localBox: Box3, shape: Exclude<ToolShape, 'auto'>, axis: number, out: Vector3, forward: Vector3 | null = null): void {
  localBox.getCenter(out);
  if (shape === 'stick' || shape === 'nozzle') {
    const dir = forward ? forward.clone() : toolDirection(shape, axis, new Vector3());
    const i = Math.abs(dir.x) > 0 ? 0 : Math.abs(dir.y) > 0 ? 1 : 2;
    const sign = dir.getComponent(i);
    out.setComponent(i, sign > 0 ? localBox.max.getComponent(i) : localBox.min.getComponent(i));
  }
}

/**
 * Sensible default offsets:
 * - stick (bat, hammer, sword, bouquet, along local +Y or X/Z): handle end in the fist, length pointing out of the grip's -Z.
 * - nozzle (long along local Z, pointing -Z): rear in the palm, pointing forward.
 * - shield (one thin axis): face forward, just in front of the fist.
 * - compact (sponge, ball, brush head): centered in the palm.
 */
function defaultPlacement(localBox: Box3, shape: Exclude<ToolShape, 'auto'>, axis: number, object: Object3D, forward: Vector3 | null = null): void {
  const center = localBox.getCenter(new Vector3());
  const size = localBox.getSize(new Vector3());
  const handle = new Vector3();
  const q = new Quaternion();
  if (shape === 'stick' || shape === 'nozzle') {
    const dir = forward ? forward.clone() : toolDirection(shape, axis, new Vector3());
    q.setFromUnitVectors(dir, GRIP_FORWARD);
    const i = Math.abs(dir.x) > 0 ? 0 : Math.abs(dir.y) > 0 ? 1 : 2;
    const sign = dir.getComponent(i);
    const length = size.getComponent(i);
    const inset = shape === 'nozzle' ? Math.min(0.05, length * 0.3) : Math.min(0.07, length * 0.15);
    handle.copy(center);
    handle.setComponent(i, (sign > 0 ? localBox.min.getComponent(i) : localBox.max.getComponent(i)) + sign * inset);
  } else if (shape === 'shield') {
    const normal = new Vector3().setComponent(axis, 1);
    q.setFromUnitVectors(normal, new Vector3(0, 0, -1));
    handle.copy(center).setComponent(axis, localBox.min.getComponent(axis) - 0.06);
  } else {
    handle.copy(center);
  }
  object.quaternion.copy(q);
  object.position.copy(handle).applyQuaternion(q).negate();
}

// ---------------------------------------------------------------------------
// Pickable tools
// ---------------------------------------------------------------------------

export interface PickableOptions extends Omit<HoldOptions, 'hand'> {
  /** Called when a hand picks the tool up. */
  onPick?: (tool: HeldTool, hand: HandSide) => void;
  /** Called after the tool is dropped. */
  onDrop?: (tool: HeldTool) => void;
  /** Reach around the object for a near grab (meters). Default 0.1. */
  reach?: number;
  /** Also pick with a ray (squeeze or trigger while pointing at it). Default true. */
  ray?: boolean;
  /** `hold`: drop when squeeze/pinch is released. `toggle`: squeeze again to drop. Default `hold`. */
  mode?: 'hold' | 'toggle';
  /** On drop, go back to the resting spot (default true) or stay where released. */
  returnHome?: boolean;
  /** Only these hands can pick it. Default both. */
  hands?: HandSide[];
  /**
   * Target name for `iwsdk xr list-targets` / `run_sequence` (e.g. `'keycard'`). Replaces the object's name (kit
   * assets and props come named by kind, `asset:artifact:potShard`, so four shards all listed under one name).
   * ECS-managed pickables are always listed (as `pickable-N` when unnamed), so emulator tests and playtests can find them.
   */
  name?: string;
}

export interface Pickable {
  readonly object: Object3D;
  /** The HeldTool while held, else null. */
  readonly tool: HeldTool | null;
  /** Pick it up programmatically. */
  pick(hand: HandSide): HeldTool;
  drop(): void;
  dispose(): void;
}

class PickableImpl implements Pickable {
  tool: HeldTool | null = null;
  disposed = false;
  private readonly raycaster = new Raycaster();
  private readonly gripPos = new Vector3();
  private pickButton: 'xr-standard-squeeze' | 'xr-standard-trigger' = 'xr-standard-squeeze';

  constructor(
    readonly world: World,
    readonly object: Object3D,
    readonly opts: PickableOptions,
  ) {
    this.raycaster.far = 4;
    if (opts.name) object.name = opts.name;
    else if (!object.name) object.name = `pickable-${++pickableCount}`;
    listAsTarget(world, object);
    queueSizeCheck(object, 'pickable');
  }

  pick(hand: HandSide): HeldTool {
    if (this.tool) this.drop();
    this.tool = new HeldTool(this.world, this.object, { ...this.opts, hand });
    // While in the hand it is not a poke/touch target: a listed tool at the fingertip made the touch pointer win
    // over the ray, so the holding hand could not press panel buttons (round-4 beekeeping 'Sell jars').
    unlistTarget(this.world, this.object);
    if (this.opts.haptics !== false) pulse(this.world, hand, 0.5, 30);
    this.opts.onPick?.(this.tool, hand);
    return this.tool;
  }

  drop(): void {
    const tool = this.tool;
    if (!tool) return;
    this.tool = null;
    this.pickButton = 'xr-standard-squeeze';
    tool.release(this.opts.returnHome ?? true);
    listAsTarget(this.world, this.object);
    this.opts.onDrop?.(tool);
  }

  dispose(): void {
    this.drop();
    this.disposed = true;
    pickables.delete(this);
  }

  update(): void {
    const input = this.world.input.xr;
    const tool = this.tool;
    if (tool) {
      if (tool.released) {
        this.tool = null;
        listAsTarget(this.world, this.object);
        return;
      }
      const pad = input.gamepads[tool.hand];
      // Tracked hands can expose a Gamepad too (Quest, IWER); a hand grabs with a pinch (select), never squeeze.
      const handTracked = !pad || !!input.getPrimaryInputSource(tool.hand)?.hand;
      // Held by the button that picked it: squeeze, or the trigger for a ray pick.
      const button = this.pickButton;
      if ((this.opts.mode ?? 'hold') === 'hold') {
        const holding = handTracked ? input.getSelectState(tool.hand).active : pad!.getButtonPressed(button);
        if (!holding) this.drop();
      } else {
        const toggled = handTracked ? input.getSelectState(tool.hand).start : pad!.getButtonDown(button);
        if (toggled) {
          const hand = tool.hand;
          this.drop();
          toggleDrops.set(hand, this);
        }
      }
      return;
    }
  }

  /**
   * How well this pickable matches a squeeze/trigger press on `hand` this frame: lower is better, null = no match.
   * Near grabs (grip inside the reach sphere) beat ray picks; among near grabs the closest centre wins, among ray
   * picks the closest hit. The system picks only the single best candidate per press, so two tools lying side by
   * side never steal each other's grab (round-4 beekeeping: a squeeze at the frame took the smoker).
   */
  candidate(hand: HandSide, squeeze: boolean, trigger: boolean): number | null {
    if (this.tool || !this.object.parent || !this.world.renderer.xr.isPresenting) return null;
    if (this.opts.hands && !this.opts.hands.includes(hand)) return null;
    const s = worldSphere(this.object);
    if (squeeze) {
      this.world.player.gripSpaces[hand].getWorldPosition(this.gripPos);
      const d = this.gripPos.distanceTo(s.center);
      if (d <= s.radius + (this.opts.reach ?? 0.1)) return d / Math.max(s.radius, 0.05);
    }
    if ((squeeze || trigger) && this.opts.ray !== false) {
      const space = this.world.player.raySpaces[hand];
      space.getWorldPosition(this.raycaster.ray.origin);
      space.getWorldQuaternion(q1);
      this.raycaster.ray.direction.set(0, 0, -1).applyQuaternion(q1);
      const hits = this.raycaster.intersectObject(this.object, true);
      if (hits.length) return 1000 + hits[0].distance;
    }
    return null;
  }

  /** Pick for a press on `hand` (the system chose this pickable as the best candidate). */
  pickFor(hand: HandSide, squeeze: boolean): void {
    this.pick(hand);
    if (!squeeze) this.pickButton = 'xr-standard-trigger';
  }
}

const q1 = new Quaternion();
const followM = new Matrix4();
const followS = new Vector3();
const rubPoint = new Vector3();
const pPos = new Vector3();
const cPos = new Vector3();
const iPos = new Vector3();
const pScale = new Vector3();
const cScale = new Vector3();
const iScale = new Vector3();
const pQuat = new Quaternion();
const cQuat = new Quaternion();
const iQuat = new Quaternion();
const q2 = new Quaternion();
const q3 = new Quaternion();

function heldIn(hand: HandSide): boolean {
  for (const tool of tools) if (tool.hand === hand && !tool.released) return true;
  return false;
}

/**
 * Attach `object` to a controller grip (or tracked hand) as a held tool.
 * Default offsets put a long tool's handle in the fist pointing forward, a
 * shield in front of the fist and a compact tool in the palm.
 */
export function holdTool(world: World, object: Object3D, opts: HoldOptions = {}): HeldTool {
  return new HeldTool(world, object, opts);
}

/** Alias of `holdTool` for "put this in the player's hand". */
export const holdInHand = holdTool;

/** Make a tool that lies in the world grabbable (near squeeze, ray + squeeze or trigger, or hand pinch). */
let pickableCount = 0;

/**
 * Give an ECS-managed object an interaction component so the XR target resolver lists it by name. PokeInteractable,
 * not RayInteractable: a ray-interactable pickable kept the controller ray pressed after a squeeze grab, so the next
 * panel button press was swallowed (tests/e2e/input.e2e.mjs, v40).
 */
function unlistTarget(world: World, object: Object3D): void {
  const idx = (object as { entityIdx?: number }).entityIdx;
  if (idx === undefined) return;
  const entity = world.entityManager.getEntityByIndex(idx);
  if (entity?.hasComponent(PokeInteractable)) entity.removeComponent(PokeInteractable);
}

let targetCount = 0;
/**
 * Make a lever / wheel / rod pivot a pointable target listed by `xr list-targets`. v76: rounds 22 canal lock and
 * trolley built their levers on a plain Group inside the vehicle entity; it had no entity, so it was never listed and
 * the judges fell back to panel buttons (trolley: the car never moved). A direct child of an entity becomes its own
 * child entity (local transform kept); the object gets a default name when it has none.
 */
function listAsTarget(world: World, object: Object3D, name?: string, kind?: string): void {
  if (kind && !object.name) object.name = name ?? `${kind}-${++targetCount}`;
  let idx = (object as { entityIdx?: number }).entityIdx;
  if (idx === undefined) {
    if (!kind) return; // pickables move between hands; only fixed controls are promoted
    const parentIdx = (object.parent as { entityIdx?: number } | null)?.entityIdx;
    const parent = parentIdx === undefined ? undefined : world.entityManager.getEntityByIndex(parentIdx);
    if (!parent) return;
    const keep = { p: object.position.clone(), q: object.quaternion.clone(), s: object.scale.clone() };
    const e = world.createTransformEntity(object, { parent });
    object.position.copy(keep.p);
    object.quaternion.copy(keep.q);
    object.scale.copy(keep.s);
    idx = (e.object3D as { entityIdx?: number } | undefined)?.entityIdx ?? (object as { entityIdx?: number }).entityIdx;
    if (idx === undefined) return;
  }
  const entity = world.entityManager.getEntityByIndex(idx);
  if (entity && !entity.hasComponent(PokeInteractable)) entity.addComponent(PokeInteractable);
}

export function pickable(world: World, object: Object3D, opts: PickableOptions = {}): Pickable {
  const p = new PickableImpl(world, object, opts);
  pickables.add(p);
  ensureSystem(world);
  return p;
}


// ---------------------------------------------------------------------------
// Taking items from a bin (bucket, pot, crate, shelf, tray)
// ---------------------------------------------------------------------------

export interface PickFromOptions extends Omit<PickableOptions, 'onPick' | 'onDrop' | 'returnHome' | 'mode'> {
  /** Target name for `xr list-targets` (e.g. 'bucket-rose'). */
  name: string;
  /** Builds one fresh item each time the player takes one (e.g. `() => makeProp('flower', { variant: 'rose' })`). */
  make: () => Object3D;
  /** Where items go (bouquet, basket, tray, pot). Releasing a held item over it places it (`onPlace`). */
  into?: Object3D;
  /** Horizontal reach around `into` that counts as placed (metres, default 0.3, or its footprint when wider). Let go inside `into` or up to 0.7 m above its top. */
  intoRadius?: number;
  /** An item left the bin and is now in `hand`. */
  onTake?: (item: Object3D, hand: HandSide) => void;
  /** An item arrived in `into`. The item is removed from the scene afterwards unless you re-parent it here. */
  onPlace?: (item: Object3D) => void;
  /** A held item was let go away from `into` (it is removed). */
  onMiss?: (item: Object3D) => void;
}

export interface BinSource {
  readonly object: Object3D;
  /** The item in the hand, if any. */
  readonly held: Object3D | null;
  /** Take one programmatically into `hand`. */
  take(hand: HandSide): Object3D;
  dispose(): void;
}

const binTo = new Vector3();
const binItem = new Vector3();

/**
 * v89: round 49 flower shop b: the buckets were `RayInteractable` props with `addEventListener('pointerdown')`. Hand
 * pinches and controller squeezes at a bucket never reach a ray-only entity (the near grab pointer only targets
 * grabbables, the poke pointer only PokeInteractable), so only a far trigger ray worked, and the follow panel parked
 * in front of the buckets swallowed that. A bin is a pickable whose pick hands out a fresh item instead of itself.
 */
class BinImpl extends PickableImpl implements BinSource {
  constructor(world: World, obj: Object3D, readonly bin: PickFromOptions) {
    super(world, obj, { ...bin, returnHome: false, mode: 'hold' });
    obj.name = bin.name; // makeProp names its root 'prop:<kind>'; the bin's name is what xr list-targets must show
    listAsTarget(world, obj, bin.name, 'bin');
    // No poke-to-take: reaching into one bucket brushes the next, and a fingertip tap there took the wrong flower.
  }

  get held(): Object3D | null {
    return this.tool?.object ?? null;
  }

  take(hand: HandSide): Object3D {
    return this.pick(hand).object;
  }

  override pick(hand: HandSide): HeldTool {
    if (this.tool) this.drop();
    const item = this.bin.make();
    this.tool = new HeldTool(this.world, item, { ...this.bin, hand });
    if (this.bin.haptics !== false) pulse(this.world, hand, 0.5, 30);
    this.bin.onTake?.(item, hand);
    return this.tool;
  }

  override drop(): void {
    const tool = this.tool;
    if (!tool) return;
    this.tool = null;
    tool.release(false);
    const into = this.bin.into;
    if (into && droppedInto(into, tool.object, this.bin.intoRadius ?? 0.3)) return this.place(tool.object);
    tool.object.removeFromParent();
    this.bin.onMiss?.(tool.object);
  }

  private place(item: Object3D): void {
    item.removeFromParent();
    this.bin.onPlace?.(item);
  }
}

const intoBox = new Box3();
const intoCenter = new Vector3();

/**
 * Whether an item let go at its current position lands in `into`: inside its bounds, or above its top (up to 0.7 m,
 * where a hand lets go over a pot or basket) within its footprint or `radius`, whichever is wider. Measured from the
 * bounds, not the origin: a cauldron's origin sits on the floor, and letting go over its rim was 0.7-0.9 m above it,
 * so drops failed (Muse entry benchmark potion shop: 1 of 8 drops counted).
 */
export function droppedInto(into: Object3D, item: Object3D, radius = 0.3): boolean {
  item.getWorldPosition(binItem);
  intoBox.setFromObject(into);
  if (intoBox.isEmpty()) {
    into.getWorldPosition(binTo);
    intoBox.setFromCenterAndSize(binTo, new Vector3(0.01, 0.01, 0.01));
  }
  intoBox.getCenter(intoCenter);
  const halfX = (intoBox.max.x - intoBox.min.x) / 2;
  const halfZ = (intoBox.max.z - intoBox.min.z) / 2;
  const reach = Math.max(radius, Math.max(halfX, halfZ) + 0.05);
  const horizontal = Math.hypot(binItem.x - intoCenter.x, binItem.z - intoCenter.z);
  return horizontal <= reach && binItem.y >= intoBox.min.y - 0.05 && binItem.y <= intoBox.max.y + 0.7;
}

/**
 * Take items out of a bin by hand: a pinch or squeeze inside the bin, or the trigger while pointing at it, puts a fresh
 * `make()` item in the hand; let go over `into` to place it (`onPlace`), elsewhere and it is gone (`onMiss`).
 * For buckets of flowers, crates of fruit, jars of sweets, trays of parts. Never a pointerdown listener on a prop.
 */
export function pickFrom(world: World, bin: Object3D, opts: PickFromOptions): BinSource {
  const b = new BinImpl(world, bin, opts);
  pickables.add(b);
  ensureSystem(world);
  return b;
}

/** Drop a held tool: back to its resting place (default) or where it is. */
export function dropTool(tool: HeldTool, returnHome = true): void {
  for (const p of pickables) {
    if (p.tool === tool) {
      if (returnHome === (p.opts.returnHome ?? true)) p.drop();
      else {
        p.tool = null;
        (p as unknown as { pickButton: string }).pickButton = 'xr-standard-squeeze';
        tool.release(returnHome);
        listAsTarget(p.world, p.object);
        p.opts.onDrop?.(tool);
      }
      return;
    }
  }
  tool.release(returnHome);
}

/** All tools currently held. */
export function heldTools(): readonly HeldTool[] {
  return [...tools];
}

/** Updates held tools and pickables. Registered automatically by `holdTool`/`pickable`. */
// ---------------------------------------------------------------------------
// Levers: grab a knob and tilt it (crane, lift, throttle, slot machine).
// ---------------------------------------------------------------------------

export interface LeverOptions {
  /** Knob: an Object3D at the lever's grab point (default: a point `length` along the pivot's local +Y). */
  knob?: Object3D;
  /** Distance from the pivot to the knob when no `knob` is given (default 0.25 m). */
  length?: number;
  /** Local axis of the pivot the lever turns around (default 'x': tilts forward and back). */
  axis?: 'x' | 'z';
  /** Maximum tilt each way in degrees (default 35). */
  range?: number;
  /** Return to centre when let go (default true): a throttle or crane stick. false: stays where it was left. */
  springBack?: boolean;
  /** Near grab reach around the knob (default 0.12 m); a ray press on the knob also grabs. */
  reach?: number;
  /** Called with the new value (-1..1) whenever it changes. */
  onChange?: (value: number, lever: Lever) => void;
  /**
   * A pull (escape-room, slot-machine and switch levers): called once when the lever is thrown past `pullAt` either
   * way, with the direction (the sign of `value`: -1 toward the player, +1 away). It re-arms once the lever is back
   * below 0.3 (on release with `springBack`). With `springBack: false` a pulled lever snaps to its end stop and stays
   * thrown. Muse round 2 haunted library: `onChange: v => v > 0.65 && pull()` fired only when the lever was pushed
   * toward the wall, so a natural pull toward the player did nothing.
   */
  onPull?: (direction: 1 | -1, lever: Lever) => void;
  /** |value| that counts as pulled (default 0.7). */
  pullAt?: number;
  /** Name for `xr list-targets` (aim tests at it). */
  name?: string;
}

export interface Lever {
  /** -1..1: full back .. full forward (around `axis`). */
  readonly value: number;
  /** Hand holding it, or null. */
  readonly hand: HandSide | null;
  /** With onPull: true from a pull until the lever is back below the re-arm point (or `set` near 0). */
  readonly pulled: boolean;
  set(value: number): void;
}

const levers = new Set<LeverImpl>();
const lv = new Vector3();
const lw = new Vector3();
const lq = new Quaternion();
/** |value| below which a pulled lever is armed again. */
const LEVER_REARM = 0.3;

class LeverImpl implements Lever {
  value = 0;
  hand: HandSide | null = null;
  /** Direction of the pull that fired; 0 while armed. */
  private latched: 0 | 1 | -1 = 0;
  private readonly knob: Object3D;
  private readonly rest: Quaternion;
  private readonly range: number;
  constructor(readonly world: World, readonly pivot: Object3D, readonly opts: LeverOptions) {
    this.range = ((opts.range ?? 35) * Math.PI) / 180;
    this.rest = pivot.quaternion.clone();
    if (opts.knob) {
      this.knob = opts.knob;
    } else {
      this.knob = new Object3D();
      this.knob.position.set(0, opts.length ?? 0.25, 0);
      pivot.add(this.knob);
    }
    if (opts.name) this.knob.name = opts.name;
    listAsTarget(world, pivot, opts.name, 'lever');
  }
  get pulled(): boolean {
    return this.latched !== 0;
  }
  /** Programmatic moves (Start over, a fallback button) follow the same pull rules as the hand. */
  set(value: number): void {
    let v = Math.max(-1, Math.min(1, value));
    if (this.opts.onPull) {
      const pullAt = this.opts.pullAt ?? 0.7;
      if (this.latched && (Math.abs(v) < LEVER_REARM || Math.sign(v) === -this.latched)) this.latched = 0;
      // A pulled lever without spring-back rests at its end stop, so it visibly stays thrown (round 2 judges: "the
      // lever handles barely move").
      if (this.latched && this.opts.springBack === false) v = this.latched;
      else if (!this.latched && Math.abs(v) >= pullAt) {
        const dir: 1 | -1 = v > 0 ? 1 : -1;
        this.latched = dir;
        this.apply(this.opts.springBack === false ? dir : v);
        if (this.hand) pulse(this.world, this.hand, 0.6, 40);
        safeCall(() => this.opts.onPull?.(dir, this));
        return;
      }
    }
    this.apply(v);
  }
  private apply(v: number): void {
    const axis = this.opts.axis === 'z' ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0);
    this.pivot.quaternion.copy(this.rest).multiply(lq.setFromAxisAngle(axis, v * this.range));
    if (Math.abs(v - this.value) > 1e-4) {
      this.value = v;
      this.opts.onChange?.(v, this);
    }
  }
  /** Distance score for a grab press by `hand`, or null when out of reach. */
  candidate(hand: HandSide, grip: Vector3, ray: Ray | null): number | null {
    this.knob.getWorldPosition(lw);
    const d = grip.distanceTo(lw);
    if (d <= (this.opts.reach ?? 0.12)) return d;
    if (ray && ray.distanceSqToPoint(lw) < 0.08 * 0.08) return 1 + ray.origin.distanceTo(lw);
    return null;
  }
  /** While held: the hand position in the pivot's rest frame sets the tilt. */
  follow(grip: Vector3): void {
    const parent = this.pivot.parent;
    if (!parent) return;
    lv.copy(grip);
    parent.worldToLocal(lv);
    lv.sub(this.pivot.position).applyQuaternion(lq.copy(this.rest).invert());
    // Tilt around local X: forward (-Z) is positive; around local Z: right (+X) is positive.
    const angle = this.opts.axis === 'z' ? Math.atan2(-lv.x, lv.y) : Math.atan2(-lv.z, lv.y);
    this.set(angle / this.range);
  }
  release(): void {
    this.hand = null;
    if (this.opts.springBack ?? true) this.set(0);
  }
}

/**
 * A lever the player grabs by its knob (near squeeze, ray press or pinch) and tilts; `value` runs -1..1 and
 * `onChange` reports it. Drive machines from it every frame (crane swing speed = lever.value * maxSpeed) rather than
 * from panel buttons standing in for the levers (round 6 tower crane: grabbed levers did nothing). Levers that are
 * pulled (escape rooms, slot machines, switches) use `onPull`, which fires for a pull either way.
 */
export function lever(world: World, pivot: Object3D, opts: LeverOptions = {}): Lever {
  const l = new LeverImpl(world, pivot, opts);
  levers.add(l);
  ensureSystem(world);
  return l;
}

function updateLevers(world: World): void {
  if (!world.renderer.xr.isPresenting || levers.size === 0) return;
  const input = world.input.xr;
  for (const hand of ['right', 'left'] as HandSide[]) {
    const grip = world.player.gripSpaces[hand].getWorldPosition(new Vector3());
    const pad = input.gamepads[hand];
    const isHand = !pad || !!input.getPrimaryInputSource(hand)?.hand;
    const held = [...levers].find((l) => l.world === world && l.hand === hand);
    if (held) {
      const holding = isHand ? input.getSelectState(hand).active : pad!.getButtonPressed('xr-standard-squeeze') || pad!.getButtonPressed('xr-standard-trigger');
      if (holding) held.follow(grip);
      else held.release();
      continue;
    }
    const pressed = isHand ? input.getSelectState(hand).start : pad!.getButtonDown('xr-standard-squeeze') || pad!.getButtonDown('xr-standard-trigger');
    if (!pressed || heldIn(hand)) continue;
    const raySpace = world.player.raySpaces[hand];
    const ray = new Ray(raySpace.getWorldPosition(new Vector3()), raySpace.getWorldDirection(new Vector3()).negate());
    let best: LeverImpl | null = null;
    let bestScore = Infinity;
    for (const l of levers) {
      if (l.world !== world || l.hand) continue;
      const score = l.candidate(hand, grip, ray);
      if (score !== null && score < bestScore) {
        best = l;
        bestScore = score;
      }
    }
    if (best) {
      best.hand = hand;
      usePinch(hand);
      pulse(world, hand, 0.3, 30);
    }
  }
}

// ---------------------------------------------------------------------------
// Pressables: 3D buttons, switches and pads (dash switches, door and elevator buttons, arcade pads, a bell).
// ---------------------------------------------------------------------------

export interface PressableOptions {
  /** Target name for `xr list-targets` (e.g. 'switch-1'): emulator tests and playtests aim at it. */
  name?: string;
  /** Called once per physical press with the hand that pressed ('mouse' on the desktop, 'none' for gaze or `press()`). */
  onPress?: (hand: Hand, pressable: Pressable) => void;
  /** A pinch, trigger or squeeze with the hand this close to the object presses it (metres, default 0.1). */
  reach?: number;
  /** A pinch, trigger or squeeze while the hand's ray hits the object this close presses it (metres, default 3; 0 = off). */
  rayReach?: number;
  /** A switch: `on` flips on every press (read `pressable.on` in onPress). */
  toggle?: boolean;
  /** Initial state of a toggle (default false). */
  on?: boolean;
  /** Seconds after a press in which more presses are ignored (default 0.4, at least 0.15): one physical press arrives by several paths. */
  cooldown?: number;
  /** Depth of the push-in animation in metres (default 0.008; 0 = none). */
  travel?: number;
  /** Click sound and haptic tick on each press (default true). */
  feedback?: boolean;
  /** Only these hands press it (default both). */
  hands?: HandSide[];
}

export interface Pressable {
  readonly object: Object3D;
  /** Toggle state. Assign to set it without firing onPress (Start over). */
  on: boolean;
  /** Presses so far. */
  readonly presses: number;
  /** false ignores presses (a locked button). */
  enabled: boolean;
  /** Press it from code (a keyboard fallback, a panel button, tests): same feedback and onPress. False while cooling down. */
  press(hand?: Hand): boolean;
  dispose(): void;
}

const pressables = new Set<PressableImpl>();
const pressableOf = new WeakMap<Object3D, PressableImpl>();
/** IWSDK pointer presses (poke, or the ray when it won) wait for this frame's grabs: a press that grabbed is no press. */
const pointerPresses: Array<{ p: PressableImpl; hand: Hand; from: Vector3 | null }> = [];
/** Hands that held a tool, lever or rod at the end of the last XR frame (a press that drops a toggle tool presses nothing). */
const handWasBusy: Record<HandSide, boolean> = { left: false, right: false };
const PUSH_IN = 0.06;
const PUSH_OUT = 0.12;
const pressRay = new Raycaster();
const pressBox = new Box3();
const pv1 = new Vector3();
const pv2 = new Vector3();
const pq = new Quaternion();
let pressableCount = 0;

function entityOf(world: World, object: Object3D | null): Entity | undefined {
  const idx = (object as { entityIdx?: number } | null)?.entityIdx;
  return idx === undefined ? undefined : (world.entityManager.getEntityByIndex(idx) ?? undefined);
}

function treeVisible(object: Object3D): boolean {
  for (let o: Object3D | null = object; o; o = o.parent) if (!o.visible) return false;
  return true;
}

/**
 * Give `object` an entity with RayInteractable + PokeInteractable (pointer events and `xr list-targets` need one) and
 * keep it where it is: under its entity parent (a direct child keeps its local transform, as listAsTarget does), else
 * under the nearest entity above it with its world pose.
 */
function pressEntity(world: World, object: Object3D): void {
  let entity = entityOf(world, object);
  if (!entity) {
    let above: Object3D | null = object.parent;
    while (above && !entityOf(world, above)) above = above.parent;
    const parent = above ? entityOf(world, above) : undefined;
    object.updateWorldMatrix(true, false);
    const pose = object.matrixWorld.clone();
    const local = { p: object.position.clone(), q: object.quaternion.clone(), s: object.scale.clone() };
    const direct = !!above && above === object.parent;
    entity = parent ? world.createTransformEntity(object, { parent }) : world.createTransformEntity(object);
    if (direct || !object.parent) {
      object.position.copy(local.p);
      object.quaternion.copy(local.q);
      object.scale.copy(local.s);
    } else {
      object.parent.updateWorldMatrix(true, false);
      m1.copy(object.parent.matrixWorld).invert().multiply(pose).decompose(object.position, object.quaternion, object.scale);
    }
  }
  if (!entity.hasComponent(RayInteractable)) entity.addComponent(RayInteractable);
  if (!entity.hasComponent(PokeInteractable)) entity.addComponent(PokeInteractable);
}

/** The hand whose IWSDK pointer (ray, touch or grab) sent a pointer event; 'mouse' / 'none' for screen and gaze. */
function pointerHand(world: World, pointerId: number): Hand {
  const pointers = world.input?.xr?.multiPointers;
  for (const hand of ['left', 'right'] as HandSide[]) {
    const mp = pointers?.[hand];
    if (mp && (['ray', 'touch', 'grab'] as const).some((kind) => mp.getPointer?.(kind)?.id === pointerId)) return hand;
  }
  return world.renderer.xr.isPresenting ? 'none' : 'mouse';
}

class PressableImpl implements Pressable {
  on: boolean;
  presses = 0;
  enabled = true;
  disposed = false;
  private last = -Infinity;
  private pushT = -1;
  private pushed = 0;
  private readonly pushLocal = new Vector3();
  private readonly onDown: (event: { pointerId: number; pointerPosition?: Vector3 }) => void;

  constructor(
    readonly world: World,
    readonly object: Object3D,
    readonly opts: PressableOptions,
  ) {
    this.on = !!opts.on;
    if (opts.name) object.name = opts.name;
    else if (!object.name) object.name = `pressable-${++pressableCount}`;
    pressEntity(world, object);
    pressableOf.set(object, this);
    queueSizeCheck(object, 'pressable');
    this.onDown = (event) => {
      pointerPresses.push({ p: this, hand: pointerHand(this.world, event.pointerId), from: event.pointerPosition?.clone() ?? null });
    };
    object.addEventListener('pointerdown', this.onDown);
  }

  usable(hand: Hand): boolean {
    if (this.disposed || !this.enabled || !this.object.parent || !treeVisible(this.object)) return false;
    return !this.opts.hands || (hand !== 'left' && hand !== 'right') || this.opts.hands.includes(hand);
  }

  /** One press: cooldown, toggle, feedback, first action, onPress. `from` is where the press came from (push-in). */
  fire(hand: Hand, from: Vector3 | null, check = true): boolean {
    if (check ? !this.usable(hand) : this.disposed || !this.enabled) return false;
    const now = performance.now() / 1000;
    if (now - this.last < Math.max(0.15, this.opts.cooldown ?? 0.4)) return false;
    this.last = now;
    this.presses += 1;
    if (this.opts.toggle) this.on = !this.on;
    if (this.opts.feedback !== false) {
      this.startPush(from);
      if (hand === 'left' || hand === 'right') pulse(this.world, hand, 0.5, 25);
      try {
        playCue('click');
      } catch {
        // audio is optional
      }
    }
    // A real action: a round waiting for the first action starts (and resets) before onPress, so this press counts.
    if (hand !== 'mouse') noteAction(this.world);
    // The pinch pressed something: the kit's pinch teleport must not also take it as a teleport (kit/hands.ts).
    if (hand === 'left' || hand === 'right') usePinch(hand);
    safeCall(() => this.opts.onPress?.(hand, this));
    return true;
  }

  press(hand: Hand = 'none'): boolean {
    return this.fire(hand, null, false);
  }

  /** Push in along the press direction and back out (as a delta, so app motion such as bob or tween keeps working). */
  private startPush(from: Vector3 | null): void {
    const travel = this.opts.travel ?? 0.008;
    const parent = this.object.parent;
    if (travel <= 0 || !parent) return;
    this.endPush();
    const center = pressBox.setFromObject(this.object).getCenter(new Vector3());
    const source = from ?? this.world.camera.getWorldPosition(pv2);
    const dir = pv1.subVectors(center, source);
    if (dir.lengthSq() < 1e-10) return;
    dir.normalize().multiplyScalar(travel);
    parent.updateWorldMatrix(true, false);
    const a = parent.worldToLocal(this.object.getWorldPosition(new Vector3()));
    const b = parent.worldToLocal(this.object.getWorldPosition(new Vector3()).add(dir));
    this.pushLocal.subVectors(b, a);
    this.pushT = 0;
  }

  private endPush(): void {
    if (this.pushT >= 0) this.object.position.addScaledVector(this.pushLocal, -this.pushed);
    this.pushT = -1;
    this.pushed = 0;
  }

  animate(delta: number): void {
    if (this.pushT < 0) return;
    this.pushT += Math.max(0, Math.min(0.1, delta));
    const t = this.pushT;
    const k = t < PUSH_IN ? t / PUSH_IN : Math.max(0, 1 - (t - PUSH_IN) / PUSH_OUT);
    this.object.position.addScaledVector(this.pushLocal, k - this.pushed);
    this.pushed = k;
    if (t >= PUSH_IN + PUSH_OUT) this.endPush();
  }

  dispose(): void {
    this.disposed = true;
    this.endPush();
    this.object.removeEventListener('pointerdown', this.onDown);
    pressables.delete(this);
  }
}

/**
 * A 3D button, switch or pad that responds to every way of pressing it: a fingertip poke, a pinch or trigger while
 * the hand's ray points at it (up to `rayReach`), and a pinch, trigger or squeeze with the hand next to it (`reach`).
 * One physical press calls `onPress(hand)` once; `toggle` makes it a switch (`on` flips). It adds RayInteractable,
 * PokeInteractable and a name, pushes in a few millimetres with a click and a haptic tick, and never presses with a
 * hand that holds a tool, lever or rod, or with the press that grabbed something.
 *
 * Muse round 2 space launch: the dash switches had RayInteractable + PokeInteractable and reacted to Pressed /
 * pointerdown, as the guidance said, but only a fingertip poke flipped them. IWSDK runs ONE pointer per hand (touch >
 * grab > ray) and the touch pointer takes over whenever any poke target is within 15 cm, so a pinch with the hand at
 * the dash never reached the ray. Pressables do their own ray test on the select / squeeze start, so that pinch works.
 */
export function pressable(world: World, object: Object3D, opts: PressableOptions = {}): Pressable {
  const p = new PressableImpl(world, object, opts);
  pressables.add(p);
  ensureSystem(world);
  return p;
}

/** The pressable `object` belongs to (it or an ancestor). */
function ownerPressable(object: Object3D | null): PressableImpl | undefined {
  for (let o: Object3D | null = object; o; o = o.parent) {
    const p = pressableOf.get(o);
    if (p) return p;
  }
  return undefined;
}

/** Is `hand` holding something (a tool, a pickable, a lever, a rod, an IWSDK grab)? Its presses are not button presses. */
function handClaimed(world: World, hand: HandSide): boolean {
  // Kit hand claims cover the bow, grabber and any held tool (kit/hands.ts); wheel and climb grabs mark their pinch.
  if (heldIn(hand) || kitHandClaimed(hand)) return true;
  for (const l of levers) if (l.world === world && l.hand === hand) return true;
  for (const r of rods) if (r.world === world && r.hand === hand) return true;
  const grab = world.input?.xr?.multiPointers?.[hand]?.getPointer?.('grab');
  const hit = grab?.getIntersection();
  return !!grab && grab.getButtonsDown().size > 0 && !!hit && !(hit.object as { isVoidObject?: boolean }).isVoidObject;
}

/**
 * The pressable this hand's ray points at, if the first thing it hits (among everything the IWSDK ray can hit) is a
 * pressable within its rayReach: a panel or another target in front keeps the press.
 */
function rayPressTarget(world: World, hand: HandSide): { p: PressableImpl; from: Vector3; distance: number } | null {
  let far = 0;
  for (const p of pressables) if (p.world === world) far = Math.max(far, p.opts.rayReach ?? 3);
  if (far <= 0) return null;
  const space = world.player.raySpaces[hand];
  const origin = space.getWorldPosition(new Vector3());
  space.getWorldQuaternion(pq);
  pressRay.set(origin, pv2.set(0, 0, -1).applyQuaternion(pq));
  pressRay.far = far;
  const scene = world.scene as unknown as { rayDescendants?: Object3D[] };
  const targets = scene.rayDescendants?.length ? scene.rayDescendants : [...pressables].filter((p) => p.world === world).map((p) => p.object);
  for (const hit of pressRay.intersectObjects(targets, true)) {
    if (!treeVisible(hit.object)) continue;
    const p = ownerPressable(hit.object);
    if (!p || p.world !== world || hit.distance > (p.opts.rayReach ?? 3) || !p.usable(hand)) return null;
    return { p, from: origin, distance: hit.distance };
  }
  return null;
}

/** Does this hand's ray hit a pressable closer than `distance` (a pickable's ray hit behind it)? */
function pressableInFront(world: World, hand: HandSide, distance: number): boolean {
  if (pressables.size === 0) return false;
  const target = rayPressTarget(world, hand);
  return !!target && target.distance < distance;
}

/** The nearest pressable within `reach` of this hand's fingertip (controller: its tip) or grip. */
function nearPressTarget(world: World, hand: HandSide): { p: PressableImpl; from: Vector3 } | null {
  const spaces = world.player as unknown as { indexTipSpaces?: Record<HandSide, Object3D> };
  const tip = (spaces.indexTipSpaces?.[hand] ?? world.player.raySpaces[hand]).getWorldPosition(new Vector3());
  const grip = world.player.gripSpaces[hand].getWorldPosition(new Vector3());
  let best: PressableImpl | null = null;
  let bestD = Infinity;
  let from = tip;
  for (const p of pressables) {
    if (p.world !== world || !p.usable(hand)) continue;
    pressBox.setFromObject(p.object);
    if (pressBox.isEmpty()) continue;
    const dTip = pressBox.distanceToPoint(tip);
    const dGrip = pressBox.distanceToPoint(grip);
    const d = Math.min(dTip, dGrip);
    if (d <= (p.opts.reach ?? 0.1) && d < bestD) {
      best = p;
      bestD = d;
      from = dTip <= dGrip ? tip : grip;
    }
  }
  return best ? { p: best, from } : null;
}

/** Every frame, in and out of XR: push-in animations; outside XR, mouse presses fire at once. */
function updatePressables(world: World, delta: number): void {
  for (const p of pressables) if (p.world === world) p.animate(delta);
  if (world.renderer.xr.isPresenting) return;
  handWasBusy.left = false;
  handWasBusy.right = false;
  for (const { p, hand, from } of pointerPresses.splice(0)) if (p.world === world) p.fire(hand, from);
}

/**
 * XR presses, after this frame's picks and grabs: IWSDK pointer presses (poke, or the ray when it won the hand), then
 * a select / squeeze start aimed at a pressable (ray) or next to one (reach). A hand busy holding something presses
 * nothing; one press presses one pressable.
 */
function pressPressables(world: World): void {
  const pressedBy = new Set<Hand>();
  for (const { p, hand, from } of pointerPresses.splice(0)) {
    if (p.world !== world) continue;
    if ((hand === 'left' || hand === 'right') && (handWasBusy[hand] || handClaimed(world, hand))) continue;
    if (p.fire(hand, from)) pressedBy.add(hand);
  }
  if (pressables.size) {
    const input = world.input.xr;
    for (const hand of ['right', 'left'] as HandSide[]) {
      if (pressedBy.has(hand) || handWasBusy[hand]) continue;
      const pad = input.gamepads[hand];
      const isHand = !pad || !!input.getPrimaryInputSource(hand)?.hand;
      const select = !!input.getSelectState(hand)?.start; // pinch or trigger
      const squeeze = !isHand && !!pad?.getButtonDown('xr-standard-squeeze');
      if ((!select && !squeeze) || handClaimed(world, hand)) continue;
      const target = rayPressTarget(world, hand) ?? nearPressTarget(world, hand);
      target?.p.fire(hand, target.from);
    }
  }
  handWasBusy.left = handClaimed(world, 'left');
  handWasBusy.right = handClaimed(world, 'right');
}

// ---------------------------------------------------------------------------
// Rods: grab a handle, slide along the rod's axis and twist to spin it (foosball, valves, winches).
// ---------------------------------------------------------------------------

export interface RodOptions {
  /** Grab point (default: the rod object itself). */
  handle?: Object3D;
  /** The rod's local axis (default 'x'). */
  axis?: 'x' | 'z';
  /** How far it slides each way from where it starts, in metres (default 0.15; 0 = no sliding). */
  slide?: number;
  /** Twisting the wrist spins the rod (default true). */
  spin?: boolean;
  reach?: number;
  name?: string;
  onChange?: (slide: number, spinRadians: number, rod: Rod) => void;
}

export interface Rod {
  /** -1..1 along the slide range. */
  readonly slide: number;
  /** Current spin around the axis (radians). */
  readonly spin: number;
  /** Spin speed this frame (rad/s): a kick is fast spin. */
  readonly spinSpeed: number;
  readonly hand: HandSide | null;
}

const rods = new Set<RodImpl>();
const rq = new Quaternion();
const rq2 = new Quaternion();
const rAxisW = new Vector3();

class RodImpl implements Rod {
  slide = 0;
  spin = 0;
  spinSpeed = 0;
  hand: HandSide | null = null;
  private readonly home = new Vector3();
  private readonly homeQ = new Quaternion();
  private readonly axisL: Vector3;
  private grabGrip = new Vector3();
  private grabSlide = 0;
  private grabSpin = 0;
  private grabQ = new Quaternion();
  private lastSpin = 0;
  constructor(readonly world: World, readonly obj: Object3D, readonly opts: RodOptions) {
    this.home.copy(obj.position);
    this.homeQ.copy(obj.quaternion);
    this.axisL = opts.axis === 'z' ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0);
    if (opts.name) (opts.handle ?? obj).name = opts.name;
    listAsTarget(world, obj, opts.name, 'control');
  }
  private axisWorld(out: Vector3): Vector3 {
    this.obj.parent?.getWorldQuaternion(rq2);
    return out.copy(this.axisL).applyQuaternion(this.homeQ).applyQuaternion(this.obj.parent ? rq2 : rq2.identity()).normalize();
  }
  apply(slide: number, spin: number, delta: number): void {
    const range = this.opts.slide ?? 0.15;
    this.slide = range > 0 ? Math.max(-1, Math.min(1, slide)) : 0;
    this.spinSpeed = delta > 0 ? (spin - this.lastSpin) / delta : 0;
    this.lastSpin = spin;
    this.spin = spin;
    const offset = this.axisL.clone().applyQuaternion(this.homeQ).multiplyScalar(this.slide * range);
    this.obj.position.copy(this.home).add(offset);
    this.obj.quaternion.copy(this.homeQ).multiply(rq.setFromAxisAngle(this.axisL, spin));
    this.opts.onChange?.(this.slide, this.spin, this);
  }
  candidate(grip: Vector3, ray: Ray | null): number | null {
    const at = (this.opts.handle ?? this.obj).getWorldPosition(new Vector3());
    const d = grip.distanceTo(at);
    if (d <= (this.opts.reach ?? 0.12)) return d;
    if (ray && ray.distanceSqToPoint(at) < 0.08 * 0.08) return 1 + ray.origin.distanceTo(at);
    return null;
  }
  grab(hand: HandSide, grip: Vector3, gripQ: Quaternion): void {
    this.hand = hand;
    this.grabGrip.copy(grip);
    this.grabSlide = this.slide;
    this.grabSpin = this.spin;
    this.grabQ.copy(gripQ);
  }
  follow(grip: Vector3, gripQ: Quaternion, delta: number): void {
    const axis = this.axisWorld(rAxisW);
    const range = this.opts.slide ?? 0.15;
    const along = grip.clone().sub(this.grabGrip).dot(axis);
    const slide = range > 0 ? this.grabSlide + along / range : 0;
    let spin = this.grabSpin;
    if (this.opts.spin ?? true) {
      // Twist = rotation of the grip since the grab, measured around the rod axis (swing-twist decomposition).
      const rel = gripQ.clone().multiply(this.grabQ.clone().invert());
      const proj = axis.clone().multiplyScalar(new Vector3(rel.x, rel.y, rel.z).dot(axis));
      const twist = new Quaternion(proj.x, proj.y, proj.z, rel.w).normalize();
      const angle = 2 * Math.atan2(new Vector3(twist.x, twist.y, twist.z).dot(axis), twist.w);
      spin = this.grabSpin + angle;
    }
    this.apply(slide, spin, delta);
  }
}

/**
 * A rod the player grabs by its handle: moving the hand along the rod slides it (within `slide` metres each way)
 * and twisting the wrist spins it. Put the player figures under it as children and give each `makePart(figure,
 * { grab: false, grid: 0 })` so their colliders follow; `spinSpeed` tells how hard a kick was (round 7 foosball:
 * hand-made rods moved sideways when twisted and never scored).
 */
export function rod(world: World, obj: Object3D, opts: RodOptions = {}): Rod {
  const r = new RodImpl(world, obj, opts);
  rods.add(r);
  ensureSystem(world);
  return r;
}

function updateRods(world: World, delta: number): void {
  if (!world.renderer.xr.isPresenting || rods.size === 0) return;
  const input = world.input.xr;
  for (const hand of ['right', 'left'] as HandSide[]) {
    const space = world.player.gripSpaces[hand];
    const grip = space.getWorldPosition(new Vector3());
    const gripQ = space.getWorldQuaternion(new Quaternion());
    const pad = input.gamepads[hand];
    const isHand = !pad || !!input.getPrimaryInputSource(hand)?.hand;
    const held = [...rods].find((r) => r.world === world && r.hand === hand);
    if (held) {
      const holding = isHand ? input.getSelectState(hand).active : pad!.getButtonPressed('xr-standard-squeeze') || pad!.getButtonPressed('xr-standard-trigger');
      if (holding) held.follow(grip, gripQ, delta);
      else held.hand = null;
      continue;
    }
    const pressed = isHand ? input.getSelectState(hand).start : pad!.getButtonDown('xr-standard-squeeze') || pad!.getButtonDown('xr-standard-trigger');
    if (!pressed || heldIn(hand) || [...levers].some((l) => l.hand === hand)) continue;
    const raySpace = world.player.raySpaces[hand];
    const ray = new Ray(raySpace.getWorldPosition(new Vector3()), raySpace.getWorldDirection(new Vector3()).negate());
    let best: RodImpl | null = null;
    let bestScore = Infinity;
    for (const r of rods) {
      if (r.world !== world || r.hand) continue;
      const score = r.candidate(grip, ray);
      if (score !== null && score < bestScore) {
        best = r;
        bestScore = score;
      }
    }
    if (best) {
      best.grab(hand, grip, gripQ);
      usePinch(hand);
      pulse(world, hand, 0.3, 30);
    }
  }
}

// ---------------------------------------------------------------------------
// Flashlight: a torch in the hand that lights where it points.
// ---------------------------------------------------------------------------

export interface FlashlightOptions {
  hand?: HandSide;
  /** Beam reach in metres (default 8). */
  range?: number;
  /** Full cone angle in degrees (default 40). */
  angle?: number;
  color?: number;
  intensity?: number;
}

export interface Flashlight {
  /** Is `object` (its centre) inside the beam and within range? (ghosts that freeze when lit) */
  lit(object: Object3D): boolean;
  on: boolean;
  readonly light: SpotLight;
}

/**
 * A torch held in `hand` with a spotlight shining down the controller ray (pair it with buildRoom({ dark: true })).
 * `lit(obj)` tells whether something is in the beam.
 */
export function flashlight(world: World, opts: FlashlightOptions = {}): Flashlight {
  const hand = opts.hand ?? 'right';
  const range = opts.range ?? 8;
  const half = ((opts.angle ?? 40) * Math.PI) / 360;
  const ray = world.player.raySpaces[hand];
  const torch = new Group();
  torch.name = 'hand-flashlight';
  const body = new Mesh(new CylinderGeometry(0.018, 0.022, 0.16, 14), new MeshStandardMaterial({ color: 0x2b2c33, roughness: 0.6 }));
  body.rotation.x = Math.PI / 2;
  body.position.z = 0.04;
  const lens = new Mesh(new CylinderGeometry(0.026, 0.026, 0.02, 16), new MeshBasicMaterial({ color: opts.color ?? 0xfff3c4 }));
  lens.rotation.x = Math.PI / 2;
  lens.position.z = -0.045;
  for (const m of [body, lens]) {
    m.raycast = () => {};
    torch.add(m);
  }
  const light = new SpotLight(opts.color ?? 0xfff3c4, opts.intensity ?? 40, range, half, 0.35, 1.2);
  light.position.set(0, 0, -0.05);
  const target = new Object3D();
  target.position.set(0, 0, -1);
  torch.add(light, target);
  light.target = target;
  ray.add(torch);
  const v = new Vector3();
  const o = new Vector3();
  const f = new Vector3();
  const handle: Flashlight = {
    light,
    get on() { return light.visible; },
    set on(value: boolean) { light.visible = value; lens.visible = value; },
    lit(object: Object3D): boolean {
      if (!light.visible) return false;
      ray.getWorldPosition(o);
      ray.getWorldDirection(f).negate();
      object.getWorldPosition(v).sub(o);
      const d = v.length();
      if (d > range || d < 1e-3) return false;
      return v.dot(f) / d > Math.cos(half);
    },
  };
  return handle;
}

// ---------------------------------------------------------------------------
// Snap slots: carry pieces to their place (jigsaw, flat-pack assembly, skeleton, sorting, socket puzzles).
// ---------------------------------------------------------------------------

export interface SnapPiece {
  object: Object3D;
  /** What it is: matched against a slot's `accepts`. */
  id: string;
  /** Target name for tests (default the id). */
  name?: string;
}

export interface SnapSlot {
  /** Where the piece ends up (its world position and rotation). */
  object: Object3D;
  /** Piece id(s) this slot takes. */
  accepts: string | string[];
}

export interface SnapOptions {
  /** How close to a slot a drop counts (default 0.12 m). */
  radius?: number;
  onSnap?: (piece: SnapPiece, slot: SnapSlot) => void;
  /** Dropped at a slot that does not take it: the piece goes back home (give feedback: a buzz, a red flash). */
  onReject?: (piece: SnapPiece, slot: SnapSlot) => void;
  /** Every slot filled. */
  onComplete?: () => void;
}

export interface SnapSet {
  readonly placed: number;
  readonly total: number;
  isPlaced(id: string): boolean;
  /** Every piece back to where it started, every slot empty (Start over). */
  reset(): void;
}

/**
 * Pieces the player carries to their slots: dropping a piece near the slot that accepts it snaps it into place and
 * locks it, near a wrong slot rejects it (back home, `onReject`), anywhere else leaves it where it was dropped.
 * Counts progress and calls `onComplete` (round 7 dino dig: bones mounted on tap with no slots or rejection lost to
 * a carry-and-snap skeleton; round 6 jigsaw and round 5 furniture needed the same).
 */
export function snapPieces(world: World, pieces: SnapPiece[], slots: SnapSlot[], opts: SnapOptions = {}): SnapSet {
  const radius = opts.radius ?? 0.12;
  const home = new Map<SnapPiece, { p: Vector3; q: Quaternion }>();
  const filled = new Map<SnapSlot, SnapPiece>();
  const placedIds = new Set<SnapPiece>();
  const handles = new Map<SnapPiece, Pickable>();
  const wp = new Vector3();
  const sp = new Vector3();
  const sq = new Quaternion();
  const accepts = (slot: SnapSlot, id: string) => [slot.accepts].flat().includes(id);
  const makePickable = (piece: SnapPiece) => {
    handles.set(
      piece,
      pickable(world, piece.object, {
        name: piece.name ?? piece.id,
        returnHome: false,
        onDrop: () => {
          piece.object.getWorldPosition(wp);
          let best: SnapSlot | null = null;
          let bestD = radius;
          for (const slot of slots) {
            if (filled.has(slot)) continue;
            const d = slot.object.getWorldPosition(sp).distanceTo(wp);
            if (d <= bestD) {
              best = slot;
              bestD = d;
            }
          }
          if (!best) return;
          if (!accepts(best, piece.id)) {
            const h = home.get(piece)!;
            piece.object.position.copy(h.p);
            piece.object.quaternion.copy(h.q);
            opts.onReject?.(piece, best);
            return;
          }
          // Snap: take the slot's world pose, then stop being pickable.
          best.object.getWorldPosition(sp);
          best.object.getWorldQuaternion(sq);
          const parent = piece.object.parent;
          if (parent) {
            parent.worldToLocal(sp);
            parent.getWorldQuaternion(rq).invert();
            sq.premultiply(rq);
          }
          piece.object.position.copy(sp);
          piece.object.quaternion.copy(sq);
          filled.set(best, piece);
          placedIds.add(piece);
          const handle = handles.get(piece);
          handles.delete(piece);
          // Dispose after this drop finishes (we are inside the pickable's own drop).
          queueMicrotask(() => handle?.dispose());
          opts.onSnap?.(piece, best);
          if (filled.size === slots.length) opts.onComplete?.();
        },
      }),
    );
  };
  for (const piece of pieces) {
    home.set(piece, { p: piece.object.position.clone(), q: piece.object.quaternion.clone() });
    makePickable(piece);
  }
  return {
    get placed() { return placedIds.size; },
    get total() { return slots.length; },
    isPlaced: (id: string) => [...placedIds].some((p) => p.id === id),
    reset() {
      for (const h of handles.values()) h.dispose();
      handles.clear();
      filled.clear();
      placedIds.clear();
      for (const piece of pieces) {
        const h = home.get(piece)!;
        piece.object.position.copy(h.p);
        piece.object.quaternion.copy(h.q);
        makePickable(piece);
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Grabber: a litter picker / tongs / claw held in the hand that picks items up at its tip.
// ---------------------------------------------------------------------------

export interface GrabberItem {
  object: Object3D;
  /** What it is (matched by your onDrop: recycling vs trash, apple vs pear). */
  kind?: string;
}

export interface GrabberOptions {
  hand?: HandSide;
  /** Pole length from the hand to the jaws (default 0.7 m). */
  length?: number;
  /** An item whose centre is this close to the jaws is picked (default 0.18 m). */
  reach?: number;
  /** Also pick the item the grabber points at up to this far past the jaws (default 1.5 m; 0 = tip only). */
  pointReach?: number;
  color?: number;
  /** Released items fall back down to the height they started at (default true). */
  fall?: boolean;
  onPick?: (item: GrabberItem) => void;
  /**
   * The trigger was released with an item in the jaws, at world position `at` (check bins here). Return 'home' to
   * send the item back to where it started (a wrong bin), 'keep' to leave it where it was released (scored items
   * you hide yourself), or nothing to let it fall.
   */
  onDrop?: (item: GrabberItem, at: Vector3) => 'home' | 'keep' | void;
}

export interface Grabber {
  readonly tool: Object3D;
  /** The item in the jaws, if any. */
  readonly holding: GrabberItem | null;
  /** Items the grabber can pick (add more with add, take scored ones out with remove). */
  add(item: GrabberItem): void;
  remove(item: GrabberItem): void;
  /** Every item back where it started and pickable again (Start over). */
  reset(): void;
}

interface GrabberImpl {
  world: World;
  update(delta: number): void;
}
const grabbers = new Set<GrabberImpl>();

/**
 * A grabber tool (litter picker, tongs, claw, net) always in one hand: pull the trigger with the jaws at an item, or
 * pointing at one up to `pointReach` away, and it sticks to the jaws; release drops it and calls `onDrop` with the
 * spot (bins, plates, baskets). Round 8 beach cleanup: a grabber prop on the floor with litter ray-grabbed by hand
 * lost to a real held claw.
 */
export function grabber(world: World, items: GrabberItem[], opts: GrabberOptions = {}): Grabber {
  const hand = opts.hand ?? 'right';
  const length = opts.length ?? 0.7;
  const reach = opts.reach ?? 0.18;
  const pointReach = opts.pointReach ?? 1.5;
  const color = opts.color ?? 0xf2b134;
  const ray = world.player.raySpaces[hand];
  const tool = new Group();
  tool.name = 'hand-grabber';
  const mat = new MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.3 });
  const dark = new MeshStandardMaterial({ color: 0x2b2c33, roughness: 0.7 });
  const pole = new Mesh(new CylinderGeometry(0.009, 0.009, length, 10), mat);
  pole.rotation.x = Math.PI / 2;
  pole.position.z = -length / 2;
  const handle = new Mesh(new CylinderGeometry(0.016, 0.016, 0.12, 12), dark);
  handle.rotation.x = Math.PI / 2;
  const jawL = new Mesh(new CylinderGeometry(0.006, 0.01, 0.09, 8), dark);
  const jawR = jawL.clone();
  const jaws = new Group();
  jaws.position.z = -length;
  for (const [j, side] of [[jawL, -1], [jawR, 1]] as const) {
    j.rotation.x = Math.PI / 2;
    j.position.set(side * 0.03, 0, -0.04);
    jaws.add(j);
  }
  for (const m of [pole, handle, jawL, jawR]) m.raycast = () => {};
  tool.add(pole, handle, jaws);
  ray.add(tool);
  const list = new Set(items);
  const home = new Map<GrabberItem, { parent: Object3D | null; p: Vector3; q: Quaternion; floor: number }>();
  const remember = (it: GrabberItem) => {
    if (!home.has(it)) {
      const wp = it.object.getWorldPosition(new Vector3());
      home.set(it, { parent: it.object.parent, p: it.object.position.clone(), q: it.object.quaternion.clone(), floor: wp.y });
    }
  };
  items.forEach(remember);
  const falling = new Map<GrabberItem, number>();
  let holding: GrabberItem | null = null;
  let wasDown = false;
  const tip = new Vector3();
  const o = new Vector3();
  const d = new Vector3();
  const v = new Vector3();
  const sendHome = (it: GrabberItem) => {
    const h = home.get(it)!;
    (h.parent ?? world.scene).add(it.object);
    it.object.position.copy(h.p);
    it.object.quaternion.copy(h.q);
    falling.delete(it);
  };
  const impl: GrabberImpl = {
    world,
    update(delta: number) {
      for (const [it, vy] of falling) {
        const h = home.get(it);
        const nv = vy - 9.8 * delta;
        it.object.position.y += nv * delta;
        const wp = it.object.getWorldPosition(v);
        if (!h || wp.y <= h.floor) {
          if (h) it.object.position.y += h.floor - wp.y;
          falling.delete(it);
        } else falling.set(it, nv);
      }
      const input = world.input?.xr;
      if (!input) return;
      const pad = input.gamepads?.[hand];
      const isHand = !pad || !!input.getPrimaryInputSource?.(hand)?.hand;
      const down = isHand ? !!input.getSelectState?.(hand)?.active : !!pad?.getButtonPressed('xr-standard-trigger');
      jawL.position.x = down ? -0.012 : -0.03;
      jawR.position.x = down ? 0.012 : 0.03;
      if (down && !wasDown && !holding) {
        jaws.getWorldPosition(tip);
        ray.getWorldPosition(o);
        ray.getWorldDirection(d).negate();
        let best: GrabberItem | null = null;
        let bestScore = Infinity;
        for (const it of list) {
          const p = it.object.getWorldPosition(v);
          const near = p.distanceTo(tip);
          let score = near <= reach ? near : Infinity;
          if (score === Infinity && pointReach > 0) {
            const rel = p.clone().sub(tip);
            const along = rel.dot(d);
            const off = rel.addScaledVector(d, -along).length();
            if (along > 0 && along <= pointReach && off <= Math.max(reach, 0.12 + along * 0.08)) score = 1 + along + off * 4;
          }
          if (score < bestScore) {
            best = it;
            bestScore = score;
          }
        }
        if (best) {
          holding = best;
          falling.delete(best);
          jaws.attach(best.object);
          best.object.position.set(0, 0, -0.06);
          opts.onPick?.(best);
        }
      }
      if (!down && wasDown && holding) {
        const it = holding;
        holding = null;
        world.scene.attach(it.object);
        const at = it.object.getWorldPosition(new Vector3());
        const h = home.get(it)!;
        if (h.parent && h.parent !== world.scene) h.parent.attach(it.object);
        const r = opts.onDrop?.(it, at);
        if (r === 'home') sendHome(it);
        else if (r !== 'keep' && opts.fall !== false) falling.set(it, 0);
      }
      wasDown = down;
    },
  };
  grabbers.add(impl);
  claimHand(hand, impl); // the picker never leaves the hand
  return {
    tool,
    get holding() { return holding; },
    add(item: GrabberItem) { list.add(item); remember(item); },
    remove(item: GrabberItem) {
      list.delete(item);
      if (holding === item) {
        holding = null;
        world.scene.attach(item.object);
      }
      falling.delete(item);
    },
    reset() {
      holding = null;
      for (const it of home.keys()) {
        list.add(it);
        sendHome(it);
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Climb: grab a rope, rail or handhold and pull to move the player (rope climbs, ladders, zero-g push-off).
// ---------------------------------------------------------------------------

export interface ClimbOptions {
  /** How close a hand must be to a hold to grab it (default 0.15 m). */
  reach?: number;
  /** Which way pulling moves the player: 'y' (rope, ladder, wall: up and down only) or 'xyz' (zero-g). Default 'y'. */
  axes?: 'y' | 'xyz';
  /** Zero-g: after letting go the player keeps drifting at the release speed (slowly damped). Default false. */
  drift?: boolean;
  /** Drift slow-down per second as a fraction of speed (default 0.05). */
  damping?: number;
  /** Fastest drift after a push (default 2.5 m/s). */
  maxSpeed?: number;
  /** Height limits for the player rig (default 0 .. Infinity). */
  minY?: number;
  maxY?: number;
  onGrab?: (hold: Object3D, hand: HandSide) => void;
  onRelease?: (hand: HandSide) => void;
  /** Every frame the rig moved, with its world position. */
  onMove?: (at: Vector3) => void;
}

export interface Climb {
  /** The hold each hand is on, if any. */
  holding(hand: HandSide): Object3D | null;
  /** Current drift velocity (zero-g). */
  readonly velocity: Vector3;
  /** Stop drifting and let go (Start over). */
  stop(): void;
}

interface ClimbImpl {
  world: World;
  update(delta: number): void;
}
const climbs = new Set<ClimbImpl>();

/**
 * Hand-over-hand movement on holds: squeeze (or pinch) a hand at a hold (a rope, ladder rung, handrail, wall grip),
 * then pulling the hand down lifts the player (the hand stays where it grabbed, the body moves). With `axes: 'xyz'`
 * and `drift: true` it is zero-g push-off: push away from a rail and keep floating. Round 9 tree surgeon (rope pull
 * did nothing, the climb was a button or a number) and round 7 space trash (decorative handrails) lost on this.
 */
export function climb(world: World, holds: Object3D[], opts: ClimbOptions = {}): Climb {
  const reach = opts.reach ?? 0.15;
  const axes = opts.axes ?? 'y';
  const minY = opts.minY ?? 0;
  const maxY = opts.maxY ?? Infinity;
  const anchors: Record<HandSide, { hold: Object3D; at: Vector3 } | null> = { left: null, right: null };
  const velocity = new Vector3();
  const box = new Box3();
  const grip = new Vector3();
  const move = new Vector3();
  const impl: ClimbImpl = {
    world,
    update(delta: number) {
      const input = world.input?.xr;
      const player = world.player;
      move.set(0, 0, 0);
      let held = false;
      for (const hand of ['right', 'left'] as HandSide[]) {
        const pad = input?.gamepads?.[hand];
        const isHand = !pad || !!input?.getPrimaryInputSource?.(hand)?.hand;
        const down = isHand ? !!input?.getSelectState?.(hand)?.active : !!pad?.getButtonPressed('xr-standard-squeeze');
        player.gripSpaces[hand].getWorldPosition(grip);
        const a = anchors[hand];
        if (a && !down) {
          anchors[hand] = null;
          opts.onRelease?.(hand);
          continue;
        }
        if (a) {
          // The body moves so the hand stays where it grabbed.
          move.add(a.at.clone().sub(grip));
          held = true;
          continue;
        }
        if (down && !a) {
          for (const h of holds) {
            box.setFromObject(h);
            if (!box.isEmpty() && box.distanceToPoint(grip) <= reach) {
              anchors[hand] = { hold: h, at: grip.clone() };
              usePinch(hand);
              velocity.set(0, 0, 0);
              opts.onGrab?.(h, hand);
              held = true;
              break;
            }
          }
        }
      }
      if (held) {
        const n = (anchors.left ? 1 : 0) + (anchors.right ? 1 : 0);
        if (n > 1) move.multiplyScalar(1 / n);
        if (axes === 'y') move.set(0, move.y, 0);
        if (delta > 0 && opts.drift) {
          // Smoothed and capped: one jittery frame must not fling the player across the station.
          velocity.lerp(move.clone().multiplyScalar(1 / delta), 0.3);
          const cap = opts.maxSpeed ?? 2.5;
          if (velocity.length() > cap) velocity.setLength(cap);
        }
      } else if (opts.drift && velocity.lengthSq() > 1e-6) {
        move.copy(velocity).multiplyScalar(delta);
        velocity.multiplyScalar(Math.max(0, 1 - (opts.damping ?? 0.05) * delta));
      }
      // Locomotion copies its own (gravity-driven) position onto the rig every frame, which undid every pull
      // (round 12 firefighter: rungs lifted the player 0.5 m, then gravity dropped them back). Pause it while the
      // player is on the holds or off the ground, and hand the position back when they are down again.
      // While motion.ride carries the rig (zip line after the ladder, a cart after a climb), the ride owns it and
      // locomotion: do not move the rig or resume locomotion here (round 26 zip line: the rig jittered off course).
      if ((globalThis as Record<symbol, unknown>)[Symbol.for('iwsdk.blocks.rideHoldsRig')] === true) {
        velocity.set(0, 0, 0);
        return;
      }
      const loco = world.getSystem(LocomotionSystem) as unknown as { isPaused?: boolean; stop?: () => void; play?: () => void; setPlayerPosition?: (p: Vector3) => void } | undefined;
      const offGround = held || player.position.y > minY + 0.05 || (opts.drift && velocity.lengthSq() > 1e-6);
      if (loco && offGround && !loco.isPaused) loco.stop?.();
      if (loco && !offGround && loco.isPaused) {
        loco.setPlayerPosition?.(player.position.clone());
        loco.play?.();
      }
      if (move.lengthSq() === 0) return;
      player.position.add(move);
      player.position.y = Math.min(maxY, Math.max(minY, player.position.y));
      opts.onMove?.(player.position);
    },
  };
  climbs.add(impl);
  return {
    holding: (hand: HandSide) => anchors[hand]?.hold ?? null,
    velocity,
    stop() {
      anchors.left = null;
      anchors.right = null;
      velocity.set(0, 0, 0);
    },
  };
}

// ---------------------------------------------------------------------------
// Wheel: grab a helm, valve, crank or dial and turn it.
// ---------------------------------------------------------------------------

export interface WheelOptions {
  /** Rim radius in metres (default from the object's bounds). */
  radius?: number;
  /** Turn limits in degrees (default unlimited). A crank or helm can go many turns; a dial 0..270. */
  min?: number;
  max?: number;
  /** Snap the reported value to steps of this many degrees (a dial with clicks). Default 0 (smooth). */
  step?: number;
  /** Called while it turns, with the total angle in degrees (clockwise from the player's view is positive). */
  onTurn?: (degrees: number, delta: number) => void;
  onRelease?: (degrees: number) => void;
  /**
   * Turn-to-a-target (set the hands to 10:10, open the safe at 270, tune to a station): the step completes when the
   * angle is within `tolerance` of `target`, either while held for `holdSeconds` or on release. Overshooting is fine:
   * turn back. Round 14 watchmaker (both builds): a hand-made crown only counted upwards and never accepted.
   */
  target?: number;
  /** Degrees either side of the target that count (default 15). */
  tolerance?: number;
  /** Seconds the wheel must stay in the window while held (default 0.4); releasing inside the window also counts. */
  holdSeconds?: number;
  /** Called once when the target is reached (call wheel.set(0) and reset to use it again). */
  onReach?: (degrees: number) => void;
}

export interface Wheel {
  /** Total angle in degrees since start (several turns add up). */
  readonly degrees: number;
  readonly held: boolean;
  /** Set the angle (Start over); also re-arms the target. */
  set(degrees: number): void;
  /** True once the target window was reached. */
  readonly reached: boolean;
}

interface WheelImpl {
  world: World;
  update(delta?: number): void;
}
const wheels = new Set<WheelImpl>();

/**
 * A wheel the player grabs and turns (ship's helm, valve, crank, safe dial, volume knob): squeeze or trigger at the
 * rim (or point at it from up to 3 m) and move the hand around; the object spins about its own Z axis (its face
 * toward the player) and `onTurn` reports the total angle. Round 9 submarine (helm and depth wheels were static props
 * driven by +/- buttons) and round 8 bomb dial lost on this.
 */
export function wheel(world: World, obj: Object3D, opts: WheelOptions = {}): Wheel {
  let radius = opts.radius ?? 0;
  if (!radius) {
    const size = new Box3().setFromObject(obj).getSize(new Vector3());
    radius = Math.max(0.05, Math.max(size.x, size.y, size.z) / 2);
  }
  const base = obj.quaternion.clone();
  // v76: listed for `xr list-targets` and pointable (round 22 canal lock: the sluice wheel was not a target).
  listAsTarget(world, obj, (opts as { name?: string }).name, 'wheel');
  let degrees = 0;
  let reached = false;
  let inWindow = 0;
  let hand: HandSide | null = null;
  let lastAngle = 0;
  const center = new Vector3();
  const normal = new Vector3();
  const point = new Vector3();
  const local = new Vector3();
  const q = new Quaternion();
  const plane = new Plane();
  const ray = new Ray();
  const apply = () => {
    obj.quaternion.copy(base).multiply(q.setFromAxisAngle(new Vector3(0, 0, 1), (-degrees * Math.PI) / 180));
  };
  // Where the hand (near) or the ray (far) meets the wheel's plane, as an angle around its centre.
  const handAngle = (h: HandSide): number | null => {
    obj.getWorldPosition(center);
    normal.set(0, 0, 1).applyQuaternion(obj.getWorldQuaternion(new Quaternion())).normalize();
    plane.setFromNormalAndCoplanarPoint(normal, center);
    world.player.gripSpaces[h].getWorldPosition(point);
    if (point.distanceTo(center) > radius + 0.15) {
      const rs = world.player.raySpaces[h];
      ray.set(rs.getWorldPosition(new Vector3()), rs.getWorldDirection(new Vector3()).negate());
      if (!ray.intersectPlane(plane, point) || point.distanceTo(center) > radius * 1.3 || point.distanceTo(ray.origin) > 3) return null;
    }
    local.copy(point);
    obj.parent?.worldToLocal(local);
    const c = obj.position;
    // Angle in the wheel's own (unrotated) frame.
    const v = local.clone().sub(c).applyQuaternion(base.clone().invert());
    return Math.atan2(v.y, v.x);
  };
  const impl: WheelImpl = {
    world,
    update(delta = 1 / 72) {
      const dtSafe = Math.min(0.1, Math.max(0, delta));
      const input = world.input?.xr;
      if (!input) return;
      for (const h of ['right', 'left'] as HandSide[]) {
        const pad = input.gamepads?.[h];
        const isHand = !pad || !!input.getPrimaryInputSource?.(h)?.hand;
        const down = isHand ? !!input.getSelectState?.(h)?.active : !!(pad?.getButtonPressed('xr-standard-squeeze') || pad?.getButtonPressed('xr-standard-trigger'));
        if (hand === h) {
          if (!down) {
            hand = null;
            opts.onRelease?.(degrees);
            if (opts.target !== undefined && !reached && Math.abs(degrees - opts.target) <= (opts.tolerance ?? 15)) {
              reached = true;
              opts.onReach?.(degrees);
            }
            continue;
          }
          const a = handAngle(h);
          if (a === null) continue;
          let d = a - lastAngle;
          if (d > Math.PI) d -= 2 * Math.PI;
          if (d < -Math.PI) d += 2 * Math.PI;
          lastAngle = a;
          const prev = degrees;
          degrees = Math.min(opts.max ?? Infinity, Math.max(opts.min ?? -Infinity, degrees - (d * 180) / Math.PI));
          apply();
          const shown = opts.step ? Math.round(degrees / opts.step) * opts.step : degrees;
          if (degrees !== prev) opts.onTurn?.(shown, degrees - prev);
          if (opts.target !== undefined && !reached) {
            if (Math.abs(degrees - opts.target) <= (opts.tolerance ?? 15)) {
              inWindow += dtSafe;
              if (inWindow >= (opts.holdSeconds ?? 0.4)) { reached = true; opts.onReach?.(degrees); }
            } else inWindow = 0;
          }
        } else if (!hand && down) {
          const pressed = isHand ? input.getSelectState?.(h)?.start : pad?.getButtonDown('xr-standard-squeeze') || pad?.getButtonDown('xr-standard-trigger');
          if (!pressed) continue;
          const a = handAngle(h);
          if (a === null) continue;
          hand = h;
          usePinch(h);
          lastAngle = a;
        }
      }
    },
  };
  wheels.add(impl);
  return {
    get degrees() { return opts.step ? Math.round(degrees / opts.step) * opts.step : degrees; },
    get held() { return hand !== null; },
    set(v: number) { degrees = v; reached = false; inWindow = 0; apply(); },
    get reached() { return reached; },
  };
}

// ---------------------------------------------------------------------------
// Bow: hold the bow in one hand, draw the string with the other, release to loose an arrow.
// ---------------------------------------------------------------------------

export interface BowHit {
  point: Vector3;
  object?: Object3D;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  entity?: any;
}

export interface BowOptions {
  /** Hand that holds the bow (default 'left'); the other hand draws. */
  hand?: HandSide;
  /**
   * Arrow speed at full draw (default 60 m/s, a real recurve). r v49 archery: at the old 32 m/s an arrow aimed
   * straight at a 16 m target dropped 1.2 m and landed in the grass, so no aimed shot ever scored.
   */
  maxSpeed?: number;
  /** Gravity scale for arrows (default 0.5): about 0.15 m of drop at 16 m and 0.3 m at 24 m at full draw. */
  drop?: number;
  /** Draw length for full power (default 0.6 m). */
  fullDraw?: number;
  /** Objects arrows can hit (meshes or groups), when not using `hitTest`. */
  targets?: Object3D[];
  /**
   * Custom hit test along each arrow step, e.g. the targets block: `hitTest: raycastTargets` with
   * `onHit: (h) => hitTarget(h.entity, h.point, 'right')`.
   */
  hitTest?: (from: Vector3, dir: Vector3, distance: number) => BowHit | null;
  onHit?: (hit: BowHit) => void;
  /** Called when an arrow is loosed (draw 0..1). */
  onShoot?: (draw: number) => void;
  color?: number;
  /** Fletching colour (default orange). */
  fletchColor?: number;
}

export interface Bow {
  readonly bow: Object3D;
  /** Current draw 0..1 while the string is held. */
  readonly draw: number;
  /** Arrows in flight. */
  readonly arrows: number;
}

interface BowImpl {
  world: World;
  update(delta: number): void;
}
const bows = new Set<BowImpl>();

/**
 * A bow (archery, castle defense, hunting): the bow sits in one hand; bring the other hand to the string, squeeze or
 * pull the trigger, draw back and let go. The arrow flies on a ballistic arc, faster for a longer draw, sticks where it
 * lands and reports hits (`targets` meshes, or `hitTest` for the targets block). Round 12 castle archer: the arcade
 * starter's blaster stood in for the bow.
 */
export function bow(world: World, opts: BowOptions = {}): Bow {
  const hand = opts.hand ?? 'left';
  const other: HandSide = hand === 'left' ? 'right' : 'left';
  const maxSpeed = opts.maxSpeed ?? 60;
  const gravity = 9.8 * (opts.drop ?? 0.5);
  const fullDraw = opts.fullDraw ?? 0.6;
  const wood = new MeshStandardMaterial({ color: opts.color ?? 0x7a4a24, roughness: 0.6 });
  const stringMat = new MeshBasicMaterial({ color: 0xffffff });
  const headMat = new MeshStandardMaterial({ color: 0x999999, metalness: 0.6 });
  const fletchMat = new MeshBasicMaterial({ color: opts.fletchColor ?? 0xff5a1f });
  // An arrow along -Z centred on the origin (nock at +0.35), bright fletching so it reads at range and in flight.
  const makeArrow = (): Group => {
    const arrow = new Group();
    const shaft = new Mesh(new CylinderGeometry(0.005, 0.005, 0.7, 6), wood);
    shaft.rotation.x = Math.PI / 2;
    const head = new Mesh(new CylinderGeometry(0, 0.014, 0.06, 6), headMat);
    head.rotation.x = -Math.PI / 2;
    head.position.z = -0.38;
    const fletch = new Mesh(new BoxGeometry(0.004, 0.04, 0.1), fletchMat);
    fletch.position.z = 0.28;
    const fletch2 = fletch.clone();
    fletch2.rotation.z = Math.PI / 2;
    for (const m of [shaft, head, fletch, fletch2]) { m.raycast = () => {}; arrow.add(m); }
    return arrow;
  };
  const bowObj = new Group();
  bowObj.name = 'hand-bow';
  for (const side of [-1, 1]) {
    const limb = new Mesh(new CylinderGeometry(0.008, 0.012, 0.42, 8), wood);
    limb.position.set(0, side * 0.2, -0.03);
    limb.rotation.x = side * 0.25;
    limb.raycast = () => {};
    bowObj.add(limb);
  }
  const grip = new Mesh(new CylinderGeometry(0.016, 0.016, 0.1, 10), wood);
  grip.raycast = () => {};
  // The string is two segments, tip to nock to tip, so a draw visibly pulls it into a V (r v49 archery: a straight
  // string translated to the hand left the bow looking unstrung and the judge saw no draw at all).
  const strings = [0, 1].map(() => {
    const m = new Mesh(new CylinderGeometry(0.002, 0.002, 1, 4), stringMat);
    m.raycast = () => {};
    return m;
  });
  // While drawing an arrow sits on the string pointing through the bow, so the player sees what they will shoot.
  const nocked = makeArrow();
  nocked.name = 'nocked-arrow';
  nocked.visible = false;
  bowObj.add(grip, ...strings, nocked);
  world.player.gripSpaces[hand].add(bowObj);
  let drawing = false;
  let draw = 0;
  const arrowsLive: Array<{ mesh: Object3D; vel: Vector3; age: number; stuck: boolean }> = [];
  const bowPos = new Vector3();
  const handPos = new Vector3();
  const dir = new Vector3();
  const caster = new Raycaster();
  const tips = [new Vector3(0, 0.4, 0.02), new Vector3(0, -0.4, 0.02)];
  const restNock = new Vector3(0, 0, 0.02);
  const seg = new Vector3();
  const up = new Vector3(0, 1, 0);
  // Tip to nock to tip; at rest the nock is the string's midpoint. While drawing the nock is the drawing hand.
  const placeString = (nock: Vector3 | null) => {
    const n = nock ?? restNock;
    strings.forEach((m, i) => {
      seg.subVectors(n, tips[i]);
      m.position.addVectors(n, tips[i]).multiplyScalar(0.5);
      m.scale.set(1, Math.max(0.001, seg.length()), 1);
      m.quaternion.setFromUnitVectors(up, seg.normalize());
    });
    nocked.visible = !!nock;
    if (nock) {
      nocked.position.copy(nock);
      nocked.lookAt(bowObj.getWorldPosition(seg)); // lookAt takes world space and points +Z; the arrow runs along -Z
      nocked.rotateY(Math.PI);
      nocked.translateZ(-0.35); // nock on the string, point through the bow
    }
  };
  placeString(null);
  const impl: BowImpl = {
    world,
    update(delta: number) {
      const input = world.input?.xr;
      const pad = input?.gamepads?.[other];
      const isHand = !pad || !!input?.getPrimaryInputSource?.(other)?.hand;
      const down = isHand ? !!input?.getSelectState?.(other)?.active : !!(pad?.getButtonPressed('xr-standard-squeeze') || pad?.getButtonPressed('xr-standard-trigger'));
      bowObj.getWorldPosition(bowPos);
      world.player.gripSpaces[other].getWorldPosition(handPos);
      // v76: 0.3 m (was 0.2): round 22 archery judge reached for the string three times and never started a draw.
      if (!drawing && down && handPos.distanceTo(bowPos) < 0.3) {
        drawing = true;
        usePinch(other);
      }
      if (drawing) {
        draw = Math.min(1, handPos.distanceTo(bowPos) / fullDraw);
        placeString(bowObj.worldToLocal(handPos.clone()));
        if (!down) {
          drawing = false;
          placeString(null);
          if (draw > 0.15) {
            dir.subVectors(bowPos, handPos).normalize();
            const arrow = makeArrow();
            arrow.position.copy(bowPos);
            arrow.lookAt(bowPos.clone().add(dir));
            arrow.rotateY(Math.PI);
            world.scene.add(arrow);
            arrowsLive.push({ mesh: arrow, vel: dir.clone().multiplyScalar(maxSpeed * draw), age: 0, stuck: false });
            opts.onShoot?.(draw);
          }
          draw = 0;
        }
      }
      for (let i = arrowsLive.length - 1; i >= 0; i--) {
        const a = arrowsLive[i];
        a.age += delta;
        if (a.age > 8) {
          a.mesh.removeFromParent();
          arrowsLive.splice(i, 1);
          continue;
        }
        if (a.stuck) continue;
        a.vel.y -= gravity * delta;
        const step = a.vel.length() * delta;
        if (step <= 0) continue;
        const from = a.mesh.position.clone();
        const d = a.vel.clone().normalize();
        let hit: BowHit | null = null;
        if (opts.hitTest) hit = opts.hitTest(from, d, step);
        else if (opts.targets?.length) {
          caster.set(from, d);
          caster.far = step;
          const h = caster.intersectObjects(opts.targets, true)[0];
          if (h) hit = { point: h.point, object: h.object };
        }
        if (hit) {
          a.mesh.position.copy(hit.point).addScaledVector(d, -0.3); // the head is buried, the shaft sticks out
          a.stuck = true;
          opts.onHit?.(hit);
          continue;
        }
        a.mesh.position.addScaledVector(a.vel, delta);
        a.mesh.lookAt(a.mesh.position.clone().sub(d));
        if (a.mesh.position.y < 0) a.stuck = true;
      }
    },
  };
  bows.add(impl);
  claimHand(hand, impl); // the bow hand
  return {
    bow: bowObj,
    get draw() { return draw; },
    get arrows() { return arrowsLive.filter((a) => !a.stuck).length; },
  };
}


// ---------------------------------------------------------------------------
// dwellOver: hold a tool over a target until a step completes (pour, warm, spray, scan)
// ---------------------------------------------------------------------------

export interface DwellOptions {
  /** How far below the target's origin the tool may be and still count (m, default 0.12): a bar laid in the coals or a cup set into a basin sits a little below the target's centre (round 18 forge: dy >= -0.02 never counted). */
  below?: number;
  /** Horizontal distance from the target centre that counts as "over" (meters). Default 0.3 (0.08 with `touch`).
   * Pass the VISIBLE thing as the target (the glowing marker, the asset part via getAnchor), not a separate Group at
   * hand-typed coordinates: round 26 bike repair put the chain target 15 cm from the glowing chain ring and holding
   * the oil can over the ring never counted. */
  radius?: number;
  /** Allowed height above the target (meters). Default 0.4. Below the target never counts. */
  height?: number;
  /** Seconds of dwell to fill the progress to 1. Default 2. */
  seconds?: number;
  /** Only counts while this returns true (e.g. the right step is active, or the tool is held). */
  when?: () => boolean;
  /** Progress lost per second while not over the target (0 = keep progress). Default 0. */
  decay?: number;
  /**
   * Touch mode for drills, screwdrivers, welders, stamps, scanners on walls: counts while the tool tip is within
   * `radius` of the target in any direction (default radius 0.06 in this mode), instead of hovering above it.
   */
  touch?: boolean;
  /** Optional tilt requirement for pouring: the tool's forward (-Z) axis must point at least this many degrees below horizontal. */
  tiltDegrees?: number;
  /** Called every frame while over the target with progress 0..1. */
  onTick?: (progress: number) => void;
  /** Called when the tool starts / stops being over the target. */
  onEnter?: () => void;
  onLeave?: (progress: number) => void;
  /** Called ONCE when progress reaches 1. The step completes here; it never waits for a release event. */
  onDone?: () => void;
}

export interface Dwell {
  readonly progress: number;
  readonly over: boolean;
  readonly done: boolean;
  /** Start again from 0 (for the next round or step). */
  reset(): void;
  dispose(): void;
}

interface DwellImpl {
  world: World;
  update(delta: number): void;
}
const dwells = new Set<DwellImpl>();
const dwTool = new Vector3();
const dwTarget = new Vector3();
const dwDown = new Vector3();

/**
 * Fill a progress meter while `tool` (a Pickable, a HeldTool or any Object3D) is held over `target`, and finish the step
 * on its own when the meter is full. Use this for pour / warm / spray / water / scan steps instead of pointerdown +
 * pointerup: in XR a release often never reaches the object (the ray or the hand has moved off it), so a step that only
 * completes "on release" gets stuck (v58 tea ceremony: the warming bar reached 100% and never advanced).
 */
export function dwellOver(
  world: World,
  tool: Object3D | Pickable | HeldTool,
  target: Object3D,
  opts: DwellOptions = {},
): Dwell {
  // touch: 8 cm (was 6): r27 watch repair tweezers on a gear socket never registered in either rep.
  const radius = opts.radius ?? (opts.touch ? 0.08 : 0.3);
  const height = opts.height ?? 0.4;
  // Height counts from the target's TOP, not its origin (usually its base): round 28 wine cellar held the bottle
  // over a 15 cm glass with the spout 0.43 m above the glass base and never poured. Measured once, lazily.
  let targetTop = -1;
  const seconds = Math.max(0.05, opts.seconds ?? 2);
  const toolObj = (): Object3D =>
    (tool as Pickable).object ?? (tool as unknown as { object?: Object3D }).object ?? (tool as Object3D);
  let progress = 0;
  let over = false;
  let done = false;
  const impl: DwellImpl = {
    world,
    update(delta) {
      if (done) return;
      const obj = toolObj();
      let isOver = false;
      if (obj && (!opts.when || opts.when())) {
        const tip = (tool as unknown as { tipPosition?: Vector3 }).tipPosition
          ?? ((tool as Pickable).tool ? (tool as Pickable).tool!.tipPosition : undefined);
        if (opts.touch && tip && tip.lengthSq() > 0) dwTool.copy(tip);
        else {
          // Pour from where the liquid leaves: a library asset's spout/mouth/tip anchor, not the bottle's base.
          // Round 17 cocktail: a tilted bottle held with its spout over the shaker never counted, because its origin
          // (the base) sat 0.2 m to the side. Fall back to the object origin.
          const parts = obj.userData?.parts as Record<string, Object3D> | undefined;
          const a = parts?.spout ?? parts?.mouth ?? parts?.tip ?? obj.getObjectByName('spout') ?? obj.getObjectByName('mouth');
          if (a) a.getWorldPosition(dwTool);
          else obj.getWorldPosition(dwTool);
        }
        target.getWorldPosition(dwTarget);
        const dx = dwTool.x - dwTarget.x;
        const dz = dwTool.z - dwTarget.z;
        const dy = dwTool.y - dwTarget.y;
        if (targetTop < 0 && !opts.touch) {
          const box = new Box3().setFromObject(target);
          targetTop = box.isEmpty() ? 0 : Math.max(0, Math.min(0.6, box.max.y - dwTarget.y));
        }
        isOver = opts.touch
          ? dx * dx + dy * dy + dz * dz <= radius * radius
          : dx * dx + dz * dz <= radius * radius && dy >= -(opts.below ?? 0.12) && dy <= height + Math.max(0, targetTop);
        if (isOver && opts.tiltDegrees) {
          dwDown.set(0, 0, -1).transformDirection(obj.matrixWorld);
          const angle = (Math.asin(Math.max(-1, Math.min(1, -dwDown.y))) * 180) / Math.PI;
          isOver = angle >= opts.tiltDegrees;
        }
      }
      if (isOver && !over) opts.onEnter?.();
      if (!isOver && over) opts.onLeave?.(progress);
      over = isOver;
      if (isOver) {
        progress = Math.min(1, progress + delta / seconds);
        opts.onTick?.(progress);
        if (progress >= 1) {
          done = true;
          over = false;
          opts.onDone?.();
        }
      } else if (opts.decay) {
        progress = Math.max(0, progress - opts.decay * delta);
      }
    },
  };
  dwells.add(impl);
  ensureSystem(world);
  return {
    get progress() { return progress; },
    get over() { return over; },
    get done() { return done; },
    reset() { progress = 0; over = false; done = false; },
    dispose() { dwells.delete(impl); },
  };
}
/** Alias of `dwellOver` for pouring. */
export const pourOver = dwellOver;

export class HeldSystem extends createSystem({}) {
  update(delta: number): void {
    if (sizeChecks.length) runSizeChecks();
    // Tools first: a release detected by a pickable this frame must see this frame's motion in the throw velocity.
    // Real frame time: velocities must match the actual motion between frames.
    for (const tool of [...tools]) tool.update(delta);
    // A hand that held something at the start of the frame does not pick this frame (a toggle-mode press drops only).
    const busy = (['right', 'left'] as HandSide[]).filter((h) => heldIn(h));
    toggleDrops.clear();
    for (const p of pickables) if (p.world === this.world) p.update();
    updateLevers(this.world);
    updateRods(this.world, delta);
    for (const g of grabbers) if (g.world === this.world) g.update(delta);
    for (const c of climbs) if (c.world === this.world) c.update(delta);
    for (const w of wheels) if (w.world === this.world) w.update(delta);
    for (const b of bows) if (b.world === this.world) b.update(delta);
    for (const d of [...dwells]) if (d.world === this.world) d.update(delta);
    updatePressables(this.world, delta);
    // New picks: one press picks only the best-matching pickable (nearest near grab, else nearest ray hit).
    if (!this.world.renderer.xr.isPresenting) return;
    const input = this.world.input.xr;
    for (const hand of ['right', 'left'] as HandSide[]) {
      if (heldIn(hand)) continue;
      // A hand busy at the start of the frame picks only when its press just dropped a toggle-mode tool, and then
      // only a near grab of something else (swap); a toggle press elsewhere still just drops.
      const dropped = busy.includes(hand) ? toggleDrops.get(hand) : undefined;
      if (busy.includes(hand) && !dropped) continue;
      const pad = input.gamepads[hand];
      const isHand = !pad || !!input.getPrimaryInputSource(hand)?.hand;
      // A tracked hand grabs with a pinch (select); a controller with squeeze, or the trigger while pointing.
      const squeeze = isHand ? input.getSelectState(hand).start : pad!.getButtonDown('xr-standard-squeeze');
      const trigger = !isHand && pad!.getButtonDown('xr-standard-trigger');
      if (!squeeze && !trigger) continue;
      let best: PickableImpl | null = null;
      let bestScore = Infinity;
      for (const p of pickables) {
        if (p.world !== this.world) continue;
        if (p === dropped) continue;
        const score = p.candidate(hand, squeeze, trigger);
        if (dropped && (score === null || score >= 1000)) continue; // swap only into a near grab, never a ray pick
        if (score !== null && score < bestScore) {
          best = p;
          bestScore = score;
        }
      }
      // A ray pick behind a pressable the ray hits first: the press is the pressable's.
      if (best && bestScore >= 1000 && pressableInFront(this.world, hand, bestScore - 1000)) continue;
      best?.pickFor(hand, squeeze);
    }
    pressPressables(this.world);
  }
}
