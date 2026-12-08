```ts
import { fx, FxSystem } from './blocks/fx/fx.js';
// FxSystem is registered by registerBlocks(world) when the block is installed with `iwsdk-blocks add fx`
```

One-shots (`pos` is any `{x,y,z}`): `fx.burst(pos, { color, count, speed, size, gravity })` sparks,
`fx.confetti(pos, { colors, count })`, `fx.splash(pos, { color })`, `fx.smoke(pos)`,
`fx.ripple(pos, normal, { color, radius })` ring on a surface, `fx.popText(pos, '+10', { color: '#ffd23f', size: 0.1 })`
(ASCII only). `fx.celebrate(pos, 'GOAL!')` = confetti + sparks + text + cheer: the one call for "you scored / won".
Objects: `fx.glow(obj, true, { color, intensity })`, `fx.flash(obj, { color, duration })`, `fx.shake(obj, { amount, duration })`,
`fx.highlight(obj, hovered)` (outline + rim), `fx.trail(obj, { color, length: 0.3 /* s */, offset?, duration? })` returns `{ stop() }`.
Streams: `fx.stream(emitter, { preset: 'hose' | 'fountain' | 'sparks' | 'fan' | 'mist', color, rate, speed, spread /* deg */, gravity, length })`
emits along the emitter's local -Z (or `direction`) and follows it. From a tool held with `holdTool` (a nozzle,
hose, wand) it sprays along the controller ray and `onHit` fires for targets the player points at: pass no
`direction` (hose: `const tip = nozzle.userData.parts.tip; const hose = holdTool(world, nozzle, { hand: 'right' });
const spray = fx.stream(tip, { preset: 'hose', autoStart: false }); hose.onTrigger((d) => (d ? spray.start() : spray.stop()));
spray.onHit(() => fires, (fire, point) => ...)`); returns `{ start(), stop(), setRate(), particles, onHit(), hits(obj) }`.
`fx.wind({ center, size }, { direction, speed, rate })` fills a box with faint air streaks.
`fx.configure({ timeScale: 0.2 })` slow-motion for a big moment; `density` scales particle counts.

**Process states on the object** (cook, boil, brew, bake, charge, grow, fill): `processState(obj, opts)` from
`./blocks/fx/process.js` shows the state on the pot, cauldron, bowl, oven or station itself, readable from 1-1.5 m
and in a still frame. A label or a panel line alone is not enough (Muse round 2 ramen stall: "static pot shots with
no visible noodles or timer").
```ts
import { processState } from './blocks/fx/process.js';
const pot = makeAsset('cookingPot', { variant: 'stock' });          // any container: kit vessels fit exactly, other
world.createTransformEntity(pot);                                   // meshes are measured; solid objects get the ring
const cook = processState(pot, { fill: 0.7, tint: '#9fc3d8', stage: 'boiling' }); // water, rolling boil, steam
cook.contents('noodles');                                          // noodles | chunks | balls | mound, in the pot
cook.run(8, { onDone: () => ready(), burnAfter: 20, onBurnt: () => ruined() });
// ring above the pot fills (amber), then a green tick and DONE!, then orange and pulsing, then a red cross,
// smoke and BURNT!; the noodles go pale -> golden -> dark. cook.done / cook.burnt / cook.progress for the game.
cook.contents(false); cook.stage('idle');                          // drained: bubbles, steam and ring off
```
- Stages: `idle`, `heating`, `boiling`, `cooking`, `done`, `burnt` (aliases ready, overdone). Add your own looks:
  `processState(cauldron, { stages: { brewing: { tint: '#8a3fd1', bubbles: 1, steam: 0.8, ring: true, ringColor:
  '#c77dff' } } })`, then `cauldron.stage('brewing')`. A look sets any of fill, tint, contents, doneness (0 raw ..
  1 cooked .. 2 burnt), bubbles, steam, smoke (0..1), ring, ringColor, mark ('check' | 'cross' | 'warn'), say.
- Direct setters: `fill(level, seconds)`, `tint(color, seconds)`, `contents(kind | { kind, raw, cooked, burnt })`,
  `doneness(v)`, `bubbles(v)`, `steam(v)`, `smoke(v)`, `ring(on, color, mark)`, `set(progress)` (shows the ring),
  `stop()`, `dispose()`. `debug()` is a plain snapshot; `__iwsdkBlocks.process.list` lists every handle.
- Charging, growing, printing: the ring alone (`ring: true` with `set(p)` or `run(seconds)`) on any object; a
  battery or tank fills with `fill`. Heat on metal: `fx.glow(bar, true, { color })` next to it.
- It takes a closed kit lid off (a cookingPot with `lid: 0` hides everything) and warns once in the console when
  the object's inside is hidden from the player's view (kit decor, a counter edge or a sign in the way): put the pot
  in clear view, 0.6-1.2 m in front of the player, and keep labels off it.
- Cheap on Quest: per handle one ring quad, one liquid mesh and one contents mesh, updated in place without
  allocating; bubbles, steam and smoke come from the shared fx particle pools. Time is the ECS frame delta.

Basket scored (a number alone feels flat):
```ts
if (ballEnteredHoop) {
  fx.celebrate(hoop.getWorldPosition(new Vector3()), '+2');
  fx.ripple(rimPos, { x: 0, y: 1, z: 0 }, { color: 0xff8c42, radius: 0.35 });
  fx.flash(hoopMesh, { color: 0xffd23f });
}
```

Hose spray that rinses what it hits (`nozzleTip` is an Object3D at the nozzle mouth, pointing -Z):
```ts
const spray = fx.stream(nozzleTip, { preset: 'hose', autoStart: false });
nozzleTool.onTrigger((down) => (down ? spray.start() : spray.stop()));  // held block
spray.onHit(() => dirtSpots, (spot, point) => {
  spot.userData.dirt -= 0.004;                     // per particle; ~2 s of spray cleans a spot
  if (Math.random() < 0.05) fx.ripple(point, { x: 0, y: 1, z: 0 }, { color: 0xbfe9ff, radius: 0.12 });
});
// or poll: if (spray.hits(plant) > 0) water += dt;
```

Fan with visible airflow:
```ts
const air = fx.wind({ center: { x: 0, y: 1.2, z: -2 }, size: { x: 2.4, y: 0.6, z: 0.6 } }, { direction: { x: 1, y: 0, z: 0 }, speed: 2.4 });
fanSwitch ? air.start() : air.stop();                         // or a cone out of the fan:
fx.stream(fanHead, { preset: 'fan', spread: 15, rate: 60 });
```

Hit impact:
```ts
fx.burst(point, { color: 0xffd23f, count: 34, speed: 2.8 });
fx.popText(point, `HIT ${speed.toFixed(1)} m/s`, { color: '#ffd23f', size: 0.08 });
fx.flash(target, { color: 0xffffff, duration: 0.2 }); fx.shake(target, { amount: 0.02 });
fx.trail(ball, { color: 0xffa94d, duration: 2 });             // the ball streaks away
```

Wind/hose presets are alpha-blended so they read in bright rooms; `sparks` is additive. Glow/flash/highlight
clone the object's materials once so shared materials on other copies are untouched.
