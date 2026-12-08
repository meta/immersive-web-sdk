#!/usr/bin/env node
/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Emulator test for the v95 interaction fixes (Muse 3-way benchmark round 2):
 *   - pressable(): a hand pinch with the ray at a dash switch while the hand is within 10 cm of its neighbour flips the
 *     aimed switch (IWSDK's touch pointer owns that hand, so a hand-wired Ray+Poke switch gets nothing: the control);
 *     a fingertip poke flips one
 *   - lever onPull: a lever grabbed and pulled toward the player fires
 *   - panels: a follow panel created in the middle of the start view ends up outside it
 *   - game-state (arcade-targets starter): the round starts on the first trigger press in XR (not before) and the menu
 *     hides; (ball-toss starter) the first grab starts the round and the ball stays in the hand
 *
 *   node tests/e2e/interaction.e2e.mjs <scaffold dir with @iwsdk/blocks installed>
 *
 * Copies the scaffold to temp dirs, applies starters plus a small fixture, starts a headless managed browser with the
 * IWER emulator and drives real emulated input (hands and controllers). Not part of `npm test`.
 * E2E_SHOTS=<dir> saves screenshots there.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const scaffold = process.argv[2];
if (!scaffold) {
  console.error('usage: node tests/e2e/interaction.e2e.mjs <scaffold dir with @iwsdk/blocks installed>');
  process.exit(2);
}
const shots = process.env.E2E_SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const env = { ...process.env, NO_PROXY: 'localhost,127.0.0.1,0.0.0.0,::1' };
for (const k of ['HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy']) delete env[k];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
};

/** A project copy of the scaffold with `starter` applied; returns helpers bound to it. */
function project(starter) {
  const dir = mkdtempSync(join(tmpdir(), 'blocks-ix-e2e-'));
  cpSync(scaffold, dir, { recursive: true, verbatimSymlinks: true });
  const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { cwd: dir, env, encoding: 'utf8', ...opts });
  const cli = (action, input) => {
    const args = ['--no-install', 'iwsdk', ...action.split(' ')];
    if (input) args.push('--input-json', JSON.stringify(input));
    const out = sh('npx', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    return JSON.parse(out.slice(out.indexOf('{')));
  };
  const blocks = (...args) => sh('npx', ['--no-install', 'iwsdk-blocks', ...args]);
  /** Evaluate an expression in the page (the app's frame) and return its JSON value. */
  const evaluate = (expr) => {
    writeFileSync(join(dir, 'e2e-eval.mjs'), `export default async function run({ frame, page }) {\n  const t = frame ?? page;\n  return await t.evaluate(() => JSON.stringify(${expr}));\n}\n`);
    const out = sh('npx', ['--no-install', 'iwsdk', 'browser', 'run', 'e2e-eval.mjs'], { stdio: ['ignore', 'pipe', 'pipe'] });
    const find = (o) => (o && typeof o === 'object' ? ('result' in o && typeof o.result === 'string' ? o.result : Object.values(o).map(find).find(Boolean)) : undefined);
    const s = find(JSON.parse(out.slice(out.indexOf('{'))));
    return s === undefined ? undefined : JSON.parse(s);
  };
  const up = async () => {
    cli('dev up --headless --allow-browser-automation');
    for (let i = 0; i < 10; i++) if (JSON.stringify(cli('runtime wait')).includes('"commandReady":true')) break;
  };
  const enterXR = async () => {
    // Physics starters boot slower (Havok): the session is offered only once the world exists.
    for (let i = 0; i < 20; i++) {
      try {
        if (cli('xr status').data?.result?.sessionActive) return;
        cli('xr enter');
      } catch {
        // not offered yet
      }
      await sleep(1500);
    }
  };
  const shot = (name) => {
    if (!shots) return;
    try {
      const r = cli('browser screenshot');
      const p = JSON.stringify(r).match(/"screenshotPath":"([^"]+)"/)?.[1];
      if (p && existsSync(p)) {
        copyFileSync(p, join(shots, `${name}.png`));
        console.log(`  screenshot ${join(shots, `${name}.png`)}`);
      }
    } catch (err) {
      console.log(`  (screenshot failed: ${String(err.message ?? err).slice(0, 120)})`);
    }
  };
  const down = () => {
    try { cli('dev down'); } catch { /* already down */ }
    rmSync(dir, { recursive: true, force: true });
  };
  return { dir, sh, cli, blocks, evaluate, up, enterXR, shot, down };
}

// ---------------------------------------------------------------- phase 1: sandbox + pressables, lever, panel

const FIXTURE = `import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, PokeInteractable, Quaternion, Raycaster, RayInteractable, SphereGeometry, Vector3, type Object3D, type World } from '@iwsdk/core';
import { exposeDebug } from './blocks/kit/debug.js';
import { lever, pressable } from './blocks/held/held.js';
import { createPanel } from './blocks/panel/panel.js';
import { fx } from './blocks/fx/fx.js';

export async function setupE2E(world: World, start: Vector3): Promise<void> {
  const presses: Record<string, string[]> = { a: [], b: [], c: [] };
  const rawDown: Record<string, number> = { a: 0, b: 0, c: 0 };
  const pulls: number[] = [];
  const mat = (c: number) => new MeshStandardMaterial({ color: c, roughness: 0.5 });
  const at = (x: number, y: number, z: number) => new Vector3(start.x + x, y, start.z + z);
  const dashOf = (x0: number, color: number) => {
    const slab = new Mesh(new BoxGeometry(0.5, 0.03, 0.2), mat(0x2b2f3a));
    slab.position.copy(at(x0, 0.965, -0.45));
    world.createTransformEntity(slab);
    return ['a', 'b', 'c'].map((k, i) => {
      const m = new Mesh(new BoxGeometry(0.06, 0.04, 0.03), mat(color));
      m.position.copy(at(x0 - 0.15 + i * 0.15, 1.0, -0.45));
      world.createTransformEntity(m);
      return [k, m] as const;
    });
  };
  // Dash 1: three pressable() switches 15 cm apart (Muse round 2 space launch layout).
  const sw: Record<string, Object3D> = {};
  for (const [k, m] of dashOf(0, 0xffb02e)) {
    sw[k] = m;
    pressable(world, m, { name: 'switch-' + k, toggle: true, onPress: (hand) => presses[k].push(hand) });
  }
  // Dash 2 (control): the round-2 way, RayInteractable + PokeInteractable + a pointerdown listener.
  const raw: Record<string, Object3D> = {};
  for (const [k, m] of dashOf(0.8, 0x4fa3ff)) {
    raw[k] = m;
    m.name = 'raw-' + k;
    const e = world.createTransformEntity(m);
    e.addComponent(RayInteractable);
    e.addComponent(PokeInteractable);
    m.addEventListener('pointerdown', () => { rawDown[k] += 1; });
  }
  // A pull lever on a board to the left (haunted library): knob 30 cm above the pivot.
  const board = new Mesh(new BoxGeometry(0.3, 0.45, 0.04), mat(0x3a2415));
  board.position.copy(at(-0.6, 1.15, -0.6));
  world.createTransformEntity(board);
  const pivot = new Group();
  pivot.position.set(0, -0.12, 0.05);
  board.add(pivot);
  const arm = new Mesh(new CylinderGeometry(0.012, 0.012, 0.3, 8), mat(0xb08a3e));
  arm.position.y = 0.15;
  pivot.add(arm);
  const knob = new Mesh(new SphereGeometry(0.035, 12, 10), mat(0x7a1f1f));
  knob.position.y = 0.3;
  pivot.add(knob);
  const lv = lever(world, pivot, { knob, name: 'pull-lever', range: 45, springBack: false, onPull: (d) => pulls.push(d) });
  // A follow panel created in the middle of the start view (haunted library s2 put its instructions there).
  const centre = await createPanel(world, {
    title: 'Escape Room',
    subtitle: 'Find 3 keys, pull the levers in order.',
    at: [start.x - 0.15, 1.45, start.z - 1.3],
    faceTowards: [start.x, 1.5, start.z],
    follow: true,
    rows: [{ stat: 'time', label: 'Time', value: '0:00' }, { text: 'status', value: 'Your first action starts the clock.', size: 'sm' }],
  });
  // Smoke rising behind the sandbox panel's right edge (render order: the panel covers it, beside it the smoke shows).
  setInterval(() => fx.smoke({ x: start.x - 0.45, y: 1.05, z: start.z - 1.75 }, { size: 0.5 }), 250);

  const rel = (o: Object3D) => { const w = o.getWorldPosition(new Vector3()); const r = world.player.getWorldPosition(new Vector3()); return { x: w.x - r.x, y: w.y - r.y, z: w.z - r.z }; };
  const ray = new Raycaster();
  exposeDebug('e2e', {
    get state() {
      const head = world.camera.getWorldPosition(new Vector3());
      const fwd = world.camera.getWorldDirection(new Vector3());
      fwd.y = 0; fwd.normalize();
      const p = centre.object.getWorldPosition(new Vector3());
      const dx = p.x - head.x, dz = p.z - head.z, d = Math.hypot(dx, dz);
      const yaw = Math.atan2(fwd.z * dx - fwd.x * dz, fwd.x * dx + fwd.z * dz) * 180 / Math.PI;
      const pitch = Math.atan2(p.y - head.y, d) * 180 / Math.PI;
      const mp = world.input.xr.multiPointers.right;
      const tipSpace = (world.player as unknown as { indexTipSpaces: Record<string, Object3D> }).indexTipSpaces.right;
      const tip = tipSpace.getWorldPosition(new Vector3());
      const rs = world.player.raySpaces.right;
      ray.set(rs.getWorldPosition(new Vector3()), new Vector3(0, 0, -1).applyQuaternion(rs.getWorldQuaternion(new Quaternion())));
      const hits = ray.intersectObjects([...Object.values(sw), ...Object.values(raw)], false);
      const orders = new Set<number>();
      // Drawn meshes only (UIKit's per-element meshes carry an invisible material; the instanced panel and glyph meshes draw).
      centre.object.traverse((o) => { const m = o as Mesh; if (m.isMesh && o.visible && (m.material as { visible?: boolean }).visible !== false) orders.add(o.renderOrder); });
      return {
        presses, rawDown, pulls, leverValue: lv.value, leverPulled: lv.pulled, leverHand: lv.hand,
        panelRenderOrders: [...orders],
        panel: { yaw, pitch, d },
        activeRight: mp.getActiveKind(),
        rayHit: hits[0]?.object.name ?? null,
        tipTo: Object.fromEntries([...Object.entries(sw), ...Object.entries(raw).map(([k, o]) => ['raw-' + k, o] as const)].map(([k, o]) => [k, +o.getWorldPosition(new Vector3()).distanceTo(tip).toFixed(3)])),
        sw: Object.fromEntries(Object.entries(sw).map(([k, o]) => [k, rel(o)])),
        raw: Object.fromEntries(Object.entries(raw).map(([k, o]) => [k, rel(o)])),
        knob: rel(knob),
      };
    },
  });
}
`;

async function phaseSandbox() {
  const P = project('sandbox');
  try {
    P.blocks('use', 'sandbox');
    writeFileSync(join(P.dir, 'src/e2e-fixture.ts'), FIXTURE);
    const game = join(P.dir, 'src/game.ts');
    let src = readFileSync(game, 'utf8');
    src = src.replace("import { fx } from './blocks/fx/fx.js';", "import { fx } from './blocks/fx/fx.js';\nimport { setupE2E } from './e2e-fixture.js';");
    src = src.replace("  exposeDebug('game',", "  await setupE2E(world, start);\n  exposeDebug('game',");
    writeFileSync(game, src);
    P.blocks('verify');
    await P.up();
    await P.enterXR();
    const state = () => P.evaluate('globalThis.__iwsdkBlocks.e2e.state');
    await sleep(1500);
    const s0 = state();
    console.log(`  centre panel after load: yaw ${s0.panel.yaw.toFixed(1)}, pitch ${s0.panel.pitch.toFixed(1)}, ${s0.panel.d.toFixed(2)} m`);
    check('a follow panel created in the middle of the start view ends up outside the central view (|yaw| >= 20 or pitch <= -12)', Math.abs(s0.panel.yaw) >= 20 || s0.panel.pitch <= -12, `yaw ${s0.panel.yaw.toFixed(1)}, pitch ${s0.panel.pitch.toFixed(1)}`);
    // v96 (fix 5): panels go beside the view, out of a level forward view where the sides are free (65 degrees; 45 or
    // 30 when things to use crowd both sides, as here), within a head turn; v95 kept them within 40 degrees.
    check('the moved panel sits beside the view, within a head turn (20-90 degrees aside, below the eyes)', Math.abs(s0.panel.yaw) >= 20 && Math.abs(s0.panel.yaw) <= 90 && s0.panel.pitch < 0 && s0.panel.pitch > -40, `yaw ${s0.panel.yaw.toFixed(1)}, pitch ${s0.panel.pitch.toFixed(1)}`);
    check('panel meshes draw after fx particles (render order 8 > 3-6)', s0.panelRenderOrders.length > 0 && s0.panelRenderOrders.every((o) => o === 8), `render orders ${JSON.stringify(s0.panelRenderOrders)}`);
    const logs = JSON.stringify(P.cli('browser logs'));
    check('one console note names the moved panel', (logs.match(/\[panel\] \\"Escape Room\\" sat in the middle of the view/g) ?? []).length === 1 || (logs.match(/\[panel\] "Escape Room" sat in the middle of the view/g) ?? []).length === 1);
    P.shot('ix-01-start-view-panels');

    // --- Hand pinch with the ray at switch B while the index tip is next to switch A.
    P.cli('xr set-input-mode', { mode: 'hand' });
    await sleep(1000);
    const aimAt = async (near, aimed) => {
      const target = { x: aimed.x, y: aimed.y, z: aimed.z };
      // Index tip 4 cm above and 3 cm in front of `near`, the target ray turned toward `target`.
      P.cli('xr set-transform', { device: 'hand-right', position: { x: near.x, y: near.y + 0.04, z: near.z + 0.03 }, anchor: 'index-tip', orientation: 'auto' });
      await sleep(300);
      P.cli('xr look-at', { device: 'hand-right', target });
      await sleep(500);
      let s = state();
      // look-at turns the hand about its target ray: put the fingertip back next to `near` if it drifted.
      for (let i = 0; i < 3 && (s.tipTo[near.key] > 0.1 || s.rayHit !== aimed.name); i++) {
        P.cli('xr set-transform', { device: 'hand-right', position: { x: near.x, y: near.y + 0.04, z: near.z + 0.03 }, anchor: 'index-tip' });
        await sleep(300);
        P.cli('xr look-at', { device: 'hand-right', target });
        await sleep(500);
        s = state();
      }
      return s;
    };
    {
      const s = state();
      const before = await aimAt({ ...s.sw.a, key: 'a' }, { ...s.sw.b, name: 'switch-b' });
      console.log(`  hand next to switch A: tip ${before.tipTo.a} m from A, IWSDK active pointer '${before.activeRight}', ray on ${before.rayHit}`);
      check('setup: the index tip is within 10 cm of switch A and the ray points at switch B', before.tipTo.a <= 0.1 && before.rayHit === 'switch-b', `tip ${before.tipTo.a} m, ray ${before.rayHit}`);
      check("setup: IWSDK's touch pointer owns the hand (the arbitration that broke the round-2 dash)", before.activeRight === 'touch', `active ${before.activeRight}`);
      P.cli('xr select', { device: 'hand-right', duration: 0.2 });
      await sleep(800);
      const after = state();
      check('a hand pinch with the ray at pressable switch B flips B (once), not its neighbour A', after.presses.b.length === before.presses.b.length + 1 && after.presses.a.length === before.presses.a.length && after.presses.c.length === before.presses.c.length, `b ${before.presses.b.length}->${after.presses.b.length}, a ${after.presses.a.length}, c ${after.presses.c.length}`);
      P.shot('ix-02-pinch-ray-at-switch-b');
    }
    {
      // The control: the same move at the hand-wired dash does nothing (Muse round 2: only a poke flipped them).
      const s = state();
      const before = await aimAt({ ...s.raw.a, key: 'raw-a' }, { ...s.raw.b, name: 'raw-b' });
      console.log(`  hand next to raw A: tip ${before.tipTo['raw-a']} m, active '${before.activeRight}', ray on ${before.rayHit}`);
      P.cli('xr select', { device: 'hand-right', duration: 0.2 });
      await sleep(800);
      const after = state();
      check('control: a hand-wired Ray+Poke switch gets nothing from the same pinch (the round-2 bug, reproduced)', after.rawDown.b === before.rawDown.b && before.activeRight === 'touch', `raw b pointerdown ${before.rawDown.b}->${after.rawDown.b}, active ${before.activeRight}`);
    }
    {
      // A fingertip poke flips switch C.
      const before = state();
      P.cli('xr run-sequence', { device: 'hand-right', body: 'fixed', steps: [{ label: 'poke', target: 'switch-c', press: {} }] });
      await sleep(800);
      let after = state();
      if (after.presses.c.length === before.presses.c.length) {
        // A run-sequence press can stop short; one more press.
        P.cli('xr run-sequence', { device: 'hand-right', body: 'fixed', steps: [{ label: 'poke again', target: 'switch-c', press: { depth: 0.015 } }] });
        await sleep(800);
        after = state();
      }
      check('a fingertip poke flips pressable switch C once', after.presses.c.length === before.presses.c.length + 1, `c ${before.presses.c.length}->${after.presses.c.length}`);
    }

    // --- Lever: grab the knob with the left controller and pull it toward the player.
    P.cli('xr set-input-mode', { mode: 'controller' });
    await sleep(1000);
    {
      const s = state();
      const k = s.knob;
      P.cli('xr set-transform', { device: 'controller-left', position: { x: k.x, y: k.y, z: k.z } });
      await sleep(400);
      P.cli('xr set-gamepad-state', { device: 'controller-left', buttons: [{ index: 1, value: 1 }] });
      await sleep(600);
      const grabbed = state();
      P.cli('xr animate-to', { device: 'controller-left', position: { x: k.x, y: k.y - 0.06, z: k.z + 0.32 }, duration: 0.8 });
      await sleep(1200);
      const pulled = state();
      P.cli('xr set-gamepad-state', { device: 'controller-left', buttons: [{ index: 1, value: 0 }] });
      await sleep(600);
      const released = state();
      check('the lever is grabbed by a squeeze at its knob', grabbed.leverHand === 'left', `hand ${grabbed.leverHand}`);
      check('pulling the lever toward the player fires onPull once (direction -1)', JSON.stringify(pulled.pulls) === '[-1]', `pulls ${JSON.stringify(pulled.pulls)}, value ${pulled.leverValue.toFixed(2)}`);
      check('the pulled lever stays thrown at its end stop after release', released.leverValue === -1 && released.leverPulled && released.leverHand === null, `value ${released.leverValue}, pulled ${released.leverPulled}`);
      P.shot('ix-03-lever-pulled');
    }
  } catch (err) {
    check('sandbox phase ran to the end', false, String(err.message ?? err).slice(0, 400));
  } finally {
    P.down();
  }
}

// ---------------------------------------------------------------- phase 2: arcade-targets, first trigger starts the round

async function phaseArcade() {
  const P = project('arcade-targets');
  try {
    P.blocks('use', 'arcade-targets');
    P.blocks('verify');
    await P.up();
    const game = () => P.evaluate('({ phase: globalThis.__iwsdkGame.phase, waiting: globalThis.__iwsdkGame.waitingForFirstAction, menu: (() => { let m; globalThis.__iwsdkBlocks.world.scene.traverse((o) => { if (o.name === "game-menu" || o.name === "Game Menu") m = m ?? o; }); return m ? { visible: m.visible, scale: m.scale.x } : null; })() })');
    await sleep(2500);
    const g0 = game();
    check('arcade-targets: nothing starts at page load', g0.phase === 'ready', `phase ${g0.phase}`);
    await P.enterXR();
    await sleep(3000);
    const g1 = game();
    check('arcade-targets: nothing starts on entering XR (the round waits for the first action)', g1.phase === 'ready' && g1.waiting === true && g1.menu?.visible === true, `phase ${g1.phase}, waiting ${g1.waiting}, menu ${JSON.stringify(g1.menu)}`);
    P.shot('ix-04-arcade-ready-in-xr');
    // Point the right controller up at the empty sky (not at the menu) and pull the trigger.
    // Rotated 35 degrees about X: -Z (the ray) tilts up toward the sky.
    P.cli('xr set-transform', { device: 'controller-right', position: { x: 0.25, y: 1.3, z: -0.3 }, orientation: { x: 0.3007, y: 0, z: 0, w: 0.9537 } });
    await sleep(500);
    P.cli('xr select', { device: 'controller-right', duration: 0.15 });
    await sleep(1200);
    const g2 = game();
    check('arcade-targets: the first trigger press in XR starts the round', g2.phase === 'playing', `phase ${g2.phase}`);
    check('arcade-targets: the menu hides once the round starts', g2.menu && (!g2.menu.visible || g2.menu.scale < 0.001), JSON.stringify(g2.menu));
    await sleep(2500);
    P.shot('ix-05-arcade-playing');
  } catch (err) {
    check('arcade phase ran to the end', false, String(err.message ?? err).slice(0, 400));
  } finally {
    P.down();
  }
}

// ---------------------------------------------------------------- phase 3: ball-toss, the first grab starts the round

async function phaseBallToss() {
  const P = project('ball-toss');
  try {
    P.blocks('use', 'ball-toss');
    P.blocks('verify');
    await P.up();
    await P.enterXR();
    await sleep(3000);
    const st = () => P.evaluate('({ phase: globalThis.__iwsdkGame.phase, balls: globalThis.__iwsdkBlocks.thrower.balls() })');
    const s0 = st();
    check('ball-toss: the round waits in XR until the first action', s0.phase === 'ready', `phase ${s0.phase}`);
    const rack = s0.balls.filter((b) => b.released < 0);
    const ball = rack[0]?.p;
    const rig = P.evaluate('globalThis.__iwsdkBlocks.world.player.position.toArray()');
    const at = { x: ball[0] - rig[0], y: ball[1] - rig[1], z: ball[2] - rig[2] };
    P.cli('xr set-transform', { device: 'controller-right', position: at });
    await sleep(500);
    P.cli('xr set-gamepad-state', { device: 'controller-right', buttons: [{ index: 1, value: 1 }] });
    await sleep(1200);
    const s1 = st();
    check('ball-toss: grabbing the first ball starts the round', s1.phase === 'playing', `phase ${s1.phase}`);
    // Lift the hand: the ball that started the round must come along (v94's reset restocked it out of the hand).
    P.cli('xr set-transform', { device: 'controller-right', position: { x: at.x, y: at.y + 0.3, z: at.z } });
    await sleep(1200);
    const s1b = st();
    const dist = (b, x, y, z) => Math.hypot(b.p[0] - x, b.p[1] - y, b.p[2] - z);
    const inHand = s1b.balls.filter((b) => dist(b, ball[0], ball[1] + 0.3, ball[2]) < 0.12);
    const atSlot = s1b.balls.filter((b) => dist(b, ball[0], ball[1], ball[2]) < 0.05);
    check("ball-toss: the round's reset leaves the ball in the hand that started it (and no duplicate in its slot)", inHand.length === 1 && atSlot.length === 0 && s1b.balls.length === s0.balls.length, `in hand ${inHand.length}, at the old slot ${atSlot.length}, balls ${s0.balls.length}->${s1b.balls.length}`);
    P.cli('xr animate-to', { device: 'controller-right', position: { x: at.x, y: at.y + 0.6, z: at.z - 0.6 }, duration: 0.25 });
    P.cli('xr set-gamepad-state', { device: 'controller-right', buttons: [{ index: 1, value: 0 }] });
    await sleep(1500);
    const s2 = st();
    check('ball-toss: the throw counts in the round (the ball left the hand and flies)', s2.phase === 'playing' && s2.balls.some((b) => b.released >= 0), JSON.stringify(s2.balls.map((b) => b.released)));
  } catch (err) {
    check('ball-toss phase ran to the end', false, String(err.message ?? err).slice(0, 400));
  } finally {
    P.down();
  }
}

const only = process.env.E2E_ONLY?.split(',');
if (!only || only.includes('sandbox')) await phaseSandbox();
if (!only || only.includes('arcade')) await phaseArcade();
if (!only || only.includes('balltoss')) await phaseBallToss();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
