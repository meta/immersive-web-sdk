/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  AdditiveBlending,
  BoxGeometry,
  CylinderGeometry,
  Group,
  MeshStandardMaterial,
  createSystem,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Quaternion,
  Raycaster,
  Types,
  Vector2,
  Vector3,
} from '@iwsdk/core';
import { game } from '../game-state/game-state.js';
import { exposeDebug } from '../kit/debug.js';
import { emit, type Hand } from '../kit/events.js';
import { pulse } from '../kit/haptics.js';
import { playCue } from '../kit/sfx.js';
import { registerMiss } from '../score/score.js';
import { hitCenter, hitTarget, liveTargets, raycastTargets, Target } from '../targets/targets.js';

export interface BlasterOptions {
  /** Beam color. */
  color: number;
  /** Seconds between shots per hand. */
  cooldown: number;
  /** Count shots that hit nothing as misses (breaks combos). */
  missOnEmptyShot: boolean;
  maxDistance: number;
  damage: number;
  /** Length of the laser sight shown during rounds in XR; 0 hides it. */
  sightLength: number;
  /**
   * Show a blaster model in each hand, pointing down the ray it fires along (default true). Without it the
   * player holds nothing and the judge sees only rays (round 6 MR laser tag).
   */
  showModel: boolean;
  /** Body colour of the hand blaster. */
  modelColor: number;
}

/** A small sci-fi blaster, barrel along -Z from the ray origin, grip down. */
function blasterModel(beam: number, body: number): Group {
  const g = new Group();
  g.name = 'hand-blaster';
  const shell = new MeshStandardMaterial({ color: body, roughness: 0.45, metalness: 0.3 });
  const dark = new MeshStandardMaterial({ color: 0x2b2c33, roughness: 0.7 });
  const glow = new MeshBasicMaterial({ color: beam });
  const part = (geo: BoxGeometry | CylinderGeometry, mat: MeshStandardMaterial | MeshBasicMaterial, x: number, y: number, z: number, rx = 0) => {
    const m = new Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.x = rx;
    m.raycast = () => {};
    g.add(m);
  };
  part(new BoxGeometry(0.04, 0.05, 0.13), shell, 0, -0.012, 0.035);
  part(new CylinderGeometry(0.011, 0.013, 0.08, 12), dark, 0, -0.004, -0.06, Math.PI / 2);
  part(new CylinderGeometry(0.008, 0.008, 0.012, 12), glow, 0, -0.004, -0.102, Math.PI / 2);
  part(new BoxGeometry(0.03, 0.08, 0.035), dark, 0, -0.065, 0.075, -0.3);
  part(new BoxGeometry(0.044, 0.012, 0.05), glow, 0, 0.018, 0.04);
  return g;
}

const options: BlasterOptions = {
  color: 0x5ee7ff,
  cooldown: 0.12,
  missOnEmptyShot: false,
  maxDistance: 60,
  damage: 1,
  sightLength: 6,
  showModel: true,
  modelColor: 0xe7ecf3,
};

export function configureBlaster(next: Partial<BlasterOptions>): void {
  Object.assign(options, next);
  system?.showModels();
}

/** The running BlasterSystem. */
let system: BlasterSystem | null = null;

interface Beam {
  mesh: Mesh;
  life: number;
}

/** Beams on screen. Kept outside the system, so they go on after a reload. */
const beams: Beam[] = [];

/** Take an object out of the scene and free its geometry and materials. */
function remove(object: Object3D): void {
  object.removeFromParent();
  object.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    child.geometry.dispose();
    child.material.dispose();
  });
}

const UP = new Vector3(0, 1, 0);
const BEAM_TIME = 0.14;

/**
 * Hitscan shooting: trigger (or hand pinch) fires from each controller's ray;
 * a mouse click fires from the camera outside XR. Only active while playing,
 * so the same trigger still clicks UI panels between rounds.
 */
export class BlasterSystem extends createSystem(
  {},
  { enabled: { type: Types.Boolean, default: true } },
) {
  private cooldown: Record<'left' | 'right', number> = { left: 0, right: 0 };
  private origin = new Vector3();
  private direction = new Vector3();
  private quat = new Quaternion();
  private raycaster = new Raycaster();
  private pointer = new Vector2();
  private pendingClick: Vector2 | null = null;
  private sights: Partial<Record<'left' | 'right', Mesh>> = {};
  private models: Group[] = [];

  init(): void {
    for (const { mesh } of beams) this.scene.add(mesh);
    exposeDebug('blaster', {
      /** Fire from the camera at the nearest live target; returns true on a hit. */
      shootNearest: () => {
        this.camera.getWorldPosition(this.origin);
        const target = liveTargets()
          .filter((e) => (e.getValue(Target, 'points') ?? 0) > 0)
          .map((e) => hitCenter(e, new Vector3()))
          .sort((a, b) => a.distanceTo(this.origin) - b.distanceTo(this.origin))[0];
        if (!target) return false;
        return this.fire(this.origin.clone(), target.sub(this.origin).normalize(), 'mouse');
      },
    });
    // A faint laser sight per hand while a round is running, so aiming does
    // not depend on the UI pointer ray (which only shows over panels).
    for (const hand of ['left', 'right'] as const) {
      const geometry = new CylinderGeometry(0.0025, 0.0025, 1, 6, 1, true);
      geometry.translate(0, 0.5, 0);
      geometry.rotateX(-Math.PI / 2);
      const sight = new Mesh(
        geometry,
        new MeshBasicMaterial({
          color: options.color,
          transparent: true,
          opacity: 0.35,
          blending: AdditiveBlending,
          depthWrite: false,
        }),
      );
      sight.scale.set(1, 1, options.sightLength);
      sight.visible = false;
      sight.raycast = () => {};
      this.player.raySpaces[hand].add(sight);
      this.sights[hand] = sight;
    }
    this.showModels();
    system = this;
    const canvas = this.renderer.domElement;
    const onDown = (event: PointerEvent) => {
      if (this.world.renderer.xr.isPresenting || event.button !== 0) return;
      const rect = canvas.getBoundingClientRect();
      this.pendingClick = new Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      );
    };
    canvas.addEventListener('pointerdown', onDown);
    this.cleanupFuncs.push(
      () => canvas.removeEventListener('pointerdown', onDown),
      () => {
        if (system === this) system = null;
        for (const object of [...Object.values(this.sights), ...this.models, ...beams.map(({ mesh }) => mesh)]) remove(object);
      },
    );
  }

  /** Put a blaster in each hand, in the configured colors. */
  showModels(): void {
    this.models.splice(0).forEach(remove);
    if (!options.showModel) return;
    for (const hand of ['left', 'right'] as const) {
      const model = blasterModel(options.color, options.modelColor);
      this.player.raySpaces[hand].add(model);
      this.models.push(model);
    }
  }

  /** Fire one shot from a world-space ray. Exposed for tests and custom input. */
  fire(origin: Vector3, direction: Vector3, hand: Hand): boolean {
    playCue('shoot', 0.8);
    const hit = raycastTargets(origin, direction, options.maxDistance);
    const end = hit
      ? hit.point
      : origin.clone().addScaledVector(direction, Math.min(options.maxDistance, 12));
    this.spawnBeam(origin, end);
    if (hit) {
      hitTarget(hit.entity, hit.point, hand, options.damage);
      pulse(this.world, hand, 0.7, 50);
      return true;
    }
    if (options.missOnEmptyShot) {
      registerMiss(end);
      emit('miss', { at: end, hand, reason: 'shot' });
    }
    pulse(this.world, hand, 0.25, 20);
    return false;
  }

  private spawnBeam(from: Vector3, to: Vector3): void {
    const length = from.distanceTo(to);
    const geometry = new CylinderGeometry(0.012, 0.012, length, 8, 1, true);
    geometry.translate(0, length / 2, 0);
    const material = new MeshBasicMaterial({
      color: options.color,
      transparent: true,
      opacity: 0.9,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new Mesh(geometry, material);
    mesh.position.copy(from);
    mesh.quaternion.setFromUnitVectors(UP, this.direction.copy(to).sub(from).normalize());
    mesh.raycast = () => {};
    this.scene.add(mesh);
    beams.push({ mesh, life: BEAM_TIME });
  }

  update(delta: number): void {
    for (let i = beams.length - 1; i >= 0; i--) {
      const beam = beams[i];
      beam.life -= delta;
      (beam.mesh.material as MeshBasicMaterial).opacity = Math.max(0, beam.life / BEAM_TIME);
      if (beam.life <= 0) {
        remove(beam.mesh);
        beams.splice(i, 1);
      }
    }
    this.cooldown.left -= delta;
    this.cooldown.right -= delta;
    const click = this.pendingClick;
    this.pendingClick = null;
    const aiming =
      this.config.enabled.value && game.playing && this.renderer.xr.isPresenting && options.sightLength > 0;
    for (const sight of Object.values(this.sights)) {
      if (!sight) continue;
      sight.visible = aiming;
      (sight.material as MeshBasicMaterial).color.setHex(options.color);
      sight.scale.z = Math.max(0.001, options.sightLength);
    }
    if (!this.config.enabled.value || !game.playing) return;

    for (const hand of ['left', 'right'] as const) {
      const pad = this.input.xr.gamepads[hand];
      if (!pad?.getSelectStart() || this.cooldown[hand] > 0) continue;
      this.cooldown[hand] = options.cooldown;
      const space = this.player.raySpaces[hand];
      space.getWorldPosition(this.origin);
      space.getWorldQuaternion(this.quat);
      this.direction.set(0, 0, -1).applyQuaternion(this.quat);
      this.fire(this.origin, this.direction, hand);
    }

    if (click) {
      this.pointer.copy(click);
      this.raycaster.setFromCamera(this.pointer, this.camera);
      this.origin.copy(this.raycaster.ray.origin);
      this.direction.copy(this.raycaster.ray.direction);
      // Start the visible beam slightly below the eye so it reads as a shot.
      const from = this.origin.clone().add(new Vector3(0, -0.15, 0));
      const hit = raycastTargets(this.origin, this.direction, options.maxDistance);
      playCue('shoot', 0.8);
      this.spawnBeam(from, hit ? hit.point : from.clone().addScaledVector(this.direction, 12));
      if (hit) hitTarget(hit.entity, hit.point, 'mouse', options.damage);
      else if (options.missOnEmptyShot) registerMiss();
    }
  }
}
