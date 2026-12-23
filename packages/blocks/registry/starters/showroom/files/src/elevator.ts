/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Color, createSystem, Entity, Mesh, MeshStandardMaterial } from '@iwsdk/core';
import { Elevator } from './store-components.js';

const DOCKED = new Color(0x39d98a);
const MOVING = new Color(0xffb02e);

/** Smooth start and stop. */
const ease = (t: number) => t * t * (3 - 2 * t);

export interface LiftState {
  /** 0 at the lower stop, 1 at the upper stop. */
  level: number;
  moving: boolean;
  y: number;
}

/**
 * Drives every Elevator node: wait at the bottom, ride up, wait at the top,
 * ride down. The node also carries LocomotionEnvironment { type: kinematic },
 * so the locomotion system reads its new transform each frame and carries a
 * player standing on it. Meshes whose material has userData.liftLamp glow
 * green while docked and amber while moving.
 */
export class ElevatorSystem extends createSystem({
  lifts: { required: [Elevator] },
}) {
  private states = new Map<Entity, LiftState>();

  init(): void {
    this.cleanupFuncs.push(
      this.queries.lifts.subscribe(
        'qualify',
        (entity) => {
          const object = entity.object3D!;
          // Only once: after a reload the lift can be anywhere on its way.
          if (!entity.getValue(Elevator, '_captured')) {
            entity.setValue(Elevator, '_baseY', object.position.y);
            entity.setValue(Elevator, '_captured', true);
          }
          const lamps: MeshStandardMaterial[] = [];
          object.traverse((child) => {
            const material = (child as Mesh).material as MeshStandardMaterial | undefined;
            if (material?.userData?.liftLamp && !lamps.includes(material)) lamps.push(material);
          });
          object.userData.liftLamps = lamps;
        },
        true,
      ),
      this.queries.lifts.subscribe('disqualify', (entity) => this.states.delete(entity)),
    );
  }

  /** Current state of the first lift (debug and tests). */
  state(): LiftState | undefined {
    return this.states.values().next().value;
  }

  update(_delta: number, time: number): void {
    for (const entity of this.queries.lifts.entities) {
      const deltaY = entity.getValue(Elevator, 'deltaY')!;
      const speed = Math.max(0.05, entity.getValue(Elevator, 'speed')!);
      const dwell = entity.getValue(Elevator, 'dwell')!;
      const baseY = entity.getValue(Elevator, '_baseY')!;
      const travel = Math.abs(deltaY) / speed;
      const cycle = 2 * (dwell + travel);
      const t = time % cycle;
      let level: number;
      let moving = false;
      if (t < dwell) level = 0;
      else if (t < dwell + travel) {
        level = ease((t - dwell) / travel);
        moving = true;
      } else if (t < 2 * dwell + travel) level = 1;
      else {
        level = 1 - ease((t - 2 * dwell - travel) / travel);
        moving = true;
      }
      const object = entity.object3D!;
      object.position.y = baseY + level * deltaY;
      let state = this.states.get(entity);
      // Not `moving` yet, so the lamp gets its color on the first frame.
      if (!state) this.states.set(entity, (state = { level, moving: !moving, y: object.position.y }));
      if (state.moving !== moving) {
        for (const lamp of object.userData.liftLamps as MeshStandardMaterial[]) {
          lamp.emissive.copy(moving ? MOVING : DOCKED);
        }
      }
      state.level = level;
      state.moving = moving;
      state.y = object.position.y;
    }
  }
}
