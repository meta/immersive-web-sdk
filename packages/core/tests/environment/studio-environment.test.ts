/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { describe, expect, it } from 'vitest';
import { defineAssets } from '../../src/asset/asset-manager.js';
import { studioEnvironmentAssets } from '../../src/environment/studio-environment.js';
import {
  Box3,
  DataTexture,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from '../../src/runtime/index.js';

const floorTexture = (assets: ReturnType<typeof studioEnvironmentAssets>) =>
  (
    (assets['studio-floor'].children[0] as Mesh)
      .material as MeshStandardMaterial
  ).map as DataTexture;

describe('studioEnvironmentAssets', () => {
  it('gives the studio floor and stage as catalog entries defineAssets accepts', () => {
    const assets = defineAssets({ ...studioEnvironmentAssets() });
    expect(Object.keys(assets)).toEqual(['studio-floor', 'stage']);
    const size = new Box3()
      .setFromObject(assets['studio-floor'])
      .getSize(new Vector3());
    expect(size.x).toBeCloseTo(36);
    expect(size.z).toBeCloseTo(36);
    const stage = new Box3().setFromObject(assets.stage).getSize(new Vector3());
    expect(stage.x).toBeCloseTo(3.7, 1);
  });

  it('applies the theme: floor and line colours, sizes', () => {
    const plain = floorTexture(studioEnvironmentAssets());
    // The default clay, sRGB bytes of #EAE6DF at a texel away from the lattice line.
    expect(Array.from(plain.image.data.slice(0, 3))).toEqual([
      0xea, 0xe6, 0xdf,
    ]);
    const night = studioEnvironmentAssets({
      floorColor: '#102030',
      floorSize: 20,
      stageRadius: 1,
    });
    expect(Array.from(floorTexture(night).image.data.slice(0, 3))).toEqual([
      0x10, 0x20, 0x30,
    ]);
    expect(
      new Box3().setFromObject(night['studio-floor']).getSize(new Vector3()).x,
    ).toBeCloseTo(20);
    expect(
      new Box3().setFromObject(night.stage).getSize(new Vector3()).x,
    ).toBeCloseTo(2, 1);
  });
});
