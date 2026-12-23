/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * `iwsdk` from @iwsdk/dev: the preview's front end over @iwsdk/cli (DESIGN §3). It owns `create`, `build`, `check`,
 * `agents`, the help and the command map (retired forms run their replacement with a note), resolves the app root
 * (§3.7), and forwards session and runtime commands to @iwsdk/cli's `runCli` with the node-agent profile, which owns
 * the session (start, sync, envelope, summary, exit codes). Everything else answers `not_in_preview` with what to do
 * instead. Answers pass through unchanged: fixes belong in @iwsdk/cli, core, runtime-node or IWER.
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import {
  findNearestIwsdkAppRoot,
  installWarningRule,
  inProject,
  parseArgv,
  progressAllowed,
  runCli,
} from '@iwsdk/cli';
import { runCheck } from './check.js';
import { onceDone } from './child.js';
import { handleCreate } from './create.js';
import { PreviewError } from './errors.js';
import { inspectReloadability } from './reloadability.js';
import { guidancePredatesV2, syncPreviewGuidance } from './guidance.js';
import {
  agentsHelp,
  buildHelp,
  checkHelp,
  createHelp,
  domainHelp,
  referenceHelp,
  sessionHelp,
  startHelp,
  statusHelp,
  stopHelp,
  topLevelHelp,
  topLevelHelpAll,
  verifyHelp,
} from './help.js';
import { callerBin, createLine, hint } from './invocation.js';
import { nodeVersionProblem } from './node-version.js';
import { previewHosts } from './preview-set.js';
import {
  FIXED_DEV_VALUES,
  NOT_IN_PREVIEW,
  NOT_IN_PREVIEW_NEXT,
  NO_OP_DEV_FLAGS,
  REFUSED_DEV_FLAGS,
  RUNTIME_DOMAINS,
  findPreviewOperation,
  isFullCliOperation,
} from './surface.js';

const VERSION = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
).version;

const kebab = (key) => key.replace(/[A-Z]/gu, (l) => `-${l.toLowerCase()}`);

/** @iwsdk/cli's argv parsing, plus `-C <dir>` / `--cwd <dir>` (run in another directory) and `-h`. */
export function parseArgs(argv) {
  let cwd = null;
  const rest = [];
  for (let index = 0; index < argv.length; index++) {
    const token = argv[index];
    if (token === '-C' || token === '--cwd' || token === '--workspace') {
      const directory = argv[++index];
      if (!directory) {
        throw new PreviewError(`${token} needs a directory`, 'usage');
      }
      // -C and --cwd win over --workspace.
      cwd = token === '--workspace' ? (cwd ?? directory) : directory;
    } else {
      rest.push(token === '-h' ? '--help' : token);
    }
  }
  const { positionals, options } = parseArgv(rest);
  return { positionals, options, rest, cwd };
}

function writeJson(stream, value) {
  stream.write(`${JSON.stringify(value, null, 2)}\n`);
}

/** Session commands need iwsdk.config.json in the root (§3.7); the others only the app root. */
function requireAppRoot(io, argv, { session = true } = {}) {
  const root = findNearestIwsdkAppRoot(io.cwd);
  const command = argv.join(' ');
  if (root == null) {
    throw new PreviewError(
      `No IWSDK app at or above ${io.cwd}. Run the command in the app directory (the projectRoot that create printed), or pass -C <absolute app dir>.`,
      'no_app',
      {
        next: [
          hint(command, '<projectRoot>', io.bin),
          `${io.bin} -C <projectRoot> ${command}`,
          createLine('my-app'),
        ],
      },
    );
  }
  if (session && !existsSync(path.join(root, 'iwsdk.config.json'))) {
    throw new PreviewError(
      `${root} has no iwsdk.config.json, which a session needs (the app's XR, scene and dev settings). Apps made by create have one.`,
      'no_app',
      { projectRoot: root, next: [createLine('my-app')] },
    );
  }
  return root;
}

function notInPreview(key, instead, io) {
  return new PreviewError(
    `\`iwsdk ${key}\` is not in the IWSDK preview. ${instead}`,
    'not_in_preview',
    NOT_IN_PREVIEW_NEXT[key]
      ? {
          next: NOT_IN_PREVIEW_NEXT[key].map((line) =>
            hint(line, null, io.bin),
          ),
        }
      : {},
  );
}

/**
 * Runs @iwsdk/cli in `root`; `notes` (retired forms, ignored flags) go into its answer; `capture` returns its stdout
 * instead of writing it (check's steps only: everything else streams, so a foreground run is live).
 */
async function forward(argv, io, root, { capture = false, notes = [] } = {}) {
  let kept = '';
  const stdout = capture
    ? { write: (chunk) => ((kept += chunk.toString()), true) }
    : io.stdout;
  const exitCode = await io.runCli(argv, {
    stdout,
    stderr: io.stderr,
    cwd: root,
    bin: io.bin,
    profile: 'node-agent',
    ...(notes.length ? { notes } : {}),
  });
  return { exitCode, stdout: kept };
}

/** One runtime step for check: the parsed answer. */
async function runStep(argv, io, root) {
  const { exitCode, stdout } = await forward(argv, io, root, {
    capture: true,
  });
  let answer = null;
  try {
    answer = JSON.parse(stdout);
  } catch {}
  return { code: exitCode, answer };
}

/** `start`'s argv for @iwsdk/cli: refused flags fail, the preview's only modes become notes. */
export function startArgv(options, notes, io) {
  const argv = ['start'];
  let size = null;
  for (const [key, value] of Object.entries(options)) {
    if (key === 'raw' || key === 'help') {
      continue;
    }
    if (key in REFUSED_DEV_FLAGS) {
      throw notInPreview(`start --${kebab(key)}`, REFUSED_DEV_FLAGS[key], io);
    }
    if (key in NO_OP_DEV_FLAGS) {
      notes.push(
        `${NO_OP_DEV_FLAGS[key]} is the preview's only mode; ignored.`,
      );
      continue;
    }
    if (key in FIXED_DEV_VALUES) {
      if (value !== FIXED_DEV_VALUES[key]) {
        throw notInPreview(
          `start --${kebab(key)} ${value}`,
          'The preview runs the Node runtime on agent time only (--runtime node, --clock agent, --ai-mode agent).',
          io,
        );
      }
      continue;
    }
    if (key === 'screenshotWidth' || key === 'screenshotHeight') {
      size ??= ['800', '800'];
      size[key === 'screenshotWidth' ? 0 : 1] = String(value);
      continue;
    }
    argv.push(
      ...(value === true
        ? [`--${kebab(key)}`]
        : [`--${kebab(key)}`, String(value)]),
    );
  }
  if (size) {
    notes.push(
      '--screenshot-width/--screenshot-height are now --size <W>x<H>.',
    );
    argv.push('--size', size.join('x'));
  }
  return argv;
}

/** Retired forms run their replacement and say so (DESIGN §3.1). */
const RETIRED = {
  'dev up': {
    run: ['start'],
    note: '`dev up` is retired: ran `start`. Nothing needs starting: the first command that needs the app starts it.',
  },
  'dev down': {
    run: ['stop'],
    note: '`dev down` is retired: ran `stop`. Not needed when you are done: an unused session stops itself after 15 min.',
  },
  'dev restart': {
    run: ['stop', 'start'],
    note: '`dev restart` is retired: ran `stop`, then `start` (a new run). `stop` alone is enough: the next command starts the app.',
  },
  'dev status': {
    run: ['status'],
    note: '`dev status` is retired: ran `status`.',
  },
  'dev logs': {
    run: ['status'],
    note: '`dev logs` is retired: ran `status` (data.serverLog has the server log; page logs has the console).',
  },
  'clock status': {
    run: ['status'],
    note: '`clock status` is now part of `status`: ran `status`.',
  },
  'runtime status': {
    run: ['status'],
    note: '`runtime status` is retired: ran `status`.',
  },
};

/** `start`, `stop`, `status` and the retired forms that run them. */
async function handleSession(commands, parsed, io, notes = []) {
  const root = requireAppRoot(io, parsed.rest);
  let exitCode = 0;
  for (const [index, command] of commands.entries()) {
    const argv =
      command === 'start'
        ? startArgv(parsed.options, notes, io)
        : command === 'stop' && parsed.options.force === true
          ? ['stop', '--force']
          : [command];
    if (index < commands.length - 1) {
      // `dev restart`: the stop's answer is not printed; a failed stop ends it.
      const step = await runStep(argv, io, root);
      if (step.code !== 0) {
        writeJson(io.stdout, step.answer ?? { ok: false });
        return step.code;
      }
      continue;
    }
    exitCode = (await forward(argv, io, root, { notes })).exitCode;
  }
  return exitCode;
}

/** `vite build` in the app (static files in dist/ that any web server can host). */
async function handleBuild(parsed, io) {
  if (parsed.options.help) {
    io.stdout.write(`${buildHelp()}\n`);
    return 0;
  }
  const root = requireAppRoot(io, parsed.rest, { session: false });
  let viteBin;
  try {
    // Resolved from the app, so its own vite runs (package exports hide bin files, not package.json).
    viteBin = path.join(
      path.dirname(
        createRequire(path.join(root, 'package.json')).resolve(
          'vite/package.json',
        ),
      ),
      'bin',
      'vite.js',
    );
  } catch {
    throw new PreviewError(
      `vite is not installed in ${root}.`,
      'deps_not_installed',
      { next: [inProject(root, 'npm install')] },
    );
  }
  const env = { ...process.env };
  const notes = [];
  if (env.VITE_IWSDK_EXAMPLE_ASSET_BASE_URL?.startsWith('/@fs/')) {
    // A dev-server-only path exported by the shell (a local asset mirror) would fail the production build.
    notes.push(
      `Ignored the shell's VITE_IWSDK_EXAMPLE_ASSET_BASE_URL=${env.VITE_IWSDK_EXAMPLE_ASSET_BASE_URL} (a dev-server-only /@fs/ path) for the build.`,
    );
    delete env.VITE_IWSDK_EXAMPLE_ASSET_BASE_URL;
  }
  const outDir = path.resolve(
    root,
    typeof parsed.options.outDir === 'string' ? parsed.options.outDir : 'dist',
  );
  const output = await new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [viteBin, 'build', '--outDir', outDir],
      { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    let log = '';
    const keep = (chunk) => {
      log = (log + chunk.toString()).slice(-16_384);
      io.stderr.write(chunk);
    };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    child.once('error', reject);
    onceDone(child, (code) => resolve({ code, log }));
  });
  if (output.code !== 0) {
    throw new PreviewError(
      `vite build failed (exit ${output.code}).`,
      'build_failed',
      { projectRoot: root, output: output.log.trim().split('\n').slice(-20) },
    );
  }
  writeJson(io.stdout, {
    ok: true,
    summary: `build: static files in ${outDir}.`,
    data: {
      projectRoot: root,
      outDir,
      index: path.join(outDir, 'index.html'),
      ...(notes.length ? { notes } : {}),
      next: [
        `${inProject(root, 'npx vite preview --host')}   (serves ${path.relative(root, outDir) || '.'} for a quick look)`,
      ],
    },
  });
  return 0;
}

async function handleAgents(sub, parsed, io) {
  if (!['sync', 'check'].includes(sub ?? '') || parsed.options.help) {
    io.stdout.write(`${agentsHelp()}\n`);
    return sub && !parsed.options.help ? 1 : 0;
  }
  const root = requireAppRoot(io, parsed.rest, { session: false });
  const result = await syncPreviewGuidance(root, {
    force: parsed.options.force === true,
    dryRun: sub === 'check',
  });
  const drift = result.results.filter(
    (entry) => entry.action !== 'unchanged' && entry.action !== 'skipped',
  );
  if (sub === 'check' && drift.length) {
    throw new PreviewError(
      `Agent guidance differs from this preview in ${drift.length} place(s).`,
      'agent_guidance_drift',
      { next: [hint('agents sync', root, io.bin)], drift },
    );
  }
  writeJson(io.stdout, {
    ok: true,
    summary: `agents ${sub}: ${drift.length ? `${drift.length} file(s) written` : 'up to date'}.`,
    data: result,
  });
  return 0;
}

/** `iwsdk <domain> <action>`: a runtime command of @iwsdk/cli that works on the Node runtime, passed through. */
async function handleRuntimeDomain(command, parsed, io) {
  const domain = command === 'browser' ? 'page' : command;
  const action = parsed.positionals[1];
  if (!action) {
    io.stdout.write(`${domainHelp(domain, parsed.options.helpAll === true)}\n`);
    return 0;
  }
  const key = `${domain} ${action}`;
  if (!findPreviewOperation(domain, action)) {
    if (NOT_IN_PREVIEW[key]) {
      throw notInPreview(key, NOT_IN_PREVIEW[key], io);
    }
    if (isFullCliOperation(domain, action)) {
      throw notInPreview(
        key,
        'It needs the scene editor or a browser, which the preview leaves out.',
        io,
      );
    }
    throw new PreviewError(
      `Unknown command: iwsdk ${key}.`,
      'unknown_command',
      { next: [hint(`${domain} --help`, null, io.bin)] },
    );
  }
  if (parsed.options.help) {
    return (await forward(parsed.rest, io, io.cwd)).exitCode;
  }
  const root = requireAppRoot(io, parsed.rest);
  const notes =
    command === 'browser'
      ? [
          `\`browser\` is now \`page\`: ran \`page ${action}\` (browser keeps working).`,
        ]
      : [];
  return (await forward(parsed.rest, io, root, { notes })).exitCode;
}

/**
 * Loopback and the preview set's host never go through an HTTP proxy: dev servers, the runtime and the CLI talk over
 * 127.0.0.1, and a company proxy cannot reach a port on this machine. Children (npm, vite, the runtime)
 * inherit it.
 */
export function bypassProxyFor(hosts, env = process.env) {
  for (const key of ['NO_PROXY', 'no_proxy']) {
    const current = (env[key] ?? '')
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
    env[key] = [...new Set([...current, ...hosts])].join(',');
  }
}

function help(text, io) {
  io.stdout.write(`${text}\n`);
  return 0;
}

/** `ecs check-reload --static`: reads src/ and never starts the app. */
function staticReview({ positionals, options, rest }, io) {
  if (
    options.static !== true ||
    positionals.length !== 2 ||
    Object.keys(options).length !== 1
  ) {
    throw new PreviewError(
      'Usage: npx @iwsdk/dev ecs check-reload --static (no other flags)',
      'usage',
    );
  }
  const data = inspectReloadability(
    requireAppRoot(io, rest, { session: false }),
  );
  writeJson(io.stdout, {
    ok: true,
    summary: `Read ${data.systems} systems: ${data.total} to review. ${data.note ?? 'These are hints from the source; ecs check-reload tests the running app.'}`,
    data,
  });
  return 0;
}

async function dispatch(parsed, io) {
  const [command, sub] = parsed.positionals;
  const { options } = parsed;
  if (options.version && !command) {
    return help(VERSION, io);
  }
  if (!command || command === 'help') {
    if (sub === 'session') {
      return help(sessionHelp(), io);
    }
    if (sub === 'verify') {
      return help(verifyHelp(), io);
    }
    return help(
      options.helpAll ? topLevelHelpAll(VERSION) : topLevelHelp(VERSION),
      io,
    );
  }
  const problem = nodeVersionProblem();
  if (problem) {
    throw new PreviewError(problem, 'node_version');
  }
  const retired = RETIRED[`${command} ${sub}`];
  if (retired && !options.help) {
    return handleSession(retired.run, parsed, io, [retired.note]);
  }
  if (command === 'ecs' && sub === 'check-reload' && 'static' in options) {
    return staticReview(parsed, io);
  }
  switch (command) {
    case 'create': {
      if (options.help) {
        return help(createHelp(), io);
      }
      const { data } = await handleCreate({ ...parsed, argv: parsed.rest, io });
      writeJson(io.stdout, {
        ok: true,
        summary: `create: ${data.projectRoot}${data.installed ? ', installed' : ''}. Next: read AGENTS.md, then ${data.next.find((line) => line.includes('clock advance')) ?? 'clock advance 3s'}.`,
        data,
      });
      return 0;
    }
    case 'build':
      return handleBuild(parsed, io);
    case 'check': {
      if (options.help) {
        return help(checkHelp(), io);
      }
      const root = requireAppRoot(io, parsed.rest);
      const { code, answer } = await runCheck(root, (argv) =>
        runStep(argv, io, root),
      );
      writeJson(
        io.stdout,
        answer ?? { ok: false, summary: 'check: no answer' },
      );
      return code;
    }
    case 'start':
    case 'stop':
    case 'status':
      if (options.help) {
        return help(
          { start: startHelp, stop: stopHelp, status: statusHelp }[command](),
          io,
        );
      }
      return handleSession([command], parsed, io);
    case 'dev':
      if (sub === 'open') {
        throw notInPreview('dev open', NOT_IN_PREVIEW['dev open'], io);
      }
      if (!sub || options.help) {
        return help(startHelp(), io);
      }
      throw new PreviewError(
        `Unknown dev command: ${sub}. The dev commands are retired: start, stop and status replace them (none is needed).`,
        'usage',
        { next: [hint('status', null, io.bin)] },
      );
    case 'clock':
      if (sub && !options.help && !options.helpAll && sub !== 'help') {
        const root = requireAppRoot(io, parsed.rest);
        const notes =
          sub === 'advance' && guidancePredatesV2(root)
            ? [
                'exit codes changed: 0 = ran without an app error; run npx @iwsdk/dev agents sync',
              ]
            : [];
        return (await forward(parsed.rest, io, root, { notes })).exitCode;
      }
      return (await forward(parsed.rest, io, io.cwd)).exitCode;
    case 'runtime':
      throw NOT_IN_PREVIEW[`runtime ${sub}`]
        ? notInPreview(`runtime ${sub}`, NOT_IN_PREVIEW[`runtime ${sub}`], io)
        : notInPreview(
            `runtime ${sub ?? ''}`.trim(),
            'Use `iwsdk status` for the session.',
            io,
          );
    case 'agents':
      return handleAgents(sub, parsed, io);
    case 'reference':
      if (!sub || options.help) {
        return help(referenceHelp(), io);
      }
      return (
        await forward(
          parsed.rest,
          io,
          requireAppRoot(io, parsed.rest, { session: false }),
        )
      ).exitCode;
    default:
      if (RUNTIME_DOMAINS.includes(command) || command === 'browser') {
        return handleRuntimeDomain(command, parsed, io);
      }
      if (NOT_IN_PREVIEW[command]) {
        throw notInPreview(command, NOT_IN_PREVIEW[command], io);
      }
      if (['workspace', 'editor', 'collaborate'].includes(command)) {
        throw notInPreview(
          command,
          'The editor and collaborate mode are not in the preview.',
          io,
        );
      }
      throw new PreviewError(
        `Unknown command: ${command}.`,
        'unknown_command',
        {
          next: [hint('--help', null, io.bin)],
        },
      );
  }
}

export async function main(argv, io = {}) {
  const stdout = io.stdout ?? process.stdout;
  // Progress (create's steps, npm and vite output) only on a terminal or a separate stderr (DESIGN §6.2): with
  // `2>&1` stdout stays one JSON document.
  const stderr =
    io.stderr ?? (progressAllowed() ? process.stderr : { write: () => true });
  if (!io.stderr) {
    installWarningRule(stderr);
  }
  // The preview writes its own guidance; @iwsdk/cli's start would refresh @iwsdk/core's.
  process.env.IWSDK_AGENT_GUIDANCE = 'off';
  bypassProxyFor([
    'localhost',
    '127.0.0.1',
    '::1',
    '0.0.0.0',
    ...previewHosts(),
  ]);
  try {
    const parsed = parseArgs(argv);
    return await dispatch(parsed, {
      stdout,
      stderr,
      cwd: path.resolve(io.cwd ?? process.cwd(), parsed.cwd ?? '.'),
      bin: io.bin ?? callerBin(),
      // @iwsdk/cli's runCli; tests pass a stand-in.
      runCli: io.runCli ?? runCli,
    });
  } catch (error) {
    // Failures are answers too: the same stream and shape as a success ({ ok: false, summary, error }), exit 1.
    if (error instanceof PreviewError) {
      writeJson(stdout, error.toJSON());
      return 1;
    }
    const message = error instanceof Error ? error.message : String(error);
    writeJson(stdout, {
      ok: false,
      summary: message,
      error: { code: 'cli_error', message },
    });
    return 1;
  }
}
