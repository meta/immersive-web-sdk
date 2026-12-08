```ts
import { holdTool, pickable, dropTool, pressable, lever } from './blocks/held/held.js';
const bat = holdTool(world, batMesh, { hand: 'right' });   // registers HeldSystem itself
```

`holdTool(world, obj, { hand, grip?, tip?, shape?, aim? })` parents `obj` to the controller grip (a tracked hand's grip when
hand tracking is on). Default offsets from the object's bounds: long along local +Y (`stick`: bat, hammer, sword, bouquet)
= handle end in the fist, pointing out of the fist; long along local Z (`nozzle`, pointing -Z) = aimed along the laser ray;
one thin axis (`shield`) = face forward in front of the fist; otherwise (`compact`: sponge, brush) = centered in the palm.
`grip: { position, rotation }` places it exactly instead. `tip` (child Object3D or local point) defaults to the far end.
`HeldTool`: `tipVelocity` (m/s, smoothed; after release the throw velocity), `releaseVelocity` (peak tip velocity just before letting go: throw with it in `onDrop`), `tipPosition`, `speed`, `triggerHeld`, `squeezeHeld`, `onTrigger(cb(down))`,
`swingHit(targets, cb(target, point, velocity))`, `rub(targets, cb(target, metersMoved, point))`, `block(projectiles, cb(p, point, normal))`,
`setHand('left')`, `release(returnHome?)`. Targets are an array or a function returning one; each listener returns an unsubscribe.
Hits are swept: the tool pose is interpolated across the frame (up to 16 sub-poses), so a swing that crosses the ball in one
frame step still hits, at the right spot. Haptic ticks on hits, blocks and every 2 cm of rubbing.
`pickable(world, obj, { name, onPick(tool, hand), onDrop, mode: 'hold' | 'toggle', reach, ray })` lets the player grab a tool
lying in the world (squeeze near it, squeeze or trigger while pointing at it, or pinch); `dropTool(tool)` puts it back where it was.
Give every pickable a `name` (`'keycard'`, `'red-flask'`): ECS-managed pickables show up in `iwsdk xr list-targets` under it
(else `pickable-N`), so emulator tests and playtesters can find and grab them with `run-sequence` `target`.
A pickable or pressable too small to see from 1-1.5 m logs one console warning on its first frame (under 3 cm; under
10 cm when its name says key, pearl, gem, coin, egg...): scale it with `minSize(obj, 0.12)` from `./blocks/kit/size.js`.

Baseball bat hitting a pitched ball (the ball takes the bat's velocity at the contact point):
```ts
bat.swingHit(() => [ball], (_b, point, velocity) => {
  ballVelocity.multiplyScalar(-0.3).addScaledVector(velocity, 1.3);  // a still bat bunts it back
  ballVelocity.y += 1.2;
  fx.burst(point, { color: 0xffd23f }); fx.trail(ball, { duration: 2 });
}, { radius: BALL_RADIUS });
```
A ball with a Dynamic PhysicsBody is pushed automatically (`impart`, default 1.6x the striker velocity; pass `impart: false` to steer it yourself). With `pickable`, register `swingHit` inside `onPick` every time: each pick makes a new held tool and dropping removes its listeners (round 32 forge b: a once-only flag left the re-picked hammer dead). Never hand-roll a per-frame overlap test for a striker; a fast swing moves ~9 cm per frame and skips it (round 31 air hockey).

Sponge rubbing dirt spots off (amount = meters moved while touching):
```ts
pickable(world, sponge, { mode: 'toggle', onPick: (tool) => tool.rub(() => spots.filter((s) => s.visible), (spot, amount) => {
  spot.userData.dirt -= amount * 2.5;          // ~40 cm of scrubbing per spot
  if (spot.userData.dirt <= 0) { spot.visible = false; fx.popText(spot.position, 'SPOTLESS'); }
}) });
```

Hose nozzle spraying while the trigger is held (`tip` = Object3D at the nozzle mouth):
```ts
const nozzle = holdTool(world, nozzleMesh, { hand: 'left', tip });
const spray = fx.stream(tip, { preset: 'hose', autoStart: false });
nozzle.onTrigger((down) => (down ? spray.start() : spray.stop()));
spray.onHit(() => mud, (spot) => (spot.userData.dirt -= 0.004));
```

Shield on the left hand blocking projectiles:
```ts
const shield = holdTool(world, shieldDisc, { hand: 'left' });   // thin disc -> 'shield' placement
shield.block(() => arrows, (arrow, point, normal) => {
  arrow.userData.velocity.reflect(normal).multiplyScalar(0.5);   // normal faces where it came from
  fx.burst(point, { color: 0xcfd8e3 }); fx.shake(shieldDisc, { amount: 0.015 });
});
```

Notes: tools face the grip pose (WebXR grip -Z leans about 45 degrees up from the laser on Quest controllers); pass
`aim: 'ray'` to align with the laser instead. A hand that already holds a tool cannot pick another; drop it first.

**Controls the player grabs and moves in place** (machines, vehicles, table games):
- `lever(world, pivot, { knob, axis: 'x', range: 35, springBack: true, onChange })` -> `lever.value` -1..1. Tilt a
  crane stick, throttle or lift lever; drive the machine from `value` every frame.
- Pulled levers (escape-room levers, a slot-machine handle, a switch or signal lever): `lever(world, pivot,
  { springBack: false, onPull: (direction) => pulled(i) })`. `onPull` fires once when the lever is thrown past
  `pullAt` (0.7) either way (`direction` -1 toward the player, +1 away) and re-arms below 0.3 (on release with
  `springBack`); without spring-back the pulled lever snaps to its end stop and stays thrown, `lever.pulled` is true
  until it comes back, and `lever.set(0)` resets it for Start over. Never test one side of `value` (`v > 0.65`): +1 is
  away from the player, so a natural pull toward them never fired (Muse round 2 haunted library; `check` warns).
- `rod(world, rodObj, { handle, axis: 'x', slide: 0.15, spin: true, onChange })` -> `slide` -1..1, `spin` (rad),
  `spinSpeed`. Foosball rods, valves, winches: moving the hand along the rod slides it, twisting the wrist spins it.
  Player figures are children of the rod with `makePart(figure, { grab: false, grid: 0 })` so their colliders follow.
Use these instead of panel buttons standing in for the levers or rods the request names.

**Buttons, switches and pads** (dashboard switches, a door or elevator button, an arcade pad, a bell, a big red button):
```ts
const sw = pressable(world, switchMesh, { name: 'switch-1', toggle: true, onPress: (hand, p) => setLight(p.on) });
```
Any object becomes pressable every way a player tries: a fingertip poke, a pinch or trigger while the hand's ray points
at it (`rayReach`, 3 m), and a pinch, trigger or squeeze with the hand next to it (`reach`, 0.1 m). One physical press
calls `onPress` once (`cooldown` 0.4 s) with a few millimetres of push-in, a click and a haptic tick; `toggle` flips
`p.on` on each press (assign `sw.on = false` to reset it silently), `sw.press()` presses it from code (a keyboard or
panel fallback), `sw.enabled = false` locks it. A hand holding a tool, lever or rod does not press, nor does the press
that grabs something. Never hand-wire `PokeInteractable` + `Pressed` / 'pointerdown' for a 3D control: IWSDK runs one
pointer per hand (touch beats ray within 15 cm of any poke target), so a ray pinch with the hand near the dash never
reached the switch and only a poke worked (Muse round 2 space launch; `check` warns). A row of switches 15 cm apart
works: a ray press goes to the switch the ray hits first, a near press to the nearest one.

**Flashlight**: `const torch = flashlight(world, { hand: 'right', range: 8, angle: 40 })` puts a torch in the hand
with a spotlight down the controller ray; `torch.lit(ghost)` is true while the ghost is in the beam, `torch.on =
false` switches it off. Pair with `buildRoom(world, { style, dark: true })` so the torch is what lights the room.

**Carry pieces to their place** (jigsaw, flat-pack assembly, skeleton, sorting, socket puzzles):
`const set = snapPieces(world, pieces, slots, { radius: 0.12, onSnap, onReject, onComplete })` with
`pieces: [{ object, id }]` and `slots: [{ object, accepts: 'femur' }]` (slot objects mark the final pose; show a
ghost outline there). A piece dropped near its slot snaps and locks, near a wrong slot goes home (`onReject`: buzz
and flash red), elsewhere stays put. `set.placed / set.total` for the counter, `set.reset()` for Start over.

**Grabber tools** (litter picker, tongs, claw, net, reacher): `const g = grabber(world, items, { hand: 'right',
onPick, onDrop })` with `items: [{ object, kind: 'recycling' }]` puts a picker in the hand. Trigger with the jaws at
an item (or pointing at one up to 1.5 m away) picks it; releasing calls `onDrop(item, at)`: check bins there and
return 'home' for a wrong bin (send it back, buzz), 'keep' for a scored one you then hide (`g.remove(item)`), or
nothing to let it fall to the floor. `g.reset()` puts every item back for Start over. Works in VR and passthrough.

**Climbing and zero-g** (rope climb, ladder, climbing wall, handrails in a space station): `const c = climb(world,
holds, { axes: 'y' })` with `holds` the rope / rungs / grips (meshes). Squeeze at a hold and pull the hand down: the
player rises and the hand stays where it grabbed; two hands go hand over hand. For zero gravity use `{ axes: 'xyz',
drift: true }`: push off a rail and keep floating (`c.velocity`, `c.stop()` for Start over). `minY` / `maxY` clamp
the height; `onMove(at)` reports where the player is (height panels, reaching the top).

**Wheels, valves, cranks and dials** (ship's helm, submarine wheels, a safe dial, a lighthouse crank):
`const w = wheel(world, wheelMesh, { min, max, step, onTurn: (deg, delta) => ... })`. The mesh turns about its own Z
axis (build it facing the player); squeeze or trigger at the rim, or point at it from up to 3 m, then move the hand
around. `w.degrees` is the total angle (several turns add up: cranks, helms), `step` makes a clicking dial,
`w.set(0)` resets. Never stand in a +/- button pair for a wheel the request names. Turn-to-a-target (set a watch
to 10:10 with the crown, open a safe at 270, tune a radio): `wheel(world, crown, { target: 300, tolerance: 20, onReach:
() => done() })` accepts within the window while held or on release, and overshooting just means turning back.

**Bows** (archery, castle defense, hunting): `const b = bow(world, { hand: 'left', targets: [meshes], onHit, onShoot })`
puts a bow in one hand; the other hand squeezes at the string, draws back and lets go. The arrow flies on an arc,
faster for a longer draw (`maxSpeed` at `fullDraw` metres), sticks where it lands and calls `onHit({ point, object })`.
An arrow sits on the string while drawing. Arrows fly at `maxSpeed` (60 m/s) with `drop` 0.5 gravity, so a shot aimed
at the centre lands within ~0.4 m out to 25 m: do not raise targets or add your own aim offset. If targets only take
hits during play, start the game where the player stands (not on a menu 17 m downrange).
With the arcade-targets starter use `hitTest: raycastTargets, onHit: (h) => hitTarget(h.entity, h.point, 'right')` and
`npx --no-install iwsdk-blocks remove blaster` so the hands hold a bow, not guns.

**Hold a tool over something until a step is done** (pour water, warm a bowl, spray a plant, water a bed, scan an
item, toast over a fire): `const d = dwellOver(world, kettlePickable, bowlMesh, { seconds: 2, onTick: (p) => bar(p),
onDone: () => nextStep() })` (alias `pourOver`). Progress fills while the tool is within `radius` (0.2 m) and up to
`height` (0.4 m) above the target, `when: () => step === 'pour'` gates it, `tiltDegrees: 40` asks for a tipped
kettle, `decay` drains it when moved away, `d.reset()` for the next round. Drills, screwdrivers, welders and stamps on a wall: `{ touch: true, seconds: 0.8 }` counts while the held tool's tip is within 6 cm of the screw in any direction; make one dwell per screw and hide the screw in `onDone`. Never fake a drill with a hammer swing. The step finishes in `onDone` when the bar
is full. Never finish a step on an object's `pointerup`/`selectend`: in XR the release goes to whatever the ray or
hand is over by then, so the step gets stuck at 100% (`check` warns about it).

**Throwing what is in the hand** (throwing axes, knives, darts, snowballs, horseshoes, a frisbee): throw on release,
the way a real throw works: `pickable(world, axe, { returnHome: false, onDrop: (tool) => launch(axe, tool.releaseVelocity) })`
where `launch` gives it that velocity (a physics body, or your own arc that sticks where it hits). Never make the player
pull the trigger to throw while still holding it: players let go of the grip and nothing happens (round 13
lumberjack). For balls and darts at Target entities, `add thrower` does all of this.

## Write or draw by hand (pen, marker, chalk, quill, brush)
```ts
import { pickable, inkStrokes, clearInk } from './blocks/held/held.js';
pickable(world, pen, { name: 'pen', onPick: (tool) => tool.draw(() => notes, { color: 0x1a1a1a, width: 0.004,
  onInk: (note) => { note.userData.written = true; } }) });
// later: inkStrokes(note) > 0 -> the note has writing; clearInk(note) wipes it (eraser, new page)
```
Ink appears wherever the pen's tip touches a surface (within `reach`, 1.2 cm) and is parented to that surface in its own
space, so it travels with a note that is pulled off the pad and stuck on a wall. Lifting the tip starts a new stroke.
Model the pen with its writing end at the tool's tip (the far end of its long axis) and give it a real grip size
(2+ cm) so a squeeze or pinch picks it up (pickable reach defaults to 10 cm); keep notes from fanning over it (round
33 sticky notes: one build replaced the pen with preset words on a panel and the other's pen never wrote). Never stand
in preset words or keyboard text for handwriting.

## Take items from a bin (flower buckets, fruit crates, sweet jars)
```ts
pickFrom(world, bucket, { name: 'bucket-rose', make: () => makeProp('flower', { variant: 'rose' }),
  into: bouquet, onPlace: () => addToBouquet('rose') });
```
Pinch/squeeze inside the bucket or trigger-ray it: a new flower is in the hand; let go over `bouquet` (0.3 m) to place.
