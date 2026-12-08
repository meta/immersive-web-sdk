Sandbox: `src/game.ts` builds a room (`CONFIG.room`), a panel with a score stat, Start/Reset and a status line,
a ROUND section and a demo star. Replace the EXPERIENCE section; keep `buildRoom`, the panel (edit its rows)
and, for games, the ROUND helpers: call `scored(points, at, label)` or `missed(at)` once per try (throw, swing,
shot); after `CONFIG.tries` the round ends with a summary and best score, and the next try starts a new round.
Apps, sims and tools: set `CONFIG.tries = 0` (hides the counter) and drop the round calls.

- No Start gate: the player's first real action in XR (trigger, pinch, squeeze, a grab, a `pressable` press; not a
  panel button) starts the round through `onFirstAction`, and so does the first `scored()`/`missed()`. Start your own
  clocks and timers in `startRound` (`roundSeconds()`), never at load, and never answer an action with "Press Start
  first" (Muse round 2: escape-room timers read 0:00 and actions were ignored until the tour found Start).
- The player starts 1.5 m inside the front (+Z) wall facing -Z (`room.bounds`); put the main activity 1-3 m ahead.
- Spawn on the floor with `room.randomFloorPoint(margin)`, on walls with `room.wallPoint(side, u, height)`.
- Objects you add with `world.createTransformEntity(object)` render and can take components
  (`OneHandGrabbable` + kit `HeldPhysicsSystem` for grab-and-throw). Things the player presses (buttons, switches,
  pads, a bell, the demo star) are `pressable(world, obj, { name, onPress })` from blocks/held.
- Everything a request names should be visible from the start position; label things with a `createPanel`.
- Every action needs visible feedback: `fx.burst` on hits, `fx.celebrate` on wins, `fx.stream` for sprays.
