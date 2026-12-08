/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomBytes } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { afterEach, describe, expect, it } from 'vitest';
import {
  BUNDLE_REPORT_ENV,
  buildBundleReport,
  unusedStartupFeatureHint,
  type BundleReport,
  type ReportChunk,
} from '../src/bundle-report.js';
import { iwsdkDev } from '../src/index.js';

const PACKAGE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const CORE = '/app/node_modules/@iwsdk/core/dist';
const tempDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

function chunk(
  fileName: string,
  modules: string[],
  options: { isEntry?: boolean; imports?: string[]; bytes?: number } = {},
): ReportChunk {
  return {
    fileName,
    // Random, so the gzipped size tracks `bytes`.
    code: randomBytes(options.bytes ?? 100).toString('base64'),
    isEntry: options.isEntry ?? false,
    imports: options.imports ?? [],
    modules: Object.fromEntries(
      modules.map((id) => [id, { renderedLength: 1 }]),
    ),
  };
}

function report(overrides: Partial<Parameters<typeof buildBundleReport>[0]>) {
  return buildBundleReport({
    chunks: [
      chunk('assets/index.js', ['/app/src/main.ts', `${CORE}/index.js`], {
        isEntry: true,
      }),
      chunk('assets/world-initializer.js', [
        `${CORE}/init/world-initializer.js`,
        `${CORE}/init/features/loaders.js`,
      ]),
      chunk(
        'assets/spatial-ui.js',
        [`${CORE}/init/features/spatial-ui.js`, `${CORE}/ui/ui.js`],
        { bytes: 20_000 },
      ),
      chunk('assets/audio.js', [`${CORE}/init/features/audio.js`]),
      chunk('assets/physics.js', [
        `${CORE}/init/features/physics.js`,
        `${CORE}/physics/physics-system.js`,
      ]),
    ],
    graph: { getModuleInfo: () => null },
    root: '/app',
    manifest: { world: { features: { physics: false } } },
    excluded: new Set(),
    sceneUsage: [],
    coreImports: new Map(),
    hasUIKitMLFiles: false,
    ...overrides,
  });
}

function feature(result: BundleReport, name: string) {
  return result.features.find((entry) => entry.feature === name)!;
}

describe('buildBundleReport', () => {
  it('flags default-on features nothing uses as startup savings', () => {
    const result = report({});
    expect(feature(result, 'spatialUI')).toMatchObject({
      status: 'on',
      enabledBy: 'default',
      recommendation: 'exclude',
      saves: 'startup',
    });
    expect(feature(result, 'physics')).toMatchObject({
      status: 'off',
      recommendation: 'exclude',
      saves: 'dist',
    });
    expect(feature(result, 'spatialUI').chunkGzipBytes).toBeGreaterThan(10_000);
    expect(result.startupGzipBytes).toBeGreaterThan(
      result.entryGzipBytes + feature(result, 'spatialUI').chunkGzipBytes,
    );
    expect(result.suggestedConfig).toContain('"spatialUI"');
  });

  it('keeps features the project uses and names the evidence', () => {
    const result = report({
      manifest: {
        world: { features: { grabbing: true, spatialUI: { kit: 'horizon' } } },
      },
      sceneUsage: [
        {
          file: 'public/scenes/main.iwsdk.scene.json',
          feature: 'audio',
          components: ['AudioSource'],
        },
      ],
      coreImports: new Map([['/app/src/physics.ts', ['PhysicsBody']]]),
      hasUIKitMLFiles: true,
    });
    expect(feature(result, 'spatialUI').usedBy).toEqual([
      'turned on by world.features.spatialUI in iwsdk.config.json',
      'public/ has .uikitml files',
    ]);
    expect(feature(result, 'audio')).toMatchObject({
      recommendation: 'keep',
      usedBy: ['public/scenes/main.iwsdk.scene.json uses AudioSource'],
    });
    expect(feature(result, 'physics')).toMatchObject({
      recommendation: 'keep',
      usedBy: ['src/physics.ts imports PhysicsBody'],
    });
    expect(feature(result, 'grabbing').recommendation).toBe('keep');
  });

  it('attributes feature systems in startup chunks to the importing file', () => {
    const result = report({
      chunks: [
        chunk(
          'assets/index.js',
          [
            '/app/src/main.ts',
            `${CORE}/index.js`,
            `${CORE}/audio/audio-utils.js`,
          ],
          { isEntry: true },
        ),
      ],
      graph: {
        getModuleInfo: (id) => ({
          importers: [],
          dynamicImporters: [],
          exports: id.endsWith('audio-utils.js') ? ['AudioUtils'] : [],
        }),
      },
      coreImports: new Map([['/app/src/robot.ts', ['AudioUtils', 'World']]]),
    });
    expect(feature(result, 'audio').usedBy).toEqual([
      'its code is in the startup bundle: src/robot.ts imports AudioUtils',
    ]);
  });

  it('reports excluded features and merges them into the suggestion', () => {
    const result = report({ excluded: new Set(['physics', 'camera']) });
    expect(feature(result, 'physics')).toMatchObject({
      status: 'excluded',
      recommendation: 'excluded',
    });
    expect(result.suggestedExclude).not.toContain('physics');
    expect(result.suggestedConfig).toMatch(/"camera".*"physics".*"spatialUI"/);
  });

  it('hints only when unused startup features are worth it', () => {
    expect(unusedStartupFeatureHint(report({}))).toMatch(
      /^\[IWSDK\] audio and spatialUI are on but nothing in the project uses them \(\d+ KB gzipped at startup\)/,
    );
    const small = report({
      manifest: { world: { features: { spatialUI: false } } },
    });
    // Only audio (a ~100 byte chunk here) is unused at startup.
    expect(feature(small, 'audio').saves).toBe('startup');
    expect(unusedStartupFeatureHint(small)).toBeNull();
  });
});

describe('bundle report builds', () => {
  it(`writes the report to ${BUNDLE_REPORT_ENV}`, async () => {
    const root = await mkdtemp(path.join(PACKAGE_ROOT, '.bundle-report-'));
    tempDirectories.push(root);
    await mkdir(path.join(root, 'src'), { recursive: true });
    await mkdir(path.join(root, 'public', 'scenes'), { recursive: true });
    await writeFile(
      path.join(root, 'index.html'),
      '<script type="module" src="/src/main.ts"></script>',
    );
    await writeFile(
      path.join(root, 'src', 'main.ts'),
      `import { AudioUtils, World } from '@iwsdk/core';
World.create(document.body, { xr: false, features: { grabbing: true } }).then(
  () => AudioUtils,
);`,
    );
    await writeFile(
      path.join(root, 'public', 'scenes', 'main.iwsdk.scene.json'),
      '{}\n',
    );
    await writeFile(
      path.join(root, 'iwsdk.config.json'),
      `${JSON.stringify({
        version: 'iwsdk.project.v1',
        scene: './public/scenes/main.iwsdk.scene.json',
        world: { xr: false, features: { grabbing: true } },
        dev: { emulator: { iwer: false } },
      })}\n`,
    );
    const reportPath = path.join(root, 'report.json');
    process.env[BUNDLE_REPORT_ENV] = reportPath;
    try {
      await build({
        configFile: false,
        root,
        publicDir: 'public',
        logLevel: 'silent',
        plugins: [iwsdkDev({ https: false, bundle: { exclude: ['camera'] } })],
        build: { write: false, target: 'esnext' },
      });
    } finally {
      delete process.env[BUNDLE_REPORT_ENV];
    }
    const result = JSON.parse(
      await readFile(reportPath, 'utf8'),
    ) as BundleReport;
    expect(feature(result, 'camera').status).toBe('excluded');
    expect(feature(result, 'grabbing')).toMatchObject({
      status: 'on',
      recommendation: 'keep',
    });
    expect(feature(result, 'audio').usedBy).toEqual([
      'its code is in the startup bundle: src/main.ts imports AudioUtils',
    ]);
    expect(feature(result, 'spatialUI')).toMatchObject({
      status: 'on',
      enabledBy: 'default',
      recommendation: 'exclude',
      saves: 'startup',
    });
    expect(feature(result, 'spatialUI').chunkGzipBytes).toBeGreaterThan(50_000);
    expect(result.entryGzipBytes).toBeGreaterThan(0);
  }, 120_000);
});
