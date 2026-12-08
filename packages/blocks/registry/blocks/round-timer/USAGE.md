```ts
import { configureTimer, timeRemaining, addTime } from './blocks/round-timer/round-timer.js';

configureTimer(60);   // seconds per round; 0 = untimed (endless, e.g. lives-only)
addTime(5);           // bonus time
timeRemaining();
```

Ends the round with `game.end('time')`. Ticks during the last five seconds.

Rounds are **untimed until you call `configureTimer(seconds)`**: adding this block (for example as a
hud dependency) never puts a clock on a game that did not ask for one. Only call it when the
request has a time limit.
