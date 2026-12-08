/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// The library API @iwsdk/create uses (src/index.mjs), and the CLI's error path after the split into src/.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { applyStarter, BlocksError, getStarter, listStarters, plan, recordPlan } from '../src/index.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'bin/iwsdk-blocks.mjs');

function scaffold() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iwsdk-blocks-lib-'));
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  };
  write('package.json', JSON.stringify({ name: 'app', type: 'module', scripts: { build: 'vite build' } }));
  write(
    'iwsdk.config.json',
    JSON.stringify({ version: 'iwsdk.project.v1', scene: './public/scenes/main.iwsdk.scene.json', world: { xr: { mode: 'vr' }, features: {} } }),
  );
  write('public/scenes/main.iwsdk.scene.json', JSON.stringify({ version: 'iwsdk.scene.v1', units: 'meters', components: {}, resources: {}, nodes: [] }));
  write('src/index.ts', "import { World } from '@iwsdk/core';\n\nWorld.create(document.body, {}).then((world) => {\n});\n");
  write('src/components.ts', "import { defineComponents } from '@iwsdk/core';\n\nexport default defineComponents([]);\n");
  write('src/assets.ts', "import { defineAssets } from '@iwsdk/core';\n\nexport default defineAssets({\n});\n");
  write('src/robot.ts', 'export class RobotSystem {}\n');
  return dir;
}

test('listStarters names every starter with its mode, world config and blocks', () => {
  const starters = listStarters();
  assert.equal(starters.length, 10);
  for (const starter of starters) {
    assert.match(starter.id, /^[a-z-]+$/);
    assert.ok(['vr', 'ar', 'browser'].includes(starter.mode), `${starter.id}: ${starter.mode}`);
    assert.equal(typeof starter.world, 'object');
    assert.ok(Array.isArray(starter.blocks));
  }
  assert.equal(getStarter('ar-placement').mode, 'ar');
  assert.equal(getStarter('nope'), null);
});

test('plan answers without touching the current directory', () => {
  const dir = scaffold();
  const cwd = process.cwd();
  process.chdir(dir);
  try {
    const result = plan('throw balls at targets in my living room');
    assert.ok(result.starter, 'a starter fits a throwing game');
    assert.ok(Array.isArray(result.steps) && result.steps.length > 0);
  } finally {
    process.chdir(cwd);
  }
  assert.ok(!fs.existsSync(path.join(dir, 'iwsdk.plan.json')));
  assert.ok(fs.existsSync(path.join(dir, 'src/robot.ts')));
});

test('applyStarter turns a base scaffold into the starter and wires check into the build', () => {
  const dir = scaffold();
  const result = applyStarter(dir, 'sandbox');
  assert.equal(result.starter, 'sandbox');
  assert.ok(result.blocks.includes('panel'));
  assert.ok(!fs.existsSync(path.join(dir, 'src/robot.ts')), 'the demo is removed');
  assert.ok(fs.existsSync(path.join(dir, 'src/blocks/index.ts')));
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'iwsdk.blocks.json'), 'utf8')).starter.id, 'sandbox');
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts.build, 'iwsdk-blocks check && vite build');
  // Applying again neither doubles the build step nor replaces the starter silently.
  assert.throws(() => applyStarter(dir, 'sandbox'), BlocksError);
  applyStarter(dir, 'sandbox', { force: true });
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).scripts.build, 'iwsdk-blocks check && vite build');
});

test('applyStarter works on a base without the robot demo', () => {
  const dir = scaffold();
  fs.rmSync(path.join(dir, 'src/robot.ts'));
  assert.equal(applyStarter(dir, 'physics-toybox').starter, 'physics-toybox');
});

test('applyStarter rejects an unknown starter with BlocksError', () => {
  assert.throws(() => applyStarter(scaffold(), 'no-such-starter'), (error) => error instanceof BlocksError && /Unknown starter/.test(error.message));
});

test('recordPlan writes iwsdk.plan.json', () => {
  const dir = scaffold();
  recordPlan(dir, 'a bowling alley', 'physics-toybox');
  const record = JSON.parse(fs.readFileSync(path.join(dir, 'iwsdk.plan.json'), 'utf8'));
  assert.equal(record.starter, 'physics-toybox');
  assert.equal(record.request, 'a bowling alley');
});

test('CLI usage errors print a message and exit 1 (BlocksError path)', () => {
  const r = spawnSync(process.execPath, [CLI, 'use', 'no-such-starter', '--dir', scaffold()], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^iwsdk-blocks: Unknown starter "no-such-starter"/);
});

test('a fresh browser-configurator builds; its demo sample fails check only once a request is planned', () => {
  const dir = scaffold();
  applyStarter(dir, 'browser-configurator');
  const check = () => spawnSync(process.execPath, [CLI, 'check', '--dir', dir], { encoding: 'utf8' });
  let r = check();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /WARN the configurator's demo 'material-sample' node/);
  recordPlan(dir, 'a bike configurator with frame colours and wheels', 'browser-configurator');
  r = check();
  assert.equal(r.status, 1);
  assert.match(r.stdout, /FAIL the configurator's demo 'material-sample' node/);
});
