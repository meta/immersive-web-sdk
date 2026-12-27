---
name: iwsdk-physics
description: Add or repair IWSDK rigid-body simulation, collision shapes, forces, and physics-aware grabbing. Use for gravity, falling, collision, bouncing, kinematic motion, or physics tuning.
argument-hint: '(use the current request)'
---

# IWSDK Physics

Use the current request as the specification. Prefer the scaffold's project
manifest and native scene components over rebuilding physics in TypeScript.

## Implement the smallest complete physics path

1. Inspect `iwsdk.config.json`, the active scene, and only the source file that
   owns any requested custom behavior.
   Make the complete first config/asset/scene edit before starting the dev
   server. The contracts below are sufficient for the common path: do not call
   `scene capabilities`, CLI `--help`, search `node_modules`, or inspect
   generated declarations unless a concrete build/runtime error remains after
   that edit.
2. Set `world.features.physics` to `true`. The scaffold registers
   `PhysicsSystem`, `PhysicsBody`, `PhysicsShape`, and `PhysicsManipulation`; do
   not register them again unless the project deliberately replaced bootstrap.
3. Every colliding entity needs both `PhysicsBody` and `PhysicsShape`:

   - moving under simulation: `PhysicsBody.state: "DYNAMIC"`;
   - fixed floor or wall: `PhysicsBody.state: "STATIC"`;
   - code-driven moving platform: `PhysicsBody.state: "KINEMATIC"`.

4. Match shapes to visible geometry. Use `Sphere`, `Box`, or `Cylinder` with
   explicit dimensions for primitives. Use `ConvexHull` for a dynamic complex
   mesh and reserve `TriMesh` for static geometry.
5. Add only requested material tuning. Start with low restitution and moderate
   friction; avoid compensating for a missing collider with extreme damping.
6. For a throwable object, combine a dynamic body and shape with the requested
   grab component: `OneHandGrabbable` for a squeeze up close, or
   `DistanceGrabbable` with `RayInteractable` for the trigger ray. Use one per
   object; with both, only one of them works.
7. Apply a one-shot force or velocity through `PhysicsManipulation`. For a
   reset/teleport of an existing body, use `PhysicsSystem.setBodyTransform` so
   Havok and the render transform remain synchronized.

For simple primitive assets, import `Mesh`, `SphereGeometry`, `BoxGeometry`,
and `MeshStandardMaterial` from `@iwsdk/core`, construct parentless meshes, and
add those mesh values directly to the existing `defineAssets({...})` map. Keep
the render geometry and collider dimensions identical: a sphere of radius `r`
uses `PhysicsShape: { shape: "Sphere", dimensions: [r, 0, 0] }`; a box sized
`[w, h, d]` uses `{ shape: "Box", dimensions: [w, h, d] }`.

Read one bundled reference only when needed; do not read the complete set:

- exact component fields and dimensions: `references/component-reference.md`;
- implementation patterns: `references/workflows.md`;
- material or system tuning: `references/tuning-and-config.md`.

## Verify behavior, not just source

Run the production build once. Start the app once and inspect the named live
entities. For falling, collision, force, or kinematic behavior, pause before the
interesting transition, take a `before` snapshot, step a small fixed number of
frames, take an `after` snapshot, and diff them. Query the final transform and
physics state. Capture one final runtime image when spatial layout matters.

Use the documented CLI shape directly; do not call help to rediscover it:

```bash
npx @iwsdk/cli ecs pause --input-json '{}'
npx @iwsdk/cli ecs snapshot --input-json '{"label":"before"}'
npx @iwsdk/cli ecs step --input-json '{"count":8,"delta":0.016}'
npx @iwsdk/cli ecs snapshot --input-json '{"label":"after"}'
npx @iwsdk/cli ecs diff --input-json '{"from":"before","to":"after"}'
npx @iwsdk/cli ecs resume --input-json '{}'
```

On agent time (`--clock agent`) the `ecs pause|step|resume` calls answer
`clock_owns_time`. Advance instead, with the body's height traced:
`npx @iwsdk/cli clock advance 10s --until "speed 'ball' < 0.01 for 300ms" --until error --trace "Object3D.worldPosition[1] on 'ball'" --raw`,
then read `trace[0]` (`start`, `min`, `end`). The `iwsdk-agent-time` skill has
the loop, and `npx @iwsdk/cli clock --help-all` a grab-and-throw recipe.

If a gravity body has already settled by the time the bridge is ready, its
resting transform plus a zero-motion stepped diff is valid collision evidence.
Do not teleport the body solely to recreate the fall.

Use an options object when you need to select the execution mode or simulation rate. Worker execution is the default; `useWorker: false` runs the same physics runtime and protocol on the main thread for compatibility and diagnostics.

```jsonc
"physics": {
  "useWorker": true,
  "updateFrequency": 60,
  "interpolation": true
}
```

**Only enable physics when needed.** If no objects require dynamic simulation, omit it to avoid overhead.

For a newly composed test fixture, run `scene render-file` on the authored hero
view once and inspect at most that one image. After a valid, readable hero,
do not call `scene open`, `scene state`, or `scene screenshot`, and do not create
alternate editor views. Save the final live browser screenshot to a file but do
not read it back when the ECS measurements already prove the requested motion.

Pure rigid-body verification does not require entering XR. The authored `hero`
view is composition evidence, while the live browser camera can differ. Do not
temporarily edit `iwsdk.config.json`, restart the runtime, or render extra camera
angles solely to make a screenshot match the hero view. Save the live capture
directly with `npx @iwsdk/cli browser screenshot --output-file <path>` and let the
authored render cover deliberate framing.

Make at most one focused correction, then replay the same observation. Stop
when the requested bodies, collisions, and final state are evidenced. Resume
ECS time and leave the app in a stable state.

## Throw or roll (controller)

A dynamic physics body with a grabbable is held kinematically and released with
the hand's velocity, so a throw is a real grab, a swing, and a release in the
last frame of the swing. Do not fake it with `ecs set-component` (there is no
persistent `PhysicsManipulation`; it is a one-shot the app adds itself).

```bash
npx @iwsdk/cli xr enter && npx @iwsdk/cli clock advance 2s --until "xr presenting"
npx @iwsdk/cli xr set-transform --input-json '{"device":"controller-right","position":"ball"}'
npx @iwsdk/cli clock advance 1f
npx @iwsdk/cli xr set-gamepad-state --input-json '{"device":"controller-right","buttons":[{"index":1,"value":1}]}'
npx @iwsdk/cli clock advance 1s --until "enters Grabbed on 'ball'" --until error
npx @iwsdk/cli xr get-transform --input-json '{"device":"controller-right"}'   # the grab pose P (rig metres)
# swing from P toward where it should go and release (button 1 = squeeze) in the last frame:
# target = P + (0, 0.1, -0.5) throws forward and slightly up; P + (0, -0.2, -0.6) rolls low (bowling).
npx @iwsdk/cli xr animate-to --input-json '{"device":"controller-right","position":{"x":<Px>,"y":<Py+0.1>,"z":<Pz-0.5>},"duration":0.2,"buttons":[{"index":1,"value":0}]}'
npx @iwsdk/cli clock advance 6s --until "speed 'ball' < 0.05 for 500ms" --until error --trace "Object3D.worldPosition[2] on 'ball'"
```

Always compute the swing from the pose `get-transform` returned: a fixed position can lie behind the grab
point and throw backwards. -Z is forward for an unturned player. Read the trace
(`start`, `end`, `min`) for the distance travelled; then check what it hit
(`ecs query` on the pins, or `--trace` a pin). DistanceGrabbable uses the
trigger (button 0) instead of the squeeze. If the app respawns the ball, stop
on the landing (`--until "Object3D.worldPosition[1] < 0.3 on 'ball'"`).

## Score a frame (bowling, knock-downs)

Score a roll once, after the physics has settled, not on a phase change: count when the ball has stopped (or a few
seconds after release), from each pin's own pose. A pin is down when it is tilted (its up vector more than 30° from
vertical) or has left its spot (moved more than its radius from home). Never test its origin height: a pin's origin
is at its base, so a standing pin is already "low". Mark each pin you count, so a second roll does not count it again.

```ts
import { createSystem, Grabbed, Quaternion, Vector3 } from '@iwsdk/core';

export class FrameSystem extends createSystem({
  held: { required: [Ball, Grabbed] },
  balls: { required: [Ball] },
  pins: { required: [Pin] },
  game: { required: [Game] },
}) {
  // Pin: { home: Types.Vec3, counted: Types.Boolean }. Racking a pin sets `home` and clears `counted`.
  private q = new Quaternion();
  private up = new Vector3();
  private p = new Vector3();
  private last = new Vector3();
  private since = -1; // seconds since release, -1 while not rolling
  private still = 0;

  init(): void {
    this.cleanupFuncs.push(this.queries.held.subscribe('disqualify', () => (this.since = 0))); // released: the roll starts
  }

  update(delta: number): void {
    if (this.since < 0) return;
    this.since += delta;
    const ball = this.queries.balls.entities.values().next().value!;
    ball.object3D!.getWorldPosition(this.p);
    this.still = this.p.distanceTo(this.last) / delta < 0.05 ? this.still + delta : 0;
    this.last.copy(this.p);
    if (this.still < 0.5 && this.since < 6) return; // still rolling
    let down = 0;
    for (const pin of this.queries.pins.entities) {
      if (pin.getValue(Pin, 'counted')) continue; // fell in an earlier roll
      pin.object3D!.getWorldQuaternion(this.q);
      this.up.set(0, 1, 0).applyQuaternion(this.q);
      pin.object3D!.getWorldPosition(this.p);
      const home = pin.getVectorView(Pin, 'home'); // its spot when racked
      const moved = Math.hypot(this.p.x - home[0], this.p.z - home[2]);
      if (this.up.y < Math.cos(Math.PI / 6) || moved > 0.06) {
        pin.setValue(Pin, 'counted', true); // tipped > 30°, or knocked off its spot
        down++;
      }
    }
    const game = this.queries.game.entities.values().next().value!;
    game.setValue(Game, 'score', game.getValue(Game, 'score')! + down);
    game.setValue(Game, 'scored', true);
    this.since = -1;
  }
}
```

Put the pins within reach of an ordinary roll (4-6 m down the lane): the scripted throw above releases at about
3 m/s. Verify with the throw, then
`clock advance 10s --until "becomes Game.scored == true on 'Game'" --until error --trace "Game.score on 'Game'"`.
