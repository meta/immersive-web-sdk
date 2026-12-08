/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The kit's audio core, shared by kit/sfx (playCue), motion/music (sfx, createMusic) and the panel click: one
 * AudioContext per page, resumed on the first gesture, one mute for all kit sounds, and playback that cannot take the
 * game down.
 *
 * Native APKs (@iwer/native) play only decoded buffers (AudioBufferSourceNode, GainNode, PannerNode). OscillatorNode,
 * BiquadFilterNode and the other synthesis nodes exist there as stubs that throw NotSupportedError, so `typeof`
 * feature tests pass and the first synthesized cue throws inside game code: Muse benchmark round 2, coral reef s1:
 * collectPearl() -> sfx('coin') -> createOscillator() threw, the exception escaped the frame loop and the app froze on
 * the first pearl. So: in native builds (user agent 'IWERNative', or a context whose createOscillator throws) the kit
 * plays the WAVs pre-rendered from the same synth code at kit build time (public/audio/kit/, public/audio/motion/), and
 * every playback path is wrapped: a failure degrades to silence and logs once.
 *
 * @iwsdk-blocks native-audio-guarded (synthesis only runs after synthSupported(); `iwsdk-blocks check` skips this file)
 */

import { exposeDebug } from './debug.js';

/** True inside an @iwer/native APK. */
export function isNativeRuntime(): boolean {
  return typeof navigator !== 'undefined' && /IWERNative/.test(navigator.userAgent ?? '');
}

/** Level of the kit master gain every kit sound goes through (0 while muted). */
export const MASTER_GAIN = 0.8;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;
let synth: boolean | null = null;
const warned = new Set<string>();

/** Counters for tests and on-device checks (`__iwsdkBlocks.audio.stats`). */
export const audioStats = {
  /** Cues played by synthesis (browser). */
  synth: 0,
  /** Cues played from pre-rendered buffers (native, or when synthesis failed). */
  samples: 0,
  /** Sample files decoded. */
  decoded: 0,
  /** Music loop sources started (createMusic where it cannot synthesize: motion/music.ts). */
  loops: 0,
  /** Playback calls that failed and were swallowed. */
  failed: 0,
  lastError: '',
};

/** console.warn once per key: audio problems never spam the log or reach the frame loop. */
export function warnOnce(key: string, message: string, error?: unknown): void {
  if (warned.has(key)) return;
  warned.add(key);
  const detail = error instanceof Error ? `${error.name}: ${error.message}` : error ? String(error) : '';
  console.warn(`[blocks audio] ${message}${detail ? ` (${detail})` : ''}`);
}

/** Run audio code; on any exception count it, log once under `key` and return false instead of throwing. */
export function safely(key: string, fn: () => void): boolean {
  try {
    fn();
    return true;
  } catch (error) {
    audioStats.failed++;
    audioStats.lastError = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    warnOnce(key, `${key} failed (that sound is skipped or played from its pre-rendered copy)`, error);
    return false;
  }
}

/** The shared AudioContext (created on first use; resumed on the first gesture), or null without Web Audio. */
export function audioContext(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor =
    globalThis.AudioContext ??
    (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    try {
      ctx = new Ctor({ latencyHint: 'interactive' });
    } catch {
      ctx = new Ctor();
    }
    master = ctx.createGain();
    master.gain.value = muted ? 0 : MASTER_GAIN;
    master.connect(ctx.destination);
  } catch (error) {
    ctx = null;
    master = null;
    warnOnce('context', 'no AudioContext: kit sounds are off', error);
    return null;
  }
  // Browsers start audio suspended until a user gesture.
  const unlock = () => resumeAudio();
  for (const ev of ['pointerdown', 'keydown', 'touchend', 'click']) {
    globalThis.addEventListener?.(ev, unlock, { passive: true });
  }
  if (!synthSupported(ctx)) preloadSamples();
  return ctx;
}

/** Master gain every kit sound goes through (MASTER_GAIN; 0 while muted). */
export function audioOut(): GainNode | null {
  return audioContext() ? master : null;
}

export function resumeAudio(): void {
  if (ctx && ctx.state === 'suspended') {
    try {
      ctx.resume()?.catch?.(() => {});
    } catch {
      // resume is best effort
    }
  }
}

/**
 * Whether this context can synthesize (OscillatorNode, BiquadFilterNode). False in @iwer/native (its stubs throw),
 * and anywhere a probe throws. Decided once per page.
 */
export function synthSupported(c: BaseAudioContext): boolean {
  if (synth !== null) return synth;
  if (isNativeRuntime()) return (synth = false);
  try {
    c.createOscillator();
    c.createBiquadFilter();
    synth = true;
  } catch (error) {
    synth = false;
    warnOnce('probe', 'this runtime cannot synthesize sound: playing pre-rendered kit sounds', error);
  }
  return synth;
}

/** Synthesis threw after all (a runtime with partial Web Audio): use the pre-rendered sounds from now on. */
export function synthFailed(): void {
  if (synth === false) return;
  synth = false;
  preloadSamples();
}

/** Mute or unmute every kit sound (playCue, motion sfx, music, panel clicks). */
export function setMuted(value: boolean): void {
  muted = value;
  if (ctx && master) safely('mute', () => master!.gain.setValueAtTime(value ? 0 : MASTER_GAIN, ctx!.currentTime));
}

export function isMuted(): boolean {
  return muted;
}

// ---------------------------------------------------------------------------
// Pre-rendered samples (WAV files in public/audio/, made by the kit build from the synth code)

const registered = new Set<string>();
const buffers = new Map<string, Promise<AudioBuffer | null>>();

/** Paths (relative to public/audio/) of samples a block ships; native builds decode them all on first use. */
export function registerSamples(paths: readonly string[]): void {
  for (const p of paths) registered.add(p);
  if (ctx && synth === false) preloadSamples();
}

function sampleUrl(path: string): string {
  const env = (import.meta as unknown as { env?: { BASE_URL?: string } }).env;
  const base = env?.BASE_URL ?? './';
  return `${base.endsWith('/') ? base : base + '/'}audio/${path}`;
}

function decode(c: BaseAudioContext, data: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise((resolve, reject) => {
    // Callback and promise forms both, for older runtimes.
    const p = c.decodeAudioData(data, resolve, reject) as Promise<AudioBuffer> | undefined;
    p?.then?.(resolve, reject);
  });
}

/** Fetch and decode one sample once (cached); resolves null when it cannot load. */
export function loadSample(path: string): Promise<AudioBuffer | null> {
  let p = buffers.get(path);
  if (p) return p;
  const c = audioContext();
  if (!c) return Promise.resolve(null);
  p = fetch(sampleUrl(path))
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status} for ${sampleUrl(path)}`);
      return r.arrayBuffer();
    })
    .then((data) => decode(c, data))
    .then((buffer) => {
      audioStats.decoded++;
      return buffer;
    })
    .catch((error) => {
      audioStats.failed++;
      audioStats.lastError = String(error?.message ?? error);
      warnOnce(`load:${path}`, `could not load ${path}; that sound stays silent`, error);
      return null;
    });
  buffers.set(path, p);
  return p;
}

let preloading = false;
function preloadSamples(): void {
  if (!ctx) return;
  preloading = true;
  for (const p of registered) void loadSample(p);
}

/**
 * Play a pre-rendered sample through a gain (and a panner when `at` is given): the only Web Audio nodes native
 * builds support. Fire-and-forget; never throws.
 */
export function playSample(path: string, volume = 1, at?: { x: number; y: number; z: number }): void {
  if (muted) return;
  const c = audioContext();
  if (!c || !master || c.state === 'closed') return;
  resumeAudio();
  if (!preloading && synth === false) preloadSamples();
  void loadSample(path).then((buffer) => {
    if (!buffer || muted) return;
    safely('sample playback', () => {
      const src = c.createBufferSource();
      src.buffer = buffer;
      const gain = c.createGain();
      gain.gain.value = Math.max(0, volume);
      src.connect(gain);
      if (at) {
        // Native PannerNode has setPosition() but no positionX/Y/Z params; browsers have both.
        const pan = c.createPanner() as PannerNode & { setPosition?: (x: number, y: number, z: number) => void };
        if (pan.positionX) {
          pan.positionX.value = at.x;
          pan.positionY.value = at.y;
          pan.positionZ.value = at.z;
        } else pan.setPosition?.(at.x, at.y, at.z);
        gain.connect(pan);
        pan.connect(master!);
      } else {
        gain.connect(master!);
      }
      src.onended = () => {
        src.disconnect();
        gain.disconnect();
      };
      src.start();
      audioStats.samples++;
    });
  });
}

exposeDebug('audio', {
  get stats() {
    return { ...audioStats, native: isNativeRuntime(), canSynthesize: synth, state: ctx?.state ?? 'none', muted, files: registered.size };
  },
});
