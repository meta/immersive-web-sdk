/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Agent time: the addon's own asynchronous work as ops.
 *
 * The @iwer/native modules decode images and audio and run storage queries on their own threads, and resolve the
 * page's promises or call its callbacks whenever they finish. On agent time each such call is an op: it holds the
 * scheduler's barrier while it runs, and its completion is delivered in op order at a settle, so asset loads never
 * race frames. The preludes call these natives through their native objects at call time, so wrapping the objects'
 * methods after the realm boots covers them; no prelude changes. Audio goes further (virtual-audio.ts): its clock,
 * `ended` and state changes follow virtual time.
 *
 * WebGL: what would let a page observe GPU timing is hidden or made blocking (no parallel shader compile, no timer
 * queries; fences and query results are complete when asked).
 */
import type { Realm } from './realm.js';
import { type AudioStartListener, VirtualAudio } from './virtual-audio.js';

type AnyFn = (...args: unknown[]) => unknown;

/** Wraps `obj[name]` (a method that returns a promise) so its settlement is delivered as an op. */
function gatePromise(
  realm: Realm,
  obj: Record<string, unknown>,
  name: string,
  kind: 'decode' | 'storage',
): void {
  const original = obj[name];
  if (typeof original !== 'function') {
    return;
  }
  const PromiseCtor = realm.global.Promise as PromiseConstructor;
  obj[name] = function gated(this: unknown, ...args: unknown[]) {
    const op = realm.beginOp(kind);
    let inner: Promise<unknown>;
    try {
      inner = (original as AnyFn).apply(this, args) as Promise<unknown>;
    } catch (error) {
      op.finish();
      throw error;
    }
    return new PromiseCtor((resolve, reject) => {
      Promise.resolve(inner).then(
        (value) => {
          op.push(() => resolve(value));
          op.finish();
        },
        (error) => {
          op.push(() => reject(error));
          op.finish();
        },
      );
    });
  };
}

/** Wraps `obj[name]` whose callback is its argument `cbIndex`, so the callback is delivered as an op. */
function gateCallback(
  realm: Realm,
  obj: Record<string, unknown>,
  name: string,
  cbIndex: number,
): void {
  const original = obj[name];
  if (typeof original !== 'function') {
    return;
  }
  obj[name] = function gated(this: unknown, ...args: unknown[]) {
    const cb = args[cbIndex];
    if (typeof cb !== 'function') {
      return (original as AnyFn).apply(this, args);
    }
    const op = realm.beginOp('storage');
    args[cbIndex] = (...results: unknown[]) => {
      op.push(() => (cb as AnyFn)(...results));
      op.finish();
    };
    try {
      return (original as AnyFn).apply(this, args);
    } catch (error) {
      op.finish();
      throw error;
    }
  };
}

/** Installs the op wrappers on a booted agent-time realm's natives. */
export function gateNativeCompletions(
  realm: Realm,
  onAudioStart?: AudioStartListener,
): void {
  const natives = realm.natives as Record<
    string,
    Record<string, unknown> | undefined
  >;
  const image = natives.image;
  if (image) {
    for (const name of ['decode', 'decodeBase64', 'fromPixels', 'transform']) {
      gatePromise(realm, image, name, 'decode');
    }
  }
  const storage = natives.storage;
  if (storage) {
    gateCallback(realm, storage, 'sqlExec', 4);
    gateCallback(realm, storage, 'sqlClose', 1);
    gateCallback(realm, storage, 'sqlDelete', 2);
  }
  const audio = natives.audio;
  if (audio) {
    // Decodes are ops; the AudioContext clock, `ended` and state changes follow virtual time (virtual-audio.ts).
    new VirtualAudio(realm, audio, onAudioStart).install();
  }
}

/**
 * WebGL on agent time: KHR_parallel_shader_compile and the timer queries are not advertised (their answers
 * depend on how fast the host compiles and draws); a fence is signalled and a query result available when asked
 * (the call waits for the GL to finish first).
 */
export const WEBGL_AGENT_SOURCE = `(() => {
  const HIDDEN = new Set(['KHR_parallel_shader_compile', 'EXT_disjoint_timer_query', 'EXT_disjoint_timer_query_webgl2']);
  for (const name of ['WebGLRenderingContext', 'WebGL2RenderingContext']) {
    const C = globalThis[name];
    if (typeof C !== 'function' || !C.prototype) continue;
    const proto = C.prototype;
    const getExtension = proto.getExtension;
    if (typeof getExtension === 'function') {
      Object.defineProperty(proto, 'getExtension', { configurable: true, writable: true, value: function getExtension_(ext) {
        return HIDDEN.has(String(ext)) ? null : getExtension.call(this, ext);
      } });
      Object.defineProperty(proto.getExtension, 'name', { value: 'getExtension' });
    }
    const getSupported = proto.getSupportedExtensions;
    if (typeof getSupported === 'function') {
      Object.defineProperty(proto, 'getSupportedExtensions', { configurable: true, writable: true, value: function getSupportedExtensions() {
        const list = getSupported.call(this);
        return list == null ? list : list.filter((e) => !HIDDEN.has(e));
      } });
    }
    const getSyncParameter = proto.getSyncParameter;
    if (typeof getSyncParameter === 'function') {
      Object.defineProperty(proto, 'getSyncParameter', { configurable: true, writable: true, value: function getSyncParameter_(sync, pname) {
        if (pname === this.SYNC_STATUS) { this.finish(); return this.SIGNALED; }
        return getSyncParameter.call(this, sync, pname);
      } });
    }
    const clientWaitSync = proto.clientWaitSync;
    if (typeof clientWaitSync === 'function') {
      Object.defineProperty(proto, 'clientWaitSync', { configurable: true, writable: true, value: function clientWaitSync_(sync, flags, timeout) {
        this.finish();
        return this.CONDITION_SATISFIED;
      } });
    }
    const getQueryParameter = proto.getQueryParameter;
    if (typeof getQueryParameter === 'function') {
      Object.defineProperty(proto, 'getQueryParameter', { configurable: true, writable: true, value: function getQueryParameter_(query, pname) {
        if (pname === this.QUERY_RESULT_AVAILABLE) { this.finish(); return true; }
        return getQueryParameter.call(this, query, pname);
      } });
    }
  }
})();`;
