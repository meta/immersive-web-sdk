/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEV_SERVER_MAX_SOCKETS, HttpClient } from '../src/child/http.js';

let server: http.Server;
let origin = '';
const hits = new Map<string, number>();
let open = 0;
let maxOpen = 0;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const pathname = new URL(req.url ?? '/', 'http://x').pathname;
    const n = (hits.get(pathname) ?? 0) + 1;
    hits.set(pathname, n);
    // The first attempt at a /flaky path has its connection reset before any response.
    if (pathname.startsWith('/flaky') && n === 1) {
      req.socket.destroy();
      return;
    }
    if (pathname === '/slow') {
      setTimeout(() => res.end('slow'), 20);
      return;
    }
    res.end(`ok ${pathname}`);
  });
  server.on('connection', (socket) => {
    maxOpen = Math.max(maxOpen, ++open);
    socket.once('close', () => open--);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe('HttpClient (dev server)', () => {
  it('retries an idempotent GET whose connection was reset', async () => {
    const client = new HttpClient(origin);
    try {
      const { head, bytes } = await client.fetchBytes(`${origin}/flaky-get`);
      expect(head.status).toBe(200);
      expect(bytes.toString()).toBe('ok /flaky-get');
      expect(hits.get('/flaky-get')).toBe(2);
      expect(client.retries).toBe(1);
    } finally {
      client.close();
    }
  });

  it('does not retry a POST', async () => {
    const client = new HttpClient(origin);
    try {
      await expect(
        client.fetchBytes(`${origin}/flaky-post`, {
          method: 'POST',
          body: new Uint8Array([1]),
        }),
      ).rejects.toMatchObject({ kind: 'network' });
      expect(hits.get('/flaky-post')).toBe(1);
    } finally {
      client.close();
    }
  });

  it(`holds at most ${DEV_SERVER_MAX_SOCKETS} connections to the dev server however many requests are in flight`, async () => {
    const client = new HttpClient(origin);
    maxOpen = 0;
    try {
      const bodies = await Promise.all(
        Array.from({ length: 300 }, () =>
          client.fetchBytes(`${origin}/slow`).then((r) => r.bytes.toString()),
        ),
      );
      expect(bodies.every((b) => b === 'slow')).toBe(true);
      expect(maxOpen).toBeLessThanOrEqual(DEV_SERVER_MAX_SOCKETS + 1);
    } finally {
      client.close();
    }
  });
});

describe('HttpCache across sessions', () => {
  it('keeps immutable entries in the shared directory for the next session, and nothing else', async () => {
    const { HttpCache } = await import('../src/child/http-cache.js');
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const path = await import('node:path');
    const root = mkdtempSync(path.join(tmpdir(), 'iwsdk-http-cache-'));
    try {
      const shared = path.join(root, 'shared');
      const first = new HttpCache(path.join(root, 'a'), shared);
      const head = (cacheControl: string) =>
        ({
          status: 200,
          statusText: 'OK',
          headers: [
            ['cache-control', cacheControl],
            ['etag', '"x"'],
            ['content-type', 'text/javascript'],
          ],
          url: '',
        }) as never;
      const dep =
        'http://127.0.0.1:5173/node_modules/.vite/deps/three.js?v=abc';
      const src = 'http://127.0.0.1:5173/src/index.ts';
      expect(
        await first.store(
          dep,
          head('max-age=31536000,immutable'),
          Buffer.from('dep'),
        ),
      ).toBe(true);
      expect(await first.store(src, head('no-cache'), Buffer.from('src'))).toBe(
        true,
      );
      // A new dev server: its own directory, the same shared one.
      const second = new HttpCache(path.join(root, 'b'), shared);
      expect((await second.lookup(dep))?.body.toString()).toBe('dep');
      expect(await second.lookup(src)).toBeNull();
      // Without the shared directory nothing carries over.
      expect(await new HttpCache(path.join(root, 'c')).lookup(dep)).toBeNull();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
