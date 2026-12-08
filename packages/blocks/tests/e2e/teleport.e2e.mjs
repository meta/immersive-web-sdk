#!/usr/bin/env node
/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Emulator test for teleporting: hands with the kit's HandTeleportSystem (pinch, hold, aim, release) and controllers
 * with IWSDK's own thumbstick teleport.
 *
 *   node tests/e2e/teleport.e2e.mjs <scaffold dir with @iwsdk/blocks installed> [screenshot.png]
 *
 * Copies the scaffold to a temp dir, applies the sandbox starter (locomotion on; buildRoom puts LocomotionEnvironment
 * on the room's floor and walls), starts a headless managed browser with the IWER emulator and drives real emulated
 * input: a hand ray aimed at the floor 2.5 m ahead, pinched and held, must move the player rig to where IWSDK's
 * teleport parabola lands; a quick pinch must not; a long pinch on a panel button must press it and not teleport;
 * the right controller's thumbstick (pulled back, aimed, let go) must still teleport; IWSDK's micro-gesture teleport
 * must still work and take the hand teleport's place while it is switched on.
 * Muse round 2 coral reef: "I move by pointing and teleporting", but with hands on a Quest teleport was impossible.
 * Needs the IWSDK CLI's managed browser (Playwright Chromium); not part of `npm test`.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const scaffold = process.argv[2];
const shotFile = process.argv[3];
if (!scaffold) {
  console.error('usage: node tests/e2e/teleport.e2e.mjs <scaffold dir with @iwsdk/blocks installed> [screenshot.png]');
  process.exit(2);
}
const dir = mkdtempSync(join(tmpdir(), 'blocks-e2e-teleport-'));
cpSync(scaffold, dir, { recursive: true, verbatimSymlinks: true });

const env = { ...process.env, NO_PROXY: 'localhost,127.0.0.1,0.0.0.0,::1' };
for (const k of ['HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy']) delete env[k];
const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { cwd: dir, env, encoding: 'utf8', ...opts });
const blocks = (...args) => sh('npx', ['--no-install', 'iwsdk-blocks', ...args]);
const cli = (action, input) => {
  const args = ['--no-install', 'iwsdk', ...action.split(' ')];
  if (input) args.push('--input-json', JSON.stringify(input));
  const out = sh('npx', args, { stdio: ['ignore', 'pipe', 'pipe'] });
  return JSON.parse(out.slice(out.indexOf('{')));
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- project + fixture
blocks('use', 'sandbox');
// A pickable box between the start spot and the panel, and a count of Start presses. The panel stays where it starts
// (front left of the start spot; the aims below stay clear of it) instead of gliding after the player.
writeFileSync(
  join(dir, 'src/e2e-fixture.ts'),
  `import { BoxGeometry, Mesh, MeshStandardMaterial, type Vector3, type World } from '@iwsdk/core';
import { exposeDebug } from './blocks/kit/debug.js';
import { pickable } from './blocks/held/held.js';
import type { PanelHandle } from './blocks/panel/panel.js';

export function setupE2E(world: World, start: Vector3, ui: PanelHandle): void {
  const state = { starts: 0, picks: 0, held: false };
  ui.on('start', () => { state.starts++; });
  const box = new Mesh(new BoxGeometry(0.12, 0.12, 0.12), new MeshStandardMaterial({ color: 0x33aaff }));
  box.position.set(0, 1.0, start.z - 0.8);
  world.createTransformEntity(box);
  pickable(world, box, { name: 'e2e-box', onPick: () => { state.picks++; state.held = true; }, onDrop: () => { state.held = false; } });
  exposeDebug('e2e', state);
}
`,
);
const game = join(dir, 'src/game.ts');
let src = readFileSync(game, 'utf8');
src = src.replace('    follow: true,', '    follow: false,');
src = src.replace("import { fx } from './blocks/fx/fx.js';", "import { fx } from './blocks/fx/fx.js';\nimport { setupE2E } from './e2e-fixture.js';");
src = src.replace("  exposeDebug('game',", "  setupE2E(world, start, ui);\n  exposeDebug('game',");
writeFileSync(game, src);
writeFileSync(
  join(dir, 'e2e-probe.mjs'),
  `export default async function run({ frame, page }) {
  const t = frame ?? page;
  return await t.evaluate(() => {
    const b = globalThis.__iwsdkBlocks ?? {};
    const rig = b.world?.player;
    return JSON.stringify({ ht: b.handTeleport?.state ?? null, starts: b.e2e?.starts ?? null, picks: b.e2e?.picks ?? null, held: b.e2e?.held ?? null, rig: rig && { x: rig.position.x, y: rig.position.y, z: rig.position.z, yaw: rig.rotation.y } });
  });
}
`,
);
blocks('verify');

// ---------------------------------------------------------------- run
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
};
const state = () => {
  const out = sh('npx', ['--no-install', 'iwsdk', 'browser', 'run', 'e2e-probe.mjs'], { stdio: ['ignore', 'pipe', 'pipe'] });
  const find = (o) => (o && typeof o === 'object' ? ('result' in o && typeof o.result === 'string' ? o.result : Object.values(o).map(find).find(Boolean)) : undefined);
  return JSON.parse(find(JSON.parse(out.slice(out.indexOf('{')))));
};
const target = (name) => cli('xr list-targets').data.result.targets.find((x) => x.name === name)?.position;
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const fmt = (p) => `(${p.x.toFixed(2)}, ${p.z.toFixed(2)})`;
/** IWSDK's teleport parabola (rayGravity -0.4) from a level ray at height h comes down sqrt(h / 0.2) m ahead. */
const reach = (h) => Math.sqrt(h / 0.2);
/**
 * Point `device` level from `at` (XR-origin; the rig is not rotated) toward the world point `toward`. Returns the
 * world point where the teleport arc lands (floor at y = 0).
 */
const aimLevel = (device, at, toward, rig) => {
  const aimAt = { x: toward.x - rig.x, y: at.y, z: toward.z - rig.z };
  cli('xr set-transform', { device, position: at });
  cli('xr look-at', { device, target: aimAt });
  const dx = aimAt.x - at.x;
  const dz = aimAt.z - at.z;
  const len = Math.hypot(dx, dz);
  const d = reach(rig.y + at.y);
  return { x: rig.x + at.x + (dx / len) * d, z: rig.z + at.z + (dz / len) * d };
};
const HAND_AT = { x: 0.25, y: 1.3, z: -0.3 };

try {
  cli('dev up --headless --allow-browser-automation');
  for (let i = 0; i < 10; i++) {
    const w = cli('runtime wait');
    if (JSON.stringify(w).includes('"commandReady":true')) break;
  }
  for (let i = 0; i < 3 && !cli('xr status').data?.result?.sessionActive; i++) {
    cli('xr enter');
    await sleep(1500);
  }

  let s = state();
  check('the kit registers HandTeleportSystem in a sandbox project (both hands, 0.25 s hold)', !!s.ht && s.ht.enabled && s.ht.hands.length === 2 && s.ht.minHold === 0.25, JSON.stringify(s.ht && { hands: s.ht.hands, minHold: s.ht.minHold }));
  check('the player starts unrotated in the room', !!s.rig && Math.abs(s.rig.yaw) < 1e-3, s.rig && `rig ${fmt(s.rig)} yaw ${s.rig.yaw}`);

  cli('xr set-input-mode', { mode: 'hand' });
  await sleep(1000);

  // 1. A long pinch with the ray on a panel button presses the button and does not teleport.
  {
    const before = state();
    const button = target('start');
    cli('xr set-transform', { device: 'hand-right', position: { x: 0.1, y: 1.3, z: -0.3 } });
    cli('xr look-at', { device: 'hand-right', target: button, moveToDistance: 0.55 });
    await sleep(800);
    cli('xr select', { device: 'hand-right', duration: 0.6 });
    await sleep(800);
    const after = state();
    // (The panel block fires on pointerdown and on click, 400 ms apart at most, so a 0.6 s press may count twice.)
    check('a long pinch on a panel button presses it', after.starts > before.starts, `starts ${before.starts}->${after.starts}`);
    check('... and does not teleport (the ray was on the button)', after.ht.count === before.ht.count && flat(after.rig, before.rig) < 0.05 && after.ht.blocked === 'ray-busy', `blocked '${after.ht.blocked}', moved ${flat(after.rig, before.rig).toFixed(2)} m`);
  }

  // 1b. Pinch-grabbing a pickable, near and by its ray, held well past the teleport hold: it is picked, no teleport.
  {
    const before = state();
    cli('xr run-sequence', {
      device: 'hand-right',
      steps: [
        { label: 'grab', target: 'e2e-box', approach: { distance: 0.06 }, pinch: { value: 1, at: 'arrival' } },
        { label: 'hold', duration: 0.7 },
      ],
    });
    const held = state();
    cli('xr run-sequence', { device: 'hand-right', steps: [{ label: 'release', pinch: 0, duration: 0.15 }] });
    await sleep(500);
    const after = state();
    check('a long near pinch on a pickable picks it and does not teleport', held.picks === before.picks + 1 && held.held && after.ht.count === before.ht.count && flat(after.rig, before.rig) < 0.05,
      `picks ${before.picks}->${held.picks}, blocked '${after.ht.blocked}', moved ${flat(after.rig, before.rig).toFixed(2)} m`);
    const box = target('e2e-box');
    cli('xr set-transform', { device: 'hand-right', position: { x: box.x, y: box.y + 0.3, z: box.z + 0.7 } });
    cli('xr look-at', { device: 'hand-right', target: box });
    await sleep(500);
    const b2 = state();
    cli('xr select', { device: 'hand-right', duration: 0.7 });
    await sleep(700);
    const a2 = state();
    check('a long pinch with the ray on a pickable 0.8 m away picks it and does not teleport', a2.picks === b2.picks + 1 && a2.ht.count === b2.ht.count && flat(a2.rig, b2.rig) < 0.05 && !a2.held,
      `picks ${b2.picks}->${a2.picks}, blocked '${a2.ht.blocked}', moved ${flat(a2.rig, b2.rig).toFixed(2)} m`);
  }

  // 2. Pinch with the right hand ray on the floor, hold: the arc and ring show; let go: the rig lands there.
  {
    const before = state();
    // Forward and to the right, clear of the welcome panel (front left) and the demo star (0.4 m right).
    const landing = aimLevel('hand-right', HAND_AT, { x: before.rig.x + 1.2, z: before.rig.z - 3 }, before.rig);
    await sleep(300);
    cli('xr set-select-value', { device: 'hand-right', value: 1, duration: 0.1 });
    await sleep(900);
    const mid = state();
    check('holding the pinch shows the arc and a valid landing ring', mid.ht.phase === 'aiming' && mid.ht.arcVisible && mid.ht.ringVisible && mid.ht.valid, JSON.stringify({ phase: mid.ht.phase, arc: mid.ht.arcVisible, ring: mid.ht.ringVisible, valid: mid.ht.valid, blocked: mid.ht.blocked }));
    check("the ring sits where IWSDK's parabola meets the floor", !!mid.ht.target && flat(mid.ht.target, landing) < 0.3, mid.ht.target && `ring ${fmt(mid.ht.target)} vs predicted ${fmt(landing)}`);
    if (shotFile) {
      const shot = cli('browser screenshot', { format: 'png' });
      const saved = shot.data?.result?.screenshotPath ?? shot.data?.screenshotPath;
      if (saved) cpSync(saved, shotFile);
      console.log(`  screenshot while aiming: ${saved ? shotFile : 'not captured'}`);
    }
    check('the rig has not moved while aiming', flat(mid.rig, before.rig) < 0.05);
    cli('xr set-select-value', { device: 'hand-right', value: 0, duration: 0.1 });
    await sleep(800);
    const after = state();
    check('letting go teleports the rig to the landing ring (within 0.3 m)', after.ht.count === before.ht.count + 1 && flat(after.rig, landing) < 0.3 && flat(after.rig, after.ht.last.to) < 0.3,
      `rig ${fmt(before.rig)} -> ${fmt(after.rig)}, predicted ${fmt(landing)}, count ${before.ht.count}->${after.ht.count}`);
    check('the teleport went 2-3 m forward', after.rig.z < before.rig.z - 1.5 && flat(after.rig, before.rig) > 2 && flat(after.rig, before.rig) < 3.2, `moved ${flat(after.rig, before.rig).toFixed(2)} m`);
    check('the arc hides after the teleport', !after.ht.arcVisible && !after.ht.ringVisible);
  }

  // 3. The same with one timed pinch (xr select, held 0.5 s), straight ahead.
  {
    const before = state();
    const landing = aimLevel('hand-right', HAND_AT, { x: before.rig.x + HAND_AT.x, z: before.rig.z - 3 }, before.rig);
    await sleep(300);
    cli('xr select', { device: 'hand-right', duration: 0.5 });
    await sleep(700);
    const after = state();
    check('a 0.5 s pinch-and-release teleports (within 0.3 m of the arc landing)', after.ht.count === before.ht.count + 1 && flat(after.rig, landing) < 0.3,
      `rig ${fmt(before.rig)} -> ${fmt(after.rig)}, predicted ${fmt(landing)}, blocked '${after.ht.blocked}'`);
  }

  // 4. A quick pinch (a tap) on the floor does not move the player.
  {
    const before = state();
    aimLevel('hand-right', HAND_AT, { x: before.rig.x + HAND_AT.x, z: before.rig.z - 3 }, before.rig);
    await sleep(300);
    cli('xr select', { device: 'hand-right', duration: 0.05 });
    await sleep(700);
    const after = state();
    check('a quick pinch does not teleport', after.ht.count === before.ht.count && flat(after.rig, before.rig) < 0.05 && after.ht.blocked === 'tap', `blocked '${after.ht.blocked}', moved ${flat(after.rig, before.rig).toFixed(2)} m`);
  }

  // 5. The left hand teleports too (back toward the middle of the room, right of the panel and the star).
  {
    const before = state();
    const landing = aimLevel('hand-left', { x: -0.25, y: 1.3, z: -0.3 }, { x: before.rig.x + 0.5, z: before.rig.z + 3 }, before.rig);
    await sleep(300);
    cli('xr select', { device: 'hand-left', duration: 0.5 });
    await sleep(700);
    const after = state();
    check('the left hand pinch-teleports as well', after.ht.count === before.ht.count + 1 && after.ht.last?.hand === 'left' && flat(after.rig, landing) < 0.3, `rig ${fmt(before.rig)} -> ${fmt(after.rig)}, predicted ${fmt(landing)}, blocked '${after.ht.blocked}'`);
  }

  // 6. Controllers: IWSDK's own teleport, right thumbstick pulled back (down), aim, let go.
  cli('xr set-input-mode', { mode: 'controller' });
  await sleep(1000);
  {
    const before = state();
    const landing = aimLevel('controller-right', { x: 0.25, y: 1.3, z: -0.3 }, { x: before.rig.x + 0.25, z: before.rig.z - 3 }, before.rig);
    await sleep(300);
    cli('xr set-gamepad-state', { device: 'controller-right', axes: [{ index: 1, value: 1 }] });
    await sleep(900);
    cli('xr set-gamepad-state', { device: 'controller-right', axes: [{ index: 1, value: 0 }] });
    await sleep(900);
    const after = state();
    check('the controller thumbstick teleport (IWSDK) still lands on its arc (within 0.3 m)', flat(after.rig, landing) < 0.3 && flat(after.rig, before.rig) > 2,
      `rig ${fmt(before.rig)} -> ${fmt(after.rig)}, predicted ${fmt(landing)}`);
    check('... without the hand teleport taking part', after.ht.count === before.ht.count && after.ht.phase === 'idle');
    // A trigger pull at the floor is a click, never a hand teleport.
    cli('xr select', { device: 'controller-right', duration: 0.6 });
    await sleep(700);
    const trig = state();
    check('a held controller trigger does not teleport', trig.ht.count === after.ht.count && flat(trig.rig, after.rig) < 0.05, `blocked '${trig.ht.blocked}'`);
  }

  // 7. IWSDK's micro-gesture teleport (thumb swipe forward to switch it on, thumb tap to go) still works, and the hand
  //    teleport stays out of its way while it is on. Players do not know the swipe; this only checks coexistence.
  cli('xr set-input-mode', { mode: 'hand' });
  await sleep(1000);
  {
    // Room ahead for IWSDK's arc: step back toward the middle first.
    let before = state();
    if (before.rig.z < -1) {
      aimLevel('hand-right', HAND_AT, { x: before.rig.x + HAND_AT.x, z: before.rig.z + 3 }, before.rig);
      await sleep(300);
      cli('xr select', { device: 'hand-right', duration: 0.5 });
      await sleep(700);
      before = state();
    }
    cli('xr set-transform', { device: 'hand-right', anchor: 'wrist', position: { x: 0.3, y: 1.25, z: -0.35 }, orientation: { fingers: [0, -0.6, -0.8], palm: 'left' } });
    await sleep(300);
    cli('xr microgesture', { device: 'hand-right', gesture: 'swipe-forward' });
    await sleep(600);
    // A pinch-and-hold now belongs to IWSDK's mode: no hand teleport.
    cli('xr select', { device: 'hand-right', duration: 0.5 });
    await sleep(600);
    const held = state();
    check('with IWSDK micro-gesture mode on, a pinch-and-hold does not hand-teleport', held.ht.count === before.ht.count && held.ht.phase === 'idle', `count ${before.ht.count}->${held.ht.count}`);
    cli('xr microgesture', { device: 'hand-right', gesture: 'tap' });
    await sleep(900);
    const tapped = state();
    check('IWSDK micro-gesture thumb tap still teleports', flat(tapped.rig, held.rig) > 0.3 && tapped.ht.count === before.ht.count, `rig ${fmt(held.rig)} -> ${fmt(tapped.rig)}`);
    cli('xr microgesture', { device: 'hand-right', gesture: 'swipe-backward' });
    await sleep(600);
    const back = state();
    // Straight ahead or straight back (whichever stays in the room), clear of the panel behind the start spot.
    const landing = aimLevel('hand-right', HAND_AT, { x: back.rig.x + HAND_AT.x, z: back.rig.z > 0 ? back.rig.z - 3 : back.rig.z + 3 }, back.rig);
    await sleep(300);
    cli('xr select', { device: 'hand-right', duration: 0.5 });
    await sleep(700);
    const after = state();
    check('after swiping micro-gestures off, pinch teleport works again', after.ht.count === back.ht.count + 1 && flat(after.rig, landing) < 0.3, `rig ${fmt(back.rig)} -> ${fmt(after.rig)}, predicted ${fmt(landing)}, blocked '${after.ht.blocked}'`);
  }
} catch (err) {
  check('test ran to the end', false, String(err.message ?? err).slice(0, 300));
} finally {
  try { cli('dev down'); } catch { /* already down */ }
  rmSync(dir, { recursive: true, force: true });
}
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
