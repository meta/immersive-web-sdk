Turns a fresh VR scaffold into a playable 60-second target-shooting round: start menu, spawning
targets (normal / gold bonus / bomb penalty), trigger/pinch/click shooting with beams, combo
scoring with popups, particle bursts, synthesized sounds, haptics, a scoreboard, results and
"Play again". The game lives in `src/game.ts`; the level in `public/scenes/main.iwsdk.scene.json`
(brief in `LEVEL.md` of this starter, printed by `iwsdk-blocks info arcade-targets`).
# Level brief: arcade-targets

Player stands at the origin facing -Z and does not move (locomotion off).

Required tags:
- `spawn_area` (1+): where targets appear. `SpawnArea.size` is the box. Keep it 3-9 m in front
  of the player, 0.8-3 m high, inside the field of view (about +-35 degrees horizontally).

Required nodes (from the hud block; move/scale them, keep ids):
- `game-menu`: start/results panel below the play area (1.25 m ahead, 1 m high, tilted toward the eyes), never
  between the player and the targets.
- `game-hud`: scoreboard, above and behind the play area, readable from the origin.

Everything else is set dressing: theme it to the game (arena, carnival booth, alien canyon...).
Keep the area between the player and the spawn area clear so shots are not blocked visually.

Lives and clocks: `CONFIG.lives = 3` makes each target that escapes (expires unhit) cost a life
and ends the game at zero; `CONFIG.roundSeconds = 0` removes the clock (endless or lives-only).
The first trigger pull in XR starts the round (the menu says so; Start works too), so no action is ever lost behind
a Start gate; `game.startOnFirstAction(false)` keeps the gate for games that must wait (a match against an AI).
Calm experiences: `game.autoStart()` in setupGame so play begins at load.
