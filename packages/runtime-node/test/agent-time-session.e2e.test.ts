/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Agent time end to end through the CLI on real apps: scripted sessions (advances, inputs, cancels, reads), failure
 * paths (commands that hang, block or navigate, frames that hang, boots that never return, a relaunch before the
 * first command), captures and slow settles, with the run's journal (a log) holding exactly what reached the app.
 *
 * Apps: examples/poke and examples/physics (installed with `pnpm build:tgz --local-iwer <iwer> && node
 * scripts/test-prep.mjs install`; entity targets need IWER 2.11), plus any app directories in IWSDK_AGENT_SESSION_APPS
 * (comma-separated; they run a generic script). Each runs on a temporary copy of the app. Opt-in with the other
 * CLI-level e2e tests: `pnpm --filter @iwsdk/runtime-node test:dev-up`. Skipped with the reason when Node 24, the
 * native addon or an installed app is missing.
 */
import { spawn, spawnSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { afterAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import {
  cliEnv,
  cliOf,
  isolatedCopy,
  REPO,
  run,
  runtimeChildPids,
  runtimeChildren,
  serverPid,
  skipReason,
  sleep,
  stopAllApps,
} from './agent-time-e2e-harness.js';

type Script = string[][];

/**
 * Every read command (vite-plugin-dev's READ_ONLY_METHODS, by CLI name). Reads are not journaled and must not change app
 * state. `__reads` in a script runs all of them; their results are not checked (some don't apply to every app).
 */
const READS: string[][] = [
  ['clock', 'status'],
  ['xr', 'status'],
  ['xr', 'list-targets'],
  ['xr', 'get-transform', '--input-json', '{"device":"headset"}'],
  ['xr', 'get-transform', '--input-json', '{"device":"controller-right"}'],
  ['xr', 'get-select-value', '--input-json', '{"device":"controller-right"}'],
  ['xr', 'get-gamepad-state', '--input-json', '{"device":"controller-right"}'],
  ['xr', 'get-device-state'],
  ['xr', 'get-hand-state', '--input-json', '{"device":"hand-right"}'],
  ['ecs', 'find', '--input-json', '{}'],
  ['ecs', 'query', '--input-json', '{"entityIndex":1}'],
  ['ecs', 'systems'],
  ['ecs', 'components'],
  ['ecs', 'snapshot', '--input-json', '{"label":"r"}'],
  ['ecs', 'snapshot', '--input-json', '{"label":"r2"}'],
  ['ecs', 'diff', '--input-json', '{"from":"r","to":"r2"}'],
  ['scene', 'runtime-hierarchy'],
  ['scene', 'render-stats'],
  ['ui', 'inspect', '--input-json', '{"entityIndex":0}'],
  ['ui', 'assets'],
  ['browser', 'snapshot'],
  ['browser', 'screenshot'],
  ['browser', 'logs'],
];
const READS_MARK = ['__reads'];

const POKE: Script = [
  ['clock', 'advance', '3s', '--until', 'quiet for 500ms'],
  READS_MARK,
  ['xr', 'enter'],
  ['clock', 'advance', '2s', '--until', 'xr presenting'],
  READS_MARK,
  ['xr', 'set-input-mode', '--input-json', '{"mode":"hand"}'],
  [
    'xr',
    'run-sequence',
    '--input-json',
    '{"device":"hand-right","steps":[{"target":"counter-button","press":{}}]}',
  ],
  ['clock', 'advance', '3s', '--until', 'input last done', '--until', 'error'],
  // The input is still running when this advance stops (a chime started by the first press).
  [
    'xr',
    'run-sequence',
    '--input-json',
    '{"device":"hand-right","steps":[{"target":"Robot","press":{}}]}',
  ],
  [
    'clock',
    'advance',
    '3s',
    '--until',
    'enters Robot, Pressed',
    '--until',
    'error',
  ],
  ['clock', 'advance', '30f'],
];

const PHYSICS: Script = [
  ['clock', 'advance', '3s', '--until', 'quiet for 500ms'],
  READS_MARK,
  ['xr', 'enter'],
  ['clock', 'advance', '2s', '--until', 'xr presenting'],
  READS_MARK,
  [
    'xr',
    'set-transform',
    '--input-json',
    '{"device":"controller-right","position":"Dynamic Sphere"}',
  ],
  ['clock', 'advance', '1f'],
  [
    'xr',
    'set-gamepad-state',
    '--input-json',
    '{"device":"controller-right","buttons":[{"index":1,"value":1}]}',
  ],
  ['clock', 'advance', '1s'],
  [
    'xr',
    'animate-to',
    '--input-json',
    '{"device":"controller-right","position":{"x":0.1,"y":1.5,"z":-0.9},"duration":0.2,"buttons":[{"index":1,"value":0}]}',
  ],
  [
    'clock',
    'advance',
    '3s',
    '--trace',
    "Object3D.worldPosition[1] on 'Dynamic Sphere'",
  ],
  // A long advance, cancelled: the journal rewrites it to its stop frame.
  ['clock', 'advance', '600s', '--cancel-after-ms', '1500'],
  ['clock', 'advance', '1s'],
];

const GENERIC: Script = [
  ['clock', 'advance', '5s', '--until', 'quiet for 500ms'],
  READS_MARK,
  ['xr', 'enter'],
  ['clock', 'advance', '2s', '--until', 'xr presenting'],
  READS_MARK,
  [
    'xr',
    'look-at',
    '--input-json',
    '{"device":"headset","target":{"x":1,"y":1.2,"z":-1}}',
  ],
  ['clock', 'advance', '2s'],
];

interface AppCase {
  name: string;
  dir: string;
  script: Script;
}

const CASES: AppCase[] = [
  { name: 'poke', dir: path.join(REPO, 'examples', 'poke'), script: POKE },
  {
    name: 'physics',
    dir: path.join(REPO, 'examples', 'physics'),
    script: PHYSICS,
  },
  ...(process.env.IWSDK_AGENT_SESSION_APPS ?? '')
    .split(',')
    .filter(Boolean)
    .map((dir) => ({
      name: path.basename(dir),
      dir: path.resolve(dir),
      script: GENERIC,
    })),
];

/** `clock advance` with a `clock cancel` sent from another process after `ms`. */
async function advanceAndCancel(
  cli: string,
  cwd: string,
  args: string[],
  ms: number,
): Promise<number | null> {
  const child = spawn(process.execPath, [cli, ...args, '--raw'], {
    cwd,
    env: cliEnv(),
    stdio: 'ignore',
  });
  const exited = new Promise<number | null>((resolve) =>
    child.on('exit', (code) => resolve(code)),
  );
  await new Promise((resolve) => setTimeout(resolve, ms));
  run(cli, cwd, ['clock', 'cancel']);
  return exited;
}

afterAll(() => stopAllApps());

for (const app of CASES) {
  const reason = await skipReason(app.dir);
  if (reason) {
    console.warn(`[agent-time session e2e] ${app.name} skipped: ${reason}`);
  }
  describe.skipIf(reason != null)(
    `agent time: a scripted session (${app.name})`,
    () => {
      it('runs every command of the script, and journals every advance', async () => {
        const dir = isolatedCopy(app.dir);
        const cli = cliOf(dir);
        const up = run(cli, dir, [
          'dev',
          'up',
          '--ai-mode',
          'agent',
          '--runtime',
          'node',
          '--clock',
          'agent',
        ]);
        expect(up.rc, up.raw.slice(0, 3000)).toBe(0);
        for (const args of app.script) {
          if (args === READS_MARK) {
            for (const read of READS) {
              run(cli, dir, read);
            }
            continue;
          }
          const cancelAt = args.indexOf('--cancel-after-ms');
          if (cancelAt >= 0) {
            const ms = Number(args[cancelAt + 1]);
            const rest = [
              ...args.slice(0, cancelAt),
              ...args.slice(cancelAt + 2),
            ];
            expect(await advanceAndCancel(cli, dir, rest, ms)).toBe(3);
          } else {
            const r = run(cli, dir, args);
            expect(r.rc, `${args.join(' ')}\n${r.raw.slice(0, 3000)}`).toBe(0);
          }
          // Wall time between commands, as an agent spends it: the run must not depend on it.
          await sleep(1500);
        }
        const status = run(cli, dir, ['clock', 'status']);
        // --raw prints the result itself.
        const journal = status.json?.journal?.file as string;
        expect(journal, status.raw.slice(0, 2000)).toBeTruthy();
        // `xr enter` advances until XR presents, and the journal has that advance too.
        const advances = app.script.filter(
          (args) =>
            args !== READS_MARK &&
            ['clock advance', 'xr enter'].includes(`${args[0]} ${args[1]}`),
        ).length;
        expect(
          fs
            .readFileSync(journal, 'utf8')
            .split('\n')
            .filter((line) => line.startsWith("iwsdk 'clock' 'advance'"))
            .length,
        ).toBe(advances);
      }, 1_200_000);
    },
  );
}

// Session behaviour that needs the whole stack: a command that outlives the coordinator's timeout
// relaunches the page in the same run, and `browser run` works after a reload, an app navigation and a relaunch.
const POKE_DIR = CASES[0]!.dir;
const sessionReason = await skipReason(POKE_DIR);
describe.skipIf(sessionReason != null)(
  'agent time: coordinator timeout and browser run across page loads (poke)',
  () => {
    it('a command that blocks the page for 30 s answers without a relaunch (only the watchdog stops page code); browser run works after reload and navigation', async () => {
      const dir = isolatedCopy(POKE_DIR);
      const cli = cliOf(dir);
      fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
      const script = (name: string, body: string) =>
        fs.writeFileSync(
          path.join(dir, 'scripts', name),
          `export default async ({ page }) => ${body};\n`,
        );
      script(
        'probe.mjs',
        `page.evaluate(() => ({ href: location.href, has: typeof FRAMEWORK_MCP_RUNTIME }))`,
      );
      script(
        'blocker.mjs',
        `page.evaluate(() => { addEventListener('keydown', (e) => { if (e.key === 'F9') Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30000); }); return 'armed'; })`,
      );
      script(
        'navigate.mjs',
        `page.evaluate(() => { setTimeout(() => { location.href = location.pathname + '?nav=1'; }, 0); return 'scheduled'; })`,
      );
      const ok = (args: string[], timeoutMs?: number) => {
        const r = run(cli, dir, args, timeoutMs);
        expect(r.rc, `${args.join(' ')}\n${r.raw.slice(0, 3000)}`).toBe(0);
        return r.json;
      };
      const status = () => run(cli, dir, ['clock', 'status']).json;
      ok([
        'dev',
        'up',
        '--ai-mode',
        'agent',
        '--runtime',
        'node',
        '--clock',
        'agent',
        '--allow-browser-automation',
      ]);
      const runNumber = status().run;
      const probe = () => ok(['browser', 'run', 'scripts/probe.mjs']);
      expect(JSON.stringify(probe())).toContain('"has":"object"');

      // After a reload.
      ok(['browser', 'reload']);
      expect(status().page).toBe(2);
      expect(JSON.stringify(probe())).toContain('"has":"object"');

      // After an app navigation (the next advance stops with `navigation`, exit 3).
      ok(['browser', 'run', 'scripts/navigate.mjs']);
      const nav = run(cli, dir, ['clock', 'advance', '1s']);
      expect(nav.rc, nav.raw.slice(0, 2000)).toBe(3);
      expect(nav.json?.stop?.reason).toBe('navigation');
      expect(status().page).toBe(3);
      expect(JSON.stringify(probe())).toContain('nav=1');

      // A command that blocks the page for 30 s (a native wait): no parent timer stops it (only the child's watchdog
      // stops page code, and this wait returns), so it answers, and the page goes on, same run, same page.
      ok(['browser', 'run', 'scripts/blocker.mjs']);
      const blocked = run(
        cli,
        dir,
        [
          'browser',
          'interact',
          '--input-json',
          '{"steps":[{"action":"press","key":"F9"}]}',
        ],
        120_000,
      );
      expect(blocked.rc, blocked.raw.slice(0, 2000)).toBe(0);
      const after = status();
      expect(after.run).toBe(runNumber);
      expect(after.page).toBe(3);
      const journal = fs.readFileSync(after.journal.file, 'utf8');
      expect(journal).not.toContain('# --- relaunched:');
      expect(journal).toContain('"key":"F9"');
      expect(JSON.stringify(probe())).toContain('"has":"object"');
      // Time still moves on the page.
      expect(run(cli, dir, ['clock', 'advance', '10f']).rc).toBe(0);
    }, 900_000);
  },
);

// Long-running agent-time cases, on a copy of poke made slow by a per-frame CPU burn: the default
// 120 s wall budget, and a DevTools-held 90 s pause that must not count toward it (beyond its first seconds).
describe.skipIf(sessionReason != null)(
  'agent time: default wall budget (poke, slow)',
  () => {
    const slowSession = () => {
      const dir = isolatedCopy(POKE_DIR);
      const cli = cliOf(dir);
      fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, 'scripts', 'burn.mjs'),
        `export default async ({ page }) => page.evaluate(() => {
          requestAnimationFrame(function burn() {
            let x = 0;
            for (let i = 0; i < 3e7; i++) x += i % 7;
            globalThis.burnSink = x;
            requestAnimationFrame(burn);
          });
          return 'burning';
        });\n`,
      );
      const up = run(cli, dir, [
        'dev',
        'up',
        '--ai-mode',
        'agent',
        '--runtime',
        'node',
        '--clock',
        'agent',
        '--allow-browser-automation',
      ]);
      expect(up.rc, up.raw.slice(0, 2000)).toBe(0);
      const burn = run(cli, dir, ['browser', 'run', 'scripts/burn.mjs']);
      expect(burn.rc, burn.raw.slice(0, 2000)).toBe(0);
      return { dir, cli };
    };

    it('an advance with no --wall-budget stops at the default 120 s of real time (exit 3, wall_budget)', async () => {
      const { dir, cli } = slowSession();
      const r = run(cli, dir, ['clock', 'advance', '600s'], 300_000);
      expect(r.rc, r.raw.slice(0, 2000)).toBe(3);
      expect(r.json?.stop?.reason).toBe('wall_budget');
      expect(r.json?.cost?.wallMs).toBeGreaterThanOrEqual(120_000);
      expect(r.json?.cost?.wallMs).toBeLessThan(135_000);
      // The page is intact: time still moves.
      expect(run(cli, dir, ['clock', 'advance', '2f']).rc).toBe(0);
    }, 600_000);
  },
);

const agentUp = [
  'dev',
  'up',
  '--ai-mode',
  'agent',
  '--runtime',
  'node',
  '--clock',
  'agent',
];

/** Why `dev up` exited 2 (the app never became ready), and the usual cause on hosts without CDN access. */
function devUpHint(
  args: string[],
  r: { rc: number | null; json: any },
): string {
  if (args[0] !== 'dev' || r.rc !== 2) {
    return '';
  }
  const clock = r.json?.clock ?? r.json?.data?.clock;
  return `dev up exited 2: the app did not become ready (stop ${JSON.stringify(clock?.stop?.detail ?? clock?.stop ?? null)}; first error ${JSON.stringify(clock?.errors?.[0]?.message ?? null)}). The examples load assets from cdn.jsdelivr.net unless VITE_IWSDK_EXAMPLE_ASSET_BASE_URL points at packages/example-assets.\n`;
}

/** Runs the commands of a test on one CLI and app copy; `ok` expects exit 0. */
function session(dir: string) {
  const cli = cliOf(dir);
  const ok = (args: string[], timeoutMs?: number) => {
    const r = run(cli, dir, args, timeoutMs);
    expect(
      r.rc,
      `${devUpHint(args, r)}${args.join(' ')}\n${r.raw.slice(0, 3000)}`,
    ).toBe(0);
    return r.json;
  };
  const status = () => run(cli, dir, ['clock', 'status']).json;
  /** The current run's journal (a log of what reached the app). */
  const journalText = () => {
    const journal = status()?.journal?.file as string;
    expect(journal).toBeTruthy();
    return fs.readFileSync(journal, 'utf8');
  };
  return { cli, ok, status, journalText };
}

// Entering XR raises the frame rate to the session's, so `--capture every:1` over 4 s can pass the 300-image limit
// at 60 Hz but not at 90 Hz. The limit is checked at the rate the advance will run at, before time moves; nothing
// that ran is ever answered as not executed.
describe.skipIf(sessionReason != null)(
  'agent time: captures after xr enter (poke)',
  () => {
    it('xr enter, then advance 4s --capture every:1: checked at the XR rate before any frame', async () => {
      const dir = isolatedCopy(POKE_DIR);
      const { cli, ok, status } = session(dir);
      ok(agentUp);
      ok(['clock', 'advance', '3s', '--until', 'quiet for 500ms']);
      ok(['xr', 'enter']);
      const before = status();
      const rate = before.frameRateHz as number;
      expect(rate).toBeGreaterThan(60);
      const r = run(cli, dir, [
        'clock',
        'advance',
        '4s',
        '--capture',
        'every:1',
      ]);
      if (rate * 4 > 300) {
        expect(r.rc, r.raw.slice(0, 2000)).toBe(1);
        expect(r.json?.error?.code).toBe('clock_too_many_captures');
        // Refused before time moved: same frame.
        expect(status().frame).toBe(before.frame);
      } else {
        expect(r.rc, r.raw.slice(0, 2000)).toBe(0);
      }
      await sleep(1000);
      const fits = ok(['clock', 'advance', '3s', '--capture', 'every:1']);
      expect(fits.capture.files.length).toBeGreaterThanOrEqual(
        Math.floor(rate * 3) - 1,
      );
      expect(fits.capture.files.length).toBeLessThanOrEqual(301);
      await sleep(1000);
      ok(['clock', 'advance', '1s']);
    }, 900_000);
  },
);

// A command whose settle outlives 20 s (a big lazy import on a cold Vite, here a dev-server endpoint that answers
// after 25 s, fetched by a keydown handler): the command answers when its settle ends, and is journaled.
const SLOW_ENDPOINT_MJS = `export function slowEndpoint() {
  return {
    name: 'slow-endpoint',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url || !req.url.includes('__slow')) return next();
        setTimeout(() => {
          res.setHeader('content-type', 'text/plain');
          res.end('slow-body');
        }, 25000);
      });
    },
  };
}
`;

const SLOW_KEY_TS = `import { createComponent, Types } from '@iwsdk/core';
import type { World } from '@iwsdk/core';

export const SlowKey = createComponent('SlowKey', {
  keys: { type: Types.Int32, default: 0 },
  done: { type: Types.Int32, default: 0 },
});

export function installSlowKey(world: World): void {
  const entity = world.createEntity();
  entity.addComponent(SlowKey);
  window.addEventListener('keydown', () => {
    entity.setValue(SlowKey, 'keys', (entity.getValue(SlowKey, 'keys') ?? 0) + 1);
    void fetch('./__slow')
      .then((r) => r.text())
      .then(() => entity.setValue(SlowKey, 'done', (entity.getValue(SlowKey, 'done') ?? 0) + 1));
  });
}
`;

describe.skipIf(sessionReason != null)(
  'agent time: a command whose settle is slow (poke + 25 s endpoint)',
  () => {
    it('answers when its settle ends (the session stays busy meanwhile), and is journaled', async () => {
      const dir = isolatedCopy(POKE_DIR);
      fs.writeFileSync(path.join(dir, 'slow-endpoint.mjs'), SLOW_ENDPOINT_MJS);
      const config = path.join(dir, 'vite.config.ts');
      fs.writeFileSync(
        config,
        fs
          .readFileSync(config, 'utf8')
          .replace(
            "import { defineConfig } from 'vite';",
            "import { defineConfig } from 'vite';\nimport { slowEndpoint } from './slow-endpoint.mjs';",
          )
          .replace(
            'plugins: [iwsdkDev()],',
            'plugins: [iwsdkDev(), slowEndpoint()],',
          ),
      );
      expect(fs.readFileSync(config, 'utf8')).toContain('slowEndpoint()],');
      fs.writeFileSync(path.join(dir, 'src', 'slow-key.ts'), SLOW_KEY_TS);
      const index = path.join(dir, 'src', 'index.ts');
      fs.writeFileSync(
        index,
        fs
          .readFileSync(index, 'utf8')
          .replace(
            "import { RobotSystem } from './robot.js';",
            "import { RobotSystem } from './robot.js';\nimport { installSlowKey } from './slow-key.js';",
          )
          .replace(
            'world.registerSystem(RobotSystem);',
            'world.registerSystem(RobotSystem);\n  installSlowKey(world);',
          ),
      );
      expect(fs.readFileSync(index, 'utf8')).toContain(
        'installSlowKey(world);',
      );
      const { ok, status, journalText } = session(dir);
      ok(agentUp);
      ok(['clock', 'advance', '3s', '--until', 'quiet for 500ms']);
      const started = Date.now();
      const pressed = ok(
        [
          'browser',
          'interact',
          '--input-json',
          '{"steps":[{"action":"press","key":"k"}]}',
        ],
        120_000,
      );
      expect(pressed?.success ?? pressed?.result?.success).not.toBe(false);
      // It answered once the 25 s load had settled (one busy rule: no detached settle), and its facts say so.
      expect(Date.now() - started).toBeGreaterThanOrEqual(20_000);
      expect(status().settling).toBe(false);
      ok(['clock', 'advance', '10f']);
      const journal = journalText();
      expect(journal).toContain("iwsdk 'browser' 'interact'");
    }, 900_000);
  },
);

// `page.screenshot()` in a `browser run` before any frame was drawn (`--boot none`) answers clock_no_frame with
// its message, not the runtime's internal stack.
describe.skipIf(sessionReason != null)(
  'agent time: before any frame (poke, --boot none)',
  () => {
    it('a page read answers clock_app_not_ready at once; a browser run screenshot fails with clock_no_frame', async () => {
      const dir = isolatedCopy(POKE_DIR);
      fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, 'scripts', 'shot.mjs'),
        'export default async ({ page }) => (await page.screenshot()).length;\n',
      );
      const { cli, ok } = session(dir);
      ok([...agentUp, '--boot', 'none', '--allow-browser-automation']);
      // A page read before the app started answers at once, naming the advance (it can't start while time stands).
      const startedAt = Date.now();
      const early = run(cli, dir, ['ecs', 'find', '--input-json', '{}']);
      expect(early.rc, early.raw.slice(0, 2000)).toBe(1);
      expect(early.raw).toContain('clock_app_not_ready');
      expect(early.raw).toContain('iwsdk clock advance 1f');
      expect(Date.now() - startedAt).toBeLessThan(4500);
      const r = run(cli, dir, ['browser', 'run', 'scripts/shot.mjs']);
      expect(r.rc, r.raw.slice(0, 2000)).toBe(1);
      expect(r.json?.error?.code, r.raw.slice(0, 3000)).toBe('clock_no_frame');
      expect(r.json?.error?.message).toContain('iwsdk clock advance 1f');
      expect(r.raw).not.toContain('AgentSession');
    }, 300_000);
  },
);

// `browser screenshot` shows the frame the page is frozen at, also when the last advance drew nothing or a script
// changed the scene since. Looking moves no time.
describe.skipIf(sessionReason != null)(
  'agent time: a screenshot is never an old image (poke)',
  () => {
    it('draws the frozen frame after `--capture none` and after a script changed the scene', async () => {
      const dir = isolatedCopy(POKE_DIR);
      const { ok, status } = session(dir);
      const shot = (name: string) => {
        const file = path.join(dir, `${name}.png`);
        ok(['browser', 'screenshot', '--output-file', file]);
        return fs.readFileSync(file).toString('base64');
      };
      const headTo = (z: number, ...capture: string[]) => {
        ok([
          'xr',
          'set-transform',
          '--input-json',
          JSON.stringify({ device: 'headset', position: { x: 0, y: 1.6, z } }),
        ]);
        ok(['clock', 'advance', '100ms', ...capture]);
      };
      fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, 'scripts', 'hide.mjs'),
        'export default ({ page }) => page.evaluate(() => { FRAMEWORK_MCP_RUNTIME.world.scene.visible = false; });\n',
      );
      ok([...agentUp, '--allow-browser-automation']);
      ok(['clock', 'advance', '3s', '--until', 'quiet for 500ms']);
      ok(['xr', 'enter']);
      headTo(0);
      const before = shot('before');
      headTo(-0.4, '--capture', 'none');
      const { frame, timeMs } = status();
      const moved = shot('moved');
      expect(moved).not.toBe(before);
      expect(shot('again')).toBe(moved);
      expect(status()).toMatchObject({ frame, timeMs });

      // A script that changes the scene itself: no frame has to run first.
      ok(['browser', 'run', 'scripts/hide.mjs']);
      expect(shot('hidden')).not.toBe(moved);
      expect(status()).toMatchObject({ frame, timeMs });
    }, 300_000);
  },
);

// `--until error` covers the app's frame loop in XR too: IWER runs XR frame callbacks and reports a throw from one
// (WebXR "report the exception") through `reportError`, so it reaches the window `error` event and errors[] as a
// throw from a flat requestAnimationFrame does. A poke copy with a system that throws once when a flag is set.
const BOOM_TS = `import { createSystem } from '@iwsdk/core';

export class BoomSystem extends createSystem({}) {
  update(): void {
    const g = globalThis as { __boomArmed?: boolean };
    if (g.__boomArmed) {
      g.__boomArmed = false;
      throw new Error('boom in update');
    }
  }
}
`;

describe.skipIf(sessionReason != null)(
  'agent time: --until error catches a throw in the frame loop (poke + a throwing system)',
  () => {
    it.each([
      ['flat', false],
      ['XR', true],
    ])(
      '%s: a system that throws stops `--until error` with exit 5',
      async (_mode, xr) => {
        const dir = isolatedCopy(POKE_DIR);
        fs.writeFileSync(path.join(dir, 'src', 'boom.ts'), BOOM_TS);
        const index = path.join(dir, 'src', 'index.ts');
        fs.writeFileSync(
          index,
          fs
            .readFileSync(index, 'utf8')
            .replace(
              "import { RobotSystem } from './robot.js';",
              "import { RobotSystem } from './robot.js';\nimport { BoomSystem } from './boom.js';",
            )
            .replace(
              'world.registerSystem(RobotSystem);',
              'world.registerSystem(RobotSystem);\n  world.registerSystem(BoomSystem);',
            ),
        );
        expect(fs.readFileSync(index, 'utf8')).toContain(
          'world.registerSystem(BoomSystem);',
        );
        fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
        fs.writeFileSync(
          path.join(dir, 'scripts', 'arm.mjs'),
          `export default async ({ page }) => page.evaluate(() => { globalThis.__boomArmed = true; return 'armed'; });\n`,
        );
        const cli = cliOf(dir);
        const ok = (args: string[]) => {
          const r = run(cli, dir, args);
          expect(r.rc, `${args.join(' ')}\n${r.raw.slice(0, 3000)}`).toBe(0);
          return r.json;
        };
        ok([
          'dev',
          'up',
          '--ai-mode',
          'agent',
          '--runtime',
          'node',
          '--clock',
          'agent',
          '--allow-browser-automation',
        ]);
        ok(['clock', 'advance', '3s', '--until', 'quiet for 500ms']);
        if (xr) {
          ok(['xr', 'enter']);
          ok(['clock', 'advance', '2s', '--until', 'xr presenting']);
        }
        // Nothing throws before the flag is set.
        const before = ok(['clock', 'advance', '10f']);
        expect(before?.errors ?? [], JSON.stringify(before)).toEqual([]);
        ok(['browser', 'run', 'scripts/arm.mjs']);
        const r = run(cli, dir, ['clock', 'advance', '1s', '--until', 'error']);
        expect(r.rc, r.raw.slice(0, 3000)).toBe(5);
        expect(r.json?.stop?.reason).toBe('condition');
        const errors = (r.json?.errors ?? []) as Array<{ message?: string }>;
        expect(errors.length, JSON.stringify(errors)).toBe(1);
        expect(errors[0]?.message).toContain('boom in update');
      },
      600_000,
    );
  },
);

// A command that fails part-way must not leave an unjournaled change: a `browser interact` batch is checked whole
// before any step runs (a `wait` on agent time runs nothing), a step that still fails journals only the steps before
// it, and an `xr set-device-state` that would fail is refused before it changes anything. A poke copy whose key
// presses are counted in ECS, so the digest sees a missing or extra press.
const KEY_COUNT_TS = `import { createComponent, Types } from '@iwsdk/core';
import type { World } from '@iwsdk/core';

export const KeyCount = createComponent('KeyCount', {
  presses: { type: Types.Int32, default: 0 },
});

export function installKeyCount(world: World): void {
  const entity = world.createEntity();
  entity.addComponent(KeyCount);
  window.addEventListener('keydown', () => {
    entity.setValue(KeyCount, 'presses', (entity.getValue(KeyCount, 'presses') ?? 0) + 1);
  });
}
`;

describe.skipIf(sessionReason != null)(
  'agent time: commands that fail part-way (poke + a key counter)',
  () => {
    it('journal exactly what reached the app', async () => {
      const dir = isolatedCopy(POKE_DIR);
      fs.writeFileSync(path.join(dir, 'src', 'key-count.ts'), KEY_COUNT_TS);
      const index = path.join(dir, 'src', 'index.ts');
      fs.writeFileSync(
        index,
        fs
          .readFileSync(index, 'utf8')
          .replace(
            "import { RobotSystem } from './robot.js';",
            "import { RobotSystem } from './robot.js';\nimport { installKeyCount } from './key-count.js';",
          )
          .replace(
            'world.registerSystem(RobotSystem);',
            'world.registerSystem(RobotSystem);\n  installKeyCount(world);',
          ),
      );
      expect(fs.readFileSync(index, 'utf8')).toContain(
        'installKeyCount(world);',
      );
      const { cli, ok, status, journalText } = session(dir);
      ok([...agentUp, '--allow-browser-automation']);
      ok(['clock', 'advance', '3s', '--until', 'quiet for 500ms']);
      const found = ok([
        'ecs',
        'find',
        '--input-json',
        '{"withComponents":["KeyCount"]}',
      ]);
      const entities = (found?.entities ?? found?.result?.entities) as Array<{
        entityIndex?: number;
        index?: number;
      }>;
      expect(entities, JSON.stringify(found)).toHaveLength(1);
      const keyEntity = entities[0]!.entityIndex ?? entities[0]!.index;
      const presses = () =>
        ok([
          'clock',
          'advance',
          '1f',
          '--trace',
          `KeyCount.presses on #${keyEntity}`,
          '--raw',
        ]) as { trace: Array<{ end: { value: number } }> };
      const interact = (steps: unknown[]) => {
        const r = run(cli, dir, [
          'browser',
          'interact',
          '--input-json',
          JSON.stringify({ steps }),
        ]);
        return (r.json?.result ?? r.json) as {
          success: boolean;
          completed: unknown[];
          failure?: { index: number; code?: string; recovery: string };
        };
      };
      const commandsBefore = () => status().journal.commands as number;

      // 1. A batch with a wait (the Chromium habit) runs nothing and journals nothing.
      let before = commandsBefore();
      const waited = interact([
        { action: 'press', key: 'a' },
        { action: 'wait', durationMs: 200 },
        { action: 'press', key: 'a' },
      ]);
      expect(waited).toMatchObject({ success: false, completed: [] });
      expect(waited.failure).toMatchObject({
        index: 1,
        code: 'clock_owns_time',
      });
      expect(waited.failure?.recovery).toContain('iwsdk clock advance 200ms');
      expect(commandsBefore()).toBe(before);
      expect(presses().trace[0]!.end.value).toBe(0);

      // 2. A step that fails while running (a locator that matches nothing): the press before it ran and is
      //    journaled as a batch of that one step.
      before = commandsBefore();
      const partial = interact([
        { action: 'press', key: 'b' },
        {
          action: 'click',
          locator: { role: 'button', name: 'No such button' },
        },
        { action: 'press', key: 'c' },
      ]);
      expect(partial.success).toBe(false);
      expect(partial.completed).toHaveLength(1);
      expect(partial.failure?.index).toBe(1);
      expect(partial.failure?.code).toBeTruthy();
      expect(partial.failure?.recovery).not.toMatch(/retry from this step/);
      expect(commandsBefore()).toBe(before + 1);
      expect(presses().trace[0]!.end.value).toBe(1);

      // 3. xr set-device-state that fails (an unknown hand pose after a controller change) changes nothing.
      ok(['xr', 'enter']);
      ok(['clock', 'advance', '2s', '--until', 'xr presenting']);
      const leftBefore = ok([
        'xr',
        'get-transform',
        '--input-json',
        '{"device":"controller-left"}',
      ]);
      before = commandsBefore();
      const refused = run(cli, dir, [
        'xr',
        'set-device-state',
        '--input-json',
        JSON.stringify({
          state: {
            controllers: { left: { position: { x: 0.4, y: 1, z: -0.2 } } },
            hands: { right: { poseId: 'no-such-pose' } },
          },
        }),
      ]);
      // On agent time the input is queued (and journaled); it fails in the next frame, having changed nothing.
      expect(refused.rc, refused.raw.slice(0, 2000)).toBe(0);
      const applied = ok(['clock', 'advance', '10f', '--raw']) as {
        inputs: Array<{ command: string; error?: { message?: string } }>;
      };
      const failedInput = applied.inputs.find(
        (i) => i.command === 'set_device_state',
      );
      expect(JSON.stringify(applied.inputs)).toContain('no-such-pose');
      expect(failedInput?.error, JSON.stringify(applied.inputs)).toBeTruthy();
      const leftAfter = ok([
        'xr',
        'get-transform',
        '--input-json',
        '{"device":"controller-left"}',
      ]);
      expect(
        JSON.stringify(leftAfter?.position ?? leftAfter?.result?.position),
      ).toBe(
        JSON.stringify(leftBefore?.position ?? leftBefore?.result?.position),
      );
      expect(commandsBefore()).toBe(before + 2); // the queued input and the advance

      const journal = journalText();
      expect(journal).toContain('{"action":"press","key":"b"}');
      expect(journal).not.toContain('"key":"c"');
      expect(journal).not.toContain('No such button');
    }, 900_000);
  },
);

// Commands whose page is replaced while they run: a key that reloads the page, a key handler that writes storage
// and then never returns (the command timeout relaunches the page), and a `browser run` whose page.evaluate never
// returns. Each was applied, so it is journaled ahead of the new page's lines. Storage is mirrored into ECS, so the digest sees a missing key. Also: an `--output-dir`
// that can't be created is refused before anything changes (under /proc Node's recursive mkdir would spin).
const PAGE_KEYS_TS = `import { createComponent, Types } from '@iwsdk/core';
import type { World } from '@iwsdk/core';

export const Keys = createComponent('Keys', {
  stored: { type: Types.String, default: '' },
});

export function installPageKeys(world: World): void {
  const entity = world.createEntity();
  entity.addComponent(Keys);
  const sync = () => entity.setValue(Keys, 'stored', localStorage.getItem('keys') ?? '');
  sync();
  window.addEventListener('keydown', (e) => {
    localStorage.setItem('keys', (localStorage.getItem('keys') ?? '') + e.key);
    sync();
    if (e.key === 'n') location.reload();
    if (e.key === 'h') {
      for (;;) {}
    }
  });
}
`;

describe.skipIf(sessionReason != null)(
  'agent time: commands whose page navigates or hangs (poke + key handlers)',
  () => {
    it('are journaled ahead of the navigation or relaunch; a bad --output-dir changes nothing', async () => {
      const dir = isolatedCopy(POKE_DIR);
      fs.writeFileSync(path.join(dir, 'src', 'page-keys.ts'), PAGE_KEYS_TS);
      const index = path.join(dir, 'src', 'index.ts');
      fs.writeFileSync(
        index,
        fs
          .readFileSync(index, 'utf8')
          .replace(
            "import { RobotSystem } from './robot.js';",
            "import { RobotSystem } from './robot.js';\nimport { installPageKeys } from './page-keys.js';",
          )
          .replace(
            'world.registerSystem(RobotSystem);',
            'world.registerSystem(RobotSystem);\n  installPageKeys(world);',
          ),
      );
      expect(fs.readFileSync(index, 'utf8')).toContain(
        'installPageKeys(world);',
      );
      fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, 'scripts', 'hang.mjs'),
        `export default async ({ page }) => page.evaluate(() => { localStorage.setItem('keys', (localStorage.getItem('keys') ?? '') + 's'); for (;;) {} });\n`,
      );
      const { cli, ok, status, journalText } = session(dir);
      ok([...agentUp, '--allow-browser-automation']);
      ok(['clock', 'advance', '3s', '--until', 'quiet for 500ms']);

      // An --output-dir that can't be created: refused at once, and the session is untouched.
      const startedAt = Date.now();
      const bad = run(cli, dir, [
        'clock',
        'advance',
        '10f',
        '--output-dir',
        '/proc/nope',
      ]);
      expect(bad.rc, bad.raw.slice(0, 2000)).toBe(1);
      expect(bad.raw).toContain('clock_bad_output_dir');
      expect(Date.now() - startedAt).toBeLessThan(20_000);
      expect(status().advancing).toBeNull();
      ok(['clock', 'advance', '10f']);

      // A key that reloads the page: steps up to it are journaled ahead of page 2, the rest don't run.
      const interact = (steps: unknown[], timeoutMs?: number) =>
        run(
          cli,
          dir,
          ['browser', 'interact', '--input-json', JSON.stringify({ steps })],
          timeoutMs,
        );
      const nav = interact([
        { action: 'press', key: 'a' },
        { action: 'press', key: 'n' },
        { action: 'press', key: 'b' },
      ]);
      expect(nav.raw).toContain('clock_page_replaced');
      for (let i = 0; i < 30 && status().page !== 2; i++) {
        await sleep(500);
      }
      expect(status().page).toBe(2);
      expect(await runtimeChildren(dir)).toBe(1);
      ok(['clock', 'advance', '1s']);

      // A key handler that never returns: the command is answered at the caller's deadline (`clock_still_running`,
      // applied), the child's watchdog stops the page code, and the page is relaunched in the same run.
      const hang = interact(
        [
          { action: 'press', key: 'c' },
          { action: 'press', key: 'h' },
        ],
        120_000,
      );
      expect(hang.rc, hang.raw.slice(0, 2000)).toBe(1);
      expect(hang.raw).toContain('clock_still_running');
      for (
        let i = 0;
        i < 90 && (status().page !== 3 || status().loading != null);
        i++
      ) {
        await sleep(1000);
      }
      expect(status().page).toBe(3);
      expect(await runtimeChildren(dir)).toBe(1);
      ok(['clock', 'advance', '1s']);

      // A browser run whose evaluate never returns: relaunched in the same run, not the end of the run.
      const runNumber = status().run;
      const script = run(
        cli,
        dir,
        ['browser', 'run', 'scripts/hang.mjs'],
        180_000,
      );
      expect(script.rc, script.raw.slice(0, 2000)).not.toBe(0);
      let after = status();
      for (let i = 0; i < 90 && after?.page !== 4; i++) {
        await sleep(1000);
        after = status();
      }
      expect(after.run).toBe(runNumber);
      expect(after.page).toBe(4);
      // The relaunched page boots after the runner gave up; clock_busy ("a page is loading") until then.
      for (let i = 0; i < 60; i++) {
        const probe = run(cli, dir, ['clock', 'advance', '@0f']);
        if (probe.rc === 0 || !probe.raw.includes('clock_busy')) {
          break;
        }
        await sleep(1000);
      }
      const final = ok([
        'clock',
        'advance',
        '10f',
        '--trace',
        'js localStorage.getItem("keys")',
        '--raw',
      ]) as { trace: Array<{ end: { value: unknown } }> };
      expect(final.trace[0]!.end.value).toBe('anchs');
      expect(await runtimeChildren(dir)).toBe(1);

      const journal = journalText();
      const lines = journal.split('\n');
      const navLine = lines.findIndex((l) => l.includes('"key":"n"'));
      expect(navLine).toBeGreaterThan(0);
      expect(lines.slice(navLine + 1).join('\n')).toMatch(/^# --- page 2/m);
      expect(journal).not.toContain('"key":"b"');
      const hangLine = lines.findIndex((l) => l.includes('"key":"h"'));
      expect(lines[hangLine + 1]).toMatch(/^# --- relaunched: /);
      const scriptLine = lines.findIndex((l) => l.includes('scripts/hang.mjs'));
      expect(lines[scriptLine + 1]).toMatch(/^# => \{"ok":false/);
      expect(lines[scriptLine + 2]).toMatch(/^# --- relaunched: /);
      expect(status().page).toBe(4);
      expect(await runtimeChildren(dir)).toBe(1);
    }, 1_500_000);
  },
);

// A `js` condition that never returns is stopped like page code that never returns: `stalled`, with its stack.
describe.skipIf(sessionReason != null)(
  'agent time: a js condition that loops (poke)',
  () => {
    it('is stopped as stalled with stop.stack, and a fresh page loads in the same run', async () => {
      const dir = isolatedCopy(POKE_DIR);
      const { cli, ok, status } = session(dir);
      ok(agentUp);
      const runNumber = status().run;
      const r = run(
        cli,
        dir,
        ['clock', 'advance', '2s', '--until', 'js (() => { for (;;) {} })()'],
        180_000,
      );
      expect(r.rc, r.raw.slice(0, 2000)).toBe(4);
      expect(r.json?.stop?.reason).toBe('stalled');
      expect(String(r.json?.stop?.stack ?? '')).not.toBe('');
      expect(status().run).toBe(runNumber);
      expect(status().page).toBe(2);
    }, 600_000);
  },
);

// Handlers reached through relayed commands and frames that navigate or hang (an `xr enter` whose session handler
// reloads the page, an `ecs set-component` whose query handler reloads or never returns, a frame that reloads or
// hangs), plus a navigation with `location.assign` that later runs must not inherit. After every path the dev server
// has exactly one runtime child.
const J7_TS = `import { createComponent, createSystem, Types, eq } from '@iwsdk/core';

export const J7 = createComponent('J7', {
  mode: { type: Types.String, default: '' },
});
const g = globalThis as any;
const spin = () => {
  for (;;) {}
};
export class J7System extends createSystem({
  hang: { required: [J7], where: [eq(J7, 'mode', 'hang')] },
  nav: { required: [J7], where: [eq(J7, 'mode', 'nav')] },
}) {
  init() {
    this.world.createEntity().addComponent(J7);
    this.queries.hang.subscribe('qualify', () => spin());
    this.queries.nav.subscribe('qualify', () => location.reload());
    window.addEventListener('keydown', (ev) => {
      if (ev.key === 'y') g.__xrNav = true;
      if (ev.key === 'n') g.__frameNav = true;
      if (ev.key === 'f') g.__frameHang = true;
      if (ev.key === 'g') location.assign(location.pathname + '?g=1');
    });
    (this.world as any).renderer.xr.addEventListener('sessionstart', () => {
      if (g.__xrNav) location.reload();
    });
  }
  update() {
    if (g.__frameNav) {
      g.__frameNav = false;
      location.reload();
    }
    if (g.__frameHang) {
      g.__frameHang = false;
      spin();
    }
  }
}
`;

/** Adds the J7 probe system to a poke copy. */
function installJ7(dir: string): void {
  fs.writeFileSync(path.join(dir, 'src', 'j7.ts'), J7_TS);
  const index = path.join(dir, 'src', 'index.ts');
  fs.writeFileSync(
    index,
    fs
      .readFileSync(index, 'utf8')
      .replace(
        "import { RobotSystem } from './robot.js';",
        "import { RobotSystem } from './robot.js';\nimport { J7System } from './j7.js';",
      )
      .replace(
        'world.registerSystem(RobotSystem);',
        'world.registerSystem(RobotSystem);\n  world.registerSystem(J7System);',
      ),
  );
  expect(fs.readFileSync(index, 'utf8')).toContain(
    'world.registerSystem(J7System);',
  );
}

/** A client of the dev server's command socket, as the CLI and MCP connect to it (requests sent with no delay). */
async function commandSocket(dir: string) {
  const runtime = path.join(dir, '.iwsdk', 'runtime');
  const info = JSON.parse(
    fs.readFileSync(path.join(runtime, 'session.json'), 'utf8'),
  ) as { localUrl: string; port: number; sessionId: string };
  const credential = JSON.parse(
    fs.readFileSync(path.join(runtime, 'command-credential.json'), 'utf8'),
  ) as { commandToken: string };
  const ws = new WebSocket(
    `${info.localUrl.startsWith('https:') ? 'wss' : 'ws'}://127.0.0.1:${info.port}/__iwer_mcp`,
    { rejectUnauthorized: false },
  );
  await new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
  const waiting = new Map<string, (m: Record<string, unknown>) => void>();
  ws.on('message', (raw) => {
    const m = JSON.parse(raw.toString()) as Record<string, unknown>;
    if (m.progress === undefined) {
      waiting.get(String(m.id))?.(m);
      waiting.delete(String(m.id));
    }
  });
  let seq = 0;
  return {
    call: (method: string, params: Record<string, unknown> = {}) =>
      new Promise<Record<string, unknown>>((resolve) => {
        const id = `m1-${++seq}`;
        waiting.set(id, resolve);
        ws.send(
          JSON.stringify({
            id,
            method,
            params,
            commandToken: credential.commandToken,
            expectedSessionId: info.sessionId,
          }),
        );
      }),
    close: () => ws.close(),
  };
}

// A SIGKILLed child's IPC channel stays open for 24-100 ms. A command written then was answered
// `applied` and journaled although it never ran. The child now acknowledges each request before it runs it.
describe.skipIf(sessionReason != null)(
  'agent time: a command sent right after kill -9 of the page (poke + J7 probe)',
  () => {
    it('never ran unless the child acknowledged it: not_executed and unjournaled, or applied and journaled', async () => {
      const dir = isolatedCopy(POKE_DIR);
      installJ7(dir);
      const { ok, journalText } = session(dir);
      ok(agentUp);
      const socket = await commandSocket(dir);
      const errorData = (m: Record<string, unknown>) =>
        (m.error as { data?: { code?: string; outcome?: string } } | undefined)
          ?.data;
      // The page is up again (after the previous kill's relaunch): one child, and a command answers.
      const ready = async (): Promise<number> => {
        for (let i = 0; i < 300; i++) {
          const status = (await socket.call('clock_status')).result as
            | { ready?: boolean }
            | undefined;
          const server = serverPid(dir);
          if (
            status?.ready &&
            server != null &&
            runtimeChildPids(server).length === 1
          ) {
            const found = await socket.call('ecs_find_entities', {
              withComponents: ['J7'],
            });
            type Found = Array<{ entityIndex?: number; index?: number }>;
            const result = found.result as
              | { entities?: Found; result?: { entities?: Found } }
              | undefined;
            const entities = result?.entities ?? result?.result?.entities;
            const first = entities?.[0];
            if (!found.error && first) {
              return (first.entityIndex ?? first.index)!;
            }
          }
          await sleep(100);
        }
        throw new Error('the page did not come back after the kill');
      };
      const results: Array<{
        gap: number;
        value: string;
        code: string | null;
        outcome?: string;
      }> = [];
      const gaps = [0, 0, 0, 3, 3, 10, 10, 30, 30];
      for (const [i, gap] of gaps.entries()) {
        const entityIndex = await ready();
        const children = runtimeChildPids(serverPid(dir)!);
        const value = `m1x${i}x`;
        for (const pid of children) {
          process.kill(pid, 'SIGKILL');
        }
        if (gap) {
          await sleep(gap);
        }
        const reply = await socket.call('ecs_set_component', {
          entityIndex,
          componentId: 'J7',
          field: 'mode',
          value,
        });
        const data = errorData(reply);
        results.push({
          gap,
          value,
          code: data?.code ?? null,
          ...(data?.outcome ? { outcome: data.outcome } : {}),
        });
      }
      await ready();
      const journal = journalText();
      const shown = JSON.stringify(results);
      for (const r of results) {
        const lines = journal.split(`"value":"${r.value}"`).length - 1;
        if (r.code === 'clock_page_replaced') {
          expect(['applied', 'not_executed'], shown).toContain(r.outcome);
          expect(lines, `${r.value}: ${shown}`).toBe(
            r.outcome === 'applied' ? 1 : 0,
          );
        } else if (r.code === null) {
          expect(lines, `${r.value}: ${shown}`).toBe(1);
        } else {
          expect(r.code, shown).toBe('clock_busy');
          expect(lines, `${r.value}: ${shown}`).toBe(0);
        }
      }
      // The window was hit (before the fix, 8 of 8 at 0 ms were answered applied and journaled).
      expect(
        results.filter(
          (r) =>
            r.gap === 0 &&
            r.code === 'clock_page_replaced' &&
            r.outcome === 'not_executed',
        ).length,
        shown,
      ).toBeGreaterThan(0);
      expect(
        results.some((r) => r.outcome === 'applied'),
        shown,
      ).toBe(false);
      // A code edit shows in status at once (it used to wait for the next advance).
      const j7File = path.join(dir, 'src', 'j7.ts');
      fs.appendFileSync(j7File, '\n// edited\n');
      let codeChanged: unknown = null;
      for (let i = 0; i < 100 && codeChanged == null; i++) {
        await sleep(100);
        codeChanged = (
          (await socket.call('clock_status')).result as {
            codeChanged?: unknown;
          }
        )?.codeChanged;
      }
      expect(JSON.stringify(codeChanged)).toContain('j7.ts');
      socket.close();
      expect(await runtimeChildren(dir)).toBe(1);
    }, 600_000);
  },
);

describe.skipIf(sessionReason != null)(
  'agent time: relayed commands and frames that navigate or hang (poke + J7 probe)',
  () => {
    it('keeps one runtime child after every path', async () => {
      const dir = isolatedCopy(POKE_DIR);
      installJ7(dir);
      const { cli, ok, status } = session(dir);
      ok(agentUp);
      expect(await runtimeChildren(dir)).toBe(1);
      const ready = async () => {
        // A page the app navigated to may still be booting: clock_busy until then.
        for (let i = 0; i < 90; i++) {
          const probe = run(cli, dir, ['clock', 'status']);
          if (
            probe.json?.state !== 'booting' &&
            probe.json?.advancing == null
          ) {
            const busy = run(cli, dir, ['clock', 'advance', '@0f']);
            if (!busy.raw.includes('clock_busy')) {
              return;
            }
          }
          await sleep(1000);
        }
      };
      const j7 = () => {
        const found = ok([
          'ecs',
          'find',
          '--input-json',
          '{"withComponents":["J7"]}',
        ]);
        const entities = (found?.entities ?? found?.result?.entities) as Array<{
          entityIndex?: number;
          index?: number;
        }>;
        return entities[0]!.entityIndex ?? entities[0]!.index;
      };
      const press = (key: string) =>
        run(cli, dir, [
          'browser',
          'interact',
          '--input-json',
          JSON.stringify({ steps: [{ action: 'press', key }] }),
        ]);
      ok(['clock', 'advance', '3s', '--until', 'quiet for 500ms']);

      // 1. xr enter, whose session handler reloads the page.
      press('y');
      run(cli, dir, ['xr', 'enter'], 120_000);
      await ready();
      ok(['clock', 'advance', '1s']);
      expect(status().page).toBe(2);
      expect(await runtimeChildren(dir)).toBe(1);

      // 2. ecs set-component whose query handler reloads the page (settle of a relayed command).
      run(cli, dir, [
        'ecs',
        'set-component',
        '--input-json',
        JSON.stringify({
          entityIndex: j7(),
          componentId: 'J7',
          field: 'mode',
          value: 'nav',
        }),
      ]);
      await ready();
      ok(['clock', 'advance', '1s']);
      expect(status().page).toBe(3);
      expect(await runtimeChildren(dir)).toBe(1);

      // 3. ecs set-component whose query handler never returns: answered at the caller's deadline
      //    (`clock_still_running`, applied); the watchdog stops the page code and the page is relaunched.
      const hang = run(
        cli,
        dir,
        [
          'ecs',
          'set-component',
          '--input-json',
          JSON.stringify({
            entityIndex: j7(),
            componentId: 'J7',
            field: 'mode',
            value: 'hang',
          }),
        ],
        180_000,
      );
      expect(hang.raw).toContain('clock_still_running');
      await ready();
      ok(['clock', 'advance', '1s']);
      expect(status().page).toBe(4);
      expect(await runtimeChildren(dir)).toBe(1);

      // 4. A frame that reloads (navigation inside an advance) and a frame that hangs (stalled, relaunched).
      press('n');
      const nav = run(cli, dir, ['clock', 'advance', '1s']);
      expect(nav.rc, nav.raw.slice(0, 2000)).toBe(3);
      expect(await runtimeChildren(dir)).toBe(1);
      press('f');
      const stall = run(cli, dir, ['clock', 'advance', '1s'], 240_000);
      expect(stall.rc, stall.raw.slice(0, 2000)).toBe(4);
      await ready();
      expect(await runtimeChildren(dir)).toBe(1);

      // 5. A reload, then a navigation with location.assign: later runs must start at the start URL again.
      ok(['browser', 'reload']);
      expect(await runtimeChildren(dir)).toBe(1);
      ok(['clock', 'advance', '10f']);
      press('g');
      await ready();
      ok([
        'clock',
        'advance',
        '10f',
        '--until',
        'js location.search == "?g=1"',
      ]);
      expect(await runtimeChildren(dir)).toBe(1);
    }, 2_400_000);
  },
);

// Concurrency and failed boots: a state-changing command sent while another command hangs on the page answers
// clock_busy (and is not journaled out of order); a navigation into a page whose boot never returns leaves no page,
// commands answer clock_app_not_ready with the stack, and `browser reload` boots a page again; a relaunch before
// the run's first command (the child killed) is logged; a script that throws "timed out after" is not reported
// as a replaced page. The dev server (its PID) survives it all.
describe.skipIf(sessionReason != null)(
  'agent time: concurrent commands, a boot that hangs, a relaunch before the first command (poke + J7 probe)',
  () => {
    it('refuses what would overlap, recovers from the boot hang', async () => {
      const dir = isolatedCopy(POKE_DIR);
      fs.writeFileSync(
        path.join(dir, 'src', 'j7.ts'),
        J7_TS.replace(
          "if (ev.key === 'g') location.assign(location.pathname + '?g=1');",
          "if (ev.key === 'g') location.assign(location.pathname + '?g=1');\n      if (ev.key === 'b') location.assign(location.pathname + '?spin=1');",
        ),
      );
      const index = path.join(dir, 'src', 'index.ts');
      fs.writeFileSync(
        index,
        "if (new URLSearchParams(location.search).has('spin')) {\n  for (;;) {}\n}\n" +
          fs
            .readFileSync(index, 'utf8')
            .replace(
              "import { RobotSystem } from './robot.js';",
              "import { RobotSystem } from './robot.js';\nimport { J7System } from './j7.js';",
            )
            .replace(
              'world.registerSystem(RobotSystem);',
              'world.registerSystem(RobotSystem);\n  world.registerSystem(J7System);',
            ),
      );
      fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
      fs.writeFileSync(
        path.join(dir, 'scripts', 'selftimeout.mjs'),
        "export default async () => { throw new Error('upstream fetch timed out after 3000ms'); };\n",
      );
      const { cli, ok, status } = session(dir);
      ok([...agentUp, '--allow-browser-automation']);
      const serverPid = () =>
        (
          JSON.parse(
            fs.readFileSync(
              path.join(dir, '.iwsdk', 'runtime', 'session.json'),
              'utf8',
            ),
          ) as { pid: number }
        ).pid;
      const pid = serverPid();
      const ready = async () => {
        for (let i = 0; i < 120; i++) {
          const probe = run(cli, dir, ['clock', 'advance', '@0f']);
          if (
            !probe.raw.includes('clock_busy') &&
            !probe.raw.includes('(re)starting')
          ) {
            return;
          }
          await sleep(1000);
        }
      };

      // 1. The runtime child dies before the first command: relaunched in the same run (a leading relaunch line).
      const child = (
        spawnSync('ps', ['-o', 'pid=,args=', '--ppid', String(pid)], {
          encoding: 'utf8',
        }).stdout ?? ''
      )
        .split('\n')
        .find((line) => line.includes('--experimental-vm-modules'));
      expect(child, 'runtime child').toBeTruthy();
      process.kill(Number(child!.trim().split(/\s+/)[0]), 'SIGKILL');
      for (let i = 0; i < 60 && status().page !== 2; i++) {
        await sleep(500);
      }
      await ready();
      ok(['clock', 'advance', '3s', '--until', 'quiet for 500ms']);
      expect(await runtimeChildren(dir)).toBe(1);

      // 2. A command hangs on the page; an advance and a reload sent meanwhile answer clock_busy.
      const found = ok([
        'ecs',
        'find',
        '--input-json',
        '{"withComponents":["J7"]}',
      ]);
      const entities = (found?.entities ?? found?.result?.entities) as Array<{
        entityIndex?: number;
        index?: number;
      }>;
      const j7 = entities[0]!.entityIndex ?? entities[0]!.index;
      const hanging = spawn(
        process.execPath,
        [
          cliOf(dir),
          'ecs',
          'set-component',
          '--input-json',
          JSON.stringify({
            entityIndex: j7,
            componentId: 'J7',
            field: 'mode',
            value: 'hang',
          }),
          '--raw',
        ],
        { cwd: dir, env: cliEnv(), stdio: 'ignore' },
      );
      const hangDone = new Promise<void>((resolve) =>
        hanging.on('exit', () => resolve()),
      );
      await sleep(3000);
      const advance = run(cli, dir, ['clock', 'advance', '1f']);
      expect(advance.rc, advance.raw.slice(0, 2000)).toBe(1);
      expect(advance.raw).toContain('clock_busy');
      const reload = run(cli, dir, ['browser', 'reload']);
      expect(reload.raw).toContain('clock_busy');
      await hangDone;
      await ready();
      ok(['clock', 'advance', '1f']);
      expect(status().advancing).toBeNull();
      expect(await runtimeChildren(dir)).toBe(1);

      // 3. A script that throws "timed out after" itself: a failed script, not a replaced page.
      const pageBefore = status().page;
      const thrown = run(cli, dir, [
        'browser',
        'run',
        'scripts/selftimeout.mjs',
      ]);
      expect(thrown.rc, thrown.raw.slice(0, 2000)).not.toBe(0);
      expect(thrown.raw).not.toContain('clock_page_replaced');
      expect(status().page).toBe(pageBefore);

      // 4. A navigation into a page whose boot never returns: no page, clock_app_not_ready with the stack.
      ok(['clock', 'advance', '1f']);
      run(
        cli,
        dir,
        [
          'browser',
          'interact',
          '--input-json',
          '{"steps":[{"action":"press","key":"b"}]}',
        ],
        240_000,
      );
      let refused = run(cli, dir, ['clock', 'advance', '1f']);
      for (let i = 0; i < 120 && refused.raw.includes('clock_busy'); i++) {
        await sleep(1000);
        refused = run(cli, dir, ['clock', 'advance', '1f']);
      }
      expect(refused.rc, refused.raw.slice(0, 2000)).toBe(1);
      expect(refused.raw).toContain('clock_app_not_ready');
      expect(refused.raw).toContain('stalled');
      ok(['browser', 'reload'], 240_000);
      ok(['clock', 'advance', '10f']);
      expect(await runtimeChildren(dir)).toBe(1);

      // The journal logs the relaunch before the first command; the dev server survived everything.
      expect(fs.readFileSync(status().journal.file as string, 'utf8')).toMatch(
        /^# --- relaunched: /m,
      );
      expect(serverPid()).toBe(pid);
    }, 3_000_000);
  },
);
