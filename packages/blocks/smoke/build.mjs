/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Builds an IWSDK app with the project's own Vite config into a scratch
// directory, unminified and with source maps, plus two tiny instrumentation
// transforms on @iwsdk/core so the runner can get hold of the World.

import { createRequire } from 'node:module';
import path from 'node:path';

const WORLD_CTOR = /class World extends World\$1 \{\s*constructor\(\) \{\s*super\(\);/;
const INIT_FN = 'async function initializeWorld(container, options = {}) {';

function smokeInstrumentation(report) {
  return {
    name: 'iwsdk-smoke-instrumentation',
    enforce: 'post',
    // Dev-server parity: production builds alias UIKit fonts that no .uikitml
    // file references to a module that throws on use. Apps that build panels
    // in code (the blocks kit) then fail on fonts the dev server would serve.
    config(userConfig) {
      const alias = userConfig.resolve?.alias;
      const isDisabled = (v) => typeof v === 'string' && v.startsWith('virtual:iwsdk-disabled-bundled-fonts');
      if (Array.isArray(alias)) {
        for (let i = alias.length - 1; i >= 0; i--) {
          if (isDisabled(alias[i].replacement)) {
            alias.splice(i, 1);
            report.push('fonts-alias-removed');
          }
        }
      } else if (alias) {
        for (const [k, v] of Object.entries(alias)) {
          if (isDisabled(v)) {
            delete alias[k];
            report.push('fonts-alias-removed');
          }
        }
      }
    },
    transform(code, id) {
      const file = id.split('?')[0].replaceAll('\\', '/');
      if (file.endsWith('/@iwsdk/core/dist/ecs/world.js')) {
        if (!WORLD_CTOR.test(code)) {
          report.push('world.js: constructor hook not applied');
          return null;
        }
        report.push('world.js');
        return {
          code: code.replace(
            WORLD_CTOR,
            (m) => `${m}\n        (globalThis.__IWSDK_SMOKE_WORLDS__ ||= []).push(this);`,
          ),
          map: null,
        };
      }
      if (file.endsWith('/@iwsdk/core/dist/init/world-initializer.js')) {
        if (!code.includes(INIT_FN)) {
          report.push('world-initializer.js: init hook not applied');
          return null;
        }
        report.push('world-initializer.js');
        return {
          code:
            code.replace(INIT_FN, 'async function __smokeInitializeWorld(container, options = {}) {') +
            `
async function initializeWorld(container, options = {}) {
    const hook = globalThis.__IWSDK_SMOKE__;
    hook?.onCreateStart?.(options);
    try {
        const w = await __smokeInitializeWorld(container, options);
        hook?.onCreateResolved?.(w);
        return w;
    } catch (error) {
        hook?.onCreateRejected?.(error);
        throw error;
    }
}
`,
          map: null,
        };
      }
      return null;
    },
  };
}

export async function buildApp(projectDir, outDir) {
  const req = createRequire(path.join(projectDir, 'package.json'));
  let vite;
  try {
    vite = await import(req.resolve('vite'));
  } catch (error) {
    throw new Error(`vite is not installed in ${projectDir} (run npm install first): ${error.message}`);
  }
  const applied = [];
  const warnings = [];
  // Project configs use cwd-relative inputs (rollupOptions.input: './index.html').
  const prevCwd = process.cwd();
  process.chdir(projectDir);
  try {
  await vite.build({
    root: projectDir,
    configFile: path.join(projectDir, 'vite.config.ts'),
    mode: 'production',
    logLevel: 'silent',
    customLogger: {
      info() {},
      warn(msg) {
        if (!/Sourcemap is likely|annotation that Rollup|chunks are larger/.test(msg)) warnings.push(msg);
      },
      warnOnce() {},
      error(msg) {
        warnings.push(msg);
      },
      clearScreen() {},
      hasErrorLogged: () => false,
      hasWarned: false,
    },
    plugins: [smokeInstrumentation(applied)],
    build: {
      outDir,
      emptyOutDir: true,
      minify: false,
      // v89: nothing reads the maps (runner stacks point at the unminified bundle), and with the asset library they
      // pushed peak memory from 2.6 to 3.9 GB on 8 GB build VMs (r31 templates builds dropped to 22-137 MB free).
      sourcemap: false,
      reportCompressedSize: false,
      chunkSizeWarningLimit: 1e9,
    },
  });
  } finally {
    process.chdir(prevCwd);
  }
  return { applied, warnings };
}
