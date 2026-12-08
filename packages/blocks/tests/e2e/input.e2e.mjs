#!/usr/bin/env node
/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Emulator input test for the blocks people grab and press (held pickables, panel buttons).
 *
 *   node tests/e2e/input.e2e.mjs <scaffold dir with @iwsdk/blocks installed>
 *
 * Copies the scaffold to a temp dir, applies the sandbox starter plus a small fixture, starts a headless managed
 * browser with the IWER emulator, and drives real emulated input: controller ray + trigger, ray + squeeze, near
 * squeeze, hand pinch by target name, panel button by ray and by fingertip, held.rub on a resting and a held surface,
 * and a panel turning to face the player.
 * Every playtest loss these cover cost a whole benchmark round to find; this finds them in about two minutes.
 * Needs the IWSDK CLI's managed browser (Playwright Chromium); not part of `npm test`.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const scaffold = process.argv[2];
if (!scaffold) {
  console.error('usage: node tests/e2e/input.e2e.mjs <scaffold dir with @iwsdk/blocks installed>');
  process.exit(2);
}
const dir = mkdtempSync(join(tmpdir(), 'blocks-e2e-'));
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
writeFileSync(
  join(dir, 'src/e2e-fixture.ts'),
  `import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, Object3D, PokeInteractable, RayInteractable, type Vector3, type World } from '@iwsdk/core';
import { exposeDebug } from './blocks/kit/debug.js';
import { pickable } from './blocks/held/held.js';
import { createPanel, type PanelHandle } from './blocks/panel/panel.js';

export async function setupE2E(world: World, start: Vector3, ui: PanelHandle): Promise<void> {
  const state: Record<string, number | boolean> = { picks: 0, drops: 0, held: false, starts: 0, rubs: 0, brushHeld: false, surfaceHeld: false, tilted: 0, down: 0, up: 0, clicks: 0, ticks: 0 };
  const box = new Mesh(new BoxGeometry(0.12, 0.12, 0.12), new MeshStandardMaterial({ color: 0x33aaff }));
  box.position.set(0.5, 1.1, start.z - 0.9);
  world.createTransformEntity(box);
  pickable(world, box, {
    name: 'e2e-box',
    onPick: () => { state.picks = (state.picks as number) + 1; state.held = true; },
    onDrop: () => { state.drops = (state.drops as number) + 1; state.held = false; },
  });
  // A second pickable lying right beside the first (inside its reach): a squeeze at it must pick it, not its neighbour.
  state.picks2 = 0;
  const box2 = new Mesh(new BoxGeometry(0.12, 0.12, 0.12), new MeshStandardMaterial({ color: 0xffaa33 }));
  box2.position.set(0.66, 1.1, start.z - 0.9);
  world.createTransformEntity(box2);
  pickable(world, box2, { name: 'e2e-box2', onPick: () => { state.picks2 = (state.picks2 as number) + 1; } });
  ui.on('start', () => { state.starts = (state.starts as number) + 1; });
  // A pressable 3D object (a big button, a mirror, a pad): which pointer events do ray and fingertip fire?
  const knob = new Mesh(new BoxGeometry(0.12, 0.12, 0.04), new MeshStandardMaterial({ color: 0xff8844 }));
  knob.name = 'e2e-knob';
  knob.position.set(0.15, 0.9, start.z - 0.7);
  const ke = world.createTransformEntity(knob);
  ke.addComponent(RayInteractable);
  ke.addComponent(PokeInteractable);
  knob.addEventListener('pointerdown', () => { state.down = (state.down as number) + 1; });
  knob.addEventListener('pointerup', () => { state.up = (state.up as number) + 1; });
  knob.addEventListener('click', () => { state.clicks = (state.clicks as number) + 1; });
  // A panel whose readout the app rewrites every frame (timers, stamina): its button must still press.
  const ticker = await createPanel(world, {
    title: 'Timer',
    at: [-0.1, 1.75, start.z - 1.4],
    faceTowards: [start.x, 1.5, start.z],
    rows: [{ text: 'clock', value: '0.0 s', size: 'md' }, { buttons: [{ id: 'tick-btn', label: 'Lap' }] }],
  });
  const t0 = performance.now();
  setInterval(() => ticker.set('clock', ((performance.now() - t0) / 1000).toFixed(1) + ' s'), 16);
  ticker.on('tick-btn', () => { state.ticks = (state.ticks as number) + 1; });
  // A lectern-style panel tilted back 35 degrees (deck and mixer panels on a desk).
  const desk = await createPanel(world, {
    title: 'Deck',
    at: [0.9, 1.05, start.z - 1.0],
    faceTowards: [start.x, 1.5, start.z],
    rows: [{ buttons: [{ id: 'tilt-a', label: 'Tempo +' }, { id: 'tilt-b', label: 'Tempo -' }] }],
  });
  desk.object.rotateX(-0.6);
  desk.on('tilt-a', () => { state.tilted = (state.tilted as number) + 1; });
  desk.on('tilt-b', () => { state.tilted = (state.tilted as number) + 1; });

  // A brush (stick with a tip) that rubs a surface, the way paint, sponges and polish tools use held.rub.
  const surface = new Mesh(new BoxGeometry(0.3, 0.02, 0.3), new MeshStandardMaterial({ color: 0xdddddd }));
  surface.position.set(-0.3, 0.95, start.z - 0.9);
  world.createTransformEntity(surface);
  pickable(world, surface, { name: 'e2e-surface', onPick: () => { state.surfaceHeld = true; }, onDrop: () => { state.surfaceHeld = false; } });
  const brush = new Group();
  const handle = new Mesh(new CylinderGeometry(0.012, 0.012, 0.25), new MeshStandardMaterial({ color: 0x8a5a2b }));
  handle.rotation.x = Math.PI / 2;
  handle.position.z = -0.1;
  brush.add(handle);
  const tip = new Object3D();
  tip.position.z = -0.23;
  brush.add(tip);
  brush.position.set(0.1, 1.0, start.z - 0.9);
  world.createTransformEntity(brush);
  pickable(world, brush, {
    name: 'e2e-brush',
    shape: 'stick',
    tip,
    onPick: (t) => {
      state.brushHeld = true;
      t.rub(() => [surface], () => { state.rubs = (state.rubs as number) + 1; }, { margin: 0.03, minStep: 0.0004 });
    },
    onDrop: () => { state.brushHeld = false; },
  });
  exposeDebug('e2e', {
    get state() {
      const p = box.getWorldPosition(box.position.clone());
      const rig = world.player.getWorldPosition(box.position.clone());
      const xr = (o: Object3D) => { const w = o.getWorldPosition(o.position.clone()); return { x: w.x - rig.x, y: w.y - rig.y, z: w.z - rig.z }; };
      return { ...state, panelYaw: ui.object.rotation.y, boxXR: { x: p.x - rig.x, y: p.y - rig.y, z: p.z - rig.z }, tipXR: xr(tip), surfaceXR: xr(surface) };
    },
  });
}
`,
);
const game = join(dir, 'src/game.ts');
let src = readFileSync(game, 'utf8');
src = src.replace("import { fx } from './blocks/fx/fx.js';", "import { fx } from './blocks/fx/fx.js';\nimport { setupE2E } from './e2e-fixture.js';");
src = src.replace("  exposeDebug('game',", '  await setupE2E(world, start, ui);\n  exposeDebug(\'game\',');
writeFileSync(game, src);
writeFileSync(
  join(dir, 'e2e-probe.mjs'),
  `export default async function run({ frame, page }) {
  const t = frame ?? page;
  return await t.evaluate(() => JSON.stringify(globalThis.__iwsdkBlocks.e2e.state));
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
const target = (name) => {
  const t = cli('xr list-targets').data.result.targets.find((x) => x.name === name);
  if (!t && name === 'e2e-box') return state().boxXR; // still drive the grab tests when listing fails
  return t?.position;
};
const pad = (button, value) =>
  cli('xr set-gamepad-state', { device: 'controller-right', buttons: [{ index: button, value }] });
const TRIGGER = 0;
const SQUEEZE = 1;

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

  const listed = cli('xr list-targets').data.result.targets.some((x) => x.name === 'e2e-box');
  check('pickable is listed in xr list-targets by name', listed);
  check('panel button is listed in xr list-targets by id', !!target('start'));

  // Panel button by controller ray.
  {
    const before = state();
    cli('xr look-at', { device: 'controller-right', target: target('start'), moveToDistance: 0.6 });
    await sleep(800);
    cli('xr select', { device: 'controller-right', duration: 0.2 });
    await sleep(600);
    check('panel button presses by controller ray', state().starts === before.starts + 1);
  }

  // Ray + trigger, then ray + squeeze (hold mode: release drops).
  for (const [label, button] of [['trigger', TRIGGER], ['squeeze', SQUEEZE]]) {
    const before = state();
    cli('xr look-at', { device: 'controller-right', target: target('e2e-box'), moveToDistance: 0.6 });
    await sleep(600);
    pad(button, 1);
    await sleep(600);
    const held = state();
    pad(button, 0);
    await sleep(600);
    const after = state();
    check(`ray + ${label} picks the pickable`, held.picks === before.picks + 1 && held.held, `picks ${before.picks}->${held.picks}`);
    check(`releasing the ${label} drops it`, !after.held && after.drops === before.drops + 1);
  }

  // Near squeeze with the controller on the object.
  {
    const before = state();
    cli('xr set-transform', { device: 'controller-right', position: target('e2e-box') });
    await sleep(500);
    pad(SQUEEZE, 1);
    await sleep(600);
    const held = state();
    pad(SQUEEZE, 0);
    await sleep(500);
    check('near squeeze picks the pickable', held.picks === before.picks + 1);
  }
  {
    const before = state();
    cli('xr set-transform', { device: 'controller-right', position: target('e2e-box2') });
    await sleep(500);
    pad(SQUEEZE, 1);
    await sleep(600);
    const held = state();
    pad(SQUEEZE, 0);
    await sleep(500);
    check('near squeeze picks the nearest of two pickables side by side', held.picks2 === before.picks2 + 1 && held.picks === before.picks, `box2 ${before.picks2}->${held.picks2}, box1 ${before.picks}->${held.picks}`);
  }
  {
    // While a hand holds a pickable, that hand's ray still presses panel buttons (the held tool must not block it).
    cli('xr set-transform', { device: 'controller-right', position: target('e2e-box2') });
    await sleep(500);
    pad(SQUEEZE, 1);
    await sleep(600);
    const before = state();
    cli('xr look-at', { device: 'controller-right', target: target('start'), moveToDistance: 0.6 });
    await sleep(800);
    cli('xr select', { device: 'controller-right', duration: 0.2 });
    await sleep(600);
    const after = state();
    pad(SQUEEZE, 0);
    await sleep(500);
    check('a hand holding a pickable still presses a panel button by ray', after.starts === before.starts + 1, `starts ${before.starts}->${after.starts}`);
  }
  {
    const before = state();
    cli('xr look-at', { device: 'controller-right', target: target('start'), moveToDistance: 0.6 });
    await sleep(800);
    cli('xr select', { device: 'controller-right', duration: 0.2 });
    await sleep(600);
    const first = state().starts === before.starts + 1;
    if (!first) { cli('xr select', { device: 'controller-right', duration: 0.2 }); await sleep(600); }
    check('panel button presses by ray (first press after a squeeze grab)', first, first ? '' : `second press ${state().starts > before.starts ? 'worked' : 'also failed'}`);
  }

  // Hand tracking: pinch the pickable by name, press the panel button with a fingertip.
  cli('xr set-input-mode', { mode: 'hand' });
  await sleep(1000);
  {
    const before = state();
    cli('xr run-sequence', {
      device: 'hand-right',
      steps: [
        { label: 'grab', target: 'e2e-box', approach: { distance: 0.06 }, pinch: { value: 1, at: 'arrival' } },
        { label: 'hold', duration: 0.4 },
      ],
    });
    const held = state();
    cli('xr run-sequence', { device: 'hand-right', steps: [{ label: 'release', pinch: 0, duration: 0.15 }] });
    check('hand pinch picks the pickable by target name', held.picks === before.picks + 1);
  }
  {
    const before = state();
    cli('xr run-sequence', { device: 'hand-right', steps: [{ label: 'press', target: 'start', press: {} }] });
    await sleep(500);
    const first = state().starts === before.starts + 1;
    if (!first) {
      cli('xr run-sequence', { device: 'hand-right', steps: [{ label: 'press again', target: 'start', press: {} }] });
      await sleep(500);
    }
    check('panel button presses by fingertip (first press after a pinch grab)', first, first ? '' : `second press ${state().starts > before.starts ? 'worked' : 'also failed'}`);
  }
  {
    // A slow manual poke that pushes 2 cm through the button and back (how playtesters and real fingers press)
    // must fire exactly once. A round-3 playtester saw undo/save fire twice this way.
    const before = state();
    const at = (d, duration) => ({ label: `tip ${d}`, target: 'start', offset: { normal: d }, anchor: 'index-tip', poseId: 'point', duration });
    cli('xr run-sequence', { device: 'hand-right', steps: [at(0.07, 0.3), { label: 'wait', duration: 0.3 }, at(-0.02, 0.4), { label: 'in', duration: 0.3 }, at(0.07, 0.3), { label: 'out', duration: 0.3 }] });
    await sleep(600);
    const n = state().starts - before.starts;
    // Informational for now: this scripted push never fires the button in the emulator (0 presses), so it cannot
    // yet show the double fire a playtester reported. Kept as a log line until the repro is understood.
    console.log(`  info: slow push-through poke fired the button ${n} time(s)`);
  }
  {
    const b = state();
    cli('xr run-sequence', { device: 'hand-right', steps: [{ label: 'poke knob', target: 'e2e-knob', press: {} }] });
    await sleep(500);
    const a = state();
    console.log(`  fingertip on a 3D object: pointerdown +${a.down - b.down}, pointerup +${a.up - b.up}, click +${a.clicks - b.clicks}`);
    check('a fingertip poke on a 3D object fires pointerup or click', a.up > b.up || a.clicks > b.clicks);
  }
  cli('xr set-input-mode', { mode: 'controller' });
  {
    const b = state();
    cli('xr set-transform', { device: 'controller-right', position: { x: 0.2, y: 1.3, z: -0.3 } });
    await sleep(200);
    cli('xr look-at', { device: 'controller-right', target: target('e2e-knob'), moveToDistance: 0.6 });
    await sleep(800);
    cli('xr select', { device: 'controller-right', duration: 0.2 });
    await sleep(600);
    const a = state();
    console.log(`  ray on a 3D object: pointerdown +${a.down - b.down}, pointerup +${a.up - b.up}, click +${a.clicks - b.clicks}`);
    check('a ray select on a 3D object fires pointerup and click', a.up > b.up && a.clicks > b.clicks);
  }

  // Rubbing: grab the brush, sweep its tip across the surface (resting, then held in the other hand).
  {
    const sweep = async (label) => {
      const before = state().rubs;
      const ctrl = cli('xr get-transform', { device: 'controller-right' }).data.result.position;
      const st = state();
      const off = { x: st.tipXR.x - ctrl.x, y: st.tipXR.y - ctrl.y, z: st.tipXR.z - ctrl.z };
      const at = (dx) => ({ x: st.surfaceXR.x + dx - off.x, y: st.surfaceXR.y + 0.012 - off.y, z: st.surfaceXR.z - off.z });
      cli('xr set-transform', { device: 'controller-right', position: at(-0.12) });
      await sleep(300);
      for (const dx of [0.12, -0.12, 0.12]) cli('xr animate-to', { device: 'controller-right', position: at(dx), duration: 0.6 });
      await sleep(300);
      const n = state().rubs - before;
      check(`held.rub fires while the tip sweeps a ${label} surface`, n > 0, `${n} rub events`);
    };
    const b = state();
    const brushAt = { x: b.tipXR.x, y: b.tipXR.y, z: b.tipXR.z + 0.15 };
    cli('xr set-transform', { device: 'controller-right', position: brushAt });
    await sleep(400);
    pad(SQUEEZE, 1);
    await sleep(600);
    check('near squeeze picks the brush', state().brushHeld);
    if (state().brushHeld) {
      await sweep('resting');
      // Hold the surface in the left hand, then rub it again.
      cli('xr set-transform', { device: 'controller-left', position: state().surfaceXR });
      await sleep(400);
      cli('xr set-gamepad-state', { device: 'controller-left', buttons: [{ index: SQUEEZE, value: 1 }] });
      await sleep(600);
      check('the other hand picks the surface', state().surfaceHeld);
      if (process.env.E2E_SHOTS) {
        const shot = cli('browser screenshot');
        console.log('  screenshot while the left hand holds a pickable:', JSON.stringify(shot).match(/"screenshotPath":"([^"]+)"/)?.[1]);
      }
      if (state().surfaceHeld) await sweep('held (other hand)');
      cli('xr set-gamepad-state', { device: 'controller-left', buttons: [{ index: SQUEEZE, value: 0 }] });
    }
    pad(SQUEEZE, 0);
    await sleep(400);
  }

  // A button on a panel whose text changes every frame presses by ray, every time.
  {
    const before = state().ticks;
    for (let i = 0; i < 3; i++) {
      cli('xr set-transform', { device: 'controller-right', position: { x: 0.1, y: 1.4, z: -0.3 } });
      await sleep(200);
      cli('xr look-at', { device: 'controller-right', target: target('tick-btn'), moveToDistance: 0.6 });
      await sleep(800);
      cli('xr select', { device: 'controller-right', duration: 0.2 });
      await sleep(600);
    }
    const n = state().ticks - before;
    check('a button on a panel updated every frame presses by ray (3 of 3)', n === 3, `${n} of 3 presses registered`);
  }

  // Buttons on a tilted (lectern) panel press by ray, every time.
  {
    const before = state().tilted;
    for (const id of ['tilt-a', 'tilt-b', 'tilt-a', 'tilt-b']) {
      cli('xr set-transform', { device: 'controller-right', position: { x: 0.3, y: 1.3, z: -0.3 } });
      await sleep(200);
      cli('xr look-at', { device: 'controller-right', target: target(id), moveToDistance: 0.6 });
      await sleep(800);
      cli('xr select', { device: 'controller-right', duration: 0.2 });
      await sleep(600);
    }
    const n = state().tilted - before;
    check('buttons on a 35-degree tilted panel press by ray (4 of 4)', n === 4, `${n} of 4 presses registered`);
  }

  // A free-standing panel turns to face a player who sees it edge-on.
  {
    const before = state().panelYaw;
    cli('xr set-transform', { device: 'headset', position: { x: 1.2, y: 1.6, z: -0.7 } });
    await sleep(2000);
    const after = state().panelYaw;
    check('panel turns to face a sidestepping player', Math.abs(after - before) > 0.3, `yaw ${before.toFixed(2)}->${after.toFixed(2)}`);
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
