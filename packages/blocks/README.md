# @iwsdk/blocks

Starters and gameplay blocks that turn a fresh `npm create @iwsdk` scaffold into a playable
game or AR app in one command, built so coding agents (Claude Code, Muse, Codex) reach a good
first version quickly and reliably.

```bash
npx --no-install iwsdk-blocks plan "zombies walk toward me in the fog, 3 lives"   # starter, theme, steps
npx --no-install iwsdk-blocks use arcade-targets      # fresh scaffold -> playable game (removes the demo)
npx --no-install iwsdk-blocks add toucher             # extra mechanics (refuses to layer onto the demo)
npx --no-install iwsdk-blocks theme night-fog         # sky, lighting, ground and props for the level
npx --no-install iwsdk-blocks verify                  # check + typecheck + build: the completion gate
npx --no-install iwsdk-blocks info targets            # one block's API and scene-tag contract
npx --no-install iwsdk-blocks list                    # starters, themes, blocks
```

Without Node (sandboxes, VMs): `bun node_modules/@iwsdk/blocks/bin/iwsdk-blocks.mjs <command>`;
`verify` runs typecheck and build with whichever runtime runs the CLI.

## Starters

| Starter | Core loop |
|---|---|
| `arcade-targets` | Stationary player hits things that appear: shoot, punch, whack, pop; timer or lives |
| `ball-toss` | Grab balls from a rack, throw them into a goal (hoops, cups, buckets) |
| `physics-toybox` | Free play with grabbable physics props; spawn and reset |
| `mr-room-game` | Passthrough: things come out of real walls / floor / tables |
| `ar-placement` | Passthrough: place a product on the floor, rotate it, switch variants |

A starter is a composition: a list of blocks, a short `src/game.ts` (CONFIG + model builders)
and a level. `plan` routes by core loop and says `starter: none` when no starter fits.

## Blocks

`game-state` (ready/playing/over, lives), `score` (combo, best, popups), `round-timer`,
`spawner` (prefabs, waves, difficulty ramp), `targets` (hp, lifetime, motion incl. approach),
`blaster` (hitscan + laser sight), `thrower` (grab-and-throw balls, rack), `toucher` (hand
hits), `goal-zone` (swept scoring volumes), `hit-feedback` (particles, flash, sound, haptics),
`hud` (scoreboard + start/results menu), `room-spawns` (MR planes), `toy-box` (physics toys,
reset), `themes` (procedural set dressing), `kit` (scene tags, events, sfx, debug hooks).

Blocks are copied into `src/blocks/<id>/` (the project owns them) and wired through the
generated `src/blocks/index.ts` and `src/blocks/assets.ts`. Scene tags (`SceneTag`, e.g.
`spawn_area`, `ball_rack`, `goal_zone`) are the contract between level and gameplay; `check`
validates them, required nodes, physics enums and `iwsdk.config.json`.

Test hooks: `globalThis.__iwsdkBlocks` (`game.start()`, `score()`, `blaster.shootNearest()`,
`thrower.drop()`, `thrower.throwAtTarget()`, `placement.placeAt(x, z)`, …) so a round can be verified without input simulation.

## Authoring

- Block: `registry/blocks/<id>/block.json` (`dependsOn`, `modules` with systems/components,
  `world` config, `assets`, `codeAssets`, `sceneNodes`, `requiresTags`), `USAGE.md`, `files/`.
- Starter: `registry/starters/<id>/starter.json` (`blocks`, `world`, `dev`, `assets`,
  `requiresTags`, `next`), `LEVEL.md`, `files/` (replaces the scaffold entry points and scene).
- Theme: `registry/themes/<id>.json` (dome, IBL, props placed from `themes` code assets).
- Tests: `npm test`.
