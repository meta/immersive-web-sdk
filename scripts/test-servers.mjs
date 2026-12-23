#!/usr/bin/env node --no-warnings
/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Dev server lifecycle script for the IWSDK test orchestrator.
 *
 * Usage:
 *   node scripts/test-servers.mjs start [--runtime chromium|node|auto]
 *                                         — start 9 dev servers, wait for ready, output port map JSON
 *   node scripts/test-servers.mjs ports   — read .mcp.json files, output port map JSON
 *   node scripts/test-servers.mjs stop    — kill all dev servers (process-group + port fallback)
 *
 * `--runtime` (default: $IWSDK_RUNTIME, else each example's config, else chromium) picks the managed runtime of
 * every server. `--runtime node` runs the suites on the Node runtime (@iwsdk/runtime-node) and fails if a server
 * selected anything else; it needs Node 24 and @iwer/native-node (installed, or a local build in
 * $IWSDK_NATIVE_NODE_PATH). See docs/ai/node-runtime.md, "Testing".
 */

import {
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { execFileSync, execSync, spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const EXAMPLES = join(ROOT, 'examples');
const CLI_ENTRYPOINT = join(ROOT, 'packages', 'cli', 'bin', 'iwsdk.js');
/** Server logs and readiness captures (the OS temp dir: there is no /tmp on Windows). */
const LOG_DIR = tmpdir();
const IS_WIN = process.platform === 'win32';

const ALL_DIRS = [
  'poke',
  'poke-ecs',
  'poke-environment',
  'poke-level',
  'poke-ui',
  'audio',
  'grab',
  'locomotion',
  'physics',
];

const command = process.argv[2];
const RUNTIMES = ['chromium', 'node', 'auto'];

if (!command || !['start', 'ports', 'stop'].includes(command)) {
  console.error(
    'Usage: node scripts/test-servers.mjs <start [--runtime chromium|node|auto]|ports|stop>',
  );
  process.exit(1);
}

/** The runtime requested with `--runtime <kind>` / `--runtime=<kind>`, else $IWSDK_RUNTIME, else null (config). */
function requestedRuntime(argv) {
  let value = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--runtime') {
      value = argv[i + 1] ?? '';
    } else if (argv[i].startsWith('--runtime=')) {
      value = argv[i].slice('--runtime='.length);
    }
  }
  value ??= process.env.IWSDK_RUNTIME || null;
  if (value != null && !RUNTIMES.includes(value)) {
    console.error(
      `Unknown --runtime ${JSON.stringify(value)}; use one of ${RUNTIMES.join(', ')}.`,
    );
    process.exit(1);
  }
  return value;
}

const runtime =
  command === 'start' ? requestedRuntime(process.argv.slice(3)) : null;
/** The environment of every dev server: the requested runtime travels as IWSDK_RUNTIME. */
const serverEnv = { ...process.env };
if (runtime != null) {
  serverEnv.IWSDK_RUNTIME = runtime;
  // An inherited `dev --runtime` channel would outrank IWSDK_RUNTIME.
  delete serverEnv.IWSDK_DEV_RUNTIME;
}

/**
 * With `--runtime node`, every session must actually run on Node (`auto` would fall back to Chromium silently).
 * Returns the dirs whose session selected another runtime, with the selection reason.
 */
function runtimeMismatches() {
  if (runtime !== 'node') return [];
  return ALL_DIRS.map((dir) => {
    const described = readSession(dir)?.browser?.runtime;
    return described?.kind === 'node'
      ? null
      : {
          dir,
          kind: described?.kind ?? 'unknown',
          reason:
            described?.selection?.reason ??
            readSession(dir)?.browser?.lifecycle?.reason ??
            'no runtime description in session.json',
        };
  }).filter(Boolean);
}

/**
 * Path to the pidfile that records the process-group id of a dev server.
 * Spawned children are detached, so `child.pid` is also the pgid; persisting
 * it lets `stop` fan SIGTERM out to npm → iwsdk → vite → esbuild even when
 * the server never reaches command-ready and has no port to look up.
 */
function pidfilePath(dir) {
  return join(EXAMPLES, dir, '.iwsdk', 'runtime', 'server.pid');
}

function readPgid(dir) {
  const p = pidfilePath(dir);
  if (!existsSync(p)) return null;
  try {
    const n = parseInt(readFileSync(p, 'utf8').trim(), 10);
    return Number.isFinite(n) && n > 1 ? n : null;
  } catch {
    return null;
  }
}

function writePgid(dir, pgid) {
  const p = pidfilePath(dir);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, String(pgid));
}

function unlinkPgid(dir) {
  try {
    unlinkSync(pidfilePath(dir));
  } catch {
    // already gone
  }
}

/**
 * Verify a pgid still belongs to the dev server we spawned in `expectedCwd`
 * before signaling. Linux recycles pids, so a stale pidfile from an aborted
 * run could point at an unrelated process group.
 */
function isOurProcessGroup(pgid, expectedCwd) {
  if (processCwd(pgid) !== resolve(expectedCwd)) return false;
  return isNpmProcess(pgid);
}

/** The working directory of `pid`, resolved, or null when it cannot be read. */
function processCwd(pid) {
  let cwd;
  if (process.platform === 'linux') {
    try {
      cwd = readlinkSync(`/proc/${pid}/cwd`);
    } catch {
      return null;
    }
  } else {
    try {
      const output = execFileSync(
        'lsof',
        ['-a', '-p', String(pid), '-d', 'cwd', '-Fn'],
        { encoding: 'utf8' },
      );
      cwd = output
        .split('\n')
        .find((line) => line.startsWith('n'))
        ?.slice(1);
    } catch {
      return null;
    }
  }
  return cwd == null ? null : resolve(cwd);
}

function isNpmProcess(pgid) {
  try {
    const argv =
      process.platform === 'linux'
        ? readFileSync(`/proc/${pgid}/cmdline`, 'utf8')
            .split('\0')
            .filter(Boolean)
        : execFileSync('ps', ['-p', String(pgid), '-o', 'command='], {
            encoding: 'utf8',
          })
            .trim()
            .split(/\s+/);
    if (argv.length === 0) return false;
    return argv.some((arg) => /(^|\/)npm($|\s)/.test(arg));
  } catch {
    return false;
  }
}

/**
 * SIGTERM the process group; if anything survives ~2s, SIGKILL.
 * Returns false if the group is dead or the pid reuse guard rejects it.
 */
function killGroup(pgid, expectedCwd) {
  if (!isOurProcessGroup(pgid, expectedCwd)) return false;

  try {
    process.kill(-pgid, 'SIGTERM');
  } catch {
    return false;
  }

  const deadline = Date.now() + 2_000;
  while (Date.now() < deadline) {
    try {
      process.kill(-pgid, 0);
    } catch {
      return true;
    }
    execSync('sleep 0.1');
  }

  try {
    process.kill(-pgid, 'SIGKILL');
  } catch {
    // gone between checks
  }
  return true;
}

function readSession(dir) {
  const sessionPath = join(EXAMPLES, dir, '.iwsdk', 'runtime', 'session.json');
  if (!existsSync(sessionPath)) return null;
  try {
    return JSON.parse(readFileSync(sessionPath, 'utf8'));
  } catch {
    return null;
  }
}

function readSessionPort(dir) {
  const port = parseInt(readSession(dir)?.port, 10);
  return Number.isFinite(port) && port > 0 ? port : null;
}

function hasReadyManagedClient(session, role) {
  // A Node runtime session has no bridge clients: its app page is ready when the session says so.
  if (session?.browser?.runtime?.kind === 'node') {
    return role === 'app' && session.browser.commandReady === true;
  }
  return (
    session?.browser?.connected === true &&
    Array.isArray(session.browser.clients) &&
    session.browser.clients.some(
      (client) =>
        client?.commandReady === true &&
        client.deviceClass === 'managed' &&
        client.role === role,
    )
  );
}

/**
 * Return the runtime port once the managed editor can accept semantic browser
 * commands. The workspace initially loads only the editor; its application
 * iframe is created when a browser command asks for the runtime surface.
 */
function readEditorReadyPort(dir) {
  const session = readSession(dir);
  const port = parseInt(session?.port, 10);
  if (!Number.isFinite(port) || port <= 0) return null;
  // A runtime without the HTML workspace (the Node runtime: roles ["app"]) has no editor to wait for.
  const firstRole = hostsEditor(session) ? 'editor' : 'app';
  return hasReadyManagedClient(session, firstRole) ? port : null;
}

/** Whether the session's managed runtime hosts the scene editor (Chromium's workspace does; Node does not). */
function hostsEditor(session) {
  const roles = session?.browser?.runtime?.roles;
  return !Array.isArray(roles) || roles.includes('editor');
}

/**
 * Return the runtime port only after both managed pages form a command path.
 * Checking the app client explicitly prevents a stale aggregate readiness bit
 * from making the test orchestrator race the application iframe startup.
 */
function readPort(dir) {
  const session = readSession(dir);
  const port = parseInt(session?.port, 10);
  if (!Number.isFinite(port) || port <= 0) return null;
  if (session.browser?.commandReady !== true) return null;
  return (!hostsEditor(session) || hasReadyManagedClient(session, 'editor')) &&
    hasReadyManagedClient(session, 'app')
    ? port
    : null;
}

/**
 * Read ports from all dirs, return { dir: port } map.
 */
function readAllPorts(readPortForDir = readPort) {
  const ports = {};
  for (const dir of ALL_DIRS) {
    const port = readPortForDir(dir);
    if (port) ports[dir] = port;
  }
  return ports;
}

function runIwsdk(dir, args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI_ENTRYPOINT, ...args], {
      cwd: join(EXAMPLES, dir),
      env: serverEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => (stdout += chunk));
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('error', (error) =>
      resolve({ code: 1, stdout, stderr: error.message }),
    );
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

async function activateRuntimeView(dir) {
  const screenshotPath = join(LOG_DIR, `iwsdk-test-runtime-${dir}.png`);
  try {
    unlinkSync(screenshotPath);
  } catch {
    // No prior readiness capture.
  }
  const switched = await runIwsdk(dir, [
    'browser',
    'screenshot',
    '--output-file',
    screenshotPath,
  ]);
  try {
    unlinkSync(screenshotPath);
  } catch {
    // A failed command may not have produced a capture.
  }
  return switched.code === 0
    ? { dir, ok: true }
    : {
        dir,
        ok: false,
        reason: switched.stderr.trim() || switched.stdout.trim(),
      };
}

async function activateRuntimeViews() {
  // Only a workspace (Chromium) has an editor surface to switch away from; an app-only runtime (Node) has none.
  const dirs = ALL_DIRS.filter((dir) => hostsEditor(readSession(dir)));
  if (dirs.length === 0) {
    return true;
  }
  console.error(
    `Switching ${dirs.length} managed workspace(s) to runtime view...`,
  );
  const results = await Promise.all(dirs.map(activateRuntimeView));
  const failed = results.filter((result) => !result.ok);
  if (failed.length > 0) {
    for (const result of failed) {
      console.error(`  ${result.dir}: ${result.reason}`);
    }
    return false;
  }
  console.error(`All ${results.length} runtime views ready.`);
  return true;
}

if (command === 'ports') {
  const ports = readAllPorts();
  const missing = ALL_DIRS.filter((d) => !ports[d]);
  if (missing.length > 0) {
    console.error(`Missing .mcp.json for: ${missing.join(', ')}`);
  }
  // Output to stdout as JSON (this is what the orchestrator parses)
  console.log(JSON.stringify(ports, null, 2));
}

if (command === 'start') {
  // Sweep leftover process groups from a prior aborted run before spawning.
  let swept = 0;
  for (const dir of ALL_DIRS) {
    const pgid = readPgid(dir);
    if (pgid && killGroup(pgid, join(EXAMPLES, dir))) {
      swept++;
      console.error(`  ${dir}: swept stale process group ${pgid}`);
    }
    unlinkPgid(dir);
  }
  if (swept > 0) console.error(`Swept ${swept} stale dev server(s).`);

  // Remove stale runtime session files so we only consider freshly registered servers.
  for (const dir of ALL_DIRS) {
    const sessionPath = join(
      EXAMPLES,
      dir,
      '.iwsdk',
      'runtime',
      'session.json',
    );
    if (existsSync(sessionPath)) unlinkSync(sessionPath);
  }

  // Start all servers
  console.error(
    `Starting 9 dev servers${runtime ? ` on the ${runtime} runtime` : ''}...`,
  );
  if (runtime === 'node' && !process.env.IWSDK_NATIVE_NODE_PATH) {
    console.error(
      '  note: IWSDK_NATIVE_NODE_PATH is not set; the examples must have @iwer/native-node installed.',
    );
  }
  const children = [];
  for (const dir of ALL_DIRS) {
    const cwd = join(EXAMPLES, dir);
    if (!existsSync(cwd)) {
      console.error(`  ${dir}: SKIP (not found)`);
      continue;
    }

    const logPath = join(LOG_DIR, `iwsdk-dev-${dir}.log`);
    const logFd = openSync(logPath, 'w');

    // Windows: npm is npm.cmd, run through the shell (one command string, so no DEP0190 warning); no process
    // groups there, so `stop` uses `dev down` and taskkill /T on the recorded PID.
    const child = IS_WIN
      ? spawn('npm run dev -- --ai-mode agent --timeout 180000', {
          cwd,
          shell: true,
          windowsHide: true,
          env: serverEnv,
          stdio: ['ignore', logFd, logFd],
        })
      : spawn(
          'npm',
          ['run', 'dev', '--', '--ai-mode', 'agent', '--timeout', '180000'],
          {
            cwd,
            detached: true,
            env: serverEnv,
            stdio: ['ignore', logFd, logFd],
          },
        );
    child.unref();
    writePgid(dir, child.pid);
    children.push({ dir, pid: child.pid });
    console.error(`  ${dir}: started (pid ${child.pid})`);
  }

  // The managed workspace starts on its editor surface. Wait only for that
  // command path first, then use a semantic browser operation to initialize
  // the application iframe before requiring aggregate command readiness.
  console.error(
    'Waiting for server ports and first command paths (the editor of a Chromium workspace, the app of a Node runtime)...',
  );
  const startTime = Date.now();
  const TIMEOUT = 60_000;
  const POLL_INTERVAL = 1_000;
  let editorsReady = false;

  while (Date.now() - startTime < TIMEOUT) {
    const ports = readAllPorts(readEditorReadyPort);
    const ready = Object.keys(ports).length;
    if (ready === ALL_DIRS.length) {
      editorsReady = true;
      const editors = ALL_DIRS.filter((dir) =>
        hostsEditor(readSession(dir)),
      ).length;
      console.error(
        editors === ready
          ? `All ${ready} managed editors ready.`
          : editors === 0
            ? `All ${ready} managed runtimes ready (app only, no editor).`
            : `All ${ready} servers reachable (${editors} managed editors, ${ready - editors} app-only runtimes).`,
      );
      break;
    }
    await new Promise((r) => setTimeout(r, POLL_INTERVAL));
  }

  if (!editorsReady) {
    const ports = readAllPorts(readEditorReadyPort);
    const missing = ALL_DIRS.filter((d) => !ports[d]);
    console.error(
      `TIMEOUT: ${missing.length} server(s) without a first command path (editor or app): ${missing.join(', ')}`,
    );
    console.error(`Check logs: ${join(LOG_DIR, 'iwsdk-dev-<name>.log')}`);
    console.log(JSON.stringify(ports, null, 2));
    process.exit(1);
  }

  const bootstrapSucceeded = await activateRuntimeViews();

  console.error('Waiting for managed application runtimes...');
  const runtimeStartTime = Date.now();
  while (Date.now() - runtimeStartTime < TIMEOUT) {
    const ports = readAllPorts();
    const ready = Object.keys(ports).length;
    if (ready === ALL_DIRS.length) {
      if (!bootstrapSucceeded && !(await activateRuntimeViews())) {
        process.exit(1);
      }
      const mismatches = runtimeMismatches();
      if (mismatches.length > 0) {
        for (const { dir, kind, reason } of mismatches) {
          console.error(`  ${dir}: runs on ${kind}, not node (${reason})`);
        }
        console.error(
          `${mismatches.length} server(s) did not select the Node runtime; see docs/ai/node-runtime.md, "Testing".`,
        );
        console.log(JSON.stringify(ports, null, 2));
        process.exit(1);
      }
      console.error(
        `All ${ready} servers ready${runtime ? ` (runtime: ${runtime})` : ''}.`,
      );
      // Output port map to stdout as JSON
      console.log(JSON.stringify(ports, null, 2));
      process.exit(0);
    }
    await new Promise((r) => setTimeout(r, POLL_INTERVAL));
  }

  const ports = readAllPorts();
  const missing = ALL_DIRS.filter((d) => !ports[d]);
  console.error(
    `TIMEOUT: ${missing.length} application runtime(s) not ready: ${missing.join(', ')}`,
  );
  console.error(`Check logs: ${join(LOG_DIR, 'iwsdk-dev-<name>.log')}`);
  console.log(JSON.stringify(ports, null, 2));
  process.exit(1);
}

if (command === 'stop') {
  let killed = 0;

  if (IS_WIN) {
    // No process groups, lsof or ps. `npm run dev` is `iwsdk dev up`, which leaves the dev server running detached
    // and exits, so `dev down` (the example's own CLI, the one that started it) stops it; a recorded PID that is
    // still alive (a server that never detached) is then killed with its tree.
    for (const dir of ALL_DIRS) {
      const cwd = join(EXAMPLES, dir);
      if (!existsSync(cwd)) continue;
      const pid = readPgid(dir);
      let stopped = false;
      const session = readSession(dir);
      if (session != null) {
        // The dev server and its runtime child, to make sure they are gone after `dev down` (their exit can lag it).
        const leftovers = [session.pid, session.browser?.runtime?.pid].filter(
          (p) => Number.isInteger(p) && p > 0,
        );
        const cli = [
          join(cwd, 'node_modules', '@iwsdk', 'cli', 'bin', 'iwsdk.js'),
          CLI_ENTRYPOINT,
        ].find((file) => existsSync(file));
        try {
          execFileSync(process.execPath, [cli, 'dev', 'down', '--raw'], {
            cwd,
            env: serverEnv,
            stdio: ['ignore', 'ignore', 'pipe'],
            timeout: 60_000,
          });
          console.log(`${dir}: dev down`);
          stopped = true;
          const alive = (p) => {
            try {
              process.kill(p, 0);
              return true;
            } catch {
              return false;
            }
          };
          const deadline = Date.now() + 10_000;
          while (leftovers.some(alive) && Date.now() < deadline) {
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
          }
          for (const p of leftovers.filter(alive)) {
            try {
              execFileSync('taskkill', ['/PID', String(p), '/T', '/F'], {
                stdio: 'ignore',
              });
              console.log(`${dir}: killed leftover process tree ${p}`);
            } catch {
              // exited meanwhile
            }
          }
        } catch (error) {
          console.error(
            `${dir}: dev down failed: ${
              String(error.stderr ?? error.message)
                .trim()
                .split('\n')[0]
            }`,
          );
        }
      }
      if (pid != null) {
        let alive = false;
        try {
          process.kill(pid, 0);
          alive = true;
        } catch {
          // already gone
        }
        if (alive) {
          try {
            execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
              stdio: 'ignore',
            });
            console.log(`${dir}: killed process tree ${pid}`);
            stopped = true;
          } catch {
            // exited meanwhile
          }
        }
      }
      if (stopped) killed++;
      unlinkPgid(dir);
    }
    console.log(
      killed === 0
        ? 'No servers were running.'
        : `Stopped ${killed} server(s).`,
    );
    process.exit(0);
  }

  for (const dir of ALL_DIRS) {
    const pgid = readPgid(dir);
    if (pgid && killGroup(pgid, join(EXAMPLES, dir))) {
      console.log(`${dir}: killed process group ${pgid}`);
      killed++;
    }
    unlinkPgid(dir);
  }

  const ports = Object.fromEntries(
    ALL_DIRS.map((dir) => [dir, readSessionPort(dir)]).filter(
      ([, port]) => port != null,
    ),
  );
  for (const [dir, port] of Object.entries(ports)) {
    try {
      const pids = execSync(`lsof -t -i :${port} 2>/dev/null`, {
        encoding: 'utf8',
      })
        .trim()
        .split('\n')
        .filter(Boolean);

      // Only processes of this example's workspace (their working directory is the example): whatever else
      // listens on or talks to the port (another session, an editor, a browser) is never ours to kill.
      const own = pids.filter(
        (pid) => processCwd(parseInt(pid, 10)) === resolve(join(EXAMPLES, dir)),
      );
      for (const pid of own) {
        try {
          process.kill(parseInt(pid, 10), 'SIGTERM');
        } catch {
          // already dead
        }
      }
      if (pids.length > own.length) {
        console.log(
          `${dir} (port ${port}): left ${pids.length - own.length} process(es) on the port alone (not started from ${dir})`,
        );
      }
      if (own.length > 0) {
        console.log(
          `${dir} (port ${port}): killed ${own.length} leftover process(es) via port`,
        );
        killed++;
      }
    } catch {
      // lsof returned nothing — server already stopped
    }
  }

  if (killed === 0) {
    console.log('No servers were running.');
  } else {
    console.log(`Stopped ${killed} server(s).`);
  }
}
