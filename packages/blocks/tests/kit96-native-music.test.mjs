/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Templates kit v96, fix 3: createMusic in native APKs. @iwer/native has no OscillatorNode, BiquadFilterNode or the
// other synthesis nodes (kit v95 played createMusic silently there). v96 ships one seamless 4-bar loop per style,
// rendered from the real synth code at kit build time (tools/render-audio.mjs: Chromium OfflineAudioContext, seeded,
// lossless masters in tools/music-masters/, Ogg Vorbis in public/audio/motion/), and plays it in native builds through
// the kit audio core: AudioBufferSourceNode (loop) -> GainNode -> the kit master. The browser keeps synthesizing.
//
// The fake AudioContext mirrors @iwer/native 2.9.0 (compat/data/surface-snapshot.json and the template APK's
// assets/iwn/prelude/audio.min.js): AudioBufferSourceNode with loop/loopStart/loopEnd/playbackRate and
// start(when, offset); decodeAudioData (WAV, MP3, Ogg Vorbis, AAC); the synthesis factories exist and throw.

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadEsbuild } from './helpers/blocks-runtime.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'bin/iwsdk-blocks.mjs');
const LIB = path.join(ROOT, 'src/iwsdk-blocks.mjs');
const PUBLIC = {
  kit: path.join(ROOT, 'registry/blocks/kit/files/public/audio/kit'),
  motion: path.join(ROOT, 'registry/blocks/motion/files/public/audio/motion'),
};
const MASTERS = path.join(ROOT, 'tools/music-masters');
const MANIFEST = JSON.parse(fs.readFileSync(path.join(MASTERS, 'music.json'), 'utf8'));
const SYNTH = ['createOscillator', 'createBiquadFilter', 'createConvolver', 'createDelay', 'createDynamicsCompressor', 'createWaveShaper', 'createAnalyser', 'createScriptProcessor', 'createStereoPanner', 'createIIRFilter', 'createConstantSource', 'createPeriodicWave'];
/** v95's kit (the base of v96): its music.ts is the browser behaviour v96 must keep. */
const V95_COMMIT = 'acf76eeb746b15087f64f4c8a030be8305ce9a6b';

// ---------------------------------------------------------------- bundles

const bundles = new Map();
/** Bundle kit + motion audio code as an app installs it (from `srcRoot`); each import gets fresh module state. */
async function loadAudio(tag, srcRoot = path.join(ROOT, 'registry/blocks')) {
  let file = bundles.get(srcRoot);
  if (!file) {
    const esbuild = loadEsbuild();
    assert.ok(esbuild, 'esbuild missing: npm install in the blocks package');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit96-music-'));
    for (const id of ['kit', 'motion']) fs.cpSync(path.join(srcRoot, id, 'files/src'), path.join(dir, 'src'), { recursive: true });
    // v95's sources (the browser-behaviour baseline) predate the loop exports.
    const v96 = fs.readFileSync(path.join(dir, 'src/blocks/motion/music.ts'), 'utf8').includes('export function musicLoop');
    fs.writeFileSync(
      path.join(dir, 'src/entry.ts'),
      `export { playCue, setMuted } from './blocks/kit/sfx.js';
export { sfx, createMusic${v96 ? ', musicLoop, musicLoopRate, MUSIC_STYLES, MUSIC_LOOP_GAIN, MUSIC_LOOP_RATE' : ''} } from './blocks/motion/music.js';
export { audioStats, isNativeRuntime${v96 ? ', MASTER_GAIN' : ''} } from './blocks/kit/audio.js';
`,
    );
    file = path.join(dir, 'audio.mjs');
    await esbuild.build({ entryPoints: [path.join(dir, 'src/entry.ts')], outfile: file, bundle: true, format: 'esm', platform: 'neutral', logLevel: 'silent' });
    bundles.set(srcRoot, file);
  }
  return import(`${pathToFileURL(file).href}?${tag}`);
}

// ---------------------------------------------------------------- Ogg / WAV readers

const CRC = new Uint32Array(256).map((_, n) => {
  let r = n << 24;
  for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
  return r >>> 0;
});
/** Parse an Ogg Vorbis file like a demuxer: every page's CRC, the Vorbis identification header, the last granule. */
function readOgg(buf) {
  const b = Buffer.from(buf);
  let pos = 0;
  const pages = [];
  while (pos < b.length) {
    assert.equal(b.toString('ascii', pos, pos + 4), 'OggS', `page at ${pos}`);
    const nseg = b[pos + 26];
    const segs = b.subarray(pos + 27, pos + 27 + nseg);
    const len = 27 + nseg + segs.reduce((a, x) => a + x, 0);
    const page = Buffer.from(b.subarray(pos, pos + len));
    const want = page.readUInt32LE(22);
    page.writeUInt32LE(0, 22);
    let crc = 0;
    for (const x of page) crc = ((crc << 8) ^ CRC[((crc >>> 24) ^ x) & 0xff]) >>> 0;
    assert.equal(crc, want, `page ${pages.length} CRC`);
    pages.push({ granule: Number(b.readBigInt64LE(pos + 6)), serial: b.readUInt32LE(pos + 14), data: b.subarray(pos + 27 + nseg, pos + len), flags: b[pos + 5] });
    pos += len;
  }
  const id = pages[0].data;
  assert.equal(id[0], 1);
  assert.equal(id.toString('ascii', 1, 7), 'vorbis');
  return { pages, channels: id[11], rate: id.readUInt32LE(12), samples: pages.at(-1).granule, eos: !!(pages.at(-1).flags & 4), serials: new Set(pages.map((p) => p.serial)) };
}

function readWav(file) {
  const b = fs.readFileSync(file);
  const n = b.readUInt32LE(40) / 2;
  const at = (i) => b.readInt16LE(44 + i * 2);
  return { b, riff: b.toString('ascii', 0, 4), wave: b.toString('ascii', 8, 12), format: b.readUInt16LE(20), channels: b.readUInt16LE(22), rate: b.readUInt32LE(24), bits: b.readUInt16LE(34), n, at };
}

// ---------------------------------------------------------------- fake runtimes

class Param {
  constructor(v = 0) {
    this.value = v;
    this.events = [];
  }
  setValueAtTime(v, t) {
    this.value = v;
    this.events.push(['set', v, t]);
  }
  linearRampToValueAtTime(v, t) {
    this.events.push(['linear', v, t]);
  }
  exponentialRampToValueAtTime(v, t) {
    this.events.push(['exp', v, t]);
  }
  setTargetAtTime(v, t, c) {
    this.events.push(['target', v, t, c]);
  }
  cancelScheduledValues(t) {
    this.events.push(['cancel', t]);
  }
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

/** Decode like a runtime: 16-bit PCM WAV or Ogg Vorbis (container parsed; samples left silent). */
function decodeFile(data) {
  const b = Buffer.from(data);
  if (b.toString('ascii', 0, 4) === 'OggS') {
    const ogg = readOgg(b);
    return { sampleRate: ogg.rate, length: ogg.samples, duration: ogg.samples / ogg.rate, numberOfChannels: ogg.channels, getChannelData: () => new Float32Array(ogg.samples) };
  }
  assert.equal(b.toString('ascii', 0, 4), 'RIFF');
  const sampleRate = b.readUInt32LE(24);
  const length = b.readUInt32LE(40) / 2;
  return { sampleRate, length, duration: length / sampleRate, numberOfChannels: 1, getChannelData: () => new Float32Array(length) };
}

/**
 * `native: true` = @iwer/native (synthesis factories throw NotSupportedError, PannerNode.setPosition only);
 * `native: false` = a browser. `fetchDelay` (ms) holds back sample files; `failFetch` makes them 404.
 */
function installRuntime({ native, ua = native ? 'Mozilla/5.0 (Linux; Android 14) IWERNative/2.9.0' : 'Mozilla/5.0 Chrome/150', failFetch = false, fetchDelay = 0 }) {
  const log = { started: [], sources: [], nodes: [], synthCalls: 0, fetched: [], warnings: [], ctx: null };
  const t0 = performance.now();
  class Ctx {
    constructor() {
      this.state = 'running';
      this.sampleRate = 48000;
      this.destination = new Node(this, 'destination');
      this.baseLatency = 0.01;
      log.ctx = this;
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
      log.nodes.push(n);
      return n;
    }
    createBuffer(ch, len, sr) {
      return { numberOfChannels: ch, length: len, sampleRate: sr, getChannelData: () => new Float32Array(len) };
    }
    createBufferSource() {
      const n = new Node(this, 'source');
      n.playbackRate = new Param(1);
      n.loop = false;
      n.loopStart = 0;
      n.loopEnd = 0;
      n.start = (when = 0, offset = 0) => {
        n.started = { when, offset, now: this.currentTime };
        log.started.push(n);
      };
      n.stop = (when = 0) => {
        n.stopped = { when, now: this.currentTime };
      };
      log.sources.push(n);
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
        const buffer = decodeFile(data);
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
          log.nodes.push(n);
          return n;
        };
  }
  Object.defineProperty(globalThis, 'navigator', { value: { userAgent: ua }, configurable: true, writable: true });
  globalThis.AudioContext = Ctx;
  globalThis.addEventListener = () => {};
  globalThis.fetch = async (url) => {
    log.fetched.push(url);
    if (fetchDelay) await new Promise((r) => setTimeout(r, fetchDelay));
    const m = /audio\/(kit|motion)\/([\w-]+\.(?:wav|ogg))$/.exec(url);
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
  log.music = () => log.started.filter((s) => /music-\w+\.ogg$/.test(s.buffer?.url ?? ''));
  return log;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Wait until `fn()` is truthy (decodes resolve through a few promise hops). */
async function until(fn, ms = 1500) {
  const end = Date.now() + ms;
  while (!fn() && Date.now() < end) await sleep(5);
  return fn();
}

// ---------------------------------------------------------------- native: the loop plays

test('native: createMusic plays the style loop through a real AudioBufferSourceNode (loop = true) -> gain -> kit master; no synthesis', async () => {
  const log = installRuntime({ native: true });
  try {
    const a = await loadAudio('native-play');
    const music = a.createMusic({ tracks: [{ name: 'Groove', style: 'house' }] });
    assert.doesNotThrow(() => music.play(0));
    assert.equal(music.playing, true);
    assert.ok(await until(() => log.music().length === 1), 'one loop source started');
    const src = log.music()[0];
    const lp = a.musicLoop('house');
    assert.match(src.buffer.url, /\/audio\/motion\/music-house\.ogg$/);
    assert.equal(src.loop, true);
    assert.ok(Math.abs(src.loopStart - lp.pad / lp.rate) < 1e-9, `loopStart ${src.loopStart}`);
    assert.ok(Math.abs(src.loopEnd - (lp.pad + lp.frames) / lp.rate) < 1e-9, `loopEnd ${src.loopEnd}`);
    assert.equal(src.playbackRate.value, 1, 'house without a bpm plays at the loop tempo');
    // Started on the beat grid at the loop start (first step 60 ms after play(), as in the browser; a decode that
    // finishes later joins a little into the loop, where the grid is).
    const into = src.started.offset - lp.pad / lp.rate;
    assert.ok(into >= -1e-9 && into < 0.1, `offset ${src.started.offset} (${into.toFixed(4)} s into the loop)`);
    assert.ok(src.started.when > src.started.now, 'scheduled ahead on the audio clock');
    // Routing: source -> fade gain -> music volume gain -> kit master gain -> destination.
    const fade = src.out[0];
    const volume = fade.out[0];
    const master = volume.out[0];
    assert.deepEqual([fade.kind, volume.kind, master.kind, master.out[0].kind], ['gain', 'gain', 'gain', 'destination']);
    assert.ok(Math.abs(volume.gain.value - (0.7 * 0.7) / (a.MASTER_GAIN * a.MUSIC_LOOP_GAIN)) < 1e-9, 'music level = the browser volume (0.49) through master and the -6 dB files');
    assert.equal(log.synthCalls, 0, 'never touches the throwing synthesis stubs');
    assert.equal(a.audioStats.loops, 1);
    assert.equal(a.audioStats.failed, 0);
    const lines = log.warnings.filter((w) => w.includes('createMusic'));
    assert.equal(lines.length, 1, 'one console line explains it');
    assert.match(lines[0], /pre-rendered loop/);
    const state = globalThis.__iwsdkBlocks.music.state;
    assert.equal(state.mode, 'loop');
    assert.equal(state.loop, 'motion/music-house.ogg');
    music.dispose();
  } finally {
    log.restore();
  }
});

test('native: every style maps to its own loop; an unknown style plays house (like the browser)', async () => {
  const log = installRuntime({ native: true });
  try {
    const a = await loadAudio('native-styles');
    const tracks = a.MUSIC_STYLES.map((style) => ({ name: style, style }));
    const music = a.createMusic({ tracks: [...tracks, { name: 'odd', style: 'polka' }] });
    music.play(0);
    for (let i = 1; i <= tracks.length; i++) {
      await until(() => log.music().length === i);
      music.next();
    }
    assert.ok(await until(() => log.music().length === tracks.length + 1));
    const played = log.music().map((s) => s.buffer.url.replace(/^.*\/music-/, '').replace('.ogg', ''));
    assert.deepEqual(played, [...a.MUSIC_STYLES, 'house']);
    assert.equal(log.synthCalls, 0);
    music.dispose();
  } finally {
    log.restore();
  }
});

test('native: each loop file is fetched and decoded once, however often the tracks restart', async () => {
  const log = installRuntime({ native: true });
  try {
    const a = await loadAudio('native-cache');
    const music = a.createMusic({ tracks: [{ name: 'A', style: 'chill' }, { name: 'B', style: 'rock' }, { name: 'C', style: 'chill', bpm: 90 }] });
    music.play(0);
    await until(() => log.music().length === 1);
    for (let i = 0; i < 5; i++) {
      music.next();
      await sleep(15);
      music.pause();
      music.resume();
      await sleep(15);
    }
    music.stop();
    music.play(1);
    await sleep(60);
    const loopFetches = log.fetched.filter((u) => u.endsWith('.ogg'));
    assert.deepEqual([...new Set(loopFetches)].sort(), ['./audio/motion/music-chill.ogg', './audio/motion/music-rock.ogg']);
    assert.equal(loopFetches.length, 2, `fetched ${loopFetches.join(', ')}`);
    assert.equal(a.audioStats.decoded - 22, 2, 'two loops decoded (the 22 cues and sfx preload as in v95)');
    assert.equal(log.synthCalls, 0);
    music.dispose();
  } finally {
    log.restore();
  }
});

// ---------------------------------------------------------------- native: beats follow the loop

test('native: onBeat/onBar fire on the loop grid at the loop tempo (start, bpm-matched rate, clamp)', async () => {
  for (const [track, rateWant] of [
    [{ name: 'a', style: 'arcade' }, 1],
    [{ name: 'b', style: 'house', bpm: 128 }, null],
    [{ name: 'c', style: 'house', bpm: 170 }, Math.pow(2, 3 / 12)],
  ]) {
    const log = installRuntime({ native: true });
    try {
      const a = await loadAudio(`native-beats-${track.name}`);
      const lp = a.musicLoop(track.style);
      const rate = rateWant ?? track.bpm / lp.bpm;
      const beatLen = 60 / (lp.bpm * rate);
      const beats = [];
      const bars = [];
      const music = a.createMusic({ tracks: [track] });
      music.onBeat((i, bar, t) => beats.push({ i, bar, t }));
      music.onBar((bar, t) => bars.push({ bar, t }));
      music.play(0);
      await until(() => log.music().length === 1);
      const src = log.music()[0];
      assert.ok(Math.abs(src.playbackRate.value - rate) < 1e-9, `${track.name}: playbackRate ${src.playbackRate.value} vs ${rate}`);
      await sleep(Math.ceil(beatLen * 4.6 * 1000));
      assert.ok(beats.length >= 4, `${track.name}: ${beats.length} beats`);
      // The loop and the beats share one grid: beat 0 is the loop's start (where the source began, or would have
      // begun before a late decode), then one beat per loop beat at the rate it plays.
      const length = lp.frames / lp.rate;
      const into = ((((src.started.when - beats[0].t) * rate) % length) + length) % length;
      assert.ok(Math.abs(src.started.offset - lp.pad / lp.rate - into) < 1e-6, `${track.name}: offset ${src.started.offset} vs grid ${into}`);
      for (let k = 1; k < beats.length; k++) {
        assert.equal(beats[k].i, k);
        assert.ok(Math.abs(beats[k].t - beats[0].t - k * beatLen) < 1e-6, `${track.name}: beat ${k} at ${beats[k].t}`);
      }
      assert.equal(bars[0].bar, 0);
      assert.equal(bars[0].t, beats[0].t);
      const phase = music.beatPhase;
      assert.ok(phase >= 0 && phase < 1, `beatPhase ${phase}`);
      const lv = music.levels;
      for (const k of ['bass', 'mid', 'high', 'beat']) assert.ok(lv[k] >= 0 && lv[k] <= 1, `${k} ${lv[k]}`);
      assert.equal(globalThis.__iwsdkBlocks.music.state.rate, rate);
      music.dispose();
    } finally {
      log.restore();
    }
  }
});

test('native: resume() rejoins the loop where the beats are; a late decode starts mid-loop on the grid', async () => {
  const log = installRuntime({ native: true });
  try {
    const a = await loadAudio('native-resume');
    const lp = a.musicLoop('breaks');
    const start = lp.pad / lp.rate;
    const length = lp.frames / lp.rate;
    const beats = [];
    const music = a.createMusic({ tracks: [{ name: 'Breaks', style: 'breaks' }] });
    music.onBeat((i, bar, t) => beats.push({ i, t }));
    music.play(0);
    await until(() => log.music().length === 1);
    await sleep(1300);
    music.pause();
    const first = log.music()[0];
    assert.ok(first.stopped, 'pause stops the loop source');
    const lastBeat = beats.at(-1).i;
    music.resume();
    await until(() => log.music().length === 2);
    const second = log.music()[1];
    await sleep(700);
    const after = beats.filter((b) => b.t >= second.started.when - 1e-9);
    assert.ok(after.length >= 1, 'beats continue after resume');
    const step = after[0].i * 4;
    assert.ok(after[0].i > lastBeat, `resumed beat ${after[0].i} after ${lastBeat}`);
    assert.ok(Math.abs(after[0].t - second.started.when) < 1e-9, 'the first beat after resume is where the loop restarts');
    const want = start + ((step % 64) / 64) * length;
    assert.ok(Math.abs(second.started.offset - want) < 1e-6, `resume offset ${second.started.offset} vs ${want} (step ${step})`);
    music.dispose();
  } finally {
    log.restore();
  }
  // A slow decode: the beats start on time and the loop joins mid-loop where the grid is.
  const slow = installRuntime({ native: true, fetchDelay: 350 });
  try {
    const a = await loadAudio('native-late');
    const lp = a.musicLoop('synthwave');
    const beats = [];
    const music = a.createMusic({ tracks: [{ name: 'Drive', style: 'synthwave' }] });
    music.onBeat((i, bar, t) => beats.push({ i, t }));
    music.play(0);
    assert.ok(await until(() => slow.music().length === 1, 2000));
    const src = slow.music()[0];
    const t0 = beats[0]?.t ?? NaN;
    const beatLen = 60 / lp.bpm;
    const elapsed = src.started.when - t0;
    assert.ok(elapsed > 0.2, `started ${elapsed.toFixed(3)} s after beat 0`);
    const want = lp.pad / lp.rate + elapsed; // rate 1: buffer seconds = audio seconds
    assert.ok(Math.abs(src.started.offset - want) < 1e-6, `late offset ${src.started.offset} vs ${want}`);
    assert.ok(beats.length >= 1 && Math.abs(beatLen - 0.6) < 0.01);
    music.dispose();
  } finally {
    slow.restore();
  }
});

test('native: stop() ends the loop and rewinds; next() switches loops; nothing throws', async () => {
  const log = installRuntime({ native: true });
  try {
    const a = await loadAudio('native-transport');
    const music = a.createMusic({ tracks: [{ name: 'A', style: 'rock' }, { name: 'B', style: 'arcade' }] });
    music.play();
    await until(() => log.music().length === 1);
    assert.doesNotThrow(() => music.next());
    await until(() => log.music().length === 2);
    assert.ok(log.music()[0].stopped, 'the previous loop stops on next()');
    assert.match(log.music()[1].buffer.url, /music-arcade/);
    assert.equal(music.current, 1);
    music.stop();
    assert.equal(music.playing, false);
    assert.ok(log.music()[1].stopped);
    music.play(1);
    await until(() => log.music().length === 3);
    const lp = a.musicLoop('arcade');
    const into = log.music()[2].started.offset - lp.pad / lp.rate;
    assert.ok(into >= -1e-9 && into < 0.1, `play() after stop() starts at the loop start (${into.toFixed(4)} s in)`);
    assert.doesNotThrow(() => {
      music.setVolume(0.3);
      music.toggle();
      music.toggle();
      music.pause();
      music.pause();
      music.resume();
      music.dispose();
      music.play(0);
      music.stop();
    });
    assert.equal(log.synthCalls, 0);
    assert.equal(a.audioStats.failed, 0);
  } finally {
    log.restore();
  }
});

test('setMuted silences the music: native through the kit master, the browser through its volume node', async () => {
  const log = installRuntime({ native: true });
  try {
    const a = await loadAudio('mute-native');
    const music = a.createMusic({ tracks: [{ name: 'A', style: 'house' }] });
    a.setMuted(true);
    music.play(0);
    await until(() => log.music().length === 1);
    const master = log.music()[0].out[0].out[0].out[0];
    assert.equal(master.gain.value, 0, 'muted: the loop keeps time silently through the master');
    a.setMuted(false);
    assert.equal(master.gain.value, a.MASTER_GAIN);
    music.dispose();
  } finally {
    log.restore();
  }
  const web = installRuntime({ native: false });
  try {
    const a = await loadAudio('mute-browser');
    const music = a.createMusic({ tracks: [{ name: 'A', style: 'house' }] });
    music.play(0);
    await sleep(40);
    const analyser = web.nodes.find((n) => n.kind === 'createAnalyser');
    const volumeNode = analyser.out[0];
    assert.equal(volumeNode.out[0].kind, 'destination');
    const before = volumeNode.gain.events.length;
    a.setMuted(true);
    await sleep(60);
    assert.deepEqual(volumeNode.gain.events.slice(before).map((e) => [e[0], e[1]]), [['target', 0]], 'the browser music fades out on mute');
    a.setMuted(false);
    await sleep(60);
    assert.deepEqual(volumeNode.gain.events.at(-1).slice(0, 2), ['target', 0.7 * 0.7]);
    music.dispose();
  } finally {
    web.restore();
  }
});

test('native: missing loop files never throw: the beats keep ticking, one warning per file', async () => {
  const log = installRuntime({ native: true, failFetch: true });
  try {
    const a = await loadAudio('native-missing');
    const music = a.createMusic({ tracks: [{ name: 'A', style: 'chill' }] });
    let beats = 0;
    music.onBeat(() => beats++);
    assert.doesNotThrow(() => {
      music.play(0);
      music.pause();
      music.resume();
      music.next();
    });
    await sleep(900);
    assert.ok(beats >= 1, `beats ${beats}`);
    assert.equal(log.music().length, 0);
    assert.equal(log.warnings.filter((w) => w.includes('music-chill.ogg')).length, 1);
    music.dispose();
  } finally {
    log.restore();
  }
  // No AudioContext at all: a no-op, as in v95.
  const bare = installRuntime({ native: true });
  try {
    delete globalThis.AudioContext;
    const a = await loadAudio('native-nocontext');
    assert.doesNotThrow(() => a.createMusic({ tracks: [{ name: 'x', style: 'rock' }] }).play(0));
  } finally {
    bare.restore();
  }
});

test('a runtime whose synthesis throws without saying IWERNative plays the loops too (probe)', async () => {
  const log = installRuntime({ native: true, ua: 'SomeFutureRuntime/1.0' });
  try {
    const a = await loadAudio('probe-music');
    assert.equal(a.isNativeRuntime(), false);
    const music = a.createMusic({ tracks: [{ name: 'A', style: 'synthwave' }] });
    music.play(0);
    assert.ok(await until(() => log.music().length === 1));
    assert.ok(log.synthCalls >= 1 && log.synthCalls <= 2, `probed once (${log.synthCalls})`);
    music.dispose();
  } finally {
    log.restore();
  }
});

// ---------------------------------------------------------------- browser: unchanged

/** Drive createMusic on a deterministic fake browser (manual clock and timers, seeded Math.random); return its graph. */
async function browserTrace(a) {
  const ids = new Map();
  const trace = [];
  let now = 0;
  const id = (n) => {
    if (!ids.has(n)) ids.set(n, ids.size);
    return ids.get(n);
  };
  const timers = [];
  const saved = { setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval, setTimeout: globalThis.setTimeout, random: Math.random };
  globalThis.setInterval = (fn) => (timers.push(fn), timers.length);
  globalThis.clearInterval = (h) => (timers[h - 1] = null);
  globalThis.setTimeout = () => 0;
  let seed = 42;
  Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const P = (owner, name, v) => {
    const p = {};
    Object.defineProperty(p, 'value', {
      get: () => v,
      set: (x) => {
        v = x;
        trace.push(`${id(owner)}.${name}.value=${+(+x).toFixed(6)}`);
      },
    });
    for (const m of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime', 'cancelScheduledValues']) {
      p[m] = (...args) => trace.push(`${id(owner)}.${name}.${m}(${args.map((x) => +(+x).toFixed(6)).join(',')})`);
    }
    return p;
  };
  class N {
    constructor(kind) {
      this.kind = kind;
      id(this);
      trace.push(`new ${kind} #${id(this)}`);
    }
    connect(n) {
      trace.push(`${id(this)}->${id(n)}`);
      return n;
    }
    disconnect() {
      trace.push(`${id(this)} x`);
    }
  }
  class Ctx {
    constructor() {
      this.state = 'running';
      this.sampleRate = 48000;
      this.baseLatency = 0.01;
      this.destination = new N('destination');
    }
    get currentTime() {
      return now;
    }
    resume() {
      return Promise.resolve();
    }
    createBuffer(ch, len, sr) {
      trace.push(`buffer ${ch}x${len}@${sr}`);
      return { sampleRate: sr, getChannelData: () => new Float32Array(len) };
    }
  }
  const factories = {
    createGain: ['gain'], createOscillator: ['frequency', 'detune'], createBiquadFilter: ['frequency', 'Q', 'gain'],
    createDynamicsCompressor: ['threshold', 'ratio', 'attack', 'release'], createDelay: ['delayTime'], createConvolver: [],
    createWaveShaper: [], createAnalyser: [], createBufferSource: ['playbackRate'],
  };
  const props = ['type', 'buffer', 'loop', 'curve', 'fftSize', 'smoothingTimeConstant', 'minDecibels', 'maxDecibels'];
  for (const [f, params] of Object.entries(factories)) {
    Ctx.prototype[f] = function () {
      const n = new N(f);
      for (const p of params) n[p] = P(n, p, 1);
      for (const k of props) {
        let v;
        Object.defineProperty(n, k, {
          get: () => v,
          set: (x) => {
            v = x;
            trace.push(`${id(n)}.${k}=${typeof x === 'object' ? (x?.sampleRate ?? x?.length ?? 'obj') : x}`);
          },
        });
      }
      n.start = (...args) => trace.push(`${id(n)}.start(${args.map((x) => +(+x).toFixed(6)).join(',')})`);
      n.stop = (...args) => trace.push(`${id(n)}.stop(${args.map((x) => +(+x).toFixed(6)).join(',')})`);
      n.getByteFrequencyData = () => {};
      n.frequencyBinCount = 512;
      return n;
    };
  }
  Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Mozilla/5.0 Chrome/150' }, configurable: true, writable: true });
  globalThis.AudioContext = Ctx;
  globalThis.addEventListener = () => {};
  const fetched = [];
  globalThis.fetch = async (u) => (fetched.push(u), { ok: false, status: 404 });
  const run = (sec) => {
    for (let t = 0; t < sec; t += 0.02) {
      now += 0.02;
      for (const fn of timers) fn?.();
    }
  };
  try {
    const music = a.createMusic({ tracks: [{ name: 'A', style: 'synthwave' }, { name: 'B', style: 'breaks', bpm: 140, key: 'C# minor' }, { name: 'C', style: 'chill' }] });
    const beats = [];
    music.onBeat((i, bar, t) => beats.push(`${i}/${bar}@${t.toFixed(4)}`));
    music.play(0);
    run(3);
    music.pause();
    run(0.5);
    music.resume();
    run(2);
    music.next();
    run(2.5);
    music.setVolume(0.4);
    music.next();
    run(2);
    void music.levels;
    music.stop();
    music.play(2);
    run(1);
    music.dispose();
    return { trace, beats, fetched };
  } finally {
    Object.assign(globalThis, { setInterval: saved.setInterval, clearInterval: saved.clearInterval, setTimeout: saved.setTimeout });
    Math.random = saved.random;
  }
}

test('browser: createMusic synthesizes exactly as v95 did (same Web Audio graph, notes and beats) and fetches nothing', async (t) => {
  const old = fs.mkdtempSync(path.join(os.tmpdir(), 'kit96-v95-'));
  try {
    execFileSync('git', ['-C', ROOT, 'archive', V95_COMMIT, 'registry/blocks/kit/files/src', 'registry/blocks/motion/files/src', '-o', path.join(old, 'v95.tar')], { stdio: 'pipe' });
    execFileSync('tar', ['-xf', path.join(old, 'v95.tar'), '-C', old]);
  } catch {
    t.skip('v95 sources not in git here');
    return;
  }
  const v95 = await browserTrace(await loadAudio('golden-v95', path.join(old, 'registry/blocks')));
  const v96 = await browserTrace(await loadAudio('golden-v96'));
  assert.ok(v95.trace.length > 2000, `v95 trace has ${v95.trace.length} calls`);
  t.diagnostic(`${v95.trace.length} Web Audio calls and ${v95.beats.length} beats, identical`);
  assert.ok(v95.beats.length >= 15, `${v95.beats.length} beats`);
  assert.deepEqual(v96.beats, v95.beats, 'same beats at the same audio times');
  assert.equal(v96.trace.length, v95.trace.length, 'same number of Web Audio calls');
  for (let i = 0; i < v95.trace.length; i++) if (v96.trace[i] !== v95.trace[i]) assert.fail(`call ${i}: v96 ${v96.trace[i]} vs v95 ${v95.trace[i]}`);
  assert.deepEqual(v96.fetched, [], 'no loop files in the browser');
});

// ---------------------------------------------------------------- the shipped loops

const styles = Object.keys(MANIFEST.loops);

test('the kit ships one loop per style: valid Ogg Vorbis (24 kHz mono, loop + pads), no orphans, about 350 KiB', async () => {
  installRuntime({ native: false }).restore();
  const a = await loadAudio('assets');
  assert.deepEqual(styles, a.MUSIC_STYLES);
  assert.deepEqual(fs.readdirSync(PUBLIC.motion).filter((f) => f.endsWith('.ogg')).sort(), styles.map((s) => `music-${s}.ogg`).sort());
  assert.deepEqual(fs.readdirSync(MASTERS).sort(), ['music.json', ...styles.map((s) => `music-${s}.wav`)].sort());
  let total = 0;
  for (const style of styles) {
    const lp = a.musicLoop(style);
    const m = MANIFEST.loops[style];
    assert.deepEqual([m.frames, m.pad, m.rate, m.bars], [lp.frames, lp.pad, lp.rate, 4], `${style}: manifest matches music.ts`);
    assert.ok(Math.abs(m.bpm - lp.bpm) < 1e-3);
    assert.equal(lp.frames % 256, 0, 'whole 256-frame blocks (render quanta and Vorbis short blocks)');
    const bytes = fs.readFileSync(path.join(PUBLIC.motion, `music-${style}.ogg`));
    const ogg = readOgg(bytes);
    assert.equal(ogg.channels, 1);
    assert.equal(ogg.rate, a.MUSIC_LOOP_RATE);
    assert.equal(ogg.samples, lp.frames + 2 * lp.pad, `${style}: ${ogg.samples} samples = loop + 2 pads`);
    assert.ok(ogg.eos, 'end of stream flagged');
    assert.equal(ogg.serials.size, 1);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), m.oggSha256, `${style}: the shipped file is the one the manifest names`);
    // Every style's tempo is its default (within the rounding to whole frames per 16th).
    const kbps = (bytes.length * 8) / (ogg.samples / ogg.rate) / 1000;
    assert.ok(kbps > 30 && kbps < 90, `${style}: ${kbps.toFixed(0)} kbit/s`);
    total += bytes.length;
  }
  assert.ok(total < 450 * 1024, `${(total / 1024).toFixed(0)} KiB of loops`);
});

test('every loop master is audible, exactly one 4-bar loop, seamless at the loop point, and deterministic', async () => {
  for (const style of styles) {
    const m = MANIFEST.loops[style];
    const w = readWav(path.join(MASTERS, `music-${style}.wav`));
    assert.deepEqual([w.riff, w.wave, w.format, w.channels, w.rate, w.bits], ['RIFF', 'WAVE', 1, 1, 24000, 16], style);
    assert.equal(w.n, m.frames);
    assert.equal(createHash('sha256').update(w.b).digest('hex'), m.masterSha256, `${style}: master hash (the renderer keeps an unchanged master byte-identical)`);
    let peak = 0;
    let sum = 0;
    for (let i = 0; i < w.n; i++) {
      const v = Math.abs(w.at(i));
      peak = Math.max(peak, v);
      sum += v * v;
    }
    const rms = Math.sqrt(sum / w.n);
    assert.ok(peak / 32767 > 0.2 && peak / 32767 < 0.99, `${style}: peak ${(peak / 32767).toFixed(2)} (audible, no clipping)`);
    assert.ok(rms / 32767 > 0.04, `${style}: rms ${(rms / 32767).toFixed(3)}`);
    // The seam: the step from the last sample to the first is an ordinary step of this music (the renderer checked
    // that the next cycle repeats the loop). Compare it with the steps around it, and the level on both sides.
    const step = Math.abs(w.at(0) - w.at(w.n - 1));
    let maxStep = 0;
    for (let i = 1; i < 240; i++) maxStep = Math.max(maxStep, Math.abs(w.at(i) - w.at(i - 1)), Math.abs(w.at(w.n - i) - w.at(w.n - i - 1)));
    assert.ok(step <= maxStep + 2, `${style}: seam step ${step} vs neighbouring steps up to ${maxStep}`);
    const rmsOf = (from, to) => Math.sqrt(Array.from({ length: to - from }, (_, k) => w.at((from + k + w.n) % w.n) ** 2).reduce((x, y) => x + y, 0) / (to - from));
    const before = rmsOf(-120, 0); // the 5 ms before the seam
    const after = rmsOf(0, 120); // the 5 ms after it
    assert.ok(after < 8 * before + 200 && before < 8 * after + 200, `${style}: level ${before.toFixed(0)} -> ${after.toFixed(0)} across the seam`);
  }
});

const ffmpeg = spawnSync(process.env.FFMPEG || 'ffmpeg', ['-hide_banner', '-version'], { encoding: 'utf8' });
const hasFfmpeg = ffmpeg.status === 0;

test('decoded, every shipped loop lines up with its master, and its loop point is seamless (ffmpeg decoder)', { skip: !hasFfmpeg && 'ffmpeg not installed' }, () => {
  for (const style of styles) {
    const m = MANIFEST.loops[style];
    const d = spawnSync(process.env.FFMPEG || 'ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', path.join(PUBLIC.motion, `music-${style}.ogg`), '-f', 's16le', '-ac', '1', 'pipe:1'], { maxBuffer: 64 << 20 });
    const n = d.stdout.length / 2;
    const at = (i) => d.stdout.readInt16LE(i * 2);
    assert.equal(n, m.frames + 2 * m.pad, `${style}: decoded length`);
    const w = readWav(path.join(MASTERS, `music-${style}.wav`));
    // Aligned with the master (no codec delay): the error is smallest at lag 0.
    const err = (lag) => {
      let e = 0;
      for (let i = 4000; i < 12000; i++) e += (at(m.pad + lag + i) - w.at(i)) ** 2;
      return e;
    };
    for (const lag of [-3, -1, 1, 3]) assert.ok(err(0) < err(lag), `${style}: aligned at lag 0 (vs ${lag})`);
    let sig = 0;
    let noise = 0;
    for (let i = 0; i < m.frames; i++) {
      sig += w.at(i) ** 2;
      noise += (at(m.pad + i) - w.at(i)) ** 2;
    }
    const snr = 10 * Math.log10(sig / noise);
    assert.ok(snr > 20, `${style}: ${snr.toFixed(1)} dB SNR`);
    // At loopEnd playback jumps to loopStart: the audio there must be what follows loopEnd in the file.
    let seam = 0;
    for (let i = 0; i < 2048; i++) seam = Math.max(seam, Math.abs(at(m.pad + i) - at(m.pad + m.frames + i)));
    assert.ok(seam <= 16, `${style}: decoded loop start vs the audio after loopEnd differ by ${seam} LSB`);
  }
});

test('the Ogg encoding is deterministic: the same master gives the same bytes (when this ffmpeg made them)', { skip: !hasFfmpeg && 'ffmpeg not installed' }, (t) => {
  if (ffmpeg.stdout.split('\n')[0].trim() !== MANIFEST.encoder) {
    t.skip(`a different ffmpeg made the files (${MANIFEST.encoder})`);
    return;
  }
  for (const style of styles) {
    const m = MANIFEST.loops[style];
    const pcm = fs.readFileSync(path.join(MASTERS, `music-${style}.wav`)).subarray(44);
    const pad = m.pad * 2;
    const input = Buffer.concat([pcm.subarray(pcm.length - pad), pcm, pcm.subarray(0, pad)]);
    const args = ['-hide_banner', '-loglevel', 'error', '-f', 's16le', '-ar', String(m.rate), '-ac', '1', '-i', 'pipe:0', '-c:a', 'libvorbis', '-q:a', String(m.quality), '-fflags', '+bitexact', '-flags:a', '+bitexact', '-map_metadata', '-1', '-f', 'ogg', 'pipe:1'];
    const out = spawnSync(process.env.FFMPEG || 'ffmpeg', args, { input, maxBuffer: 64 << 20 }).stdout;
    assert.ok(out.equals(fs.readFileSync(path.join(PUBLIC.motion, `music-${style}.ogg`))), `${style}: re-encoded bytes match`);
  }
});

// ---------------------------------------------------------------- iwsdk-blocks check

function project({ native = true, game = '' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit96-check-'));
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  };
  write('package.json', JSON.stringify({ name: 'app', type: 'module', scripts: native ? { build: 'vite build', 'build:metavr': 'vite build --mode metavr && iwer-native pack' } : { build: 'vite build' } }));
  write('iwsdk.config.json', JSON.stringify({ version: 'iwsdk.project.v1', world: { xr: { mode: 'vr' } }, ...(native ? { native: { packageId: 'com.example.app', appName: 'app' } } : {}) }));
  write('iwsdk.blocks.json', JSON.stringify({ version: 1, starter: { id: 'sandbox', version: '0.1.0' }, blocks: [] }));
  write('iwsdk.plan.json', JSON.stringify({ request: 'test', starter: 'sandbox' }));
  write('src/game.ts', game);
  return dir;
}

function check(dir) {
  const r = spawnSync(process.execPath, [CLI, 'check', '--json'], { cwd: dir, encoding: 'utf8' });
  const out = JSON.parse(r.stdout.slice(r.stdout.indexOf('{')));
  const music = (list) => list.filter((m) => /createMusic/.test(m));
  return { problems: music(out.problems), warnings: music(out.warnings) };
}

test('check: createMusic is no longer flagged in a native app; only a bpm its style loop cannot reach warns', async () => {
  const head = "import { createMusic } from './blocks/motion/music.js';\n";
  for (const game of [
    "const m = createMusic({ tracks: [] });\n",
    "const m = createMusic({ tracks: [{ name: 'Groove', bpm: 124, style: 'house' }, { name: 'Drive', bpm: 100, style: 'synthwave' }] });\n",
    "const m = createMusic({ tracks: [{ name: 'Calm', style: 'chill', bpm: 72, key: 'G major' }] });\n",
    'const bpm = 200;\nconst m = createMusic({ tracks: [{ name: "x", style: "rock", bpm }] });\n',
  ]) {
    const { problems, warnings } = check(project({ game: head + game }));
    assert.deepEqual([problems, warnings], [[], []], game);
  }
  const { problems, warnings } = check(project({ game: `${head}const tracks = [\n  { name: 'Fast', style: 'house', bpm: 170 },\n  { name: 'Ok', style: 'arcade', bpm: 150 },\n];\nconst m = createMusic({ tracks });\n` }));
  assert.deepEqual(problems, []);
  assert.equal(warnings.length, 1, warnings.join('\n'));
  assert.match(warnings[0], /^src\/game\.ts: createMusic track at 170 bpm \(style 'house', line 3\) plays at 147 bpm in the APK/);
  assert.match(warnings[0], /104-147 bpm/);
  // Hand-written synthesized music still fails, and the fix names createMusic.
  const own = check(project({ game: 'export function beat(c: AudioContext) { const o = c.createOscillator(); o.start(); }\n' }));
  const failMsg = JSON.parse(spawnSync(process.execPath, [CLI, 'check', '--json'], { cwd: project({ game: 'export function beat(c: AudioContext) { const o = c.createOscillator(); o.start(); }\n' }), encoding: 'utf8' }).stdout.replace(/^[^{]*/, '')).problems.find((m) => m.includes('createOscillator'));
  assert.deepEqual(own.warnings, []);
  assert.match(failMsg, /for music createMusic from \.\/blocks\/motion\/music\.js: pre-rendered style loops in the APK/);
  // A browser-only app synthesizes the exact tempo: nothing to say.
  assert.deepEqual(check(project({ native: false, game: `${head}createMusic({ tracks: [{ name: 'F', style: 'house', bpm: 170 }] });\n` })).warnings, []);
});

test('check knows each style tempo music.ts renders (no drift between the CLI table and the loops)', async () => {
  installRuntime({ native: false }).restore();
  const a = await loadAudio('cli-table');
  const cli = fs.readFileSync(LIB, 'utf8');
  const table = JSON.parse(cli.match(/const MUSIC_STYLE_BPM = (\{[^}]+\})/)[1].replace(/(\w+):/g, '"$1":'));
  assert.deepEqual(Object.keys(table).sort(), [...a.MUSIC_STYLES].sort());
  for (const style of a.MUSIC_STYLES) assert.ok(Math.abs(a.musicLoop(style).bpm / table[style] - 1) < 0.002, `${style}: ${a.musicLoop(style).bpm} vs ${table[style]}`);
  assert.ok(Math.abs(a.musicLoopRate(a.musicLoop('house'), 300) - Math.pow(2, 3 / 12)) < 1e-12, 'the same 3-semitone limit');
});
