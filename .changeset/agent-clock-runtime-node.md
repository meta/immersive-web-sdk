---
'@iwsdk/runtime-node': minor
---

Agent-controlled time for the Node runtime (`RuntimeInitParams.clock`), the only way the Node runtime runs. The page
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
