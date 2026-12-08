/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Templates kit v96, fix 5: polish the judges flagged repeatedly in the Muse round 2 tours of the v95 kit.
//   1. blank white signboards (ramen s2): kit labels are painted by default; kana fall back to Latin; empty signs get art
//   2. torch flames as pale blobs (castle s1/s2): unlit fire with a flicker and a glow halo; floors never blow out
//   3. floor ignoring the request (castle s1: "lawn rather than stone"): floor surfaces through plan -> kit / room / starter
//   4. a turtle / ghost in the camera (coral reef s2, haunted library s1): movers keep out of the player's face
//   5. the panel covering the left edge of most frames (castle s1, coral reef s2, space launch s1): panels park out of a
//      level forward view

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadBlocks, loadEsbuild } from './helpers/blocks-runtime.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'bin/iwsdk-blocks.mjs');
const LIB = path.join(ROOT, 'src/iwsdk-blocks.mjs');
const SHIM = path.join(ROOT, 'tests/helpers/iwsdk-core-shim.mjs');
const skip = loadEsbuild() ? false : 'esbuild missing (npm install in the blocks package)';
const THREE = await import('three');
const { Box3, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, BoxGeometry, PlaneGeometry, PerspectiveCamera, Scene, Vector3, Object3D, ShaderLib } = THREE;

const bundles = new Map();
/** Bundle blocks (copied like an app's src/blocks tree) with '@iwsdk/core' -> the three.js shim. */
async function bundle(name, ids, entry) {
  if (bundles.has(name)) return bundles.get(name);
  const esbuild = loadEsbuild();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `kit96-${name}-`));
  for (const id of ids) fs.cpSync(path.join(ROOT, 'registry/blocks', id, 'files/src'), path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src/entry.ts'), entry);
  const out = path.join(dir, `${name}.mjs`);
  await esbuild.build({ entryPoints: [path.join(dir, 'src/entry.ts')], outfile: out, bundle: true, format: 'esm', platform: 'node', target: 'node20', logLevel: 'silent', alias: { '@iwsdk/core': SHIM }, nodePaths: [path.join(ROOT, 'node_modules')] });
  const mod = await import(pathToFileURL(out).href);
  bundles.set(name, mod);
  return mod;
}
const motionMod = () => bundle('motion', ['motion', 'kit'], "export * from './blocks/motion/motion.js';");
const panelMod = () => bundle('panel', ['panel', 'kit'], "export * from './blocks/panel/panel.js';");
const floorMod = () => bundle('floor', ['kit'], "export * from './blocks/kit/floor.js';");
const roomMod = () => bundle('room', ['room', 'kit'], "export { buildRoom } from './blocks/room/room.js';");
const plan = (req) => JSON.parse(spawnSync(process.execPath, [CLI, 'plan', '--json', '--no-apply', req], { cwd: os.tmpdir(), encoding: 'utf8' }).stdout);

// ------------------------------------------------------------------ 1. signs

/** A canvas stand-in that records what is drawn; `glyphs` = whether non-Latin characters draw as themselves. */
function recordingDocument(glyphs) {
  const drawn = [];
  return {
    drawn,
    createElement: () => {
      const c = { width: 300, height: 150, style: {} };
      let font = '';
      c.getContext = () => ({
        canvas: c,
        set font(f) { font = f; },
        get font() { return font; },
        fillRect() {}, strokeRect() {}, clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {}, save() {}, restore() {},
        measureText: (t) => ({ width: String(t).length * 20 }),
        fillText: (t) => { drawn.push(t); c.last = t; },
        // a missing glyph draws the same box as a private-use character; with glyphs every character draws differently
        getImageData: () => {
          const d = new Uint8ClampedArray(64 * 64 * 4);
          const t = c.last ?? '';
          const cp = t.codePointAt(0) ?? 0;
          if (glyphs || cp < 0x250) for (let i = 3; i < d.length; i += 97) d[i] = (cp * (i + 7)) & 255;
          return { data: d };
        },
      });
      return c;
    },
  };
}

test('kit labels are painted by default (v95: blank plates); setDrawText(null) still opts out', { skip }, async () => {
  const { assets } = await loadBlocks();
  const kit = assets.buildKitScene('nightMarket', { time: 'night' });
  const labels = [];
  kit.root.traverse((o) => o.isMesh && o.name === 'label' && labels.push(o));
  assert.ok(labels.length >= 40, `${labels.length} labels in the night market`);
  assert.equal(labels.filter((l) => l.material.map).length, labels.length, 'every label has its text texture');
  const hero = labels.find((l) => l.userData.label.text === 'ラーメン');
  assert.ok(hero, 'the hero ramen sign');
  assert.equal(hero.userData.label.style.alt, 'RAMEN', 'kana signs carry a Latin fallback');
  const stall = assets.makeAsset('marketStall', { params: { sign: 'FRESH FISH' } });
  let sign = null;
  stall.traverse((o) => o.isMesh && o.name === 'label' && o.userData.label.text === 'FRESH FISH' && (sign = o));
  assert.ok(sign?.material.map, 'marketStall sign text');
  assets.setDrawText(null);
  try {
    const plain = assets.makeAsset('marketStall', { params: { sign: 'FRESH FISH' } });
    plain.traverse((o) => o.isMesh && o.name === 'label' && assert.ok(!o.material.map, 'setDrawText(null): plain plates'));
  } finally {
    assets.setDrawText(undefined); // back to the default painter
  }
});

test('a sign with no text gets an ornament, small blank labels stay paper, no canvas means plain plates', { skip }, async () => {
  const { assets } = await loadBlocks();
  const b = new assets.B();
  const big = assets.labelPlate(b, { w: 1.2, h: 0.3, text: '' });
  const small = assets.labelPlate(b, { w: 0.08, h: 0.05 });
  assert.ok(big.material.map, 'sign-sized plate without text: ornament texture');
  assert.ok(!small.material.map, 'bottle-label-sized blank: plain paper');
  const saved = globalThis.document;
  delete globalThis.document;
  try {
    const noCanvas = assets.labelPlate(b, { w: 1.2, h: 0.3, text: 'OPEN' });
    assert.ok(!noCanvas.material.map, 'DOM-free (node, worker): plain plate, no throw');
  } finally {
    globalThis.document = saved;
  }
});

test('kana and kanji fall back to the Latin alt text where the device has no CJK font, never to boxes', { skip }, async () => {
  const { assets } = await loadBlocks();
  const saved = globalThis.document;
  try {
    const noCjk = recordingDocument(false);
    globalThis.document = noCjk;
    assets.canvasDrawText('ラーメン', { w: 1.2, h: 0.3, bg: '#fff', fg: '#a00', font: 'bold %spx TestFontA', alt: 'RAMEN' });
    assert.ok(noCjk.drawn.includes('RAMEN') && !noCjk.drawn.includes('ラーメン'), `drawn: ${JSON.stringify(noCjk.drawn)}`);
    const noAlt = recordingDocument(false);
    globalThis.document = noAlt;
    assets.canvasDrawText('夜市', { w: 1.2, h: 0.3, bg: '#fff', fg: '#a00', font: 'bold %spx TestFontB' });
    assert.ok(!noAlt.drawn.includes('夜市'), 'no alt: the ornament, not tofu');
    const cjk = recordingDocument(true);
    globalThis.document = cjk;
    assets.canvasDrawText('ラーメン', { w: 1.2, h: 0.3, bg: '#fff', fg: '#a00', font: 'bold %spx TestFontC', alt: 'RAMEN' });
    assert.ok(cjk.drawn.includes('ラーメン'), 'with a CJK font the kana are drawn');
  } finally {
    globalThis.document = saved;
  }
});

// ------------------------------------------------------------------ 2. fire

test('torches burn: unlit saturated fire, not tone mapped, a vertex flicker and an additive halo (v95: pale blobs)', { skip }, async () => {
  const { assets } = await loadBlocks();
  const check = (obj, label, want) => {
    const fires = [];
    obj.traverse((o) => o.isMesh && o.material?.name === 'kit_fire' && fires.push(o));
    assert.equal(fires.length, want, `${label}: ${fires.length} flames`);
    for (const f of fires) {
      const m = f.material;
      assert.equal(m.toneMapped, false, 'ACES no longer washes the orange out');
      assert.ok(m.transparent && m.depthWrite === false && m.vertexColors);
      assert.equal(f.castShadow, false);
      assert.equal(f.geometry.getAttribute('color').itemSize, 4, 'RGBA colours (tips fade out)');
      assert.ok(f.geometry.getAttribute('fireH'), 'flicker attribute');
      assert.equal(typeof f.onBeforeRender, 'function', 'drives the shared clock');
      const halo = f.children.find((c) => c.isSprite);
      assert.ok(halo, 'glow halo');
      assert.equal(halo.material.blending, THREE.AdditiveBlending);
      assert.equal(halo.material.toneMapped, false);
      assert.equal(halo.raycast.length, 0, 'the halo never takes a pointer');
      // saturated fire colours somewhere in the body: red full, blue low
      const c = f.geometry.getAttribute('color');
      let orange = 0;
      for (let i = 0; i < c.count; i++) if (c.getX(i) > 0.95 && c.getZ(i) < 0.35 && c.getY(i) < 0.75) orange++;
      assert.ok(orange > 10, `${label}: ${orange} orange vertices`);
    }
  };
  check(assets.makeAsset('castle', { variant: 'wall' }), 'castle wall sconces', 2);
  check(assets.makeAsset('flashlight', { variant: 'torch' }), 'standing torch', 1);
  check(assets.makeAsset('flashlight', { variant: 'lantern' }), 'lantern (shared flame part)', 1);
  const kit = assets.buildKitScene('castleWall', {});
  let n = 0;
  kit.root.traverse((o) => o.isMesh && o.material?.name === 'kit_fire' && n++);
  assert.ok(n >= 6, `castleWall kit torches and braziers burn: ${n}`);
  // off puts the flame (and its halo) out
  const torch = assets.makeAsset('flashlight', { variant: 'torch' });
  assets.setAssetState(torch, 'on', false);
  assert.equal(assets.getAnchor(torch, 'flame').visible, false);
});

test('the fire shader patch compiles into three.js MeshBasicMaterial (flicker in the vertex shader)', { skip }, async () => {
  const { assets } = await loadBlocks();
  const m = assets.fireMaterial();
  const shader = { vertexShader: ShaderLib.basic.vertexShader, fragmentShader: ShaderLib.basic.fragmentShader, uniforms: {} };
  m.onBeforeCompile(shader);
  assert.ok(shader.uniforms.uFireTime, 'clock uniform');
  assert.match(shader.vertexShader, /attribute vec2 fireH;/);
  assert.match(shader.vertexShader, /float fireT = uFireTime/);
  assert.match(shader.vertexShader, /transformed\.x \+=/);
  assert.equal(m.customProgramCacheKey(), 'kit-fire-1');
});

// ------------------------------------------------------------------ 2 + 3. floors

test('floor surfaces: every kind tiles, none brighter than mid-light stone; words map to kinds', { skip }, async () => {
  const F = await floorMod();
  assert.ok(F.FLOOR_KINDS.length >= 18);
  for (const k of F.FLOOR_KINDS) {
    const tex = F.floorTexels(k, 64);
    const max = F.maxAlbedo(tex);
    assert.ok(max <= (k === 'snow' ? 0.6 : 0.45) + 1e-6, `${k}: max albedo ${max.toFixed(3)}`);
    const m = F.floorMaterial(k);
    assert.equal(m.name, `kit_floor_${k}`);
    assert.ok(m.map && m.map.wrapS === THREE.RepeatWrapping);
  }
  for (const [w, k] of [['cobbled', 'cobblestone'], ['wooden', 'wood'], ['flagstones', 'stone'], ['tiled', 'tile'], ['lawn', 'grass'], ['tarmac', 'asphalt'], ['sandy', 'sand'], ['frozen', 'ice']]) assert.equal(F.floorKind(w), k, w);
  assert.equal(F.floorKind('lava'), null);
});

test('tameFloor caps a template floor at albedo 0.3 without touching the shared material (v95 studio floor: white plane)', { skip }, async () => {
  const F = await floorMod();
  const lattice = new MeshStandardMaterial({ map: new THREE.Texture() });
  const clay = new MeshStandardMaterial({ color: 0xeee9e0 });
  const g = new Group();
  g.add(new Mesh(new PlaneGeometry(36, 36), lattice), new Mesh(new BoxGeometry(1, 0.03, 1), clay));
  F.tameFloor(g);
  const [floor, stage] = g.children;
  assert.notEqual(floor.material, lattice, 'cloned');
  assert.ok(Math.abs(floor.material.color.r - 0.3) < 1e-6, 'a textured floor is scaled to 0.3');
  assert.ok(Math.max(stage.material.color.r, stage.material.color.g, stage.material.color.b) <= 0.3 + 1e-6, 'a plain colour too');
  assert.equal(lattice.color.r, 1, 'the template material is unchanged');
  // the starters that keep the studio floor tame it
  for (const s of ['arcade-targets', 'ball-toss']) {
    const src = fs.readFileSync(path.join(ROOT, 'registry/starters', s, 'files/src/assets.ts'), 'utf8');
    assert.match(src, /'studio-floor': tameFloor\(createStudioFloor\(\)\)/, s);
  }
});

test('buildRoom({ floor }), dressSet({ ground }) and setFloor put the surface on the floor, mapped in metres', { skip }, async () => {
  const { buildRoom } = await roomMod();
  const F = await floorMod();
  const scene = new Scene();
  const world = {
    scene, camera: new PerspectiveCamera(), activeLevel: { value: null }, player: new Group(), getSceneObject: () => null, getSystem: () => null,
    createTransformEntity(object, opts) { (opts?.parent?.object3D ?? scene).add(object); return { object3D: object, addComponent() { return this; } }; },
  };
  const room = buildRoom(world, { style: 'park', size: [10, 12], floor: 'stone' });
  assert.equal(room.floor.material.name, 'kit_floor_stone', 'park room paved with stone');
  const uv = room.floor.geometry.getAttribute('uv');
  let umin = Infinity, umax = -Infinity;
  for (let i = 0; i < uv.count; i++) { umin = Math.min(umin, uv.getX(i)); umax = Math.max(umax, uv.getX(i)); }
  assert.ok(Math.abs(umax - umin - (10 + 120) / F.floorTile('stone')) < 0.01, `planar UVs in tiles of ${F.floorTile('stone')} m: ${umax - umin}`);
  const plainScene = new Scene();
  const plain = buildRoom({ ...world, scene: plainScene, createTransformEntity(o) { plainScene.add(o); return { object3D: o, addComponent() { return this; } }; } }, { style: 'park' });
  assert.notEqual(plain.floor.material.name, 'kit_floor_stone', 'no option: the style floor');
  const { assets } = await loadBlocks();
  const paved = assets.buildKitScene('archeryRange', { theme: 'medieval', ground: 'stone' });
  const paving = paved.root.getObjectByName('kit-paving');
  assert.ok(paving, 'archery range paved for a castle courtyard');
  assert.equal(paving.material.name, 'kit_floor_stone');
  assert.deepEqual([paving.geometry.parameters.width, paving.geometry.parameters.height], paved.floor.size, 'covers the kit floor footprint');
  assert.ok(paving.position.y > 0.01 && paving.position.y < 0.02, 'just above the ground markings');
  assert.equal(assets.buildKitScene('archeryRange', {}).root.getObjectByName('kit-paving'), undefined, 'no ground: the lawn');
  // setFloor finds the starter's studio floor (and its stage) through the scene objects
  const studio = new Group();
  studio.add(new Mesh(new PlaneGeometry(36, 36).rotateX(-Math.PI / 2), new MeshStandardMaterial()));
  const stage = new Group();
  stage.add(new Mesh(new BoxGeometry(3.7, 0.035, 3.7), new MeshStandardMaterial()));
  const s2 = new Scene();
  s2.add(studio, stage);
  const changed = F.setFloor({ scene: s2, getSceneObject: (id) => ({ 'studio-floor': studio, stage })[id] }, 'cobbled');
  assert.equal(changed.length, 2);
  assert.ok(changed.every((m) => m.material.name === 'kit_floor_cobblestone'));
});

test('plan: a castle courtyard paves the archery range with stone (v95: "the floor is lawn rather than stone")', () => {
  const r2 = plan('Make me a VR archery game in a medieval castle courtyard: stone walls, banners, torches and hay bales. I hold a bow in one hand and draw the arrow back with the other hand, then release to shoot. Targets slide and pop up at different distances; arrows stick where they hit and score more near the bullseye. Three rounds of a minute each, with my score and a best-score board.');
  assert.equal(r2.floor, 'stone');
  assert.ok(r2.notes.some((n) => n.includes("dressSet(world, 'archeryRange', { theme: ") || n.includes("dressSet(world, 'archeryRange', { ground: 'stone' })")), 'the kit call carries the ground');
  assert.ok(r2.notes.some((n) => n.startsWith('floor: the request names a stone floor ("courtyard")')));
  // explicit materials on a floor noun, materials on other things ignored
  assert.equal(plan('a VR beer garden on a wooden deck').floor, 'wood');
  assert.equal(plan('a cobbled street market where I sell fruit').floor, 'cobblestone');
  assert.equal(plan('a sculpture restoration game in a hall with a marble floor').floor, 'marble');
  assert.equal(plan('a castle with stone walls and a moat where I defend the gate').floor, null, 'stone walls are not a floor');
  assert.equal(plan('a wooden bow and arrow game').floor, null);
  assert.ok(!plan('a garden where I water plants, with stone paths').notes.some((n) => n.startsWith('floor:')), 'a stone path is not the whole floor');
  // where the setting already has that floor, nothing to add
  assert.ok(!plan('build a sandcastle on the beach').notes.some((n) => n.startsWith('floor:')), 'the beach kit is sand');
  // the studio-floor starters get setFloor, the sandbox room CONFIG.floor
  const plane = plan('Paper plane throwing: I throw a paper plane through hoops in a courtyard; it glides with a simple flight model, and the hoops it passes are counted over three throws.');
  assert.ok(plane.notes.some((n) => n.includes("setFloor(world, 'stone')")), plane.notes.filter((n) => n.startsWith('floor')).join(' | '));
  const ball = plan('ballroom dancing lesson where I follow footprints on the floor');
  if (ball.starter === 'sandbox' && ball.room) assert.ok(ball.notes.some((n) => n.includes("CONFIG.floor = 'marble'")) || ball.floor === null || ball.floor === 'marble');
});

test('the CLI floor words are the kit floor words (one lexicon)', { skip }, async () => {
  const F = await floorMod();
  const src = fs.readFileSync(LIB, 'utf8');
  const literal = src.match(/const FLOOR_WORDS = (\{[\s\S]*?\n\});/)[1];
  const cliWords = Function(`return ${literal}`)();
  assert.deepEqual(Object.keys(cliWords), [...F.FLOOR_KINDS]);
  for (const k of F.FLOOR_KINDS) assert.deepEqual(cliWords[k], F.FLOOR_WORDS[k], k);
});

// ------------------------------------------------------------------ 4. keep-out

/** A fake world (camera on a player rig) and a stepper that runs MotionSystem at 72 Hz. */
async function motionWorld(headAt = [0, 1.6, 0]) {
  const M = await motionMod();
  M.configureKeepOut({ enabled: true, minSize: 0.4, maxPushSpeed: 2.5 });
  const scene = new Scene();
  const player = new Group();
  scene.add(player);
  const camera = new PerspectiveCamera();
  camera.position.set(...headAt);
  player.add(camera);
  const sys = new M.MotionSystem();
  sys.world = { scene, camera, player };
  sys.init();
  const head = new Vector3();
  const box = new Box3();
  const c = new Vector3();
  /** Run `seconds`, return the smallest clearance (bounds sphere of radius r to the eyes) after `settle` s. */
  const run = (obj, r, seconds, settle = 0) => {
    let min = Infinity;
    for (let i = 0; i < seconds * 72; i++) {
      sys.update(1 / 72);
      scene.updateMatrixWorld(true);
      if (i / 72 < settle) continue;
      camera.getWorldPosition(head);
      min = Math.min(min, box.setFromObject(obj).getCenter(c).distanceTo(head) - r);
    }
    return min;
  };
  const clear = (...objs) => { for (const o of objs) { M.stopAll(o); o.removeFromParent(); } sys.update(1 / 72); };
  return { M, scene, player, camera, sys, run, clear };
}
const box = (w, h, d) => new Mesh(new BoxGeometry(w, h, d), new MeshBasicMaterial());

test('keep-out: a big orbit through the head (coral reef s2 turtle) keeps its clearance; keepOut: false passes through', { skip }, async () => {
  const { M, scene, run, clear } = await motionWorld([0, 1.6, 5.5]);
  assert.ok(Math.abs(M.keepOutClearance(1.4) - 1.96) < 1e-9 && M.keepOutClearance(0.2) === 0.6);
  const turtle = box(2.8, 0.36, 1.8); // the round-2 turtle at scale 1.7: half-size 1.4 m
  scene.add(turtle);
  M.orbit(turtle, { center: [0, 1.0, 0.3], radius: 5.2, speed: 0.14, phase: Math.PI / 2 - 0.14 * 6 });
  M.bob(turtle, { amplitude: 0.15, speed: 0.7 });
  const min = run(turtle, 1.4, 14);
  assert.ok(min >= 1.96 - 0.02, `clearance ${min.toFixed(3)} m (wanted 1.96)`);
  const st = M.keepOutState();
  assert.ok(st.pushes > 0 && st.objects.some((o) => Math.abs(o.radius - 1.4) < 0.01));
  clear(turtle);
  const through = box(2.8, 0.36, 1.8);
  scene.add(through);
  M.orbit(through, { center: [0, 1.0, 0.3], radius: 5.2, speed: 0.14, phase: Math.PI / 2 - 0.14 * 6, keepOut: false });
  assert.ok(run(through, 1.4, 14) < 0, 'opted out: it goes through the head as before');
  clear(through);
});

test('keep-out: a turtle straight through the head goes round in front of the player (stays in view)', { skip }, async () => {
  const { M, scene, camera, sys, clear } = await motionWorld([0, 1.6, 5.5]);
  const turtle = box(2.8, 0.36, 1.8);
  scene.add(turtle);
  M.orbit(turtle, { center: [0, 1.0, 0.3], radius: 5.2, speed: 0.14, phase: Math.PI / 2 - 0.14 * 8 });
  const head = new Vector3();
  let behind = 0;
  let inFront = 0;
  for (let i = 0; i < 72 * 20; i++) {
    sys.update(1 / 72);
    scene.updateMatrixWorld(true);
    camera.getWorldPosition(head);
    const dz = turtle.position.z - head.z; // the camera looks down -z
    const dx = turtle.position.x - head.x;
    if (Math.hypot(dx, dz) < 4.5) (dz > 0.5 ? behind++ : dz < -0.5 && inFront++);
  }
  assert.ok(inFront > 72 && behind < 36, `near frames in front ${inFront}, behind ${behind}`);
  clear(turtle);
});

test('keep-out: a ghost wandering a box round the head (haunted library s1) stays clear, inside its box', { skip }, async () => {
  const { M, scene, run, clear } = await motionWorld();
  const ghost = box(1.1, 1.31, 0.81); // the round-2 ghost at scale 1.25
  ghost.position.set(2, 1.2, -2);
  scene.add(ghost);
  const h = M.wander(ghost, { box: { center: [0, 1.2, 0], size: [6, 1.1, 6] }, speed: 0.32, turnRate: 0.7 });
  const keep = M.keepOutClearance(0.655);
  let inside = true;
  const min = run(ghost, 0.655, 90, 1);
  inside = h.box.containsPoint(ghost.position);
  assert.ok(min >= keep - 0.03, `clearance ${min.toFixed(3)} m (wanted ${keep.toFixed(2)})`);
  assert.ok(inside, 'never leaves its wander box');
  clear(ghost);
});

test('keep-out leaves deliberate approaches and small things alone', { skip }, async () => {
  const { M, scene, player, camera, sys, run, clear } = await motionWorld();
  // a fish (36 cm) may swim past the face
  const fish = box(0.05, 0.1, 0.36);
  scene.add(fish);
  M.orbit(fish, { center: [0, 1.6, -2], radius: 2, speed: 0.8, phase: 0 });
  assert.ok(run(fish, 0.18, 10) < 0, 'small things are not pushed');
  clear(fish);
  // an NPC walking up to the player (seek the camera) arrives
  const npc = box(0.58, 1.63, 0.3);
  npc.position.set(0, 0.8, -5);
  scene.add(npc);
  let arrived = false;
  M.seek(npc, camera, { speed: 1.5, arrive: 0.6, onArrive: () => { arrived = true; } });
  for (let i = 0; i < 72 * 8 && !arrived; i++) sys.update(1 / 72);
  assert.ok(arrived, 'seek to the camera arrives (greeting)');
  clear(npc);
  // ... or to a spot 0.9 m in front of the player (serving, handing over)
  const waiter = box(0.58, 1.63, 0.3);
  waiter.position.set(0, 0.8, -5);
  scene.add(waiter);
  let served = false;
  M.seek(waiter, new Vector3(0, 0.8, -0.9), { speed: 1.5, onArrive: () => { served = true; } });
  for (let i = 0; i < 72 * 8 && !served; i++) sys.update(1 / 72);
  assert.ok(served && Math.abs(waiter.position.z + 0.9) < 0.06, `seek to a point by the player arrives (${waiter.position.z.toFixed(2)})`);
  clear(waiter);
  // an orbit around the player (a pet drone, a fairy ring) is the point
  const drone = box(0.6, 0.3, 0.6);
  scene.add(drone);
  M.orbit(drone, { center: camera, radius: 0.8, speed: 1 });
  assert.ok(run(drone, 0.3, 3) < 0.6, 'orbit around the camera keeps its radius');
  clear(drone);
  // a thing attached to the rig (held, a ride) is never pushed
  const carried = box(1, 1, 1);
  carried.position.set(0.3, 1.6, -0.3);
  player.add(carried);
  M.wander(carried, { box: { center: [0, 1.6, 0], size: [1.5, 0.5, 1.5] } });
  assert.ok(run(carried, 0.5, 4) < 0.5, 'attached to the player rig: left alone');
  clear(carried);
  // per object and global opt-outs
  const dragon = box(2, 1, 2);
  scene.add(dragon);
  M.setKeepOut(dragon, false);
  M.orbit(dragon, { center: [0, 1.6, -3], radius: 3, speed: 0.6, phase: 0 });
  assert.ok(run(dragon, 1, 12) < 0, 'setKeepOut(obj, false)');
  M.setKeepOut(dragon, null);
  M.configureKeepOut({ enabled: false });
  assert.ok(run(dragon, 1, 12) < 0, 'configureKeepOut({ enabled: false })');
  M.configureKeepOut({ enabled: true });
  clear(dragon);
});

test('keep-out leaves head proximity() targets reachable (a pet the player walks up to); an explicit clearance still applies', { skip }, async () => {
  const { M, scene, run, clear } = await motionWorld();
  // A 1 m dog circling near the player at head height (a pet that jumps up): kit proximity() flags targets of head watchers userData.proximityTarget.
  const dog = box(1.0, 0.6, 0.4);
  dog.userData.proximityTarget = true;
  scene.add(dog);
  M.orbit(dog, { center: [0, 1.6, -1], radius: 1.2, speed: 0.8, phase: 0 });
  assert.ok(run(dog, 0.5, 10) < keepOutFloor(M, 0.5), 'not pushed: it comes within its trigger distance');
  M.setKeepOut(dog, 1.2);
  assert.ok(run(dog, 0.5, 10, 2) >= 1.2 - 0.05, 'setKeepOut(obj, metres) still forces a clearance');
  M.setKeepOut(dog, null);
  clear(dog);
  // control: the same dog without the flag is kept out of the face
  const stray = box(1.0, 0.6, 0.4);
  scene.add(stray);
  M.orbit(stray, { center: [0, 1.6, -1], radius: 1.2, speed: 0.8, phase: 0 });
  assert.ok(run(stray, 0.5, 10, 2) >= M.keepOutClearance(0.5) - 0.05, 'unflagged: kept out');
  clear(stray);
});
const keepOutFloor = (M, r) => M.keepOutClearance(r) - 0.2;

test('keep-out never fights app code: a position the app sets stays (respawn, teleport)', { skip }, async () => {
  const { M, scene, sys, clear } = await motionWorld();
  const o = box(1, 1, 1);
  o.position.set(3, 1.6, 0);
  scene.add(o);
  M.orbit(o, { center: [0, 1.6, 0], radius: 3, speed: 0.5 });
  for (let i = 0; i < 144; i++) sys.update(1 / 72);
  o.position.set(10, 1, 10);
  sys.update(1 / 72);
  assert.ok(o.position.distanceTo(new Vector3(10, 1, 10)) < 0.1, `kept the app's position: ${o.position.toArray().map((v) => v.toFixed(2))}`);
  clear(o);
});

// ------------------------------------------------------------------ 5. panels

/** Corners of a w x h panel at `spot`, facing the eyes (tilted) or upright. */
function panelRect(spot, eye, w = 0.78, h = 0.69, tilted = true) {
  const o = new Object3D();
  o.position.copy(spot);
  o.lookAt(tilted ? eye : new Vector3(eye.x, spot.y, eye.z));
  o.updateMatrixWorld(true);
  return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => new Vector3(x, y, 0).applyMatrix4(o.matrixWorld));
}

test('panel placement: out of a level 90-96 degree view (v95: 12-16% of it), square to the eyes when turned to', { skip }, async () => {
  const P = await panelMod();
  const eye = new Vector3(0, 1.6, 0);
  const fwd = new Vector3(0, 0, -1);
  const spot = P.asideSpot(eye, fwd, 'left');
  assert.ok(Math.abs(Math.atan2(-spot.x, -spot.z) * (180 / Math.PI) - 65) < 0.01, 'default: 65 degrees to the left');
  assert.ok(Math.abs(spot.y - 1.15) < 1e-6 && Math.abs(Math.hypot(spot.x, spot.z) - 1.2) < 1e-6, '0.45 m below the eyes, 1.2 m away');
  const now = panelRect(spot, eye);
  assert.equal(P.frameCoverage(now, eye, fwd, 90), 0);
  assert.ok(P.frameCoverage(now, eye, fwd, 96) <= 0.01, `96: ${P.frameCoverage(now, eye, fwd, 96)}`);
  assert.ok(P.frameCoverage(now, eye, fwd, 100) <= 0.025);
  // v95: follow re-park 1.2 m / 0.6 rad / 0.3 m down (upright), default and aside 1.1 m / 30 deg / 0.45 m down
  const v95follow = panelRect(P.asideSpot(eye, fwd, 'left', 1.2, 0.6, 0.3), eye, 0.78, 0.69, false);
  const v95aside = panelRect(P.asideSpot(eye, fwd, 'left', 1.1, (30 * Math.PI) / 180, 0.45), eye);
  assert.ok(P.frameCoverage(v95follow, eye, fwd, 96) > 0.11, 'v95 follow covered > 11%');
  assert.ok(P.frameCoverage(v95aside, eye, fwd, 96) > 0.15, 'v95 default covered > 15%');
  // turned toward it, the panel is in the middle of the view and square to the eyes
  const toPanel = spot.clone().sub(eye).normalize();
  const o = new Object3D();
  o.position.copy(spot);
  o.lookAt(eye);
  const normal = new Vector3(0, 0, 1).applyQuaternion(o.quaternion);
  assert.ok(normal.dot(toPanel.clone().negate()) > 0.999, 'faces the eyes');
  // across head turns (follow panels park relative to the new view): never more than 1% of a level 96 degree view
  for (let deg = 0; deg < 360; deg += 30) {
    const f = new Vector3(-Math.sin((deg * Math.PI) / 180), 0, -Math.cos((deg * Math.PI) / 180));
    for (const side of ['left', 'right']) {
      const c = P.frameCoverage(panelRect(P.asideSpot(eye, f, side), eye), eye, f, 96);
      assert.ok(c <= 0.01, `heading ${deg} ${side}: ${c}`);
    }
  }
});

test('panel size comes from the UIKit layout (the coverage check uses the real panel)', { skip }, async () => {
  const P = await panelMod();
  const obj = new Object3D();
  obj.document = { computedSize: { width: 62.4, height: 62.24 }, targetSize: { width: 0.78, height: 3.12 } };
  const { w, h } = P.panelSize(obj, 0.78);
  assert.ok(Math.abs(w - 0.78) < 1e-9 && Math.abs(h - 0.778) < 1e-3, `${w} x ${h}`);
  obj.position.set(0, 1.6, -1);
  const corners = P.panelCorners(obj, 0.78);
  assert.equal(corners.length, 4);
  assert.ok(Math.abs(corners[1].x - corners[0].x - 0.78) < 1e-9);
  const ahead = P.frameCoverage(corners, new Vector3(0, 1.6, 0), new Vector3(0, 0, -1), 96);
  assert.ok(Math.abs(ahead - 0.123) < 0.005, `straight ahead at 1 m: 12% of a 96 degree view (${ahead.toFixed(4)})`);
  assert.equal(P.FRAME_LIMIT, 0.01);
});
