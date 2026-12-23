/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The natives the APK core implements in C++ and the Node runtime implements in JS: net (the web/net prelude's
 * transport, over Node HTTP and the `ws` client), crypto, device, config and app. Their contracts are the
 * preludes' `natives.ts` files in @iwer/native.
 */
import { webcrypto } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import os from 'node:os';
import { WebSocket } from 'ws';
import type { Op } from './clock.js';
import { HttpError, type HttpClient, skippedSite } from './http.js';
import type { Realm } from './realm.js';

// web/net natives.ts event codes
const HTTP_HEAD = 1;
const HTTP_DATA = 2;
const HTTP_END = 3;
const HTTP_ERROR = 4;
const WS_OPEN = 1;
const WS_MESSAGE = 2;
const WS_SENT = 3;
const WS_ERROR = 4;
const WS_CLOSE = 5;

/** Unacknowledged body bytes after which a response stream pauses until the page reads (httpAck). */
const HTTP_WINDOW_BYTES = 4 * 1024 * 1024;
/** Agent time: bodies are buffered to their end and delivered in chunks of this size, whatever the network did. */
const AGENT_CHUNK_BYTES = 64 * 1024;

/**
 * What a socket is to agent time: Vite's HMR socket (code changes are held, reloads become stops), or anything else.
 * The hook sees every message from the server; returning true means "handled".
 */
export interface SocketHooks {
  /** A message arrived from the server; `deliver` hands it to the page. */
  incoming?(
    data: string | Buffer,
    isBinary: boolean,
    deliver: () => void,
  ): boolean;
}

export const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) IWSDK-NodeRuntime/1 Chrome/140.0.0.0 Safari/537.36';

export interface NetNativesOptions {
  realm: Realm;
  http: HttpClient;
  origin: string;
  /** A request the page made failed at the network level (Playwright's `requestfailed`). */
  onRequestFailed(
    url: string,
    method: string,
    failure: string,
    type: 'fetch' | 'websocket',
  ): void;
  /** A request the page made got an HTTP error status (404, 500, ...): what a browser logs as a failed resource. */
  onHttpError?(url: string, status: number, statusText: string): void;
  /** Agent time: hooks for special sockets (Vite's HMR), by URL and protocols. */
  socketHooks?(url: URL, protocols: string[]): SocketHooks | null;
  /** Agent time: a response header to rewrite (`Date` follows the virtual clock). */
  responseDate?(): string;
  /** Worker realms only: blocking requests (importScripts, sync XHR). */
  syncFetch?: (
    url: string,
    init: {
      method: string;
      headers: Array<[string, string]>;
      body: Uint8Array | null;
      timeoutMs: number;
    },
  ) => SyncResponse;
}

export type SyncResponse =
  | {
      ok: true;
      status: number;
      statusText: string;
      headers: Array<[string, string]>;
      url: string;
      redirected: boolean;
      body: Uint8Array;
    }
  | { ok: false; kind: string; message: string };

const MIME_FALLBACK = 'application/octet-stream';
/** See the net natives' `config`. */
const NO_PACKAGED_ORIGIN = 'https://packaged-files.invalid';

/** Copies bytes into an ArrayBuffer owned by the realm, so page code sees its own realm's ArrayBuffer. */
export function realmBuffer(realm: Realm, bytes: Uint8Array): ArrayBuffer {
  const buffer = new realm.ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

function flatHeaders(realm: Realm, headers: Array<[string, string]>): string[] {
  const out = new (realm.global.Array as ArrayConstructor)() as string[];
  for (const [name, value] of headers) {
    out.push(name, value);
  }
  return out;
}

function pairs(flat: readonly string[]): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (let i = 0; i + 1 < flat.length; i += 2) {
    out.push([String(flat[i]), String(flat[i + 1])]);
  }
  return out;
}

function toBytes(body: unknown): Uint8Array | null {
  if (body == null) {
    return null;
  }
  if (ArrayBuffer.isView(body)) {
    return new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
  }
  if (Object.prototype.toString.call(body) === '[object ArrayBuffer]') {
    return new Uint8Array(body as ArrayBuffer);
  }
  return null;
}

export function createNetNatives(
  options: NetNativesOptions,
): Record<string, unknown> {
  const { realm, http, origin } = options;
  let seq = 0;
  const requests = new Map<
    number,
    {
      abort: AbortController;
      res: IncomingMessage | null;
      unacked: number;
      op: Op;
    }
  >();
  const sockets = new Map<number, WebSocket>();
  const onEvents = new Map<
    number,
    (type: number, ...args: unknown[]) => void
  >();
  realm.onClose(() => {
    for (const r of requests.values()) {
      r.abort.abort();
    }
    requests.clear();
    for (const socket of sockets.values()) {
      socket.terminate();
    }
    sockets.clear();
  });

  const agent = realm.time.ops.agent;
  /** Agent time: the HTTP Date header follows the run's virtual date. */
  const withDate = (headers: Array<[string, string]>) => {
    if (!agent || !options.responseDate) {
      return headers;
    }
    const date = options.responseDate();
    return headers.map(([n, v]): [string, string] =>
      n === 'date' ? [n, date] : [n, v],
    );
  };

  const natives: Record<string, unknown> = {
    config: () => ({
      // The prelude's own check, for the page's fetch, XHR and WebSocket. http.ts and wsConnect make the same one.
      allow: [origin],
      debug: true,
      // The prelude serves its "app origin" from the APK's packaged files (readAsset: GET only, no query string,
      // no headers). Here the app origin is the dev server, which must be fetched as HTTP: a query, a POST to a
      // dev middleware, response headers. No URL has this origin, so every http(s) request goes to httpStart.
      origin: NO_PACKAGED_ORIGIN,
      userAgent: USER_AGENT,
      timeoutMs: 60_000,
    }),

    readAsset(
      urlPath: string,
      cb: (
        status: number,
        buffer: ArrayBuffer | null,
        mime: string,
        mapped: boolean,
      ) => void,
    ) {
      const url = origin + urlPath;
      const op = realm.beginOp('asset');
      http
        .fetchBytes(url, { headers: [['accept', '*/*']] })
        .then(({ head, bytes }) => {
          const mime =
            head.headers.find(([n]) => n === 'content-type')?.[1] ??
            MIME_FALLBACK;
          if (head.status === 200) {
            op.push(() => cb(200, realmBuffer(realm, bytes), mime, false));
          } else {
            op.push(() => {
              options.onHttpError?.(url, head.status, head.statusText);
              cb(head.status === 404 ? 404 : 500, null, '', false);
            });
          }
          op.finish();
        })
        .catch((error: Error) => {
          op.push(() => {
            options.onRequestFailed(url, 'GET', error.message, 'fetch');
            cb(500, null, '', false);
          });
          op.finish();
        });
    },

    httpStart(
      request: {
        url: string;
        method: string;
        headers: string[];
        body?: unknown;
        redirect: number;
        timeoutMs?: number;
      },
      onEvent: (type: number, ...args: unknown[]) => void,
    ) {
      const id = ++seq;
      const abort = new AbortController();
      const entry = {
        abort,
        res: null as IncomingMessage | null,
        unacked: 0,
        op: realm.beginOp('http'),
      };
      const op = entry.op;
      requests.set(id, entry);
      const emit = (type: number, bytes: number, ...args: unknown[]) =>
        op.push(() => {
          if (type === HTTP_HEAD || requests.has(id) || type !== HTTP_DATA) {
            onEvent(type, ...args);
          }
        }, bytes);
      http
        .request(request.url, {
          method: request.method,
          headers: pairs(request.headers),
          body: toBytes(request.body),
          redirect:
            request.redirect === 1
              ? 'error'
              : request.redirect === 2
                ? 'manual'
                : 'follow',
          timeoutMs: request.timeoutMs,
          signal: abort.signal,
        })
        .then(({ head, body }) => {
          if (!requests.has(id)) {
            body.destroy();
            op.finish();
            return;
          }
          entry.res = body;
          const flags =
            (head.redirected ? 1 : 0) | (head.opaqueRedirect ? 2 : 0);
          const status = head.status;
          const headers = withDate(head.headers);
          op.push(() => {
            if (status >= 400) {
              options.onHttpError?.(head.url, status, head.statusText);
            }
            onEvent(
              HTTP_HEAD,
              status,
              head.statusText,
              flatHeaders(realm, headers),
              head.url,
              flags,
            );
          });
          if (agent) {
            // Buffered to the end, then re-chunked: chunk boundaries are part of what the page observes. In
            // external mode (a stream that doesn't end), bytes are delivered as they arrive instead.
            let pending: Buffer[] = [];
            let pendingBytes = 0;
            let external = false;
            const flush = (all: boolean) => {
              while (
                pendingBytes >= AGENT_CHUNK_BYTES ||
                (all && pendingBytes > 0)
              ) {
                const joined = Buffer.concat(pending);
                const chunk = joined.subarray(0, AGENT_CHUNK_BYTES);
                const rest = joined.subarray(chunk.byteLength);
                pending = rest.byteLength ? [rest] : [];
                pendingBytes = rest.byteLength;
                const copy = Buffer.from(chunk);
                emit(HTTP_DATA, copy.byteLength, realmBuffer(realm, copy));
              }
            };
            op.whenExternal(() => {
              external = true;
              flush(true);
            });
            if (
              headers.some(
                ([name, value]) =>
                  name.toLowerCase() === 'content-type' &&
                  /^\s*text\/event-stream/i.test(value),
              )
            ) {
              // An event stream never ends: waiting for its end would hold time forever.
              op.goExternal(
                'An event stream (text/event-stream) ran in external mode: its events arrive in real time (not reproducible).',
              );
            }
            body.on('data', (chunk: Buffer) => {
              pending.push(chunk);
              pendingBytes += chunk.byteLength;
              flush(external);
              op.progress();
            });
            body.on('end', () => {
              flush(true);
              op.push(() => {
                if (requests.delete(id)) {
                  onEvent(HTTP_END);
                }
              });
              op.finish();
            });
            body.on('error', (error) => {
              op.push(() => {
                if (requests.delete(id)) {
                  onEvent(HTTP_ERROR, 'network', error.message);
                }
              });
              op.finish();
            });
            return;
          }
          body.on('data', (chunk: Buffer) => {
            if (!requests.has(id)) {
              return;
            }
            entry.unacked += chunk.byteLength;
            if (entry.unacked > HTTP_WINDOW_BYTES) {
              body.pause();
            }
            emit(HTTP_DATA, 0, realmBuffer(realm, chunk));
          });
          body.on('end', () => {
            if (!requests.delete(id)) {
              return;
            }
            emit(HTTP_END, 0);
          });
          body.on('error', (error) => {
            if (!requests.delete(id)) {
              return;
            }
            emit(HTTP_ERROR, 0, 'network', error.message);
          });
        })
        .catch((error: unknown) => {
          const kind = error instanceof HttpError ? error.kind : 'network';
          const message =
            error instanceof Error ? error.message : String(error);
          op.push(() => {
            if (!requests.delete(id)) {
              return;
            }
            if (kind !== 'abort') {
              options.onRequestFailed(
                request.url,
                request.method,
                message,
                'fetch',
              );
            }
            onEvent(HTTP_ERROR, kind, message);
          });
          op.finish();
        });
      return id;
    },

    httpAck(id: number, bytes: number) {
      const entry = requests.get(id);
      if (!entry) {
        return;
      }
      entry.op.ack(bytes);
      entry.unacked = Math.max(0, entry.unacked - bytes);
      if (entry.res?.isPaused() && entry.unacked <= HTTP_WINDOW_BYTES) {
        entry.res.resume();
      }
    },

    httpAbort(id: number) {
      const entry = requests.get(id);
      if (!entry) {
        return;
      }
      requests.delete(id);
      entry.abort.abort();
      entry.res?.destroy();
      entry.op.finish();
    },

    wsConnect(
      url: string,
      protocols: string[],
      onEvent: (type: number, ...args: unknown[]) => void,
    ) {
      const id = ++seq;
      const target = new URL(url);
      const hooks = options.socketHooks?.(target, [...protocols]) ?? null;
      // The connect is an op until the socket opens or fails; each later event is its own op.
      const connect = realm.beginOp('ws-connect');
      let connected = false;
      const emit = (type: number, ...args: unknown[]) => {
        if (!connected) {
          connect.push(() => onEvent(type, ...args));
          if (type === WS_OPEN || type === WS_ERROR || type === WS_CLOSE) {
            connected = true;
            connect.finish();
          }
          return;
        }
        const op = realm.beginOp('ws-event');
        op.push(() => onEvent(type, ...args));
        op.finish();
      };
      if (!http.isDevServer(target)) {
        const failure = skippedSite(target);
        connect.push(() =>
          options.onRequestFailed(url, 'GET', failure, 'websocket'),
        );
        emit(WS_ERROR, 'network', failure);
        emit(WS_CLOSE, 1006, '', false);
        return id;
      }
      const socket = new WebSocket(url, [...protocols], {
        headers: { origin, 'user-agent': USER_AGENT },
        rejectUnauthorized: false,
        lookup: http.lookup,
        followRedirects: false,
      });
      sockets.set(id, socket);
      onEvents.set(id, onEvent);
      socket.on('open', () => {
        emit(WS_OPEN, socket.protocol, socket.extensions ?? '');
      });
      socket.on('message', (data, isBinary) => {
        const bytes = isBinary
          ? Array.isArray(data)
            ? Buffer.concat(data)
            : data instanceof ArrayBuffer
              ? Buffer.from(data)
              : (data as Buffer)
          : null;
        const deliver = () =>
          bytes
            ? onEvent(WS_MESSAGE, false, realmBuffer(realm, bytes))
            : onEvent(WS_MESSAGE, true, data.toString());
        if (
          hooks?.incoming?.(bytes ?? data.toString(), isBinary, () =>
            realm.callAndCheckpoint(deliver),
          )
        ) {
          return;
        }
        if (bytes) {
          emit(WS_MESSAGE, false, realmBuffer(realm, bytes));
        } else {
          emit(WS_MESSAGE, true, data.toString());
        }
      });
      socket.on('error', (error) => {
        options.onRequestFailed(url, 'GET', error.message, 'websocket');
        emit(WS_ERROR, 'network', error.message);
      });
      socket.on('close', (code, reason) => {
        sockets.delete(id);
        onEvents.delete(id);
        emit(WS_CLOSE, code, reason.toString(), code === 1000 || code === 1001);
      });
      return id;
    },

    wsSend(id: number, data: string | ArrayBuffer | ArrayBufferView) {
      const socket = sockets.get(id);
      if (!socket || socket.readyState !== WebSocket.OPEN) {
        return;
      }
      const payload =
        typeof data === 'string'
          ? data
          : Buffer.from(toBytes(data) ?? new Uint8Array());
      const size =
        typeof payload === 'string'
          ? Buffer.byteLength(payload)
          : payload.byteLength;
      const op = realm.beginOp('ws-event');
      const send = () =>
        socket.send(payload, (error) => {
          if (!error && sockets.has(id)) {
            op.push(() => onEvents.get(id)?.(WS_SENT, size));
          }
          op.finish();
        });
      send();
    },

    wsClose(id: number, code: number, reason: string) {
      const socket = sockets.get(id);
      if (!socket) {
        return;
      }
      if (socket.readyState === WebSocket.CONNECTING) {
        socket.terminate();
      } else {
        socket.close(code === 0 ? undefined : code, reason);
      }
    },
  };

  if (options.syncFetch) {
    const syncFetch = options.syncFetch;
    natives.readAssetSync = (urlPath: string) => {
      const r = syncFetch(origin + urlPath, {
        method: 'GET',
        headers: [['accept', '*/*']],
        body: null,
        timeoutMs: 60_000,
      });
      if (!r.ok) {
        return { status: 500, buffer: null, mime: '' };
      }
      const mime =
        r.headers.find(([n]) => n === 'content-type')?.[1] ?? MIME_FALLBACK;
      return r.status === 200
        ? { status: 200, buffer: realmBuffer(realm, r.body), mime }
        : { status: r.status === 404 ? 404 : 500, buffer: null, mime: '' };
    };
    natives.httpSync = (request: {
      url: string;
      method: string;
      headers: string[];
      body?: unknown;
      totalTimeoutMs?: number;
    }) => {
      const r = syncFetch(request.url, {
        method: request.method,
        headers: pairs(request.headers),
        body: toBytes(request.body),
        timeoutMs: request.totalTimeoutMs ?? 0,
      });
      if (!r.ok) {
        options.onRequestFailed(
          request.url,
          request.method,
          r.message,
          'fetch',
        );
        return { errorKind: r.kind, errorMessage: r.message };
      }
      return {
        status: r.status,
        statusText: r.statusText,
        headers: flatHeaders(realm, r.headers),
        url: r.url,
        flags: r.redirected ? 1 : 0,
        body: realmBuffer(realm, r.body),
      };
    };
  }
  return natives;
}

/** `crypto.getRandomValues` and friends; on agent time from the realm's seeded stream. */
export function cryptoNatives(seeded?: () => number): Record<string, unknown> {
  return {
    random(bytes: Uint8Array) {
      if (seeded) {
        for (let i = 0; i < bytes.length; i++) {
          bytes[i] = Math.floor(seeded() * 256);
        }
      } else {
        webcrypto.getRandomValues(bytes);
      }
      return bytes;
    },
  };
}

/** What `navigator` reports: a desktop browser on this host (the managed Chromium reports the same kind of thing). */
export function deviceNatives(agentTime = false): Record<string, unknown> {
  const info = {
    model: 'IWSDK Node runtime',
    androidRelease: '',
    languages: ['en-US'],
    // Agent time pins it: apps size worker pools by it, and a run must not depend on the host.
    hardwareConcurrency: agentTime
      ? 4
      : Math.max(
          1,
          Math.min(os.availableParallelism?.() ?? os.cpus().length, 16),
        ),
    onLine: true,
  };
  return { info: () => ({ ...info }) };
}
