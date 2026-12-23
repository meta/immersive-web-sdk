/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Shared by the CLI-level agent-time e2e suites: app copies, the CLI, the dev server's runtime children, and a
 * cleanup that holds on every exit path.
 *
 * Every dev server a suite starts is remembered by PID, read from `session.json` right after `dev up`. Cleanup
 * runs from `afterAll`, and also on the process's `exit`, SIGINT and SIGTERM. It first sends `dev down`. Then it
 * kills by PID whatever is still alive: the dev server and every process under it (runtime children, esbuild).
 * This also covers a `dev down` that answered while something survived, and a run that was interrupted. Only then
 * is the app copy removed. No `pkill`.
 */
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { checkNodeRuntimeSupport } from '../src/index.js';

export const REPO = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..',
);
export const POKE_DIR = path.join(REPO, 'examples', 'poke');

export const sleep = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));

export const AGENT_UP = [
  'dev',
  'up',
  '--ai-mode',
  'agent',
  '--runtime',
  'node',
  '--clock',
  'agent',
];

export async function skipReason(app: string): Promise<string | null> {
  if (Number(process.versions.node.split('.')[0]) !== 24) {
    return `the Node runtime needs Node 24 (this is ${process.versions.node})`;
  }
  if (!fs.existsSync(cliOf(app))) {
    return `${app} is not installed (no node_modules/@iwsdk/cli)`;
  }
  const support = await checkNodeRuntimeSupport({ projectRoot: app });
  return support.supported
    ? null
    : `Node runtime unsupported: ${support.reason}`;
}

/**
 * A suite that cannot run: when the run asked for it (IWSDK_REQUIRE_NATIVE_NODE=1, or the suite's own variables such
 * as IWSDK_CLOCK_FUZZ), that is a failure, not a skip; a run that "passes" with every test skipped proves nothing.
 */
export function failIfRequired(
  suite: string,
  reason: string | null,
  requestedBy: string[],
): void {
  if (reason == null) {
    return;
  }
  const by = [
    ...(process.env.IWSDK_REQUIRE_NATIVE_NODE === '1'
      ? ['IWSDK_REQUIRE_NATIVE_NODE=1']
      : []),
    ...requestedBy.filter((name) => process.env[name]),
  ];
  if (by.length) {
    throw new Error(
      `[${suite}] ${by.join(', ')} asks for this suite, but it cannot run: ${reason}`,
    );
  }
  console.warn(`[${suite}] skipped: ${reason}`);
}

export function cliOf(app: string): string {
  return path.join(app, 'node_modules', '@iwsdk', 'cli', 'bin', 'iwsdk.js');
}

/** Copies the app's sources and links its node_modules (never touches a session the user runs in the app). */
export function isolatedCopy(app: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iwsdk-agent-time-e2e-'));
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
  apps.add(dir);
  return dir;
}

export function cliEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of [
    'HTTP_PROXY',
    'HTTPS_PROXY',
    'http_proxy',
    'https_proxy',
    'NODE_USE_ENV_PROXY',
    'IWSDK_RUNTIME',
    'IWSDK_DEV_RUNTIME',
    'IWSDK_CLOCK',
  ]) {
    delete env[key];
  }
  env.NO_PROXY = env.no_proxy = 'localhost,127.0.0.1,0.0.0.0,::1';
  return env;
}

/** The dev server's PID from the app's session file (null when there is none). */
export function serverPid(dir: string): number | null {
  try {
    return (
      JSON.parse(
        fs.readFileSync(
          path.join(dir, '.iwsdk', 'runtime', 'session.json'),
          'utf8',
        ),
      ) as { pid: number }
    ).pid;
  } catch {
    return null;
  }
}

/** One CLI call (`--raw`), its exit code and JSON. A successful `dev up` remembers its dev server for cleanup. */
export function run(
  cli: string,
  cwd: string,
  args: string[],
  timeoutMs = 300_000,
): { rc: number | null; json: any; raw: string } {
  const r = spawnSync(process.execPath, [cli, ...args, '--raw'], {
    cwd,
    env: cliEnv(),
    encoding: 'utf8',
    timeout: timeoutMs,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (args[0] === 'dev' && args[1] === 'up') {
    rememberServer(cwd);
  }
  let json: any = null;
  for (const stream of [r.stdout, r.stderr]) {
    try {
      json = JSON.parse(stream ?? '');
      break;
    } catch {
      json = null;
    }
  }
  return { rc: r.status, json, raw: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}

interface ProcessEntry {
  pid: number;
  ppid: number;
  args: string;
}

/**
 * Every process on this machine with its parent and command line: `ps` on POSIX, the Win32_Process table on Windows
 * (which has no `ps` and no `/proc`).
 */
function processTable(): ProcessEntry[] {
  if (process.platform === 'win32') {
    const out =
      spawnSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,CommandLine | ConvertTo-Json -Compress',
        ],
        { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
      ).stdout ?? '[]';
    try {
      return (
        JSON.parse(out) as {
          ProcessId: number;
          ParentProcessId: number;
          CommandLine: string | null;
        }[]
      ).map((p) => ({
        pid: p.ProcessId,
        ppid: p.ParentProcessId,
        args: p.CommandLine ?? '',
      }));
    } catch {
      return [];
    }
  }
  return (
    spawnSync('ps', ['-eo', 'pid=,ppid=,args='], { encoding: 'utf8' }).stdout ??
    ''
  )
    .split('\n')
    .map((line) => line.trim().match(/^(\d+)\s+(\d+)\s*(.*)$/))
    .filter((m): m is RegExpMatchArray => m != null)
    .map((m) => ({ pid: Number(m[1]), ppid: Number(m[2]), args: m[3]! }));
}

const isRuntimeChild = (p: ProcessEntry) =>
  p.args.includes('--experimental-vm-modules');

/** The live runtime-node children of a process. */
export function runtimeChildPids(pid: number): number[] {
  return processTable()
    .filter((p) => p.ppid === pid && isRuntimeChild(p))
    .map((p) => p.pid);
}

/**
 * Every runtime-node child of an app on this machine (by its working directory), whoever its parent is now: an orphan
 * reparented to init counts too (macOS: working directories from lsof). Windows cannot read another process's working directory: there a child counts when
 * its parent is one of the app's dev servers, or when its parent is gone and it runs the app's own runtime-node.
 */
export function appRuntimePids(dir: string): number[] {
  const real = fs.realpathSync(dir);
  const table = processTable().filter(isRuntimeChild);
  if (process.platform === 'win32') {
    const own = new Set([...(servers.get(dir) ?? []), serverPid(dir) ?? -1]);
    let modules = '';
    try {
      modules = fs.realpathSync(path.join(dir, 'node_modules')).toLowerCase();
    } catch {}
    return table
      .filter(
        (p) =>
          own.has(p.ppid) ||
          (!alive(p.ppid) &&
            modules !== '' &&
            p.args.toLowerCase().includes(modules)),
      )
      .map((p) => p.pid);
  }
  if (process.platform === 'darwin') {
    // No /proc: the working directories from lsof, one call for the whole table.
    if (!table.length) {
      return [];
    }
    const out =
      spawnSync(
        'lsof',
        ['-a', '-d', 'cwd', '-Fpn', '-p', table.map((p) => p.pid).join(',')],
        { encoding: 'utf8' },
      ).stdout ?? '';
    const pids: number[] = [];
    let pid = 0;
    for (const line of out.split('\n')) {
      if (line.startsWith('p')) {
        pid = Number(line.slice(1));
      } else if (line.startsWith('n') && pid) {
        try {
          if (fs.realpathSync(line.slice(1)) === real) {
            pids.push(pid);
          }
        } catch {}
      }
    }
    return pids;
  }
  return table
    .map((p) => p.pid)
    .filter((pid) => {
      try {
        return fs.realpathSync(fs.readlinkSync(`/proc/${pid}/cwd`)) === real;
      } catch {
        return false;
      }
    });
}

/**
 * The dev server's live runtime-node children (agent time: exactly one, whatever replaced the page before), waiting
 * up to 10 s for a replaced child to finish exiting.
 */
export async function runtimeChildren(dir: string): Promise<number> {
  const pid = serverPid(dir);
  if (pid == null) {
    return 0;
  }
  let n = runtimeChildPids(pid).length;
  for (let i = 0; i < 20 && n !== 1; i++) {
    await sleep(500);
    n = runtimeChildPids(pid).length;
  }
  return n;
}

export function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** A process and everything under it, deepest first. */
export function processTree(pid: number): number[] {
  const table = processTable();
  const out: number[] = [];
  const walk = (p: number) => {
    for (const child of table.filter((e) => e.ppid === p && e.pid !== p)) {
      walk(child.pid);
    }
    out.push(p);
  };
  walk(pid);
  return out;
}

const apps = new Set<string>();
/** Dev servers started by this process: app dir → the PIDs seen (a `dev down` + `dev up` starts another). */
const servers = new Map<string, Set<number>>();

export function rememberServer(dir: string): void {
  const pid = serverPid(dir);
  if (pid != null) {
    const pids = servers.get(dir) ?? new Set<number>();
    pids.add(pid);
    servers.set(dir, pids);
  }
}

/** Kills by PID what is left of a dev server (deepest first): SIGTERM, then SIGKILL after up to 3 s. */
function killTree(pid: number, wait: boolean): void {
  if (!alive(pid)) {
    return;
  }
  const tree = processTree(pid);
  for (const p of tree) {
    try {
      process.kill(p, 'SIGTERM');
    } catch {}
  }
  if (wait) {
    const deadline = Date.now() + 3_000;
    while (tree.some(alive) && Date.now() < deadline) {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  }
  for (const p of tree) {
    if (alive(p)) {
      try {
        process.kill(p, 'SIGKILL');
      } catch {}
    }
  }
}

/**
 * Stops one app copy: `dev down` (bounded), then kills by PID whatever of its dev servers survived, then removes
 * the copy. Returns what had to be killed (empty when `dev down` stopped everything).
 */
export function stopApp(
  dir: string,
  options: { remove?: boolean } = {},
): number[] {
  // Whatever runs the copy now is recorded too: a `dev up` through MCP, or a restart, starts a server the CLI
  // wrapper never saw.
  rememberServer(dir);
  const cli = cliOf(dir);
  if (fs.existsSync(cli) && serverPid(dir) != null) {
    spawnSync(process.execPath, [cli, 'dev', 'down', '--raw'], {
      cwd: dir,
      env: cliEnv(),
      encoding: 'utf8',
      timeout: 60_000,
    });
  }
  // Then by PID: every recorded server and its tree, and any process still running from this copy (its command
  // line names the copy's directory: a dev server, its runtime child, esbuild), whoever its parent is now.
  const survivors: number[] = [];
  const recorded = [...(servers.get(dir) ?? [])].filter(alive);
  const fromCopy = processesUnder(dir).filter(
    (pid) => alive(pid) && !recorded.includes(pid),
  );
  for (const pid of [...recorded, ...fromCopy]) {
    if (alive(pid)) {
      survivors.push(...processTree(pid));
      killTree(pid, true);
    }
  }
  servers.delete(dir);
  // IWSDK_E2E_KEEP=1 keeps the copies (their journals and reports) for a look after a failure.
  if (options.remove !== false && process.env.IWSDK_E2E_KEEP !== '1') {
    // Windows: a just-exited process may still hold a file for a moment (EPERM/EBUSY); retry, and never let a
    // leftover directory fail the run (the servers are already gone).
    try {
      fs.rmSync(dir, {
        recursive: true,
        force: true,
        maxRetries: 20,
        retryDelay: 250,
      });
    } catch (error) {
      console.warn(`[e2e harness] could not remove ${dir}: ${String(error)}`);
    }
    apps.delete(dir);
  }
  return survivors;
}

/** Processes whose command line names `dir` (the app copy), by PID, from the process table. */
function processesUnder(dir: string): number[] {
  const needles = new Set([dir.toLowerCase()]);
  try {
    needles.add(fs.realpathSync(dir).toLowerCase());
  } catch {}
  return processTable()
    .filter(
      (p) =>
        p.pid !== process.pid &&
        [...needles].some((n) => p.args.toLowerCase().includes(n)),
    )
    .map((p) => p.pid);
}

/** Stops every app copy this process started (afterAll). */
export function stopAllApps(): void {
  for (const dir of new Set([...apps, ...servers.keys()])) {
    // Only the copies this process made are removed.
    stopApp(dir, { remove: apps.has(dir) });
  }
}

// The last resort: an interrupted run (Ctrl-C, a killed vitest worker, an uncaught error) still kills its dev
// servers. Synchronous: no `dev down`, only the PIDs.
let hooked = false;
function hookExit(): void {
  if (hooked) {
    return;
  }
  hooked = true;
  const killAll = () => {
    for (const pids of servers.values()) {
      for (const pid of pids) {
        killTree(pid, false);
      }
    }
  };
  process.once('exit', killAll);
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      killAll();
      process.exit(130);
    });
  }
}
hookExit();
