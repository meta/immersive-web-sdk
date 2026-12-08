/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Procedural sounds rendered to WAV blob URLs, so the starter needs no audio
 * downloads. An AudioSource accepts the URL like any file path. Each sound is
 * a couple of seconds long with a clear attack, so the playback modes are easy
 * to tell apart when a speaker is pressed again while it plays.
 *
 * To use a recorded file instead, put it in public/audio/ and set the speaker
 * node's AudioSource src in the scene (the system keeps a non-empty src).
 */

export type SoundId = 'drums' | 'pad' | 'bells' | 'jingle' | 'click';

const RATE = 22050;
const TAU = Math.PI * 2;

/** Deterministic noise so every load sounds the same. */
function noise(seed = 1): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 0xffffffff) * 2 - 1;
  };
}

const env = (t: number, attack: number, decay: number) =>
  t < 0 ? 0 : t < attack ? t / attack : Math.exp(-(t - attack) / decay);

/** Two bars of a simple beat: kick, snare and hats (120 bpm). */
function drums(t: number, rnd: () => number): number {
  const beat = 0.5;
  let v = 0;
  for (let k = 0; k < 4; k++) {
    const dt = t - k * beat;
    if (dt >= 0 && dt < 0.4) {
      // Kick: falling sine sweep.
      const f = 50 + 90 * Math.exp(-dt * 30);
      v += Math.sin(TAU * f * dt) * env(dt, 0.002, 0.12) * 0.9;
    }
    // Snare on beats 2 and 4: noise plus a body tone.
    const sn = t - k * beat;
    if (k % 2 === 1 && sn >= 0 && sn < 0.25) {
      v += (rnd() * 0.6 + Math.sin(TAU * 190 * sn) * 0.3) * env(sn, 0.001, 0.07);
    }
  }
  for (let h = 0; h < 8; h++) {
    const dh = t - h * (beat / 2) - beat / 4;
    if (dh >= 0 && dh < 0.06) v += rnd() * env(dh, 0.001, 0.015) * 0.25;
  }
  return v * 0.8;
}

/** A soft A minor chord that swells in and fades out. */
function pad(t: number, duration: number): number {
  const notes = [220, 261.63, 329.63, 440];
  let v = 0;
  for (const f of notes) {
    for (const detune of [-0.6, 0.6]) {
      const ff = f + detune;
      v += Math.sin(TAU * ff * t) * 0.6 + Math.sin(TAU * ff * 2 * t) * 0.2 + Math.sin(TAU * ff * 3 * t) * 0.08;
    }
  }
  const swell = Math.min(1, t / 0.5) * Math.min(1, (duration - t) / 0.8);
  return (v / (notes.length * 2)) * swell * 0.7;
}

/** One struck bell: inharmonic partials with long decays. */
function bells(t: number): number {
  const f = 660;
  const partials: Array<[number, number, number]> = [
    [1, 1, 1.2],
    [2.76, 0.5, 0.6],
    [5.4, 0.25, 0.3],
    [8.93, 0.12, 0.15],
  ];
  let v = 0;
  for (const [ratio, gain, decay] of partials) v += Math.sin(TAU * f * ratio * t) * gain * env(t, 0.002, decay);
  return v * 0.45;
}

/** A four-note station ident that ends on a held chord. */
function jingle(t: number): number {
  const notes = [523.25, 659.25, 783.99, 1046.5];
  const tri = (x: number) => (2 / Math.PI) * Math.asin(Math.sin(x));
  let v = 0;
  notes.forEach((f, i) => {
    const start = i * 0.22;
    const dt = t - start;
    if (dt < 0) return;
    const hold = i === notes.length - 1 ? 1.2 : 0.18;
    v += tri(TAU * f * dt) * env(dt, 0.01, hold) * 0.35;
  });
  // Held chord under the last note.
  const ct = t - 0.66;
  if (ct > 0) for (const f of [261.63, 392, 523.25]) v += Math.sin(TAU * f * ct) * env(ct, 0.05, 0.9) * 0.15;
  return v;
}

function click(t: number): number {
  return Math.sin(TAU * 1800 * t) * env(t, 0.001, 0.012) * 0.5 + Math.sin(TAU * 900 * t) * env(t, 0.001, 0.02) * 0.3;
}

/** Length of each sound in seconds (also used to show playback progress). */
export const SOUND_SECONDS: Record<SoundId, number> = {
  drums: 2.2,
  pad: 3.2,
  bells: 2.6,
  jingle: 2.4,
  click: 0.06,
};

function render(id: SoundId): Float32Array {
  const duration = SOUND_SECONDS[id];
  const out = new Float32Array(Math.ceil(duration * RATE));
  const rnd = noise(id.length * 7919);
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    let v = 0;
    if (id === 'drums') v = drums(t, rnd);
    else if (id === 'pad') v = pad(t, duration);
    else if (id === 'bells') v = bells(t);
    else if (id === 'jingle') v = jingle(t);
    else v = click(t);
    // Short fade at the end so nothing clicks when the buffer stops.
    const tail = Math.min(1, (duration - t) / 0.02);
    out[i] = Math.max(-1, Math.min(1, v * tail));
  }
  return out;
}

/** Encode mono samples as a 16-bit PCM WAV file. */
function wav(samples: Float32Array): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const text = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, samples[i] * 0x7fff, true);
  return new Blob([buffer], { type: 'audio/wav' });
}

const urls = new Map<SoundId, string>();

/** A blob URL for the sound, rendered once and reused. */
export function soundUrl(id: SoundId): string {
  let url = urls.get(id);
  if (!url) {
    url = URL.createObjectURL(wav(render(id)));
    urls.set(id, url);
  }
  return url;
}
