/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Templates kit v95, fix 1 (Muse 3-way benchmark round 2, coral reef s1): in the native APK runtime (@iwer/native)
// OscillatorNode and friends are stubs that throw NotSupportedError; sfx('coin') threw inside collectPearl() and the
// frame loop died on the first pearl. The kit now plays pre-rendered WAVs in native builds, never throws from audio,
// and `iwsdk-blocks check` fails a native-ready app whose own code synthesizes sound.
//
// The fake AudioContext below mirrors @iwer/native 2.9.0's surface (compat/data/surface-snapshot.json): buffers,
// gain, panner with setPosition() (no positionX), decodeAudioData; the synthesis factories exist and throw.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadEsbuild } from './helpers/blocks-runtime.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'bin/iwsdk-blocks.mjs');
const PUBLIC = {
  kit: path.join(ROOT, 'registry/blocks/kit/files/public/audio/kit'),
  motion: path.join(ROOT, 'registry/blocks/motion/files/public/audio/motion'),
};
const SYNTH = ['createOscillator', 'createBiquadFilter', 'createConvolver', 'createDelay', 'createDynamicsCompressor', 'createWaveShaper', 'createAnalyser', 'createScriptProcessor', 'createStereoPanner', 'createIIRFilter', 'createConstantSource', 'createPeriodicWave'];

// ---------------------------------------------------------------- the kit's audio modules, bundled for Node

let bundleFile = null;
/** Bundle kit + motion + panel audio code as an app installs it; each import gets fresh module state. */
async function loadAudio(tag) {
  if (!bundleFile) {
    const esbuild = loadEsbuild();
    assert.ok(esbuild, 'esbuild missing: npm install in the blocks package');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit95-audio-'));
    for (const id of ['kit', 'motion']) fs.cpSync(path.join(ROOT, 'registry/blocks', id, 'files/src'), path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'src/entry.ts'),
      `export { playCue, playUiClick, setMuted, CUE_NAMES, cueLength } from './blocks/kit/sfx.js';
export { sfx, createMusic, SFX_NAMES } from './blocks/motion/music.js';
export { audioStats, isNativeRuntime } from './blocks/kit/audio.js';
`,
    );
    bundleFile = path.join(dir, 'audio.mjs');
    await esbuild.build({ entryPoints: [path.join(dir, 'src/entry.ts')], outfile: bundleFile, bundle: true, format: 'esm', platform: 'neutral', logLevel: 'silent' });
  }
  return import(`${pathToFileURL(bundleFile).href}?${tag}`);
}

// ---------------------------------------------------------------- fake runtimes

class Param {
  constructor(v = 0) {
    this.value = v;
  }
  setValueAtTime(v) {
    this.value = v;
  }
  linearRampToValueAtTime() {}
  exponentialRampToValueAtTime() {}
  setTargetAtTime() {}
  cancelScheduledValues() {}
}
class Node {
  constructor(ctx, kind) {
    this.ctx = ctx;
    this.kind = kind;
    this.out = [];
  }
  connect(n) {
    this.out.push(n);
    return n;
  }
  disconnect() {
    this.out = [];
  }
}

/** Parse the WAV header like a decoder would: 16-bit PCM mono. */
function decodeWav(data) {
  const b = Buffer.from(data);
  assert.equal(b.toString('ascii', 0, 4), 'RIFF');
  const sampleRate = b.readUInt32LE(24);
  const length = b.readUInt32LE(40) / 2;
  return { sampleRate, length, duration: length / sampleRate, numberOfChannels: 1, getChannelData: () => new Float32Array(length) };
}

/**
 * A fake Web Audio runtime. `native: true` = @iwer/native: synthesis factories throw NotSupportedError, PannerNode has
 * setPosition() only. `native: false` = a browser.
 */
function installRuntime({ native, ua = native ? 'Mozilla/5.0 (Linux; Android 14) IWERNative/2.9.0' : 'Mozilla/5.0 Chrome/150', failFetch = false }) {
  const log = { started: [], synthCalls: 0, fetched: [], warnings: [], gestures: [] };
  const t0 = performance.now();
  class Ctx {
    constructor() {
      this.state = 'running';
      this.sampleRate = 48000;
      this.destination = new Node(this, 'destination');
      this.baseLatency = 0.01;
    }
    get currentTime() {
      return (performance.now() - t0) / 1000;
    }
    resume() {
      this.state = 'running';
      return Promise.resolve();
    }
    createGain() {
      const n = new Node(this, 'gain');
      n.gain = new Param(1);
      return n;
    }
    createBuffer(ch, len, sr) {
      return { numberOfChannels: ch, length: len, sampleRate: sr, getChannelData: () => new Float32Array(len) };
    }
    createBufferSource() {
      const n = new Node(this, 'source');
      n.playbackRate = new Param(1);
      n.start = () => log.started.push(n);
      n.stop = () => {};
      return n;
    }
    createPanner() {
      const n = new Node(this, 'panner');
      if (native) n.setPosition = (x, y, z) => (n.pos = [x, y, z]);
      else for (const k of ['positionX', 'positionY', 'positionZ']) n[k] = new Param(0);
      return n;
    }
    decodeAudioData(data, ok, fail) {
      try {
        const buffer = decodeWav(data);
        buffer.url = data.url;
        ok?.(buffer);
        return Promise.resolve(buffer);
      } catch (e) {
        fail?.(e);
        return Promise.reject(e);
      }
    }
  }
  for (const name of SYNTH) {
    Ctx.prototype[name] = native
      ? function () {
          log.synthCalls++;
          throw new DOMException(`${name.slice(6)}Node (${name}) is not supported in this @iwer/native alpha`, 'NotSupportedError');
        }
      : function () {
          log.synthCalls++;
          const n = new Node(this, name);
          for (const p of ['frequency', 'detune', 'Q', 'gain', 'threshold', 'ratio', 'attack', 'release', 'delayTime']) n[p] = new Param(1);
          n.start = () => {};
          n.stop = () => {};
          n.getByteFrequencyData = () => {};
          n.frequencyBinCount = 512;
          return n;
        };
  }
  Object.defineProperty(globalThis, 'navigator', { value: { userAgent: ua }, configurable: true, writable: true });
  globalThis.AudioContext = Ctx;
  globalThis.addEventListener = (ev) => log.gestures.push(ev);
  globalThis.fetch = async (url) => {
    log.fetched.push(url);
    const m = /audio\/(kit|motion)\/([\w-]+\.wav)$/.exec(url);
    const file = m && path.join(PUBLIC[m[1]], m[2]);
    if (failFetch || !file || !fs.existsSync(file)) return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
    const bytes = fs.readFileSync(file);
    return {
      ok: true,
      status: 200,
      arrayBuffer: async () => {
        const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        ab.url = url;
        return ab;
      },
    };
  };
  const warn = console.warn;
  console.warn = (...a) => log.warnings.push(a.join(' '));
  log.restore = () => (console.warn = warn);
  return log;
}

const settle = () => new Promise((r) => setTimeout(r, 30));

// ---------------------------------------------------------------- runtime behaviour

test('native APK runtime: every kit cue and motion sfx plays its pre-rendered WAV, nothing throws, no synthesis', async () => {
  const log = installRuntime({ native: true });
  try {
    const a = await loadAudio('native');
    assert.equal(a.isNativeRuntime(), true);
    for (const cue of a.CUE_NAMES.filter((c) => c !== 'panelClick')) assert.doesNotThrow(() => a.playCue(cue));
    a.playUiClick();
    for (const name of a.SFX_NAMES) assert.doesNotThrow(() => a.sfx(name));
    await settle();
    const expected = a.CUE_NAMES.length + a.SFX_NAMES.length;
    assert.equal(log.started.length, expected, 'one buffer source started per call');
    assert.equal(log.synthCalls, 0, 'native builds never touch the throwing synthesis stubs');
    const played = log.started.map((s) => s.buffer.url.replace(/^.*audio\//, ''));
    for (const cue of a.CUE_NAMES) assert.ok(played.includes(`kit/cue-${cue}.wav`), cue);
    for (const name of a.SFX_NAMES) assert.ok(played.includes(`motion/sfx-${name}.wav`), name);
    assert.equal(a.audioStats.samples, expected);
    assert.equal(a.audioStats.failed, 0);
    // Each source goes source -> gain -> master gain -> destination.
    const src = log.started[0];
    assert.equal(src.out[0].kind, 'gain');
    assert.equal(src.out[0].out[0].kind, 'gain');
    assert.equal(src.out[0].out[0].out[0].kind, 'destination');
  } finally {
    log.restore();
  }
});

test('native: samples are fetched and decoded once each, then reused', async () => {
  const log = installRuntime({ native: true });
  try {
    const a = await loadAudio('native-cache');
    for (let i = 0; i < 5; i++) a.playCue('hit');
    await settle();
    a.playCue('hit');
    await settle();
    assert.equal(log.started.length, 6);
    assert.equal(log.fetched.filter((u) => u.endsWith('cue-hit.wav')).length, 1, 'cue-hit.wav fetched once');
    assert.ok(log.fetched.every((u) => u.startsWith('./audio/')), 'URLs are relative to the app base');
  } finally {
    log.restore();
  }
});

test('a runtime whose createOscillator throws is detected without the user agent (feature probe) and logs once', async () => {
  const log = installRuntime({ native: true, ua: 'SomeFutureRuntime/1.0' });
  try {
    const a = await loadAudio('probe');
    assert.equal(a.isNativeRuntime(), false);
    assert.doesNotThrow(() => {
      a.playCue('score');
      a.playCue('score');
      a.sfx('coin');
    });
    await settle();
    assert.equal(log.started.length, 3);
    assert.ok(log.synthCalls >= 1 && log.synthCalls <= 2, `probed once (${log.synthCalls} stub calls)`);
    const audioWarnings = log.warnings.filter((w) => w.includes('[blocks audio]'));
    assert.equal(audioWarnings.length, 1, audioWarnings.join('\n'));
    assert.match(audioWarnings[0], /pre-rendered/);
  } finally {
    log.restore();
  }
});

test('browser runtime: cues are synthesized as before (no fetches, no samples)', async () => {
  const log = installRuntime({ native: false });
  try {
    const a = await loadAudio('browser');
    a.playCue('hit');
    a.sfx('coin');
    a.playUiClick();
    await settle();
    assert.equal(a.audioStats.synth, 3);
    assert.equal(a.audioStats.samples, 0);
    assert.equal(log.fetched.length, 0);
    assert.ok(log.synthCalls > 3);
  } finally {
    log.restore();
  }
});

test('audio failures never reach game code: missing files and a dead context degrade to silence, logged once', async () => {
  const log = installRuntime({ native: true, failFetch: true });
  try {
    const a = await loadAudio('fail');
    assert.doesNotThrow(() => {
      for (let i = 0; i < 4; i++) a.playCue('pop');
      a.sfx('splash');
    });
    await settle();
    assert.equal(log.started.length, 0);
    const popWarnings = log.warnings.filter((w) => w.includes('cue-pop.wav'));
    assert.equal(popWarnings.length, 1, 'one warning per missing file, not one per call');
  } finally {
    log.restore();
  }
  // No AudioContext at all (some test runners, a locked-down WebView): calls are no-ops.
  const log2 = installRuntime({ native: true });
  try {
    delete globalThis.AudioContext;
    const a = await loadAudio('nocontext');
    assert.doesNotThrow(() => {
      a.playCue('hit');
      a.sfx('coin');
      a.createMusic({ tracks: [{ name: 'x', style: 'house' }] }).play(0);
    });
  } finally {
    log2.restore();
  }
});

test('createMusic in a native build: beats still fire, play() never throws, one console line (v96 loop playback: kit96-native-music)', async () => {
  const log = installRuntime({ native: true });
  try {
    const a = await loadAudio('music');
    const music = a.createMusic({ tracks: [{ name: 'Groove', style: 'arcade' }] });
    let beats = 0;
    music.onBeat(() => beats++);
    assert.doesNotThrow(() => music.play(0));
    assert.equal(music.playing, true);
    await new Promise((r) => setTimeout(r, 700)); // arcade = 140 bpm: about one beat per 0.43 s
    const lv = music.levels;
    assert.ok(beats >= 1, `onBeat fired ${beats} times`);
    assert.ok(lv.beat >= 0 && lv.beat <= 1);
    assert.doesNotThrow(() => {
      music.pause();
      music.resume();
      music.next();
      music.setVolume(0.3);
      music.stop();
      music.dispose();
    });
    assert.equal(log.synthCalls, 0);
    assert.equal(log.warnings.filter((w) => w.includes('createMusic')).length, 1);
  } finally {
    log.restore();
  }
});

test('setMuted silences kit cues and motion sfx alike (native and browser)', async () => {
  for (const native of [true, false]) {
    const log = installRuntime({ native });
    try {
      const a = await loadAudio(`mute-${native}`);
      a.setMuted(true);
      a.playCue('hit');
      a.sfx('coin');
      await settle();
      assert.equal(log.started.length, 0);
      assert.equal(a.audioStats.synth + a.audioStats.samples, 0);
      a.setMuted(false);
      a.playCue('hit');
      await settle();
      assert.equal(a.audioStats.synth + a.audioStats.samples, 1);
    } finally {
      log.restore();
    }
  }
});

// ---------------------------------------------------------------- the shipped WAVs

function readWav(file) {
  const b = fs.readFileSync(file);
  const n = b.readUInt32LE(40) / 2;
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(b.readInt16LE(44 + i * 2)) / 32767);
  return { riff: b.toString('ascii', 0, 4), wave: b.toString('ascii', 8, 12), format: b.readUInt16LE(20), channels: b.readUInt16LE(22), rate: b.readUInt32LE(24), bits: b.readUInt16LE(34), seconds: n / b.readUInt32LE(24), peak };
}

test('every cue and sfx ships a WAV (22.05 kHz mono 16-bit PCM, audible, the cue length); no orphans', async () => {
  installRuntime({ native: false }).restore();
  const a = await loadAudio('assets');
  const want = {
    kit: a.CUE_NAMES.map((c) => `cue-${c}.wav`),
    motion: a.SFX_NAMES.map((n) => `sfx-${n}.wav`),
  };
  for (const [kind, files] of Object.entries(want)) {
    assert.deepEqual(fs.readdirSync(PUBLIC[kind]).filter((f) => f.endsWith('.wav')).sort(), [...files].sort(), `${kind} WAV set`);
    for (const f of files) {
      const w = readWav(path.join(PUBLIC[kind], f));
      assert.deepEqual([w.riff, w.wave, w.format, w.channels, w.rate, w.bits], ['RIFF', 'WAVE', 1, 1, 22050, 16], f);
      assert.ok(w.peak > 0.02, `${f} is audible (peak ${w.peak.toFixed(3)})`);
      assert.ok(w.seconds > 0.02 && w.seconds < 2, `${f} is ${w.seconds.toFixed(3)} s`);
      if (kind === 'kit') {
        const cue = f.slice(4, -4);
        const len = a.cueLength(cue);
        // The renderer trims the inaudible end of the exponential fade (below -66 dBFS), so a WAV can be a bit shorter.
        assert.ok(w.seconds <= len + 0.12 && w.seconds >= len * 0.8 - 0.02, `${f}: ${w.seconds.toFixed(3)} s vs cue ${len.toFixed(3)} s`);
      }
    }
  }
  // The npm package ships them: files/ is copied into apps, and public/ ends up in dist/ and the APK.
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(pkg.files.includes('registry'));
});

// ---------------------------------------------------------------- iwsdk-blocks check

function project({ native = true, game = '', extra = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit95-check-'));
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  };
  write('package.json', JSON.stringify({ name: 'app', type: 'module', scripts: native ? { build: 'vite build', 'build:metavr': 'vite build --mode metavr && iwer-native pack' } : { build: 'vite build' } }));
  write('iwsdk.config.json', JSON.stringify({ version: 'iwsdk.project.v1', world: { xr: { mode: 'vr' } }, ...(native ? { native: { packageId: 'com.example.app', appName: 'app' } } : {}) }));
  write('iwsdk.blocks.json', JSON.stringify({ version: 1, starter: { id: 'sandbox', version: '0.1.0' }, blocks: [] }));
  write('iwsdk.plan.json', JSON.stringify({ request: 'test', starter: 'sandbox' }));
  write('src/game.ts', game);
  for (const [rel, text] of Object.entries(extra)) write(rel, text);
  return dir;
}

function check(dir) {
  const r = spawnSync(process.execPath, [CLI, 'check', '--json'], { cwd: dir, encoding: 'utf8' });
  const out = JSON.parse(r.stdout.slice(r.stdout.indexOf('{')));
  const audio = (list) => list.filter((m) => /native APKs \(@iwer\/native\)|createMusic\(\) music/.test(m));
  return { problems: audio(out.problems), warnings: audio(out.warnings) };
}

const RAW = `export function beep(ctx: AudioContext): void {
  const o = ctx.createOscillator();
  const f = ctx.createBiquadFilter();
  o.connect(f).connect(ctx.destination);
  o.start();
}
`;

test('check fails a native-ready app whose own code synthesizes sound, with the file, the calls and the fix', () => {
  const { problems } = check(project({ game: RAW }));
  assert.equal(problems.length, 1, problems.join('\n'));
  assert.match(problems[0], /^src\/game\.ts: createOscillator\(\) \(line 2\), createBiquadFilter\(\) \(line 3\)/);
  assert.match(problems[0], /NotSupportedError/);
  assert.match(problems[0], /playCue/);
  assert.match(problems[0], /native-audio-guarded/);
  // The coral reef APK's exact path: kit v94's unguarded sound code under src/blocks/ fails too.
  const v94 = check(project({ extra: { 'src/blocks/motion/music.ts': 'const o = c.createOscillator();\nconst comp = c.createDynamicsCompressor();\n' } }));
  assert.equal(v94.problems.length, 1);
  assert.match(v94.problems[0], /^src\/blocks\/motion\/music\.ts: createOscillator\(\) \(line 1\), createDynamicsCompressor\(\) \(line 2\)/);
});

test('check passes guarded files, comments, browser-only apps and the v95 kit sound code', () => {
  assert.deepEqual(check(project({ game: `// iwsdk-blocks: native-audio-guarded (browser-only synth)\n${RAW}` })).problems, []);
  assert.deepEqual(check(project({ game: '// ctx.createOscillator() is not available in the APK\nconst s = "createOscillator()";\n' })).problems, []);
  assert.deepEqual(check(project({ native: false, game: RAW })).problems, [], 'a browser-only app may synthesize');
  const kit = {};
  for (const [id, rel] of [['kit', 'kit/audio.ts'], ['kit', 'kit/sfx.ts'], ['motion', 'motion/music.ts'], ['panel', 'panel/panel.ts']]) {
    kit[`src/blocks/${rel}`] = fs.readFileSync(path.join(ROOT, 'registry/blocks', id, 'files/src/blocks', rel), 'utf8');
  }
  assert.deepEqual(check(project({ game: "import { playCue } from './blocks/kit/sfx.js';\nplayCue('hit');\n", extra: kit })).problems, []);
});

test('check no longer warns about createMusic in a native app (v96 plays pre-rendered loops; see kit96-native-music)', () => {
  const { problems, warnings } = check(project({ game: "import { createMusic } from './blocks/motion/music.js';\nconst m = createMusic({ tracks: [] });\n" }));
  assert.deepEqual(problems, []);
  assert.deepEqual(warnings, []);
});

test('motion and panel install the kit (they play through its audio core)', () => {
  for (const id of ['motion', 'panel']) {
    const block = JSON.parse(fs.readFileSync(path.join(ROOT, 'registry/blocks', id, 'block.json'), 'utf8'));
    assert.ok(block.dependsOn.includes('kit'), `${id} depends on kit`);
  }
  const panel = fs.readFileSync(path.join(ROOT, 'registry/blocks/panel/files/src/blocks/panel/panel.ts'), 'utf8');
  assert.doesNotMatch(panel, /createOscillator|new AudioContext/);
});
