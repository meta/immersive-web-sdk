```ts
import { configureRoomSpawns } from './blocks/room-spawns/room-spawns.js';
configureRoomSpawns({ surfaces: ['wall'], offset: 0.06, wallHeight: [0.9, 1.8], fallbackAfter: 2.5, fallbackRadius: 1.8 });
```

AR projects only (`world.xr.mode: "ar"`). Enables `sceneUnderstanding` and plane/mesh detection.
Spawn points face out of the surface (+Z along the normal), so a prefab built facing +Z pokes
out of the wall. Without detected planes (browser, emulator, unscanned room) the spawner uses a
virtual ring in front of the player, which also satisfies the `spawn_area` requirement at
runtime; `iwsdk-blocks check` still wants one tagged node as a placeholder.
