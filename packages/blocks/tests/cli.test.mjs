/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../bin/iwsdk-blocks.mjs');

/** A minimal fresh `npm create @iwsdk` scaffold (no node_modules). */
function scaffold(mode = 'vr') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iwsdk-blocks-'));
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
  write(
    'public/scenes/main.iwsdk.scene.json',
    JSON.stringify({ version: 'iwsdk.scene.v1', units: 'meters', components: {}, resources: {}, nodes: [] }),
  );
  write(
    'src/index.ts',
    "import { World } from '@iwsdk/core';\nimport { RobotSystem } from './robot.js';\n\nWorld.create(document.body, {}).then((world) => {\n  world.registerSystem(RobotSystem);\n});\n",
  );
  write('src/components.ts', "import { defineComponents } from '@iwsdk/core';\nimport { Robot } from './robot-component.js';\n\nexport default defineComponents([Robot]);\n");
  write('src/assets.ts', "import { defineAssets } from '@iwsdk/core';\n\nexport default defineAssets({\n  robot: {},\n});\n");
  write('src/robot.ts', 'export class RobotSystem {}\n');
  write('src/robot-component.ts', 'export const Robot = {};\n');
  return dir;
}

function run(dir, ...args) {
  const result = spawnSync(process.execPath, [CLI, ...args, '--dir', dir], { encoding: 'utf8' });
  return { code: result.status, out: `${result.stdout}${result.stderr}` };
}

const readJson = (dir, rel) => JSON.parse(fs.readFileSync(path.join(dir, rel), 'utf8'));
const sceneIds = (dir) => readJson(dir, 'public/scenes/main.iwsdk.scene.json').nodes.map((n) => n.id);

test('list exposes every starter, block and theme', () => {
  const dir = scaffold();
  const data = JSON.parse(run(dir, 'list', '--json').out);
  // Every starter directory with a starter.json is listed (new example starters keep landing).
  const onDisk = fs
    .readdirSync(path.join(path.dirname(CLI), '../registry/starters'))
    .filter((id) => fs.existsSync(path.join(path.dirname(CLI), '../registry/starters', id, 'starter.json')))
    .sort();
  assert.deepEqual(data.starters.map((s) => s.id).sort(), onDisk);
  for (const id of ['ar-placement', 'arcade-targets', 'ball-toss', 'mr-room-game', 'physics-toybox']) {
    assert.ok(onDisk.includes(id), id);
  }
  assert.ok(data.blocks.some((b) => b.id === 'spawner'));
  assert.ok(run(dir, 'list').out.includes('night-fog'));
  assert.ok(run(dir, 'list').out.includes('starship'));
});

test('plan routes requests by core loop', () => {
  const dir = scaffold();
  const cases = [
    ['Make a VR shooting gallery with a 60 second timer', 'arcade-targets'],
    ['I want a VR basketball game: shoot hoops', 'ball-toss'],
    ['Little aliens pop out of my real walls in mixed reality', 'mr-room-game'],
    ['Place a sofa in my living room in AR and change its color', 'ar-placement'],
    ['A physics sandbox where I stack blocks and knock them over', 'physics-toybox'],
    ['A VR rhythm game like Beat Saber', 'sandbox'],
  ];
  for (const [request, starter] of cases) {
    const result = JSON.parse(run(dir, 'plan', request, '--json').out);
    assert.equal(result.starter, starter, request);
    assert.ok(result.steps.at(-1).includes('verify'), 'plans end with verify');
  }
  const zombies = JSON.parse(run(dir, 'plan', 'Zombies walk toward me in the fog; 3 lives', '--json').out);
  assert.equal(zombies.theme, 'night-fog');
  assert.ok(zombies.notes.some((n) => n.includes('Approach')));
});

test('use turns a fresh scaffold into a wired starter', () => {
  const dir = scaffold();
  const { code } = run(dir, 'use', 'arcade-targets');
  assert.equal(code, 0);
  assert.ok(!fs.existsSync(path.join(dir, 'src/robot.ts')), 'demo removed');
  assert.ok(fs.existsSync(path.join(dir, 'src/game.ts')));
  assert.equal(readJson(dir, 'iwsdk.blocks.json').starter.id, 'arcade-targets');
  const index = fs.readFileSync(path.join(dir, 'src/blocks/index.ts'), 'utf8');
  assert.match(index, /registerSystem\(SpawnerSystem\)/);
  assert.ok(sceneIds(dir).includes('game-menu'));
  assert.equal(run(dir, 'check').code, 0);
});

test('add refuses to layer gameplay onto the scaffold demo unless forced', () => {
  const dir = scaffold();
  const refused = run(dir, 'add', 'targets');
  assert.notEqual(refused.code, 0);
  assert.match(refused.out, /iwsdk-blocks plan/);
  assert.equal(run(dir, 'add', 'targets', '--force').code, 0);
  assert.equal(run(dir, 'add', 'targets', '--force').code, 0);
  const index = fs.readFileSync(path.join(dir, 'src/index.ts'), 'utf8');
  assert.equal(index.match(/registerBlocks\(world\)/g).length, 1, 'wiring is idempotent');
});

test('check reports bad physics enums, missing tags and missing required nodes', () => {
  const dir = scaffold();
  run(dir, 'use', 'ball-toss');
  const scenePath = path.join(dir, 'public/scenes/main.iwsdk.scene.json');
  const scene = JSON.parse(fs.readFileSync(scenePath, 'utf8'));
  scene.nodes = scene.nodes.filter((n) => n.id !== 'goal' && n.id !== 'game-hud');
  scene.nodes.push({ id: 'bad', components: { PhysicsBody: { state: 'Static' } } });
  fs.writeFileSync(scenePath, JSON.stringify(scene));
  const { code, out } = run(dir, 'check');
  assert.notEqual(code, 0);
  assert.match(out, /PhysicsBody\.state is "Static"/);
  assert.match(out, /goal_zone/);
  assert.match(out, /scene node "game-hud"/);
});

test('use restores required nodes even when blocks were installed before', () => {
  const dir = scaffold();
  run(dir, 'add', 'hud');
  run(dir, 'use', 'arcade-targets');
  assert.ok(sceneIds(dir).includes('game-hud'));
  assert.equal(run(dir, 'check').code, 0);
});

test('theme applies a preset and replaces the previous one', () => {
  const dir = scaffold();
  run(dir, 'use', 'arcade-targets');
  assert.equal(run(dir, 'theme', 'carnival').code, 0);
  const first = sceneIds(dir).filter((id) => id.startsWith('theme-carnival'));
  assert.ok(first.length > 3);
  run(dir, 'theme', 'space');
  const ids = sceneIds(dir);
  assert.ok(!ids.some((id) => id.startsWith('theme-carnival')), 'old props removed');
  assert.ok(ids.some((id) => id.startsWith('theme-space')));
  const assets = fs.readFileSync(path.join(dir, 'src/blocks/assets.ts'), 'utf8');
  assert.match(assets, /'theme-planet': createPlanet\(\)/);
  assert.equal(run(dir, 'check').code, 0);
});

test('theme refuses passthrough projects', () => {
  const dir = scaffold();
  run(dir, 'use', 'ar-placement');
  const result = run(dir, 'theme', 'neon');
  assert.notEqual(result.code, 0);
  assert.match(result.out, /passthrough/);
});

test('add thrower provides a default ball rack only when the level has none', () => {
  const dir = scaffold();
  run(dir, 'use', 'arcade-targets');
  const { code, out } = run(dir, 'add', 'thrower');
  assert.equal(code, 0);
  assert.match(out, /ok {2}scene tag ball_rack/);
  assert.ok(sceneIds(dir).includes('thrower-ball-rack'));
  assert.match(fs.readFileSync(path.join(dir, 'src/blocks/assets.ts'), 'utf8'), /'thrower-rack-stand': createRackStand\(\)/);
  assert.equal(run(dir, 'check').code, 0);

  const toss = scaffold();
  run(toss, 'use', 'ball-toss');
  assert.ok(!sceneIds(toss).includes('thrower-ball-rack'), 'the starter rack is kept');
});

test('theme fog is applied and cleared when switching themes', () => {
  const dir = scaffold();
  run(dir, 'use', 'arcade-targets');
  run(dir, 'theme', 'night-fog');
  assert.equal(readJson(dir, 'public/scenes/main.iwsdk.scene.json').environment.fog.type, 'exponential');
  assert.equal(run(dir, 'check').code, 0);
  run(dir, 'theme', 'space');
  assert.equal(readJson(dir, 'public/scenes/main.iwsdk.scene.json').environment?.fog, undefined);
});

test('check parses UIKitML panels when the parser is installed', () => {
  const dir = scaffold();
  run(dir, 'use', 'arcade-targets');
  // Without node_modules the check is skipped; the starter panels are valid either way.
  assert.equal(run(dir, 'check').code, 0);
});

test('plan keeps game starters away from apps and strategy games', () => {
  const dir = scaffold();
  const plan = (request) => JSON.parse(run(dir, 'plan', request, '--json').out);
  assert.equal(plan('A tabletop VR tower defense: I place towers that shoot the enemies').starter, 'sandbox');
  const notes = plan('A mixed reality app where I can stick colored notes on my real walls');
  assert.equal(notes.starter, 'ar-placement');
  assert.ok(notes.notes.some((n) => n.includes("CONFIG.surface = 'wall'")));
  assert.equal(plan('A VR trivia game show with four answer buttons and 10 questions').starter, 'sandbox');
  assert.equal(plan('Make a mixed reality game where aliens pop out of my walls and I zap them').starter, 'mr-room-game');
  // Starter-only recipes are not offered when no starter fits.
  assert.ok(!plan('A VR virtual pet I can throw a ball for').notes.some((n) => n.includes('add thrower')));
});

test('remove unregisters a block and check stops requiring its nodes', () => {
  const dir = scaffold();
  assert.equal(run(dir, 'use', 'arcade-targets').code, 0);
  const scenePath = path.join(dir, 'public/scenes/main.iwsdk.scene.json');
  const scene = readJson(dir, 'public/scenes/main.iwsdk.scene.json');
  scene.nodes = scene.nodes.filter((n) => n.id !== 'game-menu' && n.id !== 'game-hud');
  fs.writeFileSync(scenePath, JSON.stringify(scene));
  assert.match(run(dir, 'check').out, /iwsdk-blocks remove hud/);
  assert.notEqual(run(dir, 'remove', 'round-timer').code, 0, 'hud still depends on round-timer');
  assert.equal(run(dir, 'remove', 'hud').code, 0);
  assert.ok(!readJson(dir, 'iwsdk.blocks.json').blocks.includes('hud'));
  assert.ok(!fs.readFileSync(path.join(dir, 'src/blocks/index.ts'), 'utf8').includes('HudSystem'));
  assert.doesNotMatch(run(dir, 'check').out, /game-menu/);
});

test('a starter spawn area is only a warning once the game stops using the spawner', () => {
  const dir = scaffold();
  assert.equal(run(dir, 'use', 'arcade-targets').code, 0);
  const scenePath = path.join(dir, 'public/scenes/main.iwsdk.scene.json');
  const scene = readJson(dir, 'public/scenes/main.iwsdk.scene.json');
  const strip = (nodes) =>
    nodes
      .filter((n) => !String(n.components?.SceneTag?.tags ?? '').includes('spawn_area'))
      .map((n) => ({ ...n, children: n.children ? strip(n.children) : undefined }));
  scene.nodes = strip(scene.nodes);
  fs.writeFileSync(scenePath, JSON.stringify(scene));
  assert.match(run(dir, 'check').out, /FAIL scene tag "spawn_area"/);
  const game = path.join(dir, 'src/game.ts');
  fs.writeFileSync(game, fs.readFileSync(game, 'utf8').replace(/registerPrefab|configureWaves/g, 'unusedSpawnerApi'));
  const out = run(dir, 'check').out;
  assert.doesNotMatch(out, /FAIL scene tag "spawn_area"/);
  assert.match(out, /WARN scene tag "spawn_area"/);
});

test('remove strips the removed blocks\' components from scene nodes', () => {
  const dir = scaffold();
  assert.equal(run(dir, 'use', 'arcade-targets').code, 0);
  const has = () => JSON.stringify(readJson(dir, 'public/scenes/main.iwsdk.scene.json')).includes('SpawnArea');
  assert.ok(has(), 'starter scene authors a SpawnArea');
  assert.equal(run(dir, 'remove', 'spawner', 'targets', 'blaster').code, 0);
  assert.ok(!has());
});

test('starter-less plans point at the helpers that save the most time', () => {
  const dir = scaffold();
  const plan = (request) => JSON.parse(run(dir, 'plan', request, '--json').out);
  const bowling = plan('A VR bowling lane: I pick up a ball and roll it at ten pins');
  assert.equal(bowling.starter, 'sandbox');
  assert.ok(bowling.notes.some((n) => n.includes('HeldPhysicsSystem')));
  assert.ok(plan('A small VR art gallery I can move around').notes.some((n) => n.includes('LocomotionEnvironment')));
  assert.ok(plan('A mini golf hole: I swing a putter at a ball').notes.some((n) => n.includes('SweptPoint')));
});

test('check fails on playtest blockers: falling player and unstable held physics', () => {
  const dir = scaffold('ar');
  const config = readJson(dir, 'iwsdk.config.json');
  config.world.features.locomotion = { useWorker: true };
  fs.writeFileSync(path.join(dir, 'iwsdk.config.json'), JSON.stringify(config));
  const scenePath = path.join(dir, 'public/scenes/main.iwsdk.scene.json');
  const scene = readJson(dir, 'public/scenes/main.iwsdk.scene.json');
  scene.nodes.push({ id: 'ball', components: { OneHandGrabbable: {}, PhysicsBody: { state: 'DYNAMIC' } } });
  fs.writeFileSync(scenePath, JSON.stringify(scene));
  let out = run(dir, 'check').out;
  assert.match(out, /FAIL .*no scene node has LocomotionEnvironment.*"locomotion": false/);
  assert.match(out, /FAIL grabbable dynamic physics bodies \(ball\)/);
  scene.nodes.push({ id: 'floor', components: { LocomotionEnvironment: {} } });
  fs.writeFileSync(scenePath, JSON.stringify(scene));
  assert.equal(run(dir, 'add', 'kit').code, 0);
  out = run(dir, 'check').out;
  assert.doesNotMatch(out, /LocomotionEnvironment|grabbable dynamic/);
});

test('check fails on the template welcome panel and warns about glyphs the UIKit font lacks', () => {
  const dir = scaffold();
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  };
  write('public/ui/welcome.uikitml', '<div class="heading">Hello, Immersive Web!</div>\n');
  write('public/ui/card.uikitml', '<!-- notes — ignored -->\n<div id="a">○ Tomato</div>\n<div>Größe 20°</div>\n');
  write('src/card.ts', "panel.setProperties({ text: '✓ done' });\n// a comment with ✓ is fine\n");
  const scenePath = path.join(dir, 'public/scenes/main.iwsdk.scene.json');
  const scene = readJson(dir, 'public/scenes/main.iwsdk.scene.json');
  scene.nodes.push({ id: 'welcome-panel', content: { type: 'asset', asset: 'welcome-panel' } });
  fs.writeFileSync(scenePath, JSON.stringify(scene));
  const out = run(dir, 'check').out;
  // The leftover welcome panel is a FAIL (its button exits XR); missing glyphs stay warnings.
  assert.match(out, /^FAIL the template welcome panel/m);
  const warns = out.split('\n').filter((l) => l.startsWith('WARN'));
  assert.equal(warns.length, 2, warns.join('\n'));
  assert.match(warns.join('\n'), /card\.uikitml:2: "○"/);
  assert.match(warns.join('\n'), /src\/card\.ts:1: "✓"/);
});

test('check fails on scaffold demo props left next to starter-less content, not in starter scenes', () => {
  const dir = scaffold();
  const scenePath = path.join(dir, 'public/scenes/main.iwsdk.scene.json');
  const scene = readJson(dir, 'public/scenes/main.iwsdk.scene.json');
  scene.nodes.push({ id: 'gallery-set', children: [{ id: 'vase' }] }, { id: 'studio-floor' });
  fs.writeFileSync(scenePath, JSON.stringify(scene));
  assert.doesNotMatch(run(dir, 'check').out, /scaffold demo props/, 'a fresh scaffold is not flagged');
  scene.nodes.push({ id: 'drum-kit' });
  fs.writeFileSync(scenePath, JSON.stringify(scene));
  assert.match(run(dir, 'check').out, /FAIL scaffold demo props .*\(gallery-set\)/);
  assert.equal(run(dir, 'use', 'physics-toybox', '--force').code, 0);
  assert.doesNotMatch(run(dir, 'check').out, /scaffold demo props/);
});

test('check fails on qualify subscriptions that miss scene-authored entities', () => {
  const dir = scaffold();
  const scenePath = path.join(dir, 'public/scenes/main.iwsdk.scene.json');
  const scene = readJson(dir, 'public/scenes/main.iwsdk.scene.json');
  scene.nodes.push({ id: 'pet', components: { Pet: {} } });
  fs.writeFileSync(scenePath, JSON.stringify(scene));
  const write = (text) => fs.writeFileSync(path.join(dir, 'src/pet.ts'), text);
  const system = (body) =>
    `export class PetSystem extends createSystem({\n  pets: { required: [Pet] },\n  pressed: { required: [Pet, Pressed] },\n}) {\n  init() {\n${body}\n  }\n}\n`;
  write(system("    this.queries.pets.subscribe('qualify', (e) => {\n      this.pet = e;\n    });\n    this.queries.pressed.subscribe('qualify', () => {});"));
  let out = run(dir, 'check').out;
  assert.match(out, /FAIL src\/pet\.ts:6: queries\.pets \(Pet\)/);
  assert.doesNotMatch(out, /queries\.pressed/);
  write(system("    this.queries.pets.subscribe('qualify', (e) => {\n      this.pet = e;\n    }, true);"));
  assert.doesNotMatch(run(dir, 'check').out, /never fires/);
  write(system("    for (const e of this.queries.pets.entities) this.pet = e;\n    this.queries.pets.subscribe('qualify', (e) => (this.pet = e));"));
  assert.doesNotMatch(run(dir, 'check').out, /never fires/);
});

test('unmatched VR requests get the sandbox with a room style and block hints', () => {
  const dir = scaffold();
  const plan = (request) => JSON.parse(run(dir, 'plan', request, '--json').out);
  const wash = plan('A car wash simulator: I scrub dirty spots off a car with a sponge and rinse it with a hose before the timer runs out.');
  assert.equal(wash.starter, 'sandbox');
  assert.equal(wash.room, 'garage');
  assert.ok(['held', 'fx', 'props'].every((b) => wash.hints.some((h) => h.block === b)));
  const music = plan('A music visualizer room: I pick a track from a list, and lights and shapes around me pulse to the beat');
  assert.equal(music.room, 'club');
  assert.ok(music.hints.some((h) => h.hint.includes('createMusic')));
  // Real-space and browser-only requests keep `none`.
  assert.equal(plan('An AR plant on my table: place a potted plant and water it with a can I tilt').starter, null);
  // A walkable VR store that only matched "store" is the showroom; "target" alone is not a shooting game (v24).
  assert.equal(plan('A VR toy store: I walk the aisles, pick up toys and put them in a cart that shows the total').starter, 'showroom');
  // "web" with only product words is the browser configurator, not a VR store (v26 lamp).
  assert.equal(plan('A web lamp configurator: I choose a base and shade colour, see the price, and view it in VR').starter, 'browser-configurator');
  assert.equal(plan('Hockey shooting practice: I slap pucks with a stick at a goal with targets in the corners for points.').starter, 'sandbox');
  assert.equal(plan('Tennis practice: a ball machine feeds me balls and target zones on the court score points').starter, 'sandbox');
  assert.equal(plan('Shoot the targets that pop up').starter, 'arcade-targets');
  // plan applies the starter it picks to a fresh scaffold (v70) and leaves an applied project alone.
  assert.equal(wash.applied, true);
  assert.equal(readJson(dir, 'iwsdk.blocks.json').starter.id, 'sandbox');
  assert.equal(run(dir, 'check').code, 0);
});

test('winter requests get the snow theme', () => {
  const dir = scaffold();
  const plan = JSON.parse(run(dir, 'plan', 'Snowmen pop up in a winter field and I shoot them', '--json').out);
  assert.equal(plan.theme, 'snow');
  const fight = JSON.parse(run(dir, 'plan', 'Snowmen pop up and throw snowballs back at me; three hits and I lose', '--json').out);
  assert.ok(fight.notes.some((n) => n.includes('fireInterval')));
  // The first plan applied arcade-targets to the fresh scaffold (v70); the theme is still its own step.
  assert.equal(plan.applied, true);
  assert.equal(readJson(dir, 'iwsdk.blocks.json').starter.id, 'arcade-targets');
  assert.equal(run(dir, 'theme', 'snow').code, 0);
  assert.ok(sceneIds(dir).some((id) => id.startsWith('theme-snow-')));
});

test('plan keywords match whole words only', () => {
  const dir = scaffold();
  const plan = (request) => JSON.parse(run(dir, 'plan', request, '--json').out);
  // "stick" (sticky notes) must not match "thumbsticks"; "roll" must not match "controllers".
  const docking = plan('Dock a small spaceship: I steer with the thumbsticks and touch down gently');
  assert.equal(docking.starter, 'sandbox');
  assert.ok(!plan('A VR piano I play with my controllers').notes.some((n) => n.includes('HeldPhysicsSystem')));
  assert.equal(plan('Shoot the targets that pop up').starter, 'arcade-targets');
  // Placing one object first does not make an app a product configurator.
  assert.equal(plan('An AR plant on my table: place a potted plant and water it with a can I tilt').starter, null);
  assert.equal(plan('A zen garden: I rake the sand and can place a few stones').starter, 'sandbox');
  assert.equal(plan('An AR sneaker viewer with three colorways').starter, 'ar-placement');
  // A musical note or a drum stick is not a sticky note (v9 xylophone misroute).
  assert.equal(plan('A VR xylophone: I hold two mallets and strike bars that each play a different note').starter, 'sandbox');
  assert.equal(plan('Mixed reality sticky notes I can stick on my walls').starter, 'ar-placement');
});

test('check fails on nodes that mix grabbable types, with or without kit', () => {
  const dir = scaffold();
  const scenePath = path.join(dir, 'public/scenes/main.iwsdk.scene.json');
  const scene = readJson(dir, 'public/scenes/main.iwsdk.scene.json');
  scene.nodes.push({ id: 'key', components: { OneHandGrabbable: {}, DistanceGrabbable: {} } });
  fs.writeFileSync(scenePath, JSON.stringify(scene));
  assert.match(run(dir, 'check').out, /FAIL nodes with more than one grabbable type \(key/);
  assert.equal(run(dir, 'add', 'kit').code, 0);
  assert.match(run(dir, 'check').out, /FAIL nodes with more than one grabbable type/);
});

test('check warns on per-entity state that outlives pooled entities', () => {
  const dir = scaffold();
  const file = path.join(dir, 'src/balls.ts');
  fs.writeFileSync(file, "const landed = new WeakMap<Entity, boolean>();\nexport function done(e: Entity) { landed.set(e, true); e.dispose(); }\n");
  assert.match(run(dir, 'check').out, /WARN src\/balls\.ts:1: landed keeps state per Entity/);
  fs.appendFileSync(file, 'export function forget(e: Entity) { landed.delete(e); }\n');
  assert.doesNotMatch(run(dir, 'check').out, /landed keeps state per Entity/);
});

test('check fails on text written into elements authored empty', () => {
  const dir = scaffold();
  const panel = path.join(dir, 'public/ui/tips.uikitml');
  fs.mkdirSync(path.dirname(panel), { recursive: true });
  fs.writeFileSync(panel, '<div><div id="tip-name">-</div><div id="tip-light"></div><span id="tip-note"> </span><Slider id="vol" value="5"></Slider></div>');
  fs.writeFileSync(
    path.join(dir, 'src/tips.ts'),
    "const set = (id: string, text: string) => panel.getElementById(id)?.setProperties({ text });\nexport function show() {\n  panelText('tip-name', 'Fern');\n  panelText('tip-light', 'Shade');\n  panel.getElementById('tip-note')?.setProperties({ text: 'ok' });\n  panel.getElementById('vol')?.setProperties({ value: 3 });\n}\n",
  );
  const out = run(dir, 'check').out;
  assert.match(out, /tips\.uikitml:1: <div id="tip-light"> is empty/);
  assert.match(out, /<span id="tip-note"> is empty/);
  assert.doesNotMatch(out, /tip-name"> is empty|vol"> is empty/);
});

test('check accepts tags from the app componentSets with a warning, and still checks the rest', () => {
  const dir = scaffold();
  const parser = fs.realpathSync(path.join(import.meta.dirname, '../../core/node_modules/@drawcall/uikitml'));
  fs.mkdirSync(path.join(dir, 'node_modules/@drawcall'), { recursive: true });
  fs.symlinkSync(parser, path.join(dir, 'node_modules/@drawcall/uikitml'));
  const panel = path.join(dir, 'public/ui/badge.uikitml');
  fs.mkdirSync(path.dirname(panel), { recursive: true });
  fs.writeFileSync(panel, '<div><app-badge><AppIcon /></app-badge></div>');
  assert.match(run(dir, 'check').out, /FAIL .*badge\.uikitml:\d+:\d+: Unknown component <app-badge>/);
  fs.writeFileSync(path.join(dir, 'src/ui-options.ts'), 'export const spatialUI = { componentSets: [appSet] };\n');
  const out = run(dir, 'check').out;
  assert.match(out, /WARN .*badge\.uikitml: <app-badge>, <AppIcon> not in the built-in kit/);
  assert.doesNotMatch(out, /Unknown component/);
  fs.writeFileSync(panel, '<app-badge><div style="padding: 1px 2px" /></app-badge>');
  assert.match(run(dir, 'check').out, /FAIL .*badge\.uikitml.*Invalid value for property "padding"/);
});

test('check fails on registered panels whose file was deleted', () => {
  const dir = scaffold();
  const assets = path.join(dir, 'src/assets.ts');
  fs.writeFileSync(assets, `${fs.readFileSync(assets, 'utf8')}\nexport const gone = { 'old': { url: './ui/old-panel.uikitml' } };\n`);
  // A FAIL: the asset loader fetches every registered file at start-up, so the app never loads.
  assert.match(run(dir, 'check').out, /FAIL src\/assets\.ts:\d+: registers old-panel\.uikitml but public\/ has no such file/);
});

test('check fails on physics bodies under a moved parent node', () => {
  const dir = scaffold();
  const scenePath = path.join(dir, 'public/scenes/main.iwsdk.scene.json');
  const scene = readJson(dir, 'public/scenes/main.iwsdk.scene.json');
  scene.nodes.push({
    id: 'rack',
    transform: { position: [0, 1, -1], rotationDeg: [0, 30, 0] },
    children: [{ id: 'ball', components: { PhysicsBody: { state: 'DYNAMIC' }, PhysicsShape: {} } }],
  });
  fs.writeFileSync(scenePath, JSON.stringify(scene));
  assert.match(run(dir, 'check').out, /FAIL physics bodies under a moved\/rotated parent node \(ball\)/);
  scene.nodes.at(-1).transform = {};
  fs.writeFileSync(scenePath, JSON.stringify(scene));
  assert.doesNotMatch(run(dir, 'check').out, /under a moved\/rotated parent/);
});

test('check fails on button panels that fingertips cannot press', () => {
  const dir = scaffold();
  const scenePath = path.join(dir, 'public/scenes/main.iwsdk.scene.json');
  const scene = readJson(dir, 'public/scenes/main.iwsdk.scene.json');
  fs.mkdirSync(path.join(dir, 'public/ui'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'public/ui/receipt.uikitml'), '<div><button id="pay">Pay</button></div>');
  const assets = path.join(dir, 'src/assets.ts');
  fs.writeFileSync(assets, `${fs.readFileSync(assets, 'utf8')}\nexport const extra = { 'receipt': { url: './ui/receipt.uikitml' } };\n`);
  scene.nodes.push({ id: 'receipt', content: { type: 'asset', asset: 'receipt' }, components: { RayInteractable: {} } });
  fs.writeFileSync(scenePath, JSON.stringify(scene));
  assert.match(run(dir, 'check').out, /FAIL panels with buttons but no PokeInteractable \(receipt\)/);
  scene.nodes.at(-1).components.PokeInteractable = {};
  fs.writeFileSync(scenePath, JSON.stringify(scene));
  assert.doesNotMatch(run(dir, 'check').out, /no PokeInteractable/);
});

test('check fails on button children that can take a fingertip press', () => {
  const dir = scaffold();
  fs.mkdirSync(path.join(dir, 'public/ui'), { recursive: true });
  const panel = path.join(dir, 'public/ui/pay.uikitml');
  fs.writeFileSync(panel, '<style>\n  .btn { width: 100px; }\n  .btn-label { color: #fff; }\n</style>\n<div class="btn" id="pay-button"><span class="btn-label">PAY</span></div>\n');
  assert.match(run(dir, 'check').out, /elements inside buttons take fingertip presses \(\.btn-label\)/);
  fs.writeFileSync(panel, '<style>\n  .btn { width: 100px; }\n  .btn-label { color: #fff; pointer-events: none; }\n</style>\n<div class="btn" id="pay-button"><span class="btn-label">PAY</span></div>\n');
  assert.doesNotMatch(run(dir, 'check').out, /inside buttons/);
});

test('plan routes commerce, media and productivity apps to their starters', () => {
  const dir = scaffold();
  const plan = (request) => JSON.parse(run(dir, 'plan', request, '--json').out);
  assert.equal(plan('A virtual sneaker store I can walk around, browse the shelves and pick up shoes').starter, 'showroom');
  assert.equal(plan('A product configurator for a chair that works in the desktop browser with a mouse').starter, 'browser-configurator');
  assert.equal(plan('Place a chair in my living room and change its color').starter, 'ar-placement');
  assert.equal(plan('An AR lamp store: place a lamp in my room and pick a finish').starter, 'ar-placement');
  assert.equal(plan('A home cinema with a big screen and a playlist').starter, 'media-room');
  assert.equal(plan('A productivity dashboard with widgets I look at and pinch').starter, 'spatial-dashboard');
});

test('plan moves real-space requests off VR-only starters', () => {
  const dir = scaffold();
  const plan = (request) => JSON.parse(run(dir, 'plan', request, '--json').out);
  // Physics play in the real room keeps physics-toybox in passthrough: its pieces and physics are the request (an MR
  // marble run moved to ar-placement shipped one static model, round 12).
  const dominoes = plan('Mixed reality dominoes: I place a line of dominoes on my real floor, then push the first one');
  assert.equal(dominoes.starter, 'physics-toybox');
  assert.match(dominoes.notes[0], /keep physics-toybox .*set world\.xr\.mode to 'ar'/);
  assert.equal(plan('Beer pong on my real table: throw balls into cups and score points').starter, 'mr-room-game');
  assert.equal(plan('A Jenga tower: pull blocks out and stack them without toppling it').starter, 'physics-toybox');
  // "place it on" without AR words or anything for sale stays in VR.
  assert.equal(plan('A cake bakery: I frost a cake, add toppings and place it on a display stand').starter, 'sandbox');
  assert.equal(plan('Place a sofa on my real floor and pick its colour').starter, 'ar-placement');
  // A guided lesson in passthrough is placement, not a room game, even with a timer and a rating.
  assert.equal(plan('A mixed reality yoga lesson on my real floor: a guide shows each pose with a timer and rates my form').starter, 'ar-placement');
});

test('plan routes product, media and dashboard requests to their starters', () => {
  const dir = scaffold();
  const plan = (request) => JSON.parse(run(dir, 'plan', request, '--json').out);
  // "paint" on a product is a color option, not a painting app.
  assert.equal(plan('A sports car showroom where I walk around and change the paint color').starter, 'showroom');
  assert.equal(plan('A web 3D lamp configurator: pick the shade from a side panel').starter, 'browser-configurator');
  assert.equal(plan('A vinyl listening room: a turntable and a shelf of albums').starter, 'media-room');
  assert.equal(plan('An AR toaster demo on my kitchen counter with buttons to press').starter, 'ar-placement');
  const dash = plan('A dashboard of widgets floating around me in mixed reality');
  assert.equal(dash.starter, 'spatial-dashboard');
  assert.match(dash.notes[0], /keep spatial-dashboard/);
});

test('plan sends real-space apps to ar-placement and panel planners to the dashboard', () => {
  const dir = scaffold();
  const plan = (request) => JSON.parse(run(dir, 'plan', request, '--json').out);
  assert.equal(plan('Place three potted plants on my real shelf, swap each between two pot styles, see care tips').starter, 'ar-placement');
  assert.equal(plan('A spatial workout planner: floating panels for exercises and a weekly progress chart').starter, 'spatial-dashboard');
  // "shelf" alone is not real space: a VR kitchen stays off the AR starter.
  assert.notEqual(plan('A VR kitchen: grab ingredients from a shelf and drop them into a pot').starter, 'ar-placement');
  assert.equal(plan('Lay out a rug on my real floor and resize it').starter, 'ar-placement');
  assert.equal(plan('A pub darts game: I throw darts at a dartboard on the wall').starter, 'ball-toss');
  assert.equal(plan('Build a marble run: place ramps on a pegboard and drop a marble').starter, 'physics-toybox');
  // Balloons to pop are targets, even when darts pop them.
  assert.equal(plan('Balloons float up behind a counter and I pop them with darts I throw').starter, 'arcade-targets');
  // Paraphrases no keyword catches get the starter list to judge from; deliberate none routes do not.
  const weather = plan("Floating weather panels around me with a city picker");
  assert.equal(weather.starter, 'sandbox');
  assert.ok(weather.alternatives.some((a) => a.id === 'spatial-dashboard'));
  assert.equal(plan('A rhythm game where I slice blocks to a beat').alternatives.length, 0);
});
