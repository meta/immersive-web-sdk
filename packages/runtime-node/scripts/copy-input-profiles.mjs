/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Copies the controller and hand models of the default headset (Quest 3 and 3S) into dist/, so they are drawn on the
// Node runtime, which loads nothing from a CDN.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const manifest = createRequire(import.meta.url).resolve(
  '@webxr-input-profiles/assets/package.json',
);
const assets = path.dirname(manifest);
const { name, version } = JSON.parse(readFileSync(manifest, 'utf8'));
const target = fileURLToPath(
  new URL('../dist/input-profiles/', import.meta.url),
);

for (const profile of ['meta-quest-touch-plus', 'generic-hand']) {
  mkdirSync(path.join(target, profile), { recursive: true });
  for (const hand of ['left', 'right']) {
    const file = path.join(profile, `${hand}.glb`);
    cpSync(path.join(assets, 'dist/profiles', file), path.join(target, file));
  }
}
cpSync(path.join(assets, 'LICENSE.md'), path.join(target, 'LICENSE.md'));
writeFileSync(
  path.join(target, 'SOURCE.md'),
  `These models are unchanged copies from ${name} ${version} (dist/profiles). LICENSE.md is its license.\n`,
);
