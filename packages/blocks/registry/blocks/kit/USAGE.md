Installed automatically with every block.

```ts
import { tagged, firstTagged, addTag } from './blocks/kit/tags.js';
import { on, emit } from './blocks/kit/events.js';
import { playCue } from './blocks/kit/sfx.js';       // 'hit' | 'pop' | 'miss' | 'shoot' | 'start' | 'end' | 'tick' | 'spawn' | 'score' | 'hurt' | 'click'
import { setMuted } from './blocks/kit/sfx.js';      // mutes every kit sound (cues, motion sfx and music, panel clicks)
import { isNativeRuntime } from './blocks/kit/audio.js'; // true inside an @iwer/native APK
import { pulse } from './blocks/kit/haptics.js';     // pulse(world, 'left' | 'right', intensity, ms)
import { createTextSprite, setSpriteText } from './blocks/kit/text-sprite.js';
import { onFirstAction } from './blocks/kit/first-action.js';
import { proximity, distanceFromHead, nearHead, handNear, nearestHand } from './blocks/kit/proximity.js';
import { headPosition, inFront } from './blocks/kit/pose.js'; // headPosition(world.camera): the head in world space
import { minSize, readableSize } from './blocks/kit/size.js';
import { setFloor, tameFloor, floorMaterial, FLOOR_KINDS } from './blocks/kit/floor.js';
```

**Floors (v96):** `setFloor(world, 'cobblestone')` paves the scene's floor with the surface the request names: the
room's (buildRoom), a scene kit's paving (dressSet `ground`) or a starter's studio floor and stage. Kinds: stone,
cobblestone, wood, parquet, sand, marble, tile, grass, dirt, gravel, snow, ice, concrete, carpet, metal, brick, tatami,
asphalt, clay; words like 'cobbled', 'wooden', 'tiled' map to them (`floorKind(word)`). Every surface is a procedural
tiling texture mapped in metres and no brighter than mid-light stone, so it never blows out under the kit's lights.
`tameFloor(obj)` caps a template floor you keep (the arcade-targets / ball-toss studio floor is tamed: on v95 it showed
as "a large bare white plane" under castle walls).

Sounds are native-safe: in the browser `playCue` synthesizes; in an APK (no OscillatorNode there) it plays the same cue
pre-rendered to `public/audio/kit/cue-*.wav` (rendered by the kit build from the synth code), and motion's
`createMusic` plays its style's pre-rendered loop (`public/audio/motion/music-<style>.ogg`). No kit sound call ever
throws; a failure is silent and logged once. `__iwsdkBlocks.audio.stats` counts synthesized and sampled plays and the
music loops started; `__iwsdkBlocks.music.state` shows the music playing (mode, loop, bpm, beats).

**"When I get close" / "when I reach it"** is `proximity(world, targets, { radius, onEnter })`. It measures from the
head (the camera's world position: walking up, leaning in, a teleport and a stick move all count), or with
`from: 'hands'` from a tracked hand's grip and fingertip (a controller's grip and tip). Never measure from
`world.player.position`: that is the locomotion rig, which moves only on a teleport or a stick move, so a player who
walks up gets nothing (Muse round 2 coral reef s2: the fish never scattered; `check` warns).
```ts
proximity(world, fish, { name: 'fish scatter', radius: 1.5, onEnter: (f) => scatter(f), onExit: (f) => regroup(f) });
proximity(world, pearls, { name: 'pearls', radius: 0.7, once: true, onEnter: (p, i) => collect(i) });                 // walk onto one
proximity(world, pearls, { name: 'pearl reach', radius: 0.15, from: 'hands', once: true, onEnter: (p, i) => collect(i) }); // or reach for it
if (nearHead(world, door, 1.2)) open();  // one-off tests: distanceFromHead(world, obj), handNear(world, obj, 0.1) -> 'left' | 'right' | null
```
- Targets: an Object3D, a Vector3, an entity, an array (read every frame, so push/splice work) or a function returning
  one. Each target enters and leaves on its own (each fish of a school); `onEnter(target, index, { distance, by })`.
- From the head the distance is on the floor plane by default (a pearl on the sand counts when you stand over it; your
  eyes are 1.4 m above it, so a 3D test with a small radius never fires); from the hands it is 3D. `horizontal`
  overrides both. Leaving needs `exitRadius` (default radius + 20%), so it does not flicker at the edge.
- Head watchers' targets are left reachable by the motion block's keep-out (it otherwise keeps big wanderers such as a
  turtle or a ghost out of the player's face), so a pet, an NPC or a big animal the player walks up to still fires.
- Hidden targets are skipped: hide a collected pearl and it never fires again. `once: true` fires each target once
  until `watcher.reset()` (a Restart). `watcher.enabled`, `inside(t)`, `distance(t)`, `closest`, `stop()`. It also
  runs in the desktop view before XR (the camera is the head there): keep pickups out of reach of the start view.
- Put the targets where the player can get to them: fixed places or paths in the world (schools that swim around the
  start spot, not around the head), and a radius larger than their closest approach. Muse round 2 coral reef s1
  circled every school around the head at 2.6 m or more, so no fish came closer than 1.71 m and the 1.15 m scatter
  never fired. A watcher that never fires although the player moved toward its targets (or whose targets move with
  the player) logs one `[proximity]` console warning with its radius and the closest approach: read `browser logs`.
- Check it with real input: walk the head up with `xr animate-to` (device `headset`) and see it fire;
  `__iwsdkBlocks.proximity.watchers` lists each watcher's enters, distance and closest approach.

`onFirstAction(world, () => startRound())` calls back once, on the player's first real action in an XR session:
a trigger pull or pinch, a squeeze, a grab, a throw or a `pressable` press. A press on a UI panel or menu button does
not count (the button handles itself), and nothing fires before the XR session or at load. game-state starts its first
round with it; apps without game-state start their own round and clocks with it instead of a "Press Start" gate.

**Sizes that read from 1-1.5 m** (`kit/size.ts`): at 1.2 m with a 90 degree view one centimetre is about 5 pixels.
`minSize(obj, 0.12)` scales a thing up (never down) until it reads at least 12 cm across (`readableSize(obj)` = the mean
of its two largest sides: a 12 x 4 x 2 cm key reads as 7 cm). Things to find and collect (keys, pearls, gems, coins,
eggs): 10 cm or more, plus a colour that stands out and a glow or bob; toppings and pieces whose presence is the state:
4 cm or more; anything picked or pressed: 3 cm or more. `pickable()` and `pressable()` print one console warning for
an object below these (named like a collectible, the collectible size), and `check` warns on tiny literal sizes
(Muse round 2: "keys are tiny and hard to spot", "pearls are tiny crystals", "the T1/T2 toppings are tiny").

Scene tags are the level/gameplay contract. In scene JSON put
`"SceneTag": { "tags": "spawn_area" }` on a node; in code use `tagged('spawn_area')`.
Events: `phase`, `score`, `hit`, `miss`, `spawn`, `despawn`, `reached`, `life`, `reset`, `teleport` ({ hand, from, to }: a hand pinch teleport, below), and `released` ({ entity, velocity }: any grabbed physics body let go, velocity null for a drop). Count bowls, rolls and throws on `released`, never only from a panel button.

`setMinThrowSpeed(entity, speed)` (from `./blocks/kit/held-physics.js`): a released body that was pushed forward (> 0.5 m/s at its peak in the last 0.8 s) leaves at least `speed` m/s along that push. Use about 4 for a bowling ball, a slingshot stone or a skee ball, so a gentle swing still reaches the pins or the castle; `setMinThrowSpeed(entity, 0)` turns it off.

**Teleport with hands** (`HandTeleportSystem`, on in every project while IWSDK locomotion is on): pinch with the hand's
ray on the floor, hold until the arc and the landing ring appear (0.25 s), aim, let go. Either hand; one aims at a time.
Controllers keep IWSDK's own teleport: pull the right thumbstick back (toward you), aim, let go. The arc lands only on
LocomotionEnvironment surfaces that face up (buildRoom and dressSet floors; give your own floors, terrain and decks the
component): white ring = it lands there, red = no landing (a wall, nothing). For "point and teleport" requests keep
`world.features.locomotion` on (`check` fails a teleport request with it off) and say how on the panel. IWSDK alone
teleports hands only after a thumb micro-gesture swipe players never learn (Muse round 2 coral reef: no arc, no move).

A pinch is never a teleport when the ray is on a button or anything RayInteractable, the hand is at a grab or poke
target or right at something solid, the hand holds a held tool, picker or bow, its pinch grabbed a lever, rod, wheel,
climbing hold or the bow string, or it is a tap shorter than `minHold`.
```ts
import { configureHandTeleport } from './blocks/kit/hand-teleport.js';
configureHandTeleport({ hands: ['right'], minHold: 0.3 });  // { enabled: false } when the hands' pinch is the game
import { claimHand, releaseHand, usePinch } from './blocks/kit/hands.js';
usePinch('right');            // your own pinch handler (a raycast on selectstart, a proximity pickup) took this pinch
claimHand('left', gadget);    // something stays in that hand until releaseHand(gadget)
on('teleport', ({ hand, from, to }) => { /* a hand teleport landed at `to` */ });
```
Tests and the console read `__iwsdkBlocks.handTeleport.state` (phase, valid, target, count, last, blocked).
