```ts
import { configureFeedback, HitFeedbackSystem } from './blocks/hit-feedback/hit-feedback.js';
configureFeedback({ particles: 28, color: null /* = target color */, sound: true, haptics: true });
world.getSystem(HitFeedbackSystem)?.burst(position, new Color(0x66ccff));   // custom bursts
```

Reacts to `hit`, `miss` and `spawn` events automatically. No assets needed.
