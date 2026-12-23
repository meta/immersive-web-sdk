#!/usr/bin/env node --no-warnings
/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Test preparation script for the IWSDK test orchestrator.
 *
 * Usage:
 *   node scripts/test-prep.mjs clone     — copy poke → poke-ecs, poke-environment, poke-level, poke-ui
 *   node scripts/test-prep.mjs install [--runtime node]
 *                                        — npm run fresh:install in all 9 example dirs in parallel, then add
 *                                          @iwsdk/runtime-node from packages/runtime-node/iwsdk-runtime-node.tgz
 *                                          (built by scripts/build-tgz.sh) when it exists, so
 *                                          `test-servers.mjs start --runtime node` works; `--runtime node` makes a
 *                                          missing tarball an error. The native addon still comes from
 *                                          IWSDK_NATIVE_NODE_PATH (see docs/ai/node-runtime.md).
 *   node scripts/test-prep.mjs cleanup   — delete the 4 poke clone directories
 */

import { cpSync, rmSync, existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';
import { resolve, dirname, basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const EXAMPLES = join(ROOT, 'examples');

const CLONE_VARIANTS = [
  'poke-ecs',
  'poke-environment',
  'poke-level',
  'poke-ui',
];
const ALL_DIRS = [
  'poke',
  ...CLONE_VARIANTS,
  'audio',
  'grab',
  'locomotion',
  'physics',
];
const RUNTIME_NODE_TGZ = join(
  ROOT,
  'packages',
  'runtime-node',
  'iwsdk-runtime-node.tgz',
);
const EXCLUDE = new Set([
  'node_modules',
  'package-lock.json',
  'dist',
  '.mcp.json',
]);

const command = process.argv[2];
const runtimeArg = process.argv.slice(3).join(' ');
const requireRuntimeNode = /^--runtime[= ]node$/.test(runtimeArg);

if (
  !command ||
  !['clone', 'install', 'cleanup'].includes(command) ||
  (runtimeArg && (command !== 'install' || !requireRuntimeNode))
) {
  console.error(
    'Usage: node scripts/test-prep.mjs <clone|install [--runtime node]|cleanup>',
  );
  process.exit(1);
}

/**
 * A fresh npm cache for this run (unless the caller set one): after scripts/build-tgz.sh, the shared cache can serve
 * the previous build's tarballs under the same file: specifier.
 */
const OWN_NPM_CACHE = process.env.npm_config_cache == null;
const NPM_CACHE =
  process.env.npm_config_cache ??
  mkdtempSync(join(tmpdir(), 'iwsdk-test-prep-npm-'));
// Ours is only for this run: remove it (300+ MB) when the process ends.
process.on('exit', () => {
  if (OWN_NPM_CACHE) {
    rmSync(NPM_CACHE, { recursive: true, force: true });
  }
});

/** Runs `npm <args>` in `cwd`; resolves with the exit code and the tail of stderr. */
function npm(args, cwd) {
  return new Promise((resolve) => {
    const win = process.platform === 'win32';
    // Windows: npm is npm.cmd, which Node only runs through a shell (as one command string: no DEP0190 warning).
    const child = spawn(
      win ? ['npm', ...args].join(' ') : 'npm',
      win ? [] : args,
      {
        cwd,
        shell: win,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, npm_config_cache: NPM_CACHE },
      },
    );
    let stderr = '';
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('close', (code) => resolve({ code, stderr: stderr.slice(-200) }));
  });
}

if (command === 'clone') {
  const src = join(EXAMPLES, 'poke');
  if (!existsSync(src)) {
    console.error(`Source directory not found: ${src}`);
    process.exit(1);
  }

  for (const variant of CLONE_VARIANTS) {
    const dest = join(EXAMPLES, variant);
    console.log(`Cloning poke → ${variant}...`);
    cpSync(src, dest, {
      recursive: true,
      filter: (source) => {
        const name = basename(source);
        return !EXCLUDE.has(name);
      },
    });
  }
  console.log(`Done. Created ${CLONE_VARIANTS.length} clones.`);
}

if (command === 'install') {
  const withRuntimeNode = existsSync(RUNTIME_NODE_TGZ);
  if (requireRuntimeNode && !withRuntimeNode) {
    console.error(
      `--runtime node needs ${RUNTIME_NODE_TGZ}; build it with scripts/build-tgz.sh first.`,
    );
    process.exit(1);
  }
  // The Node runtime also needs @iwer/native-node: the tarballs from the sibling IWER checkout's
  // `scripts/build-tgz.sh --with-native-node` when they exist, else IWSDK_NATIVE_NODE_PATH when the servers start.
  const iwerDir = join(ROOT, '..', 'immersive-web-emulation-runtime');
  const iwerTgz = existsSync(iwerDir)
    ? readdirSync(iwerDir).filter((name) => name.endsWith('.tgz'))
    : [];
  // @iwer/native-node, the exact @iwer/native it depends on, and this platform's ANGLE bundle package.
  const nativeTgz = [
    iwerTgz.find((name) => /^iwer-native-node-.*\.tgz$/.test(name)),
    iwerTgz.find((name) => /^iwer-native-\d.*\.tgz$/.test(name)),
    iwerTgz.find((name) =>
      name.startsWith(`iwer-angle-${process.platform}-${process.arch}-`),
    ),
  ].filter(Boolean);
  const withNativeNode = requireRuntimeNode && nativeTgz.length === 3;
  if (
    requireRuntimeNode &&
    !withNativeNode &&
    !process.env.IWSDK_NATIVE_NODE_PATH
  ) {
    console.warn(
      `No @iwer/native-node tarballs in ${iwerDir} (scripts/build-tgz.sh --with-native-node there): start the servers with IWSDK_NATIVE_NODE_PATH=<IWER checkout>/packages/native-node.`,
    );
  }
  console.log(
    `Installing dependencies in ${ALL_DIRS.length} examples${withRuntimeNode ? ' (with @iwsdk/runtime-node)' : ''}${withNativeNode ? ' (with @iwer/native-node)' : ''}, npm cache ${NPM_CACHE}...`,
  );

  // fresh:install starts with `npx rimraf`: nine parallel npx runs on a fresh cache race to install it (seen on
  // Windows: ERR_MODULE_NOT_FOUND under _npx). Fetch it into the cache once first.
  await npm(['exec', '--yes', '--', 'rimraf', '--help'], EXAMPLES);

  const results = await Promise.all(
    ALL_DIRS.map(async (dir) => {
      const cwd = join(EXAMPLES, dir);
      if (!existsSync(cwd)) {
        console.log(`  ${dir}: SKIP (not found)`);
        return { dir, ok: false, reason: 'not found' };
      }
      const install = await npm(['run', 'fresh:install'], cwd);
      if (install.code !== 0) {
        console.log(`  ${dir}: FAIL (exit ${install.code})`);
        return { dir, ok: false, reason: install.stderr };
      }
      // The plugin's optional @iwsdk/runtime-node isn't on npm yet, so the example lacks it: add the local build,
      // without touching the example's package.json.
      if (withRuntimeNode) {
        const runtime = await npm(
          [
            'install',
            '--no-save',
            RUNTIME_NODE_TGZ,
            ...(withNativeNode
              ? nativeTgz.map((name) => join(iwerDir, name))
              : []),
          ],
          cwd,
        );
        if (runtime.code !== 0) {
          console.log(
            `  ${dir}: FAIL (@iwsdk/runtime-node, exit ${runtime.code})`,
          );
          return { dir, ok: false, reason: runtime.stderr };
        }
      }
      console.log(`  ${dir}: OK`);
      return { dir, ok: true };
    }),
  );

  const failed = results.filter((r) => !r.ok);
  if (failed.length > 0) {
    console.error(`\n${failed.length} install(s) failed:`);
    for (const f of failed) console.error(`  ${f.dir}: ${f.reason}`);
    process.exit(1);
  }
  console.log(`\nAll ${ALL_DIRS.length} examples installed.`);
}

if (command === 'cleanup') {
  for (const variant of CLONE_VARIANTS) {
    const dir = join(EXAMPLES, variant);
    if (existsSync(dir)) {
      rmSync(dir, { recursive: true, force: true });
      console.log(`Deleted ${variant}`);
    } else {
      console.log(`${variant}: not found (already clean)`);
    }
  }
  console.log('Cleanup done.');
}
