/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The runtime child process: started by `NodeRuntimeProcess` (../index.ts) with an IPC channel, it hosts one page
 * (page-host.ts) and answers the parent's requests (protocol.ts). Fatal host errors exit the process with a
 * non-zero code, which the parent reports and relaunches; the page's own errors are page errors, never fatal.
 */
import { accessSync, constants, mkdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { parseLength } from '../clock-protocol.js';
import {
  type ChildMessage,
  RUNTIME_PROTOCOL_VERSION,
  type RuntimeErrorPayload,
  type RuntimeEventName,
  type RuntimeEvents,
  type RuntimeInitParams,
  type RuntimeInitResult,
  type RuntimeMethod,
  type RuntimeMethods,
  type RuntimeRequest,
} from '../protocol.js';
import { ClockRequestError } from './agent-session.js';
import { RuntimeEnvironment } from './environment.js';
import { InspectorBridge } from './inspector.js';
import { PageHost } from './page-host.js';
import { CONTROL_BUFFER_BYTES, WatchdogSlots } from './watchdog.js';

if (!process.send) {
  console.error(
    '@iwsdk/runtime-node: the child runtime must be started with an IPC channel.',
  );
  process.exit(64);
}

const send = (message: ChildMessage) => {
  if (process.connected) {
    process.send!(message);
  }
};
const emit = <E extends RuntimeEventName>(event: E, data: RuntimeEvents[E]) =>
  send({ kind: 'event', event, data });

let page: PageHost | null = null;
/**
 * The per-user directory that keeps compiled shaders between runs (the GL driver's on-disk cache and the runtime's
 * blob cache, both keyed by build so versions never mix, and safe to share between concurrent sessions): without it
 * every boot, reload and relaunch recompiles every shader. IWSDK_GL_CACHE_DIR overrides it; "off" disables it.
 */
function shaderCacheDir(): { dir: string | null; warning?: string } {
  const override = process.env.IWSDK_GL_CACHE_DIR;
  if (override === 'off') {
    // Also the driver's own cache, which would otherwise fall back to its default location.
    process.env.MESA_SHADER_CACHE_DISABLE ??= 'true';
    return { dir: null };
  }
  const base = path.resolve(
    override ||
      (process.platform === 'win32'
        ? path.join(
            process.env.LOCALAPPDATA ||
              path.join(os.homedir(), 'AppData', 'Local'),
            'iwsdk',
            'Cache',
            'gl',
          )
        : process.platform === 'darwin'
          ? path.join(os.homedir(), 'Library', 'Caches', 'iwsdk', 'gl')
          : path.join(
              process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'),
              'iwsdk',
              'gl',
            )),
  );
  try {
    ensureDirectory(base);
    accessSync(base, constants.W_OK);
    return { dir: base };
  } catch (error) {
    // Unusable (not a directory, no permission): compile every time, and say so, rather than letting the driver
    // fall back to its own default location unasked.
    process.env.MESA_SHADER_CACHE_DISABLE ??= 'true';
    const code = (error as NodeJS.ErrnoException).code ?? String(error);
    return {
      dir: null,
      warning: `GL shader cache disabled: ${base} is not a usable directory (${code})${override ? ' (IWSDK_GL_CACHE_DIR)' : ''}; every boot compiles all shaders`,
    };
  }
}

/**
 * mkdir -p, one level at a time from the deepest existing ancestor: a parent that is not a directory, or that refuses
 * the new entry, fails at once (Node's recursive mkdirSync can spin on such paths, for example under /proc).
 */
function ensureDirectory(dir: string): void {
  const missing: string[] = [];
  let at = dir;
  for (;;) {
    let stat;
    try {
      stat = statSync(at);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
      const parent = path.dirname(at);
      if (parent === at) {
        throw error;
      }
      missing.push(at);
      at = parent;
      continue;
    }
    if (!stat.isDirectory()) {
      throw Object.assign(new Error(`${at} is not a directory`), {
        code: 'ENOTDIR',
      });
    }
    break;
  }
  for (const d of missing.reverse()) {
    try {
      mkdirSync(d);
    } catch (error) {
      // Another session made it first (concurrent first boots): fine when it is a directory now.
      if (
        (error as NodeJS.ErrnoException).code !== 'EEXIST' ||
        !statSync(d).isDirectory()
      ) {
        throw error;
      }
    }
  }
}

let inspectorBridge: InspectorBridge | null = null;
let env: RuntimeEnvironment | null = null;
let shuttingDown = false;
/** Agent time: the control buffer shared with the watchdog thread (cancel flag, heartbeat, wall deadline). */
let control: SharedArrayBuffer | null = null;
let watchdog: Worker | null = null;

type Handler<M extends RuntimeMethod> = (
  params: RuntimeMethods[M]['params'],
) => Promise<RuntimeMethods[M]['result']>;

const requirePage = (): PageHost => {
  if (!page) {
    throw Object.assign(new Error('The runtime is not initialized.'), {
      code: 'not_initialized',
    });
  }
  return page;
};

const handlers: { [M in RuntimeMethod]: Handler<M> } = {
  async init(params: RuntimeInitParams): Promise<RuntimeInitResult> {
    if (params.protocolVersion !== RUNTIME_PROTOCOL_VERSION) {
      throw Object.assign(
        new Error(
          `Protocol mismatch: parent ${params.protocolVersion}, child ${RUNTIME_PROTOCOL_VERSION}.`,
        ),
        { code: 'protocol_mismatch' },
      );
    }
    if (page) {
      throw Object.assign(new Error('Already initialized.'), {
        code: 'already_initialized',
      });
    }
    if (!params.clock) {
      throw Object.assign(
        new Error(
          'The Node runtime runs on agent time only (it needs the clock init); real-time pages run in Chromium.',
        ),
        { code: 'clock_needs_agent_time' },
      );
    }
    const origin = new URL(params.devServer).origin;
    const pagePreludes = params.native.pagePreludes;
    env = new RuntimeEnvironment({
      origin,
      addonPath: params.native.addonPath,
      bootstrapPath: params.native.bootstrapPath,
      preludePaths: pagePreludes,
      sensitiveValues: params.sensitiveValues ?? [],
      ...(params.clock.httpSharedCacheDir
        ? { httpSharedCacheDir: params.clock.httpSharedCacheDir }
        : {}),
      ...(params.clock?.httpCacheDir
        ? { httpCacheDir: params.clock.httpCacheDir }
        : {}),
    });
    const addon = createRequire(import.meta.url)(params.native.addonPath) as {
      configure(options: Record<string, string>): boolean;
      version: string;
      nodeAbi: number;
    };
    const glCache = shaderCacheDir();
    const glShaderCacheDir = glCache.dir;
    addon.configure({
      storageDir: params.storageDir,
      canvas2dAssetRoot: path.dirname(params.native.canvas2dFontDir),
      ...(params.native.angleDir ? { glAngleDir: params.native.angleDir } : {}),
      ...(glShaderCacheDir ? { glShaderCacheDir } : {}),
    });
    inspectorBridge = new InspectorBridge((call) => {
      if (page && call.contextName === page.contextName) {
        page.enrichConsole(call);
      }
    });
    inspectorBridge.onRuntimeWarning = (text) =>
      emit('console', {
        level: 'warn',
        text,
        args: [JSON.stringify(text)],
        realm: 'runtime',
        timestamp: Date.now(),
      });
    if (glCache.warning) {
      inspectorBridge.onRuntimeWarning?.(glCache.warning);
    }
    await inspectorBridge.start();
    {
      control = new SharedArrayBuffer(CONTROL_BUFFER_BYTES);
      watchdog = new Worker(new URL('./watchdog.js', import.meta.url), {
        workerData: { control, controlPipe: params.clock.controlPipe },
        stdout: false,
        stderr: false,
      });
      watchdog.unref();
      watchdog.on('error', (error) =>
        console.error('[runtime-node] watchdog failed:', error),
      );
    }
    page = new PageHost({
      agent: {
        init: params.clock,
        control: new Int32Array(control),
        onNavigation: (event) => emit('clockNavigation', event),
        onFacts: (facts) => emit('clockFacts', facts),
      },
      env,
      url: params.url,
      viewport: params.viewport,
      initScripts: params.initScripts,
      emit,
      inspectorSessions: () => (inspectorBridge ? 1 : 0),
      workerConfig: {
        origin,
        addonPath: params.native.addonPath,
        bootstrapPath: params.native.bootstrapPath,
        preludePaths: params.native.workerPreludes,
        sensitiveValues: params.sensitiveValues ?? [],
      },
    });
    const clock = await page.bootAgent();
    return {
      clock,
      protocolVersion: RUNTIME_PROTOCOL_VERSION,
      pid: process.pid,
      nodeVersion: process.versions.node,
      v8Version: process.versions.v8,
      addon: {
        path: params.native.addonPath,
        version: addon.version,
        nodeAbi: addon.nodeAbi,
      },
      gl: glInfo(page),
    };
  },
  async evaluate(params) {
    const p = requirePage();
    // An evaluation is a task at the boundary, followed by a settle.
    return p.session.commandTask(() =>
      p.evaluate(params.functionSource, params.arg, params.timeoutMs ?? 30_000),
    );
  },
  async capture() {
    return requirePage().capture();
  },
  async input(params) {
    const p = requirePage();
    return p.session.commandTask(() => p.input(params.events));
  },
  async shutdown() {
    const p = page;
    const store = p ? { sessionStore: p.sessionStoreEntries() } : null;
    setImmediate(() => shutdown(0));
    return store;
  },
  async pageCommand(params) {
    return requirePage().session.pageCommand(
      params.method,
      params.params ?? {},
    );
  },
  async hotUpdate(params) {
    return requirePage().session.hotUpdate(params);
  },
  async clockAdvance(params) {
    const session = requirePage().session;
    // Re-validate the length on this side of the IPC (the parent parsed it; a stale parent must not slip through).
    parseLength(params.length.text);
    return session.advance(params);
  },
  async clockStatus() {
    return requirePage().session.status();
  },
  async clockCancel(params) {
    const session = requirePage().session;
    if (!control) {
      return { cancelled: false };
    }
    const running = session.status().advancing != null;
    Atomics.store(
      new Int32Array(control),
      WatchdogSlots.CANCEL,
      params?.seq && params.seq > 0 ? params.seq : -1,
    );
    const slots = new Float64Array(control);
    if (!slots[WatchdogSlots.CANCEL_AT]) {
      slots[WatchdogSlots.CANCEL_AT] = performance.now();
    }
    return { cancelled: running };
  },
};

function glInfo(host: PageHost): RuntimeInitResult['gl'] {
  const realm = host.realm;
  const fallback = {
    renderer: 'unknown (no WebGL context yet)',
    version: '',
    vendor: '',
  };
  if (!realm) {
    return fallback;
  }
  const info = realm.call(() => {
    const g = realm.global as Record<string, any>;
    const canvas = [...g.document.querySelectorAll('canvas')].find(
      (c: any) => c.__iwnWebGLContext,
    ) as any;
    // Before the app made its context, a throwaway one reports the same driver.
    const gl =
      canvas?.__iwnWebGLContext ??
      new g.OffscreenCanvas(1, 1).getContext('webgl2');
    if (!gl) {
      return null;
    }
    // The unmasked strings name the driver (ANGLE and its backend), as WEBGL_debug_renderer_info does in Chromium.
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      renderer: String(
        gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
      ),
      version: String(gl.getParameter(gl.VERSION)),
      vendor: String(
        gl.getParameter(debug ? debug.UNMASKED_VENDOR_WEBGL : gl.VENDOR),
      ),
    };
  });
  return info ?? fallback;
}

void ClockRequestError;

function toErrorPayload(error: unknown): RuntimeErrorPayload {
  const e = error as {
    message?: unknown;
    code?: unknown;
    stack?: unknown;
  } | null;
  return {
    message: e && typeof e.message === 'string' ? e.message : String(error),
    code: e && typeof e.code === 'string' ? e.code : 'runtime_error',
    ...(e && typeof e.stack === 'string' ? { stack: e.stack } : {}),
  };
}

process.on('message', (raw: RuntimeRequest) => {
  if (!raw || raw.kind !== 'request') {
    return;
  }
  // Before anything runs: the parent counts only acknowledged requests as delivered.
  send({ kind: 'ack', id: raw.id });
  const handler = handlers[raw.method] as Handler<RuntimeMethod> | undefined;
  if (!handler) {
    send({
      kind: 'response',
      id: raw.id,
      ok: false,
      error: {
        message: `Unknown method ${String(raw.method)}`,
        code: 'unknown_method',
      },
    });
    return;
  }
  handler(raw.params as never).then(
    (result) => send({ kind: 'response', id: raw.id, ok: true, result }),
    (error) =>
      send({
        kind: 'response',
        id: raw.id,
        ok: false,
        error: toErrorPayload(error),
      }),
  );
});

// Node tracks rejections process-wide; the page realm's own promises are page errors (unhandledrejection),
// anything else is a host bug.
process.on('unhandledRejection', (reason, promise) => {
  const realm = page?.realm;
  if (
    realm &&
    promise instanceof (realm.global.Promise as PromiseConstructor)
  ) {
    realm.reportRejection(reason, promise);
    return;
  }
  if (!realm?.closed && page) {
    console.error('[runtime-node] unhandled rejection in the host:', reason);
  }
});
process.on('rejectionHandled', (promise) => {
  const realm = page?.realm;
  if (
    realm &&
    promise instanceof (realm.global.Promise as PromiseConstructor)
  ) {
    realm.rejectionHandled(promise);
  }
});
process.on('uncaughtException', (error) => {
  console.error('[runtime-node] fatal host error:', error);
  shutdown(70);
});
process.on('disconnect', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
process.on('SIGINT', () => shutdown(0));

/**
 * What the page wrote to localStorage and the newest shaders are saved in the background: a page that writes and then
 * reloads ends this process before that. Older addons have no `flushStorage`.
 */
function flushAddon(): void {
  const addon = env?.addon as
    | { flushStorage?(): void; stopShaderCacheWriter?(): void }
    | undefined;
  addon?.flushStorage?.();
  addon?.stopShaderCacheWriter?.();
}

function shutdown(code: number): void {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  try {
    page?.close();
    inspectorBridge?.close();
    env?.http.close();
    void watchdog?.terminate();
  } finally {
    flushAddon();
    // The addon's environment cleanup joins the audio threads (process exit runs it).
    process.exit(code);
  }
}
