#!/usr/bin/env node
/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Emulator test for kit v96 fix 2: process states that show on the object (Muse 3-way benchmark round 2 ramen stall:
 * "the K and N2 frames are static pot shots with no visible noodles or timer, the T1/T2 toppings are tiny").
 *
 *   node tests/e2e/visible-state.e2e.mjs <scaffold dir with @iwsdk/blocks installed> [--mode process|assets]
 *        [--lid 0|1] [--shots <dir>]
 *   node tests/e2e/visible-state.e2e.mjs --compare <assets run dir> <process run dir> <out dir>
 *
 * Copies the scaffold, applies the sandbox starter and builds a ramen-like station on a counter in front of the start
 * spot: noodle bin, stock pot, noodle bowl, broth bin, egg and nori bins, all pressable. Real emulated input (the right
 * controller's ray and trigger) plays the judges' steps: N noodles into the boiling pot, K cooking (before, during,
 * after), N2 noodles into the bowl, B broth, T1 egg, T2 nori. Each before/after is captured from 0.8, 1.2 and 1.5 m
 * with a 90 degree field of view (mono) and compared in the object's screen region (mean colour difference and the
 * share of pixels that changed). Topping sizes are measured in pixels at 1.2 m.
 *   --mode assets: the v95 asset states alone, used as the round-2 apps used them (cookingPot { fill: 0.7, lid: 0 },
 *     fill 1 while cooking; noodleBowl fill / soup / topping toggles). Run it against a v95 scaffold for the baseline.
 *   --mode process (default): the v96 feature: processState(pot) (boil, noodles raw -> cooked, steam, progress ring)
 *     on the same station.
 *   --mode assets96: the v96 asset states alone, no processState: cookingPot lid off (default), boil, steam,
 *     contents 'noodles', cooked 0 -> 1 while cooking.
 * Needs the IWSDK CLI's managed browser (Playwright Chromium); not part of `npm test`.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crop, drawBox, readPng, regionDiff, scaleTo, sideBySide, writePng } from '../helpers/png.mjs';

const argv = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : fallback;
};
const STEPS = [
  { id: 'N', name: 'noodles into the boiling pot', target: 'pot' },
  { id: 'K1', name: 'noodles cooking: before -> during', target: 'pot' },
  { id: 'K2', name: 'noodles cooking: during -> done', target: 'pot' },
  { id: 'N2', name: 'cooked noodles into the bowl', target: 'bowl' },
  { id: 'B', name: 'broth into the bowl', target: 'bowl' },
  { id: 'T1', name: 'first topping (egg)', target: 'bowl' },
  { id: 'T2', name: 'second topping (nori)', target: 'bowl' },
];
const DISTANCES = [0.8, 1.2, 1.5];

if (argv[0] === '--compare') {
  compare(argv[1], argv[2], argv[3]);
  process.exit(0);
}

const scaffold = argv[0];
if (!scaffold || scaffold.startsWith('--')) {
  console.error('usage: node tests/e2e/visible-state.e2e.mjs <scaffold dir> [--mode process|assets] [--lid 0|1] [--shots <dir>]');
  process.exit(2);
}
const MODE = flag('--mode', 'process');
const LID = Number(flag('--lid', MODE === 'assets' ? '0' : '1'));
const assets96 = MODE === 'assets96';
const shots = flag('--shots', join(tmpdir(), `visible-state-${MODE}-${Date.now()}`));
mkdirSync(shots, { recursive: true });

const dir = mkdtempSync(join(tmpdir(), 'blocks-e2e-visible-'));
cpSync(scaffold, dir, { recursive: true, verbatimSymlinks: true });
const env = { ...process.env, NO_PROXY: 'localhost,127.0.0.1,0.0.0.0,::1' };
for (const k of ['HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy']) delete env[k];
const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { cwd: dir, env, encoding: 'utf8', maxBuffer: 64 << 20, ...opts });
const blocks = (...args) => sh('npx', ['--no-install', 'iwsdk-blocks', ...args]);
const cli = (action, input) => {
  const args = ['--no-install', 'iwsdk', ...action.split(' ')];
  if (input) args.push('--input-json', JSON.stringify(input));
  const out = sh('npx', args, { stdio: ['ignore', 'pipe', 'pipe'] });
  return JSON.parse(out.slice(out.indexOf('{')));
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const evaluate = (expr) => {
  writeFileSync(join(dir, 'e2e-eval.mjs'), `export default async function run({ frame, page }) {\n  const t = frame ?? page;\n  return await t.evaluate(() => JSON.stringify(${expr}));\n}\n`);
  const out = sh('npx', ['--no-install', 'iwsdk', 'browser', 'run', 'e2e-eval.mjs'], { stdio: ['ignore', 'pipe', 'pipe'] });
  const find = (o) => (o && typeof o === 'object' ? ('result' in o && typeof o.result === 'string' ? o.result : Object.values(o).map(find).find(Boolean)) : undefined);
  const s = find(JSON.parse(out.slice(out.indexOf('{'))));
  return s === undefined ? undefined : JSON.parse(s);
};

// ---------------------------------------------------------------- project + fixture
blocks('use', 'sandbox');
blocks('add', 'assets');
const processMode = MODE === 'process';
writeFileSync(
  join(dir, 'src/e2e-station.ts'),
  `import { Box3, BoxGeometry, createSystem, Mesh, MeshStandardMaterial, Vector3, type Object3D, type World } from '@iwsdk/core';
import { exposeDebug } from './blocks/kit/debug.js';
import { pressable } from './blocks/held/held.js';
import { makeAsset, setAssetState } from './blocks/assets/index.js';
${processMode ? "import { processState } from './blocks/fx/process.js';" : ''}

/** A ramen-like station on a counter 1.05 m in front of the start spot (Muse round 2 ramen stall steps). */
export function setupStation(world: World, start: Vector3): void {
  const z = start.z - 1.05;
  const top = 0.9;
  const counter = new Mesh(new BoxGeometry(2.3, top, 0.62), new MeshStandardMaterial({ color: 0x7a5a3e, roughness: 0.85 }));
  counter.position.set(0, top / 2, z);
  world.createTransformEntity(counter);
  const place = <T extends Object3D>(o: T, x: number, dz = 0): T => {
    o.position.set(x, top, z + dz);
    world.createTransformEntity(o);
    return o;
  };
  const noodleBin = place(makeAsset('ingredientBin', { variant: 'round', color: '#f3e3b0', state: { fill: 1 } }), -0.98);
  const pot = place(makeAsset('cookingPot', { variant: 'stock', ${assets96 ? "slots: { soup: '#9fc3d8' }, " : ''}state: { fill: 0.7, lid: ${LID} } }), -0.6); // assets96: water the colour processState gets
  const bowl = place(makeAsset('noodleBowl', { variant: 'ramen', state: { fill: 'empty', chashu: false, egg: false, nori: false, scallions: false, naruto: false, corn: false, steam: false } }), -0.12);
  const brothBin = place(makeAsset('ingredientBin', { variant: 'round', color: '#e8dcc0', state: { fill: 1 } }), 0.28);
  const eggBin = place(makeAsset('ingredientBin', { variant: 'round', color: '#ffd23f', state: { fill: 1 } }), 0.62, -0.08);
  const noriBin = place(makeAsset('ingredientBin', { variant: 'round', color: '#2e4a34', state: { fill: 1 } }), 0.96, -0.08);
  const objects: Record<string, Object3D> = { pot, bowl, noodleBin, brothBin, eggBin, noriBin };
  const s = { mode: '${MODE}', step: 'start', presses: {} as Record<string, number>, noodles: 'bin', cookT: 0, cooking: false, done: false, broth: '', toppings: [] as string[] };
  const count = (n: string) => (s.presses[n] = (s.presses[n] ?? 0) + 1);
${
  processMode
    ? `  const cook = processState(pot, { name: 'pot', fill: 0.85, tint: '#9fc3d8', stage: 'boiling' });`
    : assets96
      ? `  // v96 asset states alone (no processState): a boiling pot with the lid off\n  setAssetState(pot, 'fill', 0.85);\n  setAssetState(pot, 'boil', 1);\n  setAssetState(pot, 'steam', 1);`
      : `  // the v95 apps' pot: no process state beyond fill`
}
  const COOK = 6;
  /** The cook clock runs on ECS time in both modes, so ecs pause freezes it while the test captures. */
  class StationSystem extends createSystem({}) {
    update(dt: number): void {
      if (!s.cooking) return;
      s.cookT += dt;
      if (s.mode === 'assets96') setAssetState(pot, 'cooked', Math.min(1, s.cookT / COOK));
      if ((s.mode === 'assets' || s.mode === 'assets96') && s.cookT >= COOK) {
        s.cooking = false;
        s.done = true;
        if (s.mode === 'assets') setAssetState(pot, 'fill', 0.7);
      }
    }
  }
  world.registerSystem(StationSystem);
  pressable(world, noodleBin, { name: 'vs-noodles', onPress: () => { count('noodles'); if (s.noodles === 'bin') s.noodles = 'hand'; } });
  pressable(world, pot, {
    name: 'vs-pot',
    onPress: () => {
      count('pot');
      if (s.noodles !== 'hand') return;
      s.noodles = 'pot';
      s.cooking = true;
      s.step = 'cooking';
${
  processMode
    ? `      cook.contents('noodles');
      cook.run(COOK, { onDone: () => { s.cooking = false; s.done = true; } });`
    : assets96
      ? `      setAssetState(pot, 'contents', 'noodles');
      setAssetState(pot, 'cooked', 0);`
      : `      setAssetState(pot, 'fill', 1); // ramen s2: fill 1 while the noodles boil, back to 0.7 when done (StationSystem)`
}
    },
  });
  const refreshBowl = () => {
    setAssetState(bowl, 'fill', s.noodles === 'bowl' ? 'noodles' : s.broth ? 'broth' : 'empty');
    if (s.broth) setAssetState(bowl, 'soup', s.broth);
    for (const t of ['egg', 'nori']) setAssetState(bowl, t, s.toppings.includes(t));
    setAssetState(bowl, 'steam', s.noodles === 'bowl' || !!s.broth);
  };
  pressable(world, bowl, {
    name: 'vs-bowl',
    onPress: () => {
      count('bowl');
      if (s.noodles !== 'pot' || !s.done) return;
      s.noodles = 'bowl';
      s.step = 'bowl';
${processMode ? `      cook.contents(false);\n      cook.stage('boiling');` : assets96 ? `      setAssetState(pot, 'contents', 'none');` : ''}
      refreshBowl();
    },
  });
  pressable(world, brothBin, { name: 'vs-broth', onPress: () => { count('broth'); s.broth = 'tonkotsu'; refreshBowl(); } });
  pressable(world, eggBin, { name: 'vs-egg', onPress: () => { count('egg'); if (!s.toppings.includes('egg')) s.toppings.push('egg'); refreshBowl(); } });
  pressable(world, noriBin, { name: 'vs-nori', onPress: () => { count('nori'); if (!s.toppings.includes('nori')) s.toppings.push('nori'); refreshBowl(); } });

  /** Screen box (pixels, w x h) of an object's or part's world bounds, optionally extended upward, from the XR view just rendered. */
  const box = new Box3();
  const v = new Vector3();
  const part = new Box3();
  const effect = (m: Object3D, root: Object3D) => {
    for (let q: Object3D | null = m; q && q !== root.parent; q = q.parent) if (!q.visible || /^(steam|hit)$|^process-/.test(q.name)) return true;
    return false;
  };
  const region = (name: string, w: number, h: number, above = 0, partName = '') => {
    let o: Object3D | undefined = objects[name];
    if (o && partName) o = o.getObjectByName(partName) ?? undefined;
    if (!o) return null;
    o.updateWorldMatrix(true, true);
    box.makeEmpty();
    const root = o;
    root.traverse((m) => {
      const mesh = m as Mesh;
      if (!mesh.isMesh || effect(mesh, root)) return;
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      box.union(part.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld));
    });
    if (box.isEmpty()) return null;
    box.max.y += above;
    const xr = world.renderer.xr;
    const cam = (xr.isPresenting ? (xr.getCamera() as unknown as { cameras: unknown[] }).cameras[0] : world.camera) as typeof world.camera;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(cam);
      const px = (v.x * 0.5 + 0.5) * w;
      const py = (1 - (v.y * 0.5 + 0.5)) * h;
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
    }
    return { x0, y0, x1, y1 };
  };
  exposeDebug('vs', {
    get state() {
      return { ...s, process: ${processMode ? '[cook.debug()]' : 'null'} };
    },
    region,
    world: (name: string) => { const o = objects[name]; return o ? o.getWorldPosition(new Vector3()).toArray() : null; },
  });
}
`,
);
const game = join(dir, 'src/game.ts');
let src = readFileSync(game, 'utf8');
src = src.replace("import { fx } from './blocks/fx/fx.js';", "import { fx } from './blocks/fx/fx.js';\nimport { setupStation } from './e2e-station.js';");
src = src.replace('    follow: true,', '    follow: false,');
src = src.replace('    at: [-0.8, 1.4, start.z - 1.3],', '    at: [-1.6, 1.4, start.z + 0.2],');
src = src.replace("  pressable(world, star, { name: 'demo-star', onPress: () => scored(10, star.position) });", "  star.visible = false;");
src = src.replace("  exposeDebug('game',", "  setupStation(world, start);\n  exposeDebug('game',");
writeFileSync(game, src);
try {
  blocks('verify', '--no-smoke');
} catch (err) {
  rmSync(dir, { recursive: true, force: true });
  console.error(String(err.stdout ?? err.message ?? err).slice(0, 4000));
  process.exit(1);
}

// ---------------------------------------------------------------- run
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
};
const metrics = { mode: MODE, lid: LID, kit: '', steps: {}, toppings: {}, presses: {}, logs: {} };
const W = 1200;
const H = 1200;
const listTargets = () => Object.fromEntries(cli('xr list-targets').data.result.targets.map((t) => [t.name, t]));
/** Target positions from the start: a bowl's steam or noodles must not move the camera between before and after. */
let T0 = null;
const targets = () => (T0 ??= listTargets());
let paused = false;
const pause = () => {
  if (!paused) cli('ecs pause');
  paused = true;
};
const resume = () => {
  if (paused) cli('ecs resume');
  paused = false;
};
const hideControllers = () => {
  cli('xr set-transform', { device: 'controller-left', position: { x: -0.35, y: 0.25, z: 0.45 } });
  cli('xr set-transform', { device: 'controller-right', position: { x: 0.35, y: 0.25, z: 0.45 } });
};
/** A real press: aim the right controller's ray at the station, pull the trigger, then freeze time for the capture. */
const press = async (name) => {
  const t = targets()[name];
  if (!t) return false;
  resume();
  const key = name.replace('vs-', '');
  const before = evaluate('globalThis.__iwsdkBlocks.vs.state.presses')?.[key] ?? 0;
  cli('xr set-transform', { device: 'controller-right', position: { x: t.position.x, y: t.position.y + 0.42, z: t.position.z + 0.38 } });
  cli('xr look-at', { device: 'controller-right', target: t.position });
  await sleep(250);
  cli('xr select', { device: 'controller-right' });
  await sleep(120);
  pause();
  const after = evaluate('globalThis.__iwsdkBlocks.vs.state.presses')?.[key] ?? 0;
  return after > before;
};
/** Headset `d` m from the object, at eye height 1.6, on the player's side, looking at it. XR-origin coordinates. */
const poseAt = (t, d) => {
  const p = t.position;
  const dy = 1.6 - p.y;
  const horiz = Math.sqrt(Math.max(0.05, d * d - dy * dy));
  cli('xr set-transform', { device: 'headset', position: { x: p.x * 0.6, y: 1.6, z: p.z + horiz } });
  cli('xr look-at', { device: 'headset', target: p });
};
/** Freeze time, capture the object from every distance, resume. Returns { d: { file, region, regionUp } }. */
const capture = async (key, objName, targetName) => {
  const t = targets()[targetName];
  pause();
  hideControllers();
  const out = {};
  {
    for (const d of DISTANCES) {
      poseAt(t, d);
      cli('ecs step', { count: 1 });
      await sleep(120);
      const file = join(shots, `${key}-${d}m.png`);
      const r = cli('browser screenshot', { format: 'png' });
      const p = JSON.stringify(r).match(/"screenshotPath":"([^"]+)"/)?.[1];
      if (p && existsSync(p)) copyFileSync(p, file);
      const region = evaluate(`globalThis.__iwsdkBlocks.vs.region('${objName}', ${W}, ${H}, 0)`);
      const regionUp = evaluate(`globalThis.__iwsdkBlocks.vs.region('${objName}', ${W}, ${H}, 0.32)`);
      const parts = objName === 'bowl' ? Object.fromEntries(['egg', 'nori'].map((n) => [n, evaluate(`globalThis.__iwsdkBlocks.vs.region('bowl', ${W}, ${H}, 0, '${n}')`)])) : {};
      out[d] = { file, region, regionUp, parts };
    }
  }
  return out;
};
const pad = (b, k = 0.12) => {
  const w = b.x1 - b.x0;
  const h = b.y1 - b.y0;
  return { x0: b.x0 - w * k, y0: b.y0 - h * k, x1: b.x1 + w * k, y1: b.y1 + h * k };
};
const compareStep = (id, a, b) => {
  const row = {};
  for (const d of DISTANCES) {
    const A = readPng(a[d].file);
    const B = readPng(b[d].file);
    const obj = pad(a[d].region);
    const up = pad(a[d].regionUp);
    row[d] = { object: regionDiff(A, B, obj), withAbove: regionDiff(A, B, up), box: obj, boxUp: up };
    if (d === 1.2) {
      const ca = crop(drawBox(readPng(a[d].file), up, [255, 210, 63], 2), pad(up, 0.25));
      const cb = crop(drawBox(readPng(b[d].file), up, [255, 210, 63], 2), pad(up, 0.25));
      const h = 420;
      writePng(join(shots, `sbs-${id}-1.2m.png`), sideBySide([scaleTo(ca, h), scaleTo(cb, h)]));
    }
  }
  metrics.steps[id] = row;
  for (const d of DISTANCES) for (const k of ['object', 'withAbove']) row[d][k].changedPx = Math.round(row[d][k].changed * row[d][k].pixels);
  const fmt = (r) => `${r.mean.toFixed(1)}/${(r.changed * 100).toFixed(0)}%/${r.changedPx}px`;
  console.log(`  ${id}: object region mean/changed ${DISTANCES.map((d) => `${d} m ${fmt(row[d].object)}`).join(', ')}; with the 32 cm above: ${DISTANCES.map((d) => `${d} m ${fmt(row[d].withAbove)}`).join(', ')}`);
  return row;
};

try {
  sh('npx', ['--no-install', 'iwsdk', 'dev', 'up', '--ai-mode', 'agent', '--allow-browser-automation', '--screenshot-width', String(W), '--screenshot-height', String(H)], { stdio: ['ignore', 'pipe', 'pipe'] });
  for (let i = 0; i < 10; i++) if (JSON.stringify(cli('runtime wait')).includes('"commandReady":true')) break;
  for (let i = 0; i < 20 && !cli('xr status').data?.result?.sessionActive; i++) {
    try { cli('xr enter'); } catch { /* not offered yet */ }
    await sleep(1500);
  }
  cli('xr set-device-state', { state: { fov: 90, stereoEnabled: false } });
  await sleep(1500);
  metrics.kit = existsSync(join(dir, 'src/blocks/fx/process.ts')) ? 'v96 (fx processState installed)' : 'pre-v96 (no fx processState)';
  console.log(`kit: ${metrics.kit}; mode ${MODE}, pot lid ${LID}; shots in ${shots}`);
  const cap = {};
  targets();
  resume();
  await sleep(1500); // let the boil and steam build up
  cap.start = await capture('00-start', 'pot', 'vs-pot');
  check('press the noodle bin (controller ray + trigger)', await press('vs-noodles'));
  check('press the pot: noodles go in and start cooking', await press('vs-pot'));
  cap.N = await capture('01-noodles-in-pot', 'pot', 'vs-pot');
  const atN = evaluate('globalThis.__iwsdkBlocks.vs.state');
  resume();
  await sleep(2600); // about 40 % of the 6 s cook (ECS time; paused while capturing)
  pause();
  cap.K = await capture('02-cooking-during', 'pot', 'vs-pot');
  const during = evaluate('globalThis.__iwsdkBlocks.vs.state');
  resume();
  for (let i = 0; i < 40 && !evaluate('globalThis.__iwsdkBlocks.vs.state.done'); i++) await sleep(400);
  await sleep(400);
  pause();
  cap.D = await capture('03-cooked', 'pot', 'vs-pot');
  const done = evaluate('globalThis.__iwsdkBlocks.vs.state');
  check('the noodles finished cooking', !!done.done, `cook clock ${done.cookT?.toFixed?.(2)} s at done, ${during.cookT?.toFixed?.(2)} s during, ${atN.cookT?.toFixed?.(2)} s after the press`);
  cap.B0 = await capture('04-bowl-empty', 'bowl', 'vs-bowl');
  check('press the bowl: cooked noodles go in', await press('vs-bowl'));
  cap.B1 = await capture('05-bowl-noodles', 'bowl', 'vs-bowl');
  check('press the broth bin', await press('vs-broth'));
  cap.B2 = await capture('06-bowl-broth', 'bowl', 'vs-bowl');
  check('press the egg bin', await press('vs-egg'));
  cap.B3 = await capture('07-bowl-egg', 'bowl', 'vs-bowl');
  check('press the nori bin', await press('vs-nori'));
  cap.B4 = await capture('08-bowl-nori', 'bowl', 'vs-bowl');
  resume();
  const fin = evaluate('globalThis.__iwsdkBlocks.vs.state');
  metrics.presses = fin.presses;
  metrics.state = { atN, during, done, final: fin };

  console.log('visual change per step (mean colour difference 0-255 / share and number of pixels changed by more than 40):');
  const rows = {
    N: compareStep('N', cap.start, cap.N),
    K1: compareStep('K1', cap.N, cap.K),
    K2: compareStep('K2', cap.K, cap.D),
    N2: compareStep('N2', cap.B0, cap.B1),
    B: compareStep('B', cap.B1, cap.B2),
    T1: compareStep('T1', cap.B2, cap.B3),
    T2: compareStep('T2', cap.B3, cap.B4),
  };
  for (const [name, c] of [['egg', cap.B4], ['nori', cap.B4]]) {
    const r = c[1.2].parts?.[name];
    metrics.toppings[name] = r ? { w: +(r.x1 - r.x0).toFixed(1), h: +(r.y1 - r.y0).toFixed(1) } : null;
  }
  console.log(`  topping size at 1.2 m (screen box, px of ${W}): egg ${JSON.stringify(metrics.toppings.egg)}, nori ${JSON.stringify(metrics.toppings.nori)}`);
  const logs = JSON.stringify(cli('browser logs', { count: 200 }));
  metrics.logs = {
    uncaught: (logs.match(/Uncaught|pageerror/g) ?? []).length,
    sizeWarnings: (logs.match(/reads [0-9.]+ cm across/g) ?? []).length,
    hiddenWarnings: (logs.match(/hidden from the player's eyes/g) ?? []).length,
  };
  check('no uncaught errors in the page', metrics.logs.uncaught === 0, `${metrics.logs.uncaught}`);
  if (processMode) {
    const p = (during.process ?? [])[0] ?? {};
    check('during cooking the pot shows the ring part-filled, a boil and the noodles', p.ring && p.progress > 0.15 && p.progress < 0.95 && p.bubbles > 0 && p.contents === 'noodles', JSON.stringify(p));
    const q = (done.process ?? [])[0] ?? {};
    check('when done the ring says done (stage done, progress 1)', q.stage === 'done' && q.progress === 1, JSON.stringify(q));
    // A step reads when hundreds of pixels of the object (and the ring above it) visibly change: the v95 pot under its
    // closed lid changed 0 pixels at every distance.
    for (const id of ['N', 'K1', 'K2']) {
      const r = rows[id];
      check(`${id}: the pot step reads at 0.8, 1.2 and 1.5 m (>= 400 px changed with the ring area)`, DISTANCES.every((d) => r[d].withAbove.changedPx >= 400), DISTANCES.map((d) => `${r[d].withAbove.changedPx} px`).join(' / '));
    }
    for (const id of ['N2', 'B', 'T1', 'T2']) {
      const r = rows[id];
      check(`${id}: the bowl step reads at 0.8 and 1.2 m (>= 300 px of the bowl changed)`, r[0.8].object.changedPx >= 300 && r[1.2].object.changedPx >= 300, `${r[0.8].object.changedPx} px / ${r[1.2].object.changedPx} px`);
    }
    check('no size warnings for the station objects', metrics.logs.sizeWarnings === 0);
    check('no "hidden from the player\'s eyes" warning: the pot is in clear view', metrics.logs.hiddenWarnings === 0, `${metrics.logs.hiddenWarnings}`);
  }
} catch (err) {
  check('test ran to the end', false, String(err.message ?? err).slice(0, 400));
} finally {
  writeFileSync(join(shots, 'metrics.json'), JSON.stringify(metrics, null, 1));
  try {
    cli('dev down');
  } catch {
    /* already down */
  }
  rmSync(dir, { recursive: true, force: true });
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed; frames, side-by-sides and metrics.json in ${shots}`);
process.exit(failed.length ? 1 : 0);

/** Combine a baseline run and a v96 run: a table and one image per step (baseline before|after over v96 before|after). */
function compare(aDir, bDir, outDir) {
  mkdirSync(outDir, { recursive: true });
  const A = JSON.parse(readFileSync(join(aDir, 'metrics.json'), 'utf8'));
  const B = JSON.parse(readFileSync(join(bDir, 'metrics.json'), 'utf8'));
  const lines = [
    'Mean colour difference (0-255) / pixels changed by more than 40 levels, before vs after, in the object\'s screen region (pot steps: the pot plus the 32 cm above it, where the ring is). 1200 x 1200 px, 90 degree FOV.',
    '',
    `| step | ${DISTANCES.map((d) => `${A.mode} ${d} m`).join(' | ')} | ${DISTANCES.map((d) => `${B.mode} ${d} m`).join(' | ')} |`,
    `|${'---|'.repeat(1 + DISTANCES.length * 2)}`,
  ];
  for (const s of STEPS) {
    const ra = A.steps[s.id];
    const rb = B.steps[s.id];
    if (!ra || !rb) continue;
    const pick = (r) => (s.target === 'pot' ? r.withAbove : r.object);
    const cell = (r) => `${pick(r).mean.toFixed(1)} / ${Math.round(pick(r).changed * pick(r).pixels)} px`;
    lines.push(`| ${s.id} ${s.name} | ${DISTANCES.map((d) => cell(ra[d])).join(' | ')} | ${DISTANCES.map((d) => cell(rb[d])).join(' | ')} |`);
    const ia = join(aDir, `sbs-${s.id}-1.2m.png`);
    const ib = join(bDir, `sbs-${s.id}-1.2m.png`);
    if (existsSync(ia) && existsSync(ib)) {
      const pa = readPng(ia);
      const pb = readPng(ib);
      const w = Math.max(pa.width, pb.width);
      const stack = { width: w, height: pa.height + pb.height + 8, data: new Uint8Array(w * (pa.height + pb.height + 8) * 4).fill(24) };
      for (let y = 0; y < pa.height; y++) stack.data.set(pa.data.subarray(y * pa.width * 4, (y + 1) * pa.width * 4), y * w * 4);
      for (let y = 0; y < pb.height; y++) stack.data.set(pb.data.subarray(y * pb.width * 4, (y + 1) * pb.width * 4), (y + pa.height + 8) * w * 4);
      writePng(join(outDir, `compare-${s.id}-1.2m.png`), stack);
    }
  }
  lines.push('', `toppings at 1.2 m (px): ${A.mode} egg ${JSON.stringify(A.toppings.egg)} nori ${JSON.stringify(A.toppings.nori)}; ${B.mode} egg ${JSON.stringify(B.toppings.egg)} nori ${JSON.stringify(B.toppings.nori)}`);
  writeFileSync(join(outDir, 'compare.md'), lines.join('\n') + '\n');
  console.log(lines.join('\n'));
}
