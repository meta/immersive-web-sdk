```ts
import { configureHud } from './blocks/hud/hud.js';
configureHud({
  title: 'Balloon Pop',
  instructions: 'Pull the trigger to pop balloons. Avoid the black bombs!',
  result: (score, best, reason) => `Final score ${score}`,
  startLabel: 'Start', restartLabel: 'Play again',
  startHint: 'Or just shoot: your first shot starts the round.',
});
```

The first round starts on the player's first real action in XR (game-state: trigger, pinch, squeeze, a grab, a
throw; a press on the menu does not count) or on Start; the menu hides as soon as it starts and comes back with Play
again after the round. In XR, before the first round, the menu's result line shows `startHint` (name the game's own
first action; '' hides it). Games that must wait for Start call `game.startOnFirstAction(false)`.

Adds two scene nodes, `game-hud` and `game-menu` (with `RayInteractable`), plus their
UIKitML assets. Move, scale or restyle them; keep the node ids and element ids
(`hud-score`, `hud-time`, `hud-combo`, `hud-lives`, `hud-best`, `menu-title`, `menu-subtitle`,
`menu-result`, `menu-start`, `menu-start-label`, `menu-xr`). The menu hides during a round.
Time shows `-` when `configureTimer(0)`; lives show `-` unless `game.setLives(n)`.
Rename cells and fill them from the game when the request names its own readouts (battery, health, wave, delivered):
`configureHud({ labels: { time: 'BATTERY', lives: 'WAVE' }, values: { time: () => `${Math.round(battery)}%`, lives: () => `${wave}/3` } })`.
Keep only the rows the request names. Hide cells a game does not use: `configureHud({ cells: { time: false, combo: false } })`
(untimed throw games, puzzles); leftover TIME/COMBO cells read as template residue. TIME defaults to `'auto'`: shown
for a timed round (`configureTimer(seconds)`) or a game with lives (it counts survival time up), hidden otherwise.
Partial `cells` objects merge (`{ combo: false }` keeps TIME on auto).

The hud is opt-in for apps and starter-less builds: readouts such as strokes, par or lives belong on a `createPanel`
panel. A project that installs the hud must call `configureHud(...)` (`check` fails on an unconfigured hud, whose
SCORE/TIME/COMBO/BEST board and "Game" menu read as leftovers). Not using it after all:
`npx --no-install iwsdk-blocks remove hud` unregisters it and removes its `game-hud` and `game-menu` nodes (the menu
was also the Start button: start rounds with `game.autoStart()` or a button on your own panel).

Placement: `game-menu` sits below the play area (1.25 m ahead, 1 m high, tilted back 35 degrees) so it never hides the
targets before Start; `check` warns when it covers a `spawn_area`. When the hud follows a walking player, the menu comes
back in front when they walk away, and after a round also when they turn away; before the first round it stays put
while the player looks around (Muse round 2 castle archery: it jumped into the side, close-up and angle views).
