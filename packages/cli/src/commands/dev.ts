/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawn, type ChildProcess } from 'child_process';
import { randomUUID } from 'crypto';
import { closeSync, existsSync, openSync, readFileSync } from 'fs';
import { readFile } from 'fs/promises';
import path from 'path';
import {
  parseIntegerOption,
  parseOptionalPositiveIntegerOption,
  safeJsonParse,
} from '../argv.js';
import { spawnBackgroundServer } from '../background-server.js';
import {
  CLI_PROFILE_ENV,
  cliProfile,
  isNodeAgentProfile,
} from '../cli-profile.js';
import {
  createFailure,
  createRawOutput,
  createSuccess,
  isCliExitOutput,
  withExitCode,
} from '../cli-results.js';
import type {
  CliExitOutput,
  CliFailure,
  CliOptions,
  CliOptionValue,
  CliRawOutput,
  CliSuccess,
  ResolvedCliIo,
} from '../cli-types.js';
import { refreshAgentGuidanceForDev } from '../guidance-refresh.js';
import { findPackageManager } from '../package-manager.js';
import {
  hasRuntimeBrowserCommandReadyContract,
  INTERNAL_BROWSER_PROBE_METHOD,
  INTERNAL_RUNTIME_LAUNCH_CLAIM_ENV,
  INTERNAL_RUNTIME_SHUTDOWN_METHOD,
  isManagedRuntimeSession,
  isRuntimeBrowserCommandReady,
  type RuntimeBrowserClockState,
  type RuntimeBrowserState,
  type RuntimeBrowserProbeResult,
  type RuntimeIssueInfo,
  type RuntimeSession,
} from '../runtime-contract.js';
import {
  inspectRuntimeOwner,
  runtimeOwnerEndpoint,
  stopRuntimeOwner,
} from '../runtime-owner.js';
import {
  claimLaunchMetadata,
  clearLaunchMetadata,
  ensureRuntimeLogsDir,
  formatMissingRuntimeMessage,
  getLaunchMetadata,
  getRuntimeSession,
  getWorkspaceRuntimeState,
  resolveWorkspaceRoot,
  setLaunchMetadata,
} from '../runtime-state.js';
import {
  RuntimeCommandExecutionError,
  sendRuntimeCommand,
} from '../runtime-transport.js';
import { readAdapterStatus } from './adapter.js';
import { handleStatus } from './status.js';

interface PackageJsonManifest {
  packageManager?: string;
  scripts?: Record<string, string>;
}

export type DevAiMode = 'agent' | 'collaborate';

export type DevRuntime = 'chromium' | 'node' | 'auto';

/** `--clock`: agent-controlled time (Node runtime, headless) or real time (the default). */
export type DevClockMode = 'agent' | 'realtime';

/** `--boot`: how an agent-time page starts: advanced until the app is ready (default), or frozen before its scripts. */
export type DevClockBoot = 'ready' | 'none';

/** Default `dev up --timeout` with `--clock agent`: Vite's start plus the up-to-120 s boot. */
export const AGENT_CLOCK_DEV_UP_TIMEOUT_MS = 180_000;
const DEFAULT_DEV_UP_TIMEOUT_MS = 60_000;

export interface ResolvedDevSessionOptions {
  allowBrowserAutomation: boolean;
  aiMode?: DevAiMode;
  /** The managed runtime (`--runtime`); unset leaves the choice to IWSDK_RUNTIME / iwsdk.config.json / chromium. */
  runtime?: DevRuntime;
  headless: boolean;
  open: boolean;
  nativeXRControl: boolean;
  screenshotWidth?: number;
  screenshotHeight?: number;
  /** `--clock`; unset is real time without IWSDK_DEV_CLOCK. */
  clock?: DevClockMode;
  /** `--boot` (agent time only). */
  boot?: DevClockBoot;
  /** `--seed` (agent time only): the run's random seed. */
  seed?: number;
}

const DEV_SESSION_ENV_NAMES = {
  allowBrowserAutomation: 'IWSDK_DEV_ALLOW_BROWSER_AUTOMATION',
  aiMode: 'IWSDK_DEV_AI_MODE',
  headless: 'IWSDK_DEV_HEADLESS',
  open: 'IWSDK_DEV_OPEN',
  runtime: 'IWSDK_DEV_RUNTIME',
  nativeXRControl: 'IWSDK_DEV_NATIVE_XR_CONTROL',
  screenshotHeight: 'IWSDK_DEV_SCREENSHOT_HEIGHT',
  screenshotWidth: 'IWSDK_DEV_SCREENSHOT_WIDTH',
  clock: 'IWSDK_DEV_CLOCK',
  boot: 'IWSDK_DEV_BOOT',
  seed: 'IWSDK_DEV_SEED',
} as const;

export interface ProcessExitResult {
  exitCode: number | null;
  signal: NodeJS.Signals | null;
}

/**
 * A child process exited cleanly only when it reported exit code 0 and was not
 * terminated by a signal. A signal kill reports `exitCode === null` (with
 * `signal` set), so a plain `exit.exitCode !== 0` check silently treats
 * signal-terminated processes as success — hiding crashes from the CLI caller.
 */
export function isAbnormalChildExit(exit: ProcessExitResult): boolean {
  return !(exit.exitCode === 0 && exit.signal === null);
}

/** Human-readable reason for an abnormal child exit (code vs. signal). */
export function describeChildExit(exit: ProcessExitResult): string {
  if (exit.signal !== null) {
    return `Dev server terminated by signal ${exit.signal}`;
  }
  if (exit.exitCode !== null) {
    return `Dev server exited with code ${exit.exitCode}`;
  }
  return 'Dev server exited abnormally';
}

/** Names the port a fail-closed startup could not bind, from its launch log. */
export async function describeStartupExit(
  logPath: string | null,
): Promise<string> {
  const log = logPath ? await readFile(logPath, 'utf8').catch(() => '') : '';
  const port = /Port (\d+) is already in use/.exec(log.slice(-16_384))?.[1];
  return port
    ? `Port ${port} is already in use. The runtime keeps its configured port instead of moving; stop the process using it or change server.port.`
    : 'Dev server exited before registering a runtime session';
}

interface WaitForRuntimeSessionResult {
  session: RuntimeSession | null;
  exit: ProcessExitResult | null;
  browserReady: boolean;
  browserIssue?: RuntimeIssueInfo;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function wasWorkspaceStoppedExternally(
  workspaceRoot: string,
  timeoutMs = 1000,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  do {
    const state = await getWorkspaceRuntimeState(workspaceRoot);
    if (!state.session && !state.launch) {
      return true;
    }
    await sleep(50);
  } while (Date.now() < deadline);
  return false;
}

function isTraceEnabled(): boolean {
  return process.env.IWSDK_RUNTIME_TRACE === '1';
}

function traceDev(event: string, details: Record<string, unknown> = {}): void {
  if (!isTraceEnabled()) {
    return;
  }
  console.error(
    `[IWSDK-RUNTIME-TRACE][dev] ${event} ${JSON.stringify(details)}`,
  );
}

function isBrowserProbeResult(
  value: unknown,
): value is RuntimeBrowserProbeResult {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    typeof (value as RuntimeBrowserProbeResult).bridgeConnected === 'boolean' &&
    typeof (value as RuntimeBrowserProbeResult).commandReady === 'boolean' &&
    typeof (value as RuntimeBrowserProbeResult).waitedForBridgeMs ===
      'number' &&
    typeof (value as RuntimeBrowserProbeResult).browser === 'object'
  );
}

async function probeBrowserCommandReady(
  session: RuntimeSession,
  timeoutMs: number,
): Promise<{
  ready: boolean;
  browser?: RuntimeBrowserState;
  browserIssue?: RuntimeIssueInfo;
}> {
  if (!session.browser) {
    return { ready: true };
  }
  const usesCommandReadyContract =
    hasRuntimeBrowserCommandReadyContract(session);
  const browserReady = isRuntimeBrowserCommandReady(session);

  traceDev('probe_start', {
    port: session.port,
    timeoutMs,
    browserStatus: session.browser.status,
    bridgeConnected: session.browser.connected,
    commandReady: browserReady,
    usesCommandReadyContract,
  });

  if (!usesCommandReadyContract) {
    return { ready: browserReady };
  }

  try {
    const response = await sendRuntimeCommand({
      port: session.port,
      method: INTERNAL_BROWSER_PROBE_METHOD,
      timeoutMs,
      runtimeSession: session,
    });
    const result = isBrowserProbeResult(response.result)
      ? response.result
      : undefined;
    const ready = result?.commandReady ?? false;
    traceDev('probe_result', {
      port: session.port,
      ready,
      result: result ?? null,
    });
    return { ready, ...(result == null ? {} : { browser: result.browser }) };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const cause =
      error instanceof RuntimeCommandExecutionError
        ? error.issueCause
        : session.browser.lastError?.cause;
    traceDev('probe_error', {
      port: session.port,
      message,
      cause: cause ?? null,
    });
    return {
      ready: false,
      browserIssue: {
        cause: cause ?? 'browser_not_ready',
        message,
        at: new Date().toISOString(),
      },
    };
  }
}

async function readPackageManifest(
  workspaceRoot: string,
): Promise<PackageJsonManifest> {
  return safeJsonParse<PackageJsonManifest>(
    await readFile(path.join(workspaceRoot, 'package.json'), 'utf8'),
    'package.json',
  );
}

export async function detectPackageManager(
  workspaceRoot: string,
): Promise<string> {
  const packageJson = await readPackageManifest(workspaceRoot);

  if (typeof packageJson.packageManager === 'string') {
    return packageJson.packageManager.split('@')[0];
  }
  // The nearest lockfile, so an app inside a monorepo uses its tool.
  return findPackageManager(workspaceRoot).name;
}

async function resolveDevRuntimeScript(workspaceRoot: string): Promise<string> {
  const packageJson = await readPackageManifest(workspaceRoot);
  const scripts = packageJson.scripts ?? {};
  if (typeof scripts['dev:runtime'] === 'string') {
    return 'dev:runtime';
  }
  throw new Error(
    'Missing required "dev:runtime" script. This workspace must define an internal runtime script for "iwsdk dev up".',
  );
}

function readBooleanFlag(
  value: CliOptions[string] | undefined,
  label: string,
): boolean {
  if (value == null || value === false) {
    return false;
  }
  if (value !== true) {
    throw new Error(`${label} does not take a value`);
  }
  return true;
}

function readAiMode(
  value: CliOptions[string] | undefined,
): DevAiMode | undefined {
  if (value == null) {
    return undefined;
  }
  if (value === 'agent' || value === 'collaborate') {
    return value;
  }
  throw new Error('--ai-mode must be either "agent" or "collaborate"');
}

function readRuntime(
  value: CliOptionValue | undefined,
): DevRuntime | undefined {
  if (value == null) {
    return undefined;
  }
  if (value === 'chromium' || value === 'node' || value === 'auto') {
    return value;
  }
  throw new Error('--runtime must be one of chromium, node, auto');
}

function readClockMode(
  value: CliOptionValue | undefined,
): DevClockMode | undefined {
  if (value == null) {
    return undefined;
  }
  if (value === 'agent' || value === 'realtime') {
    return value;
  }
  throw new Error('--clock must be either "agent" or "realtime"');
}

function readClockBoot(
  value: CliOptionValue | undefined,
): DevClockBoot | undefined {
  if (value == null) {
    return undefined;
  }
  if (value === 'ready' || value === 'none') {
    return value;
  }
  throw new Error('--boot must be either "ready" or "none"');
}

/**
 * Parse and validate launch-time choices owned by the dev command. `configured` is the runtime a session without
 * `--runtime` gets ({@link resolveConfiguredDevRuntime}).
 */
export function resolveDevSessionOptions(
  options: CliOptions,
  configured?: { runtime: string; source: string },
): ResolvedDevSessionOptions {
  const aiMode = readAiMode(options.aiMode);
  const runtime = readRuntime(options.runtime);
  const headlessRequested = readBooleanFlag(options.headless, '--headless');
  const headedRequested = readBooleanFlag(options.headed, '--headed');
  const openRequested = readBooleanFlag(options.open, '--open');
  // `--no-open` parses as `open: false` (argv.ts).
  const noOpenRequested =
    options.open === false || readBooleanFlag(options.noOpen, '--no-open');
  const allowBrowserAutomation = readBooleanFlag(
    options.allowBrowserAutomation,
    '--allow-browser-automation',
  );
  const nativeXRControl = readBooleanFlag(
    options.nativeXrControl,
    '--native-xr-control',
  );
  const requestedClock = readClockMode(options.clock);
  // One rule: the Node runtime is agent time, and agent time is the Node runtime (`--clock agent` is `--runtime node`).
  if (
    (requestedClock === 'agent' && runtime === 'chromium') ||
    (requestedClock === 'realtime' && runtime === 'node')
  ) {
    throw new Error(
      `--runtime ${runtime} contradicts --clock ${requestedClock}: the Node runtime runs on agent time (--runtime node, or --clock agent) and Chromium in real time; drop one of them`,
    );
  }
  if (
    requestedClock === 'realtime' &&
    runtime == null &&
    configured?.runtime === 'node'
  ) {
    throw new Error(
      `${configured.source} selects the Node runtime, which runs on agent time: --clock realtime needs --runtime chromium`,
    );
  }
  // The dev server reads the configured runtime itself, so it is not passed on as `--runtime`.
  const configuredNode =
    runtime == null && requestedClock == null && configured?.runtime === 'node';
  const node =
    runtime === 'node' || requestedClock === 'agent' || configuredNode;
  const boot = readClockBoot(options.boot);
  const seed = parseOptionalPositiveIntegerOption(options.seed, '--seed');

  if (headlessRequested && headedRequested) {
    throw new Error('--headless and --headed cannot be used together');
  }
  if (openRequested && noOpenRequested) {
    throw new Error('--open and --no-open cannot be used together');
  }
  if (
    node &&
    (headedRequested || aiMode === 'collaborate' || noOpenRequested)
  ) {
    throw new Error(
      `The Node runtime (agent time)${configuredNode ? `, selected by ${configured.source},` : ''} is headless and runs the session's page: it cannot be combined with ${headedRequested ? '--headed' : aiMode === 'collaborate' ? '--ai-mode collaborate' : '--no-open'}${configuredNode ? '. For a browser session, add --runtime chromium' : ''}`,
    );
  }
  if (!node && (boot != null || seed != null)) {
    throw new Error(
      `${boot != null ? '--boot' : '--seed'} needs the Node runtime on agent time (--runtime node)`,
    );
  }
  if (aiMode === 'agent' && headedRequested) {
    throw new Error('--ai-mode agent is headless and cannot use --headed');
  }
  if (aiMode === 'collaborate' && headlessRequested) {
    throw new Error(
      '--ai-mode collaborate is headed and cannot use --headless',
    );
  }

  const screenshotWidth = parseOptionalPositiveIntegerOption(
    options.screenshotWidth,
    '--screenshot-width',
  );
  const screenshotHeight = parseOptionalPositiveIntegerOption(
    options.screenshotHeight,
    '--screenshot-height',
  );

  return {
    allowBrowserAutomation,
    ...(aiMode == null ? {} : { aiMode }),
    ...(node && !configuredNode
      ? { runtime: 'node' as const }
      : runtime == null
        ? {}
        : { runtime }),
    // The Node runtime has no window.
    headless: headlessRequested || aiMode === 'agent' || node,
    open: !noOpenRequested,
    nativeXRControl,
    ...(screenshotWidth == null ? {} : { screenshotWidth }),
    ...(screenshotHeight == null ? {} : { screenshotHeight }),
    ...(node
      ? { clock: 'agent' as const }
      : requestedClock == null
        ? {}
        : { clock: requestedClock }),
    ...(boot == null ? {} : { boot }),
    ...(seed == null ? {} : { seed }),
  };
}

/**
 * The runtime a session without `--runtime` gets, as the dev server resolves it: IWSDK_RUNTIME, then
 * iwsdk.config.json `dev.runtime`, else chromium.
 */
export function resolveConfiguredDevRuntime(
  workspaceRoot: string,
  environment: NodeJS.ProcessEnv = process.env,
): { runtime: string; source: string } {
  const fromEnvironment = environment.IWSDK_RUNTIME?.trim().toLowerCase();
  if (fromEnvironment) {
    return { runtime: fromEnvironment, source: 'IWSDK_RUNTIME' };
  }
  try {
    const manifest = JSON.parse(
      readFileSync(path.join(workspaceRoot, 'iwsdk.config.json'), 'utf8'),
    ) as { dev?: { runtime?: unknown } };
    const configured = manifest.dev?.runtime;
    if (typeof configured === 'string' && configured.trim() !== '') {
      return {
        runtime: configured.trim().toLowerCase(),
        source: 'iwsdk.config.json dev.runtime',
      };
    }
  } catch {}
  return { runtime: 'chromium', source: 'the default' };
}

/** Build the child environment without retaining stale session overrides. */
export function buildDevRuntimeEnvironment(
  options: CliOptions,
  baseEnvironment: NodeJS.ProcessEnv = process.env,
  configured?: { runtime: string; source: string },
): NodeJS.ProcessEnv {
  const session = resolveDevSessionOptions(options, configured);
  const environment = { ...baseEnvironment };
  for (const name of Object.values(DEV_SESSION_ENV_NAMES)) {
    delete environment[name];
  }

  environment[DEV_SESSION_ENV_NAMES.headless] = String(session.headless);
  environment[DEV_SESSION_ENV_NAMES.open] = String(session.open);
  environment[DEV_SESSION_ENV_NAMES.allowBrowserAutomation] = String(
    session.allowBrowserAutomation,
  );
  environment[DEV_SESSION_ENV_NAMES.nativeXRControl] = String(
    session.nativeXRControl,
  );
  if (session.aiMode != null) {
    environment[DEV_SESSION_ENV_NAMES.aiMode] = session.aiMode;
  }
  if (session.runtime != null) {
    environment[DEV_SESSION_ENV_NAMES.runtime] = session.runtime;
  }
  if (session.screenshotWidth != null) {
    environment[DEV_SESSION_ENV_NAMES.screenshotWidth] = String(
      session.screenshotWidth,
    );
  }
  if (session.screenshotHeight != null) {
    environment[DEV_SESSION_ENV_NAMES.screenshotHeight] = String(
      session.screenshotHeight,
    );
  }
  if (session.clock != null) {
    environment[DEV_SESSION_ENV_NAMES.clock] = session.clock;
  }
  if (session.boot != null) {
    environment[DEV_SESSION_ENV_NAMES.boot] = session.boot;
  }
  if (session.seed != null) {
    environment[DEV_SESSION_ENV_NAMES.seed] = String(session.seed);
  }
  return environment;
}

export function shouldOpenExternalBrowser(
  openRequested: boolean,
  session: Pick<RuntimeSession, 'browser'>,
): boolean {
  return openRequested && session.browser == null;
}

function isForegroundLaunch(options: CliOptions): boolean {
  return options.foreground === true;
}

/**
 * Windows: the package manager's JavaScript entry point, to run on this Node instead of its .cmd shim. npm's comes
 * with Node (or npm_execpath when the CLI itself runs under npm); pnpm's and yarn's only through npm_execpath.
 */
export function windowsPackageManagerEntry(
  packageManager: string,
  env: NodeJS.ProcessEnv = process.env,
  nodePath: string = process.execPath,
): string | null {
  const execPath = env.npm_execpath;
  const pattern: Record<string, RegExp> = {
    npm: /[\\/]npm-cli\.c?js$/,
    pnpm: /[\\/]pnpm\.c?js$/,
    yarn: /[\\/]yarn(?:-[\d.]+)?\.c?js$/,
  };
  const candidates = [
    ...(execPath && pattern[packageManager]?.test(execPath) ? [execPath] : []),
    ...(packageManager === 'npm'
      ? [
          path.join(
            path.dirname(nodePath),
            'node_modules',
            'npm',
            'bin',
            'npm-cli.js',
          ),
        ]
      : []),
  ];
  return candidates.find((file) => existsSync(file)) ?? null;
}

function getRunScriptArgs(
  packageManager: string,
  scriptName: string,
): string[] {
  switch (packageManager) {
    case 'yarn':
      return [scriptName];
    case 'bun':
      return ['run', scriptName];
    case 'pnpm':
    case 'npm':
    default:
      return ['run', scriptName];
  }
}

async function ensureLogPath(workspaceRoot: string): Promise<string> {
  const logsDir = await ensureRuntimeLogsDir(workspaceRoot);
  return path.join(logsDir, `dev-${Date.now()}.log`);
}

/**
 * The requested runtime cannot run on this host (e.g. `--runtime node` without @iwer/native-node): dev up fails with
 * the reason. The dev server stays up (status, logs, `dev restart --runtime chromium`); nothing is retried.
 */
function runtimeUnavailableFailure(
  workspaceRoot: string,
  waitResult: WaitForRuntimeSessionResult,
  logPath?: string,
): CliFailure {
  return createFailure(
    `${waitResult.browserIssue?.message ?? 'The requested runtime cannot run on this host.'} The dev server is running without a managed runtime; fix the cause and run "iwsdk dev restart",${isNodeAgentProfile() ? '' : ' restart with --runtime chromium,'} or stop it with "iwsdk dev down".`,
    'runtime_unavailable',
    {
      workspaceRoot,
      session: waitResult.session,
      ...(logPath ? { logPath } : {}),
      // Why, as a stable code with its fields (`vc_runtime_missing`: missingDlls, install), when the host check gave one.
      ...(waitResult.browserIssue?.reason
        ? {
            reason: waitResult.browserIssue.reason,
            ...waitResult.browserIssue.details,
          }
        : {}),
    },
  );
}

/**
 * The launch this command waits for is gone: no launch record and no live owner (the winner of the launch claim
 * died before registering). Both launchers' attach waits answer then instead of at their timeout (F6).
 */
export async function launchGone(workspaceRoot: string): Promise<boolean> {
  return (
    !(await getLaunchMetadata(workspaceRoot)) &&
    (await inspectRuntimeOwner(runtimeOwnerEndpoint(workspaceRoot))).state ===
      'absent'
  );
}

async function waitForRuntimeSession(
  workspaceRoot: string,
  timeoutMs: number,
  getChildExit?: () => ProcessExitResult | null,
  attachingToOwner?: string,
): Promise<WaitForRuntimeSessionResult> {
  const deadline = Date.now() + timeoutMs;
  let lastSession: RuntimeSession | null = null;
  let lastBrowserIssue: RuntimeIssueInfo | undefined;
  // While the lifecycle is still preparing (choosing the runtime, checking the Chromium install), wait a little
  // longer: a runtime that cannot run here fails within that phase, and dev up should report it, not "launching".
  let preparingUntil: number | null = null;
  let selectingUntil: number | null = null;

  while (Date.now() < deadline) {
    const session = await getRuntimeSession(workspaceRoot);
    if (
      !session &&
      attachingToOwner != null &&
      (await inspectRuntimeOwner(runtimeOwnerEndpoint(workspaceRoot))).state ===
        'absent'
    ) {
      throw new Error(
        'The runtime stopped while this command was attaching. Retry iwsdk dev up to start a new runtime.',
      );
    }
    if (!session && !getChildExit && (await launchGone(workspaceRoot))) {
      break; // F6: the launch this command waited for died
    }
    if (session) {
      lastSession = session;
      const lifecycle = session.browser?.lifecycle;
      if (
        lifecycle?.state === 'launching' &&
        lifecycle.phase === 'installing'
      ) {
        preparingUntil ??= Math.min(deadline, Date.now() + 5000);
        if (Date.now() < preparingUntil) {
          await sleep(100);
          continue;
        }
      }
      // An eager launch that has not started yet (runtime selection runs right after the listener): wait for it a
      // little, so a runtime that cannot run here (a damaged bundle, an unusable profile root) is this command's
      // failure rather than one dev status shows later.
      if (
        lifecycle?.state === 'idle' &&
        lifecycle.policy === 'eager' &&
        session.browser?.status === 'not_launched'
      ) {
        selectingUntil ??= Math.min(deadline, Date.now() + 10_000);
        if (Date.now() < selectingUntil) {
          await sleep(100);
          continue;
        }
      }
      if (isManagedRuntimeSession(session)) {
        return {
          session,
          exit: null,
          browserReady: isRuntimeBrowserCommandReady(session),
          browserIssue: session.browser?.lastError,
        };
      }
      if (!session.browser || isRuntimeBrowserCommandReady(session)) {
        return { session, exit: null, browserReady: true };
      }
      if (session.browser.status === 'not_launched') {
        return {
          session,
          exit: null,
          // The server is ready; browser-dependent commands remain explicitly
          // unavailable by operator choice.
          browserReady: true,
          browserIssue: session.browser.lastError,
        };
      }
      if (session.browser.status === 'launch_failed') {
        return {
          session,
          exit: null,
          browserReady: false,
          browserIssue: session.browser.lastError ?? {
            cause: 'browser_launch_failed',
            message: 'Managed browser launch failed.',
            at: session.browser.lastTransitionAt,
          },
        };
      }

      if (session.browser) {
        const remainingMs = Math.max(deadline - Date.now(), 1);
        const probe = await probeBrowserCommandReady(
          session,
          Math.min(remainingMs, 2500),
        );
        if (probe.ready) {
          const refreshedSession = await getRuntimeSession(workspaceRoot);
          const resolvedSession = refreshedSession ?? session;
          return {
            session:
              isRuntimeBrowserCommandReady(resolvedSession) || !probe.browser
                ? resolvedSession
                : {
                    ...resolvedSession,
                    browser: probe.browser,
                    updatedAt: new Date().toISOString(),
                  },
            exit: null,
            browserReady: true,
          };
        }
        if (probe.browserIssue) {
          lastBrowserIssue = probe.browserIssue;
        }
      }
    }

    const exit = getChildExit?.() ?? null;
    if (exit) {
      return {
        session: lastSession,
        exit,
        browserReady: false,
        browserIssue: lastBrowserIssue ?? lastSession?.browser?.lastError,
      };
    }
    await sleep(250);
  }

  return {
    session: lastSession,
    exit: null,
    browserReady: Boolean(
      lastSession && isRuntimeBrowserCommandReady(lastSession),
    ),
    browserIssue:
      lastBrowserIssue ??
      (lastSession?.browser
        ? (lastSession.browser.lastError ?? {
            cause:
              lastSession.browser.status === 'disconnected'
                ? 'connection_lost'
                : 'browser_not_ready',
            message:
              lastSession.browser.status === 'disconnected'
                ? 'Managed browser runtime disconnected before becoming ready.'
                : lastSession.browser.connected
                  ? 'Managed browser bridge connected, but the command path did not finish warming up before the timeout elapsed.'
                  : 'Managed browser did not finish connecting before the timeout elapsed.',
            at: lastSession.browser.lastTransitionAt,
          })
        : undefined),
  };
}

type DevUpResult =
  | CliSuccess<unknown>
  | CliFailure
  | CliExitOutput
  | number
  | null;

function sessionClockMode(session: RuntimeSession): DevClockMode {
  return session.browser?.clock?.mode === 'agent' ? 'agent' : 'realtime';
}

/**
 * Fields every dev up result carries: where the app is served, what runs it, and on which clock. The dev server
 * publishes `browser.runtime` once it has chosen the runtime, before it launches; until then the runtime asked for
 * (`--runtime chromium|node`) stands in.
 */
function sessionSummary(
  session: RuntimeSession,
  clockMode: DevClockMode,
  requested?: DevRuntime,
) {
  const runtime =
    session.browser?.runtime?.kind ??
    (requested === 'chromium' || requested === 'node' ? requested : null);
  return {
    url: session.localUrl,
    runtime,
    clockMode,
  };
}

type AgentClockWait =
  | {
      kind: 'settled';
      session: RuntimeSession;
      clock: RuntimeBrowserClockState;
    }
  | { kind: 'browser_failed'; session: RuntimeSession }
  | { kind: 'exited'; exit: ProcessExitResult; session: RuntimeSession | null }
  | { kind: 'timeout'; session: RuntimeSession | null };

/** After command-ready, an agent-time session boots the app: wait until `browser.clock.state` is not `booting`. */
async function waitForAgentClock(
  workspaceRoot: string,
  deadline: number,
  getChildExit?: () => ProcessExitResult | null,
): Promise<AgentClockWait> {
  let lastSession: RuntimeSession | null = null;
  for (;;) {
    const session = await getRuntimeSession(workspaceRoot);
    if (session) {
      lastSession = session;
      const clock = session.browser?.clock;
      if (clock != null && clock.state !== 'booting') {
        return { kind: 'settled', session, clock };
      }
      // A runtime that failed to launch never boots the app.
      if (
        session.browser?.status === 'launch_failed' ||
        session.browser?.lifecycle?.state === 'failed'
      ) {
        return { kind: 'browser_failed', session };
      }
    }
    const exit = getChildExit?.() ?? null;
    if (exit) {
      return { kind: 'exited', exit, session: lastSession };
    }
    if (Date.now() >= deadline) {
      return { kind: 'timeout', session: lastSession };
    }
    await sleep(Math.min(250, Math.max(deadline - Date.now(), 1)));
  }
}

/**
 * The end of an agent-time dev up: `clockMode: 'agent'` and `clock` (the startup report) in the result, exit 0 when
 * the app is ready and 2 when it is not (the session stays up), `runtime_boot_timeout` when --timeout runs out.
 */
async function finishAgentClockStartup(
  data: Record<string, unknown>,
  {
    workspaceRoot,
    timeoutMs,
    deadline,
    getChildExit,
    onExited,
    logPath,
  }: {
    workspaceRoot: string;
    timeoutMs: number;
    deadline: number;
    getChildExit?: () => ProcessExitResult | null;
    onExited?: () => Promise<void>;
    logPath?: string | null;
  },
): Promise<CliSuccess<unknown> | CliFailure | CliExitOutput> {
  const waited = await waitForAgentClock(workspaceRoot, deadline, getChildExit);
  if (waited.kind === 'timeout') {
    const lastClock = waited.session?.browser?.clock;
    return createFailure(
      `The app did not finish booting on agent time within ${timeoutMs}ms${
        lastClock == null
          ? ' (the dev server never published session.browser.clock; check that @iwsdk/vite-plugin-dev supports --clock agent)'
          : ''
      }. The session is still running: inspect it with "iwsdk clock status" or "iwsdk dev logs", retry with a larger --timeout, or stop it with "iwsdk dev down".`,
      'runtime_boot_timeout',
      {
        workspaceRoot,
        session: waited.session,
        clock: lastClock ?? null,
        ...(logPath ? { logPath } : {}),
      },
    );
  }
  if (waited.kind === 'exited') {
    await onExited?.();
    return createFailure(describeChildExit(waited.exit), 'dev_up_exit', {
      workspaceRoot,
      ...(logPath ? { logPath } : {}),
      exitCode: waited.exit.exitCode,
      signal: waited.exit.signal,
    });
  }
  const session = waited.session;
  const result = createSuccess({
    ...data,
    session,
    browserCommandReady:
      data.browserCommandReady === true ||
      isRuntimeBrowserCommandReady(session),
    ...sessionSummary(session, 'agent'),
    clock: waited.kind === 'settled' ? (waited.clock.startup ?? null) : null,
  });
  return waited.kind === 'settled' && waited.clock.state === 'ready'
    ? result
    : withExitCode(result, 2);
}

async function attachToRuntime(
  workspaceRoot: string,
  timeoutMs: number,
  foreground: boolean,
  openBrowser: boolean,
  io: ResolvedCliIo,
  attachingToOwner?: string,
  requestedClock?: DevClockMode,
): Promise<DevUpResult> {
  const deadline = Date.now() + timeoutMs;
  const waitResult = await waitForRuntimeSession(
    workspaceRoot,
    timeoutMs,
    undefined,
    attachingToOwner,
  );
  const launch = await getLaunchMetadata(workspaceRoot);
  if (!waitResult.session) {
    const owner = await inspectRuntimeOwner(
      runtimeOwnerEndpoint(workspaceRoot),
    );
    if (owner.state === 'live') {
      return createFailure(
        `Runtime ${owner.owner.sessionId} owns the workspace but has not registered a session; it may be starting or finishing cleanup. Retry shortly, or stop it with iwsdk dev down. No second runtime was started.`,
        'runtime_owner_unregistered',
        { workspaceRoot, owner: owner.owner },
      );
    }
    return createFailure(
      launch == null
        ? formatMissingRuntimeMessage(workspaceRoot)
        : `Dev server did not register a runtime session within ${timeoutMs}ms`,
      launch == null ? 'dev_up_missing_runtime' : 'dev_up_timeout',
      { workspaceRoot, launch },
    );
  }

  if (shouldOpenExternalBrowser(openBrowser, waitResult.session)) {
    await openUrl(waitResult.session.localUrl);
  }
  const adapters = await readAdapterStatus(workspaceRoot);
  if (foreground) {
    io.stdout.write(
      `[IWSDK] Runtime already running at ${waitResult.session.localUrl}\n`,
    );
    io.stdout.write(
      waitResult.browserReady
        ? '[IWSDK] Managed browser command path is ready.\n'
        : `[IWSDK] Managed browser command path is not ready${waitResult.browserIssue?.cause ? ` (${waitResult.browserIssue.cause})` : ''}. ${waitResult.session.browser?.lifecycle?.nextAction ?? 'Run "iwsdk dev status" and wait for browserCommandReady before issuing browser-backed commands.'}\n`,
    );
    return null;
  }
  if (waitResult.browserIssue?.cause === 'runtime_unavailable') {
    return runtimeUnavailableFailure(workspaceRoot, waitResult);
  }
  const clockMode = sessionClockMode(waitResult.session);
  if (requestedClock != null && requestedClock !== clockMode) {
    return createFailure(
      `A dev session on ${clockMode === 'agent' ? 'agent time' : 'real time'} is already running; --clock ${requestedClock} applies only to a new session. Restart it with "iwsdk dev restart" and the flags you want, or stop it with "iwsdk dev down".`,
      'runtime_clock_mismatch',
      { workspaceRoot, session: waitResult.session, clockMode },
    );
  }
  const data = {
    action: 'attached',
    workspaceRoot,
    session: waitResult.session,
    launch,
    adapters,
    browserCommandReady: waitResult.browserReady,
    ...(waitResult.browserReady
      ? {}
      : {
          browserIssue: waitResult.browserIssue ?? null,
          browserNextAction:
            waitResult.session.browser?.lifecycle?.nextAction ??
            'Run "iwsdk dev status" and wait for browserCommandReady before issuing browser-backed commands.',
        }),
    ...sessionSummary(waitResult.session, clockMode),
  };
  if (waitResult.session.browser?.status === 'launch_failed') {
    return withExitCode(createSuccess(data), 1);
  }
  if (clockMode === 'agent') {
    return finishAgentClockStartup(data, {
      workspaceRoot,
      timeoutMs,
      deadline,
    });
  }
  return createSuccess(data);
}

export function waitForChildExit(
  child: ChildProcess,
): Promise<ProcessExitResult> {
  return new Promise((resolve) => {
    child.once('error', () => {
      resolve({ exitCode: 1, signal: null });
    });
    child.once('exit', (exitCode, signal) => {
      resolve({ exitCode, signal });
    });
  });
}

function getOpenCommand(url: string): { command: string; args: string[] } {
  if (process.platform === 'darwin') {
    return { command: 'open', args: [url] };
  }
  if (process.platform === 'win32') {
    return { command: 'cmd', args: ['/c', 'start', '', url] };
  }
  return { command: 'xdg-open', args: [url] };
}

async function openUrl(url: string): Promise<void> {
  const command = getOpenCommand(url);

  await new Promise<void>((resolve, reject) => {
    const child = spawn(command.command, command.args, {
      detached: true,
      stdio: 'ignore',
    });

    child.once('error', (error) => {
      reject(new Error(`Failed to open browser URL ${url}: ${error.message}`));
    });
    child.once('spawn', () => {
      resolve();
    });

    child.unref();
  });
}

async function terminateWindowsProcessTree(
  pid: number,
  force: boolean,
): Promise<void> {
  await new Promise<void>((resolve) => {
    const child = spawn(
      'taskkill',
      ['/pid', String(pid), '/T', ...(force ? ['/F'] : [])],
      { stdio: 'ignore', windowsHide: true },
    );
    let settled = false;
    const finish = () => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeout);
      resolve();
    };
    const timeout = setTimeout(() => {
      child.kill();
      finish();
    }, 5_000);
    child.once('error', finish);
    child.once('close', finish);
  });
}

function isPosixProcessGroupAlive(processGroupId: number): boolean {
  try {
    process.kill(-processGroupId, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== 'ESRCH';
  }
}

async function waitForSpawnedDevProcessExit(
  child: ChildProcess,
  childExitPromise: Promise<ProcessExitResult>,
  processGroupId: number | undefined,
  timeoutMs: number,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  do {
    if (
      process.platform === 'win32'
        ? child.exitCode != null || child.signalCode != null
        : processGroupId != null
          ? !isPosixProcessGroupAlive(processGroupId)
          : child.exitCode != null || child.signalCode != null
    ) {
      return true;
    }
    await Promise.race([childExitPromise, sleep(50)]);
  } while (Date.now() < deadline);

  return process.platform === 'win32'
    ? child.exitCode != null || child.signalCode != null
    : processGroupId != null
      ? !isPosixProcessGroupAlive(processGroupId)
      : child.exitCode != null || child.signalCode != null;
}

export async function terminateSpawnedDevProcess(
  child: ChildProcess,
  childExitPromise: Promise<ProcessExitResult>,
  processGroupId: number | undefined,
): Promise<boolean> {
  if (typeof child.pid !== 'number') {
    return true;
  }

  if (process.platform === 'win32') {
    await terminateWindowsProcessTree(child.pid, false);
  } else if (processGroupId != null) {
    try {
      process.kill(-processGroupId, 'SIGTERM');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ESRCH') {
        return true;
      }
    }
  } else {
    child.kill('SIGTERM');
  }

  if (
    await waitForSpawnedDevProcessExit(
      child,
      childExitPromise,
      processGroupId,
      2_000,
    )
  ) {
    return true;
  }

  if (process.platform === 'win32') {
    await terminateWindowsProcessTree(child.pid, true);
  } else if (processGroupId != null) {
    try {
      process.kill(-processGroupId, 'SIGKILL');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ESRCH') {
        return true;
      }
    }
  } else {
    child.kill('SIGKILL');
  }

  return waitForSpawnedDevProcessExit(
    child,
    childExitPromise,
    processGroupId,
    2_000,
  );
}

async function requestRuntimeShutdown(
  session: RuntimeSession | null,
  claimId: string | undefined,
): Promise<boolean> {
  if (
    session == null ||
    (claimId == null && !isManagedRuntimeSession(session))
  ) {
    return false;
  }
  try {
    await sendRuntimeCommand({
      port: session.port,
      method: INTERNAL_RUNTIME_SHUTDOWN_METHOD,
      params: { claimId, sessionId: session.sessionId },
      timeoutMs: 3_000,
      runtimeSession: session,
    });
    return true;
  } catch {
    return false;
  }
}

export async function terminateRuntimeWorkspace(
  workspaceRoot: string,
): Promise<unknown> {
  let state = await getWorkspaceRuntimeState(workspaceRoot);
  const launchClaimId = state.launch?.claimId;
  const observation = await inspectRuntimeOwner(
    runtimeOwnerEndpoint(workspaceRoot),
  );
  if (observation.state === 'unknown') {
    throw new Error(
      `Runtime ownership is unknown: ${observation.reason}. Inspect the dev process before retrying; no PID-only termination was attempted.`,
    );
  }
  if (observation.state === 'live') {
    const owner = observation.owner;
    const session = state.session;
    if (
      owner.workspaceRoot !== workspaceRoot ||
      (session != null &&
        (owner.sessionId !== session.sessionId || owner.pid !== session.pid))
    ) {
      throw new Error(
        'The runtime owner changed during shutdown. Retry iwsdk dev down.',
      );
    }
    // Startup and incomplete browser cleanup can retain the owner without a
    // session record. The verified IPC identity still authorizes stopping it.
    await stopRuntimeOwner(owner, () =>
      requestRuntimeShutdown(session, launchClaimId),
    );
    if (launchClaimId) {
      await clearLaunchMetadata(workspaceRoot, launchClaimId);
    }
    return { stopped: true, workspaceRoot, sessionId: owner.sessionId };
  }
  if (
    state.session == null &&
    state.launch?.phase === 'starting' &&
    launchClaimId != null
  ) {
    const cancelled = await clearLaunchMetadata(
      workspaceRoot,
      launchClaimId,
      'starting',
    );
    if (cancelled) {
      return {
        stopped: true,
        workspaceRoot,
        cancelledStartup: true,
      };
    }
    state = await getWorkspaceRuntimeState(workspaceRoot);
  }
  if (state.session != null || state.launch != null) {
    throw new Error(
      'A live legacy runtime has no verifiable owner endpoint. Stop that dev process from its original terminal; no PID-only termination was attempted.',
    );
  }
  return {
    stopped: false,
    workspaceRoot,
  };
}

export async function handleDevUp(
  options: CliOptions,
  io: ResolvedCliIo,
): Promise<
  | CliSuccess<unknown>
  | CliFailure
  | CliRawOutput
  | CliExitOutput
  | number
  | null
> {
  const workspaceRoot = await resolveWorkspaceRoot({
    cwd: io.cwd,
    workspace:
      typeof options.workspace === 'string' ? options.workspace : undefined,
    requireRunning: false,
  });
  // Coding agents start the dev server right after upgrading IWSDK; this is
  // where guidance from the previous release gets noticed and refreshed.
  // Foreground output is plain text; otherwise the report joins the JSON.
  const agentGuidance = await refreshAgentGuidanceForDev(workspaceRoot);
  if (agentGuidance && isForegroundLaunch(options)) {
    io.stdout.write(`${agentGuidance.notice}\n`);
  }
  let result: Awaited<ReturnType<typeof startOrAttachDevRuntime>>;
  try {
    result = await startOrAttachDevRuntime(options, io, workspaceRoot);
  } catch (error) {
    // The CLI turns this into the failure JSON; carry the report along.
    if (agentGuidance && error instanceof Error) {
      Object.assign(error, { agentGuidance });
    }
    throw error;
  }
  // Agent time can end with exit 2 (up, app not ready): the output is the same, the exit code differs.
  let exitCode = 0;
  let outcome: CliSuccess<unknown> | CliFailure | number | null;
  if (isCliExitOutput(result)) {
    exitCode = result.__exitCode;
    outcome = result.output as CliSuccess<unknown> | CliFailure;
  } else {
    outcome = result;
  }
  if (agentGuidance && outcome && typeof outcome === 'object') {
    if (outcome.ok) {
      outcome = createSuccess({
        ...(outcome.data as Record<string, unknown>),
        agentGuidance,
      });
    } else {
      // The refresh already ran; say so even though the server did not start.
      outcome = {
        ...outcome,
        error: {
          ...outcome.error,
          details: {
            ...((outcome.error.details as Record<string, unknown>) ?? {}),
            agentGuidance,
          },
        },
      };
    }
  }
  if (outcome == null || typeof outcome !== 'object') {
    return outcome;
  }
  // --raw prints the result object itself (`.clock.capture.files[0]`), like runtime commands.
  const output =
    outcome.ok && options.raw === true
      ? createRawOutput(outcome.data)
      : outcome;
  return exitCode === 0 ? output : withExitCode(output, exitCode);
}

async function startOrAttachDevRuntime(
  options: CliOptions,
  io: ResolvedCliIo,
  workspaceRoot: string,
): Promise<DevUpResult> {
  // The Node runtime is agent time, also when IWSDK_RUNTIME or iwsdk.config.json selects it.
  const configuredRuntime = resolveConfiguredDevRuntime(workspaceRoot);
  const devSessionOptions = resolveDevSessionOptions(
    options,
    configuredRuntime,
  );

  const timeoutMs = parseIntegerOption(
    options.timeout,
    '--timeout',
    devSessionOptions.clock === 'agent'
      ? AGENT_CLOCK_DEV_UP_TIMEOUT_MS
      : DEFAULT_DEV_UP_TIMEOUT_MS,
  );
  const startedAt = Date.now();
  const foreground = isForegroundLaunch(options);
  const openBrowser = devSessionOptions.open;

  const [existingSession, existingLaunch] = await Promise.all([
    getRuntimeSession(workspaceRoot),
    getLaunchMetadata(workspaceRoot),
  ]);
  const observation = await inspectRuntimeOwner(
    runtimeOwnerEndpoint(workspaceRoot),
  );
  if (observation.state === 'unknown') {
    throw new Error(
      `Runtime ownership is unknown: ${observation.reason}. Inspect the dev process before retrying; no second runtime was started.`,
    );
  }
  if (existingSession || existingLaunch || observation.state === 'live') {
    return attachToRuntime(
      workspaceRoot,
      timeoutMs,
      foreground,
      openBrowser,
      io,
      observation.state === 'live' ? observation.owner.sessionId : undefined,
      devSessionOptions.clock,
    );
  }

  const packageManager = await detectPackageManager(workspaceRoot);
  const scriptName = await resolveDevRuntimeScript(workspaceRoot);
  const logPath = foreground ? null : await ensureLogPath(workspaceRoot);
  const spawnArgs = getRunScriptArgs(packageManager, scriptName);
  const claimId = randomUUID();
  const claim = await claimLaunchMetadata({
    claimId,
    workspaceRoot,
    pid: process.pid,
    command: packageManager,
    args: spawnArgs,
    logPath,
    scriptName,
    port: null,
    openBrowser,
  });
  if (!claim.acquired) {
    return attachToRuntime(
      workspaceRoot,
      timeoutMs,
      foreground,
      openBrowser,
      io,
      undefined,
      devSessionOptions.clock,
    );
  }

  const stdoutFd = logPath ? openSync(logPath, 'a') : -1;
  const childEnvironment = buildDevRuntimeEnvironment(
    options,
    process.env,
    configuredRuntime,
  );
  childEnvironment[INTERNAL_RUNTIME_LAUNCH_CLAIM_ENV] = claimId;
  // The dev server's own hints (runtime errors it answers) say only what this front end offers.
  childEnvironment[CLI_PROFILE_ENV] = cliProfile();
  // session.json `startedBy`: a server the CLI starts is never taken for plain `vite`.
  childEnvironment.IWSDK_DEV_STARTED_BY = foreground ? 'foreground' : 'agent';
  let child: ChildProcess;
  try {
    // npm/pnpm/yarn are .cmd shims on Windows. Started detached through the shim (cmd.exe without a console), npm
    // writes nothing to the log, and the shim costs ~0.4 s, so the package manager's own script runs on this Node
    // when it can be found; otherwise the shim through the shell, as one command string (the script name is the
    // package's own, no quoting needed; args next to shell: true are deprecated, DEP0190).
    const windowsEntry =
      process.platform === 'win32'
        ? windowsPackageManagerEntry(packageManager)
        : null;
    const windowsShell = process.platform === 'win32' && !windowsEntry;
    const command = windowsEntry
      ? process.execPath
      : windowsShell
        ? [packageManager, ...spawnArgs].join(' ')
        : packageManager;
    const args = windowsEntry
      ? [windowsEntry, ...spawnArgs]
      : windowsShell
        ? []
        : spawnArgs;
    child =
      logPath && process.platform === 'win32'
        ? await spawnBackgroundServer({
            command,
            args,
            cwd: workspaceRoot,
            env: childEnvironment,
            logPath,
            shell: windowsShell,
          })
        : spawn(command, args, {
            windowsHide: true,
            cwd: workspaceRoot,
            // A separate POSIX process group lets the CLI forward Ctrl-C to the
            // package manager and every descendant without signaling itself.
            detached: process.platform !== 'win32' || !foreground,
            stdio: foreground ? 'inherit' : ['ignore', stdoutFd, stdoutFd],
            env: childEnvironment,
            shell: windowsShell,
          });
  } catch (error) {
    if (stdoutFd >= 0) {
      closeSync(stdoutFd);
    }
    await clearLaunchMetadata(workspaceRoot, claimId);
    throw error;
  }
  const childExitPromise = waitForChildExit(child);
  let childExit: ProcessExitResult | null = null;
  void childExitPromise.then((result) => {
    childExit = result;
  });

  if (!foreground) {
    closeSync(stdoutFd);
    child.unref();
  }

  if (typeof child.pid !== 'number') {
    await clearLaunchMetadata(workspaceRoot, claimId);
    throw new Error('Failed to start the dev process');
  }

  const processGroupId = process.platform !== 'win32' ? child.pid : undefined;
  const claimedLaunch = await setLaunchMetadata(
    {
      claimId,
      phase: 'running',
      workspaceRoot,
      pid: child.pid,
      launcherPid: child.pid,
      processGroupId,
      command: packageManager,
      args: spawnArgs,
      logPath,
      scriptName,
      port: null,
      openBrowser,
    },
    claimId,
  );
  if (claimedLaunch == null) {
    if (process.platform === 'win32') {
      await terminateWindowsProcessTree(child.pid, true);
    } else if (processGroupId != null) {
      try {
        process.kill(-processGroupId, 'SIGTERM');
      } catch {}
    } else {
      child.kill('SIGTERM');
    }
    throw new Error('Lost ownership of the IWSDK dev startup claim');
  }

  let receivedForegroundSignal: NodeJS.Signals | null = null;
  let foregroundSignalExitCode: number | null = null;
  let foregroundSignalCount = 0;
  const handleForegroundSignal = (signal: NodeJS.Signals): void => {
    foregroundSignalCount += 1;
    receivedForegroundSignal = signal;
    foregroundSignalExitCode =
      signal === 'SIGINT' ? 130 : signal === 'SIGHUP' ? 129 : 143;
    if (child.exitCode == null && child.signalCode == null) {
      if (process.platform === 'win32' && child.pid != null) {
        if (foregroundSignalCount > 1) {
          void terminateWindowsProcessTree(child.pid, true);
        } else {
          void getRuntimeSession(workspaceRoot)
            .then((session) => requestRuntimeShutdown(session, claimId))
            .catch(() => {});
        }
      } else {
        try {
          process.kill(
            -child.pid!,
            foregroundSignalCount > 1 ? 'SIGKILL' : signal,
          );
        } catch {}
      }
    }
  };
  const removeForegroundSignalHandlers = () => {
    if (!foreground) {
      return;
    }
    process.off('SIGINT', handleForegroundSignal);
    process.off('SIGHUP', handleForegroundSignal);
    process.off('SIGTERM', handleForegroundSignal);
  };
  if (foreground) {
    process.on('SIGINT', handleForegroundSignal);
    process.on('SIGHUP', handleForegroundSignal);
    process.on('SIGTERM', handleForegroundSignal);
  }

  try {
    const waitResult = await waitForRuntimeSession(
      workspaceRoot,
      timeoutMs,
      () => childExit,
    );

    // Ctrl-C can arrive while browser readiness is still being probed. The
    // resulting transport disconnect is expected shutdown, not startup
    // failure, so let the finally block finish bounded process cleanup.
    if (foreground && receivedForegroundSignal != null) {
      return foregroundSignalExitCode ?? 1;
    }

    if (!waitResult.session) {
      if (waitResult.exit) {
        await clearLaunchMetadata(workspaceRoot, claimId);
        return createFailure(
          await describeStartupExit(logPath),
          'dev_up_exit',
          {
            workspaceRoot,
            logPath,
            exitCode: waitResult.exit.exitCode,
            signal: waitResult.exit.signal,
            scriptName,
          },
        );
      }

      const cleanupConfirmed = await terminateSpawnedDevProcess(
        child,
        childExitPromise,
        processGroupId,
      );
      if (cleanupConfirmed) {
        await clearLaunchMetadata(workspaceRoot, claimId);
      }

      return createFailure(
        cleanupConfirmed
          ? `Dev server did not register a runtime session within ${timeoutMs}ms and the timed-out process was stopped`
          : `Dev server did not register a runtime session within ${timeoutMs}ms, and process cleanup could not be confirmed. Run "iwsdk dev down" before retrying.`,
        'dev_up_timeout',
        {
          workspaceRoot,
          logPath,
          scriptName,
          launcherPid: child.pid,
          processGroupId,
          cleanupConfirmed,
        },
      );
    }

    await setLaunchMetadata(
      {
        claimId,
        workspaceRoot,
        pid: waitResult.session.pid,
        launcherPid: child.pid,
        processGroupId,
        command: packageManager,
        args: spawnArgs,
        logPath,
        scriptName,
        port: waitResult.session.port,
        openBrowser,
      },
      claimId,
    );

    const launch = await getLaunchMetadata(workspaceRoot);
    const adapters = await readAdapterStatus(workspaceRoot);

    if (shouldOpenExternalBrowser(openBrowser, waitResult.session)) {
      await openUrl(waitResult.session.localUrl);
    }

    if (foreground) {
      io.stdout.write(
        `[IWSDK] Runtime ready at ${waitResult.session.localUrl}\n`,
      );
      io.stdout.write(
        waitResult.browserReady
          ? '[IWSDK] Managed browser command path is ready.\n'
          : `[IWSDK] Managed browser command path is not ready${waitResult.browserIssue?.cause ? ` (${waitResult.browserIssue.cause})` : ''}. ${waitResult.session.browser?.lifecycle?.nextAction ?? 'Run "iwsdk dev status" and wait for browserCommandReady before issuing browser-backed commands.'}\n`,
      );
      const exit = await childExitPromise;
      if (receivedForegroundSignal != null) {
        await clearLaunchMetadata(workspaceRoot, claimId).catch(() => {});
        return foregroundSignalExitCode ?? 1;
      }
      await clearLaunchMetadata(workspaceRoot, claimId);
      if (
        isAbnormalChildExit(exit) &&
        !(await wasWorkspaceStoppedExternally(workspaceRoot))
      ) {
        return createFailure(describeChildExit(exit), 'dev_up_exit', {
          workspaceRoot,
          session: waitResult.session,
          exitCode: exit.exitCode,
          signal: exit.signal,
          scriptName,
        });
      }
      return null;
    }

    if (waitResult.browserIssue?.cause === 'runtime_unavailable') {
      return runtimeUnavailableFailure(
        workspaceRoot,
        waitResult,
        logPath ?? undefined,
      );
    }
    const data = {
      action: 'started',
      workspaceRoot,
      session: waitResult.session,
      launch,
      logPath,
      adapters,
      browserCommandReady: waitResult.browserReady,
      ...(waitResult.browserReady
        ? {}
        : {
            browserIssue: waitResult.browserIssue ?? null,
            browserNextAction:
              waitResult.session.browser?.lifecycle?.nextAction ??
              'Run "iwsdk dev status" and wait for browserCommandReady before issuing browser-backed commands.',
          }),
      ...sessionSummary(
        waitResult.session,
        devSessionOptions.clock ?? sessionClockMode(waitResult.session),
        devSessionOptions.runtime,
      ),
    };
    if (waitResult.session.browser?.status === 'launch_failed') {
      // The dev server runs, its managed runtime does not: the same exit as a runtime that cannot run here.
      return withExitCode(createSuccess(data), 1);
    }
    if (devSessionOptions.clock === 'agent') {
      return await finishAgentClockStartup(data, {
        workspaceRoot,
        timeoutMs,
        deadline: startedAt + timeoutMs,
        getChildExit: () => childExit,
        onExited: async () => {
          await clearLaunchMetadata(workspaceRoot, claimId);
        },
        logPath,
      });
    }
    return createSuccess(data);
  } finally {
    removeForegroundSignalHandlers();
    if (foreground && child.exitCode == null && child.signalCode == null) {
      if (process.platform === 'win32' && child.pid != null) {
        const session = await getRuntimeSession(workspaceRoot).catch(
          () => null,
        );
        await requestRuntimeShutdown(session, claimId);
      }
      await terminateSpawnedDevProcess(child, childExitPromise, processGroupId);
    }
    if (foreground && (child.exitCode != null || child.signalCode != null)) {
      await clearLaunchMetadata(workspaceRoot, claimId).catch(() => {});
    }
  }
}

export async function handleDevDown(
  options: CliOptions,
  io: ResolvedCliIo,
): Promise<CliSuccess<unknown>> {
  const workspaceRoot = await resolveWorkspaceRoot({
    cwd: io.cwd,
    workspace:
      typeof options.workspace === 'string' ? options.workspace : undefined,
    requireRunning: false,
  });
  return createSuccess(await terminateRuntimeWorkspace(workspaceRoot));
}

export async function handleDevRestart(
  options: CliOptions,
  io: ResolvedCliIo,
): ReturnType<typeof handleDevUp> {
  const workspaceRoot = await resolveWorkspaceRoot({
    cwd: io.cwd,
    workspace:
      typeof options.workspace === 'string' ? options.workspace : undefined,
    requireRunning: false,
  });

  // Reject bad launch flags before stopping the running session.
  await terminateRuntimeWorkspace(workspaceRoot);
  return handleDevUp({ ...options, workspace: workspaceRoot }, io);
}

export async function handleDevLogs(
  options: CliOptions,
  io: ResolvedCliIo,
): Promise<CliSuccess<unknown>> {
  const workspaceRoot = await resolveWorkspaceRoot({
    cwd: io.cwd,
    workspace:
      typeof options.workspace === 'string' ? options.workspace : undefined,
    requireRunning: false,
  });
  const launch = await getLaunchMetadata(workspaceRoot);
  if (!launch?.logPath || !existsSync(launch.logPath)) {
    return createSuccess({
      workspaceRoot,
      logPath: launch?.logPath ?? null,
      available: false,
    });
  }

  const tailLines = parseIntegerOption(options.tail, '--tail', 200);
  const content = await readFile(launch.logPath, 'utf8');
  const lines = content.trimEnd().split('\n');
  return createSuccess({
    workspaceRoot,
    logPath: launch.logPath,
    available: true,
    tail: lines.slice(-tailLines).join('\n'),
  });
}

export async function handleDevOpen(
  options: CliOptions,
  io: ResolvedCliIo,
): Promise<CliSuccess<unknown>> {
  const workspaceRoot = await resolveWorkspaceRoot({
    cwd: io.cwd,
    workspace:
      typeof options.workspace === 'string' ? options.workspace : undefined,
    requireRunning: true,
  });
  const session = await getRuntimeSession(workspaceRoot);
  if (!session) {
    throw new Error(formatMissingRuntimeMessage(workspaceRoot));
  }

  const openedExternally = shouldOpenExternalBrowser(true, session);
  if (openedExternally) {
    await openUrl(session.localUrl);
  }

  return createSuccess({
    workspaceRoot,
    opened: openedExternally ? session.localUrl : null,
    managedBrowser: session.browser != null,
    browserConnected: Boolean(session.browser?.connected),
    browserCommandReady: isRuntimeBrowserCommandReady(session),
    browser: session.browser ?? null,
    ...(session.browser?.status === 'not_launched'
      ? {
          actionRequired:
            'Run "iwsdk dev restart --open" to launch the managed browser.',
        }
      : {}),
  });
}

export async function handleDevStatus(
  options: CliOptions,
  io: ResolvedCliIo,
): Promise<CliSuccess<unknown>> {
  return handleStatus(options, io);
}
