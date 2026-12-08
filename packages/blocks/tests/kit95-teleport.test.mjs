/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Kit v95, fix 4: teleport with hands (Muse round 2 coral reef: "I move by pointing and teleporting", but with hands
// on a Quest teleport was impossible: IWSDK teleports a hand only in its micro-gesture mode).
//
// Runs the real kit HandTeleportSystem (and the real held block for the tool / lever hooks) bundled for Node with
// '@iwsdk/core' aliased to tests/helpers/iwsdk-core-shim.mjs, on a fake world whose fake locomotor answers hit tests
// with IWSDK's own parabola (sampleParabolicCurve) against a floor at y = 0, one frame late like its worker.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { BLOCKS_SRC, ROOT, loadEsbuild } from './helpers/blocks-runtime.mjs';

const skip = loadEsbuild() ? false : 'esbuild/three not installed: run `npm install` in packages/blocks';
const KIT = path.join(BLOCKS_SRC, 'kit/files/src/blocks/kit');
const HELD = path.join(BLOCKS_SRC, 'held/files/src/blocks/held/held.ts');
const SHIM = path.join(ROOT, 'tests/helpers/iwsdk-core-shim.mjs');
const DT = 1 / 72;

let cached = null;
/** Bundle kit/hand-teleport + kit/hands + kit/events + held for Node. */
async function load() {
  if (cached) return cached;
  const esbuild = loadEsbuild();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit95-teleport-'));
  // The shared shim plus component stand-ins for any other '@iwsdk/core' name these sources import (held.ts grows).
  const shim = await import(pathToFileURL(SHIM).href);
  const wanted = new Set();
  for (const file of [HELD, ...fs.readdirSync(KIT).map((f) => path.join(KIT, f))]) {
    const text = fs.readFileSync(file, 'utf8');
    for (const m of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*'@iwsdk\/core'/g)) {
      for (const part of m[1].split(',')) {
        const name = part.trim();
        if (name && !name.startsWith('type ')) wanted.add(name.split(/\s+as\s+/)[0].trim());
      }
    }
  }
  const extra = [...wanted].filter((n) => !(n in shim));
  fs.writeFileSync(
    path.join(dir, 'core.mjs'),
    `export * from ${JSON.stringify(SHIM)};\n${extra.map((n) => `export const ${n} = { name: '${n}', toString: () => '${n}' };`).join('\n')}\n`,
  );
  // Lay the sources out as in an app (src/blocks/kit, src/blocks/held) so held's '../kit/hands.js' is the same
  // module instance the teleport system reads.
  const blocks = path.join(dir, 'src/blocks');
  fs.cpSync(KIT, path.join(blocks, 'kit'), { recursive: true });
  fs.mkdirSync(path.join(blocks, 'held'), { recursive: true });
  fs.copyFileSync(HELD, path.join(blocks, 'held/held.ts'));
  const entry = path.join(dir, 'entry.ts');
  fs.writeFileSync(
    entry,
    [
      "export * from './src/blocks/kit/hand-teleport.js';",
      "export * from './src/blocks/kit/hands.js';",
      "export { on } from './src/blocks/kit/events.js';",
      "export { holdTool, lever, HeldSystem } from './src/blocks/held/held.js';",
      "export { LocomotionSystem } from '@iwsdk/core';",
      // One three.js instance for the test's objects and the bundled sources.
      "export * as core from '@iwsdk/core';",
    ].join('\n'),
  );
  const out = path.join(dir, 'bundle.mjs');
  await esbuild.build({
    entryPoints: [entry],
    outfile: out,
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node20',
    logLevel: 'silent',
    alias: { '@iwsdk/core': path.join(dir, 'core.mjs') },
    nodePaths: [path.join(ROOT, 'node_modules')],
  });
  const mod = await import(pathToFileURL(out).href);
  cached = { mod, three: mod.core };
  return cached;
}

/**
 * IWSDK's sampleParabolicCurve (@iwsdk/locomotor physics/math-utils.js), verbatim: the curve the locomotor's
 * parabolic hit test follows for a requestHitTest(origin, direction).
 */
function sampleParabolicCurve(start, direction, minY, gravity, points) {
  const a = 0.5 * gravity;
  const b = direction.y;
  const c = start.y - minY;
  const discriminant = Math.max(0, b * b - 4 * a * c);
  const tEnd = (-b + Math.sqrt(discriminant)) / (2 * a);
  for (let i = 0; i < points.length; i++) {
    const t = (i / (points.length - 1)) * tEnd;
    points[i].set(start.x + direction.x * t, start.y + direction.y * t + 0.5 * gravity * t * t, start.z + direction.z * t);
  }
}

/** A Locomotor stand-in: parabolic hit test on a floor (y = 0) or a wall, answered one frame late (worker). */
class FakeLocomotor {
  constructor(three) {
    this.three = three;
    this.hitTestTarget = new three.Object3D();
    this.hitTestTarget.visible = false;
    this.hitTestNormal = new three.Vector3();
    this.position = new three.Vector3();
    this.teleports = [];
    this.requests = 0;
    this.surface = 'floor';
    this.pending = null;
    this.ready = true;
  }
  isInitialized() {
    return this.ready;
  }
  requestHitTest(origin, direction) {
    this.requests++;
    const previous = this.pending;
    this.pending = { origin: origin.clone(), direction: direction.clone() };
    if (previous) this.answer(previous);
  }
  answer({ origin, direction }) {
    const { Vector3 } = this.three;
    const points = Array.from({ length: 40 }, () => new Vector3());
    sampleParabolicCurve(origin, direction, -5, -0.4, points);
    const target = this.hitTestTarget;
    target.visible = false;
    for (let i = 0; i < points.length - 1; i++) {
      const [p, q] = [points[i], points[i + 1]];
      if (this.surface === 'wall' && p.z > -1 && q.z <= -1) {
        // A wall facing the player at z = -1.
        target.position.lerpVectors(p, q, (p.z + 1) / (p.z - q.z));
        this.hitTestNormal.set(0, 0, 1);
        target.visible = true;
        break;
      }
      if (p.y > 0 && q.y <= 0) {
        target.position.lerpVectors(p, q, p.y / (p.y - q.y));
        this.hitTestNormal.set(0, 1, 0);
        target.visible = true;
        break;
      }
    }
    if (target.visible) target.lookAt(target.position.clone().add(this.hitTestNormal));
  }
  teleport(position) {
    this.teleports.push(position.clone());
    this.position.copy(position);
  }
}

/** A world with a player rig, hand rays, select states, pointers and a LocomotionSystem with a fake locomotor. */
function makeWorld({ mod, three }) {
  const { Group, Vector3 } = three;
  const scene = new Group();
  const player = new Group();
  scene.add(player);
  const raySpaces = { left: new Group(), right: new Group() };
  const gripSpaces = { left: new Group(), right: new Group() };
  player.add(raySpaces.left, raySpaces.right, gripSpaces.left, gripSpaces.right);
  const select = { left: { start: false, end: false, active: false }, right: { start: false, end: false, active: false } };
  const pointer = () => ({ busy: false, kind: null, getRayBusy() { return this.busy; }, getActiveKind() { return this.kind; } });
  const pointers = { left: pointer(), right: pointer() };
  const mode = { left: 'hand', right: 'hand' };
  const locomotor = new FakeLocomotor(three);
  const loco = { locomotor, microGestureControlsEnabled: false, isPaused: false, config: { rayGravity: { value: -0.4 } } };
  const systems = new Map([[mod.LocomotionSystem, loco]]);
  const camera = new three.PerspectiveCamera();
  player.add(camera);
  const world = {
    scene,
    player,
    camera,
    renderer: { xr: { isPresenting: true, getSession: () => null } },
    input: {
      xr: {
        getSelectState: (h) => select[h],
        isPrimary: (type, h) => mode[h] === type,
        getPrimaryInputSource: (h) => (mode[h] === 'hand' ? { hand: {} } : {}),
        gamepads: { left: undefined, right: undefined },
        multiPointers: pointers,
      },
    },
    getSystem: (S) => systems.get(S),
    registerSystem(S) {
      const s = new S();
      s.world = world;
      s.init?.();
      systems.set(S, s);
      return world;
    },
  };
  Object.assign(player, { raySpaces, gripSpaces });
  const teleport = new mod.HandTeleportSystem();
  teleport.world = world;
  teleport.init();
  /** Point a hand's ray from `from` at `at` (raySpaces point along local -Z). */
  const aim = (hand, from, at) => {
    const space = raySpaces[hand];
    space.position.set(...from);
    space.lookAt(new Vector3(...at)); // Object3D.lookAt points +Z at the target ...
    space.rotateY(Math.PI); // ... and the ray points -Z
    space.updateMatrixWorld(true);
    gripSpaces[hand].position.set(...from);
    gripSpaces[hand].updateMatrixWorld(true);
  };
  /** One frame: hold systems first as registerBlocks orders them (kit before held). */
  const frame = () => {
    teleport.update(DT);
    world.getSystem(mod.HeldSystem)?.update(DT);
    for (const h of ['left', 'right']) {
      select[h].start = false;
      select[h].end = false;
    }
  };
  const frames = (n) => {
    for (let i = 0; i < n; i++) frame();
  };
  /** A pinch held for `seconds` (as frames), then let go; `during(i)` runs before frame i of the hold. */
  const pinch = (hand, seconds, during) => {
    const n = Math.max(1, Math.round(seconds / DT));
    for (let i = 0; i < n; i++) {
      during?.(i);
      if (i === 0) select[hand].start = true;
      select[hand].active = true;
      frame();
    }
    select[hand].active = false;
    select[hand].end = true;
    frame();
  };
  const state = () => globalThis.__iwsdkBlocks.handTeleport.state;
  return { world, teleport, locomotor, loco, select, pointers, mode, aim, frame, frames, pinch, state, systems };
}

const HAND = [0.2, 1.3, -0.2];
/** Level ray from 1.3 m: IWSDK's parabola (gravity -0.4) lands 2.55 m ahead. */
const AHEAD = [0.2, 1.3, -3.2];
const LANDING_Z = -0.2 - Math.sqrt(1.3 / 0.2);

test('pinch, hold, release teleports to the arc landing in front of the hand; the arc shows only after the hold', { skip }, async () => {
  const lib = await load();
  const t = makeWorld(lib);
  t.aim('right', HAND, AHEAD);
  const events = [];
  const off = lib.mod.on('teleport', (e) => events.push(e));
  const seen = [];
  t.pinch('right', 0.5, (i) => seen.push({ i, ...t.state() }));
  off();
  // A quarter second of plain pinch first (a tap on something never shows an arc), then the arc and the ring.
  assert.equal(seen.find((s) => s.i === 10).arcVisible, false);
  const aiming = seen.filter((s) => s.phase === 'aiming');
  assert.ok(aiming.length > 5, 'aimed for the rest of the hold');
  const last = aiming[aiming.length - 1];
  assert.ok(last.arcVisible && last.ringVisible && last.valid);
  assert.equal(t.locomotor.teleports.length, 1, 'one teleport on release');
  const to = t.locomotor.teleports[0];
  // In front of the hand (-Z), where IWSDK's own parabola meets the floor: the hit test got IWSDK's ray direction.
  assert.ok(Math.abs(to.x - 0.2) < 1e-3 && Math.abs(to.y) < 1e-3 && Math.abs(to.z - LANDING_Z) < 0.02, JSON.stringify(to));
  assert.ok(t.world.player.position.distanceTo(to) < 1e-6, 'the rig moved this frame');
  assert.equal(t.state().count, 1);
  assert.equal(t.state().arcVisible, false, 'the arc hides after the teleport');
  assert.equal(events.length, 1);
  assert.equal(events[0].hand, 'right');
  assert.ok(events[0].to.distanceTo(to) < 1e-6 && events[0].from.length() < 1e-6);
});

test('the drawn arc is the hit-test parabola and ends on the landing ring', { skip }, async () => {
  const { mod, three } = await load();
  const { Vector3 } = three;
  const origin = new Vector3(0.1, 1.4, 0);
  const forward = new Vector3(0.3, -0.4, -1).normalize();
  const ours = mod.sampleArc(origin, forward, 0, -0.4, Array.from({ length: 20 }, () => new Vector3()));
  // IWSDK's curve for the +Z axis it passes (getWorldDirection), sampled to the floor.
  const theirs = Array.from({ length: 20 }, () => new Vector3());
  sampleParabolicCurve(origin, forward.clone().negate(), 0, -0.4, theirs);
  for (let i = 0; i < 20; i++) assert.ok(ours[i].distanceTo(theirs[i]) < 1e-9, `point ${i}`);
  assert.ok(Math.abs(ours[19].y) < 1e-9 && ours[19].z < origin.z, 'ends on the floor ahead');
});

test('a quick pinch (tap) never teleports', { skip }, async () => {
  const lib = await load();
  const t = makeWorld(lib);
  t.aim('right', HAND, AHEAD);
  t.pinch('right', 0.12);
  assert.equal(t.locomotor.teleports.length, 0);
  assert.equal(t.state().blocked, 'tap');
  // The same aim held long enough does.
  t.pinch('right', 0.45);
  assert.equal(t.locomotor.teleports.length, 1);
});

test('a pinch with the ray on an interactable never teleports, and the ray landing on one cancels the aim', { skip }, async () => {
  const lib = await load();
  const t = makeWorld(lib);
  t.aim('right', HAND, AHEAD);
  t.pointers.right.busy = true; // a panel button, a RayInteractable prop, a held.pressable
  t.pinch('right', 0.6);
  assert.equal(t.locomotor.teleports.length, 0);
  assert.equal(t.state().blocked, 'ray-busy');
  assert.equal(t.locomotor.requests, 0, 'no hit test for a press');
  // Busy at the start only: the pinch stays the button's even after the ray leaves it.
  t.pinch('right', 0.6, (i) => (t.pointers.right.busy = i < 3));
  assert.equal(t.locomotor.teleports.length, 0);
  // Aiming, then the ray sweeps onto a panel: cancelled, the arc hides, letting go does nothing.
  let hidden = false;
  t.pinch('right', 0.7, (i) => {
    t.pointers.right.busy = i >= 30;
    if (i === 32) hidden = !t.state().arcVisible;
  });
  assert.ok(hidden, 'the arc hid when the ray reached the panel');
  assert.equal(t.locomotor.teleports.length, 0);
  t.pointers.right.busy = false;
  // A hand at a grab or poke target (near pointers active) does not teleport either.
  for (const kind of ['grab', 'touch']) {
    t.pointers.right.kind = kind;
    t.pinch('right', 0.6);
    assert.equal(t.state().blocked, `near-${kind}`);
  }
  t.pointers.right.kind = null;
  assert.equal(t.locomotor.teleports.length, 0);
  t.pinch('right', 0.6);
  assert.equal(t.locomotor.teleports.length, 1, 'free again');
});

test('a hand holding a tool (held.holdTool) never teleports; once it lets go it does', { skip }, async () => {
  const lib = await load();
  const { Mesh, BoxGeometry, MeshBasicMaterial } = lib.three;
  const t = makeWorld(lib);
  t.aim('right', HAND, AHEAD);
  const hammer = new Mesh(new BoxGeometry(0.04, 0.3, 0.04), new MeshBasicMaterial());
  t.world.scene.add(hammer);
  const tool = lib.mod.holdTool(t.world, hammer, { hand: 'right' });
  t.pinch('right', 0.6);
  assert.equal(t.locomotor.teleports.length, 0);
  assert.equal(t.state().blocked, 'hand-busy');
  // The other hand is free to move.
  t.aim('left', [-0.2, 1.3, -0.2], [-0.2, 1.3, -3.2]);
  t.pinch('left', 0.6);
  assert.equal(t.locomotor.teleports.length, 1);
  assert.equal(t.state().last.hand, 'left');
  // Moving the tool to the other hand moves the claim; dropping it frees the hand.
  tool.setHand('left');
  t.pinch('left', 0.6);
  t.pinch('right', 0.6);
  assert.equal(t.locomotor.teleports.length, 2);
  assert.equal(t.state().last.hand, 'right');
  tool.release();
  t.pinch('left', 0.6);
  assert.equal(t.locomotor.teleports.length, 3);
});

test('a pinch that grabs a held.lever by its ray, or that a block marks used, does not teleport', { skip }, async () => {
  const lib = await load();
  const { Group } = lib.three;
  const t = makeWorld(lib);
  // A lever knob 1 m down the hand ray: held grabs it on the pinch (ray within 8 cm of the knob).
  t.aim('right', HAND, [0.2, 0.95, -1.4]);
  const pivot = new Group();
  pivot.position.set(0.2, 0.75, -1.15);
  t.world.scene.add(pivot);
  const handle = lib.mod.lever(t.world, pivot, { length: 0.25 });
  t.world.scene.updateMatrixWorld(true);
  let grabbed = false;
  t.pinch('right', 0.6, () => (grabbed ||= handle.hand === 'right'));
  assert.ok(grabbed, 'the lever took the pinch');
  assert.equal(t.locomotor.teleports.length, 0);
  assert.equal(t.state().blocked, 'pinch-used');
  // Any block can mark a pinch as its own (kit/hands.ts usePinch), even after the arc showed.
  t.aim('right', HAND, AHEAD);
  t.pinch('right', 0.6, (i) => i === 25 && lib.mod.usePinch('right'));
  assert.equal(t.locomotor.teleports.length, 0);
  t.pinch('right', 0.6);
  assert.equal(t.locomotor.teleports.length, 1, 'the next pinch is free again');
});

test('a wall (or no hit) shows a red arc and never teleports', { skip }, async () => {
  const lib = await load();
  const t = makeWorld(lib);
  t.aim('right', HAND, AHEAD);
  t.locomotor.surface = 'wall';
  let red = null;
  t.pinch('right', 0.6, (i) => i === 40 && (red = t.state()));
  assert.equal(red.phase, 'aiming');
  assert.equal(red.valid, false);
  assert.ok(red.ringVisible && red.target && Math.abs(red.target.z + 1) < 1e-6, 'the ring sits on the wall');
  assert.equal(t.locomotor.teleports.length, 0);
  assert.equal(t.state().blocked, 'invalid');
  // Pointing at the sky over the void: nothing to land on.
  t.locomotor.surface = 'floor';
  t.aim('right', HAND, [0.2, 5, -1]);
  t.locomotor.hitTestTarget.position.set(0, 0, -50);
  t.locomotor.answer = function () { this.hitTestTarget.visible = false; };
  t.pinch('right', 0.6);
  assert.equal(t.locomotor.teleports.length, 0);
});

test('something solid right at the hand takes the pinch (a grab attempt), not the teleport', { skip }, async () => {
  const lib = await load();
  const { Mesh, SphereGeometry, MeshStandardMaterial, MeshBasicMaterial, Sprite, SpriteMaterial } = lib.three;
  const t = makeWorld(lib);
  t.aim('right', HAND, AHEAD);
  // A text sprite (popText) on the ray: Sprite.raycast needs the camera; sprites never block.
  const label = new Sprite(new SpriteMaterial());
  label.position.set(0.2, 1.3, -0.4);
  label.scale.setScalar(0.1);
  t.world.scene.add(label);
  const pearl = new Mesh(new SphereGeometry(0.05), new MeshStandardMaterial());
  pearl.position.set(0.2, 1.3, -0.45);
  t.world.scene.add(pearl);
  t.world.scene.updateMatrixWorld(true);
  t.pinch('right', 0.6);
  assert.equal(t.state().blocked, 'in-reach');
  // Invisible helpers and faint effects do not count.
  pearl.visible = false;
  t.pinch('right', 0.6);
  assert.equal(t.locomotor.teleports.length, 1);
  pearl.visible = true;
  pearl.material = new MeshBasicMaterial({ transparent: true, opacity: 0.2, depthWrite: false });
  t.pinch('right', 0.6);
  assert.equal(t.locomotor.teleports.length, 2);
  // Farther than reach: a pearl 1.5 m away on the floor path does not block.
  pearl.material = new MeshStandardMaterial();
  pearl.position.set(0.2, 1.3, -1.7);
  t.world.scene.updateMatrixWorld(true);
  t.pinch('right', 0.6);
  assert.equal(t.locomotor.teleports.length, 3);
});

test('controllers are left to IWSDK (thumbstick teleport): a trigger pull never hand-teleports', { skip }, async () => {
  const lib = await load();
  const t = makeWorld(lib);
  t.aim('right', HAND, AHEAD);
  t.mode.right = 'controller';
  t.pinch('right', 0.8);
  assert.equal(t.locomotor.teleports.length, 0);
  assert.equal(t.locomotor.requests, 0);
  assert.equal(t.state().blocked, 'not-hand');
  // While IWSDK's controller teleport aims, hand pinches wait (one owner for the locomotor's hit test).
  t.mode.right = 'hand';
  t.loco.teleportSystem = { teleportWasActive: true };
  t.pinch('right', 0.8);
  assert.equal(t.locomotor.requests, 0);
  // IWSDK's micro-gesture mode owns the hand teleport too.
  t.loco.teleportSystem = { teleportWasActive: false };
  t.loco.microGestureControlsEnabled = true;
  t.pinch('right', 0.8);
  assert.equal(t.locomotor.requests, 0);
  assert.equal(t.locomotor.teleports.length, 0);
});

test('with locomotion off, not ready, paused (ride, climb) or disabled the system idles', { skip }, async () => {
  const lib = await load();
  const t = makeWorld(lib);
  t.aim('right', HAND, AHEAD);
  const cases = [
    ['locomotion off', () => t.systems.delete(lib.mod.LocomotionSystem), () => t.systems.set(lib.mod.LocomotionSystem, t.loco)],
    ['locomotor not ready', () => (t.locomotor.ready = false), () => (t.locomotor.ready = true)],
    ['paused by a ride or a climb', () => (t.loco.isPaused = true), () => (t.loco.isPaused = false)],
    ['outside XR', () => (t.world.renderer.xr.isPresenting = false), () => (t.world.renderer.xr.isPresenting = true)],
    ['configured off', () => lib.mod.configureHandTeleport({ enabled: false }), () => lib.mod.configureHandTeleport({ enabled: true })],
  ];
  for (const [label, set, unset] of cases) {
    set();
    t.pinch('right', 0.8);
    assert.equal(t.locomotor.requests, 0, label);
    assert.equal(t.state().phase, 'idle', label);
    unset();
  }
  assert.equal(t.locomotor.teleports.length, 0);
  // Turned off mid-aim: the arc hides and the pinch is not re-armed when it comes back on.
  t.pinch('right', 0.8, (i) => {
    if (i === 30) t.loco.isPaused = true;
    if (i === 35) t.loco.isPaused = false;
  });
  assert.equal(t.locomotor.teleports.length, 0);
  assert.equal(t.state().arcVisible, false);
  t.pinch('right', 0.6);
  assert.equal(t.locomotor.teleports.length, 1);
});

test('configureHandTeleport picks the hands and the hold; one hand aims at a time', { skip }, async () => {
  const lib = await load();
  const t = makeWorld(lib);
  t.aim('right', HAND, AHEAD);
  t.aim('left', [-0.2, 1.3, -0.2], [-0.2, 1.3, -3.2]);
  try {
    lib.mod.configureHandTeleport({ hands: ['right'] });
    t.pinch('left', 0.6);
    assert.equal(t.state().blocked, 'hand-off');
    lib.mod.configureHandTeleport({ minHold: 0.6 });
    t.pinch('right', 0.45);
    assert.equal(t.locomotor.teleports.length, 0, 'shorter than the configured hold');
    t.pinch('right', 0.8);
    assert.equal(t.locomotor.teleports.length, 1);
    lib.mod.configureHandTeleport({ hands: ['left', 'right'], minHold: 0.25 });
    // Right aims; a left pinch meanwhile is not a second teleport.
    t.select.right.start = true;
    t.select.right.active = true;
    t.frames(1);
    t.select.left.start = true;
    t.select.left.active = true;
    t.frames(40);
    assert.equal(t.state().hand, 'right');
    t.select.right.active = false;
    t.frames(1);
    assert.equal(t.locomotor.teleports.length, 2);
    assert.equal(t.state().last.hand, 'right');
    t.frames(30);
    t.select.left.active = false;
    t.frames(1);
    assert.equal(t.locomotor.teleports.length, 2, 'the left pinch that started during the right aim stays ignored');
  } finally {
    lib.mod.configureHandTeleport({ enabled: true, hands: ['left', 'right'], minHold: 0.25 });
  }
});

// ---------------------------------------------------------------- plan and check

const CLI = path.join(ROOT, 'bin/iwsdk-blocks.mjs');
const CORAL_REEF =
  "underwater coral reef dive in VR: colourful coral, schools of fish that swim around me and scatter when I get close, a sea turtle gliding by, light rays from the surface and bubbles. There's a sunken shipwreck with a treasure chest I can open. I move by pointing and teleporting, and I collect five pearls hidden around the reef; show how many I've found and celebrate when I have all five.";

function cli(args, cwd = os.tmpdir()) {
  const result = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', cwd });
  return { code: result.status, out: `${result.stdout}${result.stderr}` };
}
const plan = (text) => JSON.parse(cli(['plan', text, '--json', '--no-apply']).out);

/** A minimal fresh scaffold with the sandbox starter applied and a plan file for `request`. */
function sandboxProject(request) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit95-teleport-check-'));
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  };
  write('package.json', JSON.stringify({ name: 'app', type: 'module' }));
  write('iwsdk.config.json', JSON.stringify({ version: 'iwsdk.project.v1', scene: './public/scenes/main.iwsdk.scene.json', world: { xr: { mode: 'vr' }, features: {} } }));
  write('public/scenes/main.iwsdk.scene.json', JSON.stringify({ version: 'iwsdk.scene.v1', units: 'meters', components: {}, resources: {}, nodes: [] }));
  write('src/index.ts', "import { World } from '@iwsdk/core';\nimport { RobotSystem } from './robot.js';\n\nWorld.create(document.body, {}).then((world) => {\n  world.registerSystem(RobotSystem);\n});\n");
  write('src/components.ts', "import { defineComponents } from '@iwsdk/core';\n\nexport default defineComponents([]);\n");
  write('src/assets.ts', "import { defineAssets } from '@iwsdk/core';\n\nexport default defineAssets({});\n");
  write('src/robot.ts', 'export class RobotSystem {}\n');
  write('vite.config.ts', "import { iwsdkDev } from '@iwsdk/vite-plugin-dev';\nimport { defineConfig } from 'vite';\n\nexport default defineConfig({ plugins: [iwsdkDev()] });\n");
  assert.equal(cli(['use', 'sandbox', '--dir', dir]).code, 0);
  write('iwsdk.plan.json', JSON.stringify({ request, starter: 'sandbox' }));
  return dir;
}
const setLocomotion = (dir, value) => {
  const file = path.join(dir, 'iwsdk.config.json');
  const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
  cfg.world.features.locomotion = value;
  fs.writeFileSync(file, JSON.stringify(cfg, null, 2));
};

test('plan: a teleport request gets the teleport recipe and is never told to turn locomotion off (coral reef)', () => {
  const notes = plan(CORAL_REEF).notes.join('\n');
  assert.match(notes, /the player moves by teleporting: keep world\.features\.locomotion on/);
  assert.match(notes, /pull the right thumbstick back/);
  assert.match(notes, /HandTeleportSystem/);
  assert.match(notes, /LocomotionEnvironment/);
  assert.match(notes, /underwater, moving by teleport: no swim ride/);
  assert.doesNotMatch(notes, /locomotion to false/);
  assert.doesNotMatch(notes, /the player swims/);
  // Other wordings.
  for (const text of ['a museum I explore by pointing and teleporting between rooms', 'VR castle tour: I teleport from tower to tower', 'a forest where I warp to each campsite']) {
    assert.match(plan(text).notes.join('\n'), /the player moves by teleporting/, text);
  }
});

test('plan: swimming without teleport keeps the swim recipe; warp drives and teleport-free requests get no teleport note', () => {
  const swim = plan('scuba dive to a shipwreck: I swim through the wreck and open crates').notes.join('\n');
  assert.match(swim, /the player swims: move the rig with motion\.ride/);
  assert.match(swim, /locomotion to false/);
  assert.doesNotMatch(swim, /moves by teleporting/);
  for (const text of ['pilot a starship and engage the warp drive', 'a cozy room where I stack blocks', 'time warp dance party']) {
    assert.doesNotMatch(plan(text).notes.join('\n'), /moves by teleporting/, text);
  }
});

test('check: a teleport app with locomotion on passes the locomotion rules; locomotion off fails (WARN when the game moves the rig)', () => {
  const dir = sandboxProject(CORAL_REEF);
  const on = cli(['check', '--dir', dir]).out;
  assert.doesNotMatch(on, /teleport/i, on);
  assert.doesNotMatch(on, /(FAIL|WARN) .*(locomotion|LocomotionEnvironment|free-fall)/, on);
  setLocomotion(dir, false);
  const off = cli(['check', '--dir', dir]);
  assert.equal(off.code, 1);
  assert.match(off.out, /FAIL the request moves the player by teleporting, but world\.features\.locomotion is off/);
  fs.appendFileSync(path.join(dir, 'src/game.ts'), '\nexport function hop(world: { player: { position: { set(x: number, y: number, z: number): void } } }) { world.player.position.set(0, 0, 0); }\n');
  assert.match(cli(['check', '--dir', dir]).out, /WARN the request moves the player by teleporting, but world\.features\.locomotion is off.*unless the game teleports the rig itself/);
  // No teleport in the request: nothing to say.
  fs.writeFileSync(path.join(dir, 'iwsdk.plan.json'), JSON.stringify({ request: 'a cozy room where I stack blocks', starter: 'sandbox' }));
  assert.doesNotMatch(cli(['check', '--dir', dir]).out, /teleport/);
});
