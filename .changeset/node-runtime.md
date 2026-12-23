---
'@iwsdk/runtime-node': minor
'@iwsdk/vite-plugin-dev': minor
'@iwsdk/cli': minor
'@iwsdk/core': minor
---

Add the Node runtime for headless dev sessions: `iwsdk dev up --runtime node|auto` (also `IWSDK_RUNTIME` and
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
