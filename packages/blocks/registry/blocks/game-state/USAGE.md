```ts
import { game, GameState, Phase } from './blocks/game-state/game-state.js';
import { on } from './blocks/kit/events.js';

game.start(); game.end('time'); game.reset();
game.end('All 10 cups sunk!');              // the hud menu shows a custom reason as written
game.phase;   // 'ready' | 'playing' | 'over'
game.playing; game.elapsed;
game.setLives(3); game.loseLife();          // ends the game at 0
game.startOnFirstAction(false);             // the first round waits for Start (default: the first real action starts it)
game.autoStart();                           // no Start press: the first round begins at load
on('phase', ({ phase, previous, reason }) => { /* ... */ });
on('reset', () => { /* clear per-round state; fires on every start and reset */ });
```

The first round starts on the player's first real action in XR: a trigger pull or pinch, a squeeze, a grab, a throw
or a `pressable` press. A press on a menu or panel button does not count (Start starts the round itself), and nothing
starts before the XR session. The round's `reset` fires before that action is applied, so the first shot, throw or
switch counts in the round. The hud menu keeps its Start button (Play again after a round) and tells the player that
the first action starts the round. Later rounds start with Play again, Space or Enter. Never gate the game's actions
behind "Press Start first": the player who just acted has started the round.

`game.startOnFirstAction(false)` for games that must wait for a Start press: a match against an AI, rules the player
must read first, a setup step (placing the play area in mixed reality). `game.autoStart()` starts the first round at
load, for calm, endless or sandbox experiences the user expects to "just run" (bubble popping, a pet, a music toy);
never for timed rounds, whose clock would run before anyone plays.

Space/Enter starts in the browser. The runtime entity is named `game-state`.

Verify the loop without input simulation:
`npx @iwsdk/cli ecs query --component GameState` and
`npx @iwsdk/cli ecs set-component --entity <id> --component GameState --field phase --value playing`.
In the page console / `iwsdk browser run`: `__iwsdkGame.start()`.

`GameState.round` counts every start since the page loaded and never goes back to 1. For "three rounds, then a
result, then Play again" keep your own `roundOfWorkout` counter and set it back to 1 in the Play again / reset
handler (round 13 boxing, both builds: Play again jumped straight to round 3/3 with the old score).
