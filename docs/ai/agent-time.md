---
outline: [2, 3]
---

# Agent Time

On **agent time** the app stops between frames and only the agent moves its clock. It works in Node sessions
started with `--clock agent`. Run time forward with `iwsdk clock advance <length> --until <condition>`. The advance
stops at the end of the first frame where the condition holds, saves that frame as a PNG, and returns a report and
an exit code. Timers, animations, physics and `performance.now()` all follow app time, and an advance runs as fast
as the CPU allows. On a host without a GPU that is usually faster than real time, and no frame is skipped.

Runs are deterministic: the same commands on the same code and seed give the same frames and the same state. Every
command that changes state is logged in the run's journal, a record of what reached the app, in order.

This page teaches the workflow. The CLI help is the contract: `iwsdk clock --help` covers the essentials,
`iwsdk clock --help-all` is the reference (every flag, condition, report field and recipe), and
`iwsdk clock <command> --help` covers one command. Run `iwsdk` as `npx @iwsdk/cli` in an app. Over MCP
(`iwsdk mcp stdio`), the tools are `clock_status`, `clock_advance` and `clock_cancel`. Agents in an
app get the same workflow in the `iwsdk-agent-time` project skill; `npx @iwsdk/cli agents sync` installs or refreshes
it in an existing app.

## When to use it

| Use agent time (`--runtime node --clock agent`)                                                     | Use real time (Chromium)                                                               |
| --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Checking that an interaction, throw, animation or timed transition happens                          | Performance, frame pacing, `browser profile`, anything about how long a frame takes    |
| Stopping on the exact frame something happens (`--until`), and reading values per frame (`--trace`) | Bugs that need uneven frame times (tunnelling at low fps) or slow loading (load races) |
| Finding the frame where an error first happens, and the state just before it                        | Listening to sound, or audio analysis (no audio output; analyser data is real-time)    |
| Trying a step again from a fresh page, or sweeping seeds for "sometimes" bugs                       | The scene editor, or HTML layout (the Node runtime has neither)                        |
| A check that gives the same frames every time on the same commands                                  | A person watching (collaborate mode), or a physical headset                            |

Agent time needs the Node runtime. If `dev up --runtime node` answers `runtime_unavailable`, the host can't run it
(see [Node Runtime](./node-runtime)). Then use a real-time Chromium session with `ecs pause`/`ecs step` (see
[Workflows](./workflows#runtime-entity-debugging)).

## Start and stop

Run every `npx @iwsdk/cli` command from the app's root (the folder with its `package.json`): `cd <app> && npx
@iwsdk/cli …`. From anywhere else npx fetches the published CLI, which finds no app ("No IWSDK app found").

```bash
cd <app>
npx @iwsdk/cli dev up --ai-mode agent --runtime node --clock agent --raw
```

- **Exit 0:** the app is ready and frozen at its first ready frame. The output's `.clock` is the startup report, and
  `.clock.capture.files[0]` is the startup image.
- **Exit 2:** the session is up but the app isn't ready. Read `.clock.errors`, fix the code, then run
  `iwsdk browser reload`. This exit 2 has nothing to do with `clock advance`'s exit 2.
- **Exit 1:** nothing started. Read the error code, for example `runtime_unavailable` or `runtime_boot_timeout`.

Ready means `World.create` has finished without an error (a page that never loads `@iwsdk/core` is ready at its `load` event; a failed asset or level load, or an entry module that fails to load, is not ready), but some scene setup still runs over the following frames. Before you judge
the first image, let loading settle:

```bash
npx @iwsdk/cli clock advance 3s --until "quiet for 500ms" --raw
```

End the session with `iwsdk dev down`. Each app directory can have one agent-time session.

The Node runtime runs the app only: `ui render-preview` and the other scene editor commands answer
`editor_unavailable`. To look at a panel, advance and read `.capture.files[0]`, or run `browser screenshot`;
`ui inspect` reads its elements and text.

## The loop

Every task is the same loop:

1. **Read the state while frozen.** Use `ecs find`, `ecs query`, `xr list-targets`, `xr get-transform` or
   `clock status`. Reads and edits don't move time.
2. **Send the input.** An `xr` input replies `{"queued": true, "input": "in-5"}` and takes effect in the next frame.
3. **Advance until something happens:** `clock advance <length> --until <what you expect> --until error --raw`.
   The length is the most app time you allow. `--until error` stops on the first app error (exit 5). Add `--trace`
   for any value you want frame by frame.
4. **Read the exit code, the report and the image.** Then decide the next input.

**Frozen at frame N** means frame N has run, and whatever you send reaches the app in frame N+1. Prefer time lengths
(`2s`, `500ms`) over frame counts, because the frame length changes when XR starts. It is 1/60 s in the flat view
and the XR session's nominal rate in XR: 90 Hz on the default `metaQuest3` device. Every report gives `frameRateHz`.

**Enter XR:**

```bash
npx @iwsdk/cli xr enter && npx @iwsdk/cli clock advance 2s --until "xr presenting" --raw
```

Unlike other `xr` inputs, `xr enter` takes effect at once: the session starts before the next frame, so this advance
usually stops after its first frame (`trueAtStart`).

### Advance exit codes

| exit | `stop.reason`                                | meaning and next step                                                                                     |
| ---- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 0    | `condition`, or `duration` with no `--until` | It stopped as asked. Check `stop.fired` to see which condition fired.                                     |
| 1    | none                                         | It didn't run. Read the error JSON on stderr (see [Troubleshooting](#troubleshooting)).                   |
| 2    | `duration`                                   | No `--until` held within the length. Read `stop.unmet` to see why, and look at the image.                 |
| 3    | `cancelled`, `wall_budget`, `navigation`     | It stopped early, at a frame boundary. For `wall_budget`, raise `--wall-budget` or shorten the length.    |
| 4    | `stalled`, `crashed`, `condition_error`      | It failed. After `stalled` or `crashed` a fresh page has loaded. `stop.stack` shows where the frame hung. |
| 5    | `condition`                                  | An `error` condition fired. `errors[0]` holds the message and stack.                                      |

App errors don't change the exit code unless you pass `--until error`, so always add it while you test.

**Something that must stay true:** pass its failure as `--until`, so **exit 2 is the pass**. For example,
`clock advance 2s --until "distance 'hud' headset > 0.3"` passes when it returns 2.

## Read the report

Use `--raw` to get the report as plain JSON, and keep only the fields you need with `jq`. Every field is listed in
`--help-all` under "The report, every field".

| field                                 | what it tells you                                                                                                                                                                 |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `exit`, `stop.reason`, `stop.frame`   | how and where the advance stopped                                                                                                                                                 |
| `stop.fired[]`                        | which `--until` fired (`until` is its index), and on which `entities`. `trueAtStart: true` means it already held, so the advance stopped after one frame. Use `becomes`           |
| `stop.unmet[]`                        | the conditions that didn't fire: `closest {frame, value}`, `last`, `parts[]` for `&&`, `longestMs` for `for`, `matched: false` (it never held), `neverDefined`, `unavailableFrom` |
| `trace[]`                             | one entry per `--trace`: `start`, `end`, `firstChange`, `min` and `max`, each `{frame, timeMs, value}`; `file` has every frame as JSON lines                                      |
| `errors[]`, `logs.counts`             | app errors (`{frame, name, message, stack}`) and log counts; `logs.file` has the entries                                                                                          |
| `inputs[]`, `pendingInputs[]`         | inputs that finished in this advance (`appliedAtFrame`, `doneAtFrame`, `result` or `error`), and inputs still running                                                             |
| `capture.files`, `capture.sheet`      | the image of the last frame; with `--capture every:<N>`, one image every N frames plus a contact sheet (`capture.sheetError` says why it could not be written)                    |
| `ecs.changes`, `created`, `destroyed` | what changed in ECS during the advance                                                                                                                                            |
| `from`, `to`, `frameRateHz`, `file`   | the frame and app time at each end, the frame rate, and the report's own file                                                                                                     |

Look at the image whenever the claim is visual. Prove behaviour with conditions, traces and ECS reads.

## Inputs

- **XR first.** Every `xr` input except `xr enter` needs an XR session ("No active XR session" otherwise):
  `iwsdk xr enter && iwsdk clock advance 2s --until "xr presenting"`.
- **Queued.** `xr` inputs apply in order, in the next frame. Inputs with a `duration` (in seconds) play out over the
  frames that follow. `--until "input last done"` waits for the last one to finish, and `inputs idle` waits for all
  of them.
- **Device state persists.** A pressed button stays pressed and a pose stays put until you change it.
  `clock status --raw | jq .held` lists what is held. Hand commands need
  `xr set-input-mode --input-json '{"mode":"hand"}'` first.
- **Looking around takes one frame.** The image shows the frame the app is frozen at. After `xr look-at` or
  `xr set-transform` on the headset, run `clock advance 1f`, then read `capture.files[0]`.
- **Immediate commands.** `browser interact` reaches the page at once (a `click` is down and up in the same frame),
  and `ecs set-component` changes the value at once; the image shows it after the next frame. Use them to set up a
  scenario. They don't prove that a user can do it.
- **Commands that would wait for time** (`ecs pause`, `ecs resume`, `ecs step`, `browser filmstrip`,
  `browser profile`, `waitForTimeout` in `browser run`) answer `clock_owns_time` and name the `clock advance` to use
  instead.

## Find entities

- `iwsdk ecs find --input-json '{"namePattern":"mug"}'` lists matching entities with their index and name.
  `'{}'` lists up to 50 (`total` gives the count); narrow with `namePattern` or `withComponents`.
- `ecs query`, `ecs set-component` and `ui inspect` take the `entityIndex` that `ecs find` returns, not a name.
- `iwsdk ecs components` lists component fields, so you know what `Component.field` to write. A vector field is
  read one component at a time: `Object3D.worldPosition[1]` (0, 1, 2 = x, y, z), in conditions and traces alike.
- `iwsdk xr list-targets` lists the names that `xr` inputs understand, UIKitML element IDs included.

In conditions and traces, write an entity as `#12`, `'mug'`, or a built-in: `player`, `headset`, `controller-left`,
`controller-right`, `hand-left`, `hand-right`. Controllers and hands need XR. A name shared by several entities is
an error that lists their indexes, so use `#<index>` instead. Conditions use world metres, and `xr` positions are in
rig space (the rig starts at the world origin).

## Worked examples

Run these after `dev up` and the "quiet" advance. The entity and component names are examples: find yours with
`ecs find` and `xr list-targets`.

### Press a UI button with a hand and check a counter

```bash
npx @iwsdk/cli xr enter && npx @iwsdk/cli clock advance 2s --until "xr presenting" --raw
npx @iwsdk/cli xr set-input-mode --input-json '{"mode":"hand"}'
npx @iwsdk/cli xr run-sequence --input-json '{"device":"hand-right","steps":[{"target":"counter-button","press":{}}]}'
npx @iwsdk/cli clock advance 3s --until "input last done" --until error \
  --trace "Counter.value on 'counter'" --raw > press.json; echo "exit $?"
jq '{exit, stop: .stop.reason, start: .trace[0].start.value, end: .trace[0].end.value,
     press: .inputs[-1].result, image: .capture.files[0]}' press.json
```

Exit 0 with `end` one higher than `start` is the pass. `press` pokes with the index fingertip and pulls back.
Its result reports contact, not a click, so the counter is the proof. If the counter isn't in ECS, read it after the
advance with `ui inspect`, or trace a `js` expression. Put anything with `$` in single quotes, with double quotes
inside: `--trace 'js $obj("lamp").intensity'`.

### Grab and throw with a controller, and trace the flight

```bash
npx @iwsdk/cli xr enter && npx @iwsdk/cli clock advance 2s --until "xr presenting" --raw
npx @iwsdk/cli xr set-transform --input-json '{"device":"controller-right","position":"ball"}'
npx @iwsdk/cli clock advance 1f
npx @iwsdk/cli xr set-gamepad-state --input-json '{"device":"controller-right","buttons":[{"index":1,"value":1}]}'
npx @iwsdk/cli clock advance 1s --until "enters Grabbed on 'ball'" --until error --raw | jq '{exit: .exit, stop}'
npx @iwsdk/cli xr get-transform --input-json '{"device":"controller-right"}'
npx @iwsdk/cli xr animate-to --input-json '{"device":"controller-right","position":{"x":0.1,"y":1.5,"z":-0.9},"duration":0.2,"buttons":[{"index":1,"value":0}]}'
npx @iwsdk/cli clock advance 10s --until "speed 'ball' < 0.01 for 300ms" --until error \
  --trace "Object3D.worldPosition[1] on 'ball'" --raw \
  | jq '{exit, stop: .stop.reason, height: .trace[0] | {start, max, last: .["end"]}, image: .capture.files[0]}'
```

The `animate-to` position is in rig metres, not relative to the ball: pick it from the pose `xr get-transform` gives
(here about 0.5 m forward and up of the controller). Copied unchanged into an app whose ball is far away, it throws
at tens of m/s. Read the flight from the height trace or where the ball lands: a `speed` trace of a physics body can
spike to 2-3× its real speed in single frames when the physics step runs at another rate than the frames (XR at
90 Hz), so its `max` overstates the throw.

If the app respawns the ball after it lands, the rest condition never holds: stop on the landing instead
(`--until "Object3D.worldPosition[1] < 0.3 on 'ball'"`).

Button 1 is squeeze. `buttons` in `animate-to` releases in the last frame of the motion; use a `duration` of 0.15 s or
more so the throw keeps its speed. Exit 2 on the last advance means the ball never came to rest within 10 s: look at
`stop.unmet[0].closest` and the image. Add `--capture every:10` to get a contact sheet of the flight in
`capture.sheet`.

### Find when it breaks

```bash
npx @iwsdk/cli clock advance 30s --until error --capture none --raw \
  | jq '{exit, frame: .stop.frame, error: .errors[0] | {message, stack}}'
```

Exit 5 means `N = stop.frame` is the frame that threw. To see the state just before it, load the page again, send
the same inputs, and run to frame N-1 (the same commands give the same frames). For N = 400:

```bash
npx @iwsdk/cli browser reload              # a fresh page (send the same inputs again here, if any)
npx @iwsdk/cli clock advance @399f        # now at frame 399, frozen before the throw
npx @iwsdk/cli ecs query --input-json '{"entityIndex":12,"components":["Health"]}'
npx @iwsdk/cli clock advance 1f --until error --raw    # exit 5 again: the throw is in this frame
```

If the error happened in the advance's first frame, you are already at N-1, and `@<N-1>f` does nothing. Errors
during the page load have their own recipe in `--help-all` ("Errors during page load").

## Retry and the journal

- **Retry:** `iwsdk browser reload` loads a fresh page in the same run (storage kept); `iwsdk dev restart` starts a new
  run (empty storage, the date and seed from the start). The same commands then give the same frames.
- **After a code change:** the run keeps the code it booted with, and `clock status` shows the changed files in
  `codeChanged`. Run `iwsdk browser reload` to continue on a fresh page with the new code.
- **"Sometimes" bugs:** randomness comes from `--seed` (default 1). Restart with `iwsdk dev restart --seed <n>` for a
  few seeds and run the same commands.
- **The journal** (`clock status --raw | jq -r .journal.file`, `run-<k>/journal.log`) logs every state-changing
  command when the page starts running it, the result of every advance, page loads and relaunches. A command the page
  never read (it was dying already) is not logged. It is for reading (what ran, in what order), not a script to run
  again.

## Limits

- **Fixed frame rate.** Every frame has the same length, 60 Hz flat and the session's rate in XR. Bugs that need
  dropped or uneven frames need a real-time session.
- **Loading takes no app time.** A fetch or decode finishes before the next frame, so load races don't reproduce.
- **Sound runs on app time.** `AudioContext.currentTime` and AudioParam values follow the frames and stop while the
  page is frozen. A source's `ended` fires at the app time its start plus duration (divided by the playback rate)
  is reached; a looping source ends only at `stop()`. App logic that reads sound state (`AudioUtils.isPlaying`,
  `onended`, autoplay) is therefore the same in every run of the same commands. Nothing is audible, and AnalyserNode data
  (the rendered samples) still follows real time.
- **Storage is per run.** A run starts with empty storage, the date 2026-01-01T00:00:00Z and the seed. Storage
  persists across page loads within the run, and `timeMs` restarts at 0 on each page (`p1`, `p2`, …). To test a
  returning user, create their saved state inside the run.
- **A frame that never ends** (code that waits for time inside one frame, or an endless loop) is stopped after 15 to
  60 s and reported as `stalled` with `stop.stack`, and a fresh page loads.
- **Not reproducible:** app logic that depends on garbage collection (WeakRef, FinalizationRegistry; the report notes
  them when the app's own code creates them) or on AnalyserNode data. The same commands give the same run only in the
  same environment: `VITE_*` variables and `.env` files that change the app must be the same.
- **The digest** covers ECS component fields and world matrices only. Pixels, logs, sound, the DOM, UIKit text and
  plain JavaScript state are not in it, so the same digest can come with a different UI. Put what you check
  into an exit code: an `--until` on ECS state, or a `js` condition that reads the UI or JS value.
- **Pixels** can differ between hosts; the state digest doesn't.
- **Lengths** are at most 600 s, and the default wall budget is 120 s of real time. Raise `--wall-budget` for long
  lengths. One advance writes at most 300 images. Journals are kept for every run; images and storage for the last
  5 runs.

## Troubleshooting

Errors are JSON on stderr with exit 1. `--help-all` lists every code.

| error or symptom                                   | what to do                                                                                                                                                                                                                                                                                  |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `clock_needs_agent_time`                           | The session runs on real time. Restart with `dev up --ai-mode agent --runtime node --clock agent`, or keep using the real-time tools.                                                                                                                                                       |
| `runtime_unavailable` on `dev up`                  | This host can't run the Node runtime ([Node Runtime](./node-runtime)). Use a real-time Chromium session.                                                                                                                                                                                    |
| `clock_busy`                                       | An advance is running, a page is loading, a command is still running on the page (or settling), or a `browser run` script holds the page. Poll `clock status` and retry; `clock cancel` stops only an advance.                                                                              |
| `clock_owns_time`                                  | The command would wait for time. Run the `clock advance` the error names.                                                                                                                                                                                                                   |
| `clock_bad_condition`                              | Check the quoting: one shell word per condition, names in single quotes inside double quotes, `js` conditions in single quotes, and one line only.                                                                                                                                          |
| `clock_unknown_component`, `clock_unknown_field`   | Look up the names with `ecs components`. A component that loads later needs `--allow-unloaded`.                                                                                                                                                                                             |
| `clock_vector_needs_index`                         | Add the index: `Object3D.worldPosition[1]`.                                                                                                                                                                                                                                                 |
| `clock_entity_not_found`, `clock_entity_ambiguous` | Find the entity with `ecs find` and use `#<index>`. `controller-*` and `hand-*` need XR.                                                                                                                                                                                                    |
| `clock_bad_length`                                 | Lengths run from 1f to 600s; an `@` target can't be in the past.                                                                                                                                                                                                                            |
| `clock_app_not_ready`, `dev up` exit 2             | The app hasn't started. Read the startup report's `errors`, fix the code, and run `browser reload`.                                                                                                                                                                                         |
| exit 4 `stalled` or `crashed`                      | A fresh page has loaded. Read `stop.stack` (or the crash in `browser logs`), fix the code, then `browser reload`. After `crashed`, `Date.now()` continues from the advance's planned end (it never goes back).                                                                              |
| exit 3 `navigation`                                | The app loaded another page (`stop.detail`). Frames, inputs and advances restart on the new page; carry on there.                                                                                                                                                                           |
| `codeChanged` is not `null`                        | The run still has the old code. `browser reload` for a fresh page on the new code.                                                                                                                                                                                                          |
| `clock_page_replaced`                              | The command's page navigated, hung or died (relaunched in the same run). `outcome: applied`: it ran and is journaled, don't retry it. `outcome: not_executed`: the page was lost before it read the command; retry on the new page.                                                         |
| `clock_still_running`                              | The command had not returned by the caller's deadline: don't retry it. `outcome: applied`: its page code runs (journaled); `outcome_unknown`: the page had not read it yet. Other commands answer `clock_busy` until it returns, or until the watchdog stops it and the page is relaunched. |
| `clock_runtime_lost`                               | The runtime was retired after an error. `browser reload` (or `runtime recover`) starts a new run.                                                                                                                                                                                           |
| `clock_bad_output_dir`                             | `--output-dir` can't be created or written. Nothing ran; pass a writable directory or leave it out.                                                                                                                                                                                         |
| `runtime_boot_timeout`                             | `dev up` waited longer than `--timeout` (default 180000). Check `dev logs` and raise `--timeout` for a slow first build.                                                                                                                                                                    |
| `runtime_transport_silent`                         | The CLI heard nothing from the dev server for 60 s. Check `dev status`; the advance may still be running (`clock status`).                                                                                                                                                                  |

## Costs

Measured on a Linux server without a GPU (CPU rendering); your app will differ.

- **A frame** without drawing takes about 0.14 ms on poke and about 1.3 ms on a heavy app (a large showcase scene). A
  drawn XR frame takes about 125 ms (the physics example). Only captured frames are drawn, so `--capture last` (the
  default) is cheap, `--capture none` is cheaper, and `every:<N>` adds one draw per image.
- **A page load** (`browser reload`, a navigation, a relaunch) starts a fresh runtime and boots to ready: about
  3.2 s on poke and 6 s on a large showcase scene, about the same as a real-time reload (3.4-3.6 s on poke). A session
  cache of dev-server responses makes the loads after the first about 0.65 s faster. It lives in
  `.iwsdk/runtime/clock/http-cache/<session>/` (about 85-110 MB for an IWSDK app, capped at 256 MB), is removed by
  `dev down`, and is off with `IWSDK_CLOCK_HTTP_CACHE=0`.
- **A stall** takes 15-60 s to detect, then a fresh page boots.
