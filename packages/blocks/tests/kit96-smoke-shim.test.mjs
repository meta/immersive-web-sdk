/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * v96: the runtime smoke's fake Web Audio (smoke/dom-shim.mjs) has the AnalyserNode and PannerNode methods apps call
 * every frame. Before, any unknown property came back as an AudioParam, so `analyser.getByteFrequencyData(...)`
 * threw a TypeError inside the 3 s smoke boot: `verify` failed for an app that reads createMusic's `levels` while the
 * music plays (found by the v96 native-music headset proof; the APK and real browsers were fine).
 * The shim rewrites globals, so it runs in a child process.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('smoke shim: analyser and panner methods are callable no-ops; analyser sizes are numbers', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'k96-shim-'));
  const script = `
    import { installDomShim } from ${JSON.stringify(pathToFileURL(path.join(ROOT, 'smoke/dom-shim.mjs')).href)};
    installDomShim({ rootDir: ${JSON.stringify(dir)}, onNetwork() {}, onWorkerError() {}, onFrameError() {} });
    const ctx = new AudioContext();
    const a = ctx.createAnalyser();
    const bytes = new Uint8Array(a.frequencyBinCount).fill(7);
    a.getByteFrequencyData(bytes);
    const floats = new Float32Array(a.fftSize).fill(1);
    a.getFloatTimeDomainData(floats);
    a.getByteTimeDomainData(new Uint8Array(8));
    a.getFloatFrequencyData(new Float32Array(8));
    const p = ctx.createPanner();
    p.setPosition(1, 2, 3);
    p.setOrientation(0, 0, -1);
    ctx.createOscillator().setPeriodicWave({});
    const g = ctx.createGain();
    console.log(JSON.stringify({
      bins: a.frequencyBinCount, fft: a.fftSize, smooth: a.smoothingTimeConstant, minDb: a.minDecibels,
      cleared: bytes.every((v) => v === 0) && floats.every((v) => v === 0),
      gainIsParam: typeof g.gain.setValueAtTime === 'function' && g.gain.value === 1,
      freqIsParam: typeof ctx.createBiquadFilter().frequency.setTargetAtTime === 'function',
    }));
  `;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' });
  const r = JSON.parse(out.trim().split('\n').pop());
  assert.equal(r.bins, 1024);
  assert.equal(r.fft, 2048);
  assert.equal(typeof r.smooth, 'number');
  assert.equal(typeof r.minDb, 'number');
  assert.ok(r.cleared, 'get*Data clears the array it is given');
  assert.ok(r.gainIsParam, 'gain is still an AudioParam starting at 1');
  assert.ok(r.freqIsParam, 'other params are still AudioParams');
});
