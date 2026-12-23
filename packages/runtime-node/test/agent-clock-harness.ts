/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Shared harness of the agent-clock e2e tests: a tiny HTTP app server whose routes each test registers under its
// own prefix (same origin for all), an agent-time launch, and an advance helper. The child is spawned from dist/,
// so `npm run build` must have run.
import { mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  type CaptureMode,
  type ClockSegmentResult,
  checkNodeRuntimeSupport,
  NodeRuntimeProcess,
  type NodeRuntimeSupport,
  parseLength,
  RUN_EPOCH_MS,
} from '../dist/index.js';

export type Route =
  | string
  | [contentType: string, body: string | Buffer]
  | ((req: http.IncomingMessage, res: http.ServerResponse) => void);

/** One HTTP server per test file; tests register their app's files under a unique prefix. */
export class AppServer {
  private readonly routes = new Map<string, Route>();
  private server: http.Server | null = null;
  readonly sockets = new Set<import('node:net').Socket>();
  origin = '';

  async start(): Promise<void> {
    this.server = http.createServer((req, res) => {
      const pathname = new URL(req.url ?? '/', 'http://x').pathname;
      const route = this.routes.get(pathname);
      if (route === undefined) {
        res.statusCode = 404;
        res.end();
        return;
      }
      if (typeof route === 'function') {
        route(req, res);
        return;
      }
      const [type, body] =
        typeof route === 'string'
          ? [
              pathname.endsWith('/') || pathname.endsWith('.html')
                ? 'text/html'
                : 'text/javascript',
              route,
            ]
          : route;
      res.setHeader('content-type', type);
      res.end(body);
    });
    this.server.on('connection', (socket) => {
      this.sockets.add(socket);
      socket.on('close', () => this.sockets.delete(socket));
    });
    await new Promise<void>((resolve) =>
      this.server!.listen(0, '127.0.0.1', resolve),
    );
    this.origin = `http://127.0.0.1:${(this.server.address() as { port: number }).port}`;
  }

  /** Registers `files` (paths relative to `/<prefix>/`) and returns the app's URL (`/<prefix>/`). */
  app(prefix: string, files: Record<string, Route>): string {
    for (const [file, route] of Object.entries(files)) {
      this.routes.set(`/${prefix}/${file}`, route);
    }
    return `${this.origin}/${prefix}/`;
  }

  async stop(): Promise<void> {
    for (const socket of this.sockets) {
      socket.destroy();
    }
    await new Promise<void>((resolve) => this.server?.close(() => resolve()));
  }
}

/** A page document that loads `main.js` as a module, with a 64x32 canvas. */
export const PAGE = `<!doctype html><html><body><canvas id="c" width="64" height="32"></canvas>
<script type="module" src="./main.js"></script></body></html>`;

/** Page code that draws every frame and counts frames (`globalThis.frames`, `globalThis.lastRaf`). */
export const DRAW_LOOP = `
  const gl = document.getElementById('c').getContext('webgl2');
  globalThis.frames = 0;
  globalThis.lastRaf = null;
  function draw(t) {
    globalThis.frames++;
    globalThis.lastRaf = t;
    gl.clearColor((globalThis.frames % 4) / 4, 0.5, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
`;

export const support: NodeRuntimeSupport = await checkNodeRuntimeSupport();
export const skip = !support.supported;
export const skipTitle = skip ? ` (skipped: ${support.reason})` : '';

export interface LaunchOptions {
  seed?: number;
  boot?: 'ready' | 'none';
  dateBaseMs?: number;
  sessionStore?: Array<[string, string]>;
  /** Extra environment for the child (e.g. IWSDK_CLOCK_CHAOS). */
  env?: Record<string, string>;
  /** Where storage persists (default: a new directory). */
  storageDir?: string;
  /** The dev server, when it is not the page URL's origin. */
  devServer?: string;
  /** The session's shared HTTP cache directory (child/http-cache.ts). */
  httpCacheDir?: string;
}

const live = new Set<NodeRuntimeProcess>();
/** The launches' directories, removed by {@link killAll}. */
const tempDirs = new Set<string>();

/**
 * Starts an agent-time child on `url`. Every child is killed, and its directory removed, by {@link killAll} (call
 * it in afterEach).
 */
export async function launch(
  url: string,
  options: LaunchOptions = {},
): Promise<{
  proc: NodeRuntimeProcess;
  dir: string;
  boot: ClockSegmentResult;
}> {
  const dir = mkdtempSync(path.join(tmpdir(), 'iwsdk-agent-clock-'));
  tempDirs.add(dir);
  const proc = await NodeRuntimeProcess.launch({
    url,
    devServer: options.devServer ?? new URL(url).origin,
    viewport: { width: 64, height: 32 },
    initScripts: [],
    storageDir: options.storageDir ?? dir,
    inspector: false,
    native: support.native!,
    ...(options.env ? { env: options.env } : {}),
    clock: {
      seed: options.seed ?? 1,
      dateBaseMs: options.dateBaseMs ?? RUN_EPOCH_MS,
      page: 1,
      sessionStore: options.sessionStore ?? [],
      boot: options.boot ?? 'ready',
      bootBudget: { appMs: 30_000, wallMs: 120_000 },
      captureDir: path.join(dir, 'boot'),
      controlPipe: true,
      ...(options.httpCacheDir ? { httpCacheDir: options.httpCacheDir } : {}),
    },
  });
  live.add(proc);
  proc.onExit(() => live.delete(proc));
  return { proc, dir, boot: proc.info.clock! };
}

export async function killAll(): Promise<void> {
  const procs = [...live];
  live.clear();
  await Promise.all(
    procs.map(
      (proc) =>
        new Promise<void>((resolve) => {
          if (proc.isClosed && proc.pid === undefined) {
            resolve();
            return;
          }
          proc.onExit(() => resolve());
          proc.kill();
        }),
    ),
  );
  for (const dir of tempDirs) {
    rmSync(dir, { recursive: true, force: true });
  }
  tempDirs.clear();
}

export interface AdvanceOptions {
  until?: string[];
  trace?: string[];
  capture?: CaptureMode;
  wallBudgetMs?: number;
  writeCapture?: boolean;
  outputDir?: string;
  fileStem?: string;
  timeoutMs?: number;
}

let advanceSeq = 0;

/** `clock advance <length>` against the child. */
export function advance(
  proc: NodeRuntimeProcess,
  dir: string,
  length: string,
  options: AdvanceOptions = {},
): Promise<ClockSegmentResult> {
  const stem = options.fileStem ?? `advance-${++advanceSeq}`;
  return proc.request(
    'clockAdvance',
    {
      length: parseLength(length),
      until: options.until ?? [],
      trace: options.trace ?? [],
      allowUnloaded: false,
      capture: options.capture ?? { mode: 'none' },
      wallBudgetMs: options.wallBudgetMs ?? 60_000,
      outputDir: options.outputDir ?? path.join(dir, stem),
      fileStem: stem,
      writeCapture: options.writeCapture ?? true,
    },
    options.timeoutMs ?? 120_000,
  );
}

/** Evaluates `source` (a function expression) in the page, as a command task. */
export function evaluate<T = unknown>(
  proc: NodeRuntimeProcess,
  source: string,
  arg?: unknown,
): Promise<T> {
  return proc.request('evaluate', {
    functionSource: source,
    ...(arg === undefined ? {} : { arg }),
  }) as Promise<T>;
}

/** Waits `ms` of real time. */
export const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The request's error code (fails the test if it resolved). */
export async function errorCode(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return String((error as { code?: unknown }).code);
  }
  throw new Error('expected the request to fail');
}
