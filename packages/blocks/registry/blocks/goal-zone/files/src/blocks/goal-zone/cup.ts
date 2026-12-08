/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Entity,
  Group,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PhysicsBody,
  PhysicsShape,
  PhysicsShapeType,
  PhysicsState,
  TorusGeometry,
  Vector3,
  World,
} from '@iwsdk/core';
import { addTag } from '../kit/tags.js';
import { GoalZone } from './goal-zone.js';

export interface CupOptions {
  /** Rim radius (m). Ping-pong cup ~0.045, bucket ~0.18. */
  radius: number;
  height: number;
  points: number;
  color: number;
  /** Wall collider segments around the rim. */
  segments: number;
}

const defaults: CupOptions = { radius: 0.05, height: 0.12, points: 1, color: 0xd7263d, segments: 10 };

export interface CupGoal {
  /** The visible cup (origin at its base). */
  cup: Entity;
  /** The scoring zone inside the cup; it is the `target` of the `hit` event when a ball lands. */
  goal: Entity;
  /** Remove the cup, its colliders and its goal (e.g. after it is sunk). */
  dispose(): void;
}

/**
 * A cup / bucket target for ball-toss games: a visible cup standing at `base`
 * (on a table or the floor), static wall and floor colliders so balls rattle
 * in and bounce off the rim, and a downward-only GoalZone inside it tagged
 * `goal_zone`. Cup pong, bucket toss, skee-ball holes.
 *
 *   const cup = createCupGoal(world, new Vector3(0, 0.76, -2.4));
 *   on('hit', ({ target }) => { if (target === cup.goal) cup.dispose(); });
 */
export function createCupGoal(world: World, base: Vector3, options: Partial<CupOptions> = {}): CupGoal {
  const o = { ...defaults, ...options };
  const parts: Entity[] = [];
  const bottom = o.radius * 0.75;

  const group = new Group();
  const material = new MeshStandardMaterial({ color: o.color, roughness: 0.45, side: DoubleSide });
  const wall = new Mesh(new CylinderGeometry(o.radius, bottom, o.height, 28, 1, true), material);
  wall.position.y = o.height / 2;
  const floor = new Mesh(new CircleGeometry(bottom, 28), material);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.002;
  const rim = new Mesh(
    new TorusGeometry(o.radius, Math.max(0.003, o.radius * 0.06), 8, 28),
    new MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }),
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = o.height;
  for (const mesh of [wall, floor, rim]) {
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  group.position.copy(base);
  const cup = world.createTransformEntity(group);
  parts.push(cup);

  // Walls: thin static boxes around the circumference, leaning in to follow the taper.
  const thickness = Math.max(0.006, o.radius * 0.12);
  const mid = (o.radius + bottom) / 2;
  const width = ((2 * Math.PI * mid) / o.segments) * 1.15;
  const lean = Math.atan2(o.radius - bottom, o.height);
  for (let i = 0; i < o.segments; i++) {
    const angle = (i / o.segments) * Math.PI * 2;
    const holder = new Object3D();
    holder.position.set(base.x + Math.cos(angle) * mid, base.y + o.height / 2, base.z + Math.sin(angle) * mid);
    holder.rotation.set(0, -angle + Math.PI / 2, 0);
    holder.rotateX(-lean);
    parts.push(addStatic(world, holder, [width, o.height, thickness]));
  }
  const floorHolder = new Object3D();
  floorHolder.position.set(base.x, base.y + thickness / 2, base.z);
  parts.push(addStatic(world, floorHolder, [bottom * 1.8, thickness, bottom * 1.8]));

  // Scoring volume: the lower half of the cup, downward only, so a ball
  // bouncing on the rim does not count.
  const zone = new Object3D();
  zone.position.set(base.x, base.y + o.height * 0.4, base.z);
  const goal = world.createTransformEntity(zone);
  goal.addComponent(GoalZone, {
    size: [bottom * 1.6, o.height * 0.5, bottom * 1.6],
    points: o.points,
    requireDownward: true,
  });
  addTag(goal, 'goal_zone');
  parts.push(goal);

  return {
    cup,
    goal,
    dispose: () => {
      for (const part of parts) if (part.active) part.dispose();
    },
  };
}

function addStatic(world: World, holder: Object3D, dimensions: [number, number, number]): Entity {
  const entity = world.createTransformEntity(holder);
  entity.addComponent(PhysicsShape, { shape: PhysicsShapeType.Box, dimensions, restitution: 0.3, friction: 0.6 });
  entity.addComponent(PhysicsBody, { state: PhysicsState.Static });
  return entity;
}
