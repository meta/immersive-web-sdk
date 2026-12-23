# Node runtime

`iwsdk dev up --runtime node` runs the app in a Node child process instead of the managed Chromium. It is meant for
headless agent and CI sessions on hosts without a GPU: the app comes from the same Vite dev server, renders with
WebGL 2 through the ANGLE that `@iwer/native-node` bundles (on Linux: ANGLE's Vulkan backend on lavapipe, a CPU
driver; on Windows: ANGLE's D3D11 backend on the GPU, or on WARP without one; on macOS: ANGLE's Metal backend on the
Mac's GPU), and answers every runtime command (`xr`, `ecs`, `scene`, `browser`) as the
browser does. Headed and collaborate sessions keep Chromium.

The Node runtime always runs on [agent time](./agent-time) (`--runtime node` and `--clock agent` are the same session): the app is
frozen between frames and only `iwsdk clock advance` moves its time, so runs are repeatable.
Real-time sessions run in Chromium (`--clock realtime` with `--runtime node` is refused).

## Choosing the runtime

| how                           | example                                                    |
| ----------------------------- | ---------------------------------------------------------- |
| flag (highest precedence)     | `npx @iwsdk/cli dev up --ai-mode agent --runtime node`     |
| environment                   | `IWSDK_RUNTIME=node npx @iwsdk/cli dev up --ai-mode agent` |
| project (`iwsdk.config.json`) | `{ "dev": { "runtime": "auto" } }`                         |

- `chromium` (default): Playwright Chromium, as before.
- `node`: headless only (`--runtime node` implies `--headless`). If this host cannot run it, `dev up` exits non-zero
  with `code: runtime_unavailable`, the reason and what to do (install `@iwer/native-node`, fix
  `IWSDK_NATIVE_NODE_PATH`, use Node 24, use Linux x64, Windows x64 or macOS arm64), never silently falling back. It is a configuration error, so
  it is not retried (`retryEligible: false`); the dev server stays up for `dev status`, `dev restart` or `dev down`.
- `auto`: Node for agent-time (`--clock agent`) sessions on GPU-less Linux hosts where it is installed, Chromium
  otherwise (real time is Chromium's).

`npx @iwsdk/cli dev status` reports the choice under `session.browser.runtime`: `kind`, the reason it was selected,
the WebGL renderer, the hosted page roles, and the run and page number. A Node session has no browser lifecycle, tabs
or bridge clients: `session.browser.commandReady` and `runtime.kind: node` are what tools read.

## Requirements and install

Linux x64, Windows x64 or macOS arm64 (macOS 13 or later), and Node 24 for the dev server (the addon is built per
Node major). Nothing else: the addon ships its own GL (Linux: ANGLE, the Vulkan loader and lavapipe; Windows: ANGLE on
D3D11, which every Windows 10 or later host has, with WARP when there is no GPU; macOS: ANGLE on Metal, which every Mac
macOS 13 runs on has), so no GPU driver or system GL library needs installing. Two packages provide
the runtime:

- `@iwsdk/runtime-node` (the child process) is an optional dependency of `@iwsdk/vite-plugin-dev`, so apps get it
  with the plugin. Its engines are `>=24`: on Node 20 and 22 npm skips it and pnpm installs it, both without a
  warning or an install failure (also under `engine-strict`), and the plugin never loads it there; `--runtime node`
  answers with the Node version it needs. If an install left it out, add it with
  `npm install --save-dev @iwsdk/runtime-node`.
- `@iwer/native-node` (the WebGL 2, image, Canvas 2D, audio and storage addon) is **not on npm yet**, so the starter
  does not list it and `auto` picks Chromium until it is installed. Today it comes from an
  immersive-web-emulation-runtime checkout, either as tarballs or as a local build:

  ```bash
  # in immersive-web-emulation-runtime: this platform's ANGLE bundle (built from public sources, or a published one),
  # then the addon for the running Node, packed with @iwer/native and the bundle package @iwer/angle-<platform>
  packages/angle/build.sh linux-x64        # or: node packages/angle/fetch-bundle.mjs
  IWN_THIRD_PARTY_DIR=~/iwn-third-party scripts/build-tgz.sh --with-native-node
  # in the app: the three tarballs (the addon package depends on that exact @iwer/native, and optionally on the bundle)
  npm install --save-dev <iwer>/iwer-native-<version>.tgz <iwer>/iwer-native-node-<version>.tgz \
    <iwer>/iwer-angle-<platform>-<version>.tgz
  ```

  or `IWSDK_NATIVE_NODE_PATH=<iwer>/packages/native-node` pointing at a checkout where
  `pnpm --filter @iwer/native-node run build` has run (and `packages/angle-<platform>/bundle` holds the bundle). The
  tarball carries one addon, for the Node ABI it was built with (`prebuilds/<platform>-<arch>/node-<abi>/`); another Node
  major needs its own build. The package is private in IWER (no release job builds the per-ABI prebuilds yet), so this
  tarball or local-build route is the only one today.

`npx @iwsdk/cli dev status` shows the addon path it loaded under `session.browser.runtime`.

### A scratch app with IWER 2.11 before it is on npm

Agent-time inputs (`xr` rotate, moves and buttons, the release-timer opt-out) need iwer 2.11. The workspace lockfile
resolves iwer 2.9.2, and `vite-plugin-dev` bundles IWER into its emulator injection when it is built, so an app-level
override can't add 2.11; build the plugin tarball against a local IWER instead:

```bash
# in immersive-web-emulation-runtime (the sibling checkout)
pnpm install && pnpm --filter iwer run build
# in immersive-web-sdk; a relative path is resolved from the directory you run the script in
scripts/build-tgz.sh --local-iwer ../immersive-web-emulation-runtime/packages/iwer
# in the app (@iwsdk/runtime-node isn't on npm yet either); an empty --cache keeps npm from reusing older tarballs
npm install --cache "$(mktemp -d)" <iwsdk>/packages/core/iwsdk-core.tgz <iwsdk>/packages/cli/iwsdk-cli.tgz \
  <iwsdk>/packages/vite-plugin-dev/iwsdk-vite-plugin-dev.tgz <iwsdk>/packages/runtime-node/iwsdk-runtime-node.tgz
```

The build prints `vite-plugin-dev bundles local iwer 2.11.0 from …` and afterwards puts back the plugin's
`node_modules/iwer` link, so the workspace's own tests keep the lockfile's IWER; `IWSDK_LOCAL_IWER_DIR` does the same
as the flag. The plugin's declared range (`^2.9.2`) is unchanged. Release order: publish iwer 2.11.0 first, then raise
`vite-plugin-dev`'s `iwer` range to `^2.11.0` (with the lockfile) and release IWSDK; from then on the flag isn't
needed.

## What works, and what is reported instead

| command                                                            | Node runtime                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `xr *`, `ecs *`                                                    | identical (the same emulator and MCP bridge run in the page)                                                                                                                                                                                                         |
| `scene runtime-hierarchy`, `scene transform`, `scene render-stats` | identical                                                                                                                                                                                                                                                            |
| `browser screenshot`                                               | the kept frame (the last image an advance drew: the app canvas with stacked canvases composited, read inside the frame); looking never moves time; `--ref` works for canvas refs only                                                                                |
| `browser filmstrip`                                                | `clock_owns_time`: `clock advance <n>f --capture every:<k>` draws the same frames and writes a contact sheet                                                                                                                                                         |
| `browser snapshot`                                                 | DOM elements with roles, names and refs; `bounds: null` and a `limitations` list, since there is no layout                                                                                                                                                           |
| `browser interact`                                                 | pointer, wheel and keyboard on canvas points; clicks, focus, fill/type/select/check on refs; HTML hit-testing at coordinates and element-to-element drags answer `not_supported_in_node_runtime`                                                                     |
| `browser profile`                                                  | `clock_owns_time`: every advance report has `cost` (wall time per frame, draws, settle waits); CPU profiles need a Chromium session or DevTools on the inspector                                                                                                     |
| `browser logs`                                                     | console with level, arguments, source-mapped location, and a stack for warnings and errors; worker logs tagged with the worker; page errors, failed requests, navigations, dialogs, popups                                                                           |
| `browser reload`                                                   | a fresh runtime child boots the page again, in the same run (sessionStorage and storage are kept)                                                                                                                                                                    |
| `browser run`                                                      | scripts get a Page-like object (`evaluate`, `screenshot`, `mouse`, `keyboard`, `title`, `url`) whose calls go to the dev server over the lease connection and run on the page the lease holds; `cdp`, `browser`, `context` and DOM locators say they are unavailable |
| scene editor commands                                              | `editor_unavailable`, with the restart command; the editor is an HTML workspace and needs Chromium. `ui assets` is the exception: listing the manifest's UIKitML entries needs no editor state, so the app page answers it (same result)                             |
| `browser set-muted`                                                | accepted; audio decodes and renders to a null device, so nothing is ever audible                                                                                                                                                                                     |

The runtime opens no inspector endpoint: page code runs only through the session's operations (a debugger could
evaluate or pause outside them, unjournaled). Debug in a Chromium session (`--runtime chromium`) with DevTools.

## Why scene editor commands are refused, not served by a browser

A Node session answers scene editor commands with `editor_unavailable` and the restart command, immediately (except
`ui assets`, which only lists manifest entries and is answered by the app page). It does
not start Chromium for the editor on demand, because the editor is not a separate page: it is the IWSDK workspace,
which hosts its own copy of the running app as its preview and keeps the two in sync. Serving it on demand would run
a second app instance in Chromium beside the Node one, with two diverging states for the same session, and a
Chromium dependency the session was chosen to avoid. Editor work belongs in a Chromium session (`--runtime
chromium`); runtime commands never wait for an editor in either runtime's Node path.

## Other websites

The page of the Node runtime loads only from your dev server: files, scripts, requests, WebSockets and pages. A request
to another site fails as a network error does in a browser, the app goes on, and `browser logs` has one line for the
site:

```text
Skipped https://models.example.com: the Node runtime loads only from your dev server. To use its files, run the app in browser mode or put copies in public/. Guide: https://iwsdk.dev/ai/node-runtime#other-websites
```

If the app needs the file before its first frame, as an asset with the default priority, it does not start, as in a browser
without a connection: `dev up` fails with the asset's name. Such files have to come from the project or through your own dev
server.

There is no setting for this in this version. In your own project you can:

1. **Run the app in browser mode.** A browser loads from any site and runs the app in its sandbox. With `@iwsdk/cli`:
   `npx @iwsdk/cli dev up --runtime chromium`. With `@iwsdk/dev`: `npm run dev`, then open the address it prints.
2. **Copy the file into `public/`** and load it from there: `public/models/chair.glb` is `/models/chair.glb`. This also
   makes the app work offline.
3. **For data that you cannot copy, such as an API, add a proxy to your `vite.config.ts`.** One route, one site:

   ```ts
   server: {
     proxy: {
       '/my-api': {
         target: 'https://api.example.com',
         changeOrigin: true,
         rewrite: (path) => path.replace(/^\/my-api/, ''),
       },
     },
   },
   ```

   The proxy exists only while the dev server runs, not on your live website and not in a packaged headset app. So use
   the route in development and the real address everywhere else:

   ```ts
   const api = import.meta.env.DEV ? '/my-api' : 'https://api.example.com';
   const today = await fetch(`${api}/today`).then((response) =>
     response.json(),
   );
   ```

   - A live website also needs the API to allow your site (CORS), or a route on your own server.
   - A headset app built with `npm run build:metavr` needs the site in `iwsdk.config.json`:
     `"native": { "network": { "allow": ["https://api.example.com"] } }`. The Node runtime does not read that list.

   Use a proxy for data, never for scripts, because the Node runtime does not sandbox the code it runs. If the site
   answers with a redirect to another site, that one is refused too.

The files that IWSDK itself loads from a CDN in a browser come from your installed packages here: the Draco and KTX2
decoders, and the models of the Quest 3 controllers and hands. Models of other controllers are not included: the app runs,
the controllers work, and a warning names the model that is not drawn. The robot of the VR and AR starters is
not included either.

**The Node runtime is a development tool, not a sandbox.** Your app and its npm packages run with your permissions, like any
Node program you start: they can read your files and start processes. Run only code that you trust.

## Rendering

Frames run only in advances (`clock advance`); between them the app is frozen and costs no CPU. Every page load is
a fresh runtime child: the first page, `browser reload`, an app navigation, Vite's optimizer reload, and the relaunch
after a crash or a stall. One owner in the dev server (the session) starts, replaces and kills children; a child
that dies is relaunched once, in the same run, and a page that keeps dying right after each relaunch ends as "no
page" (`browser reload` after a fix). Memory never accumulates across reloads, since a page never outlives its
process. Connections to the dev server are pooled (16 at most, as a browser bounds them), idempotent requests are
retried on a reset connection, and the session keeps an on-disk HTTP cache of the dev server's responses.

Compiled shaders persist in a per-user cache (`~/.cache/iwsdk/gl` or `$XDG_CACHE_HOME/iwsdk/gl` on Linux,
`%LOCALAPPDATA%\iwsdk\Cache\gl` on Windows, `~/Library/Caches/iwsdk/gl` on macOS): ANGLE's program cache and the
CPU driver's shader cache. Only the first `dev up` of an app on a machine compiles its shaders (on the showcase scene
about 13 s instead of about 9 s to ready); later boots, reloads, crash relaunches and XR entries read them back.
Entries are keyed by the addon, ANGLE and driver builds, so an upgrade never reads stale ones, and concurrent sessions
share the cache safely. Set `IWSDK_GL_CACHE_DIR` to another directory, or to `off` to compile every time.

### WebGL capabilities

The context is the one ANGLE gives Chromium, so apps see Chromium's WebGL behaviour rather than a desktop driver's.
Differences from WebGL in desktop Chromium, none of which IWSDK or its examples rely on: the WebGL 2 context has no
`EXT_disjoint_timer_query_webgl2`, `WEBGL_clip_cull_distance` or `WEBGL_compressed_texture_astc` (three.js' KTX2
loader then transcodes to ETC2 or BC7), some limits are lower than a desktop GPU's (for example 4 separate
transform-feedback components, 60 combined uniform blocks), and a shader local that redeclares a function parameter
is accepted (ESSL forbids it). `GL_RENDERER` names ANGLE and its backend, for example
`ANGLE (Mesa, Vulkan 1.4.363 (llvmpipe ...))` on Linux and `ANGLE (Apple, ANGLE Metal Renderer: Apple M4 Max, ...)`
on macOS. The Metal context has what Chromium on a Mac has: `EXT_disjoint_timer_query_webgl2`,
`WEBGL_compressed_texture_astc` (so three.js' KTX2 loader transcodes to ASTC there), PVRTC and
`WEBGL_multisampled_render_to_texture`, but no `OVR_multiview2`, and `MAX_SAMPLES` is 4 (8 on Linux). Agent-time
digests do not depend on any of it. On macOS (and Windows' D3D11) the contexts are ES 3.0, so draw validation cannot see the program's fragment
output types: a draw whose colour buffer type does not match the shader's output renders instead of failing with
`INVALID_OPERATION`. On a Mac's GPU a frame's GL work usually finishes within the frame, so `GPU.waitMs` stays near 0
and XR frames run at the 60 Hz pace (the showcase scene about 17 ms per frame, where lavapipe takes about 200 ms).

Frames wait for the previous frame's GL work before they start (a swap chain's backpressure), up to 30 s per frame, so
an advance's `cost` is the real draw cost and no GL work queues up behind the page. A capture (`clock advance
--capture`) reads the frame back inside it; that is host work, never page time.

A CDP client that sends `Debugger.enable` makes V8 keep the source of every script it has parsed, including those
of closed pages (poke re-parses about 1,500 modules with inline source maps per reload: about 130 MB of process
memory each time). Pass `maxScriptsCacheSize` (DevTools sends `100000000`) to bound it; `Runtime.enable` alone
keeps nothing. This is V8's behaviour and applies to DevTools sessions that enable the debugger. A command in flight
when the process dies answers `clock_page_replaced` once the fresh page is up: `outcome: applied` if the child had
acknowledged it (the child acknowledges each request before it runs it), `not_executed` if not (a SIGKILLed child's IPC
channel stays open for 24-100 ms, and a request written then is never read; nor is one written to a stopped child); an advance answers `stalled` (with the stack) or `crashed`. A command arriving during the relaunch answers
`clock_busy` (retry). `browser logs` keeps the exit ("The Node runtime exited unexpectedly …", log kind `runtime`).

## Testing

- **Unit tests.** `pnpm --filter @iwsdk/runtime-node test` covers the child (realms, stacks, failed resources, the
  dev-server connection pool, page commands over IPC, agent time) and the parent's IPC channel; it never starts or
  stops a dev session. `test/node-session.test.ts` covers the session (NodeSession, `host/session.ts`)
  over fake children: one operation at a time, journal on delivery (the child's ack), the one failure
  path, close().
  The e2e suites need the addon. Without it they skip and print the reason once on stderr. With
  `IWSDK_REQUIRE_NATIVE_NODE=1`, or with an `IWSDK_NATIVE_NODE_PATH` that doesn't load, the run fails instead; set
  `IWSDK_REQUIRE_NATIVE_NODE=1` in jobs that build the addon. vite-plugin-dev's production-build tests fail while
  `VITE_IWSDK_EXAMPLE_ASSET_BASE_URL` holds a dev-server-only `/@fs/` URL (a production build rejects it, by
  design): unset it in the shell that runs them. Outside the pnpm workspace (a standalone copy of the package, as on
  a Windows test host), `npm install` of the devDependencies trips npm 10's peer-resolution bug ("Cannot read
  properties of null (reading 'edgesOut')"): use `npm install --legacy-peer-deps`. The package has no
  @iwer/native-node of its own (it is optional and not on npm yet), so `IWSDK_REQUIRE_NATIVE_NODE=1` goes with
  `IWSDK_NATIVE_NODE_PATH=<IWER checkout>/packages/native-node` there.
- **Benchmarks.** `packages/runtime-node/bench/`: `reload.sh <app>` (page-load cost) and `rounds.mjs` (serialized worker rounds). Usage is in each header.
- **CLI end to end (opt-in).** `pnpm --filter @iwsdk/runtime-node test:dev-up` runs `iwsdk dev up --runtime node` on a
  temporary copy of an installed example (examples/poke after `pnpm build:tgz && node scripts/test-prep.mjs install`, or
  `IWSDK_NODE_E2E_APP=<app dir>`), drives `dev status`, `clock advance`, `browser screenshot`, `xr status`/`enter`,
  `ecs systems`, `scene render-stats`, `browser logs`, `browser reload` and an editor command (`editor_unavailable`),
  then `dev down`
  on that copy, so a session you run in the app itself is left alone. It is skipped, with the reason, without Node 24,
  the addon or an installed app, unless the run asks for it (`IWSDK_REQUIRE_NATIVE_NODE=1`, `IWSDK_CLOCK_FUZZ[_SEEDS]`,
  `IWSDK_NODE_E2E_COMPARE=1`): then it fails, so install the example first. The example's assets must be reachable (offline, point
  `VITE_IWSDK_EXAMPLE_ASSET_BASE_URL` at `packages/example-assets/assets`), or the first screenshot is blank.
  `IWSDK_NODE_E2E_COMPARE=1` also runs the app on Chromium and checks the screenshots against the tolerance below.
  The same command runs `test/agent-time-session.e2e.test.ts` on agent time: scripted sessions (with wall pauses and
  every read command between advances) on examples/poke, examples/physics and any app in `IWSDK_AGENT_SESSION_APPS`, a
  command past the coordinator timeout, `browser run` after reload/navigation/relaunch, the default 120 s wall budget,
  slow settles, and commands and frames whose page navigates or hangs (checking the journal and that the dev server
  keeps exactly one runtime child after each).
  It also runs `test/agent-time-fuzz.e2e.test.ts`: seeded random overlapping steps from CLI and MCP clients on a probe
  app, checking after each step that the dev server is alive, at most one runtime child is running, `clock_busy`
  clears, and status and cancel answer; at the end there is a page on the same dev server. Long mode
  (`IWSDK_CLOCK_FUZZ=long`, optionally `IWSDK_CLOCK_FUZZ_SEEDS` and `IWSDK_CLOCK_FUZZ_STEPS`) adds hangs, boot hangs
  and `dev down`. The suites remember each dev server by PID and kill whatever `dev down` left, also when the run is
  interrupted.
- **Session concurrency fuzzer (unit).** `runtime-node/test/node-session.fuzz.test.ts` drives
  `NodeSession.handle()` directly on fake children with seeded overlapping requests (advances, commands that
  navigate, hang or crash, reloads, leases, kills whose channel closes 0-100 ms later with a command inside that window,
  SIGSTOP of the idle page, `dev down`) and checks the same invariants, plus exactly one relaunch per page loss,
  nothing answered after `close()`, the journal equal to the commands the page acknowledged (`not_executed` ones never journaled),
  and status answering at once while the child is hung. It runs in the normal unit suite (6 seeds);
  `IWSDK_CLOCK_FUZZ=long` runs 150.
  On a host without CDN access it needs `VITE_IWSDK_EXAMPLE_ASSET_BASE_URL` (above) set, or every `dev up` exits 2;
  vite-plugin-dev's production-build tests need it unset, so run the two in different shells.
- **Running dev servers from an agent's tool calls.** Start `iwsdk dev up` in the foreground (it returns once the app
  is up) or with its output redirected (`> /tmp/dev.log 2>&1`). A dev server started in the background that inherits
  the tool call's stdout keeps that call from returning, which looks like a hung CLI command. Every command is
  bounded (the child's watchdog stops page code that never returns; the session relaunches the page) and answers with
  a code.
- **test-all on Node.** The in-repo test-all skill runs unchanged on Node when its servers start with
  `node scripts/test-servers.mjs start --runtime node`. `node scripts/test-prep.mjs install --runtime node` installs
  `@iwsdk/runtime-node` into the examples, and `@iwer/native-node` when the sibling IWER checkout has its tarballs
  (`scripts/build-tgz.sh --with-native-node` there); otherwise start the servers with `IWSDK_NATIVE_NODE_PATH` set to
  a local `@iwer/native-node` build. test-prep installs with a fresh npm cache, so rebuilt tarballs are never served
  stale. The script passes `IWSDK_RUNTIME=node` to every server
  and fails if any session selected another runtime. Scene editor checks report `editor_unavailable` there, by design.

### Viewport

The Node runtime renders the app itself at the session's screenshot size (`--screenshot-width` /
`--screenshot-height`, 800 x 800 by default), in agent mode and with plain `--headless` alike. Headless Chromium
matches that in agent mode (`--ai-mode agent`), where it also shows the app alone. With plain `--headless` it shows
the workspace window instead, so screenshots are of the workspace's runtime pane (for example 780 x 493, with its
overlay), not of an 800 x 800 app. Compare the two runtimes in agent mode; the tolerance below was measured that way.

### Screenshot tolerance against Chromium

The Node runtime renders with ANGLE on lavapipe, headless Chromium with ANGLE on SwiftShader, so the same frame
differs by rasterization and filtering only. For WebGL-only frames (an immersive session, after the scene settled) the
tolerance is a **mean absolute difference of at most 1.5/255 over RGB, and at most 0.5 % of pixels with a channel
difference above 24** on a CPU rasterizer (lavapipe on Linux, WARP on Windows). On a GPU backend (Metal on macOS,
D3D11 on a Windows GPU) anti-aliased edges differ more from SwiftShader's, so the limit there is 1.5 % of pixels
(macOS measured 0.65-1.06 %); the e2e compare picks the limit from the Node runtime's renderer. Measured on the same
viewport (800 x 800) and pose, 8 s after entering XR, on Linux:

| app            | mean abs diff | pixels > 24 |
| -------------- | ------------- | ----------- |
| poke           | 0.22          | 0.11 %      |
| audio          | 0.25          | 0.22 %      |
| grab           | 0.28          | 0.20 %      |
| showcase scene | 0.74          | 0.34 %      |

The flat (non-XR) view is within the same tolerance: poke 0.24 / 0.15 %, audio 0.24 / 0.15 %, grab 0.28 / 0.04 %
(`ScreenSpace` panels are sized from `getComputedStyle`, which the runtime's DOM resolves for viewport and percentage
units). One known exception: the showcase scene's flat view (1.35-1.40 / 1.0-1.1 %, the same with the ECS paused). The
difference is confined to its camera-facing map labels (plates that a vertex shader turns toward `cameraPosition`),
which land a few pixels apart; the rest of the frame matches, `cameraPosition` holds the camera's position on Node,
and its XR view is within tolerance. The cause is not established yet. Apps with nondeterministic simulation (physics)
are compared by state, not pixels.

The package docs ([@iwsdk/runtime-node](https://github.com/meta-quest/immersive-web-sdk/tree/main/packages/runtime-node),
[@iwer/native-node](https://github.com/meta-quest/immersive-web-emulation-runtime/tree/main/packages/native-node))
describe the architecture and how to build the addon.
