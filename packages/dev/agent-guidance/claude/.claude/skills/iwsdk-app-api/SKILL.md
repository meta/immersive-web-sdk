---
name: iwsdk-app-api
description: The IWSDK app API on one page - systems and queries, component values (getValue/setValue/getVectorView), creating meshes and entities, controller buttons and trigger events, grip/ray spaces and holding objects, ray/poke interaction (Hovered/Pressed), grabbing, physics bodies and impulses, audio, UIKitML panels and button clicks. Use before writing app code, instead of reading node_modules.
argument-hint: '(use the current request)'
---

# IWSDK app API

Everything below is imported from `@iwsdk/core`. It re-exports **all of three.js** (`Mesh`, `Group`, `Vector3`,
`BoxGeometry`, `SphereGeometry`, `MeshStandardMaterial`, `Color`, `CanvasTexture`, `BufferGeometry`, …): import
them from `@iwsdk/core`, never from `three`. For anything not here, ask the offline reference instead of opening
`node_modules`:

```bash
npx @iwsdk/dev reference search "trigger button gamepad"   # keywords, not questions
npx @iwsdk/dev reference api AudioUtils                    # one API with its signature and docs
npx @iwsdk/dev reference components                        # every component and its fields
npx @iwsdk/dev reference examples createSystem
```

`references/api-reference.md` (next to this file) is the long form: every component, system and config.
`references/scene-json.md` is the scene JSON format: node fields, content types, transform, every enum
(`framingRole`, `toneMapping`, physics `state`/`shape`, …) and common components. A complete UI panel (UIKitML,
asset, scene node, system) and the supported UIKitML style properties are in the `iwsdk-ui` skill's
`references/panel-recipe.md`.

## Components and their values

```ts
import { createComponent, Types } from '@iwsdk/core';

export const Mole = createComponent('Mole', {
  up: { type: Types.Boolean, default: false },
  timer: { type: Types.Float32, default: 0 },
  hole: { type: Types.Int8, default: 0 },
  label: { type: Types.String, default: '' },
  color: { type: Types.Color, default: [1, 1, 1, 1] },
  velocity: { type: Types.Vec3, default: [0, 0, 0] },
});
// Register it in src/components: defineComponents([Mole]).
```

- Scalars, booleans, strings, enums: `entity.getValue(Mole, 'timer')` / `entity.setValue(Mole, 'timer', 0.5)`.
  `getValue` is typed `T | null` (null only when the entity lacks the component). In a system whose query requires
  the component, assert it: `const t = entity.getValue(Mole, 'timer')!;`
- Vec2/Vec3/Vec4/Color: **only** `entity.getVectorView(Mole, 'velocity')` (a live Float32Array: `v[1] += 1`,
  `v.set([0, 2, 0])`). `getValue`/`setValue` throw on vector fields.
- Add/remove/check: `entity.addComponent(Mole, { hole: 3 })`, `entity.removeComponent(Mole)`,
  `entity.hasComponent(Mole)`. Tags: `createComponent('Selected', {})`.
- Keep game state (score, phase, timers) in components: `npx @iwsdk/dev ecs query` / `ecs set-component` read and jump it.

## Systems and queries

```ts
import { createSystem, Pressed, Hovered } from '@iwsdk/core';
import { Mole } from './mole-component.js';

export class MoleSystem extends createSystem({
  moles: { required: [Mole] },
  hit: { required: [Mole, Pressed] },
}) {
  init() {
    this.queries.hit.subscribe('qualify', (entity) => {
      entity.setValue(Mole, 'up', false); // fires once per press
    });
  }
  update(delta: number, time: number) {
    for (const entity of this.queries.moles.entities) {
      entity.object3D!.position.y = entity.getValue(Mole, 'up') ? 0.1 : -0.1;
    }
  }
}
// Register in src/index: world.registerSystem(MoleSystem).
```

- In a system: `this.world`, `this.scene`, `this.camera`, `this.player`, `this.input`, `this.globals`,
  `this.cleanupFuncs` (push teardown functions), `this.queries.<name>.entities`.
- Query filters: `{ required: [A], excluded: [B], where: [gt(A, 'hp', 0)] }` (`eq ne lt le gt ge isin nin`).
- Allocate vectors in `init()` or as class fields, never in `update()`.

## Creating things in code

```ts
import { BoxGeometry, Mesh, MeshStandardMaterial, RayInteractable } from '@iwsdk/core';

const mesh = new Mesh(new BoxGeometry(0.2, 0.2, 0.2), new MeshStandardMaterial({ color: '#c33' }));
mesh.position.set(0, 1.5, -1.5);
const entity = this.world.createTransformEntity(mesh); // optional 2nd arg: { parent, persistent }
entity.addComponent(RayInteractable);               // pointable: gets Hovered/Pressed tags
// Change one entity's colour: (mesh.material as MeshStandardMaterial).color.set('#3c3')
// Remove: entity.dispose() (frees GPU memory); never scene.add()/scene.remove() for entities.
```

- Reusable procedural models go in `src/scene-assets/*.scene-asset.ts` (a function returning an Object3D,
  deterministic, no World/DOM), registered in `src/assets` and placed by id in the scene JSON. One-off or
  per-game objects (moles, strokes, particles) can be created in a system as above.
- `world.getSceneObject<T>('node-id')` returns `T | undefined` (declare `let panel: UIKitMLAsset | undefined`,
  not `| null`); `world.requireSceneObject<T>('node-id')` returns `T` or throws. For objects
  you create, keep the entity `createTransformEntity` returns.

## Controllers: buttons, trigger, thumbstick

```ts
import { InputComponent } from '@iwsdk/core';

update() {
  const right = this.input.xr.gamepads.right; // undefined until that controller connects
  if (right?.getButtonDown(InputComponent.Trigger)) { /* trigger pressed this frame */ }
  if (right?.getButtonPressed(InputComponent.Trigger)) { /* held */ }
  if (right?.getButtonUp(InputComponent.Squeeze)) { /* squeeze released this frame */ }
  const value = right?.getButtonValue(InputComponent.Trigger) ?? 0; // 0..1
  const stick = right?.getAxesValues(InputComponent.Thumbstick);    // { x, y } in -1..1
  if (right?.getButtonDown(InputComponent.A_Button)) { /* A */ }
}
```

`InputComponent`: `Trigger Squeeze Thumbstick Touchpad A_Button B_Button X_Button Y_Button Thumbrest Menu`. In the
emulator/CLI the gamepad button indices are 0 trigger, 1 squeeze, 2 thumbstick, 3 A/X, 4 B/Y.

## Where the hands are, and holding things

```ts
const tip = new Vector3();          // allocate once
this.player.raySpaces.right.getWorldPosition(tip);    // where the right ray starts (aim: its -Z)
this.player.gripSpaces.right.getWorldPosition(tip);   // where the right hand holds things
this.player.head.getWorldPosition(tip);               // the head

// A tool that stays in the right hand (mallet, brush, wand): parent it, don't copy positions each frame
mallet.position.set(0, -0.02, -0.08);       // offset in the grip's frame
this.player.gripSpaces.right.add(mallet);   // follows position AND rotation
```

Hitting with the tool: read its head's world position each frame and count a hit only above a swing speed
(~1.2 m/s); the `iwsdk-grab` skill has the recipe ("Hold a tool").

Drawing with the trigger: on `getButtonDown(Trigger)` start a stroke, while `getButtonPressed` append
`raySpaces.right` (or grip) world positions, on `getButtonUp` finish it. Gate it on the drawing hand's own ray
(`this.input.xr.multiPointers.right.getRayIntersection() === undefined`), not on any `Hovered` panel, so the other
hand can point at a palette meanwhile (the `iwsdk-ray` skill: "Draw with one hand while the other points at UI").

## Visible hit feedback

Every hit (a pad struck, a mole whacked, a target popped) needs feedback a person sees in a single frame: light the
object's own material (emissive) and pop its scale, hold both at full strength for at least 150 ms, then let them
decay over ~0.25 s. A flash that starts decaying at once is gone in a capture. Clone the material once per object so
only that one lights up. Give the objects saturated base colours (not pastels: a flash on a pale pad barely shows)
and their labels a contrast of at least 4.5:1.

```ts
export const HitFlash = createComponent('HitFlash', { age: { type: Types.Float32, default: -1 } }); // s since the hit; -1 idle
const HOLD = 0.15; // full strength this long (≥ 150 ms)
const DECAY = 0.25; // then fade out over this long

// init(): per object, once
const mesh = entity.object3D as Mesh;
mesh.material = (mesh.material as MeshStandardMaterial).clone();
// on a hit:
entity.setValue(HitFlash, 'age', 0);
// update(delta):
for (const e of this.queries.flashing.entities) {        // query: { required: [HitFlash] }
  const age = e.getValue(HitFlash, 'age')!;
  if (age < 0) continue;
  const next = age + delta;
  const k = next < HOLD ? 1 : Math.max(0, 1 - (next - HOLD) / DECAY);
  const material = (e.object3D as Mesh).material as MeshStandardMaterial;
  material.emissive.setHex(0xffd27a);
  material.emissiveIntensity = 3 * k;
  e.object3D!.scale.setScalar(1 + 0.15 * k); // base scale 1; otherwise multiply the object's own scale
  e.setValue(HitFlash, 'age', k > 0 ? next : -1);
}
```

Verify it with a capture right after the hit: send the hit input, `clock advance 2f`, then
`page screenshot --output-file artifacts/hit.png`; the hit object must be visibly brighter and larger than its
neighbours (2 frames are well inside the 150 ms hold).

## Pointing, poking, grabbing

- `RayInteractable` → the entity gets the `Hovered` tag while a ray is on it and `Pressed` while select is held on it.
  Add `PokeInteractable` too for fingertip presses. React with query `subscribe('qualify', …)` (above).
- Grab: add **one** of `OneHandGrabbable` (squeeze, near), `DistanceGrabbable` (trigger, far; `movementMode`,
  `returnToOrigin`), `TwoHandsGrabbable` (scale). While held the entity has `Grabbed`.
  `world.getSystem(GrabSystem).forceRelease(entity)` drops it.

## Physics

```ts
import { PhysicsBody, PhysicsShape, PhysicsShapeType, PhysicsState, PhysicsManipulation, PhysicsSystem } from '@iwsdk/core';

entity.addComponent(PhysicsShape, { shape: PhysicsShapeType.Sphere, dimensions: [0.11, 0, 0], density: 2, restitution: 0.2, friction: 0.4 });
entity.addComponent(PhysicsBody, { state: PhysicsState.Dynamic, linearDamping: 0.1 });
// Floors/walls: PhysicsState.Static (Box shape or Auto). Enable physics in iwsdk.config.json world.features.physics.

// One-shot push or set velocity (removed again after it is applied):
entity.addComponent(PhysicsManipulation, { linearVelocity: [0, 0, -4] }); // or { force: [0, 10, 0] }

// Reset / re-rack (writing Transform alone is overwritten by the next physics step):
this.world.getSystem(PhysicsSystem)!.setBodyTransform(entity, { position: home, quaternion: homeRotation });
```

A grabbable dynamic body is held kinematically and released with the hand's velocity: grabbing plus physics is
a throw/roll, with no code. Verify it with the throw recipe in the `iwsdk-grab` skill.

## Particles in a container (snow globe, shaker, jar)

Keep the particles in the container's **local frame** (a `Points` child of the container), so they move with it;
take the shake energy from the container's speed (the hand's while it is held); stir with a swirl plus a random kick
per particle that **averages zero** in every axis (an upward bias pins the flakes against the top of the glass) and
never one shared impulse (that piles everything on one side). The kick scales with `Math.sqrt(delta)`, so it stirs the
same at any frame rate, and with `e * e`, so it fades before the swirl and the flakes sink onto the bed about 6 s
after the shake, held or put down.

```ts
import { BufferAttribute, BufferGeometry, createComponent, createSystem, Mesh, MeshStandardMaterial,
  OneHandGrabbable, Points, PointsMaterial, SphereGeometry, Types, Vector3 } from '@iwsdk/core';

export const Globe = createComponent('Globe', {
  energy: { type: Types.Float32, default: 0 },
  airborne: { type: Types.Int16, default: 0 }, // particles above the bed band: what a capture shows
  high: { type: Types.Int16, default: 0 }, // particles in the top of the glass: 0 once settled
});
const N = 400, R = 0.11; // particles; inner radius (m)
const SETTLE_S = 4, SINK = 0.06, STIR = 4; // energy fade (s); sink speed (m/s); kick strength
const FLOOR = -R * 0.85, BAND = 0.015; // the bed; a particle within BAND above it is settled
const BED_R = Math.sqrt(R * R - FLOOR * FLOOR); // the bed's radius at the glass

export class SnowSystem extends createSystem({ globes: { required: [Globe] } }) {
  private p = new Float32Array(N * 3); // positions in the globe's local frame
  private v = new Float32Array(N * 3);
  private geometry = new BufferGeometry();
  private now = new Vector3();
  private last = new Vector3();

  init(): void {
    const glass = new Mesh(new SphereGeometry(R + 0.01, 32, 16),
      new MeshStandardMaterial({ color: '#bfe3ff', transparent: true, opacity: 0.25 }));
    glass.name = 'Globe';
    glass.position.set(0.3, 1.2, -0.5);
    const globe = this.world.createTransformEntity(glass);
    globe.addComponent(Globe);
    globe.addComponent(OneHandGrabbable);
    for (let i = 0; i < N; i++) { // start settled on the bed
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * BED_R * 0.9;
      this.p.set([Math.cos(a) * r, FLOOR, Math.sin(a) * r], i * 3);
    }
    this.geometry.setAttribute('position', new BufferAttribute(this.p, 3));
    glass.add(new Points(this.geometry, new PointsMaterial({ color: '#ffffff', size: 0.008 })));
    glass.getWorldPosition(this.last);
  }

  update(delta: number): void {
    if (delta <= 0) return;
    for (const globe of this.queries.globes.entities) {
      globe.object3D!.getWorldPosition(this.now);
      const speed = this.now.distanceTo(this.last) / delta;
      this.last.copy(this.now);
      let e = globe.getValue(Globe, 'energy')!;
      if (speed > 0.4) e = Math.min(1, e + speed * delta * 1.5);
      e = Math.max(0, e - delta / SETTLE_S);
      globe.setValue(Globe, 'energy', e);
      const { p, v } = this;
      const drag = Math.min(1, 3 * delta); // liquid: velocity relaxes toward the sink speed
      const kick = STIR * e * e * Math.sqrt(delta); // zero-mean turbulence, any frame rate
      let airborne = 0, high = 0;
      for (let i = 0; i < N * 3; i += 3) {
        v[i] += -p[i + 2] * 6 * e * delta + (Math.random() - 0.5) * kick; // swirl about local Y + kick
        v[i + 1] += (Math.random() - 0.5) * kick; // no upward bias: the flakes fill the globe, then sink
        v[i + 2] += p[i] * 6 * e * delta + (Math.random() - 0.5) * kick;
        v[i] -= v[i] * drag;
        v[i + 1] += (-SINK - v[i + 1]) * drag;
        v[i + 2] -= v[i + 2] * drag;
        for (let k = 0; k < 3; k++) p[i + k] += v[i + k] * delta;
        const d = Math.hypot(p[i], p[i + 1], p[i + 2]);
        if (d > R) { // back onto the glass; drop the outward velocity so it slides (reflecting traps it)
          for (let k = 0; k < 3; k++) p[i + k] *= R / d;
          const out = (v[i] * p[i] + v[i + 1] * p[i + 1] + v[i + 2] * p[i + 2]) / (R * R);
          if (out > 0) for (let k = 0; k < 3; k++) v[i + k] -= out * p[i + k];
        }
        if (p[i + 1] < FLOOR) { p[i + 1] = FLOOR; v[i] = v[i + 1] = v[i + 2] = 0; } // at rest on the bed
        else if (p[i + 1] > FLOOR + BAND) airborne++;
        if (p[i + 1] > R * 0.5) high++;
      }
      globe.setValue(Globe, 'airborne', airborne);
      globe.setValue(Globe, 'high', high);
      this.geometry.attributes.position.needsUpdate = true;
    }
  }
}
```

Verify on agent time: grab it, shake it, check **where** the particles are 0.3 s after the shake (spread through the
globe, not pinned at the top), then put it down and check they settle on the bed:

```bash
npx @iwsdk/dev xr enter
npx @iwsdk/dev xr set-transform --device controller-right --position Globe
npx @iwsdk/dev clock advance 1f
npx @iwsdk/dev xr set-gamepad-state --device controller-right --buttons '[{"index":1,"value":1}]'
npx @iwsdk/dev clock advance 1s --until "enters Grabbed on 'Globe'"
# shake: 4 moves, 0.1 s each, alternating P.x+0.15 and P.x-0.15 about the grab point P (xr get-transform);
# queued moves run in turn
npx @iwsdk/dev xr animate-to --device controller-right --position <P.x+0.15>,<P.y>,<P.z> --duration 0.1
npx @iwsdk/dev clock advance 1s --until "input last done"
npx @iwsdk/dev clock advance 0.3s --trace "Globe.airborne on 'Globe'" --trace "Globe.high on 'Globe'"
# trace end values: airborne > 200 of 400 (in the water), high < airborne / 2 (not pinned at the top)
npx @iwsdk/dev xr look-at --target Globe; npx @iwsdk/dev clock advance 1f
npx @iwsdk/dev page screenshot --output-file artifacts/shaken.png   # particles all through the globe
npx @iwsdk/dev xr set-gamepad-state --device controller-right --buttons '[{"index":1,"value":0}]'   # put it down
npx @iwsdk/dev clock advance 10s --until "Globe.airborne < 20 on 'Globe'" --trace "Globe.high on 'Globe'"
# stop.reason "condition" within ~4-8 s (most on the bed); trace end value 0 (none stuck at the top)
npx @iwsdk/dev clock advance 1f; npx @iwsdk/dev page screenshot --output-file artifacts/settled.png
```

## Audio

```ts
import { AudioSource, AudioUtils, PlaybackMode } from '@iwsdk/core';
entity.addComponent(AudioSource, { src: './audio/kick.mp3', positional: true, volume: 0.8, playbackMode: PlaybackMode.Restart });
AudioUtils.play(entity); // AudioUtils.stop(entity); AudioUtils.isPlaying(entity)
```

Files go in `public/audio/`. For synthesized sound (drums, beeps) fill an `AudioBuffer` once and start a new
`AudioBufferSourceNode` (through a `GainNode` into `ctx.destination`) for every hit; the Node runtime has no
`OscillatorNode`. Schedule a loop with a tempo on `ctx.currentTime` in `update()` (it follows app time), not
`setInterval`. The complete one-shot pad and tempo loop are in `references/api-reference.md` ("Synthesized sound").
Verify: `clock advance 1s --until "audio started"` after the input; `data.audio` lists each start.

## UIKitML panels and buttons

A panel is a `public/ui/<name>.uikitml` file registered in `src/assets` (`type: AssetType.UIKitML`) and placed in
the scene JSON (`content: { type: 'asset', asset: '<id>' }`, plus `RayInteractable` and `PokeInteractable`).

```ts
import { UIKitMLAsset } from '@iwsdk/core';
const panel = this.world.requireSceneObject<UIKitMLAsset>('hud-panel');   // the scene node id
const start = panel.requireElementById('start-button');                    // id="start-button" in the .uikitml
start.addEventListener('click', () => this.startGame());
panel.requireElementById('score').setProperties({ text: `Score ${score}` }); // update text or style
```

A panel created in code: `const panel = await world.assets.instantiate<UIKitMLAsset>('hud');
world.createTransformEntity(panel)`. The `iwsdk-ui` skill covers layout, fonts and verification; its
`references/panel-recipe.md` is a complete panel to start from. Size and place it so it reads and stays out of the way
(scale ≈ 0.1 × distance, body text ≥ 28 px, headings ≥ 36 px, beside the play area, facing the player); `npx @iwsdk/dev ui placement`
checks it.

## Environment and look (scene JSON)

The template's look is scene data in `public/scenes/main.iwsdk.scene.json`. Retheme it to fit the request:

```jsonc
"components": {
  "com.iwsdk.components.DomeGradient": { "sky": [0.05, 0.06, 0.15, 1], "equator": [0.2, 0.15, 0.3, 1],
    "ground": [0.08, 0.07, 0.1, 1], "elevationDeg": 24, "azimuthDeg": -31, "dither": true },   // the sky (RGBA 0-1)
  "com.iwsdk.components.IBLGradient": { "sky": [0.3, 0.3, 0.45, 1], "equator": [0.4, 0.35, 0.45, 1],
    "ground": [0.2, 0.2, 0.25, 1], "intensity": 0.2 }                                           // ambient reflections
},
"nodes": [
  { "id": "key-light", "components": { "DirectionalLight": { "color": [1, 0.9, 0.8, 1], "intensity": 2.3, "castShadow": true } } },
  { "id": "fill-light", "components": { "HemisphereLight": { "skyColor": [0.6, 0.6, 0.9, 1], "groundColor": [0.3, 0.3, 0.35, 1], "intensity": 0.8 } } }
]
```

- The floor node's `DomeFade` (`start`/`end` metres) blends the floor into the sky; `ContactShadow` nodes
  (`{"size": [0.8, 0.8]}`) give objects a soft grounding shadow; `environment.exposure` sets overall brightness.
- The studio floor and stage take a theme in `src/assets.ts`: `...studioEnvironmentAssets({ floorColor: '#1d2433',
  lineColor: '#3b4a66', stageColor: '#2a3142' })` (also `lineOpacity`, `inlayColor`, `floorSize`, `stageRadius`).
- Set dressing that fits the theme (a table under a snow globe, a lane for bowling, a desk for drum pads) is part of
  the request even when not spelled out. Build it from primitives in a `*.scene-asset` file or in code.
- Content that sits on a table fits the table: scale it so the outermost part (the widest orbit, the last pad) stays
  inside the table top, and rest objects on the surface (y = table height + half their size), not above it.

## A flat-page Enter XR button

```ts
const enter = panel.requireElementById('enter-xr');
enter.addEventListener('click', () => this.world.launchXR());
this.cleanupFuncs.push(this.world.visibilityState.subscribe((state) =>
  enter.setProperties({ display: state === VisibilityState.NonImmersive ? 'flex' : 'none' })));
```

Never put an "Exit to browser" button where the player aims in XR: a ray select on it ends the session.

## Verify

Every behaviour above is checked from the CLI on agent time: the `iwsdk-agent-time` skill (loop, conditions),
`iwsdk-ray` (point + select), `iwsdk-grab` (grab, carry, throw), `iwsdk-physics` (motion traces).
