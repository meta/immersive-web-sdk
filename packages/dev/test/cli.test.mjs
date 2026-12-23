/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { runCheck } from '../src/check.js';
import { onceDone } from '../src/child.js';
import { bypassProxyFor, main, parseArgs, startArgv } from '../src/cli.js';
import { createArgs, previewPackageJson } from '../src/create.js';
import { inProject, findNearestIwsdkAppRoot as findAppRoot } from '@iwsdk/cli';
import { callerBin, hint, isLocalInstall } from '../src/invocation.js';
import { nodeVersionProblem } from '../src/node-version.js';
import { releasedPackageSet } from '../src/preview-set.js';
import {
  LISTED_OPERATIONS,
  PREVIEW_OPERATIONS,
  findPreviewOperation,
} from '../src/surface.js';
import { verifyHelp } from '../src/verify.js';
import { RUNTIME_OPERATIONS } from '@iwsdk/cli/contract';

function capture() {
  let text = '';
  return {
    write(chunk) {
      text += chunk;
      return true;
    },
    get text() {
      return text;
    },
  };
}

/** A minimal IWSDK app directory (what @iwsdk/cli's app-root lookup recognises). */
function app({ config = true } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'iwsdk-dev-test-'));
  writeFileSync(
    path.join(root, 'package.json'),
    JSON.stringify({ dependencies: { '@iwsdk/core': '1' } }),
  );
  writeFileSync(
    path.join(root, config ? 'iwsdk.config.json' : 'vite.config.ts'),
    '{}',
  );
  return root;
}

/** A stand-in for @iwsdk/cli's runCli: records each call, answers `reply(argv)` (default ok) with `code`. */
function fakeCli(reply = () => ({ ok: true, data: {} }), code = 0) {
  const calls = [];
  const runCli = async (argv, io) => {
    calls.push({ argv, cwd: io.cwd, profile: io.profile, bin: io.bin });
    // @iwsdk/cli adds the front end's notes to its answer.
    const answer = reply(argv, io);
    if (answer === null) {
      return code; // wrote its own output
    }
    io.stdout.write(
      `${JSON.stringify(io.notes ? { ...answer, notes: io.notes } : answer)}\n`,
    );
    return code;
  };
  return { calls, runCli };
}

async function run(argv, cwd = tmpdir(), cli = fakeCli()) {
  const stdout = capture();
  const code = await main(argv, {
    stdout,
    stderr: capture(),
    cwd,
    runCli: cli.runCli,
    bin: 'npx @iwsdk/dev',
  });
  let json = null;
  try {
    json = JSON.parse(stdout.text);
  } catch {}
  return { code, stdout: stdout.text, json, calls: cli.calls };
}

test('Node 24 only', () => {
  assert.equal(nodeVersionProblem('24.10.0'), null);
  assert.match(
    nodeVersionProblem('22.12.0'),
    /needs Node 24.*this is Node 22\.12\.0.*nvm install 24/u,
  );
});

test('parseArgs: -C and --workspace become the cwd, flags tokenize like @iwsdk/cli', () => {
  const parsed = parseArgs([
    '-C',
    '/apps/a',
    'clock',
    'advance',
    '2s',
    '--until',
    'xr presenting',
  ]);
  assert.equal(parsed.cwd, '/apps/a');
  assert.deepEqual(parsed.positionals, ['clock', 'advance', '2s']);
  assert.deepEqual(parsed.rest, [
    'clock',
    'advance',
    '2s',
    '--until',
    'xr presenting',
  ]);
  const workspace = parseArgs(['status', '--workspace', '/x']);
  assert.equal(workspace.cwd, '/x');
  assert.deepEqual(workspace.rest, ['status']);
  const both = parseArgs(['-C', '/a', '--workspace', '/x', 'status']);
  assert.equal(both.cwd, '/a');
  assert.deepEqual(both.rest, ['status']);
  assert.throws(
    () => parseArgs(['status', '--workspace']),
    /needs a directory/u,
  );
});

test('onceDone: all output is read; a process left behind with the pipes does not hold the answer', async () => {
  const run = (code) =>
    new Promise((resolve) => {
      const child = spawn(process.execPath, ['-e', code]);
      let output = '';
      child.stdout.on('data', (chunk) => (output += chunk));
      onceDone(child, (exit) => resolve({ exit, output }));
    });
  const all = await run(
    "process.stdout.write('x'.repeat(3e6) + 'end'); process.exitCode = 3",
  );
  assert.equal(all.exit, 3);
  assert.equal(all.output.length, 3e6 + 3);
  const before = Date.now();
  const left = await run(
    "require('child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 8000)'], { stdio: 'inherit', detached: true }).unref(); console.log('done')",
  );
  assert.deepEqual(left, { exit: 0, output: 'done\n' });
  assert.ok(Date.now() - before < 6000);
});

test('the surface: page is the browser domain, no editor operation, no runtime domain', () => {
  const tools = new Set(
    PREVIEW_OPERATIONS.map((operation) => operation.mcpName),
  );
  for (const tool of [
    'scene_open',
    'ui_render_preview',
    'browser_profile',
    'runtime_pair_headset',
    'runtime_get_status',
  ]) {
    assert.equal(tools.has(tool), false, tool);
  }
  for (const tool of [
    'xr_accept_session',
    'browser_screenshot',
    'browser_reload_page',
    'ecs_find_entities',
    'ui_inspect',
  ]) {
    assert.equal(tools.has(tool), true, tool);
  }
  assert.ok(findPreviewOperation('page', 'reload'));
  assert.ok(findPreviewOperation('browser', 'reload'));
  assert.equal(
    LISTED_OPERATIONS.some((operation) => operation.mcpName === 'ecs_step'),
    false,
  );
});

test('the command map: session commands and runtime domains go to @iwsdk/cli in the app root (node-agent)', async () => {
  const root = app();
  for (const [argv, forwarded] of [
    [['status'], ['status']],
    [
      ['stop', '--force'],
      ['stop', '--force'],
    ],
    [
      ['start', '--seed', '7'],
      ['start', '--seed', '7'],
    ],
    [
      ['clock', 'advance', '3s'],
      ['clock', 'advance', '3s'],
    ],
    [
      ['page', 'logs'],
      ['page', 'logs'],
    ],
    [
      ['xr', 'enter'],
      ['xr', 'enter'],
    ],
    [
      ['ecs', 'find', '--name-pattern', 'pad'],
      ['ecs', 'find', '--name-pattern', 'pad'],
    ],
  ]) {
    const result = await run(argv, root);
    assert.equal(result.code, 0, argv.join(' '));
    assert.deepEqual(
      result.calls.map((call) => call.argv),
      [forwarded],
      argv.join(' '),
    );
    assert.equal(result.calls[0].cwd, root);
    assert.equal(result.calls[0].profile, 'node-agent');
    assert.equal(result.json.notes, undefined, argv.join(' '));
  }
});

test('retired forms run their replacement and say so; browser is page with a note', async () => {
  const root = app();
  for (const [argv, forwarded] of [
    [['dev', 'up'], [['start']]],
    [['dev', 'down'], [['stop']]],
    [
      ['dev', 'restart'],
      [['stop'], ['start']],
    ],
    [['dev', 'status'], [['status']]],
    [['dev', 'logs'], [['status']]],
    [['clock', 'status'], [['status']]],
    [['runtime', 'status'], [['status']]],
    [['browser', 'screenshot'], [['browser', 'screenshot']]],
  ]) {
    const result = await run(argv, root);
    assert.equal(result.code, 0, argv.join(' '));
    assert.deepEqual(
      result.calls.map((call) => call.argv),
      forwarded,
      argv.join(' '),
    );
    assert.equal(result.json.ok, true);
    assert.equal(result.json.notes.length, 1, argv.join(' '));
    assert.match(result.json.notes[0], /retired|now part of|now `page`/u);
  }
});

test('old guidance gets the exit-code note on an advance', async () => {
  const root = app();
  writeFileSync(
    path.join(root, 'AGENTS.md'),
    '<!-- iwsdk-agent-guidance version=1.2.0 sha256=x -->',
  );
  const noted = await run(['clock', 'advance', '1s'], root);
  assert.deepEqual(noted.json.notes, [
    'exit codes changed: 0 = ran without an app error; run npx @iwsdk/dev agents sync',
  ]);
  writeFileSync(
    path.join(root, 'AGENTS.md'),
    '<!-- BEGIN iwsdk-agent-guidance version=2.0.0 sha256=y -->',
  );
  assert.equal(
    (await run(['clock', 'advance', '1s'], root)).json.notes,
    undefined,
  );
});

test('a foreground start streams: its lines reach stdout while it runs, even with a note (R3)', async () => {
  const root = app();
  const stdout = capture();
  let seenWhileRunning = '';
  const code = await main(['dev', 'up', '--foreground', '--headless'], {
    stdout,
    stderr: capture(),
    cwd: root,
    bin: 'npx @iwsdk/dev',
    runCli: async (argv, io) => {
      assert.deepEqual(argv, ['start', '--foreground']);
      assert.equal(io.notes.length, 2);
      io.stdout.write('IWSDK: running at https://localhost:8081/\n');
      seenWhileRunning = stdout.text; // the server is still up here
      return 0;
    },
  });
  assert.equal(code, 0);
  assert.match(seenWhileRunning, /running at/u);
});

test('start: refused flags fail, the only modes become notes, --screenshot-width/height become --size', () => {
  const io = { bin: 'npx @iwsdk/dev' };
  for (const options of [
    { headed: true },
    { open: true },
    { runtime: 'chromium' },
    { clock: 'realtime' },
  ]) {
    assert.throws(
      () => startArgv(options, [], io),
      (error) => error.code === 'not_in_preview',
    );
  }
  const notes = [];
  assert.deepEqual(
    startArgv(
      { noOpen: true, runtime: 'node', seed: 7, screenshotWidth: 640 },
      notes,
      io,
    ),
    ['start', '--seed', '7', '--size', '640x800'],
  );
  assert.equal(notes.length, 2);
});

test('exit 1 for every failure: not_in_preview, unknown, and a failed @iwsdk/cli answer passes through', async () => {
  for (const argv of [
    ['scene', 'open'],
    ['page', 'run', 'x.mjs'],
    ['browser', 'run', 'x.mjs'],
    ['mcp', 'stdio'],
    ['dev', 'open'],
    ['runtime', 'pair-headset'],
    ['runtime', 'targets'],
    ['runtime', 'wait'],
  ]) {
    const result = await run(argv);
    assert.equal(result.code, 1, argv.join(' '));
    assert.equal(result.json.error.code, 'not_in_preview', argv.join(' '));
    assert.equal(typeof result.json.summary, 'string');
  }
  assert.deepEqual((await run(['runtime', 'wait'])).json.error.next, [
    'npx @iwsdk/dev status',
  ]);
  assert.equal((await run(['frobnicate'])).code, 1);
  assert.equal(
    (await run(['xr', 'frobnicate'])).json.error.code,
    'unknown_command',
  );
  const failed = await run(
    ['xr', 'select'],
    app(),
    fakeCli(() => ({ ok: false, error: { code: 'xr_not_presenting' } }), 1),
  );
  assert.equal(failed.code, 1);
});

test('app root: outside an app no_app with runnable next lines; a session needs iwsdk.config.json', async () => {
  const outside = await run(
    ['clock', 'advance', '3s'],
    mkdtempSync(path.join(tmpdir(), 'iwsdk-noapp-')),
  );
  assert.equal(outside.code, 1);
  assert.equal(outside.json.error.code, 'no_app');
  assert.ok(
    outside.json.error.next.includes(
      inProject('<projectRoot>', 'npx @iwsdk/dev clock advance 3s'),
    ),
  );
  assert.ok(
    outside.json.error.next.some((line) => / create my-app$/u.test(line)),
  );
  const noConfig = await run(['status'], app({ config: false }));
  assert.equal(noConfig.json.error.code, 'no_app');
  assert.match(noConfig.json.error.message, /iwsdk\.config\.json/u);
});

test('app root: a cwd inside node_modules resolves to the app above it, never to the dependency', async () => {
  const root = app();
  const dependency = path.join(root, 'node_modules', '@iwsdk', 'core');
  mkdirSync(dependency, { recursive: true });
  writeFileSync(
    path.join(dependency, 'package.json'),
    JSON.stringify({ dependencies: { '@iwsdk/cli': '1' } }),
  );
  writeFileSync(path.join(dependency, 'iwsdk.config.json'), '{}');
  assert.equal(findAppRoot(dependency), findAppRoot(root));
  const result = await run(['status'], dependency);
  assert.equal(result.calls[0].cwd, findAppRoot(root));
});

test("caller form: inside <app>/node_modules the bin is npx @iwsdk/dev, else the set's full form", () => {
  const root = app();
  const preview = path.join(root, 'preview.json');
  writeFileSync(
    preview,
    JSON.stringify({
      packages: { '@iwsdk/dev': 'file:/sets/p12/iwsdk-dev.tgz' },
    }),
  );
  const self = ['node_modules', '@iwsdk', 'dev', 'src', 'invocation.js'];
  const local = path.join(root, ...self);
  const npxCache = path.join(tmpdir(), '_npx', 'abc', ...self);
  assert.equal(isLocalInstall(local), true);
  assert.equal(isLocalInstall(npxCache), false);
  assert.equal(
    callerBin({ self: local, previewFile: preview }),
    'npx @iwsdk/dev',
  );
  assert.equal(
    callerBin({ self: npxCache, previewFile: preview }),
    'npx -y file:/sets/p12/iwsdk-dev.tgz',
  );
  assert.equal(
    hint('status', '/a', 'npx @iwsdk/dev'),
    inProject('/a', 'npx @iwsdk/dev status'),
  );
});

test('help: the v2 top level, help session, help verify, tiers and the page alias', async () => {
  const top = await run([]);
  assert.equal(top.code, 0);
  assert.match(top.stdout, /Nothing to start or stop\./u);
  assert.match(top.stdout, /iwsdk help verify/u);
  assert.match(top.stdout, /First time \(not in an app yet\): {2}npx -y /u);
  assert.doesNotMatch(top.stdout, /@iwsdk\/cli|dev up|browser reload|exit 2/iu);
  const all = await run(['--help-all']);
  assert.match(all.stdout, /Retired forms \(still run, with a note\)/u);
  assert.match(all.stdout, /xr {6}enter exit look-at select press-ui/u);
  assert.equal((await run(['help', 'verify'])).stdout, `${verifyHelp()}\n`);
  assert.match((await run(['help', 'session'])).stdout, /Starts by itself/u);
  const xr = await run(['xr', '--help']);
  assert.match(xr.stdout, /^Usage: npx @iwsdk\/dev xr <action> \[flags\]/u);
  assert.doesNotMatch(xr.stdout, /set-hand-pose/u);
  assert.match((await run(['xr', '--help-all'])).stdout, /set-hand-pose/u);
  const ecs = await run(['ecs', '--help']);
  assert.match(ecs.stdout, /find/u);
  assert.doesNotMatch(ecs.stdout, /toggle-system/u);
  assert.match(
    (await run(['browser', '--help'])).stdout,
    /`browser` is accepted for `page`/u,
  );
  for (const command of [
    'check',
    'status',
    'start',
    'stop',
    'create',
    'build',
  ]) {
    assert.match((await run([command, '--help'])).stdout, /Usage/u, command);
  }
});

test('help for one action comes from @iwsdk/cli as a Node-only front end', async () => {
  const stdout = capture();
  assert.equal(
    await main(['xr', 'select', '--help'], { stdout, stderr: capture() }),
    0,
  );
  assert.match(stdout.text, /Usage: npx @iwsdk\/dev xr select/u);
  assert.doesNotMatch(
    stdout.text,
    /MCP tool|WebSocket method|runtimeTarget|expectedTab/u,
  );
});

test('help names commands, never MCP tools: every domain list and every action page (page interact: page snapshot)', async () => {
  const toolName = new RegExp(
    `\\b(?:${RUNTIME_OPERATIONS.map((operation) => operation.mcpName).join('|')}|get_scene_hierarchy|scene_get_hierarchy|FRAMEWORK_MCP_RUNTIME)\\b`,
    'u',
  );
  const pages = [
    ...['xr', 'ecs', 'page', 'scene', 'ui'].flatMap((domain) => [
      [domain, '--help'],
      [domain, '--help-all'],
    ]),
    ...PREVIEW_OPERATIONS.map((operation) => [
      operation.domain === 'browser' ? 'page' : operation.domain,
      operation.action,
      '--help',
    ]),
  ];
  for (const argv of pages) {
    const stdout = capture();
    await main(argv, { stdout, stderr: capture() });
    assert.equal(stdout.text.match(toolName)?.[0], undefined, argv.join(' '));
  }
  const interact = capture();
  await main(['page', 'interact', '--help'], {
    stdout: interact,
    stderr: capture(),
  });
  assert.match(interact.text, /Prefer refs from page snapshot;/u);
});

test('bypassProxyFor: loopback and the set host join NO_PROXY once, kept in order', () => {
  const env = { NO_PROXY: 'corp,localhost' };
  bypassProxyFor(['localhost', '127.0.0.1', 'set-host'], env);
  bypassProxyFor(['127.0.0.1'], env);
  assert.equal(env.NO_PROXY, 'corp,localhost,127.0.0.1,set-host');
});

test('check: one sync, then every step with --no-reload; findings are the answer (exit 0)', async () => {
  const root = app();
  mkdirSync(path.join(root, 'public', 'scenes'), { recursive: true });
  writeFileSync(
    path.join(root, 'public', 'scenes', 'main.iwsdk.scene.json'),
    JSON.stringify({ nodes: [{ id: 'welcome-panel' }] }),
  );
  const replies = {
    'ui placement': {
      ok: true,
      data: {
        panels: [{ name: 'Hud', smallestText: { deg: 0.6 } }],
        warnings: ['Hud: text 0.6° tall'],
      },
    },
    'page screenshot': {
      ok: true,
      data: {
        views: [{ view: 'front', file: '/a/front.png' }],
        enteredXr: false,
      },
    },
  };
  let frame = 10;
  const steps = [];
  const result = await runCheck(
    root,
    async (argv) => {
      steps.push(argv);
      frame += argv[1] === 'screenshot' ? 4 : 0;
      return {
        code: 0,
        answer: {
          ...replies[argv.slice(0, 2).join(' ')],
          session: { run: 1, page: 1, frame },
        },
      };
    },
    async () => ({
      ran: true,
      total: 1,
      errors: ['src/a.ts(1,1): error TS2304: x'],
    }),
  );
  assert.equal(result.code, 0);
  assert.deepEqual(steps[0], ['ui', 'placement']);
  assert.ok(steps.slice(1).every((argv) => argv.at(-1) === '--no-reload'));
  const { data, summary } = result.answer;
  assert.equal(data.clean, false);
  assert.deepEqual(data.panelWarnings, ['Hud: text 0.6° tall']);
  assert.equal(data.types.errors.length, 1);
  assert.deepEqual(data.changed, {
    xrEntered: false,
    frames: 4,
    headset: 'restored',
    leftPresenting: true,
  });
  assert.match(summary, /1 placeholder, 1 panel warning, 1 type error/u);
  assert.ok(
    data.selfReview.some((line) => /toggle must change state/u.test(line)),
  );
  assert.ok(
    data.selfReview.some((line) => /Labels follow the state/u.test(line)),
  );
  assert.ok(
    data.selfReview.some((line) =>
      /Selection lands on the intended object/u.test(line),
    ),
  );
  const failed = await runCheck(root, async () => ({
    code: 1,
    answer: { ok: false, error: { code: 'start_failed' } },
  }));
  assert.equal(failed.code, 1);
  // The app did not start (runtime_unavailable): check answers with the step's error; "again" names check.
  const unavailable = await runCheck(root, async () => ({
    code: 1,
    answer: {
      ok: false,
      summary: 'The Node runtime cannot run … Next: winget install x',
      error: {
        code: 'runtime_unavailable',
        next: [
          'winget install x',
          'powershell -NoProfile -Command "y"',
          inProject(root, 'npx @iwsdk/dev ui placement'),
        ],
        details: { reason: 'vc_runtime_missing' },
      },
    },
  }));
  assert.equal(unavailable.code, 1);
  assert.deepEqual(unavailable.answer.error.next, [
    'winget install x',
    'powershell -NoProfile -Command "y"',
    inProject(root, 'npx @iwsdk/dev check'),
  ]);
  assert.equal(unavailable.answer.error.details.reason, 'vc_runtime_missing');
});

test('create rejects Studio with either Blocks flag before writing an app', async () => {
  for (const flag of ['--starter', '--plan']) {
    const { json } = await run([
      'create',
      'a',
      '--template',
      'studio',
      flag,
      'sandbox',
    ]);
    assert.match(json.error.message, /--template studio cannot be combined/);
  }
});

test('create forwards Blocks flags and keeps the checked build and local package', () => {
  const options = { starter: 'sandbox', plan: 'a pottery wheel' };
  assert.deepEqual(createArgs('a', options, [], 'starter').slice(-4), [
    '--starter',
    'sandbox',
    '--plan',
    'a pottery wheel',
  ]);
  const build = 'iwsdk-blocks check && vite build';
  const pkg = previewPackageJson(
    { scripts: { build }, devDependencies: { '@iwsdk/blocks': '1.3.0-rc.0' } },
    { packages: { '@iwsdk/blocks': 'file:/set/blocks.tgz' } },
  );
  assert.equal(pkg.devDependencies['@iwsdk/blocks'], 'file:/set/blocks.tgz');
  assert.equal(pkg.scripts.build, build);
});

test('create: argv for @iwsdk/create, and the package.json rewrite (dev = start --foreground, stop)', () => {
  assert.deepEqual(
    createArgs(
      'a',
      { target: 'ar', physics: true, title: ' Snow ' },
      ['create', 'a', '--target', 'ar', '--physics', '--no-grabbing'],
      'studio',
    ),
    [
      'a',
      '--yes',
      '--no-install',
      '--template',
      'studio',
      '--title',
      'Snow',
      '--target',
      'ar',
      '--no-grabbing',
      '--physics',
    ],
  );
  const pkg = previewPackageJson(
    {
      name: 'a',
      scripts: {
        dev: 'iwsdk dev restart --open --foreground',
        typecheck: 'tsc --noEmit',
      },
      dependencies: { '@iwsdk/core': '1.2.0' },
      devDependencies: { '@iwsdk/cli': '1.2.0', vite: '^7' },
    },
    {
      packages: {
        '@iwsdk/core': 'http://h/v/iwsdk-core.tgz',
        '@iwsdk/dev': 'http://h/v/iwsdk-dev.tgz',
        '@iwsdk/vite-plugin-dev': 'http://h/v/iwsdk-vite-plugin-dev.tgz',
      },
    },
  );
  assert.equal(pkg.devDependencies['@iwsdk/dev'], 'http://h/v/iwsdk-dev.tgz');
  assert.equal(pkg.devDependencies['@iwsdk/cli'], undefined);
  assert.equal(pkg.scripts.dev, 'iwsdk start --foreground');
  assert.equal(pkg.scripts.stop, 'iwsdk stop');
  assert.equal(pkg.scripts['dev:down'], undefined);
  assert.equal(pkg.scripts.typecheck, 'tsc --noEmit');
});

test('from npm, create installs the released versions and the native addon, and pins nothing else', () => {
  const own = { version: '0.1.0', iwsdk: { nativeNode: '2.11.0' } };
  const pkg = previewPackageJson(
    {
      name: 'a',
      dependencies: { '@iwsdk/core': '1.4.0', three: 'npm:some-three@1' },
      devDependencies: { '@iwsdk/cli': '1.4.0', vite: '^7' },
      overrides: { three: 'npm:some-three@1' },
    },
    releasedPackageSet(own, '1.4.0'),
  );
  assert.equal(pkg.dependencies['@iwsdk/core'], '1.4.0');
  assert.deepEqual(pkg.devDependencies, {
    '@iwer/native-node': '2.11.0',
    '@iwsdk/dev': '0.1.0',
    '@iwsdk/reference': '1.4.0',
    '@iwsdk/vite-plugin-dev': '1.4.0',
    vite: '^7',
  });
  assert.deepEqual(pkg.overrides, { three: 'npm:some-three@1' });
  // The numbers this package ships.
  const released = releasedPackageSet();
  assert.match(released.packages['@iwsdk/core'], /^\d+\.\d+\.\d+/u);
  assert.match(released.packages['@iwer/native-node'], /^\d+\.\d+\.\d+/u);
});

test('the preview cannot be published with the other packages, only by hand', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.publishConfig.tag, 'next');
  const result = spawnSync('npm', ['run', '--silent', 'prepublishOnly'], {
    cwd: root,
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /is a preview/u);
  const changesets = JSON.parse(
    readFileSync(
      path.join(root, '..', '..', '.changeset', 'config.json'),
      'utf8',
    ),
  );
  assert.ok(changesets.ignore.includes('@iwsdk/dev'));
});

test("create writes the set's lockfile with the set's own specs (relocatable, no stale integrity)", async () => {
  const { writeLockfile } = await import('../src/create.js');
  const root = app();
  writeFileSync(
    path.join(root, 'package.json'),
    JSON.stringify({
      name: 'snow-globe',
      version: '0.1.0',
      dependencies: { '@iwsdk/core': 'file:/sets/p11/iwsdk-core.tgz' },
    }),
  );
  const template = path.join(root, 'template.json');
  writeFileSync(
    template,
    JSON.stringify({
      name: 'lockapp',
      lockfileVersion: 3,
      packages: {
        '': { name: 'lockapp', dependencies: {} },
        'node_modules/@iwsdk/core': {
          version: '0.1.0-preview.11',
          resolved: '',
          integrity: 'sha512-old',
        },
      },
    }),
  );
  const set = { packages: { '@iwsdk/core': 'file:/sets/p11/iwsdk-core.tgz' } };
  assert.equal(writeLockfile(root, set, template), true);
  const lock = JSON.parse(
    readFileSync(path.join(root, 'package-lock.json'), 'utf8'),
  );
  assert.equal(lock.name, 'snow-globe');
  assert.equal(
    lock.packages['node_modules/@iwsdk/core'].resolved,
    'file:/sets/p11/iwsdk-core.tgz',
  );
  assert.equal(lock.packages['node_modules/@iwsdk/core'].integrity, undefined);
});

test('ecs check-reload --static never starts a session, even without runtime config', async () => {
  const root = app({ config: false });
  mkdirSync(path.join(root, 'src'));
  writeFileSync(
    path.join(root, 'src/index.js'),
    `
    import {createSystem} from '@iwsdk/core'
    class Scene extends createSystem({}) { update() { this.hidden++ } }
    throw new Error("must never execute")
  `,
  );
  const args = ['ecs', 'check-reload', '--static'];
  const { json, code, calls } = await run(args, root);
  assert.equal(code, 0);
  assert.equal(json.data.total, 1);
  assert.equal(json.data.warnings[0].rule, 'state');
  assert.deepEqual(calls, []);
  for (const extra of [
    ['--system', 'Scene'],
    ['--unknown'],
    ['--static=false'],
    ['file'],
  ]) {
    const rejected = await run([...args, ...extra], root);
    assert.equal(rejected.code, 1);
    assert.equal(rejected.json.error.code, 'usage');
    assert.deepEqual(rejected.calls, []);
  }
});
