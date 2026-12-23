/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The spawn beacon and the room panel.
 *
 * The beacon is a scene node (tag `play_center`) with XRAnchor, so it stays
 * put in your real room, and DistanceGrabbable, so you can point at it and
 * drag it somewhere else. Critters prefer real surfaces within
 * CONFIG.playArea.radius of it, and the virtual room (no scan yet) is a ring
 * around it. "Place beacon" drops it on the floor in front of you with a
 * WebXR hit test (falls back to 1.2 m ahead when hit-test is unavailable).
 *
 * The room panel (`room-panel` node) shows what the room scan found and holds
 * the "Show room scan" toggle; it hides during rounds like the game menu.
 */

import {
  createSystem,
  type Entity,
  Grabbed,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  Quaternion,
  RingGeometry,
  type UIKit,
  type UIKitMLAsset,
  Vector3,
  VisibilityState,
  XRAnchor,
} from '@iwsdk/core';
import { game } from './blocks/game-state/game-state.js';
import { exposeDebug } from './blocks/kit/debug.js';
import { on } from './blocks/kit/events.js';
import { playCue } from './blocks/kit/sfx.js';
import { firstTagged } from './blocks/kit/tags.js';
import { RoomSpawnSystem } from './blocks/room-spawns/room-spawns.js';
import { addSpawnPointProvider, collectSpawnPoints, type SpawnPoint } from './blocks/spawner/spawner.js';
import { BEACON_COLOR } from './beacon.js';
import { RoomScanSystem } from './room-scan.js';

export interface PlayAreaOptions {
  /** Real-surface spawns prefer points within this many meters (horizontal) of the beacon. */
  radius: number;
  /** Radius of the virtual ring around the beacon used when no surfaces are scanned. */
  fallbackRadius: number;
  /** Seconds without scanned surfaces before the virtual ring kicks in. */
  fallbackAfter: number;
  /** Height band of virtual-ring spawns, meters above the floor. */
  height: [number, number];
}

const options: PlayAreaOptions = {
  radius: 3,
  fallbackRadius: 1.3,
  fallbackAfter: 2.5,
  height: [0.8, 1.8],
};

export function configurePlayArea(next: Partial<PlayAreaOptions>): void {
  Object.assign(options, next);
}

export const PLAY_CENTER_TAG = 'play_center';
const PANEL_NODE = 'room-panel';

/** The beacon entity, if the scene has one. */
export function beaconEntity(): Entity | undefined {
  return firstTagged(PLAY_CENTER_TAG);
}

/** World position of the beacon (the play area centre), or null without one. */
export function playAreaCenter(out = new Vector3()): Vector3 | null {
  const object = beaconEntity()?.object3D;
  if (!object) return null;
  return object.getWorldPosition(out);
}

let headRef: Object3D | null = null;
const tmpHead = new Vector3();
const tmpForward = new Vector3();

function flatDistance(a: Vector3, b: Vector3): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/**
 * Call from a prefab's setup(): when a real-surface spawn landed far from the
 * beacon, move it to a surface point near the beacon (in view when possible).
 */
export function rehomeSpawn(entity: Entity, point: SpawnPoint): void {
  const object = entity.object3D;
  const center = playAreaCenter();
  if (!object || !center || point.surface === 'virtual') return;
  if (flatDistance(point.position, center) <= options.radius) return;
  const near = collectSpawnPoints().filter(
    (p) => p.surface !== 'virtual' && flatDistance(p.position, center) <= options.radius,
  );
  if (near.length === 0) return;
  let pool = near;
  if (headRef) {
    headRef.getWorldPosition(tmpHead);
    headRef.getWorldDirection(tmpForward).negate();
    tmpForward.y = 0;
    tmpForward.normalize();
    const inView = near.filter((p) => {
      const to = p.position.clone().sub(tmpHead);
      to.y = 0;
      return to.lengthSq() > 0 && to.normalize().dot(tmpForward) > 0.34;
    });
    if (inView.length > 0) pool = inView;
  }
  const chosen = pool[Math.floor(Math.random() * pool.length)];
  object.position.copy(chosen.position);
  if (chosen.quaternion) object.quaternion.copy(chosen.quaternion);
}

function show(object: Object3D | undefined, visible: boolean): void {
  if (!object) return;
  // Same trick as the hud block: hidden panels are scaled away so they stop taking rays.
  const original = (object.userData.roomPanelScale ??= object.scale.x) as number;
  object.visible = visible;
  object.scale.setScalar(visible ? original : 0.0001);
}

/** Seconds without scanned surfaces, kept outside the system so a reload does not start the wait again. */
let noSurfaceTime = 0;

export class PlayAreaSystem extends createSystem({}) {
  private panel?: UIKitMLAsset;
  private wired = false;
  private texts = new Map<string, string>();
  private refresh = 0;
  private wasGrabbed = false;
  private message = '';
  private messageTime = 0;
  /** Hit test state: 'off' outside XR, 'pending', 'on' or 'unavailable'. */
  private hitTest: 'off' | 'pending' | 'on' | 'unavailable' = 'off';
  private hitSource?: XRHitTestSource;
  private stopFrames?: () => void;
  private floorHit = new Vector3();
  private floorHitTime = -Infinity;
  private floorY = 0;
  private clock = 0;
  private reticle!: Mesh<RingGeometry, MeshBasicMaterial>;
  private matrix = new Matrix4();
  private lastPhase = '';

  init(): void {
    headRef = this.player.head;
    this.reticle = new Mesh(
      new RingGeometry(0.11, 0.14, 40),
      new MeshBasicMaterial({ color: BEACON_COLOR, transparent: true, opacity: 0.7, depthWrite: false }),
    );
    this.reticle.rotation.x = -Math.PI / 2;
    this.reticle.visible = false;
    this.reticle.raycast = () => {};
    this.scene.add(this.reticle);

    // The hit-test source starts from update() once a session is live.
    const xr = this.renderer.xr;
    const onEnd = () => this.stopHitTest();
    xr.addEventListener('sessionend', onEnd);
    this.cleanupFuncs.push(
      () => xr.removeEventListener('sessionend', onEnd),
      () => this.stopHitTest(),
      () => {
        this.reticle.removeFromParent();
        this.reticle.geometry.dispose();
        this.reticle.material.dispose();
      },
      addSpawnPointProvider(() => this.virtualRing()),
      on('phase', ({ phase }) => {
        if (phase === 'playing') this.say('');
      }),
    );

    exposeDebug('room', {
      /** Turn "Show room scan" on or off. */
      showScan: (value = true) => this.setScan(value),
      /** Drop the beacon via hit test (or 1.2 m ahead). Returns 'hit-test' or 'fallback'. */
      placeBeacon: () => this.placeBeacon(),
      /** Move the beacon to a world position [x, y, z]. */
      moveBeacon: (p: [number, number, number]) => this.moveBeacon(new Vector3(...p)),
      state: () => this.state(),
    });
  }

  private scan(): RoomScanSystem | undefined {
    return this.world.getSystem(RoomScanSystem);
  }

  private setScan(value: boolean): boolean {
    this.scan()?.setShown(value);
    this.say(value ? 'Point at a wall, the floor or furniture to see what the headset found.' : 'Room scan hidden.');
    return value;
  }

  state() {
    const beacon = beaconEntity();
    const center = playAreaCenter();
    const room = this.world.getSystem(RoomSpawnSystem);
    return {
      beacon: center ? center.toArray().map((v) => Number(v.toFixed(3))) : null,
      anchored: Boolean(beacon?.getValue(XRAnchor, 'attached')),
      grabbed: Boolean(beacon?.hasComponent(Grabbed)),
      hitTest: this.hitTest,
      floorHit: this.clock - this.floorHitTime < 0.5 ? this.floorHit.toArray().map((v) => Number(v.toFixed(3))) : null,
      surfaces: room?.surfaces().length ?? 0,
      virtualRing: this.virtualRing().length > 0,
      scan: this.scan()?.stats(),
      enabledFeatures: [...(this.world.session?.enabledFeatures ?? [])],
    };
  }

  // ------------------------------------------------------------ hit test

  private async startHitTest(): Promise<void> {
    const session = this.world.session;
    if (!session) return;
    this.hitTest = 'pending';
    try {
      const viewer = await session.requestReferenceSpace('viewer');
      // Down and forward from the eyes (about 33 degrees): the floor 1.5-2.5 m ahead,
      // past the menu.
      const ray = new XRRay({ x: 0, y: 0, z: 0, w: 1 }, { x: 0, y: -0.55, z: -0.835, w: 0 });
      this.hitSource = await this.world.requestHitTestSource({ space: viewer, offsetRay: ray });
    } catch {
      this.hitSource = undefined;
    }
    if (this.world.session !== session) return;
    if (this.hitTest !== 'pending') {
      // The system stopped in the meantime.
      this.hitSource?.cancel();
      this.hitSource = undefined;
      return;
    }
    if (!this.hitSource) {
      this.hitTest = 'unavailable';
      return;
    }
    this.hitTest = 'on';
    this.stopFrames = this.world.onXRFrame((frame) => {
      const space = this.world.xrReferenceSpace;
      if (!this.hitSource || !space) return;
      const [hit] = frame.getHitTestResults(this.hitSource);
      const pose = hit?.getPose(space);
      if (!pose) return;
      // Reference-space pose -> world: the XR origin is the player rig.
      this.matrix.fromArray(pose.transform.matrix).premultiply(this.player.matrixWorld);
      const up = new Vector3(0, 1, 0).transformDirection(this.matrix);
      if (up.y < 0.8) return; // only floor-like (upward facing) hits
      this.floorHit.setFromMatrixPosition(this.matrix);
      this.floorHitTime = this.clock;
      this.floorY = this.floorHit.y;
    });
  }

  private stopHitTest(): void {
    this.stopFrames?.();
    this.stopFrames = undefined;
    this.hitSource?.cancel();
    this.hitSource = undefined;
    this.hitTest = 'off';
    this.reticle.visible = false;
  }

  private freshHit(): boolean {
    return this.clock - this.floorHitTime < 0.5;
  }

  /** Drop the beacon at the hit-test point (or 1.2 m ahead on the floor). */
  placeBeacon(): 'hit-test' | 'fallback' {
    let target: Vector3;
    let how: 'hit-test' | 'fallback';
    if (this.freshHit()) {
      target = this.floorHit.clone();
      how = 'hit-test';
    } else {
      this.player.head.getWorldPosition(tmpHead);
      this.player.head.getWorldDirection(tmpForward).negate();
      tmpForward.y = 0;
      if (tmpForward.lengthSq() < 1e-4) tmpForward.set(0, 0, -1);
      tmpForward.normalize();
      target = tmpHead.clone().addScaledVector(tmpForward, 1.2);
      target.y = this.floorY;
      how = 'fallback';
    }
    this.moveBeacon(target);
    playCue('spawn');
    this.say(how === 'hit-test' ? 'Beacon placed on the floor (hit test).' : 'Beacon placed 1.2 m ahead (no hit test).');
    return how;
  }

  private moveBeacon(target: Vector3): void {
    const beacon = beaconEntity();
    const object = beacon?.object3D;
    if (!beacon || !object || beacon.hasComponent(Grabbed)) return;
    // The anchored beacon lives under the anchor group: convert to its parent space.
    const local = object.parent ? object.parent.worldToLocal(target.clone()) : target;
    object.position.copy(local);
  }

  // --------------------------------------------------------- spawn points

  /** Virtual room: a ring around the beacon while no real surfaces exist. */
  private virtualRing(): SpawnPoint[] {
    const room = this.world.getSystem(RoomSpawnSystem);
    if ((room?.surfaces().length ?? 0) > 0 || noSurfaceTime < options.fallbackAfter) return [];
    this.player.head.getWorldPosition(tmpHead);
    const center = playAreaCenter() ?? tmpHead.clone();
    // Spread the ring on the far side of the beacon so critters face you across it.
    const base = new Vector3(center.x - tmpHead.x, 0, center.z - tmpHead.z);
    if (base.lengthSq() < 0.09) {
      this.player.head.getWorldDirection(base).negate();
      base.y = 0;
    }
    if (base.lengthSq() < 1e-4) base.set(0, 0, -1);
    base.normalize();
    const baseAngle = Math.atan2(base.z, base.x);
    const [low, high] = options.height;
    const floor = center.y;
    const points: SpawnPoint[] = [];
    for (let i = 0; i < 8; i++) {
      const angle = baseAngle + (((i + Math.random()) / 8) * 2 - 1) * (Math.PI * 0.42);
      const position = new Vector3(
        center.x + Math.cos(angle) * options.fallbackRadius,
        floor + low + Math.random() * (high - low),
        center.z + Math.sin(angle) * options.fallbackRadius,
      );
      const toward = new Vector3(tmpHead.x - position.x, 0, tmpHead.z - position.z).normalize();
      points.push({
        position,
        quaternion: new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), toward),
        surface: 'virtual',
      });
    }
    return points;
  }

  // ------------------------------------------------------------- panel

  private say(text: string): void {
    this.message = text;
    this.messageTime = this.clock;
    this.refresh = 0;
  }

  private text(id: string, value: string): void {
    if (this.texts.get(id) === value) return;
    const element = this.panel?.getElementById<UIKit.Text>(id);
    if (!element) return;
    element.setProperties({ text: value });
    this.texts.set(id, value);
  }

  private wire(): void {
    this.panel = this.world.getSceneObject<UIKitMLAsset>(PANEL_NODE);
    if (!this.panel || this.wired) return;
    this.wired = true;
    const toggle = this.panel.getElementById('scan-toggle');
    const place = this.panel.getElementById('beacon-place');
    const onToggle = () => {
      playCue('click');
      this.setScan(!(this.scan()?.shown ?? false));
      this.refresh = 0;
    };
    const onPlace = () => {
      playCue('click');
      this.placeBeacon();
    };
    toggle?.addEventListener('click', onToggle);
    place?.addEventListener('click', onPlace);
    this.cleanupFuncs.push(
      () => toggle?.removeEventListener('click', onToggle),
      () => place?.removeEventListener('click', onPlace),
      this.world.visibilityState.subscribe(() => {
        this.refresh = 0;
      }),
    );
  }

  private updatePanel(): void {
    const scan = this.scan()?.stats();
    const inXR = this.world.visibilityState.value !== VisibilityState.NonImmersive;
    const planes = scan?.planes ?? 0;
    const objects = scan?.objects ?? 0;
    let status: string;
    if (planes + objects > 0) {
      status = `Room scan: ${planes} planes and ${objects} objects found. Targets spawn from real surfaces near the beacon.`;
    } else if (inXR) {
      status = 'No room scan yet: critters use a virtual room around the beacon.';
    } else {
      status = 'Enter XR to scan your room. Until then critters use a virtual room around the beacon.';
    }
    const beacon = beaconEntity();
    const anchored = Boolean(beacon?.getValue(XRAnchor, 'attached'));
    const beaconLine = anchored ? 'Beacon anchored to your room.' : 'Beacon not anchored (anchors off).';
    const hitLine =
      this.hitTest === 'on'
        ? this.freshHit()
          ? 'Floor found.'
          : 'Looking for the floor.'
        : this.hitTest === 'unavailable'
          ? 'No hit test: places 1.2 m ahead.'
          : '';
    let detail = `${beaconLine} Point at it and hold the trigger or pinch to move it. ${hitLine}`.trim();
    if (scan?.pointing) detail = `Pointing at: ${scan.pointing}`;
    else if (this.message && this.clock - this.messageTime < 4) detail = this.message;
    this.text('room-status', status);
    this.text('room-detail', detail);
    this.text('scan-label', `Show room scan: ${scan?.shown ? 'On' : 'Off'}`);
  }

  update(delta: number, time: number): void {
    this.clock += delta;
    if (!this.wired) this.wire();
    if (this.hitTest === 'off' && this.world.session && this.renderer.xr.isPresenting) void this.startHitTest();
    const room = this.world.getSystem(RoomSpawnSystem);
    if ((room?.surfaces().length ?? 0) === 0) noSurfaceTime += delta;
    else noSurfaceTime = 0;

    const beacon = beaconEntity();
    const object = beacon?.object3D;
    const crystal = object?.getObjectByName('beacon-crystal');
    if (crystal) {
      crystal.rotation.y += delta * 1.2;
      crystal.position.y = 0.96 + Math.sin(time * 2) * 0.02;
    }
    // Grab feedback: a pop and a status line when you let go, and the beacon settles on the floor.
    const grabbed = Boolean(beacon?.hasComponent(Grabbed));
    if (this.wasGrabbed && !grabbed && object) {
      const position = object.getWorldPosition(new Vector3());
      position.y = this.floorY;
      this.moveBeacon(position);
      playCue('pop');
      this.say('Beacon moved: critters now come out near it.');
    }
    if (!this.wasGrabbed && grabbed) playCue('click');
    this.wasGrabbed = grabbed;

    const playing = game.playing;
    if (this.panel && game.phase !== this.lastPhase) {
      this.lastPhase = game.phase;
      show(this.panel, !playing);
    }
    // Hit-test reticle between rounds: where "Place beacon" would drop it.
    this.reticle.visible = !playing && this.hitTest === 'on' && this.freshHit();
    if (this.reticle.visible) this.reticle.position.copy(this.floorHit).setY(this.floorHit.y + 0.005);

    this.refresh -= delta;
    if (this.refresh <= 0) {
      this.refresh = 0.25;
      this.updatePanel();
    }
  }
}
