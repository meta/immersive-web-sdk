Turns a fresh VR scaffold into a physics sandbox and physics/grab reference: a table with a
stack of blocks and balls to grab (pinch/squeeze, near or distance), throw and topple; a panel to
spawn more toys (crates, balls, cans) and reset everything to the start pose. Three more stations
stand around the player, each with a small label saying what it shows:

- Shapes (left bench): one prop per PhysicsShape: Sphere, Box, Cylinder, Auto (size read from the
  mesh) and ConvexHull. The bench and the floor are static TriMesh colliders.
- Grab styles (right bench): OneHandGrabbable mug, TwoHandsGrabbable plank, DistanceGrabbable
  MoveFromTarget cube, a MoveFromTarget capsule with returnToOrigin, and a slider limited with
  translateMin/translateMax (stays on its track) and rotateMin/rotateMax (turns 45 deg each way).
- Forces (the lane behind the player): two balls pushed by a one-shot PhysicsManipulation force
  (at load and on the Push pad), one undamped and one with linearDamping/angularDamping 3, plus a
  balloon (gravityFactor 0.15) and a potted plant (Auto shape, gravityFactor 2).

Physics steps at 90 Hz (`world.features.physics.updateFrequency` in iwsdk.config.json) so stacks
stay steady. The game lives in `src/game.ts` (CONFIG, toy builders, STATIONS label text, Push);
station props are authored in the scene JSON (PhysicsBody, PhysicsShape, grab component and
`Resettable` on each node) with procedural meshes in `src/scene-assets/stations.scene-asset.ts`.

Thin boxes: since IWSDK 1.2 core builds Box shapes from their exact corners, so thin slabs and
dominoes are fine. Dominoes should be thin (about 2 cm): measured, 2 cm dominoes chain 16/16 and 6 cm
ones never do (round 32 MR dominoes). Every Box prop in the demo stations is 7 cm or more by choice.

One grab component per entity: OneHandGrabbable, TwoHandsGrabbable and DistanceGrabbable each
install a grab handle and the last one wins, so pick one per prop (the check enforces this for
scene nodes).
