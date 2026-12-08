# Level brief: arcade-targets

Player stands at the origin facing -Z and does not move (locomotion off).

Required tags:
- `spawn_area` (1+): where targets appear. `SpawnArea.size` is the box. Keep it 3-9 m in front
  of the player, 0.8-3 m high, inside the field of view (about +-35 degrees horizontally).

Required nodes (from the hud block; move/scale them, keep ids):
- `game-menu`: start/results panel, below the play area: about 1.25 m in front, 1 m high, tilted back 35 degrees so
  it faces the player's eyes (the hud default). Never put it between the player and the spawn area: in front at eye
  height it hid the whole board until Start (Muse benchmark balloon darts: no balloons in any first look, ranked
  last). `check` warns when it covers the spawn area.
- `game-hud`: scoreboard, above and behind the play area, readable from the origin.

Everything else is set dressing: theme it to the game (arena, carnival booth, alien canyon...).
Keep the area between the player and the spawn area clear so shots are not blocked visually.
