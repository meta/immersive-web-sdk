/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * A realm: one `node:vm` context set up the way the @iwer/native APK core sets up a JS context. It holds only V8's
 * built-ins, then
 *   1. the native modules (`@iwer/native-node`'s addon registers gl, image, canvas2d, audio, storage into it),
 *   2. the JS-backed natives the core owns (timers, frames, clock, crypto, net over Node HTTP, workers over
 *      worker_threads; see natives.ts and workers.ts),
 *   3. the core bootstrap and the web platform preludes from `@iwer/native/preludes`, in the APK's order,
 *   4. scripts and ES modules loaded from the dev server over HTTP, exactly as a browser loads them.
 *
 * The page has one realm per navigation (a reload builds a new one); each Worker has its own realm on its own
 * worker_thread.
 */
import fs from 'node:fs';
import vm from 'node:vm';
import type { Op, OpKind, OpSink } from './clock.js';
import type { HttpClient } from './http.js';
import type { SourceMapRegistry } from './source-maps.js';

/** The addon surface the realm uses (`@iwer/native-node`). */
export interface NativeAddon {
  install(global: object, modules: string[]): Record<string, unknown>;
  performMicrotaskCheckpoint(): void;
  stats(): Record<string, number>;
}

/** Core hooks the bootstrap registers (`__iwn.core.setHooks`). */
interface CoreHooks {
  timer(id: number): void;
  frameBegin(now: number): number[];
  frameCallback(handle: number, now: number): void;
  error(
    error: unknown,
    message: string,
    filename: string,
    lineno: number,
    colno: number,
  ): boolean;
  rejection(promise: Promise<unknown>, reason: unknown): boolean;
  rejectionHandled(promise: Promise<unknown>, reason: unknown): void;
  lifecycle(type: string, target: string): void;
  documentReady(phase: 'interactive' | 'complete'): void;
}

export type BlobResolver = (
  url: string,
) => { bytes: Uint8Array; type: string } | null;

/** What a realm reports to its host (page host or worker host). */
export interface RealmEvents {
  log(level: number, text: string): void;
  error(error: unknown, kind: 'exception' | 'unhandledrejection'): void;
  requestFailed(
    url: string,
    method: string,
    failure: string,
    type: 'fetch' | 'script' | 'websocket',
  ): void;
  frameRequested(): void;
  /** A task (one host callback into page code, microtasks included) ran 50 ms or more (Long Tasks API). */
  longTask?(startTime: number, duration: number): void;
}

export interface PreludeSource {
  path: string;
  source: string;
}

export interface RealmOptions {
  kind: 'page' | 'worker';
  /** How logs and errors name this realm: `page`, `worker 1 'physics'`. */
  label: string;
  /** The inspector's name for the context (DevTools' context picker). */
  contextName: string;
  /** The document URL (page) or the worker script URL. */
  url: string;
  origin: string;
  documentSource: string | null;
  bootstrap: PreludeSource;
  preludes: PreludeSource[];
  addon: NativeAddon;
  /** Addon modules to register (page: all; workers: image, canvas2d). */
  modules: string[];
  http: HttpClient;
  sourceMaps: SourceMapRegistry;
  events: RealmEvents;
  /** Natives the host adds (net, workers, app, device, config, storage session) given the new realm. */
  hostNatives(realm: Realm): Record<string, unknown>;
  /** Whether an inspector session should see console calls (the bootstrap forwards to V8's console then). */
  inspectorSessions(): number;
  /** Time and host work: real time when absent (see clock.ts). */
  time: RealmTime;
}

/**
 * Where a realm's clock, timers and asynchronous host work come from. Real time: the host's clock, Node timers,
 * deliveries as they arrive. Agent time (child/agent-clock.ts): a virtual clock, virtual timers, deliveries at
 * settles.
 */
export interface RealmTime {
  readonly ops: OpSink;
  now(): number;
  timeOrigin(): number;
  /** `Date.now()`, `Math.random()` and GC-observer notes for the determinism prelude (agent time only). */
  dateNow?(): number;
  random?(): number;
  /** A GC observer was created; `file` is the script that called its constructor. */
  note?(kind: string, file?: string): void;
  schedule(delayMs: number, fire: () => void): { cancel(): void };
  /** Agent time: `Atomics` waits on the virtual clock (the determinism prelude's waitAsync, wait and notify). */
  atomics?: RealmAtomics;
  /** Agent time: evaluated after the preludes (seeded randomness, virtual Date, synchronous Wasm compile). */
  determinismSource?: string;
}

/** The host side of the determinism prelude's `Atomics` wrappers (agent time). */
export interface RealmAtomics {
  /** An `Atomics.notify` in this realm woke `count` waiters. */
  notified(count: number): void;
  /** A woken waitAsync of this realm reached its thread (its delivery is queued as an op). */
  arrived(): void;
  /** Worker realms: a synchronous wait timed out; the thread's virtual clock moves by `ms`. */
  sleep?(ms: number): void;
}

const WASM_STREAMING_SOURCE = `(() => {
  const W = globalThis.WebAssembly;
  // The checks and messages of Chromium's implementation (the Wasm Web API: a Response, an ok status, the
  // application/wasm MIME type), then a compile from the body's bytes.
  const bytes = async (name, source) => {
    const response = await source;
    if (!(response instanceof Response)) {
      throw new TypeError('WebAssembly.' + name + '(): An argument must be provided, which must be a Response or Promise<Response> object');
    }
    if (!response.ok) throw new TypeError('WebAssembly.' + name + '(): HTTP status code is not ok');
    const type = String(response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    if (type !== 'application/wasm') {
      throw new TypeError("WebAssembly." + name + "(): Incorrect response MIME type. Expected 'application/wasm'.");
    }
    return response.arrayBuffer();
  };
  W.compileStreaming = async function compileStreaming(source) {
    return W.compile(await bytes('compileStreaming', source));
  };
  W.instantiateStreaming = async function instantiateStreaming(source, imports) {
    return W.instantiate(await bytes('instantiateStreaming', source), imports);
  };
})();`;

/** The Long Tasks API threshold. */
const LONG_TASK_MS = 50;

/** Compiled preludes are reused through V8's code cache: a reload compiles nothing from scratch. */
const codeCache = new Map<string, Buffer>();

const MODULE_FETCH_HEADERS: Array<[string, string]> = [
  ['accept', '*/*'],
  ['sec-fetch-dest', 'script'],
  ['sec-fetch-mode', 'cors'],
];

export class Realm {
  readonly kind: 'page' | 'worker';
  readonly label: string;
  readonly url: string;
  readonly context: vm.Context;
  readonly global: typeof globalThis & Record<string | symbol, unknown>;
  natives: Record<string, unknown> = {};
  hooks: CoreHooks | null = null;
  blobResolver: BlobResolver | null = null;
  closed = false;
  readyState: 'loading' | 'interactive' | 'complete' = 'loading';

  private readonly options: RealmOptions;
  private readonly timers = new Map<
    number,
    { handle: { cancel(): void }; nesting: number }
  >();
  private timerSeq = 0;
  private timerNesting = 0;
  private taskDepth = 0;
  /** Host work (readbacks for captures) nested in the current task: not page time (hostWork). */
  private hostMsInTask = 0;
  private hostDepth = 0;
  private readonly modules = new Map<string, vm.Module>();
  private readonly evaluations = new Map<vm.Module, Promise<vm.Module>>();
  private linkQueue: Promise<unknown> = Promise.resolve();
  private readonly closers = new Set<() => void>();
  /** Realm-owned constructors, so values handed to page code belong to its realm. */
  readonly ArrayBuffer: ArrayBufferConstructor;
  readonly Uint8Array: Uint8ArrayConstructor;
  readonly time: RealmTime;

  constructor(options: RealmOptions) {
    this.options = options;
    this.time = options.time;
    this.kind = options.kind;
    this.label = options.label;
    this.url = options.url;
    // DONT_CONTEXTIFY: an ordinary global object. A contextified sandbox routes every global lookup (`Math`,
    // `document`, ...) through interceptors, which made page JS up to 75x slower in hot loops (measured).
    this.context = vm.createContext(vm.constants.DONT_CONTEXTIFY, {
      name: options.contextName,
      origin: options.origin,
    });
    this.global = vm.runInContext('globalThis', this.context);
    this.ArrayBuffer = vm.runInContext('ArrayBuffer', this.context);
    this.Uint8Array = vm.runInContext('Uint8Array', this.context);
  }

  /** Registers the natives and evaluates the bootstrap and preludes. Throws when a prelude fails (fatal). */
  boot(): void {
    const o = this.options;
    const addonNatives = o.addon.install(this.global, o.modules);
    const natives = addonNatives;
    Object.assign(
      natives,
      { core: this.coreNatives(), clock: clockNatives(this.time, this) },
      o.hostNatives(this),
    );
    this.natives = natives;
    this.global.__iwn = natives;
    const bootstrap = this.compileClassic(
      o.bootstrap.source,
      'iwn-runtime:///core/bootstrap.js',
    );
    const install = bootstrap.runInContext(this.context) as (
      natives: unknown,
      global: unknown,
    ) => void;
    install(natives, this.global);
    for (const prelude of o.preludes) {
      const name = prelude.path.split('/').slice(-3).join('/');
      this.compileClassic(
        prelude.source,
        `iwn-runtime:///${name}`,
      ).runInContext(this.context);
    }
    // V8's streaming Wasm entry points are bound to Node's own Response class, not the realm's; give the realm
    // buffer-based ones (same results, the module is compiled once the body has arrived).
    this.compileClassic(
      WASM_STREAMING_SOURCE,
      'iwn-runtime:///node/wasm-streaming.js',
    ).runInContext(this.context);
    if (this.time.determinismSource) {
      this.compileClassic(
        this.time.determinismSource,
        'iwn-runtime:///node/determinism.js',
      ).runInContext(this.context);
    }
  }

  /** Starts an asynchronous host operation for this realm (see clock.ts): its deliveries run page code. */
  beginOp(kind: OpKind): Op {
    return this.time.ops.begin(
      kind,
      (fn) => this.callAndCheckpoint(fn),
      this.label,
    );
  }

  /** Runs page code from the host: exceptions are reported as uncaught (error event, then pageerror). */
  call<T>(fn: () => T): T | undefined {
    if (this.closed) {
      return undefined;
    }
    const outermost = this.taskDepth++ === 0;
    const start = outermost ? performance.now() : 0;
    try {
      return fn();
    } catch (error) {
      this.reportException(error);
      return undefined;
    } finally {
      this.taskDepth--;
      if (outermost) {
        this.endTask(start);
      }
    }
  }

  /** Runs `fn` (a callback into page code) then a microtask checkpoint, as HTML does after each callback. */
  callAndCheckpoint(fn: () => void): void {
    if (this.closed) {
      return;
    }
    const outermost = this.taskDepth++ === 0;
    const start = outermost ? performance.now() : 0;
    try {
      this.call(fn);
      if (!this.closed) {
        this.options.addon.performMicrotaskCheckpoint();
      }
    } finally {
      this.taskDepth--;
      if (outermost) {
        this.endTask(start);
      }
    }
  }

  /** Runs host work that calls into page code several times as one task (a frame), for long-task accounting. */
  task(fn: () => void): void {
    const outermost = this.taskDepth++ === 0;
    const start = outermost ? performance.now() : 0;
    try {
      fn();
    } finally {
      this.taskDepth--;
      if (outermost) {
        this.endTask(start);
      }
    }
  }

  /**
   * Runs host work inside (or outside) a page task, such as reading the frame back for a capture: in a browser a
   * screenshot is not page work, and here the readback mostly waits for the GL to finish the frame. Its time is left
   * out of the enclosing task's long-task duration (and a task that starts inside it is not reported at all).
   */
  hostWork<T>(fn: () => T): T {
    // Outside a page task there is nothing to subtract from: no clock reads.
    const inTask = this.taskDepth > 0;
    const start = inTask ? performance.now() : 0;
    this.hostDepth++;
    try {
      return fn();
    } finally {
      this.hostDepth--;
      if (inTask) {
        this.hostMsInTask += performance.now() - start;
      }
    }
  }

  private endTask(start: number): void {
    const hostMs = this.hostMsInTask;
    this.hostMsInTask = 0;
    if (this.hostDepth > 0) {
      return; // a task entirely inside host work is host time
    }
    const duration = performance.now() - start - hostMs;
    if (duration >= LONG_TASK_MS) {
      this.options.events.longTask?.(start, duration);
    }
  }

  /** HTML "report an exception": the error event first; logged and reported as a page error unless cancelled. */
  reportException(error: unknown): void {
    if (this.closed) {
      return;
    }
    const message = describeError(error);
    let notCancelled = true;
    try {
      const where = errorLocation(error);
      notCancelled =
        this.hooks?.error(
          error,
          `Uncaught ${message}`,
          where.url,
          where.line,
          where.column,
        ) !== false;
    } catch (handlerError) {
      // A throwing error handler is itself reported (once, without re-entering the handler).
      this.options.events.error(handlerError, 'exception');
    }
    if (notCancelled) {
      this.options.events.error(error, 'exception');
    }
  }

  /** An unhandled rejection from this realm (Node's process-wide tracking routes it here). */
  reportRejection(reason: unknown, promise: Promise<unknown>): void {
    if (this.closed) {
      return;
    }
    let notCancelled = true;
    try {
      notCancelled = this.hooks?.rejection(promise, reason) !== false;
    } catch (handlerError) {
      this.options.events.error(handlerError, 'exception');
    }
    if (notCancelled) {
      this.options.events.error(reason, 'unhandledrejection');
    }
  }

  rejectionHandled(promise: Promise<unknown>): void {
    if (this.closed) {
      return;
    }
    this.call(() => this.hooks?.rejectionHandled(promise, undefined));
  }

  /** Evaluates a classic script in the global scope (inline document scripts, worker scripts, importScripts). */
  runClassic(source: string, url: string, lineOffset = 0): unknown {
    this.options.sourceMaps.register(url, source);
    const script = new vm.Script(source, {
      filename: url,
      lineOffset,
      importModuleDynamically: ((specifier: string) =>
        this.dynamicImport(specifier, this.url)) as never,
    });
    return script.runInContext(this.context);
  }

  /**
   * Imports and evaluates a module graph (`import()` semantics). Loading and linking run no page code; on agent time
   * they are one op, and the graph evaluates when the scheduler delivers it, so module code never runs at a time the
   * network chose.
   */
  importModule(url: string, inlineSource?: string): Promise<vm.Module> {
    if (!this.time.ops.agent) {
      return this.loadModule(url, inlineSource).then(async (module) => {
        await this.link(module);
        return this.evaluate(module);
      });
    }
    return new Promise<vm.Module>((resolve, reject) => {
      const op = this.beginOp('module');
      this.loadModule(url, inlineSource)
        .then(async (module) => {
          await this.link(module);
          return module;
        })
        .then(
          (module) => {
            op.push(() => {
              this.evaluate(module).then(resolve, reject);
            });
            op.finish();
          },
          (error) => {
            op.push(() => reject(error));
            op.finish();
          },
        );
    });
  }

  /**
   * Forgets loaded modules, named as Vite's module graph names them, so that the next import loads their current
   * source. Every other module keeps its instance. Answers their URLs on this page, and how to take it back.
   */
  forgetModules(urls: string[]): {
    loaded: Map<string, string>;
    undo: () => void;
  } {
    const wanted = new Set(urls);
    const old = [...this.modules].filter(([url]) => wanted.has(sourceUrl(url)));
    for (const [url] of old) {
      this.modules.delete(url);
    }
    return {
      loaded: new Map(old.map(([url]) => [sourceUrl(url), url])),
      undo: () => {
        for (const [url, module] of old) {
          this.modules.set(url, module);
        }
      },
    };
  }

  /** Whether a module whose URL matches `pattern` has been loaded into this realm. */
  loadedModule(pattern: RegExp): boolean {
    for (const url of this.modules.keys()) {
      if (pattern.test(url)) {
        return true;
      }
    }
    return false;
  }

  /** `import(specifier)` from a module, a classic script or a prelude. */
  dynamicImport(specifier: string, referrerUrl: string): Promise<unknown> {
    let url: string;
    try {
      url = resolveSpecifier(specifier, referrerUrl);
    } catch (error) {
      return Promise.reject(error);
    }
    return this.importModule(url).then((m) => m.namespace);
  }

  /** A classic script from the network, run when delivered (agent time) or as soon as it arrives. */
  loadClassic(url: string): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const op = this.beginOp('module');
      this.fetchScriptSource(url).then(
        (source) => {
          // A throwing script is reported as uncaught by the delivery (Realm.call), as a browser does.
          op.push(() => {
            try {
              this.runClassic(source, url);
            } finally {
              resolve();
            }
          });
          op.finish();
        },
        (error) => {
          op.push(() => reject(error));
          op.finish();
        },
      );
    });
  }

  /** Fetches text from the dev server or elsewhere with the realm's loader rules (data:, blob:, http(s):). */
  async fetchScriptSource(
    url: string,
    resourceType: 'script' | 'fetch' = 'script',
  ): Promise<string> {
    if (url.startsWith('data:')) {
      return decodeDataUrl(url);
    }
    if (url.startsWith('blob:')) {
      const entry = this.blobResolver?.(url);
      if (!entry) {
        throw new this.global.TypeError(
          `Failed to fetch ${url}: unknown or revoked blob URL`,
        ) as Error;
      }
      return Buffer.from(
        entry.bytes.buffer,
        entry.bytes.byteOffset,
        entry.bytes.byteLength,
      ).toString('utf8');
    }
    let head;
    let bytes;
    try {
      ({ head, bytes } = await this.options.http.fetchBytes(url, {
        headers: MODULE_FETCH_HEADERS,
      }));
    } catch (error) {
      const failure = error instanceof Error ? error.message : String(error);
      this.options.events.requestFailed(url, 'GET', failure, resourceType);
      throw new this.global.TypeError(
        `Failed to fetch dynamically imported module: ${url}`,
      ) as Error;
    }
    if (head.status < 200 || head.status >= 300) {
      this.options.events.requestFailed(
        url,
        'GET',
        `HTTP ${head.status} ${head.statusText}`,
        resourceType,
      );
      // The dev server's answer says why (Vite: "Failed to resolve import …", a transform error): keep its first line.
      const why = serverReason(bytes);
      throw new this.global.TypeError(
        `Failed to fetch dynamically imported module: ${url}${why ? ` (HTTP ${head.status}: ${why})` : ''}`,
      ) as Error;
    }
    return bytes.toString('utf8');
  }

  /** Registers a cleanup run when the realm closes (sockets, requests, workers). */
  onClose(closer: () => void): () => void {
    this.closers.add(closer);
    return () => this.closers.delete(closer);
  }

  /** Tears the realm down: timers stop, sockets and workers close, callbacks into it become no-ops. */
  close(): void {
    if (this.closed) {
      return;
    }
    this.closed = true;
    for (const { handle } of this.timers.values()) {
      handle.cancel();
    }
    this.timers.clear();
    for (const closer of [...this.closers]) {
      try {
        closer();
      } catch {
        // best effort: the realm is going away
      }
    }
    this.closers.clear();
  }

  /** The frame's callbacks: `frameBegin` snapshot, then each callback with a microtask checkpoint after it. */
  runAnimationFrame(now: number): number {
    if (this.closed || !this.hooks) {
      return 0;
    }
    const handles = this.call(() => this.hooks!.frameBegin(now)) ?? [];
    for (const handle of handles) {
      if (this.closed) {
        break;
      }
      this.callAndCheckpoint(() => this.hooks!.frameCallback(handle, now));
    }
    return handles.length;
  }

  documentReady(phase: 'interactive' | 'complete'): void {
    this.readyState = phase;
    this.callAndCheckpoint(() => this.hooks?.documentReady(phase));
  }

  // --- internals ---------------------------------------------------------------------------------------------------

  private compileClassic(source: string, filename: string): vm.Script {
    const cached = codeCache.get(filename);
    const script = new vm.Script(source, {
      filename,
      ...(cached ? { cachedData: cached } : {}),
      importModuleDynamically: ((specifier: string) =>
        this.dynamicImport(specifier, this.url)) as never,
    });
    if (!cached || script.cachedDataRejected) {
      codeCache.set(filename, script.createCachedData());
    }
    return script;
  }

  private async loadModule(
    url: string,
    inlineSource?: string,
  ): Promise<vm.Module> {
    const existing = this.modules.get(url);
    if (existing) {
      return existing;
    }
    const source = inlineSource ?? (await this.fetchScriptSource(url));
    const raced = this.modules.get(url);
    if (raced) {
      return raced;
    }
    this.options.sourceMaps.register(url, source);
    const module = new vm.SourceTextModule(source, {
      identifier: url,
      context: this.context,
      initializeImportMeta: (meta) => {
        meta.url = url;
      },
      importModuleDynamically: ((specifier: string) =>
        this.dynamicImport(specifier, url)) as never,
    });
    this.modules.set(url, module);
    return module;
  }

  private loadJsonModule(url: string): Promise<vm.Module> {
    const key = `${url}#json`;
    const existing = this.modules.get(key);
    if (existing) {
      return Promise.resolve(existing);
    }
    return this.fetchScriptSource(url).then((text) => {
      const value = vm.runInContext(
        `JSON.parse(${JSON.stringify(text)})`,
        this.context,
      );
      const module = new vm.SyntheticModule(
        ['default'],
        function () {
          this.setExport('default', value);
        },
        { identifier: key, context: this.context },
      );
      this.modules.set(key, module);
      return module;
    });
  }

  private link(module: vm.Module): Promise<void> {
    if (module.status !== 'unlinked') {
      return Promise.resolve();
    }
    // One graph links at a time: two import()s sharing a dependency must not both start linking it. Linking runs
    // no page code, so this never waits on an evaluation.
    const run = this.linkQueue.then(async () => {
      if (module.status !== 'unlinked') {
        return;
      }
      await module.link((specifier, referencing, extra) => {
        const url = resolveSpecifier(specifier, referencing.identifier);
        const attributes = (
          extra as { attributes?: Record<string, string> } | undefined
        )?.attributes;
        if (attributes?.type === 'json') {
          return this.loadJsonModule(url);
        }
        return this.loadModule(url);
      });
    });
    this.linkQueue = run.catch(() => {});
    return run;
  }

  private evaluate(module: vm.Module): Promise<vm.Module> {
    let pending = this.evaluations.get(module);
    if (!pending) {
      pending = module.evaluate().then(() => module);
      this.evaluations.set(module, pending);
    }
    return pending;
  }

  private coreNatives(): Record<string, unknown> {
    const o = this.options;
    const realm = this;
    return {
      isWorker: o.kind === 'worker',
      workerName: o.kind === 'worker' ? o.label : '',
      documentUrl: o.url,
      origin: o.origin,
      runtimeVersion: 'node',
      v8Version: process.versions.v8,
      log(level: number, line: string) {
        o.events.log(level, line);
      },
      reportError(error: unknown) {
        realm.reportException(error);
      },
      reportException(error: unknown) {
        realm.reportException(error);
      },
      invokeCallback(
        fn: (...args: unknown[]) => unknown,
        thisArg: unknown,
        ...args: unknown[]
      ) {
        return realm.call(() => fn.apply(thisArg, args));
      },
      timerAdd(timeout: number, repeat: boolean) {
        return realm.addTimer(timeout, repeat);
      },
      timerClear(id: number) {
        const timer = realm.timers.get(id);
        if (timer) {
          timer.handle.cancel();
          realm.timers.delete(id);
        }
      },
      requestFrame() {
        o.events.frameRequested();
      },
      enqueueMicrotask(callback: () => void) {
        queueMicrotask(() => realm.call(callback));
      },
      setHooks(hooks: CoreHooks) {
        realm.hooks = hooks;
      },
      setBlobResolver(resolver: BlobResolver) {
        realm.blobResolver = resolver;
      },
      inspectorSessions: () => o.inspectorSessions(),
      lifecycleState() {
        return {
          visibilityState: 'visible',
          focused: o.kind === 'page',
          readyState: realm.readyState,
        };
      },
      documentSource: () => o.documentSource,
    };
  }

  /** HTML timers: a timeout below 0 is 0; nested more than 5 levels deep, at least 4 ms (TMR-1, TMR-2). */
  private addTimer(timeout: number, repeat: boolean): number {
    const id = ++this.timerSeq;
    const nesting = this.timerNesting + 1;
    let delay = Math.max(0, timeout | 0);
    if (nesting > 5 && delay < 4) {
      delay = 4;
    }
    const fire = () => {
      if (this.closed) {
        return;
      }
      if (!repeat) {
        this.timers.delete(id);
      }
      const outer = this.timerNesting;
      this.timerNesting = nesting;
      try {
        // Real time: Node runs the microtasks after the timer callback. Agent time: the scheduler fires timers
        // back to back, so the checkpoint is explicit (HTML: after every task).
        if (this.time.ops.agent) {
          this.callAndCheckpoint(() => this.hooks?.timer(id));
        } else {
          this.call(() => this.hooks?.timer(id));
        }
      } finally {
        this.timerNesting = outer;
      }
      if (repeat && this.timers.has(id)) {
        this.timers.set(id, {
          handle: this.time.schedule(Math.max(delay, 4), fire),
          nesting,
        });
      }
    };
    this.timers.set(id, { handle: this.time.schedule(delay, fire), nesting });
    return id;
  }
}

function clockNatives(time: RealmTime, realm: Realm): Record<string, unknown> {
  return {
    now: () => time.now(),
    timeOrigin: () => time.timeOrigin(),
    ...(time.dateNow ? { dateNow: () => time.dateNow!() } : {}),
    ...(time.random ? { random: () => time.random!() } : {}),
    ...(time.note
      ? { note: (kind: string, file?: string) => time.note!(kind, file) }
      : {}),
    ...(time.atomics ? atomicsNatives(time.atomics, realm) : {}),
  };
}

type WaitableArray = Int32Array | BigInt64Array;

/**
 * The host side of the determinism prelude's `Atomics.waitAsync` (agent time). The prelude times a wait out on a
 * virtual timer; a notify is a real cross-thread event, so the host waits for it with a real `waitAsync` (no
 * timeout) and, when it comes, queues the wake-up as an op of the realm: page code sees it at the scheduler's next
 * delivery, in op order, never while the clock is frozen. The notifier counted the wake-up
 * ({@link RealmAtomics.notified}) and the arrival is counted here, so the scheduler's settles wait for it.
 *
 * A real waiter can't be withdrawn: one whose wait already timed out on the virtual clock (or whose realm closed)
 * passes the notify it took on to the next waiter.
 */
function atomicsNatives(
  atomics: RealmAtomics,
  realm: Realm,
): Record<string, unknown> {
  const forward = (array: WaitableArray, index: number) => {
    const woken = Atomics.notify(array as Int32Array, index, 1);
    if (woken > 0) {
      atomics.notified(woken);
    }
  };
  const waitAsync = (
    Atomics as unknown as {
      waitAsync(
        array: WaitableArray,
        index: number,
        value: number | bigint,
      ): { async: boolean; value: Promise<string> | string };
    }
  ).waitAsync;
  return {
    waitNotified(
      array: WaitableArray,
      index: number,
      value: number | bigint,
      onNotified: () => boolean,
    ): void {
      const wait = waitAsync(array, index, value);
      const woken = (): void => {
        if (realm.closed) {
          forward(array, index);
        } else {
          const op = realm.beginOp('other');
          op.push(() => {
            if (!onNotified()) {
              forward(array, index);
            }
          });
          op.finish();
        }
      };
      if (!wait.async) {
        // The value changed between the prelude's check and this wait (it can't on agent time): a wake-up now.
        woken();
        return;
      }
      void (wait.value as Promise<string>).then(() => {
        woken();
        atomics.arrived();
      });
    },
    notified: (count: number) => atomics.notified(count),
    ...(atomics.sleep ? { sleep: (ms: number) => atomics.sleep!(ms) } : {}),
  };
}

/** Browser module specifier resolution: URLs and relative paths only (Vite rewrites bare specifiers). */
export function resolveSpecifier(specifier: string, referrer: string): string {
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(specifier)) {
    return new URL(specifier).href;
  }
  if (
    specifier.startsWith('/') ||
    specifier.startsWith('./') ||
    specifier.startsWith('../')
  ) {
    return new URL(specifier, referrer).href;
  }
  throw new TypeError(
    `Failed to resolve module specifier "${specifier}". Relative references must start with either "/", "./", or "../".`,
  );
}

export function decodeDataUrl(url: string): string {
  const comma = url.indexOf(',');
  const meta = url.slice(5, comma);
  const body = url.slice(comma + 1);
  return meta.endsWith(';base64')
    ? Buffer.from(body, 'base64').toString('utf8')
    : decodeURIComponent(body);
}

export function describeError(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const e = error as { name?: unknown; message?: unknown };
    return `${typeof e.name === 'string' ? e.name : 'Error'}: ${String(e.message)}`;
  }
  return String(error);
}

/** The first `url:line:col` frame of an error's stack (for the error event's filename/lineno/colno). */
function errorLocation(error: unknown): {
  url: string;
  line: number;
  column: number;
} {
  const stack =
    error && typeof error === 'object' && 'stack' in error
      ? String(error.stack)
      : '';
  const m = /\(?((?:https?|blob|data):[^\s()]*?):(\d+):(\d+)\)?/.exec(stack);
  return m
    ? { url: m[1]!, line: Number(m[2]), column: Number(m[3]) }
    : { url: '', line: 0, column: 0 };
}

/** Reads a prelude file once per process. */
const preludeCache = new Map<string, string>();
export function readPrelude(path: string): PreludeSource {
  let source = preludeCache.get(path);
  if (source === undefined) {
    source = fs.readFileSync(path, 'utf8');
    preludeCache.set(path, source);
  }
  return { path, source };
}

/**
 * The first line of a server error; a line that only announces what follows ("Transform failed with 1 error:")
 * keeps the next one, which is the error itself.
 */
export function reasonLine(text: string): string {
  const [first = '', next] = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  return (first.endsWith(':') && next ? `${first} ${next}` : first).slice(
    0,
    300,
  );
}

/** The first meaningful line of an error response from the dev server (JSON `message`/`err.message`, or text). */
function serverReason(bytes: Buffer): string {
  const text = bytes.toString('utf8', 0, Math.min(bytes.length, 8192)).trim();
  if (!text) {
    return '';
  }
  try {
    const json = JSON.parse(text) as {
      message?: unknown;
      err?: { message?: unknown };
    };
    const message = json.err?.message ?? json.message;
    if (typeof message === 'string') {
      return reasonLine(message);
    }
  } catch {
    // not JSON
  }
  if (/^\s*</.test(text)) {
    // Vite's HTML error page embeds the error as JSON (`const error = {"message":…}`).
    const m = /"message":"((?:[^"\\]|\\.)*)"/.exec(text);
    if (!m) {
      return '';
    }
    try {
      return reasonLine(JSON.parse(`"${m[1]}"`) as string);
    } catch {
      return '';
    }
  }
  return reasonLine(text);
}

/** A module's URL as Vite's module graph has it: no origin, and no `t` (the time of an earlier edit). */
function sourceUrl(url: string): string {
  if (!/^https?:/.test(url)) {
    return url;
  }
  const { pathname, search } = new URL(url);
  const query = search
    .slice(1)
    .split('&')
    .filter((part) => part && !part.startsWith('t='))
    .join('&');
  return decodeURI(pathname) + (query ? `?${query}` : '');
}
