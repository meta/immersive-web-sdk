/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * End to end through the CLI: `iwsdk dev up --runtime node` on an installed example, a representative command set
 * (status, screenshot, xr, ecs, scene, logs, reload, an editor command), then `dev down`.
 *
 * Needs Node 24, @iwer/native-node (installed in the app or IWSDK_NATIVE_NODE_PATH) and an installed app:
 * by default examples/poke after `pnpm build:tgz && node scripts/test-prep.mjs install`, or IWSDK_NODE_E2E_APP.
 * Skipped, with the reason, when any of these is missing. Opt-in (not part of `test`): run
 * `pnpm --filter @iwsdk/runtime-node test:dev-up`.
 *
 * It never touches a session the user runs in that app: it works on a temporary copy of the app (its sources, with
 * node_modules linked), so `dev up` / `dev down` act on that copy's own workspace and dev server.
 *
 * IWSDK_NODE_E2E_COMPARE=1 also runs the app on Chromium and checks the immersive-view screenshots against the
 * documented tolerance (docs/ai/node-runtime.md, "Testing").
 */
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import { createRequire } from 'module';
import * as os from 'os';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkNodeRuntimeSupport } from '../src/index.js';
import {
  failIfRequired,
  rememberServer,
  stopApp,
} from './agent-time-e2e-harness.js';

const REPO = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..',
);
const APP = path.resolve(
  process.env.IWSDK_NODE_E2E_APP ?? path.join(REPO, 'examples', 'poke'),
);
const CLI = path.join(APP, 'node_modules', '@iwsdk', 'cli', 'bin', 'iwsdk.js');
/** The workspace the test drives: a temporary copy of APP, created once the test is known to run. */
let WORK = APP;

/** Copies the app's sources (not node_modules, runtime state or build output) and links its node_modules. */
function isolatedCopy(app: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iwsdk-dev-up-e2e-'));
  const skip = new Set(['node_modules', '.iwsdk', 'dist', '.mcp.json']);
  fs.cpSync(app, dir, {
    recursive: true,
    filter: (source) =>
      path.relative(app, source) === '' ||
      !skip.has(path.relative(app, source).split(path.sep)[0]!),
  });
  fs.symlinkSync(
    path.join(app, 'node_modules'),
    path.join(dir, 'node_modules'),
  );
  return dir;
}
const COMPARE = process.env.IWSDK_NODE_E2E_COMPARE === '1';

/** Node vs Chromium on WebGL-only frames (the immersive view); see docs/ai/node-runtime.md, "Testing". */
const SCREENSHOT_TOLERANCE = { meanAbsDiff: 1.5, pctOver24: 0.5 };
/**
 * On a GPU backend (Metal, D3D11 hardware) the Node frame is rasterized by the GPU and Chromium's by SwiftShader, so
 * anti-aliased edges differ more (macOS measured 0.65-1.06 % of pixels over 24); CPU rasterizers keep the strict one.
 */
const GPU_SCREENSHOT_TOLERANCE = { meanAbsDiff: 1.5, pctOver24: 1.5 };
const CPU_RENDERER = /llvmpipe|lavapipe|WARP|Basic Render|SwiftShader/i;
let nodeRenderer = '';

async function skipReason(): Promise<string | null> {
  const major = Number(process.versions.node.split('.')[0]);
  if (major !== 24) {
    return `the Node runtime needs Node 24 (this is ${process.versions.node})`;
  }
  if (!fs.existsSync(CLI)) {
    return `${APP} is not installed (no node_modules/@iwsdk/cli); run \`pnpm build:tgz && node scripts/test-prep.mjs install\` or set IWSDK_NODE_E2E_APP`;
  }
  const support = await checkNodeRuntimeSupport({ projectRoot: APP });
  return support.supported
    ? null
    : `Node runtime unsupported: ${support.reason}`;
}

const reason = await skipReason();
failIfRequired('dev-up e2e', reason, ['IWSDK_NODE_E2E_COMPARE']);

/** Loopback-safe environment: no proxies, so the CLI reaches the dev server directly. */
function cliEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of [
    'HTTP_PROXY',
    'HTTPS_PROXY',
    'http_proxy',
    'https_proxy',
    'NODE_USE_ENV_PROXY',
    'IWSDK_RUNTIME',
    'IWSDK_DEV_RUNTIME',
  ]) {
    delete env[key];
  }
  env.NO_PROXY = env.no_proxy = 'localhost,127.0.0.1,0.0.0.0,::1';
  return env;
}

interface CliResult {
  rc: number | null;
  json: any;
  raw: string;
}

function iwsdk(args: string[], timeoutMs = 120_000): CliResult {
  const run = spawnSync(process.execPath, [CLI, ...args], {
    cwd: WORK,
    env: cliEnv(),
    encoding: 'utf8',
    timeout: timeoutMs,
    maxBuffer: 64 * 1024 * 1024,
  });
  // Results go to stdout; failures print their JSON envelope on stderr.
  let json: any = null;
  for (const stream of [run.stdout, run.stderr]) {
    try {
      json = JSON.parse(stream ?? '');
      break;
    } catch {
      json = null;
    }
  }
  return {
    rc: run.status,
    json,
    raw: `${run.stdout ?? ''}${run.stderr ?? ''}`,
  };
}

function result(r: CliResult): any {
  expect(r.rc, r.raw.slice(0, 2000)).toBe(0);
  expect(r.json?.ok, r.raw.slice(0, 2000)).toBe(true);
  return r.json.data.result ?? r.json.data;
}

async function until<T>(
  read: () => T | null | undefined | false,
  timeoutMs: number,
  what: string,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = read();
    if (value) {
      return value;
    }
    if (Date.now() > deadline) {
      throw new Error(`timed out after ${timeoutMs} ms waiting for ${what}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

function devUp(runtime: 'node' | 'chromium'): void {
  iwsdk(['dev', 'down'], 60_000);
  const up = iwsdk(
    [
      'dev',
      'up',
      '--ai-mode',
      'agent',
      '--runtime',
      runtime,
      '--timeout',
      '150000',
    ],
    200_000,
  );
  rememberServer(WORK);
  expect(up.rc, up.raw.slice(0, 2000)).toBe(0);
  expect(up.json?.ok).toBe(true);
}

async function waitCommandReady(): Promise<any> {
  return until(
    () => {
      const status = iwsdk(['dev', 'status'], 30_000).json;
      return status?.data?.state?.browserCommandReady === true
        ? status.data.state
        : null;
    },
    120_000,
    'browserCommandReady',
  );
}

async function screenshot(): Promise<string> {
  const shot = iwsdk(['browser', 'screenshot'], 60_000);
  expect(shot.rc, shot.raw.slice(0, 2000)).toBe(0);
  const file = shot.json.data.screenshotPath as string;
  expect(fs.existsSync(file)).toBe(true);
  return file;
}

function sharpFromApp(): any {
  const req = createRequire(
    path.join(APP, 'node_modules', '@iwsdk', 'vite-plugin-dev', 'package.json'),
  );
  return req('sharp');
}

/** Mean absolute RGB difference (0..255) and the share of pixels whose largest channel difference exceeds 24. */
async function compareImages(
  a: string,
  b: string,
): Promise<{ meanAbsDiff: number; pctOver24: number }> {
  const sharp = sharpFromApp();
  const read = (file: string) =>
    sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const [x, y] = await Promise.all([read(a), read(b)]);
  expect([x.info.width, x.info.height]).toEqual([y.info.width, y.info.height]);
  const pixels = x.info.width * x.info.height;
  let sum = 0;
  let over = 0;
  for (let i = 0; i < pixels; i++) {
    let max = 0;
    for (let c = 0; c < 3; c++) {
      const d = Math.abs(x.data[i * 3 + c] - y.data[i * 3 + c]);
      sum += d;
      max = Math.max(max, d);
    }
    if (max > 24) {
      over++;
    }
  }
  return {
    meanAbsDiff: sum / (pixels * 3),
    pctOver24: (100 * over) / pixels,
  };
}

/** Per-channel standard deviation: a blank (single-colour) frame is ~0. */
async function imageSpread(file: string): Promise<number> {
  const stats = await sharpFromApp()(file).stats();
  return Math.max(
    ...stats.channels.slice(0, 3).map((c: { stdev: number }) => c.stdev),
  );
}

async function enterXr(): Promise<void> {
  // Command-ready means World.create has settled, so the app has already offered its session (as in Chromium):
  // the first xr command after dev up must see it.
  expect(result(iwsdk(['xr', 'status'])).sessionOffered).toBe(true);
  expect(result(iwsdk(['xr', 'enter'], 60_000))).toMatchObject({
    success: true,
  });
}

describe.skipIf(reason != null)('iwsdk dev up --runtime node (CLI e2e)', () => {
  // Made when the tests run, not at import: a filtered run that skips them leaves no copy behind.
  beforeAll(() => {
    WORK = isolatedCopy(APP);
  });
  // `dev down`, then whatever of its dev servers survived is killed by PID (also on an interrupted run).
  afterAll(() => {
    stopApp(WORK, { remove: WORK !== APP });
  });

  it('serves the runtime command set on Node and refuses editor commands', async () => {
    const t0 = Date.now();
    devUp('node');
    const state = await waitCommandReady();
    console.info(`[dev-up e2e] command-ready after ${Date.now() - t0} ms`);
    expect(state.session.browser.runtime).toMatchObject({
      kind: 'node',
      roles: ['app'],
    });
    expect(state.session.browser.clock).toMatchObject({
      mode: 'agent',
      state: 'ready',
    });
    expect(state.session.browser.runtime.renderer).toBeTruthy();

    const flat = await screenshot();
    expect(await imageSpread(flat)).toBeGreaterThan(10);

    const xrStatus = result(iwsdk(['xr', 'status']));
    expect(xrStatus.deviceName).toBeTruthy();
    await enterXr();
    // The Node runtime is agent time: the session starts when time moves.
    const entered = result(
      iwsdk(['clock', 'advance', '2s', '--until', 'xr presenting'], 180_000),
    );
    expect(entered.stop.reason).toBe('condition');
    expect(result(iwsdk(['xr', 'status'])).sessionActive).toBe(true);

    const systems = result(iwsdk(['ecs', 'systems'])).systems;
    expect(systems.length).toBeGreaterThan(0);

    const stats = result(iwsdk(['scene', 'render-stats']));
    expect(stats).toMatchObject({ available: true });
    expect(stats.calls).toBeGreaterThan(0);
    expect(stats.triangles).toBeGreaterThan(0);

    // Rendering in XR: an advance's cost is the frames' wall time (frames wait for the GPU between frames, never
    // inside page tasks); the report's last image is the kept frame `browser screenshot` reads.
    const report = result(
      iwsdk(['clock', 'advance', '30f', '--capture', 'last'], 180_000),
    );
    expect(report.cost.frames).toBe(30);
    expect(report.cost.drawnFrames).toBeGreaterThan(0);
    nodeRenderer = String(state.session.browser.runtime.renderer);
    const xrShot = await screenshot();
    if (COMPARE) {
      fs.copyFileSync(xrShot, path.join(WORK, '.iwsdk', 'e2e-node-xr.png'));
    }

    const logs = result(
      iwsdk([
        'browser',
        'logs',
        '--input-json',
        JSON.stringify({ count: 200, level: ['error'] }),
      ]),
    ) as Array<{ kind: string; message: string }>;
    expect(Array.isArray(logs)).toBe(true);
    // Uncaught page errors are app or runtime bugs; failed CDN requests (offline hosts) are tolerated.
    expect(
      logs.filter((log) => log.kind === 'pageerror').map((log) => log.message),
    ).toEqual([]);

    const reload = result(iwsdk(['browser', 'reload'], 180_000));
    expect(reload).toMatchObject({
      reloaded: expect.any(Object),
      commandReady: true,
    });
    expect(reload.clock.page).toBe(2);

    const editor = iwsdk(['scene', 'state']);
    expect(editor.rc).not.toBe(0);
    expect(editor.json?.error?.details?.code, editor.raw.slice(0, 2000)).toBe(
      'editor_unavailable',
    );

    // The reload made a fresh child: read the pids now.
    const live = iwsdk(['dev', 'status']).json?.data?.state;
    const pids = [
      live?.session?.pid,
      live?.session?.browser?.runtime?.pid,
    ].filter((pid): pid is number => typeof pid === 'number');
    expect(pids).toHaveLength(2);
    const down = iwsdk(['dev', 'down'], 60_000);
    expect(down.rc, down.raw.slice(0, 2000)).toBe(0);
    expect(iwsdk(['dev', 'status']).json?.data?.state?.running).not.toBe(true);
    // dev down stops the dev server and the page's child (the child's IPC handle once kept vite alive).
    const alive = (pid: number) => {
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    };
    for (let i = 0; i < 50 && pids.some(alive); i++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    expect(pids.filter(alive)).toEqual([]);
  }, 600_000);

  it.skipIf(!COMPARE)(
    'renders the immersive view within the screenshot tolerance of Chromium',
    async () => {
      const nodeShot = path.join(WORK, '.iwsdk', 'e2e-node-xr.png');
      expect(fs.existsSync(nodeShot)).toBe(true);
      devUp('chromium');
      await waitCommandReady();
      await enterXr();
      await new Promise((resolve) => setTimeout(resolve, 5000));
      const chromiumShot = await screenshot();
      const diff = await compareImages(nodeShot, chromiumShot);
      const tolerance = CPU_RENDERER.test(nodeRenderer)
        ? SCREENSHOT_TOLERANCE
        : GPU_SCREENSHOT_TOLERANCE;
      console.info(
        `[dev-up e2e] node (${nodeRenderer}) vs chromium: ${JSON.stringify(diff)}, tolerance ${JSON.stringify(tolerance)}`,
      );
      expect(diff.meanAbsDiff).toBeLessThanOrEqual(tolerance.meanAbsDiff);
      expect(diff.pctOver24).toBeLessThanOrEqual(tolerance.pctOver24);
    },
    600_000,
  );
});
