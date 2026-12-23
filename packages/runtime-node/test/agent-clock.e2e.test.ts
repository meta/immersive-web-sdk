/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Agent-controlled time, end to end: the child against a local HTTP app on
// a virtual clock. This file: frozen time and the virtual clocks, frames and lengths, timers and budgets, the
// determinism prelude, host-path conditions, `--boot none`, capture. Ops/workers and cancel/stall/navigation are
// in the sibling agent-clock-*.e2e.test.ts files. Needs a built @iwer/native-node (IWSDK_NATIVE_NODE_PATH or
// installed); skipped with the reason otherwise.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { RUN_EPOCH_MS } from '../dist/index.js';
import type { CaptureMode } from '../dist/index.js';
import {
  advance,
  AppServer,
  DRAW_LOOP,
  errorCode,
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

const FRAME_MS = 1000 / 60;

describe.skipIf(skip)(`agent time: clock, frames, timers${skipTitle}`, () => {
  it('is frozen between requests, and the virtual clocks follow app time', async () => {
    const url = server.app('frozen', {
      '': PAGE,
      'main.js': `${DRAW_LOOP}
        globalThis.ticks = 0;
        setInterval(() => globalThis.ticks++, 1);
        globalThis.read = () => ({
          frames, ticks, lastRaf,
          now: performance.now(),
          origin: performance.timeOrigin,
          date: Date.now(),
          newDate: new Date().getTime(),
          dateString: Date(),
          intl: new Intl.DateTimeFormat('en-US', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'UTC' }).format(),
          intlParts: new Intl.DateTimeFormat('en-US', { year: 'numeric' }).formatToParts().map((p) => p.value).join(''),
          locale: new Date().toLocaleString(),
          tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
          offset: new Date().getTimezoneOffset(),
        });
        globalThis.httpDate = () => fetch('./data').then((r) => r.headers.get('date'));`,
      data: ['text/plain', 'x'],
    });
    const base = RUN_EPOCH_MS + 90_000; // a later page of the run: its Date starts later
    const { proc, dir, boot } = await launch(url, { dateBaseMs: base });
    expect(boot.ready).toBe(true);
    expect(boot.stop).toMatchObject({ reason: 'condition', frame: 0 });
    type Read = Record<string, number | string | null>;
    const a = await evaluate<Read>(proc, '() => read()');
    await sleep(400);
    const b = await evaluate<Read>(proc, '() => read()');
    // Frozen: no timer, no animation frame between requests, whatever real time passes.
    expect(b).toEqual(a);
    expect(a).toMatchObject({
      frames: 0,
      ticks: 0,
      now: 0,
      origin: base,
      date: base,
      newDate: base,
      tz: 'UTC',
      offset: 0,
    });
    expect(a.dateString).toMatch(/^Thu Jan 01 2026 00:01:30 GMT\+0000/);
    expect(a.intl).toBe('1/1/26, 12:01:30 AM');
    expect(a.intlParts).toBe('2026');
    expect(a.locale).toBe('1/1/2026, 12:01:30 AM');
    // The HTTP Date header is rewritten to the virtual date.
    expect(await evaluate(proc, '() => httpDate()')).toBe(
      'Thu, 01 Jan 2026 00:01:30 GMT',
    );

    const r = await advance(proc, dir, '1s');
    expect(r.to).toEqual({ frame: 60, timeMs: 1000 });
    const c = await evaluate<Read>(proc, '() => read()');
    expect(c.frames).toBe(60);
    expect(c.now as number).toBeCloseTo(1000, 6);
    expect(c.lastRaf as number).toBeCloseTo(1000, 6);
    expect(c.date as number).toBeCloseTo(base + 1000, 3);
    expect(c.origin).toBe(base);
    // A 1 ms interval: once at 1 ms, then every 4 ms (the repeat clamp) up to 1000 ms.
    expect(c.ticks).toBe(1 + Math.floor((1000 - 1) / 4));
    await sleep(300);
    expect(await evaluate<Read>(proc, '() => read()')).toEqual(c);
    const status = await proc.request('clockStatus', undefined);
    expect(status).toMatchObject({
      page: 1,
      frame: 60,
      timeMs: 1000,
      frameRateHz: 60,
      ready: true,
      advancing: null,
    });
    expect(status.dateMs).toBeCloseTo(base + 1000, 3);
  });

  it('runs 60 flat frames per second; relative, absolute and no-op lengths; time rounds up to frames', async () => {
    const url = server.app('lengths', { '': PAGE, 'main.js': DRAW_LOOP });
    const { proc, dir } = await launch(url);
    const frames = () => evaluate<number>(proc, '() => frames');

    let r = await advance(proc, dir, '1s');
    expect(r.from).toEqual({ frame: 0, timeMs: 0 });
    expect(r.to).toEqual({ frame: 60, timeMs: 1000 });
    expect(r.stop).toMatchObject({ reason: 'duration', frame: 60 });
    expect(r.cost.frames).toBe(60);
    expect(r.frameRateHz).toBe(60);
    expect(await frames()).toBe(60);

    r = await advance(proc, dir, '30f');
    expect(r.to.frame).toBe(90);
    expect(r.to.timeMs).toBeCloseTo(1500, 3);

    // Time lengths round up to whole frames: 20 ms is 2 frames (33.3 ms), 16 ms is 1, 17 ms is 2.
    r = await advance(proc, dir, '20ms');
    expect(r.to.frame - r.from.frame).toBe(2);
    r = await advance(proc, dir, '16ms');
    expect(r.to.frame - r.from.frame).toBe(1);
    r = await advance(proc, dir, '17ms');
    expect(r.to.frame - r.from.frame).toBe(2);
    expect(r.to.frame).toBe(95);

    // `@` lengths are absolute on this page.
    r = await advance(proc, dir, '@2s');
    expect(r.to).toEqual({ frame: 120, timeMs: 2000 });
    r = await advance(proc, dir, '@400f');
    expect(r.to.frame).toBe(400);
    expect(r.to.timeMs).toBeCloseTo(400 * FRAME_MS, 3);
    expect(await frames()).toBe(400);
    // @6667ms is between frames 400 (6666.7 ms) and 401: rounds up to 401.
    r = await advance(proc, dir, '@6667ms');
    expect(r.to.frame).toBe(401);

    // `@` at the current frame is a no-op: zero frames, a duration stop.
    r = await advance(proc, dir, '@401f');
    expect(r.from.frame).toBe(401);
    expect(r.to.frame).toBe(401);
    expect(r.cost.frames).toBe(0);
    expect(r.stop).toMatchObject({ reason: 'duration', frame: 401 });
    expect(await frames()).toBe(401);
    // The report's rounded timeMs (6683.333) names the current frame, as does any time after frame 400's.
    r = await advance(proc, dir, `@${r.to.timeMs}ms`);
    expect(r.cost.frames).toBe(0);
    r = await advance(proc, dir, '@6667ms');
    expect(r.cost.frames).toBe(0);
    expect(await errorCode(advance(proc, dir, '@6666ms'))).toBe(
      'clock_bad_length',
    );

    // `@` in the past is clock_bad_length, and nothing moves.
    expect(await errorCode(advance(proc, dir, '@2s'))).toBe('clock_bad_length');
    expect(await errorCode(advance(proc, dir, '@100f'))).toBe(
      'clock_bad_length',
    );
    // More than 600 s ahead.
    expect(await errorCode(advance(proc, dir, '@40000f'))).toBe(
      'clock_bad_length',
    );
    expect(await frames()).toBe(401);
    expect((await proc.request('clockStatus', undefined)).frame).toBe(401);
  });

  it('fires timers in time order, clamps nesting, repeats intervals', async () => {
    const url = server.app('timers', {
      '': PAGE,
      'main.js': `globalThis.log = [];
        const at = (tag) => log.push(tag + '@' + Math.round(performance.now() * 1000) / 1000);
        globalThis.start = () => {
          const t0 = performance.now();
          setTimeout(() => at('a10'), 10);
          setTimeout(() => at('b5'), 5);
          setTimeout(() => at('c10'), 10);
          setTimeout(() => at('d0'), 0);
          setTimeout(() => at('e-neg'), -5);
          const t = setTimeout(() => at('cancelled'), 7);
          clearTimeout(t);
          let depth = 0;
          const nest = () => { depth++; at('n' + depth); if (depth < 8) setTimeout(nest, 0); };
          setTimeout(nest, 0);
          let k = 0;
          const iv = setInterval(() => { at('iv' + (++k)); if (k === 5) clearInterval(iv); }, 100);
          return t0;
        };`,
    });
    const { proc, dir } = await launch(url);
    await advance(proc, dir, '10f'); // start at a non-zero time: frame 10
    const t0 = await evaluate<number>(proc, '() => start()');
    expect(t0).toBeCloseTo(10 * FRAME_MS, 6);
    await advance(proc, dir, '1s');
    const log = await evaluate<string[]>(proc, '() => log');
    const rel = log.map((entry) => {
      const [tag, t] = entry.split('@');
      return `${tag}@${Math.round((Number(t) - t0) * 1000) / 1000}`;
    });
    // Ties fire in creation order; nested timers are clamped to 4 ms from the 6th level on (HTML timers).
    expect(rel).toEqual(
      [
        'd0@0',
        'e-neg@0',
        'n1@0',
        'n2@0',
        'n3@0',
        'n4@0',
        'n5@0',
        'b5@5',
        'n6@4',
        'n7@8',
        'n8@12',
        'a10@10',
        'c10@10',
        'iv1@100',
        'iv2@200',
        'iv3@300',
        'iv4@400',
        'iv5@500',
      ].sort((x, y) => Number(x.split('@')[1]) - Number(y.split('@')[1])),
    );
  });

  it('keeps time moving through loops at one instant (budget 10,000), deterministically', async () => {
    const url = server.app('livelock', {
      '': PAGE,
      'main.js': `${DRAW_LOOP}
        globalThis.counts = { flood: 0, fetchLoop: 0, channel: 0 };
        globalThis.perFrame = [];
        globalThis.mode = null;
        const record = () => { perFrame.push([frames, counts.flood, counts.fetchLoop, counts.channel]); requestAnimationFrame(record); };
        requestAnimationFrame(record);
        // A setTimeout(0) flood: every frame schedules 12,000 zero timers (each at nesting level 1).
        const flood = () => { if (mode === 'flood') for (let i = 0; i < 12000; i++) setTimeout(() => counts.flood++, 0); requestAnimationFrame(flood); };
        requestAnimationFrame(flood);
        // A fetch-plus-timer loop: each completion schedules a zero timer that fetches again.
        const fetchLoop = () => fetch('./ping').then((r) => r.text()).then(() => { counts.fetchLoop++; setTimeout(fetchLoop, 0); });
        // A MessageChannel loop (the setImmediate polyfill pattern) that also schedules zero timers.
        const ch = new MessageChannel();
        ch.port1.onmessage = () => { counts.channel++; setTimeout(() => ch.port2.postMessage(0), 0); };
        globalThis.go = (m) => { mode = m; if (m === 'fetch') fetchLoop(); if (m === 'channel') ch.port2.postMessage(0); };`,
      ping: ['text/plain', 'pong'],
    });
    const run = async (mode: string) => {
      const { proc, dir } = await launch(url);
      await evaluate(proc, '(m) => go(m)', mode);
      const r = await advance(proc, dir, '5f', { wallBudgetMs: 60_000 });
      const perFrame = await evaluate<number[][]>(proc, '() => perFrame');
      await proc.close();
      return { r, perFrame };
    };
    for (const mode of ['flood', 'fetch', 'channel']) {
      const first = await run(mode);
      // Time still moves: every frame ran.
      expect(first.r.stop).toMatchObject({ reason: 'duration', frame: 5 });
      expect(first.perFrame.map((row) => row[0])).toEqual([1, 2, 3, 4, 5]);
      expect(
        first.r.notes.some((n) => /More than 10000 timer callbacks/.test(n)),
      ).toBe(true);
      const column = mode === 'flood' ? 1 : mode === 'fetch' ? 2 : 3;
      const counts = first.perFrame.map((row) => row[column]!);
      // Bounded per interval by the budget, and still progressing.
      for (let i = 1; i < counts.length; i++) {
        expect(counts[i]! - counts[i - 1]!).toBeLessThanOrEqual(10_000);
      }
      expect(counts[4]!).toBeGreaterThan(counts[1]!);
      // Deterministic across runs.
      const second = await run(mode);
      expect(second.perFrame).toEqual(first.perFrame);
      expect(second.r.notes).toEqual(first.r.notes);
    }
  });

  it('seeds Math.random and crypto, compiles Wasm in page order, pins hardwareConcurrency', async () => {
    // (module (func (export "add") (param i32 i32) (result i32) local.get 0 local.get 1 i32.add))
    const small = Buffer.from(
      '\0asm\x01\0\0\0\x01\x07\x01\x60\x02\x7f\x7f\x01\x7f\x03\x02\x01\0\x07\x07\x01\x03add\0\0\x0a\x09\x01\x07\0\x20\0\x20\x01\x6a\x0b',
      'latin1',
    );
    const url = server.app('prelude', {
      '': PAGE,
      'main.js': `globalThis.sample = async () => {
          const bytes = await (await fetch('./add.wasm')).arrayBuffer();
          // A big module first (V8 would compile it in the background and finish it last), then small ones.
          const big = new Uint8Array(bytes.byteLength + 0);
          big.set(new Uint8Array(bytes));
          const order = [];
          const p = [];
          p.push(WebAssembly.compile(big).then(() => order.push('compile-1')));
          p.push(WebAssembly.instantiate(bytes, {}).then((r) => order.push('instantiate-2:' + r.instance.exports.add(2, 3))));
          p.push(WebAssembly.compile(bytes).then(() => order.push('compile-3')));
          await Promise.all(p);
          return {
            random: Array.from({ length: 5 }, () => Math.random()),
            crypto: Array.from(crypto.getRandomValues(new Uint32Array(4))),
            uuid: crypto.randomUUID(),
            cores: navigator.hardwareConcurrency,
            order,
          };
        };`,
      'add.wasm': ['application/wasm', small],
    });
    const sample = async (seed: number) => {
      const { proc } = await launch(url, { seed });
      const out = await evaluate<{
        random: number[];
        crypto: number[];
        uuid: string;
        cores: number;
        order: string[];
      }>(proc, '() => sample()');
      await proc.close();
      return out;
    };
    const a = await sample(1);
    const b = await sample(1);
    const c = await sample(2);
    expect(b).toEqual(a);
    expect(c.random).not.toEqual(a.random);
    expect(c.crypto).not.toEqual(a.crypto);
    expect(c.uuid).not.toBe(a.uuid);
    expect(new Set(a.random).size).toBe(5);
    expect(a.random.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(a.cores).toBe(4);
    expect(a.order).toEqual(['compile-1', 'instantiate-2:5', 'compile-3']);
  });
});

describe.skipIf(skip)(`agent time: host-path conditions${skipTitle}`, () => {
  const url = () =>
    server.app('conditions', {
      '': PAGE,
      'main.js': `${DRAW_LOOP}
        // t = 200 ms: a warning; t = 310 ms (between frames 18 and 19): an error; t = 500 ms: the last load.
        setTimeout(() => console.warn('careful: low fuel'), 200);
        setTimeout(() => { throw new Error('boom at 310'); }, 310);
        setTimeout(() => console.log('plain log'), 400);
        const load = () => { if (performance.now() < 500) { fetch('./data').then((r) => r.text()); setTimeout(load, 50); } };
        load();
        // A frame callback that throws at frame 40.
        const thrower = () => { if (frames === 40) throw new TypeError('frame 40 broke'); requestAnimationFrame(thrower); };
        requestAnimationFrame(thrower);`,
      data: ['text/plain', 'x'],
    });

  it('`error`: stops at the frame that threw (the frame that ends the interval)', async () => {
    const { proc, dir } = await launch(url());
    const r = await advance(proc, dir, '2s', { until: ['error'] });
    // 310 ms lies in the interval ended by frame 19 (316.7 ms).
    expect(r.stop).toMatchObject({
      reason: 'condition',
      frame: 19,
      errorFired: true,
    });
    expect(r.stop.fired).toEqual([
      { until: 0, condition: 'error', entities: [] },
    ]);
    expect(r.to.frame).toBe(19);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toMatchObject({
      frame: 19,
      realm: 'page',
      message: 'boom at 310',
    });
    // The next error: thrown inside frame 40's own callback.
    const r2 = await advance(proc, dir, '2s', { until: ['error /TypeError/'] });
    expect(r2.stop).toMatchObject({ reason: 'condition', frame: 40 });
    expect(r2.errors[0]).toMatchObject({
      frame: 40,
      name: 'TypeError',
      message: 'frame 40 broke',
    });
  });

  it('`error /re/` and `log <level> /re/`; unmet conditions say matched: false', async () => {
    const { proc, dir } = await launch(url());
    const r = await advance(proc, dir, '1s', {
      until: [
        'error /no such error/',
        'log warn /low fuel/',
        'log warn /plain/',
      ],
    });
    // 200 ms is exactly frame 12.
    expect(r.stop).toMatchObject({ reason: 'condition', frame: 12 });
    expect(r.stop.errorFired).toBe(false);
    expect(r.stop.fired).toEqual([
      { until: 1, condition: 'log warn /low fuel/', entities: [] },
    ]);
    expect(r.stop.unmet).toEqual([
      { until: 0, condition: 'error /no such error/', matched: false },
      { until: 2, condition: 'log warn /plain/', matched: false },
    ]);
    expect(r.logs.counts.warn).toBe(1);
    expect(r.logs.entries).toContainEqual({
      frame: 12,
      realm: 'page',
      level: 'warn',
      text: 'careful: low fuel',
    });
    // The error at 310 ms doesn't match /no such error/; a duration stop with every condition unmet.
    const r2 = await advance(proc, dir, '200ms', {
      until: ['error /no such error/', 'log error /x/'],
    });
    expect(r2.stop).toMatchObject({ reason: 'duration', frame: 24 });
    expect(r2.stop.unmet).toEqual([
      { until: 0, condition: 'error /no such error/', matched: false },
      { until: 1, condition: 'log error /x/', matched: false },
    ]);
    expect(r2.errors.map((e) => e.frame)).toEqual([19]);
  });

  it('`ready` waits for the World of a page that loaded @iwsdk/core, even when it starts after `load`', async () => {
    const url = server.app('late-world', {
      '': PAGE,
      'main.js': `import { createLater } from './node_modules/@iwsdk/core/index.js'; createLater();`,
      // Stands in for @iwsdk/core: the World (and FRAMEWORK_MCP_RUNTIME) only exists 2 s after load.
      'node_modules/@iwsdk/core/index.js': `export function createLater() {
        setTimeout(() => { globalThis.FRAMEWORK_MCP_RUNTIME = { initialized: false, handles: () => false };
          setTimeout(() => { globalThis.FRAMEWORK_MCP_RUNTIME.initialized = true; }, 500); }, 2000);
      }`,
    });
    const { boot } = await launch(url);
    expect(boot.ready).toBe(true);
    expect(boot.stop.reason).toBe('condition');
    // Not at load (frame 0): when the World initialized, 2.5 s later.
    expect(boot.to.timeMs).toBeGreaterThanOrEqual(2500);
    expect(boot.to.timeMs).toBeLessThan(2500 + 2 * FRAME_MS);
  });

  it('a World whose creation failed (initError) is not ready', async () => {
    const url = server.app('failed-world', {
      '': PAGE,
      'main.js': `globalThis.FRAMEWORK_MCP_RUNTIME = { initialized: false, initError: null, handles: () => false };
        setTimeout(() => Object.assign(globalThis.FRAMEWORK_MCP_RUNTIME, { initialized: true, initError: 'asset failed' }), 100);`,
    });
    const { proc, dir, boot } = await launch(url);
    expect(boot.ready).toBe(false);
    // Nothing but a fix and a reload can start it: an advance answers clock_app_not_ready.
    const refused = await advance(proc, dir, '1f').catch((e) => e);
    expect(refused).toMatchObject({ code: 'clock_app_not_ready' });
    expect(refused.message).toContain('asset failed');
  });

  it('a page whose entry module fails to load is not ready (an import error before @iwsdk/core loads)', async () => {
    const url = server.app('broken-entry', {
      '': PAGE,
      'main.js': `import './missing.js';`,
    });
    const { proc, dir, boot } = await launch(url);
    expect(boot.ready).toBe(false);
    expect(boot.errors[0]?.message).toMatch(/entry module .*main\.js failed/);
    // It can't become ready: the boot stops after a few frames, not at the end of its 30 s budget.
    expect(boot.to.frame).toBeLessThanOrEqual(10);
    expect(boot.stop).toMatchObject({
      reason: 'duration',
      detail: expect.stringContaining('entry module failed to load'),
    });
    expect(await errorCode(advance(proc, dir, '1s'))).toBe(
      'clock_app_not_ready',
    );
  });

  it("a module the dev server can't transform names the server's reason in the error", async () => {
    const url = server.app('vite-error', {
      '': PAGE,
      'main.js': `import './bad.js';`,
      // As Vite answers a module whose import doesn't resolve: 500 with an HTML page embedding the error.
      'bad.js': (_req, res) => {
        res.statusCode = 500;
        res.setHeader('content-type', 'text/html');
        res.end(
          '<!DOCTYPE html><script type="module">const error = {"message":"Failed to resolve import \\"./nope.js\\" from \\"src/bad.ts\\". Does the file exist?","stack":"…"}</script>',
        );
      },
    });
    const { boot } = await launch(url);
    expect(boot.ready).toBe(false);
    expect(boot.errors[0]?.message).toContain(
      'Failed to resolve import "./nope.js" from "src/bad.ts"',
    );
  });

  it('`quiet for 100ms`, `ready` (true at start) and `&&`', async () => {
    const { proc, dir } = await launch(url());
    // `ready` already holds: the advance stops after its first frame, flagged trueAtStart.
    let r = await advance(proc, dir, '1s', { until: ['ready'] });
    expect(r.stop).toMatchObject({ reason: 'condition', frame: 1 });
    expect(r.stop.fired).toEqual([
      { until: 0, condition: 'ready', entities: [], trueAtStart: true },
    ]);
    // `&&` needs both in the same frame: the warning (frame 12) while ready.
    r = await advance(proc, dir, '1s', {
      until: ['ready && log warn /fuel/'],
    });
    expect(r.stop).toMatchObject({ reason: 'condition', frame: 12 });
    r = await advance(proc, dir, '200ms', {
      until: ['log /plain/ && error'],
    });
    expect(r.stop).toMatchObject({ reason: 'duration', frame: 24 });
    expect(r.stop.unmet).toEqual([
      { until: 0, condition: 'log /plain/ && error', matched: false },
    ]);
    // Loads start every 50 ms until 500 ms (the last at 450 ms, in frame 27). Quiet from frame 28 (466.7 ms);
    // held 100 ms at frame 34 (566.7 ms).
    r = await advance(proc, dir, '2s', { until: ['quiet for 100ms'] });
    expect(r.stop).toMatchObject({ reason: 'condition', frame: 34 });
  });

  it('a state that holds for its whole length is reported unmet with longestMs', async () => {
    const { proc, dir } = await launch(url());
    await advance(proc, dir, '@40f');
    const r = await advance(proc, dir, '200ms', { until: ['quiet for 1s'] });
    expect(r.stop).toMatchObject({ reason: 'duration', frame: 52 });
    expect(r.stop.unmet).toEqual([
      {
        until: 0,
        condition: 'quiet for 1s',
        longestMs: expect.closeTo(200, 3),
      },
    ]);
  });
});

describe.skipIf(skip)(`agent time: --boot none${skipTitle}`, () => {
  it('freezes before the scripts; the first advance runs frame 0 (the page load), then frames', async () => {
    const url = server.app('boot-none', {
      '': PAGE,
      'main.js': `${DRAW_LOOP}
        globalThis.ran = performance.now();
        globalThis.loaded = null;
        addEventListener('load', () => { globalThis.loaded = performance.now(); });`,
    });
    const { proc, dir, boot } = await launch(url, { boot: 'none' });
    expect(boot.stop).toMatchObject({ reason: 'duration', frame: 0 });
    expect(boot.ready).toBe(false);
    expect(await evaluate(proc, '() => typeof globalThis.ran')).toBe(
      'undefined',
    );
    const status = await proc.request('clockStatus', undefined);
    expect(status).toMatchObject({ frame: 0, ready: false });
    const r = await advance(proc, dir, '10f');
    expect(r.from).toEqual({ frame: 0, timeMs: 0 });
    expect(r.to.frame).toBe(10);
    expect(r.ready).toBe(true);
    expect(await evaluate(proc, '() => [ran, loaded, frames]')).toEqual([
      0, 0, 10,
    ]);
  });

  it('`@0f` runs just the page load', async () => {
    const url = server.app('boot-none-0f', {
      '': PAGE,
      'main.js': `${DRAW_LOOP} globalThis.ran = true;`,
    });
    const { proc, dir } = await launch(url, { boot: 'none' });
    const r = await advance(proc, dir, '@0f');
    expect(r.stop).toMatchObject({ reason: 'duration', frame: 0 });
    expect(r.to.frame).toBe(0);
    expect(await evaluate(proc, '() => [ran, frames]')).toEqual([true, 0]);
  });

  it('an error during the page load stops `--until error` at frame 0', async () => {
    const url = server.app('boot-none-error', {
      '': PAGE,
      'main.js': `${DRAW_LOOP}
        import('./broken.js').catch(() => {});
        throw new Error('load failed hard');`,
      'broken.js': 'export const x = 1;',
    });
    const { proc, dir } = await launch(url, { boot: 'none' });
    const r = await advance(proc, dir, '1s', {
      until: ['error /load failed/'],
    });
    expect(r.stop).toMatchObject({
      reason: 'condition',
      frame: 0,
      errorFired: true,
    });
    expect(r.to.frame).toBe(0);
    expect(r.errors[0]).toMatchObject({
      frame: 0,
      message: expect.stringMatching(/load failed hard$/),
    });
  });
});

describe.skipIf(skip)(`agent time: capture${skipTitle}`, () => {
  const url = () => server.app('capture', { '': PAGE, 'main.js': DRAW_LOOP });
  const pngs = (dir: string) =>
    existsSync(dir)
      ? readdirSync(dir)
          .filter((f) => f.endsWith('.png'))
          .sort()
      : [];

  it('`every: 10` writes every 10th frame plus the last; `none` and `writeCapture: false` write none', async () => {
    const { proc, dir } = await launch(url());
    const out = path.join(dir, 'every');
    const r = await advance(proc, dir, '55f', {
      capture: { mode: 'every', every: 10 },
      outputDir: out,
    });
    const expected = [10, 20, 30, 40, 50, 55].map(
      (f) => `f${String(f).padStart(6, '0')}.png`,
    );
    expect(pngs(out)).toEqual(expected);
    expect(r.capture.files.map((f) => path.basename(f))).toEqual(expected);
    expect(r.capture).toMatchObject({ width: 64, height: 32 });
    const png = readFileSync(path.join(out, expected[0]!));
    expect(png.subarray(1, 4).toString()).toBe('PNG');

    const none = path.join(dir, 'none');
    const r2 = await advance(proc, dir, '20f', {
      capture: { mode: 'none' },
      outputDir: none,
    });
    expect(r2.capture.files).toEqual([]);
    expect(pngs(none)).toEqual([]);

    const nodraw = path.join(dir, 'nodraw');
    const r3 = await advance(proc, dir, '20f', {
      capture: { mode: 'every', every: 5 },
      writeCapture: false,
      outputDir: nodraw,
    });
    expect(r3.capture.files).toEqual([]);
    expect(pngs(nodraw)).toEqual([]);

    const last = path.join(dir, 'last');
    const r4 = await advance(proc, dir, '5f', {
      capture: { mode: 'last' },
      outputDir: last,
    });
    expect(pngs(last)).toEqual(['f000100.png']);
    expect(r4.to.frame).toBe(100);
  });

  it('`capture` returns the kept frame and never runs a frame', async () => {
    const { proc, dir } = await launch(url());
    await advance(proc, dir, '7f', { capture: { mode: 'last' } });
    const before = await evaluate<number>(proc, '() => frames');
    const shot = await proc.request('capture', { requestFrames: 3 });
    expect(shot).toMatchObject({ width: 64, height: 32, frame: 7 });
    expect(shot.rgba.byteLength).toBe(64 * 32 * 4);
    await proc.request('capture', {});
    expect(await evaluate<number>(proc, '() => frames')).toBe(before);
    expect((await proc.request('clockStatus', undefined)).frame).toBe(7);
  });

  it('more than 300 images is clock_too_many_captures, before any time moves', async () => {
    const { proc, dir } = await launch(url());
    const out = path.join(dir, 'too-many');
    expect(
      await errorCode(
        advance(proc, dir, '6s', {
          capture: { mode: 'every', every: 1 },
          outputDir: out,
        }),
      ),
    ).toBe('clock_too_many_captures');
    expect(
      await errorCode(
        advance(proc, dir, '@3010f', {
          capture: { mode: 'every', every: 10 },
          outputDir: out,
        }),
      ),
    ).toBe('clock_too_many_captures');
    expect(pngs(out)).toEqual([]);
    expect(await evaluate<number>(proc, '() => frames')).toBe(0);
    expect((await proc.request('clockStatus', undefined)).frame).toBe(0);
    // Exactly 300 is allowed; with writeCapture: false nothing is written, so any length is fine.
    const r = await advance(proc, dir, '300f', {
      capture: { mode: 'every', every: 1 },
      outputDir: path.join(dir, 'ok'),
    });
    expect(r.capture.files).toHaveLength(300);
    const r2 = await advance(proc, dir, '400f', {
      capture: { mode: 'every', every: 1 },
      writeCapture: false,
    });
    expect(r2.to.frame).toBe(700);
  });

  // Stands in for IWER: an XR session at 90 Hz (the runtime reads IWER_DEVICE.activeSession.frameRate).
  const XR_90 = `globalThis.IWER_DEVICE = { activeSession: { frameRate: 90, ended: false } };`;

  it('the image limit is checked at the rate the advance will run at (an XR session that started since the last frame)', async () => {
    const { proc, dir } = await launch(url());
    await evaluate(proc, `() => { ${XR_90} }`);
    const out = path.join(dir, 'xr-too-many');
    // 4 s is 240 frames at 60 Hz but 360 at 90 Hz.
    expect(
      await errorCode(
        advance(proc, dir, '4s', {
          capture: { mode: 'every', every: 1 },
          outputDir: out,
        }),
      ),
    ).toBe('clock_too_many_captures');
    expect(pngs(out)).toEqual([]);
    expect((await proc.request('clockStatus', undefined)).frame).toBe(0);
  });

  it('a rate change during an advance past the image limit keeps drawing and stops writing images, with a note', async () => {
    const url = server.app('capture-rate-change', {
      '': PAGE,
      'main.js': `${DRAW_LOOP}
        globalThis.enterXr = () => setTimeout(() => { ${XR_90} }, 500);`,
    });
    const { proc, dir } = await launch(url);
    await evaluate(proc, '() => enterXr()');
    const start = (await proc.request('clockStatus', undefined)).frame;
    const out = path.join(dir, 'rate-change');
    // 240 frames at 60 Hz when it starts; the session starts 0.5 s in, so 4 s ends after 30 + 315 = 345 frames.
    const r = await advance(proc, dir, '4s', {
      capture: { mode: 'every', every: 1 },
      outputDir: out,
    });
    expect(r.stop.reason).toBe('duration');
    expect(r.to.frame - start).toBeGreaterThan(300);
    // 300 every:1 images, then the stop frame's (the end-of-advance image is written as always).
    expect(r.capture.files).toHaveLength(301);
    expect(pngs(out)).toHaveLength(301);
    expect(pngs(out).at(-1)).toBe(
      `f${String(r.to.frame).padStart(6, '0')}.png`,
    );
    expect(r.notes.join('\n')).toContain('reached the 300-image limit');
    expect(await evaluate<number>(proc, '() => frames')).toBe(r.to.frame);
  });

  // Stands in for IWSDK's on-demand rendering: the page draws a frame only when asked (`requestRender`, as
  // `--capture every:N` does) or when the clock redraws the frozen frame (the end-of-advance image), and its draw
  // callback keeps state (`draws`, like an `onBeforeRender` that counts or turns a billboard).
  const ON_DEMAND = `
    const gl = document.getElementById('c').getContext('webgl2');
    globalThis.frames = 0;
    globalThis.draws = [];
    let pending = 0;
    function render(why) {
      globalThis.draws.push(why + '@' + globalThis.frames);
      gl.clearColor((globalThis.draws.length % 4) / 4, 0.5, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    function frame() {
      globalThis.frames++;
      if (pending > 0) { pending--; render('frame'); }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    globalThis.FRAMEWORK_MCP_RUNTIME = {
      initialized: true,
      handles: () => false,
      requestRender(n) { pending = Math.max(pending, n); },
      clock: { redraw() { render('redraw'); return true; } },
    };
  `;

  it('`writeCapture: false` draws exactly the frames a writing advance draws, and runs the same draw callbacks', async () => {
    const steps: Array<{ length: string; capture: CaptureMode }> = [
      { length: '10f', capture: { mode: 'last' } },
      { length: '10f', capture: { mode: 'every', every: 3 } },
      { length: '5f', capture: { mode: 'none' } },
      { length: '7f', capture: { mode: 'last' } },
    ];
    const drawsWith = async (write: boolean) => {
      const { proc, dir } = await launch(
        server.app(`on-demand-${write}`, { '': PAGE, 'main.js': ON_DEMAND }),
      );
      const files: string[] = [];
      for (const step of steps) {
        const r = await advance(proc, dir, step.length, {
          capture: step.capture,
          writeCapture: write,
        });
        files.push(...r.capture.files);
      }
      const draws = await evaluate<string[]>(proc, '() => draws');
      return { draws, files };
    };
    const live = await drawsWith(true);
    const unwritten = await drawsWith(false);
    // The boot image, then: advance 1 (last) ends with a redraw; advance 2 draws frames 13, 16, 19 and redraws its
    // stop; advance 3 (none) draws nothing; advance 4 redraws its stop.
    expect(live.draws).toEqual([
      'redraw@0',
      'redraw@10',
      'frame@13',
      'frame@16',
      'frame@19',
      'redraw@20',
      'redraw@32',
    ]);
    expect(unwritten.draws).toEqual(live.draws);
    expect(live.files.map((f) => path.basename(f))).toEqual([
      'f000010.png',
      'f000013.png',
      'f000016.png',
      'f000019.png',
      'f000020.png',
      'f000032.png',
    ]);
    expect(unwritten.files).toEqual([]);
  });
});

describe.skipIf(skip)(
  `agent time: Atomics waits, GC observer notes, mapped report stacks${skipTitle}`,
  () => {
    it('Atomics.waitAsync times out at app time, not wall time: the same with or without a 3 s pause while frozen', async () => {
      const url = server.app('atomics-timeout', {
        '': PAGE,
        'main.js': `${DRAW_LOOP}
        globalThis.log = [];
        const i32 = new Int32Array(new SharedArrayBuffer(4));
        const r = Atomics.waitAsync(i32, 0, 0, 2000);
        log.push('async:' + r.async);
        r.value.then((v) => log.push(v + '@' + performance.now()));`,
      });
      const runs: string[][] = [];
      for (const pauseMs of [0, 3000]) {
        const { proc, dir } = await launch(url);
        await sleep(pauseMs);
        // Frozen: nothing ran during the pause, a read included.
        expect(await evaluate<string[]>(proc, '() => [...log]')).toEqual([
          'async:true',
        ]);
        await advance(proc, dir, '1900ms');
        expect(await evaluate<string[]>(proc, '() => [...log]')).toEqual([
          'async:true',
        ]);
        await advance(proc, dir, '200ms');
        runs.push(await evaluate<string[]>(proc, '() => [...log]'));
        await killAll();
      }
      expect(runs[0]).toEqual(['async:true', 'timed-out@2000']);
      expect(runs[1]).toEqual(runs[0]);
    }, 60_000);

    it('a notify reaches waitAsync as an op in order; worker waits run on the worker clock', async () => {
      // (A SharedArrayBuffer can't be posted between realms in this runtime yet, so notifies stay in one thread.)
      const waits = `
        const i32 = new Int32Array(new SharedArrayBuffer(8));
        Atomics.waitAsync(i32, 0, 0).value.then((v) => say('wait0:' + v + '@' + Math.round(performance.now())));
        // Notified before its timeout: 'ok', and the timer does nothing later.
        Atomics.waitAsync(i32, 1, 0, 5000).value.then((v) => say('wait1:' + v + '@' + Math.round(performance.now())));
        setTimeout(() => {
          Atomics.store(i32, 0, 1);
          Atomics.store(i32, 1, 1);
          say('notified:' + Atomics.notify(i32, 0) + ',' + Atomics.notify(i32, 1) + '@' + Math.round(performance.now()));
        }, 500);`;
      const url = server.app('atomics-notify', {
        '': PAGE,
        'main.js': `${DRAW_LOOP}
        globalThis.log = [];
        const say = (m) => log.push('page ' + m);
        ${waits}
        const w = new Worker(new URL('./w.js', import.meta.url), { type: 'module' });
        w.onmessage = (e) => log.push(e.data);`,
        'w.js': `const say = (m) => postMessage('worker ' + m);
        ${waits}
        const own = new Int32Array(new SharedArrayBuffer(4));
        Atomics.waitAsync(own, 0, 0, 3000).value.then((v) => say('timeout:' + v + '@' + Math.round(performance.now())));
        const t0 = performance.now();
        // Nothing can wake it during the worker's round: 'timed-out' at once, and the worker clock moves 250 ms.
        say('sync:' + Atomics.wait(own, 0, 0, 250) + ':' + Math.round(performance.now() - t0));`,
      });
      const runs: string[][] = [];
      for (const chaos of [undefined, '7:40']) {
        const { proc, dir } = await launch(url, {
          ...(chaos ? { env: { IWSDK_CLOCK_CHAOS: chaos } } : {}),
        });
        const r = await advance(proc, dir, '5s');
        expect(r.errors).toEqual([]);
        runs.push(await evaluate<string[]>(proc, '() => [...log]'));
        await killAll();
      }
      const log = runs[0]!;
      expect(log.filter((e) => e.startsWith('page '))).toEqual([
        'page notified:1,1@500',
        'page wait0:ok@500',
        'page wait1:ok@500',
      ]);
      const worker = log.filter((e) => e.startsWith('worker '));
      expect(worker[0]).toBe('worker sync:timed-out:250');
      // The worker's timers were set at its start, before the wait moved its clock: they keep their due times.
      const start = Number(/@(\d+)$/.exec(worker[1]!)?.[1]) - 500;
      expect(worker.slice(1)).toEqual([
        `worker notified:1,1@${start + 500}`,
        `worker wait0:ok@${start + 500}`,
        `worker wait1:ok@${start + 500}`,
        `worker timeout:timed-out@${start + 3000}`,
      ]);
      expect(runs[1]).toEqual(runs[0]);
    }, 60_000);

    it("GC observer notes name the app's own script; dependencies and their blob: workers get none", async () => {
      const url = server.app('gc-notes', {
        '': PAGE,
        'main.js': `import './node_modules/dep/index.js';
        globalThis.registry = new FinalizationRegistry(() => {});`,
        'node_modules/dep/index.js': `globalThis.ref = new WeakRef({});
        globalThis.depRegistry = new FinalizationRegistry(() => {});
        const source = 'self.r = new FinalizationRegistry(() => {}); self.w = new WeakRef({}); postMessage("up");';
        const worker = new Worker(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })));
        worker.onmessage = (e) => { globalThis.workerUp = e.data; };`,
      });
      const { proc, dir, boot } = await launch(url);
      const r = await advance(proc, dir, '500ms');
      expect(await evaluate(proc, '() => globalThis.workerUp')).toBe('up');
      const gcNotes = [...new Set([...boot.notes, ...r.notes])].filter((n) =>
        /garbage collection/.test(n),
      );
      expect(gcNotes).toEqual([
        'The app created a FinalizationRegistry (in /gc-notes/main.js); when it fires depends on garbage collection, which a run does not control.',
      ]);
    });

    it("the report's errors[].stack and logged stacks name the original source lines (inline source map)", async () => {
      // Generated line n maps to original.ts line n + 10 (one segment at column 0 per line).
      const lines = [
        'globalThis.go = false;',
        'function throwHere() {',
        "  throw new Error('boom');",
        '}',
        'function logHere() {',
        "  console.log(new Error('logged').stack);",
        '}',
        'requestAnimationFrame(function frame() {',
        '  if (globalThis.go) { globalThis.go = false; logHere(); throwHere(); }',
        '  requestAnimationFrame(frame);',
        '});',
      ];
      const map = {
        version: 3,
        sources: ['src/original.ts'],
        names: [],
        mappings: ['AAUA', ...lines.slice(1).map(() => 'AACA')].join(';'),
      };
      const body = `${lines.join('\n')}\n//# sourceMappingURL=data:application/json;base64,${Buffer.from(JSON.stringify(map)).toString('base64')}\n`;
      const url = server.app('mapped-errors', { '': PAGE, 'main.js': body });
      const { proc, dir } = await launch(url);
      await advance(proc, dir, '5f');
      await evaluate(proc, '() => { globalThis.go = true; }');
      const r = await advance(proc, dir, '5f');
      expect(r.errors).toHaveLength(1);
      // throwHere's throw is generated line 3: original line 13.
      expect(r.errors[0]!.stack).toMatch(/throwHere \(.*original\.ts:13:\d+\)/);
      expect(r.errors[0]!.stack).not.toMatch(/main\.js:\d+:\d+/);
      const logged = r.logs.entries.find((e) => e.text.includes('logged'));
      expect(logged?.text).toMatch(/logHere \(.*original\.ts:16:\d+\)/);
    });
  },
);

describe.skipIf(skip)(
  `agent time: failed requests and an ended XR session in the advance result${skipTitle}`,
  () => {
    const url = () =>
      server.app('net-xr', {
        '': PAGE,
        'main.js': `${DRAW_LOOP}
          setTimeout(() => fetch('./missing').catch(() => {}), 100);
          setTimeout(() => fetch('./dropped').catch(() => {}), 150);`,
        dropped: (req) => req.socket.destroy(),
      });

    it('counts failed requests the way browser logs lists them (the request and the console error)', async () => {
      const { proc, dir } = await launch(url());
      const r = await advance(proc, dir, '1s');
      const errors = r.logs.entries.filter((entry) => entry.level === 'error');
      // A 404: the console error only (Chromium fires no requestfailed). A dropped connection: both.
      expect(errors.map((entry) => entry.text)).toEqual([
        expect.stringMatching(/^Failed to load resource: .*404/u),
        expect.stringMatching(/^GET .*\/dropped: net::/u),
        expect.stringMatching(/^Failed to load resource: net::/u),
      ]);
      expect(r.logs.counts.error).toBe(3);
    });

    it('says at which frame the XR session presenting at the start ended', async () => {
      const { proc, dir } = await launch(url());
      await evaluate(
        proc,
        `() => {
          const session = new EventTarget();
          session.ended = false;
          globalThis.IWER_DEVICE = { activeSession: session };
          setTimeout(() => { session.ended = true; globalThis.IWER_DEVICE.activeSession = null; session.dispatchEvent(new Event('end')); }, 200);
        }`,
      );
      const r = await advance(proc, dir, '500ms');
      // Ended 200 ms in: a frame inside the advance (30 frames long), not its end.
      expect(r.xrEnded?.frame).toBeGreaterThan(r.from.frame + 10);
      expect(r.xrEnded?.frame).toBeLessThan(r.from.frame + 20);
      const r2 = await advance(proc, dir, '100ms');
      expect(r2.xrEnded).toBeUndefined();
    });
  },
);
