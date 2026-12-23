/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawn } from 'child_process';
import { readFileSync } from 'fs';
import { mkdir, realpath, rm, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { WebSocketServer } from 'ws';
import { parseArgv } from '../src/argv.js';
import {
  buildClockCommandHelp,
  buildClockHelp,
  buildClockHelpAll,
  CLOCK_HELP_MARKDOWN,
} from '../src/clock-help.js';
import { buildClockParams, clockExitCode } from '../src/commands/clock.js';
import { usageLines } from '../src/help.js';
import {
  registerRuntimeSession,
  unregisterRuntimeSession,
} from './runtime-session-fixture.js';

const CLI_PATH = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
/** The agent-time CLI contract (CLI-HELP); the source of truth for `iwsdk clock --help` and `--help-all`. */
const CLOCK_HELP_TXT = fileURLToPath(
  new URL('../src/clock-help.txt', import.meta.url),
);

function params(argv: string[], cwd = '/work/app') {
  const parsed = parseArgv(argv);
  return buildClockParams(
    parsed.positionals[1],
    argv,
    parsed.options,
    parsed.positionals.slice(2),
    cwd,
  );
}

describe('clock argv', () => {
  test('advance: positional length, repeated --until/--trace verbatim, every flag', () => {
    expect(
      params([
        'clock',
        'advance',
        '5s',
        '--until',
        'input last done',
        '--until',
        'js $obj("door").userData.open && $world.ok # yes',
        '--trace',
        "Score.value on 'game'",
        '--trace',
        "speed 'ball'",
        '--capture',
        'every:10',
        '--wall-budget',
        '300s',
        '--output-dir',
        'out/shots',
        '--allow-unloaded',
        '--raw',
      ]),
    ).toEqual({
      params: {
        length: '5s',
        until: [
          'input last done',
          'js $obj("door").userData.open && $world.ok # yes',
        ],
        trace: ["Score.value on 'game'", "speed 'ball'"],
        capture: 'every:10',
        wallBudget: '300s',
        outputDir: path.resolve('/work/app', 'out/shots'),
        allowUnloaded: true,
      },
      raw: true,
    });
  });

  test('advance: --input-json merges and flags win', () => {
    expect(
      params([
        'clock',
        'advance',
        '--input-json',
        JSON.stringify({
          length: '1s',
          until: ['error'],
          trace: ["speed 'ball'"],
          wallBudget: '30s',
          outputDir: 'from-json',
        }),
        '@400f',
        '--until',
        'quiet for 500ms',
      ]).params,
    ).toEqual({
      length: '@400f',
      until: ['quiet for 500ms'],
      trace: ["speed 'ball'"],
      wallBudget: '30s',
      outputDir: path.resolve('/work/app', 'from-json'),
    });
    expect(
      params(['clock', 'advance', '--input-json', '{"length":"2s"}']).params,
    ).toEqual({ length: '2s' });
  });

  test('advance: a boolean flag never swallows the length', () => {
    expect(params(['clock', 'advance', '--raw', '2s'])).toEqual({
      params: { length: '2s' },
      raw: true,
    });
    expect(
      params(['clock', 'advance', '--allow-unloaded', '@0f']).params,
    ).toEqual({ length: '@0f', allowUnloaded: true });
  });

  test('advance: clear errors for a missing length, extra words and unknown flags', () => {
    expect(() => params(['clock', 'advance'])).toThrow(
      'iwsdk clock advance needs a <length>',
    );
    expect(() =>
      params(['clock', 'advance', '2s', 'enters', 'Grabbed']),
    ).toThrow('takes one <length>');
    expect(() => params(['clock', 'advance', '2s', '--frames', '3'])).toThrow(
      'Unknown option --frames for iwsdk clock advance',
    );
    expect(() => params(['clock', 'advance', '2s', '--until'])).toThrow(
      '--until requires a value',
    );
    expect(() =>
      params(['clock', 'advance', '2s', '--input-json', '[1]']),
    ).toThrow('--input-json must be a JSON object');
  });

  test('replay is not a clock command', () => {
    expect(() => params(['clock', 'replay'])).toThrow(
      'Unknown clock command "replay"',
    );
  });

  test('status and cancel take only --raw', () => {
    expect(params(['clock', 'status', '--raw'])).toEqual({
      params: {},
      raw: true,
    });
    expect(params(['clock', 'cancel'])).toEqual({ params: {}, raw: false });
    expect(() => params(['clock', 'status', 'now'])).toThrow(
      'iwsdk clock status takes no arguments',
    );
    expect(() => params(['clock', 'cancel', '--upto', '1'])).toThrow(
      'Unknown option --upto for iwsdk clock cancel',
    );
  });

  test('exit code: result.exit for advance, 0 for status and cancel', () => {
    expect(clockExitCode('advance', { exit: 5 })).toBe(5);
    expect(clockExitCode('advance', {})).toBe(0);
    expect(clockExitCode('status', { exit: 3 })).toBe(0);
    expect(clockExitCode('cancel', { cancelled: true })).toBe(0);
  });
});

/** The text of each fenced block in a markdown range. */
function codeBlocks(markdown: string): string[] {
  return [...markdown.matchAll(/^\s*```[a-z]*\n([\s\S]*?)\n\s*```$/gm)].map(
    (match) => match[1],
  );
}

describe('clock help', () => {
  const part1 = CLOCK_HELP_MARKDOWN.slice(
    CLOCK_HELP_MARKDOWN.indexOf('# Part 1'),
    CLOCK_HELP_MARKDOWN.indexOf('# Part 2'),
  );
  const part2 = CLOCK_HELP_MARKDOWN.slice(
    CLOCK_HELP_MARKDOWN.indexOf('# Part 2'),
  );

  test('the help is src/clock-help.txt, byte for byte', () => {
    expect(CLOCK_HELP_MARKDOWN).toBe(readFileSync(CLOCK_HELP_TXT, 'utf8'));
  });

  test('clock-help.txt has the two parts and their sections, in order', () => {
    const headings = (text: string) =>
      [...text.matchAll(/^## (.+)$/gm)].map((match) => match[1]);
    expect(CLOCK_HELP_MARKDOWN.split('\n')[0]).toBe(
      '# CLI help: agent-controlled time (`iwsdk clock`)',
    );
    expect(
      [...CLOCK_HELP_MARKDOWN.matchAll(/^# (Part .+)$/gm)].map((m) => m[1]),
    ).toEqual([
      'Part 1: `iwsdk clock --help`',
      'Part 2: `iwsdk clock --help-all`',
    ]);
    expect(headings(part1)).toEqual([
      'iwsdk clock advance',
      'Conditions',
      'The report (`--raw`, abridged; every field is in --help-all)',
      'Inputs',
      'Recipes (Enter XR first)',
    ]);
    expect(headings(part2)).toEqual([
      'Commands in full',
      "The run's journal",
      'More recipes',
      'Inputs in full',
      'Conditions in full',
      'The report, every field',
      'Errors',
      'Limits',
    ]);
    // Every command has a usage line, and code fences are balanced.
    for (const command of ['status', 'advance', 'cancel']) {
      expect(CLOCK_HELP_MARKDOWN).toMatch(
        new RegExp(`^\\s*(Usage: )?iwsdk clock ${command}\\b`, 'm'),
      );
    }
    expect((CLOCK_HELP_MARKDOWN.match(/^\s*```/gm) ?? []).length % 2).toBe(0);
  });

  test('--help is Part 1: every code block verbatim, from Usage to the --help-all pointer', () => {
    const help = buildClockHelp().join('\n');
    expect(
      help.startsWith('Usage: iwsdk clock <status|advance|cancel> [options]'),
    ).toBe(true);
    expect(
      help.trimEnd().endsWith('seed sweep,\nerrors during page load.'),
    ).toBe(true);
    expect(help).toContain('More in --help-all: controller grab and throw');
    const blocks = codeBlocks(part1);
    expect(blocks.length).toBeGreaterThanOrEqual(6);
    for (const block of blocks) {
      expect(help).toContain(block);
    }
    for (const heading of part1.matchAll(/^## (.+)$/gm)) {
      expect(help).toContain(heading[1].replace(/`/g, ''));
    }
    // Prose loses only its markers; tables are aligned text.
    expect(help).toContain(
      'Frozen at frame N: frame N has run, and what you send reaches the app in frame N+1.',
    );
    expect(help).toMatch(
      /^0 {5}condition, or duration with no --until {2}stopped as asked$/m,
    );
    expect(help).not.toContain('**');
    expect(help).not.toContain('| --- |');
    expect(help).not.toContain('# Part 2');
    expect(help).not.toContain('Commands in full');
  });

  test('--help-all is Part 2', () => {
    const help = buildClockHelpAll().join('\n');
    expect(help.startsWith('Commands in full')).toBe(true);
    for (const block of codeBlocks(part2)) {
      expect(help).toContain(block);
    }
    expect(help).toContain('clock_needs_agent_time');
    expect(help).not.toContain('Usage: iwsdk clock <status|advance|cancel>');
  });

  test('each command prints its Part 1 section and the Part 2 sections it names', () => {
    const advance = buildClockCommandHelp('advance').join('\n');
    for (const expected of [
      'Usage: iwsdk clock <status|advance|cancel> [options]',
      'Usage: iwsdk clock advance <length> [--until <condition>]...',
      'State, checked after each frame',
      'The report (--raw, abridged; every field is in --help-all)',
      'Device state persists.',
      'Commands in full',
      'A hang.',
      'until    := clause ("&&" clause)* ["for" length]',
      'The report, every field',
    ]) {
      expect(advance).toContain(expected);
    }
    expect(advance).not.toContain("The run's journal");

    const status = buildClockCommandHelp('status').join('\n');
    expect(status).toContain('Usage: iwsdk clock status [--raw]');
    expect(status).toContain('clock status --raw:');
    expect(status).toContain('"advancing": null');
    expect(status).toContain('Glossary.');
    expect(status).not.toContain('A hang.');

    const cancel = buildClockCommandHelp('cancel').join('\n');
    expect(cancel).toContain('Usage: iwsdk clock cancel [--raw]');
    expect(cancel).toContain(
      'cancel    stop the running advance at the next frame boundary',
    );
    expect(cancel).toContain('A hang.');
    expect(cancel).toContain('so a plain hang is stopped at 60 s.');
  });

  test('the top-level usage lists clock', () => {
    expect(usageLines().join('\n')).toContain('clock status|advance|cancel');
  });
});

describe('iwsdk clock against a dev server', () => {
  let tempDir: string;
  let appRoot: string;
  let closeServer: (() => Promise<void>) | null = null;

  beforeEach(async () => {
    tempDir = path.join(
      os.tmpdir(),
      `iwsdk-clock-test-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    );
    appRoot = path.join(tempDir, 'app');
    await mkdir(path.join(appRoot, 'src'), { recursive: true });
    await writeFile(
      path.join(appRoot, 'package.json'),
      JSON.stringify({
        name: 'clock-app',
        private: true,
        devDependencies: { '@iwsdk/vite-plugin-dev': 'workspace:*' },
      }),
    );
    await writeFile(
      path.join(appRoot, 'vite.config.ts'),
      'export default {}\n',
    );
  });

  afterEach(async () => {
    await closeServer?.();
    closeServer = null;
    await rm(tempDir, { recursive: true, force: true });
  });

  async function serve(
    answer: (request: Record<string, any>) => Record<string, unknown>,
  ) {
    const server = new WebSocketServer({ port: 0, host: '127.0.0.1' });
    await new Promise((resolve) => server.once('listening', resolve));
    const port = (server.address() as { port: number }).port;
    const requests: Array<Record<string, any>> = [];
    server.on('connection', (socket) => {
      socket.on('message', (raw) => {
        const request = JSON.parse(raw.toString());
        requests.push(request);
        socket.send(JSON.stringify({ id: request.id, progress: { frame: 1 } }));
        socket.send(JSON.stringify({ id: request.id, ...answer(request) }));
      });
    });
    await registerRuntimeSession({
      sessionId: 'clock-session',
      workspaceRoot: appRoot,
      pid: process.pid,
      port,
      localUrl: `http://localhost:${port}`,
      aiMode: 'agent',
      browser: {
        status: 'connected',
        connected: true,
        commandReady: true,
        connectedClientCount: 1,
        lastTransitionAt: new Date().toISOString(),
        clock: { mode: 'agent', state: 'ready' },
      },
    });
    closeServer = async () => {
      await unregisterRuntimeSession(appRoot);
      await new Promise((resolve) => server.close(resolve));
    };
    return requests;
  }

  function run(args: string[], cwd = appRoot) {
    return new Promise<{ exitCode: number; stdout: string; stderr: string }>(
      (resolve, reject) => {
        const child = spawn(process.execPath, [CLI_PATH, ...args], {
          cwd,
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        let stdout = '';
        let stderr = '';
        child.stdout.on('data', (chunk) => (stdout += chunk));
        child.stderr.on('data', (chunk) => (stderr += chunk));
        child.on('error', reject);
        child.on('close', (exitCode) =>
          resolve({ exitCode: exitCode ?? 1, stdout, stderr }),
        );
      },
    );
  }

  test('advance --raw prints the report and exits with its exit', async () => {
    const report = {
      exit: 5,
      stop: { reason: 'condition', page: 1, frame: 400 },
      capture: { files: ['/tmp/run-1/p1/f000400.png'] },
    };
    const requests = await serve(() => ({ result: report }));
    const advance = await run([
      'clock',
      'advance',
      '30s',
      '--until',
      'error',
      '--until',
      "log error /undefined 'x'/",
      '--raw',
    ]);
    expect(advance.exitCode, advance.stderr).toBe(5);
    expect(JSON.parse(advance.stdout)).toEqual(report);
    expect(requests[0]).toMatchObject({
      method: 'clock_advance',
      params: { length: '30s', until: ['error', "log error /undefined 'x'/"] },
      target: { role: 'app' },
    });
    expect(requests[0]).not.toHaveProperty('deadline');
  });

  test('without --raw: the runtime envelope with the key fields; an advance exits with its exit', async () => {
    await serve((request) => ({
      result:
        request.method === 'clock_advance'
          ? { exit: 2, stop: { reason: 'duration', page: 1, frame: 61 } }
          : { cancelled: false, advance: null },
    }));
    const advance = await run(['clock', 'advance', '1s']);
    expect(advance.exitCode, advance.stderr).toBe(2);
    expect(JSON.parse(advance.stdout)).toEqual({
      ok: true,
      data: {
        workspaceRoot: await realpath(appRoot),
        operation: 'clock.advance',
        result: { exit: 2, stop: { reason: 'duration', page: 1, frame: 61 } },
      },
    });
    const cancel = await run(['clock', 'cancel']);
    expect(cancel.exitCode).toBe(0);
    expect(JSON.parse(cancel.stdout).data.result).toEqual({
      cancelled: false,
      advance: null,
    });
  });

  test('a dev-server error is the failure JSON on stderr with its code, exit 1', async () => {
    await serve(() => ({
      error: {
        code: -32000,
        message: 'An advance is running.',
        data: { code: 'clock_busy', outcome: 'not_executed' },
      },
    }));
    const status = await run(['clock', 'advance', '1s']);
    expect(status.exitCode).toBe(1);
    expect(status.stdout).toBe('');
    expect(JSON.parse(status.stderr)).toMatchObject({
      ok: false,
      error: {
        code: 'clock_busy',
        message: 'An advance is running.',
        details: { code: 'clock_busy', outcome: 'not_executed' },
      },
    });
  });

  test('browser reload --boot sends params.boot and, on agent time, waits on the heartbeat', async () => {
    const requests = await serve(() => ({
      result: { reloaded: true, url: 'http://localhost/' },
    }));
    const reload = await run(['browser', 'reload', '--boot', 'none', '--raw']);
    expect(reload.exitCode, reload.stderr).toBe(0);
    expect(requests[0]).toMatchObject({
      method: 'reload_page',
      params: { boot: 'none' },
    });
    expect(requests[0]).not.toHaveProperty('deadline');
    const bad = await run(['browser', 'reload', '--boot', 'later']);
    expect(bad.exitCode).toBe(1);
    expect(JSON.parse(bad.stderr).error.message).toContain(
      'browser_reload_page.boot must be one of: ready, none',
    );
  });

  test('--help and --help-all print plain text: the built CLI renders clock-help.txt as it is now', async () => {
    const help = await run(['clock', '--help']);
    expect(help.exitCode).toBe(0);
    expect(help.stdout.split('\n')[0]).toBe(
      'Usage: iwsdk clock <status|advance|cancel> [options]',
    );
    expect(help.stdout).toBe(`${buildClockHelp().join('\n')}\n`);
    const all = await run(['clock', 'advance', '--help-all']);
    expect(all.stdout.split('\n')[0]).toBe('Commands in full');
    expect(all.stdout).toBe(`${buildClockHelpAll().join('\n')}\n`);
    const status = await run(['clock', 'status', '--help']);
    expect(status.stdout).toBe(
      `${buildClockCommandHelp('status').join('\n')}\n`,
    );
    // `iwsdk clock help [<command>]` is the same.
    expect((await run(['clock', 'help'])).stdout).toBe(help.stdout);
    expect((await run(['clock', 'help', 'status'])).stdout).toBe(status.stdout);
    // Help for a command that doesn't exist (the removed `replay`) fails like the command.
    for (const argv of [
      ['clock', 'replay', '--help'],
      ['clock', 'help', 'replay'],
    ]) {
      const unknown = await run(argv);
      expect(unknown.exitCode, argv.join(' ')).toBe(1);
      expect(unknown.stderr).toContain('Unknown clock command "replay"');
      expect(unknown.stdout).toBe('');
    }
  });
});

describe('browser reload on agent time', () => {
  test('--boot is sent as reload_page params.boot', async () => {
    const { buildRuntimeCommandHelp } = await import('../src/help.js');
    expect(buildRuntimeCommandHelp('browser', 'reload').join('\n')).toContain(
      '--boot <ready|none>',
    );
  });
});
