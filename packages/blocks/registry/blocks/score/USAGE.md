```ts
import { addScore, registerMiss, getScore, configureScore, Score } from './blocks/score/score.js';

configureScore({ comboStep: 5, maxMultiplier: 4, missBreaksCombo: true, popups: true, storageKey: 'my-game-best' });
addScore(10, hitPosition);   // multiplied by the combo multiplier; only counts while playing
registerMiss(position);      // breaks the combo
getScore();                  // { score, best, combo, multiplier, hits, misses }
```

`targets` calls `addScore` for you when a target is destroyed. Score resets on every
`game.start()`; best is saved to localStorage when the round ends.
