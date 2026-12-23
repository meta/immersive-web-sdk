/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Agent time, end to end: ordered host work (the barrier, waves, 64 KiB chunks, external mode, module loads) and
// workers (serialized rounds, worker timers on virtual time, nested workers, a spinning worker).
// Skipped when the Node runtime is unsupported here.
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from 'vitest';
import {
  advance,
  AppServer,
  evaluate,
  killAll,
  launch,
  PAGE,
  skip,
  skipTitle,
} from './agent-clock-harness.js';

const server = new AppServer();
beforeAll(async () => {
  await server.start();
});
afterEach(() => killAll());
afterAll(async () => {
  await server.stop();
});

/** Answers after a random 0-80 ms, so completion order on the wire differs from run to run. */
const randomDelay =
  (body: (url: URL) => string) =>
  (
    req: import('node:http').IncomingMessage,
    res: import('node:http').ServerResponse,
  ) => {
    const url = new URL(req.url ?? '/', 'http://x');
    setTimeout(() => {
      res.setHeader('content-type', 'text/javascript');
      res.end(body(url));
    }, Math.random() * 80);
  };

describe.skipIf(skip)(`agent time: ops and the barrier${skipTitle}`, () => {
  it('delivers fetch completions in creation order, whatever the server latency', async () => {
    const url = server.app('fetch-order', {
      '': PAGE,
      'main.js': `globalThis.log = [];
        for (let i = 0; i < 12; i++) {
          fetch('./slow?i=' + i).then((r) => { log.push('head' + i); return r.text(); }).then((t) => log.push('body' + t));
        }
        globalThis.later = () => {
          for (let i = 12; i < 20; i++) fetch('./slow?i=' + i).then((r) => r.text()).then((t) => log.push('late' + t + '@' + performance.now()));
          setTimeout(() => log.push('timer@' + performance.now()), 0);
        };`,
      slow: randomDelay((u) => u.searchParams.get('i')!),
    });
    const runs: string[][] = [];
    for (let run = 0; run < 3; run++) {
      const { proc, dir } = await launch(url);
      // The boot delivered the 12 page-load fetches before ready.
      const atBoot = await evaluate<string[]>(proc, '() => [...log]');
      await evaluate(proc, '() => later()');
      await advance(proc, dir, '2f');
      runs.push([
        ...atBoot,
        '|',
        ...(await evaluate<string[]>(proc, '() => log')),
      ]);
      await proc.close();
    }
    // Each op's parts (head, body, end) are delivered in turn, ops in creation order.
    expect(runs[0]!.slice(0, 25)).toEqual([
      ...Array.from({ length: 12 }, (_, i) => [`head${i}`, `body${i}`]).flat(),
      '|',
    ]);
    // Fetches a command started are delivered in its settle (time 0), before the frame's timer.
    expect(runs[0]!.slice(-9)).toEqual([
      ...Array.from({ length: 8 }, (_, i) => `late${12 + i}@0`),
      'timer@0',
    ]);
    expect(runs[1]).toEqual(runs[0]);
    expect(runs[2]).toEqual(runs[0]);
  });

  it('delivers a large body in 64 KiB chunks; an unread body does not block', async () => {
    const big = Buffer.alloc(200 * 1024 + 123, 7);
    const url = server.app('chunks', {
      '': PAGE,
      'main.js': `globalThis.read = async () => {
          const res = await fetch('./big');
          const reader = res.body.getReader();
          const sizes = [];
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            sizes.push(value.byteLength);
          }
          return sizes;
        };
        globalThis.unread = () => fetch('./big').then((r) => { globalThis.unreadStatus = r.status; });`,
      big: (_req, res) => {
        res.setHeader('content-type', 'application/octet-stream');
        // Written in odd pieces: the page must still see 64 KiB chunks.
        let offset = 0;
        const write = () => {
          if (offset >= big.byteLength) {
            res.end();
            return;
          }
          const piece = big.subarray(offset, offset + 10_000);
          offset += piece.byteLength;
          res.write(piece);
          setImmediate(write);
        };
        write();
      },
    });
    const { proc, dir } = await launch(url);
    expect(await evaluate(proc, '() => read()')).toEqual([
      65536, 65536, 65536, 8315,
    ]);
    await evaluate(proc, '() => unread()');
    expect(await evaluate(proc, '() => unreadStatus')).toBe(200);
    const r = await advance(proc, dir, '30f', { wallBudgetMs: 20_000 });
    expect(r.stop).toMatchObject({ reason: 'duration', frame: 30 });
    expect(r.cost.wallMs).toBeLessThan(10_000);
  });

  it('a dev-server stream that never ends does not stall the advance (external mode, noted)', async () => {
    const streams: import('node:http').ServerResponse[] = [];
    const url = server.app('stream', {
      '': PAGE,
      'main.js': `globalThis.got = [];
        globalThis.openStream = async () => {
          const res = await fetch('./forever');
          const reader = res.body.getReader();
          (async () => { for (;;) { const { done, value } = await reader.read(); if (done) break; got.push(value.byteLength); } })();
          return res.status;
        };`,
      // Sends its head and a first piece, then nothing, and never ends.
      forever: (_req, res) => {
        streams.push(res);
        res.setHeader('content-type', 'application/octet-stream');
        res.write('start');
      },
    });
    const { proc, dir } = await launch(url);
    const started = performance.now();
    expect(await evaluate(proc, '() => openStream()')).toBe(200);
    const r = await advance(proc, dir, '1s', { wallBudgetMs: 30_000 });
    expect(r.stop).toMatchObject({ reason: 'duration', frame: 60 });
    expect(performance.now() - started).toBeLessThan(15_000);
    expect(
      r.notes.some((n) => /kept streaming without finishing/.test(n)),
    ).toBe(true);
    // In external mode the bytes received so far are delivered.
    expect(await evaluate(proc, '() => got')).toEqual([5]);
    for (const res of streams) {
      res.destroy();
    }
  });

  it('an event stream with a heartbeat does not stall the advance (external mode, noted)', async () => {
    // The runtime's platform has no EventSource (an @iwer/native prelude gap); apps and polyfills read event streams
    // with fetch, as here.
    const streams: import('node:http').ServerResponse[] = [];
    const url = server.app('sse', {
      '': PAGE,
      'main.js': `globalThis.got = [];
        globalThis.hasEventSource = typeof EventSource;
        globalThis.openSse = async () => {
          const res = await fetch('./events', { headers: { accept: 'text/event-stream' } });
          const reader = res.body.getReader();
          const text = new TextDecoder();
          (async () => {
            for (;;) {
              const { done, value } = await reader.read();
              if (done) break;
              for (const line of text.decode(value, { stream: true }).split('\\n')) if (line.startsWith('data: ')) got.push(line.slice(6));
            }
          })();
          return res.headers.get('content-type');
        };`,
      // An event, then a comment line every 300 ms, forever.
      events: (_req, res) => {
        streams.push(res);
        res.setHeader('content-type', 'text/event-stream');
        res.write('data: hello\n\n');
        const timer = setInterval(() => res.write(': ping\n\n'), 300);
        res.on('close', () => clearInterval(timer));
      },
    });
    const { proc, dir } = await launch(url);
    const started = performance.now();
    expect(await evaluate(proc, '() => openSse()')).toBe('text/event-stream');
    const r = await advance(proc, dir, '1s', { wallBudgetMs: 30_000 });
    expect(r.stop).toMatchObject({ reason: 'duration', frame: 60 });
    expect(performance.now() - started).toBeLessThan(10_000);
    expect(r.notes.some((n) => /event stream/.test(n))).toBe(true);
    expect(await evaluate(proc, '() => got')).toEqual(['hello']);
    for (const res of streams) {
      res.destroy();
    }
  });

  it('keeps what the page wrote to localStorage just before it closed', async () => {
    const url = server.app('storage-at-close', { '': PAGE, 'main.js': '' });
    const first = await launch(url);
    await evaluate(first.proc, "() => localStorage.setItem('score', '42')");
    await first.proc.close();
    const second = await launch(url, { storageDir: first.dir });
    expect(
      await evaluate(second.proc, "() => localStorage.getItem('score')"),
    ).toBe('42');
  });

  it('resolves dynamic imports in page order; a module awaiting a timer at top level finishes the boot', async () => {
    const url = server.app('modules', {
      '': PAGE,
      'main.js': `globalThis.log = [];
        log.push('main@' + performance.now());
        await new Promise((resolve) => setTimeout(resolve, 500));
        log.push('main-after-tla@' + performance.now());
        globalThis.importAll = () => Promise.all(
          ['a', 'b', 'c', 'd', 'e'].map((n) => import('./mod.js?n=' + n).then((m) => log.push('then-' + m.name)))
        );
        addEventListener('load', () => log.push('load@' + performance.now()));`,
      'mod.js': randomDelay(
        (u) =>
          `export const name = ${JSON.stringify(u.searchParams.get('n'))}; globalThis.log.push('eval-' + name);`,
      ),
    });
    const runs: string[][] = [];
    for (let run = 0; run < 3; run++) {
      const { proc, boot } = await launch(url);
      // The boot ran frames until the top-level await's timer (500 ms = frame 30) let the load finish.
      expect(boot.ready).toBe(true);
      expect(boot.stop.frame).toBe(30);
      await evaluate(proc, '() => importAll()');
      runs.push(await evaluate<string[]>(proc, '() => log'));
      await proc.close();
    }
    expect(runs[0]).toEqual([
      'main@0',
      'main-after-tla@500',
      'load@500',
      ...['a', 'b', 'c', 'd', 'e'].flatMap((n) => [`eval-${n}`, `then-${n}`]),
    ]);
    expect(runs[1]).toEqual(runs[0]);
    expect(runs[2]).toEqual(runs[0]);
  });
});

describe.skipIf(skip)(`agent time: workers${skipTitle}`, () => {
  const workerApp = () =>
    server.app('workers', {
      '': PAGE,
      'main.js': `globalThis.log = [];
        const at = (tag) => log.push(tag + '@' + Math.round(performance.now() * 1000) / 1000);
        // Page <-> module worker ping-pong.
        const w = new Worker(new URL('./echo.js', import.meta.url), { type: 'module' });
        let pings = 0;
        w.onmessage = (e) => {
          at('page<-' + e.data);
          if (++pings < 10) w.postMessage(pings);
        };
        globalThis.startPing = () => w.postMessage(0);
        // Two workers ping-pong through a MessageChannel, then report to the page.
        const a = new Worker(new URL('./peer.js', import.meta.url), { type: 'module', name: 'A' });
        const b = new Worker(new URL('./peer.js', import.meta.url), { type: 'module', name: 'B' });
        a.onmessage = b.onmessage = (e) => at('peer:' + e.data);
        globalThis.startPeers = () => {
          const ch = new MessageChannel();
          a.postMessage({ port: ch.port1, serve: true }, [ch.port1]);
          b.postMessage({ port: ch.port2, serve: false }, [ch.port2]);
        };
        // Worker timers on virtual time, and a nested worker.
        const t = new Worker(new URL('./timers.js', import.meta.url), { type: 'module' });
        t.onmessage = (e) => at('timers:' + e.data);
        globalThis.startTimers = () => t.postMessage('go');`,
      'echo.js': `self.onmessage = (e) => {
          setTimeout(() => self.postMessage(e.data * 10 + ':' + Math.round(performance.now() * 1000) / 1000), 5);
        };`,
      'peer.js': `self.onmessage = (e) => {
          const port = e.data.port;
          let n = 0;
          port.onmessage = (m) => {
            n++;
            if (m.data >= 20) { self.postMessage(self.name + ' done ' + m.data + ' after ' + n); return; }
            port.postMessage(m.data + 1);
          };
          if (!e.data.serve) port.postMessage(0);
        };`,
      'timers.js': `self.onmessage = () => {
          const t0 = performance.now();
          setTimeout(() => self.postMessage('250 -> ' + (performance.now() - t0)), 250);
          let k = 0;
          const iv = setInterval(() => { if (++k === 3) { clearInterval(iv); self.postMessage('interval x3 -> ' + (performance.now() - t0)); } }, 100);
          const inner = new Worker(new URL('./inner.js', import.meta.url), { type: 'module' });
          inner.onmessage = (e) => self.postMessage('inner ' + e.data);
          inner.postMessage(t0);
        };`,
      'inner.js': `self.onmessage = (e) => {
          setTimeout(() => self.postMessage('slept ' + (performance.now() - e.data) + ' r=' + Math.random().toFixed(6)), 400);
        };`,
    });

  it('ping-pongs page <-> worker and worker <-> worker; worker timers and nested workers run on virtual time', async () => {
    const url = workerApp();
    const runs: string[][] = [];
    for (let run = 0; run < 2; run++) {
      const { proc, dir } = await launch(url);
      await evaluate(
        proc,
        '() => { startPing(); startPeers(); startTimers(); }',
      );
      const r = await advance(proc, dir, '1s', { wallBudgetMs: 60_000 });
      expect(r.stop).toMatchObject({ reason: 'duration', frame: 60 });
      runs.push(await evaluate<string[]>(proc, '() => log'));
      await proc.close();
    }
    const log = runs[0]!;
    // Each echo takes a 5 ms worker timer: replies at 5, 10, ... 50 ms of virtual time.
    expect(log.filter((l) => l.startsWith('page<-'))).toEqual(
      Array.from(
        { length: 10 },
        (_, i) => `page<-${i * 10}:${(i + 1) * 5}@${(i + 1) * 5}`,
      ),
    );
    expect(log.filter((l) => l.startsWith('peer:'))).toEqual([
      'peer:A done 20 after 11@0',
    ]);
    expect(log.filter((l) => l.startsWith('timers:'))).toEqual([
      'timers:250 -> 250@250',
      'timers:interval x3 -> 300@300',
      expect.stringMatching(/^timers:inner slept 400 r=0\.\d{6}@400$/),
    ]);
    expect(runs[1]).toEqual(runs[0]);
  });

  it('a worker that spins forever ends the advance as stalled', async () => {
    const url = server.app('spin-worker', {
      '': PAGE,
      'main.js': `const w = new Worker(new URL('./spin.js', import.meta.url), { type: 'module' });
        globalThis.spin = () => { setTimeout(() => w.postMessage('spin'), 100); return 'armed'; };`,
      'spin.js': `self.onmessage = () => { for (;;) {} };`,
    });
    const { proc, dir } = await launch(url);
    expect(await evaluate(proc, '() => spin()')).toBe('armed');
    const started = performance.now();
    const r = await advance(proc, dir, '1s', {
      wallBudgetMs: 5_000,
      timeoutMs: 100_000,
    });
    expect(r.stop.reason).toBe('stalled');
    // Named: "worker 2 /spin-worker/spin.js: a round did not finish …".
    expect(r.stop.detail).toMatch(
      /^worker \d+ \/spin-worker\/spin\.js: a round did not finish \(round \d+, started at app time \d+ ms/,
    );
    // No JS stack can be taken from another thread: the stack text names the worker, its script and the round.
    expect(r.stop.stack).toMatch(
      /^no JS stack: worker \d+ \(http:\/\/127\.0\.0\.1:\d+\/spin-worker\/spin\.js\) is still running round \d+, started at app time \d+ ms/,
    );
    // The stuck-frame rule applied to the worker: 10 s after the 5 s wall budget, at least 15 s into the round.
    const elapsed = performance.now() - started;
    expect(elapsed).toBeGreaterThan(14_000);
    expect(elapsed).toBeLessThan(25_000);
    // The spin started at 100 ms, in the interval of frame 6, which never finished: frozen at frame 5.
    expect(r.to.frame).toBe(5);
  }, 120_000);
});

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

describe.skipIf(skip)(`agent time: chaos${skipTitle}`, () => {
  // Chaos mode (IWSDK_CLOCK_CHAOS, child/clock.ts) delays every host completion by a seeded random real time and
  // forces garbage collections at settles; with server latency random too, the page must see the same run.
  it('a run is the same with and without chaos: fetches, module loads, image decodes, workers, timers', async () => {
    const url = server.app('chaos', {
      '': PAGE,
      'main.js': `globalThis.log = [];
        const at = (tag) => log.push(tag + '@' + Math.round(performance.now() * 1000) / 1000);
        for (let i = 0; i < 8; i++) fetch('./slow?i=' + i).then((r) => r.text()).then((t) => at('fetch' + t));
        for (const m of ['m1', 'm2', 'm3']) import('./' + m + '.js').then((mod) => at('import' + mod.name));
        const img = new Image();
        img.onload = () => at('img' + img.width);
        img.src = './a.png';
        fetch('./a.png').then((r) => r.blob()).then((b) => createImageBitmap(b)).then((bm) => at('bitmap' + bm.width));
        const w = new Worker(new URL('./echo.js', import.meta.url), { type: 'module' });
        let n = 0;
        w.onmessage = (e) => { at('worker' + e.data); if (++n < 6) w.postMessage(n); };
        w.postMessage(0);
        for (const ms of [0, 5, 16, 40, 100, 250]) setTimeout(() => at('timer' + ms), ms);
        globalThis.later = () => {
          for (let i = 8; i < 12; i++) fetch('./slow?i=' + i).then((r) => r.text()).then((t) => at('late' + t));
          import('./m4.js').then((mod) => at('import' + mod.name));
        };`,
      'echo.js': `onmessage = (e) => { fetch('./slow?i=w' + e.data).then((r) => r.text()).then((t) => postMessage(t)); };`,
      'm1.js': randomDelay(() => 'export const name = "m1";'),
      'm2.js': randomDelay(() => 'export const name = "m2";'),
      'm3.js': randomDelay(() => 'export const name = "m3";'),
      'm4.js': randomDelay(() => 'export const name = "m4";'),
      'a.png': ['image/png', PNG_1X1],
      slow: randomDelay((u) => u.searchParams.get('i')!),
    });
    const runs: string[][] = [];
    for (const chaos of [undefined, '1', '7:40', '23:5']) {
      const { proc, dir, boot } = await launch(url, {
        ...(chaos ? { env: { IWSDK_CLOCK_CHAOS: chaos } } : {}),
      });
      expect(boot.errors).toEqual([]);
      await advance(proc, dir, '1s');
      await evaluate(proc, '() => later()');
      await advance(proc, dir, '1s');
      runs.push(await evaluate<string[]>(proc, '() => [...log]'));
      await killAll();
    }
    expect(runs[0]).toEqual(
      expect.arrayContaining([
        'img1@0',
        'bitmap1@0',
        'workerw5@0',
        'importm4@1000',
      ]),
    );
    expect(runs[0]!.length).toBe(8 + 3 + 2 + 6 + 6 + 4 + 1);
    for (const run of runs.slice(1)) {
      expect(run).toEqual(runs[0]);
    }
  }, 120_000);
});

describe.skipIf(skip)(`agent time: reads between advances${skipTitle}`, () => {
  it('reads between advances (evaluations, status, captures) do not change the run', async () => {
    const url = server.app('interleaved', {
      '': PAGE,
      'main.js': `globalThis.log = [];
        let x = 0, v = 1;
        function frame(t) {
          v += (Math.random() - 0.5) * 0.1;
          x += v / 60;
          if (Math.round(t) % 250 < 17) fetch('./slow?i=' + Math.round(t)).then((r) => r.text()).then((s) => log.push('f' + s + '@' + performance.now()));
          log.push(x.toFixed(6));
          requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
        setInterval(() => log.push('tick@' + performance.now()), 100);`,
      slow: randomDelay((u) => u.searchParams.get('i')!),
    });
    // A: reads between two advances.
    const a = await launch(url);
    await advance(a.proc, a.dir, '60f');
    for (let i = 0; i < 5; i++) {
      await evaluate(
        a.proc,
        '() => [log.length, performance.now(), log.at(-1)]',
      );
      await a.proc.request('clockStatus', undefined, 5000);
    }
    // A no-op advance at the current frame that writes an image.
    await advance(a.proc, a.dir, '@60f', { capture: { mode: 'last' } });
    await advance(a.proc, a.dir, '60f');
    const withReads = await evaluate<string[]>(a.proc, '() => [...log]');
    await killAll();
    // B: one advance of the same length.
    const b = await launch(url);
    await advance(b.proc, b.dir, '120f');
    const straight = await evaluate<string[]>(b.proc, '() => [...log]');
    expect(withReads.length).toBeGreaterThan(120);
    expect(withReads).toEqual(straight);
  });

  it('a worker that uses synchronous XHR runs the same on every run', async () => {
    const url = server.app('worker-sync-xhr', {
      '': PAGE,
      'main.js': `globalThis.log = [];
        const w = new Worker(new URL('./w.js', import.meta.url));
        w.onmessage = (e) => log.push(e.data + '@' + performance.now());
        setTimeout(() => w.postMessage('go'), 50);`,
      'w.js': `onmessage = () => {
          for (let i = 0; i < 4; i++) {
            const xhr = new XMLHttpRequest();
            xhr.open('GET', './slow?i=' + i, false);
            xhr.send();
            postMessage('sync' + xhr.responseText);
          }
        };`,
      slow: randomDelay((u) => u.searchParams.get('i')!),
    });
    const runs: string[][] = [];
    for (let run = 0; run < 2; run++) {
      const { proc, dir } = await launch(url);
      await advance(proc, dir, '1s');
      runs.push(await evaluate<string[]>(proc, '() => [...log]'));
      await killAll();
    }
    expect(runs[0]!.map((e) => e.split('@')[0])).toEqual([
      'sync0',
      'sync1',
      'sync2',
      'sync3',
    ]);
    expect(runs[1]).toEqual(runs[0]);
  });
});

describe.skipIf(skip)(`agent time: the session HTTP cache${skipTitle}`, () => {
  it('a second page load serves immutable modules from disk, revalidates the rest, and runs the same', async () => {
    const hits: string[] = [];
    const served =
      (body: string, headers: Record<string, string>) =>
      (
        req: import('node:http').IncomingMessage,
        res: import('node:http').ServerResponse,
      ) => {
        const etag = headers.etag;
        hits.push(
          `${new URL(req.url ?? '/', 'http://x').pathname}${req.headers['if-none-match'] ? ' (revalidate)' : ''}`,
        );
        if (etag && req.headers['if-none-match'] === etag) {
          res.statusCode = 304;
          res.end();
          return;
        }
        res.setHeader('content-type', 'text/javascript');
        for (const [name, value] of Object.entries(headers)) {
          res.setHeader(name, value);
        }
        // Random latency, so cached and network completions interleave differently.
        setTimeout(() => res.end(body), Math.random() * 40);
      };
    const url = server.app('http-cache', {
      '': PAGE,
      'main.js': served(
        `import { dep } from './dep.js'; import { app } from './app.js';
        globalThis.log = [dep, app];
        setTimeout(() => import('./late.js').then((m) => log.push(m.late + '@' + performance.now())), 30);
        fetch('./data.json').then((r) => r.text()).then((t) => log.push(t + '@' + performance.now()));`,
        { etag: '"main-1"' },
      ),
      'dep.js': served('export const dep = "dep";', {
        'cache-control': 'max-age=31536000,immutable',
      }),
      'app.js': served('export const app = "app";', { etag: '"app-1"' }),
      'late.js': served('export const late = "late";', {
        'cache-control': 'max-age=31536000,immutable',
      }),
      'data.json': served('{"d":1}', { etag: '"data-1"' }),
    });
    const httpCacheDir = mkdtempSync(path.join(tmpdir(), 'iwsdk-http-cache-'));
    onTestFinished(() =>
      rmSync(httpCacheDir, { recursive: true, force: true }),
    );
    const logs: string[][] = [];
    for (let load = 0; load < 2; load++) {
      hits.length = 0;
      const { proc, dir } = await launch(url, { httpCacheDir });
      await advance(proc, dir, '500ms');
      logs.push(await evaluate<string[]>(proc, '() => [...log]'));
      if (load === 0) {
        expect(hits.filter((h) => h.includes('revalidate'))).toEqual([]);
        expect(hits).toEqual(expect.arrayContaining(['/http-cache/dep.js']));
        // Entries are written in the background: killed before that, the page would have to fetch late.js again.
        await vi.waitFor(() =>
          expect(
            readdirSync(httpCacheDir).filter((f) => /^[^.]+\.json$/.test(f)),
          ).toHaveLength(5),
        );
      } else {
        // Immutable: no request at all. ETag: a revalidation answered 304.
        expect(hits).not.toContain('/http-cache/dep.js');
        expect(hits).not.toContain('/http-cache/late.js');
        expect(hits).toEqual(
          expect.arrayContaining([
            '/http-cache/main.js (revalidate)',
            '/http-cache/app.js (revalidate)',
            '/http-cache/data.json (revalidate)',
          ]),
        );
      }
      await killAll();
    }
    expect(logs[0]).toHaveLength(4);
    expect(logs[1]).toEqual(logs[0]);
  });
});
