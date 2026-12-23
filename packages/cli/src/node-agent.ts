/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The node-agent profile's session model (DESIGN §4): every command that needs the app ensures a session (start or
 * attach), sends `session_sync` once, runs its operation (waiting a bounded time while another command runs), and
 * prints one envelope (§6.1). `start`, `stop` and `status` are optional. `@iwsdk/cli` 1.x (profile `full`) never
 * reaches this file.
 */
import { spawn as nodeSpawn, type ChildProcess } from 'child_process';
import { randomUUID } from 'crypto';
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  writeFileSync,
} from 'fs';
import path from 'path';
import { parseIntegerOption } from './argv.js';
import { spawnBackgroundServer } from './background-server.js';
import { CLI_PROFILE_ENV, cliBin, cliProfile } from './cli-profile.js';
import { isCliExitOutput, isCliRawOutput, writeJson } from './cli-results.js';
import type { CliOptions, ParsedArgv, ResolvedCliIo } from './cli-types.js';
import { buildClockParams, clockExitCode } from './commands/clock.js';
import {
  buildDevRuntimeEnvironment,
  detectPackageManager,
  launchGone,
  terminateRuntimeWorkspace,
  terminateSpawnedDevProcess,
  waitForChildExit,
} from './commands/dev.js';
import { sendRuntimeOperation } from './commands/runtime.js';
import { handleScreenshotViews } from './commands/views.js';
import {
  advanceSummary,
  appUrls,
  composeSummary,
  errorSummary,
  genericSummary,
  inProject,
  logTailCommand,
  nextLine,
  portOwnerCommand,
  progress,
} from './envelope.js';
import { buildFlagHelp, cliPath, paramsFromFlags } from './flags.js';
import {
  DEFAULT_RUNTIME_COMMAND_TIMEOUT_MS,
  getDefaultRuntimeCommandTimeoutMs,
  getRuntimeOperationByCliPath,
  commandText,
  INTERNAL_RUNTIME_LAUNCH_CLAIM_ENV,
  resolveRuntimeOperationRequest,
  type RuntimeIssueInfo,
  type RuntimeSession,
} from './runtime-contract.js';
import { inspectRuntimeOwner, runtimeOwnerEndpoint } from './runtime-owner.js';
import {
  claimLaunchMetadata,
  clearLaunchMetadata,
  ensureRuntimeLogsDir,
  getLaunchMetadata,
  getRuntimeSession,
  getRuntimeSessionFilePath,
  isProcessAlive,
  resolveWorkspaceRoot,
  RuntimeOwnerUnknownError,
  setLaunchMetadata,
} from './runtime-state.js';
import {
  RuntimeCommandExecutionError,
  sendRuntimeCommand,
} from './runtime-transport.js';

type Rec = Record<string, any>;

/** A coded node-agent failure: `{code, message, details, next}` in the envelope's `error`. */
export class SessionError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly details: Rec = {},
    readonly next?: string[],
  ) {
    super(message);
  }
}

/** Replaceable for tests: how the server is spawned, how requests are sent, how the CLI waits. */
export const sessionDeps = {
  spawn: nodeSpawn as (
    command: string,
    args: string[],
    options: Rec,
  ) => ChildProcess,
  spawnBackgroundServer,
  send: sendRuntimeCommand,
  /** Stops a workspace's dev server through its verified owner (what `stop` does). */
  terminate: (root: string): Promise<unknown> =>
    terminateRuntimeWorkspace(root),
  sleep: (ms: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms)),
};

export const START_TIMEOUT_MS = 180_000;
const START_DEFAULTS = { seed: 1, size: '800x800', boot: 'ready' };
const STARTED_BY_PEOPLE = new Set(['foreground', 'vite']);

const readJson = (file: string): Rec | null => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};
const lastSessionFile = (root: string) =>
  path.join(root, '.iwsdk', 'runtime', 'last-session.json');
const codeOf = (e: unknown): string | undefined =>
  (e as Rec)?.details?.code ?? (e instanceof SessionError ? e.code : undefined);

function tail(file: string | null | undefined, lines = 20): string[] {
  if (!file) {
    return [];
  }
  try {
    return readFileSync(file, 'utf8').trimEnd().split('\n').slice(-lines);
  } catch {
    return [];
  }
}

/** How the previous session ended: a stale session record found now means it crashed. Read before attaching. */
function previousSession(root: string): Rec | null {
  const raw = readJson(getRuntimeSessionFilePath(root));
  if (raw?.pid && !isProcessAlive(raw.pid)) {
    return {
      ended: 'crashed',
      at: raw.updatedAt,
      run: raw.browser?.runtime?.run ?? null,
      port: raw.port,
    };
  }
  return readJson(lastSessionFile(root));
}

async function readSession(root: string): Promise<RuntimeSession | null> {
  try {
    return await getRuntimeSession(root);
  } catch (error) {
    if (error instanceof RuntimeOwnerUnknownError) {
      throw new SessionError(
        'runtime_owner_unknown',
        error.message,
        { pid: error.pid },
        [nextLine(root, ['status']), nextLine(root, ['stop'])],
      );
    }
    throw error;
  }
}

/** booting, ready, not_ready, or realtime (a session that is not on agent time). */
export function phase(session: RuntimeSession): string {
  const clock = session.browser?.clock;
  // The plugin's first record (`not_launched`, no runtime chosen yet) comes before the Node session's clock.
  if (
    !session.browser ||
    (!clock &&
      session.browser.status === 'not_launched' &&
      session.browser.runtime?.kind !== 'chromium')
  ) {
    return 'booting';
  }
  if (clock?.mode !== 'agent') {
    return 'realtime';
  }
  return clock.state === 'booting'
    ? 'booting'
    : clock.state === 'ready'
      ? 'ready'
      : 'not_ready';
}

/**
 * The server log's error line: the last line that is not a stack frame or blank (Vite prints the error, then its
 * stack). A busy port is named with its own `next`.
 */
function startFailed(
  root: string,
  reason: string,
  message: string,
  logPath: string | null,
  argv: string[] = [],
): SessionError {
  const log = tail(logPath);
  const errorLine = [...log]
    .reverse()
    .find((line) => line.trim() !== '' && !/^\s+at /.test(line))
    ?.trim();
  const port =
    /Port (\d+) is already in use|EADDRINUSE[^\n]*:(\d+)/.exec(
      log.join('\n'),
    ) ?? null;
  const busy = port?.[1] ?? port?.[2];
  const again = nextLine(root, argv.length ? argv : ['start']);
  if (busy) {
    return new SessionError(
      'start_failed',
      `${message} Port ${busy} is in use by another process: stop that process, or set another server.port in vite.config.ts.`,
      { reason: 'port_busy', port: Number(busy), logPath, log },
      [portOwnerCommand(busy), again],
    );
  }
  return new SessionError(
    'start_failed',
    `${message}${errorLine ? ` Server error: ${errorLine}` : ''}`,
    { reason, logPath, log },
    reason === 'timeout'
      ? [nextLine(root, ['status']), again]
      : /Cannot find (module|package)|ERR_MODULE_NOT_FOUND/.test(log.join('\n'))
        ? [inProject(root, 'npm install'), again]
        : [...(logPath ? [logTailCommand(logPath)] : []), again],
  );
}

function findPackage(root: string, name: string): string | null {
  for (let dir = root; ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, 'node_modules', name, 'package.json');
    if (existsSync(candidate)) {
      return path.dirname(candidate);
    }
    if (path.dirname(dir) === dir) {
      return null;
    }
  }
}

/** §4.2 requirements, checked before spawning (attaching to a running server needs none). */
function checkRequirements(root: string): string {
  const pkg = readJson(path.join(root, 'package.json')) ?? {};
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  if (deps['@iwsdk/cli'] && !deps['@iwsdk/dev']) {
    // Run from outside such an app, the front end's form is `npx -y <its tarball>`: that is what to install.
    const spec = /^npx -y (\S+)$/.exec(cliBin())?.[1] ?? '@iwsdk/dev';
    throw new SessionError(
      'start_failed',
      `${root} was made by @iwsdk/cli 1.x and nothing is running there: start it with its own CLI, or add this CLI to it.`,
      { reason: 'cli_1x_app' },
      [
        inProject(root, 'npx @iwsdk/cli dev up'),
        inProject(root, `npm i -D ${spec}`, 'npx @iwsdk/dev agents sync'),
      ],
    );
  }
  const vite = findPackage(root, 'vite');
  if (!vite || !findPackage(root, '@iwsdk/vite-plugin-dev')) {
    throw new SessionError(
      'deps_not_installed',
      `${vite ? '@iwsdk/vite-plugin-dev' : 'vite'} is not installed in ${root}.`,
      { projectRoot: root },
      [inProject(root, 'npm install')],
    );
  }
  return path.join(vite, 'bin', 'vite.js');
}

export interface StartOptions {
  seed?: number;
  size?: string;
  boot?: string;
  idle?: string;
}
export interface EnsureOptions {
  io: ResolvedCliIo;
  timeoutMs?: number;
  start?: StartOptions;
  startedBy?: 'agent' | 'foreground';
  argv?: string[];
}
export interface Ensured {
  session: RuntimeSession;
  /** Set when this call started the session (`event: started`). */
  event?: Rec;
  child?: ChildProcess;
}

/**
 * Start or attach (DESIGN §4.2). The winner of the launch claim spawns the app's own Vite (or its `dev:runtime`
 * script when that is not exactly `vite`) detached in its own process group; everyone else waits for it, and a loser
 * whose winner's launch died answers `start_failed` within a poll (F6), with the log path from the claim it lost to.
 */
export async function ensureSession(
  root: string,
  opts: EnsureOptions,
): Promise<Ensured> {
  const t0 = Date.now();
  const deadline = t0 + (opts.timeoutMs ?? START_TIMEOUT_MS);
  const previous = previousSession(root);
  const wait = (logPath: string | null, exited?: () => boolean) =>
    waitSettled(root, opts, t0, deadline, logPath, exited);
  if (await readSession(root)) {
    return { session: await wait(null) };
  }
  const launch = await getLaunchMetadata(root);
  const owner = launch
    ? null
    : await inspectRuntimeOwner(runtimeOwnerEndpoint(root));
  if (owner?.state === 'unknown') {
    throw new SessionError(
      'runtime_owner_unknown',
      `Who owns ${root}'s session can't be verified: ${owner.reason}.`,
      {},
      [nextLine(root, ['status']), nextLine(root, ['stop'])],
    );
  }
  if (launch || owner?.state === 'live') {
    return { session: await wait(launch?.logPath ?? null) };
  }

  const viteBin = checkRequirements(root);
  const script = readJson(path.join(root, 'package.json'))?.scripts?.[
    'dev:runtime'
  ];
  const custom = typeof script === 'string' && script.trim() !== 'vite';
  const command = custom ? await detectPackageManager(root) : process.execPath;
  const args = custom ? ['run', 'dev:runtime'] : [viteBin];
  const foreground = opts.startedBy === 'foreground';
  const logPath = foreground
    ? null
    : path.join(await ensureRuntimeLogsDir(root), `dev-${Date.now()}.log`);
  const claimId = randomUUID();
  const record = {
    claimId,
    workspaceRoot: root,
    command,
    args,
    logPath,
    scriptName: custom ? 'dev:runtime' : 'vite',
    port: null,
    openBrowser: false,
    options: opts.start as Rec | undefined,
    startedBy: opts.startedBy ?? 'agent',
  };
  const claim = await claimLaunchMetadata({ ...record, pid: process.pid });
  if (!claim.acquired) {
    return { session: await wait(claim.metadata.logPath) };
  }

  const env = childEnvironment(opts, claimId, previous);
  const fd = logPath ? openSync(logPath, 'a') : -1;
  let child: ChildProcess;
  try {
    child =
      logPath && process.platform === 'win32'
        ? await sessionDeps.spawnBackgroundServer({
            command,
            args,
            cwd: root,
            env,
            logPath,
            shell: custom,
          })
        : sessionDeps.spawn(command, args, {
            cwd: root,
            env,
            detached: !foreground,
            stdio: foreground ? 'inherit' : ['ignore', fd, fd],
            windowsHide: true,
            shell: custom && process.platform === 'win32',
          });
  } catch (error) {
    await clearLaunchMetadata(root, claimId);
    throw startFailed(
      root,
      'exited',
      `Could not start the dev server: ${String(error)}.`,
      logPath,
      opts.argv,
    );
  } finally {
    if (fd >= 0) {
      closeSync(fd);
    }
  }
  let exited = false;
  const childExit = waitForChildExit(child);
  void childExit.then(() => (exited = true));
  if (!foreground) {
    child.unref();
  }
  if (typeof child.pid === 'number') {
    await setLaunchMetadata(
      {
        ...record,
        phase: 'running',
        pid: child.pid,
        launcherPid: child.pid,
        processGroupId: foreground ? undefined : child.pid,
      },
      claimId,
    );
  }
  try {
    const session = await wait(logPath, () => exited);
    const startup = session.browser?.clock?.startup as Rec | undefined;
    const files: string[] = startup?.capture?.files ?? [];
    return {
      session,
      child,
      event: {
        event: 'started',
        projectRoot: root,
        appUrl: session.localUrl,
        readyFrame: startup?.ready ? (startup.to?.frame ?? null) : null,
        startMs: Date.now() - t0,
        startupImage: files[files.length - 1] ?? null,
        previous: previous ? { ended: previous.ended, at: previous.at } : null,
        ...(phase(session) === 'ready'
          ? loadErrors(session)
          : {
              ready: false,
              // No page at all: the dev server's reason.
              errors:
                startup?.errors ??
                (session.browser?.lastError
                  ? [{ message: session.browser.lastError.message }]
                  : []),
            }),
      },
    };
  } catch (error) {
    // Keep the claim until the timed-out server and its children have stopped.
    try {
      if (!exited && child.pid) {
        await terminateSpawnedDevProcess(
          child,
          childExit,
          foreground ? undefined : child.pid,
        );
      }
    } finally {
      await clearLaunchMetadata(root, claimId);
    }
    throw error;
  }
}

/** What the app threw while the server's first page loaded, when that page got ready all the same. */
function loadErrors(session: RuntimeSession): Rec {
  const startup = session.browser?.clock?.startup as Rec | undefined;
  return startup?.errors?.length
    ? { loadErrors: startup.errors, loadReport: startup.file }
    : {};
}

function childEnvironment(
  opts: EnsureOptions,
  claimId: string,
  previous: Rec | null,
): NodeJS.ProcessEnv {
  const start = opts.start ?? {};
  const [width, height] = (start.size ?? '').split('x');
  const env = buildDevRuntimeEnvironment({
    runtime: 'node',
    clock: 'agent',
    ...(start.seed != null ? { seed: String(start.seed) } : {}),
    ...(start.boot ? { boot: start.boot } : {}),
    ...(start.size ? { screenshotWidth: width, screenshotHeight: height } : {}),
  });
  for (const name of [
    'IWSDK_DEV_IDLE',
    'IWSDK_DEV_PORT',
    'IWSDK_DEV_STARTED_BY',
  ]) {
    delete env[name];
  }
  env[INTERNAL_RUNTIME_LAUNCH_CLAIM_ENV] = claimId;
  env[CLI_PROFILE_ENV] = cliProfile();
  env.IWSDK_DEV_STARTED_BY = opts.startedBy ?? 'agent';
  if (opts.startedBy !== 'foreground') {
    env.IWSDK_DEV_IDLE = start.idle ?? '15m';
  }
  if (previous?.port) {
    env.IWSDK_DEV_PORT = String(previous.port);
  }
  return env;
}

/**
 * The Node runtime cannot run on this host (the dev server published `runtime_unavailable`): retrying does not help
 * until the cause is fixed, so a server this CLI started is stopped (a person's is left alone) and the next command
 * starts a fresh one that checks again. A missing Visual C++ Redistributable on Windows (`vc_runtime_missing`, from
 * @iwer/native-node) answers with the install commands in `next`; the installer needs a person to approve it.
 */
async function runtimeUnavailable(
  root: string,
  session: RuntimeSession,
  issue: RuntimeIssueInfo,
  argv: string[] | undefined,
): Promise<SessionError> {
  const ours = !STARTED_BY_PEOPLE.has(session.startedBy ?? 'vite');
  let stopped = false;
  let stopError: string | undefined;
  if (ours) {
    try {
      await sessionDeps.terminate(root);
      stopped = true;
    } catch (error) {
      stopError = error instanceof Error ? error.message : String(error);
    }
  }
  const again = nextLine(root, argv?.length ? argv : ['start']);
  const restart = stopped
    ? 'Then run the same command again (this session was stopped; nothing else needs restarting).'
    : ours
      ? `Then stop this session (${nextLine(root, ['stop'])}) and run the same command again.`
      : 'Then restart the dev server a person started here (npm run dev), or ask them to.';
  const details = issue.details ?? {};
  const install = details.install as
    | { winget?: unknown; download?: unknown }
    | undefined;
  if (
    issue.reason === 'vc_runtime_missing' &&
    typeof install?.winget === 'string' &&
    typeof install.download === 'string'
  ) {
    const outdated = Array.isArray(details.outdatedDlls)
      ? details.outdatedDlls
      : [];
    const dlls = Array.isArray(details.missingDlls)
      ? details.missingDlls.join(', ')
      : '';
    const problem = outdated.length
      ? `too old (${outdated.join(', ')}). Update`
      : `not installed${dlls ? ` (missing ${dlls})` : ''}. Install`;
    return new SessionError(
      'runtime_unavailable',
      `The Node runtime cannot run on this Windows host: the Microsoft Visual C++ Redistributable (x64) is ${problem} it with the first command in next (if winget is not found, the second downloads Microsoft's installer and runs it). It installs for the whole machine, so Windows shows an administrator (UAC) prompt that the person at this machine must approve: tell them before you run it, and if it fails or is declined, ask them to install it; do not retry. ${restart}`,
      {
        reason: 'vc_runtime_missing',
        missingDlls: details.missingDlls ?? [],
        ...(outdated.length ? { outdatedDlls: outdated } : {}),
        needsAdmin: true,
        stopped,
        ...(stopError ? { stopError } : {}),
      },
      [install.winget, install.download, ...(ours ? [again] : [])],
    );
  }
  return new SessionError(
    'runtime_unavailable',
    `${issue.message} ${restart}`,
    {
      ...(issue.reason ? { reason: issue.reason } : {}),
      stopped,
      ...(stopError ? { stopError } : {}),
    },
  );
}

async function waitSettled(
  root: string,
  opts: EnsureOptions,
  t0: number,
  deadline: number,
  logPath: string | null,
  exited?: () => boolean,
): Promise<RuntimeSession> {
  let sawSession = false;
  let noted = Date.now();
  for (;;) {
    const session = await readSession(root);
    if (session) {
      sawSession = true;
      // Before the clock check: a server without a runtime has no agent clock and would read as real time.
      const issue = session.browser?.lastError;
      if (issue?.cause === 'runtime_unavailable') {
        throw await runtimeUnavailable(root, session, issue, opts.argv);
      }
      const p = phase(session);
      if (p === 'realtime') {
        throw new SessionError(
          'runtime_clock_mismatch',
          `A real-time dev server (not agent time) owns ${root}.`,
          {},
          [nextLine(root, ['stop'])],
        );
      }
      if (p !== 'booting') {
        return session;
      }
    } else if (exited ? exited() : await launchGone(root)) {
      if (sawSession && !exited) {
        throw new SessionError(
          'session_stopping',
          'The session stopped while this command was attaching.',
          { outcome: 'not_executed' },
        );
      }
      throw startFailed(
        root,
        'exited',
        'The dev server exited before the app was ready.',
        logPath,
        opts.argv,
      );
    }
    if (Date.now() >= deadline) {
      throw startFailed(
        root,
        'timeout',
        `The app was not ready within ${deadline - t0} ms.`,
        logPath,
        opts.argv,
      );
    }
    if (Date.now() - noted >= 5000) {
      progress(
        opts.io.stderr,
        `starting the app (${Math.round((Date.now() - t0) / 1000)} s so far)`,
      );
      noted = Date.now();
    }
    await sessionDeps.sleep(250);
  }
}

async function send(
  session: RuntimeSession,
  method: string,
  params: unknown = {},
  timeoutMs?: number,
): Promise<Rec> {
  const response = await sessionDeps.send({
    port: session.port,
    method,
    params,
    timeoutMs,
    runtimeSession: session,
  });
  return (response.result ?? response) as Rec;
}

/** One command's state: the session event and wait it reports, its argv for `next` lines, its busy cap. */
export interface CommandContext {
  root: string;
  argv: string[];
  io: ResolvedCliIo;
  /** `session` fields this command caused (event, because, waitedMs, …). */
  info: Rec;
  /** Notes this command adds to the answer (the front end's come from `io.notes`). */
  notes: string[];
  busyCapMs: number;
  session?: RuntimeSession;
}

/** Retries while another command runs, up to `busyCapMs`; then the `clock_busy` is the answer (§6.2 line). */
async function busyWait<T>(
  ctx: CommandContext,
  fn: () => Promise<T>,
): Promise<T> {
  const start = Date.now();
  let noted = start;
  for (;;) {
    try {
      return await fn();
    } catch (error) {
      if (
        codeOf(error) !== 'clock_busy' ||
        Date.now() - start >= ctx.busyCapMs
      ) {
        throw error;
      }
      if (Date.now() - noted >= 5000) {
        const what =
          (error as Rec).details?.state === 'advancing'
            ? 'clock advance'
            : 'another command';
        progress(
          ctx.io.stderr,
          `waiting for another command (${what}, ${Math.round((Date.now() - start) / 1000)} s so far)`,
        );
        noted = Date.now();
      }
      await sessionDeps.sleep(250);
      ctx.info.waitedMs = Date.now() - start;
    }
  }
}

/**
 * Waits for the restarted server (a different `sessionId`). A failed restart keeps the old server, which publishes
 * nothing new: re-sending the sync about once a second gets its `restart_failed` (DESIGN §4.8) instead of a timeout.
 */
async function waitForNewSession(
  ctx: CommandContext,
  oldId: string,
  start: StartOptions | undefined,
): Promise<RuntimeSession> {
  const deadline = Date.now() + START_TIMEOUT_MS;
  let asked = Date.now();
  for (;;) {
    const session = await readSession(ctx.root).catch(() => null);
    if (
      session &&
      session.sessionId !== oldId &&
      phase(session) !== 'booting'
    ) {
      return session;
    }
    if (session?.sessionId === oldId && Date.now() - asked >= 1000) {
      asked = Date.now();
      const again = await send(session, 'session_sync', {}, 3000).catch(
        (error) => {
          if (codeOf(error) === 'restart_failed') {
            throw error;
          }
          return null;
        },
      );
      if (again && !again.restart) {
        return session; // the restart set is back to what the server runs
      }
    }
    if (!session && !(await getLaunchMetadata(ctx.root))) {
      return (
        await ensureSession(ctx.root, { io: ctx.io, argv: ctx.argv, start })
      ).session;
    }
    if (Date.now() >= deadline) {
      throw startFailed(
        ctx.root,
        'timeout',
        'The server did not come back after its restart.',
        null,
        ctx.argv,
      );
    }
    await sessionDeps.sleep(250);
  }
}

/**
 * `session_sync` (DESIGN §4.3, §4.8): applies the edits made since the page loaded, once per command. A config
 * restart waits for a different `sessionId`, a dependency change stops and starts; either then syncs once more. A
 * second restart in one command is `restart_failed`.
 */
export async function syncSession(
  ctx: CommandContext,
  session: RuntimeSession,
): Promise<RuntimeSession> {
  let restarted = false;
  for (;;) {
    const result = await busyWait(ctx, () => send(session, 'session_sync'));
    if (
      result.restartNeeded &&
      !ctx.notes.includes(result.restartNeeded.message)
    ) {
      ctx.notes.push(result.restartNeeded.message);
    }
    if (result.updated && !restarted) {
      Object.assign(ctx.info, { event: 'updated', ...result.updated });
    }
    if (result.reloaded && !restarted) {
      Object.assign(ctx.info, { event: 'reloaded', ...result.reloaded });
    }
    if (result.restarted && !restarted) {
      // Vite restarted the server itself (its watcher saw a config edit before this command).
      Object.assign(ctx.info, {
        event: 'restarted',
        restart: 'config',
        because: result.restarted.because,
        appUrl: session.localUrl,
        ...loadErrors(session),
      });
    }
    if (!result.restart) {
      return session;
    }
    if (restarted) {
      throw new SessionError(
        'restart_failed',
        'The server asked to restart again right after restarting.',
        { because: result.because },
        [nextLine(ctx.root, ctx.argv)],
      );
    }
    restarted = true;
    // The new server keeps what this session was started with (seed, size, boot).
    const start = (await getLaunchMetadata(ctx.root))?.options as
      | StartOptions
      | undefined;
    if (result.restart === 'dependencies') {
      await stopSession(ctx.root, false);
      session = (
        await ensureSession(ctx.root, { io: ctx.io, argv: ctx.argv, start })
      ).session;
    } else {
      session = await waitForNewSession(
        ctx,
        result.sessionId ?? session.sessionId,
        start,
      );
    }
    Object.assign(ctx.info, {
      event: 'restarted',
      restart: result.restart,
      because: result.because,
      appUrl: session.localUrl,
      ...loadErrors(session),
    });
  }
}

const retryable = (error: unknown): boolean =>
  codeOf(error) === 'session_stopping' ||
  (error instanceof RuntimeCommandExecutionError &&
    error.details?.outcome === 'not_executed' &&
    !error.details?.code);

/**
 * ensure → sync → operation (DESIGN §4.1), resent once after `session_stopping` or a socket closed before the
 * operation ran: the old session is waited out and a new one started (the summary says it is a new run).
 */
export async function runWithSession<T>(
  ctx: CommandContext,
  sync: boolean,
  op: (session: RuntimeSession) => Promise<T>,
): Promise<T> {
  let stopping: string | null = null;
  for (let attempt = 0; ; attempt++) {
    try {
      if (stopping) {
        await waitGone(ctx.root, stopping);
      }
      const ensured = await ensureSession(ctx.root, {
        io: ctx.io,
        argv: ctx.argv,
      });
      let session = (ctx.session = ensured.session);
      if (ensured.event) {
        Object.assign(ctx.info, ensured.event);
        if (ensured.event.ready === false) {
          const errors = (ensured.event.errors as Rec[]).map((e) => ({
            message: `${e.name ?? 'Error'}: ${e.message}`,
            at: e.at ?? null,
          }));
          throw new SessionError(
            'clock_app_not_ready',
            `The app did not reach its first ready frame${errors[0] ? `: ${errors[0].message}${errors[0].at ? ` (${errors[0].at})` : ''}` : ''}. Fix it and run the same command again.`,
            { outcome: 'not_executed', errors },
          );
        }
      }
      if (sync) {
        session = ctx.session = await syncSession(ctx, session);
      }
      return await busyWait(ctx, () => op(session));
    } catch (error) {
      if (attempt > 0 || !retryable(error)) {
        throw error;
      }
      stopping = ctx.session?.sessionId ?? null;
    }
  }
}

async function waitGone(root: string, sessionId: string): Promise<void> {
  const deadline = Date.now() + 15_000;
  while (
    Date.now() < deadline &&
    (await readSession(root).catch(() => null))?.sessionId === sessionId
  ) {
    await sessionDeps.sleep(250);
  }
}

/** `{run, page, frame}` after the command, plus the idle-stop time for a start; passive (`clock_status`). */
async function compactSession(ctx: CommandContext): Promise<Rec | undefined> {
  const session = ctx.session;
  if (!session) {
    return Object.keys(ctx.info).length ? ctx.info : undefined;
  }
  let status: Rec = {};
  try {
    status = await send(session, 'clock_status', {}, 3000);
  } catch {}
  return {
    run: status.run ?? null,
    page: status.page ?? null,
    frame: status.frame ?? null,
    ...ctx.info,
    ...(ctx.info.event === 'started' || ctx.info.event === 'attached'
      ? { idleStopAt: status.idleStopAt ?? null }
      : {}),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// stop, start, status

function writeLastSession(root: string, record: Rec): void {
  mkdirSync(path.dirname(lastSessionFile(root)), { recursive: true });
  writeFileSync(lastSessionFile(root), `${JSON.stringify(record, null, 2)}\n`);
}

/** `stop [--force]` (§3.1, §4.11): cancels a running advance first; a person's session needs `force`. */
export async function stopSession(root: string, force: boolean): Promise<Rec> {
  const session = await readSession(root);
  const launch = await getLaunchMetadata(root);
  if (!session && !launch) {
    return { wasRunning: false, projectRoot: root };
  }
  const status = session
    ? await send(session, 'clock_status', {}, 3000).catch(() => ({}) as Rec)
    : {};
  const startedBy = session
    ? (session.startedBy ?? 'vite')
    : (launch?.startedBy ?? 'agent');
  if (!force && STARTED_BY_PEOPLE.has(startedBy)) {
    throw new SessionError(
      'session_not_yours',
      `A person started this session (${startedBy === 'vite' ? 'plain vite' : 'start --foreground / npm run dev'}); it is not stopped without --force.`,
      { startedBy },
      [nextLine(root, ['stop', '--force'])],
    );
  }
  let cancelledAdvance = false;
  if (session && status.advance) {
    cancelledAdvance = await send(session, 'clock_cancel', {}, 5000).then(
      () => true,
      () => false,
    );
    for (let i = 0; i < 40; i++) {
      const now = await send(session, 'clock_status', {}, 3000).catch(
        () => ({}) as Rec,
      );
      if (!now.advance) {
        break;
      }
      await sessionDeps.sleep(250);
    }
  }
  await sessionDeps.terminate(root);
  writeLastSession(root, {
    ended: 'stopped',
    at: new Date().toISOString(),
    run: status.run ?? null,
    port: session?.port ?? null,
    serverLog: launch?.logPath ?? null,
  });
  return {
    wasRunning: true,
    stopped: true,
    projectRoot: root,
    cancelledAdvance,
  };
}

function startOptions(options: CliOptions): {
  requested: StartOptions;
  timeoutMs: number;
} {
  const requested: StartOptions = {};
  if (options.seed !== undefined) {
    requested.seed = parseIntegerOption(options.seed, '--seed', 1);
  }
  if (options.size !== undefined) {
    if (typeof options.size !== 'string' || !/^\d+x\d+$/.test(options.size)) {
      throw new Error('--size is <W>x<H>, e.g. 800x800');
    }
    requested.size = options.size;
  }
  if (options.boot !== undefined) {
    if (options.boot !== 'ready' && options.boot !== 'none') {
      throw new Error('--boot is ready or none');
    }
    requested.boot = options.boot;
  }
  if (options.idle !== undefined) {
    if (
      typeof options.idle !== 'string' ||
      !/^(\d+(ms|s|m|h)|never)$/.test(options.idle)
    ) {
      throw new Error('--idle is a duration (15m, 90s) or never');
    }
    requested.idle = options.idle;
  }
  return {
    requested,
    timeoutMs: parseIntegerOption(
      options.timeout,
      '--timeout',
      START_TIMEOUT_MS,
    ),
  };
}

const START_FLAGS = new Set([
  'foreground',
  'seed',
  'size',
  'boot',
  'idle',
  'timeout',
  'raw',
]);

async function handleStart(
  options: CliOptions,
  io: ResolvedCliIo,
  root: string,
  argv: string[],
): Promise<Answer | number> {
  const unknown = Object.keys(options).find((key) => !START_FLAGS.has(key));
  if (unknown) {
    throw new SessionError(
      'unknown_option',
      `Unknown option --${unknown} for start (start --help).`,
      {},
      [nextLine(root, ['start', '--help'])],
    );
  }
  const { requested, timeoutMs } = startOptions(options);
  const foreground = options.foreground === true;
  const running = await readSession(root);
  if (running) {
    const status = await send(running, 'clock_status', {}, 3000).catch(
      () => ({}) as Rec,
    );
    if (foreground) {
      io.stdout.write(
        `IWSDK: ${root} is already running at ${running.localUrl} (started by ${status.startedBy ?? 'another command'}${status.idleStopAt ? `; it stops itself at ${status.idleStopAt}` : ''}). ${cliBin()} stop frees it.\n`,
      );
      return 0;
    }
    const recorded = {
      ...START_DEFAULTS,
      ...((await getLaunchMetadata(root))?.options ?? {}),
    };
    const differ = (['seed', 'size', 'boot'] as const).filter(
      (k) => requested[k] !== undefined && requested[k] !== recorded[k],
    );
    if (differ.length) {
      throw new SessionError(
        'session_options_differ',
        `A session is running with other options (${differ.map((k) => `${k} ${recorded[k]}`).join(', ')}); start does not restart it.`,
        { running: recorded },
        [nextLine(root, ['stop'], argv.slice(argv.indexOf('start')))],
      );
    }
    return {
      ok: true,
      data: { projectRoot: root, ...appUrls(running), running: recorded },
      session: { event: 'attached', appUrl: running.localUrl },
    };
  }
  const ensured = await ensureSession(root, {
    io,
    timeoutMs,
    start: requested,
    startedBy: foreground ? 'foreground' : 'agent',
    argv,
  });
  if (!foreground) {
    return {
      ok: true,
      data: {
        projectRoot: root,
        ...appUrls(ensured.session),
        options: { ...START_DEFAULTS, ...requested },
      },
      session: ensured.event,
      sessionObj: ensured.session,
    };
  }
  io.stdout.write(
    `IWSDK: ${root} is running at ${ensured.session.localUrl} (Ctrl-C stops it)\n${(io.notes ?? []).map((n) => `IWSDK note: ${n}\n`).join('')}`,
  );
  const child = ensured.child!;
  const ignore = () => {};
  process.on('SIGINT', ignore);
  try {
    return await new Promise<number>((resolve) =>
      child.exitCode != null
        ? resolve(child.exitCode)
        : child.once('exit', (code) => resolve(code ?? 0)),
    );
  } finally {
    process.off('SIGINT', ignore);
  }
}

/** `status` (§3.4): never starts anything, and its request is passive. */
export async function nodeStatus(root: string): Promise<Rec> {
  const lastSession = previousSession(root);
  const session = await readSession(root);
  if (!session) {
    return {
      running: false,
      projectRoot: root,
      lastSession,
      ...(lastSession?.ended === 'crashed' || lastSession?.serverLog
        ? {
            serverLog: {
              path: lastSession?.serverLog ?? null,
              tail:
                lastSession?.ended === 'crashed'
                  ? tail(lastSession?.serverLog)
                  : [],
            },
          }
        : {}),
    };
  }
  const s = await send(session, 'clock_status', {}, 5000).catch(
    () => ({}) as Rec,
  );
  const launch = await getLaunchMetadata(root);
  return {
    running: true,
    projectRoot: root,
    ...appUrls(session),
    run: s.run ?? null,
    page: s.page ?? null,
    frame: s.frame ?? null,
    timeMs: s.timeMs ?? null,
    ready: s.ready ?? phase(session) === 'ready',
    xr: s.xr ?? null,
    pendingInputs: s.pendingInputs ?? [],
    advance: s.advance ?? null,
    codeChanged: s.codeChanged ?? [],
    idleStopAt: s.idleStopAt ?? null,
    startedBy: session.startedBy ?? 'vite',
    lastSession,
    serverLog: { path: launch?.logPath ?? null },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Commands and the envelope

interface Answer {
  ok: boolean;
  data?: unknown;
  error?: Rec;
  summary?: string;
  session?: Rec;
  notes?: string[];
  exit?: number;
  sessionObj?: RuntimeSession;
}

const RUNTIME_DOMAINS = new Set([
  'xr',
  'browser',
  'page',
  'asset',
  'scene',
  'ui',
  'ecs',
  'runtime',
]);
const COMMON = ['help', 'inputJson', 'raw', 'timeout', 'reload', 'outputFile'];

/** Codes whose `next` the CLI writes here, in the caller's form (§6.4). */
function nextFor(code: string, ctx: CommandContext): string[] | undefined {
  const line = (argv: string[]) => nextLine(ctx.root, argv);
  switch (code) {
    case 'xr_not_presenting':
      return [line(['xr', 'enter']), line(ctx.argv)];
    case 'clock_app_not_ready':
    case 'restart_failed':
    case 'session_stopping':
      return [line(ctx.argv)];
    case 'clock_busy':
      return [line(['status']), line(['clock', 'cancel'])];
    case 'runtime_clock_mismatch':
      return [line(['stop'])];
    default:
      return undefined;
  }
}

function failure(error: unknown, ctx: CommandContext | null): Rec {
  if (error instanceof SessionError) {
    return {
      code: error.code,
      message: error.message,
      ...(error.details.outcome ? { outcome: error.details.outcome } : {}),
      next: error.next ?? (ctx ? nextFor(error.code, ctx) : undefined),
      details: error.details,
    };
  }
  if (error instanceof RuntimeCommandExecutionError) {
    const { code, outcome, browser: _b, ...details } = error.details ?? {};
    const c = typeof code === 'string' ? code : 'runtime_command_failed';
    return {
      code: c,
      message: error.message,
      ...(outcome ? { outcome } : {}),
      next: ctx ? nextFor(c, ctx) : undefined,
      details,
    };
  }
  return {
    code: (error as Rec)?.code ?? 'usage',
    message: error instanceof Error ? error.message : String(error),
  };
}

async function write(
  io: ResolvedCliIo,
  ctx: CommandContext | null,
  answer: Answer,
): Promise<number> {
  const session = ctx ? await compactSession(ctx) : answer.session;
  const out: Rec = { ok: answer.ok };
  if (answer.ok) {
    out.summary = composeSummary(session, answer.summary ?? 'Done.');
    out.data = answer.data;
  } else {
    // An error from the page or the runtime may name a tool (`ecs_find_entities`): say the command instead.
    const error: Rec = { ...answer.error! };
    if (typeof error.message === 'string') {
      error.message = commandText(error.message);
    }
    if (Array.isArray(error.next)) {
      error.next = error.next.map((line: unknown) =>
        typeof line === 'string' ? commandText(line) : line,
      );
    }
    out.summary = composeSummary(
      session,
      errorSummary(error.message, error.next),
    );
    out.error = Object.fromEntries(
      Object.entries(error).filter(([, v]) => v !== undefined),
    );
  }
  if (session) {
    out.session = session;
  }
  const notes = [
    ...(answer.notes ?? []),
    ...(ctx?.notes ?? []),
    ...(io.notes ?? []),
  ];
  if (notes.length) {
    out.notes = notes;
  }
  writeJson(io.stdout, out);
  return answer.ok ? (answer.exit ?? 0) : 1;
}

/**
 * The node-agent commands: `start`, `stop`, `status`, `clock advance|cancel|status`, and the runtime domains with
 * schema flags. Returns null for commands the shared code answers (help, agents, reference, …).
 */
export async function runNodeAgent(
  argv: string[],
  parsed: ParsedArgv,
  io: ResolvedCliIo,
): Promise<number | null> {
  const [first, sub] = parsed.positionals;
  const command = first === 'page' ? 'browser' : first;
  const options = parsed.options;
  if (options.help || options.helpAll) {
    const op =
      sub && RUNTIME_DOMAINS.has(command)
        ? getRuntimeOperationByCliPath(command, sub)
        : undefined;
    if (!op) {
      return null;
    }
    io.stdout.write(`${buildFlagHelp(op, cliBin()).join('\n')}\n`);
    return 0;
  }
  if (
    !['start', 'stop', 'status', 'clock'].includes(command) &&
    !(RUNTIME_DOMAINS.has(command) && sub)
  ) {
    return null;
  }
  let ctx: CommandContext | null = null;
  try {
    const root = await resolveWorkspaceRoot({
      cwd: io.cwd,
      requireRunning: false,
    });
    ctx = {
      root,
      argv,
      io,
      info: {},
      notes: [],
      busyCapMs: DEFAULT_RUNTIME_COMMAND_TIMEOUT_MS,
    };
    if (command === 'stop') {
      const data = await stopSession(root, options.force === true);
      return await write(io, null, {
        ok: true,
        data,
        summary: data.wasRunning
          ? `Stopped the session${data.cancelledAdvance ? ' (cancelled the running advance first)' : ''}.`
          : 'No session was running.',
      });
    }
    if (command === 'status') {
      const data = await nodeStatus(root);
      return await write(io, null, {
        ok: true,
        data,
        summary: data.running
          ? `Running at ${data.appUrl} (run ${data.run}, page ${data.page}, frame ${data.frame}).`
          : 'Not running.',
        session: data.running
          ? { run: data.run, page: data.page, frame: data.frame }
          : undefined,
      });
    }
    if (command === 'start') {
      const answer = await handleStart(options, io, root, argv);
      if (typeof answer === 'number') {
        return answer;
      }
      ctx.info = answer.session ?? {};
      ctx.session = answer.sessionObj;
      return await write(io, ctx, {
        ...answer,
        summary:
          ctx.info.event === 'attached'
            ? `Already running at ${ctx.info.appUrl}.`
            : ctx.info.ready === false
              ? 'Running, but the app did not reach its first ready frame (session.errors).'
              : `Running at ${ctx.info.appUrl}.`,
      });
    }
    if (command === 'clock') {
      return await write(
        io,
        ctx,
        await clockCommand(ctx, sub, options, parsed.positionals.slice(2)),
      );
    }
    const extra = parsed.positionals.slice(2);
    if (extra.length) {
      throw new SessionError(
        'usage',
        `Unexpected argument "${extra[0]}" for ${first} ${sub} (flags are --name value).`,
      );
    }
    return await write(
      io,
      ctx,
      await runtimeCommand(ctx, command, sub!, options),
    );
  } catch (error) {
    return write(io, ctx, { ok: false, error: failure(error, ctx) });
  }
}

async function clockCommand(
  ctx: CommandContext,
  sub: string | undefined,
  options: CliOptions,
  positionals: string[],
): Promise<Answer> {
  const { reload, ...rest } = options;
  if (sub === 'cancel') {
    const session = await readSession(ctx.root);
    if (!session) {
      return {
        ok: true,
        data: { cancelled: false },
        summary: 'clock cancel: no session is running.',
      };
    }
    ctx.session = session;
    const data = await send(session, 'clock_cancel');
    return {
      ok: true,
      data,
      summary: `clock cancel: ${data.cancelled ? 'cancelled the running advance' : 'nothing was running'}.`,
    };
  }
  const { params } = buildClockParams(
    sub ?? '',
    ctx.argv,
    rest,
    positionals,
    ctx.io.cwd,
  );
  const op = getRuntimeOperationByCliPath('clock', 'advance')!;
  const request = resolveRuntimeOperationRequest(op, params);
  const timeoutMs =
    options.timeout === undefined
      ? undefined
      : parseIntegerOption(options.timeout, '--timeout', 0);
  const report = await runWithSession(ctx, reload !== false, (s) =>
    send(s, op.wsMethod, request.params, timeoutMs),
  );
  if (report.stop?.reason === 'condition_error') {
    return {
      ok: false,
      error: {
        code: 'condition_error',
        message:
          report.stop.error?.message ?? 'A condition could not be evaluated.',
        next: [`${cliBin()} clock --help-all`],
        details: { report },
      },
    };
  }
  const threwOnLoad = ctx.info.loadErrors != null;
  // This command loaded the page, so an error in that load is an app error like one in its frames.
  if (threwOnLoad && report.exit === 0) {
    report.exit = 5;
  }
  return {
    ok: true,
    data: report,
    summary: advanceSummary(report, params, ctx.root, threwOnLoad),
    exit: clockExitCode('advance', report),
  };
}

async function runtimeCommand(
  ctx: CommandContext,
  domain: string,
  action: string,
  options: CliOptions,
): Promise<Answer> {
  const op = getRuntimeOperationByCliPath(domain, action);
  if (!op) {
    throw new SessionError(
      'unknown_command',
      `Unknown command: ${domain} ${action}.`,
      {},
      [`${cliBin()} ${domain} --help`],
    );
  }
  const label = cliPath(op);
  const sync = options.reload !== false && op.mcpName !== 'browser_reload_page';
  if (op.mcpName === 'browser_screenshot' && options.views !== undefined) {
    const { views, outputDir, ...rest } = options;
    await runWithSession(ctx, sync, async () => undefined);
    const result = await handleScreenshotViews(
      { views, outputDir, ...rest, raw: true },
      ctx.io,
    );
    const data = isCliRawOutput(result) ? result.value : (result as Rec).data;
    return {
      ok: true,
      data,
      summary: `${label} --views: ${
        ((data as Rec)?.views ?? [])
          .map((v: Rec) => v.file)
          .filter(Boolean)
          .join(', ') || 'done'
      }`,
    };
  }
  let command: ReturnType<typeof resolveRuntimeOperationRequest>;
  try {
    command = resolveRuntimeOperationRequest(
      op,
      paramsFromFlags(op, options, new Set(COMMON)),
      cliPath(op),
    );
  } catch (error) {
    if (error instanceof Error && !/ --help /.test(error.message)) {
      error.message += ` (${cliPath(op)} --help has an example)`;
    }
    throw error;
  }
  const timeoutMs = parseIntegerOption(
    options.timeout,
    '--timeout',
    getDefaultRuntimeCommandTimeoutMs(op.wsMethod, command.params),
  );
  const passive = op.mcpName === 'browser_get_console_logs';
  // Passive: never starts or syncs the session (it may also stop itself between two reads).
  const running = passive ? await readSession(ctx.root) : null;
  if (passive && !running) {
    return {
      ok: true,
      data: [],
      summary: `${label}: no session is running; the last run's console logs are in ${path.join(ctx.root, '.iwsdk', 'runtime', 'clock')}/run-*/advance-*-logs.jsonl`,
    };
  }
  const run = (s: RuntimeSession) =>
    sendRuntimeOperation(
      op,
      command,
      { ...options, raw: true },
      s,
      ctx.root,
      timeoutMs,
      undefined,
      sessionDeps.send,
    );
  const output = running
    ? await busyWait(ctx, () => run((ctx.session = running)))
    : await runWithSession(ctx, sync, run);
  const inner = isCliExitOutput(output) ? output.output : output;
  const data = isCliRawOutput(inner) ? inner.value : (inner as Rec).data;
  const notes: string[] = [];
  if (op.mcpName === 'browser_reload_page') {
    const r = (data ?? {}) as Rec;
    if (r.reloaded) {
      Object.assign(ctx.info, { event: 'reloaded', ...r.reloaded });
    }
    if (Array.isArray(r.changedFiles) && r.changedFiles.length) {
      notes.push(
        'This reload was not needed: edits apply by themselves before the next command.',
      );
    }
    if (isCliExitOutput(output) || r.clock?.ready === false) {
      throw new SessionError(
        'clock_app_not_ready',
        'The fresh page did not reach its first ready frame.',
        { outcome: 'applied', errors: r.clock?.errors ?? [] },
      );
    }
  }
  return {
    ok: true,
    data,
    summary: genericSummary(label, data),
    notes,
    ...(isCliExitOutput(output) ? { exit: output.__exitCode } : {}),
  };
}
