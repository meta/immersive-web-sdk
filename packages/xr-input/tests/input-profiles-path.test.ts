/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Group, Object3D, PerspectiveCamera, Scene } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PROFILES_PATH,
  getInputProfilesPath,
  loadInputProfile,
  setInputProfilesPath,
} from '../src/gamepad/input-profiles.js';
import { XRInputVisualAdapter } from '../src/visual/adapter/base-visual-adapter.js';

const inputSource = {
  handedness: 'left',
  profiles: ['meta-quest-touch-plus'],
  gamepad: { mapping: 'xr-standard', buttons: [], axes: [] },
} as unknown as XRInputSource;

class StubVisual {
  static assetKeyPrefix = 'profiles-path-test';
  model = new Object3D();
  constructor(..._args: unknown[]) {}
  init() {}
  connect() {}
}

afterEach(() => {
  setInputProfilesPath(undefined);
  XRInputVisualAdapter.visualCache.clear();
});

describe('input profiles path', () => {
  it('defaults to the public input-profile assets', () => {
    expect(getInputProfilesPath()).toBe(DEFAULT_PROFILES_PATH);
    expect(loadInputProfile(inputSource).assetPath).toBe(
      `${DEFAULT_PROFILES_PATH}/meta-quest-touch-plus/left.glb`,
    );
  });

  it('loads models from a configured path', () => {
    setInputProfilesPath('./input-profiles/');
    expect(loadInputProfile(inputSource).assetPath).toBe(
      './input-profiles/meta-quest-touch-plus/left.glb',
    );
  });

  it('falls back to the public assets for a model missing locally', async () => {
    setInputProfilesPath('./input-profiles');
    const scene = new Group();
    scene.add(new Object3D());
    const loadGLTF = vi.fn(async (url: string) => {
      if (url.startsWith('./input-profiles/')) {
        throw new Error('404');
      }
      return { scene };
    });
    const { layout, assetPath } = loadInputProfile(inputSource);
    const visual = await XRInputVisualAdapter.createVisual(
      StubVisual as any,
      inputSource,
      layout,
      true,
      new Scene(),
      new PerspectiveCamera(),
      { loadGLTF } as any,
      assetPath,
    );
    expect(visual).toBeInstanceOf(StubVisual);
    expect(loadGLTF.mock.calls.map(([url]) => url)).toEqual([
      './input-profiles/meta-quest-touch-plus/left.glb',
      `${DEFAULT_PROFILES_PATH}/meta-quest-touch-plus/left.glb`,
    ]);
  });
});
