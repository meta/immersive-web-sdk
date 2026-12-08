# Level brief: browser-configurator

A small product stage seen first on a desktop screen through an orbit camera that circles the product (start view:
in front of the product, about 12 degrees above its centre, at a distance that fits it to roughly 60% of the view;
see src/mouselook.ts). Everything the player uses must be in that start view or on the screen-space panel. Keep the
product on its stand at the origin of the orbit, the `swatch-board` beside the stand and the material sample on the
stand next to the product, so they show in the start view. Nothing taller than the camera height may stand inside
the orbit ring (the start distance around the product), or the camera passes through it while orbiting. In XR the
player stands at the origin facing -Z: the product is 2.3 m ahead and the `configurator-panel` takes its world pose
to the right of it at eye height (0.6 m wide, scale 0.14).

Node contract (src/game.ts): `product-spot` (empty node at the top of the product's stand), `configurator-panel`
(ScreenSpace top right in the browser, world pose in XR), `swatch-board` (swatches are mounted on its "board-face"
child), `material-sample` (top level, PhysicsBody DYNAMIC + PhysicsShape + OneHandGrabbable + RayInteractable,
metadata `configurator.resetPose` = its start pose) and `click-sound` (AudioSource, positional false).

Physics and walking: the floor is a static TriMesh body with LocomotionEnvironment. Stands that the sample can land
on get their own top-level STATIC Box collider node (the plinth asset is two meshes that TriMesh cannot merge);
stands the player should not walk through get LocomotionEnvironment. Move a stand's collider with it, and the reset
pose with the sample.
