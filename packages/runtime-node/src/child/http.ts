/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * HTTP for the runtime: every document, script, module and asset load, and the page's own requests. All of them go to
 * the dev server: {@link HttpClient.once} refuses any other origin, for a first request and for each redirect.
 *
 * The dev server is loopback and often serves a self-signed certificate (`@vitejs/plugin-basic-ssl`), which a
 * browser launched for it accepts. So certificate checks are skipped, through an agent that also never goes through
 * an HTTP proxy.
 */
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { Readable } from 'node:stream';
import { HttpCache } from './http-cache.js';

export interface HttpRequestInit {
  method?: string;
  /** name, value pairs */
  headers?: Array<[string, string]>;
  body?: Uint8Array | null;
  /** 'follow' (default), 'error' or 'manual'. */
  redirect?: 'follow' | 'error' | 'manual';
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface HttpResponseHead {
  status: number;
  statusText: string;
  headers: Array<[string, string]>;
  url: string;
  redirected: boolean;
  /** A 3xx answered while `redirect` was 'manual'. */
  opaqueRedirect: boolean;
}

export class HttpError extends Error {
  constructor(
    readonly kind: 'network' | 'timeout' | 'abort' | 'redirect',
    message: string,
  ) {
    super(message);
  }
}

/** How the line about a refused site starts. Reports of a failed request recognize it (page-host.ts). */
export const SKIPPED = 'Skipped ';

/** The line about a URL that is not on the dev server. It names the site, not the URL, so one site is one line. */
export function skippedSite(url: URL): string {
  const site =
    url.origin === 'null'
      ? url.protocol.slice(0, -1)
      : url.origin.replace(/^ws/, 'http');
  return `${SKIPPED}${site}: the Node runtime loads only from your dev server. To use its files, run the app in browser mode or put copies in public/. Guide: https://iwsdk.dev/ai/node-runtime#other-websites`;
}

export const isSkippedSite = (failure: string): boolean =>
  failure.startsWith(SKIPPED);

const MAX_REDIRECTS = 20;

/**
 * Connections to the dev server at once. A page's module graph can be thousands of modules (one per icon in an icon
 * set); with an unbounded pool every module got its own TCP and TLS connection on each reload, overflowing the dev
 * server's listen backlog, and resets left the reloaded app dead. Chromium multiplexes them over one HTTP/2
 * connection, or caps HTTP/1.1 at 6 per host; requests beyond the cap queue in the agent.
 */
export const DEV_SERVER_MAX_SOCKETS = 16;

/** Retries of an idempotent request to the dev server whose connection failed before any response arrived. */
const DEV_SERVER_RETRIES = [50, 250];

/** Connection failures a retry can fix (a reset or refused connect, a reused keep-alive socket the server closed). */
const RETRYABLE = /ECONNRESET|ECONNREFUSED|EPIPE|socket hang up|ECONNABORTED/i;

type LookupFunction = NonNullable<net.TcpNetConnectOpts['lookup']>;

export class HttpClient {
  readonly origin: string;
  private readonly loopbackAgent: http.Agent;
  private devServerAddress: Promise<{
    address: string;
    family: number;
  } | null> | null = null;

  /** Agent time: the session's on-disk cache of dev-server responses (http-cache.ts); null in real time. */
  readonly cache: HttpCache | null;

  constructor(
    devServerOrigin: string,
    options: { cacheDir?: string; sharedCacheDir?: string } = {},
  ) {
    this.origin = new URL(devServerOrigin).origin;
    this.cache = options.cacheDir
      ? new HttpCache(options.cacheDir, options.sharedCacheDir ?? null)
      : null;
    const lookup = this.lookup;
    this.loopbackAgent = this.origin.startsWith('https:')
      ? new https.Agent({
          keepAlive: true,
          maxSockets: DEV_SERVER_MAX_SOCKETS,
          rejectUnauthorized: false,
          lookup,
        })
      : new http.Agent({
          keepAlive: true,
          maxSockets: DEV_SERVER_MAX_SOCKETS,
          lookup,
        });
  }

  /**
   * DNS for the dev server's host: the first of its addresses that accepts a connection. A browser races IPv6 and
   * IPv4 (`localhost` is often ::1 first while Vite listens on 0.0.0.0); Node's agents would fail on the first.
   */
  readonly lookup: LookupFunction = (hostname, options, callback) => {
    this.devServerAddress ??= this.probeDevServer();
    void this.devServerAddress.then((found) => {
      if (!found) {
        dns.lookup(hostname, options, callback as never);
        return;
      }
      if ((options as dns.LookupOptions).all) {
        (callback as (e: null, a: dns.LookupAddress[]) => void)(null, [found]);
      } else {
        (callback as (e: null, a: string, f: number) => void)(
          null,
          found.address,
          found.family,
        );
      }
    });
  };

  private async probeDevServer(): Promise<{
    address: string;
    family: number;
  } | null> {
    const url = new URL(this.origin);
    const port = Number(url.port || (url.protocol === 'https:' ? 443 : 80));
    const addresses = await dns.promises
      .lookup(url.hostname, { all: true })
      .catch(() => []);
    for (const candidate of addresses) {
      const ok = await new Promise<boolean>((resolve) => {
        const socket = net.connect({
          host: candidate.address,
          port,
          family: candidate.family,
        });
        socket.once('connect', () => {
          socket.destroy();
          resolve(true);
        });
        socket.once('error', () => resolve(false));
        socket.setTimeout(2000, () => {
          socket.destroy();
          resolve(false);
        });
      });
      if (ok) {
        return candidate;
      }
    }
    return null;
  }

  /** True for the dev server's own origin (its WebSocket origin included). */
  isDevServer(url: URL): boolean {
    return url.origin.replace(/^ws/, 'http') === this.origin;
  }

  /**
   * Starts a request; resolves with the response head and a readable body. Redirects are followed per `init.redirect`
   * (up to 20, as browsers do); 303, and 301/302 for POST, switch to GET without a body.
   */
  /** Requests whose response body has not ended yet (page network activity, for capture settling). */
  private inflight = 0;
  /**
   * When the last request ended with none left in flight. Only that transition reads the clock, not every request
   * start and end (performance.now() costs microseconds on some hosts, notably Windows VMs, and a page load makes
   * hundreds of requests).
   */
  private idleSince = 0;

  /**
   * Resolves once no request has been in flight for `quietMs` (network idle), or after `maxMs` regardless.
   * Captures use it so a page still loading its assets is not photographed half-empty.
   */
  async whenQuiet(quietMs: number, maxMs: number): Promise<boolean> {
    const deadline = performance.now() + maxMs;
    for (;;) {
      const now = performance.now();
      if (this.inflight === 0 && now - this.idleSince >= quietMs) {
        return true;
      }
      if (now >= deadline) {
        return false;
      }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }

  async request(
    url: string,
    init: HttpRequestInit = {},
  ): Promise<{ head: HttpResponseHead; body: http.IncomingMessage }> {
    const cache = this.cache;
    if (cache && HttpCache.eligible(init)) {
      return this.requestCached(cache, url, init);
    }
    return this.requestNetwork(url, init);
  }

  /** {@link request} through the agent-time cache: immutable entries skip the request, others revalidate by ETag. */
  private async requestCached(
    cache: HttpCache,
    url: string,
    init: HttpRequestInit,
  ): Promise<{ head: HttpResponseHead; body: http.IncomingMessage }> {
    const cached = await cache.lookup(url);
    const fromCache = (body: Buffer, head: HttpResponseHead) => {
      if (this.inflight === 0) {
        this.idleSince = performance.now();
      }
      return {
        head,
        body: Readable.from([body]) as unknown as http.IncomingMessage,
      };
    };
    if (cached?.entry.immutable) {
      cache.stats.hits++;
      return fromCache(cached.body, cached.entry.head);
    }
    const headers: Array<[string, string]> = [...(init.headers ?? [])];
    if (cached?.entry.etag) {
      headers.push(['if-none-match', cached.entry.etag]);
    }
    const response = await this.requestNetwork(url, { ...init, headers });
    if (cached && response.head.status === 304) {
      response.body.resume();
      cache.stats.revalidated++;
      return fromCache(cached.body, cached.entry.head);
    }
    if (
      !HttpCache.entryFor(url, response.head, 0) ||
      Number(
        response.head.headers.find(([n]) => n === 'content-length')?.[1] ?? 0,
      ) >
        32 * 1024 * 1024
    ) {
      return response;
    }
    // Cacheable: read it whole (agent time buffers dev-server bodies to their end anyway), serve it, and store it in
    // the background. Awaiting the store held every module load for its two writes and renames, which queue on
    // libuv's few threads: about a second of a Windows `dev up` (the cache is best effort; a reload before the
    // write lands fetches again).
    const chunks: Buffer[] = [];
    for await (const chunk of response.body) {
      chunks.push(chunk as Buffer);
    }
    const body = Buffer.concat(chunks);
    void cache.store(url, response.head, body);
    return fromCache(body, response.head);
  }

  private async requestNetwork(
    url: string,
    init: HttpRequestInit,
  ): Promise<{ head: HttpResponseHead; body: http.IncomingMessage }> {
    this.inflight++;
    let settled = false;
    const done = () => {
      if (settled) {
        return;
      }
      settled = true;
      this.inflight--;
      if (this.inflight === 0) {
        this.idleSince = performance.now();
      }
    };
    try {
      const response = await this.requestOnce(url, init);
      response.body.once('end', done);
      response.body.once('close', done);
      response.body.once('error', done);
      return response;
    } catch (error) {
      done();
      throw error;
    }
  }

  private async requestOnce(
    url: string,
    init: HttpRequestInit,
  ): Promise<{ head: HttpResponseHead; body: http.IncomingMessage }> {
    let target = new URL(url);
    let method = (init.method ?? 'GET').toUpperCase();
    let body = init.body ?? null;
    let redirected = false;
    for (let hop = 0; ; hop++) {
      const res = await this.onceWithRetry(
        target,
        method,
        init.headers ?? [],
        body,
        init,
      );
      const status = res.statusCode ?? 0;
      const location = res.headers.location;
      if (status >= 300 && status < 400 && location && status !== 304) {
        if (init.redirect === 'manual') {
          return {
            head: this.head(res, target, redirected, true),
            body: res,
          };
        }
        res.resume();
        if (init.redirect === 'error') {
          throw new HttpError(
            'redirect',
            `redirect to ${location} refused (redirect: 'error')`,
          );
        }
        if (hop >= MAX_REDIRECTS) {
          throw new HttpError(
            'redirect',
            `too many redirects (${MAX_REDIRECTS})`,
          );
        }
        target = new URL(location, target);
        redirected = true;
        if (
          status === 303 ||
          ((status === 301 || status === 302) && method === 'POST')
        ) {
          method = 'GET';
          body = null;
        }
        continue;
      }
      return { head: this.head(res, target, redirected, false), body: res };
    }
  }

  /** The whole body as bytes (module sources, documents, assets). */
  async fetchBytes(
    url: string,
    init: HttpRequestInit = {},
  ): Promise<{ head: HttpResponseHead; bytes: Buffer }> {
    const { head, body } = await this.request(url, init);
    const chunks: Buffer[] = [];
    for await (const chunk of body) {
      chunks.push(chunk as Buffer);
    }
    return { head, bytes: Buffer.concat(chunks) };
  }

  close(): void {
    this.loopbackAgent.destroy();
  }

  private head(
    res: http.IncomingMessage,
    url: URL,
    redirected: boolean,
    opaqueRedirect: boolean,
  ): HttpResponseHead {
    const headers: Array<[string, string]> = [];
    for (let i = 0; i + 1 < res.rawHeaders.length; i += 2) {
      headers.push([res.rawHeaders[i]!.toLowerCase(), res.rawHeaders[i + 1]!]);
    }
    return {
      status: res.statusCode ?? 0,
      statusText: res.statusMessage ?? '',
      headers,
      url: url.href,
      redirected,
      opaqueRedirect,
    };
  }

  /**
   * {@link once}, retried for an idempotent request (GET, HEAD) to the dev server whose connection failed before a
   * response arrived: nothing reached the page yet, so the retry is invisible, as a browser's retry on a reset
   * connection is.
   */
  private async onceWithRetry(
    url: URL,
    method: string,
    headers: Array<[string, string]>,
    body: Uint8Array | null,
    init: HttpRequestInit,
  ): Promise<http.IncomingMessage> {
    const retryable =
      (method === 'GET' || method === 'HEAD') && !(body && body.byteLength > 0);
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.once(url, method, headers, body, init);
      } catch (error) {
        const delay = DEV_SERVER_RETRIES[attempt];
        if (
          !retryable ||
          delay === undefined ||
          init.signal?.aborted ||
          !(error instanceof HttpError) ||
          error.kind !== 'network' ||
          !RETRYABLE.test(error.message)
        ) {
          throw error;
        }
        this.retries++;
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  /** Dev-server requests retried after a connection failure (diagnostics, tests). */
  retries = 0;

  /** One request, no redirects. The only place that connects, and so the one check of where the page may load from. */
  private once(
    url: URL,
    method: string,
    headers: Array<[string, string]>,
    body: Uint8Array | null,
    init: HttpRequestInit,
  ): Promise<http.IncomingMessage> {
    if (
      !this.isDevServer(url) ||
      (url.protocol !== 'http:' && url.protocol !== 'https:')
    ) {
      return Promise.reject(new HttpError('network', skippedSite(url)));
    }
    const transport = url.protocol === 'https:' ? https : http;
    return new Promise((resolve, reject) => {
      const outgoing: Record<string, string | string[]> = {};
      for (const [name, value] of headers) {
        const key = name.toLowerCase();
        const prior = outgoing[key];
        outgoing[key] =
          prior === undefined ? value : ([] as string[]).concat(prior, value);
      }
      const req = transport.request(url, {
        method,
        headers: outgoing,
        agent: this.loopbackAgent,
        signal: init.signal,
      });
      let timer: NodeJS.Timeout | undefined;
      if (init.timeoutMs && init.timeoutMs > 0) {
        timer = setTimeout(() => {
          req.destroy(
            new HttpError(
              'timeout',
              `request timed out after ${init.timeoutMs} ms`,
            ),
          );
        }, init.timeoutMs);
      }
      req.on('response', (res) => {
        if (timer) {
          clearTimeout(timer);
        }
        resolve(res);
      });
      req.on('error', (error) => {
        if (timer) {
          clearTimeout(timer);
        }
        if (error instanceof HttpError) {
          reject(error);
        } else if ((error as { name?: string }).name === 'AbortError') {
          reject(new HttpError('abort', 'request aborted'));
        } else {
          reject(new HttpError('network', error.message));
        }
      });
      if (body && body.byteLength > 0) {
        req.end(Buffer.from(body.buffer, body.byteOffset, body.byteLength));
      } else {
        req.end();
      }
    });
  }
}
