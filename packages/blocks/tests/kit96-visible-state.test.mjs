/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Kit v96 fix 2: process states that show on the object, and minimum sizes for small items. Muse round 2 ramen stall
// judges: "the K and N2 frames are static pot shots with no visible noodles or timer, the T1/T2 toppings are tiny";
// haunted library / coral reef: "keys are tiny and hard to spot", "pearls are tiny crystals". Runs the real fx, kit,
// assets and held block sources bundled for Node (an FxSystem driven by hand, fake worlds), plus `check` on temp apps.
//   - processState: the fill fits containers of different shapes (kit vessels and measured meshes), tint, contents
//     raw -> cooked -> burnt, stages and timed runs, the progress ring's progress / colours / marks, bubbles and steam
//     through the shared particle pools, a closed lid taken off, no allocation per frame
//   - asset states: cookingPot lid default off + closed-lid warning, boil / steam / contents / cooked; noodleBowl
//     toppings sized to read and shown on broth; strainer cooked
//   - min sizes: readableSize / minSize / warnIfTiny, pickable() and pressable() warn once for tiny objects
//   - check: WARNs tiny collectibles, toppings, pickables and pressables (the v94 coral reef gem pearls), nothing in
//     the ten starters after a fresh `use`

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BLOCKS_SRC, ROOT, loadEsbuild } from './helpers/blocks-runtime.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(ROOT, 'bin/iwsdk-blocks.mjs');
const skip = loadEsbuild() ? false : 'esbuild/three not installed: run `npm install` in packages/blocks';

// ---------------------------------------------------------------- bundle

let bundleUrl = null;
let loads = 0;
async function load() {
  if (!bundleUrl) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit96-visible-'));
    for (const id of ['fx', 'kit', 'assets', 'held']) fs.cpSync(path.join(BLOCKS_SRC, id, 'files/src/blocks'), path.join(dir, 'blocks'), { recursive: true });
    const entry = path.join(dir, 'entry.ts');
    const src = (rel) => JSON.stringify(path.join(dir, 'blocks', rel));
    fs.writeFileSync(
      entry,
      [
        `export * as fx from ${src('fx/fx.ts')};`,
        `export * as proc from ${src('fx/process.ts')};`,
        `export * as size from ${src('kit/size.ts')};`,
        `export * as held from ${src('held/held.ts')};`,
        `export * as assets from ${src('assets/index.ts')};`,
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
      alias: { '@iwsdk/core': path.join(here, 'helpers/iwsdk-core-shim.mjs') },
      nodePaths: [path.join(ROOT, 'node_modules')],
    });
    bundleUrl = pathToFileURL(out).href;
    if (!globalThis.document) {
      const { create2DStub } = await import(pathToFileURL(path.join(ROOT, 'smoke/webgl-stub.mjs')).href);
      globalThis.document = {
        createElement: () => {
          const c = { width: 300, height: 150, style: {} };
          c.getContext = () => create2DStub(c);
          return c;
        },
      };
    }
    globalThis.window ??= { addEventListener() {}, removeEventListener() {} };
  }
  return import(`${bundleUrl}?instance=${++loads}`);
}

/** A scene, a camera 1.2 m in front of the origin at eye height and an FxSystem the test steps by hand. */
async function stage() {
  const B = await load();
  const { THREE, fx } = B;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(90, 1, 0.01, 50);
  camera.position.set(0, 1.6, 1.2);
  camera.lookAt(0, 1, 0);
  scene.add(camera);
  const sys = new fx.FxSystem();
  sys.scene = scene;
  sys.camera = camera;
  sys.init();
  const step = (seconds, dt = 1 / 60) => {
    for (let t = 0; t < seconds - 1e-9; t += dt) sys.update(dt);
  };
  const place = (obj, x = 0, y = 0.9, z = 0) => {
    obj.position.set(x, y, z);
    scene.add(obj);
    scene.updateMatrixWorld(true);
    return obj;
  };
  return { ...B, scene, camera, sys, step, place };
}

/** Capture console output while fn runs. */
function quiet(fn) {
  const lines = [];
  const orig = { warn: console.warn, info: console.info, error: console.error };
  console.warn = (...a) => lines.push(['warn', a.join(' ')]);
  console.info = (...a) => lines.push(['info', a.join(' ')]);
  console.error = (...a) => lines.push(['error', a.join(' ')]);
  try {
    const r = fn();
    return { r, lines };
  } finally {
    Object.assign(console, orig);
  }
}

/** Radius and height of every vertex of a mesh, in the mesh's own space. */
function radial(mesh) {
  const p = mesh.geometry.getAttribute('position');
  const out = [];
  for (let i = 0; i < p.count; i++) out.push([Math.hypot(p.getX(i), p.getZ(i)), p.getY(i)]);
  return out;
}

const uniforms = (scene) => scene.getObjectByName('process-ring')?.material.uniforms;

// ---------------------------------------------------------------- processState: fill fits the container

test('fill fits kit vessels: the liquid follows the inside profile at every level and tints', { skip }, async () => {
  const S = await stage();
  for (const [id, variant] of [['cookingPot', 'stock'], ['cookingPot', 'saucepan'], ['cookingPot', 'cauldron'], ['cup', 'mug'], ['teaBowl', undefined], ['mixingBowl', 'steel'], ['bucket', 'steel']]) {
    const obj = S.place(S.assets.makeAsset(id, { variant }), 0, 0.9, 0);
    const own = (() => {
      let m = null;
      obj.traverse((o) => { if (!m && o.isMesh && o.userData.liquid) m = o; });
      return m;
    })();
    assert.ok(own, `${id}: has a kit liquid`);
    const inside = own.userData.liquid;
    const h = S.proc.processState(obj, { name: id, fill: 0.2 });
    assert.equal(h.debug().interior, 'asset', `${id}: uses the asset's own interior`);
    const liquid = obj.getObjectByName('process-liquid');
    assert.ok(liquid && liquid.visible, `${id}: liquid shown`);
    assert.equal(own.visible, false, `${id}: the asset's own liquid is replaced, not doubled`);
    const at = (y) => {
      let r = inside.pts[inside.pts.length - 1][0];
      for (let i = 1; i < inside.pts.length; i++) if (y <= inside.pts[i][1]) { const [r0, y0] = inside.pts[i - 1]; const [r1, y1] = inside.pts[i]; r = r0 + ((r1 - r0) * (y - y0)) / Math.max(1e-9, y1 - y0); break; }
      return r;
    };
    for (const level of [0.2, 0.55, 1]) {
      h.fill(level, 0);
      const top = inside.floorY + (inside.maxY - inside.floorY) * level;
      let maxY = -Infinity;
      for (const [r, y] of radial(liquid)) {
        assert.ok(r <= at(y) + 1e-4, `${id} level ${level}: a liquid vertex pokes through the wall (r ${r.toFixed(4)} > ${at(y).toFixed(4)} at y ${y.toFixed(3)})`);
        maxY = Math.max(maxY, y);
      }
      assert.ok(Math.abs(maxY - top) < 1e-6, `${id} level ${level}: surface at ${maxY.toFixed(4)}, expected ${top.toFixed(4)}`);
      const capR = Math.max(...radial(liquid).filter(([, y]) => Math.abs(y - top) < 1e-6).map(([r]) => r));
      assert.ok(capR >= at(top) - 0.004, `${id} level ${level}: the surface reaches the wall (${capR.toFixed(4)} vs ${at(top).toFixed(4)})`);
    }
    h.tint('#ff0000', 0);
    assert.deepEqual(liquid.material.color.toArray().map((v) => +v.toFixed(3)), [1, 0, 0], `${id}: tint`);
    h.dispose();
    assert.equal(obj.getObjectByName('process-liquid'), undefined, `${id}: dispose removes the liquid`);
    assert.equal(own.visible, true, `${id}: dispose gives the asset its liquid back`);
    S.scene.remove(obj);
  }
});

test('fill fits measured meshes: a box tub, a tapered bowl and an open hemisphere; closed and solid objects get none', { skip }, async () => {
  const S = await stage();
  const { THREE } = S;
  const mat = new THREE.MeshStandardMaterial();
  // box tub: inner half-width 0.13 (walls 2 cm thick centred at 0.14), floor 2 cm
  const tub = new THREE.Group();
  const wall = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); tub.add(m); };
  wall(0.3, 0.02, 0.3, 0, 0.01, 0);
  wall(0.02, 0.16, 0.3, -0.14, 0.08, 0);
  wall(0.02, 0.16, 0.3, 0.14, 0.08, 0);
  wall(0.3, 0.16, 0.02, 0, 0.08, -0.14);
  wall(0.3, 0.16, 0.02, 0, 0.08, 0.14);
  S.place(tub, -0.6);
  const a = S.proc.processState(tub, { name: 'tub', fill: 0.5 });
  assert.equal(a.debug().interior, 'measured');
  const la = tub.getObjectByName('process-liquid');
  const rA = Math.max(...radial(la).map(([r]) => r));
  assert.ok(rA > 0.115 && rA <= 0.1301, `tub: the round pool sits inside the 0.13 walls and fills most of it (r ${rA.toFixed(4)})`);
  const ys = radial(la).map(([, y]) => y);
  assert.ok(Math.min(...ys) >= 0.0195, `tub: on the floor, not under it (${Math.min(...ys).toFixed(4)})`);
  // tapered lathe bowl (double sided, open): the surface widens as it rises
  const bowl = new THREE.Mesh(new THREE.LatheGeometry([[0.001, 0], [0.06, 0], [0.12, 0.08], [0.15, 0.12]].map(([x, y]) => new THREE.Vector2(x, y)), 32), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }));
  S.place(bowl, 0);
  const b = S.proc.processState(bowl, { name: 'bowl', fill: 0.2 });
  const lb = bowl.getObjectByName('process-liquid');
  const rLow = Math.max(...radial(lb).map(([r]) => r));
  b.fill(0.9, 0);
  const rHigh = Math.max(...radial(lb).map(([r]) => r));
  assert.ok(rHigh > rLow * 1.3, `bowl: the surface widens with the level (${rLow.toFixed(3)} -> ${rHigh.toFixed(3)})`);
  // open hemisphere
  const hemi = new THREE.Mesh(new THREE.SphereGeometry(0.1, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }));
  hemi.position.y = 0.1;
  const hemiG = new THREE.Group();
  hemiG.add(hemi);
  S.place(hemiG, 0.6);
  const c = S.proc.processState(hemiG, { name: 'hemi', fill: 0.6 });
  assert.equal(c.debug().interior, 'measured');
  for (const [r, y] of radial(hemiG.getObjectByName('process-liquid'))) {
    const wallR = Math.sqrt(Math.max(0, 0.01 - (0.1 - y) ** 2));
    assert.ok(r <= wallR + 0.004, `hemisphere: inside the curve (r ${r.toFixed(3)} at y ${y.toFixed(3)}, wall ${wallR.toFixed(3)})`);
  }
  // closed box and solid sphere: no interior, fill warns, the ring and steam still work
  const box = S.place(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), mat), 1.2);
  const { r: d, lines } = quiet(() => S.proc.processState(box, { name: 'crate', fill: 0.5, steam: 1 }));
  assert.equal(d.debug().interior, 'none');
  assert.ok(lines.some(([, l]) => /fill needs an open container/.test(l)), 'a closed object says fill needs an open container');
  const ball = S.place(new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), mat), 1.6);
  assert.equal(S.proc.processState(ball).debug().interior, 'none', 'a solid sphere has no inside');
  for (const h of [a, b, c, d]) h.dispose();
});

// ---------------------------------------------------------------- processState: stages, ring, contents, particles

test('a timed run: ring progress and colours (amber -> green tick -> orange warning -> red cross), contents raw -> cooked -> burnt', { skip }, async () => {
  const S = await stage();
  const pot = S.place(S.assets.makeAsset('cookingPot', { variant: 'stock' }));
  const h = S.proc.processState(pot, { name: 'pot', fill: 0.7, tint: '#9fc3d8' });
  h.contents('noodles');
  const contents = pot.getObjectByName('process-contents');
  assert.ok(contents?.visible, 'noodles show in the pot');
  const raw = contents.material.color.clone();
  let doneCalls = 0;
  let burntCalls = 0;
  const progress = [];
  const { lines } = quiet(() => {
    h.run(4, { burnAfter: 5, onDone: () => doneCalls++, onBurnt: () => burntCalls++, onProgress: (p) => progress.push(p) });
    S.step(2);
  });
  const u = uniforms(S.scene);
  assert.ok(u, 'the ring is in the scene');
  assert.equal(h.stageName, 'cooking');
  assert.ok(h.progress > 0.45 && h.progress < 0.55, `half way after 2 of 4 s (${h.progress.toFixed(3)})`);
  assert.ok(Math.abs(u.uProgress.value - h.progress) < 1e-9, 'the ring shows the progress');
  assert.equal(u.uColor.value.getHex(), 0xffb02e, 'amber while cooking');
  assert.equal(u.uMark.value, 0, 'no mark while cooking');
  const mid = contents.material.color.clone();
  assert.ok(mid.b < raw.b - 0.05, 'the noodles turn from pale towards golden while cooking');
  assert.ok(progress.length > 50 && progress.every((p, i) => i === 0 || p >= progress[i - 1]), 'onProgress every frame, never backwards');
  assert.ok(S.scene.getObjectByName('process-ring').visible, 'ring visible');
  quiet(() => S.step(2.2));
  assert.equal(h.stageName, 'done');
  assert.ok(h.done && !h.running && doneCalls === 1, 'done once');
  assert.equal(u.uColor.value.getHex(), 0x3ee06b, 'green when done');
  assert.equal(u.uMark.value, 1, 'a tick when done');
  assert.equal(u.uProgress.value, 1);
  const cooked = contents.material.color.clone();
  assert.ok(cooked.b < mid.b, 'fully cooked colour');
  // last 40 % of the burn window: orange warning and a pulse
  quiet(() => S.step(4));
  assert.ok(u.uColor.value.r > 0.6 && u.uColor.value.g < 0.85, `the ring warns orange before it burns (${u.uColor.value.getHexString()})`);
  assert.ok(u.uAlpha.value < 1, 'and pulses');
  quiet(() => S.step(1.2));
  assert.equal(h.stageName, 'burnt');
  assert.ok(h.burnt && burntCalls === 1, 'burnt once');
  assert.equal(u.uColor.value.getHex(), 0xff3b30, 'red when burnt');
  assert.equal(u.uMark.value, 2, 'a cross when burnt');
  assert.ok(contents.material.color.getHSL({}).l < cooked.getHSL({}).l - 0.2, 'the noodles go dark when burnt');
  assert.ok(!lines.some(([k]) => k === 'error'), 'no callback errors');
  h.stage('idle');
  quiet(() => S.step(0.1));
  assert.equal(S.scene.getObjectByName('process-ring').visible, false, 'idle hides the ring');
  h.dispose();
});

test('stages: presets, aliases, custom stages and unknown names; set() shows the ring', { skip }, async () => {
  const S = await stage();
  const cauldron = S.place(S.assets.makeAsset('cookingPot', { variant: 'cauldron' }));
  const h = S.proc.processState(cauldron, {
    name: 'cauldron',
    fill: 0.6,
    tint: '#3a8c3a',
    stages: { brewing: { tint: '#7b3fbf', bubbles: 1, steam: 1, ring: true, ringColor: '#b46cff' }, ready: { tint: '#ff4fd8', ring: true, ringColor: '#3ee06b', mark: 'check', bubbles: 0.3 } },
  });
  let d = h.debug();
  assert.equal(d.stage, 'idle');
  assert.equal(d.bubbles, 0);
  h.stage('boiling');
  d = h.debug();
  assert.equal(d.bubbles, 1);
  assert.equal(d.steam, 0.7);
  assert.equal(d.ring, false, 'boiling has no ring');
  h.stage('brewing');
  quiet(() => S.step(0.7));
  const liquid = cauldron.getObjectByName('process-liquid');
  const purple = liquid.material.color.clone();
  assert.ok(purple.b > purple.g, `custom stage tints the brew (${purple.getHexString()})`);
  assert.equal(uniforms(S.scene).uColor.value.getHexString(), 'b46cff', 'custom ring colour');
  h.stage('ready');
  assert.equal(h.stageName, 'ready', 'a custom stage overrides the preset alias');
  h.stage('overdone');
  assert.equal(h.stageName, 'burnt', 'overdone is burnt');
  const { lines } = quiet(() => h.stage('flambe'));
  assert.ok(lines.some(([, l]) => /unknown stage "flambe"/.test(l)), 'unknown stage warns');
  assert.equal(h.stageName, 'burnt', 'and keeps the current stage');
  h.stage('idle');
  h.set(0.4);
  quiet(() => S.step(0.05));
  assert.equal(S.scene.getObjectByName('process-ring').visible, true, 'set() shows the ring');
  assert.ok(Math.abs(uniforms(S.scene).uProgress.value - 0.4) < 1e-9);
  // the app moving on in onDone (drained, next batch) cancels the pending burn
  let burnt = 0;
  h.run(0.5, { burnAfter: 1, onDone: () => h.stage('idle'), onBurnt: () => burnt++ });
  quiet(() => S.step(2.5));
  assert.equal(burnt, 0, 'stage() in onDone cancels the burn timer');
  assert.equal(h.stageName, 'idle');
  // calling processState again returns the same handle with the new look applied
  const again = S.proc.processState(cauldron, { steam: 0.25 });
  assert.equal(again, h);
  assert.equal(h.debug().steam, 0.25);
  h.dispose();
});

test('contents: every kind builds, sits at the surface, follows the level, and can be removed', { skip }, async () => {
  const S = await stage();
  const pot = S.place(S.assets.makeAsset('cookingPot', { variant: 'stock' }));
  const h = S.proc.processState(pot, { name: 'pot', fill: 0.5 });
  const space = pot.getObjectByName('process-space');
  for (const kind of ['noodles', 'chunks', 'balls', 'mound']) {
    h.contents(kind);
    const m = pot.getObjectByName('process-contents');
    assert.ok(m.visible && m.geometry.getAttribute('position').count > 50, `${kind}: built`);
    assert.equal(h.debug().contents, kind);
  }
  const m = pot.getObjectByName('process-contents');
  const y0 = m.position.y;
  h.fill(0.9, 0);
  assert.ok(m.position.y > y0 + 0.03, `contents rise with the soup (${y0.toFixed(3)} -> ${m.position.y.toFixed(3)})`);
  assert.equal(m.parent, space);
  h.contents({ kind: 'chunks', raw: '#ff0000', cooked: '#00ff00', burnt: '#0000ff' });
  h.doneness(0);
  assert.equal(pot.getObjectByName('process-contents').material.color.getHexString(), 'ff0000');
  h.doneness(1);
  assert.equal(pot.getObjectByName('process-contents').material.color.getHexString(), '00ff00');
  h.doneness(2);
  assert.equal(pot.getObjectByName('process-contents').material.color.getHexString(), '0000ff');
  h.contents(false);
  assert.equal(pot.getObjectByName('process-contents').visible, false, 'contents(false) hides them');
  const { lines } = quiet(() => h.contents('soup-dumplings'));
  assert.ok(lines.some(([, l]) => /unknown contents/.test(l)));
  h.dispose();
});

test('bubbles, steam and smoke come from the shared particle pools; idle emits nothing; no allocation per frame', { skip }, async () => {
  const S = await stage();
  const pot = S.place(S.assets.makeAsset('cookingPot', { variant: 'stock' }));
  const h = S.proc.processState(pot, { name: 'pot', fill: 0.7 });
  S.step(1);
  assert.equal(S.sys.normal.count, 0, 'idle: no particles');
  h.stage('boiling');
  S.step(1);
  const boiling = S.sys.normal.count;
  assert.ok(boiling > 40, `a rolling boil fills the surface with bubbles and steam (${boiling} particles)`);
  let rings = 0;
  for (let i = 0; i < S.sys.normal.count; i++) if (S.sys.normal.kind[i * 4] === 2) rings++;
  assert.ok(rings > 20, `bubbles are ring particles (${rings})`);
  h.stage('burnt');
  S.step(1.5);
  let dark = 0;
  for (let i = 0; i < S.sys.normal.count; i++) if (S.sys.normal.col[i * 4] < 0.4) dark++;
  assert.ok(dark > 8, `burnt: dark smoke (${dark})`);
  // steady state: the per-frame update allocates no new geometry, materials or meshes
  const before = { meshes: countMeshes(S.scene), geo: S.scene.getObjectByName('process-ring').geometry };
  h.stage('cooking');
  h.run(10);
  S.step(2);
  assert.equal(countMeshes(S.scene), before.meshes, 'no meshes added per frame');
  assert.equal(S.scene.getObjectByName('process-ring').geometry, before.geo, 'the ring geometry is reused');
  h.dispose();
});

function countMeshes(root) {
  let n = 0;
  root.traverse((o) => { if (o.isMesh) n++; });
  return n;
}

test('a closed lid is taken off (lid 0 hid the inside in both round-2 ramen apps); the view check warns when decor hides the pot', { skip }, async () => {
  const S = await stage();
  const { r: pot, lines: made } = quiet(() => S.assets.makeAsset('cookingPot', { variant: 'stock', state: { fill: 0.7, lid: 0 } }));
  assert.ok(made.some(([, l]) => /fill 0\.7 sits under a closed lid/.test(l)), 'makeAsset warns about { fill: 0.7, lid: 0 }');
  S.place(pot);
  assert.equal(pot.getObjectByName('lid').visible, true, 'lid 0 = on');
  const { r: h, lines } = quiet(() => S.proc.processState(pot, { name: 'pot', fill: 0.7 }));
  assert.equal(pot.userData.states.lid, 1, 'processState takes the lid off');
  assert.equal(pot.getObjectByName('lid').visible, false);
  assert.ok(lines.some(([, l]) => /lid was closed/.test(l)), 'with one console note');
  h.dispose();
  // decor in front of the pot (the nightMarket cart's own pots stood in front of the ramen apps' pot)
  const S2 = await stage();
  const pot2 = S2.place(S2.assets.makeAsset('cookingPot', { variant: 'stock' }), 0, 0.9, 0);
  const decor = new S2.THREE.Mesh(new S2.THREE.BoxGeometry(0.6, 0.5, 0.1), new S2.THREE.MeshStandardMaterial());
  decor.name = 'cart-decor';
  S2.place(decor, 0, 1.1, 0.35);
  const h2 = S2.proc.processState(pot2, { name: 'pot', fill: 0.7, stage: 'boiling' });
  const { lines: seen } = quiet(() => S2.step(1.3));
  assert.ok(seen.some(([, l]) => /hidden from the player's eyes .*"cart-decor"/.test(l)), 'warns once, naming what is in the way');
  h2.dispose();
  // in clear view: no warning
  const S3 = await stage();
  const pot3 = S3.place(S3.assets.makeAsset('cookingPot', { variant: 'stock' }));
  const h3 = S3.proc.processState(pot3, { fill: 0.7, stage: 'boiling' });
  const { lines: clear } = quiet(() => S3.step(1.3));
  assert.ok(!clear.some(([, l]) => /hidden from the player's eyes/.test(l)));
  h3.dispose();
});

// ---------------------------------------------------------------- asset states

test('cookingPot: lid defaults to off; boil, steam, contents and cooked show on the pot; sizes and triangles stay as v95 at rest', { skip }, async () => {
  const { assets } = await load();
  const pot = assets.makeAsset('cookingPot', { variant: 'stock' });
  assert.equal(pot.userData.states.lid, 1, 'lid 1 (off) by default');
  assert.equal(pot.getObjectByName('lid').visible, false);
  const s = pot.userData.size;
  assert.deepEqual([s.x, s.y, s.z].map((v) => +v.toFixed(3)), [0.325, 0.301, 0.267], 'same bounds as v95');
  assert.ok(pot.userData.tris <= 6564, `no extra triangles at rest (${pot.userData.tris})`);
  assets.setAssetState(pot, 'boil', 1);
  assets.setAssetState(pot, 'steam', 1);
  assets.setAssetState(pot, 'contents', 'noodles');
  const extras = pot.getObjectByName('potExtras');
  assert.ok(extras.getObjectByName('boil1').visible && extras.getObjectByName('boil2').visible, 'boil 1 shows both bubble layers');
  assert.ok(pot.getObjectByName('steam').visible, 'steam shows');
  const noodles = extras.getObjectByName('contents:noodles');
  assert.ok(noodles.visible);
  const raw = noodles.material.color.clone();
  assets.setAssetState(pot, 'cooked', 1);
  assert.ok(noodles.material.color.b < raw.b - 0.1, 'cooked noodles turn golden');
  assets.setAssetState(pot, 'cooked', 2);
  assert.ok(noodles.material.color.getHSL({}).l < 0.4, 'burnt noodles go dark');
  const y1 = extras.position.y;
  assets.setAssetState(pot, 'fill', 0.3);
  assert.ok(extras.position.y < y1 - 0.03, 'the boil and contents follow the soup level');
  assets.setAssetState(pot, 'boil', 0.3);
  assert.ok(extras.getObjectByName('boil1').visible && !extras.getObjectByName('boil2').visible, 'a low boil shows one layer');
  assets.setAssetState(pot, 'contents', 'none');
  assert.ok(!extras.getObjectByName('contents:noodles').visible);
  assert.match(assets.assetInfo('cookingPot').line, /states fill=0\.\.1, lid=0\.\.1, boil=0\.\.1, steam=0\.\.1, contents=none\|noodles\|pasta\|dumplings\|vegetables\|eggs, cooked=0\.\.2/);
  for (const kind of ['pasta', 'dumplings', 'vegetables', 'eggs']) {
    assets.setAssetState(pot, 'contents', kind);
    assert.ok(extras.getObjectByName(`contents:${kind}`).visible, kind);
  }
});

test('noodleBowl: toppings read from 1.2 m (5-9 cm) and show on a broth-only bowl; strainer: raw and cooked differ', { skip }, async () => {
  const { assets, THREE } = await load();
  const none = { chashu: false, egg: false, nori: false, scallions: false, naruto: false, corn: false };
  const bowl = assets.makeAsset('noodleBowl', { variant: 'ramen', state: { fill: 'broth', ...none, egg: true, nori: true } });
  assert.ok(bowl.getObjectByName('egg').visible && bowl.getObjectByName('nori').visible, 'toppings show on broth (v95 hid them unless fill was noodles)');
  const full = assets.makeAsset('noodleBowl', { variant: 'ramen', state: { fill: 'noodles', chashu: true, egg: true, nori: true, scallions: true, naruto: true, corn: true } });
  const sz = (name) => {
    const b = new THREE.Box3().setFromObject(full.getObjectByName(name));
    const v = b.getSize(new THREE.Vector3());
    const s = [v.x, v.y, v.z].sort((a, b2) => b2 - a);
    return Math.sqrt(s[0] * s[1]);
  };
  const min = { chashu: 0.05, egg: 0.04, nori: 0.07, naruto: 0.04, scallions: 0.045, corn: 0.04 };
  for (const [name, m] of Object.entries(min)) assert.ok(sz(name) >= m, `${name} reads ${(sz(name) * 100).toFixed(1)} cm (>= ${m * 100})`);
  const empty = assets.makeAsset('noodleBowl', { variant: 'ramen', state: { fill: 'empty', egg: true } });
  assert.equal(empty.getObjectByName('egg').visible, false, 'an empty bowl shows no toppings');
  // strainer
  const st = assets.makeAsset('strainer', { variant: 'tebo', state: { fill: 1, cooked: 0 } });
  let rawC;
  st.getObjectByName('fill').traverse((m) => { if (m.isMesh) rawC = m.material.color.clone(); });
  assets.setAssetState(st, 'cooked', 1);
  let cookedC;
  st.getObjectByName('fill').traverse((m) => { if (m.isMesh) cookedC = m.material.color.clone(); });
  assert.ok(rawC.b - cookedC.b > 0.3, 'raw noodles are paler than cooked ones');
  const plain = assets.makeAsset('strainer', { variant: 'tebo' });
  let shared = true;
  plain.getObjectByName('fill').traverse((m) => { if (m.isMesh && m.userData.ownMat) shared = false; });
  assert.ok(shared, 'the default (cooked) strainer keeps the shared material and the v95 look');
});

// ---------------------------------------------------------------- min sizes

test('readableSize / minSize / warnIfTiny', { skip }, async () => {
  const { size, THREE } = await load();
  const mesh = (g) => new THREE.Mesh(g, new THREE.MeshBasicMaterial());
  const key = mesh(new THREE.BoxGeometry(0.04, 0.12, 0.02));
  assert.ok(Math.abs(size.readableSize(key) - Math.sqrt(0.12 * 0.04)) < 1e-6, 'a key reads as the mean of its two largest sides');
  const pearl = mesh(new THREE.SphereGeometry(0.01, 8, 6));
  const k = size.minSize(pearl, 0.12);
  assert.ok(Math.abs(size.readableSize(pearl) - 0.12) < 1e-3 && k > 5, `minSize scales a 2 cm pearl to 12 cm (x${k.toFixed(1)})`);
  const big = mesh(new THREE.SphereGeometry(0.2, 8, 6));
  assert.equal(size.minSize(big, 0.12), 1, 'never scales down');
  assert.equal(big.scale.x, 1);
  const { r: w1, lines } = quiet(() => size.warnIfTiny(mesh(new THREE.SphereGeometry(0.03, 8, 6)), 'pickable', 'pearl-3'));
  assert.ok(w1 && /"pearl-3" reads 6\.0 cm across: too small for a thing to find/.test(lines[0][1]), 'a 6 cm pearl is a tiny collectible');
  const { r: w2 } = quiet(() => size.warnIfTiny(mesh(new THREE.SphereGeometry(0.03, 8, 6)), 'pickable', 'ball'));
  assert.equal(w2, false, 'a 6 cm ball is fine as a pickable');
  const sw = mesh(new THREE.BoxGeometry(0.02, 0.01, 0.02));
  const { r: w3 } = quiet(() => size.warnIfTiny(sw, 'pressable', 'switch'));
  assert.ok(w3, 'a 2 cm button is too small to press');
  const { r: w4 } = quiet(() => size.warnIfTiny(sw, 'pressable', 'switch'));
  assert.equal(w4, false, 'warns once per object');
});

test('pickable() and pressable() warn once in the console for tiny objects, on their first frame in the scene', { skip }, async () => {
  const { held, THREE } = await load();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const rig = new THREE.Group();
  scene.add(rig);
  rig.add(camera);
  const sp = () => { const o = new THREE.Object3D(); rig.add(o); return o; };
  rig.raySpaces = { left: sp(), right: sp() };
  rig.gripSpaces = { left: sp(), right: sp() };
  const entities = [];
  const entity = (o) => {
    const comps = new Map();
    const e = { index: entities.length, object3D: o, hasComponent: (c) => comps.has(c), addComponent(c, v) { comps.set(c, v ?? {}); return e; }, removeComponent(c) { comps.delete(c); return e; } };
    o.entityIdx = e.index;
    entities.push(e);
    return e;
  };
  const systems = [];
  const world = {
    scene, camera, player: rig,
    renderer: { xr: { isPresenting: false } },
    input: { xr: { gamepads: {}, getSelectState: () => ({}), getPrimaryInputSource: () => null, multiPointers: {} } },
    entityManager: { getEntityByIndex: (i) => entities[i] ?? null },
    createTransformEntity(o, opts) { (opts?.parent?.object3D ?? scene).add(o); return entity(o); },
    getSystem: (S) => systems.find((s) => s instanceof S),
    registerSystem(S) { const s = new S(); s.world = world; s.scene = scene; s.camera = camera; s.init?.(); systems.push(s); },
  };
  const mesh = (r) => new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), new THREE.MeshBasicMaterial());
  const tinyPearl = mesh(0.02);
  const okPearl = mesh(0.07);
  const tinyButton = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.01, 0.015), new THREE.MeshBasicMaterial());
  const later = mesh(0.01);
  const { lines } = quiet(() => {
    world.createTransformEntity(tinyPearl);
    world.createTransformEntity(okPearl);
    world.createTransformEntity(tinyButton);
    held.pickable(world, tinyPearl, { name: 'pearl-1' });
    held.pickable(world, okPearl, { name: 'pearl-2' });
    held.pressable(world, tinyButton, { name: 'buzzer' });
    held.pickable(world, later, { name: 'coin-1' }); // not in the scene yet
    for (const s of systems) s.update(1 / 60);
    for (const s of systems) s.update(1 / 60);
  });
  const warned = lines.filter(([k, l]) => k === 'warn' && /reads .* cm across/.test(l)).map(([, l]) => l);
  assert.equal(warned.length, 2, `two warnings: ${warned.join(' | ')}`);
  assert.ok(warned.some((l) => /"pearl-1" reads 4\.0 cm/.test(l)) && warned.some((l) => /"buzzer" reads 1\.5 cm/.test(l)));
  const { lines: placed } = quiet(() => {
    world.createTransformEntity(later);
    for (const s of systems) s.update(1 / 60);
  });
  assert.ok(placed.some(([, l]) => /"coin-1" reads 2\.0 cm/.test(l)), 'an object placed later is checked on its first frame in the scene');
});

// ---------------------------------------------------------------- check

const SCAFFOLD_VITE = `import { iwsdkDev } from '@iwsdk/vite-plugin-dev';
import { defineConfig } from 'vite';

export default defineConfig({ plugins: [iwsdkDev()] });
`;

function project(starter = 'sandbox') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iwsdk-blocks-v96-'));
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
  write('src/robot.ts', 'export {};\n'); // the fresh scaffold's demo, which `use` replaces
  if (starter) {
    const r = spawnSync(process.execPath, [CLI, 'use', starter, '--dir', dir], { encoding: 'utf8' });
    assert.equal(r.status, 0, `use ${starter}: ${r.stdout}${r.stderr}`);
  }
  return dir;
}
const check = (dir) => spawnSync(process.execPath, [CLI, 'check', '--dir', dir], { encoding: 'utf8' }).stdout;
const SMALL = /WARN src\/\S+:\d+: \w+ is (a thing to find or collect|a topping or piece that shows the state|a pickable object|a pressable object) but reads about/;

const SMALL_ITEMS = `import { Mesh, MeshStandardMaterial, SphereGeometry, BoxGeometry, type World } from '@iwsdk/core';
import { pickable, pressable } from './blocks/held/held.js';
import { makeProp } from './blocks/props/props.js';
import { makeAsset } from './blocks/assets/index.js';
const mat = new MeshStandardMaterial();
export function items(world: World): void {
  const pearlGeo = new SphereGeometry(0.02, 16, 12);
  const pearl = new Mesh(pearlGeo, mat);
  pressable(world, pearl, { name: 'pearl-1', onPress: () => {} });
  const gem = makeProp('gem', { variant: 'crystal', color: '#f5f0ff', scale: 0.55 });
  gem.position.set(1, 1, 1);
  const egg = new Mesh(new SphereGeometry(0.01, 8, 6), mat);
  const key = makeAsset('keys', { variant: 'brass' });
  key.scale.setScalar(0.5);
  pickable(world, key, { name: 'brass-key-1' });
  const button = new Mesh(new BoxGeometry(0.02, 0.01, 0.02), mat);
  pressable(world, button, { name: 'go' });
  void egg;
}
`;

test('check WARNs tiny collectibles, toppings, pickables and pressables built at a literal size; big or computed sizes pass', { skip }, () => {
  const dir = project('sandbox');
  fs.writeFileSync(path.join(dir, 'src/items.ts'), SMALL_ITEMS);
  const out = check(dir);
  assert.match(out, /WARN src\/items\.ts:8: pearl is a thing to find or collect but reads about 4\.0 cm across .*minSize\(pearl, 0\.12\)/);
  assert.match(out, /WARN src\/items\.ts:10: gem is a thing to find or collect but reads about 6\.3 cm across \(6\.1 x 5\.0 x 6\.6 cm from makeProp\('gem', \{ scale: 0\.55 \}\)\)/);
  assert.match(out, /WARN src\/items\.ts:12: egg is a topping or piece that shows the state but reads about 2\.0 cm/);
  assert.match(out, /WARN src\/items\.ts:13: key is a thing to find or collect but reads about [0-9.]+ cm across/);
  assert.match(out, /WARN src\/items\.ts:16: button is a pressable object but reads about 2\.0 cm/);
  // the fixes: bigger geometry, minSize, a bigger scale
  const fixed = SMALL_ITEMS.replace('new SphereGeometry(0.02, 16, 12)', 'new SphereGeometry(0.075, 16, 12)')
    .replace("scale: 0.55 });", 'scale: 1.4 });')
    .replace('new SphereGeometry(0.01, 8, 6)', 'new SphereGeometry(0.03, 8, 6)')
    .replace('key.scale.setScalar(0.5);', 'key.scale.setScalar(1.8);')
    .replace('new BoxGeometry(0.02, 0.01, 0.02)', 'new BoxGeometry(0.05, 0.02, 0.05)');
  fs.writeFileSync(path.join(dir, 'src/items.ts'), fixed);
  assert.doesNotMatch(check(dir), SMALL);
  // minSize() and computed scales are left to the runtime warning
  fs.writeFileSync(path.join(dir, 'src/items.ts'), SMALL_ITEMS.replace("  pressable(world, pearl, { name: 'pearl-1', onPress: () => {} });", "  minSize(pearl, 0.12);\n  pressable(world, pearl, { name: 'pearl-1', onPress: () => {} });").replace('key.scale.setScalar(0.5);', 'key.scale.setScalar(k);'));
  const partial = check(dir);
  assert.doesNotMatch(partial, /WARN src\/items\.ts:\d+: pearl is/);
  assert.doesNotMatch(partial, /WARN src\/items\.ts:\d+: key is/);
  // comments and strings never count
  fs.writeFileSync(path.join(dir, 'src/items.ts'), `// const pearl = new Mesh(new SphereGeometry(0.01), mat); pickable(world, pearl);\nexport const s = "const coin = new Mesh(new SphereGeometry(0.01), m); pressable(world, coin)";\n`);
  assert.doesNotMatch(check(dir), SMALL);
});

// Muse round 2 coral reef s2 on the v94 kit (judges: "pearls are tiny crystals"), its makePearls excerpt verbatim.
const CORAL_V94 = `import { RayInteractable, Vector3, type World } from '@iwsdk/core';
import { makeProp } from './blocks/props/props.js';
import { bob, spin } from './blocks/motion/motion.js';
export function pearls(world: World, PEARL_SPOTS: { pos: [number, number, number] }[], collectPearl: (i: number, p: Vector3) => void): void {
  PEARL_SPOTS.forEach((spot, i) => {
    const gem = makeProp('gem', { variant: 'crystal', color: '#f5f0ff', scale: 0.55 });
    gem.position.set(spot.pos[0], spot.pos[1], spot.pos[2]);
    gem.name = \`pearl-\${i + 1}\`;
    const entity = world.createTransformEntity(gem);
    entity.addComponent(RayInteractable);
    gem.addEventListener('pointerdown', () => { const p = new Vector3(); gem.getWorldPosition(p); collectPearl(i, p); entity.dispose(); });
    bob(gem, { amplitude: 0.06, speed: 2 });
    spin(gem, { speed: 1.8 });
  });
}
`;

test('check: round 2 (v94 coral reef s2 "pearls are tiny crystals" is flagged; the v95 round-2 apps are not)', { skip }, () => {
  const dir = project('sandbox');
  fs.writeFileSync(path.join(dir, 'src/coral.ts'), CORAL_V94);
  assert.match(check(dir), /WARN src\/coral\.ts:6: gem is a thing to find or collect but reads about 6\.3 cm across \(6\.1 x 5\.0 x 6\.6 cm from makeProp\('gem', \{ scale: 0\.55 \}\)\)/);
  // the v95 apps the coordinator unpacked (coral reef, ramen stall, castle archery, s1 and s2): pearls 15-17 cm, toppings on 16 cm bins
  const apps = fs.existsSync('/tmp/k96apps') ? fs.readdirSync('/tmp/k96apps').filter((a) => fs.existsSync(path.join('/tmp/k96apps', a, 'src/game.ts'))) : [];
  for (const app of apps) {
    const j = JSON.parse(spawnSync(process.execPath, [CLI, 'check', '--dir', path.join('/tmp/k96apps', app), '--json'], { encoding: 'utf8' }).stdout);
    assert.ok(!j.warnings.some((w) => /but reads about/.test(w)), `${app}: no small-item warning`);
  }
});

test('check: no small-item warning in any starter after a fresh use (with held, panel and assets added)', { skip }, () => {
  for (const starter of ['sandbox', 'arcade-targets', 'ball-toss', 'mr-room-game', 'browser-configurator', 'physics-toybox', 'showroom', 'spatial-dashboard', 'media-room', 'ar-placement']) {
    const dir = project(starter);
    spawnSync(process.execPath, [CLI, 'add', 'held', 'panel', 'assets', 'fx', '--dir', dir], { encoding: 'utf8' });
    assert.doesNotMatch(check(dir), SMALL, starter);
  }
});

test('fx block lists process.ts; assets expose userData.setState for other blocks', { skip }, async () => {
  const block = JSON.parse(fs.readFileSync(path.join(BLOCKS_SRC, 'fx/block.json'), 'utf8'));
  assert.ok(block.modules.some((m) => m.file === 'fx/process.ts'));
  const { assets } = await load();
  const pot = assets.makeAsset('cookingPot', { variant: 'stock' });
  assert.equal(typeof pot.userData.setState, 'function');
  assert.ok(!Object.keys(pot.userData).includes('setState'), 'not enumerable (clones and JSON stay clean)');
  pot.userData.setState('lid', 0);
  assert.equal(pot.getObjectByName('lid').visible, true);
});
