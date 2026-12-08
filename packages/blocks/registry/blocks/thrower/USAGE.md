```ts
import { configureThrower, Projectile } from './blocks/thrower/thrower.js';
configureThrower({ perRack: 3, radius: 0.06, rackWidth: 0.8, gravityFactor: 1, hitAssist: 0.08, aimAssist: 15, createProjectile: () => myBallMesh() });
// darts / flatter throws: gravityFactor 0.5; thrown objects hit Target entities they fly through
// bean bags, rings, discs that should land and stay: restitution 0.05, friction 1, angularDamping 3
```

Enables `grabbing` and `physics`. If the level has no `ball_rack` node, `add thrower` places a
rack stand 0.5 m in front of the player (`thrower-rack`, `thrower-rack-collider`,
`thrower-ball-rack`); move those nodes together to reposition it. For your own rack, tag a
shelf/table node `ball_rack` and give the surface under it `PhysicsBody { "state": "STATIC" }`
+ `PhysicsShape` (and the floor too) so balls rest and bounce.
Balls return to the rack 5 s after release, when they fall out of the world, and on every
round start. Hits need at least `minHitSpeed` (1.2 m/s).

Test hooks: `__iwsdkBlocks.thrower.throwAtTarget()` (nearest live Target), `lob()` / `drop()` (first
`goal_zone`), `throwAt(x, y, z, seconds?)` (land a ball on any world point, e.g. a stake or a
target ring), `balls()`. Emulated hand throws are weak and inconsistent: check one real grab and
release, then verify scoring with these hooks instead of tuning swings.
