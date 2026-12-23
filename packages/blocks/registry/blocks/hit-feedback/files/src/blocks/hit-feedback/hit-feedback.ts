/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  createSystem,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
  SphereGeometry,
  Vector3,
} from '@iwsdk/core';
import { on } from '../kit/events.js';
import { pulse } from '../kit/haptics.js';
import { playCue } from '../kit/sfx.js';

export interface FeedbackOptions {
  particles: number;
  /** Red flash around the player's view when a life is lost. */
  damageFlash: boolean;
  /** Burst color; defaults to the target's material color when it has one. */
  color: number | null;
  sound: boolean;
  haptics: boolean;
}

const options: FeedbackOptions = {
  particles: 28,
  damageFlash: true,
  color: null,
  sound: true,
  haptics: true,
};

export function configureFeedback(next: Partial<FeedbackOptions>): void {
  Object.assign(options, next);
}

interface Flash {
  mesh: Mesh;
  age: number;
}

const FLASH_TIME = 0.32;
const DAMAGE_TIME = 0.45;

interface Burst {
  points: Points;
  velocities: Float32Array;
  age: number;
}

const LIFETIME = 0.75;

let dotTexture: CanvasTexture | null = null;
/** Soft round sprite so particles read as sparks, not squares. */
function dot(): CanvasTexture {
  if (dotTexture) return dotTexture;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.4, 'rgba(255,255,255,0.8)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return (dotTexture = new CanvasTexture(canvas));
}
const GRAVITY = -3.5;

/** Effects on screen. Kept outside the system, so they go on after a reload. */
const live = {
  bursts: [] as Burst[],
  flashes: [] as Flash[],
  damage: null as Mesh | null,
  damageAge: DAMAGE_TIME,
};

/** Take an effect out of the scene and free it (three.js uploads it again if it comes back). */
function remove(object: Mesh | Points): void {
  object.removeFromParent();
  object.geometry.dispose();
  (object.material as Material).dispose();
}

/** Particle bursts, sound cues and haptics for hits, misses and spawns. */
export class HitFeedbackSystem extends createSystem({}) {
  private readonly bursts = live.bursts;
  private readonly flashes = live.flashes;

  init(): void {
    for (const { points } of this.bursts) this.scene.add(points);
    for (const { mesh } of this.flashes) this.scene.add(mesh);
    if (live.damage) this.player.head.add(live.damage);
    this.cleanupFuncs.push(
      on('hit', ({ target, points, at, hand }) => {
        const destroyed = (target.object3D && points !== 0) || points < 0;
        const color = this.colorOf(target.object3D);
        this.burst(at, color, destroyed ? 1 : 0.4);
        if (destroyed) this.flash(at, color);
        if (options.sound) playCue(points < 0 ? 'hurt' : destroyed ? 'hit' : 'pop');
        if (options.haptics) pulse(this.world, hand, destroyed ? 0.8 : 0.4, 45);
      }),
      on('miss', ({ reason }) => {
        if (options.sound && reason === 'expired') playCue('miss', 0.6);
      }),
      // game-state emits 'life' only when a life is lost.
      on('life', () => this.hurt()),
      on('spawn', () => {
        if (options.sound) playCue('spawn', 0.5);
      }),
      () => {
        for (const { points } of this.bursts) remove(points);
        for (const { mesh } of this.flashes) remove(mesh);
        if (live.damage) remove(live.damage);
        dotTexture?.dispose();
      },
    );
  }

  private colorOf(object: import('@iwsdk/core').Object3D | undefined): Color {
    if (options.color !== null) return new Color(options.color);
    let found: Color | null = null;
    object?.traverse((child) => {
      const material = (child as Mesh).material as MeshStandardMaterial | undefined;
      if (!found && material?.color) found = material.color.clone();
    });
    return found ?? new Color(0xffd23f);
  }

  /** Red view flash and a buzz on both hands, e.g. when the player is hit. */
  hurt(): void {
    if (options.haptics) {
      pulse(this.world, 'left', 0.9, 120);
      pulse(this.world, 'right', 0.9, 120);
    }
    if (!options.damageFlash) return;
    if (!live.damage) {
      live.damage = new Mesh(
        new SphereGeometry(0.3, 16, 12),
        new MeshBasicMaterial({ color: 0xff2020, side: BackSide, transparent: true, opacity: 0, depthTest: false, depthWrite: false }),
      );
      live.damage.renderOrder = 999;
      live.damage.raycast = () => {};
      this.player.head.add(live.damage);
    }
    live.damage.visible = true;
    live.damageAge = 0;
  }

  /** A quick expanding, fading shell at `at`. */
  flash(at: Vector3, color: Color, size = 0.12): void {
    const mesh = new Mesh(
      new SphereGeometry(size, 16, 12),
      new MeshBasicMaterial({ color, transparent: true, opacity: 0.6, blending: AdditiveBlending, depthWrite: false }),
    );
    mesh.position.copy(at);
    mesh.raycast = () => {};
    this.scene.add(mesh);
    this.flashes.push({ mesh, age: 0 });
  }

  burst(at: Vector3, color: Color, strength = 1): void {
    // Far bursts (a goal 10 m away) get bigger, faster sparks so they still read from the player's spot.
    const head = new Vector3();
    this.player.head.getWorldPosition(head);
    const reach = Math.max(1, head.distanceTo(at) / 3);
    strength *= Math.sqrt(reach);
    const count = Math.max(4, Math.round(options.particles * strength));
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions.set([at.x, at.y, at.z], i * 3);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = (1.2 + Math.random() * 1.8) * strength;
      velocities.set(
        [
          Math.sin(phi) * Math.cos(theta) * speed,
          Math.abs(Math.cos(phi)) * speed + 0.6,
          Math.sin(phi) * Math.sin(theta) * speed,
        ],
        i * 3,
      );
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    const material = new PointsMaterial({
      color,
      map: dot(),
      size: 0.06 * reach,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const points = new Points(geometry, material);
    points.frustumCulled = false;
    points.raycast = () => {};
    this.scene.add(points);
    this.bursts.push({ points, velocities, age: 0 });
  }

  update(delta: number): void {
    if (live.damage?.visible) {
      live.damageAge += delta;
      const t = Math.min(1, live.damageAge / DAMAGE_TIME);
      (live.damage.material as MeshBasicMaterial).opacity = 0.45 * (1 - t);
      if (t >= 1) live.damage.visible = false;
    }
    for (let f = this.flashes.length - 1; f >= 0; f--) {
      const flash = this.flashes[f];
      flash.age += delta;
      const t = flash.age / FLASH_TIME;
      flash.mesh.scale.setScalar(1 + t * 2.5);
      (flash.mesh.material as MeshBasicMaterial).opacity = Math.max(0, 0.6 * (1 - t));
      if (t >= 1) {
        remove(flash.mesh);
        this.flashes.splice(f, 1);
      }
    }
    for (let b = this.bursts.length - 1; b >= 0; b--) {
      const burst = this.bursts[b];
      burst.age += delta;
      const attribute = burst.points.geometry.getAttribute('position') as BufferAttribute;
      const array = attribute.array as Float32Array;
      for (let i = 0; i < array.length; i += 3) {
        burst.velocities[i + 1] += GRAVITY * delta;
        array[i] += burst.velocities[i] * delta;
        array[i + 1] += burst.velocities[i + 1] * delta;
        array[i + 2] += burst.velocities[i + 2] * delta;
      }
      attribute.needsUpdate = true;
      const material = burst.points.material as PointsMaterial;
      material.opacity = Math.max(0, 1 - burst.age / LIFETIME);
      if (burst.age >= LIFETIME) {
        remove(burst.points);
        this.bursts.splice(b, 1);
      }
    }
  }
}
