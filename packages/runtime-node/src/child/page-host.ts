/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The page: one realm, loaded from the dev server like a browser tab, on agent time (its frames run only in the
 * session's advances: agent-session.ts). A child hosts one page: a navigation or a reload is reported to the parent,
 * which loads the next page in a fresh child.
 *
 * Boot follows the APK core (runtime/core/src/v8/runtime.cc): realm and preludes, the host's init scripts, the
 * document's classic scripts in order, then its module scripts in order (the first is the entry), then
 * DOMContentLoaded and load.
 */
import { Worker, type MessagePort } from 'node:worker_threads';
import type {
  AgentClockInit,
  ClockError,
  ClockChildStatus,
  ClockNavigationEvent,
} from '../clock-protocol.js';
import type {
  CaptureResult,
  ConsoleLevel,
  HotUpdateResult,
  InputEvent,
  InputResult,
  PageIdentity,
  RuntimeEventName,
  RuntimeEvents,
} from '../protocol.js';
import { MessageCounters, ThreadClock } from './agent-clock.js';
import { AgentSession } from './agent-session.js';
import type { RuntimeEnvironment } from './environment.js';
import { displayUrl, isPageScriptUrl, levelName } from './environment.js';
import { SKIPPED, isSkippedSite, skippedSite } from './http.js';
import {
  WEBGL_AGENT_SOURCE,
  gateNativeCompletions,
} from './native-ordering.js';
import {
  cryptoNatives,
  createNetNatives,
  deviceNatives,
  USER_AGENT,
} from './natives.js';
import { Realm, describeError } from './realm.js';
import {
  type WorkerControlMessage,
  type WorkerSpec,
  type WorkerThreadConfig,
  type WorkersNatives,
  createWorkersNatives,
} from './workers.js';

export type EmitEvent = <E extends RuntimeEventName>(
  event: E,
  data: RuntimeEvents[E],
) => void;

export interface PageHostOptions {
  env: RuntimeEnvironment;
  url: string;
  viewport: { width: number; height: number };
  initScripts: string[];
  workerConfig: Omit<WorkerThreadConfig, 'agent'>;
  emit: EmitEvent;
  /** Console calls also reach V8's console (and so the inspector) while this is above 0. */
  inspectorSessions(): number;
  /**
   * Agent time: the page runs on a virtual clock owned by {@link AgentSession}: frames run only in advances, and a
   * navigation is reported to the parent instead of performed (a fresh child loads the next page).
   */
  agent: {
    init: AgentClockInit;
    control: Int32Array;
    onNavigation(event: ClockNavigationEvent): void;
    onFacts?(facts: ClockChildStatus): void;
  };
}

/** What the page's FRAMEWORK_MCP_RUNTIME exposes to the host. */
export interface PageMcpRuntime {
  initialized?: boolean;
  /** Why World.create failed, or null (absent in older cores). */
  initError?: string | null;
  drawnFrames?: number;
  requestRender?: (n: number) => unknown;
  handles?: (method: string) => boolean;
  clock?: unknown;
  /** @iwsdk/dev-runtime's in-place updates (`dev.hotSystems`): what the last edit to a file did, once. */
  hotSystems?: { takeOutcome(file: string): HotUpdateResult | undefined };
}

interface PageLog {
  level: ConsoleLevel;
  text: string;
  args?: string[];
  url?: string;
  lineNumber?: number;
  columnNumber?: number;
  stack?: string;
}

/**
 * Frames whose GL work may be in flight at once. One: a frame starts once the previous frame's GL work is done, so
 * frame intervals are the real JS + raster cost (two let a cheap-JS scene pipeline its raster and made the numbers
 * depend on what ran before, e.g. a flat screenshot).
 */
const MAX_FRAMES_IN_FLIGHT = 1;

/** The page's addon modules; workers get image and canvas2d only, as in the APK. */
const PAGE_MODULES = ['image', 'gl', 'canvas2d', 'audio', 'storage'];

export class PageHost {
  realm: Realm | null = null;
  /** The current realm's workers natives (agent time drives their rounds). */
  workersNatives: WorkersNatives | null = null;
  /** The page's clock and scheduler (agent time). */
  readonly session: AgentSession;
  private readonly agentClock: ThreadClock;
  private readonly counters: MessageCounters;
  /** Agent time: keys and mouse buttons down (`clock status` held). */
  private readonly heldKeys = new Set<string>();
  private heldButtons = 0;
  /** Agent time, pages without IWSDK: the last frame's pixels, read inside it (they draw every frame). */
  private lastFramePixels: {
    width: number;
    height: number;
    rgba: Uint8Array;
  } | null = null;
  private generation = 0;
  private url: string;
  private state: PageIdentity['state'] = 'loading';
  private readonly sessionStore = new Map<string, string>();
  private liveWorkers: () => number = () => 0;
  private pendingLog: PageLog | null = null;
  private pendingLogFlush: NodeJS.Immediate | null = null;
  readonly contextNamePrefix = 'IWSDK page';
  /** A document entry module failed to load or evaluate (agent time: such a page is not ready). */
  entryModuleFailed = false;

  constructor(private readonly options: PageHostOptions) {
    this.url = options.url;
    const agent = options.agent;
    for (const [k, v] of agent.init.sessionStore) {
      this.sessionStore.set(k, v);
    }
    this.counters = new MessageCounters();
    this.agentClock = new ThreadClock({
      seed: agent.init.seed,
      dateBaseMs: agent.init.dateBaseMs,
      notes: new Set(),
      counters: this.counters,
    });
    this.session = new AgentSession({
      page: this,
      clock: this.agentClock,
      counters: this.counters,
      init: agent.init,
      control: agent.control,
      onNavigation: agent.onNavigation,
      onFacts: agent.onFacts,
    });
  }

  /** The page's URL (after redirects). */
  get currentUrl(): string {
    return this.url;
  }

  /** sessionStorage of this tab (handed to the next page of an agent-time run). */
  sessionStoreEntries(): Array<[string, string]> {
    return [...this.sessionStore];
  }

  get identity(): PageIdentity {
    return {
      generation: this.generation,
      url: this.url,
      title: this.title(),
      state: this.state,
    };
  }

  /** The inspector context name of the current page realm (console enrichment matches on it). */
  get contextName(): string {
    return `${this.contextNamePrefix} #${this.generation}`;
  }

  /**
   * Agent time: the boot segment (frame 0, then `--boot ready`'s frames). The document is fetched and the realm built
   * without running page code; the session then runs the scripts as frame 0.
   */
  bootAgent(): ReturnType<AgentSession['boot']> {
    const session = this.session;
    let run: (() => Promise<void>) | null = null;
    return session.boot(
      async () => {
        run = await this.prepareDocument(this.url);
      },
      () => (run ? run() : Promise.resolve()),
    );
  }

  workers(): number {
    return this.liveWorkers();
  }

  /** Closes the page (shutdown). */
  close(): void {
    this.teardown();
  }

  // --- capture --------------------------------------------------------------------------------------------------

  /**
   * Pixels of the next frame the page draws. In on-demand rendering, requests `requestFrames` frames from the app
   * (`FRAMEWORK_MCP_RUNTIME.requestRender`) so one is drawn; the read happens inside that frame, before the WebGL
   * prelude presents it.
   */
  capture(): CaptureResult {
    // The kept frame (the last image an advance drew): looking never moves time.
    const kept = this.session.keptFrame();
    return {
      width: kept.width,
      height: kept.height,
      rgba: kept.rgba,
      frame: kept.frame,
      page: this.identity,
    };
  }

  // --- evaluate -------------------------------------------------------------------------------------------------

  /** `page.evaluate(fn, arg)`: calls the function source with `arg` in the page realm and awaits the result. */
  async evaluate(
    functionSource: string,
    arg: unknown,
    timeoutMs: number,
  ): Promise<unknown> {
    const realm = this.realm;
    if (!realm) {
      throw Object.assign(new Error('The page is not loaded.'), {
        code: 'page_not_loaded',
      });
    }
    const fn = realm.runClassic(
      `(${functionSource})`,
      'iwn-runtime:///node/evaluate.js',
    ) as (a: unknown) => unknown;
    const realmArg =
      arg === undefined
        ? undefined
        : (realm.global.JSON as JSON).parse(JSON.stringify(arg) ?? 'null');
    const result = fn(realmArg);
    const settled =
      result && typeof (result as PromiseLike<unknown>).then === 'function'
        ? await withTimeout(Promise.resolve(result), timeoutMs, 'evaluate')
        : result;
    return toTransferable(settled);
  }

  // --- input ----------------------------------------------------------------------------------------------------

  /** Dispatches trusted input into the page's DOM (the target is the page's canvas: there is no layout). */
  input(events: InputEvent[]): InputResult {
    const realm = this.realm;
    if (!realm) {
      throw new Error('The page is not loaded.');
    }
    const g = realm.global as Record<string, any>;
    const glue = (realm.global as Record<symbol, unknown>)[
      Symbol.for('iwn.glue')
    ] as { events?: { dispatchTrusted(t: unknown, e: unknown): boolean } };
    const dispatch = (target: unknown, event: any) => {
      const start = performance.now();
      realm.callAndCheckpoint(() => {
        if (glue?.events) {
          glue.events.dispatchTrusted(target, event);
        } else {
          (target as any).dispatchEvent(event);
        }
      });
      // Event Timing: the observer applies its durationThreshold (104 ms unless set lower).
      this.queuePerformanceEntry(
        'event',
        String(event.type),
        start,
        performance.now() - start,
      );
    };
    const targets: Array<string | null> = [];
    let buttons = this.heldButtons;
    const buttonIndex = (b?: string) =>
      b === 'middle' ? 1 : b === 'right' ? 2 : 0;
    const pointerTarget = () =>
      this.mainCanvas() ?? g.document?.body ?? g.document;
    for (const event of events) {
      if (event.kind === 'selector') {
        const element = realm.call(() =>
          g.document.querySelector(event.selector),
        );
        if (!element) {
          throw Object.assign(
            new Error(`No element matches ${event.selector}`),
            { code: 'element_not_found' },
          );
        }
        targets.push(describeElement(element));
        if (event.action === 'focus') {
          realm.call(() => element.focus?.());
        } else if (event.action === 'hover') {
          dispatch(
            element,
            new g.PointerEvent('pointerover', {
              bubbles: true,
              composed: true,
            }),
          );
          dispatch(
            element,
            new g.MouseEvent('mouseover', { bubbles: true, composed: true }),
          );
        } else {
          realm.call(() => element.click());
        }
        continue;
      }
      if (event.kind === 'key') {
        const target = g.document?.activeElement ?? g.document?.body ?? g;
        targets.push(describeElement(target));
        const type = event.type === 'down' ? 'keydown' : 'keyup';
        if (event.type === 'down') {
          this.heldKeys.add(event.key);
        } else {
          this.heldKeys.delete(event.key);
        }
        dispatch(
          target,
          new g.KeyboardEvent(type, {
            key: event.key,
            code: event.code ?? event.key,
            bubbles: true,
            cancelable: true,
            composed: true,
          }),
        );
        continue;
      }
      const target = pointerTarget();
      targets.push(describeElement(target));
      const common = {
        clientX: event.x,
        clientY: event.y,
        screenX: event.x,
        screenY: event.y,
        bubbles: true,
        cancelable: true,
        composed: true,
      };
      if (event.kind === 'wheel') {
        dispatch(
          target,
          new g.WheelEvent('wheel', {
            ...common,
            deltaX: event.deltaX,
            deltaY: event.deltaY,
            deltaMode: 0,
          }),
        );
        continue;
      }
      const button = buttonIndex(event.button);
      const pointer = {
        ...common,
        pointerId: 1,
        pointerType: 'mouse',
        isPrimary: true,
        button,
      };
      const send = (
        pointerType: string,
        mouseType: string | null,
        b: number,
      ) => {
        dispatch(
          target,
          new g.PointerEvent(pointerType, { ...pointer, buttons: b }),
        );
        if (mouseType) {
          dispatch(
            target,
            new g.MouseEvent(mouseType, { ...common, button, buttons: b }),
          );
        }
      };
      if (event.kind === 'click') {
        buttons |= 1 << button;
        send('pointerdown', 'mousedown', buttons);
        buttons &= ~(1 << button);
        send('pointerup', 'mouseup', buttons);
        dispatch(
          target,
          new g.MouseEvent(button === 2 ? 'contextmenu' : 'click', {
            ...common,
            button,
            buttons,
          }),
        );
      } else if (event.type === 'move') {
        send('pointermove', 'mousemove', buttons);
      } else if (event.type === 'down') {
        buttons |= 1 << button;
        send('pointerdown', 'mousedown', buttons);
      } else {
        buttons &= ~(1 << button);
        send('pointerup', 'mouseup', buttons);
      }
    }
    this.heldButtons = buttons;
    return { dispatched: events.length, targets };
  }

  /** Keys and mouse buttons held down by `browser interact` (agent time's `clock status`). */
  heldInput(): { keys: string[]; pointer: string[] } {
    const names = ['left', 'middle', 'right'];
    return {
      keys: [...this.heldKeys],
      pointer: names.filter((_, i) => (this.heldButtons & (1 << i)) !== 0),
    };
  }

  // --- snapshot -------------------------------------------------------------------------------------------------

  // --- console enrichment ---------------------------------------------------------------------------------------

  /**
   * The inspector's view of a console call from the page realm (`Runtime.consoleAPICalled`): its level, the
   * arguments as values and the call site. Merged into the line the core's formatter just logged.
   */
  enrichConsole(details: {
    type: string;
    args: string[];
    frames: Array<{
      url: string;
      line: number;
      column: number;
      functionName: string;
    }>;
  }): void {
    const pending = this.pendingLog;
    if (!pending) {
      return;
    }
    pending.level = consoleLevel(details.type, pending.level);
    pending.args = details.args;
    const appFrames = details.frames.filter((f) => isPageScriptUrl(f.url));
    const top = appFrames[0];
    if (top) {
      const mapped = this.options.env.sourceMaps.map(
        top.url,
        top.line,
        top.column,
      );
      pending.url = mapped?.url ?? top.url;
      pending.lineNumber = mapped?.line ?? top.line;
      pending.columnNumber = mapped?.column ?? top.column;
    }
    if (
      pending.level === 'trace' ||
      pending.level === 'error' ||
      pending.level === 'warn'
    ) {
      pending.stack = appFrames
        .slice(0, 20)
        .map((f) => {
          const mapped = this.options.env.sourceMaps.map(
            f.url,
            f.line,
            f.column,
          );
          const where = mapped
            ? `${mapped.url}:${mapped.line}:${mapped.column}`
            : `${f.url}:${f.line}:${f.column}`;
          return `    at ${f.functionName || '<anonymous>'} (${where})`;
        })
        .join('\n');
    }
    this.flushLog();
  }

  // --- internals ------------------------------------------------------------------------------------------------

  private emitLoaded(kind: 'load' | 'reload'): void {
    this.options.emit('navigation', {
      kind,
      url: this.options.env.redact(this.url),
      generation: this.generation,
      timestamp: Date.now(),
    });
  }

  /**
   * Fetches the document and builds its realm (preludes, init scripts): no page code runs. Resolves with the step
   * that runs the page load (scripts, DOMContentLoaded, load), or null when a newer navigation replaced this one.
   */
  private async prepareDocument(
    url: string,
  ): Promise<(() => Promise<void>) | null> {
    const { env, emit } = this.options;
    this.generation++;
    this.url = url;
    this.state = 'loading';
    const generation = this.generation;
    let documentSource: string;
    try {
      const fetchDocument = () =>
        env.http.fetchBytes(url, {
          headers: [
            ['accept', 'text/html,application/xhtml+xml,*/*;q=0.8'],
            ['sec-fetch-dest', 'document'],
            ['sec-fetch-mode', 'navigate'],
            // The dev plugin serves the Node runtime's documents from its transformed-HTML cache (with an ETag).
            ['user-agent', USER_AGENT],
          ],
        });
      const { head, bytes } = this.agentClock
        ? await new Promise<Awaited<ReturnType<typeof fetchDocument>>>(
            (resolve, reject) => {
              // Agent time: the document is an op like any other load (delivered at a settle).
              const op = this.agentClock.ops.begin('document', (fn) => fn());
              fetchDocument().then(
                (r) => {
                  op.push(() => resolve(r));
                  op.finish();
                },
                (e) => {
                  op.push(() => reject(e));
                  op.finish();
                },
              );
            },
          )
        : await fetchDocument();
      if (head.status !== 200) {
        throw new Error(`HTTP ${head.status} ${head.statusText}`);
      }
      documentSource = bytes.toString('utf8');
      this.url = head.url;
    } catch (error) {
      this.state = 'crashed';
      const failure = error instanceof Error ? error.message : String(error);
      emit('requestfailed', {
        url,
        method: 'GET',
        failure,
        resourceType: 'document',
        realm: 'page',
        timestamp: Date.now(),
      });
      throw Object.assign(
        new Error(`Navigation to ${url} failed: ${failure}`),
        { code: 'navigation_failed' },
      );
    }
    if (generation !== this.generation) {
      return null;
    }

    const realm = new Realm({
      kind: 'page',
      label: 'page',
      contextName: this.contextName,
      url: this.url,
      origin: env.origin,
      documentSource,
      bootstrap: env.bootstrap,
      preludes: env.preludes,
      addon: env.addon,
      modules: PAGE_MODULES,
      http: env.http,
      sourceMaps: env.sourceMaps,
      inspectorSessions: () => this.options.inspectorSessions(),
      time: this.agentClock.realmTime('page', 0),
      events: {
        log: (level, text) => this.log(levelName(level), text),
        error: (error, errorKind) =>
          void this.pageError(error, errorKind, 'page'),
        requestFailed: (failedUrl, method, failure, type) => {
          const status = /^HTTP (\d{3}) ?(.*)$/.exec(failure);
          if (status) {
            if (status[1] === '504' && /outdated optimize dep/i.test(failure)) {
              this.session.onOutdatedOptimizeDep();
            }
            this.httpError(failedUrl, Number(status[1]), status[2] ?? '');
          } else {
            this.requestFailed(failedUrl, method, failure, type);
          }
        },
        // Frames run only in the session's advances.
        frameRequested: () => {},
        // Host long-task entries are not delivered (they would depend on the host's speed).
        longTask: () => {},
      },
      hostNatives: (r) => this.hostNatives(r),
    });
    this.realm = realm;
    this.entryModuleFailed = false;
    try {
      realm.boot();
      this.installHostOverrides(realm);
      gateNativeCompletions(realm, (node, contextTime, timeMs) =>
        this.session.onAudioStart(node, contextTime, timeMs),
      );
      realm.runClassic(
        WEBGL_AGENT_SOURCE,
        'iwn-runtime:///node/webgl-agent.js',
      );
      for (const [index, script] of this.options.initScripts.entries()) {
        realm.runClassic(script, `iwn-runtime:///init/${index}.js`);
      }
    } catch (error) {
      this.state = 'crashed';
      await this.pageError(error, 'exception', 'page');
      throw Object.assign(
        new Error(`The page realm failed to start: ${describeError(error)}`),
        { code: 'realm_boot_failed' },
      );
    }
    return async () => {
      await this.runDocumentScripts(realm);
      if (realm.closed) {
        return;
      }
      realm.documentReady('interactive');
      realm.documentReady('complete');
      this.state = 'complete';
      this.emitLoaded('load');
    };
  }

  /** The document's scripts: classic ones in order, then modules in order (MOD-1), as the APK core runs them. */
  private async runDocumentScripts(realm: Realm): Promise<void> {
    const g = realm.global as Record<string, any>;
    const scripts: Array<{
      module: boolean;
      classic: boolean;
      src: string;
      text: string;
      line: number;
    }> =
      realm.call(() =>
        [...g.document.querySelectorAll('script')].map((s: any) => {
          const type = String(s.getAttribute('type') ?? '')
            .trim()
            .toLowerCase();
          const module = type === 'module';
          const classic =
            !module &&
            (type === '' ||
              /^(text|application)\/(java|ecma)script$/.test(type)) &&
            !s.hasAttribute('nomodule');
          return {
            module,
            classic,
            src: s.hasAttribute('src') ? String(s.src) : '',
            text: String(s.textContent ?? ''),
            line: 0,
          };
        }),
      ) ?? [];
    for (const script of scripts.filter((s) => s.classic)) {
      if (realm.closed) {
        return;
      }
      try {
        if (script.src) {
          if (realm.time.ops.agent) {
            await realm.loadClassic(script.src);
          } else {
            const source = await realm.fetchScriptSource(script.src);
            realm.call(() => realm.runClassic(source, script.src));
          }
        } else {
          realm.call(() => realm.runClassic(script.text, this.url));
        }
      } catch (error) {
        await this.pageError(error, 'exception', 'page');
      }
    }
    let inline = 0;
    for (const script of scripts.filter((s) => s.module)) {
      if (realm.closed) {
        return;
      }
      const moduleUrl =
        script.src || `${this.url.split('#')[0]}#inline-module-${++inline}`;
      try {
        await realm.importModule(
          moduleUrl,
          script.src ? undefined : script.text,
        );
      } catch (error) {
        if (realm.closed) {
          return;
        }
        this.entryModuleFailed = true;
        await this.pageError(
          error,
          'exception',
          'page',
          `entry module ${moduleUrl} failed: `,
        );
      }
    }
  }

  private hostNatives(realm: Realm): Record<string, unknown> {
    const { env, emit, workerConfig } = this.options;
    const clock = this.agentClock;
    const agentWorkers = {
      seed: clock.seed,
      dateBaseMs: clock.dateBaseMs,
      counters: this.counters.buffer,
    };
    const workers = createWorkersNatives({
      realm,
      origin: env.origin,
      agent: {
        counters: this.counters,
        realmIndex: 0,
        now: () => clock.timeMs,
        stallAt: (since: number) => this.session.workerStallAt(since),
        notes: clock.notes,
      },
      spawn: (spec, insidePort) =>
        spawnWorkerThread(spec, insidePort, {
          ...workerConfig,
          agent: { ...agentWorkers, startMs: clock.timeMs },
        }),
      onControl: (spec, message) => this.workerControl(spec, message),
      onLifecycle: (phase, spec) =>
        emit('worker', {
          phase,
          id: spec.id,
          url: displayUrl(env.redact(spec.url)),
          name: spec.name,
          timestamp: Date.now(),
        }),
    });
    this.liveWorkers = workers.liveWorkers;
    this.workersNatives = workers;
    const store = this.sessionStore;
    const session = this.session;
    return {
      net: createNetNatives({
        realm,
        http: env.http,
        origin: env.origin,
        onRequestFailed: (url, method, failure, type) =>
          this.requestFailed(url, method, failure, type),
        onHttpError: (url, status, statusText) => {
          if (status === 504 && /outdated optimize dep/i.test(statusText)) {
            session.onOutdatedOptimizeDep();
          }
          this.httpError(url, status, statusText);
        },
        socketHooks: (url: URL, protocols: string[]) =>
          session.socketHooks(url, protocols),
        responseDate: () =>
          new Date(clock.dateBaseMs + clock.timeMs).toUTCString(),
      }),
      workers: workers.natives,
      crypto: cryptoNatives(clock.cryptoStream('page', 0)),
      device: deviceNatives(true),
      config: {
        url: this.url,
        scope: 'window',
        viewport: { ...this.options.viewport },
        userAgent: 'chrome',
        permissions: { granted: ['xr-spatial-tracking'] },
        // What headless desktop Chromium reports (the preludes default to the headset's dark fullscreen).
        media: { 'prefers-color-scheme': 'light', 'display-mode': 'browser' },
      },
      app: {
        // A navigation is a stop the parent acts on (a fresh child per page load).
        reload: () => session.onNavigate(this.url, 'reload'),
        navigate: (target: string) => {
          const url = new URL(target, this.url);
          if (!env.http.isDevServer(url)) {
            // The page stays: another site would otherwise load as this runtime's page.
            this.siteSkipped(skippedSite(url), 'page');
            return;
          }
          session.onNavigate(String(url), 'navigate');
        },
      },
      nodeHost: {
        dialog: (
          type: 'alert' | 'confirm' | 'prompt' | 'beforeunload',
          message: string,
        ) =>
          emit('dialog', {
            type,
            message: env.redact(message),
            timestamp: Date.now(),
          }),
        popup: (url: string) =>
          emit('popup', { url: env.redact(url), timestamp: Date.now() }),
      },
      storageSession: {
        open: () => [...store].flat(),
        set: (k: string, v: string) => void store.set(k, v),
        remove: (k: string) => void store.delete(k),
        clear: () => store.clear(),
      },
    };
  }

  /**
   * Host behaviour a desktop browser has and the APK does not: dialogs are reported and dismissed (Playwright's
   * default), window.open is reported as a popup, and sessionStorage outlives a reload (one tab).
   */
  private installHostOverrides(realm: Realm): void {
    const natives = realm.natives as Record<string, any>;
    const storage = natives.storage as Record<string, unknown> | undefined;
    const session = natives.storageSession as Record<
      string,
      (...a: never[]) => unknown
    >;
    if (storage) {
      storage.sessionOpen = () =>
        (realm.global.Array as ArrayConstructor).from(
          session.open!() as string[],
        );
      storage.sessionSet = session.set;
      storage.sessionRemove = session.remove;
      storage.sessionClear = session.clear;
    }
    realm.runClassic(
      `(() => {
        const host = globalThis.__iwn.nodeHost;
        const define = (name, fn) => Object.defineProperty(globalThis, name, { value: fn, writable: true, configurable: true });
        define('alert', function alert(message) { host.dialog('alert', message === undefined ? '' : String(message)); });
        define('confirm', function confirm(message) { host.dialog('confirm', message === undefined ? '' : String(message)); return false; });
        define('prompt', function prompt(message) { host.dialog('prompt', message === undefined ? '' : String(message)); return null; });
        define('open', function open(url) { host.popup(url === undefined ? 'about:blank' : String(new URL(String(url), location.href))); return null; });
      })();`,
      'iwn-runtime:///node/host-overrides.js',
    );
    realm.runClassic(XR_RAY_SOURCE, 'iwn-runtime:///node/xr-ray.js');
    realm.runClassic(
      PERFORMANCE_OBSERVER_SOURCE,
      'iwn-runtime:///node/performance-observer.js',
    );
  }

  /**
   * A network-level failure, reported as Chromium does: a `requestfailed` event with Chrome's net error name (the
   * Node error in parentheses) and the console error "Failed to load resource: net::ERR_…".
   */
  private requestFailed(
    url: string,
    method: string,
    failure: string,
    type: RuntimeEvents['requestfailed']['resourceType'],
  ): void {
    if (isSkippedSite(failure)) {
      this.siteSkipped(failure, 'page');
      return;
    }
    const { env, emit } = this.options;
    const net = chromeNetError(failure);
    // Counted in the advance's logs as `browser logs` lists it: the failed request and the console error.
    this.session.onLog(
      'error',
      env.redact(`${method} ${url}: ${net} (${failure})`),
      'page',
    );
    emit('requestfailed', {
      url: env.redact(url),
      method,
      failure: env.redact(`${net} (${failure})`),
      resourceType: type,
      realm: 'page',
      timestamp: Date.now(),
    });
    this.consoleError(`Failed to load resource: ${net}`, url);
  }

  /** Sites this page (or a worker of it) was already told about. */
  private readonly skippedSites = new Set<string>();

  /** The app asked for something that is not on the dev server: one warning per site, and the app goes on. */
  private siteSkipped(text: string, realm: string): void {
    if (this.skippedSites.has(text)) {
      return;
    }
    this.skippedSites.add(text);
    this.session.onLog('warn', text, realm);
    this.options.emit('console', {
      level: 'warn',
      text,
      args: [JSON.stringify(text)],
      realm,
      timestamp: Date.now(),
    });
  }

  /** An HTTP error status: Chromium fires no requestfailed for it, only the console error. */
  private httpError(url: string, status: number, statusText: string): void {
    this.consoleError(
      `Failed to load resource: the server responded with a status of ${status}${statusText ? ` (${statusText})` : ''}`,
      url,
    );
  }

  private consoleError(text: string, url: string): void {
    const { env, emit } = this.options;
    this.session.onLog('error', env.redact(text), 'page');
    emit('console', {
      level: 'error',
      text: env.redact(text),
      args: [JSON.stringify(env.redact(text))],
      url: env.redact(url),
      realm: 'page',
      timestamp: Date.now(),
    });
  }

  /** Delivers a host-measured entry (long task, event timing) to the page's PerformanceObservers. */
  private queuePerformanceEntry(
    type: 'longtask' | 'event',
    name: string,
    startTime: number,
    duration: number,
  ): void {
    const realm = this.realm;
    const queue = (
      realm?.natives.nodeHost as
        | { queuePerformanceEntry?: (...a: unknown[]) => void }
        | undefined
    )?.queuePerformanceEntry;
    if (!realm || realm.closed || typeof queue !== 'function') {
      return;
    }
    realm.call(() => queue(type, name, startTime, duration));
  }

  private teardown(): void {
    const realm = this.realm;
    if (!realm) {
      return;
    }
    this.realm = null;
    this.flushLog();
    realm.close();
  }

  /**
   * Agent time: one animation frame at virtual time `now` (the session settles around it). Waits for earlier frames'
   * GL work first, so frames never pile up in the rasterizer. Returns the pixels read inside the frame, before it is
   * presented, when `capture` is set (the app was asked to draw it); pages without IWSDK draw every frame, and
   * their pixels are kept for the end-of-advance image.
   */
  runAgentFrame(
    now: number,
    frame: number,
    capture: boolean,
  ): { width: number; height: number; rgba: Uint8Array } | null {
    const realm = this.realm;
    if (!realm || realm.closed) {
      return null;
    }
    this.waitForEarlierFrames();
    let pixels: { width: number; height: number; rgba: Uint8Array } | null =
      null;
    const noFramework = this.mcpRuntime() == null;
    realm.task(() => {
      realm.runAnimationFrame(now);
      if ((capture || noFramework) && !realm.closed) {
        try {
          pixels = this.readPixels(realm);
        } catch {
          pixels = null;
        }
      }
      if (!realm.closed) {
        const webgl = realm.global.__iwnWebGL as
          | { afterAnimationFrame?: () => void; fenceFrame?: () => void }
          | undefined;
        realm.call(() => {
          webgl?.afterAnimationFrame?.();
          webgl?.fenceFrame?.();
        });
      }
    });
    void frame;
    if (noFramework) {
      this.lastFramePixels = pixels;
      return capture ? pixels : null;
    }
    return pixels;
  }

  /**
   * Agent time: the image of the frame the page is frozen at. IWSDK draws on demand, so the session's last frame
   * may not have been drawn: the app's clock redraws the frozen state (as its render step would, render callbacks
   * included), and with `read` the pixels are read right away. `drawn` says whether the app drew. Pages without
   * IWSDK drew it; their in-frame read is used (nothing is drawn).
   */
  drawAndRead(
    frame: number,
    read = true,
  ): {
    drawn: boolean;
    pixels: { width: number; height: number; rgba: Uint8Array } | null;
  } {
    const realm = this.realm;
    if (!realm || realm.closed) {
      return { drawn: false, pixels: null };
    }
    void frame;
    const mcp = this.mcpRuntime() as
      | (PageMcpRuntime & { clock?: { redraw?: () => boolean } })
      | null;
    const redraw = mcp?.clock?.redraw;
    if (!mcp || typeof redraw !== 'function') {
      return { drawn: false, pixels: read ? this.lastFramePixels : null };
    }
    this.waitForEarlierFrames();
    let drawn = false;
    let pixels: { width: number; height: number; rgba: Uint8Array } | null =
      null;
    realm.task(() => {
      drawn = realm.call(() => redraw.call(mcp.clock)) === true;
      if (drawn && read) {
        pixels = this.readPixels(realm);
      }
    });
    return { drawn, pixels };
  }

  /** Blocking variant for stepped frames (run back to back on request): bounded, outside task accounting. */
  private waitForEarlierFrames(): void {
    const webgl = this.webglHost();
    try {
      webgl?.waitForFrames?.(MAX_FRAMES_IN_FLIGHT, 30_000);
    } catch {
      // the realm is going away
    }
  }

  private webglHost():
    | {
        framesDone?: (maxInFlight: number) => boolean;
        waitForFrames?: (maxInFlight: number, timeoutMs: number) => number;
      }
    | undefined {
    const realm = this.realm;
    if (!realm || realm.closed) {
      return undefined;
    }
    return realm.global.__iwnWebGL as never;
  }

  /**
   * The page's pixels as a browser composites them, read inside the frame: the app canvas with every other
   * connected canvas stacked by z-index and document order (IWER's DevUI and visibility-mask canvases in an
   * immersive session). Node has no CSS layout, so each canvas is placed at the viewport origin at its own size;
   * anything that is not a canvas is not drawn.
   */
  private readPixels(
    realm: Realm,
  ): { width: number; height: number; rgba: Uint8Array } | null {
    const main = this.mainCanvas();
    if (!main) {
      return null;
    }
    const width = Number(main.width) || this.options.viewport.width;
    const height = Number(main.height) || this.options.viewport.height;
    const out = new Uint8Array(width * height * 4);
    // Host work, not page work: a browser's screenshot is no page task.
    realm.hostWork(() => {
      for (const canvas of this.canvasLayers(main)) {
        const layer = realm.call(() => readCanvas(realm, canvas));
        if (layer) {
          blendOver(out, width, height, layer);
        }
      }
    });
    return { width, height, rgba: out };
  }

  /** Canvases to composite, bottom first, ordered by z-index then DOM order (the main canvas among them). */
  private canvasLayers(main: any): any[] {
    const g = this.realm!.global as Record<string, any>;
    const z = (c: any) =>
      Number.parseInt(String(c.style?.zIndex ?? ''), 10) || 0;
    const visible = (c: any) =>
      c === main ||
      (c.isConnected !== false &&
        c.style?.display !== 'none' &&
        c.style?.visibility !== 'hidden');
    return ([...g.document.querySelectorAll('canvas')] as any[])
      .filter(
        (c) =>
          visible(c) && (c === main || c.__iwnWebGLContext || hasContext2d(c)),
      )
      .map((canvas, order) => ({ canvas, order }))
      .sort((a, b) => z(a.canvas) - z(b.canvas) || a.order - b.order)
      .map(({ canvas }) => canvas);
  }

  private mainCanvas(): any {
    const g = this.realm?.global as Record<string, any> | undefined;
    if (!g?.document) {
      return null;
    }
    // In an immersive session the app draws into its XR base layer's canvas.
    const xrCanvas = (g.IWER_DEVICE as any)?.activeSession?.renderState
      ?.baseLayer?.context?.canvas;
    if (xrCanvas?.__iwnWebGLContext) {
      return xrCanvas;
    }
    const canvases = [...g.document.querySelectorAll('canvas')] as any[];
    const withGl = canvases.filter((c) => c.__iwnWebGLContext);
    const pick = (list: any[]) =>
      list.sort((a, b) => b.width * b.height - a.width * a.height)[0] ?? null;
    return pick(withGl) ?? pick(canvases);
  }

  mcpRuntime(): PageMcpRuntime | null {
    const runtime = this.realm?.global.FRAMEWORK_MCP_RUNTIME as
      | PageMcpRuntime
      | undefined;
    return runtime ?? null;
  }

  private title(): string {
    try {
      return String(
        (this.realm?.global as Record<string, any> | undefined)?.document
          ?.title ?? '',
      );
    } catch {
      return '';
    }
  }

  private log(level: ConsoleLevel, text: string): void {
    const skipped = skippedByPrelude(text);
    if (skipped) {
      this.siteSkipped(skipped, 'page');
      return;
    }
    // A stack printed into the text names the app's sources, as `browser logs` does.
    this.session.onLog(level, this.mapPrintedStack(text), 'page');
    this.flushLog();
    this.pendingLog = { level, text };
    // The inspector event for the same call (enrichConsole) arrives synchronously right after this, while a
    // session is attached; otherwise the line goes out on its own at the end of this turn.
    this.pendingLogFlush = setImmediate(() => this.flushLog());
  }

  private flushLog(): void {
    if (this.pendingLogFlush) {
      clearImmediate(this.pendingLogFlush);
      this.pendingLogFlush = null;
    }
    const log = this.pendingLog;
    if (!log) {
      return;
    }
    this.pendingLog = null;
    const { env, emit } = this.options;
    if (/\[vite\].*(hot updated|full reload|hmr update)/i.test(log.text)) {
      emit('navigation', {
        kind: 'hmr',
        url: env.redact(this.url),
        generation: this.generation,
        detail: env.redact(log.text),
        timestamp: Date.now(),
      });
    }
    // Stacks printed into the text (e.g. the "[unhandledrejection] …" copy of a rejection) name the app's sources,
    // as the pageerror for the same event does.
    const mapped = (value: string) => this.mapPrintedStack(value);
    emit('console', {
      level: log.level,
      text: env.redact(mapped(log.text)),
      args: (log.args ?? [log.text]).map((a) => env.redact(mapped(a))),
      ...(log.url
        ? {
            url: env.redact(log.url),
            lineNumber: log.lineNumber,
            columnNumber: log.columnNumber,
          }
        : {}),
      ...(log.stack ? { stack: env.redact(log.stack) } : {}),
      realm: 'page',
      timestamp: Date.now(),
    });
  }

  /** `value` with the stack frames printed in it source-mapped (maps the runtime already has; no fetch). */
  private mapPrintedStack(value: string): string {
    return value.includes('\n    at ')
      ? this.options.env.sourceMaps.mapStack(value)
      : value;
  }

  private async pageError(
    error: unknown,
    kind: 'exception' | 'unhandledrejection',
    realm: string,
    prefix = '',
  ): Promise<void> {
    // The error belongs to the frame it happened in (conditions, the report), so it is recorded now, mapped with the
    // source maps the runtime has (Vite inlines them); an external map that must be fetched first maps it once
    // describeError has it (if the report hasn't gone yet).
    const e = error as {
      name?: unknown;
      message?: unknown;
      stack?: unknown;
    } | null;
    const isError = e !== null && typeof e === 'object' && 'message' in e;
    const entry: ClockError | null = this.session.onError(
      isError && typeof e.name === 'string' ? e.name : 'Error',
      prefix + (isError ? String(e.message) : String(error)),
      isError && typeof e.stack === 'string'
        ? this.options.env.sourceMaps.mapStack(e.stack)
        : '',
      realm,
    );
    const described = await this.options.env.describeError(error);
    if (entry && entry.stack) {
      entry.stack = described.stack;
    }
    this.options.emit('pageerror', {
      name: described.name,
      message: prefix + described.message,
      stack: described.stack,
      kind,
      realm,
      timestamp: Date.now(),
    });
  }

  private workerControl(spec: WorkerSpec, message: WorkerControlMessage): void {
    const { emit, env } = this.options;
    switch (message.kind) {
      case 'log': {
        const skipped = skippedByPrelude(message.text);
        if (skipped) {
          this.siteSkipped(skipped, message.label);
          break;
        }
        this.session.onLog(
          levelName(message.level),
          message.text,
          message.label,
        );
        emit('console', {
          level: levelName(message.level),
          text: env.redact(message.text),
          args: [env.redact(message.text)],
          realm: message.label,
          timestamp: Date.now(),
        });
        break;
      }
      case 'pageerror':
        this.session.onError(
          message.name,
          message.message,
          message.stack,
          message.label,
        );
        emit('pageerror', {
          name: message.name,
          message: message.message,
          stack: message.stack,
          kind: message.rejection ? 'unhandledrejection' : 'exception',
          realm: message.label,
          timestamp: Date.now(),
        });
        break;
      case 'requestfailed':
        if (isSkippedSite(message.failure)) {
          this.siteSkipped(message.failure, message.label);
          break;
        }
        this.session.onLog(
          'error',
          `${message.method} ${message.url}: ${message.failure}`,
          message.label,
        );
        emit('requestfailed', {
          url: message.url,
          method: message.method,
          failure: message.failure,
          resourceType: message.type,
          realm: message.label,
          timestamp: Date.now(),
        });
        break;
      case 'nested':
        emit('worker', {
          phase: message.event,
          id: message.id,
          url: displayUrl(message.url),
          name: message.name,
          timestamp: Date.now(),
        });
        break;
      default:
        void spec;
    }
  }
}

/**
 * XRRay (WebXR Hit Test): Chromium has it natively, and IWER's emulation relies on the browser's (it installs its own
 * only in host mode). A page building a ray for requestHitTestSource needs it here too. Spec behaviour: origin and
 * direction (normalized, w = 0) as DOMPointReadOnly, and `matrix` mapping the ray (0,0,0)→(0,0,-1) onto this one.
 */
const XR_RAY_SOURCE = `(() => {
  if (typeof globalThis.XRRay === 'function' || typeof globalThis.DOMPointReadOnly !== 'function') return;
  const P = globalThis.DOMPointReadOnly;
  class XRRay {
    #origin; #direction; #matrix = null;
    constructor(origin = {}, direction = {}) {
      if (origin && typeof origin === 'object' && 'position' in origin && 'orientation' in origin) {
        const t = origin, q = t.orientation, p = t.position;
        const rotate = (x, y, z) => {
          const ix = q.w * x + q.y * z - q.z * y, iy = q.w * y + q.z * x - q.x * z, iz = q.w * z + q.x * y - q.y * x, iw = -q.x * x - q.y * y - q.z * z;
          return [ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y, iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z, iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x];
        };
        const d = rotate(0, 0, -1);
        origin = { x: p.x, y: p.y, z: p.z, w: 1 };
        direction = { x: d[0], y: d[1], z: d[2], w: 0 };
      }
      const dx = direction.x ?? 0, dy = direction.y ?? 0, dz = direction.z ?? -1;
      if ((direction.w ?? 0) !== 0) throw new TypeError("Failed to construct 'XRRay': direction's w component must be 0.");
      const len = Math.hypot(dx, dy, dz);
      if (len === 0) throw new TypeError("Failed to construct 'XRRay': direction must not be a zero vector.");
      if ((origin.w ?? 1) !== 1) throw new TypeError("Failed to construct 'XRRay': origin's w component must be 1.");
      this.#origin = new P(origin.x ?? 0, origin.y ?? 0, origin.z ?? 0, 1);
      this.#direction = new P(dx / len, dy / len, dz / len, 0);
    }
    get origin() { return this.#origin; }
    get direction() { return this.#direction; }
    get matrix() {
      if (this.#matrix) return this.#matrix;
      // Rotation taking (0,0,-1) to the direction (axis-angle), then translation to the origin; column-major.
      const d = this.#direction, o = this.#origin;
      const fx = 0, fy = 0, fz = -1;
      const cos = fx * d.x + fy * d.y + fz * d.z;
      let ax = fy * d.z - fz * d.y, ay = fz * d.x - fx * d.z, az = fx * d.y - fy * d.x;
      const sin = Math.hypot(ax, ay, az);
      let m;
      if (sin < 1e-9) {
        m = cos > 0 ? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] : [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0];
      } else {
        ax /= sin; ay /= sin; az /= sin;
        const t = 1 - cos;
        m = [
          t * ax * ax + cos, t * ax * ay + sin * az, t * ax * az - sin * ay, 0,
          t * ax * ay - sin * az, t * ay * ay + cos, t * ay * az + sin * ax, 0,
          t * ax * az + sin * ay, t * ay * az - sin * ax, t * az * az + cos, 0,
        ];
      }
      this.#matrix = new Float32Array([...m, o.x, o.y, o.z, 1]);
      return this.#matrix;
    }
    get [Symbol.toStringTag]() { return 'XRRay'; }
  }
  Object.defineProperty(globalThis, 'XRRay', { value: XRRay, writable: true, configurable: true });
})();`;

/**
 * PerformanceObserver for the page realm (the preludes have none): 'longtask' and 'event' entries come from the
 * host's task and input timing, 'mark' and 'measure' from the page's own performance.mark/measure. Delivery is
 * batched in a task, as in a browser.
 */
const PERFORMANCE_OBSERVER_SOURCE = `(() => {
  if (typeof globalThis.PerformanceObserver === 'function') return;
  const SUPPORTED = Object.freeze(['event', 'longtask', 'mark', 'measure']);
  const observers = new Set();
  const define = (name, value) => Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
  class PerformanceObserverEntryList {
    #entries;
    constructor(entries) { this.#entries = entries; }
    getEntries() { return this.#entries.slice(); }
    getEntriesByType(type) { return this.#entries.filter((e) => e.entryType === type); }
    getEntriesByName(name, type) { return this.#entries.filter((e) => e.name === name && (type === undefined || e.entryType === type)); }
  }
  class PerformanceObserver {
    #callback; #types = new Set(); #buffer = []; #threshold = 104; #scheduled = false;
    constructor(callback) {
      if (typeof callback !== 'function') throw new TypeError("Failed to construct 'PerformanceObserver': The callback provided as parameter 1 is not a function.");
      this.#callback = callback;
    }
    static get supportedEntryTypes() { return SUPPORTED; }
    observe(options = {}) {
      const types = options.entryTypes ?? (options.type !== undefined ? [options.type] : []);
      for (const type of types) if (SUPPORTED.includes(type)) this.#types.add(type);
      if (typeof options.durationThreshold === 'number') this.#threshold = Math.max(16, options.durationThreshold);
      observers.add(this);
      if (options.buffered) for (const e of performance.getEntries()) this.queue(e);
    }
    disconnect() { observers.delete(this); this.#buffer = []; }
    takeRecords() { const records = this.#buffer; this.#buffer = []; return records; }
    queue(entry) {
      if (!this.#types.has(entry.entryType)) return;
      if (entry.entryType === 'event' && entry.duration < this.#threshold) return;
      this.#buffer.push(entry);
      if (this.#scheduled) return;
      this.#scheduled = true;
      setTimeout(() => {
        this.#scheduled = false;
        if (this.#buffer.length === 0) return;
        this.#callback.call(this, new PerformanceObserverEntryList(this.takeRecords()), this);
      }, 0);
    }
  }
  const queue = (entry) => { for (const observer of observers) observer.queue(entry); };
  const entry = (entryType, name, startTime, duration) => ({
    name, entryType, startTime, duration,
    ...(entryType === 'longtask' ? { attribution: [] } : {}),
    ...(entryType === 'event' ? { processingStart: startTime, processingEnd: startTime + duration, cancelable: true } : {}),
    toJSON() { return { name, entryType, startTime, duration }; },
  });
  for (const method of ['mark', 'measure']) {
    const original = performance[method];
    if (typeof original !== 'function') continue;
    performance[method] = function (...args) { const result = original.apply(this, args); if (result) queue(result); return result; };
  }
  define('PerformanceObserver', PerformanceObserver);
  define('PerformanceObserverEntryList', PerformanceObserverEntryList);
  Object.defineProperty(globalThis.__iwn.nodeHost, 'queuePerformanceEntry', {
    value: (type, name, startTime, duration) => queue(entry(type, name, startTime, duration)),
  });
})();`;

/** A 2D context that exists already (never creates one: getContext('2d') would claim the canvas). */
function hasContext2d(canvas: any): boolean {
  const symbols = Object.getOwnPropertySymbols(canvas);
  return symbols.some((sym) =>
    /canvas2d|context2d/i.test(String(sym.description)),
  );
}

/**
 * One canvas's pixels, top row first: a WebGL canvas's default framebuffer (as drawn this frame, premultiplied
 * unless the context says otherwise), or a 2D canvas's backing store (straight alpha).
 */
function readCanvas(
  realm: Realm,
  canvas: any,
): {
  width: number;
  height: number;
  rgba: Uint8Array;
  premultiplied: boolean;
} | null {
  const gl = canvas.__iwnWebGLContext;
  if (gl) {
    const width = gl.drawingBufferWidth as number;
    const height = gl.drawingBufferHeight as number;
    const raw = new realm.Uint8Array(width * height * 4);
    const previous = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    const previousRead = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, raw);
    gl.bindFramebuffer(gl.FRAMEBUFFER, previous);
    if (previousRead !== previous) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, previousRead);
    }
    const rgba = new Uint8Array(width * height * 4);
    const row = width * 4;
    for (let y = 0; y < height; y++) {
      rgba.set(
        raw.subarray((height - 1 - y) * row, (height - y) * row),
        y * row,
      );
    }
    const premultiplied =
      gl.getContextAttributes?.()?.premultipliedAlpha !== false;
    return { width, height, rgba, premultiplied };
  }
  if (!canvas.width || !canvas.height) {
    return null;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return {
    width: data.width,
    height: data.height,
    rgba: new Uint8Array(data.data),
    premultiplied: false,
  };
}

/** Source-over of `layer` (placed at the origin, clipped) onto the premultiplied `out`. */
function blendOver(
  out: Uint8Array,
  width: number,
  height: number,
  layer: {
    width: number;
    height: number;
    rgba: Uint8Array;
    premultiplied: boolean;
  },
): void {
  const w = Math.min(width, layer.width);
  const h = Math.min(height, layer.height);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const s = (y * layer.width + x) * 4;
      const d = (y * width + x) * 4;
      const alpha = layer.rgba[s + 3]!;
      if (alpha === 0) {
        continue;
      }
      const a = alpha / 255;
      const k = layer.premultiplied ? 1 : a;
      for (let c = 0; c < 3; c++) {
        out[d + c] = Math.min(
          255,
          Math.round(layer.rgba[s + c]! * k + out[d + c]! * (1 - a)),
        );
      }
      out[d + 3] = Math.min(255, Math.round(alpha + out[d + 3]! * (1 - a)));
    }
  }
}

/** Chromium's net error name for a Node network error message. */
export function chromeNetError(failure: string): string {
  if (/ENOTFOUND|EAI_AGAIN/.test(failure)) {
    return 'net::ERR_NAME_NOT_RESOLVED';
  }
  if (/ECONNREFUSED/.test(failure)) {
    return 'net::ERR_CONNECTION_REFUSED';
  }
  if (/ECONNRESET|socket hang up/.test(failure)) {
    return 'net::ERR_CONNECTION_RESET';
  }
  if (/ETIMEDOUT|timed out/.test(failure)) {
    return 'net::ERR_TIMED_OUT';
  }
  if (/abort/i.test(failure)) {
    return 'net::ERR_ABORTED';
  }
  if (/certificate|CERT_|self.signed/i.test(failure)) {
    return 'net::ERR_CERT_AUTHORITY_INVALID';
  }
  return 'net::ERR_FAILED';
}

function spawnWorkerThread(
  spec: WorkerSpec,
  insidePort: MessagePort,
  config: WorkerThreadConfig,
): Worker {
  return new Worker(new URL('./worker-main.js', import.meta.url), {
    workerData: { spec, config, insidePort },
    transferList: [insidePort],
    name: spec.label,
    stdout: false,
    stderr: false,
  });
}

function consoleLevel(type: string, fallback: ConsoleLevel): ConsoleLevel {
  switch (type) {
    case 'log':
      return 'log';
    case 'info':
      return 'info';
    case 'warning':
      return 'warn';
    case 'error':
    case 'assert':
      return 'error';
    case 'debug':
      return 'debug';
    case 'trace':
      return 'trace';
    default:
      return fallback;
  }
}

function describeElement(element: any): string | null {
  if (!element || typeof element !== 'object') {
    return null;
  }
  if (!element.localName) {
    return element.nodeName ? String(element.nodeName).toLowerCase() : 'window';
  }
  let out = String(element.localName);
  if (element.id) {
    out += `#${element.id}`;
  }
  if (element.classList?.length) {
    out += `.${[...element.classList].join('.')}`;
  }
  return out;
}

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  what: string,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(
          Object.assign(new Error(`${what} timed out after ${ms} ms`), {
            code: 'timeout',
          }),
        ),
      ms,
    );
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

/** A value the IPC channel can carry: structured-cloneable as is, else its JSON form (Playwright's rule). */
function toTransferable(value: unknown): unknown {
  try {
    return structuredClone(value);
  } catch {
    try {
      const json = JSON.stringify(value);
      return json === undefined ? undefined : JSON.parse(json);
    } catch {
      return String(value);
    }
  }
}

/** The preludes' own lines about a site they refused (they name a setting of the headset build). */
const PRELUDE_REFUSALS = [
  /\[iwer-native\] network: blocked (\S+): /,
  /\[iwer-native\] navigation to another origin is ignored: (\S+)/,
  /\[iwer-native\] script (\S+) failed to load: .*origin not allowed/,
];

/** Such a line in this runtime's words, or null for any other line. */
function skippedByPrelude(text: string): string | null {
  if (!text.includes('[iwer-native] ')) {
    return null;
  }
  for (const refusal of PRELUDE_REFUSALS) {
    const url = refusal.exec(text)?.[1];
    if (url && URL.canParse(url)) {
      return skippedSite(new URL(url));
    }
  }
  // A script the dev server redirected to another site: the refusal is in the line already.
  const at = text.indexOf(SKIPPED);
  return at >= 0 ? text.slice(at) : null;
}
