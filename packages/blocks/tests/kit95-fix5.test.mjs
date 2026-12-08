/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Templates kit v95, judge-note fixes (Muse 3-way benchmark round 2):
//   - underwater requests got the park room (grass, trees, fence: "reads as a park, not a reef"); one build hid the
//     park by hand: a seabed room style, and plan routes underwater requests to it
//   - "YOU ESCAPED" sat at a fixed spot and the win frame showed only the room: kit pose.inFront(world)
//   - asset steam read as "grey hexagonal blobs" over a night-market panel: rounder puffs, a self-lit translucent white

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadBlocks, loadEsbuild } from './helpers/blocks-runtime.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'bin/iwsdk-blocks.mjs');
const SHIM = path.join(ROOT, 'tests/helpers/iwsdk-core-shim.mjs');
const skip = loadEsbuild() ? false : 'esbuild missing (npm install in the blocks package)';

let bundled = null;
/** room + kit/pose bundled for Node with '@iwsdk/core' -> the three.js shim. */
async function loadRoom() {
  if (bundled) return bundled;
  const esbuild = loadEsbuild();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit95-fix5-'));
  for (const id of ['room', 'kit']) fs.cpSync(path.join(ROOT, 'registry/blocks', id, 'files/src'), path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src/entry.ts'), "export { buildRoom, ROOM_STYLES } from './blocks/room/room.js';\nexport { inFront } from './blocks/kit/pose.js';\n");
  const out = path.join(dir, 'room.mjs');
  await esbuild.build({ entryPoints: [path.join(dir, 'src/entry.ts')], outfile: out, bundle: true, format: 'esm', platform: 'node', target: 'node20', logLevel: 'silent', alias: { '@iwsdk/core': SHIM }, nodePaths: [path.join(ROOT, 'node_modules')] });
  if (!globalThis.document) {
    const { create2DStub } = await import(pathToFileURL(path.join(ROOT, 'smoke/webgl-stub.mjs')).href);
    globalThis.document = { createElement: () => { const c = { width: 300, height: 150, style: {} }; c.getContext = () => create2DStub(c); return c; } };
  }
  bundled = await import(pathToFileURL(out).href);
  return bundled;
}

async function fakeWorld() {
  const { Group, PerspectiveCamera } = await import('three');
  const scene = new Group();
  scene.fog = null;
  const entities = [];
  const world = {
    scene,
    camera: new PerspectiveCamera(),
    activeLevel: { value: null },
    player: new Group(),
    getSceneObject: () => null,
    createTransformEntity(object, opts) {
      const e = { object3D: object, components: new Map(), addComponent(c, v) { this.components.set(c.name ?? String(c), v ?? {}); return this; } };
      (opts?.parent?.object3D ?? scene).add(object);
      entities.push(e);
      return e;
    },
    getSystem: () => null,
  };
  return { world, entities };
}

test('seabed room: sand, a rock rim the player cannot pass, water haze, light shafts; no park trees or fence', { skip }, async () => {
  const room = await loadRoom();
  assert.ok(room.ROOM_STYLES.includes('seabed'));
  assert.equal(room.ROOM_STYLES.indexOf('living'), 12, 'existing styles keep their index (and their scenery seed)');
  const { world, entities } = await fakeWorld();
  const handle = room.buildRoom(world, { style: 'seabed', size: [14, 14] });
  assert.ok(world.scene.fog?.isFog, 'scene fog is set');
  assert.ok(world.scene.fog.far <= 40 && world.scene.fog.near >= 2);
  assert.equal(handle.floor.name, 'room-floor');
  assert.ok(handle.walls.length >= 40, `rock rim: ${handle.walls.length} rocks`);
  assert.ok(handle.walls.every((m) => m.geometry.type === 'IcosahedronGeometry'), 'the rim is rocks, not fence rails');
  assert.ok(entities.some((e) => e.components.has('LocomotionEnvironment')), 'floor and rim are walkable / block the player');
  const meshes = [];
  handle.root.traverse((o) => o.isMesh && meshes.push(o));
  const shafts = meshes.filter((m) => m.material?.blending === 2); // AdditiveBlending
  assert.ok(shafts.length >= 6, `${shafts.length} light shafts`);
  // No shaft surrounds the player start (from inside one the floor outside its base reads as a lighter disc).
  const startZ = 14 / 2 - 1.5;
  for (const s of shafts) {
    const r = s.geometry.parameters.radius;
    assert.ok(Math.hypot(s.position.x, s.position.z - startZ) > r + 2, 'shaft clear of the start spot');
    assert.equal(s.raycast.length, 0, 'shafts never take rays');
  }
  // The park's look is gone: no tree trunks, no leaf crowns, no wood.
  const colors = new Set(meshes.map((m) => m.material?.color?.getHex?.()).filter((c) => c !== undefined));
  for (const parkColor of [0x6b4a30, 0x3f7f3a, 0x4e8f42, 0x9a7448]) assert.ok(!colors.has(parkColor), `no park colour ${parkColor.toString(16)}`);
  // The park is unchanged.
  const park = await fakeWorld();
  const p = room.buildRoom(park.world, { style: 'park' });
  assert.equal(park.world.scene.fog, null);
  assert.ok(p.walls.some((m) => m.geometry.type === 'BoxGeometry'), 'park keeps its fence');
});

test('inFront(world): a point level in front of the eyes, where a win banner is seen', { skip }, async () => {
  const room = await loadRoom();
  const { world } = await fakeWorld();
  world.camera.position.set(1, 1.6, 2);
  world.camera.lookAt(1, 1.2, -5); // looking ahead and a little down
  world.camera.updateMatrixWorld(true);
  const p = room.inFront(world);
  assert.ok(Math.abs(p.x - 1) < 1e-6 && Math.abs(p.z - (2 - 1.3)) < 1e-6, `ahead: ${p.toArray()}`);
  assert.ok(Math.abs(p.y - 1.5) < 1e-6, 'eye height minus 0.1');
  world.camera.position.set(0, 0, 0); // pose not valid yet (first frames): standing eye height
  world.camera.updateMatrixWorld(true);
  assert.ok(Math.abs(room.inFront(world).y - 1.5) < 1e-6);
});

test('plan routes underwater requests to the seabed room and no others', () => {
  const plan = (req) => JSON.parse(spawnSync(process.execPath, [CLI, 'plan', '--json', '--no-apply', req], { cwd: os.tmpdir(), encoding: 'utf8' }).stdout);
  const reef = plan("Make me an underwater coral reef dive in VR: colourful coral, schools of fish that swim around me and scatter when I get close, a sea turtle gliding by, light rays from the surface and bubbles. There's a sunken shipwreck with a treasure chest I can open. I move by pointing and teleporting, and I collect five pearls hidden around the reef; show how many I've found and celebrate when I have all five.");
  assert.equal(reef.room, 'seabed', 'before v95 this read "classroom" (the "schools of fish")');
  assert.ok(reef.notes.some((n) => n.startsWith("underwater: room 'seabed'")));
  for (const req of ['a snorkel trip over a reef in VR', 'scuba diving to the sea floor to find treasure']) assert.equal(plan(req).room, 'seabed', req);
  for (const req of ['a VR classroom where I teach a lesson', 'a pirate ship battle on the open sea', 'a lighthouse keeper on a stormy night', 'deep sea fishing from a boat']) {
    assert.notEqual(plan(req).room, 'seabed', req);
  }
});

test('asset steam is a soft self-lit translucent white with rounded puffs', { skip }, async () => {
  const { assets } = await loadBlocks();
  const bowl = assets.makeAsset('noodleBowl', { state: { steam: true } });
  const steam = [];
  bowl.traverse((o) => o.isMesh && /steam/.test(o.material?.name ?? '') && steam.push(o));
  assert.ok(steam.length >= 1, 'the bowl has its steam');
  for (const m of steam) {
    assert.ok(m.material.transparent && m.material.opacity <= 0.4, `opacity ${m.material.opacity}`);
    assert.ok(m.material.emissiveIntensity > 0.2, 'self-lit, so a dark scene does not turn it grey');
    assert.equal(m.material.depthWrite, false);
  }
  // Rounder puffs: icospheres of detail 2 instead of 1 (the bowl's merged steam had 2,880 vertices in v94).
  const verts = steam.reduce((n, m) => n + m.geometry.attributes.position.count, 0);
  assert.ok(verts >= 2880 * 2, `${verts} steam vertices`);
});

test('plan tells a courtyard request to enclose the play area (round 2 castle archery read as an open field)', () => {
  const plan = (req) => JSON.parse(spawnSync(process.execPath, [CLI, 'plan', '--json', '--no-apply', req], { cwd: os.tmpdir(), encoding: 'utf8' }).stdout);
  const archery = plan('Make me a VR archery game in a medieval castle courtyard: stone walls, banners, torches and hay bales. I hold a bow in one hand and draw the arrow back with the other hand, then release to shoot.');
  assert.ok(archery.notes.some((n) => n.startsWith('the request names an enclosed place (a courtyard)')));
  assert.ok(!plan('a VR archery range on a sunny meadow').notes.some((n) => n.includes('enclosed place')));
});
