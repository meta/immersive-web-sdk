/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Synthesized music loops with beat events and live levels, plus one-shot
 * sound effects. No audio files: in the browser everything is WebAudio oscillators and noise.
 *
 * Native APKs (@iwer/native) have no oscillators or filters (their stubs throw NotSupportedError; Muse round 2
 * coral reef s1 froze on its first pearl, inside sfx('coin')). v95: sfx() plays the same effects pre-rendered to
 * public/audio/motion/sfx-<name>.wav by the kit build (renderSfx() below). v96: createMusic() plays each track's
 * style as a seamless 4-bar loop pre-rendered from this same synth code (public/audio/motion/music-<style>.ogg, made
 * by the kit build with renderMusic() below) through the kit audio core: AudioBufferSourceNode (loop) -> GainNode ->
 * the kit master, so setMuted() covers it. The loop is in the style's default key, at the track's bpm when that is
 * within 3 semitones of pitch (playbackRate), and onBeat/onBar/beatPhase/levels follow the loop that plays. Nothing
 * throws; a missing file only silences the music (beats keep ticking).
 *
 *   const music = createMusic({ tracks: [{ name: 'Groove', bpm: 124, style: 'house' }] });
 *   button.onClick = () => music.play(0);       // first play() needs a user gesture
 *   music.onBeat((beat, bar) => flash());
 *   pulse(ring, () => music.levels.bass);        // from ./motion.js
 *   sfx('coin');
 *
 * Notes are scheduled ahead on the audio clock (lookahead scheduler), so timing
 * is sample-accurate even when frames drop. `levels` comes from an analyser
 * placed before the volume control, so visuals do not shrink with volume.
 *
 * @iwsdk-blocks native-audio-guarded (synthesis only runs after synthSupported(); `iwsdk-blocks check` skips this file)
 */

import {
  audioContext,
  audioOut,
  audioStats,
  isMuted,
  isNativeRuntime,
  loadSample,
  MASTER_GAIN,
  playSample,
  registerSamples,
  resumeAudio,
  safely,
  synthFailed,
  synthSupported,
  warnOnce,
} from '../kit/audio.js';
import { exposeDebug } from '../kit/debug.js';

export type MusicStyle = 'house' | 'synthwave' | 'breaks' | 'chill' | 'rock' | 'arcade';

export interface MusicTrack {
  name: string;
  /** Beats per minute. Defaults per style (house 124, synthwave 100, breaks 132, chill 84, rock 120, arcade 140). */
  bpm?: number;
  style: MusicStyle;
  /** 'A minor', 'Am', 'C', 'F# major', 'Eb minor'. Defaults per style. */
  key?: string;
}

export interface MusicLevels {
  /** 0..1, auto-ranged energy below ~160 Hz. */
  bass: number;
  /** 0..1, ~300 Hz to 2.5 kHz. */
  mid: number;
  /** 0..1, ~5 kHz to 12 kHz. */
  high: number;
  /** 1 at each kick, decaying toward 0 (about 0.05 after half a second). */
  beat: number;
}

export type SfxName = 'pop' | 'coin' | 'whoosh' | 'splash' | 'bubble' | 'thud' | 'cheer' | 'buzz' | 'click' | 'zap';

export interface MusicPlayer {
  readonly tracks: readonly MusicTrack[];
  /** Start a track from its first bar (default: the current one, else 0). Also unlocks audio. */
  play(index?: number): void;
  pause(): void;
  /** Continue where pause() stopped (starts track 0 if nothing played yet). */
  resume(): void;
  toggle(): void;
  /** Stop and rewind. */
  stop(): void;
  /** Play the next track (wraps). */
  next(): void;
  /** Music volume 0..1. Does not change `levels`. */
  setVolume(volume: number): void;
  readonly volume: number;
  /** Index of the current track, -1 before the first play(). */
  readonly current: number;
  readonly track: MusicTrack | null;
  readonly playing: boolean;
  /** Called on every quarter note as it becomes audible. Returns an unsubscribe function. */
  onBeat(cb: (beatIndex: number, bar: number, audioTime: number) => void): () => void;
  /** Called at the start of every bar (4 beats). Returns an unsubscribe function. */
  onBar(cb: (bar: number, audioTime: number) => void): () => void;
  /** Live, 0..1. Read every frame; the object is reused (do not keep a copy expecting it to change). */
  readonly levels: MusicLevels;
  /** 0..1 position inside the current beat (0 = on the beat). */
  readonly beatPhase: number;
  /** Same as the standalone sfx(). */
  sfx(name: SfxName, volume?: number): void;
  /** Stop everything and release the scheduler. */
  dispose(): void;
}

// ---------------------------------------------------------------------------
// Shared AudioContext (one per page, the kit's: ../kit/audio.ts), unlocked on the first user gesture

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

/** The shared AudioContext (created on first use; resumes on the first gesture). */
export function getAudioContext(): AudioContext | null {
  if (ctx) return ctx;
  ctx = audioContext();
  if (ctx) noiseBuffer(ctx);
  return ctx;
}

/** One second of white noise for drums and bursts (created per context; plain buffers work in native builds too). */
function noiseBuffer(c: BaseAudioContext): AudioBuffer | null {
  if (noise && noise.sampleRate === c.sampleRate) return noise;
  safely('noise buffer', () => {
    const len = c.sampleRate;
    const n = c.createBuffer(1, len, c.sampleRate);
    const d = n.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    noise = n;
  });
  return noise;
}

function resumeContext(): void {
  resumeAudio();
}

// ---------------------------------------------------------------------------
// Tiny synth toolkit (all scheduled at absolute audio times)

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

function noiseSource(c: BaseAudioContext, t: number, dur: number): AudioBufferSourceNode {
  const s = c.createBufferSource();
  s.buffer = noiseBuffer(c);
  s.loop = true;
  s.start(t, Math.random() * 0.5);
  s.stop(t + dur + 0.05);
  return s;
}

/** Percussive envelope: fast attack, exponential decay. */
function perc(g: GainNode, t: number, peak: number, decay: number, attack = 0.002): void {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

/** Sustained envelope: attack, hold until t+dur, release. */
function sustain(g: GainNode, t: number, peak: number, dur: number, attack: number, release: number): void {
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.setValueAtTime(peak, t + Math.max(dur, attack));
  g.gain.linearRampToValueAtTime(0, t + Math.max(dur, attack) + release);
}

let distCurve: Float32Array<ArrayBuffer> | null = null;
function distortion(): Float32Array<ArrayBuffer> {
  if (distCurve) return distCurve;
  const n = 1024;
  distCurve = new Float32Array(new ArrayBuffer(n * 4));
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    distCurve[i] = Math.tanh(x * 4);
  }
  return distCurve;
}

interface Bus {
  c: BaseAudioContext;
  dry: AudioNode;
  rev: AudioNode;
  dly: AudioNode;
}

function osc(c: BaseAudioContext, type: OscillatorType, freq: number, t: number, dur: number, detune = 0): OscillatorNode {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (detune) o.detune.setValueAtTime(detune, t);
  o.start(t);
  o.stop(t + dur + 0.05);
  return o;
}

type KickKind = 'deep' | 'punch' | 'chip' | 'soft';

function kick(b: Bus, t: number, vel: number, kind: KickKind): void {
  const { c } = b;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = kind === 'chip' ? 'square' : 'sine';
  const f0 = kind === 'chip' ? 240 : kind === 'punch' ? 180 : 150;
  const f1 = kind === 'soft' ? 50 : 42;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + (kind === 'chip' ? 0.06 : 0.11));
  const decay = kind === 'deep' ? 0.5 : kind === 'chip' ? 0.12 : kind === 'soft' ? 0.35 : 0.3;
  perc(g, t, vel * (kind === 'chip' ? 0.35 : 0.95), decay, 0.003);
  o.connect(g).connect(b.dry);
  o.start(t);
  o.stop(t + decay + 0.05);
  if (kind === 'punch' || kind === 'deep') {
    // Short click for definition on small speakers.
    const n = noiseSource(c, t, 0.02);
    const f = c.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 3000;
    const ng = c.createGain();
    perc(ng, t, vel * 0.12, 0.015, 0.001);
    n.connect(f).connect(ng).connect(b.dry);
  }
}

function snare(b: Bus, t: number, vel: number, revAmt: number, chip = false): void {
  const { c } = b;
  const n = noiseSource(c, t, 0.25);
  const f = c.createBiquadFilter();
  f.type = chip ? 'bandpass' : 'highpass';
  f.frequency.value = chip ? 3000 : 1200;
  const g = c.createGain();
  perc(g, t, vel * 0.45, chip ? 0.08 : 0.18);
  n.connect(f).connect(g);
  g.connect(b.dry);
  if (revAmt > 0) {
    const s = c.createGain();
    s.gain.value = revAmt;
    g.connect(s).connect(b.rev);
  }
  if (!chip) {
    const o = osc(c, 'triangle', 200, t, 0.12);
    o.frequency.exponentialRampToValueAtTime(150, t + 0.08);
    const og = c.createGain();
    perc(og, t, vel * 0.35, 0.09);
    o.connect(og).connect(b.dry);
  }
}

function clap(b: Bus, t: number, vel: number, revAmt: number): void {
  const { c } = b;
  const n = noiseSource(c, t, 0.3);
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 1300;
  f.Q.value = 0.9;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  for (let i = 0; i < 3; i++) {
    const ti = t + i * 0.011;
    g.gain.setValueAtTime(vel * 0.5, ti);
    g.gain.exponentialRampToValueAtTime(0.05 * vel, ti + 0.009);
  }
  g.gain.setValueAtTime(vel * 0.5, t + 0.034);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
  n.connect(f).connect(g).connect(b.dry);
  const s = c.createGain();
  s.gain.value = revAmt;
  g.connect(s).connect(b.rev);
}

function hat(b: Bus, t: number, vel: number, open: boolean): void {
  const { c } = b;
  const dur = open ? 0.22 : 0.04;
  const n = noiseSource(c, t, dur);
  const f = c.createBiquadFilter();
  f.type = 'highpass';
  f.frequency.value = 7500;
  const g = c.createGain();
  perc(g, t, vel * (open ? 0.16 : 0.13), dur, 0.001);
  n.connect(f).connect(g).connect(b.dry);
}

function crash(b: Bus, t: number, vel: number): void {
  const { c } = b;
  const n = noiseSource(c, t, 1.4);
  const f = c.createBiquadFilter();
  f.type = 'highpass';
  f.frequency.value = 4500;
  const g = c.createGain();
  perc(g, t, vel * 0.12, 1.3, 0.002);
  n.connect(f).connect(g);
  g.connect(b.dry);
  g.connect(b.rev);
}

function bass(b: Bus, t: number, midi: number, dur: number, vel: number, type: OscillatorType): void {
  const { c } = b;
  const o = osc(c, type, mtof(midi), t, dur + 0.1);
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.Q.value = type === 'sawtooth' ? 6 : 1;
  const open = type === 'sine' || type === 'triangle' ? 2000 : 1400;
  f.frequency.setValueAtTime(open, t);
  f.frequency.exponentialRampToValueAtTime(type === 'sine' ? 1500 : 260, t + Math.min(0.25, dur));
  const g = c.createGain();
  sustain(g, t, vel * (type === 'sine' ? 0.5 : 0.32), dur, 0.006, 0.06);
  o.connect(f).connect(g).connect(b.dry);
  if (type === 'sine' || type === 'triangle') {
    // A quiet overtone so the bass is audible on small speakers.
    const o2 = osc(c, 'triangle', mtof(midi + 12), t, dur + 0.1);
    const g2 = c.createGain();
    sustain(g2, t, vel * 0.08, dur, 0.006, 0.06);
    o2.connect(g2).connect(b.dry);
  }
}

function pad(b: Bus, t: number, notes: number[], dur: number, vel: number, bright = 900): void {
  const { c } = b;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(bright * 0.6, t);
  f.frequency.linearRampToValueAtTime(bright, t + dur * 0.5);
  f.frequency.linearRampToValueAtTime(bright * 0.6, t + dur);
  const g = c.createGain();
  sustain(g, t, vel * 0.05, dur, Math.min(0.5, dur * 0.3), 0.5);
  for (const m of notes) {
    for (const det of [-9, 9]) osc(c, 'sawtooth', mtof(m), t, dur + 0.6, det).connect(f);
  }
  f.connect(g);
  g.connect(b.dry);
  const s = c.createGain();
  s.gain.value = 0.8;
  g.connect(s).connect(b.rev);
}

function stab(b: Bus, t: number, notes: number[], vel: number): void {
  const { c } = b;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.Q.value = 3;
  f.frequency.setValueAtTime(2600, t);
  f.frequency.exponentialRampToValueAtTime(500, t + 0.2);
  const g = c.createGain();
  perc(g, t, vel * 0.09, 0.22, 0.004);
  for (const m of notes) {
    osc(c, 'square', mtof(m), t, 0.3).connect(f);
    osc(c, 'sawtooth', mtof(m), t, 0.3, 7).connect(f);
  }
  f.connect(g);
  g.connect(b.dry);
  const s = c.createGain();
  s.gain.value = 0.6;
  g.connect(s).connect(b.rev);
  g.connect(b.dly);
}

function keys(b: Bus, t: number, notes: number[], dur: number, vel: number): void {
  const { c } = b;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vel * 0.07, t + 0.01);
  g.gain.exponentialRampToValueAtTime(vel * 0.025, t + 0.4);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.4);
  // Electric-piano-ish tremolo.
  const trem = osc(c, 'sine', 4.5, t, dur + 0.5);
  const tg = c.createGain();
  tg.gain.value = vel * 0.012;
  trem.connect(tg).connect(g.gain);
  for (const m of notes) {
    osc(c, 'sine', mtof(m), t, dur + 0.5).connect(g);
    const o2 = osc(c, 'triangle', mtof(m + 12), t, dur + 0.5);
    const g2 = c.createGain();
    g2.gain.value = 0.18;
    o2.connect(g2).connect(g);
  }
  g.connect(b.dry);
  const s = c.createGain();
  s.gain.value = 0.7;
  g.connect(s).connect(b.rev);
}

function power(b: Bus, t: number, root: number, dur: number, vel: number): void {
  const { c } = b;
  const sh = c.createWaveShaper();
  sh.curve = distortion();
  const pre = c.createGain();
  pre.gain.value = 0.5;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 2400;
  const g = c.createGain();
  perc(g, t, vel * 0.09, dur, 0.004);
  for (const iv of [0, 7, 12]) osc(c, 'sawtooth', mtof(root + iv), t, dur + 0.05, iv === 12 ? 6 : -4).connect(pre);
  pre.connect(sh).connect(f).connect(g);
  g.connect(b.dry);
  const s = c.createGain();
  s.gain.value = 0.3;
  g.connect(s).connect(b.rev);
}

function lead(b: Bus, t: number, midi: number, dur: number, vel: number, type: OscillatorType, delayAmt: number): void {
  const { c } = b;
  const o = osc(c, type, mtof(midi), t, dur + 0.2);
  const g = c.createGain();
  const peak = vel * (type === 'square' ? 0.05 : type === 'sawtooth' ? 0.05 : 0.09);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.008);
  g.gain.exponentialRampToValueAtTime(peak * 0.5, t + Math.min(dur, 0.15));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.15);
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = type === 'triangle' || type === 'sine' ? 6000 : 3200;
  o.connect(f).connect(g);
  g.connect(b.dry);
  const s = c.createGain();
  s.gain.value = 0.5;
  g.connect(s).connect(b.rev);
  if (delayAmt > 0) {
    const d = c.createGain();
    d.gain.value = delayAmt;
    g.connect(d).connect(b.dly);
  }
}

// ---------------------------------------------------------------------------
// Styles

interface StyleSpec {
  bpm: number;
  key: string;
  /** Scale degree of each bar's chord (4-bar loop). */
  prog: number[];
  seventh?: boolean;
  swing: number;
  kickKind: KickKind;
  kick: string;
  snare: string;
  clap: string;
  hat: string;
  ohat: string;
  crash?: boolean;
  bass: string;
  bassType: OscillatorType;
  bassMode: 'root' | 'octave' | 'fifth' | 'sub';
  /** Bass note length in 16th steps. */
  bassLen: number;
  chords: 'stab' | 'pad' | 'keys' | 'power' | 'none';
  chordPat: string;
  lead: 'arp' | 'melody' | 'none';
  leadType: OscillatorType;
  /** Bars (of the 4-bar loop) the lead plays in. */
  leadBars: number[];
  snareRev: number;
  delay: number;
}

const STYLES: Record<MusicStyle, StyleSpec> = {
  house: {
    bpm: 124, key: 'A minor', prog: [0, 5, 2, 6], swing: 0, kickKind: 'deep',
    kick: 'x...x...x...x...', snare: '................', clap: '....x.......x...',
    hat: 'o.o.o.o.o.o.o.oo', ohat: '..x...x...x...x.',
    bass: '..x...x...x..xx.', bassType: 'sawtooth', bassMode: 'octave', bassLen: 1.6,
    chords: 'stab', chordPat: '...x..x....x..x.', lead: 'none', leadType: 'square', leadBars: [],
    snareRev: 0, delay: 0.25,
  },
  synthwave: {
    bpm: 100, key: 'D minor', prog: [0, 5, 3, 4], swing: 0, kickKind: 'punch',
    kick: 'x...x...x...x...', snare: '....X.......X...', clap: '................',
    hat: 'o.x.o.x.o.x.o.x.', ohat: '................',
    bass: 'xxxxxxxxxxxxxxxx', bassType: 'sawtooth', bassMode: 'octave', bassLen: 0.8,
    chords: 'pad', chordPat: 'x...............', lead: 'arp', leadType: 'square', leadBars: [1, 3],
    snareRev: 0.9, delay: 0.35,
  },
  breaks: {
    bpm: 132, key: 'F minor', prog: [0, 0, 5, 6], swing: 0.06, kickKind: 'punch',
    kick: 'x.....x...x.....', snare: '....X..o.o..X..o', clap: '................',
    hat: 'x.xox.x.x.xox.xo', ohat: '..............x.',
    bass: 'x.........x.....', bassType: 'sine', bassMode: 'sub', bassLen: 6,
    chords: 'pad', chordPat: 'x...............', lead: 'melody', leadType: 'triangle', leadBars: [2, 3],
    snareRev: 0.35, delay: 0.3,
  },
  chill: {
    bpm: 84, key: 'F major', prog: [0, 5, 3, 4], seventh: true, swing: 0.16, kickKind: 'soft',
    kick: 'x......x..x.....', snare: '....x.......x...', clap: '................',
    hat: 'x.o.x.o.x.o.x.oo', ohat: '................',
    bass: 'x......x..x.....', bassType: 'triangle', bassMode: 'root', bassLen: 3,
    chords: 'keys', chordPat: 'x.........x.....', lead: 'melody', leadType: 'sine', leadBars: [1, 3],
    snareRev: 0.5, delay: 0.4,
  },
  rock: {
    bpm: 120, key: 'E minor', prog: [0, 6, 5, 6], swing: 0, kickKind: 'punch',
    kick: 'x.......x.x.....', snare: '....X.......X...', clap: '................',
    hat: 'x.x.x.x.x.x.x.x.', ohat: '................', crash: true,
    bass: 'x.x.x.x.x.x.x.x.', bassType: 'square', bassMode: 'root', bassLen: 1.7,
    chords: 'power', chordPat: 'X.x.x.xXx.x.x.x.', lead: 'none', leadType: 'sawtooth', leadBars: [],
    snareRev: 0.4, delay: 0,
  },
  arcade: {
    bpm: 140, key: 'C major', prog: [0, 4, 5, 3], swing: 0, kickKind: 'chip',
    kick: 'x...x...x...x...', snare: '....x.......x...', clap: '................',
    hat: 'x.x.x.x.x.x.x.x.', ohat: '................',
    bass: 'x.x.x.x.x.x.x.x.', bassType: 'triangle', bassMode: 'fifth', bassLen: 1.6,
    chords: 'none', chordPat: '................', lead: 'melody', leadType: 'square', leadBars: [0, 1, 2, 3],
    snareRev: 0, delay: 0.15,
  },
};

const NOTE: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];

function parseKey(key: string): { root: number; scale: number[] } {
  const m = /^\s*([a-gA-G])\s*([#b♯♭]?)\s*(.*)$/.exec(key);
  if (!m) return { root: 9, scale: MINOR };
  let root = NOTE[m[1].toLowerCase()];
  if (m[2] === '#' || m[2] === '♯') root += 1;
  if (m[2] === 'b' || m[2] === '♭') root -= 1;
  const rest = m[3].toLowerCase();
  const minor = rest.startsWith('m') && !rest.startsWith('maj');
  return { root: (root + 12) % 12, scale: minor ? MINOR : MAJOR };
}

function vel(pattern: string, step: number): number {
  const ch = pattern[step % 16];
  return ch === 'X' ? 1 : ch === 'x' ? 0.75 : ch === 'o' ? 0.4 : 0;
}

// Melody motif: [step, degree above chord root, length in steps].
const MOTIF: [number, number, number][] = [
  [0, 4, 3], [3, 2, 1], [4, 0, 2], [6, 2, 2], [8, 4, 3], [11, 5, 1], [12, 4, 2], [14, 2, 2],
];
const MOTIF_B: [number, number, number][] = [
  [0, 7, 2], [2, 6, 2], [4, 4, 4], [10, 2, 2], [12, 4, 4],
];

// ---------------------------------------------------------------------------
// Player

const ARP = [0, 1, 2, 3, 2, 1, 0, 1];
const LOOKAHEAD = 0.15;
const TIMER_MS = 20;
const RING = 128;

interface Session {
  dry: GainNode;
  rev: GainNode;
  dly: GainNode;
}

/** What a track plays: style, tempo and key. Live synthesis and the kit build's loop renderer share it. */
interface Voice {
  spec: StyleSpec;
  beatLen: number;
  root: number;
  scale: number[];
  chord: number[];
}

function degreeMidi(voice: Voice, base: number, deg: number): number {
  const oct = Math.floor(deg / 7);
  const i = ((deg % 7) + 7) % 7;
  return base + oct * 12 + voice.scale[i];
}

function chordNotes(voice: Voice, deg: number, out: number[]): number[] {
  const n = voice.spec.seventh ? 4 : 3;
  out.length = n;
  for (let i = 0; i < n; i++) {
    let m = degreeMidi(voice, 48 + voice.root, deg + i * 2);
    while (m < 53) m += 12;
    while (m >= 70) m -= 12;
    out[i] = m;
  }
  out.sort((a, b) => a - b);
  return out;
}

/** Every note of 16th step `st` at audio time `t`, on a live session or an offline render. */
function scheduleNotes(voice: Voice, b: Bus, st: number, t: number): void {
  const { spec, beatLen, root, chord: chordBuf } = voice;
  const s = st % 16;
  const bar = Math.floor(st / 16);
  const deg = spec.prog[bar % spec.prog.length];
  const sixteenth = beatLen / 4;
  let v: number;

  if ((v = vel(spec.kick, s))) kick(b, t, v, spec.kickKind);
  if ((v = vel(spec.snare, s))) snare(b, t, v, spec.snareRev, spec.kickKind === 'chip');
  if ((v = vel(spec.clap, s))) clap(b, t, v, 0.4);
  if ((v = vel(spec.ohat, s))) hat(b, t, v, true);
  else if ((v = vel(spec.hat, s))) hat(b, t, v * (s % 4 === 0 ? 1 : 0.8), false);
  if (spec.crash && s === 0 && bar % 4 === 0) crash(b, t, 1);

  if ((v = vel(spec.bass, s))) {
    let m = degreeMidi(voice, 36 + root, deg);
    if (m > 47) m -= 12;
    if (spec.bassMode === 'octave' && s % 4 === 2) m += 12;
    if (spec.bassMode === 'fifth' && s % 4 === 2) m += 7;
    if (spec.bassMode === 'sub') m -= 12;
    bass(b, t, m, spec.bassLen * sixteenth, v, spec.bassType);
  }

  if ((v = vel(spec.chordPat, s))) {
    const notes = chordNotes(voice, deg, chordBuf);
    if (spec.chords === 'stab') stab(b, t, notes, v);
    else if (spec.chords === 'pad') pad(b, t, notes, beatLen * 4 - 0.05, 1, spec.lead === 'arp' ? 1400 : 900);
    else if (spec.chords === 'keys') keys(b, t, notes, s === 0 ? sixteenth * 9 : sixteenth * 5.5, v);
    else if (spec.chords === 'power') {
      let m = degreeMidi(voice, 40 + root, deg);
      if (m > 52) m -= 12;
      power(b, t, m, v > 0.9 ? sixteenth * 3 : sixteenth * 0.9, v);
    }
  }

  if (spec.leadBars.includes(bar % 4)) {
    if (spec.lead === 'arp') {
      const notes = chordNotes(voice, deg, chordBuf);
      const i = ARP[s % 8];
      const m = (i === 3 ? notes[0] + 12 : notes[i]) + 12;
      lead(b, t, m, sixteenth * 0.8, s % 4 === 0 ? 1 : 0.7, spec.leadType, spec.delay);
    } else if (spec.lead === 'melody') {
      const motif = bar % 2 === 0 ? MOTIF : MOTIF_B;
      for (const [ms, md, ml] of motif) {
        if (ms !== s) continue;
        const m = degreeMidi(voice, 60 + root, deg + md);
        lead(b, t, m, ml * sixteenth * 0.9, 0.9, spec.leadType, spec.delay);
      }
    }
  }
}

function makeCompressor(c: BaseAudioContext): DynamicsCompressorNode {
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 3;
  comp.attack.value = 0.005;
  comp.release.value = 0.15;
  return comp;
}

/** Reverb send (generated impulse response) into `bus`. */
function makeReverb(c: BaseAudioContext, bus: AudioNode): GainNode {
  const len = Math.floor(c.sampleRate * 2.2);
  const ir = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  }
  const conv = c.createConvolver();
  conv.buffer = ir;
  const reverbIn = c.createGain();
  reverbIn.gain.value = 0.3;
  reverbIn.connect(conv).connect(bus);
  return reverbIn;
}

/** Tempo delay send into `bus` (dotted eighth: set `delay.delayTime` per track). */
function makeDelay(c: BaseAudioContext, bus: AudioNode): { delayIn: GainNode; delay: DelayNode } {
  const delayIn = c.createGain();
  const delay = c.createDelay(2);
  const fb = c.createGain();
  fb.gain.value = 0.35;
  const dlf = c.createBiquadFilter();
  dlf.type = 'lowpass';
  dlf.frequency.value = 2500;
  delayIn.connect(delay);
  delay.connect(dlf).connect(fb).connect(delay);
  dlf.connect(bus);
  return { delayIn, delay };
}

// ---------------------------------------------------------------------------
// Pre-rendered loops: what createMusic plays where it cannot synthesize (native APKs)

/** Sample rate of the shipped loops (public/audio/motion/music-<style>.ogg). */
export const MUSIC_LOOP_RATE = 24000;
/** Bars per loop: every style's chord progression, lead and crash pattern repeats after 4 bars. */
export const MUSIC_LOOP_BARS = 4;
/** Each file has this much of the loop's end before the loop and of its start after it (no codec edge at the seam). */
const LOOP_PAD_FRAMES = 6144;
/** Level of the music bus in the files (-6 dB: the bus peaks near 1.5 before the browser's volume); played back 1/x. */
export const MUSIC_LOOP_GAIN = 0.5;
/** Furthest a loop is sped up or slowed down to meet a track's bpm: 3 semitones of pitch. */
const MAX_RATE = Math.pow(2, 3 / 12);

export interface MusicLoop {
  style: MusicStyle;
  /** Path under public/audio/. */
  file: string;
  /** The loop's tempo: the style's default bpm, rounded so every 16th note is a whole number of frames (a multiple of 4). */
  bpm: number;
  /** Loop length in frames at `rate` (MUSIC_LOOP_BARS bars of 16th notes). */
  frames: number;
  /** Frames in the file before the loop starts (loopStart = pad / rate). */
  pad: number;
  rate: number;
}

/** Every style, one shipped loop each. */
export const MUSIC_STYLES = Object.keys(STYLES) as MusicStyle[];

/** The shipped loop of a style (an unknown style plays house, as the browser synth does). */
export function musicLoop(style: MusicStyle): MusicLoop {
  const s: MusicStyle = STYLES[style] ? style : 'house';
  // Frames per 16th note, rounded to a multiple of 4: the loop is then a whole number of 256-frame blocks. The
  // renderer's oscillators start every cycle at the same point of a 128-frame render quantum (identical cycles), and
  // the Vorbis encoder codes both loop points alike (no codec noise step at the seam).
  const step = 4 * Math.round((60 / STYLES[s].bpm / 16) * MUSIC_LOOP_RATE);
  return {
    style: s,
    file: `motion/music-${s}.ogg`,
    bpm: (60 * MUSIC_LOOP_RATE) / (step * 4),
    frames: step * 16 * MUSIC_LOOP_BARS,
    pad: LOOP_PAD_FRAMES,
    rate: MUSIC_LOOP_RATE,
  };
}

/** playbackRate that brings a loop to a track's bpm, within 3 semitones (further than that only sounds wrong). */
export function musicLoopRate(loop: MusicLoop, bpm?: number): number {
  if (!bpm || !Number.isFinite(bpm) || bpm <= 0) return 1;
  const r = bpm / loop.bpm;
  if (Math.abs(r - 1) < 0.004) return 1;
  return Math.min(MAX_RATE, Math.max(1 / MAX_RATE, r));
}

/**
 * Kit build (tools/render-audio.mjs): schedule `cycles` back-to-back repetitions of a style's loop on an offline
 * context, through the same bus, compressor, reverb and delay as live playback, into `out`. `beforeCycle(k)` runs
 * before cycle k is scheduled (the renderer re-seeds Math.random there, so every cycle is identical and a cycle
 * after the first is a seamless loop). Returns the loop's timing.
 */
export function renderMusic(
  c: BaseAudioContext, out: AudioNode, style: MusicStyle, cycles: number, beforeCycle?: (k: number) => void,
): MusicLoop {
  const loop = musicLoop(style);
  const spec = STYLES[loop.style];
  const k = parseKey(spec.key);
  const voice: Voice = { spec, beatLen: 60 / loop.bpm, root: k.root, scale: k.scale, chord: [0, 0, 0, 0] };
  noise = null; // a fresh noise buffer per loop (from the renderer's seed), whatever was rendered before
  noiseBuffer(c);
  const bus = c.createGain();
  bus.connect(makeCompressor(c)).connect(out);
  const reverbIn = makeReverb(c, bus);
  const { delayIn, delay } = makeDelay(c, bus);
  delay.delayTime.setValueAtTime(voice.beatLen * 0.75, 0);
  const b: Bus = { c, dry: c.createGain(), rev: c.createGain(), dly: c.createGain() };
  b.dry.connect(bus);
  b.rev.connect(reverbIn);
  b.dly.connect(delayIn);
  const steps = MUSIC_LOOP_BARS * 16;
  const stepFrames = loop.frames / steps;
  for (let cycle = 0; cycle < cycles; cycle++) {
    beforeCycle?.(cycle);
    for (let s = 0; s < steps; s++) {
      const swing = s % 2 === 1 ? spec.swing * stepFrames * 2 : 0;
      // Note times in frames plus a quarter frame, so float rounding never moves an event to another frame in a
      // later cycle: every cycle is sample-identical and the loop is seamless.
      scheduleNotes(voice, b, s, (cycle * loop.frames + s * stepFrames + swing + 0.25) / loop.rate);
    }
  }
  return loop;
}

/** What `__iwsdkBlocks.music.state` shows: the player that played last. */
interface MusicDebugState {
  /** 'synth' (browser), 'loop' (pre-rendered loop: native APK), 'silent' (neither), 'idle' (never played). */
  mode: string;
  track: string | null;
  style: MusicStyle | null;
  /** The loop file playing (loop mode). */
  loop: string | null;
  /** Tempo the beats follow. */
  bpm: number;
  /** playbackRate of the loop (loop mode). */
  rate: number;
  playing: boolean;
  beats: number;
  bars: number;
  /** Loop sources started (loop mode). */
  loopsStarted: number;
}
let debugState: (() => MusicDebugState) | null = null;
exposeDebug('music', {
  get state(): MusicDebugState | null {
    return debugState ? debugState() : null;
  },
});

/** Create a music player. Nothing sounds until play() (call it from a click/select). */
export function createMusic(options: { tracks: MusicTrack[]; volume?: number }): MusicPlayer {
  const tracks = options.tracks.length
    ? options.tracks
    : [{ name: 'Default', style: 'house' as MusicStyle }];
  let volume = Math.min(1, Math.max(0, options.volume ?? 0.7));

  // Graph (built lazily): session -> bus -> compressor -> analyser -> volume -> destination
  let bus: GainNode | null = null;
  let analyser: AnalyserNode | null = null;
  let volumeNode: GainNode | null = null;
  let reverbIn: GainNode | null = null;
  let delayIn: GainNode | null = null;
  let freq: Uint8Array<ArrayBuffer> | null = null;
  let session: Session | null = null;

  let current = -1;
  let playing = false;
  let step = 0; // 16th-note index within the track
  let nextTime = 0;
  let timer: ReturnType<typeof setInterval> | null = null;
  const voice: Voice = { spec: STYLES.house, beatLen: 0.5, root: 9, scale: MINOR, chord: [0, 0, 0, 0] };
  let bpm = 120;

  // Event ring buffers (no allocation while playing).
  const evTime = new Float64Array(RING);
  const evStep = new Int32Array(RING);
  let evHead = 0;
  let evTail = 0;
  const kickTime = new Float64Array(16);
  let kickHead = 0;
  let lastKick = -1e9;
  let lastBeatTime = -1;

  const beatCbs: ((b: number, bar: number, t: number) => void)[] = [];
  const barCbs: ((bar: number, t: number) => void)[] = [];

  const levels: MusicLevels = { bass: 0, mid: 0, high: 0, beat: 0 };
  const bands = [
    { lo: 35, hi: 160, peak: 0.3, floor: 0, v: 0 },
    { lo: 300, hi: 2500, peak: 0.3, floor: 0, v: 0 },
    { lo: 5000, hi: 12000, peak: 0.3, floor: 0, v: 0 },
  ];
  let lastLevelsAt = 0;
  const levelBuf = new Float32Array(3);
  /** Set by the first play(): 'synth' (browser), 'loop' (no synthesis: pre-rendered loops) or 'silent'. */
  let mode: 'synth' | 'loop' | 'silent' | null = null;
  /** Music volume the browser graph is set to (-1: unknown); 0 while the kit is muted. */
  let level = -1;

  // Loop mode: buffer source (loop) -> fade -> loopOut (music volume) -> kit master.
  let loopOut: GainNode | null = null;
  let loopSrc: { src: AudioBufferSourceNode; fade: GainNode; when: number } | null = null;
  let loop: MusicLoop | null = null;
  let rate = 1;
  let loopToken = 0;
  let loopsStarted = 0;
  /** The beat grid: step `gridStep` sounds at audio time `gridTime` (loop mode keeps the loop on it). */
  let gridTime = 0;
  let gridStep = 0;
  let beatCount = 0;
  let barCount = 0;
  /** Synthesis failed while playing: switch to the loop at the next tick. */
  let fallback = false;

  /** No synthesis here (native APK): each track plays its style's pre-rendered loop; beats follow the loop. */
  function useLoops(error?: unknown): void {
    if (mode === 'loop' || mode === 'silent') return;
    if (ctx && session) closeSession(ctx, ctx.currentTime);
    mode = 'loop';
    bus = analyser = volumeNode = reverbIn = delayIn = null;
    session = null;
    warnOnce(
      'music',
      "createMusic: this runtime cannot synthesize music (@iwer/native has no oscillators or filters), so each track " +
        "plays its style's pre-rendered loop (public/audio/motion/music-<style>.ogg); beats, bars and levels follow it",
      error,
    );
  }

  /** The loop itself failed (no source node): the transport, beats and levels run without sound. */
  function goSilent(error?: unknown): void {
    if (mode === 'silent') return;
    if (ctx) stopLoop(ctx);
    mode = 'silent';
    bus = analyser = volumeNode = reverbIn = delayIn = null;
    session = null;
    warnOnce('music-silent', 'createMusic: the music cannot play here; beats, bars and levels keep ticking', error);
  }

  function build(): AudioContext | null {
    const c = getAudioContext();
    if (!c) return null;
    if (mode) return c;
    if (!synthSupported(c)) {
      useLoops();
      return c;
    }
    if (!safely('music graph', () => buildGraph(c))) {
      synthFailed();
      useLoops();
      return c;
    }
    mode = 'synth';
    return c;
  }

  function buildGraph(c: AudioContext): void {
    bus = c.createGain();
    const comp = makeCompressor(c);
    analyser = c.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.5;
    analyser.minDecibels = -90;
    analyser.maxDecibels = -20;
    freq = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    volumeNode = c.createGain();
    volumeNode.gain.value = volume * volume;
    level = volume * volume;
    bus.connect(comp).connect(analyser).connect(volumeNode).connect(c.destination);
    reverbIn = makeReverb(c, bus);
    const d = makeDelay(c, bus);
    delayIn = d.delayIn;
    (delayIn as GainNode & { _delay?: DelayNode })._delay = d.delay;
  }

  /** The browser graph follows the music volume and the kit mute (setMuted). */
  function applyLevel(c: AudioContext): void {
    if (!volumeNode) return;
    const want = isMuted() ? 0 : volume * volume;
    if (want === level) return;
    level = want;
    volumeNode.gain.setTargetAtTime(want, c.currentTime, 0.03);
  }

  function openSession(c: AudioContext, at: number): void {
    closeSession(c, at);
    if (mode !== 'synth' || !bus) return;
    const s: Session = { dry: c.createGain(), rev: c.createGain(), dly: c.createGain() };
    s.dry.connect(bus!);
    s.rev.connect(reverbIn!);
    s.dly.connect(delayIn!);
    session = s;
  }

  function closeSession(c: AudioContext, at: number): void {
    const s = session;
    if (!s) return;
    session = null;
    for (const g of [s.dry, s.rev, s.dly]) {
      g.gain.cancelScheduledValues(at);
      g.gain.setValueAtTime(g.gain.value, at);
      g.gain.linearRampToValueAtTime(0, at + 0.04);
    }
    setTimeout(() => {
      s.dry.disconnect();
      s.rev.disconnect();
      s.dly.disconnect();
    }, 400);
    void c;
  }

  /** Loop mode: the loop source starts once its file is decoded (once per page), on the beat grid. */
  function startLoop(c: AudioContext): void {
    stopLoop(c);
    const token = ++loopToken;
    const lp = loop!;
    void loadSample(lp.file).then((buffer) => {
      if (token !== loopToken || !playing || !buffer || mode !== 'loop') return;
      if (!safely('music loop', () => playLoop(c, lp, buffer))) goSilent();
    });
  }

  function playLoop(c: AudioContext, lp: MusicLoop, buffer: AudioBuffer): void {
    const master = audioOut();
    if (!master) return;
    if (!loopOut) {
      loopOut = c.createGain();
      loopOut.gain.value = loopLevel();
      loopOut.connect(master);
    }
    // Where the grid is when the source starts: a late decode or a resume joins mid-loop, still on the beat.
    const when = Math.max(gridTime, c.currentTime + 0.02);
    const steps = MUSIC_LOOP_BARS * 16;
    let at = (((when - gridTime) / (voice.beatLen / 4) + gridStep) % steps + steps) % steps;
    if (at > steps - 1e-6) at = 0;
    const start = lp.pad / lp.rate;
    const length = lp.frames / lp.rate;
    const src = c.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.loopStart = start;
    src.loopEnd = start + length;
    if (rate !== 1) src.playbackRate.value = rate;
    const fade = c.createGain();
    fade.gain.setValueAtTime(0, when);
    fade.gain.linearRampToValueAtTime(1, when + 0.008);
    src.connect(fade);
    fade.connect(loopOut);
    src.start(when, start + (at / steps) * length);
    loopSrc = { src, fade, when };
    loopsStarted++;
    audioStats.loops++;
  }

  /** The loop's gain: the browser's music level (volume squared) after the kit master and the files' -6 dB. */
  function loopLevel(): number {
    return (volume * volume) / (MASTER_GAIN * MUSIC_LOOP_GAIN);
  }

  function stopLoop(c: AudioContext): void {
    loopToken++;
    const s = loopSrc;
    loopSrc = null;
    if (!s) return;
    safely('music loop stop', () => {
      const at = c.currentTime;
      s.fade.gain.cancelScheduledValues(at);
      s.fade.gain.setValueAtTime(at < s.when ? 0 : 1, at);
      s.fade.gain.linearRampToValueAtTime(0, at + 0.04);
      s.src.onended = () => {
        s.src.disconnect();
        s.fade.disconnect();
      };
      s.src.stop(at + 0.05);
    });
  }

  function scheduleStep(st: number, t: number): void {
    const s = st % 16;
    // Beat bookkeeping first: it drives onBeat/onBar and levels.beat, with or without sound.
    if (vel(voice.spec.kick, s)) kickTime[kickHead++ % kickTime.length] = t;
    if (mode === 'synth' && session && !fallback && !safely('music note', () => scheduleNotes(voice, liveBus(), st, t))) {
      synthFailed();
      fallback = true;
    }
    if (s % 4 === 0) {
      evTime[evTail % RING] = t;
      evStep[evTail % RING] = st;
      evTail++;
    }
  }

  function liveBus(): Bus {
    return { c: ctx!, dry: session!.dry, rev: session!.rev, dly: session!.dly };
  }

  function tick(): void {
    const c = ctx;
    if (!c || !playing || (!session && mode === 'synth')) return;
    if (c.state === 'running') {
      const sixteenth = voice.beatLen / 4;
      if (nextTime < c.currentTime - 0.2) {
        if (mode === 'synth') {
          // If the timer stalled (background tab), skip ahead instead of bursting.
          nextTime = c.currentTime + 0.05;
        } else {
          // The loop kept playing on the audio thread: rejoin its grid at the next step, without a burst of beats.
          step = Math.ceil((c.currentTime + 0.05 - gridTime) / sixteenth + gridStep);
          nextTime = gridTime + (step - gridStep) * sixteenth;
        }
      }
      while (nextTime < c.currentTime + LOOKAHEAD) {
        const swing = step % 2 === 1 ? voice.spec.swing * sixteenth * 2 : 0;
        scheduleStep(step, nextTime + swing);
        nextTime += sixteenth;
        step++;
      }
    }
    if (mode === 'synth') applyLevel(c);
    dispatch();
    if (fallback) {
      // Synthesis broke mid-track (a runtime with partial Web Audio): carry on with the loop from the next beat.
      fallback = false;
      useLoops();
      const at = Math.ceil(step / 4) * 4;
      transport(() => start(current, at));
    }
  }

  function audibleTime(): number {
    const c = ctx!;
    const lat = (c as AudioContext & { outputLatency?: number }).outputLatency || c.baseLatency || 0;
    return c.currentTime - Math.min(lat, 0.1);
  }

  function dispatch(): void {
    if (!ctx) return;
    const now = audibleTime();
    while (evHead < evTail && evTime[evHead % RING] <= now) {
      const t = evTime[evHead % RING];
      const st = evStep[evHead % RING];
      evHead++;
      const beatIndex = st / 4;
      const bar = Math.floor(st / 16);
      lastBeatTime = t;
      beatCount++;
      if (st % 16 === 0) {
        barCount++;
        for (let i = 0; i < barCbs.length; i++) {
          try { barCbs[i](bar, t); } catch (e) { console.error('[music] onBar callback failed', e); }
        }
      }
      for (let i = 0; i < beatCbs.length; i++) {
        try { beatCbs[i](beatIndex, bar, t); } catch (e) { console.error('[music] onBeat callback failed', e); }
      }
    }
    for (let i = 0; i < kickTime.length; i++) {
      const kt = kickTime[i];
      if (kt <= now && kt > lastKick) lastKick = kt;
    }
  }

  function updateLevels(): void {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const dt = Math.min(0.1, (nowMs - lastLevelsAt) / 1000);
    if (dt < 0.004) return;
    lastLevelsAt = nowMs;
    if (!ctx) return;
    if (mode !== 'synth' || !analyser || !freq) {
      // No analyser without synthesis: pulse every band with the kick (the loop's own kicks) so visuals still move.
      dispatch();
      const since = audibleTime() - lastKick;
      const beat = playing && since >= 0 && since < 2 ? Math.exp(-since * 6) : 0;
      levels.beat = beat;
      levels.bass = beat;
      levels.mid = beat * 0.6;
      levels.high = beat * 0.4;
      return;
    }
    dispatch();
    analyser.getByteFrequencyData(freq);
    const binHz = ctx.sampleRate / analyser.fftSize;
    const out = levelBuf;
    for (let k = 0; k < 3; k++) {
      const band = bands[k];
      const i0 = Math.max(1, Math.floor(band.lo / binHz));
      const i1 = Math.min(freq.length - 1, Math.ceil(band.hi / binHz));
      let sum = 0;
      for (let i = i0; i <= i1; i++) sum += freq[i];
      const raw = sum / ((i1 - i0 + 1) * 255);
      // Auto-range: peak falls slowly, floor rises slowly; both snap to new extremes.
      band.peak = Math.max(raw, band.peak - dt * 0.08, 0.08);
      band.floor = Math.min(raw, band.floor + dt * 0.04);
      const range = Math.max(band.peak - band.floor, 0.06);
      const norm = Math.min(1, Math.max(0, (raw - band.floor) / range));
      // Fast attack, quick release.
      band.v = norm > band.v ? norm : band.v + (norm - band.v) * (1 - Math.exp(-dt * 10));
      out[k] = playing ? band.v : band.v * Math.exp(-dt * 6);
      if (!playing) band.v = out[k];
    }
    levels.bass = out[0];
    levels.mid = out[1];
    levels.high = out[2];
    const since = audibleTime() - lastKick;
    levels.beat = since >= 0 && since < 2 ? Math.exp(-since * 6) : 0;
  }

  function start(index: number, fromStep: number): void {
    const c = build();
    if (!c) return;
    resumeContext();
    const tr = tracks[((index % tracks.length) + tracks.length) % tracks.length];
    current = tracks.indexOf(tr);
    voice.spec = STYLES[tr.style] ?? STYLES.house;
    bpm = tr.bpm ?? voice.spec.bpm;
    if (mode !== 'synth') {
      // The track's style loop; the beats follow the tempo it actually plays at.
      loop = musicLoop(tr.style);
      rate = musicLoopRate(loop, tr.bpm);
      bpm = loop.bpm * rate;
    }
    voice.beatLen = 60 / bpm;
    const k = parseKey(tr.key ?? voice.spec.key);
    voice.root = k.root;
    voice.scale = k.scale;
    const d = (delayIn as (GainNode & { _delay?: DelayNode }) | null)?._delay;
    if (d) d.delayTime.setValueAtTime(voice.beatLen * 0.75, c.currentTime);
    const at = c.currentTime;
    openSession(c, at);
    step = fromStep;
    nextTime = at + 0.06;
    gridTime = nextTime;
    gridStep = fromStep;
    evHead = evTail = 0;
    kickTime.fill(-1e9);
    lastKick = -1e9;
    playing = true;
    debugState = state;
    if (mode === 'loop') startLoop(c);
    if (!timer) timer = setInterval(tick, TIMER_MS);
    tick();
  }

  /** Start/resume/next never throw into the caller (a button handler, a system): failures fall back instead. */
  function transport(fn: () => void): void {
    if (safely('music transport', fn)) return;
    if (mode === 'synth') {
      synthFailed();
      useLoops();
    } else goSilent();
    // The scheduler may have stopped half-way: run the transport again on the fallback.
    if (!safely('music transport (fallback)', fn)) {
      goSilent();
      safely('music transport (silent)', fn);
    }
  }

  function halt(): void {
    playing = false;
    if (timer) clearInterval(timer);
    timer = null;
    evHead = evTail = 0;
    if (ctx) {
      closeSession(ctx, ctx.currentTime);
      stopLoop(ctx);
    }
  }

  // Native builds: fetch and decode the first track's loop now, so the first play() starts on time.
  if (isNativeRuntime()) safely('music preload', () => void loadSample(musicLoop(tracks[0].style).file));

  const player: MusicPlayer = {
    tracks,
    play(index?: number) {
      transport(() => start(index ?? (current >= 0 ? current : 0), 0));
    },
    pause() {
      if (!playing) return;
      halt();
      // Resume from the next bar boundary of what was scheduled, rounded to a beat.
      step = Math.ceil(step / 4) * 4;
    },
    resume() {
      if (playing) return;
      transport(() => (current < 0 ? start(0, 0) : start(current, step)));
    },
    toggle() {
      if (playing) player.pause();
      else player.resume();
    },
    stop() {
      halt();
      step = 0;
    },
    next() {
      transport(() => start(current + 1, 0));
    },
    setVolume(v: number) {
      volume = Math.min(1, Math.max(0, v));
      if (ctx && volumeNode) {
        level = -1;
        applyLevel(ctx);
      }
      if (ctx && loopOut) safely('music volume', () => loopOut!.gain.setTargetAtTime(loopLevel(), ctx!.currentTime, 0.03));
    },
    get volume() {
      return volume;
    },
    get current() {
      return current;
    },
    get track() {
      return current >= 0 ? tracks[current] : null;
    },
    get playing() {
      return playing;
    },
    onBeat(cb) {
      beatCbs.push(cb);
      return () => {
        const i = beatCbs.indexOf(cb);
        if (i >= 0) beatCbs.splice(i, 1);
      };
    },
    onBar(cb) {
      barCbs.push(cb);
      return () => {
        const i = barCbs.indexOf(cb);
        if (i >= 0) barCbs.splice(i, 1);
      };
    },
    get levels() {
      updateLevels();
      return levels;
    },
    get beatPhase() {
      if (!ctx || !playing || lastBeatTime < 0) return 0;
      const p = (audibleTime() - lastBeatTime) / voice.beatLen;
      return p < 0 ? 0 : p - Math.floor(p);
    },
    sfx,
    dispose() {
      halt();
      beatCbs.length = 0;
      barCbs.length = 0;
      if (loopOut) safely('music dispose', () => loopOut!.disconnect());
      loopOut = null;
    },
  };
  function state(): MusicDebugState {
    return {
      mode: mode ?? 'idle',
      track: current >= 0 ? tracks[current].name : null,
      style: current >= 0 ? (STYLES[tracks[current].style] ? tracks[current].style : 'house') : null,
      loop: mode === 'loop' && loop ? loop.file : null,
      bpm,
      rate: mode === 'loop' ? rate : 1,
      playing,
      beats: beatCount,
      bars: barCount,
      loopsStarted,
    };
  }
  return player;
}

// ---------------------------------------------------------------------------
// One-shot sound effects

function tone(
  c: BaseAudioContext, out: AudioNode, type: OscillatorType, from: number, to: number,
  t: number, dur: number, peak: number,
): void {
  const o = osc(c, type, from, t, dur);
  if (to !== from) o.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + dur);
  const g = c.createGain();
  perc(g, t, peak, dur, 0.004);
  o.connect(g).connect(out);
}

function burst(
  c: BaseAudioContext, out: AudioNode, t: number, dur: number, peak: number,
  type: BiquadFilterType, f0: number, f1: number, q = 1, attack = 0.003,
): GainNode {
  const n = noiseSource(c, t, dur);
  const f = c.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = c.createGain();
  perc(g, t, peak, dur, attack);
  n.connect(f).connect(g).connect(out);
  return g;
}

const SFX: Record<SfxName, (c: BaseAudioContext, out: AudioNode, t: number) => void> = {
  pop: (c, o, t) => {
    tone(c, o, 'sine', 420, 1300, t, 0.09, 0.5);
    burst(c, o, t, 0.02, 0.1, 'highpass', 3000, 3000);
  },
  coin: (c, o, t) => {
    tone(c, o, 'square', 988, 988, t, 0.08, 0.14);
    tone(c, o, 'square', 1319, 1319, t + 0.075, 0.35, 0.14);
  },
  whoosh: (c, o, t) => {
    burst(c, o, t, 0.45, 0.5, 'bandpass', 300, 2600, 1.2, 0.18);
  },
  splash: (c, o, t) => {
    burst(c, o, t, 0.7, 0.45, 'lowpass', 4000, 500, 0.8, 0.01);
    for (let i = 0; i < 5; i++) {
      const ti = t + 0.08 + Math.random() * 0.35;
      tone(c, o, 'sine', 400 + Math.random() * 400, 1200 + Math.random() * 600, ti, 0.06, 0.12);
    }
  },
  bubble: (c, o, t) => {
    tone(c, o, 'sine', 260, 900, t, 0.11, 0.35);
    tone(c, o, 'sine', 380, 1200, t + 0.09, 0.08, 0.2);
  },
  thud: (c, o, t) => {
    tone(c, o, 'sine', 130, 38, t, 0.3, 0.8);
    burst(c, o, t, 0.08, 0.3, 'lowpass', 900, 200, 0.7);
  },
  cheer: (c, o, t) => {
    // A crowd: band-passed noise layers with random swells, plus a couple of whistles.
    for (let k = 0; k < 3; k++) {
      const n = noiseSource(c, t, 1.8);
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 900 + k * 700;
      f.Q.value = 0.8;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.18, t + 0.25);
      for (let i = 1; i < 10; i++) g.gain.linearRampToValueAtTime(0.08 + Math.random() * 0.14, t + 0.25 + i * 0.12);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
      n.connect(f).connect(g).connect(o);
    }
    tone(c, o, 'sine', 1800, 2600, t + 0.2, 0.35, 0.06);
    tone(c, o, 'sine', 2200, 1700, t + 0.6, 0.3, 0.05);
  },
  buzz: (c, o, t) => {
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1800;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.14, t + 0.01);
    g.gain.setValueAtTime(0.14, t + 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    osc(c, 'sawtooth', 110, t, 0.45).connect(f);
    osc(c, 'square', 116, t, 0.45).connect(f);
    f.connect(g).connect(o);
  },
  click: (c, o, t) => {
    burst(c, o, t, 0.015, 0.25, 'highpass', 2500, 2500, 1, 0.0005);
    tone(c, o, 'square', 2200, 2200, t, 0.012, 0.05);
  },
  zap: (c, o, t) => {
    tone(c, o, 'sawtooth', 1800, 90, t, 0.25, 0.14);
    tone(c, o, 'square', 2400, 120, t, 0.2, 0.06);
  },
};

/** Every one-shot effect (names of the pre-rendered public/audio/motion/sfx-<name>.wav). */
export const SFX_NAMES = Object.keys(SFX) as SfxName[];
registerSamples(SFX_NAMES.map((n) => `motion/sfx-${n}.wav`));

/** Build one effect's graph on any context at time `t` (live playback and the kit build's WAV renderer). */
export function renderSfx(c: BaseAudioContext, out: AudioNode, name: SfxName, t: number): void {
  SFX[name](c, out, t);
}

/**
 * Play a one-shot effect. Fire-and-forget; safe to call often, and it never throws (native builds play the
 * pre-rendered copy). Unaffected by the music volume. Silent until the first user gesture in a browser.
 */
export function sfx(name: SfxName, volume = 1): void {
  if (isMuted()) return;
  const c = getAudioContext();
  const out = audioOut();
  if (!c || !out || c.state === 'closed') return;
  resumeContext();
  const fn = SFX[name];
  if (!fn) return;
  if (synthSupported(c)) {
    let g: GainNode | null = null;
    const ok = safely('sfx synthesis', () => {
      g = c.createGain();
      g.gain.value = Math.max(0, volume);
      g.connect(out);
      fn(c, g, c.currentTime + 0.005);
    });
    const node = g as GainNode | null;
    if (node) setTimeout(() => safely('sfx cleanup', () => node.disconnect()), 2500);
    if (ok) {
      audioStats.synth++;
      return;
    }
    synthFailed();
  }
  playSample(`motion/sfx-${name}.wav`, volume);
}
