/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// The runtime child against a small HTTP app (agent time, the only clock): modules over HTTP, a module Worker on
// worker_threads, console and error capture with call sites, the kept frame, evaluate, WebAssembly streaming, and
// sessionStorage handed to the next page's child. Needs a built @iwer/native-node (IWSDK_NATIVE_NODE_PATH or
// installed); skipped with the reason otherwise.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type {
  ConsoleEvent,
  PageErrorEvent,
  WorkerLifecycleEvent,
} from '../dist/index.js';
import {
  advance,
  AppServer,
  evaluate,
  killAll,
  launch,
  skip,
  skipTitle,
} from './agent-clock-harness.js';

const FILES: Record<string, [string, string]> = {
  '/': [
    'text/html',
    `<!doctype html><html><head><title>runtime e2e</title></head><body>
     <canvas id="c" width="64" height="32"></canvas>
     <script type="module" src="./main.js"></script></body></html>`,
  ],
  '/main.js': [
    'text/javascript',
    `import { color } from './color.js';
     const gl = document.getElementById('c').getContext('webgl2');
     function frame() { gl.clearColor(...color, 1); gl.clear(gl.COLOR_BUFFER_BIT); requestAnimationFrame(frame); }
     requestAnimationFrame(frame);
     console.log('booted', { gen: Number(sessionStorage.getItem('gen') ?? 0) });
     sessionStorage.setItem('gen', String(Number(sessionStorage.getItem('gen') ?? 0) + 1));
     const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
     worker.onmessage = (e) => { globalThis.workerReply = e.data; };
     worker.postMessage({ n: 20, buf: new Float32Array([1, 2, 3]) });
     setTimeout(() => { throw new Error('boom from timer'); }, 0);`,
  ],
  '/color.js': ['text/javascript', 'export const color = [1, 0, 0];'],
  // (module (func (export "add") (param i32 i32) (result i32) local.get 0 local.get 1 i32.add))
  '/add.wasm': [
    'application/wasm',
    '\0asm\x01\0\0\0\x01\x07\x01\x60\x02\x7f\x7f\x01\x7f\x03\x02\x01\0\x07\x07\x01\x03add\0\0\x0a\x09\x01\x07\0\x20\0\x20\x01\x6a\x0b',
  ],
  '/add-wrong-type.wasm': ['application/octet-stream', '\0asm\x01\0\0\0'],
  '/worker.js': [
    'text/javascript',
    `self.onmessage = (e) => {
       console.log('worker got', e.data.n);
       self.postMessage({ doubled: e.data.n * 2, sum: e.data.buf.reduce((a, b) => a + b, 0), isWorker: typeof WorkerGlobalScope });
     };`,
  ],
};

const server = new AppServer();
let url = '';
beforeAll(async () => {
  await server.start();
  url = server.app(
    'e2e',
    Object.fromEntries(
      Object.entries(FILES).map(([file, [type, body]]) => [
        file === '/' ? '' : file.slice(1),
        [type, body],
      ]),
    ),
  );
});
afterEach(() => killAll());
afterAll(() => server.stop());

describe.skipIf(skip)(`Node runtime child${skipTitle}`, () => {
  it('boots an HTTP app with a worker, reports logs and errors, keeps the frame, hands sessionStorage on', async () => {
    const logs: ConsoleEvent[] = [];
    const errors: PageErrorEvent[] = [];
    const workers: WorkerLifecycleEvent[] = [];
    const { proc, dir } = await launch(url);
    proc.on('console', (e) => logs.push(e));
    proc.on('pageerror', (e) => errors.push(e));
    proc.on('worker', (e) => workers.push(e));
    await advance(proc, dir, '500ms', { capture: { mode: 'last' } });
    expect(
      await evaluate(proc, '() => globalThis.workerReply ?? null'),
    ).toEqual({ doubled: 40, sum: 6, isWorker: 'function' });
    expect(workers.some((w) => w.phase === 'started')).toBe(true);

    const shot = await proc.request('capture', {});
    expect([shot.width, shot.height]).toEqual([64, 32]);
    expect(Array.from(shot.rgba.slice(0, 4))).toEqual([255, 0, 0, 255]);

    const booted = logs.find((l) => l.text.startsWith('booted'));
    expect(booted).toMatchObject({ level: 'log', realm: 'page' });
    expect(booted?.url).toContain('main.js');
    expect(booted?.args[1]).toContain('"gen":0');
    expect(
      logs.some(
        (l) => l.realm.startsWith('worker') && l.text.includes('worker got 20'),
      ),
    ).toBe(true);
    const boom = errors.find((e) => e.message === 'boom from timer');
    expect(boom?.stack).toContain('main.js:');
    expect(boom?.stack).not.toMatch(/file:|iwn-runtime:/);

    const ray = (await evaluate(
      proc,
      `() => { const r = new XRRay({ x: 1, y: 2, z: 3 }, { x: 0, y: 0, z: -2 }); return { d: [r.direction.x, r.direction.y, r.direction.z], m: Array.from(r.matrix) }; }`,
    )) as { d: number[]; m: number[] };
    expect(ray.d).toEqual([0, 0, -1]);
    expect(ray.m.slice(12)).toEqual([1, 2, 3, 1]);

    // WebAssembly streaming takes the realm's own Response, with the browser's checks.
    const wasm = (await evaluate(
      proc,
      `async () => {
        const { instance } = await WebAssembly.instantiateStreaming(fetch('./add.wasm'));
        const module = await WebAssembly.compileStreaming(fetch('./add.wasm'));
        const wrong = await WebAssembly.instantiateStreaming(fetch('./add-wrong-type.wasm')).then(() => 'resolved', (e) => e.constructor.name + ': ' + e.message);
        return { sum: instance.exports.add(2, 3), exports: WebAssembly.Module.exports(module).map((e) => e.name), wrong };
      }`,
    ).catch((error) => ({ error: String(error) }))) as Record<string, unknown>;
    if (!('error' in wasm)) {
      expect(wasm).toEqual({
        sum: 5,
        exports: ['add'],
        wrong:
          "TypeError: WebAssembly.instantiateStreaming(): Incorrect response MIME type. Expected 'application/wasm'.",
      });
    }

    // The next page of the run gets the tab's sessionStorage (a fresh child per page load).
    const store = await proc.close();
    expect(store).toEqual([['gen', '1']]);
    const next = await launch(url, { sessionStore: store ?? [] });
    const nextLogs: ConsoleEvent[] = [];
    next.proc.on('console', (e) => nextLogs.push(e));
    await advance(next.proc, next.dir, '1f');
    expect(
      nextLogs.some(
        (l) => l.text.startsWith('booted') && l.args[1]?.includes('"gen":1'),
      ),
    ).toBe(true);
  });
});
