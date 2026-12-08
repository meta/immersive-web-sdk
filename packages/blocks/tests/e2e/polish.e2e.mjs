#!/usr/bin/env node
/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Emulator test for kit v96 fix 5 (Muse round 2 polish): panels out of the forward view, large movers out of the face.
 *
 *   node tests/e2e/polish.e2e.mjs <scaffold dir with @iwsdk/blocks installed> [--shots <dir>] [--expect-v95]
 *
 * Two apps on copies of the scaffold, IWER headset at FOV 96 (the tour's), driven with real emulated head poses:
 *   1. the sandbox starter as shipped (its status panel has follow: true): at the start, and after each of four walks
 *      with turns, the panel covers at most 1% of a level 96 degree view (v95: 12-14%, "the panel on the left hand
 *      covers the left edge of most look-around and angle frames"); turning the head to it puts it square to the eyes,
 *      and a controller ray press on its Start button still starts the round.
 *   2. a seabed room with the round-2 coral reef s2 turtle (asset turtle x1.7 on orbit({ radius: 5.2, speed: 0.14 }) +
 *      bob) whose path runs through the player's head, during an all-pearls celebration: ECS paused and stepped at
 *      1/72 s, its bounds sphere stays at least the keep-out clearance (1.4 x its half-size) from the eyes (v95: it
 *      swam through the camera); a customer that seeks the camera (a greeting) still reaches the player.
 * --expect-v95 runs the same against a v95 scaffold and passes when those checks fail (counterfactual).
 * Needs the IWSDK CLI's managed browser (Playwright Chromium); not part of `npm test`.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const scaffold = args[0];
const shots = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null;
const expectV95 = args.includes('--expect-v95');
if (!scaffold) {
  console.error('usage: node tests/e2e/polish.e2e.mjs <scaffold dir with @iwsdk/blocks installed> [--shots <dir>] [--expect-v95]');
  process.exit(2);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
};

function app(tag, setup) {
  const dir = mkdtempSync(join(tmpdir(), `blocks-e2e-polish-${tag}-`));
  cpSync(scaffold, dir, { recursive: true, verbatimSymlinks: true });
  const env = { ...process.env, NO_PROXY: 'localhost,127.0.0.1,0.0.0.0,::1' };
  for (const k of ['HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy']) delete env[k];
  const sh = (cmd, a, opts = {}) => execFileSync(cmd, a, { cwd: dir, env, encoding: 'utf8', maxBuffer: 64 << 20, ...opts });
  const blocks = (...a) => sh('npx', ['--no-install', 'iwsdk-blocks', ...a]);
  const cli = (action, input) => {
    const a = ['--no-install', 'iwsdk', ...action.split(' ')];
    if (input) a.push('--input-json', JSON.stringify(input));
    const out = sh('npx', a, { stdio: ['ignore', 'pipe', 'pipe'] });
    return JSON.parse(out.slice(out.indexOf('{')));
  };
  const safe = (a, i) => {
    try {
      return cli(a, i);
    } catch (e) {
      return { error: String(e.message ?? e).slice(0, 200) };
    }
  };
  setup({ dir, blocks });
  writeFileSync(join(dir, 'e2e-probe.mjs'), `export default async function run({ frame, page }) {
  const t = frame ?? page;
  const src = (await import('node:fs')).readFileSync(new URL('./e2e-probe.js', import.meta.url), 'utf8');
  return await t.evaluate(src);
}
`);
  return {
    dir,
    cli,
    async up() {
      cli('dev up --headless --allow-browser-automation');
      const appReady = (o) => !!o && typeof o === 'object' && ((o.role === 'app' && o.commandReady === true) || Object.values(o).some(appReady));
      for (let i = 0; i < 60 && !appReady(safe('dev status')); i++) await sleep(2000);
      for (let i = 0; i < 6 && !safe('xr status').data?.result?.sessionActive; i++) {
        safe('xr enter');
        await sleep(2000);
      }
      cli('xr set-device-state', { state: { fov: 96, stereoEnabled: false } });
    },
    look(pos, yaw, pitch = 0) {
      cli('xr set-transform', { device: 'headset', position: pos, orientation: { pitch, yaw, roll: 0 } });
    },
    probe(js) {
      writeFileSync(join(dir, 'e2e-probe.js'), js);
      const out = sh('npx', ['--no-install', 'iwsdk', 'browser', 'run', 'e2e-probe.mjs'], { stdio: ['ignore', 'pipe', 'pipe'] });
      const find = (o) => (o && typeof o === 'object' ? ('result' in o && typeof o.result === 'string' ? o.result : Object.values(o).map(find).find(Boolean)) : undefined);
      return JSON.parse(find(JSON.parse(out.slice(out.indexOf('{')))));
    },
    shot(name) {
      if (!shots) return;
      mkdirSync(shots, { recursive: true });
      const r = safe('browser screenshot', { format: 'png' });
      const p = r.data?.result?.screenshotPath ?? JSON.stringify(r).match(/"screenshotPath":"([^"]+)"/)?.[1];
      if (p && existsSync(p)) copyFileSync(p, join(shots, `${name}.png`));
    },
    down() {
      safe('dev down');
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

// Share of a level square view (fov degrees) from the XR camera covered by the panel object; plus yaw, pitch, facing.
const coverageProbe = `(() => {
  const b = globalThis.__iwsdkBlocks, cam = b.world.camera;
  cam.updateMatrixWorld(true);
  const m = cam.matrixWorld.elements, eye = [m[12], m[13], m[14]];
  let f = [-m[8], 0, -m[10]]; const fl = Math.hypot(f[0], f[2]) || 1; f = [f[0] / fl, 0, f[2] / fl];
  const right = [-f[2], 0, f[0]];
  const obj = b.e2e.panel; obj.updateMatrixWorld(true);
  const e = obj.matrixWorld.elements, doc = obj.document;
  const tw = doc?.targetSize?.width ?? 0.72, cs = doc?.computedSize;
  let pw = tw, ph = tw * 0.8;
  if (cs && cs.width > 0) { const s = Math.min(tw / cs.width, (doc.targetSize?.height ?? 1e9) / cs.height); pw = cs.width * s; ph = cs.height * s; }
  const sx = Math.hypot(e[0], e[1], e[2]), sy = Math.hypot(e[4], e[5], e[6]);
  const X = [e[0] / sx, e[1] / sx, e[2] / sx], Y = [e[4] / sy, e[5] / sy, e[6] / sy], P = [e[12], e[13], e[14]];
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [0, 1, 2].map((k) => P[k] + X[k] * u * pw * sx / 2 + Y[k] * v * ph * sy / 2));
  const cover = (fov) => {
    const t = Math.tan((fov * Math.PI) / 360);
    let poly = corners.map((c) => { const d = [c[0] - eye[0], c[1] - eye[1], c[2] - eye[2]]; return [d[0] * right[0] + d[2] * right[2], d[1], d[0] * f[0] + d[2] * f[2]]; });
    const cl = [];
    for (let i = 0; i < poly.length; i++) { const a = poly[i], q = poly[(i + 1) % poly.length], ia = a[2] >= 0.01, ib = q[2] >= 0.01; const cut = () => { const k = (0.01 - a[2]) / (q[2] - a[2]); return [a[0] + k * (q[0] - a[0]), a[1] + k * (q[1] - a[1]), 0.01]; }; if (ia && ib) cl.push(q); else if (ia) cl.push(cut()); else if (ib) cl.push(cut(), q); }
    if (cl.length < 3) return 0;
    poly = cl.map((p) => [p[0] / (p[2] * t), p[1] / (p[2] * t)]);
    for (const [ax, ed, ab] of [[0, -1, 1], [0, 1, 0], [1, -1, 1], [1, 1, 0]]) { const inp = poly; poly = []; const ins = (p) => (ab ? p[ax] >= ed : p[ax] <= ed); for (let i = 0; i < inp.length; i++) { const a = inp[i], q = inp[(i + 1) % inp.length]; const cut = () => { const k = (ed - a[ax]) / (q[ax] - a[ax]); return [a[0] + k * (q[0] - a[0]), a[1] + k * (q[1] - a[1])]; }; const ia = ins(a), ib = ins(q); if (ia && ib) poly.push(q); else if (ia) poly.push(cut()); else if (ib) poly.push(cut(), q); } if (poly.length < 3) return 0; }
    let area = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], q = poly[(i + 1) % poly.length]; area += a[0] * q[1] - q[0] * a[1]; }
    return Math.abs(area) / 8;
  };
  const d = [P[0] - eye[0], P[1] - eye[1], P[2] - eye[2]], dh = Math.hypot(d[0], d[2]);
  const Z = [e[8], e[9], e[10]], zl = Math.hypot(...Z), tl = Math.hypot(...d);
  return JSON.stringify({ cov96: cover(96), cov90: cover(90), yaw: Math.atan2(-(d[0] * right[0] + d[2] * right[2]), d[0] * f[0] + d[2] * f[2]) * 180 / Math.PI, pitch: Math.atan2(d[1], dh) * 180 / Math.PI, dist: dh, facing: -(Z[0] * d[0] + Z[1] * d[1] + Z[2] * d[2]) / (zl * tl), playing: !!b.game?.playing, starts: b.e2e.starts ?? 0, size: [pw, ph] });
})()`;

const fmt = (r) => `cov96 ${(r.cov96 * 100).toFixed(2)}%, cov90 ${(r.cov90 * 100).toFixed(2)}%, yaw ${r.yaw.toFixed(0)}, pitch ${r.pitch.toFixed(0)}, ${r.dist.toFixed(2)} m`;

// ---------------------------------------------------------------- 1. panels
const panelApp = app('panel', ({ dir, blocks }) => {
  blocks('use', 'sandbox');
  const game = join(dir, 'src/game.ts');
  const src = readFileSync(game, 'utf8');
  writeFileSync(game, src.replace("  exposeDebug('game', {", "  const e2e = { panel: ui.object, starts: 0 };\n  ui.on('start', () => { e2e.starts++; });\n  exposeDebug('e2e', e2e);\n  exposeDebug('game', {"));
});
try {
  await panelApp.up();
  await sleep(2500);
  panelApp.look({ x: 0, y: 1.6, z: 0 }, 0, 0);
  await sleep(2500);
  const start = panelApp.probe(coverageProbe);
  panelApp.shot('panel-start');
  const out = start.cov96 <= 0.01;
  check('start view: the follow status panel covers at most 1% of a level 96 degree view', expectV95 ? !out : out, fmt(start));
  // turn to it: square to the eyes, in the middle of the view
  panelApp.look({ x: 0, y: 1.6, z: 0 }, start.yaw, start.pitch);
  await sleep(1200);
  const turned = panelApp.probe(coverageProbe);
  panelApp.shot('panel-turned');
  check('turning the head to the panel puts it square to the eyes in the middle of the view', turned.facing > 0.95 && Math.abs(turned.yaw) < 5 && turned.cov96 > 0.02, `facing ${turned.facing.toFixed(3)}, ${fmt(turned)}`);
  // a real controller ray press on Start still starts the round
  panelApp.cli('xr set-input-mode', { mode: 'controller' });
  await sleep(800);
  const button = panelApp.cli('xr list-targets').data.result.targets.find((t) => t.name === 'start')?.position;
  if (button) {
    panelApp.cli('xr set-transform', { device: 'controller-right', position: { x: 0.15, y: 1.3, z: -0.25 } });
    panelApp.cli('xr look-at', { device: 'controller-right', target: button });
    await sleep(400);
    panelApp.cli('xr select', { device: 'controller-right', duration: 0.15 });
    await sleep(800);
  }
  const pressed = panelApp.probe(coverageProbe);
  check('a controller ray press on the moved panel\'s Start button presses it (and the round starts)', !!button && pressed.starts >= 1 && pressed.playing, button ? `${pressed.starts} press(es), button at (${button.x.toFixed(2)}, ${button.y.toFixed(2)}, ${button.z.toFixed(2)})` : 'no start target');
  // walk and turn: the follow panel parks beside each new view
  const legs = [[{ x: 0, y: 1.6, z: -3 }, 0], [{ x: 2.5, y: 1.6, z: -3.5 }, -90], [{ x: 2.5, y: 1.6, z: 0 }, 180], [{ x: -1, y: 1.6, z: 0.5 }, 90]];
  let worst = 0;
  const seen = [];
  for (const [i, [pos, yaw]] of legs.entries()) {
    panelApp.look(pos, yaw, 0);
    await sleep(3500);
    const r = panelApp.probe(coverageProbe);
    panelApp.shot(`panel-walk${i + 1}`);
    worst = Math.max(worst, r.cov96);
    seen.push(`${(r.cov96 * 100).toFixed(2)}%@${r.yaw.toFixed(0)}`);
  }
  const clean = worst <= 0.01;
  check('after four walks with turns the follow panel stays out of the level 96 degree view (<= 1% each)', expectV95 ? !clean : clean, seen.join(', '));
} catch (err) {
  check('panel app ran to the end', false, String(err.message ?? err).slice(0, 300));
} finally {
  panelApp.down();
}

// ---------------------------------------------------------------- 2. keep-out
const creatureGame = `import { Box3, createSystem, Vector3, type World } from '@iwsdk/core';
import { buildRoom } from './blocks/room/room.js';
import { makeAsset } from './blocks/assets/index.js';
import { bob, orbit, seek } from './blocks/motion/motion.js';
import { fx } from './blocks/fx/fx.js';
import { inFront } from './blocks/kit/pose.js';
import { exposeDebug } from './blocks/kit/debug.js';
export const CONFIG = { title: 'Reef', instructions: '', room: 'seabed' as never, roomSize: [14, 14] as [number, number], sign: '', tries: 0 };
const st = { t: -1, min: Infinity, minAt: -1, radius: 0, celebrated: false, greeted: false, npcDist: Infinity };
let turtle: any = null, ob: any = null, npc: any = null, w: World | null = null;
const box = new Box3(), c = new Vector3(), head = new Vector3();
class Watch extends createSystem({}) {
  update(delta: number): void {
    if (st.t < 0 || !w) return;
    st.t += Math.min(delta, 0.1);
    box.setFromObject(turtle).getCenter(c);
    w.camera.getWorldPosition(head);
    const d = c.distanceTo(head) - st.radius;
    // from 0.5 s: start() jumps the orbit (a teleport of the turtle), which the keep-out eases out of at a capped speed
    if (st.t > 0.5 && d < st.min) { st.min = d; st.minAt = st.t; }
    st.npcDist = npc.position.distanceTo(new Vector3(head.x, npc.position.y, head.z));
    if (!st.celebrated && st.t > 3.4) { st.celebrated = true; fx.celebrate(inFront(w), 'ALL 5 PEARLS!'); }
  }
}
export async function setupGame(world: World): Promise<void> {
  w = world;
  buildRoom(world, { style: 'seabed', size: [14, 14] });
  turtle = makeAsset('turtle', { variant: 'sea' } as never);
  turtle.scale.setScalar(1.7);
  world.createTransformEntity(turtle);
  const q = turtle.quaternion.clone(); turtle.quaternion.identity(); turtle.updateMatrixWorld(true);
  const s = new Box3().setFromObject(turtle).getSize(new Vector3()); turtle.quaternion.copy(q); turtle.updateMatrixWorld(true);
  st.radius = 0.5 * Math.max(s.x, s.y, s.z);
  ob = orbit(turtle, { center: [0, 1.0, 0.3], radius: 5.2, speed: 0.14, phase: 0.2 });
  bob(turtle, { amplitude: 0.15, speed: 0.7 });
  npc = makeAsset('customer', { variant: 'adult', state: { pose: 'wave' } });
  npc.position.set(-4, 0, 0);
  world.createTransformEntity(npc);
  world.registerSystem(Watch);
  exposeDebug('e2e', {
    st,
    start: () => { ob.angle = Math.PI / 2 - 0.14 * 4; st.t = 0; st.min = Infinity; return 'ok'; },
    greet: () => { seek(npc, world.camera, { speed: 1.2, arrive: 0.9, onArrive: () => { st.greeted = true; } }); return 'ok'; },
  });
}
`;
const reefApp = app('reef', ({ dir, blocks }) => {
  blocks('use', 'sandbox');
  blocks('add', 'assets');
  writeFileSync(join(dir, 'src/game.ts'), creatureGame);
});
try {
  await reefApp.up();
  await sleep(3000);
  reefApp.look({ x: 0, y: 1.6, z: 0 }, 0, 0);
  await sleep(1500);
  reefApp.probe(`(() => JSON.stringify(globalThis.__iwsdkBlocks.e2e.start()))()`);
  reefApp.cli('ecs pause');
  for (let k = 1; k <= 16; k++) {
    for (let i = 0; i < 3; i++) reefApp.cli('ecs step', { count: 12 });
    if (k === 7 || k === 8 || k === 13) {
      reefApp.look({ x: 0, y: 1.6, z: 0 }, 0, 0);
      await sleep(300);
      reefApp.shot(`reef-t${(k * 0.5).toFixed(1)}`);
    }
  }
  const r = reefApp.probe(`(() => JSON.stringify(globalThis.__iwsdkBlocks.e2e.st))()`);
  const keep = Math.max(0.6, 1.4 * r.radius);
  const kept = r.min >= keep - 0.05;
  check(`the orbiting turtle (half-size ${r.radius.toFixed(2)} m) never comes within ${keep.toFixed(2)} m of the eyes during the celebration`, expectV95 ? !kept : kept, `closest ${r.min.toFixed(2)} m at t ${r.minAt.toFixed(2)} s, celebrated ${r.celebrated}`);
  reefApp.cli('ecs resume');
  reefApp.probe(`(() => JSON.stringify(globalThis.__iwsdkBlocks.e2e.greet()))()`);
  await sleep(9000);
  const g = reefApp.probe(`(() => JSON.stringify(globalThis.__iwsdkBlocks.e2e.st))()`);
  check('a customer that seeks the camera (greeting) still walks up to the player', g.greeted || g.npcDist < 1.2, `greeted ${g.greeted}, ${g.npcDist.toFixed(2)} m from the player`);
} catch (err) {
  check('reef app ran to the end', false, String(err.message ?? err).slice(0, 300));
} finally {
  reefApp.down();
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed${expectV95 ? ' (--expect-v95: the v95 checks are expected to fail)' : ''}`);
if (expectV95 && !failed) console.log('COUNTERFACTUAL REPRODUCED');
process.exit(failed ? 1 : 0);
