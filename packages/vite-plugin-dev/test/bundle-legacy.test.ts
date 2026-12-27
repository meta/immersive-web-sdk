/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { build } from 'vite';
import { afterEach, describe, expect, it } from 'vitest';
import {
  LEGACY_LOADER_FILE,
  LEGACY_POLYFILLS,
  LEGACY_POLYFILLS_FILE,
  assertLegacyCompatibleManifest,
  legacySyntaxEdition,
  legacySyntaxError,
  resolveLegacyBundle,
  rewriteLegacyHtml,
  scopeSystemChunk,
} from '../src/bundle-legacy.js';
import { iwsdkDev } from '../src/index.js';

const PACKAGE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const tempDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe('bundle.legacy options', () => {
  it('defaults to Chromium 61 without workers or WebAssembly', () => {
    expect(resolveLegacyBundle(undefined)).toBeNull();
    expect(resolveLegacyBundle(false)).toBeNull();
    expect(resolveLegacyBundle(true)).toEqual({
      target: ['chrome61'],
      workers: false,
      wasm: false,
    });
    expect(
      resolveLegacyBundle({ target: ['chrome70', 'safari12'], wasm: true }),
    ).toEqual({
      target: ['chrome70', 'safari12'],
      workers: false,
      wasm: true,
    });
  });

  it('rejects WebAssembly features and warns about ignored workers', () => {
    const legacy = resolveLegacyBundle(true)!;
    expect(() =>
      assertLegacyCompatibleManifest(
        { world: { features: { physics: true } } },
        legacy,
      ),
    ).toThrow(/world\.features\.physics \(Havok\)/);
    expect(() =>
      assertLegacyCompatibleManifest(
        { world: { features: { spatialUI: { kit: 'horizon' } } } },
        legacy,
      ),
    ).toThrow(/world\.features\.spatialUI \(UIKit layout uses yoga-layout\)/);
    expect(
      assertLegacyCompatibleManifest(
        {
          world: {
            features: { spatialUI: false, locomotion: { useWorker: true } },
          },
        },
        legacy,
      ),
    ).toEqual([
      expect.stringContaining(
        'locomotion runs on the main thread; world.features.locomotion.useWorker is ignored',
      ),
    ]);
    expect(
      assertLegacyCompatibleManifest(
        { world: { features: { physics: { useWorker: true } } } },
        { ...legacy, wasm: true, workers: true },
      ),
    ).toEqual([]);
  });
});

describe('legacy output helpers', () => {
  it('keeps lowering helpers out of the global scope', () => {
    const chunk =
      'var Ne=(a,b)=>a+b;System.register([],function(e){return{execute:function(){e("x",Ne(1,2))}}});';
    const scoped = scopeSystemChunk(chunk);
    const registered: unknown[] = [];
    const context = vm.createContext({
      System: { register: (...args: unknown[]) => registered.push(args) },
    });
    vm.runInContext(scoped, context);
    expect(registered).toHaveLength(1);
    expect('Ne' in context).toBe(false);
  });

  it('loads the entry through SystemJS after the polyfills', () => {
    const html = `<!doctype html><html><head>
    <script type="module" crossorigin src="./assets/index-abc.js"></script>
    <link rel="modulepreload" crossorigin href="./assets/dep.js">
  </head><body><div id="app"></div></body></html>`;
    const rewritten = rewriteLegacyHtml(html, './');
    expect(rewritten).not.toContain('type="module"');
    expect(rewritten).not.toContain('modulepreload');
    expect(rewritten).toMatch(
      /<div id="app"><\/div><script src="\.\/iwsdk-legacy\/polyfills\.js"><\/script>\s*<script src="\.\/iwsdk-legacy\/s\.min\.js"><\/script>\s*<script>System\.import\("\.\/assets\/index-abc\.js"\);<\/script>\s*<\/body>/,
    );
    expect(rewriteLegacyHtml(html, '/app/')).toContain(
      '<script src="/app/iwsdk-legacy/polyfills.js">',
    );
  });

  it('checks lowered syntax against Chromium targets', () => {
    expect(legacySyntaxEdition(['chrome61'])).toBe(2018);
    expect(legacySyntaxEdition(['chrome58'])).toBe(2017);
    expect(legacySyntaxEdition(['chrome90'])).toBeNull();
    expect(legacySyntaxEdition(['safari11'])).toBeNull();
    expect(legacySyntaxError('const a = { ...b };', 2018)).toBeNull();
    expect(legacySyntaxError('const a = b?.c;', 2018)).not.toBeNull();
    expect(legacySyntaxError('import("./x.js");', 2018)).not.toBeNull();
    expect(legacySyntaxError('class A { x = 1 }', 2018)).not.toBeNull();
  });
});

describe('legacy polyfills', () => {
  function runWithout(script: string) {
    // A realm missing what Chromium 61 lacks.
    const context = vm.createContext({ setTimeout, console });
    vm.runInContext(
      `delete Object.fromEntries; delete Object.hasOwn;
       delete Array.prototype.flat; delete Array.prototype.flatMap;
       delete Array.prototype.at; delete String.prototype.at;
       delete String.prototype.replaceAll; delete Promise.prototype.finally;
       delete Promise.allSettled; delete globalThis.structuredClone;
       delete globalThis.AbortController; delete globalThis.AbortSignal;
       delete globalThis.queueMicrotask; delete globalThis.WeakRef;
       delete globalThis.FinalizationRegistry;`,
      context,
    );
    vm.runInContext(LEGACY_POLYFILLS, context);
    return vm.runInContext(script, context);
  }

  it('parses as an ES2017 classic script', () => {
    expect(legacySyntaxError(LEGACY_POLYFILLS, 2017)).toBeNull();
  });

  it('fills the APIs IWSDK and Three.js call', async () => {
    expect(
      runWithout(`JSON.stringify([
        Object.fromEntries([['a', 1]]),
        Object.hasOwn({ b: 1 }, 'b'),
        [1, [2, [3]]].flat(),
        [1, 2].flatMap((x) => [x, x]),
        [1, 2, 3].at(-1),
        'abc'.at(-1),
        new Float32Array([4, 5]).at(-1),
        'a.b.c'.replaceAll('.', '/'),
        typeof globalThis,
      ])`),
    ).toBe('[{"a":1},true,[1,2,[3]],[1,1,2,2],3,"c",5,"a/b/c","object"]');

    const cloned = runWithout(`
      const source = { list: [1, { deep: true }], when: new Date(5), map: new Map([['k', [1]]]), bytes: new Uint8Array([1, 2]) };
      source.self = source;
      const copy = structuredClone(source);
      [copy !== source, copy.list[1] !== source.list[1], copy.list[1].deep,
       copy.when.getTime(), copy.map.get('k')[0], copy.bytes[1], copy.self === copy]`);
    expect(Array.from(cloned)).toEqual([true, true, true, 5, 1, 2, true]);

    // three.js r187's WebGLRenderer creates both when it starts.
    const tracked = runWithout(`
      const target = {};
      const reference = new WeakRef(target);
      const registry = new FinalizationRegistry(() => {});
      registry.register(target, 'id', reference);
      [reference.deref() === target, registry.unregister(reference)]`);
    expect(Array.from(tracked)).toEqual([true, false]);

    const aborted = await runWithout(`
      const controller = new AbortController();
      const events = [];
      controller.signal.addEventListener('abort', () => events.push('abort'));
      controller.abort();
      controller.abort();
      Promise.resolve(1).finally(() => events.push('finally'))
        .then(() => [controller.signal.aborted, events.join(',')]);`);
    expect(Array.from(aborted as unknown[])).toEqual([true, 'abort,finally']);
  });
});

describe('bundle.legacy builds', () => {
  it('emits SystemJS chunks, the loader and polyfills, and rewrites the HTML', async () => {
    const root = await mkdtemp(path.join(PACKAGE_ROOT, '.bundle-legacy-'));
    tempDirectories.push(root);
    await mkdir(path.join(root, 'src'), { recursive: true });
    await mkdir(path.join(root, 'public', 'scenes'), { recursive: true });
    await writeFile(
      path.join(root, 'index.html'),
      '<!doctype html><html><head></head><body><div id="scene"></div><script type="module" src="/src/main.ts"></script></body></html>',
    );
    await writeFile(
      path.join(root, 'src', 'main.ts'),
      `import { World } from '@iwsdk/core';
class Spinner { speed = 2; }
World.create(document.getElementById('scene')!, {
  xr: false,
  features: { spatialUI: false, locomotion: true },
}).then((world) => console.log(world, new Spinner().speed));`,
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
        world: {
          xr: false,
          features: { spatialUI: false, locomotion: true },
        },
        dev: { emulator: { iwer: false } },
      })}\n`,
    );
    const result = (await build({
      configFile: false,
      root,
      publicDir: 'public',
      logLevel: 'silent',
      plugins: [iwsdkDev({ https: false, bundle: { legacy: true } })],
      build: { write: false, target: 'esnext' },
    })) as {
      output: Array<{
        type: string;
        fileName: string;
        code?: string;
        source?: string | Uint8Array;
      }>;
    };
    const files = new Map(
      result.output.map((output) => [output.fileName, output]),
    );
    const chunks = result.output.filter((output) => output.type === 'chunk');
    expect(chunks.length).toBeGreaterThan(2);
    for (const chunk of chunks) {
      expect(chunk.code).toMatch(/^\(function\(\)\{\n/);
      expect(chunk.code).toContain('System.register(');
      expect(legacySyntaxError(chunk.code!, 2018)).toBeNull();
    }
    // The locomotion feature stays its own chunk (code splitting survives).
    expect(
      chunks.some((chunk) =>
        /^assets\/locomotion-[\w-]{8}\.js$/.test(chunk.fileName),
      ),
    ).toBe(true);
    expect(files.has(LEGACY_POLYFILLS_FILE)).toBe(true);
    expect(String(files.get(LEGACY_LOADER_FILE)?.source)).toContain('System');
    const html = String(files.get('index.html')?.source);
    expect(html).not.toContain('type="module"');
    expect(html).toMatch(/System\.import\("\/assets\/index-[\w-]+\.js"\)/);
    // No Havok and no UIKit layout engine without WebAssembly.
    const code = chunks.map((chunk) => chunk.code).join('\n');
    expect(code).not.toContain('HavokPhysics');
    expect(code).not.toContain('yoga');
  }, 120_000);
});
