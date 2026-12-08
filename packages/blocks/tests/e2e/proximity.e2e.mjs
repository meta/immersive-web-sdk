#!/usr/bin/env node
/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Emulator test for kit proximity triggers (kit/proximity.ts): measured from the head and the hands with real
 * emulated input, never from the player rig.
 *
 *   node tests/e2e/proximity.e2e.mjs <scaffold dir with @iwsdk/blocks installed> [screenshot.png]
 *
 * Copies the scaffold to a temp dir, applies the sandbox starter (locomotion on, buildRoom floors take a teleport) and
 * adds a fixture: two fish schools swimming around fixed spots in the room with `proximity()` scatter watchers, a pearl
 * on a pedestal at hand height (`from: 'hands'`) and a pearl on the floor where a hand teleport lands (head). Then,
 * in a headless managed browser with the IWER emulator:
 *   1. the headset walks up to school A (`xr animate-to`, the rig stays put): its fish scatter, school B stays calm, and
 *      the round-2 check (coral reef s2: the same radius measured from world.player.position) never sees the player;
 *   2. the right hand (index tip) reaches the pearl on the pedestal: collected, by the right hand (not from 0.3 m);
 *   3. a hand pinch-hold teleport lands on the floor pearl: collected, by the head;
 *   and no `[proximity]` warning is logged.
 * Muse round 2 coral reef: "schools of fish that ... scatter when I get close" never scattered in either v95 build.
 * Needs the IWSDK CLI's managed browser (Playwright Chromium); not part of `npm test`.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const scaffold = process.argv[2];
const shotFile = process.argv[3];
if (!scaffold) {
  console.error('usage: node tests/e2e/proximity.e2e.mjs <scaffold dir with @iwsdk/blocks installed> [screenshot.png]');
  process.exit(2);
}
const dir = mkdtempSync(join(tmpdir(), 'blocks-e2e-proximity-'));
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
// Room: 8 x 10 m, the player starts at world (0, 0, 3.5) facing -Z (XR-origin = world - start). The welcome panel is
// front left (it stays put: follow off), the demo star 0.4 m right of centre at 1.6 m.
//   school A: around world (-1.8, 1.4, 0.5)  = XR (-1.8, -3.0), front left: the head walks up to it
//   school B: around world (2.5, 1.3, -3.0)  = XR (2.5, -6.5), far right: never approached
//   hand pearl: world (0.3, 1.0, 3.0)         = XR (0.3, 1.0, -0.5), on a pedestal within arm's reach
//   floor pearl: world (0.9, 0.1, 0.64)       = XR (0.9, -2.86), where a level ray from the right hand at
//                                               XR (0.9, 1.3, -0.3) lands (IWSDK's arc: sqrt(1.31 / 0.2) = 2.56 m)
writeFileSync(
  join(dir, 'src/e2e-proximity.ts'),
  `import { createSystem, CylinderGeometry, Mesh, MeshStandardMaterial, SphereGeometry, Vector3, type Object3D, type World } from '@iwsdk/core';
import { exposeDebug } from './blocks/kit/debug.js';
import { headPosition } from './blocks/kit/pose.js';
import { proximity } from './blocks/kit/proximity.js';
import { makeProp } from './blocks/props/props.js';

type Fish = { obj: Object3D; centre: Vector3; phase: number; radius: number; push: Vector3 };
const fishes: Fish[] = [];

/** Fish orbit their school's fixed centre; a scatter push fades back over a few seconds. */
class SwimSystem extends createSystem({}) {
  private t = 0;
  update(delta: number): void {
    const dt = Math.min(Math.max(delta, 0), 0.05);
    this.t += dt;
    for (const f of fishes) {
      const a = this.t * 0.8 + f.phase;
      f.push.multiplyScalar(Math.max(0, 1 - dt * 0.35));
      f.obj.position.set(f.centre.x + Math.cos(a) * f.radius + f.push.x, f.centre.y + f.push.y, f.centre.z + Math.sin(a) * f.radius + f.push.z);
      f.obj.rotation.y = -a;
    }
  }
}

export const schools: Record<'A' | 'B', Fish[]> = { A: [], B: [] };

export function setupProximityE2E(world: World, start: Vector3): void {
  world.registerSystem(SwimSystem);
  const state = { scatters: { A: 0, B: 0 }, scattered: { A: [] as number[], B: [] as number[] }, pearls: { hand: '', floor: '' }, handDistance: -1, floorDistance: -1 };
  const variants = ['clownfish', 'tang', 'goldfish', 'angelfish', 'clownfish', 'tang'];
  const school = (name: 'A' | 'B', centre: Vector3) => {
    for (let k = 0; k < 6; k++) {
      const obj = makeProp('fish', { variant: variants[k] } as never);
      obj.scale.setScalar(1.6);
      world.createTransformEntity(obj);
      const f = { obj, centre, phase: (k / 6) * Math.PI * 2, radius: 0.3 + (k % 3) * 0.1, push: new Vector3() };
      fishes.push(f);
      schools[name].push(f);
    }
  };
  school('A', new Vector3(start.x - 1.8, 1.4, start.z - 3.0));
  school('B', new Vector3(start.x + 2.5, 1.3, start.z - 6.5));
  const head = new Vector3();
  for (const name of ['A', 'B'] as const) {
    proximity(world, schools[name].map((f) => f.obj), {
      name: \`school \${name}\`,
      radius: 1.3,
      onEnter: (obj, i) => {
        const f = schools[name][i];
        headPosition(world.camera, head);
        const away = obj.position.clone().sub(head).setY(0);
        if (away.lengthSq() < 1e-6) away.set(1, 0, 0);
        f.push.add(away.normalize().multiplyScalar(1.6)).setY(0.3);
        state.scatters[name]++;
        if (!state.scattered[name].includes(i)) state.scattered[name].push(i);
      },
    });
  }
  const pearlMat = new MeshStandardMaterial({ color: 0xfff6ee, roughness: 0.25, metalness: 0.35, emissive: 0x887766, emissiveIntensity: 0.4 });
  const pearl = (x: number, y: number, z: number) => {
    const m = new Mesh(new SphereGeometry(0.06, 20, 16), pearlMat);
    m.position.set(x, y, z);
    world.createTransformEntity(m);
    return m;
  };
  const pedestal = new Mesh(new CylinderGeometry(0.05, 0.07, 0.93, 16), new MeshStandardMaterial({ color: 0x6b7c8f }));
  pedestal.position.set(start.x + 0.3, 0.465, start.z - 0.5);
  world.createTransformEntity(pedestal);
  const handPearl = pearl(start.x + 0.3, 1.0, start.z - 0.5);
  const floorPearl = pearl(start.x + 0.9, 0.1, start.z - 2.86);
  proximity(world, handPearl, { name: 'hand pearl', radius: 0.15, from: 'hands', once: true, onEnter: (p, i, info) => { state.pearls.hand = info.by; state.handDistance = info.distance; p.visible = false; } });
  proximity(world, floorPearl, { name: 'floor pearl', radius: 0.7, once: true, onEnter: (p, i, info) => { state.pearls.floor = info.by; state.floorDistance = info.distance; p.visible = false; } });
  exposeDebug('e2e', state);
}
`,
);
// The round-2 way, for comparison (coral reef s2 game.ts:232-264): the same scatter radius from world.player.position.
writeFileSync(
  join(dir, 'src/e2e-rig-control.ts'),
  `import type { World } from '@iwsdk/core';
import { exposeDebug } from './blocks/kit/debug.js';
import { schools } from './e2e-proximity.js';

export function setupRigControl(world: World): void {
  const control = { rigNear: 0, ticks: 0 };
  setInterval(() => {
    control.ticks++;
    const px = world.player.position.x;
    const pz = world.player.position.z;
    for (const f of schools.A) {
      const dx = f.obj.position.x - px; const dz = f.obj.position.z - pz;
      if (dx * dx + dz * dz < 1.3 * 1.3) control.rigNear++;
    }
  }, 250);
  exposeDebug('rigControl', control);
}
`,
);
const game = join(dir, 'src/game.ts');
let src = readFileSync(game, 'utf8');
src = src.replace('    follow: true,', '    follow: false,');
src = src.replace("import { fx } from './blocks/fx/fx.js';", "import { fx } from './blocks/fx/fx.js';\nimport { setupProximityE2E } from './e2e-proximity.js';\nimport { setupRigControl } from './e2e-rig-control.js';");
src = src.replace("  exposeDebug('game',", "  setupProximityE2E(world, start);\n  setupRigControl(world);\n  exposeDebug('game',");
writeFileSync(game, src);
writeFileSync(
  join(dir, 'e2e-probe.mjs'),
  `export default async function run({ frame, page }) {
  const t = frame ?? page;
  return await t.evaluate(() => {
    const b = globalThis.__iwsdkBlocks ?? {};
    const rig = b.world?.player;
    return JSON.stringify({ e2e: b.e2e ?? null, control: b.rigControl ?? null, prox: b.proximity?.watchers ?? null, head: b.proximity?.head ?? null, hands: b.proximity?.hands ?? null, ht: b.handTeleport?.state ?? null, rig: rig && { x: rig.position.x, y: rig.position.y, z: rig.position.z } });
  });
}
`,
);
const checked = blocks('check');
const verified = blocks('verify', '--no-smoke');

// ---------------------------------------------------------------- run
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
};
check('the fixture builds (verify) and check flags only the rig-based control file', /VERIFY PASS/.test(verified) && /WARN src\/e2e-rig-control\.ts:\d+: a distance to the player is measured from world\.player\.position/.test(checked) && !/WARN src\/e2e-proximity\.ts:\d+: a distance to the player/.test(checked),
  (checked.match(/WARN src\/e2e-[\w-]+\.ts:\d+: a distance[^.]*/g) ?? []).join(' | '));
const state = () => {
  const out = sh('npx', ['--no-install', 'iwsdk', 'browser', 'run', 'e2e-probe.mjs'], { stdio: ['ignore', 'pipe', 'pipe'] });
  const find = (o) => (o && typeof o === 'object' ? ('result' in o && typeof o.result === 'string' ? o.result : Object.values(o).map(find).find(Boolean)) : undefined);
  return JSON.parse(find(JSON.parse(out.slice(out.indexOf('{')))));
};
const watcher = (s, name) => s.prox?.find((w) => w.name === name);
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const fmt = (p) => `(${p.x.toFixed(2)}, ${p.z.toFixed(2)})`;
const START = { x: 0, z: 3.5 };
const SCHOOL_A = { x: -1.8, z: 0.5 };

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
  cli('xr set-input-mode', { mode: 'hand' });
  cli('xr set-transform', { device: 'headset', position: { x: 0, y: 1.6, z: 0 }, orientation: { pitch: 0, yaw: 0, roll: 0 } });
  await sleep(1500);

  let s = state();
  const names = (s.prox ?? []).map((w) => w.name);
  check('four watchers registered (__iwsdkBlocks.proximity)', ['school A', 'school B', 'hand pearl', 'floor pearl'].every((n) => names.includes(n)), names.join(', '));
  check('nothing fired at the start', s.e2e && s.e2e.scatters.A === 0 && s.e2e.scatters.B === 0 && !s.e2e.pearls.hand && !s.e2e.pearls.floor, JSON.stringify(s.e2e?.scatters));
  check('the rig starts at the room start', !!s.rig && flat(s.rig, START) < 0.05, s.rig && `rig ${fmt(s.rig)}`);
  const rig0 = s.rig;

  // 1. Walk the headset up to school A (the player walks in their room; the rig does not move).
  {
    const before = state();
    cli('xr look-at', { device: 'headset', target: { x: -1.8, y: 1.4, z: -3.0 } });
    cli('xr animate-to', { device: 'headset', position: { x: -1.45, y: 1.6, z: -2.45 }, duration: 2.5, easing: 'minimum-jerk' });
    await sleep(3200);
    const after = state();
    const a = watcher(after, 'school A');
    check('walking up to school A scatters its fish (4+ of 6, each on its own)', after.e2e.scattered.A.length >= 4 && a.enters >= 4, `scattered ${JSON.stringify(after.e2e.scattered.A)}, enters ${a.enters}, closest ${a.closest} m`);
    check('... school B (far right) stays calm', after.e2e.scatters.B === 0, `B scatters ${after.e2e.scatters.B}, closest ${watcher(after, 'school B').closest} m`);
    check('... the head got there and the rig never moved', flat(after.head, SCHOOL_A) < 0.8 && flat(after.rig, rig0) < 0.05, `head ${fmt(after.head)}, rig ${fmt(before.rig)} -> ${fmt(after.rig)}`);
    check('... and the round-2 check from world.player.position never saw the player near the school (counterfactual)', after.control.rigNear === 0 && after.control.ticks > before.control.ticks, `rigNear ${after.control.rigNear} over ${after.control.ticks - before.control.ticks} ticks`);
    if (shotFile) {
      const shot = cli('browser screenshot', { format: 'png' });
      const saved = shot.data?.result?.screenshotPath ?? shot.data?.screenshotPath;
      if (saved) cpSync(saved, shotFile);
      console.log(`  screenshot at the school: ${saved ? shotFile : 'not captured'}`);
    }
    cli('xr animate-to', { device: 'headset', position: { x: 0, y: 1.6, z: 0 }, duration: 1.5, easing: 'minimum-jerk' });
    await sleep(2000);
    cli('xr set-transform', { device: 'headset', position: { x: 0, y: 1.6, z: 0 }, orientation: { pitch: -20, yaw: 0, roll: 0 } });
  }

  // 2. The right hand reaches the pearl on the pedestal (index tip on it); 0.3 m short is not enough.
  {
    cli('xr set-transform', { device: 'hand-right', anchor: 'index-tip', position: { x: 0.3, y: 1.05, z: -0.2 }, orientation: 'auto' });
    await sleep(800);
    const short = state();
    check('a hand 0.3 m short of the pearl does not collect it', !short.e2e.pearls.hand, `hand pearl distance ${watcher(short, 'hand pearl').distance} m`);
    cli('xr animate-to', { device: 'hand-right', anchor: 'index-tip', position: { x: 0.3, y: 1.0, z: -0.5 }, orientation: 'auto', duration: 0.8, easing: 'minimum-jerk' });
    await sleep(1300);
    const after = state();
    check('reaching the pearl with the right hand collects it (from: hands)', after.e2e.pearls.hand === 'right', `by '${after.e2e.pearls.hand}' at ${after.e2e.handDistance?.toFixed?.(3)} m`);
    cli('xr animate-to', { device: 'hand-right', position: { x: 0.25, y: 1.1, z: -0.3 }, duration: 0.5 });
    await sleep(700);
  }

  // 3. A hand pinch-hold teleport (kit HandTeleportSystem) lands on the floor pearl: collected by the head.
  {
    const before = state();
    check('the floor pearl is not collected before the teleport', !before.e2e.pearls.floor, `floor pearl ${watcher(before, 'floor pearl').distance} m from the head`);
    cli('xr set-transform', { device: 'hand-right', position: { x: 0.9, y: 1.3, z: -0.3 } });
    cli('xr look-at', { device: 'hand-right', target: { x: 0.9, y: 1.3, z: -3.3 } });
    await sleep(500);
    cli('xr select', { device: 'hand-right', duration: 0.5 });
    await sleep(1200);
    const after = state();
    check('the hand teleport moved the rig ~2.5 m forward', after.ht.count === before.ht.count + 1 && flat(after.rig, before.rig) > 2 && flat(after.rig, before.rig) < 3.2, `rig ${fmt(before.rig)} -> ${fmt(after.rig)}, blocked '${after.ht.blocked}'`);
    check('teleporting onto the pearl collects it (head, teleports count)', after.e2e.pearls.floor === 'head', `by '${after.e2e.pearls.floor}' at ${after.e2e.floorDistance?.toFixed?.(3)} m`);
  }

  // 4. Every watcher that should fire did; none logged a [proximity] warning.
  {
    const logs = JSON.stringify(cli('browser logs'));
    check('no [proximity] warning in the console', !logs.includes('[proximity]'), logs.includes('[proximity]') ? logs.slice(logs.indexOf('[proximity]'), logs.indexOf('[proximity]') + 200) : 'none');
    const s2 = state();
    console.log(`  watchers: ${JSON.stringify(s2.prox.map((w) => ({ name: w.name, enters: w.enters, closest: w.closest, headTravel: w.headTravel })))}`);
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
