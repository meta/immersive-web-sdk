---
name: iwsdk-agent-time
description: Drive an IWSDK app on agent time, where the app stops between frames and only `iwsdk clock advance` moves its clock. Use to verify an interaction, throw, animation or timed UI flow headless, to find the frame where something breaks, or to read values per frame. Needs a Node session started with `--clock agent`.
argument-hint: '(use the current request)'
---

# Agent time

On agent time the app is frozen between frames, and only
`npx @iwsdk/cli clock advance` moves time. An advance runs as fast as the CPU
allows, stops at the end of the first frame where a `--until` condition holds,
and returns a report, an exit code and an image of that frame. The same commands
on the same code and seed give the same frames, and every state-changing command
is logged in the run's journal.

`npx @iwsdk/cli clock --help` is the contract (essentials), and `--help-all`
is the reference: the full condition grammar, every report field, and recipes
for controller grab and throw, pour or twist, teleport, two hands at once,
timing, loading, a seed sweep, and errors during page load. Read `--help-all`
before you write a condition you haven't used yet. The MCP tools
(`npx @iwsdk/cli mcp stdio`) are `clock_status`, `clock_advance` and
`clock_cancel`.

## Agent time or real time

Use agent time for headless checks of behaviour over time: interactions,
physics, animations, timed transitions, "when does it break", and retries from a
fresh page.

Use real time (a Chromium session; the Node runtime is always agent time) for frame
times and performance (`browser profile`), bugs that need uneven frame times or
slow loading, hearing sound or analysing its samples, the scene editor or HTML
layout, someone watching, or a physical headset. If `dev up --runtime node`
answers `runtime_unavailable`, the host can't run the Node runtime: use Chromium
with `ecs pause`/`ecs step` (the `iwsdk-debug` skill).

## Start

Run every `npx @iwsdk/cli` command from the app's root (the folder with its
`package.json`): `cd <app> && npx @iwsdk/cli …`. From anywhere else npx fetches
the published CLI, which finds no app ("No IWSDK app found").

```bash
cd <app>
npx @iwsdk/cli dev up --ai-mode agent --runtime node --clock agent --raw > up.json; echo "exit $?"
npx @iwsdk/cli clock advance 3s --until "quiet for 500ms" --raw | jq '{exit, frame: .stop.frame, image: .capture.files[0]}'
```

- `dev up` exit 0: ready, frozen at the first ready frame. `.clock` in its
  output is the startup report. Exit 2: up, but the app isn't ready. Read
  `.clock.errors`, fix the code, then `npx @iwsdk/cli browser reload`. Exit 1:
  read the error code.
- Use that `dev up` line as it is: don't add `--no-open` (it is refused on
  agent time) or `--headless` (agent time is headless already).
- Some scene setup runs over the frames after ready, so advance until loading is
  quiet before you judge the first image.
- Enter XR with
  `npx @iwsdk/cli xr enter && npx @iwsdk/cli clock advance 2s --until "xr presenting"`.
  `xr enter` takes effect at once, so this advance usually stops after one frame.
  Every `xr` input except `xr enter` needs that session first ("No active XR
  session" otherwise).
- The Node runtime runs the app only: `ui render-preview` and the other scene
  editor commands answer `editor_unavailable`. To look at a panel, advance and
  read `.capture.files[0]`, or `browser screenshot`; `ui inspect` reads its
  elements and text.
- End with `npx @iwsdk/cli dev down`.

## The loop

1. **Read the state while frozen:** `ecs find`, `ecs query`, `xr list-targets`,
   `xr get-transform`, `clock status --raw`. Reads and edits don't move time.
   `ecs query`, `ecs set-component` and `ui inspect` take the `entityIndex` that
   `ecs find --input-json '{"namePattern":"…"}'` returns, not a name.
   A vector field is traced one component at a time:
   `--trace "Object3D.worldPosition[1] on 'Ball'"` (0, 1, 2 = x, y, z).
2. **Send one input.** An `xr` input replies `{"queued": true, "input": "in-5"}`
   and takes effect in the next frame.
3. **Advance until what you expect, and stop on errors:**
   `npx @iwsdk/cli clock advance 3s --until "<expected>" --until error [--trace "<value>"] --raw`.
   The length is the most app time you allow. Prefer `2s` to frame counts.
4. **Read the exit code, then the report, then the image if the claim is
   visual.** Decide the next input from that.

| exit | `stop.reason`                               | next step                                                                                           |
| ---- | ------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| 0    | `condition` (or `duration` without --until) | it happened: `stop.fired` says which condition, on which entities                                   |
| 1    | none                                        | didn't run: read the error JSON on stderr                                                           |
| 2    | `duration`                                  | nothing held in time: read `stop.unmet` (`closest`, `last`, `matched: false`) and look at the image |
| 3    | `cancelled`, `wall_budget`, `navigation`    | stopped early; for `wall_budget` raise `--wall-budget` (default 120s)                               |
| 4    | `stalled`, `crashed`, `condition_error`     | failed; after `stalled`/`crashed` a fresh page loaded, and `stop.stack` shows where it hung         |
| 5    | `condition`                                 | an app error fired: `errors[0]` has the message, stack and frame                                    |

- App errors don't change the exit code unless you pass `--until error`.
- `fired[].trueAtStart: true` means the state already held, so the advance
  stopped after one frame. Use `becomes <state>` for a change.
- **Something must stay true:** pass its failure as `--until`, and exit 2 is the
  pass: `--until "distance 'hud' headset > 0.3"`.
- Traces: `trace[i].start`, `end`, `firstChange`, `min`, `max` (each
  `{frame, timeMs, value}`). `inputs[]` holds the inputs that finished, with
  their `result`.

## Inputs and entities

- Hand commands need `xr set-input-mode --input-json '{"mode":"hand"}'` first.
  Device state persists: a held button stays held (`clock status --raw | jq .held`).
- Wait for an input with `--until "input last done"`. `xr run-sequence` and
  inputs with a `duration` play out over several frames.
- Queued inputs run one after another, also on different devices: two 1 s
  `animate-to`s take 2 s, so advance long enough for all of them
  (`appliedAtFrame` is when the emulator got an input, not when it started).
  To move both controllers together, send one `animate-to` with `"moves": [...]`.
- An advance during which the XR session ended (an Exit button) has `xrEnded`
  in its result; `browser reload` lets the page offer a new session.
- Press a UI button with the controller ray in one command:
  `xr press-ui --input-json '{"panel":"Hud","selector":"#play-button"}'`, then
  `clock advance 1s --until "input last done"`. It aims, checks what the ray is
  on and selects only then; a miss is `press_ui_missed` in the report's
  `inputs[]`, naming what the ray is on.
- Looking around takes one frame: after `xr look-at` or `xr set-transform` on
  the headset, run `clock advance 1f` before you read the image.
- `browser interact` and `ecs set-component` apply at once. Use them to set up a
  scenario, not as proof that a user can do it. An interact batch can't hold a
  `wait`: split it and run `clock advance` between the calls.
- `ecs pause|resume|step`, `browser filmstrip` and `browser profile` answer
  `clock_owns_time`; run the `clock advance` the error names.
- Name entities in conditions as `#12`, `'mug'`, or a built-in: `player`,
  `headset`, `controller-left|right`, `hand-left|right` (these two need XR).
  Find them with `ecs find --input-json '{"namePattern":"mug"}'`, fields with
  `ecs components`, and `xr` target names with `xr list-targets`.
- Quote each condition as one shell word, with names in single quotes inside:
  `"enters Grabbed on 'mug'"`. Put `js` conditions in single quotes:
  `'js $obj("lamp").intensity > 0'`.

## Example: press a button with a hand

```bash
npx @iwsdk/cli xr set-input-mode --input-json '{"mode":"hand"}'
npx @iwsdk/cli xr run-sequence --input-json '{"device":"hand-right","steps":[{"target":"start-button","press":{}}]}'
npx @iwsdk/cli clock advance 3s --until "input last done" --until error --trace "Score.value on 'game'" --raw \
  | jq '{exit, stop: .stop.reason, before: .trace[0].start.value, after: .trace[0].end.value, image: .capture.files[0]}'
```

A press result reports contact, not a click: the traced state (or `ui inspect`
on the control) is the proof.

## Example: find when it breaks

```bash
npx @iwsdk/cli clock advance 30s --until error --capture none --raw | jq '{exit, frame: .stop.frame, error: .errors[0].message}'
# exit 5 at frame N = 400: load the page again (send the same inputs) and stop before it
npx @iwsdk/cli browser reload
npx @iwsdk/cli clock advance @399f
# now read state (ecs query, browser screenshot), then step into the throw
npx @iwsdk/cli clock advance 1f --until error --raw
```

## Retry and the journal

- **Retry:** `browser reload` loads a fresh page (same run, storage kept);
  `dev restart` starts a new run. The same commands give the same frames.
- **After you edit code**, the run keeps its old code (`clock status` shows
  `codeChanged`). Run `browser reload` for a fresh page on the new code.
- **"Sometimes" bugs:** `dev restart --seed <n>` for several seeds, then the
  same commands.
- **The journal** (`clock status --raw | jq -r .journal.file`) logs what reached
  the app, in order, with each advance's result: read it, don't run it.
- The state digest covers ECS fields and world matrices only, not UI text, the
  DOM or plain JS state: check those with a `js` condition.

## Limits

- Frames have a fixed length: 60 Hz flat, the session's rate in XR (90 Hz on the
  default `metaQuest3`; reports give `frameRateHz`). Loading takes no app time.
- Sound runs on app time: `currentTime`, `ended`, `AudioUtils.isPlaying` and
  autoplay follow the frames and stop while frozen, the same in every run.
  Nothing is audible, and AnalyserNode data still follows real time.
- Each run starts with empty storage, the date 2026-01-01T00:00:00Z and
  `--seed` (default 1).
  Create a returning user's saved state inside the run.
- Not reproducible: logic that depends on garbage collection (WeakRef,
  FinalizationRegistry; reports note them) or AnalyserNode data. `VITE_*`
  variables and `.env` files must be the same for the same run.
- A frame that never ends is stopped after 15-60 s as `stalled`.
- Lengths are at most 600s.

## Other websites

The Node runtime loads only from the dev server. A request to another site
fails, the app goes on, and the logs have one line: `Skipped https://<site>: …`.
An app that needs such a file before its first frame (an asset with the default
priority) does not start. There is no setting to allow a site. Use one of these,
in this order:

1. Browser mode, which loads from any site: restart with
   `--runtime chromium`.
2. Copy the file into `public/` and load it from there
   (`public/models/chair.glb` is `/models/chair.glb`).
3. For data that cannot be copied, such as an API: a `server.proxy` route in the
   app's `vite.config.ts`, one site per route. It exists only in development, so
   write `import.meta.env.DEV ? '/my-api' : 'https://api.example.com'`. A live
   website also needs CORS on the API; a headset app (`build:metavr`) needs the
   site in `native.network.allow` in `iwsdk.config.json`. Never proxy scripts:
   the Node runtime does not sandbox the code it runs.

## Recovery

| error                                   | do                                                                                                                                                                                           |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `clock_needs_agent_time`                | restart with `--runtime node --clock agent`, or use the real-time tools                                                                                                                      |
| `clock_busy`                            | an advance, page load, a command on the page or a `browser run` is running: poll `clock status` and retry (`clock cancel` stops only an advance)                                             |
| `clock_owns_time`                       | run the `clock advance` the error names                                                                                                                                                      |
| `clock_bad_condition`                   | fix the quoting (one shell word, one line); check the grammar in `--help-all`                                                                                                                |
| `clock_unknown_component` / `_field`    | look up names with `ecs components`                                                                                                                                                          |
| `clock_entity_not_found` / `_ambiguous` | `ecs find`, then use `#<index>`; controllers and hands need XR                                                                                                                               |
| exit 4 `stalled` / `crashed`            | read `stop.stack`, fix the code, then `browser reload`                                                                                                                                       |
| `clock_page_replaced`                   | the command navigated, hung or killed its page (relaunched): `applied` means it ran, don't retry; `not_executed` means the page never read it, retry                                         |
| `clock_still_running`                   | not returned by the deadline (`applied`: running; `outcome_unknown`: the page had not read it yet): don't retry; wait for `clock status` (the watchdog stops a hang and relaunches the page) |
| `clock_runtime_lost`                    | `browser reload` (or `runtime recover`) for a new run                                                                                                                                        |

Stop with `npx @iwsdk/cli dev down` when the task is done.
