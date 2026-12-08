# room block

One call gives the app a themed, lit, walkable room. It builds the floor, walls, optional ceiling, trim, windows or panels, style props, lights and sky colour. The floor, walls (or the park fence) and solid fixtures block locomotion.

```ts
import { buildRoom, clearScaffold } from './blocks/room/room.js';

World.create(container, projectOptions).then((world) => {
  clearScaffold(world);                        // removes the studio floor, robot, welcome panel, plinths and decor
  const room = buildRoom(world, { style: 'shop', size: [10, 12], sign: 'BLOOM FLOWERS' });
  const p = room.randomFloorPoint(1);          // Vector3 on the floor, at least 1 m from the walls
  const w = room.wallPoint('back', 0.5, 1.6);  // { position, normal, rotationY } on the back wall
});
```

Options: `style` (required), `size: [width, depth]`, `height`, `ceiling`, `doorway: 'none' | 'front' | 'back'` (an open doorway leading to a short vestibule that ends in a closed door, so the player stays inside), `centre: [x, z]`, `playerStart: [x, z]`, `sign`, `floor` (the floor surface the request names, see below), `partitions` (interior walls with doorways that split the room into several rooms, see below), and `replaceSceneLights` (default true, which removes the scaffold's `key-light` and `fill-light`).

`floor: 'stone'` (v96) paves the room with the surface the request names instead of the style's own: stone, cobblestone,
wood, parquet, sand, marble, tile, grass, dirt, gravel, snow, ice, concrete, carpet, metal, brick, tatami, asphalt,
clay (words like 'cobbled' or 'wooden' work too). Use it whenever the request names the floor or a place whose floor is
understood (a castle courtyard is paved; Muse round 2 castle archery: "the floor is lawn rather than stone"). The
sandbox starter passes `CONFIG.floor` here.
The handle returns `entity`, `root`, `floor`, `walls`, `collider`, `bounds {minX,maxX,minZ,maxZ}`, `height`, `randomFloorPoint(margin?)`, `wallPoint(side, u, height)` and `dispose()`.
`front` is the +Z wall. The player starts 1.5 m inside it, facing the centre, and `bounds` are the inner wall faces.
The player capsule has a radius of 0.5 m, so walking stops about 0.5 m from a wall.

| style | look |
| --- | --- |
| shop | bright retail: pale tiles, white walls, coral band, shelving, counter |
| office | carpet tiles, city windows, desks with monitors, whiteboard, plants |
| club | dark glossy floor, glowing dance floor, neon strips, DJ booth, coloured lights |
| gym | rubber floor, mirror wall, blue lower walls, weight racks, tube lights |
| gallery | white walls, polished concrete, framed art under spot lights, bench |
| kitchen | checkerboard floor, subway tiles, counter, cabinets, fridge, pendants |
| garage | concrete, block walls, hazard band, roller door, wash-bay lines, drain, tyres |
| cafe | dark planks, brick, counter with menu board, tables, warm pendants |
| classroom | lino tiles, chalkboard, windows, clock, teacher desk |
| arena | maple court with lines, padded walls, trusses, scoreboard, hoop (20 x 28 m) |
| park | outdoor grass, blue sky, low fence that holds the player in, trees, benches |
| space | metal deck plates, panelled walls, cyan strips, starfield window, console |
| living | oak floor, striped wallpaper, rug, fireplace, sofa, lamp |
| seabed | underwater: rippled sand, a low rock rim that holds the player in, blue-green water haze (scene fog) on every side, light shafts from the surface, rocks, coral and kelp outside the rim. Use it for reefs, dives and wrecks; never the park, whose grass, trees and fence read as a park (Muse round 2 coral reef) |

`ROOM_STYLES` lists the styles and `roomInfo(style)` returns a one-line description.

## Recipes

- **Walk-around shop:** `buildRoom(world, { style: 'shop', doorway: 'front', sign: 'FLOWER SHOP' })`. Place products along the walls with `room.wallPoint('left', u, 0)` (step in along `normal`), or on the floor with `randomFloorPoint(1.2)`.
- **Music club:** `buildRoom(world, { style: 'club' })`. The dance floor is centred slightly towards the back. Put audio-reactive objects at `wallPoint('back', 0.5, 2.5)` or above the dance floor.
- **Car wash garage:** `buildRoom(world, { style: 'garage', size: [9, 12] })`. The yellow bay runs from the roller door (back wall) towards the player, so park the car at about `[0, room.bounds.minZ + 4]`.
- **A house or flat with several rooms:** `buildRoom(world, { style: 'living', size: [12, 10], partitions: [{ x: 0, doors: [-2.5, 2.5] }, { z: 0, doors: [-3, 3] }] })` makes four rooms joined by 1.2 m doorways; the walls block the player. Each partition is `{ x }` (a wall front to back at that x) or `{ z }` (left to right), with `doors` as positions along the wall from the room centre and an optional `doorWidth`.
- **Batting range:** `buildRoom(world, { style: 'park', size: [16, 30], playerStart: [0, 12] })`. The fence holds the player, and balls can fly over it. Spawn the pitcher at `[0, room.bounds.minZ + 4]`.
- **Spawn targets on walls:** `const { position, rotationY } = room.wallPoint('right', Math.random(), 1.5); mesh.position.copy(position); mesh.rotation.y = rotationY;`
- **Switch rooms:** call `room.dispose()` (this also removes its collision), then call `buildRoom` again.

Solid props that you add yourself do not block the player. To make one block, give it its own entity with `LocomotionEnvironment { type: 'static' }`.

`dark: true` (or a level 0..1) turns the room's lamps, glowing panels and sky light down for haunted houses, caves
and night scenes; light it with `held.flashlight` or your own lamps.
