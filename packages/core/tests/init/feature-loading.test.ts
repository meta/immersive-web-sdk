/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  FEATURE_LOADERS,
  FEATURE_NAMES,
} from '../../src/init/features/loaders.js';
import {
  enabledFeatures,
  extractConfiguration,
  loadFeatureModules,
  type WorldOptions,
} from '../../src/init/world-initializer.js';

// world-initializer -> runtime barrel -> xr-input cursor-visual.ts touches
// `document` at module load; provide a minimal canvas stub before importing.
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

function enabled(options: WorldOptions) {
  return Object.fromEntries(
    enabledFeatures(options, extractConfiguration(options)),
  );
}

describe('enabledFeatures', () => {
  it('turns on only audio and spatial UI by default, implicitly', () => {
    expect(enabled({})).toEqual({
      audio: { explicit: false },
      spatialUI: { explicit: false },
    });
  });

  it('marks configured features as explicit', () => {
    expect(
      enabled({
        features: {
          spatialUI: { kit: 'horizon' },
          locomotion: { useWorker: false },
          grabbing: true,
          physics: false,
          camera: true,
        },
      }),
    ).toEqual({
      audio: { explicit: false },
      camera: { explicit: true },
      grabbing: { explicit: true },
      locomotion: { explicit: true },
      spatialUI: { explicit: true },
    });
  });

  it('drops spatial UI when the app turns it off', () => {
    expect(enabled({ features: { spatialUI: false } })).toEqual({
      audio: { explicit: false },
    });
  });

  it('derives layers and gaze from XR session features', () => {
    const xr = {
      features: { layers: true, gazeTracking: true },
    } as WorldOptions['xr'];
    expect(enabled({ xr })).toMatchObject({
      gaze: { explicit: true },
      layers: { explicit: true },
    });
    // Layers need an XR session; gaze registration does not check xr.enabled.
    expect(enabled({ xr: false }).layers).toBeUndefined();
  });
});

describe('feature modules', () => {
  it('has one loader per feature name', () => {
    expect(Object.keys(FEATURE_LOADERS).sort()).toEqual(
      [...FEATURE_NAMES].sort(),
    );
  });

  it.each(FEATURE_NAMES)('loads an installable %s module', async (name) => {
    const module = await FEATURE_LOADERS[name]();
    expect(typeof module.install).toBe('function');
  });

  it('keeps every loader specifier a literal the vite plugin can rewrite', () => {
    const source = readFileSync(
      new URL('../../src/init/features/loaders.ts', import.meta.url),
      'utf8',
    );
    for (const name of FEATURE_NAMES) {
      expect(source).toMatch(
        new RegExp(`\\b${name}: \\(\\) => import\\('\\./[a-z-]+\\.js'\\)`),
      );
    }
  });
});

describe('loadFeatureModules', () => {
  it('skips an excluded default feature and loads only enabled ones', async () => {
    const audio = vi
      .spyOn(FEATURE_LOADERS, 'audio')
      .mockResolvedValue({ install: undefined });
    const physics = vi.spyOn(FEATURE_LOADERS, 'physics');
    const options: WorldOptions = { features: { spatialUI: false } };
    try {
      const modules = await loadFeatureModules(
        options,
        extractConfiguration(options),
      );
      expect(modules).toEqual({});
      expect(audio).toHaveBeenCalledOnce();
      expect(physics).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('rejects an explicitly enabled feature that the build excluded', async () => {
    vi.spyOn(FEATURE_LOADERS, 'grabbing').mockResolvedValue({
      install: undefined,
    });
    const options: WorldOptions = {
      features: { grabbing: true, spatialUI: false },
    };
    try {
      await expect(
        loadFeatureModules(options, extractConfiguration(options)),
      ).rejects.toThrow(
        /"grabbing" feature is enabled, but this build excludes it/,
      );
    } finally {
      vi.restoreAllMocks();
    }
  });
});

describe('workers flag', () => {
  function configFor(
    loader: () => Promise<{ install?: (world: any, options: any) => void }>,
    options: unknown,
  ) {
    return loader().then((module) => {
      const calls: Array<{ configData?: Record<string, unknown> }> = [];
      const world = {
        registerComponent: () => world,
        registerSystem: (_system: unknown, init: (typeof calls)[number]) => {
          calls.push(init);
          return world;
        },
      };
      module.install!(world, options);
      return calls[0].configData;
    });
  }

  it('keeps useWorker as configured when workers are allowed', async () => {
    expect(
      await configFor(FEATURE_LOADERS.locomotion, { useWorker: true }),
    ).toEqual({ useWorker: true });
    expect(await configFor(FEATURE_LOADERS.physics, undefined)).toBeUndefined();
  });

  it('runs locomotion and physics on the main thread without workers', async () => {
    (globalThis as any).__IWSDK_WORKERS__ = false;
    try {
      expect(
        await configFor(FEATURE_LOADERS.locomotion, {
          useWorker: true,
          enableJumping: false,
        }),
      ).toEqual({ useWorker: false, enableJumping: false });
      expect(await configFor(FEATURE_LOADERS.physics, undefined)).toEqual({
        useWorker: false,
      });
    } finally {
      delete (globalThis as any).__IWSDK_WORKERS__;
    }
  });
});
