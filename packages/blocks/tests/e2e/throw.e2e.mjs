#!/usr/bin/env node
/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Emulator grab-and-throw test for kit's HeldPhysicsSystem.
 *
 *   node tests/e2e/throw.e2e.mjs <scaffold dir with @iwsdk/blocks installed>
 *
 * Copies the scaffold to a temp dir, applies the sandbox starter plus a fixture ball built like the thrower's
 * (OneHandGrabbable + DistanceGrabbable MoveTowardsTarget + dynamic PhysicsBody) on a pedestal over a physics floor,
 * then throws it with real emulated input and measures how far forward it lands:
 *   - controller: near squeeze, `xr animate-to` forward-up, release as the swing ends
 *   - hand: one `xr run-sequence` that pinches the ball, swings it forward-up and lets go in the next step
 *   - hand: the same swing held still 0.3 s and 0.6 s before letting go (a late release still throws)
 *   - hand: the swing held still 1.5 s, and a slow lift held 0.4 s, before letting go (both must just drop)
 * A real throw must travel at least MIN_THROW metres forward. Needs the IWSDK CLI's managed browser; not part of
 * `npm test`. Set E2E_KIT=<dir> to test a different kit folder (copied over src/blocks/kit).
 */
import { execFile, execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const MIN_THROW = 2;
const scaffold = process.argv[2];
if (!scaffold) {
  console.error('usage: node tests/e2e/throw.e2e.mjs <scaffold dir with @iwsdk/blocks installed>');
  process.exit(2);
}
const dir = mkdtempSync(join(tmpdir(), 'blocks-throw-e2e-'));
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
const cliAsync = (action, input) =>
  new Promise((resolve, reject) => {
    const args = ['--no-install', 'iwsdk', ...action.split(' '), '--input-json', JSON.stringify(input)];
    execFile('npx', args, { cwd: dir, env, encoding: 'utf8' }, (err, out) => (err ? reject(err) : resolve(out)));
  });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- project + fixture
blocks('use', 'sandbox');
if (process.env.E2E_KIT) cpSync(process.env.E2E_KIT, join(dir, 'src/blocks/kit'), { recursive: true });
writeFileSync(
  join(dir, 'src/throw-fixture.ts'),
  `import {
  BoxGeometry, createSystem, DistanceGrabbable, Grabbed, Mesh, MeshStandardMaterial, MovementMode, OneHandGrabbable,
  PhysicsBody, PhysicsManipulation, PhysicsShape, PhysicsShapeType, PhysicsState, PhysicsSystem, SphereGeometry, Vector3,
  type Entity, type World,
} from '@iwsdk/core';
import { exposeDebug } from './blocks/kit/debug.js';

const RADIUS = 0.06;
let ball: Entity;
let home: Vector3;
const s = {
  held: false, grabs: 0, releases: 0, frames: 0, seconds: 0,
  releasePos: null as number[] | null, landPos: null as number[] | null, forward: 0, peakForwardSpeed: 0,
  appliedVelocity: null as number[] | null, heldTrail: [] as Array<{ t: number; z: number; y: number }>,
  releaseTrail: [] as Array<{ t: number; z: number; y: number }>,
};

class ThrowProbeSystem extends createSystem({}) {
  update(delta: number): void {
    s.frames++;
    s.seconds += delta;
    const o = ball?.object3D;
    if (!o) return;
    const p = o.getWorldPosition(new Vector3());
    const held = ball.hasComponent(Grabbed);
    if (held && !s.held) { s.grabs++; s.heldTrail = []; }
    if (held) {
      s.heldTrail.push({ t: +s.seconds.toFixed(3), z: +p.z.toFixed(3), y: +p.y.toFixed(3) });
      if (s.heldTrail.length > 40) s.heldTrail.shift();
    }
    if (!held && s.held) {
      s.releases++;
      s.releasePos = p.toArray();
      s.landPos = null;
      s.forward = 0;
      s.peakForwardSpeed = 0;
      s.appliedVelocity = null;
      s.releaseTrail = s.heldTrail.slice();
    }
    if (ball.hasComponent(PhysicsManipulation)) s.appliedVelocity = Array.from(ball.getVectorView(PhysicsManipulation, 'linearVelocity'));
    s.held = held;
    if (!held && s.releasePos) {
      const v = ball.getVectorView(PhysicsBody, '_linearVelocity');
      s.peakForwardSpeed = Math.max(s.peakForwardSpeed, -v[2]);
      s.forward = Math.max(s.forward, s.releasePos[2] - p.z);
      if (!s.landPos && p.y < RADIUS + 0.03) s.landPos = p.toArray();
    }
  }
}

export function setupThrow(world: World, start: Vector3): void {
  const floor = new Mesh(new BoxGeometry(30, 0.2, 30), new MeshStandardMaterial({ visible: false }));
  floor.position.set(0, -0.1, 0);
  world.createTransformEntity(floor)
    .addComponent(PhysicsShape, { shape: PhysicsShapeType.Box, dimensions: [30, 0.2, 30] })
    .addComponent(PhysicsBody, { state: PhysicsState.Static });
  const stand = new Mesh(new BoxGeometry(0.3, 0.9, 0.3), new MeshStandardMaterial({ color: 0x777777 }));
  stand.position.set(0.25, 0.45, start.z - 0.45);
  world.createTransformEntity(stand)
    .addComponent(PhysicsShape, { shape: PhysicsShapeType.Box, dimensions: [0.3, 0.9, 0.3] })
    .addComponent(PhysicsBody, { state: PhysicsState.Static });
  home = new Vector3(0.25, 0.9 + RADIUS + 0.005, start.z - 0.45);
  const mesh = new Mesh(new SphereGeometry(RADIUS, 24, 16), new MeshStandardMaterial({ color: 0xff7a3d }));
  mesh.name = 'e2e-ball';
  mesh.position.copy(home);
  ball = world.createTransformEntity(mesh);
  ball.addComponent(OneHandGrabbable, {});
  ball.addComponent(DistanceGrabbable, { movementMode: MovementMode.MoveTowardsTarget });
  ball.addComponent(PhysicsShape, { shape: PhysicsShapeType.Sphere, dimensions: [RADIUS, 0, 0], restitution: 0.45, friction: 0.6, density: 0.8 });
  ball.addComponent(PhysicsBody, { state: PhysicsState.Dynamic, linearDamping: 0.05, angularDamping: 0.05 });
  world.registerSystem(ThrowProbeSystem);
  exposeDebug('throw', {
    get state() {
      const rig = world.player.getWorldPosition(new Vector3());
      const p = ball.object3D!.getWorldPosition(new Vector3());
      return { ...s, fps: s.seconds ? s.frames / s.seconds : 0, ballXR: { x: p.x - rig.x, y: p.y - rig.y, z: p.z - rig.z } };
    },
    reset() {
      world.getSystem(PhysicsSystem)?.setBodyTransform(ball, { position: home, quaternion: [0, 0, 0, 1] });
      s.releasePos = null; s.landPos = null; s.forward = 0; s.peakForwardSpeed = 0; s.appliedVelocity = null;
    },
  });
}
`,
);
const game = join(dir, 'src/game.ts');
let src = readFileSync(game, 'utf8');
src = src.replace("import { fx } from './blocks/fx/fx.js';", "import { fx } from './blocks/fx/fx.js';\nimport { setupThrow } from './throw-fixture.js';");
src = src.replace("  exposeDebug('game',", "  setupThrow(world, start);\n  exposeDebug('game',");
writeFileSync(game, src);
for (const [file, body] of [
  ['throw-probe.mjs', 'return JSON.stringify(globalThis.__iwsdkBlocks.throw.state);'],
  ['throw-reset.mjs', 'globalThis.__iwsdkBlocks.throw.reset(); return "{}";'],
]) {
  writeFileSync(join(dir, file), `export default async function run({ frame, page }) {\n  const t = frame ?? page;\n  return await t.evaluate(() => { ${body} });\n}\n`);
}
blocks('verify');

// ---------------------------------------------------------------- run
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
};
const browserRun = (file) => {
  const out = sh('npx', ['--no-install', 'iwsdk', 'browser', 'run', file], { stdio: ['ignore', 'pipe', 'pipe'] });
  const find = (o) => (o && typeof o === 'object' ? ('result' in o && typeof o.result === 'string' ? o.result : Object.values(o).map(find).find(Boolean)) : undefined);
  return JSON.parse(find(JSON.parse(out.slice(out.indexOf('{')))));
};
const state = () => browserRun('throw-probe.mjs');
const reset = async () => {
  browserRun('throw-reset.mjs');
  await sleep(1200);
};
const summary = (st) => {
  const trail = st.releaseTrail.slice(-8).map((p) => `${p.t}:${p.z}`).join(' ');
  const v = st.appliedVelocity ? st.appliedVelocity.map((x) => x.toFixed(2)).join(',') : 'none';
  return `landed ${landed(st).toFixed(2)} m forward (max ${st.forward.toFixed(2)} m), peak forward speed ${st.peakForwardSpeed.toFixed(2)} m/s, applied v [${v}], fps ${st.fps.toFixed(1)}, last held samples t:z ${trail}`;
};
/** Wait for the released ball to land, then report. */
const settle = async () => {
  for (let i = 0; i < 6; i++) {
    await sleep(700);
    const st = state();
    if (st.landPos || (st.releasePos && i >= 3)) return st;
  }
  return state();
};
/** Forward (-Z) distance from the release point to the first floor contact. */
const landed = (st) => (st.releasePos && st.landPos ? st.releasePos[2] - st.landPos[2] : 0);
const pad = (value) => cli('xr set-gamepad-state', { device: 'controller-right', buttons: [{ index: 1, value }] });
const fwdUp = (p, f, u) => ({ x: p.x, y: p.y + u, z: p.z - f });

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
  await sleep(1500);

  // Controller: near squeeze, fast forward-up swing with `xr animate-to`, release just after the swing ends.
  // Run in sequence, two CLI calls put about a second between the end of the swing and the release (an npx round
  // trip), which no throw estimate should bridge; the release call starts while the swing runs instead.
  {
    await reset();
    const at = state().ballXR;
    cli('xr set-transform', { device: 'controller-right', position: { x: at.x, y: at.y + 0.02, z: at.z + 0.1 } });
    await sleep(300);
    cli('xr set-transform', { device: 'controller-right', position: at });
    await sleep(500);
    pad(1);
    await sleep(600);
    const held = state().held;
    const swing = cliAsync('xr animate-to', { device: 'controller-right', position: fwdUp(at, 0.6, 0.25), duration: 0.15 });
    await sleep(250);
    const release = cliAsync('xr set-gamepad-state', { device: 'controller-right', buttons: [{ index: 1, value: 0 }] });
    await Promise.all([swing, release]);
    const st = await settle();
    check('controller squeeze grabs the ball', held);
    check(`controller squeeze + animate-to + release throws >= ${MIN_THROW} m forward`, landed(st) >= MIN_THROW, summary(st));
  }

  // Hand throws: one run-sequence that grabs, swings forward-up and lets go.
  cli('xr set-input-mode', { mode: 'hand' });
  await sleep(1000);
  // XR-origin positions within reach of the right shoulder: pull back by the hip, swing 0.48 m forward and 0.3 m up.
  const back = { x: 0.22, y: 1.05, z: -0.1 };
  const fast = { to: { x: 0.22, y: 1.35, z: -0.58 }, d: 0.15 };
  const handThrow = async (label, pause, swing = fast) => {
    await reset();
    const steps = [
      { label: 'grab', target: 'e2e-ball', approach: { distance: 0.06 }, pinch: { value: 1, at: 'arrival' } },
      { label: 'hold', duration: 0.3 },
      { label: 'pull back', position: back, duration: 0.4 },
      { label: 'swing', position: swing.to, duration: swing.d },
      ...(pause ? [{ label: 'pause', duration: pause }] : []),
      { label: 'release', pinch: 0, duration: 0.1 },
      { label: 'after', duration: 0.3 },
    ];
    cli('xr run-sequence', { device: 'hand-right', body: 'fixed', steps });
    const st = await settle();
    return { st, label };
  };
  const throws = (st) => st.grabs > 0 && landed(st) >= MIN_THROW;
  {
    const { st } = await handThrow('swing', 0);
    check(`hand pinch + swing + release in one run-sequence throws >= ${MIN_THROW} m forward`, throws(st), summary(st));
  }
  for (const pause of [0.3, 0.6]) {
    const { st } = await handThrow('swing, pause, release', pause);
    check(`hand swing, ${pause} s still, release throws >= ${MIN_THROW} m forward`, throws(st), summary(st));
  }
  // No throw from a hand that has been still for long, after a fast swing or a slow lift.
  const drops = (st) => st.grabs > 0 && st.releasePos && st.forward < 0.5;
  {
    const { st } = await handThrow('swing, long rest, release', 1.5);
    check('hand swing, 1.5 s still, release just drops (< 0.5 m)', drops(st), summary(st));
  }
  {
    const { st } = await handThrow('slow lift, still, release', 0.4, { to: { x: 0.22, y: 1.15, z: -0.15 }, d: 0.6 });
    check('a slow lift, 0.4 s still, release just drops (< 0.5 m)', drops(st), summary(st));
  }
} catch (err) {
  check('test ran to the end', false, `${String(err.message ?? err).slice(0, 200)} ${String(err.stdout ?? '').slice(0, 600)} ${String(err.stderr ?? '').slice(0, 300)}`);
} finally {
  try { cli('dev down'); } catch { /* already down */ }
  if (!process.env.E2E_KEEP) rmSync(dir, { recursive: true, force: true });
  else console.log(`kept ${dir}`);
}
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
