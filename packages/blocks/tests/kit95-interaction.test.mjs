/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Interaction fixes from the Muse 3-way benchmark round 2 (templates kit v95), run on the real block sources bundled
// for Node with fake worlds (fake XR input, IWSDK pointers and entities):
//   - pressable(): dash switches flipped only on a fingertip poke (space launch); a ray pinch with the hand within
//     15 cm of a poke target never reached the ray (IWSDK's one-pointer-per-hand arbitration)
//   - lever onPull: the kit lever fired only when tilted toward the wall (haunted library); pulled levers stay thrown
//   - onFirstAction / game-state: rounds start on the first real action in XR, not behind a Start press
//   - panels: a panel at a central spot is moved out of the middle of the start view on its first frame
//   - check: WARNs for hand-wired poke switches and one-sided lever thresholds

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BLOCKS_SRC, ROOT, loadEsbuild } from './helpers/blocks-runtime.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(ROOT, 'bin/iwsdk-blocks.mjs');
const skip = loadEsbuild() ? false : 'esbuild/three not installed: run `npm install` in packages/blocks';

// ---------------------------------------------------------------- bundle + fake world

let bundleUrl = null;
let loads = 0;
/** A fresh instance of the bundled held / panel / game-state / kit modules (module state is per instance). */
async function load() {
  if (!bundleUrl) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit95-interaction-'));
    const shim = path.join(dir, 'core-shim.mjs');
    const base = path.join(here, 'helpers/iwsdk-core-shim.mjs');
    fs.writeFileSync(
      shim,
      `export * from ${JSON.stringify(base)};
import { Group } from 'three';
const component = (name, schema = {}) => ({ name, schema, toString: () => name });
export function createComponent(name, schema) { return component(name, schema); }
export const PokeInteractable = component('PokeInteractable');
export const RayInteractable = component('RayInteractable');
export const Pressed = component('Pressed');
export const Grabbed = component('Grabbed');
export const OneHandGrabbable = component('OneHandGrabbable');
export const PhysicsManipulation = component('PhysicsManipulation');
export const VisibilityState = { NonImmersive: 'non-immersive', Visible: 'visible' };
export const Types = { Float32: 'Float32', Int32: 'Int32', Boolean: 'Boolean', String: 'String', Vec3: 'Vec3', Entity: 'Entity', Object: 'Object', Enum: 'Enum' };
/** A UIKitML document stand-in: elements accept listeners and properties. */
export async function loadUIKitMLAsset() {
  const asset = new Group();
  asset.isUIKitMLAsset = true;
  const elements = new Map();
  asset.document = { setTargetDimensions() {} };
  asset.getElementById = (id) => {
    if (!elements.has(id)) elements.set(id, { id, listeners: {}, props: {}, addEventListener(t, fn) { (this.listeners[t] ??= []).push(fn); }, setProperties(p) { Object.assign(this.props, p); } });
    return elements.get(id);
  };
  return asset;
}
`,
    );
    // Blocks import each other as siblings under src/blocks/ (../kit/...), as installed in an app.
    for (const id of ['held', 'panel', 'game-state', 'kit']) {
      fs.cpSync(path.join(BLOCKS_SRC, id, 'files/src/blocks'), path.join(dir, 'blocks'), { recursive: true });
    }
    const entry = path.join(dir, 'entry.ts');
    const src = (rel) => JSON.stringify(path.join(dir, 'blocks', rel));
    fs.writeFileSync(
      entry,
      [
        `export * as held from ${src('held/held.ts')};`,
        `export * as panel from ${src('panel/panel.ts')};`,
        `export * as gameState from ${src('game-state/game-state.ts')};`,
        `export * as firstAction from ${src('kit/first-action.ts')};`,
        `export * as events from ${src('kit/events.ts')};`,
        `export * as THREE from '@iwsdk/core';`,
      ].join('\n'),
    );
    const out = path.join(dir, 'bundle.mjs');
    await loadEsbuild().build({
      entryPoints: [entry],
      outfile: out,
      bundle: true,
      format: 'esm',
      platform: 'node',
      target: 'node20',
      logLevel: 'silent',
      alias: { '@iwsdk/core': shim },
      nodePaths: [path.join(ROOT, 'node_modules')],
    });
    bundleUrl = pathToFileURL(out).href;
  }
  globalThis.window ??= { addEventListener() {}, removeEventListener() {} };
  return import(`${bundleUrl}?instance=${++loads}`);
}

/** Fake clock for the blocks' performance.now() cooldowns. */
const realNow = performance.now.bind(performance);
let clock = 1000;
performance.now = () => clock;
const tick = (seconds) => (clock += seconds * 1000);

const HANDS = ['left', 'right'];

/**
 * A world with an XR rig, entities, systems and XR input the test drives. Hands are tracked hands by default
 * (no gamepad, pinch = select). `world.frame(sel)` runs one frame of every registered system.
 */
function fakeWorld(THREE, { presenting = true } = {}) {
  const scene = new THREE.Scene();
  const entities = [];
  const systems = [];
  const entity = (object) => {
    const comps = new Map();
    const e = {
      index: entities.length,
      object3D: object,
      active: true,
      addComponent(c, values) {
        const defaults = Object.fromEntries(Object.entries(c.schema ?? {}).map(([k, v]) => [k, v?.default]));
        comps.set(c, { ...defaults, ...(values ?? {}) });
        return e;
      },
      hasComponent: (c) => comps.has(c),
      removeComponent(c) {
        comps.delete(c);
        return e;
      },
      getValue: (c, k) => comps.get(c)?.[k],
      setValue: (c, k, v) => (comps.get(c)[k] = v),
      dispose() {
        e.active = false;
        object?.removeFromParent();
      },
    };
    if (object) object.entityIdx = e.index;
    entities.push(e);
    return e;
  };
  const sceneEntity = entity(scene);
  const level = new THREE.Group();
  scene.add(level);
  const levelEntity = entity(level);
  const rig = new THREE.Group();
  scene.add(rig);
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 1.6, 0);
  rig.add(camera);
  const space = (x, y, z) => {
    const o = new THREE.Object3D();
    o.position.set(x, y, z);
    rig.add(o);
    return o;
  };
  rig.raySpaces = { left: space(-0.2, 1.2, -0.3), right: space(0.2, 1.2, -0.3) };
  rig.gripSpaces = { left: space(-0.2, 1.2, -0.25), right: space(0.2, 1.2, -0.25) };
  rig.indexTipSpaces = { left: space(-0.2, 1.2, -0.35), right: space(0.2, 1.2, -0.35) };
  const pointers = {};
  const multiPointers = {};
  let id = 1;
  for (const hand of HANDS) {
    pointers[hand] = {};
    for (const kind of ['ray', 'touch', 'grab']) {
      pointers[hand][kind] = { id: id++, intersection: undefined, buttons: new Set(), getIntersection() { return this.intersection; }, getButtonsDown() { return this.buttons; } };
    }
    multiPointers[hand] = { activeKind: null, getPointer: (kind) => pointers[hand][kind], getActiveKind() { return this.activeKind; } };
  }
  const select = { left: { start: false, end: false, active: false }, right: { start: false, end: false, active: false } };
  const input = {
    gamepads: { left: undefined, right: undefined },
    primary: { left: { hand: {} }, right: { hand: {} } },
    getSelectState: (hand) => select[hand],
    getPrimaryInputSource: (hand) => input.primary[hand],
    multiPointers,
  };
  let time = 0;
  const world = {
    scene,
    camera,
    player: rig,
    renderer: { xr: { isPresenting: presenting, getSession: () => null } },
    input: { xr: input },
    visibilityState: { value: presenting ? 'visible' : 'non-immersive', subscribe: () => () => {} },
    entityManager: { getEntityByIndex: (i) => entities[i] ?? null },
    entities,
    pointers,
    select,
    createTransformEntity(object, opts) {
      const obj = object ?? new THREE.Object3D();
      const parent = opts?.parent ?? (typeof opts?.index === 'number' ? opts : opts?.persistent ? sceneEntity : levelEntity);
      if (obj !== scene && obj.parent !== parent.object3D) parent.object3D.add(obj);
      return entity(obj);
    },
    getSystem: (S) => systems.find((s) => s instanceof S),
    registerSystem(S, opts = {}) {
      const s = new S();
      s.world = world;
      s.priority = opts.priority ?? 0;
      s.player = rig;
      s.input = world.input;
      s.queries = new Proxy({}, { get: () => ({ entities: new Set(), subscribe: () => () => {} }) });
      s.config = { keyboardStart: { value: true } };
      s.init?.();
      const at = systems.findIndex((o) => o.priority > s.priority);
      if (at < 0) systems.push(s);
      else systems.splice(at, 0, s);
      return world;
    },
    systems,
    /** One frame: `edges` sets this frame's select start per hand ({ right: true }); held selects stay active. */
    frame(edges = {}, delta = 1 / 60) {
      for (const hand of HANDS) {
        const start = !!edges[hand];
        select[hand].start = start;
        if (start) select[hand].active = true;
      }
      scene.updateMatrixWorld(true);
      time += delta;
      tick(delta);
      for (const s of [...systems]) s.update?.(delta, time);
      for (const hand of HANDS) select[hand].start = false;
    },
    release(hand) {
      select[hand].active = false;
    },
  };
  return world;
}

/** Point `hand`'s ray (from where it is) at a world point. */
function aim(THREE, world, hand, target) {
  const ray = world.player.raySpaces[hand];
  world.scene.updateMatrixWorld(true);
  const from = ray.getWorldPosition(new THREE.Vector3());
  const m = new THREE.Matrix4().lookAt(from, target, new THREE.Vector3(0, 1, 0));
  ray.quaternion.setFromRotationMatrix(m); // lookAt for -Z forward
}

/** Three 6 x 4 x 3 cm switches 15 cm apart on a dash at chest height, 40 cm ahead (space launch). */
function dash(THREE, world, held, opts = {}) {
  const presses = { a: [], b: [], c: [] };
  const switches = {};
  ['a', 'b', 'c'].forEach((k, i) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.03), new THREE.MeshBasicMaterial());
    mesh.position.set(-0.15 + i * 0.15, 1.0, -0.45);
    world.createTransformEntity(mesh);
    switches[k] = held.pressable(world, mesh, { name: `switch-${k}`, onPress: (hand, p) => presses[k].push({ hand, on: p.on }), ...opts });
    switches[k].mesh = mesh;
  });
  // IWSDK's ray target list: every RayInteractable (the pressables add one).
  world.scene.rayDescendants = Object.values(switches).map((s) => s.mesh);
  return { switches, presses };
}

// ---------------------------------------------------------------- pressable

test('pressable: a ray pinch at a switch fires it while the hand is within 10 cm of its neighbour', { skip }, async () => {
  const { held, THREE } = await load();
  const world = fakeWorld(THREE);
  const { switches, presses } = dash(THREE, world, held);
  // Hand 6 cm from switch A (in IWSDK the touch pointer now owns the hand); the ray points at switch B.
  world.player.indexTipSpaces.right.position.set(-0.15, 1.04, -0.42);
  world.player.gripSpaces.right.position.set(-0.13, 1.08, -0.36);
  world.player.raySpaces.right.position.set(-0.14, 1.07, -0.38);
  world.pointers.right.touch.intersection = { object: switches.a.mesh, distance: 0.05 };
  aim(THREE, world, 'right', switches.b.mesh.getWorldPosition(new THREE.Vector3()));
  world.frame({ right: true });
  assert.deepEqual(presses.b.map((p) => p.hand), ['right'], 'the aimed switch fired');
  assert.equal(presses.a.length, 0, 'the neighbour did not');
  assert.equal(presses.c.length, 0);
  // The held pinch does not press again; the next pinch does (after the cooldown).
  world.frame();
  world.release('right');
  tick(0.5);
  world.frame({ right: true });
  assert.equal(presses.b.length, 2);
});

test('pressable: a fingertip poke (IWSDK pointerdown from the touch pointer) fires once', { skip }, async () => {
  const { held, THREE } = await load();
  const world = fakeWorld(THREE);
  const { switches, presses } = dash(THREE, world, held);
  const tip = world.player.indexTipSpaces.left.getWorldPosition(new THREE.Vector3());
  switches.a.mesh.dispatchEvent({ type: 'pointerdown', pointerId: world.pointers.left.touch.id, pointerPosition: tip });
  world.frame();
  assert.deepEqual(presses.a.map((p) => p.hand), ['left']);
  // The poke bounces (the push-in moves the switch off the fingertip and back): still one press.
  tick(0.1);
  switches.a.mesh.dispatchEvent({ type: 'pointerdown', pointerId: world.pointers.left.touch.id });
  world.frame();
  assert.equal(presses.a.length, 1);
  // Push-in: the switch moved away from the fingertip and came back.
  const home = new THREE.Vector3(-0.15, 1.0, -0.45);
  tick(0.5);
  switches.a.mesh.dispatchEvent({ type: 'pointerdown', pointerId: world.pointers.left.touch.id, pointerPosition: tip });
  world.frame({}, 0.03); // the press (presses resolve after this frame's grabs, the push animates from the next frame)
  world.frame({}, 0.03);
  assert.ok(switches.a.mesh.position.distanceTo(home) > 0.002, 'pushed in');
  assert.ok(switches.a.mesh.position.z < home.z, 'away from the fingertip');
  for (let i = 0; i < 20; i++) world.frame({}, 0.03);
  assert.ok(switches.a.mesh.position.distanceTo(home) < 1e-9, 'back at rest');
});

test('pressable: one physical press is one onPress (IWSDK ray press + own ray test + near reach)', { skip }, async () => {
  const { held, THREE } = await load();
  const world = fakeWorld(THREE);
  const { switches, presses } = dash(THREE, world, held);
  world.player.indexTipSpaces.right.position.set(0, 1.03, -0.41); // within reach of B too
  world.player.raySpaces.right.position.set(0, 1.1, -0.3);
  aim(THREE, world, 'right', switches.b.mesh.getWorldPosition(new THREE.Vector3()));
  // The ray won the hand in IWSDK this time: its pointerdown arrives in the same frame as the select start.
  switches.b.mesh.dispatchEvent({ type: 'pointerdown', pointerId: world.pointers.right.ray.id });
  world.frame({ right: true });
  assert.equal(presses.b.length, 1);
  assert.equal(presses.a.length + presses.c.length, 0);
  // The ray's click / a late duplicate within the cooldown does nothing either.
  tick(0.2);
  switches.b.mesh.dispatchEvent({ type: 'pointerdown', pointerId: world.pointers.right.ray.id });
  world.frame();
  assert.equal(presses.b.length, 1);
  assert.equal(switches.b.presses, 1);
});

test('pressable: a pinch next to a switch (no ray hit) presses the nearest one', { skip }, async () => {
  const { held, THREE } = await load();
  const world = fakeWorld(THREE);
  const { presses } = dash(THREE, world, held);
  world.player.indexTipSpaces.right.position.set(0.16, 1.05, -0.44); // 3 cm above C
  world.player.raySpaces.right.position.set(0.2, 1.2, -0.3);
  world.player.raySpaces.right.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2); // pointing up
  world.frame({ right: true });
  assert.equal(presses.c.length, 1);
  assert.equal(presses.a.length + presses.b.length, 0);
});

test('pressable: toggle flips on with every press; assigning on is silent', { skip }, async () => {
  const { held, THREE } = await load();
  const world = fakeWorld(THREE);
  const { switches, presses } = dash(THREE, world, held, { toggle: true });
  const press = () => {
    switches.b.mesh.dispatchEvent({ type: 'pointerdown', pointerId: world.pointers.right.touch.id });
    world.frame();
    tick(0.5);
  };
  press();
  press();
  press();
  assert.deepEqual(presses.b.map((p) => p.on), [true, false, true]);
  switches.b.on = false;
  assert.equal(presses.b.length, 3);
  assert.equal(switches.b.press('none'), true);
  assert.equal(switches.b.on, true);
});

test('pressable: a hand holding a pickable does not press; the other hand does', { skip }, async () => {
  const { held, THREE } = await load();
  const world = fakeWorld(THREE);
  const { switches, presses } = dash(THREE, world, held);
  const sponge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, 0.06), new THREE.MeshBasicMaterial());
  sponge.position.set(0.5, 1.0, -0.5);
  world.createTransformEntity(sponge);
  const pick = held.pickable(world, sponge, { name: 'sponge', mode: 'toggle' });
  pick.pick('right');
  world.frame();
  aim(THREE, world, 'right', switches.b.mesh.getWorldPosition(new THREE.Vector3()));
  // A pinch with the ray on B (it drops the toggle tool) and a fingertip brush on A: neither presses.
  switches.a.mesh.dispatchEvent({ type: 'pointerdown', pointerId: world.pointers.right.touch.id });
  world.frame({ right: true });
  assert.equal(presses.a.length + presses.b.length, 0, 'the busy hand pressed nothing');
  // The left hand presses B.
  world.player.raySpaces.left.position.set(-0.1, 1.1, -0.2);
  aim(THREE, world, 'left', switches.b.mesh.getWorldPosition(new THREE.Vector3()));
  world.frame({ left: true });
  assert.deepEqual(presses.b.map((p) => p.hand), ['left']);
});

test('pressable: a ray press on a switch wins over a pickable lying behind it on the same ray', { skip }, async () => {
  const { held, THREE } = await load();
  const world = fakeWorld(THREE);
  const { switches, presses } = dash(THREE, world, held);
  const tool = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial());
  tool.position.set(0, 0.95, -0.7);
  world.createTransformEntity(tool);
  let picked = 0;
  held.pickable(world, tool, { name: 'wrench', onPick: () => picked++ });
  // The ray goes through switch B and on into the wrench (both hit).
  world.player.raySpaces.right.position.set(0, 1.1, -0.2);
  aim(THREE, world, 'right', switches.b.mesh.getWorldPosition(new THREE.Vector3()));
  world.scene.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  const ws = world.player.raySpaces.right;
  ray.set(ws.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(0, 0, -1).applyQuaternion(ws.getWorldQuaternion(new THREE.Quaternion())));
  assert.ok(ray.intersectObject(tool).length > 0, 'the wrench is on the ray behind the switch');
  world.frame({ right: true });
  assert.equal(presses.b.length, 1, 'the switch in front took the press');
  assert.equal(picked, 0, 'the pickable behind it was not picked');
});

test('pressable: a panel in front of the switch keeps the ray press; the switch stays unpressed', { skip }, async () => {
  const { held, THREE } = await load();
  const world = fakeWorld(THREE);
  const { switches, presses } = dash(THREE, world, held);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.3), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  panel.position.set(0, 1.05, -0.38);
  world.scene.add(panel);
  world.scene.rayDescendants.push(panel);
  world.player.raySpaces.right.position.set(0.05, 1.12, -0.2);
  aim(THREE, world, 'right', switches.b.mesh.getWorldPosition(new THREE.Vector3()));
  world.frame({ right: true });
  assert.equal(presses.b.length, 0);
});

// ---------------------------------------------------------------- lever onPull

test('lever onPull: fires once per pull in either direction, re-arms below 0.3, snaps to the end stop', { skip }, async () => {
  const { held, THREE } = await load();
  const world = fakeWorld(THREE);
  const board = new THREE.Group();
  world.createTransformEntity(board);
  const pivot = new THREE.Group();
  board.add(pivot);
  const pulls = [];
  const changes = [];
  const l = held.lever(world, pivot, { springBack: false, range: 40, onPull: (dir) => pulls.push(dir), onChange: (v) => changes.push(v) });
  l.set(-0.5);
  assert.equal(pulls.length, 0);
  l.set(-0.75); // toward the player
  assert.deepEqual(pulls, [-1]);
  assert.equal(l.value, -1, 'snapped to its end stop');
  assert.equal(l.pulled, true);
  l.set(-0.5); // still thrown: no new pull, stays at the stop
  assert.deepEqual(pulls, [-1]);
  assert.equal(l.value, -1);
  l.set(-0.2); // back past the re-arm point
  assert.equal(l.pulled, false);
  assert.ok(Math.abs(l.value + 0.2) < 1e-9);
  l.set(0.8); // away from the player
  assert.deepEqual(pulls, [-1, 1]);
  assert.equal(l.value, 1);
  l.set(0); // Start over
  assert.equal(l.pulled, false);
  assert.ok(changes.length > 0, 'onChange still reports the value');

  // springBack: release re-arms; no snap.
  const pivot2 = new THREE.Group();
  board.add(pivot2);
  const pulls2 = [];
  const l2 = held.lever(world, pivot2, { onPull: (dir) => pulls2.push(dir) });
  l2.set(0.9);
  assert.deepEqual(pulls2, [1]);
  assert.ok(Math.abs(l2.value - 0.9) < 1e-9, 'a spring-back lever follows the hand');
  l2.set(0.75);
  assert.deepEqual(pulls2, [1]);
  l2.set(0); // what release() does
  l2.set(-0.95);
  assert.deepEqual(pulls2, [1, -1]);
});

test('lever onPull: grabbing the knob and pulling it toward the player fires (haunted library)', { skip }, async () => {
  const { held, THREE } = await load();
  const world = fakeWorld(THREE);
  // A wall board 1.2 m ahead, levers tilting about X; the knob 36 cm up from the pivot (round 2 s2 layout).
  const board = new THREE.Group();
  board.position.set(0, 1.32, -1.2);
  world.createTransformEntity(board);
  const pivot = new THREE.Group();
  pivot.position.set(0, -0.12, 0.06);
  board.add(pivot);
  const knob = new THREE.Object3D();
  knob.position.set(0, 0.36, 0);
  pivot.add(knob);
  const pulls = [];
  const l = held.lever(world, pivot, { knob, range: 55, springBack: false, reach: 0.18, onPull: (dir) => pulls.push(dir) });
  world.scene.updateMatrixWorld(true);
  const grip = world.player.gripSpaces.right;
  grip.position.copy(knob.getWorldPosition(new THREE.Vector3()));
  world.frame({ right: true }); // grab
  assert.equal(l.hand, 'right');
  // Pull the hand 30 cm toward the player (and a little down, along the arc).
  for (let i = 1; i <= 10; i++) {
    grip.position.z += 0.03;
    grip.position.y -= 0.008;
    world.frame();
  }
  assert.deepEqual(pulls, [-1], 'a pull toward the player fired onPull(-1)');
  assert.equal(l.value, -1, 'and the lever stays thrown at its end stop');
  world.release('right');
  world.frame();
  assert.equal(l.hand, null);
  assert.equal(l.value, -1);
});

// ---------------------------------------------------------------- first action + game-state

test('onFirstAction: not before XR, not on a UI press, then once on a select start', { skip }, async () => {
  const { firstAction, THREE } = await load();
  const world = fakeWorld(THREE, { presenting: false });
  let fired = 0;
  firstAction.onFirstAction(world, () => fired++);
  const system = world.getSystem(firstAction.FirstActionSystem);
  assert.equal(system.priority, -0.5, 'runs after IWSDK input and grabs, before game systems');
  world.frame({ right: true });
  assert.equal(fired, 0, 'no XR session: nothing');
  firstAction.noteAction(world);
  assert.equal(fired, 0);
  world.renderer.xr.isPresenting = true;
  world.frame({ right: true }); // the trigger that entered XR
  assert.equal(fired, 0, 'input held while entering XR does not count');
  for (let i = 0; i < 30; i++) world.frame();
  // A pinch at a panel button (a UIKitML asset under the ray) does not count.
  const panel = new THREE.Group();
  panel.isUIKitMLAsset = true;
  const button = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.05));
  panel.add(button);
  world.pointers.right.ray.intersection = { object: button, distance: 1 };
  world.frame({ right: true });
  assert.equal(fired, 0, 'a menu button press is not the first action');
  world.pointers.right.ray.intersection = undefined;
  world.frame({ left: true });
  assert.equal(fired, 1);
  world.frame({ left: true });
  assert.equal(fired, 1, 'once');
});

test('onFirstAction: a fingertip press on a 3D object counts, one on a panel does not', { skip }, async () => {
  const { firstAction, THREE } = await load();
  const world = fakeWorld(THREE);
  let fired = 0;
  firstAction.onFirstAction(world, () => fired++);
  for (let i = 0; i < 30; i++) world.frame();
  const mp = world.input.xr.multiPointers.right;
  mp.activeKind = 'touch';
  world.pointers.right.touch.buttons.add(0);
  const panel = new THREE.Group();
  panel.getElementById = () => null; // a UIKit document
  const label = new THREE.Object3D();
  panel.add(label);
  world.pointers.right.touch.intersection = { object: label, distance: 0 };
  world.frame();
  assert.equal(fired, 0);
  world.pointers.right.touch.intersection = { object: new THREE.Mesh(), distance: 0 };
  world.frame();
  assert.equal(fired, 1);
});

test('game-state: the first round starts on the first trigger in XR and resets before the action applies', { skip }, async () => {
  const { gameState, events, firstAction, THREE } = await load();
  const { game, GameStateSystem } = gameState;
  const world = fakeWorld(THREE, { presenting: false });
  world.registerSystem(GameStateSystem);
  assert.ok(world.getSystem(firstAction.FirstActionSystem), 'game-state registers the first-action system');
  const order = [];
  events.on('reset', () => order.push('reset'));
  for (let i = 0; i < 5; i++) world.frame({ right: true });
  assert.equal(game.phase, 'ready', 'never before the XR session');
  world.renderer.xr.isPresenting = true;
  world.visibilityState.value = 'visible';
  for (let i = 0; i < 30; i++) world.frame();
  assert.equal(game.phase, 'ready', 'never by itself');
  assert.equal(game.waitingForFirstAction, true);
  // A consumer system after game-state (the blaster) reads the same trigger: the round is already reset and playing.
  class Consumer {
    update() {
      if (world.select.right.start) order.push(game.playing ? 'shot-in-round' : 'shot-before-round');
    }
  }
  world.registerSystem(Consumer);
  world.frame({ right: true });
  assert.equal(game.phase, 'playing');
  assert.deepEqual(order, ['reset', 'shot-in-round']);
  assert.equal(game.waitingForFirstAction, false);
  // Later rounds start with Play again, not with another action.
  game.end('time');
  world.frame();
  world.frame({ right: true });
  assert.equal(game.phase, 'over');
});

test('game-state: startOnFirstAction(false) waits for Start; a pressable press also starts a waiting round', { skip }, async () => {
  {
    const { gameState, THREE } = await load();
    const world = fakeWorld(THREE);
    gameState.game.startOnFirstAction(false);
    world.registerSystem(gameState.GameStateSystem);
    for (let i = 0; i < 30; i++) world.frame();
    world.frame({ right: true });
    assert.equal(gameState.game.phase, 'ready');
    gameState.game.start();
    world.frame();
    assert.equal(gameState.game.phase, 'playing');
  }
  {
    // A poke on a pressable switch (no select edge) is a first action too, and the switch's onPress sees the round.
    const { gameState, held, THREE } = await load();
    const world = fakeWorld(THREE);
    world.registerSystem(gameState.GameStateSystem);
    for (let i = 0; i < 30; i++) world.frame();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.03));
    world.createTransformEntity(mesh);
    const seen = [];
    held.pressable(world, mesh, { name: 'switch-1', onPress: () => seen.push(gameState.game.phase) });
    mesh.dispatchEvent({ type: 'pointerdown', pointerId: world.pointers.right.touch.id });
    world.frame();
    assert.deepEqual(seen, ['playing']);
  }
});

// ---------------------------------------------------------------- panel placement

async function panelWorld() {
  const { panel, THREE } = await load();
  const world = fakeWorld(THREE, { presenting: false });
  /** Past the placement delay (panels are placed about a second after they appear). */
  world.settle = () => world.frame({}, 1.1);
  return { panel, THREE, world };
}

/** Yaw (left positive) and pitch in degrees of a panel seen from the camera at (0, 1.6, 0) facing -Z. */
function angles(object) {
  const p = object.position;
  const d = Math.hypot(p.x, p.z);
  return { yaw: (Math.atan2(-p.x, -p.z) * 180) / Math.PI, pitch: (Math.atan2(p.y - 1.6, d) * 180) / Math.PI, d };
}

test('panel: a panel in the middle of the start view moves low and aside on its first frame (one note)', { skip }, async () => {
  const { panel, THREE, world } = await panelWorld();
  const notes = [];
  const info = console.info;
  console.info = (m) => notes.push(String(m));
  try {
    // haunted library s2: 15 degrees left, 11 degrees below the eyes, 1.3 m.
    const ui = await panel.createPanel(world, { title: 'Haunted Library Escape', at: [-0.35, 1.35, -1.25], follow: true, rows: [{ text: 'status', value: 'Ready' }] });
    const before = angles(ui.object);
    assert.ok(Math.abs(before.yaw) < 20 && Math.abs(before.pitch) < 12, 'starts in the centre');
    world.frame({}, 0.5);
    assert.ok(ui.object.position.distanceTo(new THREE.Vector3(-0.35, 1.35, -1.25)) < 1e-9, 'placed only once the scene has settled');
    world.frame({}, 0.6);
    const after = angles(ui.object);
    assert.ok(Math.abs(after.yaw) >= 20 || after.pitch <= -12, `out of the central cone: yaw ${after.yaw.toFixed(1)}, pitch ${after.pitch.toFixed(1)}`);
    assert.ok(after.yaw > 0, 'kept the side it leaned to (left)');
    assert.ok(after.pitch < -12 && after.pitch > -40, 'below the eyes, still in view');
    assert.ok(ui.object.rotation.x !== 0 || ui.object.quaternion.x !== 0, 'tilted toward the eyes');
    world.frame();
    world.frame();
    assert.equal(notes.filter((n) => n.includes('Haunted Library Escape')).length, 1, 'one console note');
  } finally {
    console.info = info;
  }
});

test('panel: a side spot is kept; place: exact keeps a central spot; the default spot is low and aside', { skip }, async () => {
  const { panel, world } = await panelWorld();
  const info = console.info;
  console.info = () => {};
  try {
    const side = await panel.createPanel(world, { title: 'Side', at: [-0.9, 1.4, -1.2], rows: [] });
    const exact = await panel.createPanel(world, { title: 'Sign', at: [0, 1.5, -1.5], place: 'exact', turn: false, rows: [] });
    const fixed = await panel.createPanel(world, { title: 'Fixed', at: [0.1, 1.5, -1.4], turn: false, rows: [] });
    const sideAt = side.object.position.clone();
    const exactAt = exact.object.position.clone();
    world.settle();
    assert.ok(side.object.position.distanceTo(sideAt) < 1e-9, 'side spot kept');
    assert.ok(exact.object.position.distanceTo(exactAt) < 1e-9, "place: 'exact' kept");
    const f = angles(fixed.object);
    assert.ok(f.yaw <= -20 && f.pitch <= -12, `a fixed (turn: false) panel in the centre moves too, to the side it leaned to (yaw ${f.yaw.toFixed(1)})`);
    // A panel created without `at` now avoids the other two: v95 had to go low and centred (its 30 degree side spots
    // covered Side and sat on Fixed); v96's spots are 65 degrees out, so it takes one that covers neither.
    const late = await panel.createPanel(world, { title: 'Late', rows: [] });
    world.settle();
    const l = angles(late.object);
    const sep = (o) => Math.abs(angles(o).yaw - l.yaw);
    assert.ok(Math.abs(l.yaw) >= 20 || l.pitch < -25, `the third panel is out of the central cone: yaw ${l.yaw.toFixed(1)} pitch ${l.pitch.toFixed(1)}`);
    assert.ok(sep(side.object) > 20 && sep(fixed.object) > 20, `and covers neither of the other two: yaw ${l.yaw.toFixed(1)}`);
  } finally {
    console.info = info;
  }
});

test('panel: a central panel stays when every spot aside is taken (panels both sides, props in front below)', { skip }, async () => {
  const { panel, THREE, world } = await panelWorld();
  const notes = [];
  const info = console.info;
  console.info = (m) => notes.push(String(m));
  try {
    // Every spot aside taken: panels on both sides (v96 tries 65, 80, 45 and 30 degrees out on each side, so eight
    // panels; v95's layout from tests/e2e/input.e2e.mjs had one each side at 30-40 degrees), and a brush lying on the
    // table in front of the low spot.
    for (const [x, z] of [[-1.09, -0.51], [1.09, -0.51], [-0.98, -0.17], [0.98, -0.17], [-0.85, -0.85], [0.85, -0.85], [-0.55, -0.95], [0.55, -0.95]]) await panel.createPanel(world, { title: 'Side', at: [x, 1.15, z], rows: [] });
    const brush = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.25), new THREE.MeshBasicMaterial());
    brush.position.set(0.0, 0.62, -0.85);
    world.scene.add(brush);
    world.scene.touchDescendants = [brush]; // a pickable is a poke target
    world.settle();
    const ticker = await panel.createPanel(world, { title: 'Timer', at: [-0.1, 1.75, -1.4], rows: [] });
    const at = ticker.object.position.clone();
    world.settle();
    assert.ok(ticker.object.position.distanceTo(at) < 1e-9, 'kept where the app put it');
    assert.equal(notes.filter((n) => n.includes('"Timer"') && n.includes('so it stays')).length, 1);
  } finally {
    console.info = info;
  }
});

test('panel: the default spot (no at) is low and to the side, tilted toward the eyes; two default panels split', { skip }, async () => {
  const { panel, world } = await panelWorld();
  const info = console.info;
  console.info = () => {};
  try {
    const auto = await panel.createPanel(world, { title: 'Default', rows: [] });
    const second = await panel.createPanel(world, { title: 'Second', rows: [] });
    world.settle();
    const a = angles(auto.object);
    assert.ok(a.yaw > 20 && a.pitch < -15 && a.d > 0.8 && a.d < 1.3, `default: low left, yaw ${a.yaw.toFixed(1)} pitch ${a.pitch.toFixed(1)} d ${a.d.toFixed(2)}`);
    const b = angles(second.object);
    assert.ok(b.yaw < -20 && b.pitch < -15, `the second default panel goes to the other side: yaw ${b.yaw.toFixed(1)}`);
  } finally {
    console.info = info;
  }
});

// ---------------------------------------------------------------- check warnings

const SCAFFOLD_VITE = `import { iwsdkDev } from '@iwsdk/vite-plugin-dev';
import { defineConfig } from 'vite';

export default defineConfig({ plugins: [iwsdkDev()] });
`;

function project(starter = 'sandbox') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iwsdk-blocks-v95-'));
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  };
  write('package.json', JSON.stringify({ name: 'app', type: 'module' }));
  write('iwsdk.config.json', JSON.stringify({ version: 'iwsdk.project.v1', scene: './public/scenes/main.iwsdk.scene.json', world: { xr: { mode: 'vr' } } }));
  write('public/scenes/main.iwsdk.scene.json', JSON.stringify({ version: 'iwsdk.scene.v1', units: 'meters', components: {}, resources: {}, nodes: [] }));
  write('src/index.ts', "import { World } from '@iwsdk/core';\nWorld.create(document.body, {});\n");
  write('src/components.ts', "import { defineComponents } from '@iwsdk/core';\nexport default defineComponents([]);\n");
  write('src/assets.ts', "import { defineAssets } from '@iwsdk/core';\nexport default defineAssets({});\n");
  write('vite.config.ts', SCAFFOLD_VITE);
  if (starter) spawnSync(process.execPath, [CLI, 'use', starter, '--dir', dir], { encoding: 'utf8' });
  return dir;
}
const check = (dir) => spawnSync(process.execPath, [CLI, 'check', '--dir', dir], { encoding: 'utf8' }).stdout;
const POKE = /WARN src\/\S+:\d+: a 3D button or switch with PokeInteractable reacts to Pressed/;
const LEVER = /WARN src\/\S+:\d+: this lever acts only when its value passes a threshold on one side/;

// Excerpts of the round-2 apps (space launch s1 buildSwitch + CockpitSystem, haunted library s2 levers).
const SPACE_LAUNCH = `import { createSystem, Group, Pressed, PokeInteractable, RayInteractable, type World } from '@iwsdk/core';
import { CockpitSwitch } from './cockpit-components.js';
export class CockpitSystem extends createSystem({ switches: { required: [CockpitSwitch, Pressed] } }) {}
export function buildSwitch(world: World, index: number): void {
  const group = new Group();
  const entity = world.createTransformEntity(group);
  entity.addComponent(RayInteractable);
  entity.addComponent(PokeInteractable);
  entity.addComponent(CockpitSwitch, { index });
  group.addEventListener('pointerdown', () => flipSwitch(index));
}
`;
const HAUNTED = `import { Group, type World } from '@iwsdk/core';
import { lever } from './blocks/held/held.js';
export function levers(world: World, pullLever: (i: number) => void): void {
  const leverPulled = [false, false, false];
  [0, 1, 2].forEach((i) => {
    const pivot = new Group();
    lever(world, pivot, {
      name: \`lever-\${i}\`, axis: 'x', range: 55, springBack: false, reach: 0.18,
      onChange: (v) => { if (v > 0.65 && !leverPulled[i]) pullLever(i); },
    });
  });
}
`;

test('check warns on hand-wired poke switches and one-sided lever thresholds (round-2 code)', () => {
  const dir = project('sandbox');
  fs.writeFileSync(path.join(dir, 'src/cockpit.ts'), SPACE_LAUNCH);
  fs.writeFileSync(path.join(dir, 'src/levers.ts'), HAUNTED);
  const out = check(dir);
  assert.match(out, /WARN src\/cockpit\.ts:8: a 3D button or switch with PokeInteractable reacts to Pressed \/ 'pointerdown' itself.*pressable\(world, obj/);
  assert.match(out, /WARN src\/levers\.ts:7: this lever acts only when its value passes a threshold on one side \(v > 0\.65\).*onPull/);
  // The fixes clear them: pressable() for the switch, onPull (or Math.abs) for the lever.
  fs.writeFileSync(path.join(dir, 'src/cockpit.ts'), SPACE_LAUNCH.replace("group.addEventListener('pointerdown', () => flipSwitch(index));", "pressable(world, group, { onPress: () => flipSwitch(index) });"));
  fs.writeFileSync(path.join(dir, 'src/levers.ts'), HAUNTED.replace('onChange: (v) => { if (v > 0.65 && !leverPulled[i]) pullLever(i); },', 'onPull: () => pullLever(i),'));
  const fixed = check(dir);
  assert.doesNotMatch(fixed, POKE);
  assert.doesNotMatch(fixed, LEVER);
  // A throttle that only reads the value (space launch: 'moving' at 0.3) and a Math.abs test are fine.
  fs.writeFileSync(path.join(dir, 'src/levers.ts'), HAUNTED.replace('v > 0.65', 'v > 0.3'));
  assert.doesNotMatch(check(dir), LEVER);
  fs.writeFileSync(path.join(dir, 'src/levers.ts'), HAUNTED.replace('v > 0.65', 'Math.abs(v) > 0.65'));
  assert.doesNotMatch(check(dir), LEVER);
  // No XR session at all (offer 'none', the browser configurator): the poke rule does not apply.
  fs.writeFileSync(path.join(dir, 'src/cockpit.ts'), SPACE_LAUNCH);
  const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'iwsdk.config.json'), 'utf8'));
  cfg.world.xr.offer = 'none';
  fs.writeFileSync(path.join(dir, 'iwsdk.config.json'), JSON.stringify(cfg));
  assert.doesNotMatch(check(dir), POKE);
});

test('check: the actual round-2 apps trigger the warnings', { skip: fs.existsSync('/tmp/k95apps/space_launch_s1/src/game.ts') ? false : 'round-2 apps not present' }, () => {
  const dir = project('sandbox');
  fs.copyFileSync('/tmp/k95apps/space_launch_s1/src/game.ts', path.join(dir, 'src/space-launch.ts'));
  fs.copyFileSync('/tmp/k95apps/haunted_library_s2/src/game.ts', path.join(dir, 'src/haunted.ts'));
  const out = check(dir);
  assert.match(out, /WARN src\/space-launch\.ts:253: a 3D button or switch with PokeInteractable/);
  assert.match(out, /WARN src\/haunted\.ts:181: this lever acts only when its value passes a threshold on one side \(v > 0\.65\)/);
  assert.doesNotMatch(out, /WARN src\/space-launch\.ts:\d+: this lever acts only/, 'the throttle lever (moving at 0.3) is fine');
});

test('check: kit blocks and starters do not trigger the new warnings', () => {
  for (const starter of ['sandbox', 'arcade-targets', 'ball-toss', 'mr-room-game', 'browser-configurator', 'physics-toybox', 'showroom', 'spatial-dashboard', 'media-room', 'ar-placement']) {
    const dir = project(starter);
    spawnSync(process.execPath, [CLI, 'add', 'held', 'panel', '--dir', dir], { encoding: 'utf8' });
    const out = check(dir);
    assert.doesNotMatch(out, POKE, starter);
    assert.doesNotMatch(out, LEVER, starter);
  }
});

after(() => {
  performance.now = realNow;
});
