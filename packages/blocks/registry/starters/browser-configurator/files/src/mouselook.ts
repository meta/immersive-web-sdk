/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Desktop camera with two modes (src/game.ts picks one with CONFIG.camera):
 *
 * - 'orbit' (default, product viewers): the camera circles a target point,
 *   the product's centre. Left-drag (or one-finger touch drag) anywhere that
 *   is not a button, swatch, panel or grabbable turns the view (yaw + clamped
 *   pitch); the mouse wheel, trackpad pinch and two-finger touch pinch zoom
 *   between a min and max distance, all with smooth damping. A press that
 *   moves less than a few pixels stays a click, so buttons and swatches keep
 *   working. After a few idle seconds the view slowly turns by itself until
 *   the next input. WASD walking is switched off in this mode.
 * - 'walk' (showrooms): WASD/arrows walk (the locomotion feature); hold the
 *   right mouse button (pointer lock where the browser grants it) or
 *   left-drag the background to look around from eye height. Yaw turns the
 *   whole player so WASD walks where you look; pitch tilts only the camera.
 *
 * resetView() returns to the start view in both modes. In an XR session the
 * headset drives the camera, so this system steps aside until the session
 * ends, then the desktop view resumes.
 */

import { Box3, createSystem, Entity, LocomotionSystem, Object3D, Pressed, Sphere, Vector3 } from '@iwsdk/core';
import { CameraSettings, CameraView } from './components.js';

export type CameraMode = 'orbit' | 'walk';

/** Orbit settings; target and distances left undefined are derived by frame(). */
export interface OrbitSettings {
  /** World point the camera circles (the product's centre). */
  target?: [number, number, number];
  /** Start distance from the target in metres. */
  distance?: number;
  minDistance?: number;
  maxDistance?: number;
  /** Start angle around the target; 0 = in front of the product (+Z side) looking towards -Z. */
  yawDeg?: number;
  /** Start elevation above the target (degrees). */
  pitchDeg?: number;
  minPitchDeg?: number;
  maxPitchDeg?: number;
  /** Idle auto-rotate speed (degrees per second); 0 turns it off. */
  autoRotateDegPerSec?: number;
  /** Seconds without input before auto-rotate starts. */
  autoRotateAfterSec?: number;
}

const DEG = Math.PI / 180;
/** Movement (px) that turns a press into a drag; below it the press stays a click. */
const DRAG_THRESHOLD_PX = 5;
/** Higher is snappier: each frame the camera covers 1 - e^(-DAMPING * dt) of the gap. */
const DAMPING = 10;
/** Share of the view (the narrower of vertical and horizontal) the framed object's bounding sphere fills. */
const FRAME_FILL = 0.62;
const WHEEL_ZOOM_PER_PX = 0.0015;
const PINCH_ZOOM_PER_PX = 0.01;
const LEFT_BUTTON = 0;
const RIGHT_BUTTON = 2;

// Walk mode.
const EYE_HEIGHT = 1.6;
const WALK_RADIANS_PER_PIXEL = 0.0025;
const WALK_START_PITCH = -0.15;
const WALK_PITCH_LIMIT = Math.PI / 2 - 0.01;

const DEFAULTS: Required<OrbitSettings> = {
  target: [0, 1.2, -2.3],
  distance: 1.4,
  minDistance: 0.7,
  maxDistance: 4,
  yawDeg: 0,
  pitchDeg: 12,
  minPitchDeg: 0,
  maxPitchDeg: 75,
  autoRotateDegPerSec: 6,
  autoRotateAfterSec: 6,
};

/** Fields kept in components, so a reloaded system goes on with the same view. */
const SETTING_KEYS = [
  'distance',
  'minDistance',
  'maxDistance',
  'yawDeg',
  'pitchDeg',
  'minPitchDeg',
  'maxPitchDeg',
  'autoRotateDegPerSec',
  'autoRotateAfterSec',
] as const;
const VIEW_KEYS = ['yawGoal', 'pitchGoal', 'distanceGoal', 'yaw', 'pitch', 'distance', 'walkPitch', 'idleSeconds'] as const;

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

export class DesktopCameraSystem extends createSystem({
  pressed: { required: [Pressed] },
  cameras: { required: [CameraSettings, CameraView] },
}) {
  /** Holds CameraSettings and CameraView. */
  private store!: Entity;
  private mode: CameraMode = 'orbit';
  private settings: Required<OrbitSettings> = { ...DEFAULTS, target: [...DEFAULTS.target] };
  private readonly target = new Vector3();
  /** Goal values (input writes these) and current values (eased towards the goals). */
  private yawGoal = 0;
  private pitchGoal = 0;
  private distanceGoal = 1;
  private yaw = 0;
  private pitch = 0;
  private distance = 1;
  private idleSeconds = 0;

  /** Left/touch press waiting to become a drag, or the active drag. */
  private pointerId = -1;
  private startX = 0;
  private startY = 0;
  private lastX = 0;
  private lastY = 0;
  private dragging = false;
  /** performance.now() of the last left/touch press and of the last canvas-pointer hit on a ray target. */
  private pressAt = -Infinity;
  private targetHitAt = -Infinity;
  /** Touch points for two-finger pinch. */
  private readonly touches = new Map<number, { x: number; y: number }>();
  private pinchDistance = 0;
  /** Walk mode: right button held (drag-look also works where pointer lock is refused). */
  private rightLook = false;
  private locked = false;
  private walkPitch = WALK_START_PITCH;
  /** Walking key bindings taken away by orbit mode. */
  private removedBindings: ReturnType<typeof this.input.actions.getBindings> = [];

  private readonly tmpWorld = new Vector3();
  private readonly tmpBox = new Box3();
  private readonly tmpSphere = new Sphere();

  init(): void {
    const store = this.queries.cameras.entities.values().next().value;
    if (store) {
      // Reloaded: the view stays where the player turned it.
      this.store = store;
      this.load();
      this.setWalkControls(this.mode === 'walk');
    } else {
      this.store = this.world.createEntity();
      this.store.addComponent(CameraSettings).addComponent(CameraView);
      this.setWalkControls(false);
      this.applySettings();
      this.snap();
    }

    const canvas = this.renderer.domElement as HTMLCanvasElement;
    // Touch drags must reach us instead of scrolling or zooming the page.
    const touchAction = canvas.style.touchAction;
    canvas.style.touchAction = 'none';
    const presenting = () => this.renderer.xr.isPresenting;

    const onPointerDown = (event: PointerEvent) => {
      if (presenting()) return;
      this.idleSeconds = 0;
      if (event.pointerType === 'touch') {
        this.touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (this.touches.size === 2) {
          // Second finger: pinch zoom instead of turning.
          this.endDrag();
          this.pinchDistance = this.touchSpread();
          return;
        }
      }
      if (event.button === RIGHT_BUTTON && this.mode === 'walk') {
        event.preventDefault();
        this.rightLook = true;
        // Best effort: some contexts reject pointer lock (promise in newer browsers).
        Promise.resolve(canvas.requestPointerLock() as unknown).catch(() => {});
        return;
      }
      if (event.button !== LEFT_BUTTON || this.pointerId !== -1) return;
      this.pressAt = performance.now();
      this.pointerId = event.pointerId;
      this.startX = this.lastX = event.clientX;
      this.startY = this.lastY = event.clientY;
      this.dragging = false;
    };

    // Window-level: a drag keeps working when the pointer leaves the canvas.
    const onPointerMove = (event: PointerEvent) => {
      if (presenting()) return;
      if (event.pointerType === 'touch' && this.touches.has(event.pointerId)) {
        this.touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (this.touches.size >= 2) {
          const spread = this.touchSpread();
          if (this.pinchDistance > 0 && spread > 0) this.zoom(this.pinchDistance / spread);
          this.pinchDistance = spread;
          return;
        }
      }
      if (this.mode === 'walk' && (this.rightLook || this.locked)) {
        // A release outside the window never sends pointerup: trust the button state.
        if (!this.locked && (event.buttons & 2) === 0) this.rightLook = false;
        else this.look(event.movementX, event.movementY);
        return;
      }
      if (event.pointerId !== this.pointerId) return;
      if (!this.dragging) {
        const moved = Math.hypot(event.clientX - this.startX, event.clientY - this.startY);
        if (moved < DRAG_THRESHOLD_PX) return;
        // The press landed on a button, swatch, panel or grabbable: a click or a grab, not a turn.
        if (this.pressHitTarget() || this.queries.pressed.entities.size > 0) {
          this.pointerId = -1;
          return;
        }
        this.dragging = true;
      }
      const dx = event.clientX - this.lastX;
      const dy = event.clientY - this.lastY;
      this.lastX = event.clientX;
      this.lastY = event.clientY;
      if (this.mode === 'orbit') this.orbit(dx, dy);
      else this.look(dx, dy);
    };

    const onPointerUp = (event: PointerEvent) => {
      this.touches.delete(event.pointerId);
      if (this.touches.size < 2) this.pinchDistance = 0;
      if (event.button === RIGHT_BUTTON) {
        this.rightLook = false;
        if (this.locked) document.exitPointerLock();
      }
      if (event.pointerId === this.pointerId) this.endDrag();
    };
    // The canvas pointer (@pmndrs/pointer-events) only hits ray targets: world and screen-space
    // UIKit panels, swatches, grabbables. Their pointerdown bubbles up the object tree, and
    // screen-space panels hang under the camera, so listen on both roots. It fires within the
    // same DOM pointerdown as onPointerDown (before or after it), hence the timestamps.
    const onTargetPointerDown = () => {
      if (!presenting()) this.targetHitAt = performance.now();
    };
    type PointerTarget = { addEventListener(t: string, f: () => void): void; removeEventListener(t: string, f: () => void): void };
    const roots = [this.scene, this.camera] as unknown as PointerTarget[];
    for (const root of roots) root.addEventListener('pointerdown', onTargetPointerDown);

    const onWheel = (event: WheelEvent) => {
      if (presenting() || this.mode !== 'orbit') return;
      event.preventDefault();
      const px = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaMode === 2 ? event.deltaY * 400 : event.deltaY;
      // Trackpad pinch arrives as a wheel event with ctrlKey set (Chrome, Edge, Firefox).
      this.zoom(Math.exp(px * (event.ctrlKey ? PINCH_ZOOM_PER_PX : WHEEL_ZOOM_PER_PX)));
    };
    // Safari trackpad pinch.
    let gestureScale = 1;
    const onGestureStart = (event: Event) => {
      event.preventDefault();
      gestureScale = 1;
    };
    const onGestureChange = (event: Event) => {
      event.preventDefault();
      const scale = (event as Event & { scale?: number }).scale ?? 1;
      if (this.mode === 'orbit' && scale > 0) this.zoom(gestureScale / scale);
      gestureScale = scale;
    };
    const onKeyDown = () => {
      this.idleSeconds = 0;
    };
    const onContextMenu = (event: MouseEvent) => event.preventDefault();
    const onPointerLockChange = () => {
      this.locked = document.pointerLockElement === canvas;
    };
    const onSessionStart = () => {
      if (this.locked) document.exitPointerLock();
      this.endDrag();
      this.touches.clear();
      this.rightLook = false;
    };
    // Back from the headset: the desktop view resumes where it was.
    const onSessionEnd = () => {
      this.idleSeconds = 0;
      this.snap();
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('gesturestart', onGestureStart);
    canvas.addEventListener('gesturechange', onGestureChange);
    canvas.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    this.renderer.xr.addEventListener('sessionstart', onSessionStart);
    this.renderer.xr.addEventListener('sessionend', onSessionEnd);

    this.cleanupFuncs.push(() => {
      canvas.style.touchAction = touchAction;
      this.input.actions.addBindings(this.removedBindings);
      for (const root of roots) root.removeEventListener('pointerdown', onTargetPointerDown);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('gesturestart', onGestureStart);
      canvas.removeEventListener('gesturechange', onGestureChange);
      canvas.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      this.renderer.xr.removeEventListener('sessionstart', onSessionStart);
      this.renderer.xr.removeEventListener('sessionend', onSessionEnd);
      if (document.pointerLockElement === canvas) document.exitPointerLock();
    });
  }

  private load(): void {
    this.mode = this.store.getValue(CameraSettings, 'mode') as CameraMode;
    for (const key of SETTING_KEYS) this.settings[key] = this.store.getValue(CameraSettings, key)!;
    this.settings.target = [...this.store.getVectorView(CameraSettings, 'target')] as [number, number, number];
    this.target.fromArray(this.settings.target);
    for (const key of VIEW_KEYS) this[key] = this.store.getValue(CameraView, key)!;
  }

  private saveSettings(): void {
    this.store.setValue(CameraSettings, 'mode', this.mode);
    for (const key of SETTING_KEYS) this.store.setValue(CameraSettings, key, this.settings[key]);
    this.store.getVectorView(CameraSettings, 'target').set(this.settings.target);
  }

  private saveView(): void {
    for (const key of VIEW_KEYS) this.store.setValue(CameraView, key, this[key]);
  }

  get cameraMode(): CameraMode {
    return this.mode;
  }

  /** Pick the mode and orbit settings (src/game.ts passes CONFIG). */
  configure(mode: CameraMode, settings: OrbitSettings = {}): void {
    this.mode = mode;
    const s = this.settings as unknown as Record<string, unknown>;
    for (const [key, value] of Object.entries(settings)) {
      if (value !== undefined && value !== null) s[key] = value;
    }
    this.setWalkControls(mode === 'walk');
    this.applySettings();
    this.snap();
  }

  /**
   * Aim the orbit at an object: target = centre of its bounds, start distance so it
   * fills a good part of the view, min/max distance around that. Settings in
   * `explicit` (CONFIG values that are set) are kept.
   */
  frame(object: Object3D, explicit: OrbitSettings = {}): void {
    object.updateWorldMatrix(true, true);
    this.tmpBox.setFromObject(object);
    if (this.tmpBox.isEmpty()) return;
    const sphere = this.tmpBox.getBoundingSphere(this.tmpSphere);
    const halfV = (this.camera.fov * DEG) / 2;
    const halfH = Math.atan(Math.tan(halfV) * Math.max(this.camera.aspect, 0.5));
    const fit = sphere.radius / Math.sin(Math.min(halfV, halfH)) / FRAME_FILL;
    const s = this.settings;
    if (!explicit.target) s.target = sphere.center.toArray() as [number, number, number];
    if (explicit.distance == null) s.distance = fit;
    if (explicit.minDistance == null) s.minDistance = Math.min(s.distance, Math.max(sphere.radius * 1.8, 0.3));
    if (explicit.maxDistance == null) s.maxDistance = s.distance * 3;
    this.applySettings();
    this.snap();
  }

  /** Back to the start view (eased in orbit mode). */
  resetView(): void {
    this.idleSeconds = 0;
    if (this.mode === 'walk') {
      // The locomotor owns the player position: teleport through it.
      const locomotion = this.world.getSystem(LocomotionSystem);
      if (locomotion) locomotion.setPlayerPosition(this.tmpWorld.set(0, 0, 0));
      else this.player.position.set(0, 0, 0);
      this.player.rotation.set(0, 0, 0);
      this.walkPitch = WALK_START_PITCH;
      this.applyWalk();
      return;
    }
    this.applySettings();
    // Take the short way round.
    this.yaw -= Math.round((this.yaw - this.yawGoal) / (Math.PI * 2)) * Math.PI * 2;
    this.saveView();
  }

  /** Turn the orbit by a drag in pixels (also a test hook). */
  orbit(dx: number, dy: number): void {
    // A drag across the canvas height turns the view 270 degrees.
    const radiansPerPixel = (Math.PI * 1.5) / Math.max(300, this.renderer.domElement.clientHeight || 600);
    this.idleSeconds = 0;
    this.yawGoal -= dx * radiansPerPixel;
    this.pitchGoal = clamp(
      this.pitchGoal + dy * radiansPerPixel,
      this.settings.minPitchDeg * DEG,
      this.settings.maxPitchDeg * DEG,
    );
    this.saveView();
  }

  /** Multiply the orbit distance (factor < 1 zooms in; also a test hook). */
  zoom(factor: number): void {
    if (!Number.isFinite(factor) || factor <= 0) return;
    this.idleSeconds = 0;
    this.distanceGoal = clamp(this.distanceGoal * factor, this.settings.minDistance, this.settings.maxDistance);
    this.saveView();
  }

  /** Walk mode: turn by a mouse movement in pixels (also a test hook). */
  look(dx: number, dy: number): void {
    this.player.rotateY(-dx * WALK_RADIANS_PER_PIXEL);
    this.walkPitch = clamp(this.walkPitch - dy * WALK_RADIANS_PER_PIXEL, -WALK_PITCH_LIMIT, WALK_PITCH_LIMIT);
    this.applyWalk();
  }

  /** Camera numbers for tests and debugging. */
  state() {
    const r = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
    const orbit = this.mode === 'orbit';
    return {
      mode: this.mode,
      yawDeg: r((orbit ? this.yaw : this.player.rotation.y) / DEG, 1),
      pitchDeg: r((orbit ? this.pitch : this.walkPitch) / DEG, 1),
      distance: r(this.distance),
      goal: { yawDeg: r(this.yawGoal / DEG, 1), pitchDeg: r(this.pitchGoal / DEG, 1), distance: r(this.distanceGoal) },
      target: this.target.toArray().map((v) => r(v)),
      limits: { minDistance: r(this.settings.minDistance), maxDistance: r(this.settings.maxDistance) },
      dragging: this.dragging,
      autoRotating: this.autoRotating(),
      cameraWorld: this.camera.getWorldPosition(new Vector3()).toArray().map((v) => r(v)),
    };
  }

  update(delta: number): void {
    if (this.renderer.xr.isPresenting || this.mode !== 'orbit') return;
    const dt = Math.min(delta, 0.1);
    if (this.pointerId === -1 && this.touches.size === 0) this.idleSeconds += dt;
    if (this.autoRotating()) this.yawGoal += this.settings.autoRotateDegPerSec * DEG * dt;
    const k = 1 - Math.exp(-DAMPING * dt);
    this.yaw += (this.yawGoal - this.yaw) * k;
    this.pitch += (this.pitchGoal - this.pitch) * k;
    this.distance += (this.distanceGoal - this.distance) * k;
    this.saveView();
    this.applyOrbit();
  }

  private autoRotating(): boolean {
    const s = this.settings;
    return (
      this.mode === 'orbit' &&
      s.autoRotateDegPerSec !== 0 &&
      s.autoRotateAfterSec > 0 &&
      this.idleSeconds > s.autoRotateAfterSec
    );
  }

  private applySettings(): void {
    const s = this.settings;
    s.minDistance = Math.max(0.05, Math.min(s.minDistance, s.maxDistance));
    s.distance = clamp(s.distance, s.minDistance, s.maxDistance);
    this.saveSettings();
    this.target.fromArray(this.store.getVectorView(CameraSettings, 'target'));
    this.yawGoal = s.yawDeg * DEG;
    this.pitchGoal = clamp(s.pitchDeg * DEG, s.minPitchDeg * DEG, s.maxPitchDeg * DEG);
    this.distanceGoal = s.distance;
  }

  /** Jump straight to the goal view (no easing). */
  private snap(): void {
    this.yaw = this.yawGoal;
    this.pitch = this.pitchGoal;
    this.distance = this.distanceGoal;
    this.saveView();
    if (this.mode === 'orbit') this.applyOrbit();
    else this.applyWalk();
  }

  /** The current press landed on a ray target (same DOM event, so within a few ms). */
  private pressHitTarget(): boolean {
    return Math.abs(this.targetHitAt - this.pressAt) < 50;
  }

  private endDrag(): void {
    this.pointerId = -1;
    this.dragging = false;
  }

  private touchSpread(): number {
    const [a, b] = [...this.touches.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  /** WASD/arrows/gamepad walking only in walk mode (XR thumbsticks stay bound). */
  private setWalkControls(on: boolean): void {
    const actions = this.world.input.actions;
    if (on) {
      actions.enableDefaultBindings('browser-first-person');
      this.removedBindings = [];
      return;
    }
    for (const binding of actions.getBindings()) {
      if (binding.source !== 'keyboard' && binding.source !== 'browserGamepad') continue;
      actions.removeBinding(binding);
      this.removedBindings.push(binding);
    }
  }

  private applyOrbit(): void {
    if (this.renderer.xr.isPresenting) return;
    const cosPitch = Math.cos(this.pitch);
    this.tmpWorld.set(
      this.target.x + Math.sin(this.yaw) * cosPitch * this.distance,
      this.target.y + Math.sin(this.pitch) * this.distance,
      this.target.z + Math.cos(this.yaw) * cosPitch * this.distance,
    );
    const parent = this.camera.parent;
    if (parent) {
      parent.updateWorldMatrix(true, false);
      parent.worldToLocal(this.tmpWorld);
    }
    this.camera.position.copy(this.tmpWorld);
    this.camera.lookAt(this.target);
  }

  private applyWalk(): void {
    this.saveView();
    if (this.renderer.xr.isPresenting) return;
    this.camera.position.set(0, EYE_HEIGHT, 0);
    this.camera.rotation.set(this.walkPitch, 0, 0);
  }
}
