/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Blocking HTTP for worker realms (importScripts, synchronous XHR, readAssetSync), which browsers allow in workers.
 * A helper thread performs the request with the runtime's normal HttpClient; the worker thread blocks on
 * `Atomics.wait` and then takes the result with `receiveMessageOnPort`. Never used on the page thread.
 */
import {
  MessageChannel,
  type MessagePort,
  receiveMessageOnPort,
  Worker,
} from 'node:worker_threads';
import type { SyncResponse } from './natives.js';

export interface SyncFetchInit {
  method: string;
  headers: Array<[string, string]>;
  body: Uint8Array | null;
  timeoutMs: number;
}

export interface SyncFetchRequest {
  url: string;
  init: SyncFetchInit;
}

export class SyncFetcher {
  private worker: Worker | null = null;
  private port: MessagePort | null = null;
  private readonly signal = new Int32Array(new SharedArrayBuffer(4));

  constructor(private readonly origin: string) {}

  fetch(url: string, init: SyncFetchInit): SyncResponse {
    if (!this.worker) {
      const { port1, port2 } = new MessageChannel();
      this.port = port1;
      this.worker = new Worker(
        new URL('./sync-fetch-worker.js', import.meta.url),
        {
          workerData: { origin: this.origin, port: port2, signal: this.signal },
          transferList: [port2],
        },
      );
      this.worker.unref();
    }
    Atomics.store(this.signal, 0, 0);
    this.port!.postMessage({ url, init } satisfies SyncFetchRequest);
    const deadline = init.timeoutMs > 0 ? init.timeoutMs + 1000 : 120_000;
    const waited = Atomics.wait(this.signal, 0, 0, deadline);
    if (waited === 'timed-out') {
      return {
        ok: false,
        kind: 'timeout',
        message: `synchronous request timed out: ${url}`,
      };
    }
    const reply = receiveMessageOnPort(this.port!);
    if (!reply) {
      return { ok: false, kind: 'network', message: `no response for ${url}` };
    }
    return reply.message as SyncResponse;
  }

  close(): void {
    void this.worker?.terminate();
    this.port?.close();
    this.worker = null;
    this.port = null;
  }
}
