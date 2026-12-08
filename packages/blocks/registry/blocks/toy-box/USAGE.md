```ts
import { registerToy, dispenseToy, resetToys, makeToy, setMaxToys, Resettable, makePart, rotatePart, removePart, allParts } from './blocks/toy-box/toy-box.js';

registerToy('crate', { create: () => crateMesh(), shape: PhysicsShapeType.Box, dimensions: [0.2, 0.2, 0.2], density: 0.6 });
dispenseToy('crate');   // at the toy_spawn-tagged node (spread a little so repeats do not stack)
dispenseToy('marble', new Vector3(x, y, z)); // exactly at a spot: a marble start, a chute, a launcher
makeToy(entity);        // turn any existing entity into a grabbable physics toy (and Resettable)
resetToys();            // remove dispensed toys and put every Resettable back
```

Enables `grabbing` and `physics`. Static surfaces (floor, table) need `PhysicsBody { "state": "STATIC" }`
plus `PhysicsShape`. Scene-authored props become toys by giving them `OneHandGrabbable`,
`PhysicsBody`, `PhysicsShape` and `Resettable`.

**Parts the player builds with** (ramps, track, funnels, walls, golf obstacles, domino bases): `makePart(entity,
{ shape, dimensions, grid, rotateAxis })`. The player grabs and moves the visible object, and an invisible static
collider follows it when it is let go (snapped to `grid`), so balls roll over the part where it now is.
`rotatePart(entity, 45)` turns it and its collider (a Rotate button on the panel; `rotateAxis: 'z'` for parts on an
upright board). `removePart(entity)`, `allParts()` for part limits and clearing a level. Do not give a part its own
`PhysicsBody`: a static body pins it in place and grabbing it does nothing.

```ts
const ramp = world.createTransformEntity(rampMesh());     // build parts from a tray button or a sample layout
makePart(ramp, { shape: PhysicsShapeType.Box, dimensions: [0.3, 0.02, 0.08], grid: 0.05, rotateAxis: 'z' });
ui.on('rotate', () => lastPart && rotatePart(lastPart, 45));
ui.on('drop', () => dispenseToy('marble', START.clone()));  // a real physics marble; a goal-zone cup detects it
```

**Pucks** (air hockey, shuffleboard, curling, pool): `makePuck(entity, { surfaceY, center })` gives a dynamic puck
that stays flat at `surfaceY` (no gravity, never hops onto a rail), caps its speed and nudges itself towards `center`
when it stalls against a rail. `resetPuck(entity, x, z)` after a goal. Rails and the playing surface are `makePart`
(with `grab: false`) or static bodies; mallets are held dynamic or kinematic bodies. Do not hand-build puck physics.

**Kicking and saving** (penalty kicks, football, volleyball serves, a keeper): `makeKickable(ball, { onKick, onSave })`
makes a dynamic ball that a real hand swing kicks off along the swing (1+ m/s), and a hand meeting a fast incoming
ball is a save (`onSave`, the ball bounces back softly). The computer's shot is `kickAt(ball, targetWorldPos, speed)`
(a ballistic arc that arrives at the target). Count goals with a `goal-zone`; reset the ball with `resetToys()` or
`PhysicsSystem.setBodyTransform(..., { resetVelocity: true })`. Never resolve shots by clicking a grid of zones.
