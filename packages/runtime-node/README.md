# @iwsdk/runtime-node

> **A development tool, not a sandbox.** It runs your app and its npm packages in a Node process with your permissions,
> so they can read your files and start processes. Run only code that you trust. This version does not load from other
> websites: the page gets files, scripts and data only from your dev server.

Runs an IWSDK app from its Vite dev server in a Node child process, with no browser. It is the runtime behind
`iwsdk dev up --runtime node`: `@iwsdk/vite-plugin-dev` starts it in place of Playwright Chromium for headless
agent and CI sessions, and every runtime command (`xr`, `ecs`, `scene`, `browser`) works against it.

```
iwsdk CLI ──ws /__iwer_mcp──► Vite dev server + @iwsdk/vite-plugin-dev
                                  │ ManagedBrowser (runtime-neutral)
                     ┌────────────┴─────────────┐
           Chromium (Playwright)        NodeRuntimeProcess (this package, parent side)
                                                │ IPC (protocol.ts)
                                      child process (src/child/main.ts)
                                        ├─ page realm: node:vm context, @iwer/native preludes,
                                        │  modules over HTTP from Vite, HMR over WebSocket
                                        ├─ worker realms: one worker_thread each
                                        ├─ @iwer/native-node addon: WebGL 2, image, Canvas 2D, audio, storage
                                        └─ V8 inspector (console capture, profiles, optional DevTools endpoint)
```

## How the page runs

- **Realm.** The page is a `node:vm` context set up as the @iwer/native APK sets up a JS context: the addon's
  natives, the core bootstrap and the web platform preludes from `@iwer/native/preludes` (the same files the APK
  ships), then the app. A reload builds a new realm (timers, sockets, workers and WebGL contexts of the old one
  are closed).
- **Loading.** The document and every module come from the dev server over HTTP, as a browser fetches them, so
  Vite's transforms, `import.meta.hot`, HMR and full reloads behave the same. The plugin's emulator injection
  (IWER, DevUI, the MCP bridge) runs as part of the app, unchanged. Boot order matches the APK: init scripts,
  classic scripts, module scripts in document order, then `DOMContentLoaded` and `load`.
- **Network.** Every request goes to the dev server, over loopback and never through an HTTP proxy; its self-signed
  certificate is accepted. Another site is refused, also when the dev server redirects to it, for documents, scripts,
  modules, workers, `fetch`, XHR, images and WebSockets. The request fails as a network error and one warning names
  the site ([what to do instead](https://iwsdk.dev/ai/node-runtime#other-websites)). What the SDK takes from a CDN in a
  browser comes from installed packages: three's decoders, and the Quest Touch Plus controller and hand models in
  `dist/input-profiles` (from `@webxr-input-profiles/assets`, MIT).
- **Workers.** Each `Worker` runs on its own `worker_thread` with a worker realm (worker preludes, image and Canvas
  2D natives). Messages and transferred ports cross threads through Node's structured clone; ImageBitmaps travel
  as tokens of the addon's process-wide image store. `importScripts` and synchronous XHR block on a helper thread.
- **Frames.** A 60 Hz pump runs animation frames while the page wants one (an idle page costs nothing), at a fixed
  phase without drift; step mode advances exactly N frames with timestamps one period apart. On-demand rendering
  (`__IWSDK_RENDER_MODE`, render holds) works unchanged.
- **Capture.** Pixels are read inside the frame the app drew, before the WebGL prelude presents it, so an
  on-demand app needs exactly one requested frame per screenshot.

## Observability

- Console calls carry their level, formatted text, per-argument values, call site and (for warnings, errors,
  traces) a stack, source-mapped through Vite's inline maps. Workers' logs are labelled with the worker.
- Uncaught exceptions and unhandled rejections (page and workers) are reported with source-mapped stacks that show
  page frames only; failed requests, navigations, HMR updates, dialogs (dismissed) and `window.open` are events.
- `PerformanceObserver` reports `longtask` (any host task of 50 ms or more, a whole frame counting as one task),
  `event` (input dispatch durations), `mark` and `measure`, which `iwsdk browser profile` samples.
- Metrics: V8 heap, process RSS and CPU, frame timing, the WebGL prelude's counters, live workers. CPU profiles
  (`.cpuprofile`) and heap snapshots come from the inspector.
- With browser automation enabled, the inspector listens on a loopback port: DevTools attaches (`chrome://inspect`,
  or the `devtoolsFrontendUrl` that `iwsdk dev status` prints) and sees the page realm as the `IWSDK page #N`
  context, with breakpoints and source maps; `iwsdk browser run` scripts use it too.

## What Node cannot do

There is no HTML layout or compositing. The app's UI is drawn in its canvas (UIKit), so this rarely matters, and it
is always reported instead of faked: snapshot elements have no bounds, element screenshots work for the canvas
only, hit-testing HTML at coordinates is unavailable, and the scene editor (an HTML workspace) is not hosted (its
commands answer `editor_unavailable`, except `ui assets`, which the app page answers). Headed and collaborate sessions use Chromium.

## API

```ts
import {
  checkNodeRuntimeSupport,
  NodeRuntimeProcess,
} from '@iwsdk/runtime-node';

const support = await checkNodeRuntimeSupport({ projectRoot });
if (!support.supported) throw new Error(support.reason);
const runtime = await NodeRuntimeProcess.launch({
  url: 'https://localhost:8081/',
  devServer: 'https://localhost:8081',
  viewport: { width: 800, height: 800 },
  initScripts: [],
  storageDir: '/tmp/profile',
  inspector: false,
  native: support.native!,
});
runtime.on('console', (log) => console.log(log.level, log.text));
const shot = await runtime.request('capture', { requestFrames: 1 });
await runtime.close();
```

`protocol.ts` documents every request (`evaluate`, `capture`, `frames`, `input`, `snapshot`, `metrics`,
`cpuProfileStart`/`Stop`, `heapSnapshot`, `reload`, `status`, `shutdown`) and event.

## Requirements

Linux x64 and Node 24 (the addon is built per Node major). WebGL renders through the ANGLE that `@iwer/native-node`
bundles (Vulkan on lavapipe, a CPU driver), so no GPU and no system GL are needed. `@iwsdk/vite-plugin-dev` lists this
package as an optional dependency (on Node 20/22 npm skips it and pnpm installs it, without engine warnings; the
plugin loads it only on Node 24 when the Node runtime is selected).

It also needs `@iwer/native-node` built for the running Node ABI, which is not on npm yet: install the tarballs that
immersive-web-emulation-runtime's `scripts/build-tgz.sh --with-native-node` packs (`iwer-native-<version>.tgz` and
`iwer-native-node-<version>.tgz`, both in the app's `devDependencies`), or point `IWSDK_NATIVE_NODE_PATH=<package
dir>` at a local build. `checkNodeRuntimeSupport` names whichever is missing (and says so when the override path is
the problem); `iwsdk dev up --runtime auto` then falls back to Chromium.
