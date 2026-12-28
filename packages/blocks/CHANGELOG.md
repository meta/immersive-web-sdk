# @iwsdk/blocks

## 1.4.0

### Minor Changes

- 2b44cae: New projects have the starter's robot model in `public/models/`, and the showroom starter also has its plant, so they work
  offline, on the Node runtime and in a packaged headset app. The models are smaller versions: 44 kB for the robot, 69 kB for the
  plant. `--no-local-assets` loads the robot from the CDN as before; `--local-assets` is now the default. Existing projects do not
  change.
- 20376eb: IWSDK now runs on `perf3@0.187.4` instead of `super-three@0.185.0`. perf3 is a
  three.js r187 build with the same one-pass stereo rendering (multiview). Apps
  keep `WebGLRenderer`, so `onBeforeCompile` and `ShaderMaterial` work as before.
  `npx @iwsdk/cli upgrade` changes the `three` dependency and its override.

  Fixed in immersive sessions on Quest:
  - Materials with `transmission` draw. They used to stop the frame with an error.
  - three.js `BatchedMesh` draws.
  - Skinned meshes, `BatchedMesh` and other data stored in textures are no longer
    drawn one frame late.

  `bundle.legacy` builds include `WeakRef` and `FinalizationRegistry` for browsers
  without them, because the renderer now uses both.

  Check these when you upgrade:
  - Shaders that include or patch `cube_uv_reflection_fragment`, or call
    `textureCubeUV()`, stop compiling. three.js now keeps blurred environment maps
    in cube textures.
  - Lit materials look slightly different: diffuse light is a little lower.
  - Apps that copied the offline service worker need `three@0.187.0` in its
    `PINNED` pattern, or the Draco and KTX2 decoders are not cached.
  - super-three's own additions `xr.setPoseTarget()`, `xr.getCameraPose()`,
    `xr.addLayer()`, `xr.removeLayer()`, `xr.updateLayers()`, `xr.layersEnabled`
    and `renderer.setTexture2D()` are gone.
  - `EffectComposer` and full-screen passes no longer turn XR off while they draw.

  The upgrade guide has the details.

### Patch Changes

- c1a9efa: Every system in the starters now sits in a file that exports only systems and defines no components, so an edit to it can replace the running system without a page reload. App startup moved to `src/setup.ts` in the showroom, spatial-dashboard, ar-placement and browser-configurator starters, and ar-placement's `onTap()` to `src/on-tap.ts`.
- 240da9c: Starters and blocks can be hot reloaded at any moment. Their systems pick up from the current components, remove the objects, listeners and subscriptions they added, and no longer reset a running round, the desktop camera, placed products, an open settings panel or a moving lift. The panel block's `on()` and `onChange()` return an unsubscribe function, and `configureBlaster()` now also recolors the blasters already in the player's hands.
- fa47378: The `thrower` block's balls have one grab component. They also had `DistanceGrabbable`, which did nothing: an entity
  has one grab type. The physics guide for coding agents no longer combines the two, and imports Three.js classes from
  `@iwsdk/core`.
- 08d97e3: `vite build` and `iwsdk-blocks check` no longer fail with "Unknown component"
  on UIKitML files that use tags from the app's own `spatialUI.componentSets`.
  The build cannot load those definitions, so it warns with the tag names and
  still checks the rest of the file. Apps that pass no `componentSets` get the
  same error as before.

## 1.3.0

### Minor Changes

- 78ea412: Publish `@iwsdk/blocks`, the templates kit: ten starters, gameplay blocks, themes and a procedural asset library, the `iwsdk-blocks` CLI (`plan`, `use`, `add`, `check`, `verify`), and a library API (`plan`, `listStarters`, `applyStarter`) for `@iwsdk/create`.

## 1.3.0-rc.0

### Minor Changes

- 78ea412: Publish `@iwsdk/blocks`, the templates kit: ten starters, gameplay blocks, themes and a procedural asset library, the `iwsdk-blocks` CLI (`plan`, `use`, `add`, `check`, `verify`), and a library API (`plan`, `listStarters`, `applyStarter`) for `@iwsdk/create`.
