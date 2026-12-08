Scene node example (a hoop 3 m away, rim at 2.2 m):

```json
{ "id": "hoop-goal", "transform": { "position": [0, 2.1, -3] },
  "components": { "SceneTag": { "tags": "goal_zone" },
                  "GoalZone": { "size": [0.4, 0.2, 0.4], "points": 2, "requireDownward": true } } }
```

Scoring awards points (with combo), plays `score`, emits `hit` (so hit-feedback bursts) and
sends the ball back to its rack. Pair with `thrower`.

Cups and buckets (cup pong, bucket toss): build them in code instead of authoring colliders.

```ts
import { createCupGoal } from './blocks/goal-zone/cup.js';
const cup = createCupGoal(world, new Vector3(0, 0.76, -2.4), { radius: 0.05, height: 0.12, points: 1 });
on('hit', ({ target }) => { if (target === cup.goal) cup.dispose(); }); // sunk cups disappear
```

Each cup has wall and floor colliders (balls rattle in, bounce off the rim) and a downward-only
GoalZone tagged `goal_zone`, so it satisfies the tag requirement. A ball scores once and goes back
to the rack.
