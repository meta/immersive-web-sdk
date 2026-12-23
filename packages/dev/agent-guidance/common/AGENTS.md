# IWSDK app (IWSDK preview)

This app was created by the **IWSDK preview** (`@iwsdk/dev`, bin `iwsdk`). It runs headless in the
Node runtime on **agent time**: the app is frozen between frames, and only
`npx @iwsdk/dev clock advance` moves its clock. Everything happens through the CLI; there is no browser
window, no editor and no MCP server. Needs Node 24. Trust this file and the project skills over
what you remember about IWSDK (it changes faster than training data).

## Writing app code: the API without spelunking

Invoke the **`iwsdk-app-api`** skill before writing code: systems and queries, component values (`getValue` is
`T | null`: assert with `!` where the query guarantees the component; vectors only via `getVectorView`), meshes
from the three.js classes `@iwsdk/core` re-exports, controller buttons (`this.input.xr.gamepads.right`),
grip/ray spaces and holding a tool, Hovered/Pressed, grabbing, physics impulses, audio, UIKitML clicks. For
anything else ask the offline API reference, not `node_modules`:

```bash
npx @iwsdk/dev reference search "thumbstick axes"     # keywords; then:
npx @iwsdk/dev reference api PhysicsManipulation     # one API, with its signature and docs
```

## Systems that can be rebuilt

Do anything you want in Three.js, as long as your system can rebuild it from components.

- Keep everything that must survive in components: score, timers, phase, velocity, random seed. Three.js objects are a
  view of them.
- Set up from current component values, for entities that already exist as well as new ones. After a hot reload no
  change event fires. `subscribe('qualify', fn, true)` also calls `fn` for the entities that match already.
- Clean up everything the system created or changed: listeners, objects, materials, and any property it replaced on an
  imported model. Push each undo into `this.cleanupFuncs`. If you override `destroy()`, call `super.destroy()`.
- If a transition must resume part-way, store its progress or start time in a component.
- Play sounds and other one-time outputs when something happens during play, not during setup.
- Purely cosmetic state may be lost if the system says so in a comment.

Give each system its own file that exports only systems, and declare components in another file. Then an edit to it is
applied in the running app, with the game state kept (`dev.hotSystems` in `iwsdk.config.json`). Any other edit loads a
fresh page. If an edit left duplicates or lost state, run `npx @iwsdk/dev ecs check-reload`; it is not needed after
every edit.

## What create made, and what you replace

A neutral **studio environment** and no app content. The environment is declarative: the floor and the low stage
come from `@iwsdk/core` (`...studioEnvironmentAssets()` in `src/assets.ts`, placed by the scene nodes `studio-floor`
and `stage`); the sky gradient (`DomeGradient` on the scene root) that the floor fades into (`DomeFade`), image-based
light, a shadow-casting key light and a fill light are in `public/scenes/main.iwsdk.scene.json`. It looks decent on
its own; **make it fit the request**: recolour the sky and lights for the mood (night, sunset, space, underwater),
theme the floor and stage (`studioEnvironmentAssets({ floorColor, lineColor, lineOpacity, stageColor, inlayColor,
floorSize, stageRadius })`, CSS colours), add set dressing that belongs to the theme (a table, walls, props), or
remove the stage (its node) or the whole studio (the spread and both nodes) for your own set. An app that only adds
its objects in front of a grey studio looks unfinished.

There is no UI panel unless `create --title "<name>"` added one: a small title panel showing that name with an Enter
XR button for the flat page (`public/ui/title.uikitml`, `src/title-panel`, scene node `title-panel`). It is the app's
own: keep it, restyle it, move it, or delete it (node, asset entry, system). Put the app's controls (start, reset,
settings) on a world-space panel and press them with `xr press-ui`; a flat page needs only an Enter XR button that
calls `world.launchXR()` (`page interact` is for that flat page). `npx @iwsdk/dev check` lists template placeholders still in the app (a
title panel that only shows the title once the app has its own content counts), UI panel placement problems and type
errors.

## UI panels people can read, out of the way

Panels often fail because they are too small to read, sit over the play area, or are cut off. Place every world-space
panel by this rule, then confirm it with `npx @iwsdk/dev ui placement` (or `npx @iwsdk/dev check`):

- **Size:** a UIKit px is 1 cm at panel scale 1, so use **scale ≈ 0.1 × distance in m** (scale 0.1 at 1 m, 0.2 at
  2 m) with **body text ≥ 28 px, headings ≥ 36 px**. Text should be at least 1.4° tall.
- **Distance:** 0.8-2 m for panels a person reads or presses; nothing closer than 0.5 m.
- **Where:** off the interaction axis, to the side of the hand that does not act (left, for a right-handed tool),
  about 25-35° off centre, angled to face the player (`rotationDeg` y toward the start position), between chest and
  eye height (y 1.0-1.6). Never over the play area (the pin deck, the pads, the drawing space, the targets) and never
  between the player and what they aim at.
- **Inside the front view:** within about 45° left/right and 40° up/down of straight ahead from the XR start pose
  (head at `[0, 1.6, 0]` looking down -Z).
- A score or status line can also go on a wall or an object in the scene at the same angular size.

## Run every command from the app root

`create` printed an absolute `projectRoot`. In that directory, run `npx @iwsdk/dev …`, or
`npx @iwsdk/dev -C <projectRoot> …` when you cannot cd. From another directory the CLI answers `no_app`.

## The loop

```bash
npx @iwsdk/dev clock advance 3s       # starts the app (once, 5-20 s); exit 0 = it ran with no app error
# write code, then:
npx @iwsdk/dev clock advance 3s       # applies your edit first; the summary says what happened
npx @iwsdk/dev page screenshot --output-file artifacts/after.png
npx @iwsdk/dev check                  # before you finish
```

- Nothing to start or stop. The first command that needs the app starts it; after you edit code, the next command
  applies it first. An edit to a systems file replaces those systems on the same page (`session.event: "updated"`).
  Any other edit loads a fresh page (`"reloaded"`) and re-enters XR if the old page was in XR; an unused session stops itself 15 min after its last command. `npx @iwsdk/dev help session` has the details.
- A systems edit that fails answers `app_update_failed`: the previous version still runs. Fix the file and run the same
  command again.
- A fresh page that does not load answers `clock_app_not_ready` with the errors (`error.details.errors`): fix the
  code and run the same command again.
- Reads and edits (ecs, ui inspect, screenshot) never move time. Inputs (xr, page interact) take
  effect in the next advanced frame. After an `ecs set-component` whose effect you check next (a system
  reacting, a mesh moving), run `npx @iwsdk/dev clock advance 1f` first: no frame runs between commands.
- `clock advance` exit codes: 0 it ran (a condition held, the length ran out, or it stopped early:
  `data.stop.reason` and the summary say which, "did NOT happen within …" included), 1 it failed (read
  `error.code` and `error.next`), 4 the app stalled or crashed (a fresh page loaded), 5 the app threw (the summary
  names the error with file:line). Invoke the `iwsdk-agent-time` skill before your first advance;
  `npx @iwsdk/dev clock --help-all` is the full condition grammar with recipes (grab, throw, teleport, two hands, timing).
- The app loads only from its own dev server. For a file or API on another website, copy the file into `public/`, or see
  "Other websites" in the `iwsdk-agent-time` skill. A `Skipped https://…` line in `page logs` names a site it did not load.
- `npx @iwsdk/dev status` → `.data.forPeople`: give it to a person who wants to play the app in their own browser
  (HTTPS with a self-signed certificate: they accept the warning once). Their page runs in real time on its own
  and does not touch your session. A person runs the app with `npm run dev`.

## Output: one shape for every command

Every command prints exactly one JSON document on **stdout**, success or failure. `2>&1` is never needed, but safe:
progress goes to stderr only on a terminal or a separate stderr. `--raw` is accepted and changes nothing.

```text
{"ok": true,  "summary": "<one sentence>", "data": <the answer>, "session": {"run", "page", "frame", …}}
{"ok": false, "summary": "…", "error": {"code", "message", "next"?, "details"?}}
```

- `summary` says what happened in one sentence (for `clock advance`: the stop reason, frames, the last image and the
  first app error with file:line). Read it first.
- `session` is on every reply that talks to the app. `session.event` says when this command started the app
  (`started`), applied your edits (`updated`: same page; `reloaded`: a fresh one, with `because`, `xr`, `droppedInputs`) or restarted the server
  (`restarted`). A `page` that changed since your last command means the page was replaced.
- Exit 0: the command ran and its answer is in the JSON (also "the condition did not hold" and `check` findings).
  Exit 1: it failed (`error.next` has runnable commands). `clock advance` adds 4 (the app stalled or crashed) and 5
  (the app threw).

```bash
npx @iwsdk/dev clock advance 2s --until error | jq -r '.summary'
npx @iwsdk/dev ecs find --name-pattern ball | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d["data"]["entities"] if d["ok"] else d["error"])'
```

`data` is the answer itself: the advance report (`.data.stop`, `.data.capture.files[0]`, `.data.inputs`,
`.data.audio`), `ecs find` → `.data.entities`, `xr list-targets` → `.data.targets`, `page logs` → `.data` is an
array of entries. The skills' jq paths (`.stop.reason`) are relative to `.data`. Screenshots are always written to a
file: `.data.screenshotPath` (or `--output-file <png>`); the image is never printed. A request with a mistake fails
with what to send instead (a misspelt flag, field or target name gets a "did you mean"); nothing is rewritten for you.

## Missing or outdated Visual C++ runtime on Windows

The first command answers `runtime_unavailable` with `error.details.reason: "vc_runtime_missing"`:

```text
{"ok": false, "summary": "…", "error": {"code": "runtime_unavailable", "message": "The Node runtime cannot run on this Windows host: the Microsoft Visual C++ Redistributable (x64) is not installed (missing VCRUNTIME140.dll). …",
  "next": ["winget install --id Microsoft.VCRedist.2015+.x64 -e --accept-package-agreements --accept-source-agreements", "powershell -NoProfile -Command \"try { Invoke-WebRequest … } catch { throw }\"", "if (Set-Location -LiteralPath 'C:\\app' -PassThru) { npx @iwsdk/dev clock advance 3s }"],
  "details": {"reason": "vc_runtime_missing", "missingDlls": ["VCRUNTIME140.dll"], "needsAdmin": true, "stopped": true}}}
```

1. Tell the user that Windows will ask them for administrator approval, then run `next[0]` (winget); if winget is
   not found, run `next[1]` instead.
2. The person at the machine must approve the UAC prompt. If the install fails or is declined, ask them to install it;
   do not retry in a loop.
3. Run your command again (`next[2]`). Nothing else needs restarting (only an installer exit code 3010 asks for a
   Windows restart: ask the person).

## Look, act, verify

| Goal                            | Command                                                                                                                                   |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| see the app                     | `npx @iwsdk/dev page screenshot --output-file <png>` (or the advance's `.capture.files[0]`)                                               |
| console errors                  | `npx @iwsdk/dev page logs --count 50` (no `--level` filter: it hides errors)                                                              |
| find entities                   | `npx @iwsdk/dev ecs find --name-pattern robot` → `entityIndex`                                                                            |
| read / change state             | `npx @iwsdk/dev ecs query --entity-index 12`, `ecs set-component` (one `--field` + `--value`, or `--values '{"field": value}'`)           |
| enter XR                        | `npx @iwsdk/dev xr enter` (answers `presenting: true`)                                                                                    |
| press / grab with a hand        | `npx @iwsdk/dev xr set-input-mode --mode hand`, then `xr run-sequence` (the `iwsdk-grab` skill)                                           |
| point and click a controller    | `xr look-at` + `clock advance 1f`; `ecs query` shows the `Hovered` tag when the ray is on it; then `xr select` (the `iwsdk-ray` skill)    |
| press a UI button in XR         | `npx @iwsdk/dev xr press-ui --panel Hud --selector '#play'` then `clock advance 1s --until "input last done"` (a miss: `press_ui_missed`) |
| wait for a state                | `npx @iwsdk/dev clock advance 2s --until "becomes MyComp.done == true on #12"` (grammar: `clock --help-all`)                              |
| before you finish               | `npx @iwsdk/dev check` (placeholders, panels, type errors, front/left/right views)                                                        |
| panels readable, not in the way | `npx @iwsdk/dev ui placement` → `.data.warnings` (text size, front view, facing, overflow, over interactables)                            |
| UI panel text and state         | `npx @iwsdk/dev ui inspect --panel hud-panel --selector '#Btn'` (panel: entity name or scene node id)                                     |
| scene graph / transforms        | `npx @iwsdk/dev scene runtime-hierarchy`, `scene transform`, `scene render-stats`                                                         |
| the session                     | `npx @iwsdk/dev status` (running?, the URL for a person, pending edits, idle-stop time)                                                   |
| a production build              | `npx @iwsdk/dev build` (static files in `dist/`)                                                                                          |

Every action has `--help` with its flags: `npx @iwsdk/dev xr run-sequence --help`. Parameters are flags
(`--name-pattern robot`, `--position 0.2,1.2,-0.4`, `--target "Play Button"`); `--input-json '<object>'` passes a
whole object.

- Where the player is: the flat page's camera comes from `iwsdk.config.json`; in XR the head starts at
  `[0, 1.6, 0]` looking down -Z (`npx @iwsdk/dev xr get-transform`), relative to the player rig
  (`xr get-transform --device player`). "In front of the player" means -Z.
- Prove interactions with real input (`xr run-sequence`, `xr select`, `page interact`), not by writing
  the result with `ecs set-component`. Use `ecs set-component` to set up a scenario.
- Pose, hand or controller claims need a presenting XR session. A flat screenshot proves the app
  renders, not that XR interaction works.
- Keep game state a person or agent will want to read or jump to (score, phase, timers) in ECS
  components so `ecs query` / `ecs set-component` reach it.

## Verify

From the app directory, run `npx @iwsdk/dev <line>` (also `npx @iwsdk/dev help verify`).

<!-- iwsdk-help-verify -->

## Before you finish: npx @iwsdk/dev check

1. `npx @iwsdk/dev check`: one call. Fix every placeholder (placeholder text, demo files, an empty scene, a title-only
   panel), every `panelWarnings` line (small text, outside the front view, facing away, overflowing, over the play
   area) and every type error. It writes `artifacts/views/{front,left,right}.png`; it enters XR if needed and leaves
   XR presenting (`data.changed` says what it did).
2. Read each image and compare it with the request: everything asked for is there and readable; believable sizes at
   1-3 m; nothing floating, clipped or inside something; the environment and lighting fit the theme; no clutter or
   leftover template content; UI faces the player, reads at its distance and is beside the play area, not over it.
3. Press each control once and look (`data.selfReview`): a toggle changes state, a selection lands on the object you
   aimed at.
4. Fix what is off, then run `npx @iwsdk/dev check` again.

## Not in the preview

The scene editor (`scene open`, `scene render-file`, `ui render-preview`, `asset …`), Chromium and
headed or collaborate sessions, `page run` scripts, `page profile`, MCP, headsets, APKs,
and `upgrade`. They answer `not_in_preview` with what to do instead. Do not work around them; tell the user
when a request needs one.

## What is not standard Vite

- **`iwsdk.config.json` is the project authority**: active scene, asset and component modules, XR and
  world features, `dev.runtime: "node"`. `vite.config.ts` only wires `iwsdkDev()`. After an edit to
  `iwsdk.config.json` the next command restarts the dev server by itself (a new run: `session.event: "restarted"`).
- **`virtual:iwsdk-project`** is a virtual module: `src/index.ts` passes it whole to `World.create()`.
- **`src/assets.ts` is evaluated in two realms** (app and editor tooling): deterministic, no `World`, DOM
  or timers. Static geometry lives in TypeScript (`src/scene-assets/`); composition lives in scene JSON
  (`public/scenes/*.iwsdk.scene.json`), which holds manifest ids, never URLs or geometry. The scene JSON's fields
  and enums (node, content, transform, `framingRole`, components) are in the `iwsdk-app-api` skill's
  `references/scene-json.md`.
- **Components** are declared in a system-free module and exported from `src/components.ts` with
  `defineComponents()`.
- **Import Three.js from `@iwsdk/core`**, never from `three` (a second instance breaks things).

## Traps that fail silently

| Trap                                                          | Symptom                                                                   | Fix                                      |
| ------------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------- |
| `locomotion: true` with no `LocomotionEnvironment` on a floor | player falls forever                                                      | add the component to a walkable surface  |
| an edit applied mid-scenario                                  | XR is re-entered, poses and queued inputs reset (`session.droppedInputs`) | set the scenario up again after the edit |
| `entity.destroy()`                                            | GPU memory leaked                                                         | `entity.dispose()`                       |
| `setValue` on a Vec2/3/4 field                                | throws                                                                    | `entity.getVectorView(...)`              |
| `DomeGradient`/`IBLGradient` on a non-root entity             | ignored                                                                   | put them on the level root               |
| `ScreenSpace` given numbers                                   | clamped, console warning                                                  | CSS strings: `'400px'`, `'25vw'`         |
| a UI button with only `RayInteractable`                       | hand pokes do nothing                                                     | add `PokeInteractable` too               |

## Conventions

- Systems use queries, never hand-kept entity arrays; `queries.x.subscribe('qualify', …)` over polling.
- Never allocate in `update()`; allocate in `init()`. Register teardown in `this.cleanupFuncs`.
- `signal.peek()` in `update()`. Load assets through the manifest/`AssetManager`. Create entities with
  `world.createTransformEntity(...)`, never `scene.add()`. Use `RayInteractable`, never a raw Raycaster.
- A flat-page UI needs an Enter XR control that calls `world.launchXR()`; do not add an "Exit to browser" button in XR (a stray ray select would end the session).
- No barrel `index.ts` files. Components never import systems.

## Layout

```
iwsdk.config.json      project authority: scene, assets, components, world, dev
src/index.ts           World.create() + explicit system registration
src/assets.ts          defineAssets(): the asset catalog
src/components.ts      defineComponents(): the component catalog
src/scene-assets/      *.scene-asset.ts: your procedural Object3D prototypes (the studio floor/stage come from @iwsdk/core)
public/scenes/         *.iwsdk.scene.json: composition only
public/ui/             *.uikitml: runtime-loaded panels
```

## Skills

- `iwsdk-app-api`: the app API on one page (read before writing code), plus `references/api-reference.md`.
- `iwsdk-agent-time`: the agent-time loop, conditions, exit codes, recovery. Invoke before the first
  `clock advance`.
- `iwsdk-grab`, `iwsdk-ray`: verifying grabs (including a throw or roll) and pointer selection with real input.
- `iwsdk-physics`: physics bodies and verifying motion on agent time.
- `iwsdk-ui`: UIKitML panels, layout and runtime verification.

Scoped rules for `src/**`, `public/scenes/**` and `public/ui/**` are installed in your harness's rule
format (and as nested AGENTS.md files). Read them before working in those areas.
