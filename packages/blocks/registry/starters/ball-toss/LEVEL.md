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
