/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// The page loads only from the dev server. Each way to load something is tried against a second server, directly and
// through a redirect from the dev server; that server must never see a connection. Needs the addon.
import http from 'node:http';
import net from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { WebSocketServer } from 'ws';
import type { NodeRuntimeProcess } from '../dist/index.js';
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

const dev = new AppServer();
let other: http.Server;
let otherOrigin = '';
let connections = 0;

beforeAll(async () => {
  await dev.start();
  other = http.createServer((_req, res) => {
    res.setHeader('access-control-allow-origin', '*');
    res.end('globalThis.foreign = true;');
  });
  other.on('connection', () => connections++);
  new WebSocketServer({ server: other });
  await new Promise<void>((resolve) => other.listen(0, '127.0.0.1', resolve));
  otherOrigin = `http://127.0.0.1:${(other.address() as net.AddressInfo).port}`;
});
afterEach(async () => {
  await killAll();
  connections = 0;
});
afterAll(async () => {
  await new Promise<void>((resolve) => other.close(() => resolve()));
  await dev.stop();
});

/** Page code: each function loads `url` one way and resolves with how it ended. */
const LOADERS = `
  const settled = (target, ok, bad) => new Promise((resolve) => {
    target.addEventListener(ok, () => resolve('loaded'));
    target.addEventListener(bad, () => resolve('error'));
  });
  const inWorker = (code) => {
    const worker = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
    return new Promise((resolve) => { worker.onmessage = (e) => resolve(e.data); });
  };
  globalThis.loaders = {
    fetch: (url) => fetch(url).then(() => 'loaded', (e) => e.name),
    xhr: (url) => {
      const request = new XMLHttpRequest();
      request.open('GET', url);
      const end = settled(request, 'load', 'error');
      request.send();
      return end;
    },
    image: (url) => {
      const image = new Image();
      const end = settled(image, 'load', 'error');
      image.src = url;
      return end;
    },
    script: (url) => {
      const script = document.createElement('script');
      const end = settled(script, 'load', 'error');
      script.src = url;
      document.body.appendChild(script);
      return end;
    },
    module: (url) => import(url).then(() => 'loaded', (e) => e.name),
    worker: (url) => {
      try {
        const worker = new Worker(url);
        return new Promise((resolve) => { worker.onerror = () => resolve('error'); });
      } catch (e) { return e.name; }
    },
    importScripts: (url) => inWorker(
      'try { importScripts(' + JSON.stringify(url) + '); postMessage("loaded"); } catch (e) { postMessage(e.name); }'),
    workerFetch: (url) => inWorker(
      'fetch(' + JSON.stringify(url) + ').then(() => postMessage("loaded"), (e) => postMessage(e.name));'),
    syncXhr: (url) => inWorker(
      'const r = new XMLHttpRequest(); r.open("GET", ' + JSON.stringify(url) + ', false);' +
      'try { r.send(); postMessage("loaded"); } catch (e) { postMessage(e.name); }'),
    webSocket: (url) => {
      const socket = new WebSocket(url.replace(/^http/, 'ws'));
      return new Promise((resolve) => {
        socket.onopen = () => resolve('loaded');
        socket.onclose = () => resolve('error');
      });
    },
  };
  globalThis.results = {};
  globalThis.load = (kind, url) => {
    results[kind] = null;
    Promise.resolve(loaders[kind](url)).then((end) => { results[kind] = end; }, (e) => { results[kind] = e.name; });
  };`;

const ENDS: Record<string, string> = {
  fetch: 'TypeError',
  xhr: 'error',
  image: 'error',
  script: 'error',
  module: 'TypeError',
  importScripts: 'NetworkError',
  workerFetch: 'TypeError',
  syncXhr: 'NetworkError',
  webSocket: 'error',
};

async function load(
  proc: NodeRuntimeProcess,
  dir: string,
  kind: string,
  url: string,
): Promise<string> {
  await evaluate(proc, '([kind, url]) => load(kind, url)', [kind, url]);
  await advance(proc, dir, '1s');
  return evaluate<string>(proc, '(kind) => results[kind]', kind);
}

const lines = (proc: NodeRuntimeProcess) => {
  const out: Array<{ level: string; text: string }> = [];
  proc.on('console', ({ level, text }) => out.push({ level, text }));
  return out;
};

const skippedLine = () =>
  `Skipped ${otherOrigin}: the Node runtime loads only from your dev server. To use its files, run the app in browser mode or put copies in public/. Guide: https://iwsdk.dev/ai/node-runtime#other-websites`;

describe.skipIf(skip)(
  `the page loads only from the dev server${skipTitle}`,
  () => {
    for (const [kind, end] of Object.entries(ENDS)) {
      it(`${kind}: another site is refused, directly and after a redirect; the dev server is not`, async () => {
        const url = dev.app(`sites-${kind}`, {
          '': PAGE,
          'main.js': LOADERS,
          'here.js': 'globalThis.here = true;',
          moved: (_req, res) => {
            res.statusCode = 302;
            res.setHeader('location', `${otherOrigin}/x.js`);
            res.end();
          },
        });
        const { proc, dir } = await launch(url);
        const log = lines(proc);
        expect(await load(proc, dir, kind, `${otherOrigin}/x.js`)).toBe(end);
        expect(await load(proc, dir, kind, `${url}moved`)).toBe(end);
        expect(connections).toBe(0);
        expect(
          await evaluate(proc, '() => globalThis.foreign'),
        ).toBeUndefined();
        // One line for the site, a warning; nothing about it is an error.
        expect(log.filter(({ text }) => text.includes(otherOrigin))).toEqual([
          { level: 'warn', text: skippedLine() },
        ]);
        expect(log.filter(({ level }) => level === 'error')).toEqual(
          // An upgrade the dev server answers with a redirect is a failed connection to the dev server.
          kind === 'webSocket' ? [expect.anything()] : [],
        );
        if (kind !== 'webSocket' && kind !== 'image') {
          expect(await load(proc, dir, kind, `${url}here.js`)).toBe('loaded');
        }
      });
    }

    it('a worker script from another site is a SecurityError, and a redirected one does not run', async () => {
      const url = dev.app('sites-worker', {
        '': PAGE,
        'main.js': LOADERS,
        moved: (_req, res) => {
          res.statusCode = 302;
          res.setHeader('location', `${otherOrigin}/x.js`);
          res.end();
        },
      });
      const { proc, dir } = await launch(url);
      expect(await load(proc, dir, 'worker', `${otherOrigin}/x.js`)).toBe(
        'SecurityError',
      );
      expect(await load(proc, dir, 'worker', `${url}moved`)).toBe('error');
      expect(connections).toBe(0);
    });

    it('a static import from another site stops the module, and the page loads without it', async () => {
      const url = dev.app('sites-static', {
        '': `<!doctype html><script type="module" src="./main.js"></script>
        <script type="module">globalThis.second = true;</script>`,
        'main.js': `import '${otherOrigin}/x.js'; globalThis.first = true;`,
      });
      const { proc } = await launch(url, { boot: 'none' }).catch(() => ({
        proc: null,
      }));
      expect(connections).toBe(0);
      if (proc) {
        expect(await evaluate(proc, '() => globalThis.first')).toBeUndefined();
      }
    });

    it('the page cannot navigate to another site: it stays, with one line', async () => {
      const url = dev.app('sites-navigate', {
        '': PAGE,
        'main.js': 'globalThis.alive = true;',
      });
      const { proc, dir } = await launch(url);
      const log = lines(proc);
      await evaluate(
        proc,
        '(to) => { location.href = to; }',
        `${otherOrigin}/`,
      );
      const segment = await advance(proc, dir, '10f');
      expect(segment.stop).toMatchObject({ reason: 'duration' });
      expect(await evaluate(proc, '() => [alive, location.href]')).toEqual([
        true,
        url,
      ]);
      expect(connections).toBe(0);
      expect(log).toEqual([{ level: 'warn', text: skippedLine() }]);
    });

    it('does not open a page from another site, asked for directly or by a redirect', async () => {
      await expect(
        launch(`${otherOrigin}/`, { devServer: dev.origin }),
      ).rejects.toThrow(/loads only from your dev server/);
      const url = dev.app('sites-document', {
        '': (_req, res) => {
          res.statusCode = 302;
          res.setHeader('location', `${otherOrigin}/`);
          res.end();
        },
      });
      await expect(launch(url)).rejects.toThrow(
        /loads only from your dev server/,
      );
      expect(connections).toBe(0);
    });
  },
);
