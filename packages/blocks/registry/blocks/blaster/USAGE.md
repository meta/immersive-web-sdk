```ts
import { configureBlaster, BlasterSystem } from './blocks/blaster/blaster.js';
configureBlaster({ color: 0xff4fd8, cooldown: 0.12, missOnEmptyShot: true, damage: 1, showModel: true });
```

Trigger / pinch fires from each controller ray; mouse click fires outside XR. Only fires while
`game.playing`, so between rounds the trigger still clicks UI. Test a shot without input:
`world.getSystem(BlasterSystem).fire(origin, direction, 'right')`.
