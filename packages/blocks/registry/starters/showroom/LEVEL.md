# Level brief: showroom

Player starts at the origin facing -Z, inside a 12 x 12.5 m store (STORE in
src/scene-assets/store.scene-asset.ts). Locomotion is on.

Walkable geometry:
- `store-shell` (floor, walls, loft deck at 2.6 m, columns, glass balustrade):
  `LocomotionEnvironment { "type": "static" }`.
- Fixtures (plinths, tables, counter, shelving, lounge, loft console) also carry
  `LocomotionEnvironment {}` so the player walks around them.
- `lift`: `LocomotionEnvironment { "type": "kinematic" }` + `Elevator { deltaY, speed, dwell }`,
  docked at the loft edge (STORE.lift); keep the balustrade opening in line with it.

Products are top-level nodes (or children of other products, never of an environment
node) with `Product { name, price, blurb }`, `RayInteractable` and exactly one grab
component. Stand them on fixture tops (FIXTURE heights) or mark floating ones
`metadata["iwsdk.validation"].allowFloating`.

UI nodes: `store-guide` (low lectern in front of the start, clear of the lines to the
products), `locomotion-settings` and `product-card` (placed in code; leave them at
y = -50), `ui-click` (non-positional click sound). `store-radio` carries the positional
store music.
