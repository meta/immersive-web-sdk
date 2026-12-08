/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Synthesized sound effects, so a first version has feedback without audio
 * files. Replace a cue with a recorded sound through an AudioSource entity once
 * the game has real assets.
 *
 * Native-safe (v95): the browser synthesizes each cue; native APKs (@iwer/native, no OscillatorNode) play the same cue
 * pre-rendered to public/audio/kit/cue-<name>.wav by the kit build (tools/render-audio.mjs runs renderCue() below in
 * an OfflineAudioContext). Playback never throws (see ./audio.ts).
 *
 * @iwsdk-blocks native-audio-guarded (renderCue only runs on a context that passed synthSupported())
 */

import {
  audioContext,
  audioOut,
  audioStats,
  isMuted,
  playSample,
  registerSamples,
  resumeAudio,
  safely,
  setMuted as setAudioMuted,
  synthFailed,
  synthSupported,
} from './audio.js';

export type Cue =
  | 'hit'
  | 'pop'
  | 'miss'
  | 'shoot'
  | 'start'
  | 'end'
  | 'tick'
  | 'spawn'
  | 'score'
  | 'hurt'
  | 'click';

interface Tone {
  type: OscillatorType;
  from: number;
  to: number;
  duration: number;
  gain: number;
  delay?: number;
}

/** The cues plus the panel block's button click (`panelClick`, played by playUiClick). */
const CUES: Record<Cue | 'panelClick', Tone[]> = {
  hit: [
    { type: 'triangle', from: 660, to: 990, duration: 0.09, gain: 0.35 },
    { type: 'sine', from: 1320, to: 1760, duration: 0.12, gain: 0.2, delay: 0.05 },
  ],
  pop: [{ type: 'sine', from: 520, to: 1200, duration: 0.08, gain: 0.3 }],
  miss: [{ type: 'sawtooth', from: 220, to: 110, duration: 0.18, gain: 0.12 }],
  shoot: [{ type: 'square', from: 1400, to: 300, duration: 0.07, gain: 0.08 }],
  start: [
    { type: 'triangle', from: 440, to: 440, duration: 0.1, gain: 0.25 },
    { type: 'triangle', from: 660, to: 660, duration: 0.1, gain: 0.25, delay: 0.12 },
    { type: 'triangle', from: 880, to: 880, duration: 0.18, gain: 0.25, delay: 0.24 },
  ],
  end: [
    { type: 'triangle', from: 880, to: 880, duration: 0.15, gain: 0.25 },
    { type: 'triangle', from: 660, to: 660, duration: 0.15, gain: 0.25, delay: 0.16 },
    { type: 'triangle', from: 440, to: 330, duration: 0.35, gain: 0.25, delay: 0.32 },
  ],
  tick: [{ type: 'sine', from: 1000, to: 1000, duration: 0.04, gain: 0.15 }],
  spawn: [{ type: 'sine', from: 300, to: 600, duration: 0.1, gain: 0.08 }],
  score: [{ type: 'triangle', from: 880, to: 1320, duration: 0.12, gain: 0.25 }],
  hurt: [{ type: 'sawtooth', from: 160, to: 60, duration: 0.3, gain: 0.25 }],
  click: [{ type: 'square', from: 1800, to: 1800, duration: 0.02, gain: 0.06 }],
  // The panel block's button click (880 -> 440 Hz sine blip); before v95 panel.ts synthesized it itself.
  panelClick: [{ type: 'sine', from: 880, to: 440, duration: 0.08, gain: 0.12 }],
};

/** Every cue the kit pre-renders (names of public/audio/kit/cue-<name>.wav). */
export const CUE_NAMES = Object.keys(CUES) as (Cue | 'panelClick')[];

/** Seconds a cue lasts (the renderer's buffer length, minus its tail). */
export function cueLength(cue: Cue | 'panelClick'): number {
  return Math.max(...CUES[cue].map((t) => (t.delay ?? 0) + t.duration + 0.02));
}

registerSamples(CUE_NAMES.map((c) => `kit/cue-${c}.wav`));

/**
 * Build one cue's oscillator graph on any context, starting at `at`: live playback (browser) and the kit build's
 * offline renderer (tools/render-audio.mjs) both use it, so the WAVs sound exactly like the browser.
 */
export function renderCue(c: BaseAudioContext, out: AudioNode, cue: Cue | 'panelClick', at: number, volume = 1): void {
  for (const tone of CUES[cue]) {
    const start = at + (tone.delay ?? 0);
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = tone.type;
    osc.frequency.setValueAtTime(tone.from, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, tone.to), start + tone.duration);
    gain.gain.setValueAtTime(tone.gain * volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + tone.duration);
    osc.connect(gain);
    gain.connect(out);
    osc.start(start);
    osc.stop(start + tone.duration + 0.02);
  }
}

function play(cue: Cue | 'panelClick', volume: number): void {
  if (isMuted()) return;
  const ctx = audioContext();
  const out = audioOut();
  if (!ctx || !out || ctx.state === 'closed') return;
  resumeAudio();
  if (synthSupported(ctx)) {
    if (safely('playCue synthesis', () => renderCue(ctx, out, cue, ctx.currentTime, volume))) {
      audioStats.synth++;
      return;
    }
    synthFailed();
  }
  playSample(`kit/cue-${cue}.wav`, volume);
}

/** Play a cue. Safe to call every frame; cheap, fire-and-forget, and it never throws (native builds included). */
export function playCue(cue: Cue, volume = 1): void {
  play(cue, volume);
}

/** The panel block's button click. */
export function playUiClick(volume = 1): void {
  play('panelClick', volume);
}

/** Mute every kit sound (cues, motion sfx and music, panel clicks). Native builds no longer need it (v95). */
export function setMuted(value: boolean): void {
  setAudioMuted(value);
}
