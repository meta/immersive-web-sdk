# Level brief: physics-toybox

Player stands at the origin facing -Z (locomotion off). Four stations surround them, all within
a step: the play table in front, the shapes bench on the left, the grab bench on the right and
the forces lane behind.

Required tags:
- `toy_spawn` (1): where dispensed toys drop in, 0.4-0.6 m above the table top, reachable.

Required nodes:
- `play-table` + `play-table-collider`: the main surface (top at about 0.78 m, 0.5-1.0 m in front of
  the player) and an invisible box collider matching it with
  `PhysicsBody { "state": "STATIC" }` and a matching `PhysicsShape`. The starting tower in
  src/game.ts sits at x -0.25, z -0.85 on it (CONFIG.tableTop).
- `studio-floor` (or your floor) also needs `PhysicsBody { "state": "STATIC" }` + `PhysicsShape`
  (here TriMesh, the floor mesh itself) so props land.
- `toy-panel`: Spawn / Reset buttons at hand height near the table, `RayInteractable` +
  `PokeInteractable`, below the sight lines to the props.
- Station labels `label-stack`, `label-shapes`, `label-grab`, `label-forces` (asset
  `station-label`, text from STATIONS in src/game.ts), behind or beside their station, never
  between the player and its props. `label-forces` carries the Push pad, so keep it within reach.
- `force-ball-free` and `force-ball-damped` (CONFIG.pushed) are what Push pushes.

Benches (`shapes-bench`, `grab-bench`, `forces-lane`) are static TriMesh; props sit on them at
the bench top (0.78 m) plus half their height. The `grab-slider` translate limits are world
positions on its track; move them with the bench.

Theme freely: workshop bench, kitchen counter, kids' playroom, science lab, construction site.
