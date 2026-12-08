/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Minimal browser globals for running a Vite-built IWSDK app in plain Node.
// No jsdom: just enough DOM for World.create() (canvas, container, events),
// a stub WebGL2 context, file-backed fetch, image/bitmap stubs, a virtual
// clock and a manually driven requestAnimationFrame.

import { readFile } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker as NodeWorker } from 'node:worker_threads';
import { create2DStub, createWebGL2Stub } from './webgl-stub.mjs';

const define = (name, value) =>
  Object.defineProperty(globalThis, name, {
    value,
    writable: true,
    configurable: true,
    enumerable: false,
  });

export function installDomShim({ rootDir, onNetwork, onWorkerError, onFrameError }) {
  const rootUrl = pathToFileURL(rootDir + path.sep).href;

  // ---------- virtual clock ----------
  const realNow = performance.now.bind(performance);
  const clock = { t: realNow(), virtual: false };
  const perfNow = () => (clock.virtual ? clock.t : realNow());
  try {
    Object.defineProperty(performance, 'now', { value: perfNow, configurable: true });
  } catch {
    /* ignore */
  }

  // ---------- requestAnimationFrame (driven by the runner) ----------
  let rafId = 0;
  const rafQueue = new Map();
  const requestAnimationFrame = (cb) => {
    rafId += 1;
    rafQueue.set(rafId, cb);
    return rafId;
  };
  const cancelAnimationFrame = (id) => rafQueue.delete(id);
  const runAnimationFrame = () => {
    const callbacks = [...rafQueue.values()];
    rafQueue.clear();
    const now = perfNow();
    for (const cb of callbacks) {
      // Like a browser: an exception in a frame callback is reported as an
      // uncaught error and (because three re-requests after the callback)
      // stops the render loop.
      try {
        cb(now);
      } catch (err) {
        onFrameError?.(err);
      }
    }
    return callbacks.length;
  };

  // ---------- DOM ----------
  class CSSStyle {
    setProperty(k, v) {
      this[k] = v;
    }
    getPropertyValue(k) {
      return this[k] ?? '';
    }
    removeProperty(k) {
      delete this[k];
    }
  }

  class Node extends EventTarget {
    constructor(nodeName = '#node') {
      super();
      this.nodeName = nodeName;
      this.childNodes = [];
      this.parentNode = null;
      this.textContent = '';
    }
    get children() {
      return this.childNodes.filter((n) => n instanceof Element);
    }
    get firstChild() {
      return this.childNodes[0] ?? null;
    }
    get lastChild() {
      return this.childNodes[this.childNodes.length - 1] ?? null;
    }
    get parentElement() {
      return this.parentNode instanceof Element ? this.parentNode : null;
    }
    get ownerDocument() {
      return globalThis.document;
    }
    get isConnected() {
      let n = this;
      while (n) {
        if (n === globalThis.document) return true;
        n = n.parentNode;
      }
      return false;
    }
    appendChild(child) {
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      this.childNodes.push(child);
      return child;
    }
    append(...nodes) {
      for (const n of nodes) {
        this.appendChild(typeof n === 'string' ? globalThis.document.createTextNode(n) : n);
      }
    }
    prepend(...nodes) {
      for (const n of nodes.reverse()) this.insertBefore(n, this.firstChild);
    }
    insertBefore(child, ref) {
      if (child.parentNode) child.parentNode.removeChild(child);
      const i = ref ? this.childNodes.indexOf(ref) : -1;
      child.parentNode = this;
      if (i < 0) this.childNodes.push(child);
      else this.childNodes.splice(i, 0, child);
      return child;
    }
    removeChild(child) {
      const i = this.childNodes.indexOf(child);
      if (i >= 0) this.childNodes.splice(i, 1);
      child.parentNode = null;
      return child;
    }
    replaceChildren(...nodes) {
      for (const c of [...this.childNodes]) this.removeChild(c);
      this.append(...nodes);
    }
    remove() {
      this.parentNode?.removeChild(this);
    }
    contains(n) {
      while (n) {
        if (n === this) return true;
        n = n.parentNode;
      }
      return false;
    }
    cloneNode() {
      return globalThis.document.createElement(this.tagName ?? 'div');
    }
  }

  class Element extends Node {
    constructor(tagName = 'div') {
      super(tagName.toUpperCase());
      this.tagName = tagName.toUpperCase();
      this.localName = tagName.toLowerCase();
      this.style = new CSSStyle();
      this.attributes = {};
      this.dataset = {};
      this.id = '';
      this.className = '';
      this.innerHTML = '';
      this.clientWidth = globalThis.innerWidth;
      this.clientHeight = globalThis.innerHeight;
      this.offsetWidth = globalThis.innerWidth;
      this.offsetHeight = globalThis.innerHeight;
      this.scrollTop = 0;
      this.scrollLeft = 0;
      const classes = new Set();
      this.classList = {
        add: (...c) => c.forEach((x) => classes.add(x)),
        remove: (...c) => c.forEach((x) => classes.delete(x)),
        toggle: (c, force) => {
          const on = force ?? !classes.has(c);
          if (on) classes.add(c);
          else classes.delete(c);
          return on;
        },
        contains: (c) => classes.has(c),
      };
    }
    setAttribute(k, v) {
      this.attributes[k] = String(v);
      if (k === 'id') this.id = String(v);
    }
    getAttribute(k) {
      return k in this.attributes ? this.attributes[k] : null;
    }
    hasAttribute(k) {
      return k in this.attributes;
    }
    removeAttribute(k) {
      delete this.attributes[k];
    }
    getBoundingClientRect() {
      const w = this.clientWidth;
      const h = this.clientHeight;
      return { x: 0, y: 0, left: 0, top: 0, right: w, bottom: h, width: w, height: h };
    }
    getClientRects() {
      return [this.getBoundingClientRect()];
    }
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] ?? null;
    }
    querySelectorAll(sel) {
      const out = [];
      const match = (el) => {
        if (sel.startsWith('#')) return el.id === sel.slice(1);
        if (sel.startsWith('.')) return el.classList.contains(sel.slice(1));
        return el.localName === sel.toLowerCase();
      };
      const walk = (n) => {
        for (const c of n.children) {
          if (match(c)) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    }
    getElementsByTagName(t) {
      return this.querySelectorAll(t);
    }
    closest() {
      return null;
    }
    matches() {
      return false;
    }
    focus() {}
    blur() {}
    click() {
      this.dispatchEvent(new Event('click'));
    }
    setPointerCapture() {}
    releasePointerCapture() {}
    hasPointerCapture() {
      return false;
    }
    requestPointerLock() {}
    requestFullscreen() {
      return Promise.resolve();
    }
    attachShadow() {
      const root = new Element('shadow-root');
      this.shadowRoot = root;
      return root;
    }
    animate() {
      return { cancel() {}, finished: Promise.resolve(), onfinish: null };
    }
    scrollIntoView() {}
    insertAdjacentHTML() {}
    insertAdjacentElement(_pos, el) {
      this.appendChild(el);
      return el;
    }
  }
  class HTMLElement extends Element {}
  class HTMLDivElement extends HTMLElement {}
  class HTMLCanvasElement extends HTMLElement {
    constructor() {
      super('canvas');
      this.width = 300;
      this.height = 150;
      this._ctx = null;
    }
    getContext(type, attrs) {
      if (this._ctx) return this._ctx;
      if (type === 'webgl2' || type === 'webgl' || type === 'experimental-webgl') {
        this._ctx = createWebGL2Stub(this, attrs);
      } else if (type === '2d') {
        this._ctx = create2DStub(this);
      } else return null;
      return this._ctx;
    }
    toDataURL() {
      return 'data:image/png;base64,';
    }
    toBlob(cb) {
      cb(new Blob([]));
    }
    transferControlToOffscreen() {
      return new OffscreenCanvas(this.width, this.height);
    }
  }
  class HTMLImageElement extends HTMLElement {
    constructor() {
      super('img');
      this.width = 1;
      this.height = 1;
      this.naturalWidth = 1;
      this.naturalHeight = 1;
      this.complete = false;
      this._src = '';
    }
    get src() {
      return this._src;
    }
    set src(v) {
      this._src = v;
      setTimeout(() => {
        this.complete = true;
        const ev = new Event('load');
        this.onload?.(ev);
        this.dispatchEvent(ev);
      }, 0);
    }
    decode() {
      return Promise.resolve();
    }
  }
  class HTMLMediaElement extends HTMLElement {
    play() {
      return Promise.resolve();
    }
    pause() {}
    load() {}
    canPlayType() {
      return '';
    }
  }
  class HTMLVideoElement extends HTMLMediaElement {}
  class HTMLAudioElement extends HTMLMediaElement {}
  class HTMLButtonElement extends HTMLElement {}
  class HTMLInputElement extends HTMLElement {}
  class HTMLStyleElement extends HTMLElement {
    constructor() {
      super('style');
      this.sheet = { insertRule() {}, cssRules: [] };
    }
  }
  class HTMLScriptElement extends HTMLElement {}
  class Text extends Node {
    constructor(t) {
      super('#text');
      this.textContent = t;
      this.data = t;
    }
  }
  class SVGElement extends Element {}

  class OffscreenCanvas extends EventTarget {
    constructor(w = 1, h = 1) {
      super();
      this.width = w;
      this.height = h;
    }
    getContext(type, attrs) {
      return HTMLCanvasElement.prototype.getContext.call(this, type, attrs);
    }
    convertToBlob() {
      return Promise.resolve(new Blob([]));
    }
    transferToImageBitmap() {
      return new ImageBitmap(this.width, this.height);
    }
  }
  class ImageBitmap {
    constructor(w = 1, h = 1) {
      this.width = w;
      this.height = h;
    }
    close() {}
  }
  class ImageData {
    constructor(a, b, c) {
      if (typeof a === 'number') {
        this.width = a;
        this.height = b;
        this.data = new Uint8ClampedArray(a * b * 4);
      } else {
        this.data = a;
        this.width = b;
        this.height = c ?? a.length / 4 / b;
      }
    }
  }

  const tagClass = {
    canvas: HTMLCanvasElement,
    img: HTMLImageElement,
    video: HTMLVideoElement,
    audio: HTMLAudioElement,
    button: HTMLButtonElement,
    input: HTMLInputElement,
    style: HTMLStyleElement,
    script: HTMLScriptElement,
    div: HTMLDivElement,
  };

  class Document extends Node {
    constructor() {
      super('#document');
      this.documentElement = new HTMLElement('html');
      this.head = new HTMLElement('head');
      this.body = new HTMLElement('body');
      this.appendChild(this.documentElement);
      this.documentElement.appendChild(this.head);
      this.documentElement.appendChild(this.body);
      this.readyState = 'complete';
      this.visibilityState = 'visible';
      this.hidden = false;
      this.fonts = {
        ready: Promise.resolve(),
        add() {},
        load: () => Promise.resolve([]),
        check: () => true,
        addEventListener() {},
      };
      this.cookie = '';
      this.title = '';
      this.activeElement = this.body;
      this.pointerLockElement = null;
      this.fullscreenElement = null;
    }
    get baseURI() {
      return rootUrl + 'index.html';
    }
    get location() {
      return globalThis.location;
    }
    createElement(tag) {
      const C = tagClass[String(tag).toLowerCase()];
      return C ? (C === HTMLCanvasElement || C === HTMLImageElement || C === HTMLStyleElement ? new C() : new C(tag)) : new HTMLElement(tag);
    }
    createElementNS(_ns, tag) {
      return this.createElement(tag);
    }
    createTextNode(t) {
      return new Text(t);
    }
    createDocumentFragment() {
      return new HTMLElement('#fragment');
    }
    createEvent() {
      return new Event('custom');
    }
    getElementById(id) {
      return this.documentElement.querySelector('#' + id);
    }
    querySelector(s) {
      return this.documentElement.querySelector(s);
    }
    querySelectorAll(s) {
      return this.documentElement.querySelectorAll(s);
    }
    getElementsByTagName(t) {
      return this.documentElement.querySelectorAll(t);
    }
    exitPointerLock() {}
    exitFullscreen() {
      return Promise.resolve();
    }
    hasFocus() {
      return true;
    }
  }

  // ---------- window ----------
  define('window', globalThis);
  const windowEvents = new EventTarget();
  define('addEventListener', windowEvents.addEventListener.bind(windowEvents));
  define('removeEventListener', windowEvents.removeEventListener.bind(windowEvents));
  define('dispatchEvent', windowEvents.dispatchEvent.bind(windowEvents));
  define('self', globalThis);
  define('top', globalThis);
  define('parent', globalThis);
  define('innerWidth', 1280);
  define('innerHeight', 720);
  define('outerWidth', 1280);
  define('outerHeight', 720);
  define('devicePixelRatio', 1);
  define('screen', { width: 1280, height: 720, availWidth: 1280, availHeight: 720, orientation: { type: 'landscape-primary', angle: 0, addEventListener() {} } });
  define('location', new URL(rootUrl + 'index.html'));
  define('history', { pushState() {}, replaceState() {}, state: null, back() {} });
  define('navigator', {
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64) iwsdk-smoke Chrome/130.0 Safari/537.36',
    platform: 'Linux',
    language: 'en-US',
    languages: ['en-US'],
    hardwareConcurrency: 4,
    maxTouchPoints: 0,
    onLine: true,
    // No navigator.xr: the app runs in its non-immersive (browser) mode.
    xr: undefined,
    getGamepads: () => [],
    mediaDevices: undefined,
    clipboard: { writeText: () => Promise.resolve(), readText: () => Promise.resolve('') },
    permissions: { query: () => Promise.resolve({ state: 'denied', addEventListener() {} }) },
    sendBeacon: () => true,
    vibrate: () => false,
  });
  const doc = new Document();
  define('document', doc);
  for (const [k, v] of Object.entries({
    Node,
    Element,
    HTMLElement,
    HTMLDivElement,
    HTMLCanvasElement,
    HTMLImageElement,
    HTMLVideoElement,
    HTMLAudioElement,
    HTMLMediaElement,
    HTMLButtonElement,
    HTMLInputElement,
    HTMLStyleElement,
    HTMLScriptElement,
    SVGElement,
    Text,
    Document,
    OffscreenCanvas,
    ImageBitmap,
    ImageData,
    Image: HTMLImageElement,
    Audio: HTMLAudioElement,
    CSSStyleDeclaration: CSSStyle,
  })) {
    define(k, v);
  }
  define('createImageBitmap', async (src) => new ImageBitmap(src?.width ?? 1, src?.height ?? 1));
  define('requestAnimationFrame', requestAnimationFrame);
  define('cancelAnimationFrame', cancelAnimationFrame);
  define('requestIdleCallback', (cb) => setTimeout(() => cb({ didTimeout: false, timeRemaining: () => 10 }), 1));
  define('cancelIdleCallback', (id) => clearTimeout(id));
  define('getComputedStyle', (el) => el?.style ?? new CSSStyle());
  define('matchMedia', (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  define('scrollTo', () => {});
  define('alert', () => {});
  define('confirm', () => false);
  define('prompt', () => null);
  define('open', () => null);
  define('focus', () => {});
  define('getSelection', () => ({ removeAllRanges() {}, addRange() {} }));
  const storage = () => {
    const m = new Map();
    return {
      getItem: (k) => (m.has(k) ? m.get(k) : null),
      setItem: (k, v) => m.set(k, String(v)),
      removeItem: (k) => m.delete(k),
      clear: () => m.clear(),
      key: (i) => [...m.keys()][i] ?? null,
      get length() {
        return m.size;
      },
    };
  };
  define('localStorage', storage());
  define('sessionStorage', storage());
  class Observer {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  define('ResizeObserver', Observer);
  define('MutationObserver', Observer);
  define('IntersectionObserver', Observer);
  class UIEvent extends Event {
    constructor(type, init = {}) {
      super(type, init);
      Object.assign(this, init);
    }
  }
  define('UIEvent', UIEvent);
  define('MouseEvent', class MouseEvent extends UIEvent {});
  define('PointerEvent', class PointerEvent extends UIEvent {});
  define('WheelEvent', class WheelEvent extends UIEvent {});
  define('KeyboardEvent', class KeyboardEvent extends UIEvent {});
  define('FocusEvent', class FocusEvent extends UIEvent {});
  define('TouchEvent', class TouchEvent extends UIEvent {});
  if (!globalThis.ErrorEvent) {
    define('ErrorEvent', class ErrorEvent extends UIEvent {});
  }
  if (!globalThis.PromiseRejectionEvent) {
    define('PromiseRejectionEvent', class PromiseRejectionEvent extends UIEvent {});
  }
  define('ProgressEvent', class ProgressEvent extends Event {
    constructor(type, init = {}) {
      super(type, init);
      this.lengthComputable = init.lengthComputable ?? false;
      this.loaded = init.loaded ?? 0;
      this.total = init.total ?? 0;
    }
  });
  define('FontFace', class FontFace {
    constructor(family) {
      this.family = family;
      this.status = 'loaded';
    }
    load() {
      return Promise.resolve(this);
    }
  });
  define('DOMParser', class DOMParser {
    parseFromString() {
      return new Document();
    }
  });
  if (!globalThis.URL.createObjectURL || !globalThis.URL.createObjectURL.length) {
    let n = 0;
    globalThis.URL.createObjectURL = () => `blob:smoke/${++n}`;
    globalThis.URL.revokeObjectURL = () => {};
  }

  // ---------- audio ----------
  class AudioParam {
    constructor(v = 0) {
      this.value = v;
      this.defaultValue = v;
    }
    setValueAtTime() {
      return this;
    }
    linearRampToValueAtTime() {
      return this;
    }
    exponentialRampToValueAtTime() {
      return this;
    }
    setTargetAtTime() {
      return this;
    }
    cancelScheduledValues() {
      return this;
    }
  }
  const audioNode = (ctx) =>
    new Proxy(
      { context: ctx, connect: (n) => n, disconnect() {}, start() {}, stop() {}, addEventListener() {}, removeEventListener() {} },
      {
        get(t, p) {
          if (p in t) return t[p];
          if (typeof p !== 'string') return undefined;
          // v96: methods such as getByteFrequencyData / getFloatTimeDomainData (AnalyserNode: createMusic's levels read
          // them every frame), setPosition / setOrientation (PannerNode), setPeriodicWave: no-ops that clear the
          // array they are given. (They used to come back as AudioParams, so the first levels read threw a TypeError
          // in the smoke boot and failed `verify` for an app that played music; the headset never had the problem.)
          if (/^(get|set)[A-Z]/.test(p)) {
            t[p] = (arr) => {
              if (arr && typeof arr.fill === 'function') arr.fill(0);
            };
            return t[p];
          }
          // positionX, gain, frequency, playbackRate, ...
          t[p] = new AudioParam(p === 'gain' ? 1 : 0);
          return t[p];
        },
      },
    );
  class AudioContext extends EventTarget {
    constructor() {
      super();
      this.state = 'suspended';
      this.sampleRate = 48000;
      this.currentTime = 0;
      this.destination = audioNode(this);
      this.listener = audioNode(this);
    }
    resume() {
      this.state = 'running';
      return Promise.resolve();
    }
    suspend() {
      return Promise.resolve();
    }
    close() {
      return Promise.resolve();
    }
    decodeAudioData(buf, ok) {
      const b = { duration: 1, length: 48000, sampleRate: 48000, numberOfChannels: 1, getChannelData: () => new Float32Array(48000) };
      ok?.(b);
      return Promise.resolve(b);
    }
    createBuffer(ch = 1, len = 1, rate = 48000) {
      return { duration: len / rate, length: len, sampleRate: rate, numberOfChannels: ch, getChannelData: () => new Float32Array(len) };
    }
  }
  for (const m of ['createGain', 'createPanner', 'createBufferSource', 'createOscillator', 'createBiquadFilter', 'createAnalyser', 'createDynamicsCompressor', 'createConvolver', 'createDelay', 'createStereoPanner', 'createMediaElementSource', 'createWaveShaper']) {
    AudioContext.prototype[m] = function () {
      const node = audioNode(this);
      if (m === 'createAnalyser') {
        // Plain numbers, as on a real AnalyserNode (the proxy would hand out AudioParams).
        Object.assign(node, { fftSize: 2048, frequencyBinCount: 1024, minDecibels: -100, maxDecibels: -30, smoothingTimeConstant: 0.8 });
      }
      return node;
    };
  }
  define('AudioContext', AudioContext);
  define('webkitAudioContext', AudioContext);

  // ---------- fetch: file-backed, no network ----------
  const nodeFetch = globalThis.fetch;
  const toLocalPath = (u) => {
    if (u.protocol === 'file:') return fileURLToPath(u);
    if (u.hostname === 'localhost' || u.hostname === '127.0.0.1') {
      return path.join(rootDir, decodeURIComponent(u.pathname));
    }
    return null;
  };
  const mime = (p) =>
    ({ '.json': 'application/json', '.wasm': 'application/wasm', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.ktx2': 'image/ktx2', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json' })[path.extname(p).toLowerCase()] ?? 'application/octet-stream';
  define('fetch', async (input, init) => {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (raw.startsWith('data:') || raw.startsWith('blob:')) return nodeFetch(raw, init);
    const u = new URL(raw, globalThis.location.href);
    const local = toLocalPath(u);
    // IWSDK's stock example assets (the starters' default VITE_IWSDK_EXAMPLE_ASSET_BASE_URL) load from the CDN in a
    // real browser. The smoke has no network: answer them with an empty stand-in so the boot is still checked, and
    // say so (a fresh `create --starter showroom` failed verify on its stock plant).
    if (!local && u.hostname === 'cdn.jsdelivr.net' && u.pathname.startsWith('/npm/@iwsdk/example-assets@')) {
      onNetwork?.(`stock asset (empty stand-in offline) ${u.href}`);
      const ext = path.extname(u.pathname).toLowerCase();
      if (ext === '.gltf') {
        return new Response(JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [] }] }), { status: 200, headers: { 'content-type': 'model/gltf+json' } });
      }
      if (ext === '.png') {
        const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
        return new Response(png, { status: 200, headers: { 'content-type': 'image/png' } });
      }
    }
    if (!local) {
      onNetwork?.(u.href);
      throw new TypeError(`Failed to fetch (smoke test blocks network): ${u.href}`);
    }
    // Vite /@fs/ paths (dev-only asset base) map to the absolute file.
    let p = local;
    const fsIdx = p.indexOf(`${path.sep}@fs${path.sep}`);
    if (fsIdx >= 0) p = p.slice(fsIdx + 4);
    // Fallback: public/ (the build copies it into the output dir, but be lenient).
    if (!existsSync(p) || statSync(p).isDirectory()) {
      onNetwork?.(`404 ${u.href}`);
      return new Response('Not found', { status: 404, statusText: 'Not Found' });
    }
    const body = await readFile(p);
    return new Response(body, { status: 200, headers: { 'content-type': mime(p) } });
  });

  // Browser Request resolves relative URLs against the document; Node's throws.
  const NodeRequest = globalThis.Request;
  define(
    'Request',
    class Request extends NodeRequest {
      constructor(input, init) {
        if (typeof input === 'string' || input instanceof URL) {
          input = new URL(String(input), globalThis.location.href).href;
        }
        super(input, init);
      }
    },
  );

  // ---------- Worker: run module workers on worker_threads ----------
  const workerBootstrap = new URL('./worker-bootstrap.mjs', import.meta.url);
  const workerStats = [];
  class Worker extends EventTarget {
    constructor(url, opts = {}) {
      super();
      const href = new URL(String(url), globalThis.location.href).href;
      this._w = new NodeWorker(workerBootstrap, {
        workerData: { href, rootDir, type: opts.type ?? 'classic' },
        stdout: false,
        stderr: false,
      });
      this._w.unref();
      const stat = { worker: href.startsWith('data:') ? 'inline' : path.basename(new URL(href).pathname), received: 0, sent: 0 };
      workerStats.push(stat);
      this._stat = stat;
      this._w.on('message', (data) => {
        stat.received += 1;
        const ev = new MessageEvent('message', { data });
        this.onmessage?.(ev);
        this.dispatchEvent(ev);
      });
      this._w.on('error', (err) => {
        onWorkerError?.(href, err);
        const ev = new Event('error');
        ev.message = err?.message;
        ev.error = err;
        this.onerror?.(ev);
        this.dispatchEvent(ev);
      });
    }
    postMessage(data, transfer) {
      this._stat.sent += 1;
      const list = Array.isArray(transfer) ? transfer : transfer?.transfer;
      try {
        this._w.postMessage(data, list?.filter((t) => t instanceof ArrayBuffer || t instanceof MessagePort));
      } catch {
        this._w.postMessage(data);
      }
    }
    terminate() {
      this._w.terminate();
    }
  }
  define('Worker', Worker);

  return {
    clock,
    runAnimationFrame,
    pendingFrames: () => rafQueue.size,
    workers: () => workerStats,
    enableVirtualClock() {
      clock.t = realNow();
      clock.virtual = true;
    },
    advance(ms) {
      clock.t += ms;
    },
  };
}
