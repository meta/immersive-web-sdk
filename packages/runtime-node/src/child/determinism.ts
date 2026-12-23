/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The determinism prelude: evaluated in every agent-time realm after the web platform preludes. It
 * makes the realm's sources of nondeterminism follow the run instead of the host:
 *
 * - `Date` (with `Date()`, `Date.now()` and the `Intl` formatters' default date) reads the run's virtual date;
 * - `Math.random` draws from the realm's seeded stream (crypto draws from its own stream, see natives.ts);
 * - `WebAssembly.compile`/`instantiate` compile synchronously, so their promises settle in page order rather than
 *   when a V8 background thread finishes;
 * - `FinalizationRegistry` and `WeakRef` work as before, and their use by the app's own scripts is reported, naming
 *   the script (GC timing is not reproducible; dependencies and the framework's vendored files are not reported);
 * - `Atomics.waitAsync` times out on the virtual clock (a realm timer), and a notify reaches it as an op in order
 *   (realm.ts `atomicsNatives`), never while the clock is frozen.
 * - A synchronous `Atomics.wait` can't be woken on agent time: every other thread is waiting for this one (workers
 *   run in rounds, one at a time, while the page waits), so its result is 'not-equal' or 'timed-out' whatever the
 *   timing. In a worker, a wait with a timeout returns 'timed-out' at once and the worker's virtual clock moves by
 *   the timeout, as if it had slept (so a worker polling `performance.now()` around timed waits gets on). On the
 *   page it waits as before (the page clock moves only at frames and timer slices; like any synchronous code the
 *   wait costs wall time, not app time). Without a timeout it blocks, and the stall rules report it.
 *
 * `performance.now()`, `performance.timeOrigin`, timers and animation frames already read the realm's clock
 * natives, which the agent clock provides.
 */
export const DETERMINISM_SOURCE = `(() => {
  const clock = globalThis.__iwn.clock;
  const RealDate = globalThis.Date;
  const now = () => clock.dateNow();
  function Date(...args) {
    if (!new.target) {
      return new RealDate(now()).toString();
    }
    return args.length === 0
      ? Reflect.construct(RealDate, [now()], new.target)
      : Reflect.construct(RealDate, args, new.target);
  }
  Object.defineProperty(Date, 'prototype', { value: RealDate.prototype, writable: false });
  Object.defineProperty(RealDate.prototype, 'constructor', { value: Date, writable: true, configurable: true });
  Object.defineProperty(Date, 'now', { value: function now_() { return now(); }, writable: true, configurable: true });
  Object.defineProperty(Date.now, 'name', { value: 'now' });
  Object.defineProperty(Date, 'parse', { value: RealDate.parse, writable: true, configurable: true });
  Object.defineProperty(Date, 'UTC', { value: RealDate.UTC, writable: true, configurable: true });
  Object.defineProperty(Date, 'name', { value: 'Date' });
  Object.defineProperty(Date, 'length', { value: 7 });
  Object.defineProperty(globalThis, 'Date', { value: Date, writable: true, configurable: true });

  // The Intl formatters format "now" when called without a date; V8 reads the host clock for that.
  const DTF = globalThis.Intl && globalThis.Intl.DateTimeFormat;
  if (DTF) {
    const proto = DTF.prototype;
    const formatGetter = Object.getOwnPropertyDescriptor(proto, 'format');
    if (formatGetter && formatGetter.get) {
      const get = formatGetter.get;
      Object.defineProperty(proto, 'format', {
        configurable: true,
        get() {
          const bound = get.call(this);
          return function format(date) { return bound(date === undefined ? now() : date); };
        },
      });
    }
    const parts = proto.formatToParts;
    if (typeof parts === 'function') {
      Object.defineProperty(proto, 'formatToParts', {
        configurable: true, writable: true,
        value: function formatToParts(date) { return parts.call(this, date === undefined ? now() : date); },
      });
    }
  }

  const random = clock.random;
  Object.defineProperty(Math, 'random', {
    value: function random_() { return random(); }, writable: true, configurable: true,
  });
  Object.defineProperty(Math.random, 'name', { value: 'random' });

  const W = globalThis.WebAssembly;
  if (W) {
    const Module = W.Module;
    const Instance = W.Instance;
    const toModule = (source) => source instanceof Module ? source : new Module(source);
    Object.defineProperty(W, 'compile', {
      writable: true, configurable: true,
      value: function compile(bytes) {
        try { return Promise.resolve(new Module(bytes)); } catch (error) { return Promise.reject(error); }
      },
    });
    Object.defineProperty(W, 'instantiate', {
      writable: true, configurable: true,
      value: function instantiate(source, imports) {
        try {
          if (source instanceof Module) return Promise.resolve(new Instance(source, imports));
          const module = toModule(source);
          return Promise.resolve({ module, instance: new Instance(module, imports) });
        } catch (error) {
          return Promise.reject(error);
        }
      },
    });
  }

  const note = clock.note;
  const RealError = globalThis.Error;
  for (const name of ['FinalizationRegistry', 'WeakRef']) {
    const Real = globalThis[name];
    if (typeof Real !== 'function') continue;
    const Counted = new Proxy(Real, {
      construct(target, args, newTarget) {
        // Only the app's own use is worth a note: the platform preludes use them internally.
        const prepare = RealError.prepareStackTrace;
        RealError.prepareStackTrace = (_, sites) => sites;
        const sites = new RealError().stack;
        RealError.prepareStackTrace = prepare;
        const caller = Array.isArray(sites) && sites[1] ? String(sites[1].getFileName() || '') : '';
        if (!caller.startsWith('iwn-runtime:')) note(name, caller);
        return Reflect.construct(target, args, newTarget === Counted ? target : newTarget);
      },
    });
    Object.defineProperty(globalThis, name, { value: Counted, writable: true, configurable: true });
  }

  const A = globalThis.Atomics;
  if (A && typeof A.waitAsync === 'function' && clock.waitNotified) {
    const realWait = A.wait;
    const realWaitAsync = A.waitAsync;
    const realNotify = A.notify;
    const setTimer = globalThis.setTimeout;
    const clearTimer = globalThis.clearTimeout;
    const RealPromise = globalThis.Promise;
    const waitNotified = clock.waitNotified;
    const notified = clock.notified;
    const sleep = clock.sleep;
    // ECMA-262 Atomics.wait/waitAsync: NaN is +Infinity, below 0 is 0.
    const timeoutOf = (timeout) => {
      const q = Number(timeout);
      return q !== q ? Infinity : Math.max(q, 0);
    };
    const define = (fn) =>
      Object.defineProperty(A, fn.name, { value: fn, writable: true, configurable: true });
    define(function waitAsync(array, index, value, timeout) {
      // The real call with timeout 0 validates the arguments and answers 'not-equal' (or 'timed-out') at once.
      const probe = realWaitAsync(array, index, value, 0);
      const ms = timeoutOf(timeout);
      if (probe.value === 'not-equal' || ms === 0) return probe;
      let resolve;
      const promise = new RealPromise((r) => { resolve = r; });
      let pending = true;
      let timer;
      waitNotified(array, index, A.load(array, index), () => {
        if (!pending) return false;
        pending = false;
        if (timer !== undefined) clearTimer(timer);
        resolve('ok');
        return true;
      });
      if (ms !== Infinity) {
        timer = setTimer(() => {
          if (pending) {
            pending = false;
            resolve('timed-out');
          }
        }, Math.min(ms, 2147483647));
      }
      return { async: true, value: promise };
    });
    if (sleep) {
      define(function wait(array, index, value, timeout) {
        const probe = realWait(array, index, value, 0);
        const ms = timeoutOf(timeout);
        if (probe === 'not-equal' || ms === 0) return probe;
        if (ms === Infinity) return realWait(array, index, A.load(array, index));
        sleep(ms);
        return 'timed-out';
      });
    }
    define(function notify(array, index, count) {
      const woken = realNotify(array, index, count);
      if (woken > 0) notified(woken);
      return woken;
    });
  }
})();`;
