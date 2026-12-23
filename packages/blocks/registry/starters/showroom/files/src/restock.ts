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
import { Product, ShelfSpot } from './store-components.js';

/** Seconds a product may sit where it was dropped before it goes back. */
const RESTOCK_DELAY = 4;
/** Seconds the glide back to the display takes. */
const RESTOCK_GLIDE = 0.8;

const from = new Vector3();
const to = new Vector3();
const fromTurn = new Quaternion();
const toTurn = new Quaternion();

/**
 * Keeps the shop tidy: a product you picked up with a near grab (one or two
 * hands) and put down glides back to its display spot a few seconds later.
 * Grab it again before then and it stays with you. DistanceGrabbable
 * products use returnToOrigin in the scene instead.
 */
export class RestockSystem extends createSystem({
  shelved: { required: [Product], excluded: [Grabbed] },
  held: { required: [Product, Grabbed] },
  homes: { required: [ShelfSpot] },
}) {
  init(): void {
    const remember = (entity: Entity) => {
      const nearGrab = entity.hasComponent(OneHandGrabbable) || entity.hasComponent(TwoHandsGrabbable);
      const object = entity.object3D;
      if (!nearGrab || !object || entity.hasComponent(ShelfSpot)) return;
      entity.addComponent(ShelfSpot, {
        position: object.position.toArray(),
        quaternion: object.quaternion.toArray(),
        scale: object.scale.toArray(),
      });
    };
    for (const entity of this.queries.shelved.entities) remember(entity);
    this.cleanupFuncs.push(
      this.queries.shelved.subscribe('qualify', remember),
      this.queries.held.subscribe('qualify', (entity) => {
        if (entity.hasComponent(ShelfSpot)) entity.setValue(ShelfSpot, 'idle', -1);
      }),
      this.queries.held.subscribe('disqualify', (entity) => {
        if (entity.hasComponent(ShelfSpot)) entity.setValue(ShelfSpot, 'idle', 0);
      }),
    );
  }

  update(delta: number): void {
    for (const entity of this.queries.homes.entities) {
      const before = entity.getValue(ShelfSpot, 'idle')!;
      if (before < 0) continue;
      const object = entity.object3D!;
      const idle = before + delta;
      entity.setValue(ShelfSpot, 'idle', idle);
      if (idle < RESTOCK_DELAY) continue;
      const spot = (key: 'position' | 'scale' | 'fromPosition' | 'fromScale') => entity.getVectorView(ShelfSpot, key);
      const turn = (key: 'quaternion' | 'fromQuaternion') => entity.getVectorView(ShelfSpot, key);
      if (before < RESTOCK_DELAY) {
        object.position.toArray(spot('fromPosition'));
        object.quaternion.toArray(turn('fromQuaternion'));
        object.scale.toArray(spot('fromScale'));
      }
      const t = Math.min(1, (idle - RESTOCK_DELAY) / RESTOCK_GLIDE);
      const k = t * t * (3 - 2 * t);
      object.position.lerpVectors(from.fromArray(spot('fromPosition')), to.fromArray(spot('position')), k);
      object.quaternion.slerpQuaternions(fromTurn.fromArray(turn('fromQuaternion')), toTurn.fromArray(turn('quaternion')), k);
      object.scale.lerpVectors(from.fromArray(spot('fromScale')), to.fromArray(spot('scale')), k);
      if (t >= 1) entity.setValue(ShelfSpot, 'idle', -1);
    }
  }
}
