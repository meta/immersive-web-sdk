/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Serialized worker rounds on agent time: per-frame cost of N workers, idle vs one message round trip per frame.
// Launches the Node runtime directly on a tiny local page (no dev server, no app) and prints one JSON line.
//
//   N=4 PING=1 node packages/runtime-node/bench/rounds.mjs
//
// Needs packages/runtime-node built (npm run build) and the native addon (IWSDK_NATIVE_NODE_PATH or installed).
// RN=<dir> benchmarks another @iwsdk/runtime-node build instead of this package.
import { mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RN =
  process.env.RN ?? path.resolve(fileURLToPath(import.meta.url), '../..');
const rn = await import(pathToFileURL(path.join(RN, 'dist/index.js')).href);
const N = Number(process.env.N ?? 0);
const PING = process.env.PING === '1';
const FILES = {
  '/': [
    'text/html',
    `<!doctype html><html><body><canvas id="c" width="64" height="32"></canvas><script type="module" src="/main.js"></script></body></html>`,
  ],
  '/main.js': [
    'text/javascript',
    `
    const workers = []; for (let i = 0; i < ${N}; i++) { const w = new Worker('/w.js', { type: 'module' }); w.onmessage = () => {}; workers.push(w); }
    function frame() { if (${PING}) for (const w of workers) w.postMessage(1); requestAnimationFrame(frame); }
    requestAnimationFrame(frame);`,
  ],
  '/w.js': [
    'text/javascript',
    `self.onmessage = (e) => self.postMessage(e.data + 1);`,
  ],
};
const server = http.createServer((req, res) => {
  const file = FILES[new URL(req.url, 'http://x').pathname];
  if (!file) {
    res.statusCode = 404;
    return res.end();
  }
  res.setHeader('content-type', file[0]);
  res.end(file[1]);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;
const support = await rn.checkNodeRuntimeSupport();
const dir = mkdtempSync(path.join(tmpdir(), 'iwsdk-bench-rounds-'));
const proc = await rn.NodeRuntimeProcess.launch({
  url,
  devServer: new URL(url).origin,
  viewport: { width: 64, height: 32 },
  initScripts: [],
  storageDir: dir,
  inspector: false,
  native: support.native,
  clock: {
    seed: 1,
    dateBaseMs: rn.RUN_EPOCH_MS,
    page: 1,
    sessionStore: [],
    tab: { id: 't', generation: 1 },
    boot: 'ready',
    bootBudget: { appMs: 30000, wallMs: 120000 },
    captureDir: dir,
    controlPipe: true,
  },
});
const advance = (length) =>
  proc.request(
    'clockAdvance',
    {
      length: rn.parseLength(length),
      until: [],
      trace: [],
      allowUnloaded: false,
      capture: { mode: 'none' },
      wallBudgetMs: 120000,
      outputDir: dir,
      fileStem: 'a',
      drawCapture: false,
    },
    200000,
  );
try {
  await advance('60f');
  const r = await advance('600f');
  console.log(
    JSON.stringify({
      workers: N,
      ping: PING,
      frames: r.cost.frames,
      wallMs: r.cost.wallMs,
      msPerFrame: +(r.cost.wallMs / r.cost.frames).toFixed(3),
    }),
  );
} finally {
  await proc.close();
  server.close();
  rmSync(dir, { recursive: true, force: true });
}
