# @iwsdk/runtime-node

## 1.4.0

### Minor Changes

- db9ccb2: Agent-controlled time for the Node runtime (`RuntimeInitParams.clock`), the only way the Node runtime runs. The page
  runs on a virtual clock and is frozen between requests; only `clockAdvance` moves time, in fixed frames (60 Hz flat,
  the XR session's rate in XR). Every asynchronous thing the host does for page code (HTTP, module loads, sockets,
  worker messages, image and audio decodes, storage queries) is an op delivered at a settle, in creation order, behind
  a zero-latency barrier; workers run in serialized rounds on their own virtual clocks; `Date`, `Math.random`, crypto,
  `hardwareConcurrency` and Wasm compilation follow the run (seeded). Same-origin `fetch` goes over HTTP to the dev
  server. A watchdog thread reads a control pipe (cancel, stall) and stops page code that never returns (`iwsdk-watchdog:
stalled` with the stack). Advances return a segment result (stop, conditions, traces, errors, logs, inputs, images,
  digest, cost).

  The package also exports `NodeSession`, the dev server's agent-time session: one operation on the page at a time, a
  fresh child per page load (reload, navigation, relaunch after a stall, crash or kill, retried once if it dies during
  its boot, with a crash-loop cap), a backstop for a child that says nothing, and the run directory
  `.iwsdk/runtime/clock/run-<k>/` with reports, images, storage and `journal.log`, a log of the commands that reached
  the page (written when the child acknowledges them), advance results and page loads. The child acknowledges each
  request before it runs it: a request lost with its child before that (a killed child's IPC channel stays open for
  tens of ms) answers `not_executed` and is not logged.

- e8ef871: Edit a system while the app runs. With `"dev": { "hotSystems": true }` in `iwsdk.config.json`, saving a source file
  whose exports are all systems replaces those systems in the running app: entities, components, physics and the XR
  session stay as they are. App code does not change. Every other edit reloads the page, as before, and so does an edit
  that cannot be applied in place. If the new version of a system fails to start, the previous one keeps running.

  New projects turn it on. Existing projects keep page reloads until they add the setting. Before you turn it on, run
  `iwsdk ecs check-reload`: it rebuilds each system and reports state that is not in components, and listeners,
  objects and GPU resources that `destroy` leaves behind. It exits with 1 when it finds a problem, so
  a script can use it. It compares one moment, so it does not notice a private field that only matters to later frames.
  Development only.

  `world.unregisterSystem` now ends the query subscriptions the system made. Before, its handlers kept running.

- f1b0e52: Add the Node runtime for headless dev sessions: `iwsdk dev up --runtime node|auto` (also `IWSDK_RUNTIME` and
  `iwsdk.config.json` `dev.runtime`) runs the app from the Vite dev server in a Node child process (`@iwsdk/runtime-node`)
  instead of Playwright Chromium, with WebGL 2 and workers on worker_threads, always on agent-controlled time. Code edits
  are not hot-reloaded into the running page: `clock status` lists them in `codeChanged`, and `browser reload` loads the
  new code. Runtime commands wait only for the page roles the runtime hosts, and scene editor commands answer
  `editor_unavailable`. `browser run` scripts get a Page-like facade (evaluate, screenshot, mouse, keyboard) whose calls
  go to the dev server over the run's lease and run on the page it holds; there is no CDP. `dev status` reports
  `browser.runtime`.

  The page loads only from the dev server. It refuses other websites, and one log line names the site and the options (the
  "Other websites" section of the Node runtime docs). The Draco and KTX2 decoders and the Quest Touch Plus controller and hand
  models, which a browser takes from a CDN, come from the installed packages.

### Patch Changes

- 845d6fc: On agent time, `browser screenshot` always shows the frame the page is frozen at. After `clock advance --capture none`,
  or after a `browser run` script that changed the scene, it returned the last image drawn before.

  In emulated AR, the last image of an advance and `browser screenshot` show the synthetic room behind the app. Only
  the frames of `--capture every:<N>` did.
