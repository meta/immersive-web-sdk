/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFileSync } from 'node:fs';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, parseAst } from 'vite';
import { afterEach, describe, expect, it } from 'vitest';
import {
  IWSDK_FEATURES,
  assertExcludedFeaturesDisabled,
  assertScenesAvoidExcludedFeatures,
  collectFeatureComponentImports,
  describeExcludedComponentImports,
  describeExcludedFeatureLeaks,
  featureOfModule,
  resolveExcludedFeatures,
  rewriteFeatureLoaders,
  type IwsdkFeatureName,
} from '../src/bundle-exclude.js';
import { iwsdkDev } from '../src/index.js';

const PACKAGE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const CORE_LOADERS_SOURCE = path.resolve(
  PACKAGE_ROOT,
  '../core/src/init/features/loaders.ts',
);
const ALL_FEATURES = [...IWSDK_FEATURES];
const tempDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

interface FixtureOptions {
  main: string;
  exclude: IwsdkFeatureName[];
  features?: Record<string, unknown>;
}

async function buildFixture({ main, exclude, features }: FixtureOptions) {
  const root = await mkdtemp(path.join(PACKAGE_ROOT, '.bundle-exclude-'));
  tempDirectories.push(root);
  await mkdir(path.join(root, 'src'), { recursive: true });
  await mkdir(path.join(root, 'public', 'scenes'), { recursive: true });
  await writeFile(
    path.join(root, 'index.html'),
    '<script type="module" src="/src/main.ts"></script>',
  );
  await writeFile(path.join(root, 'src', 'main.ts'), main);
  await writeFile(
    path.join(root, 'public', 'scenes', 'main.iwsdk.scene.json'),
    '{}\n',
  );
  await writeFile(
    path.join(root, 'iwsdk.config.json'),
    `${JSON.stringify({
      version: 'iwsdk.project.v1',
      scene: './public/scenes/main.iwsdk.scene.json',
      world: { xr: false, features: features ?? { spatialUI: false } },
      dev: { emulator: { iwer: false } },
    })}\n`,
  );
  return (await build({
    configFile: false,
    root,
    publicDir: 'public',
    logLevel: 'silent',
    plugins: [iwsdkDev({ https: false, bundle: { exclude } })],
    build: { write: false, target: 'esnext' },
  })) as { output: Array<{ fileName: string; code?: string }> };
}

describe('bundle.exclude configuration', () => {
  it('lists the same features as core', () => {
    const source = readFileSync(CORE_LOADERS_SOURCE, 'utf8');
    const names = source
      .match(/FEATURE_NAMES = \[([^\]]+)\]/)![1]
      .match(/'([A-Za-z]+)'/g)!
      .map((name) => name.slice(1, -1));
    expect(names).toEqual(ALL_FEATURES);
  });

  it('rejects unknown features and suggests the right name', () => {
    expect(resolveExcludedFeatures(['physics', 'audio'])).toEqual(
      new Set(['physics', 'audio']),
    );
    expect(() => resolveExcludedFeatures(['ui'])).toThrow(
      /unknown feature "ui" \(did you mean "spatialUI"\?\)/,
    );
    expect(() => resolveExcludedFeatures(['scene-understanding'])).toThrow(
      /did you mean "sceneUnderstanding"/,
    );
  });

  it('rejects a manifest that enables an excluded feature', () => {
    const excluded = new Set<IwsdkFeatureName>(['grabbing', 'layers']);
    expect(() =>
      assertExcludedFeaturesDisabled(
        { world: { features: { grabbing: false } } },
        excluded,
      ),
    ).not.toThrow();
    expect(() =>
      assertExcludedFeaturesDisabled(
        {
          world: {
            features: { grabbing: { useHandPinchForGrab: true } },
            xr: { features: { layers: true } },
          },
        },
        excluded,
      ),
    ).toThrow(
      /"grabbing" \(world\.features\.grabbing.*"layers" \(world\.xr\.features\.layers.*enables them/,
    );
  });

  it('rejects scenes that use an excluded feature’s components', async () => {
    const root = await mkdtemp(path.join(PACKAGE_ROOT, '.bundle-exclude-'));
    tempDirectories.push(root);
    const scene = path.join(root, 'main.iwsdk.scene.json');
    await writeFile(
      scene,
      JSON.stringify({
        nodes: [
          {
            components: {
              'com.iwsdk.components.AudioSource': {},
              Transform: {},
            },
            children: [{ components: { PanelUI: {} } }],
          },
        ],
      }),
    );
    await expect(
      assertScenesAvoidExcludedFeatures(
        [scene],
        undefined,
        root,
        new Set(['physics']),
      ),
    ).resolves.toBeUndefined();
    await expect(
      assertScenesAvoidExcludedFeatures(
        [scene],
        undefined,
        root,
        new Set(['audio', 'spatialUI']),
      ),
    ).rejects.toThrow(
      /main\.iwsdk\.scene\.json uses AudioSource from "audio"[\s\S]*uses PanelUI from "spatialUI"/,
    );
  });
});

describe('rewriteFeatureLoaders', () => {
  const loaders = `export const FEATURE_LOADERS = {
    audio: () => import('./audio.js'),
    spatialUI: () => import('./spatial-ui.js'),
};`;
  const id = '/app/node_modules/@iwsdk/core/dist/init/features/loaders.js';

  it('replaces only excluded feature imports', () => {
    const rewritten = rewriteFeatureLoaders(
      loaders,
      `${id}?v=123`,
      new Set(['spatialUI']),
    );
    expect(rewritten).toContain("audio: () => import('./audio.js')");
    expect(rewritten).toContain('spatialUI: () => Promise.resolve({})');
  });

  it('leaves other modules and empty exclusions alone', () => {
    expect(
      rewriteFeatureLoaders(loaders, '/app/src/loaders.js', new Set(['audio'])),
    ).toBeNull();
    expect(rewriteFeatureLoaders(loaders, id, new Set())).toBeNull();
  });

  it('fails loudly when core stops loading a feature that way', () => {
    expect(() =>
      rewriteFeatureLoaders(loaders, id, new Set(['physics'])),
    ).toThrow(/no longer loads the "physics" feature/);
  });
});

describe('excluded feature leak check', () => {
  it('attributes core systems and feature-only packages, not components', () => {
    const excluded = new Set<IwsdkFeatureName>(['spatialUI', 'physics']);
    const core = '/repo/node_modules/@iwsdk/core/dist';
    expect(featureOfModule(`${core}/ui/ui.js`, excluded)).toBe('spatialUI');
    expect(
      featureOfModule(`${core}/ui/panel-components.js`, excluded),
    ).toBeUndefined();
    expect(
      featureOfModule(`${core}/physics/physicsBody.js`, excluded),
    ).toBeUndefined();
    expect(
      featureOfModule(
        '/repo/node_modules/@babylonjs/havok/lib/esm/HavokPhysics_es.js',
        excluded,
      ),
    ).toBe('physics');
    expect(
      featureOfModule(`${core}/grab/grab-system.js`, excluded),
    ).toBeUndefined();
  });

  it('names the app file that pulls excluded code in', () => {
    const core = '/repo/node_modules/@iwsdk/core/dist';
    const importers: Record<string, string[]> = {
      [`${core}/ui/ui.js`]: [`${core}/ui/index.js`],
      [`${core}/ui/index.js`]: [`${core}/index.js`],
      [`${core}/index.js`]: ['/repo/src/panel.ts'],
    };
    const message = describeExcludedFeatureLeaks(
      [
        ['/repo/node_modules/yoga-layout/dist/index.js', 900],
        [`${core}/ui/ui.js`, 300],
        [`${core}/ui/follow.js`, 0],
      ],
      {
        getModuleInfo: (id) => ({
          importers: importers[id] ?? [],
          dynamicImporters: [],
        }),
      },
      new Set(['spatialUI']),
      '/repo',
    );
    expect(message).toContain(
      '"spatialUI": 2 module(s) still bundled; via src/panel.ts → ' +
        '@iwsdk/core/dist/index.js → @iwsdk/core/dist/ui/index.js → ' +
        '@iwsdk/core/dist/ui/ui.js',
    );
  });

  it('names the app file that imports a bundled export', () => {
    const core = '/repo/node_modules/@iwsdk/core/dist';
    const message = describeExcludedFeatureLeaks(
      [[`${core}/ui/ui.js`, 300]],
      {
        getModuleInfo: (id) => ({
          importers: id.endsWith('ui.js') ? [`${core}/index.js`] : [],
          dynamicImporters: [],
          exports: id.endsWith('ui.js') ? ['PanelUISystem', 'PanelUI'] : [],
        }),
      },
      new Set(['spatialUI']),
      '/repo',
      new Map([
        ['/repo/src/assets.ts', ['defineAssets']],
        ['/repo/src/panel.ts', ['World', 'PanelUISystem']],
      ]),
    );
    expect(message).toContain(
      '"spatialUI": 1 module(s) still bundled; src/panel.ts imports PanelUISystem',
    );
  });
});

describe('feature component imports', () => {
  it('maps value imports from @iwsdk/core to features', () => {
    const program = parseAst(
      `import { AudioSource, World, PanelUI as Panel } from '@iwsdk/core';
import { OneHandGrabbable } from './local.js';
import * as IWSDK from '@iwsdk/core';`,
    ) as unknown as Parameters<typeof collectFeatureComponentImports>[0];
    expect(collectFeatureComponentImports(program)).toEqual(
      new Map([
        ['audio', ['AudioSource']],
        ['spatialUI', ['PanelUI']],
      ]),
    );
  });

  it('reports only excluded features', () => {
    const imports = new Map([
      ['/repo/src/sound.ts', ['AudioSource', 'World']],
      ['/repo/src/grab.ts', ['Grabbed']],
    ]);
    expect(
      describeExcludedComponentImports(imports, new Set(['physics']), '/repo'),
    ).toBeNull();
    expect(
      describeExcludedComponentImports(imports, new Set(['audio']), '/repo'),
    ).toContain('src/sound.ts imports AudioSource from "audio"');
  });
});

describe('bundle.exclude builds', () => {
  const WORLD_ONLY = `import { World } from '@iwsdk/core';
World.create(document.body, { xr: false, features: { spatialUI: false } });`;

  it('emits no chunk for any excluded feature', async () => {
    const result = await buildFixture({
      main: WORLD_ONLY,
      exclude: ALL_FEATURES,
    });
    const files = result.output.map((output) => output.fileName);
    for (const chunk of [
      'audio',
      'camera',
      'gaze',
      'grabbing',
      'layers',
      'locomotion',
      'physics',
      'spatial-ui',
    ]) {
      // Feature chunks are `<name>-<8-char hash>.js`; `physics-worker-…` is
      // a separate, never-fetched worker asset.
      const chunkFile = new RegExp(`^assets/${chunk}-[\\w-]{8}\\.js$`);
      expect(files.filter((file) => chunkFile.test(file))).toEqual([]);
    }
    const code = result.output.map((output) => output.code ?? '').join('\n');
    expect(code).not.toContain('HavokPhysics');
    expect(code).not.toContain('yoga');
  }, 120_000);

  it('keeps feature chunks when nothing is excluded', async () => {
    const result = await buildFixture({ main: WORLD_ONLY, exclude: [] });
    const files = result.output.map((output) => output.fileName);
    expect(
      files.some((file) => /^assets\/spatial-ui-[\w-]{8}\.js$/.test(file)),
    ).toBe(true);
    expect(
      files.some((file) => /^assets\/audio-[\w-]{8}\.js$/.test(file)),
    ).toBe(true);
  }, 120_000);

  it('fails when app code still imports an excluded feature', async () => {
    await expect(
      buildFixture({
        main: `import { PanelUISystem, World } from '@iwsdk/core';
World.create(document.body, { xr: false }).then((world) =>
  world.registerSystem(PanelUISystem),
);`,
        exclude: ['spatialUI'],
      }),
    ).rejects.toThrow(
      /app code still imports:[\s\S]*"spatialUI"[\s\S]*src\/main\.ts imports PanelUISystem/,
    );
  }, 120_000);

  it('fails when app code adds an excluded feature’s component', async () => {
    await expect(
      buildFixture({
        main: `import { AudioSource, World } from '@iwsdk/core';
World.create(document.body, { xr: false, features: { spatialUI: false } }).then(
  (world) => world.createEntity().addComponent(AudioSource, { src: 'a.mp3' }),
);`,
        exclude: ['audio'],
      }),
    ).rejects.toThrow(/src\/main\.ts imports AudioSource from "audio"/);
  }, 120_000);

  it('fails when the project enables an excluded feature', async () => {
    await expect(
      buildFixture({
        main: WORLD_ONLY,
        exclude: ['locomotion'],
        features: { spatialUI: false, locomotion: true },
      }),
    ).rejects.toThrow(/removes "locomotion" \(world\.features\.locomotion/);
  }, 120_000);
});
