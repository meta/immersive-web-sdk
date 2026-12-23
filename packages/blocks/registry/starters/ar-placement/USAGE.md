Turns a fresh scaffold into an AR placement app for products in your room. A see-through preview of the product rides on an `EnvironmentRaycastTarget` entity (right controller ray, hit-test) and the trigger places a copy there with `world.createTransformEntity` (floor-plane ring as the fallback without hit-test). Placed products are lit, `DepthOccludable` (real furniture hides them; the panel cycles Soft / Hard edges / Smooth / Off), anchored with `XRAnchor`, and `DistanceGrabbable` (MoveFromTarget) so holding the trigger on one slides it (the same press selects it for the panel). Panel: rotate, 6 color/variant swatches, place-in-front, occlusion mode, remove; the thumbstick rotates. Without depth sensing everything still works, the product just draws on top of passthrough. The product and variants live in `src/game.ts`.

# Level brief: ar-placement

Passthrough AR: the room is the level. Keep the scene minimal: the two lights (the product must
be lit) and a ShadowCatcher so the product grounds itself. The `placement-panel` node is the UI;
place it within reach, off to the side, facing the player. The product, its hit-test preview and
every placed copy are created in code.

Wall products and many placements: set `CONFIG.surface = 'wall'` for posters, notes, art or a
TV (the trigger places on detected walls, product +Z out of the wall; with no wall detected it
places at eye height in front of the viewer) and `CONFIG.multiple = true` to keep every placement
(sticky notes, stickers; Remove deletes the selected one, by default the newest).

Interactive products (tap a dinosaur for a fact, feed a fish, press a device): register `onTap(({ group, entity }) => ...)` from `src/on-tap.ts`. A quick trigger press on a placed product is a tap (the product snaps back), holding the trigger still slides it. For tappable sub-parts (trim one branch) set `CONFIG.grabToMove = false`, add `RayInteractable` (and `PokeInteractable`) to the parts, react to `Pressed`, and move the product with the panel buttons.
