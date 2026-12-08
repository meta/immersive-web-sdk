# Level brief: media-room

A closed room (`room-shell`, carries `LocomotionEnvironment`) with the viewing seat at the origin
facing -Z. Keep the visitor's walkable floor inside the room-shell asset.

- `screen-layer`: group node for the XRQuadLayer (3.2 x 1.8 m), 5 cm in front of the screen frame on
  the front wall. Move the frame (ROOM.screen in src/scene-assets/room.scene-asset.ts) with it.
- `playlist-layer`: group node for the XRCylinderLayer. The cylinder is centred on the node and
  its arc sits `radius` (1.5 m) along the node's -Z, so keep the node at the seat and turn it
  (rotationDeg y) to aim the arc.
- `speaker-1..4`: speaker asset with `Speaker { track }`, `AudioSource` (playbackMode, cone),
  `RayInteractable`, `PokeInteractable`, facing the seat (+Z toward it). Keep them within a step of
  the seat so fingertips reach them after one step forward.
- `welcome-panel` (ScreenSpace in the browser, world space in XR) on the left, `remote-panel`
  by the right hand, low.

Composition layers are drawn over the whole 3D scene in XR, regardless of depth: nothing the
visitor needs to see or point at may sit between the seat and either layer.
