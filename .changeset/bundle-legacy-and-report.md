---
'@iwsdk/core': minor
'@iwsdk/vite-plugin-dev': minor
'@iwsdk/cli': minor
'@iwsdk/locomotor': patch
---

New `iwsdkDev({ bundle: { legacy } })` builds for an old or restricted browser,
such as an embedded Chromium 61 without dynamic `import()`, Web Workers or
WebAssembly: syntax is lowered to the target and checked, chunks load through
SystemJS (each feature keeps its own chunk), a small polyfill prelude runs
first, locomotion and physics run on the main thread without workers, and
without WebAssembly physics and spatial UI are excluded.

New `npx @iwsdk/cli bundle report` builds the app and reports, for each
optional feature, its startup cost, what uses it and whether `bundle.exclude`
can drop it, ending with the setting to use. Production builds also warn when
default-on `spatialUI` or `audio` downloads at startup unused. Agent guidance
(`AGENTS.md`, the hosting skill) points agents at both before a release.

`@iwsdk/locomotor` without a worker (`useWorker: false`) now steps at the same
fixed rate as the worker and drops the backlog after a stall. A long first
frame (377 ms at startup on a Quest 3S) used to throw the player off the floor
for good.
