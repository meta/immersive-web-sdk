Turns a fresh scaffold into a browser-first product configurator (`world.xr: false`): a desktop product viewer with
**orbit built in**. Left-drag anywhere that is not a button, swatch, panel or the sample (or drag one finger on a
touch screen) turns the view around the product with smooth damping; the mouse wheel, trackpad pinch and two-finger
pinch zoom between a min and max distance; R or the panel's Reset view button eases back to the start view; after
6 idle seconds the view turns slowly until the next input. A press that moves less than 5 px stays a click: it
presses the panel (3 styles with prices, 6 colours, Reset view, Reset sample, Enter VR) and the in-scene swatch
board, or picks up the physics material sample in the chosen colour. Every press glows and plays the click-sound
node's inline data-URI AudioSource. The panel is ScreenSpace in the browser (top right, always in view while you
orbit) and goes back to its world pose in XR. Reset sample drops the sample from the hand (GrabSystem.forceRelease)
and puts it back with PhysicsSystem.setBodyTransform at the pose stored in its scene node metadata
(`configurator.resetPose`). The product (a procedural lamp) and its styles live in `src/game.ts`; the camera in
`src/mouselook.ts`.

**Make it the requested product (round 9 cake designer kept these):** the material sample, the swatch board and the
Reset sample button are demo pieces. Delete the sample node and its button unless the request has a loose sample,
and give the panel a "Reset design" / "Start over" button that puts every choice (style, colour, extras, price)
back to the defaults.

Point the orbit at your product: nothing to do if the product is built in `createProduct()`. The orbit pivot is the
centre of that group's bounds and the start distance fits it so it fills about 60% of the view (min distance 1.8x
its radius, max 3x the start). To pin values, set `CONFIG.orbitTarget` (`[x, y, z]` world metres),
`CONFIG.orbitDistance`, `orbitMinDistance`, `orbitMaxDistance`; `orbitPitchDeg` (start height angle, default 12),
`orbitYawDeg` (0 = the product's +Z front) and `orbitAutoRotateDegPerSec` (0 turns auto-rotate off). Keep other
props out of the orbit ring (about 1.25 m around the lamp) or below the camera's height, or the camera passes
through them.

Walk-around showroom instead: `CONFIG.camera = 'walk'` gives WASD/arrows walking (locomotion browserControls),
right-drag (pointer lock) or background left-drag to look from eye height, and R to go back to the start. In orbit
mode the WASD bindings are switched off.

Headset (View in VR): set `world.xr` to `{ "mode": "vr", "offer": "none", "features": { "handTracking": true } }`.
The panel then shows Enter VR; in the session the headset drives the camera from the player origin (the orbit steps
aside) and the orbit resumes where it was on exit. The same scene works with controller rays, hand pinch grabs and
fingertip pokes. In the emulator, poke a swatch with `xr run-sequence` press plus
`approach: { distance: 0.08, normal: [0.26, 0.2, 0.94] }` (the board faces the player at an angle; without the normal
the hand stops in front of it).

Mouse grabs need `RayInteractable` next to `OneHandGrabbable` on the node: the canvas pointer only targets ray
interactables, and that is also how the orbit tells a press on a control from a press on the background.

Test hooks: `__iwsdkBlocks.configurator.camera()` (mode, yawDeg, pitchDeg, distance, goal, target, limits),
`.orbit(dx, dy)`, `.zoom(factor)`, `.resetView()`, `.state()`, `.setStyle(i)`, `.setColor(i)`, `.resetSample()`.
With Playwright, `page.mouse.down/move/up` on the background orbits and `page.mouse.wheel` zooms.
