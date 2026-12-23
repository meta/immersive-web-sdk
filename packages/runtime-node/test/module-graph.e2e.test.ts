/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// A page with a module graph of 1,200 modules (as an icon set gives a real app), loaded 10 times (a fresh child per
// page load, as agent time does). Every load must boot completely, with no failed request, while a runtime never
// holds more than its bounded pool of connections to the dev server (an unbounded pool opened one connection per
// module and overflowed the server's listen backlog). Needs a built @iwer/native-node; skipped with the reason
// otherwise.
import { mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEV_SERVER_MAX_SOCKETS } from '../dist/child/http.js';
import {
  checkNodeRuntimeSupport,
  NodeRuntimeProcess,
  RUN_EPOCH_MS,
  type RequestFailedEvent,
} from '../dist/index.js';

const MODULES = 1200;
const LOADS = 10;

let server: http.Server;
let url = '';
let open = 0;
let maxOpen = 0;
const support = await checkNodeRuntimeSupport();
const skip = !support.supported;

beforeAll(async () => {
  const main = [
    ...Array.from(
      { length: MODULES },
      (_, i) => `import { v as v${i} } from './m/${i}.js';`,
    ),
    `globalThis.sum = ${Array.from({ length: MODULES }, (_, i) => `v${i}`).join(' + ')};`,
  ].join('\n');
  server = http.createServer((req, res) => {
    const pathname = new URL(req.url ?? '/', 'http://x').pathname;
    const module = /^\/m\/(\d+)\.js$/.exec(pathname);
    const send = (type: string, body: string) => {
      res.setHeader('content-type', type);
      res.end(body);
    };
    if (pathname === '/') {
      send(
        'text/html',
        '<!doctype html><html><body><script type="module" src="/main.js"></script></body></html>',
      );
    } else if (pathname === '/main.js') {
      send('text/javascript', main);
    } else if (module) {
      send('text/javascript', `export const v = ${Number(module[1])};`);
    } else {
      res.statusCode = 404;
      res.end();
    }
  });
  server.on('connection', (socket) => {
    maxOpen = Math.max(maxOpen, ++open);
    socket.once('close', () => open--);
  });
  // A small listen backlog, as a loaded dev server effectively has: an unbounded fan-out overflows it.
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', 64, resolve),
  );
  url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

const storageDirs: string[] = [];
/** A runtime's storage directory, removed after this file's tests. */
function storageDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'iwsdk-runtime-node-'));
  storageDirs.push(dir);
  return dir;
}
afterAll(() => {
  for (const dir of storageDirs) {
    rmSync(dir, { recursive: true, force: true });
  }
});

const expected = (MODULES * (MODULES - 1)) / 2;

describe.skipIf(skip)(
  `Node runtime module graph${skip ? ` (skipped: ${support.reason})` : ''}`,
  () => {
    it(`boots a ${MODULES}-module graph on each of ${LOADS} page loads within the connection pool`, async () => {
      const failed: RequestFailedEvent[] = [];
      let ready = 0;
      for (let i = 0; i < LOADS; i++) {
        const dir = storageDir();
        const runtime = await NodeRuntimeProcess.launch({
          url,
          devServer: new URL(url).origin,
          viewport: { width: 64, height: 32 },
          initScripts: [],
          storageDir: dir,
          inspector: false,
          native: support.native!,
          clock: {
            seed: 1,
            dateBaseMs: RUN_EPOCH_MS,
            page: i + 1,
            sessionStore: [],
            boot: 'ready',
            bootBudget: { appMs: 30_000, wallMs: 120_000 },
            captureDir: dir,
            controlPipe: true,
          },
        });
        runtime.on('requestfailed', (e) => failed.push(e));
        try {
          if (
            (await runtime.request('evaluate', {
              functionSource: '() => globalThis.sum ?? null',
            })) === expected
          ) {
            ready++;
          }
        } finally {
          await runtime.close();
        }
      }
      expect(ready).toBe(LOADS);
      expect(failed).toEqual([]);
      // The pool, plus the one-off probe connection of the dev server's address.
      expect(maxOpen).toBeLessThanOrEqual(DEV_SERVER_MAX_SOCKETS + 1);
    }, 600_000);
  },
);
