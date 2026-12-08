#!/usr/bin/env node
/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Emulator test for kit v95 fix 1 and v96 fix 3: kit sounds and createMusic in a runtime without synthesis (the
 * @iwer/native APK runtime).
 *
 *   node tests/e2e/native-audio.e2e.mjs <scaffold dir with @iwsdk/blocks installed> [--expect-crash] [--no-music]
 *
 * Copies the scaffold, applies the sandbox starter and a fixture, and makes the page's Web Audio look like
 * @iwer/native 2.9.0: every synthesis factory (createOscillator, createBiquadFilter, ...) exists and throws
 * NotSupportedError. Then it replays Muse round 2 coral reef s1 with real emulated input: grabbing a "pearl" plays
 * sfx('coin') in the pick handler, and a system plays cues inside its update(), the frame loop itself. Passes when no
 * exception escapes, the code after each sound call runs, the frame loop keeps going, and the cues play from the
 * shipped WAVs through AudioBufferSourceNode (decoded by Chromium from the app's public/audio/).
 * v96: createMusic in the same page plays its style's pre-rendered loop (public/audio/motion/music-<style>.ogg,
 * decoded by Chromium) through a looping AudioBufferSourceNode, the beats fire on the loop's grid, next() switches
 * loops (with playbackRate for a track's bpm), and the decoded loop is seamless at its loop points.
 * `--expect-crash` runs the same against a pre-v95 kit and passes when the old crash reproduces (the counterfactual).
 * `--no-music` skips the v96 checks (a pre-v96 kit has no loops).
 * Needs the IWSDK CLI's managed browser (Playwright Chromium); not part of `npm test`.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const scaffold = process.argv[2];
const expectCrash = process.argv.includes('--expect-crash');
const withMusic = !expectCrash && !process.argv.includes('--no-music');
if (!scaffold) {
  console.error('usage: node tests/e2e/native-audio.e2e.mjs <scaffold dir with @iwsdk/blocks installed> [--expect-crash]');
  process.exit(2);
}
const dir = mkdtempSync(join(tmpdir(), 'blocks-e2e-audio-'));
cpSync(scaffold, dir, { recursive: true, verbatimSymlinks: true });

const env = { ...process.env, NO_PROXY: 'localhost,127.0.0.1,0.0.0.0,::1' };
for (const k of ['HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy']) delete env[k];
const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { cwd: dir, env, encoding: 'utf8', ...opts });
const blocks = (...args) => sh('npx', ['--no-install', 'iwsdk-blocks', ...args]);
const cli = (action, input) => {
  const args = ['--no-install', 'iwsdk', ...action.split(' ')];
  if (input) args.push('--input-json', JSON.stringify(input));
  const out = sh('npx', args, { stdio: ['ignore', 'pipe', 'pipe'] });
  return JSON.parse(out.slice(out.indexOf('{')));
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- project + fixture
blocks('use', 'sandbox');
// The page's Web Audio as @iwer/native has it (compat/data/surface-snapshot.json: these factories are stubs).
writeFileSync(
  join(dir, 'src/native-sim.ts'),
  `const STUBS = ['createOscillator', 'createBiquadFilter', 'createConvolver', 'createDelay', 'createDynamicsCompressor',
  'createWaveShaper', 'createAnalyser', 'createScriptProcessor', 'createStereoPanner', 'createIIRFilter',
  'createConstantSource', 'createPeriodicWave'];
const sim = {
  stubCalls: 0,
  started: 0,
  startedDurations: [] as number[],
  loops: [] as { duration: number; loopStart: number; loopEnd: number; rate: number; when: number; offset: number; now: number }[],
};
(globalThis as Record<string, unknown>).__nativeSim = sim;
const proto = BaseAudioContext.prototype as unknown as Record<string, unknown>;
for (const name of STUBS) {
  proto[name] = function () {
    sim.stubCalls++;
    throw new DOMException(name + ' is not supported in this @iwer/native alpha', 'NotSupportedError');
  };
}
const start = AudioBufferSourceNode.prototype.start;
AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...args: unknown[]) {
  sim.started++;
  if (this.buffer) sim.startedDurations.push(+this.buffer.duration.toFixed(3));
  if (this.loop && this.buffer) {
    sim.loops.push({ duration: this.buffer.duration, loopStart: this.loopStart, loopEnd: this.loopEnd, rate: this.playbackRate.value,
      when: Number(args[0] ?? 0), offset: Number(args[1] ?? 0), now: this.context.currentTime });
  }
  return (start as (...a: unknown[]) => void).apply(this, args);
};
export {};
`,
);
writeFileSync(
  join(dir, 'src/e2e-audio.ts'),
  `import { BoxGeometry, createSystem, Mesh, MeshStandardMaterial, type Vector3, type World } from '@iwsdk/core';
import { exposeDebug } from './blocks/kit/debug.js';
import { playCue } from './blocks/kit/sfx.js';
import { sfx } from './blocks/motion/music.js';
import { pickable } from './blocks/held/held.js';
${withMusic ? "import { createMusic } from './blocks/motion/music.js';" : ''}

const state = { frames: 0, picked: 0, afterPickSound: 0, updateCues: 0, afterUpdateSound: 0, fire: 0, beats: [] as number[], bars: 0, musicCalls: 0, afterMusic: 0, levelMax: 0 };
${withMusic ? `// v96: a two-track player: house at its own tempo, then chill at 90 bpm (the chill loop is 84 bpm: playbackRate).
const music = createMusic({ tracks: [{ name: 'Groove', style: 'house' }, { name: 'Calm', style: 'chill', bpm: 90 }] });
music.onBeat((beat, bar, t) => state.beats.push(+t.toFixed(5)));
music.onBar(() => state.bars++);` : 'const music = null as unknown as { play(i?: number): void; next(): void; levels: { beat: number } };'}

/** Counts frames; plays cues inside update() when asked (the frame loop the coral reef APK lost). */
class E2EAudioSystem extends createSystem({}) {
  update(): void {
    state.frames++;
    if (music && state.musicCalls) state.levelMax = Math.max(state.levelMax, music.levels.beat);
    if (state.fire > 0) {
      state.fire--;
      state.updateCues++;
      playCue('score');
      sfx('coin');
      playCue('hit');
      state.afterUpdateSound++;
    }
  }
}

export function setupAudioE2E(world: World, start: Vector3): void {
  world.registerSystem(E2EAudioSystem);
  const pearl = new Mesh(new BoxGeometry(0.1, 0.1, 0.1), new MeshStandardMaterial({ color: 0xf4f0e6 }));
  pearl.position.set(0.4, 1.1, start.z - 0.8);
  world.createTransformEntity(pearl);
  pickable(world, pearl, {
    name: 'e2e-pearl',
    onPick: () => {
      state.picked++;
      sfx('coin'); // collectPearl() -> sfx('coin') in coral reef s1
      state.afterPickSound++;
    },
  });
  exposeDebug('e2eAudio', {
    get state() {
      const blocks = (globalThis as { __iwsdkBlocks?: { audio?: { stats: unknown } } }).__iwsdkBlocks;
      return { ...state, audio: blocks?.audio?.stats ?? null, sim: (globalThis as Record<string, unknown>).__nativeSim };
    },
    fire(n = 1) {
      state.fire += n;
    },
    /** createMusic transport from the probe: 'play' | 'next'. The code after it must run. */
    music(action: 'play' | 'next') {
      state.musicCalls++;
      if (action === 'play') music.play(0);
      else music.next();
      state.afterMusic++;
    },
  });
}
`,
);
const index = join(dir, 'src/index.ts');
writeFileSync(index, `import './native-sim.js';\n${readFileSync(index, 'utf8')}`);
const game = join(dir, 'src/game.ts');
let src = readFileSync(game, 'utf8');
src = src.replace("import { fx } from './blocks/fx/fx.js';", "import { fx } from './blocks/fx/fx.js';\nimport { setupAudioE2E } from './e2e-audio.js';");
src = src.replace("  exposeDebug('game',", "  setupAudioE2E(world, start);\n  exposeDebug('game',");
writeFileSync(game, src);
writeFileSync(
  join(dir, 'e2e-probe.mjs'),
  `export default async function run({ frame, page }) {
  const t = frame ?? page;
  return await t.evaluate(() => JSON.stringify(globalThis.__iwsdkBlocks?.e2eAudio?.state ?? null));
}
`,
);
// v96: createMusic transport from the probe ('play' | 'next'), then the music state. The click is a user gesture:
// browsers keep audio suspended until one (the kit resumes on it).
for (const action of ['play', 'next']) {
  writeFileSync(
    join(dir, `e2e-music-${action}.mjs`),
    `export default async function run({ frame, page }) {
  const t = frame ?? page;
  try { await page.mouse.click(5, 5); } catch {}
  return await t.evaluate(() => { globalThis.__iwsdkBlocks.e2eAudio.music('${action}'); return JSON.stringify(globalThis.__iwsdkBlocks.music?.state ?? null); });
}
`,
  );
}
// Decode two shipped loops with Chromium's own decoder (no resampling) and compare each loop start with what follows
// its loop end: playback jumps from one to the other.
writeFileSync(
  join(dir, 'e2e-seam.mjs'),
  `export default async function run({ frame, page }) {
  const t = frame ?? page;
  return await t.evaluate(async () => {
    const out = {};
    for (const style of ['house', 'chill']) {
      const data = await (await fetch('./audio/motion/music-' + style + '.ogg')).arrayBuffer();
      const buf = await new OfflineAudioContext(1, 1, 24000).decodeAudioData(data);
      const d = buf.getChannelData(0);
      const pad = 6144;
      const n = d.length - 2 * pad;
      let seam = 0, peak = 0;
      for (let i = 0; i < 2048; i++) seam = Math.max(seam, Math.abs(d[pad + i] - d[pad + n + i]));
      for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
      out[style] = { rate: buf.sampleRate, length: d.length, frames: n, seam, peak };
    }
    return JSON.stringify(out);
  });
}
`,
);
writeFileSync(
  join(dir, 'e2e-fire.mjs'),
  `export default async function run({ frame, page }) {
  const t = frame ?? page;
  return await t.evaluate(() => { globalThis.__iwsdkBlocks.e2eAudio.fire(3); return 'ok'; });
}
`,
);
if (!expectCrash) blocks('verify', '--no-smoke');

// ---------------------------------------------------------------- run
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
};
const run = (file) => {
  const out = sh('npx', ['--no-install', 'iwsdk', 'browser', 'run', file], { stdio: ['ignore', 'pipe', 'pipe'] });
  const find = (o) => (o && typeof o === 'object' ? ('result' in o && typeof o.result === 'string' ? o.result : Object.values(o).map(find).find(Boolean)) : undefined);
  return find(JSON.parse(out.slice(out.indexOf('{'))));
};
const state = () => JSON.parse(run('e2e-probe.mjs'));
const logs = () => JSON.stringify(cli('browser logs', { count: 200 }));
const pad = (button, value) => cli('xr set-gamepad-state', { device: 'controller-right', buttons: [{ index: button, value }] });
const SQUEEZE = 1;

try {
  cli('dev up --headless --allow-browser-automation');
  for (let i = 0; i < 10; i++) {
    const w = cli('runtime wait');
    if (JSON.stringify(w).includes('"commandReady":true')) break;
  }
  for (let i = 0; i < 3 && !cli('xr status').data?.result?.sessionActive; i++) {
    cli('xr enter');
    await sleep(1500);
  }
  const s0 = state();
  await sleep(1000);
  const s1 = state();
  check('frame loop runs in XR before any sound', s1.frames > s0.frames, `frames ${s0.frames}->${s1.frames}`);
  check('the page has no synthesis (every factory throws NotSupportedError, as in @iwer/native)', !!s1.sim);

  // Real input: grab the pearl with a ray + squeeze; its onPick plays sfx('coin').
  const pearl = cli('xr list-targets').data.result.targets.find((t) => t.name === 'e2e-pearl');
  cli('xr look-at', { device: 'controller-right', target: pearl.position, moveToDistance: 0.6 });
  await sleep(600);
  pad(SQUEEZE, 1);
  await sleep(700);
  pad(SQUEEZE, 0);
  await sleep(700);
  const s2 = state();
  check('grabbing the pearl ran its pick handler', s2.picked === 1, `picked ${s2.picked}`);
  check("the pick handler's code after sfx('coin') ran (no exception)", s2.afterPickSound === 1, `afterPickSound ${s2.afterPickSound}`);

  // Cues inside a system update: the frame loop must survive.
  run('e2e-fire.mjs');
  await sleep(1500);
  const s3 = state();
  await sleep(1000);
  const s4 = state();
  check('cues played inside update() did not throw (code after them ran 3 of 3)', s3.afterUpdateSound === 3 && s3.updateCues === 3, `updateCues ${s3.updateCues}, after ${s3.afterUpdateSound}`);
  check('the frame loop is alive after the cues', s4.frames > s3.frames + 10, `frames ${s3.frames}->${s4.frames}`);
  const lg = logs();
  check('no NotSupportedError reached the console as an uncaught error', !/Uncaught[^"]*NotSupportedError|pageerror[^"]*NotSupportedError/i.test(lg) && !/"level":"error"[^}]*NotSupportedError/i.test(lg));
  const a = s4.audio ?? {};
  check('cues played from the pre-rendered WAVs (decoded from public/audio/, AudioBufferSourceNode.start)', a.samples >= 7 && s4.sim.started >= 7 && a.decoded >= 3, `samples ${a.samples}, sources started ${s4.sim.started}, decoded ${a.decoded}, durations ${JSON.stringify(s4.sim.startedDurations.slice(0, 7))}`);
  check('the runtime was detected by probing once, then synthesis was never tried again', s4.sim.stubCalls >= 1 && s4.sim.stubCalls <= 2 && a.synth === 0, `stub calls ${s4.sim.stubCalls}, synth plays ${a.synth}`);
  check('one console line explains the fallback', (lg.match(/\[blocks audio\]/g) ?? []).length >= 1 && (lg.match(/cannot synthesize sound/g) ?? []).length <= 2);

  if (withMusic) {
    // v96: createMusic plays the style's pre-rendered loop (house: 4 bars at 123.97 bpm, pads of 6144 frames).
    const HOUSE = { frames: 185856, pad: 6144, rate: 24000, bpm: 123.9669 };
    const CHILL = { frames: 274176, pad: 6144, rate: 24000, bpm: 84.0336 };
    const m0 = JSON.parse(run('e2e-music-play.mjs'));
    await sleep(3500);
    const s5 = state();
    const loop = s5.sim.loops[0];
    const len = (L) => (L.frames + 2 * L.pad) / L.rate;
    check('createMusic play() returned in this runtime (the code after it ran)', s5.afterMusic === 1, `mode ${m0?.mode}, loop ${m0?.loop}`);
    check(
      'the house track plays its loop through a looping AudioBufferSourceNode decoded by Chromium from public/audio/motion/music-house.ogg',
      !!loop && Math.abs(loop.duration - len(HOUSE)) < 0.002 && Math.abs(loop.loopStart - HOUSE.pad / HOUSE.rate) < 1e-6 &&
        Math.abs(loop.loopEnd - (HOUSE.pad + HOUSE.frames) / HOUSE.rate) < 1e-6 && loop.rate === 1,
      loop ? `buffer ${loop.duration.toFixed(4)} s, loop ${loop.loopStart}-${loop.loopEnd.toFixed(4)} s, rate ${loop.rate}` : 'no loop source',
    );
    const beats = s5.beats;
    const gaps = beats.slice(1).map((t, i) => t - beats[i]);
    const beatLen = 60 / HOUSE.bpm;
    check(
      'beats fire on the loop grid at the loop tempo (one per 60/123.97 s), the first where the loop starts',
      beats.length >= 4 && gaps.every((g) => Math.abs(g - beatLen) < 1e-4) && !!loop &&
        Math.abs(((loop.when - beats[0]) % (HOUSE.frames / HOUSE.rate)) - (loop.offset - loop.loopStart)) < 1e-4,
      `${beats.length} beats, gaps ${gaps.slice(0, 3).map((g) => g.toFixed(4)).join('/')} s, loop start ${loop?.when.toFixed(3)} offset ${loop?.offset.toFixed(4)} vs beat 0 ${beats[0]}`,
    );
    check('levels pulse with the loop (levels.beat reached 1 at a kick)', s5.levelMax > 0.5, `max levels.beat ${s5.levelMax.toFixed(2)}`);
    const m1 = JSON.parse(run('e2e-music-next.mjs'));
    await sleep(2500);
    const s6 = state();
    const chill = s6.sim.loops[1];
    check(
      'next() switches to the chill loop at the track bpm (90 over the 84.03 bpm loop: playbackRate)',
      !!chill && Math.abs(chill.duration - len(CHILL)) < 0.002 && Math.abs(chill.rate - 90 / CHILL.bpm) < 1e-4 && m1?.loop === 'motion/music-chill.ogg',
      chill ? `buffer ${chill.duration.toFixed(4)} s, rate ${chill.rate.toFixed(4)}, beats ${s6.beats.length}` : 'no second loop',
    );
    const t1 = s6.beats.filter((t) => t >= (chill?.when ?? Infinity) - 1e-6);
    const g1 = t1.slice(1).map((t, i) => t - t1[i]);
    check('after next() the beats follow the new tempo (60/90 s)', t1.length >= 2 && g1.every((g) => Math.abs(g - 60 / 90) < 1e-4), `${t1.length} beats, gaps ${g1.map((g) => g.toFixed(4)).join('/')}`);
    const s7 = state();
    await sleep(800);
    const s8 = state();
    check('the frame loop is alive while the music plays', s8.frames > s7.frames + 10, `frames ${s7.frames}->${s8.frames}`);
    const lg2 = logs();
    check('no uncaught error and no synthesis attempt from createMusic (still at most the one probe)',
      !/Uncaught|pageerror/i.test(lg2) && s8.sim.stubCalls <= 2 && (s8.audio?.loops ?? 0) >= 2,
      `stub calls ${s8.sim.stubCalls}, loops started ${s8.audio?.loops}, failed ${s8.audio?.failed}`);
    const seam = JSON.parse(run('e2e-seam.mjs'));
    check(
      "Chromium's decoder gives the loop sample-aligned and seamless (loop start = what follows loop end)",
      seam.house.frames === HOUSE.frames && seam.chill.frames === CHILL.frames && seam.house.seam < 0.0005 && seam.chill.seam < 0.0005 && seam.house.peak > 0.2,
      `house ${seam.house.frames} frames seam ${seam.house.seam.toExponential(1)}, chill ${seam.chill.frames} frames seam ${seam.chill.seam.toExponential(1)}`,
    );
  }
} catch (err) {
  check('test ran to the end', false, String(err.message ?? err).slice(0, 300));
} finally {
  try {
    cli('dev down');
  } catch {
    /* already down */
  }
  rmSync(dir, { recursive: true, force: true });
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (expectCrash) {
  // The counterfactual: the old kit must lose the code after its sound calls (or the whole frame loop).
  const crashed = failed.some((r) => /no exception|did not throw|frame loop is alive/.test(r.name));
  console.log(crashed ? 'COUNTERFACTUAL REPRODUCED: the pre-v95 kit crashes without synthesis' : 'COUNTERFACTUAL NOT REPRODUCED');
  process.exit(crashed ? 0 : 1);
}
process.exit(failed.length ? 1 : 0);
