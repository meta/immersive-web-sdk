---
name: iwsdk-blocks
description: Build any new IWSDK game or app from a starter and blocks instead of from scratch. Use first for every new experience on a fresh scaffold: games (shooting, throwing, whacking, popping, physics play, swung or held gear, MR things-from-walls), sims and crafts, music rooms, shops and stores, AR product placement, web configurators, media rooms, dashboards. `plan` picks the starter (the `sandbox` starter covers anything else in VR). Also to add scoring, timers, panels, models, effects or held tools to an existing app.
argument-hint: '[what to build]'
---

# IWSDK blocks

This project depends on `@iwsdk/blocks`: starters, gameplay blocks, themes and a procedural asset library. Block
files are copied into `src/blocks/`, where the project owns them; `iwsdk.blocks.json` lists the starter and blocks.
`npx @iwsdk/cli upgrade` updates the package (the CLI, `check`, the asset library) but not the copies in
`src/blocks/`: to take a newer version of a block, compare `src/blocks/<block>/` with
`node_modules/@iwsdk/blocks/registry/blocks/<block>/files/src/blocks/<block>/` and merge what you need.

Run `npx --no-install iwsdk-blocks …` (without Node: `cd <project> && bun node_modules/@iwsdk/blocks/bin/iwsdk-blocks.mjs …`; under bun the CLI prints its next commands as absolute paths, so copy those).

**Write as little code as possible.** Most build time is spent writing code. The blocks below already do the
hard and the pretty parts (models, rooms, panels, effects, motion, held tools, physics throws); your job is the
glue that turns them into the request. Prefer one block call over twenty lines of your own.

**Get to a playable first version fast**, then improve it: VERIFY PASS early, then polish.
- Start from the closest starter and blocks and tweak them (CONFIG, colours, sizes, positions, a few lines of glue)
  before writing anything new. A block that almost fits beats new code that fits exactly. "What the project already
  provides" means `plan` then `use <starter>` (step 1-2), not the bare scaffold demo: skipping them is the slow path.
- Things the player does happen in the world (tap the hive, grab the frame, hold the tool), with the panel for
  status and Start/Restart; a panel button standing in for the requested action loses to one that is in the world.
  Levers, sticks and rods the request names are `held.lever` / `held.rod`; wheels, helms, valves, cranks and dials
  are `held.wheel` (grab the rim and turn). None of them are panel buttons.
  When the player skis, drives, paddles or rides, move the player with `motion.ride` (the XR view travels); when
  they fall or fly (skydive, glider), `ride({ vertical })` from a real altitude so the ground comes up to meet them.
  Courses with walls (bobsled, luge, kart) are `ride({ track, trackWidth })`: walls bounce and cost speed, never end the run.
  A dark place (haunted house, cave, night) is `buildRoom({ dark: true })` lit by `held.flashlight` in the hand.
  Putting pieces in their place (jigsaw, assembly, skeleton, sorting) is `held.snapPieces`: carry, snap, reject.
  Taking items out of buckets, bins, crates, jars or pots (flowers, fruit, sweets, parts) is `held.pickFrom(world,
  bin, { name, make, into, onPlace })`: a pinch or squeeze in the bin, or the trigger ray, puts a fresh item in the
  hand and letting go over `into` places it. Never `addEventListener('pointerdown')` on a prop that only has
  `RayInteractable`: hands and squeezes never reach it.
  A grabber, tongs, claw or litter picker the request names is `held.grabber` in the hand, not a prop on the floor.
  A bow is `held.bow` (draw the string with the other hand, release); never a blaster standing in for a bow.
  Climbing a rope, ladder or wall, or floating along handrails in zero-g, is `held.climb`: grab and pull moves you.
  Kicking or punching a ball and keeper saves are `toy-box` `makeKickable` (real swings, real flight) + `kickAt`.
- Anything that rolls, bounces, falls or collides uses IWSDK physics through the blocks: balls and marbles are
  toys (`registerToy` + `dispenseToy(name, at)` drops one exactly at a spot), pieces the player places, moves and
  rotates are `makePart` / `rotatePart` (toy-box), fixed scenery gets `PhysicsShape` + a static `PhysicsBody`, a
  `goal-zone` cup detects arrivals. Never write your own physics or collision simulation, and never replay a
  precomputed path instead of simulating.
- Objects and settings come from the `assets` block, not boxes or demo props: `makeAsset('<id>', { variant, theme, state })`
  builds one of 535+ polished procedural objects at real size (tools, kitchen, shop, sports, music, vehicles, characters,
  creatures, buildings, nature, furniture, lab, space, game) with anchors (`getAnchor(obj, 'grip' | 'tip' | 'spout')`) and
  states (`setAssetState(obj, 'pour', 1)`). `npx --no-install iwsdk-blocks assets <word>` searches them. A whole themed
  setting (floor, sky, lights, dressing, activity spots) is one call: `const set = dressSet(world, '<kitId>')`, then place
  things at `set.spots.*` and the main panel at `set.spots.ui`; `iwsdk-blocks kits <word>` lists the 59 kits. `plan`
  already names the matching assets and kit and installs the block on a fresh project. A request at dusk or at night
  passes it on: `dressSet(world, '<kitId>', { time: 'dusk' })` (or `'night'`) swaps the sky dome and re-lights the sun,
  fill and haze; a DomeGradient tint afterwards does not show through a kit's sky dome. A kit is a starting setting:
  add the landmarks the request names and drop dressing it contradicts (carnival dressing, `params: { carnival: true }`,
  only for carnival or fair requests).
- Game code never calls `window.__iwsdkBlocks` (those debug hooks are for tests; `check` fails on them). Held tools
  that spray or shoot (hose, wand, blaster) are `holdTool` + `fx.stream(tip)` with no `direction`: it follows the
  controller ray and hits what the player points at.
- Do not write test scripts, solvers or simulations to prove levels or balance. Pick sensible numbers and check the
  core action once in the app (step 5).

## Steps (in order)

1. **Plan:** `npx --no-install iwsdk-blocks plan "<the user's request, verbatim>"`. It prints the starter, room or
   theme, recipes, the blocks that fit with their key calls, and the exact commands. Use the starter it names;
   switch only when another starter in its list plainly fits the core activity better, and say so in your summary.
   If it says **no starter fits**, follow the iwsdk-dev planner and do not browse starter files for parts.
2. **Apply:** `npx --no-install iwsdk-blocks use <starter>`, plus any `add` it printed. Never layer blocks onto the
   scaffold demo.
3. **Build** in `src/game.ts`: title, instructions, CONFIG, then the experience. For each block the plan listed, read
   its API once with `npx --no-install iwsdk-blocks info <block>` (short), then use it:
   - `room` `buildRoom(world, { style, size, sign })`: a themed, lit room whose walls stop the player.
   - `props` `makeProp(kind, { variant, color })`: finished models (fish, flower, bat, car, fan, bin, stand, ...).
   - `panel` `createPanel(world, { title, rows })`: menus, price boards, stats, button grids, charts, lists.
   - `motion` `wander/seek/orbit/bob/spin/tween/pulse`, `createMusic` (synth tracks with beats), `sfx`.
   - Sound is kit `playCue` and motion `sfx` (or WAV/MP3 files through IWSDK `AudioSource`): they synthesize in the
     browser and play pre-rendered WAVs in a native APK, and never throw. Never write OscillatorNode, BiquadFilter or
     other synthesis code yourself: the APK runtime throws NotSupportedError on it and the game freezes for good, so `check` fails it in a native-ready app.
     `createMusic` is silent in an APK.
   - `fx` `celebrate/burst/confetti/splash/popText`, `stream` (hose, fan, fountain) with hit tests, `wind`, `glow`.
   - `held` `holdTool(world, obj, { hand })` then `swingHit` / `rub` / `block` / `onTrigger`; `pickable` tools;
     `pickFrom` bins that hand out a fresh item per take.
   - Game blocks: `score`, `hud`, `round-timer`, `game-state`, `targets`, `spawner`, `thrower`, `goal-zone`, `toucher`.
   Only add what the request asks for: no timer unless it names one (`CONFIG.roundSeconds = 0`), lives only when
   misses should matter, rounds start on the player's first real action (game-state does it by default: trigger, pinch, squeeze, grab, throw or a `pressable` press); `game.autoStart()` only for experiences that run from load, `game.startOnFirstAction(false)` only for matches against an AI or a setup step. If the game stops using a
   block, `npx --no-install iwsdk-blocks remove <block>`. Do not edit `src/blocks/index.ts` or `src/blocks/assets.ts`.
4. **Polish (what people notice first):**
   - Every action gives visible feedback (fx burst, popText, glow, a panel line), and wins or scores celebrate.
   - The end shows a result and a "Start over" / "Play again" button that resets everything to the very beginning
     (step 1, level 1, empty cauldron), not just the current step; do not add a countdown the request did not ask for.
   - State shows on the object itself, not only in text: watered soil darkens, each growth stage has its own model,
     a ruined or finished item changes colour or shape. Floating labels must not overlap (offset or shorten them).
   - Wins and results show where the player is looking: `fx.celebrate(inFront(world), 'YOU ESCAPED! 0:39')`
     (`inFront` from `./blocks/kit/pose.js`) plus the result line on the main panel. A result at a fixed spot in the
     room is easily behind the player.
   - Things to find and collect (keys, pearls, gems, coins) can be spotted from 2-3 m: 10-15 cm or larger, a colour
     that stands out, and a glow, bob or sparkle; each pickup shows feedback ("Key 2/3" popText, confetti).
   - Things that move or blow are visible (fx.stream for sprays, fx.wind for air, trails on thrown objects).
   - The setting matches the request (room style or theme, props that belong there), visible from the start spot.
     Underwater is `buildRoom({ style: 'seabed' })`, never the park. A courtyard, hall or other enclosed place the request names encloses the player with walls
     on every side, not an open field with the landmark in the distance.
   - A new user knows what to do: a title and one instruction line, a clear start, an end or reset path.
   - Everything the request names exists and can be tried; numbers the request asks for are on a panel. Show HUD
     items in the form the request names them: a "health bar" is a bar (`panel.setBar`), not a lives number; a "wave
     counter" reads "Wave 2/3"; a win ends with `game.end('cleared')` (the HUD then says "You win!"). Keep only the
     HUD rows the request names (`configureHud({ cells, labels, values })`; no clock unless it names a time limit);
     a game whose readouts live on its own panel removes it (`npx --no-install iwsdk-blocks remove hud`).
   - Web + VR apps: everything the request does "on desktop" (palette, tools, Clear) works on the desktop page with
     the mouse before entering VR; VR adds the walk-through, it does not hold the only copy of a tool.
   - Real-time games start gentle: level 1 leaves at least 3 s between required actions, a slow or idle player
     survives about a minute, and doing nothing should not empty all lives within seconds. Ramp up after that.
     Sims and pets the same: meters that drain should take 5+ minutes from full to empty, and a refill shows.
     Shops and service sims (cafe, bar, clinic): the first customers wait 90+ s for a multi-step order, then less.
     Skill checks (timing windows, tension meters, aim) are generous: a first-time player passes at least half the
     time on the first try (bite windows 2+ s, tension that takes 4+ s of full pull to break), then gets harder.
     Races and "race the clock": count elapsed time up and always let the player reach the finish, then show the
     time (with penalties). A countdown that ends the run early is only for requests that ask to beat a timer.
   - Apps the player moves around in (rooms, MR/AR, pets, sims): give the main panel `follow: true` and keep a
     follow/call mode going until the player cancels it, not for one trip.
   - Add the controls people expect even when the request does not name them: viewers and explorers with named
     places or items get a list or legend that jumps to each one; build and edit games get "Clear all" plus a
     one-click sample layout that already works; matches and AI opponents wait for a Start press
     (`game.startOnFirstAction(false)`), never playing before the player is in. In build and place games the player places parts freely (snap to a grid,
     not into pre-made slots), moves placed parts again, removes them, and rotates them (a Rotate button on the
     panel that turns the last-held part 45°, plus rotating while held); a request that names rotating needs both.
   - Walkthroughs the player moves through (thumbstick or teleport): walls block movement (locomotion environment on
     floors and walls), doorways are at least 1.2 m wide, and you walk from one room into the next once yourself.
     A request for a house, flat or several rooms gets real rooms: `buildRoom(..., { partitions })` (room USAGE).
   - Teleport requests ("I move by pointing and teleporting", "teleport around", "warp to"): keep
     `world.features.locomotion` on and add no ride or stick movement. Controllers: pull the right thumbstick back
     (toward you), aim the arc, let go (IWSDK). Hands: pinch with the hand ray on the floor, hold until the arc and
     ring appear (0.25 s), aim, let go. The arc
     lands only on LocomotionEnvironment floors (buildRoom / dressSet add them; give your own sea floor or terrain the
     component). Put the how-to on the panel: "Pinch and hold on the floor, aim, let go to teleport (controller: pull
     the right stick back)". Make what the player points at and pinches RayInteractable (plus PokeInteractable within
     reach), `pressable` or `pickable`, so the pinch goes to it and never teleports; in your own pinch handlers call
     `usePinch(hand)` from `./blocks/kit/hands.js`. `configureHandTeleport({ enabled: false })` only when the hands'
     pinch is the game (hand blasters). Never tell players to swipe their thumb.
   - No Start gate: the first real action starts the round and its clock (game-state by default; without it
     `onFirstAction(world, startRound)` from `./blocks/kit/first-action.js`, and start your own timers in startRound,
     never at load). Never answer an action with "Press Start first". Keep Start/Restart and Play again visible.
   - Panels sit beside and below the activity, never in the middle of the start view: leave out `at` (createPanel
     puts the panel low and to the side, tilted toward the eyes) or put it about 30 degrees aside and below eye
     level; a central spot is moved aside automatically (`place: 'exact'` keeps a sign where it must be). The hud's
     menu sits below the board, and `check` warns when it covers the spawn area.
   - Things the player taps, cuts or presses are at least 3 cm thick and 4 cm apart (wires, keys, switches): thin,
     tightly packed targets get the wrong one hit.
   - Things in the world the player presses (switches, 3D buttons, pads, piano keys, a bell) are
     `pressable(world, obj, { name, onPress, toggle })` from blocks/held: a fingertip poke, a ray pinch or trigger,
     and a pinch next to it each press it once, and `xr list-targets` lists it by name; press one yourself. Never
     hand-wire `RayInteractable` + `PokeInteractable` with `Pressed` or 'pointerdown' for them: with the hand near any
     poke target IWSDK gives the hand to the touch pointer and ray pinches never arrive.
   - Levers that are pulled (escape rooms, slot machines, switch and signal levers) use `onPull`:
     `lever(world, pivot, { springBack: false, onPull: (dir) => pulled() })` fires once per pull either way and
     leaves the lever thrown. Never test one side of `value` (`v > 0.6`): +1 is away from the player, so a pull
     toward them never fires.
5. **Verify:** `npx --no-install iwsdk-blocks verify` (check + typecheck + build) must print `VERIFY PASS`. Run it
   after your last edit and fix every FAIL (each one breaks the experience for a user) and the WARNs about leftover template
   content or characters the panel font cannot draw (it has printable ASCII plus ÄÖÜäöüß§° only).
   It already runs the typecheck and the production build, so do not also run `npm run build` or `tsc` on their
   own. While iterating, `npx --no-install iwsdk-blocks check` (1 s) catches most FAILs and `verify --no-smoke`
   skips the 25 s headless boot; run the full `verify` once at the end.
   Then start the managed browser (a headless Chromium is installed here): `npx @iwsdk/cli dev up --headless --allow-browser-automation`, then do the
   core action once yourself with real emulated input: `xr enter`, aim with `xr look-at` and `xr select`, or grab
   with a squeeze, move with `xr animate-to` and release; take one screenshot. Hooks and `ecs set-component` prove
   logic only. Debug hooks (`window.__iwsdkBlocks`) live in the **app frame** (`frame ?? page` in `browser run`).
   `xr list-targets` gives XR-origin positions of buttons (by `id`), interactables and pickables (by their `name`;
   name every `pickable`); aim at those, never at positions guessed from scene code, which may be offset.
   For game starters, this skill's `assets/round-probe.mjs` plays a round for you (`npx @iwsdk/cli browser run <path>`).
   Emulated throws and swings are weak and inconsistent: do one real grab and release, then check scoring with
   `__iwsdkBlocks.thrower.throwAt(x, y, z)` instead of tuning swings. If the browser never gets ready after
   `dev up`, run `iwsdk-blocks check` (it regenerates `src/blocks/assets.ts`) and read `browser logs` once; do not
   loop on reloads. Keep verification to a few minutes: one pass per core action, one or two screenshots. No
   balance bots, time-scaled simulations or tuning sweeps: pick sensible numbers (first wave or level winnable in
   under a minute, failure possible within a few) and stop.
   Never install a browser or Playwright yourself; if `dev up` reports no browser at all, say so and stop at VERIFY PASS.

   After pressing Start and doing the core action, run `npx @iwsdk/cli browser logs` and fix every uncaught error.
   Two screenshots that come back identical after input mean the frame loop has stopped (usually an uncaught
   exception in an update), not that rendering is slow: read the logs.

Done = VERIFY PASS, a quick boot check in the managed browser shows no uncaught errors after the first action, and the result is recognizably the request. Keep browser checks short: one pass per core action and a screenshot or two.
