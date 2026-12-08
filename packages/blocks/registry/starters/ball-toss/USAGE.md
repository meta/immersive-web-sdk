Turns a fresh VR scaffold into a ball-toss game: a rack of grabbable physics balls, a hoop with backboard and rim colliders, a goal zone that scores 2 points per basket (combo multiplier), a 60 s timer, HUD and results. The game lives in `src/game.ts`; court geometry in `src/scene-assets/court.scene-asset.ts`.

# Level brief: ball-toss

Player stands at the origin facing -Z (locomotion off).

Required tags:
- `ball_rack` (1): where balls wait, on a table within reach (about 0.85 m high, 0.5 m in front),
  balls line up along the node's local X axis.
- `goal_zone` (1): node with `GoalZone { size, points, requireDownward }` just below the rim /
  inside the bucket.

Physics: the floor, the rack table and anything balls should bounce off (backboard, rim
ring of small spheres) need `PhysicsBody { "state": "STATIC" }` + `PhysicsShape`. Keep the
hoop 2.5-4 m away and the rim 2-2.6 m high for VR comfort.

Required nodes (hud block): `game-menu` near the player, `game-hud` above the hoop.

Throw-limited rounds ("ten throws per game"): `CONFIG.throws = 10` counts releases (the thrower emits `throw`) and ends the round when the last one lands; set `CONFIG.roundSeconds = 0` unless the request also names a timer. Scores show a "+N" popup and a burst sized for the distance, so far goals still read.
