#!/usr/bin/env node
/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Kit build step (v95, music v96): pre-render the kit's synthesized sounds for native APKs.
 *
 * @iwer/native plays decoded buffers only (AudioBufferSourceNode, GainNode, PannerNode); its OscillatorNode and
 * BiquadFilterNode are stubs that throw NotSupportedError (Muse benchmark round 2, coral reef s1: the first pearl's
 * sfx('coin') threw and the frame loop died). The kit therefore ships every cue as a WAV and plays it in native
 * builds. This script renders them from the kit's own synth code (kit/sfx.ts `renderCue`, motion/music.ts
 * `renderSfx`) in headless Chromium's OfflineAudioContext, so a WAV is exactly what the browser plays.
 *
 * v96: createMusic's styles too (motion/music.ts `renderMusic`): one seamless 4-bar loop per style at its default
 * tempo and key. Three cycles are rendered with Math.random re-seeded per cycle; the middle one (steady state: its
 * start carries the previous cycle's reverb and delay tails) is the loop, and the third must repeat it sample for
 * sample. The lossless loop is kept as a master in tools/music-masters/ (not in the npm package), and the shipped file
 * is Ogg Vorbis (decoded natively by @iwer/native's libvorbis and by every browser): the master with 6144 frames of its
 * own end before it and of its start after it, so the codec codes both loop points alike, encoded by ffmpeg with
 * libvorbis (bitexact). ffmpeg is needed only when a master changes; tools/music-masters/music.json records the
 * master and Ogg hashes, so --check needs no encoder.
 *
 *   node tools/render-audio.mjs           write registry/blocks/kit/files/public/audio/kit/cue-*.wav,
 *                                         registry/blocks/motion/files/public/audio/motion/sfx-*.wav and music-*.ogg
 *   node tools/render-audio.mjs --check   render to memory and exit 1 when a committed file differs or is missing
 *
 * Deterministic: Math.random is seeded per sound (noise bursts, the splash's droplets), so re-rendering the same
 * sources gives the same files (within 1-2 LSB of float rounding, which the script treats as unchanged), and an
 * unchanged master is never re-encoded. Needs the package's devDependencies (esbuild, playwright-core), a Playwright
 * Chromium in ~/.cache/ms-playwright (or PLAYWRIGHT_CHROMIUM=<chrome binary>) and, to encode, ffmpeg with libvorbis
 * on PATH (or FFMPEG=<ffmpeg binary>).
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(ROOT, 'package.json'));
const SAMPLE_RATE = 22050;
const OUT = {
  kit: path.join(ROOT, 'registry/blocks/kit/files/public/audio/kit'),
  motion: path.join(ROOT, 'registry/blocks/motion/files/public/audio/motion'),
};
/** Lossless music masters and their manifest (tools/ is not in the npm package). */
const MASTERS = path.join(ROOT, 'tools/music-masters');
const MANIFEST = path.join(MASTERS, 'music.json');
/** libvorbis quality of the shipped loops (about 57 kbit/s at 24 kHz mono). */
const VORBIS_QUALITY = 4;
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const check = process.argv.includes('--check');

function load(name) {
  try {
    return require(name);
  } catch {
    console.error(`render-audio: ${name} is missing: run \`npm install\` in the blocks package (devDependencies).`);
    process.exit(2);
  }
}
const esbuild = load('esbuild');
const { chromium } = load('playwright-core');

// The synth code, assembled the way an app installs it (src/blocks/<id>/...), bundled for the page.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'render-audio-'));
for (const id of ['kit', 'motion']) {
  fs.cpSync(path.join(ROOT, 'registry/blocks', id, 'files/src'), path.join(tmp, 'src'), { recursive: true });
}
fs.writeFileSync(
  path.join(tmp, 'src/render-entry.ts'),
  `import { CUE_NAMES, cueLength, renderCue } from './blocks/kit/sfx.js';
import { MUSIC_LOOP_GAIN, MUSIC_STYLES, SFX_NAMES, musicLoop, renderMusic, renderSfx } from './blocks/motion/music.js';
(globalThis as Record<string, unknown>).__render = {
  CUE_NAMES, SFX_NAMES, cueLength, renderCue, renderSfx, MUSIC_LOOP_GAIN, MUSIC_STYLES, musicLoop, renderMusic,
};
`,
);
const bundle = await esbuild.build({
  entryPoints: [path.join(tmp, 'src/render-entry.ts')],
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  logLevel: 'error',
});
fs.rmSync(tmp, { recursive: true, force: true });

const executablePath = process.env.PLAYWRIGHT_CHROMIUM || undefined;
const browser = await chromium.launch({ headless: true, executablePath });
const page = await browser.newPage();
await page.setContent('<!doctype html><title>render-audio</title>');
await page.addScriptTag({ content: bundle.outputFiles[0].text });

/** Render one sound in an OfflineAudioContext; returns 16-bit PCM samples (trailing silence trimmed). */
async function render(kind, name) {
  return page.evaluate(
    async ({ kind, name, sampleRate }) => {
      const r = globalThis.__render;
      // Seeded PRNG (mulberry32) per sound: deterministic noise, so builds are byte-identical.
      let seed = [...`${kind}:${name}`].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);
      const random = Math.random;
      Math.random = () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      try {
        const seconds = kind === 'kit' ? r.cueLength(name) + 0.1 : 2.6;
        const ctx = new OfflineAudioContext(1, Math.ceil(seconds * sampleRate), sampleRate);
        if (kind === 'kit') r.renderCue(ctx, ctx.destination, name, 0.005);
        else r.renderSfx(ctx, ctx.destination, name, 0.005);
        const buf = await ctx.startRendering();
        const data = buf.getChannelData(0);
        // Trim the silent tail (below -66 dBFS), keep 15 ms after the last audible sample, fade the last 5 ms.
        let end = data.length;
        while (end > 0 && Math.abs(data[end - 1]) < 0.0005) end--;
        end = Math.min(data.length, end + Math.round(0.015 * sampleRate));
        const fade = Math.round(0.005 * sampleRate);
        const out = new Int16Array(Math.max(1, end));
        let peak = 0;
        for (let i = 0; i < end; i++) {
          const g = i > end - fade ? (end - i) / fade : 1;
          const v = Math.max(-1, Math.min(1, data[i] * g));
          peak = Math.max(peak, Math.abs(v));
          out[i] = Math.round(v * 32767);
        }
        return { pcm: Array.from(out), peak };
      } finally {
        Math.random = random;
      }
    },
    { kind, name, sampleRate: SAMPLE_RATE },
  );
}

/**
 * Render one style's loop: three cycles, Math.random re-seeded per cycle; returns the middle cycle as 16-bit PCM at
 * MUSIC_LOOP_GAIN, its peak and RMS, and how far the third cycle strays from it (the seam; float, full scale = 1).
 */
async function renderLoop(style) {
  return page.evaluate(
    async ({ style }) => {
      const r = globalThis.__render;
      const seed0 = [...`music:${style}`].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);
      let seed = seed0;
      const random = Math.random;
      Math.random = () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      try {
        const loop = r.musicLoop(style);
        const n = loop.frames;
        const ctx = new OfflineAudioContext(1, 3 * n, loop.rate);
        r.renderMusic(ctx, ctx.destination, style, 3, () => {
          seed = seed0;
        });
        const data = (await ctx.startRendering()).getChannelData(0);
        const gain = r.MUSIC_LOOP_GAIN;
        const pcm = new Int16Array(n);
        let peak = 0;
        let sum = 0;
        let seam = 0;
        for (let i = 0; i < n; i++) {
          const v = data[n + i] * gain;
          peak = Math.max(peak, Math.abs(v));
          sum += v * v;
          seam = Math.max(seam, Math.abs(data[2 * n + i] - data[n + i]) * gain);
          pcm[i] = Math.round(Math.max(-1, Math.min(1, v)) * 32767);
        }
        return { pcm: Array.from(pcm), peak, rms: Math.sqrt(sum / n), seam, loop };
      } finally {
        Math.random = random;
      }
    },
    { style },
  );
}

/** A canonical 44-byte-header PCM WAV (mono, 16-bit). */
function wav(samples, rate = SAMPLE_RATE) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((v, i) => data.writeInt16LE(v, i * 2));
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVE', 8);
  h.write('fmt ', 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); // PCM
  h.writeUInt16LE(1, 22); // mono
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

/** Version line of the encoder, for the manifest (null without ffmpeg). */
function encoderVersion() {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-version'], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.split('\n')[0].trim() : null;
}

/**
 * The shipped loop: the master with `pad` frames of its own end before it and of its start after it (so the codec
 * sees the same audio around both loop points), Ogg Vorbis from ffmpeg + libvorbis, bit-exact (no random stream
 * serial, no encoder tags): the same master always gives the same bytes.
 */
function encodeLoop(master, loop) {
  const pcm = master.subarray(44);
  const pad = loop.pad * 2;
  const input = Buffer.concat([pcm.subarray(pcm.length - pad), pcm, pcm.subarray(0, pad)]);
  const args = ['-hide_banner', '-loglevel', 'error', '-f', 's16le', '-ar', String(loop.rate), '-ac', '1', '-i', 'pipe:0',
    '-c:a', 'libvorbis', '-q:a', String(VORBIS_QUALITY), '-fflags', '+bitexact', '-flags:a', '+bitexact',
    '-map_metadata', '-1', '-f', 'ogg', 'pipe:1'];
  const r = spawnSync(FFMPEG, args, { input, maxBuffer: 256 << 20 });
  if (r.error || r.status !== 0 || !r.stdout?.length) {
    const why = r.error ? r.error.message : r.stderr?.toString().trim();
    throw new Error(`render-audio: encoding music-${loop.style}.ogg needs ffmpeg with libvorbis (${FFMPEG}: ${why}). ` +
      'Install ffmpeg or set FFMPEG=<ffmpeg binary>; --check needs no encoder.');
  }
  return r.stdout;
}

const names = await page.evaluate(() => ({ kit: globalThis.__render.CUE_NAMES, motion: globalThis.__render.SFX_NAMES }));
const jobs = [
  ...names.kit.map((n) => ['kit', n, path.join(OUT.kit, `cue-${n}.wav`)]),
  ...names.motion.map((n) => ['motion', n, path.join(OUT.motion, `sfx-${n}.wav`)]),
];
/**
 * Same sound: same header and length, samples within 2 LSB. Chromium's parallel filter sums can differ by 1 LSB
 * between runs (seen on the cheer's three band-passed noise layers), which must not churn the committed files.
 */
function sameAudio(a, b) {
  if (a.length !== b.length || !a.subarray(0, 44).equals(b.subarray(0, 44))) return false;
  for (let i = 44; i < a.length; i += 2) if (Math.abs(a.readInt16LE(i) - b.readInt16LE(i)) > 2) return false;
  return true;
}
/**
 * Same music master: same header and length, every sample within 16 LSB and the difference under 0.5 LSB RMS. The
 * music graph (reverb, compressor, waveshaper) varies a little more between Chromium runs than a cue does: up to
 * 4 LSB in a handful of samples of the rock loop. Any real change to a track moves thousands of samples by far more.
 */
function sameMusic(a, b) {
  if (a.length !== b.length || !a.subarray(0, 44).equals(b.subarray(0, 44))) return false;
  let sum = 0;
  for (let i = 44; i < a.length; i += 2) {
    const d = a.readInt16LE(i) - b.readInt16LE(i);
    if (Math.abs(d) > 16) return false;
    sum += d * d;
  }
  return Math.sqrt(sum / ((a.length - 44) / 2)) < 0.5;
}
let stale = 0;
let bytes = 0;
const lines = [];
for (const [kind, name, file] of jobs) {
  const { pcm, peak } = await render(kind, name);
  const out = wav(pcm);
  bytes += out.length;
  if (peak < 0.01) throw new Error(`${kind}/${name} rendered silent (peak ${peak})`);
  lines.push(`${path.relative(ROOT, file)}  ${(pcm.length / SAMPLE_RATE).toFixed(3)} s  peak ${peak.toFixed(2)}  ${out.length} B`);
  const same = fs.existsSync(file) && sameAudio(fs.readFileSync(file), out);
  if (check) {
    if (!same) {
      stale++;
      console.error(`stale: ${path.relative(ROOT, file)}`);
    }
    continue;
  }
  if (same) continue;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, out);
}
// ---------------------------------------------------------------- music loops (v96)
const styles = await page.evaluate(() => globalThis.__render.MUSIC_STYLES);
const manifest = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) : { loops: {} };
const loops = {};
let encoder = manifest.encoder ?? null;
let musicBytes = 0;
const musicFiles = { [OUT.motion]: new Set(), [MASTERS]: new Set(['music.json']) };
for (const style of styles) {
  const { pcm, peak, rms, seam, loop } = await renderLoop(style);
  const rel = (f) => path.relative(ROOT, f);
  const masterFile = path.join(MASTERS, `music-${style}.wav`);
  const oggFile = path.join(OUT.motion, `music-${style}.ogg`);
  musicFiles[MASTERS].add(path.basename(masterFile));
  musicFiles[OUT.motion].add(path.basename(oggFile));
  if (peak < 0.05) throw new Error(`music ${style} rendered silent (peak ${peak})`);
  if (peak > 0.99) throw new Error(`music ${style} clips in the file (peak ${peak.toFixed(2)}): lower MUSIC_LOOP_GAIN`);
  // A seamless loop: the cycle after it repeats it (only float noise allowed, about 30 LSB at most).
  if (seam > 1e-3) throw new Error(`music ${style} is not a loop: the next cycle differs by ${seam.toFixed(4)}`);
  const fresh = wav(pcm, loop.rate);
  let master = fresh;
  const masterKept = fs.existsSync(masterFile) && sameMusic(fs.readFileSync(masterFile), fresh);
  if (masterKept) master = fs.readFileSync(masterFile);
  else if (check) {
    stale++;
    console.error(`stale: ${rel(masterFile)}`);
  }
  const prev = manifest.loops?.[style];
  const masterSha = sha256(master);
  let ogg = fs.existsSync(oggFile) ? fs.readFileSync(oggFile) : null;
  const current = !!(masterKept && prev && ogg && prev.masterSha256 === masterSha && prev.oggSha256 === sha256(ogg) &&
    prev.pad === loop.pad && prev.frames === loop.frames && prev.quality === VORBIS_QUALITY);
  if (!current) {
    if (check) {
      stale++;
      console.error(`stale: ${rel(oggFile)} (not encoded from the current master)`);
    } else {
      // Encode first: without an encoder nothing is written and the committed master and loop stay a matching pair.
      ogg = encodeLoop(master, loop);
      encoder = encoderVersion();
      fs.mkdirSync(MASTERS, { recursive: true });
      fs.mkdirSync(OUT.motion, { recursive: true });
      if (!masterKept) fs.writeFileSync(masterFile, master);
      fs.writeFileSync(oggFile, ogg);
    }
  }
  const seconds = loop.frames / loop.rate;
  musicBytes += ogg?.length ?? 0;
  // The manifest describes the committed master (fresh renders differ by float noise).
  let mPeak = 0;
  let mSum = 0;
  for (let i = 44; i < master.length; i += 2) {
    const v = master.readInt16LE(i) / 32767;
    mPeak = Math.max(mPeak, Math.abs(v));
    mSum += v * v;
  }
  loops[style] = {
    file: rel(oggFile),
    master: rel(masterFile),
    bpm: +loop.bpm.toFixed(4),
    bars: 4,
    rate: loop.rate,
    frames: loop.frames,
    pad: loop.pad,
    seconds: +seconds.toFixed(4),
    quality: VORBIS_QUALITY,
    peak: +mPeak.toFixed(3),
    rms: +Math.sqrt(mSum / ((master.length - 44) / 2)).toFixed(4),
    masterSha256: masterSha,
    oggSha256: ogg ? sha256(ogg) : null,
    oggBytes: ogg?.length ?? 0,
  };
  lines.push(`${rel(oggFile)}  ${seconds.toFixed(3)} s loop at ${loop.bpm.toFixed(2)} bpm  peak ${peak.toFixed(2)}  rms ${rms.toFixed(3)}  next cycle within ${Math.round(seam * 32767)} LSB  ${ogg?.length ?? 0} B`);
}
const nextManifest = {
  note: 'Written by tools/render-audio.mjs: the music loops createMusic plays where it cannot synthesize (native APKs). ' +
    'music-<style>.wav here is the lossless master (MUSIC_LOOP_GAIN, mono 16-bit); the shipped .ogg is it with `pad` ' +
    'frames of its end before and of its start after it (loopStart = pad / rate, loopEnd = (pad + frames) / rate).',
  encoder,
  loops,
};
const manifestText = JSON.stringify(nextManifest, null, 2) + '\n';
if (!fs.existsSync(MANIFEST) || fs.readFileSync(MANIFEST, 'utf8') !== manifestText) {
  if (check) {
    stale++;
    console.error(`stale: ${path.relative(ROOT, MANIFEST)}`);
  } else {
    fs.mkdirSync(MASTERS, { recursive: true });
    fs.writeFileSync(MANIFEST, manifestText);
  }
}

await browser.close();
// Leftover WAVs of removed cues would ship forever: drop them (and Ogg loops or masters of removed styles).
for (const [kind, dir] of Object.entries(OUT)) {
  if (!fs.existsSync(dir)) continue;
  const want = new Set(jobs.filter((j) => j[0] === kind).map((j) => path.basename(j[2])));
  for (const f of fs.readdirSync(dir)) {
    if (!/\.(wav|ogg)$/.test(f) || want.has(f) || musicFiles[dir]?.has(f)) continue;
    if (check) {
      stale++;
      console.error(`orphan: ${path.join(path.relative(ROOT, dir), f)}`);
    } else fs.rmSync(path.join(dir, f));
  }
}
for (const f of fs.existsSync(MASTERS) ? fs.readdirSync(MASTERS) : []) {
  if (musicFiles[MASTERS].has(f)) continue;
  if (check) {
    stale++;
    console.error(`orphan: ${path.join(path.relative(ROOT, MASTERS), f)}`);
  } else fs.rmSync(path.join(MASTERS, f));
}
console.log(lines.join('\n'));
console.log(
  `${jobs.length} sounds, ${(bytes / 1024).toFixed(0)} KiB at ${SAMPLE_RATE} Hz mono 16-bit; ${styles.length} music loops, ` +
    `${(musicBytes / 1024).toFixed(0)} KiB Ogg Vorbis (${(loops[styles[0]]?.rate ?? 0) / 1000} kHz mono, q${VORBIS_QUALITY})` +
    `${check ? (stale ? `; ${stale} stale` : '; all up to date') : ''}`,
);
process.exit(check && stale ? 1 : 0);
