---
'@iwsdk/cli': minor
---

Add the CLI side of agent-controlled time: `iwsdk clock status|advance|cancel` (MCP `clock_status`, `clock_advance`,
`clock_cancel`) with repeatable `--until`/`--trace`, exit codes from the advance report, and `iwsdk clock --help` /
`--help-all`. `iwsdk dev up --runtime node` (or `--clock agent`, the same thing) starts an agent-time session
(`[--boot ready|none] [--seed <n>]`), waits for its boot and exits 2 when the app is not ready; `--runtime node` with
`--clock realtime` is refused. Also `browser reload --boot` and `browser run --sha256`. Clock commands are timed by
the dev server's progress heartbeat (`runtime_transport_silent` after 60 s of silence), which `iwsdk mcp stdio`
forwards as `notifications/progress`. `dev up --raw` prints the result without the envelope, and dev up results carry
`url`, `runtime` and `clockMode`.

`dev up` exits with 1, not 0, when the managed browser cannot launch. The dev server keeps running, as before.
