---
'@iwsdk/vite-plugin-dev': minor
---

Agent-controlled time sessions (`iwsdk dev up --runtime node`). The dev server hosts a `NodeSession` from
`@iwsdk/runtime-node` and routes every managed-app request to exactly one place: the session (clock methods, reloads,
commands that touch the page), the page's own dispatcher, the host, or a refusal. `clock_status` and `clock_cancel`
answer at once; `clock_advance` and page commands answer `clock_busy` while another operation runs, `clock_owns_time`
when they would wait for time, and `unknown_method` for any other `clock_*` method. Reports, images, storage and the
run's journal (a log) are under `.iwsdk/runtime/clock/run-<k>/`. The HTTP cache of a run is scoped by Vite's
dependency-optimizer hash, so a re-optimization never mixes modules. IWER's auto-release timer is off on agent time.

Agent time's emulator inputs (entity targets, `moves`, `buttons`, `rotate`, the release-timer option) need iwer 2.11.
The declared range `^2.9.2` admits it; when iwer 2.11 is published, update the lockfile (and raise the range to
`^2.11.0`). Before that, `scripts/build-tgz.sh --local-iwer <immersive-web-emulation-runtime/packages/iwer>` bundles a
local 2.11 build into the plugin's injection.
