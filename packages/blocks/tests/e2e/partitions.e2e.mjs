#!/usr/bin/env node
/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Emulator test for room `partitions`: an interior wall stops thumbstick walking, and its doorway lets the player through.
 *
 *   node tests/e2e/partitions.e2e.mjs <scaffold dir with @iwsdk/blocks installed>
 *
 * Copies the scaffold, applies the sandbox starter, swaps in this checkout's room block, adds one partition
 * (a wall across the room at z = 1 with a doorway at x = 2.5), then walks with the left thumbstick in a headless
 * managed browser with the IWER emulator. Needs the IWSDK CLI's managed browser; not part of `npm test`.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const scaffold = process.argv[2];
if (!scaffold) {
  console.error('usage: node tests/e2e/partitions.e2e.mjs <scaffold dir with @iwsdk/blocks installed>');
  process.exit(2);
}
const here = dirname(fileURLToPath(import.meta.url));
const roomSrc = join(here, '../../registry/blocks/room/files/src/blocks/room/room.ts');
const dir = mkdtempSync(join(tmpdir(), 'blocks-part-e2e-'));
cpSync(scaffold, dir, { recursive: true, verbatimSymlinks: true });

const env = { ...process.env, NO_PROXY: 'localhost,127.0.0.1,0.0.0.0,::1' };
for (const k of ['HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy']) delete env[k];
const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { cwd: dir, env, encoding: 'utf8', ...opts });
const cli = (action, input) => {
  const args = ['--no-install', 'iwsdk', ...action.split(' ')];
  if (input) args.push('--input-json', JSON.stringify(input));
  const out = sh('npx', args, { stdio: ['ignore', 'pipe', 'pipe'] });
  return JSON.parse(out.slice(out.indexOf('{')));
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

sh('npx', ['--no-install', 'iwsdk-blocks', 'use', 'sandbox']);
copyFileSync(roomSrc, join(dir, 'src/blocks/room/room.ts'));
const game = join(dir, 'src/game.ts');
let src = readFileSync(game, 'utf8');
// v96: the sandbox call also passes `floor: CONFIG.floor || undefined`; add the partitions to whatever options it has.
const call = src.match(/(const room = buildRoom\(world, \{[^\n]*?) \}\);/);
if (!call) throw new Error('sandbox buildRoom call not found');
src = src.replace(
  call[0],
  `${call[1]}, partitions: [{ z: 1, doors: [2.5] }] });\n` +
    '  (globalThis as any).__iwsdkBlocks = Object.assign((globalThis as any).__iwsdkBlocks ?? {}, ' +
    '{ part: { pos: () => [world.player.position.x, world.player.position.z] } });',
);
src = "import { LocomotionSystem as __Loco, Vector3 as __V3 } from '@iwsdk/core';\n" + src;
src = src.replace(
  '{ part: { pos: () => [world.player.position.x, world.player.position.z] } }',
  '{ part: { pos: () => [world.player.position.x, world.player.position.z], tp: (x: number, z: number) => world.getSystem(__Loco)?.setPlayerPosition(new __V3(x, 0, z)) } }',
);
writeFileSync(game, src);
writeFileSync(
  join(dir, 'part-tp.mjs'),
  'export default async function run({ frame, page }) {\n  const t = frame ?? page;\n' +
    '  await t.evaluate(() => globalThis.__iwsdkBlocks.part.tp(2.5, 3.5));\n  return "ok";\n}\n',
);
writeFileSync(
  join(dir, 'part-probe.mjs'),
  'export default async function run({ frame, page }) {\n  const t = frame ?? page;\n' +
    '  return await t.evaluate(() => JSON.stringify(globalThis.__iwsdkBlocks.part.pos()));\n}\n',
);
sh('npx', ['--no-install', 'iwsdk-blocks', 'verify']);

const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
};
const pos = () => {
  const out = sh('npx', ['--no-install', 'iwsdk', 'browser', 'run', 'part-probe.mjs'], { stdio: ['ignore', 'pipe', 'pipe'] });
  const find = (o) => (o && typeof o === 'object' ? ('result' in o && typeof o.result === 'string' ? o.result : Object.values(o).map(find).find(Boolean)) : undefined);
  return JSON.parse(find(JSON.parse(out.slice(out.indexOf('{')))));
};
const stick = async (x, y, ms) => {
  cli('xr set-gamepad-state', { device: 'controller-left', axes: [{ index: 0, value: x }, { index: 1, value: y }] });
  await sleep(ms);
  cli('xr set-gamepad-state', { device: 'controller-left', axes: [{ index: 0, value: 0 }, { index: 1, value: 0 }] });
  await sleep(400);
};

try {
  cli('dev up --headless --allow-browser-automation');
  for (let i = 0; i < 10; i++) if (JSON.stringify(cli('runtime wait')).includes('"commandReady":true')) break;
  for (let i = 0; i < 3 && !cli('xr status').data?.result?.sessionActive; i++) {
    cli('xr enter');
    await sleep(1500);
  }
  cli('xr set-transform', { device: 'headset', position: { x: 0, y: 1.6, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } });
  await sleep(500);
  const p0 = pos();
  console.log(`  start ${p0.map((v) => v.toFixed(2)).join(', ')}`);

  // Walk straight at the wall (away from the doorway): the player must stop on the near side of z = 1.
  await stick(0, -1, 4000);
  const p1 = pos();
  check('a partition stops thumbstick walking', p1[1] > 1.0 && p1[1] < p0[1] - 0.5, `z ${p0[1].toFixed(2)} -> ${p1[1].toFixed(2)}`);

  // Move in line with the doorway (x = 2.5) and walk through it.
  sh('npx', ['--no-install', 'iwsdk', 'browser', 'run', 'part-tp.mjs'], { stdio: ['ignore', 'pipe', 'pipe'] });
  await sleep(600);
  await stick(0, -1, 3000);
  const p2 = pos();
  check('the doorway lets the player through', p2[1] < 0.5, `at x ${p2[0].toFixed(2)}, z ${p2[1].toFixed(2)}`);
} catch (err) {
  check('test ran to the end', false, String(err.message ?? err).slice(0, 300));
} finally {
  try { cli('dev down'); } catch { /* already down */ }
  rmSync(dir, { recursive: true, force: true });
}
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
