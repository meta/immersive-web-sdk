/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The agent-time HTTP cache for dev-server responses, on disk and shared by every runtime child of a session (each
 * page load is a fresh child, which otherwise fetches the whole module graph again: 2,000+ modules for an IWSDK app).
 * It does what a browser's HTTP cache does for Vite:
 *
 * - a response marked `Cache-Control: immutable` (Vite's versioned `?v=<hash>` dependency URLs) is served without a
 *   request;
 * - any other response with an ETag is revalidated with `If-None-Match`; a 304 serves the stored body.
 *
 * Only plain GETs to the dev server are cached (no request body, no conditional, range or authorization headers,
 * no `no-store`, no cookies, not redirected), up to 32 MB each. Entries are files named by the URL's hash; writes go
 * through a temporary file and a rename, so concurrent children never read a half-written entry. The page sees the
 * same bytes and the same op order either way: only real completion times change.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { HttpRequestInit, HttpResponseHead } from './http.js';

const MAX_ENTRY_BYTES = 32 * 1024 * 1024;

const UNCACHEABLE_REQUEST_HEADERS = new Set([
  'authorization',
  'cookie',
  'if-none-match',
  'if-modified-since',
  'if-match',
  'if-unmodified-since',
  'if-range',
  'range',
]);

export interface HttpCacheEntry {
  url: string;
  head: HttpResponseHead;
  etag: string | null;
  immutable: boolean;
}

export interface HttpCacheStats {
  /** Served from disk without a request (immutable). */
  hits: number;
  /** Revalidated with If-None-Match and answered 304. */
  revalidated: number;
  /** Stored (first fetch, or changed). */
  stored: number;
}

export class HttpCache {
  readonly stats: HttpCacheStats = { hits: 0, revalidated: 0, stored: 0 };

  /**
   * `dir`: this session's entries. `sharedDir` (optional): entries the dev server marked `immutable`, kept across
   * sessions (their URL changes whenever their content does: Vite's `?v=<hash>` dependencies), so a new `dev up`
   * starts with them.
   */
  constructor(
    readonly dir: string,
    readonly sharedDir: string | null = null,
  ) {
    fs.mkdirSync(dir, { recursive: true });
    if (sharedDir) {
      fs.mkdirSync(sharedDir, { recursive: true });
    }
  }

  /** Whether a request may use the cache at all. */
  static eligible(init: HttpRequestInit): boolean {
    const method = (init.method ?? 'GET').toUpperCase();
    if (method !== 'GET' || (init.body && init.body.byteLength > 0)) {
      return false;
    }
    if (init.redirect && init.redirect !== 'follow') {
      return false;
    }
    for (const [name, value] of init.headers ?? []) {
      const key = name.toLowerCase();
      if (UNCACHEABLE_REQUEST_HEADERS.has(key)) {
        return false;
      }
      if (
        (key === 'cache-control' || key === 'pragma') &&
        /no-store|no-cache/i.test(value)
      ) {
        return false;
      }
    }
    return true;
  }

  async lookup(
    url: string,
  ): Promise<{ entry: HttpCacheEntry; body: Buffer } | null> {
    const own = this.read(this.base(url), url);
    if (own || !this.sharedDir) {
      return own;
    }
    const shared = this.read(this.base(url, this.sharedDir), url);
    return shared?.entry.immutable ? shared : null;
  }

  private read(
    base: string,
    url: string,
  ): { entry: HttpCacheEntry; body: Buffer } | null {
    try {
      // Synchronous reads: a page load reads thousands of small entries, and a thread-pool round trip each costs
      // more than the read.
      const entry = JSON.parse(
        fs.readFileSync(`${base}.json`, 'utf8'),
      ) as HttpCacheEntry;
      if (entry.url !== url) {
        return null;
      }
      const body = fs.readFileSync(`${base}.body`);
      return { entry, body };
    } catch {
      return null;
    }
  }

  /** Stores a 200 response when it is cacheable; returns whether it did. */
  async store(
    url: string,
    head: HttpResponseHead,
    body: Buffer,
  ): Promise<boolean> {
    const entry = HttpCache.entryFor(url, head, body.byteLength);
    if (!entry) {
      return false;
    }
    const base =
      entry.immutable && this.sharedDir
        ? this.base(url, this.sharedDir)
        : this.base(url);
    const tmp = `${base}.${process.pid}.${Math.random().toString(36).slice(2)}`;
    try {
      // Body first: an entry's JSON names a body that is already complete.
      await fs.promises.writeFile(`${tmp}.body`, body);
      await fs.promises.rename(`${tmp}.body`, `${base}.body`);
      await fs.promises.writeFile(`${tmp}.json`, JSON.stringify(entry));
      await fs.promises.rename(`${tmp}.json`, `${base}.json`);
      this.stats.stored++;
      return true;
    } catch {
      await fs.promises.rm(`${tmp}.body`, { force: true }).catch(() => {});
      await fs.promises.rm(`${tmp}.json`, { force: true }).catch(() => {});
      return false;
    }
  }

  /** The entry to keep for a response, or null when it must not be cached. */
  static entryFor(
    url: string,
    head: HttpResponseHead,
    bytes: number,
  ): HttpCacheEntry | null {
    if (head.status !== 200 || head.redirected || bytes > MAX_ENTRY_BYTES) {
      return null;
    }
    const header = (name: string) =>
      head.headers.find(([n]) => n === name)?.[1] ?? null;
    if (header('set-cookie') != null) {
      return null;
    }
    const cacheControl = header('cache-control') ?? '';
    if (/no-store/i.test(cacheControl)) {
      return null;
    }
    const etag = header('etag');
    const immutable = /\bimmutable\b/i.test(cacheControl);
    if (!etag && !immutable) {
      return null;
    }
    return { url, head, etag, immutable };
  }

  private base(url: string, dir = this.dir): string {
    return path.join(
      dir,
      createHash('sha256').update(url).digest('hex').slice(0, 40),
    );
  }
}
