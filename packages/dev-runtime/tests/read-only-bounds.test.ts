/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  BatchedMesh,
  Bone,
  Box3,
  BoxGeometry,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
} from '@iwsdk/core';
import { describe, expect, it } from 'vitest';
import {
  geometryBoundsInto,
  localBoundsInto,
} from '../src/read-only-bounds.js';
import { getRenderStats } from '../src/scene-tools.js';
import { SceneTargetResolver } from '../src/target-resolver.js';

const material = new MeshBasicMaterial();

function renderer() {
  return {
    constructor: { name: 'TestRenderer' },
    domElement: { height: 1, width: 1 },
    getClearAlpha: () => 1,
    getPixelRatio: () => 1,
    info: {
      memory: { geometries: 0, textures: 0 },
      programs: [],
      render: { calls: 0, lines: 0, points: 0, triangles: 0 },
    },
    shadowMap: { enabled: false },
    toneMapping: 0,
    toneMappingExposure: 1,
  };
}

function skinned(): SkinnedMesh {
  const geometry = new BoxGeometry(1, 1, 1);
  const count = geometry.attributes.position.count;
  geometry.setAttribute(
    'skinIndex',
    new Uint16BufferAttribute(new Array(count * 4).fill(0), 4),
  );
  geometry.setAttribute(
    'skinWeight',
    new Float32BufferAttribute(
      Array.from({ length: count * 4 }, (_, i) => (i % 4 === 0 ? 1 : 0)),
      4,
    ),
  );
  const mesh = new SkinnedMesh(geometry, material);
  const bone = new Bone();
  mesh.add(bone);
  mesh.bind(new Skeleton([bone]));
  bone.position.set(5, 0, 0);
  mesh.updateMatrixWorld(true);
  return mesh;
}

function batched(): BatchedMesh {
  const mesh = new BatchedMesh(2, 100, 200, material);
  const id = mesh.addGeometry(new BoxGeometry(1, 1, 1));
  const a = mesh.addInstance(id);
  const b = mesh.addInstance(id);
  mesh.setMatrixAt(a, new Matrix4().makeTranslation(-2, 0, 0));
  mesh.setMatrixAt(b, new Matrix4().makeTranslation(3, 0, 0));
  return mesh;
}

describe('read-only bounds', () => {
  it('computes geometry bounds, morph targets included, without storing them', () => {
    const geometry = new BoxGeometry(2, 2, 2);
    geometry.morphAttributes.position = [
      new Float32BufferAttribute(
        Array.from(
          { length: geometry.attributes.position.count * 3 },
          (_, i) => (i % 3 === 0 ? 4 : 0),
        ),
        3,
      ),
    ];
    geometry.morphTargetsRelative = true;
    const box = geometryBoundsInto(geometry, new Box3());
    expect(geometry.boundingBox).toBeNull();
    geometry.computeBoundingBox();
    expect(box.equals(geometry.boundingBox!)).toBe(true);
  });

  it('matches three for plain, instanced, skinned and batched meshes and leaves every cache null', () => {
    const plain = new Mesh(new BoxGeometry(1, 2, 3), material);
    const instanced = new InstancedMesh(new BoxGeometry(1, 1, 1), material, 2);
    instanced.setMatrixAt(0, new Matrix4().makeTranslation(0, 4, 0));
    instanced.setMatrixAt(1, new Matrix4().makeTranslation(0, -4, 0));
    const skin = skinned();
    const batch = batched();
    for (const object of [plain, instanced, skin, batch]) {
      const ours = localBoundsInto(object, new Box3(), false)!;
      expect(object.geometry.boundingBox).toBeNull();
      expect(
        (object as unknown as { boundingBox?: Box3 | null }).boundingBox ??
          null,
      ).toBeNull();
      if (object === batch) {
        const infos = (
          batch as unknown as { _geometryInfo: { boundingBox: unknown }[] }
        )._geometryInfo;
        expect(infos.every((info) => info.boundingBox === null)).toBe(true);
      }
      let reference: Box3;
      if (object === plain) {
        plain.geometry.computeBoundingBox();
        reference = plain.geometry.boundingBox!;
      } else {
        const special = object as unknown as {
          computeBoundingBox(): void;
          boundingBox: Box3;
        };
        special.computeBoundingBox();
        reference = special.boundingBox;
      }
      expect(ours.min.toArray()).toEqual(reference.min.toArray());
      expect(ours.max.toArray()).toEqual(reference.max.toArray());
    }
    // Skinned positions follow the bone (moved 5 m along x).
    expect(localBoundsInto(skin, new Box3(), false)!.min.x).toBeCloseTo(4.5);
  });

  it('reuses a box three already holds only when asked, and never changes it', () => {
    const mesh = new Mesh(new BoxGeometry(1, 1, 1), material);
    const custom = new Box3(new Vector3(-9, -9, -9), new Vector3(9, 9, 9));
    mesh.geometry.boundingBox = custom;
    expect(localBoundsInto(mesh, new Box3(), true)!.max.x).toBe(9);
    expect(localBoundsInto(mesh, new Box3(), false)!.max.x).toBe(0.5);
    expect(mesh.geometry.boundingBox).toBe(custom);
    expect(custom.max.x).toBe(9);

    const batch = batched();
    const own = new Box3(new Vector3(-1, -1, -1), new Vector3(1, 1, 1));
    batch.boundingBox = own;
    expect(localBoundsInto(batch, new Box3(), false)!.max.x).toBe(3.5);
    expect(batch.boundingBox).toBe(own);
    expect(own.max.x).toBe(1);
  });

  it('skips meshes that only flag themselves instanced (UIKit panels and glyphs) instead of throwing', () => {
    // UIKit's InstancedPanelMesh / InstancedGlyphMesh extend Mesh, set isInstancedMesh and count, and have no
    // getMatrixAt; computeBoundingBox() was a no-op for them, so they added no bounds.
    const lookalike = Object.assign(
      new Mesh(new BoxGeometry(1, 1, 1), material),
      {
        isInstancedMesh: true,
        count: 3,
      },
    );
    expect(localBoundsInto(lookalike, new Box3(), false)).toBeNull();
    const own = new Box3(new Vector3(-2, -2, -2), new Vector3(2, 2, 2));
    Object.assign(lookalike, { boundingBox: own });
    expect(localBoundsInto(lookalike, new Box3(), false)!.max.x).toBe(2);
    expect(lookalike.geometry.boundingBox).toBeNull();
  });

  it('get_render_stats leaves geometry.boundingBox null', () => {
    const scene = new Scene();
    const root = new Group();
    const plain = new Mesh(new BoxGeometry(1, 1, 1), material);
    const instanced = new InstancedMesh(new BoxGeometry(1, 1, 1), material, 1);
    const skin = skinned();
    const batch = batched();
    root.add(plain, instanced, skin, batch);
    scene.add(root);
    const stats = getRenderStats({
      getActiveRoot: () => root,
      renderer: renderer(),
      scene,
    } as any);
    expect(stats.worldBounds).not.toBeNull();
    expect(stats.worldBounds!.max[0]).toBeCloseTo(5.5);
    for (const object of [plain, instanced, skin, batch]) {
      expect(object.geometry.boundingBox).toBeNull();
      expect(object.geometry.boundingSphere).toBeNull();
    }
    expect(instanced.boundingBox).toBeNull();
    expect(skin.boundingBox).toBeNull();
    expect(batch.boundingBox).toBeNull();
  });

  it('the target resolver leaves geometry.boundingBox null', () => {
    const scene = new Scene();
    const player = new Group();
    const camera = new PerspectiveCamera();
    player.add(camera);
    scene.add(player);
    const mesh = new Mesh(new BoxGeometry(1, 1, 1), material);
    mesh.name = 'crate';
    mesh.position.set(0, 1, -2);
    scene.add(mesh);
    const entity = {
      active: true,
      index: 0,
      object3D: mesh,
      getComponents: () => [{ id: 'RayInteractable' }],
    };
    mesh.entityIdx = 0;
    const resolver = new SceneTargetResolver({
      scene,
      player,
      camera,
      entityManager: { getEntityByIndex: () => entity },
    } as any);
    const [listed] = resolver.list();
    expect(listed.name).toBe('crate');
    expect(listed.size).toEqual({ x: 1, y: 1, z: 1 });
    expect(
      resolver.resolve('crate', { intent: 'press' } as any),
    ).not.toBeNull();
    expect(mesh.geometry.boundingBox).toBeNull();
    expect(mesh.geometry.boundingSphere).toBeNull();
  });
});
