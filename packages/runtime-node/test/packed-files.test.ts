/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { INPUT_PROFILES_DIR } from '../dist/index.js';

it('the package has the controller and hand models, their license and their source', () => {
  const [{ files }] = JSON.parse(
    execSync('npm pack --dry-run --ignore-scripts --json', {
      cwd: path.resolve(import.meta.dirname, '..'),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }),
  ) as Array<{ files: Array<{ path: string }> }>;
  expect(
    files
      .map((file) => file.path)
      .filter((file) => file.startsWith('dist/input-profiles/'))
      .sort(),
  ).toEqual([
    'dist/input-profiles/LICENSE.md',
    'dist/input-profiles/SOURCE.md',
    'dist/input-profiles/generic-hand/left.glb',
    'dist/input-profiles/generic-hand/right.glb',
    'dist/input-profiles/meta-quest-touch-plus/left.glb',
    'dist/input-profiles/meta-quest-touch-plus/right.glb',
  ]);
  const read = (file: string) =>
    readFileSync(path.join(INPUT_PROFILES_DIR, file), 'utf8');
  expect(read('LICENSE.md')).toContain('MIT License');
  expect(read('SOURCE.md')).toMatch(
    /@webxr-input-profiles\/assets \d+\.\d+\.\d+ /,
  );
});
