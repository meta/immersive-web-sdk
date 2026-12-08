```ts
import { registerPrefab, configureWaves, spawn, despawn, addSpawnPointProvider, setSpawning } from './blocks/spawner/spawner.js';

registerPrefab('balloon', {
  create: ({ elapsed }) => makeBalloonMesh(),   // one Object3D per spawn; the block positions it
  setup: (entity) => entity.addComponent(Target, { points: 10, radius: 0.18, lifetime: 4 }),
  weight: 3,                                    // relative chance in a mixed wave
});
configureWaves({ prefabs: ['balloon', 'bomb'], interval: 1.2, minInterval: 0.45, rampPerSecond: 0.012, maxAlive: 6 });
```

Scene: tag one or more nodes `spawn_area`. Add `"SpawnArea": { "size": [4, 1.5, 0.5] }` for a
box region in the node's local space. Spawning runs only while the game is playing and clears
on every start/reset. `spawn(name?, point?)` spawns immediately, also outside a round.
Spawned entities carry `Spawned { prefab, age }`.
