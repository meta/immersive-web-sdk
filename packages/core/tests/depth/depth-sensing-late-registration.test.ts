/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { signal } from '@preact/signals-core';
import { World } from 'elics';
import { describe, expect, it, vi } from 'vitest';
import {
  DepthOccludable,
  OcclusionShadersMode,
} from '../../src/depth/depth-occludable.js';
import { DepthSensingSystem } from '../../src/depth/depth-sensing-system.js';
import type { Entity } from '../../src/ecs/entity.js';
import {
  BoxGeometry,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PerspectiveCamera,
  Scene,
} from '../../src/runtime/three.js';

describe('DepthSensingSystem late registration', () => {
  it('initializes DepthOccludable entities that qualified before system registration', () => {
    const world = createDepthWorld();
    world.registerComponent(DepthOccludable);

    const material = new MeshBasicMaterial();
    const entity = world.createEntity() as Entity;
    entity.object3D = new Mesh(new BoxGeometry(1, 1, 1), material);
    entity.addComponent(DepthOccludable, {
      mode: OcclusionShadersMode.MinMaxSoftOcclusion,
    });

    expect(material.transparent).toBe(false);

    world.registerSystem(DepthSensingSystem);

    const system = world.getSystem(DepthSensingSystem)!;
    const occluding = (entity.object3D as Mesh).material as MeshBasicMaterial;
    expect(occluding).not.toBe(material);
    expect(occluding.transparent).toBe(true);
    expect(material.transparent).toBe(false);
    expect((system as any).entityShaderMap.has(entity)).toBe(true);
    expect((system as any).minMaxEntityCount).toBe(1);

    world.unregisterSystem(DepthSensingSystem);
  });
});

describe('DepthSensingSystem shared materials', () => {
  it('occludes only DepthOccludable entities when a material is shared', () => {
    const world = createDepthWorld();
    world.registerComponent(DepthOccludable);
    world.registerSystem(DepthSensingSystem);

    const shared = new MeshBasicMaterial();
    const hook = vi.fn();
    shared.onBeforeCompile = hook;
    const geometry = new BoxGeometry(1, 1, 1);
    const ring = world.createEntity() as Entity;
    const ringRoot = new Object3D();
    const ringA = new Mesh(geometry, shared);
    const ringB = new Mesh(geometry, [shared, shared]);
    ringRoot.add(ringA, ringB);
    ring.object3D = ringRoot;
    const cube = new Mesh(geometry, shared);

    ring.addComponent(DepthOccludable);

    // The reference object keeps the untouched shared material.
    expect(cube.material).toBe(shared);
    expect(shared.transparent).toBe(false);
    // The occludable entity's meshes share one clone of it.
    const clone = ringA.material as MeshBasicMaterial;
    expect(clone).not.toBe(shared);
    expect(clone.transparent).toBe(true);
    expect(ringB.material).toEqual([clone, clone]);
    // The app's own compile hook still runs first.
    const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' };
    clone.onBeforeCompile(shader as any, {} as any);
    expect(hook).toHaveBeenCalledTimes(1);

    const dispose = vi.spyOn(clone, 'dispose');
    ring.removeComponent(DepthOccludable);
    expect(ringA.material).toBe(shared);
    expect(ringB.material).toEqual([shared, shared]);
    expect(dispose).toHaveBeenCalledTimes(1);

    world.unregisterSystem(DepthSensingSystem);
  });
});

function createDepthWorld(): World {
  const world = new World() as World & Record<string, any>;
  const xr = {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    getSession: vi.fn(() => null),
    getFrame: vi.fn(() => null),
  };
  world.camera = new PerspectiveCamera();
  world.globals = {};
  world.input = {};
  world.player = new Object3D();
  world.playerEntity = {};
  world.playerHeadEntity = {};
  world.renderer = { xr };
  world.scene = new Scene();
  world.session = undefined;
  world.visibilityState = signal('non-immersive');
  return world;
}
