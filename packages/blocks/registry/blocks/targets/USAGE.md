```ts
import { Target, TargetMotion, hitTarget, raycastTargets, targetsNear, liveTargets } from './blocks/targets/targets.js';

entity.addComponent(Target, {
  points: 10,            // negative = penalty (bomb), subtracts without breaking the combo
  radius: 0,             // hit sphere in meters; 0 = fit the model (centered on its bounds)
  hp: 1,
  motion: TargetMotion.Bob,  // None | Bob | Strafe | Orbit | Rise (floats up) | Emerge (floats off its wall to arm's reach, for touch games) | Approach (walks to the player; fly: true flies at the head; costs a life on arrival)
  speed: 0.6, amplitude: 0.25,
  lifetime: 4,           // seconds; expiring counts a miss (missOnExpire)
  fireInterval: 0,       // > 0: shoots at the player every N s (snowmen throwing back, drones firing bolts)
  fireSpeed: 4,          // shots fly straight at where the head was (dodgeable); a hit costs a life
});
hitTarget(entity, point, 'right');   // blaster/thrower/toucher call this for you
```

Destroyed targets award points through `score`, pop, and emit `hit`. Targets authored in
scene JSON work too (put `Target` on the node). Approach targets call `game.loseLife()`.

Enemy fire: shots from `fireInterval` targets emit `enemy-fire`, then `player-hit` (and
`game.loseLife()`) if they reach the head. Call `game.setLives(n)` so hits end the round.
`configureEnemyFire({ create: () => mesh, minGap: 2.5, openingGrace: 4, spread: 0.45 })` sets their look and pacing (defaults shown: an idle player lasts about half a minute). For deflecting or shooting
them down, test `liveProjectiles()` (for example with kit `SweptPoint`) and call
`destroyProjectile(object)`.
