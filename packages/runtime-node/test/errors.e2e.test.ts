/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Error semantics against Chromium's (references taken from Chromium 1208 headless shell):
//   - a worker's uncaught exception fires `error` at the Worker with message "Uncaught Error: …"; a worker's
//     unhandled rejection does not (it is reported as a page error of the worker only);
//   - page-visible `error.stack` shows page frames only, no host (file:, node:) or prelude (iwn-runtime:) frames;
//   - a page's own Error.prepareStackTrace still applies, and is undefined until the page sets one.
// Needs a built @iwer/native-node; skipped with the reason otherwise.
import { mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  checkNodeRuntimeSupport,
  NodeRuntimeProcess,
  type ConsoleEvent,
  type PageErrorEvent,
  parseLength,
  RUN_EPOCH_MS,
} from '../dist/index.js';

const FILES: Record<string, [string, string]> = {
  '/': [
    'text/html',
    `<!doctype html><html><body><script type="module" src="/main.js"></script><script type="module" src="/mapped.js"></script></body></html>`,
  ],
  '/main.js': [
    'text/javascript',
    `globalThis.seen = [];
     const w1 = new Worker('/throw.js');
     w1.onerror = (e) => { seen.push('throw: ' + e.message); e.preventDefault(); };
     const w2 = new Worker('/reject.js');
     w2.onerror = (e) => { seen.push('reject: ' + e.message); e.preventDefault(); };
     function inner() { return new Error('page-stack'); }
     globalThis.topStack = inner().stack;
     setTimeout(() => { globalThis.timerStack = inner().stack; }, 0);
     globalThis.prepareBefore = typeof Error.prepareStackTrace;
     Error.prepareStackTrace = (e, frames) => 'custom:' + frames.length;
     globalThis.customStack = new Error('c').stack;
     Error.prepareStackTrace = undefined;
     Promise.reject(new Error('page-reject'));`,
  ],
  // A rejection in a module with an inline source map (to src/original.ts, line 11).
  '/mapped.js': [
    'text/javascript',
    `Promise.reject(new Error('mapped-reject'));\n//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjogMywgInNvdXJjZXMiOiBbInNyYy9vcmlnaW5hbC50cyJdLCAibmFtZXMiOiBbXSwgIm1hcHBpbmdzIjogIkFBVUEifQ==`,
  ],
  '/throw.js': [
    'text/javascript',
    `setTimeout(() => { throw new Error('worker-throw'); }, 10);`,
  ],
  '/reject.js': [
    'text/javascript',
    `setTimeout(() => { Promise.reject(new Error('worker-reject')); }, 10);`,
  ],
};

const HOST_FRAME = /\bat .*(file:|node:|iwn-runtime:)/;

let server: http.Server;
let url = '';
const support = await checkNodeRuntimeSupport();
const skip = !support.supported;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const file = FILES[new URL(req.url ?? '/', 'http://x').pathname];
    if (!file) {
      res.statusCode = 404;
      res.end();
      return;
    }
    res.setHeader('content-type', file[0]);
    res.end(file[1]);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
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

describe.skipIf(skip)(
  `Node runtime error semantics${skip ? ` (skipped: ${support.reason})` : ''}`,
  () => {
    it('matches Chromium for worker errors and page-visible stacks', async () => {
      const logs: ConsoleEvent[] = [];
      const errors: PageErrorEvent[] = [];
      const runtime = await NodeRuntimeProcess.launch({
        url,
        devServer: new URL(url).origin,
        viewport: { width: 64, height: 32 },
        // The managed session's copy of unhandled rejections into the console (vite-plugin-dev managed-page-init).
        initScripts: [
          `window.addEventListener('unhandledrejection', (event) => {
            const reason = event.reason;
            console.error('[unhandledrejection] ' + (reason instanceof Error ? reason.stack : String(reason)));
          });`,
        ],
        storageDir: storageDir(),
        inspector: false,
        native: support.native!,
        clock: {
          seed: 1,
          dateBaseMs: RUN_EPOCH_MS,
          page: 1,
          sessionStore: [],
          boot: 'ready',
          bootBudget: { appMs: 30_000, wallMs: 120_000 },
          captureDir: storageDirs[storageDirs.length - 1]!,
          controlPipe: true,
        },
      });
      runtime.on('console', (e) => logs.push(e));
      runtime.on('pageerror', (e) => errors.push(e));
      const evaluate = (source: string) =>
        runtime.request('evaluate', { functionSource: source });
      try {
        // The timers (page and workers) fire on app time: one second of it.
        await runtime.request(
          'clockAdvance',
          {
            length: parseLength('1s'),
            until: [],
            trace: [],
            allowUnloaded: false,
            capture: { mode: 'none' },
            wallBudgetMs: 60_000,
            outputDir: storageDirs[storageDirs.length - 1]!,
            fileStem: 'advance-1',
            writeCapture: false,
          },
          120_000,
        );

        // Only the uncaught exception reaches Worker.onerror, with Chromium's message.
        expect(await evaluate('() => globalThis.seen')).toEqual([
          'throw: Uncaught Error: worker-throw',
        ]);
        expect(errors.find((e) => e.message === 'worker-reject')).toMatchObject(
          { kind: 'unhandledrejection' },
        );
        expect(logs.some((l) => l.text.includes('Uncaught Uncaught'))).toBe(
          false,
        );

        // Page-visible stacks: page frames only, Chromium's format.
        const topStack = (await evaluate(
          '() => globalThis.topStack',
        )) as string;
        const timerStack = (await evaluate(
          '() => globalThis.timerStack',
        )) as string;
        expect(topStack).toBe(
          `Error: page-stack\n    at inner (${url}main.js:6:32)\n    at ${url}main.js:7:28`,
        );
        expect(timerStack).toMatch(/^Error: page-stack\n {4}at inner \(/);
        expect(timerStack).not.toMatch(HOST_FRAME);
        const rejection = errors.find((e) => e.message === 'page-reject');
        expect(rejection?.stack).not.toMatch(HOST_FRAME);

        // The console copy of a rejection is source-mapped like its pageerror.
        const copy = logs.find((l) =>
          l.text.startsWith('[unhandledrejection] Error: mapped-reject'),
        );
        expect(copy?.text).toContain(`${url}src/original.ts:11:1`);
        expect(copy?.text).not.toContain(`${url}mapped.js:`);
        const mappedError = errors.find((e) => e.message === 'mapped-reject');
        expect(mappedError?.stack).toContain(`${url}src/original.ts:11:1`);

        // The page's own Error.prepareStackTrace applies; none is visible before it sets one.
        expect(await evaluate('() => globalThis.prepareBefore')).toBe(
          'undefined',
        );
        expect(await evaluate('() => globalThis.customStack')).toMatch(
          /^custom:\d+$/,
        );
      } finally {
        await runtime.close();
      }
    });
  },
);
