/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Runs a browser Web Worker script (classic/IIFE or module) inside a Node
// worker_thread with a DedicatedWorkerGlobalScope-like surface.

import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { parentPort, workerData } from 'node:worker_threads';

const { href, rootDir, type } = workerData;
const realProcess = globalThis.process;
const g = globalThis;
const listeners = new Set();
const def = (k, v) => Object.defineProperty(g, k, { value: v, writable: true, configurable: true });

def('self', g);
def('onmessage', null);
def('onerror', null);
def('onmessageerror', null);
def('location', new URL(href));
def('navigator', { userAgent: 'iwsdk-smoke-worker', hardwareConcurrency: 4 });
def('postMessage', (data, transfer) => {
  const list = Array.isArray(transfer) ? transfer : transfer?.transfer;
  try {
    parentPort.postMessage(data, list?.filter((t) => t instanceof ArrayBuffer || t instanceof MessagePort));
  } catch {
    parentPort.postMessage(data);
  }
});
const addEventListener = g.addEventListener?.bind(g);
def('addEventListener', (type, fn, opts) => {
  if (type === 'message') listeners.add(fn);
  else addEventListener?.(type, fn, opts);
});
def('removeEventListener', (type, fn) => {
  if (type === 'message') listeners.delete(fn);
});
def('close', () => realProcess.exit(0));
def('importScripts', (...urls) => {
  for (const u of urls) {
    const p = fileURLToPath(new URL(u, href));
    vm.runInThisContext(readFileSync(p, 'utf8'), { filename: p });
  }
});

const nodeFetch = g.fetch;
def('fetch', async (input, init) => {
  const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (raw.startsWith('data:') || raw.startsWith('blob:')) return nodeFetch(raw, init);
  const u = new URL(raw, href);
  let p = u.protocol === 'file:' ? fileURLToPath(u) : u.hostname === 'localhost' ? path.join(rootDir, u.pathname) : null;
  if (!p || !existsSync(p)) return new Response('Not found', { status: 404 });
  const body = readFileSync(p);
  return new Response(body, {
    status: 200,
    headers: { 'content-type': p.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream' },
  });
});

parentPort.on('message', (data) => {
  const ev = new MessageEvent('message', { data });
  try {
    g.onmessage?.(ev);
    for (const fn of listeners) fn(ev);
  } catch (err) {
    // Surface as a worker error to the parent.
    setTimeout(() => {
      throw err;
    });
  }
});

// Hide Node-isms so Emscripten/UMD loaders pick their browser/worker path.
for (const k of ['process', 'require', 'module', 'exports', 'global']) {
  try {
    Object.defineProperty(g, k, { value: undefined, writable: true, configurable: true });
  } catch {
    /* ignore */
  }
}

if (type === 'module') {
  await import(href);
} else if (href.startsWith('data:')) {
  const comma = href.indexOf(',');
  const meta = href.slice(5, comma);
  const payload = href.slice(comma + 1);
  const code = meta.endsWith(';base64') ? Buffer.from(payload, 'base64').toString('utf8') : decodeURIComponent(payload);
  vm.runInThisContext(code, { filename: 'inline-worker.js' });
} else {
  const file = fileURLToPath(new URL(href));
  vm.runInThisContext(readFileSync(file, 'utf8'), { filename: file });
}
