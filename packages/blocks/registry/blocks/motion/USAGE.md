# motion: things that move, music with beats, sound effects

```ts
import { MotionSystem, wander, seek, orbit, bob, spin, wiggle, tween, popIn, popOut, pulse } from './blocks/motion/motion.js';
import { createMusic, sfx } from './blocks/motion/music.js';
// MotionSystem is registered by registerBlocks(world) when installed with `iwsdk-blocks add motion`
```

Every call takes any Object3D (create it with `world.createTransformEntity(mesh)`) and returns a handle with `stop()` and live, settable params (`h.speed = 2`). Positions are in the parent's space, which is world space for entities. Angular speeds are in radians per second. `faceMotion` turns the model's **+Z** axis toward where it is going. Behaviours combine (orbit + bob + spin, wander + wiggle, tween + pulse) and stop on their own when the entity is disposed. Per frame they allocate nothing and run at the same speed at any frame rate.

- `wander(obj, { box: Box3 | { center, size }, speed=0.5, turnRate=1.5, keepUpright=true, faceMotion=true })`: never leaves the box.
- `seek(obj, Vector3 | Object3D, { speed=1, arrive=0.05, onArrive })`: pauses any wander on that object until it arrives.
- `orbit(obj, { center, radius, speed, axis=[0,1,0], phase })`, `bob(obj, { amplitude=0.05, speed=2 })`, `spin(obj, { speed=1, axis })`, `wiggle(part, { angle=0.4, speed=8, axis=[0,1,0] })`
- `await tween(obj, { position?, rotation?: [x,y,z], scale?: number|vec, opacity? }, { duration=0.5, ease: 'linear'|'easeIn'|'easeOut'|'easeInOut'|'back'|'bounce', delay, onDone })`. A newer tween takes over the channels it animates.
- `popIn(obj)`, `popOut(obj, { dispose: true })`. Pass `disposeResources: false` when the geometry or material is shared.
- `pulse(obj, () => 0..1, { scale=0.25, emissive?: color, emissiveIntensity=1.5 })` runs after tweens and multiplies their scale.
- **Keep-out (v96):** anything 0.4 m or more across that wanders, orbits or seeks stays out of the player's face: its
  path bends round the head (through the side the player looks at) so its surface stays `max(0.6, 1.4 x half its size)`
  from the eyes, inside its wander box. A 2.8 m sea turtle keeps ~2 m clear and glides by in view instead of filling
  the frame (Muse round 2 coral reef: "the turtle swims into the camera and blocks most of the view"; haunted library:
  "a ghost covers the camera"). Not pushed: small things (fish, birds, coins), anything on the player rig, an orbit
  round the camera or the eyes, a seek to the camera / a hand / a point next to the player (greeting, serving), tweens,
  and the targets of a head `proximity()` watcher (kit): the player is meant to walk up to those (pet the dog, scare
  the fish), so a trigger never sits inside the keep-out; `setKeepOut(obj, metres)` still forces a clearance.
  Opt out per behaviour with `keepOut: false` (or set metres: `keepOut: 2`), per object with `setKeepOut(obj, false)`,
  everywhere with `configureKeepOut({ enabled: false })`. `keepOutState()` lists what it is pushing.

Music: `const music = createMusic({ tracks: [{ name, bpm, style: 'house'|'synthwave'|'breaks'|'chill'|'rock'|'arcade', key?: 'A minor' }], volume: 0.7 })`.
Call `music.play(i)` from a click, select or pinch, because browsers keep audio locked until a user gesture. Other controls: `pause()`, `resume()`, `toggle()`, `next()`, `setVolume(0..1)`, `current`, `playing`.
`music.onBeat((beat, bar) => ...)` and `music.onBar(bar => ...)` fire as the beat becomes audible. Each returns an unsubscribe function.
`music.levels.{bass, mid, high, beat}` are 0..1 and are not affected by the volume. `beat` jumps to 1 on each kick and then decays. Read them every frame.
`sfx('pop'|'coin'|'whoosh'|'splash'|'bubble'|'thud'|'cheer'|'buzz'|'click'|'zap', volume?)` plays synthesized one-shots.
Native APKs (@iwer/native) have no oscillators or filters: there `sfx()` plays the same sounds pre-rendered to
`public/audio/motion/sfx-*.wav`, and each `createMusic()` track plays its style as a seamless 4-bar loop pre-rendered
from the same synth (`public/audio/motion/music-<style>.ogg`, about 350 KiB for all six) on a looping
AudioBufferSourceNode. In the APK a track keeps its style but plays in the style's default key, at its `bpm` when that
is within 3 semitones of the style's default (house 124, synthwave 100, breaks 132, chill 84, rock 120, arcade 140);
further away the tempo is clamped and `iwsdk-blocks check` warns. `onBeat`, `onBar` and `beatPhase` follow the loop
that plays, `levels` pulse with its kicks, `setMuted` covers it, and no call throws. Never write your own
OscillatorNode / BiquadFilter code in a native-ready app: it throws NotSupportedError on the headset and stops the
frame loop (Muse round 2 coral reef froze on its first pearl); `iwsdk-blocks check` fails on it.

### Fish tank
```ts
const box = { center: [0, 1.4, -1.5], size: [1, 0.5, 0.5] } as const;
for (const fish of fishes) { wander(fish, { box, speed: 0.25, turnRate: 1.8 }); wiggle(fish.getObjectByName('tail')!, { angle: 0.5, speed: 12 }); }
function feed(pellet: Object3D) {        // pellet already in the tank
  tween(pellet, { position: [pellet.position.x, 1.2, pellet.position.z] }, { duration: 6, ease: 'linear' }); // sinks
  seek(nearestFish(pellet), pellet, { speed: 0.35, onArrive: () => { sfx('bubble'); popOut(pellet, { dispose: true }); } });
}
```

### Music room
```ts
const music = createMusic({ tracks: [{ name: 'Groove', bpm: 124, style: 'house' }, { name: 'Drive', bpm: 100, style: 'synthwave' }] });
startButton.addEventListener('click', () => music.toggle());
shapes.forEach((m, i) => {
  orbit(m, { center: [0, 1.5, -2], radius: 0.6, speed: 0.4, phase: (i / shapes.length) * Math.PI * 2 });
  bob(m, { amplitude: 0.05, speed: 2.5 });
  pulse(m, () => music.levels[(['bass', 'mid', 'high'] as const)[i % 3]], { scale: 0.5, emissive: m.material.color });
});
pulse(core, () => music.levels.beat, { scale: 0.4, emissive: '#ff40c0', emissiveIntensity: 2 });
music.onBeat(() => tween(light, { scale: 1.3 }, { duration: 0.08 }).then(() => tween(light, { scale: 1 }, { duration: 0.3 })));
```

### Floating collectibles
```ts
popIn(coin); bob(coin, { amplitude: 0.04, speed: 3 }); spin(coin, { speed: 2.5 });
function collect(coin: Object3D) { sfx('coin'); popOut(coin, { dispose: true, disposeResources: false }); }
```
- Objects made with `world.createTransformEntity` are re-parented every frame: remove them with `entity.dispose()` or `popOut(obj, { dispose: true })`, not `removeFromParent()`.

**Moving the player** (ski, sled, kart, kayak, mine cart, hoverboard): `const r = ride(world, { accel, maxSpeed,
friction, steer: 'lean' | 'stick' | 'both', push: 'swing' | 'trigger' | 'none', pushPower, groundY: (x, z) => y })`.
The XR rig itself glides along its heading: leaning (or the left stick) steers, both hands pulled back fast is a
pole/paddle stroke (`r.onPush(cb)`), `groundY` follows a slope. `accel` is a constant push along the heading (a downhill slope, an
engine): leave it at 0 when the player drives with strokes, poles or the trigger, or the ride moves on its own
(`check` warns). `r.speed`, `r.heading`, `r.running = false` at the
finish, `r.setSpeed(0)` to reset. Never move a third-person model while the XR camera stays put.
**Falling or flying** (skydive, parachute, glider, lift): add `vertical: -fallSpeed` (or a function, e.g.
`() => (canopyOpen ? -6 : -18)`), start the rig high (`world.player.position.y = 300`) over a ground at y = 0, and
`r.onLand((x, z) => ...)` scores the landing; `speed: 0, push: 'none', steer: 'stick'` steers with the stick only.

**Tracks** (bobsled, luge, kart track, water slide): add `track: [p0, p1, ...]` (world centreline points, start to
finish, with their heights) and `trackWidth`. The rig follows the track height, never leaves it sideways (a wall hit
pushes it back, turns it along the track, costs speed and fires `r.onWall(cb)`; add a time penalty there instead of
ending the run), `r.progress` is 0..1 and `r.onFinish(cb)` fires at the end.

**Your own board, surf, skate or sled physics**: read `steerInput(world)` every frame (-1..1: head leaned sideways,
20 cm = full, plus the left thumbstick) and `buttonHeld(world, 'right', 'trigger')` for grabs or brakes. Keep the
keyboard as a desktop extra, never the only way to play. XR gamepad axes are `{ x, y }` objects (`axes[0]` is always
undefined).

**Driving from cab controls** (tractor, forklift, truck, boat throttle): wire the grabbable controls into the ride:
`const lv = lever(world, pivot, {...}); const wh = wheel(world, rim, {...}); ride(world, { push: 'none', throttle: () => Math.max(0, lv.value), steerBy: () => wh.degrees / 240, maxSpeed })`.
The stick and trigger still work as extras. Never leave the lever and wheel as props that only store a value the
ride never reads (round 35 tractor: judged as fake controls and lost).

**Rowing with one oar or paddle** (gondola, canoe, punt, rowing boat): `ride(world, { push: 'stroke', track, ... })`
counts either hand pulled back fast as a stroke; `push: 'swing'` needs both hands together (ski poles, a kayak
paddle held in both hands). Show the stroke on the oar mesh too. A Row button or Space key is a desktop extra only.

While a ride runs, locomotion is paused (it would overwrite the rig). A finished track ride keeps the player where the
track ended; call `handle.stop()` when the player should walk again (and move them onto open floor first).
