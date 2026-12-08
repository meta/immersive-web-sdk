/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Fixes from the Muse entry-experience benchmark (round e3, 2026-12-02):
// - pickFrom drops are measured from the target's bounds (a cauldron's origin sits on the floor; 1 of 8 drops counted),
// - check warns on a stroke-driven ride() with a constant accel (both kayaks finished the course on their own),
// - the spatial-dashboard starter has data panels, and check flags its demo content once a request is planned.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BLOCKS_SRC, ROOT, loadEsbuild } from './helpers/blocks-runtime.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(ROOT, 'bin/iwsdk-blocks.mjs');
const skip = loadEsbuild() ? false : 'esbuild/three not installed: run `npm install` in packages/blocks';

async function loadHeld() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-entry-fixes-'));
  const shim = path.join(dir, 'core-shim.mjs');
  fs.writeFileSync(
    shim,
    `export * from ${JSON.stringify(path.join(here, 'helpers/iwsdk-core-shim.mjs'))};
const component = (name, schema = {}) => ({ name, schema, toString: () => name });
export function createComponent(name, schema) { return component(name, schema); }
export const PokeInteractable = component('PokeInteractable');
export const RayInteractable = component('RayInteractable');
export const Pressed = component('Pressed');
export const Grabbed = component('Grabbed');
export const OneHandGrabbable = component('OneHandGrabbable');
export const PhysicsManipulation = component('PhysicsManipulation');
export const VisibilityState = { NonImmersive: 'non-immersive', Visible: 'visible' };
export const Types = { Float32: 'Float32', Int32: 'Int32', Boolean: 'Boolean', String: 'String', Vec3: 'Vec3', Entity: 'Entity', Object: 'Object', Enum: 'Enum' };
export async function loadUIKitMLAsset() { throw new Error('not used'); }
`,
  );
  for (const id of ['held', 'panel', 'game-state', 'kit']) {
    fs.cpSync(path.join(BLOCKS_SRC, id, 'files/src/blocks'), path.join(dir, 'blocks'), { recursive: true });
  }
  const entry = path.join(dir, 'entry.ts');
  fs.writeFileSync(entry, `export * as held from ${JSON.stringify(path.join(dir, 'blocks/held/held.ts'))};\nexport * as THREE from '@iwsdk/core';\n`);
  const out = path.join(dir, 'bundle.mjs');
  await loadEsbuild().build({
    entryPoints: [entry], outfile: out, bundle: true, format: 'esm', platform: 'node', target: 'node20', logLevel: 'silent',
    alias: { '@iwsdk/core': shim }, nodePaths: [path.join(ROOT, 'node_modules')],
  });
  globalThis.window ??= { addEventListener() {}, removeEventListener() {} };
  return import(pathToFileURL(out).href);
}

test('pickFrom counts a drop over a floor-origin cauldron, not one beside it', { skip }, async () => {
  const { held, THREE } = await loadHeld();
  const scene = new THREE.Group();
  // A cauldron whose origin is on the floor: a 0.6 m wide, 0.55 m tall body.
  const pot = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.55, 0.6));
  body.position.y = 0.275;
  pot.add(body);
  pot.position.set(0, 0, -0.8);
  scene.add(pot);
  scene.updateMatrixWorld(true);
  const item = new THREE.Group();
  scene.add(item);
  const at = (x, y, z) => { item.position.set(x, y, z); scene.updateMatrixWorld(true); return held.droppedInto(pot, item, 0.3); };
  assert.equal(at(0, 1.0, -0.8), true, 'let go 0.45 m above the rim, as a hand does');
  assert.equal(at(0.25, 0.9, -0.75), true, 'off-centre but over the pot');
  assert.equal(at(0, 0.4, -0.8), true, 'inside the pot');
  assert.equal(at(0.9, 0.9, -0.8), false, 'beside the pot');
  assert.equal(at(0, 1.5, -0.8), false, 'far above the pot');
  // The old check (origin-relative, under 0.6 m) rejected the first case: 1.0 m above the floor origin.
});

function project(gameTs) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-entry-ride-'));
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'public/scenes'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'app', type: 'module' }));
  fs.writeFileSync(path.join(dir, 'iwsdk.config.json'), JSON.stringify({ version: 'iwsdk.project.v1', scene: './public/scenes/main.iwsdk.scene.json', world: { xr: { mode: 'vr' }, features: {} } }));
  fs.writeFileSync(path.join(dir, 'public/scenes/main.iwsdk.scene.json'), JSON.stringify({ version: 'iwsdk.scene.v1', units: 'meters', components: {}, resources: {}, nodes: [] }));
  fs.writeFileSync(path.join(dir, 'src/index.ts'), "import { World } from '@iwsdk/core';\nWorld.create(document.body, {}).then((world) => {\n});\n");
  fs.writeFileSync(path.join(dir, 'src/game.ts'), gameTs);
  return dir;
}
const check = (dir) => spawnSync(process.execPath, [CLI, 'check', '--dir', dir], { encoding: 'utf8' });

test('check warns on a stroke-driven ride with a constant accel, not on a slope ride', () => {
  let r = check(project("ride(world, {\n  push: 'swing',\n  steer: 'both',\n  accel: 0.55,\n  pushPower: 1.9,\n});\n"));
  assert.match(r.stdout, /src\/game\.ts:1: ride\(\) is driven by swing input but also has accel: 0\.55/);
  r = check(project("ride(world, { push: 'stroke', accel: 0, maxSpeed: 4 });\n"));
  assert.doesNotMatch(r.stdout, /ride\(\) is driven by/);
  r = check(project("ride(world, { push: 'none', accel: 2.5, steer: 'lean' });\n"));
  assert.doesNotMatch(r.stdout, /ride\(\) is driven by/, 'a sled on a slope keeps its accel');
});

test('plan tells paddle requests that speed comes only from strokes', () => {
  const r = spawnSync(process.execPath, [CLI, 'plan', 'Kayak slalom: I paddle a kayak down a river through gates', '--json', '--no-apply'], { encoding: 'utf8' });
  const plan = JSON.parse(r.stdout);
  const hint = plan.hints.find((h) => h.block === 'motion')?.hint ?? '';
  assert.match(hint, /Speed comes only from strokes: leave accel at 0/);
});

test('spatial-dashboard has data panels, and check flags its demo content once a request is planned', () => {
  const starter = path.join(ROOT, 'registry/starters/spatial-dashboard');
  const meta = JSON.parse(fs.readFileSync(path.join(starter, 'starter.json'), 'utf8'));
  assert.ok(meta.blocks.includes('panel'), 'the starter installs the panel block for its data panels');
  const dataPanels = fs.readFileSync(path.join(starter, 'files/src/data-panels.ts'), 'utf8');
  assert.match(dataPanels, /DistanceGrabbable/);
  assert.match(dataPanels, /reset-layout/);
  const content = fs.readFileSync(path.join(starter, 'files/src/content.ts'), 'utf8');
  assert.match(content, /chart: \{ labels:/);
  assert.match(content, /list: \[/);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-entry-dash-'));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'app', type: 'module', scripts: { build: 'vite build' } }));
  fs.writeFileSync(path.join(dir, 'iwsdk.config.json'), JSON.stringify({ version: 'iwsdk.project.v1', scene: './public/scenes/main.iwsdk.scene.json', world: { xr: { mode: 'vr' }, features: {} } }));
  fs.mkdirSync(path.join(dir, 'public/scenes'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'public/scenes/main.iwsdk.scene.json'), JSON.stringify({ version: 'iwsdk.scene.v1', units: 'meters', components: {}, resources: {}, nodes: [] }));
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  for (const f of ['index.ts', 'components.ts', 'assets.ts']) fs.writeFileSync(path.join(dir, 'src', f), f === 'index.ts' ? "import { World } from '@iwsdk/core';\nWorld.create(document.body, {}).then((world) => {\n});\n" : f === 'components.ts' ? "import { defineComponents } from '@iwsdk/core';\nexport default defineComponents([]);\n" : "import { defineAssets } from '@iwsdk/core';\nexport default defineAssets({\n});\n");
  fs.writeFileSync(path.join(dir, 'src/robot.ts'), 'export {};\n');
  let r = spawnSync(process.execPath, [CLI, 'use', 'spatial-dashboard', '--dir', dir], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  r = check(dir);
  assert.equal(r.status, 0, 'a fresh starter passes check: ' + r.stdout);
  assert.match(r.stdout, /WARN the dashboard's demo cards are still in src\/content\.ts/);
  fs.writeFileSync(path.join(dir, 'iwsdk.plan.json'), JSON.stringify({ request: 'a VR sprint dashboard with a burndown chart and open tickets', starter: 'spatial-dashboard' }));
  r = check(dir);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /FAIL the dashboard's demo cards are still in src\/content\.ts/);
  assert.match(r.stdout, /FAIL the dashboard's demo data panels are still in src\/content\.ts/);
  assert.match(r.stdout, /WARN the starter's demo focus widget/);
  assert.match(r.stdout, /WARN the starter's demo desk assistant/);
});

test('a fresh browser-configurator passes check; its demo sample fails only once a request is planned', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-entry-cfg-'));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'app', type: 'module', scripts: { build: 'vite build' } }));
  fs.writeFileSync(path.join(dir, 'iwsdk.config.json'), JSON.stringify({ version: 'iwsdk.project.v1', scene: './public/scenes/main.iwsdk.scene.json', world: { xr: { mode: 'vr' }, features: {} } }));
  fs.mkdirSync(path.join(dir, 'public/scenes'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'public/scenes/main.iwsdk.scene.json'), JSON.stringify({ version: 'iwsdk.scene.v1', units: 'meters', components: {}, resources: {}, nodes: [] }));
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src/index.ts'), "import { World } from '@iwsdk/core';\nWorld.create(document.body, {}).then((world) => {\n});\n");
  fs.writeFileSync(path.join(dir, 'src/robot.ts'), 'export {};\n');
  let r = spawnSync(process.execPath, [CLI, 'use', 'browser-configurator', '--dir', dir], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  r = check(dir);
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /WARN the configurator's demo 'material-sample' node/);
  fs.writeFileSync(path.join(dir, 'iwsdk.plan.json'), JSON.stringify({ request: 'a bike configurator with frame colours', starter: 'browser-configurator' }));
  r = check(dir);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /FAIL the configurator's demo 'material-sample' node/);
});
