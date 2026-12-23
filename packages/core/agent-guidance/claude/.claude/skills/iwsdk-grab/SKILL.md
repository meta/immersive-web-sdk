---
name: iwsdk-grab
description: Use emulated XR controllers or hands to verify proximity grabbing for OneHandGrabbable and TwoHandsGrabbable objects. Use for pick up, move, release, or regression-test requests involving near-hand grab with the squeeze button or a hand pinch.
argument-hint: '(use the current request)'
---

# IWSDK Proximity Grab

Use this workflow only for `OneHandGrabbable` or `TwoHandsGrabbable`. A
`DistanceGrabbable` uses the ray/trigger path instead.

## Execute the requested path

1. Check XR session state and enter XR only when inactive.
2. Find the named live entity and query its components and transform. If it is
   absent, list nearby grabbable matches once and stop with the evidence.
3. Confirm it has `OneHandGrabbable` or `TwoHandsGrabbable`. Do not guess the
   interaction type from its name.
4. Animate the requested controller to the object. Default to the right
   controller only when the user did not choose a hand.
5. Press and hold squeeze/grip button index `1`:

   ```json
   {"device":"controller-right","buttons":[{"index":1,"value":1}]}
   ```

6. Query the entity for `Grabbed` or another requested observable state. If the
   grab did not qualify, make one focused correction to controller position and
   retry once.
7. If movement was requested, animate the held controller to the destination.
8. Release squeeze with index `1`, value `0`, then query the final transform or
   state. Move the controller away only when overlap would interfere with the
   result.

Do not use trigger index `0`, `xr select`, or teleport-style device mutation for
proximity grab. Do not edit source merely to make an existing named entity easier
to locate; report missing runtime identity when that is the actual defect.

## Hand pinch grab

When the user asks for hands or a pinch, grab with the emulated hand instead of
squeeze. This needs `grabbing.useHandPinchForGrab`, which is on unless the project
manifest sets it to `false`.
Switch input once, then grab and carry in one sequence, by the entity's name
from `xr list-targets`:

```bash
npx @iwsdk/cli xr set-input-mode --input-json '{"mode":"hand"}'
npx @iwsdk/cli xr run-sequence --input-json '{"device":"hand-right","steps":[{"target":"Requested Name","approach":{"distance":0.06},"pinch":{"value":1,"at":"arrival"}},{"position":{"x":0.3,"y":1,"z":-1.2},"depart":{"distance":0.08}}]}' --timeout 45000
```

While the hand holds something, a step `position` is where the object's base
goes. Query `Grabbed` while held, then let go and query the final transform:

```bash
npx @iwsdk/cli xr run-sequence --input-json '{"device":"hand-right","steps":[{"pinch":0,"duration":0.15}]}'
```

The sequence result lists the select events the application saw; a missing
`selectstart` means the pinch never reached the object.

## On agent time

If the session runs on agent time (`--clock agent`), inputs are queued and take
effect only when time moves. After each input, run
`npx @iwsdk/cli clock advance 1s --until "enters Grabbed on '<object>'" --until error --raw`
(or `--until "input last done"` after a `run-sequence`) and read its exit code
and report; see the `iwsdk-agent-time` skill.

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

## Hold a tool (mallet, racket, brush)

A tool that stays in the hand must follow the grip's position **and** rotation: parent it to the grip space instead
of copying a world position each frame (a copied position leaves the head pointing the same way while the hand
turns). Hit with the tool's head, only while it moves fast enough to count as a swing:

```ts
import { createSystem, Mesh, Vector3 } from '@iwsdk/core';
import { Mole } from './mole-component.js'; // your component

export class MalletSystem extends createSystem({ moles: { required: [Mole] } }) {
  private head = new Vector3();
  private last = new Vector3();
  private tip!: Mesh; // the mallet's striking end, a child of the mallet

  init(): void {
    const mallet = buildMallet(); // your Group: handle along -Z from the grip, a head named 'mallet-head'
    this.tip = mallet.getObjectByName('mallet-head') as Mesh;
    mallet.position.set(0, 0, -0.02); // offset in the grip's frame
    mallet.rotation.x = -Math.PI / 4;  // tilt the handle the way a hand holds it
    this.player.gripSpaces.right.add(mallet); // follows position and rotation
    this.tip.getWorldPosition(this.last); // no swing on the first frame
  }

  update(delta: number): void {
    this.tip.getWorldPosition(this.head);
    const speed = this.head.distanceTo(this.last) / Math.max(delta, 1e-3);
    this.last.copy(this.head);
    if (speed < 1.2) return; // m/s: a resting or slowly moving mallet hits nothing
    for (const mole of this.queries.moles.entities) {
      // world position of the mole's top; hit when the head is within its radius
    }
  }
}
```

Verify on agent time: enter XR, `xr animate-to` the right controller down through the target over ~0.15 s, then
`clock advance 1s --until "becomes Mole.up == false on 'Mole 1'" --until error`. A pose set with no motion must not
score.

## Evidence and stopping

Prefer measured ECS state over screenshots. Capture one runtime image only when
the user requested visual evidence or placement must be judged. Batch related
queries and avoid repeating session, hierarchy, or transform discovery after a
successful read.

When the request names an artifact path, save it directly with
`npx @iwsdk/cli browser screenshot --output-file <path>`. A screenshot returned only
to model context does not satisfy a requested file deliverable.

Stop once the requested grab/move/release path and final state are proven. Leave
the controller released and the XR session in the state the user requested.
