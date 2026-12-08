/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Kit v95 regression (Muse round 2 castle archery): bow shots at raised pop-up targets score with the kit as it is.
// Both round-2 IWSDK archery apps scored 0 on the headset tour. The cause was the tour, not the kit: the simulated
// grip jumped when the pinch opened, so arrows left ~10 degrees right and 9 degrees high; with a corrected release s1
// scored 3/3 (50) and s2 3/3 (125). These tests pin the kit side down on a fake world that runs the real held.bow,
// targets, score and game-state blocks with real popUpTarget assets at the apps' ranges (6-20 m), a player's draw
// (hand to the string, pull back 0.62 m, let go) aimed with the real drop, and 1/72 s frames:
//   - kit Target entities on pop-ups with the held USAGE recipe (hitTest: raycastTargets, onHit -> hitTarget) score
//   - round 2 s2's wiring (targets: every mesh incl. wall and bales, object -> entity map, ring score against the
//     asset's 'face' anchor, r > 1.05 = miss) scores
//   - round 2 s1's wiring (its own popup cycle; hits ignored while a popup is not raised) scores on raised pop-ups
//   - a level full-draw shot reaches 15 m in ~0.25 s with ~0.16 m of drop: flight time is a few percent of a pop-up's
//     3.6-6 s up window, and the drop is about one bullseye face radius (0.15 m)
//   - an arrow moving 0.8-2 m per frame does not pass through a 5 cm thick target (swept raycast per step)

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BLOCKS_SRC, ROOT, loadEsbuild } from './helpers/blocks-runtime.mjs';

const skip = loadEsbuild() ? false : 'esbuild/three not installed: run `npm install` in packages/blocks';
const here = path.dirname(fileURLToPath(import.meta.url));
const DT = 1 / 72;
/** The bow hand, arm out in front of the left shoulder (player rig at the origin facing -Z, eyes at 1.6 m). */
const BOW_AT = [-0.08, 1.45, -0.62];
/** Full draw: the string hand ends 0.62 m behind the bow (fullDraw is 0.6 m, so draw = 1 and the arrow flies at 60 m/s). */
const PULL = 0.62;

// ---------------------------------------------------------------- bundle (real block code, '@iwsdk/core' shimmed)

let bundleUrl = null;
let generation = 0;
/** A fresh copy of the blocks (module state such as the target list, score and bows starts empty for each test). */
async function freshKit() {
  if (!bundleUrl) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit95-projectiles-'));
    // Lay the blocks out as an app does (src/blocks/<id>/), so their relative imports resolve.
    for (const id of ['assets', 'held', 'targets', 'score', 'game-state', 'spawner', 'kit']) {
      fs.cpSync(path.join(BLOCKS_SRC, id, 'files/src/blocks', id), path.join(dir, 'blocks', id), { recursive: true });
    }
    const entry = path.join(dir, 'entry.ts');
    fs.writeFileSync(
      entry,
      [
        "export * as core from '@iwsdk/core';",
        "export * as assets from './blocks/assets/index.js';",
        "export * as held from './blocks/held/held.js';",
        "export * as targets from './blocks/targets/targets.js';",
        "export * as score from './blocks/score/score.js';",
        "export * as gameState from './blocks/game-state/game-state.js';",
      ].join('\n'),
    );
    const out = path.join(dir, 'kit.mjs');
    await loadEsbuild().build({
      entryPoints: [entry],
      outfile: out,
      bundle: true,
      format: 'esm',
      platform: 'node',
      target: 'node20',
      logLevel: 'silent',
      alias: { '@iwsdk/core': path.join(here, 'helpers/iwsdk-core-shim.mjs') },
      nodePaths: [path.join(ROOT, 'node_modules')],
    });
    bundleUrl = pathToFileURL(out).href;
    // Canvas text sprites (score popups) and the game-state keyboard hook need a document and a window.
    const { create2DStub } = await import(pathToFileURL(path.join(ROOT, 'smoke/webgl-stub.mjs')).href);
    globalThis.document ??= {
      createElement: () => {
        const c = { width: 300, height: 150, style: {} };
        c.getContext = () => create2DStub(c);
        return c;
      },
    };
    globalThis.window ??= { addEventListener() {}, removeEventListener() {} };
  }
  delete globalThis.window.__THREE__; // each fresh copy brings its own three; skip its duplicate-instance warning
  return import(`${bundleUrl}?fresh=${generation++}`);
}

// ---------------------------------------------------------------- fake world (ECS, rig, controllers or hands)

function makeWorld(kit, { input = 'controller' } = {}) {
  const { Group, Scene } = kit.core;
  const scene = new Scene();
  const player = new Group();
  const head = new Group();
  head.position.set(0, 1.6, 0);
  const gripSpaces = { left: new Group(), right: new Group() };
  const raySpaces = { left: new Group(), right: new Group() };
  player.add(head, gripSpaces.left, gripSpaces.right, raySpaces.left, raySpaces.right);
  Object.assign(player, { head, gripSpaces, raySpaces });
  scene.add(player);
  // The bow reads the string hand's trigger (controllers) or its pinch (hands: no gamepad).
  const down = { left: false, right: false };
  const pad = (h) => ({
    getButtonPressed: (id) => id === 'xr-standard-trigger' && down[h],
    getButtonDown: () => false,
    getButtonUp: () => false,
    getSelectStart: () => false,
  });
  const xr =
    input === 'hand'
      ? { gamepads: {}, getPrimaryInputSource: () => ({ hand: {} }), getSelectState: (h) => ({ active: down[h], start: false }) }
      : { gamepads: { left: pad('left'), right: pad('right') }, getPrimaryInputSource: () => ({}), getSelectState: () => ({ active: false, start: false }) };

  const queries = [];
  const entities = [];
  const fits = (e, q) => e.active && q.required.every((c) => e.comps.has(c.name));
  const refresh = (e) => {
    for (const q of queries) {
      const was = q.entities.has(e);
      const is = fits(e, q);
      if (is && !was) {
        q.entities.add(e);
        for (const f of q.subs.qualify) f(e);
      } else if (!is && was) {
        q.entities.delete(e);
        for (const f of q.subs.disqualify) f(e);
      }
    }
  };
  const query = (required) => {
    const q = {
      required,
      entities: new Set(),
      subs: { qualify: new Set(), disqualify: new Set() },
      subscribe(event, f) {
        q.subs[event].add(f);
        return () => q.subs[event].delete(f);
      },
    };
    for (const e of entities) if (fits(e, q)) q.entities.add(e);
    queries.push(q);
    return q;
  };
  const systems = [];
  const world = {
    scene,
    player,
    camera: head,
    input: { xr },
    renderer: { xr: { isPresenting: false } },
    createTransformEntity(object, opts) {
      const o = object ?? new Group();
      (opts?.parent?.object3D ?? scene).add(o);
      const e = {
        index: entities.length,
        object3D: o,
        active: true,
        comps: new Map(),
        hasComponent: (c) => e.comps.has(c.name),
        addComponent(c, values = {}) {
          const defaults = Object.fromEntries(Object.entries(c.schema ?? {}).map(([k, s]) => [k, s.default]));
          e.comps.set(c.name, { ...defaults, ...values });
          refresh(e);
          return e;
        },
        removeComponent(c) {
          e.comps.delete(c.name);
          refresh(e);
          return e;
        },
        getValue: (c, k) => e.comps.get(c.name)?.[k],
        setValue(c, k, v) {
          const data = e.comps.get(c.name);
          if (data) data[k] = v;
        },
        dispose() {
          e.active = false;
          e.comps.clear();
          refresh(e);
          o.removeFromParent();
        },
      };
      entities.push(e);
      return e;
    },
    getSystem(S) {
      return systems.find((s) => s instanceof S);
    },
    registerSystem(S) {
      if (systems.some((s) => s instanceof S)) return world;
      const s = new S();
      Object.assign(s, { world, scene, player, camera: head, input: world.input, renderer: world.renderer });
      for (const [key, def] of Object.entries(S.queryDefs ?? {})) s.queries[key] = query(def.required ?? []);
      for (const [key, def] of Object.entries(S.configSchema ?? {})) s.config[key] = { value: def.default };
      systems.push(s);
      s.init?.();
      return world;
    },
    /** One frame: matrices as the last render left them, then every system in registration order. */
    step(dt = DT) {
      scene.updateMatrixWorld(true);
      for (const s of systems) s.update?.(dt);
    },
    press(hand, value) {
      down[hand] = value;
    },
  };
  return world;
}

/** A playing round with the score, targets and held blocks running and a bow in the left hand. */
async function archery({ input = 'controller', score = {}, bow: bowOptions = () => ({}) } = {}) {
  const kit = await freshKit();
  const world = makeWorld(kit, { input });
  world.registerSystem(kit.gameState.GameStateSystem);
  world.registerSystem(kit.score.ScoreSystem);
  world.registerSystem(kit.targets.TargetSystem);
  world.registerSystem(kit.held.HeldSystem);
  kit.score.configureScore({ storageKey: '', ...score });
  world.player.gripSpaces.left.position.set(...BOW_AT);
  const shots = [];
  const bow = kit.held.bow(world, { hand: 'left', onShoot: (draw) => shots.push(draw), ...bowOptions(kit, world) });
  kit.gameState.game.start();
  world.step();
  return { kit, world, bow, shots };
}

/** Launch direction that lands an arrow of `speed` on `to` (low arc, gravity `g`), as a player compensating for drop aims. */
function aimAt(kit, from, to, speed = 60, g = 4.9) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const h = to.y - from.y;
  const d = Math.hypot(dx, dz);
  const v2 = speed * speed;
  const disc = v2 * v2 - g * (g * d * d + 2 * h * v2);
  assert.ok(disc >= 0, 'target in range');
  const pitch = Math.atan((v2 - Math.sqrt(disc)) / (g * d));
  return new kit.core.Vector3((dx / d) * Math.cos(pitch), Math.sin(pitch), (dz / d) * Math.cos(pitch));
}

/**
 * A player's shot: the string hand comes to the bow, squeezes (trigger or pinch), pulls back along the aim line for
 * 0.42 s and lets go; frames run until the arrow sticks. `dir` defaults to the drop-compensated aim at `to`.
 * Returns the frames from release to sticking and the arrow's position after each of them.
 */
function shoot(ctx, to, { dir, dt = DT, speed = 60 } = {}) {
  const { kit, world, bow } = ctx;
  const grips = world.player.gripSpaces;
  const from = grips.left.getWorldPosition(new kit.core.Vector3());
  const aim = dir ?? aimAt(kit, from, to, speed);
  const handAt = (back) => grips.right.position.copy(from).addScaledVector(aim, -back);
  handAt(0.05);
  world.press('right', true);
  world.step(dt);
  const pull = 30;
  for (let i = 1; i <= pull; i++) {
    handAt(0.05 + ((PULL - 0.05) * i) / pull);
    world.step(dt);
  }
  const before = new Set(world.scene.children);
  world.press('right', false);
  world.step(dt); // the release frame: the arrow leaves the bow and takes its first step
  const arrow = world.scene.children.find((o) => !before.has(o) && o.children.length === 4);
  const trail = [arrow.position.clone()];
  let frames = 1;
  while (bow.arrows > 0 && frames < 2 / dt) {
    world.step(dt);
    trail.push(arrow.position.clone());
    frames++;
  }
  // Rest the string hand by the hip.
  grips.right.position.set(0.25, 1.0, -0.2);
  world.step(dt);
  return { frames, arrow, trail, dir: aim };
}

/** A real popUpTarget (bullseye, raised) on the ground `dist` m downrange, `side` m right, facing the player. */
function popUp(kit, world, dist, side) {
  const obj = kit.assets.makeAsset('popUpTarget', { variant: 'bullseye', theme: 'medieval', state: { up: 1 } });
  obj.position.set(side, 0, -dist);
  obj.lookAt(0, 0, 0);
  world.scene.add(obj);
  obj.updateMatrixWorld(true);
  return obj;
}
const faceOf = (kit, obj) => kit.assets.anchorPosition(obj, 'face', new kit.core.Vector3());

// ---------------------------------------------------------------- tests

test('kit Target pop-ups at 6-20 m score with the held USAGE recipe (hitTest: raycastTargets, onHit -> hitTarget)', { skip }, async () => {
  const hits = [];
  // Simulated hands, as on the round 2 tour (the string hand pinches instead of pulling a trigger).
  const ctx = await archery({
    input: 'hand',
    bow: (kit) => ({
      hitTest: kit.targets.raycastTargets,
      onHit: (h) => {
        hits.push(h);
        kit.targets.hitTarget(h.entity, h.point, 'right');
      },
    }),
  });
  const { kit, world, bow, shots } = ctx;
  const { Target, liveTargets } = kit.targets;
  const lanes = [[6, 2.4], [7, -3.4], [10, 3.6], [11, -2.8], [15, 4.2], [20, -1]];
  const targets = lanes.map(([dist, side]) => {
    const obj = popUp(kit, world, dist, side);
    const entity = world.createTransformEntity(obj).addComponent(Target, { points: 10, lifetime: 0 });
    return { dist, obj, entity };
  });
  world.step();
  assert.equal(liveTargets().length, lanes.length);
  let last = 0;
  for (const t of targets) {
    const { arrow } = shoot(ctx, faceOf(kit, t.obj));
    const s = kit.score.getScore();
    // Identity checks (assert.ok): an assert.equal diff would print the whole scene graph.
    assert.ok(hits.at(-1)?.entity === t.entity, `the arrow at the ${t.dist} m pop-up hit it`);
    assert.ok(s.score > last, `score rose after the ${t.dist} m shot (${last} -> ${s.score})`);
    assert.equal(bow.arrows, 0, 'the arrow stuck');
    assert.ok(arrow.parent && arrow.position.distanceTo(faceOf(kit, t.obj)) < 0.6, `the arrow rests at the ${t.dist} m target`);
    last = s.score;
  }
  for (let i = 0; i < 20; i++) world.step();
  assert.equal(shots.length, lanes.length);
  assert.deepEqual(shots, lanes.map(() => 1), 'every shot was a full draw');
  assert.equal(kit.score.getScore().hits, lanes.length);
  assert.equal(liveTargets().length, 0, 'every pop-up was knocked down');
});

test("round 2 s2's wiring (targets: every mesh, object -> entity, ring score vs the 'face' anchor) scores on pop-ups", { skip }, async () => {
  const awarded = [];
  const info = new Map();
  const meshes = [];
  const ctx = await archery({
    score: { comboStep: 0, maxMultiplier: 1, missBreaksCombo: false },
    bow: (kit) => ({
      targets: meshes,
      // s2's onHit, verbatim apart from the fx burst.
      onHit: (hit) => {
        const { game } = kit.gameState;
        let obj = hit.object ?? null;
        let t = obj ? info.get(obj) : undefined;
        while (obj && !t) {
          obj = obj.parent;
          t = obj ? info.get(obj) : undefined;
        }
        if (!t || !game.playing) {
          if (game.playing) kit.score.registerMiss(hit.point);
          return;
        }
        const centre = t.face ? t.face.getWorldPosition(new kit.core.Vector3()) : hit.point;
        const r = hit.point.distanceTo(centre) / t.faceRadius;
        if (r > 1.05) {
          kit.score.registerMiss(hit.point);
          return;
        }
        const points = r <= 0.2 ? 100 : r <= 0.45 ? 50 : r <= 0.75 ? 25 : 10;
        awarded.push({ dist: t.dist, r, points });
        t.entity.setValue(kit.targets.Target, 'points', points);
        kit.targets.hitTarget(t.entity, hit.point, 'right');
      },
    }),
  });
  const { kit, world, bow } = ctx;
  const { BoxGeometry, Mesh, MeshStandardMaterial } = kit.core;
  // Scenery arrows can stick in too: s2's gatehouse 34 m downrange and hay bales beside the lanes.
  const wall = new Mesh(new BoxGeometry(14, 8, 1), new MeshStandardMaterial());
  wall.position.set(0, 4, -34);
  world.scene.add(wall);
  meshes.push(wall);
  for (const [dist, side] of [[7, -2.6], [11, 3.1]]) {
    const bale = kit.assets.makeAsset('hayBale', { variant: 'square', theme: 'medieval' });
    bale.position.set(side, 0, -dist);
    world.scene.add(bale);
    meshes.push(bale);
  }
  // s2's pop-up slots (6 m and 11 m), plus 15 and 20 m: Target entities with a 6 s lifetime, face radius 0.17.
  const lanes = [[6, 2.4], [11, -2.8], [15, 3.2], [20, -1.2]];
  const targets = lanes.map(([dist, side]) => {
    const obj = popUp(kit, world, dist, side);
    const entity = world.createTransformEntity(obj);
    entity.addComponent(kit.targets.Target, { points: 10, speed: 0, amplitude: 0, lifetime: 6, missOnExpire: false });
    info.set(obj, { dist, entity, face: kit.assets.getAnchor(obj, 'face'), faceRadius: 0.17 });
    meshes.push(obj);
    return { dist, obj };
  });
  world.step();
  for (const t of targets) {
    const before = kit.score.getScore().score;
    shoot(ctx, faceOf(kit, t.obj));
    const got = awarded.find((a) => a.dist === t.dist);
    assert.ok(got, `the ${t.dist} m pop-up took the arrow (not the scenery)`);
    assert.ok(got.points >= 50, `${t.dist} m: ${got.points} points (r ${got.r.toFixed(2)} of the face radius)`);
    assert.equal(kit.score.getScore().score, before + got.points, `${t.dist} m: the score rose by the ring score`);
    assert.equal(bow.arrows, 0);
  }
  const s = kit.score.getScore();
  assert.equal(s.hits, lanes.length);
  assert.equal(s.misses, 0);
  assert.ok(s.score >= 50 * lanes.length, `score ${s.score}`);
});

test("round 2 s1's wiring (own popup cycle, hits ignored unless raised) scores on raised pop-ups", { skip }, async () => {
  const defs = [];
  /** s1 passes targets.map((t) => t.obj), built before the bow; the bow reads the array on every arrow step. */
  const objects = [];
  let elapsed = 0;
  let score = 0;
  let hits = 0;
  const ctx = await archery({
    bow: (kit) => ({
      targets: objects,
      // s1's onHit, verbatim apart from the panel and fx.
      onHit: (hit) => {
        let cur = hit.object ?? null;
        let t;
        while (cur && !(t = defs.find((d) => d.obj === cur))) cur = cur.parent;
        if (!t) return;
        if (t.mode === 'popup' && !t.active) return;
        const centre = kit.assets.anchorPosition(t.obj, 'face', new kit.core.Vector3());
        const n = Math.hypot(hit.point.x - centre.x, hit.point.y - centre.y) / t.radius;
        const pts = n <= 0.12 ? 50 : n <= 0.3 ? 30 : n <= 0.55 ? 20 : n <= 0.8 ? 10 : n <= 1.05 ? 5 : 2;
        hits += 1;
        score += pts;
      },
    }),
  });
  const { kit, world, shots } = ctx;
  // s1's three pop-ups and their cycles (period, upTime, phase); the tick is s1's: 3 m/s rise and drop of 0.58 m,
  // active = within 0.2 m of fully raised.
  for (const [dist, side, period, upTime, phase] of [[7, -3.4, 6, 3.6, 0], [10, 3.6, 7, 4, 2.4], [15, 4.2, 8, 4.4, 4.8]]) {
    const obj = kit.assets.makeAsset('popUpTarget', { variant: 'bullseye', theme: 'medieval' });
    obj.position.set(side, 0, -dist);
    world.createTransformEntity(obj);
    defs.push({ obj, radius: 0.17, mode: 'popup', baseY: 0, period, upTime, phase, active: true, dist });
    objects.push(obj);
  }
  const cycle = (t) => (elapsed + t.phase) % t.period;
  world.registerSystem(
    class {
      queries = {};
      config = {};
      update(dt) {
        elapsed += dt;
        for (const t of defs) {
          const up = cycle(t) < t.upTime;
          const y = t.obj.position.y + Math.max(-3 * dt, Math.min(3 * dt, (up ? t.baseY : t.baseY - 0.58) - t.obj.position.y));
          t.obj.position.y = y;
          t.active = y > t.baseY - 0.2;
        }
      }
    },
  );
  const seen = { down: 0 };
  for (const t of defs) {
    // Wait (as a player does) until this pop-up is raised with time left for the draw and the flight.
    let waited = 0;
    while (!(t.active && t.obj.position.y === t.baseY && cycle(t) < t.upTime - 1)) {
      if (!t.active) seen.down++;
      world.step();
      assert.ok(++waited < 72 * 10, 'the pop-up rises within its period');
    }
    const before = hits;
    shoot(ctx, faceOf(kit, t.obj));
    assert.equal(hits, before + 1, `the raised ${t.dist} m pop-up counted the hit`);
  }
  assert.ok(seen.down > 0, 'the cycle really lowered pop-ups while waiting');
  assert.equal(shots.length, 3);
  assert.equal(hits, 3);
  assert.ok(score >= 3 * 20, `s1 score ${score}`);
});

test('a level full-draw shot reaches 15 m in about a quarter second and drops about one bullseye face radius', { skip }, async () => {
  const hits = [];
  const plates = [];
  const ctx = await archery({ bow: () => ({ targets: plates, onHit: (h) => hits.push(h) }) });
  const { kit, world } = ctx;
  const { BoxGeometry, Mesh, MeshBasicMaterial, Vector3 } = kit.core;
  const RANGE = 15.3; // front face (off a frame boundary: the arrow covers 0.833 m per frame)
  const plate = new Mesh(new BoxGeometry(4, 4, 0.2), new MeshBasicMaterial());
  plate.position.set(BOW_AT[0], BOW_AT[1], BOW_AT[2] - RANGE - 0.1);
  world.scene.add(plate);
  plates.push(plate);
  const { frames } = shoot(ctx, null, { dir: new Vector3(0, 0, -1) });
  assert.equal(hits.length, 1, 'the arrow hit the plate');
  const { point } = hits[0];
  const drop = BOW_AT[1] - point.y;
  const seconds = frames * DT;
  assert.ok(Math.abs(BOW_AT[2] - point.z - RANGE) < 0.01, `hit at ${(BOW_AT[2] - point.z).toFixed(3)} m`);
  // ~0.26 s in flight: a few percent of the 3.6-6 s a round 2 pop-up stays up.
  assert.ok(seconds < 0.28, `flight ${seconds.toFixed(3)} s`);
  // ~0.16 m low at 15 m (0.5 g): the popUpTarget bullseye face is 0.15 m in radius, so a dead-centre aim still lands on
  // the face out to ~15 m; farther pop-ups need the aim a little high (a player sees the arrow drop and corrects).
  assert.ok(drop > 0.12 && drop < 0.2, `drop ${drop.toFixed(3)} m at ${RANGE} m`);
});

test('an arrow moving 0.8-2 m per frame does not pass through a 5 cm thick target', { skip }, async () => {
  for (const { speed, dt } of [
    { speed: 60, dt: 1 / 72 }, // 0.83 m per frame
    { speed: 60, dt: 1 / 30 }, // a dropped-frame stretch: 2 m per frame
    { speed: 120, dt: 1 / 72 }, // a bow configured with maxSpeed 120: 1.67 m per frame
  ]) {
    for (const mode of ['mesh', 'targets block']) {
      const hits = [];
      const plates = [];
      const ctx = await archery({
        bow: (kit) => ({
          maxSpeed: speed,
          ...(mode === 'mesh' ? { targets: plates } : { hitTest: kit.targets.raycastTargets }),
          onHit: (h) => hits.push(h),
        }),
      });
      const { kit, world } = ctx;
      const { BoxGeometry, Mesh, MeshStandardMaterial, Vector3 } = kit.core;
      // Put the plate halfway between two frame positions, so no frame ever samples the arrow inside it.
      const perFrame = speed * dt;
      const dist = (Math.floor(9 / perFrame) + 0.5) * perFrame;
      const plate = new Mesh(new BoxGeometry(0.4, 0.4, 0.05), new MeshStandardMaterial());
      plate.position.set(BOW_AT[0], 1.3, BOW_AT[2] - dist);
      if (mode === 'mesh') {
        world.scene.add(plate);
        plates.push(plate);
      } else {
        // A Target as thin as the plate: a 3 cm hit sphere.
        world.createTransformEntity(plate).addComponent(kit.targets.Target, { radius: 0.03 });
      }
      world.step();
      const { trail, dir } = shoot(ctx, plate.getWorldPosition(new Vector3()), { dt, speed });
      const label = `${speed} m/s at ${Math.round(1 / dt)} fps (${perFrame.toFixed(2)} m per frame), ${mode}`;
      assert.equal(hits.length, 1, `${label}: one hit`);
      const z = plate.position.z;
      // The arrow never sits inside the 5 cm plate on any frame, so only the swept test can catch it.
      assert.ok(trail.every((p) => Math.abs(p.z - z) > 0.03), `${label}: no frame samples the plate`);
      if (mode === 'mesh') {
        assert.ok(hits[0].object === plate, `${label}: the plate`);
        assert.ok(Math.abs(hits[0].point.z - (z + 0.025)) < 1e-3, `${label}: hit on the front face (z ${hits[0].point.z.toFixed(4)})`);
      } else {
        assert.ok(hits[0].entity?.object3D === plate, `${label}: the plate's Target`);
      }
      // The arrow stuck in front of the plate, pointing in, and stays there.
      const stuck = trail.at(-1);
      assert.ok(stuck.z > z, `${label}: stuck on the near side`);
      assert.ok(stuck.distanceTo(hits[0].point.clone().addScaledVector(dir, -0.3)) < 0.05, `${label}: the shaft sticks out of the hit point`);
    }
  }
});
