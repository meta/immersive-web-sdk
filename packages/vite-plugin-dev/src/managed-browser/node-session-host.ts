/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The dev server's narrow interface to a Node runtime session (`@iwsdk/runtime-node`'s NodeSession): it starts the
 * session, answers what is product policy rather than the page's (logs, editor and time refusals, Chromium-only
 * tools), routes every other managed-app request to the session, and turns `describe()` into the `session.browser`
 * state `dev status` publishes. The Node path shares no stateful machinery with Chromium (no lifecycle reducer,
 * command lock, relay, tabs or bridge clients): only pure helpers (the log buffer, screenshot encoding, the contact
 * sheet, request validation through node-page-commands.ts).
 */
import * as fs from 'fs';
import type { RuntimeBrowserState } from '@iwsdk/cli/contract';
import { RUNTIME_OPERATIONS } from '@iwsdk/cli/contract';
import type {
  NodeRuntimeSupport,
  NodeSession,
  SessionIO,
} from '@iwsdk/runtime-node';
import type { HotUpdate } from '../hot-systems.js';
import { ManagedBrowserConsole } from './console-capture.js';
import type { FileTracker } from './file-tracker.js';
import { composeContactSheet } from './filmstrip.js';
import type { IdleStop } from './idle-stop.js';
import { LocalFiles } from './local-files.js';
import { managedPageInitScripts } from './managed-page-init.js';
import { nodePageCommands } from './node-page-commands.js';
import type { ManagedRenderMode } from './render-mode.js';
import type { ManagedRuntimeSelection } from './runtime-selection.js';

export interface NodeSessionHostOptions {
  url: string;
  workspaceRoot: string;
  /** Vite's cacheDir (its optimizer metadata scopes the runtime's HTTP cache). */
  viteCacheDir: string;
  verbose: boolean;
  viewport: { width: number; height: number } | null;
  screenshotSize: { width: number; height: number };
  traceMcp: boolean;
  managedAccessToken: string;
  renderMode: ManagedRenderMode;
  support: NodeRuntimeSupport;
  selection: ManagedRuntimeSelection;
  boot: 'ready' | 'none';
  seed: number;
  /** The session's `dev up` flags with defaults filled in (the journal's `# setup:`). */
  setup: string;
  /** The app's `iwer.device` setting. */
  device: string;
  versions(): string;
  /** The session's described state changed: republish `dev status`. */
  onChange(): void;
  /** `session.json` `startedBy` (`IWSDK_DEV_STARTED_BY`; absent = `vite`). */
  startedBy?: string;
  /** Operation start/end for idle stop (DESIGN §4.9). */
  activity?: IdleStop;
  /** `session_sync` / `reload_page` freshness (DESIGN §4.3, §4.8). */
  sync?: SessionSyncHooks;
}

export interface SessionSyncHooks {
  tracker: FileTracker;
  /** This generation's session.json id. */
  sessionId: string;
  /**
   * Invalidates root-relative files in Vite's client module graph and clears the Node document cache. Answers how to
   * apply them in place (`dev.hotSystems`), or null when they need a fresh page.
   */
  invalidate(files: string[]): HotUpdate | null;
  /** Vite's deferred `server.restart()`; resolves true when this generation shut down (the restart worked). */
  restartServer(): Promise<boolean>;
  /** The last 20 server log lines. */
  serverLog(): string[];
  /** Set when this generation came from an in-process restart: the files behind it, reported once by a sync. */
  restartedBecause?: string[] | null;
}

/** Requests the NodeSession runs itself (its operations, and the host page commands it runs on the page). */
const SESSION_METHODS = new Set([
  'session_sync',
  'reload_page',
  'runtime_recover',
  'screenshot',
  'browser_snapshot',
  'browser_interact',
  '__iwsdk_browser_lease',
  '__iwsdk_browser_lease_call',
  '__iwsdk_browser_lease_release',
]);

/** Requests this host answers itself: the log buffer, and Chromium-only tools with nothing to do on Node. */
const HOST_METHODS = new Set([
  'get_console_logs',
  'browser_set_muted',
  'browser_profile',
]);

/** Methods that only wait for time on agent time: what to run instead. */
const OWNS_TIME: Record<string, (params: Record<string, unknown>) => string> = {
  ecs_pause: () =>
    'Time is already frozen between commands; run `iwsdk clock advance <length>` (e.g. `iwsdk clock advance 1s`) when it should move.',
  ecs_resume: () =>
    'Run `iwsdk clock advance <length>` (e.g. `iwsdk clock advance 1s`) to let time run.',
  ecs_step: (params) => {
    const count = Number(params.count ?? 1);
    return Number.isInteger(count) && count > 0
      ? `Run \`iwsdk clock advance ${count}f\` to run exactly ${count} frame${count === 1 ? '' : 's'}.`
      : 'Run `iwsdk clock advance <n>f` to run exactly n frames.';
  },
  browser_filmstrip: (params) => {
    const count = Number(params.count ?? 6);
    const every = Number(params.every ?? 5);
    return `Run \`iwsdk clock advance ${count * every}f --capture every:${every}\` instead (the same frames), which also writes a contact sheet.`;
  },
  browser_profile: () =>
    'The advance report has `cost` (wall time per frame, draws, settle waits); profile in a Chromium session (`--runtime chromium`) for a CPU profile.',
};

/**
 * The Node runtime page's own globals (agent time): IWER's release timer off and render stats from the last drawn
 * frame (`__IWSDK_AGENT_TIME`); the page exposes its command dispatcher instead of opening the bridge socket.
 */
export const NODE_RUNTIME_PAGE_SCRIPT =
  'window.__IWSDK_AGENT_TIME = true;\nwindow.__IWSDK_NODE_RUNTIME = true;';

/** A managed-app request as the dev server's WebSocket handler received it (credential already checked). */
export interface NodeRequestMessage {
  id: string;
  method: string;
  params?: Record<string, unknown>;
  deadline?: unknown;
  /** `browser run`'s release carries its outcome beside the params. */
  outcome?: unknown;
}

/**
 * Where a managed-app request is answered on a Node session: refused with a reason (the scene editor, a tool that
 * would wait for time), by this host, by the NodeSession (an operation or a host page command), or by the page's
 * own dispatcher (`page`, the same one the browser bridge uses). Every runtime operation has exactly one route.
 */
export function nodeRoute(
  method: string,
  params: Record<string, unknown> = {},
): 'editor_unavailable' | 'clock_owns_time' | 'host' | 'session' | 'page' {
  const operation = RUNTIME_OPERATIONS.find((op) => op.wsMethod === method);
  if (
    operation?.target?.role === 'editor' &&
    !('appFallback' in operation && operation.appFallback === true)
  ) {
    return 'editor_unavailable';
  }
  if (
    OWNS_TIME[method] &&
    !(method === 'browser_profile' && params.action === 'status')
  ) {
    return 'clock_owns_time';
  }
  if (HOST_METHODS.has(method)) {
    return 'host';
  }
  return method.startsWith('clock_') || SESSION_METHODS.has(method)
    ? 'session'
    : 'page';
}

function refusal(
  id: string,
  code: string,
  message: string,
  jsonRpcCode = -32010,
): Record<string, unknown> {
  return {
    id,
    error: {
      code: jsonRpcCode,
      message,
      data: { code, outcome: 'not_executed', runtime: 'node' },
    },
  };
}

export class NodeSessionHost {
  readonly log: ManagedBrowserConsole;
  /** `restarting` (a config restart runs) or `stopping` (idle stop): every request answers `session_stopping`. */
  state: 'running' | 'restarting' | 'stopping' = 'running';
  private constructor(
    readonly session: NodeSession,
    log: ManagedBrowserConsole,
    private readonly options: NodeSessionHostOptions,
    /** What the dev server serves for the files the SDK takes from a CDN in a browser. */
    readonly localFiles: LocalFiles,
  ) {
    this.log = log;
  }

  /** The first page's boot (run 1); `dev status` shows `clock.state: booting` until it ends. */
  booted: Promise<void> = Promise.resolve();

  /** Starts the session: resolves as soon as it exists (it answers requests, `clock_busy` while its first page boots). */
  static async start(
    options: NodeSessionHostOptions,
  ): Promise<NodeSessionHost> {
    const runtimeNode = await import('@iwsdk/runtime-node');
    if (!options.support.supported || !options.support.native) {
      throw new Error(
        `The Node runtime is unavailable: ${options.support.reason ?? 'unknown reason'}`,
      );
    }
    const native = options.support.native;
    const log = new ManagedBrowserConsole(options.verbose, [
      options.managedAccessToken,
    ]);
    const viewport = options.viewport ?? options.screenshotSize;
    const localFiles = new LocalFiles(
      options.workspaceRoot,
      runtimeNode.INPUT_PROFILES_DIR,
    );
    let host: NodeSessionHost;
    const session = new runtimeNode.NodeSession({
      url: options.url,
      workspaceRoot: options.workspaceRoot,
      boot: options.boot,
      seed: options.seed,
      setup: options.setup,
      device: options.device,
      versions: options.versions,
      operations: RUNTIME_OPERATIONS,
      // Vite's optimizer hash: a re-optimization (which deletes the old chunks) starts the HTTP cache afresh.
      httpCacheScope: () => {
        try {
          const meta = JSON.parse(
            fs.readFileSync(
              `${options.viteCacheDir}/deps/_metadata.json`,
              'utf8',
            ),
          ) as { hash?: unknown; browserHash?: unknown };
          return `${String(meta.hash)}:${String(meta.browserHash)}`;
        } catch {
          return undefined;
        }
      },
      launch: ({ url, storageDir, clock, signal }) =>
        runtimeNode.NodeRuntimeProcess.launch({
          url,
          devServer: new URL(options.url).origin,
          viewport,
          initScripts: [
            ...managedPageInitScripts({
              renderMode: options.renderMode,
              traceEnabled: options.traceMcp,
            }),
            NODE_RUNTIME_PAGE_SCRIPT,
            `window.__IWSDK_LOCAL_FILES = ${JSON.stringify(localFiles.redirects)};`,
          ],
          storageDir,
          sensitiveValues: [options.managedAccessToken],
          native,
          signal,
          clock,
        }),
      log: {
        console: (e) =>
          log.recordConsole({
            level: e.level,
            text: e.text,
            args: e.args,
            url: e.url,
            lineNumber: e.lineNumber,
            columnNumber: e.columnNumber,
            stack: e.stack,
            source: e.realm === 'page' ? undefined : e.realm,
            timestamp: e.timestamp,
          }),
        pageError: (e, url) =>
          log.recordPageError(
            e.stack || `${e.name}: ${e.message}`,
            url,
            e.realm === 'page' ? undefined : e.realm,
          ),
        requestFailed: (e, url) =>
          log.recordRequestFailed({
            failure: e.failure,
            frameUrl: url,
            method: e.method,
            resourceType: e.resourceType,
            url: e.url,
            source: e.realm === 'page' ? undefined : e.realm,
          }),
        navigation: (url, text) => log.recordNavigation(url, text),
        dialog: (e, url) => log.recordDialog(e.type, e.message, url),
        popup: (e) => log.recordPopup(e.url),
        runtime: (level, text, url) => log.recordRuntimeEvent(level, text, url),
      },
      hostCommands: nodePageCommands({
        screenshotSize: options.screenshotSize,
      }),
      contactSheet: async (images, panel, file) => {
        const { bytes } = await composeContactSheet(images, panel, 'png');
        fs.writeFileSync(file, bytes);
      },
      onChange: () => options.onChange(),
      warn: (text) => console.warn(text),
      // The node-agent profile's exit table (DESIGN §6.3).
      ...(process.env.IWSDK_CLI_PROFILE === 'node-agent'
        ? ({ exitTable: 'v2' } as object)
        : {}),
    });
    host = new NodeSessionHost(session, log, options, localFiles);
    host.booted = session.start().then(
      () => {},
      (error) => {
        // A boot that failed is a session state (no page), reported by `dev status`; the session stays up.
        console.error(
          `[IWSDK Dev] The Node runtime's first page did not boot: ${error instanceof Error ? error.message : String(error)}`,
        );
      },
    );
    return host;
  }

  /** Whether `method` (a managed-app request, not aimed at a physical headset) is this session's to answer. */
  handles(
    method: string,
    target: { deviceClass?: unknown } | undefined,
  ): boolean {
    if (target?.deviceClass === 'physical') {
      return false;
    }
    if (method.startsWith('clock_') || SESSION_METHODS.has(method)) {
      return true;
    }
    const operation = RUNTIME_OPERATIONS.find((op) => op.wsMethod === method);
    return operation != null && operation.execution !== 'server';
  }

  /** Answers one managed-app request: product policy here, the page's requests through the session. */
  async handle(message: NodeRequestMessage, io: SessionIO): Promise<void> {
    if (this.state !== 'running') {
      io.reply({
        id: message.id,
        error: {
          code: -32010,
          message:
            this.state === 'restarting'
              ? 'The dev server is restarting for a config change; retry on the new session.'
              : 'The dev server is stopping (idle); start a new session and retry.',
          data: {
            code: 'session_stopping',
            outcome: 'not_executed',
            retryable: true,
          },
        },
      });
      return;
    }
    const end = this.options.activity?.begin(message.method) ?? (() => {});
    try {
      await this.route(message, io);
    } finally {
      end();
    }
  }

  private route(message: NodeRequestMessage, io: SessionIO): Promise<void> {
    const { id, method } = message;
    const params = message.params ?? {};
    if (
      (method === 'session_sync' || method === 'reload_page') &&
      this.options.sync
    ) {
      return this.sync(message, io, this.options.sync);
    }
    if (method === 'clock_status') {
      const outer = io;
      io = {
        ...outer,
        reply: (payload) => outer.reply(this.withStatus(payload)),
      };
    }
    switch (nodeRoute(method, params)) {
      case 'editor_unavailable':
        io.reply(
          refusal(
            id,
            'editor_unavailable',
            `${method} needs the scene editor, which the node runtime does not host (it runs the app only, without an HTML workspace). Restart the session with \`iwsdk dev restart --runtime chromium\` to use scene editor commands; runtime commands (xr, ecs, scene hierarchy/transform/render-stats, browser) work as they are.`,
            -32004,
          ),
        );
        return Promise.resolve();
      case 'clock_owns_time':
        io.reply(
          refusal(
            id,
            'clock_owns_time',
            `On agent time only \`iwsdk clock advance\` moves time. ${OWNS_TIME[method]!(params)}`,
          ),
        );
        return Promise.resolve();
      case 'host': {
        const { expectedTab: _t, runtimeTarget: _r, ...query } = params;
        io.reply({
          id,
          result:
            method === 'get_console_logs'
              ? this.log.query({
                  ...query,
                  ...(query.level == null
                    ? { level: ['log', 'info', 'warn', 'error'] }
                    : {}),
                })
              : method === 'browser_set_muted'
                ? // Audio renders to the null device: nothing is ever audible, so muting changes nothing.
                  { muted: params.muted === true }
                : { active: false, runtime: 'node' },
        });
        return Promise.resolve();
      }
    }
    return this.session.handle(
      {
        id,
        method,
        ...(typeof message.deadline === 'number'
          ? { deadline: message.deadline }
          : {}),
        params:
          message.outcome === undefined
            ? params
            : { ...params, outcome: message.outcome },
      },
      io,
    );
  }

  close(): Promise<void> {
    return this.session.close();
  }

  /**
   * `session_sync` (CONTRACT order): refuse during a restart failure, answer a restart (and run the config one),
   * otherwise invalidate what changed and let the session reload; `reload_page` gets the same invalidation and
   * `changed`. Files the page reloaded with become the new baseline.
   */
  private async sync(
    message: NodeRequestMessage,
    io: SessionIO,
    hooks: SessionSyncHooks,
  ): Promise<void> {
    const { id, method } = message;
    const check = hooks.tracker.check();
    if (method === 'session_sync' && check.restartFailed) {
      const { file, log } = check.restartFailed;
      io.reply({
        id,
        error: {
          code: -32010,
          message: `The dev server could not restart after the change to ${file} (it keeps the old server). Fix ${file}, then run the command again.`,
          data: {
            code: 'restart_failed',
            outcome: 'not_executed',
            retryable: false,
            file,
            log,
          },
        },
      });
      return;
    }
    // A person's server (npm run dev, plain vite) is never stopped under them: it keeps the old dependencies, the
    // command runs, and the reply says how to load them (DESIGN §4.8 r4).
    const keepDependencies =
      check.restart === 'dependencies' &&
      (this.options.startedBy ?? 'vite') !== 'agent';
    if (method === 'session_sync' && check.restart && !keepDependencies) {
      io.reply({
        id,
        result: {
          restart: check.restart,
          because: check.because,
          sessionId: hooks.sessionId,
        },
      });
      if (check.restart === 'config') {
        this.state = 'restarting';
        // Deferred like handleHotUpdate's restart. A failed restart resolves and keeps this generation.
        setTimeout(() => {
          void hooks
            .restartServer()
            .catch(() => false)
            .then((restarted) => {
              if (!restarted) {
                this.state = 'running';
                hooks.tracker.restartFailed(
                  check.because[0]!,
                  hooks.serverLog(),
                );
              }
            });
        }, 0);
      }
      return;
    }
    // The page never reloads onto a config the server hasn't restarted for.
    const changed = check.restart
      ? check.changed.filter((file) => !check.because.includes(file))
      : check.changed;
    if (changed.length > 0) {
      await hooks.tracker.waitForWatcher(changed);
    }
    const acceptChanged = hooks.tracker.prepare(changed);
    const hotUpdate = changed.length > 0 ? hooks.invalidate(changed) : null;
    await this.session.handle(
      {
        id,
        method,
        params: {
          ...(message.params ?? {}),
          changed,
          because: check.restart ? changed : check.because,
          ...(hotUpdate && method === 'session_sync' ? { hotUpdate } : {}),
        },
      },
      {
        ...io,
        reply: (payload) => {
          const applied = payload.result as
            | { reloaded?: unknown; updated?: unknown }
            | undefined;
          if (applied?.reloaded) {
            hooks.tracker.accept(changed);
          } else if (applied?.updated) {
            acceptChanged();
          }
          if (method === 'session_sync' && payload.result && keepDependencies) {
            payload = {
              ...payload,
              result: {
                ...(payload.result as object),
                restartNeeded: {
                  because: check.because,
                  message: `${check.because.join(', ')} changed (a dependency was installed); this server was started by a person (${this.options.startedBy === 'foreground' ? 'npm run dev' : 'vite'}), so it keeps the old dependencies until it is restarted: stop it with Ctrl-C and start it again.`,
                },
              },
            };
          }
          if (
            method === 'session_sync' &&
            payload.result &&
            hooks.restartedBecause
          ) {
            // The first sync on a server Vite restarted itself (a config edit): the command reports `restarted`.
            payload = {
              ...payload,
              result: {
                ...(payload.result as object),
                restarted: { because: hooks.restartedBecause },
              },
            };
            hooks.restartedBecause = null;
          }
          io.reply(payload);
        },
      },
    );
  }

  /** `clock_status` additions: idle stop, who started the server, and code changed since the page loaded. */
  private withStatus(
    payload: Record<string, unknown>,
  ): Record<string, unknown> {
    const result = payload.result as Record<string, unknown> | undefined;
    if (!result) {
      return payload;
    }
    const held = Array.isArray(result.codeChanged)
      ? (result.codeChanged as string[]).map((file) => file.replace(/^\//, ''))
      : [];
    const codeChanged = [
      ...new Set([...(this.options.sync?.tracker.pending() ?? []), ...held]),
    ];
    return {
      ...payload,
      result: {
        ...result,
        idleStopAt: this.options.activity?.idleStopAt() ?? null,
        startedBy: this.options.startedBy ?? 'vite',
        codeChanged: codeChanged.length > 0 ? codeChanged : null,
      },
    };
  }

  /** `session.browser` for `dev status`: a Node session's own state (`runtime.kind: node`), no browser lifecycle. */
  browserState(
    common: Pick<RuntimeBrowserState, 'renderMode' | 'audioMuted'>,
  ): RuntimeBrowserState {
    const d = this.session.describe();
    const startup = d.startup;
    const ready = startup?.ready === true;
    const asked =
      (startup?.stop as { reason?: string } | undefined)?.reason ===
        'duration' &&
      startup?.advance === 0 &&
      (startup?.to as { frame?: number } | undefined)?.frame === 0;
    return {
      status: d.state === 'booting' && !startup ? 'launching' : 'connected',
      connected: d.state !== 'stopped',
      commandReady: d.commandReady,
      lastTransitionAt: new Date().toISOString(),
      ...(d.noPage
        ? {
            lastError: {
              cause: 'browser_not_ready',
              message: d.noPage.message,
              at: new Date().toISOString(),
            },
          }
        : {}),
      ...common,
      runtime: {
        kind: 'node',
        roles: ['app'],
        pid: d.child?.pid ?? null,
        ...(d.child
          ? {
              renderer: d.child.renderer,
              nodeVersion: d.child.nodeVersion,
              addon: d.child.addon,
            }
          : {}),
        page: d.page,
        run: d.run,
        selection: this.options.selection,
      },
      clock: !startup
        ? {
            mode: 'agent',
            state:
              d.state === 'stopped' || d.state === 'no_page'
                ? 'failed'
                : 'booting',
          }
        : {
            mode: 'agent',
            state: ready || asked ? 'ready' : 'not_ready',
            startup,
          },
    };
  }

  /** The one managed target `runtime_list_targets` lists for a Node session. */
  target(sessionId: string): Record<string, unknown> {
    const d = this.session.describe();
    return {
      role: 'app',
      deviceClass: 'managed',
      runtime: 'node',
      page: d.page,
      commandReady: d.commandReady,
      sessionId,
      methods: RUNTIME_OPERATIONS.filter(
        (op) =>
          op.execution !== 'server' && (op.target?.role ?? 'app') === 'app',
      ).map((op) => op.mcpName),
    };
  }
}
