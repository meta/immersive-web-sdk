/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// The helper thread behind SyncFetcher: performs each request and wakes the blocked worker thread.
import { type MessagePort, workerData } from 'node:worker_threads';
import { HttpClient, HttpError } from './http.js';
import type { SyncResponse } from './natives.js';
import type { SyncFetchRequest } from './sync-fetch.js';

const { origin, port, signal } = workerData as {
  origin: string;
  port: MessagePort;
  signal: Int32Array;
};
const http = new HttpClient(origin);

port.on('message', async ({ url, init }: SyncFetchRequest) => {
  let reply: SyncResponse;
  try {
    const { head, bytes } = await http.fetchBytes(url, {
      method: init.method,
      headers: init.headers,
      body: init.body,
      timeoutMs: init.timeoutMs,
    });
    reply = {
      ok: true,
      status: head.status,
      statusText: head.statusText,
      headers: head.headers,
      url: head.url,
      redirected: head.redirected,
      body: new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    };
  } catch (error) {
    reply = {
      ok: false,
      kind: error instanceof HttpError ? error.kind : 'network',
      message: error instanceof Error ? error.message : String(error),
    };
  }
  port.postMessage(reply);
  Atomics.store(signal, 0, 1);
  Atomics.notify(signal, 0);
});
