/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  createSystem,
  Entity,
  Grabbed,
  OneHandGrabbable,
  Quaternion,
  TwoHandsGrabbable,
  Vector3,
} from '@iwsdk/core';
import { Product } from './store-components.js';

/** Seconds a product may sit where it was dropped before it goes back. */
const RESTOCK_DELAY = 4;
/** Seconds the glide back to the display takes. */
const RESTOCK_GLIDE = 0.8;

interface Home {
  position: Vector3;
  quaternion: Quaternion;
  scale: Vector3;
  /** Seconds since release; negative while held or at home. */
  idle: number;
  from?: { position: Vector3; quaternion: Quaternion; scale: Vector3 };
}

/**
 * Keeps the shop tidy: a product you picked up with a near grab (one or two
 * hands) and put down glides back to its display spot a few seconds later.
 * Grab it again before then and it stays with you. DistanceGrabbable
 * products use returnToOrigin in the scene instead.
 */
export class RestockSystem extends createSystem({
  shelved: { required: [Product], excluded: [Grabbed] },
  held: { required: [Product, Grabbed] },
}) {
  private homes = new Map<Entity, Home>();

  init(): void {
    const remember = (entity: Entity) => {
      const nearGrab = entity.hasComponent(OneHandGrabbable) || entity.hasComponent(TwoHandsGrabbable);
      const object = entity.object3D;
      if (!nearGrab || !object || this.homes.has(entity)) return;
      this.homes.set(entity, {
        position: object.position.clone(),
        quaternion: object.quaternion.clone(),
        scale: object.scale.clone(),
        idle: -1,
      });
    };
    for (const entity of this.queries.shelved.entities) remember(entity);
    this.queries.shelved.subscribe('qualify', remember);
    this.queries.held.subscribe('qualify', (entity) => {
      const home = this.homes.get(entity);
      if (!home) return;
      home.idle = -1;
      home.from = undefined;
    });
    this.queries.held.subscribe('disqualify', (entity) => {
      const home = this.homes.get(entity);
      if (home) home.idle = 0;
    });
  }

  update(delta: number): void {
    for (const [entity, home] of this.homes) {
      if (home.idle < 0 || !entity.active) continue;
      const object = entity.object3D!;
      home.idle += delta;
      if (home.idle < RESTOCK_DELAY) continue;
      home.from ??= { position: object.position.clone(), quaternion: object.quaternion.clone(), scale: object.scale.clone() };
      const t = Math.min(1, (home.idle - RESTOCK_DELAY) / RESTOCK_GLIDE);
      const k = t * t * (3 - 2 * t);
      object.position.lerpVectors(home.from.position, home.position, k);
      object.quaternion.slerpQuaternions(home.from.quaternion, home.quaternion, k);
      object.scale.lerpVectors(home.from.scale, home.scale, k);
      if (t >= 1) {
        home.idle = -1;
        home.from = undefined;
      }
    }
  }
}
