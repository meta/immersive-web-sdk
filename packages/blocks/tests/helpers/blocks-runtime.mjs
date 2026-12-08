/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Bundles block sources (registry/blocks/<id>/files/src/blocks/...) for plain Node with esbuild, '@iwsdk/core'
// aliased to ./iwsdk-core-shim.mjs (three + ECS stand-ins), so tests can run the real asset, kit and prop builders.
// Needs the package's devDependencies (npm install in packages/blocks): esbuild and three (super-three).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '../..');
export const BLOCKS_SRC = path.join(ROOT, 'registry/blocks');

/** esbuild from the package's devDependencies, or null (the caller skips with a message). */
export function loadEsbuild() {
  try {
    return createRequire(path.join(ROOT, 'package.json'))('esbuild');
  } catch {
    return null;
  }
}

let cached = null;
/**
 * Import a bundle that re-exports the assets block (`assets.*`) and the props block (`props.*`).
 * Installs a minimal `document` (canvas label textures) first.
 */
export async function loadBlocks() {
  if (cached) return cached;
  const esbuild = loadEsbuild();
  if (!esbuild) throw new Error('esbuild is not installed: run `npm install` in packages/blocks (devDependencies esbuild + three)');
  if (!globalThis.document) {
    const { create2DStub } = await import(pathToFileURL(path.join(ROOT, 'smoke/webgl-stub.mjs')).href);
    globalThis.document = {
      createElement: () => {
        const c = { width: 300, height: 150, style: {} };
        c.getContext = () => create2DStub(c);
        return c;
      },
    };
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blocks-runtime-'));
  const entry = path.join(dir, 'entry.ts');
  // Lay the blocks out as an app's src/blocks tree: assets imports ../kit/ (v96 floor surfaces).
  for (const id of ['assets', 'props', 'kit']) fs.cpSync(path.join(BLOCKS_SRC, id, 'files/src'), path.join(dir, 'src'), { recursive: true });
  const assets = path.join(dir, 'src/blocks/assets/index.ts');
  const props = path.join(dir, 'src/blocks/props/props.ts');
  fs.writeFileSync(entry, `export * as assets from ${JSON.stringify(assets)};\nexport * as props from ${JSON.stringify(props)};\n`);
  const out = path.join(dir, 'blocks.mjs');
  await esbuild.build({
    entryPoints: [entry],
    outfile: out,
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node20',
    logLevel: 'silent',
    alias: { '@iwsdk/core': path.join(here, 'iwsdk-core-shim.mjs') },
    nodePaths: [path.join(ROOT, 'node_modules')],
  });
  cached = await import(pathToFileURL(out).href);
  return cached;
}

/** Every material name under an object (arrays included). */
export function materialNames(root, out = new Set()) {
  root.traverse((o) => {
    for (const m of [o.material].flat()) if (m && typeof m.name === 'string') out.add(m.name);
  });
  return out;
}
