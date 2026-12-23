/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Agent time, end to end: Web Audio on the virtual clock (child/virtual-audio.ts). A
// decoded buffer plays for its duration in virtual time, `ended` fires at the matching frame, and nothing moves
// while the page is frozen, however long the agent waits between advances. Skipped when the Node runtime is
// unsupported here.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  advance,
  AppServer,
  evaluate,
  killAll,
  launch,
  PAGE,
  skip,
  skipTitle,
  sleep,
} from './agent-clock-harness.js';

const server = new AppServer();
beforeAll(() => server.start());
afterEach(() => killAll());
afterAll(() => server.stop());

/**
 * The page: an AudioContext and a generated 0.5 s WAV (48 kHz, 16-bit mono sine) decoded at load; `play()` starts it
 * and every animation frame records whether it is playing (as AudioUtils.isPlaying would, from `onended`).
 */
const AUDIO_PAGE = `
  function wav(seconds, rate) {
    const n = Math.round(seconds * rate);
    const buf = new ArrayBuffer(44 + n * 2);
    const v = new DataView(buf);
    const text = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    text(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); text(8, 'WAVE');
    text(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    text(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(Math.sin(i / 20) * 12000), true);
    return buf;
  }
  const ctx = new AudioContext();
  const log = (globalThis.log = []);
  ctx.onstatechange = () => log.push('state ' + ctx.state + ' @' + performance.now());
  globalThis.ctx = ctx;
  globalThis.buffer = null;
  globalThis.decoded = ctx.decodeAudioData(wav(0.5, 48000)).then((b) => {
    globalThis.buffer = b;
    log.push('decoded ' + b.duration + 's ' + b.sampleRate + 'Hz');
  });
  globalThis.frame = 0;
  globalThis.playing = false;
  globalThis.playingFrames = [];
  globalThis.play = (options = {}) => {
    const src = ctx.createBufferSource();
    src.buffer = globalThis.buffer;
    if (options.loop) src.loop = true;
    if (options.rate) src.playbackRate.value = options.rate;
    src.connect(ctx.destination);
    src.onended = () => {
      globalThis.playing = false;
      log.push('ended frame ' + globalThis.frame + ' @' + performance.now() + ' ctx ' + ctx.currentTime);
    };
    src.start();
    globalThis.playing = true;
    globalThis.source = src;
    log.push('play frame ' + globalThis.frame + ' @' + performance.now() + ' ctx ' + ctx.currentTime);
  };
  function tick() {
    globalThis.frame++;
    if (globalThis.playing) globalThis.playingFrames.push(globalThis.frame);
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
`;

interface AudioRun {
  log: string[];
  playingFrames: number[];
  frozen: [number, number];
  times: number[];
}

describe.skipIf(skip)(
  `agent time: audio on the virtual clock${skipTitle}`,
  () => {
    it('ends a decoded buffer at the virtual frame matching its duration, whatever the wall pause between advances', async () => {
      const url = server.app('audio-ended', {
        '': PAGE,
        'main.js': AUDIO_PAGE,
      });
      const runOnce = async (pauseMs: number): Promise<AudioRun> => {
        const { proc, dir } = await launch(url);
        await advance(proc, dir, '2f');
        expect(await evaluate<boolean>(proc, '() => buffer !== null')).toBe(
          true,
        );
        const times: number[] = [];
        times.push(await evaluate<number>(proc, '() => ctx.currentTime'));
        await evaluate(proc, '() => play()');
        await advance(proc, dir, '10f');
        // Frozen: the context clock and the source stay where they are, however long the agent waits.
        const before = await evaluate<number>(proc, '() => ctx.currentTime');
        await sleep(pauseMs);
        const after = await evaluate<number>(proc, '() => ctx.currentTime');
        await advance(proc, dir, '1s');
        times.push(await evaluate<number>(proc, '() => ctx.currentTime'));
        const result = {
          log: await evaluate<string[]>(proc, '() => log'),
          playingFrames: await evaluate<number[]>(proc, '() => playingFrames'),
          frozen: [before, after] as [number, number],
          times,
        };
        await proc.close();
        return result;
      };
      const quick = await runOnce(0);
      const paused = await runOnce(5000);
      const again = await runOnce(0);

      expect(quick.frozen[1]).toBe(quick.frozen[0]);
      expect(paused.frozen[1]).toBe(paused.frozen[0]);
      expect(paused).toEqual(quick);
      expect(again).toEqual(quick);

      const log = quick.log;
      expect(log[0]).toMatch(/^state running @0$/);
      expect(log).toContain('decoded 0.5s 48000Hz');
      const play = log.find((l) => l.startsWith('play'))!;
      const ended = log.find((l) => l.startsWith('ended'))!;
      expect(play).toBeDefined();
      expect(ended).toBeDefined();
      const playFrame = Number(/frame (\d+)/.exec(play)![1]);
      const playMs = Number(/@([\d.]+)/.exec(play)![1]);
      const endFrame = Number(/frame (\d+)/.exec(ended)![1]);
      const endMs = Number(/@([\d.]+)/.exec(ended)![1]);
      // Started at a frozen boundary (frame 2, 33.3 ms); 0.5 s later on the virtual clock, to within a render
      // quantum (the start is the context's currentTime, rounded down to 128 frames at 48 kHz).
      expect(playFrame).toBe(2);
      expect(endMs - playMs).toBeGreaterThan(500 - 2.7);
      expect(endMs - playMs).toBeLessThanOrEqual(500);
      // The start is at context time 0.032 s (1536 frames), so the end is at 0.532 s = page time 532 ms: `ended` runs in
      // the timer slice before frame 32 (533.3 ms). Frames 3..31 saw it playing.
      expect(endFrame).toBe(31);
      expect(quick.playingFrames).toEqual(
        Array.from({ length: 29 }, (_, i) => 3 + i),
      );
      // currentTime follows app time in render quanta: 2 frames, then 2 + 10 + 60 frames.
      expect(quick.times[0]).toBeCloseTo(2 / 60, 2);
      expect(quick.times[1]).toBeCloseTo(72 / 60, 2);
    }, 120_000);

    it('records a source started in a frame (data.audio) and stops at it with --until "audio started"', async () => {
      const url = server.app('audio-started', {
        '': PAGE,
        'main.js': AUDIO_PAGE,
      });
      const { proc, dir } = await launch(url);
      await advance(proc, dir, '2f');
      await evaluate(
        proc,
        '() => { const at = frame + 5; const wait = () => frame >= at ? play() : requestAnimationFrame(wait); requestAnimationFrame(wait); }',
      );
      const seg = await advance(proc, dir, '1s', { until: ['audio started'] });
      expect(seg.stop).toMatchObject({
        reason: 'condition',
        fired: [{ until: 0, condition: 'audio started' }],
      });
      expect(seg.audio).toEqual([
        {
          frame: seg.stop.frame,
          timeMs: expect.any(Number),
          node: 'AudioBufferSourceNode',
          contextTime: expect.any(Number),
        },
      ]);
      expect(seg.stop.frame).toBeGreaterThan(seg.from.frame);
      await proc.close();
    }, 120_000);

    it('a looping source plays until stop(); suspend() stops the clock; playbackRate scales the duration', async () => {
      const url = server.app('audio-loop', {
        '': PAGE,
        'main.js': AUDIO_PAGE,
      });
      const { proc, dir } = await launch(url);
      await advance(proc, dir, '2f');
      await evaluate(proc, '() => play({ loop: true })');
      await advance(proc, dir, '3s');
      expect(await evaluate<boolean>(proc, '() => playing')).toBe(true);
      await evaluate(proc, '() => source.stop(ctx.currentTime + 0.25)');
      await advance(proc, dir, '0.5s');
      expect(await evaluate<boolean>(proc, '() => playing')).toBe(false);

      // Twice the rate: half the duration (0.25 s), measured across a suspend that freezes the context clock.
      await evaluate(proc, '() => play({ rate: 2 })');
      await advance(proc, dir, '6f');
      await evaluate(proc, '() => ctx.suspend()');
      const atSuspend = await evaluate<number>(proc, '() => ctx.currentTime');
      await advance(proc, dir, '2s');
      expect(await evaluate<number>(proc, '() => ctx.currentTime')).toBe(
        atSuspend,
      );
      expect(await evaluate<boolean>(proc, '() => playing')).toBe(true);
      await evaluate(proc, '() => ctx.resume()');
      await advance(proc, dir, '1s');
      const log = await evaluate<string[]>(proc, '() => log');
      expect(log.filter((l) => l.startsWith('state'))).toEqual([
        'state running @0',
        expect.stringMatching(/^state suspended @/),
        expect.stringMatching(/^state running @/),
      ]);
      const plays = log.filter((l) => l.startsWith('play'));
      const ends = log.filter((l) => l.startsWith('ended'));
      expect(plays).toHaveLength(2);
      expect(ends).toHaveLength(2);
      const ctxOf = (l: string) => Number(/ctx ([\d.]+)/.exec(l)![1]);
      // The looping source ended at its stop time (0.25 s after the stop call, to within a frame).
      // The rate-2 source played 0.25 s of context time: suspended time does not count.
      expect(ctxOf(ends[1]!) - ctxOf(plays[1]!)).toBeGreaterThanOrEqual(
        0.25 - 0.003,
      );
      expect(ctxOf(ends[1]!) - ctxOf(plays[1]!)).toBeLessThan(
        0.25 + 1 / 60 + 0.003,
      );
      await proc.close();
    }, 120_000);
  },
);
