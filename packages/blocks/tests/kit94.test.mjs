/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Fixes from the Muse 3-way benchmark (templates kit v94):
//   - production builds lost the panel font (runtime UIKitML): `use` / `add panel` name it in vite.config, check guards it
//   - the hud's Start menu covered the arcade board until Start: it now sits below the play area, check warns otherwise
//   - an unconfigured hud floated SCORE/TIME/COMBO/BEST over a mini golf hole: hud is opt-in, check fails, remove is clean
//   - the miniGolfHole kit leaked a sunny carnival into "a Japanese garden at dusk": carnival dressing is opt-in and
//     plan / dressSet / theme carry the time of day
//   - the windmill sails had no colliders: they sweep the tunnel mouth and carry kinematic collision boxes

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadBlocks, loadEsbuild } from './helpers/blocks-runtime.mjs';

const CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../bin/iwsdk-blocks.mjs');
const SCAFFOLD_VITE = `import { iwsdkDev } from '@iwsdk/vite-plugin-dev';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [iwsdkDev()],
  server: { host: '0.0.0.0', port: 8081, open: false },
});
`;

/** A minimal fresh `npm create @iwsdk` scaffold (no node_modules), with a vite.config.ts. */
function scaffold({ mode = 'vr', vite = SCAFFOLD_VITE } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iwsdk-blocks-v94-'));
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  };
  write('package.json', JSON.stringify({ name: 'app', type: 'module' }));
  write(
    'iwsdk.config.json',
    JSON.stringify({
      version: 'iwsdk.project.v1',
      scene: './public/scenes/main.iwsdk.scene.json',
      world: { xr: { mode, features: { handTracking: true } }, features: { grabbing: true } },
    }),
  );
  write('public/scenes/main.iwsdk.scene.json', JSON.stringify({ version: 'iwsdk.scene.v1', units: 'meters', components: {}, resources: {}, nodes: [] }));
  write('src/index.ts', "import { World } from '@iwsdk/core';\nimport { RobotSystem } from './robot.js';\n\nWorld.create(document.body, {}).then((world) => {\n  world.registerSystem(RobotSystem);\n});\n");
  write('src/components.ts', "import { defineComponents } from '@iwsdk/core';\nimport { Robot } from './robot-component.js';\n\nexport default defineComponents([Robot]);\n");
  write('src/assets.ts', "import { defineAssets } from '@iwsdk/core';\n\nexport default defineAssets({\n  robot: {},\n});\n");
  write('src/robot.ts', 'export class RobotSystem {}\n');
  write('src/robot-component.ts', 'export const Robot = {};\n');
  if (vite !== null) write('vite.config.ts', vite);
  return dir;
}

function run(dir, ...args) {
  const result = spawnSync(process.execPath, [CLI, ...args, '--dir', dir], { encoding: 'utf8' });
  return { code: result.status, out: `${result.stdout}${result.stderr}` };
}

const readJson = (dir, rel) => JSON.parse(fs.readFileSync(path.join(dir, rel), 'utf8'));
const viteOf = (dir) => fs.readFileSync(path.join(dir, 'vite.config.ts'), 'utf8');
const plan = (text) => JSON.parse(spawnSync(process.execPath, [CLI, 'plan', text, '--json', '--no-apply'], { encoding: 'utf8', cwd: os.tmpdir() }).stdout);

// ---------------------------------------------------------------- panel font

test('use sandbox names the Inter font in iwsdkDev() for runtime-built panels, idempotently', () => {
  const dir = scaffold();
  const out = run(dir, 'use', 'sandbox').out;
  assert.match(out, /vite\.config\.ts \(iwsdkDev bundle\.fonts: 'inter'/);
  assert.match(viteOf(dir), /plugins: \[iwsdkDev\(\{ bundle: \{ fonts: \['inter'\] \} \}\)\],/);
  const once = viteOf(dir);
  run(dir, 'add', 'panel');
  run(dir, 'use', 'sandbox', '--force');
  assert.equal(viteOf(dir), once);
  assert.equal(run(dir, 'check').out.includes("does not bundle the 'inter' font"), false);
});

test('add panel merges the font into existing iwsdkDev options', () => {
  const cases = [
    ['plugins: [blocksGate(), iwsdkDev()],', "plugins: [blocksGate(), iwsdkDev({ bundle: { fonts: ['inter'] } })],"],
    ["plugins: [iwsdkDev({ emulator: { device: 'metaQuest3' } })],", "plugins: [iwsdkDev({ bundle: { fonts: ['inter'] }, emulator: { device: 'metaQuest3' } })],"],
    ["plugins: [iwsdkDev({ bundle: { icons: ['Play'] } })],", "plugins: [iwsdkDev({ bundle: { fonts: ['inter'], icons: ['Play'] } })],"],
    ["plugins: [iwsdkDev({ bundle: { fonts: ['roboto'] } })],", "plugins: [iwsdkDev({ bundle: { fonts: ['inter', 'roboto'] } })],"],
    ["plugins: [iwsdkDev({ bundle: { fonts: 'all' } })],", "plugins: [iwsdkDev({ bundle: { fonts: 'all' } })],"],
    [
      "plugins: [\n    iwsdkDev({\n      verbose: true,\n    }),\n  ],",
      "plugins: [\n    iwsdkDev({\n      bundle: { fonts: ['inter'] },\n      verbose: true,\n    }),\n  ],",
    ],
    // Comments and strings that mention iwsdkDev() / bundle are not the call.
    ["// defaults: iwsdkDev()\n  plugins: [iwsdkDev({ note: 'bundle: none' })],", "// defaults: iwsdkDev()\n  plugins: [iwsdkDev({ bundle: { fonts: ['inter'] }, note: 'bundle: none' })],"],
  ];
  for (const [before, after] of cases) {
    const dir = scaffold({ vite: SCAFFOLD_VITE.replace('plugins: [iwsdkDev()],', before) });
    run(dir, 'use', 'arcade-targets');
    // arcade-targets has no runtime panels: its vite.config is left alone ...
    assert.ok(viteOf(dir).includes(before), before);
    // ... until the panel block comes in.
    run(dir, 'add', 'panel');
    assert.ok(viteOf(dir).includes(after), `${before}\n-> ${viteOf(dir)}`);
  }
});

test('options passed as a variable are left to the builder with a manual step', () => {
  const dir = scaffold({ vite: SCAFFOLD_VITE.replace('plugins: [iwsdkDev()],', 'plugins: [iwsdkDev(opts)],') });
  const out = run(dir, 'use', 'sandbox').out;
  assert.match(out, /MANUAL STEP: vite\.config\.ts: iwsdkDev\(\) takes options that are not an object literal/);
  assert.match(run(dir, 'check').out, /WARN vite\.config\.ts: iwsdkDev\(\) does not bundle the 'inter' font/);
});

test('check fails when runtime panels are installed but vite.config drops the font', () => {
  const dir = scaffold();
  run(dir, 'use', 'sandbox');
  fs.writeFileSync(path.join(dir, 'vite.config.ts'), SCAFFOLD_VITE);
  const { code, out } = run(dir, 'check');
  assert.equal(code, 1);
  assert.match(out, /FAIL vite\.config\.ts: iwsdkDev\(\) does not bundle the 'inter' font, but the panel block \(createPanel\) builds UIKitML at runtime/);
  run(dir, 'add', 'panel');
  assert.doesNotMatch(run(dir, 'check').out, /bundle the 'inter' font/);
});

test('game code that loads generated UIKitML also needs the font; literal public files do not', () => {
  const dir = scaffold();
  run(dir, 'use', 'arcade-targets');
  fs.writeFileSync(path.join(dir, 'src/menu.ts'), "import { loadUIKitMLAsset } from '@iwsdk/core';\nexport const a = () => loadUIKitMLAsset('./ui/menu.uikitml');\n");
  assert.doesNotMatch(run(dir, 'check').out, /bundle the 'inter' font/);
  fs.writeFileSync(path.join(dir, 'src/menu.ts'), "import { loadUIKitMLAsset } from '@iwsdk/core';\nexport const a = (src: string) => loadUIKitMLAsset(URL.createObjectURL(new Blob([src])));\n");
  assert.match(run(dir, 'check').out, /FAIL vite\.config\.ts: iwsdkDev\(\) does not bundle the 'inter' font, but the game code builds UIKitML at runtime/);
});

// ---------------------------------------------------------------- start menu placement

/** Angular rectangle of points seen from the eye (0, 1.6, 0) facing -Z, in degrees. */
function view(points) {
  const az = points.map(([x, , z]) => (Math.atan2(x, -z) * 180) / Math.PI);
  const el = points.map(([x, y, z]) => (Math.atan2(y - 1.6, Math.hypot(x, z)) * 180) / Math.PI);
  return { az0: Math.min(...az), az1: Math.max(...az), el0: Math.min(...el), el1: Math.max(...el) };
}

test('arcade-targets puts the Start menu below the target board, not in front of it', () => {
  const dir = scaffold();
  run(dir, 'use', 'arcade-targets');
  const nodes = readJson(dir, 'public/scenes/main.iwsdk.scene.json').nodes;
  const menu = nodes.find((n) => n.id === 'game-menu');
  const spawn = nodes.find((n) => n.id === 'spawn-area');
  const [mx, my, mz] = menu.transform.position;
  const tilt = (menu.transform.rotationDeg[0] * Math.PI) / 180;
  // 460 x 305 px panel (Enter XR hidden in XR), 1 px = 1 cm before the node scale.
  const [hw, hh] = [2.3 * menu.transform.scale, 1.525 * menu.transform.scale];
  const corners = [-1, 1].flatMap((sx) => [-1, 1].map((sy) => [mx + sx * hw, my + sy * hh * Math.cos(tilt), mz - sy * hh * Math.sin(tilt)]));
  const size = spawn.components.SpawnArea.size;
  const [ax, ay, az] = spawn.transform.position;
  const box = [-0.5, 0.5].flatMap((a) => [-0.5, 0.5].flatMap((b) => [-0.5, 0.5].map((c) => [ax + a * size[0], ay + b * size[1], az + c * size[2]])));
  const m = view(corners);
  const s = view(box);
  assert.ok(m.el1 < s.el0, `menu top ${m.el1.toFixed(1)} deg must be below the board's lowest ${s.el0.toFixed(1)} deg`);
  assert.ok(m.el0 > -45, `menu bottom ${m.el0.toFixed(1)} deg must stay in a headset's view`);
  assert.ok(menu.transform.rotationDeg[0] < -20, 'tilted back toward the eyes');
  assert.doesNotMatch(run(dir, 'check').out, /game-menu hides/);
});

test('check warns when the game menu covers the spawn area (the v93 placement)', () => {
  const dir = scaffold();
  run(dir, 'use', 'arcade-targets');
  const file = path.join(dir, 'public/scenes/main.iwsdk.scene.json');
  const scene = JSON.parse(fs.readFileSync(file, 'utf8'));
  scene.nodes.find((n) => n.id === 'game-menu').transform = { position: [0, 1.45, -1.5], rotationDeg: [-8, 0, 0], scale: 0.32 };
  fs.writeFileSync(file, JSON.stringify(scene));
  assert.match(run(dir, 'check').out, /WARN game-menu hides about \d+% of the spawn area \(spawn-area\)/);
});

// ---------------------------------------------------------------- hud is opt-in and removable

test('remove hud also removes its panels, and check passes afterwards', () => {
  const dir = scaffold();
  run(dir, 'use', 'arcade-targets');
  const out = run(dir, 'remove', 'hud').out;
  assert.match(out, /removed their scene nodes: game-hud, game-menu/);
  assert.match(out, /game\.autoStart\(\)/);
  const ids = readJson(dir, 'public/scenes/main.iwsdk.scene.json').nodes.map((n) => n.id);
  assert.ok(!ids.includes('game-hud') && !ids.includes('game-menu'));
  const { code, out: check } = run(dir, 'check');
  assert.equal(code, 0, check);
});

test('check fails on an installed hud the game never configures', () => {
  const dir = scaffold();
  fs.rmSync(path.join(dir, 'src/robot.ts'));
  fs.rmSync(path.join(dir, 'src/robot-component.ts'));
  run(dir, 'plan', 'tiny mini golf hole on my desk');
  run(dir, 'add', 'score', 'hud', '--force');
  fs.writeFileSync(path.join(dir, 'src/game.ts'), 'export function setupGame(): void {}\n');
  assert.match(run(dir, 'check').out, /FAIL the hud block is installed but the game never calls configureHud\(\)/);
  fs.writeFileSync(path.join(dir, 'src/game.ts'), "import { configureHud } from './blocks/hud/hud.js';\nexport function setupGame(): void {\n  configureHud({ title: 'Golf', cells: { time: false, combo: false } });\n}\n");
  assert.doesNotMatch(run(dir, 'check').out, /never calls configureHud/);
});

test('plan keeps the hud out of starter-less builds and tells game starters to trim its rows', () => {
  const none = plan('tiny mini golf hole on my desk: strokes counted');
  const helpers = none.steps.find((s) => s.startsWith('optional helpers'));
  assert.ok(helpers, none.steps.join('\n'));
  assert.doesNotMatch(helpers, /add [a-z -]*\bhud\b[a-z -]*--force/);
  assert.match(helpers, /configureHud/);
  const arcade = plan('balloon darts: throw darts to pop balloons on a board');
  assert.equal(arcade.starter, 'arcade-targets');
  const hud = arcade.notes.find((n) => n.startsWith('HUD rows'));
  assert.ok(hud);
  assert.match(hud, /CONFIG\.roundSeconds = 0/);
  assert.match(plan('shooting gallery with a 60 second timer').notes.find((n) => n.startsWith('HUD rows')), /Timed round/);
});

// ---------------------------------------------------------------- carnival and time of day in plan / theme

test('plan passes the time of day and keeps carnival dressing out of non-carnival requests', () => {
  const garden = plan('Make me a VR mini golf hole called Lantern Garden: a Japanese garden at dusk with a red torii gate, glowing stone lanterns, a koi pond hazard and a small arched bridge. I putt with a club in my hand.');
  assert.equal(garden.time, 'dusk');
  const kit = garden.notes.find((n) => n.startsWith('scene kit'));
  assert.match(kit, /dressSet\(world, 'miniGolfHole', \{ time: 'dusk' \}\)/);
  assert.doesNotMatch(kit, /carnival: true/);
  assert.match(kit, /leaves its carnival booth and bunting out/);
  assert.ok(garden.notes.some((n) => /set at dusk: dressSet\(world, 'miniGolfHole', \{ time: 'dusk' \}\)/.test(n)));
  const boardwalk = plan('VR mini golf at the carnival boardwalk with a windmill hole');
  assert.match(boardwalk.notes.find((n) => n.startsWith('scene kit')), /dressSet\(world, 'miniGolfHole', \{ params: \{ carnival: true \} \}\)/);
  assert.equal(plan('a night-time VR mini golf course under the stars').time, 'night');
  assert.equal(plan('DJ booth in a night club: mix two tracks').time, null);
  assert.equal(plan('movie night in my VR home theater').time, null);
  assert.equal(plan('mini golf course in a sunny park').time, null);
});

test('theme --time re-lights the scene; a theme that already is that time is left alone', () => {
  const dir = scaffold();
  run(dir, 'use', 'arcade-targets');
  run(dir, 'theme', 'meadow');
  const day = readJson(dir, 'public/scenes/main.iwsdk.scene.json');
  const out = run(dir, 'theme', 'meadow', '--time', 'night').out;
  assert.match(out, /time of day: night/);
  const night = readJson(dir, 'public/scenes/main.iwsdk.scene.json');
  const sky = (s) => s.components['com.iwsdk.components.DomeGradient'].sky;
  assert.ok(sky(night)[0] + sky(night)[1] + sky(night)[2] < sky(day)[0] + sky(day)[1] + sky(day)[2]);
  const key = (s) => s.nodes.find((n) => n.id === 'key-light').components.DirectionalLight;
  assert.ok(key(night).intensity <= 0.4 && key(night).intensity < key(day).intensity);
  assert.match(run(dir, 'theme', 'carnival', '--time', 'dusk').out, /theme carnival applied/);
  assert.doesNotMatch(run(dir, 'theme', 'carnival', '--time', 'dusk').out, /time of day/);
  assert.equal(run(dir, 'theme', 'meadow', '--time', 'noon').code, 1);
});

test('a scene kit grounds the player: check accepts dressSet in place of a floor node', () => {
  const dir = scaffold();
  run(dir, 'use', 'sandbox');
  run(dir, 'add', 'assets');
  const file = path.join(dir, 'public/scenes/main.iwsdk.scene.json');
  const scene = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const node of scene.nodes) {
    for (const key of Object.keys(node.components ?? {})) if (key.endsWith('LocomotionEnvironment')) delete node.components[key];
  }
  fs.writeFileSync(file, JSON.stringify(scene));
  fs.writeFileSync(path.join(dir, 'src/game.ts'), "import type { World } from '@iwsdk/core';\nexport async function setupGame(world: World): Promise<void> {}\n");
  assert.match(run(dir, 'check').out, /enables world\.features\.locomotion but no scene node has LocomotionEnvironment/);
  fs.writeFileSync(path.join(dir, 'src/game.ts'), "import type { World } from '@iwsdk/core';\nimport { dressSet } from './blocks/assets/index.js';\nexport async function setupGame(world: World): Promise<void> {\n  dressSet(world, 'miniGolfHole', { time: 'dusk' });\n}\n");
  assert.doesNotMatch(run(dir, 'check').out, /no scene node has LocomotionEnvironment/);
});

// ---------------------------------------------------------------- kit runtime (bundled block sources)

const skip = loadEsbuild() ? false : 'esbuild/three not installed: run `npm install` in packages/blocks';
const quiet = (fn) => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    return fn();
  } finally {
    console.warn = warn;
  }
};
const findAll = (root, pred) => {
  const out = [];
  root.traverse((o) => pred(o) && out.push(o));
  return out;
};

test('miniGolfHole: carnival dressing only with params.carnival; dusk and night change sky, sun and fill', { skip }, async () => {
  const { assets } = await loadBlocks();
  const build = (opts) => quiet(() => assets.buildKitScene('miniGolfHole', opts));
  const count = (ks, id) => findAll(ks.root, (o) => o.userData?.asset === id).length;
  const day = build({});
  assert.equal(count(day, 'carnivalBooth'), 0);
  assert.equal(count(day, 'bunting'), 0);
  const fair = build({ params: { carnival: true } });
  assert.equal(count(fair, 'carnivalBooth'), 1);
  assert.equal(count(fair, 'bunting'), 2);
  const sky = (ks) => findAll(ks.root, (o) => o.userData?.asset === 'skyDome').map((o) => o.userData.variant);
  const sun = (ks) => ks.lights.find((l) => l.isDirectionalLight);
  const hemi = (ks) => ks.lights.find((l) => l.isHemisphereLight);
  assert.deepEqual(sky(day), ['day']);
  for (const [time, dome] of [['dusk', 'sunset'], ['night', 'night']]) {
    const ks = build({ time });
    assert.deepEqual(sky(ks), [dome], time);
    assert.ok(sun(ks).intensity < sun(day).intensity * 0.6, `${time} sun`);
    assert.ok(hemi(ks).intensity < hemi(day).intensity, `${time} fill`);
    assert.ok(ks.env.ibl < day.env.ibl, `${time} image light`);
    assert.notEqual(ks.env.sky, day.env.sky);
  }
  // Dusk is a low sun; indoor kits keep their own lighting.
  const duskSun = sun(build({ time: 'dusk' }));
  assert.ok(duskSun.position.clone().sub(duskSun.target.position).normalize().y < 0.45);
  const indoor = quiet(() => assets.buildKitScene('dentalSurgery', { time: 'night' }));
  const indoorDay = quiet(() => assets.buildKitScene('dentalSurgery', {}));
  assert.deepEqual(indoor.env, indoorDay.env);
});

test('the windmill sails sweep the tunnel mouth and carry collision boxes that turn with them', { skip }, async () => {
  const { assets } = await loadBlocks();
  const { Matrix4, Vector3 } = await import('three');
  const ks = quiet(() => assets.buildKitScene('miniGolfHole', {}));
  const mill = findAll(ks.root, (o) => o.userData?.asset === 'miniGolfWindmill')[0];
  const blades = mill.getObjectByName('blades');
  const boxes = findAll(blades, (o) => Array.isArray(o.userData?.collider));
  assert.equal(boxes.length, 8, 'a stock and a lattice box per sail');
  // The base walls and lintel around the tunnel are solid too.
  assert.ok(ks.solids.length >= 3);
  const FELT = 0.07;
  const R = 0.0214; // golf ball
  ks.root.updateMatrixWorld(true);
  const plane = new Vector3().setFromMatrixPosition(blades.matrixWorld).z + 0.03;
  const mouth = new Vector3().setFromMatrixPosition(mill.matrixWorld);
  let lowest = Infinity;
  let touching = 0;
  const steps = 72;
  for (let i = 0; i < steps; i++) {
    blades.rotation.z = (i / steps) * Math.PI * 2;
    ks.root.updateMatrixWorld(true);
    let touch = false;
    for (const b of boxes) {
      const [sx, sy, sz] = b.userData.collider;
      for (const cx of [-0.5, 0.5]) for (const cy of [-0.5, 0.5]) for (const cz of [-0.5, 0.5]) lowest = Math.min(lowest, new Vector3(cx * sx, cy * sy, cz * sz).applyMatrix4(b.matrixWorld).y);
      const inv = new Matrix4().copy(b.matrixWorld).invert();
      for (const dx of [-0.18, -0.09, 0, 0.09, 0.18]) {
        const c = new Vector3(mouth.x + dx, FELT + R, plane).applyMatrix4(inv);
        const q = new Vector3(Math.max(-sx / 2, Math.min(sx / 2, c.x)), Math.max(-sy / 2, Math.min(sy / 2, c.y)), Math.max(-sz / 2, Math.min(sz / 2, c.z)));
        if (q.distanceTo(c) <= R) touch = true;
      }
    }
    if (touch) touching++;
  }
  assert.ok(lowest > FELT, `sails clear the felt (lowest ${lowest.toFixed(3)} m)`);
  assert.ok(lowest < FELT + 2 * R, `sails reach a rolling ball (lowest ${lowest.toFixed(3)} m)`);
  assert.ok(touching / steps > 0.2 && touching / steps < 0.8, `a ball at the tunnel mouth is blocked ${((touching / steps) * 100).toFixed(0)}% of a turn`);
  // The tabletop obstacle's sails too.
  const obstacle = quiet(() => assets.makeAsset('miniGolfObstacle', { variant: 'windmill' }));
  assert.equal(findAll(obstacle.getObjectByName('blades'), (o) => Array.isArray(o.userData?.collider)).length, 8);
});

test('dressSet turns the sail boxes into kinematic bodies that follow the turning sails', { skip }, async () => {
  const { assets } = await loadBlocks();
  const { Group, Vector3 } = await import('three');
  const entities = [];
  const systems = new Map();
  const level = {
    comps: new Map(),
    hasComponent: (c) => level.comps.has(c),
    addComponent: (c, v) => level.comps.set(c, { ...v }),
    getVectorView: (c, k) => level.comps.get(c)[k],
    setValue: (c, k, v) => (level.comps.get(c)[k] = v),
  };
  const scene = new Group();
  const world = {
    scene,
    activeLevel: { value: level },
    player: new Group(),
    createTransformEntity(object, opts) {
      const e = {
        object3D: object,
        active: true,
        components: new Map(),
        addComponent(c, v) {
          this.components.set(c.name ?? String(c), v);
          return this;
        },
        dispose() {
          this.active = false;
          object.removeFromParent();
        },
      };
      (opts?.parent?.object3D ?? scene).add(object);
      entities.push(e);
      return e;
    },
    getSystem: (S) => systems.get(S),
    registerSystem(S) {
      const s = new S();
      s.world = world;
      systems.set(S, s);
      return world;
    },
  };
  const set = quiet(() => assets.dressSet(world, 'miniGolfHole', { clearScaffold: false }));
  const kinematic = entities.filter((e) => e.components.get('PhysicsBody')?.state === 'KINEMATIC');
  assert.equal(kinematic.length, 8);
  for (const e of kinematic) assert.equal(e.components.get('PhysicsShape').shape, 'Box');
  const system = systems.get(assets.KinematicColliderSystem);
  assert.ok(system, 'the follow system is registered once');
  const before = kinematic.map((e) => e.object3D.position.clone());
  set.update(1.7); // the kit's own animation turns the sails
  system.update();
  const moved = kinematic.filter((e, i) => e.object3D.position.distanceTo(before[i]) > 0.05).length;
  assert.ok(moved >= 6, `${moved} of 8 sail bodies followed the sails`);
  // Bodies sit exactly on their sail boxes.
  const markers = [];
  set.root.traverse((o) => Array.isArray(o.userData?.collider) && markers.push(o));
  const p = new Vector3();
  for (const m of markers) {
    m.getWorldPosition(p);
    assert.ok(kinematic.some((e) => e.object3D.position.distanceTo(p) < 1e-6));
  }
  set.dispose();
  assert.ok(kinematic.every((e) => !e.active));
});
