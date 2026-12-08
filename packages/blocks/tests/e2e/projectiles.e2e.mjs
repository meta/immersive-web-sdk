#!/usr/bin/env node
/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Emulator bow test: real emulated draws at raised pop-up Target entities score, and the arrow sticks in the target.
 *
 *   node tests/e2e/projectiles.e2e.mjs <scaffold dir with @iwsdk/blocks installed>
 *
 * Muse round 2 castle archery: both IWSDK archery apps scored 0 on the headset tour because the tour's simulated grip
 * jumped when the pinch opened (arrows left ~10 deg right / 9 deg high), not because of the kit. This harness checks
 * the kit with real emulated input instead: copies the scaffold to a temp dir, applies the sandbox starter (a bigger
 * room), adds targets + assets, and builds a fixture with three raised popUpTarget Target entities at 6, 10 and 15 m
 * and the kit bow in the left hand (round 2 s2's wiring: `targets` = the target meshes, object -> entity, hitTarget).
 * Then, per target, with the left and right controllers: the right grip goes to the string, the trigger goes down, the
 * hand pulls back 0.62 m along the drop-compensated aim line (computed from the measured grip poses) and the trigger
 * goes up. Each shot must hit its pop-up, raise the score and leave the arrow's head in the target face.
 * Needs the IWSDK CLI's managed browser; not part of `npm test`.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const scaffold = process.argv[2];
if (!scaffold) {
  console.error('usage: node tests/e2e/projectiles.e2e.mjs <scaffold dir with @iwsdk/blocks installed>');
  process.exit(2);
}
const dir = mkdtempSync(join(tmpdir(), 'blocks-projectiles-e2e-'));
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
blocks('add', 'targets', 'assets');
writeFileSync(
  join(dir, 'src/bow-fixture.ts'),
  `import { Group, Vector3, type Entity, type Object3D, type World } from '@iwsdk/core';
import { exposeDebug } from './blocks/kit/debug.js';
import { anchorPosition, getAnchor, makeAsset } from './blocks/assets/index.js';
import { bow } from './blocks/held/held.js';
import { game } from './blocks/game-state/game-state.js';
import { getScore } from './blocks/score/score.js';
import { Target, hitTarget } from './blocks/targets/targets.js';

interface Lane { dist: number; obj: Object3D; entity: Entity; face: Object3D | undefined }
const shots: number[] = [];
const hits: Array<Record<string, unknown>> = [];

export function setupBow(world: World, start: Vector3): void {
  const lanes: Lane[] = ([[6, 1.2], [10, -1.6], [15, 2.2]] as Array<[number, number]>).map(([dist, side]) => {
    const obj = makeAsset('popUpTarget', { variant: 'bullseye', state: { up: 1 } });
    obj.position.set(start.x + side, 0, start.z - dist);
    obj.lookAt(start.x, 0, start.z);
    const entity = world.createTransformEntity(obj);
    entity.addComponent(Target, { points: 10, lifetime: 0 });
    return { dist, obj, entity, face: getAnchor(obj, 'face') };
  });
  const meshes = lanes.map((l) => l.obj);
  const rig = () => world.player.getWorldPosition(new Vector3());
  const rel = (v: Vector3) => v.sub(rig()).toArray().map((x) => +x.toFixed(4));
  const b = bow(world, {
    hand: 'left',
    targets: meshes,
    onShoot: (draw) => shots.push(+draw.toFixed(3)),
    // round 2 s2's wiring: the mesh an arrow sticks in -> its Target entity -> hitTarget (score block).
    onHit: (hit) => {
      let o: Object3D | null = hit.object ?? null;
      let lane: Lane | undefined;
      while (o && !(lane = lanes.find((l) => l.obj === o))) o = o.parent;
      if (!lane) return;
      const face = anchorPosition(lane.obj, 'face') ?? hit.point;
      // The arrow already sits at the hit point (head buried): find it and measure its head against the face.
      let head: Vector3 | null = null;
      for (const c of world.scene.children) {
        if (c instanceof Group && c.children.length === 4 && c.position.distanceTo(hit.point) < 0.35) {
          head = c.localToWorld(new Vector3(0, 0, -0.38));
        }
      }
      const before = getScore().score;
      hitTarget(lane.entity, hit.point, 'right');
      hits.push({
        dist: lane.dist,
        point: rel(hit.point.clone()),
        fromFace: +hit.point.distanceTo(face).toFixed(4),
        headFromFace: head ? +head.distanceTo(face).toFixed(4) : null,
        scoreBefore: before,
        scoreAfter: getScore().score,
      });
    },
  });
  game.start();
  exposeDebug('bowE2E', {
    get state() {
      const grip = (h: 'left' | 'right') => rel(world.player.gripSpaces[h].getWorldPosition(new Vector3()));
      return {
        phase: game.phase,
        score: getScore().score,
        hits,
        shots,
        draw: b.draw,
        flying: b.arrows,
        grips: { left: grip('left'), right: grip('right') },
        lanes: lanes.map((l) => ({ dist: l.dist, face: rel(anchorPosition(l.obj, 'face') ?? new Vector3()), alive: !!l.entity.active })),
      };
    },
  });
}
`,
);
const game = join(dir, 'src/game.ts');
let src = readFileSync(game, 'utf8');
src = src.replace("import { fx } from './blocks/fx/fx.js';", "import { fx } from './blocks/fx/fx.js';\nimport { setupBow } from './bow-fixture.js';");
src = src.replace('roomSize: [8, 10] as [number, number],', 'roomSize: [12, 22] as [number, number],');
src = src.replace("  exposeDebug('game',", "  setupBow(world, start);\n  exposeDebug('game',");
writeFileSync(game, src);
writeFileSync(
  join(dir, 'bow-probe.mjs'),
  'export default async function run({ frame, page }) {\n  const t = frame ?? page;\n  return await t.evaluate(() => JSON.stringify(globalThis.__iwsdkBlocks.bowE2E.state));\n}\n',
);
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
const state = () => browserRun('bow-probe.mjs');
const place = (device, p) => cli('xr set-transform', { device, position: { x: p[0], y: p[1], z: p[2] } });
const trigger = (value) => cli('xr set-gamepad-state', { device: 'controller-right', buttons: [{ index: 0, value }] });
const sub = (a, b) => a.map((v, i) => v - b[i]);
const add = (a, b) => a.map((v, i) => v + b[i]);
const scale = (a, s) => a.map((v) => v * s);
/** Drop-compensated launch direction from `from` to `to` at 60 m/s with the bow's 0.5 g (low arc). */
const aim = (from, to, speed = 60, g = 4.9) => {
  const [dx, h, dz] = sub(to, from);
  const d = Math.hypot(dx, dz);
  const v2 = speed * speed;
  const pitch = Math.atan((v2 - Math.sqrt(v2 * v2 - g * (g * d * d + 2 * h * v2))) / (g * d));
  return [(dx / d) * Math.cos(pitch), Math.sin(pitch), (dz / d) * Math.cos(pitch)];
};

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
  check('the round is playing with three live pop-ups', (() => {
    const st = state();
    return st.phase === 'playing' && st.lanes.filter((l) => l.alive).length === 3;
  })());

  // Bow hand out in front of the left shoulder; the string hand rests by the right hip. Measure where each grip space
  // really is for a set controller position (the emulator's grip sits off the controller origin) and correct for it.
  const BOW_SET = [-0.1, 1.4, -0.5];
  const REST = [0.25, 1.0, -0.2];
  place('controller-left', BOW_SET);
  place('controller-right', REST);
  await sleep(600);
  let st = state();
  const offset = { left: sub(st.grips.left, BOW_SET), right: sub(st.grips.right, REST) };
  const bowAt = st.grips.left;
  console.log(`grip offsets: left ${offset.left.map((v) => v.toFixed(3))}, right ${offset.right.map((v) => v.toFixed(3))}`);
  const handTo = (gripPos) => place('controller-right', sub(gripPos, offset.right));

  for (const lane of st.lanes) {
    const dir = aim(bowAt, lane.face);
    const scoreBefore = state().score;
    handTo(add(bowAt, scale(dir, -0.05))); // the string hand comes to the bow
    await sleep(500);
    trigger(1);
    await sleep(500);
    handTo(add(bowAt, scale(dir, -0.62))); // full draw along the aim line
    await sleep(600);
    const drawing = state();
    trigger(0); // let go
    await sleep(1500);
    st = state();
    const hit = st.hits.find((h) => h.dist === lane.dist);
    const detail = hit
      ? `draw ${drawing.draw}, hit ${hit.fromFace} m from the face centre, arrow head ${hit.headFromFace} m from it, score ${scoreBefore} -> ${st.score}`
      : `draw ${drawing.draw}, shots ${JSON.stringify(st.shots)}, hits ${JSON.stringify(st.hits)}, grips ${JSON.stringify(st.grips)}`;
    check(`${lane.dist} m pop-up: a real emulated draw and release hits it and the score rises`, !!hit && st.score > scoreBefore, detail);
    check(`${lane.dist} m pop-up: the arrow sticks in the target face`, !!hit && hit.headFromFace !== null && hit.headFromFace < 0.16, detail);
    handTo(REST);
    await sleep(400);
  }
  st = state();
  check('score > 0 after the three shots', st.score > 0, `score ${st.score}, shots ${JSON.stringify(st.shots)}`);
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
