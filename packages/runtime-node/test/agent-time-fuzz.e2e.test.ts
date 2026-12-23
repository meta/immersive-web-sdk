/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The agent-time concurrency fuzzer against a real dev server: a poke copy with a probe system, driven by several
 * clients at once. CLI processes and an `iwsdk mcp stdio` client fire seeded random steps, one to three
 * operations each.
 *
 * The operations: advances (some cancelled from another client), key presses, relayed `ecs set-component`, reloads,
 * `browser run` scripts, status and cancel, `kill -9` of the runtime child, `dev down` + `dev up`.
 * Long mode adds the expensive paths:
 * - a relayed command that hangs (relaunched at its deadline);
 * - a frame that hangs (the watchdog stops it);
 * - a navigation into a page whose boot never returns;
 * - `xr enter` into a `sessionstart` that hangs;
 * - a script that never finishes.
 *
 * After every step:
 * - the dev server is alive;
 * - the session stops answering `clock_busy` within a bound;
 * - there is at most one runtime-node child, and exactly one when a page is up;
 * - `clock status` and `clock cancel` answer;
 * - every operation answered success or an expected refusal.
 * At the end there is a page again, the dev server's PID unchanged and one runtime child.
 *
 * Short mode (part of `test:dev-up`): one seed, cheap operations. Long mode: `IWSDK_CLOCK_FUZZ=long` (seeds 1-4,
 * or `IWSDK_CLOCK_FUZZ_SEEDS`, and `IWSDK_CLOCK_FUZZ_STEPS`). A failure names its seed and its steps; the log of
 * every call is written to `<tmp>/iwsdk-clock-fuzz-e2e-<seed>.log`.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  AGENT_UP,
  alive,
  appRuntimePids,
  cliEnv,
  cliOf,
  isolatedCopy,
  POKE_DIR,
  processTree,
  run,
  runtimeChildPids,
  serverPid,
  failIfRequired,
  skipReason,
  sleep,
  stopAllApps,
  stopApp,
} from './agent-time-e2e-harness.js';

const LONG = process.env.IWSDK_CLOCK_FUZZ === 'long';
const SEEDS = process.env.IWSDK_CLOCK_FUZZ_SEEDS
  ? process.env.IWSDK_CLOCK_FUZZ_SEEDS.split(',').map(Number)
  : LONG
    ? [1, 2, 3, 4]
    : [1];
const STEPS = Number(process.env.IWSDK_CLOCK_FUZZ_STEPS ?? (LONG ? 30 : 14));

const PROBE_TS = `import { createComponent, createSystem, Types, eq } from '@iwsdk/core';

export const J7 = createComponent('J7', {
  mode: { type: Types.String, default: '' },
  presses: { type: Types.Int32, default: 0 },
});
const g = globalThis as any;
const spin = () => {
  for (;;) {}
};
export class J7System extends createSystem({
  all: { required: [J7] },
  hang: { required: [J7], where: [eq(J7, 'mode', 'hang')] },
  nav: { required: [J7], where: [eq(J7, 'mode', 'nav')] },
}) {
  init() {
    this.world.createEntity().addComponent(J7);
    this.queries.hang.subscribe('qualify', () => spin());
    this.queries.nav.subscribe('qualify', () => location.reload());
    window.addEventListener('keydown', (ev) => {
      if (ev.key === 'a') {
        for (const e of this.queries.all.entities) e.setValue(J7, 'presses', (e.getValue(J7, 'presses') ?? 0) + 1);
      }
      if (ev.key === 'n') g.__frameNav = true;
      if (ev.key === 'f') g.__frameHang = true;
      if (ev.key === 'x') g.__xrHang = true;
      if (ev.key === 'g') location.assign(location.pathname + '?g=1');
      if (ev.key === 'b') location.assign(location.pathname + '?spin=1');
    });
    (this.world as any).renderer.xr.addEventListener('sessionstart', () => {
      if (g.__xrHang) spin();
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

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Answer {
  rc: number | null;
  raw: string;
  json: any;
}

/** A CLI call that runs alongside others. */
function cliAsync(
  cli: string,
  dir: string,
  args: string[],
  timeoutMs = 300_000,
): Promise<Answer> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [cli, ...args, '--raw'], {
      cwd: dir,
      env: cliEnv(),
    });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.on('exit', (code) => {
      clearTimeout(timer);
      let json: any = null;
      try {
        json = JSON.parse(out);
      } catch {
        json = null;
      }
      resolve({ rc: code, raw: out, json });
    });
  });
}

/** A minimal MCP client over `iwsdk mcp stdio` (newline-delimited JSON-RPC). */
class Mcp {
  private readonly proc: ChildProcessWithoutNullStreams;
  private seq = 0;
  private buffer = '';
  private readonly waiting = new Map<number, (message: any) => void>();

  constructor(cli: string, dir: string) {
    this.proc = spawn(process.execPath, [cli, 'mcp', 'stdio'], {
      cwd: dir,
      env: cliEnv(),
    });
    this.proc.stdout.on('data', (data) => {
      this.buffer += data;
      let nl: number;
      while ((nl = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer.slice(0, nl);
        this.buffer = this.buffer.slice(nl + 1);
        try {
          const message = JSON.parse(line);
          if (typeof message.id === 'number') {
            this.waiting.get(message.id)?.(message);
            this.waiting.delete(message.id);
          }
        } catch {}
      }
    });
  }

  private request(method: string, params: unknown, timeoutMs = 300_000) {
    const id = ++this.seq;
    return new Promise<any>((resolve) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        resolve({ error: { message: 'mcp timeout' } });
      }, timeoutMs);
      this.waiting.set(id, (message) => {
        clearTimeout(timer);
        resolve(message);
      });
      this.proc.stdin.write(
        `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`,
      );
    });
  }

  async init(): Promise<void> {
    await this.request('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'clock-fuzz', version: '1' },
    });
    this.proc.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`,
    );
  }

  async call(name: string, args: Record<string, unknown>): Promise<Answer> {
    const message = await this.request('tools/call', {
      name,
      arguments: args,
    });
    const raw = JSON.stringify(message);
    const failed = message.error != null || message.result?.isError === true;
    return { rc: failed ? 1 : 0, raw, json: message.result ?? null };
  }

  close(): void {
    this.proc.kill();
  }
}

/** Codes an operation may answer under overlap; anything else is a finding. */
const EXPECTED = [
  'clock_busy',
  'clock_app_not_ready',
  'clock_page_replaced',
  'clock_settling',
];

const sessionReason = await skipReason(POKE_DIR);
failIfRequired('agent-time fuzz e2e', sessionReason, [
  'IWSDK_CLOCK_FUZZ',
  'IWSDK_CLOCK_FUZZ_SEEDS',
]);

afterAll(() => stopAllApps());

describe.skipIf(sessionReason != null)(
  'agent time: concurrency fuzzer on a real dev server (poke + probe, CLI and MCP clients)',
  () => {
    for (const seed of SEEDS) {
      it(
        `seed ${seed}: ${STEPS} steps keep every invariant`,
        async () => {
          const rand = mulberry32(seed);
          const dir = isolatedCopy(POKE_DIR);
          fs.writeFileSync(path.join(dir, 'src', 'j7.ts'), PROBE_TS);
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
            path.join(dir, 'scripts', 'ok.mjs'),
            'export default async ({ page }) => page.evaluate(() => 1);\n',
          );
          fs.writeFileSync(
            path.join(dir, 'scripts', 'never.mjs'),
            'export default async ({ page }) => page.evaluate(() => new Promise((resolve) => { globalThis.__keep = resolve; }));\n',
          );
          const cli = cliOf(dir);
          const logFile = path.join(
            os.tmpdir(),
            `iwsdk-clock-fuzz-e2e-${seed}.log`,
          );
          fs.writeFileSync(logFile, '');
          const log = (text: string) => fs.appendFileSync(logFile, `${text}\n`);
          const steps: string[] = [];
          const fail = (what: string): never => {
            throw new Error(
              `seed ${seed}: ${what}\nsteps:\n${steps.join('\n')}\nlog: ${logFile}`,
            );
          };
          const up = () => {
            const r = run(cli, dir, [
              ...AGENT_UP,
              '--allow-browser-automation',
            ]);
            log(`dev up -> ${r.rc} ${r.raw.slice(0, 400)}`);
            if (r.rc !== 0) {
              fail(`dev up exited ${r.rc}: ${r.raw.slice(0, 2000)}`);
            }
            return serverPid(dir)!;
          };
          let pid = up();
          const mcp = new Mcp(cli, dir);
          await mcp.init();
          try {
            const call = async (
              client: 'cli' | 'mcp',
              args: string[],
              mcpTool?: [string, Record<string, unknown>],
              timeoutMs?: number,
            ): Promise<Answer> => {
              const started = Date.now();
              const answer =
                client === 'mcp' && mcpTool
                  ? await mcp.call(...mcpTool)
                  : await cliAsync(cli, dir, args, timeoutMs);
              log(
                `[${((Date.now() - started) / 1000).toFixed(1)}s] ${client} ${args.join(' ')} -> ${answer.rc} ${answer.raw.slice(0, 600)}`,
              );
              return answer;
            };
            const press = (client: 'cli' | 'mcp', key: string) => {
              const steps = { steps: [{ action: 'press', key }] };
              return call(
                client,
                ['browser', 'interact', '--input-json', JSON.stringify(steps)],
                ['browser_interact', steps],
              );
            };
            const setMode = (mode: string) => {
              const params = {
                entityIndex: probeEntity,
                componentId: 'J7',
                field: 'mode',
                value: mode,
              };
              return call(
                rand() < 0.5 ? 'cli' : 'mcp',
                [
                  'ecs',
                  'set-component',
                  '--input-json',
                  JSON.stringify(params),
                ],
                ['ecs_set_component', params],
              );
            };
            const findProbe = () => {
              const found = run(cli, dir, [
                'ecs',
                'find',
                '--input-json',
                '{"withComponents":["J7"]}',
              ]).json;
              const entities = (found?.entities ??
                found?.result?.entities ??
                []) as Array<{ entityIndex?: number; index?: number }>;
              return entities[0]?.entityIndex ?? entities[0]?.index ?? 1;
            };
            let probeEntity = findProbe();
            /** The operations, weighted; `long` ones only in long mode. */
            const ops: Array<{
              w: number;
              long?: boolean;
              name: string;
              solo?: boolean;
              run: (client: 'cli' | 'mcp') => Promise<Answer | null>;
            }> = [
              {
                w: 6,
                name: 'advance',
                run: (client) => {
                  const length = ['5f', '30f', '1s'][Math.floor(rand() * 3)]!;
                  return call(
                    client,
                    ['clock', 'advance', length],
                    ['clock_advance', { length }],
                  );
                },
              },
              {
                w: 1,
                name: 'advance+cancel',
                run: async () => {
                  const running = call('cli', ['clock', 'advance', '600s']);
                  await sleep(300 + Math.floor(rand() * 700));
                  await call('mcp', ['clock', 'cancel'], ['clock_cancel', {}]);
                  return running;
                },
              },
              { w: 4, name: 'press a', run: (c) => press(c, 'a') },
              { w: 2, name: 'press n', run: (c) => press(c, 'n') },
              { w: 1, name: 'press g', run: (c) => press(c, 'g') },
              { w: 2, name: 'set nav', run: () => setMode('nav') },
              {
                w: 2,
                name: 'reload',
                run: (client) =>
                  call(
                    client,
                    ['browser', 'reload'],
                    ['browser_reload_page', {}],
                  ),
              },
              {
                w: 1,
                name: 'run ok',
                run: () => call('cli', ['browser', 'run', 'scripts/ok.mjs']),
              },
              {
                w: 2,
                name: 'status',
                run: (client) =>
                  call(client, ['clock', 'status'], ['clock_status', {}]),
              },
              {
                w: 1,
                name: 'cancel',
                run: (client) =>
                  call(client, ['clock', 'cancel'], ['clock_cancel', {}]),
              },
              {
                w: 1,
                name: 'kill -9',
                // Alone in its step, between operations.
                solo: true,
                run: async () => {
                  const kids = runtimeChildPids(pid);
                  const child = kids[kids.length - 1];
                  if (child) {
                    process.kill(child, 'SIGKILL');
                  }
                  log(`kill -9 ${child}`);
                  return null;
                },
              },
              {
                w: 2,
                name: 'logs',
                run: (client) =>
                  call(
                    client,
                    ['browser', 'logs'],
                    ['browser_get_console_logs', {}],
                  ),
              },
              {
                w: 1,
                long: true,
                name: 'hung advance + logs',
                solo: true,
                // A frame that hangs, and `browser logs` while the advance waits for the watchdog: the logs answer
                // at once and the advance still answers `stalled` with its stack (no relaunch under it).
                run: async (client) => {
                  // It sets up its own page: after a boot that never returned there is none, so reload first.
                  if (run(cli, dir, ['clock', 'status']).json?.ready !== true) {
                    run(cli, dir, ['browser', 'reload'], 240_000);
                    await recovered('reload before the hung advance');
                  }
                  const pressed = await press(client, 'f');
                  if (
                    pressed.rc !== 0 ||
                    /success\\*"\s*:\s*false/.test(pressed.raw)
                  ) {
                    return null;
                  }
                  const advancing = call('cli', ['clock', 'advance', '2f']);
                  await sleep(3000);
                  const started = Date.now();
                  const logs = await call(
                    client,
                    ['browser', 'logs'],
                    ['browser_get_console_logs', {}],
                  );
                  if (logs.rc !== 0 || Date.now() - started > 5000) {
                    fail(
                      `browser logs during a hung advance: rc ${logs.rc} after ${Date.now() - started} ms: ${logs.raw.slice(0, 600)}`,
                    );
                  }
                  const answer = await advancing;
                  if (
                    answer.rc !== 4 ||
                    answer.json?.stop?.reason !== 'stalled' ||
                    !answer.json?.stop?.stack
                  ) {
                    fail(
                      `the hung advance answered rc ${answer.rc} ${answer.raw.slice(0, 800)} (expected stalled with a stack)`,
                    );
                  }
                  return null;
                },
              },
              {
                w: 1,
                long: true,
                name: 'set hang',
                run: () => setMode('hang'),
              },
              { w: 1, long: true, name: 'press f', run: (c) => press(c, 'f') },
              {
                w: 0.5,
                long: true,
                name: 'press b',
                run: (c) => press(c, 'b'),
              },
              {
                w: 0.5,
                long: true,
                name: 'xr enter into a hang',
                solo: true,
                run: async (client) => {
                  await press(client, 'x');
                  return call(
                    client,
                    ['xr', 'enter'],
                    ['xr_accept_session', {}],
                  );
                },
              },
              {
                w: 0.5,
                long: true,
                name: 'run never',
                run: () =>
                  call('cli', [
                    'browser',
                    'run',
                    'scripts/never.mjs',
                    '--timeout',
                    '8000',
                  ]),
              },
              {
                w: 0.3,
                long: true,
                name: 'dev down + up',
                solo: true,
                run: async () => {
                  const tree = processTree(pid);
                  const down = run(cli, dir, ['dev', 'down'], 90_000);
                  log(`dev down -> ${down.rc}`);
                  await sleep(1500);
                  // Everything the dev server had, and any runtime child of this app anywhere (reparented orphans).
                  const left = [...tree.filter(alive), ...appRuntimePids(dir)];
                  if (left.length > 0) {
                    fail(`dev down left processes ${left.join(', ')}`);
                  }
                  pid = up();
                  probeEntity = findProbe();
                  return null;
                },
              },
            ].filter((op) => LONG || !op.long);
            const total = ops.reduce((sum, op) => sum + op.w, 0);
            const pick = () => {
              let x = rand() * total;
              for (const op of ops) {
                x -= op.w;
                if (x < 0) {
                  return op;
                }
              }
              return ops[0]!;
            };
            const acceptable = (name: string, a: Answer) => {
              if (a.rc === 0) {
                // An interact batch that answered with a failure is fine only for an expected code (a replaced page).
                return (
                  !/success\\*"\s*:\s*false/.test(a.raw) ||
                  EXPECTED.some((code) => a.raw.includes(code))
                );
              }
              if (
                name.startsWith('advance') &&
                [2, 3, 4].includes(a.rc ?? -1)
              ) {
                return true;
              }
              // A page.evaluate that never settles is refused at the boundary (`clock_owns_time`: it would wait for app
              // time or for nothing), or met by a relaunch.
              if (
                name === 'run never' &&
                /clock_page_replaced|clock_owns_time/.test(a.raw)
              ) {
                return true;
              }
              return EXPECTED.some((code) => a.raw.includes(code));
            };
            const recovered = async (what: string) => {
              // Bounded: the worst case is a hang's watchdog (60 s) plus a boot.
              for (let i = 0; i < 100; i++) {
                const probe = run(
                  cli,
                  dir,
                  ['clock', 'advance', '@0f'],
                  30_000,
                );
                // A probe that timed out (no exit status) proves nothing: on a page that hangs in its next frame
                // the probe's advance meets the hang and runs until the watchdog relaunches the page.
                if (
                  probe.rc !== null &&
                  !probe.raw.includes('clock_busy') &&
                  !probe.raw.includes('(re)starting')
                ) {
                  return probe;
                }
                await sleep(1000);
              }
              return fail(`${what}: still clock_busy after 100 s`);
            };

            for (let step = 0; step < STEPS; step++) {
              const first = pick();
              const chosen = first.solo
                ? [first]
                : Array.from({ length: Math.floor(rand() * 3) }, pick)
                    .filter((op) => !op.solo)
                    .concat([first]);
              const clients = chosen.map(() =>
                rand() < 0.5 ? ('cli' as const) : ('mcp' as const),
              );
              const what = `step ${step}: ${chosen.map((op, i) => `${clients[i]} ${op.name}`).join(' | ')}`;
              steps.push(what);
              log(`=== ${what}`);
              const answers = await Promise.all(
                chosen.map(async (op, i) => {
                  if (i > 0) {
                    await sleep(Math.floor(rand() * 400));
                  }
                  return op.run(clients[i]!);
                }),
              );
              chosen.forEach((op, i) => {
                const a = answers[i];
                // A hang is reported as `stalled` with its stack; `crashed` needs a crash in the step.
                if (
                  a &&
                  op.name.startsWith('advance') &&
                  /"reason\\?"\s*:\s*\\?"crashed/.test(a.raw) &&
                  !chosen.some((o) => o.name === 'kill -9')
                ) {
                  fail(
                    `${what}: an advance answered crashed with no kill in the step: ${a.raw.slice(0, 600)}`,
                  );
                }
                if (a && !acceptable(op.name, a)) {
                  fail(
                    `${what}: ${op.name} answered rc ${a.rc}: ${a.raw.slice(0, 3000)}`,
                  );
                }
              });
              // Invariants.
              if (!alive(pid)) {
                fail(`${what}: the dev server (${pid}) died`);
              }
              await recovered(what);
              const status = run(cli, dir, ['clock', 'status'], 15_000);
              const cancel = run(cli, dir, ['clock', 'cancel'], 15_000);
              if (status.rc !== 0 || cancel.rc !== 0) {
                fail(
                  `${what}: status/cancel didn't answer: ${status.raw.slice(0, 800)} ${cancel.raw.slice(0, 800)}`,
                );
              }
              // The journal is a well-formed log: its header, command lines and comments, page comments going up.
              {
                const file = status.json?.journal?.file as string | undefined;
                const lines = file
                  ? fs.readFileSync(file, 'utf8').trimEnd().split('\n')
                  : [];
                if (lines[0] !== '# iwsdk-journal: log') {
                  fail(`${what}: journal header ${lines[0]}`);
                }
                let lastPage = 1;
                for (const line of lines) {
                  if (!line.startsWith('#') && !line.startsWith("iwsdk '")) {
                    fail(`${what}: journal line ${line}`);
                  }
                  const page = /^# --- page (\d+)/.exec(line);
                  if (page) {
                    if (Number(page[1]) <= lastPage) {
                      fail(
                        `${what}: page comment ${line} after page ${lastPage}`,
                      );
                    }
                    lastPage = Number(page[1]);
                  }
                }
              }
              // Every runtime child of this app on the machine, not only the dev server's direct children.
              let children = appRuntimePids(dir).length;
              for (let i = 0; i < 20 && children > 1; i++) {
                await sleep(500);
                children = appRuntimePids(dir).length;
              }
              if (children > 1) {
                fail(`${what}: ${children} runtime children`);
              }
              if (status.json?.ready === true && children !== 1) {
                fail(`${what}: a page is up but ${children} runtime children`);
              }
              if (step % 4 === 3) {
                probeEntity = findProbe();
              }
            }

            // The end: a page (an agent reloads after a boot that never returned), on the same dev server.
            const final = run(cli, dir, ['clock', 'status']);
            if (final.json?.ready !== true) {
              run(cli, dir, ['browser', 'reload'], 240_000);
              await recovered('final reload');
            }
            expect(serverPid(dir)).toBe(pid);
            expect(runtimeChildPids(pid)).toHaveLength(1);
          } finally {
            mcp.close();
            // This seed's dev server and its copy go now, not at afterAll: servers do not pile up across seeds, and
            // the next seed can take the same port.
            stopApp(dir, { remove: true });
          }
        },
        6 * 3_600_000,
      );
    }
  },
);
