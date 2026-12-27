/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * `iwsdkDev({ bundle: { legacy } })`: build for an older or restricted
 * browser, such as an embedded Chromium 61 that has ES modules but no dynamic
 * `import()`, no `import.meta`, and may lack Web Workers or WebAssembly.
 *
 * The build keeps IWSDK's per-feature chunks, but emits them in SystemJS
 * format (`System.register`), lowers syntax to the target, loads them through
 * the ~8 KB SystemJS loader from classic scripts, and runs a small polyfill
 * prelude first. With workers off, core runs locomotion and physics on the
 * main thread.
 */

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parse } from 'acorn';

/** Options for `iwsdkDev({ bundle: { legacy } })`. */
export interface LegacyBundleOptions {
  /**
   * esbuild target for syntax lowering, for example `'chrome61'` or
   * `['chrome61', 'safari11']`.
   * @default 'chrome61'
   */
  target?: string | string[];
  /**
   * Whether the runtime can start Web Workers. When `false`, locomotion and
   * physics run on the main thread.
   * @default false
   */
  workers?: boolean;
  /**
   * Whether the runtime has WebAssembly. When `false`, physics (Havok) and
   * spatial UI (UIKit lays out with yoga-layout) are excluded, and the build
   * fails if the project turns either on.
   * @default false
   */
  wasm?: boolean;
}

export interface ResolvedLegacyBundle {
  target: string[];
  workers: boolean;
  wasm: boolean;
}

export const LEGACY_ASSET_DIRECTORY = 'iwsdk-legacy';
export const LEGACY_POLYFILLS_FILE = `${LEGACY_ASSET_DIRECTORY}/polyfills.js`;
export const LEGACY_LOADER_FILE = `${LEGACY_ASSET_DIRECTORY}/s.min.js`;

export function resolveLegacyBundle(
  option: boolean | LegacyBundleOptions | undefined,
): ResolvedLegacyBundle | null {
  if (!option) {
    return null;
  }
  const options = option === true ? {} : option;
  const target = options.target ?? 'chrome61';
  return {
    target: Array.isArray(target) ? target : [target],
    workers: options.workers ?? false,
    wasm: options.wasm ?? false,
  };
}

/** Features that need WebAssembly, excluded from builds without it. */
export const LEGACY_WASM_FEATURES = [
  { name: 'physics', engine: 'Havok' },
  { name: 'spatialUI', engine: 'UIKit layout uses yoga-layout' },
] as const;

interface ManifestFeatureFlags {
  world?: { features?: object };
}

/**
 * Check project settings against the legacy runtime. Physics without
 * WebAssembly is an error. `useWorker: true` without workers only warns:
 * scaffolded projects set it, and the feature runs on the main thread
 * instead. Returns the warnings.
 */
export function assertLegacyCompatibleManifest(
  manifest: ManifestFeatureFlags,
  legacy: ResolvedLegacyBundle,
): string[] {
  const features = (manifest.world?.features ?? {}) as Record<string, unknown>;
  if (!legacy.wasm) {
    const needWasm = LEGACY_WASM_FEATURES.filter(({ name }) => {
      const value = features[name];
      return value === true || (typeof value === 'object' && value !== null);
    });
    if (needWasm.length > 0) {
      throw new Error(
        `[IWSDK] bundle.legacy.wasm is false, but iwsdk.config.json turns on ` +
          needWasm
            .map(({ name, engine }) => `world.features.${name} (${engine})`)
            .join(' and ') +
          ', which needs WebAssembly. Turn it off or set bundle.legacy.wasm ' +
          'to true.',
      );
    }
  }
  const warnings: string[] = [];
  if (!legacy.workers) {
    for (const name of ['locomotion', 'physics']) {
      const value = features[name];
      if (
        typeof value === 'object' &&
        value !== null &&
        (value as { useWorker?: unknown }).useWorker === true
      ) {
        warnings.push(
          `[IWSDK] bundle.legacy.workers is false, so ${name} runs on the ` +
            `main thread; world.features.${name}.useWorker is ignored.`,
        );
      }
    }
  }
  return warnings;
}

/**
 * Wrap a SystemJS chunk in a function scope. esbuild's lowering helpers
 * (class fields, for example) are emitted before `System.register(...)`;
 * SystemJS runs chunks as classic scripts, so unwrapped helpers would become
 * globals that the next chunk overwrites with different helpers.
 */
export function scopeSystemChunk(code: string): string {
  return `(function(){\n${code}\n})();`;
}

/** Point the HTML entry at SystemJS instead of a module script. */
export function rewriteLegacyHtml(html: string, base: string): string {
  const modules = [
    ...html.matchAll(
      /<script\b[^>]*\btype="module"[^>]*\bsrc="([^"]+)"[^>]*><\/script>\s*/g,
    ),
  ];
  if (modules.length === 0) {
    return html;
  }
  let rewritten = html;
  for (const [tag] of modules) {
    rewritten = rewritten.replace(tag, '');
  }
  // Vite's preload hints are module-only.
  rewritten = rewritten.replace(
    /<link\b[^>]*\brel="modulepreload"[^>]*>\s*/g,
    '',
  );
  const prefix = base === '' || base === './' ? './' : base;
  const imports = modules
    .map(([, src]) => `System.import(${JSON.stringify(src)});`)
    .join('');
  // At the end of <body>, like a deferred module script: the app may look
  // up its container element as soon as it runs.
  const scripts =
    `<script src="${prefix}${LEGACY_POLYFILLS_FILE}"></script>\n` +
    `<script src="${prefix}${LEGACY_LOADER_FILE}"></script>\n` +
    `<script>${imports}</script>\n`;
  return rewritten.includes('</body>')
    ? rewritten.replace('</body>', `${scripts}</body>`)
    : `${rewritten}\n${scripts}`;
}

export function readSystemJsLoader(): string {
  const require = createRequire(import.meta.url);
  return readFileSync(require.resolve('systemjs/dist/s.min.js'), 'utf8');
}

/**
 * Highest ECMAScript edition whose syntax every `chromeNN` target supports,
 * used to verify the lowered output. Returns null when the targets are not
 * all Chrome versions this check knows.
 */
export function legacySyntaxEdition(
  targets: readonly string[],
): 2017 | 2018 | null {
  let edition: 2017 | 2018 = 2018;
  for (const target of targets) {
    const match = /^chrome(\d+)$/.exec(target);
    if (!match) {
      return null;
    }
    const version = Number(match[1]);
    // Chrome 60 adds object rest/spread (ES2018); 80 adds ?. and ??.
    if (version < 55 || version >= 80) {
      return null;
    }
    if (version < 60) {
      edition = 2017;
    }
  }
  return edition;
}

/**
 * Parse a lowered chunk as a classic script of the given edition. Returns
 * the parse error message, or null when the chunk fits. This catches syntax
 * esbuild leaves alone (dynamic `import()`, `import.meta`) as well as any
 * lowering gap.
 */
export function legacySyntaxError(
  code: string,
  edition: 2017 | 2018,
): string | null {
  try {
    parse(code, { ecmaVersion: edition, sourceType: 'script' });
    return null;
  } catch (error) {
    return (error as Error).message;
  }
}

/**
 * Small polyfills for APIs that IWSDK, Three.js and their dependencies call
 * unconditionally but Chromium 61 lacks. Each one installs only when missing.
 * Covered: globalThis, Object.fromEntries, Object.hasOwn,
 * Array.prototype.{flat, flatMap, at, findLast, findLastIndex},
 * String.prototype.{at, replaceAll, trimStart, trimEnd},
 * Promise.prototype.finally, Promise.allSettled, queueMicrotask,
 * structuredClone (data only: objects, arrays, Date, RegExp, Map, Set,
 * ArrayBuffer and typed arrays), AbortController/AbortSignal (abort
 * state and events; `fetch` rejects on abort but cannot cancel the request),
 * and WeakRef/FinalizationRegistry, which three.js r187's WebGLRenderer uses to
 * track textures and geometries (the reference is strong and no cleanup
 * callback runs, so memory is freed by `dispose()` only).
 */
export const LEGACY_POLYFILLS = `/* IWSDK legacy polyfills (iwsdkDev bundle.legacy) */
(function () {
  'use strict';
  var g = typeof self !== 'undefined' ? self : typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : {};
  function define(target, name, value) {
    if (target && !(name in target)) {
      Object.defineProperty(target, name, { value: value, writable: true, configurable: true, enumerable: false });
    }
  }
  define(g, 'globalThis', g);
  define(Object, 'fromEntries', function (entries) {
    var result = {};
    var iterator = entries[Symbol.iterator]();
    for (var step = iterator.next(); !step.done; step = iterator.next()) {
      result[step.value[0]] = step.value[1];
    }
    return result;
  });
  define(Object, 'hasOwn', function (object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  });
  function flatten(source, depth, out) {
    for (var i = 0; i < source.length; i++) {
      if (!(i in source)) continue;
      var value = source[i];
      if (depth > 0 && Array.isArray(value)) flatten(value, depth - 1, out);
      else out.push(value);
    }
    return out;
  }
  define(Array.prototype, 'flat', function (depth) {
    return flatten(this, depth === undefined ? 1 : Number(depth), []);
  });
  define(Array.prototype, 'flatMap', function (callback, thisArg) {
    return flatten(Array.prototype.map.call(this, callback, thisArg), 1, []);
  });
  function at(index) {
    var length = this.length;
    var i = Math.trunc(index) || 0;
    if (i < 0) i += length;
    return i < 0 || i >= length ? undefined : this[i];
  }
  define(Array.prototype, 'at', at);
  define(String.prototype, 'at', function (index) {
    return at.call(String(this), index);
  });
  for (var t = 0, typed = ['Int8Array', 'Uint8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array', 'Int32Array', 'Uint32Array', 'Float32Array', 'Float64Array']; t < typed.length; t++) {
    if (g[typed[t]]) define(g[typed[t]].prototype, 'at', at);
  }
  define(Array.prototype, 'findLast', function (callback, thisArg) {
    for (var i = this.length - 1; i >= 0; i--) {
      if (callback.call(thisArg, this[i], i, this)) return this[i];
    }
    return undefined;
  });
  define(Array.prototype, 'findLastIndex', function (callback, thisArg) {
    for (var i = this.length - 1; i >= 0; i--) {
      if (callback.call(thisArg, this[i], i, this)) return i;
    }
    return -1;
  });
  define(String.prototype, 'replaceAll', function (search, replacement) {
    if (search instanceof RegExp) {
      if (!search.global) throw new TypeError('replaceAll must be called with a global RegExp');
      return String(this).replace(search, replacement);
    }
    return String(this).split(String(search)).join(
      typeof replacement === 'function' ? replacement(String(search)) : replacement,
    );
  });
  define(String.prototype, 'trimStart', String.prototype.trimLeft);
  define(String.prototype, 'trimEnd', String.prototype.trimRight);
  if (g.Promise) {
    define(g.Promise.prototype, 'finally', function (callback) {
      var P = this.constructor;
      return this.then(
        function (value) { return P.resolve(callback()).then(function () { return value; }); },
        function (reason) { return P.resolve(callback()).then(function () { throw reason; }); },
      );
    });
    define(g.Promise, 'allSettled', function (values) {
      return g.Promise.all(Array.from(values, function (value) {
        return g.Promise.resolve(value).then(
          function (result) { return { status: 'fulfilled', value: result }; },
          function (reason) { return { status: 'rejected', reason: reason }; },
        );
      }));
    });
    define(g, 'queueMicrotask', function (callback) {
      g.Promise.resolve().then(callback).catch(function (error) {
        setTimeout(function () { throw error; });
      });
    });
  }
  define(g, 'structuredClone', function (value) {
    var seen = typeof Map === 'function' ? new Map() : null;
    function clone(input) {
      if (input === null || typeof input !== 'object') {
        if (typeof input === 'function' || typeof input === 'symbol') {
          throw new Error('structuredClone polyfill: cannot clone ' + typeof input);
        }
        return input;
      }
      if (seen.has(input)) return seen.get(input);
      var output;
      if (input instanceof Date) output = new Date(input.getTime());
      else if (input instanceof RegExp) output = new RegExp(input.source, input.flags);
      else if (typeof ArrayBuffer !== 'undefined' && input instanceof ArrayBuffer) output = input.slice(0);
      else if (typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView(input)) {
        output = new input.constructor(input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength));
      } else if (input instanceof Map) {
        output = new Map();
        seen.set(input, output);
        input.forEach(function (entry, key) { output.set(clone(key), clone(entry)); });
        return output;
      } else if (input instanceof Set) {
        output = new Set();
        seen.set(input, output);
        input.forEach(function (entry) { output.add(clone(entry)); });
        return output;
      } else if (Array.isArray(input)) {
        output = [];
        seen.set(input, output);
        for (var i = 0; i < input.length; i++) output[i] = clone(input[i]);
        return output;
      } else {
        output = {};
        seen.set(input, output);
        for (var key in input) {
          if (Object.prototype.hasOwnProperty.call(input, key)) output[key] = clone(input[key]);
        }
        return output;
      }
      seen.set(input, output);
      return output;
    }
    return clone(value);
  });
  function WeakRef(target) {
    this._target = target;
  }
  WeakRef.prototype.deref = function () {
    return this._target;
  };
  define(g, 'WeakRef', WeakRef);
  function FinalizationRegistry() {}
  FinalizationRegistry.prototype.register = function () {};
  FinalizationRegistry.prototype.unregister = function () {
    return false;
  };
  define(g, 'FinalizationRegistry', FinalizationRegistry);
  if (typeof g.AbortController === 'undefined') {
    var AbortSignal = function AbortSignal() {
      this.aborted = false;
      this.reason = undefined;
      this.onabort = null;
      this._listeners = [];
    };
    AbortSignal.prototype.addEventListener = function (type, listener) {
      if (type === 'abort') this._listeners.push(listener);
    };
    AbortSignal.prototype.removeEventListener = function (type, listener) {
      if (type === 'abort') this._listeners = this._listeners.filter(function (entry) { return entry !== listener; });
    };
    AbortSignal.prototype.throwIfAborted = function () {
      if (this.aborted) throw this.reason;
    };
    var AbortController = function AbortController() {
      this.signal = new AbortSignal();
    };
    AbortController.prototype.abort = function (reason) {
      var signal = this.signal;
      if (signal.aborted) return;
      signal.aborted = true;
      signal.reason = reason === undefined ? new Error('The operation was aborted.') : reason;
      var event = { type: 'abort', target: signal };
      if (typeof signal.onabort === 'function') signal.onabort(event);
      signal._listeners.slice().forEach(function (listener) {
        if (typeof listener === 'function') listener.call(signal, event);
        else if (listener && typeof listener.handleEvent === 'function') listener.handleEvent(event);
      });
    };
    g.AbortController = AbortController;
    g.AbortSignal = AbortSignal;
    // fetch() and Request cannot take this signal: drop it from their init
    // and reject the fetch when it aborts.
    var abortError = function (signal) {
      return signal.reason || new Error('The operation was aborted.');
    };
    var stripSignal = function (init) {
      if (!init || !(init.signal instanceof AbortSignal)) return init;
      var copy = {};
      for (var key in init) if (key !== 'signal') copy[key] = init[key];
      return copy;
    };
    if (typeof g.Request === 'function') {
      var NativeRequest = g.Request;
      var signals = typeof WeakMap === 'function' ? new WeakMap() : null;
      var PolyfilledRequest = function Request(input, init) {
        var request = new NativeRequest(input, stripSignal(init));
        if (signals && init && init.signal instanceof AbortSignal) signals.set(request, init.signal);
        return request;
      };
      PolyfilledRequest.prototype = NativeRequest.prototype;
      g.Request = PolyfilledRequest;
    }
    if (typeof g.fetch === 'function') {
      var nativeFetch = g.fetch;
      g.fetch = function (input, init) {
        var signal = init && init.signal instanceof AbortSignal ? init.signal : signals && input && signals.get(input);
        var request = nativeFetch.call(this, input, stripSignal(init));
        if (!signal) return request;
        if (signal.aborted) return Promise.reject(abortError(signal));
        return new Promise(function (resolve, reject) {
          signal.addEventListener('abort', function () { reject(abortError(signal)); });
          request.then(resolve, reject);
        });
      };
    }
  }
})();
`;
