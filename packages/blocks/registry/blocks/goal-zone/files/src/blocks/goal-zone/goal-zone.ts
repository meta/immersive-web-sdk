/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  createComponent,
  createSystem,
  Entity,
  Grabbed,
  Matrix4,
  Types,
  Vector3,
} from '@iwsdk/core';
import { emit } from '../kit/events.js';
import { playCue } from '../kit/sfx.js';
import { addScore } from '../score/score.js';
import { Projectile } from '../thrower/thrower.js';

/**
 * A box (in the node's local space) that scores when a thrown Projectile
 * enters it: hoops, buckets, goals, holes. Put it on a node tagged
 * `goal_zone`.
 */
export const GoalZone = createComponent(
  'GoalZone',
  {
    size: { type: Types.Vec3, default: [0.45, 0.2, 0.45], label: 'Size (m)' },
    points: { type: Types.Int32, default: 2 },
    /** Only count balls moving downward (basketball hoops). */
    requireDownward: { type: Types.Boolean, default: false },
  },
  'Scores thrown objects that enter the box.',
);

const inverse = new Matrix4();
const local = new Vector3();
const localPrev = new Vector3();
const world = new Vector3();
const previous = new WeakMap<Entity, Vector3>();

export class GoalZoneSystem extends createSystem({
  zones: { required: [GoalZone] },
  projectiles: { required: [Projectile], excluded: [Grabbed] },
}) {
  update(): void {
    const zones = [...this.queries.zones.entities].filter((zone) => zone.object3D);
    for (const zone of zones) zone.object3D!.updateWorldMatrix(true, false);
    for (const ball of [...this.queries.projectiles.entities]) {
      if (!ball.active || !ball.object3D) continue;
      const released = ball.getValue(Projectile, 'released') ?? -1;
      // Forget the last position while a ball waits on the rack: entities are pooled, and a
      // fresh ball would otherwise sweep from where the previous one died (inside a cup).
      if (released < 0) {
        previous.delete(ball);
        continue;
      }
      // Ball motion is measured once per frame, then tested against every
      // zone (several cups or holes must all see the same segment).
      ball.object3D.getWorldPosition(world);
      const last = previous.get(ball) ?? world.clone();
      previous.set(ball, world.clone());
      const downward = world.y < last.y;
      for (const zone of zones) {
        // A `hit` handler may dispose the zone (a sunk cup): skip it from then on.
        if (!zone.active || !zone.object3D) continue;
        if (zone.getValue(GoalZone, 'requireDownward') && !downward) continue;
        inverse.copy(zone.object3D!.matrixWorld).invert();
        const size = zone.getVectorView(GoalZone, 'size');
        local.copy(world).applyMatrix4(inverse);
        localPrev.copy(last).applyMatrix4(inverse);
        // Swept test: fast balls can skip a thin zone between frames, so also
        // count a segment that crosses the zone's mid-plane inside its footprint.
        const inside = (p: Vector3) =>
          Math.abs(p.x) <= size[0] / 2 && Math.abs(p.y) <= size[1] / 2 && Math.abs(p.z) <= size[2] / 2;
        let scored = inside(local);
        if (!scored && localPrev.y > 0 !== local.y > 0) {
          const t = localPrev.y / (localPrev.y - local.y);
          const x = localPrev.x + (local.x - localPrev.x) * t;
          const z = localPrev.z + (local.z - localPrev.z) * t;
          scored = Math.abs(x) <= size[0] / 2 && Math.abs(z) <= size[2] / 2;
        }
        if (!scored) continue;
        const points = zone.getValue(GoalZone, 'points') ?? 2;
        const awarded = addScore(points, world.clone().add(new Vector3(0, 0.25, 0)));
        playCue('score');
        emit('hit', { target: zone, points: awarded, at: world.clone(), hand: 'none' });
        // Hand the ball back to its rack on the next thrower update.
        ball.setValue(Projectile, 'released', 1e6);
        break;
      }
    }
  }
}
