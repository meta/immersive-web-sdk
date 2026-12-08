/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Kit v96, fix 1: proximity from the head or the hands (Muse round 2 coral reef: "schools of fish that ... scatter when
// I get close"; s2 measured from world.player.position, the locomotion rig, so walking up did nothing; s1 measured from
// the head but circled every school around the head, so no fish ever came within its 1.15 m scatter radius).
//
// Runs the real kit/proximity.ts bundled for Node with '@iwsdk/core' aliased to tests/helpers/iwsdk-core-shim.mjs, on
// a fake world: a player rig (Group) with the camera, ray, grip and index-tip spaces as children (as IWSDK's XROrigin),
// and input.xr.getPrimaryInputSource / untrackedPrimary as XRInputManager has them. Plus the `check` warning.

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
const SHIM = path.join(ROOT, 'tests/helpers/iwsdk-core-shim.mjs');
const DT = 1 / 72;

let cached = null;
/** Bundle kit/proximity (+ pose, debug, hands) for Node. */
async function load() {
  if (cached) return cached;
  const esbuild = loadEsbuild();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit96-proximity-'));
  fs.cpSync(KIT, path.join(dir, 'src/blocks/kit'), { recursive: true });
  const entry = path.join(dir, 'entry.ts');
  fs.writeFileSync(entry, ["export * from './src/blocks/kit/proximity.js';", "export * as core from '@iwsdk/core';"].join('\n'));
  const out = path.join(dir, 'bundle.mjs');
  await esbuild.build({
    entryPoints: [entry],
    outfile: out,
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node20',
    logLevel: 'silent',
    alias: { '@iwsdk/core': SHIM },
    nodePaths: [path.join(ROOT, 'node_modules')],
  });
  const mod = await import(pathToFileURL(out).href);
  cached = { mod, three: mod.core };
  return cached;
}

/**
 * A world as the kit sees it: scene > player rig > camera (the head: its local position is the headset pose in the
 * room) and the ray / grip / index-tip spaces. `head(x, y, z)` moves the head in the room, `rig(x, z)` moves the rig
 * (teleport, stick), `frame()` runs the proximity system once.
 */
function makeWorld({ mod, three }) {
  const { Group, PerspectiveCamera } = three;
  const scene = new Group();
  const player = new Group();
  scene.add(player);
  const camera = new PerspectiveCamera();
  camera.position.set(0, 1.6, 0);
  player.add(camera);
  const spaces = (n) => ({ left: new Group(), right: new Group(), n });
  const raySpaces = spaces('ray');
  const gripSpaces = spaces('grip');
  const indexTipSpaces = spaces('tip');
  for (const s of [raySpaces, gripSpaces, indexTipSpaces]) player.add(s.left, s.right);
  Object.assign(player, { raySpaces, gripSpaces, indexTipSpaces });
  const sources = { left: undefined, right: undefined };
  const untrackedPrimary = { left: false, right: false };
  const systems = new Map();
  const world = {
    scene,
    player,
    camera,
    renderer: { xr: { isPresenting: true } },
    input: { xr: { getPrimaryInputSource: (h) => sources[h], untrackedPrimary } },
    getSystem: (S) => systems.get(S),
    registerSystem(S, opts) {
      const s = new S();
      s.world = world;
      s.priority = opts?.priority;
      s.init?.();
      systems.set(S, s);
      return world;
    },
  };
  let time = 0;
  const frame = (dt = DT) => {
    time += dt;
    world.getSystem(mod.ProximitySystem)?.update(dt);
  };
  const frames = (n, each) => {
    for (let i = 0; i < n; i++) {
      each?.(i);
      frame();
    }
  };
  const head = (x, y, z) => camera.position.set(x, y, z);
  const rig = (x, z) => player.position.set(x, 0, z);
  /** Walk the head (in the room) from where it is to (x, z) over `seconds`, `each` before every frame. */
  const walk = (x, z, seconds, each) => {
    const from = camera.position.clone();
    const n = Math.max(1, Math.round(seconds / DT));
    frames(n, (i) => {
      const t = (i + 1) / n;
      camera.position.set(from.x + (x - from.x) * t, from.y, from.z + (z - from.z) * t);
      each?.(i);
    });
  };
  const at = (x, y, z) => {
    const o = new Group();
    o.position.set(x, y, z);
    scene.add(o);
    return o;
  };
  return { world, frame, frames, head, rig, walk, at, sources, untrackedPrimary, gripSpaces, indexTipSpaces, get time() { return time; } };
}

/** Collect console.warn lines while `fn` runs. */
async function warnings(fn) {
  const seen = [];
  const original = console.warn;
  console.warn = (...args) => seen.push(args.join(' '));
  try {
    await fn();
  } finally {
    console.warn = original;
  }
  return seen;
}

test('walking the head up to a fish fires while the rig stays put; the rig-based check (coral reef s2) never does', { skip }, async () => {
  const lib = await load();
  const t = makeWorld(lib);
  const fish = t.at(0, 1.4, -3);
  const enters = [];
  const exits = [];
  const w = lib.mod.proximity(t.world, fish, { name: 'fish', radius: 1.2, onEnter: (f, i, info) => enters.push({ f, i, ...info, headZ: t.world.camera.position.z }), onExit: () => exits.push(t.world.camera.position.z) });
  assert.equal(t.world.getSystem(lib.mod.ProximitySystem).priority, -0.4, 'registered on demand after input/locomotion, before game systems');
  let rigFired = false;
  t.walk(0, -2.4, 2, () => {
    // s2's setInterval: dx/dz from world.player.position, 1.15-1.7 m radius.
    const dx = fish.position.x - t.world.player.position.x;
    const dz = fish.position.z - t.world.player.position.z;
    if (dx * dx + dz * dz < 1.2 * 1.2) rigFired = true;
  });
  assert.equal(enters.length, 1, 'one enter on the walk-up');
  assert.equal(enters[0].f, fish);
  assert.equal(enters[0].i, 0);
  assert.equal(enters[0].by, 'head');
  assert.ok(enters[0].distance <= 1.2 && enters[0].distance > 1.15, `fired at the radius (${enters[0].distance.toFixed(3)} m)`);
  assert.ok(Math.abs(enters[0].headZ + 1.8) < 0.03, `head at z ${enters[0].headZ.toFixed(2)} when it fired (fish at -3, radius 1.2)`);
  assert.ok(t.world.player.position.length() === 0, 'the rig never moved');
  assert.equal(rigFired, false, 'measured from world.player.position the walk-up never triggers (the round-2 bug)');
  assert.ok(w.inside(fish) && w.inside());
  // Walking back: it leaves only beyond the exit radius (1.2 + 0.24).
  t.walk(0, 0, 2);
  assert.equal(exits.length, 1);
  assert.ok(Math.abs(exits[0] + 3 - 1.44) < 0.03, `left at head z ${exits[0].toFixed(2)}`);
  assert.equal(w.inside(), false);
  const debug = globalThis.__iwsdkBlocks.proximity.watchers.find((x) => x.name === 'fish');
  assert.deepEqual([debug.radius, debug.from, debug.horizontal, debug.enters, debug.exits], [1.2, 'head', true, 1, 1]);
  assert.ok(Math.abs(debug.closest - 0.6) < 0.01, `closest approach ${debug.closest}`);
});

test('a rig move counts with the head offset: the rig on the target is not the player on it (stick move, turned rig)', { skip }, async () => {
  const lib = await load();
  const t = makeWorld(lib);
  // The player has stepped 1 m to the right in their room.
  t.head(1, 1.6, 0);
  const target = t.at(0, 1.4, -4);
  let enters = 0;
  lib.mod.proximity(t.world, target, { name: 'target', radius: 0.6, onEnter: () => enters++ });
  // A stick move carries the rig onto the target: the head is 1 m beside it.
  const n = 144;
  t.frames(n, (i) => t.rig(0, (-4 * (i + 1)) / n));
  assert.equal(enters, 0, 'the head is 1 m to the side of the target');
  assert.ok(Math.abs(lib.mod.distanceFromHead(t.world, target) - 1) < 1e-6);
  assert.equal(Math.hypot(target.position.x - t.world.player.position.x, target.position.z - t.world.player.position.z), 0, '(a rig-based check would fire here)');
  // The player steps back left in the room: now the head is on it.
  t.walk(0, 0, 1);
  assert.equal(enters, 1);
  // A turned rig turns the room with it: rig at (5, 5) facing +X (yaw 90 degrees), head 1 m to the room's right.
  const u = makeWorld(lib);
  u.world.player.rotation.y = Math.PI / 2;
  u.rig(5, 5);
  u.head(1, 1.6, 0);
  const where = u.at(5, 1.2, 4); // the room's right is world -Z here
  const wrong = u.at(6, 1.2, 5); // where an unturned offset would put the head
  const hits = [];
  lib.mod.proximity(u.world, [where, wrong], { radius: 0.3, onEnter: (o, i) => hits.push(i) });
  u.frames(3);
  assert.deepEqual(hits, [0]);
});

test('a teleport counts: the target at the landing fires on the frame the rig lands', { skip }, async () => {
  const lib = await load();
  const t = makeWorld(lib);
  t.head(0.3, 1.6, 0.2); // standing a little off the room centre
  const pearl = new lib.three.Vector3(0, 0.32, -5); // a fixed world point works too
  const got = [];
  lib.mod.proximity(t.world, [pearl], { name: 'pearl', radius: 0.8, once: true, onEnter: (p, i, info) => got.push({ p, distance: info.distance, at: t.time }) });
  t.frames(30);
  assert.equal(got.length, 0);
  t.rig(0, -5); // the teleport: one frame, the head keeps its place in the room
  const landed = t.time + DT;
  t.frame();
  assert.equal(got.length, 1, 'fired on the landing frame');
  assert.ok(Math.abs(got[0].at - landed) < 1e-9);
  assert.equal(got[0].p, pearl);
  assert.ok(Math.abs(got[0].distance - Math.hypot(0.3, 0.2)) < 1e-6, `${got[0].distance}`);
  // once: teleporting away and back does not collect it again.
  t.rig(0, 0);
  t.frames(5);
  t.rig(0, -5);
  t.frames(5);
  assert.equal(got.length, 1);
});

test('hands: a tracked hand reaching the target fires for that hand; no source, lost tracking or a never-posed space never do', { skip }, async () => {
  const lib = await load();
  const t = makeWorld(lib);
  const { Mesh, SphereGeometry, MeshStandardMaterial } = lib.three;
  const pearl = new Mesh(new SphereGeometry(0.08), new MeshStandardMaterial());
  pearl.position.set(0.3, 1.1, -0.5);
  t.world.scene.add(pearl);
  const onFloor = t.at(0, 0, 0); // right under the player: where a never-posed space sits
  const got = [];
  const w = lib.mod.proximity(t.world, [pearl, onFloor], { name: 'reach', radius: 0.1, from: 'hands', onEnter: (o, i, info) => got.push([i, info.by]) });
  t.frames(10);
  assert.deepEqual(got, [], 'no hands: nothing (the spaces still sit at the rig origin, on the floor)');
  // Right controller connected, grip 0.25 m short, then at the pearl.
  t.sources.right = { handedness: 'right' };
  t.gripSpaces.right.position.set(0.3, 1.0, -0.25);
  t.frames(3);
  assert.deepEqual(got, []);
  assert.ok(Math.abs(w.distance(pearl) - Math.hypot(0.1, 0.25)) < 1e-6);
  t.gripSpaces.right.position.set(0.3, 1.1, -0.45);
  t.frames(3);
  assert.deepEqual(got, [[0, 'right']]);
  assert.equal(lib.mod.handNear(t.world, pearl, 0.1), 'right');
  assert.deepEqual(lib.mod.nearestHand(t.world, pearl).hand, 'right');
  // A tracked left hand: its index tip at the pearl counts too (the grip is still at its first pose).
  t.gripSpaces.right.position.set(0.3, 1.0, 0);
  t.frames(3);
  t.sources.left = { handedness: 'left', hand: {} };
  t.gripSpaces.left.position.set(-0.2, 1.0, -0.3);
  t.indexTipSpaces.left.position.set(0.28, 1.12, -0.5);
  t.frames(3);
  assert.deepEqual(got, [[0, 'right'], [0, 'left']]);
  // The left hand loses tracking (the runtime keeps the source, IWSDK marks it untracked): not measured.
  t.indexTipSpaces.left.position.set(-0.2, 1.0, -0.3);
  t.frames(3);
  t.untrackedPrimary.left = true;
  t.indexTipSpaces.left.position.set(0.3, 1.1, -0.5);
  t.frames(3);
  assert.equal(got.length, 2, 'an untracked hand never fires');
  assert.equal(lib.mod.nearestHand(t.world, pearl).hand, 'right');
  // Outside XR (desktop preview) the hands do not count.
  t.untrackedPrimary.left = false;
  t.world.renderer.xr.isPresenting = false;
  t.frames(3);
  assert.equal(got.length, 2);
  assert.equal(lib.mod.nearestHand(t.world, pearl), null);
  t.world.renderer.xr.isPresenting = true;
  t.frames(3);
  assert.deepEqual(got, [[0, 'right'], [0, 'left'], [0, 'left']]);
  assert.ok(!got.some(([i]) => i === 1), 'the floor target under the rig never fired');
  // from: 'either': the head counts too; from: 'hands' never fires on the head alone.
  const near = t.at(0, 1.5, -0.05);
  const by = [];
  lib.mod.proximity(t.world, near, { radius: 0.15, from: 'either', onEnter: (o, i, info) => by.push(info.by) });
  lib.mod.proximity(t.world, near, { radius: 0.15, from: 'hands', onEnter: () => by.push('hands-only') });
  t.frames(3);
  assert.deepEqual(by, ['head']);
});

test('floor plane vs 3D: standing over a pearl on the sand counts from the head; a 3D test never can, and says why', { skip }, async () => {
  const lib = await load();
  const t = makeWorld(lib);
  t.head(0, 1.7, 0);
  const pearl = t.at(0, 0.3, -2);
  const floor = [];
  const solid = [];
  const seen = await warnings(() => {
    lib.mod.proximity(t.world, pearl, { name: 'pearl floor', radius: 0.6, onEnter: () => floor.push(t.time) });
    lib.mod.proximity(t.world, pearl, { name: 'pearl 3d', radius: 0.6, horizontal: false, onEnter: () => solid.push(t.time) });
    t.frame();
    t.walk(0, -2, 3);
    t.frames(72 * 4);
  });
  assert.equal(floor.length, 1, 'on the floor plane: fires when standing over it');
  assert.equal(solid.length, 0, 'in 3D the eyes stay 1.4 m above it');
  assert.ok(Math.abs(lib.mod.distanceFromHead(t.world, pearl)) < 1e-6);
  assert.ok(Math.abs(lib.mod.distanceFromHead(t.world, pearl, { horizontal: false }) - 1.4) < 1e-6);
  assert.equal(lib.mod.nearHead(t.world, pearl, 0.6), true);
  assert.equal(lib.mod.nearHead(t.world, pearl, 0.6, { horizontal: false }), false);
  assert.equal(seen.length, 1, seen.join('\n'));
  assert.match(seen[0], /^\[proximity\] "pearl 3d" never fired: radius 0\.60 m \(from the head\), but the closest any target came is 1\.40 m, after the head moved 2\.00 m\. Most of that gap is height \(the target is 1\.40 m below the eyes\)/);
});

test('hysteresis: hovering at the edge enters once; it leaves only beyond exitRadius', { skip }, async () => {
  const lib = await load();
  const t = makeWorld(lib);
  const target = t.at(0, 1.6, -3);
  const log = [];
  lib.mod.proximity(t.world, target, { radius: 1.0, onEnter: () => log.push('in'), onExit: () => log.push('out') });
  const tight = [];
  lib.mod.proximity(t.world, target, { radius: 1.0, exitRadius: 1.05, onEnter: () => tight.push('in'), onExit: () => tight.push('out') });
  // The head sways 0.98 <-> 1.15 m from the target (a player standing at the edge).
  for (let k = 0; k < 6; k++) {
    t.head(0, 1.6, -3 + 0.98);
    t.frames(5);
    t.head(0, 1.6, -3 + 1.15);
    t.frames(5);
  }
  assert.deepEqual(log, ['in'], 'default exit radius 1.2: one enter, no flicker');
  assert.equal(tight.length, 12, 'exitRadius 1.05: in and out every sway');
  t.head(0, 1.6, -3 + 1.25);
  t.frames(2);
  t.head(0, 1.6, -3 + 0.99);
  t.frames(2);
  assert.deepEqual(log, ['in', 'out', 'in']);
});

test('group members fire one by one (each fish of a school), once targets stay collected until reset()', { skip }, async () => {
  const lib = await load();
  const t = makeWorld(lib);
  const school = [t.at(-2, 1.4, -1.5), t.at(0, 1.2, -1.5), t.at(2, 1.6, -1.5)];
  const log = [];
  const w = lib.mod.proximity(t.world, school, { name: 'school', radius: 1, onEnter: (f, i) => log.push(`in ${i}`), onExit: (f, i) => log.push(`out ${i}`) });
  t.head(-3.5, 1.6, -1);
  t.frame();
  t.walk(3.5, -1, 4, (i) => {
    if (i === 144) assert.ok(w.inside(school[1]) && !w.inside(school[0]) && !w.inside(school[2]), 'only the middle fish is inside in the middle');
  });
  assert.deepEqual(log, ['in 0', 'out 0', 'in 1', 'out 1', 'in 2', 'out 2']);
  // A fish pushed onto the list later counts (the list is read every frame), and indexes stay the caller's own even
  // with an empty slot in the list.
  school.push(undefined, t.at(3.5, 1.3, -1.6));
  t.frames(2);
  assert.deepEqual(log.slice(6), ['in 4']);
  // Pickups: once per pearl, collected pearls hidden; reset() re-arms them for a new round.
  const pearls = [t.at(-1, 0.3, -3), t.at(1, 0.3, -3)];
  const picked = [];
  const p = lib.mod.proximity(t.world, pearls, { name: 'pearls', radius: 0.6, once: true, onEnter: (o, i) => picked.push(i) });
  t.head(0, 1.6, 0);
  t.walk(-1, -3, 1);
  t.walk(1, -3, 1);
  t.walk(-1, -3, 1);
  assert.deepEqual(picked, [0, 1], 'each pearl once');
  p.reset();
  t.walk(1, -3, 1);
  assert.deepEqual(picked, [0, 1, 0, 1], 'reset() re-arms both');
  // Without once, a hidden (collected) pearl leaves quietly and never fires again.
  const quiet = [];
  const gem = t.at(5, 0.3, -5);
  lib.mod.proximity(t.world, gem, { radius: 0.5, onEnter: () => { quiet.push('in'); gem.visible = false; }, onExit: () => quiet.push('out') });
  t.walk(5, -5, 1);
  t.walk(0, 0, 1);
  t.walk(5, -5, 1);
  assert.deepEqual(quiet, ['in']);
  // A callback that throws is logged once and does not stop the others.
  const errors = [];
  const original = console.error;
  console.error = (...a) => errors.push(a.join(' '));
  try {
    const ok = [];
    lib.mod.proximity(t.world, [t.at(-5, 1, -5), t.at(-5.2, 1, -5)], { name: 'thrower', radius: 0.5, onEnter: (o, i) => { if (i === 0) throw new Error('boom'); ok.push(i); } });
    t.walk(-5, -5, 1);
    assert.deepEqual(ok, [1]);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /\[proximity\] "thrower" onEnter threw/);
  } finally {
    console.error = original;
  }
});

// ---------------------------------------------------------------- closest approach (coral reef s1)

/** Coral reef s1's 21 fish (game.ts:275-287): 3 schools x 7, orbit radius 0.45 / 0.67 / 0.89 m. */
function s1Fish(t) {
  const fish = [];
  for (let s = 0; s < 3; s++) {
    for (let k = 0; k < 7; k++) fish.push({ obj: t.at(0, 1.3, 0), school: s, phase: (k / 7) * Math.PI * 2, radius: 0.45 + (k % 3) * 0.22, height: ((k % 3) - 1) * 0.14 });
  }
  return fish;
}
/** Coral reef s1's ReefSystem (game.ts:68-79), verbatim maths: each school centre circles the HEAD at 2.6 / 3.3 / 4.0 m. */
function s1Swim(fish, head, time, centre = null) {
  for (const f of fish) {
    const s = f.school;
    const centreAngle = time * (0.12 + s * 0.03) - 1.57 + (s - 1) * 0.75;
    const centreR = 2.6 + s * 0.7;
    const cx = (centre ?? head).x + Math.cos(centreAngle) * centreR;
    const cz = (centre ?? head).z + Math.sin(centreAngle) * centreR;
    const cy = 1.25 + s * 0.35 + Math.sin(time * 0.7 + f.phase) * 0.15;
    const a = time * (0.9 + s * 0.15) + f.phase;
    f.obj.position.set(cx + Math.cos(a) * f.radius, cy + f.height + Math.sin(time * 1.7 + f.phase * 2) * 0.06, cz + Math.sin(a) * f.radius);
  }
}
/** The same fish around fixed school centres in the world (no circling): what "swim around me" should be. */
function fixedSwim(fish, centres, time) {
  for (const f of fish) {
    const c = centres[f.school];
    const a = time * (0.9 + f.school * 0.15) + f.phase;
    f.obj.position.set(c.x + Math.cos(a) * f.radius, c.y + f.height + Math.sin(time * 1.7 + f.phase * 2) * 0.06, c.z + Math.sin(a) * f.radius);
  }
}
/**
 * A player who goes after the fish for 20 s: 3 s at the start, a 2 m walk (toward school 0 as it is then, or along
 * `walkDir`), 3 s looking around, a 2.5 m teleport, a 1.5 m walk, 8 s more. `swim(fish, head, time)` moves the fish.
 */
async function reefRun(lib, radius, swimFn, { walkDir = null, hop = -2.5 } = {}) {
  const t = makeWorld(lib);
  t.head(0, 1.67, 0);
  const fish = s1Fish(t);
  const head = new lib.three.Vector3();
  const swim = () => swimFn(fish, t.world.camera.getWorldPosition(head), t.time);
  let enters = 0;
  let watcher;
  const seen = await warnings(() => {
    swim();
    watcher = lib.mod.proximity(t.world, fish.map((f) => f.obj), { name: 'fish scatter', radius, onEnter: () => enters++ });
    t.frames(72 * 3, swim);
    const a = t.time * 0.12 - 1.57 - 0.75; // school 0's centre angle now
    const dir = walkDir ?? [Math.cos(a), Math.sin(a)];
    t.walk(2 * dir[0], 2 * dir[1], 3, swim);
    t.frames(72 * 3, swim);
    t.rig(t.world.player.position.x, t.world.player.position.z + hop);
    t.frames(1, swim);
    const p = t.world.camera.position;
    t.walk(p.x + 1.5 * (walkDir?.[0] ?? -1), p.z + 1.5 * (walkDir?.[1] ?? 0), 2, swim);
    t.frames(72 * 8, swim);
  });
  return { enters, seen, watcher, debug: globalThis.__iwsdkBlocks.proximity.watchers.find((w) => w.name === 'fish scatter') };
}

test('closest approach: coral reef s1 (schools circle the head, orbit <= 0.89 m, scatter 1.15 m) never fires and warns once, ~1.71 m', { skip }, async (ctx) => {
  const lib = await load();
  const run = await reefRun(lib, 1.15, s1Swim);
  ctx.diagnostic(`s1 geometry: enters ${run.enters}, closest ${run.watcher.closest.toFixed(3)} m, follow slope ${run.debug.follows}, head travel ${run.debug.headTravel} m`);
  assert.equal(run.enters, 0, 'the scatter never fires (the tour: reef.scatterMax 0)');
  assert.ok(run.watcher.closest >= 1.709 && run.watcher.closest < 1.76, `closest approach ${run.watcher.closest.toFixed(3)} m (2.6 - 0.89 = 1.71)`);
  assert.ok(run.debug.follows > 0.9, `the schools follow the head (slope ${run.debug.follows})`);
  assert.equal(run.seen.length, 1, run.seen.join('\n'));
  assert.match(run.seen[0], /^\[proximity\] "fish scatter" never fired: radius 1\.15 m \(from the head, on the floor plane\), but the closest any target came is 1\.7\d m, after the head moved \d+\.\d\d m\. The targets move with the player/);
  assert.match(run.seen[0], /fixed places or paths in the world/);
  assert.equal(run.debug.warning, run.seen[0]);
});

test('closest approach: no warning once the radius exceeds the closest approach, or for fixed schools not yet visited', { skip }, async () => {
  const lib = await load();
  // The same circling schools with a 2.0 m radius (above the 1.71 m closest approach): it fires, nothing to say.
  const big = await reefRun(lib, 2.0, s1Swim);
  assert.ok(big.enters > 0, 'fires');
  assert.deepEqual(big.seen, []);
  // Schools at fixed places in the world 8-12 m off, the player walks and teleports the other way: not visited yet is
  // not a fault, and fixed schools do not follow the head.
  const far = [new lib.three.Vector3(-6, 1.25, -8), new lib.three.Vector3(6, 1.6, -9), new lib.three.Vector3(0, 1.95, -12)];
  const away = await reefRun(lib, 1.15, (fish, head, time) => fixedSwim(fish, far, time), { walkDir: [1, 0], hop: 2.5 });
  assert.equal(away.enters, 0);
  assert.ok(Math.abs(away.debug.follows) < 0.2, `fixed schools do not follow the head (slope ${away.debug.follows})`);
  assert.deepEqual(away.seen, []);
  // ... or toward them: a 2 m walk and a 2.5 m teleport get the player 4.5 m closer, still 4 m off. Not a near miss.
  const toward = await reefRun(lib, 1.15, (fish, head, time) => fixedSwim(fish, far, time), { walkDir: [0, -1] });
  assert.equal(toward.enters, 0);
  assert.ok(toward.watcher.closest > 2.5, `still far (${toward.watcher.closest.toFixed(2)} m)`);
  assert.deepEqual(toward.seen, []);
  // Fixed schools the player walks up to: they scatter.
  const near = [new lib.three.Vector3(0, 1.25, -2), new lib.three.Vector3(3, 1.6, -6), new lib.three.Vector3(-3, 1.95, -7)];
  const walked = await reefRun(lib, 1.15, (fish, head, time) => fixedSwim(fish, near, time), { walkDir: [0, -1] });
  assert.ok(walked.enters > 0, 'walking up to fixed schools scatters them');
  assert.deepEqual(walked.seen, []);
});

test('closest approach: a player who walks up to a target but stops short of the radius gets one warning with the numbers', { skip }, async () => {
  const lib = await load();
  const t = makeWorld(lib);
  const chest = t.at(0, 0.4, -6);
  let warnedAt = 0;
  const seen = await warnings(() => {
    const w = lib.mod.proximity(t.world, chest, { name: 'chest greet', radius: 1.15 });
    const stamp = () => { if (!warnedAt && globalThis.__iwsdkBlocks.proximity.watchers.find((x) => x.name === 'chest greet').warning) warnedAt = t.time; };
    t.frames(72 * 8, stamp); // well past the 5 s mark before anyone walks
    t.walk(0, -4.4, 4, stamp); // a slow walk-up (1.5 cm a frame) that stops 1.6 m short (a rock, a wall)
    assert.equal(warnedAt, 0, 'no warning while the player is still walking up');
    t.frames(72 * 6, stamp);
    void w;
  });
  assert.ok(warnedAt >= 12 + 2 - 0.05 && warnedAt < 12 + 2.2, `warned ${warnedAt.toFixed(2)} s in: 2 s after the walk-up stopped at 12 s`);
  assert.equal(seen.length, 1, seen.join('\n'));
  assert.ok(warnedAt > 0, 'warned');
  assert.match(seen[0], /^\[proximity\] "chest greet" never fired: radius 1\.15 m \(from the head, on the floor plane\), but the closest any target came is 1\.60 m, after the head moved 4\.40 m\. The player came 4\.40 m closer but never inside the radius/);
  // Hidden targets only: a different mistake, its own warning.
  const u = makeWorld(lib);
  const marker = new lib.three.Mesh(new lib.three.BoxGeometry(1, 1, 1), new lib.three.MeshBasicMaterial());
  marker.visible = false;
  u.world.scene.add(marker);
  const hidden = await warnings(() => {
    lib.mod.proximity(u.world, marker, { name: 'door zone', radius: 1 });
    u.frames(72 * 6);
  });
  assert.equal(hidden.length, 1);
  assert.match(hidden[0], /"door zone" watches 1 target that is hidden .* includeHidden: true/);
});

test('entering XR is not the player walking: the jump from the desktop view to the headset pose restarts the coverage', { skip }, async () => {
  const lib = await load();
  const t = makeWorld(lib);
  t.world.renderer.xr.isPresenting = false;
  t.head(0, 1.6, 1); // the desktop view (render.camera.position [0, 1.6, 1])
  const target = t.at(0, 1.4, -2.5);
  let watcher;
  const seen = await warnings(() => {
    watcher = lib.mod.proximity(t.world, target, { name: 'lantern', radius: 1.15 });
    t.frames(72 * 2);
    t.world.renderer.xr.isPresenting = true;
    t.head(0, 1.6, 0); // the headset pose: 1 m closer, nobody walked
    t.frames(72 * 8);
  });
  assert.deepEqual(seen, []);
  const d = globalThis.__iwsdkBlocks.proximity.watchers.find((w) => w.name === 'lantern');
  assert.equal(d.headTravel, 0);
  assert.ok(Math.abs(watcher.closest - 2.5) < 1e-6, 'the closest approach counts from the headset pose');
});

test('head watchers flag their targets reachable for the motion keep-out; hand watchers do not (v96 fix 1 x fix 5)', { skip }, async () => {
  const lib = await load();
  const t = makeWorld(lib);
  const dog = t.at(0, 0.5, -3);
  const pearl = t.at(1, 0.3, -2);
  const vec = new lib.three.Vector3(0, 0, -4);
  lib.mod.proximity(t.world, [dog, vec], { name: 'pet the dog', radius: 1.0 });
  lib.mod.proximity(t.world, pearl, { name: 'reach', radius: 0.15, from: 'hands' });
  t.frame();
  assert.equal(dog.userData.proximityTarget, true, 'a head watcher target is flagged (the keep-out leaves it reachable)');
  assert.notEqual(pearl.userData.proximityTarget, true, 'a hands-only target is not flagged');
});

test('radius validation, stop(), setTargets() and enabled', { skip }, async () => {
  const lib = await load();
  const t = makeWorld(lib);
  assert.throws(() => lib.mod.proximity(t.world, t.at(0, 0, 0), { name: 'bad', radius: 0 }), /proximity "bad": radius must be a positive number/);
  const a = t.at(0, 1.6, -1);
  const b = t.at(0, 1.6, -5);
  const log = [];
  const w = lib.mod.proximity(t.world, a, { radius: 0.5, enabled: false, onEnter: (o) => log.push(o === a ? 'a' : 'b') });
  t.walk(0, -1, 1);
  assert.deepEqual(log, [], 'disabled');
  w.enabled = true;
  t.frame();
  assert.deepEqual(log, ['a']);
  w.setTargets([b]);
  t.walk(0, -5, 1);
  assert.deepEqual(log, ['a', 'b']);
  w.stop();
  t.walk(0, -1, 1);
  t.walk(0, -5, 1);
  assert.deepEqual(log, ['a', 'b']);
  assert.ok(!globalThis.__iwsdkBlocks.proximity.watchers.some((x) => x.radius === 0.5 && x.enters === 2));
});

// ---------------------------------------------------------------- check

const CLI = path.join(ROOT, 'bin/iwsdk-blocks.mjs');
function project(starter = 'sandbox') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit96-proximity-check-'));
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  };
  write('package.json', JSON.stringify({ name: 'app', type: 'module' }));
  write('iwsdk.config.json', JSON.stringify({ version: 'iwsdk.project.v1', scene: './public/scenes/main.iwsdk.scene.json', world: { xr: { mode: 'vr' }, features: { locomotion: true } } }));
  write('public/scenes/main.iwsdk.scene.json', JSON.stringify({ version: 'iwsdk.scene.v1', units: 'meters', components: {}, resources: {}, nodes: [] }));
  write('src/index.ts', "import { World } from '@iwsdk/core';\nimport { RobotSystem } from './robot.js';\n\nWorld.create(document.body, {}).then((world) => {\n  world.registerSystem(RobotSystem);\n});\n");
  write('src/components.ts', "import { defineComponents } from '@iwsdk/core';\n\nexport default defineComponents([]);\n");
  write('src/assets.ts', "import { defineAssets } from '@iwsdk/core';\n\nexport default defineAssets({});\n");
  write('src/robot.ts', 'export class RobotSystem {}\n');
  write('vite.config.ts', "import { iwsdkDev } from '@iwsdk/vite-plugin-dev';\nimport { defineConfig } from 'vite';\n\nexport default defineConfig({ plugins: [iwsdkDev()] });\n");
  assert.equal(spawnSync(process.execPath, [CLI, 'use', starter, '--dir', dir], { encoding: 'utf8' }).status, 0, starter);
  return dir;
}
const check = (dir) => spawnSync(process.execPath, [CLI, 'check', '--dir', dir], { encoding: 'utf8' }).stdout;
const RIG = /WARN src\/\S+:\d+: a distance to the player is measured from world\.player\.position/g;

// Coral reef s2 (game.ts:232-265), the proximity tick, verbatim.
const REEF_S2 = `import { Vector3, type World } from '@iwsdk/core';
import { seek } from './blocks/motion/motion.js';
export function reef(world: World, room: { bounds: { minX: number; maxX: number; minZ: number; maxZ: number } }, pearls: Array<{ taken: boolean; home: Vector3 }>, fishes: Array<{ obj: { position: Vector3 }; cooldown: number }>, collectPearl: (i: number) => void) {
  // ---------------------------------------------------------- proximity: pearls + fish scatter + turtle paddle
  const tmp = new Vector3();
  let tick = 0;
  const timer = setInterval(() => {
    tick += 1;
    try {
      const px = world.player.position.x;
      const pz = world.player.position.z;
      pearls.forEach((p, i) => {
        if (p.taken) return;
        const dx = p.home.x - px; const dz = p.home.z - pz;
        if (dx * dx + dz * dz < 1.15 * 1.15) collectPearl(i);
      });
      for (const rec of fishes) {
        if (tick < rec.cooldown) continue;
        tmp.copy(rec.obj.position);
        const dx = tmp.x - px; const dz = tmp.z - pz;
        const d2 = dx * dx + dz * dz;
        if (d2 < 1.7 * 1.7 && d2 > 0.001) {
          const d = Math.sqrt(d2);
          const away = new Vector3(
            Math.max(room.bounds.minX + 0.8, Math.min(room.bounds.maxX - 0.8, tmp.x + (dx / d) * 2.4)),
            Math.max(0.7, Math.min(2.2, tmp.y + 0.3)),
            Math.max(room.bounds.minZ + 0.8, Math.min(room.bounds.maxZ - 0.8, tmp.z + (dz / d) * 2.4)),
          );
          seek(rec.obj as never, away, { speed: 2.2 });
          rec.cooldown = tick + 8;
        }
      }
    } catch { /* frame safety: never let a proximity tick kill the loop */ }
  }, 250);
  void timer;
}
`;
// Coral reef s1 (game.ts:57-67, 80-90, 123-129): measured from the head (the camera's world position).
const REEF_S1 = `import { createSystem, Vector3 } from '@iwsdk/core';
const reef = { player: new Vector3(), pearls: [] as { obj: { position: Vector3 }; collected: boolean }[], onPearlNear: null as null | ((i: number) => void) };
export class ReefSystem extends createSystem({}) {
  private head = new Vector3();
  update(delta: number): void {
    try { this.world.camera.getWorldPosition(this.head); } catch { this.head.set(0, 1.5, 8); }
    reef.player.copy(this.head);
    const bx = 1, by = 1, bz = 1;
    const dx = bx - this.head.x;
    const dy = by - this.head.y;
    const dz = bz - this.head.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist < 1.15 && dist > 0.001 && delta > 0) reef.player.y += 0;
    reef.pearls.forEach((p, i) => {
      if (p.collected) return;
      const dx = p.obj.position.x - reef.player.x;
      const dz = p.obj.position.z - reef.player.z;
      if (Math.sqrt(dx * dx + dz * dz) < 0.85) reef.onPearlNear?.(i);
    });
  }
}
`;

test('check warns when app code measures a distance from world.player.position (coral reef s2), not for head-based code (s1)', () => {
  const dir = project();
  fs.writeFileSync(path.join(dir, 'src/reef.ts'), REEF_S2);
  fs.writeFileSync(path.join(dir, 'src/reef-head.ts'), REEF_S1);
  const out = check(dir);
  const hits = out.match(RIG) ?? [];
  assert.equal(hits.length, 1, out);
  assert.match(out, /WARN src\/reef\.ts:10: a distance to the player is measured from world\.player\.position \(read at lines 10, 11, distance at 14, 20\)\. That is the locomotion rig: it moves only on a teleport or a stick move.*proximity\(world, targets, \{ radius, onEnter \}\) from \.\/blocks\/kit\/proximity\.js/);
  // The port to the kit helper clears it.
  fs.writeFileSync(path.join(dir, 'src/reef.ts'), `import type { Object3D, World } from '@iwsdk/core';
import { proximity } from './blocks/kit/proximity.js';
export function reef(world: World, pearls: Object3D[], fish: Object3D[], collectPearl: (i: number) => void, scatter: (f: Object3D) => void) {
  proximity(world, pearls, { name: 'pearls', radius: 1.15, from: 'either', once: true, onEnter: (p, i) => collectPearl(i) });
  proximity(world, fish, { name: 'fish scatter', radius: 1.7, onEnter: (f) => scatter(f) });
}
`);
  assert.doesNotMatch(check(dir), RIG);
});

test('check: the other ways to measure from the rig warn; placing, reading height, facing and rides do not', () => {
  const dir = project();
  const cases = {
    'distanceTo receiver': 'if (world.player.position.distanceTo(chest.position) < 1.5) open();',
    'distanceTo argument': 'const d = npc.position.distanceTo(this.world.player.position);',
    'rig alias': 'const rig = world.player;\nif (rig.position.distanceToSquared(door) < 4) enter();',
    'destructured player + hypot': 'const { player } = world;\nconst d = Math.hypot(player.position.x - door.x, player.position.z - door.z);',
    'copy + sub + length': 'tmp.copy(world.player.position);\nif (tmp.sub(npc.position).length() < 2) greet();',
    'component names + abs': 'const { x, z } = world.player.position;\nconst far = Math.abs(gate.x - x) + Math.abs(gate.z - z);',
  };
  const fine = {
    placing: 'world.player.position.copy(start);\npanel.position.copy(world.player.position).add(offset);',
    height: 'if (world.player.position.y > 2) land();',
    debug: 'const state = { player: world.player.position.toArray() };',
    facing: 'npc.rotation.y = Math.atan2(world.player.position.x - npc.position.x, world.player.position.z - npc.position.z);',
    ride: "ride(world, { track });\nif (world.player.position.distanceTo(finish) < 3) done();",
    head: 'const head = world.camera.getWorldPosition(new Vector3());\nif (head.distanceTo(fish.position) < 1.5) scatter();',
  };
  const wrap = (body) => `import { Vector3, type World } from '@iwsdk/core';\nexport function f(world: World, chest: any, npc: any, door: any, tmp: Vector3, gate: any, panel: any, offset: any, start: any, track: any, finish: any, fish: any, ride: any, open: any, enter: any, greet: any, land: any, scatter: any, done: any) {\n  ${body.replace(/\n/g, '\n  ')}\n}\n`;
  for (const [name, body] of Object.entries(cases)) fs.writeFileSync(path.join(dir, `src/${name.replace(/\W+/g, '-')}.ts`), wrap(body));
  for (const [name, body] of Object.entries(fine)) fs.writeFileSync(path.join(dir, `src/ok-${name}.ts`), wrap(body));
  // Kit blocks are never checked.
  fs.writeFileSync(path.join(dir, 'src/blocks/kit/own.ts'), wrap(cases['distanceTo receiver']));
  const out = check(dir);
  for (const name of Object.keys(cases)) assert.match(out, new RegExp(`WARN src/${name.replace(/\W+/g, '-')}\\.ts:\\d+: a distance to the player is measured from world\\.player\\.position`), `${name}\n${out}`);
  assert.equal((out.match(RIG) ?? []).length, Object.keys(cases).length, out);
});

test('check: the actual coral reef apps (s2 flagged at its lines, s1 not)', { skip: fs.existsSync('/tmp/k96apps/coral_reef_s2/src/game.ts') ? false : 'round-2 apps not present' }, () => {
  const dir = project();
  fs.copyFileSync('/tmp/k96apps/coral_reef_s2/src/game.ts', path.join(dir, 'src/game.ts'));
  fs.copyFileSync('/tmp/k96apps/coral_reef_s1/src/game.ts', path.join(dir, 'src/reef-s1.ts'));
  const out = check(dir);
  assert.match(out, /WARN src\/game\.ts:238: a distance to the player is measured from world\.player\.position \(read at lines 238, 239, distance at 242, 248\)/);
  assert.equal((out.match(RIG) ?? []).length, 1, out);
});

test('check: no starter is flagged after a fresh use', () => {
  for (const starter of ['sandbox', 'arcade-targets', 'ball-toss', 'mr-room-game', 'browser-configurator', 'physics-toybox', 'showroom', 'spatial-dashboard', 'media-room', 'ar-placement']) {
    const dir = project(starter);
    spawnSync(process.execPath, [CLI, 'add', 'held', 'panel', 'motion', '--dir', dir], { encoding: 'utf8' });
    assert.doesNotMatch(check(dir), RIG, starter);
  }
});

// ---------------------------------------------------------------- plan

const plan = (text) => JSON.parse(spawnSync(process.execPath, [CLI, 'plan', text, '--json', '--no-apply'], { encoding: 'utf8', cwd: os.tmpdir() }).stdout);
const PROXIMITY_NOTE = /^proximity triggers .*proximity\(world, targets, \{ radius, onEnter \}\) from \.\/blocks\/kit\/proximity\.js.*never measure from world\.player\.position.*radius larger than their closest approach/;

test('plan: requests with "when I get close" style triggers get the proximity recipe (coral reef), others do not', () => {
  const reef = "Make me an underwater coral reef dive in VR: colourful coral, schools of fish that swim around me and scatter when I get close, a sea turtle gliding by, light rays from the surface and bubbles. There's a sunken shipwreck with a treasure chest I can open. I move by pointing and teleporting, and I collect five pearls hidden around the reef; show how many I've found and celebrate when I have all five.";
  assert.ok(plan(reef).notes.some((n) => PROXIMITY_NOTE.test(n)), 'coral reef');
  for (const text of ['a sculpture garden where each statue greets me when I walk up to it', 'a forest clearing where birds fly away when I come near', 'a haunted hallway: a ghost flees when I approach and lights flicker as I walk past', "a petting zoo where the rabbits hop over when I'm near"]) {
    assert.ok(plan(text).notes.some((n) => PROXIMITY_NOTE.test(n)), text);
  }
  for (const text of ['a cozy room where I stack blocks', 'A VR jigsaw: a picture is cut into nine pieces scattered on a table, I grab pieces and place them', 'a little aquarium on a desk with a few fish swimming around plants and pebbles; tap glass fish dart away', 'carnival balloon darts stall: board of colourful balloons in front of player']) {
    assert.ok(!plan(text).notes.some((n) => PROXIMITY_NOTE.test(n)), text);
  }
});
