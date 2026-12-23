/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { expect, it, vi } from 'vitest';

// world.ts -> @iwsdk/xr-input -> cursor-visual.ts touches `document` at module
// load; provide a minimal canvas stub before importing.
vi.hoisted(() => {
  (globalThis as any).document = {
    createElement: () => ({
      getContext: () => ({
        arc: () => {},
        beginPath: () => {},
        clearRect: () => {},
        fill: () => {},
        fillStyle: '',
        lineWidth: 0,
        stroke: () => {},
        strokeStyle: '',
      }),
      height: 0,
      width: 0,
    }),
  };
});

const core = await import('../../src/index.js');

it('keeps a parent that reuses the slot of a destroyed entity', () => {
  const { Transform, Visibility } = core;
  const world = new core.World();
  world.scene = new core.Scene();
  world
    .registerComponent(Transform)
    .registerComponent(Visibility)
    .registerSystem(core.TransformSystem);
  world.sceneEntity = world.createTransformEntity(world.scene);
  const spawn = (parent = world.sceneEntity) =>
    world.createTransformEntity(new core.Object3D(), {
      parent,
      persistent: true,
    });
  spawn().destroy();
  const parent = spawn();
  expect(parent.generation).toBeGreaterThan(0);
  const child = spawn(parent);
  const other = spawn();
  other.object3D!.add(child.object3D!);
  parent.object3D!.add(child.object3D!);
  expect(child.getValue(Transform, 'parent')).toBe(parent);
  world.update(0, 0);
  expect(child.getValue(Transform, 'parent')).toBe(parent);
});
