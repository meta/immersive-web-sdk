/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Builds the agent guidance @iwsdk/dev ships: its source is generated from @iwsdk/core's guidance plus the overlay in
// agent-guidance/ (scripts/guidance.mjs; never committed), then rendered by @iwsdk/core's builder into
// dist/agent-guidance/.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generatePreviewGuidance } from './guidance.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packages = path.dirname(root);
// The builder renders `<root>/agent-guidance` with `<root>/package.json`'s version. The guidance has a version of its own
// (`iwsdk.guidance`): apps compare it, and it did not restart when this package did.
const stage = path.join(root, 'build', 'guidance');

rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
const { guidance: version } = JSON.parse(
  readFileSync(path.join(root, 'package.json'), 'utf8'),
).iwsdk;
writeFileSync(
  path.join(stage, 'package.json'),
  `${JSON.stringify({ version })}\n`,
);
generatePreviewGuidance({
  coreGuidance: path.join(packages, 'core', 'agent-guidance'),
  overlay: path.join(root, 'agent-guidance'),
  outDir: path.join(stage, 'agent-guidance'),
});
execFileSync(
  process.execPath,
  [
    path.join(packages, 'core', 'scripts', 'build-agent-guidance.mjs'),
    path.join(root, 'dist', 'agent-guidance'),
  ],
  {
    env: { ...process.env, IWSDK_GUIDANCE_PACKAGE_ROOT: stage },
    stdio: 'inherit',
  },
);
console.log(
  'built dist/agent-guidance (from @iwsdk/core guidance + agent-guidance/)',
);
