# @iwsdk/create

## 1.4.0

### Minor Changes

- 2b44cae: New projects have the starter's robot model in `public/models/`, and the showroom starter also has its plant, so they work
  offline, on the Node runtime and in a packaged headset app. The models are smaller versions: 44 kB for the robot, 69 kB for the
  plant. `--no-local-assets` loads the robot from the CDN as before; `--local-assets` is now the default. Existing projects do not
  change.
- 29e7ef7: `create --metavr-native` installs `@iwer/native-metavr` 2.11.0, the new package with the APK packer and the `iwer-native` command. Before, it
  installed `@iwer/native` 2.9.2. Scripts and the `native` section of `iwsdk.config.json` stay the same. To move an existing project, run
  `npm uninstall @iwer/native`, then `npm install --save-dev --save-exact @iwer/native-metavr`.
- d51df92: `create --template studio` starts from a lit, empty studio instead of the demo stations. `--title <text>` adds a small
  title panel, and `--local-assets` serves the stock model from `public/` instead of the CDN.
- e8ef871: Edit a system while the app runs. With `"dev": { "hotSystems": true }` in `iwsdk.config.json`, saving a source file
  whose exports are all systems replaces those systems in the running app: entities, components, physics and the XR
  session stay as they are. App code does not change. Every other edit reloads the page, as before, and so does an edit
  that cannot be applied in place. If the new version of a system fails to start, the previous one keeps running.

  New projects turn it on. Existing projects keep page reloads until they add the setting. Before you turn it on, run
  `iwsdk ecs check-reload`: it rebuilds each system and reports state that is not in components, and listeners,
  objects and GPU resources that `destroy` leaves behind. It exits with 1 when it finds a problem, so
  a script can use it. It compares one moment, so it does not notice a private field that only matters to later frames.
  Development only.

  `world.unregisterSystem` now ends the query subscriptions the system made. Before, its handlers kept running.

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

- fa47378: The `thrower` block's balls have one grab component. They also had `DistanceGrabbable`, which did nothing: an entity
  has one grab type. The physics guide for coding agents no longer combines the two, and imports Three.js classes from
  `@iwsdk/core`.
- 845d6fc: The panel guide for coding agents has a button whose label is large enough to read in a headset.
- fd43aa0: Agent guidance and docs teach rebuildable systems: do anything in Three.js, as long as the system can rebuild it from
  components. Examples that subscribed to queries without a cleanup now have one.
- Updated dependencies [c1a9efa]
- Updated dependencies [240da9c]
- Updated dependencies [2b44cae]
- Updated dependencies [fa47378]
- Updated dependencies [20376eb]
- Updated dependencies [08d97e3]
  - @iwsdk/blocks@1.4.0

## 1.3.0

### Minor Changes

- ba90c3d: New projects can start as an `@iwsdk/blocks` starter.
  `npx @iwsdk/create@latest <dir> --yes --plan "<request>"` picks the starter that
  fits the request, and `--starter <id>` names one. Create writes the base, applies
  the starter and then installs once, so nothing is scaffolded and then replaced.
  The starter sets the target: a `--target` that disagrees is ignored, with a
  warning. When `--plan` finds no starter, Create scaffolds the usual starting
  point from `--target` and the feature flags.

  Both flags also add `@iwsdk/blocks` (the same version as Create) and its
  `iwsdk-blocks` agent skill. `npm run build` runs `iwsdk-blocks check` first.
  `--plan` records the request in `iwsdk.plan.json`. Both flags are refused when
  adding IWSDK to an existing project; Create prints the
  `npm install -D @iwsdk/blocks` and `npx iwsdk-blocks use <starter>` steps instead.

### Patch Changes

- a22878d: New projects installed with pnpm load the scene editor and the app in the dev
  server. Create now writes `nodeLinker: hoisted` to `pnpm-workspace.yaml`:
  pnpm's default layout hid packages the dev server's pages import, so the editor
  failed to load and every `iwsdk ecs` and `iwsdk xr` command answered
  `target_unavailable`. For an existing pnpm project, add that line yourself,
  delete `node_modules` and run `pnpm install`.
- Updated dependencies [78ea412]
  - @iwsdk/blocks@1.3.0

## 1.3.0-rc.0

### Minor Changes

- New projects can start as an `@iwsdk/blocks` starter.
  `npx @iwsdk/create@latest <dir> --yes --plan "<request>"` picks the starter that
  fits the request, and `--starter <id>` names one. Create writes the base, applies
  the starter and then installs once, so nothing is scaffolded and then replaced.
  The starter sets the target: a `--target` that disagrees is ignored, with a
  warning. When `--plan` finds no starter, Create scaffolds the usual starting
  point from `--target` and the feature flags.

  Both flags also add `@iwsdk/blocks` (the same version as Create) and its
  `iwsdk-blocks` agent skill. `npm run build` runs `iwsdk-blocks check` first.
  `--plan` records the request in `iwsdk.plan.json`. Both flags are refused when
  adding IWSDK to an existing project; Create prints the
  `npm install -D @iwsdk/blocks` and `npx iwsdk-blocks use <starter>` steps instead.

### Patch Changes

- Updated dependencies [78ea412]
  - @iwsdk/blocks@1.3.0-rc.0

## 1.2.0

### Minor Changes

- ee00260: Ship coding-agent guidance with `@iwsdk/core` and add `iwsdk agents sync`. The AGENTS.md block, skills, rules, and code-review subagent that new apps receive now come from `@iwsdk/core`, stamped with the release and a content hash. `npx @iwsdk/cli@latest agents sync` installs or refreshes them from the installed `@iwsdk/core`, so upgrading IWSDK can also upgrade the guidance: unedited files are replaced, retired IWSDK skills are removed, and edited files are reported and left alone (`--force` replaces them). An existing `AGENTS.md` keeps its text and gains a managed block. Guidance from earlier releases is recognized and upgraded. `iwsdk agents check` reports drift for CI, and `iwsdk adapter sync` now runs the guidance sync too.
- 13f1046: `@iwsdk/create` now adds IWSDK to an existing project instead of scaffolding over it. When the target already has a `package.json`, Create checks everything before writing and never overwrites a file, even with `--force`. A project on a Vite major the plugin does not support yet, or with an invalid `package.json`, is refused with nothing changed, and `--canary` is refused. Otherwise Create adds a minimal skeleton in its own `src/iwsdk/` folder (world entry, empty asset and component manifests) plus `iwsdk.config.json` and an empty scene. It merges `package.json` in its own formatting: versions are only raised, `workspace:`/`file:`/`catalog:` specs are kept, and scripts are kept, with `iwsdk:dev` added when `dev` is taken. Overrides go where the package manager reads them (npm and bun `overrides`, yarn `resolutions`, `pnpm-workspace.yaml`). `iwsdkDev()` is added to the Vite config when its top-level `plugins` array is unambiguous. Dependencies install with the package manager found from the nearest lockfile, and coding-agent guidance is installed while an existing `AGENTS.md` keeps its text. Create prints what it kept and the steps left to finish, even when the install fails. Previously `create . --force` replaced the project's `package.json`, `index.html`, Vite config, and entry file. `@iwsdk/cli` exports the guidance sync as `@iwsdk/cli/agent-guidance`.
- 3b1df8b: Native target for Meta Quest: `iwsdk.config.json` accepts a top-level `native` section (validated by the manifest validator, the JSON schema and the types) that `@iwer/native` reads to package the app as an APK. `@iwsdk/vite-plugin-dev` leaves the IWER emulator out of `vite build --mode metavr` (or `IWSDK_BUILD_TARGET=metavr`) whatever `dev.emulator.injectOnBuild` says, and keeps the `native` section out of the browser bundle. `npm create @iwsdk@latest -- --metavr-native` (VR starter) adds `@iwer/native`, a `native` section and a `build:metavr` script (`vite build --mode metavr && iwer-native pack`).

### Patch Changes

- fd13b90: Adding IWSDK to an existing project now works when its `package.json` doesn't declare `"type": "module"`, which includes projects made with `npm init -y`: the new Vite config is written as `vite.config.mjs`/`.mts`. A Vite config that Vite loads as CommonJS is left alone, with renaming it to `.mjs`/`.mts` listed as a step, also when it already imports the IWSDK plugin (as the configs that 1.2.0-rc.0 wrote do). With several Vite configs, Create edits none and names the one Vite loads. Adoption also leaves locomotion off unless you ask for it (`--locomotion`, or Yes in the customize prompt, which now starts at No), because the scene it writes has no floor and the player would fall; the report says so, and lists the floor when an existing `iwsdk.config.json` turns locomotion on over a scene without `LocomotionEnvironment`. Requests for the same release no longer print "newer than this release", and a dist-tag such as `latest` is reported as one.
- 6b621c9: The starters' Welcome Panel hides its "Exit to Browser" button when the app runs in a native APK (`IWERNative` user agent), where ending the session only made the runtime start a new one at once.
- c93bb53: Controller and hand models can load from the app itself: `world.input.profilesPath` (in `iwsdk.config.json` or `World.create` options; `setInputProfilesPath()` in `@iwsdk/xr-input`) sets the base URL, laid out like `@webxr-input-profiles/assets/dist/profiles`, and a model missing there still loads from jsDelivr. `--metavr-native` starters now bundle the Touch Plus (Quest 3/3S), Touch Pro and Quest 2 controller models and the hand model in `public/input-profiles` and the robot in `public/example-assets` (through `.env.metavr`), and leave `native.network.allow` empty, so the APK runs offline and does not ask for the INTERNET permission. Adopting an existing project with `--metavr-native` adds the models and explains both choices.
- f3cb0a4: The emulator dependencies (`iwer`, `@iwer/sem`, `@iwer/devui`) move to ^2.9.2, and `--metavr-native` projects pin `@iwer/native` 2.9.2. 2.9.1 brings the native runtime and packer fixes from the Quest device matrix (`pack` and `compat` flag `/@fs/` URLs, depth and haptics fixes, a calmer performance-level manager, the Horizon OS SDK manifest entry); 2.9.2 restores the bundled template that 2.9.1's packer could not find. In the emulator, `session.depthUsage` and `session.depthDataFormat` now throw on sessions without 'depth-sensing', as the spec says; IWSDK reads them only when the feature is enabled.
- d9e95e9: `--metavr-native` also works with `--target ar` (the native runtime runs immersive-ar over passthrough), prints the native build, install and run commands with the next steps, and, when it adds IWSDK to an existing project, adds `dist-metavr/` to `.gitignore` and names the `native` section to add to an `iwsdk.config.json` it keeps.
- eb090e5: The generated `iwsdk-dev` skill gains a headless-rendering reference: headless managed sessions render on demand, screenshots draw a fresh frame themselves, `ecs pause` / `ecs step` / `browser screenshot` and `browser filmstrip` capture exact simulation frames, the runtime-only `RuntimeSettings` component switches the render mode live, and `browser profile` (not headless frame rates) is the way to judge performance.
- 5983426: New projects pin sharp 0.35.5 (in the `package.json` and `pnpm-workspace.yaml` overrides) instead of 0.35.4, which has a high-severity advisory (GHSA-wq5f-xc86-pv6w, fixed in 0.35.5). `@iwsdk/vite-plugin-dev` requires sharp ^0.35.5. Existing projects keep their own override; change it to 0.35.5 to get the fix.
- fc78d15: The VR and AR starters' welcome panel is now `PokeInteractable` as well as `RayInteractable`, so a fingertip press on its buttons (Exit to browser) works with hand tracking. Before, only a controller ray or a pinch ray could press them, although the generated guidance tells agents to give every panel both components.

## 1.2.0-rc.2

### Minor Changes

- 250a9ad: Native target for Meta Quest: `iwsdk.config.json` accepts a top-level `native` section (validated by the manifest validator, the JSON schema and the types) that `@iwer/native` reads to package the app as an APK. `@iwsdk/vite-plugin-dev` leaves the IWER emulator out of `vite build --mode metavr` (or `IWSDK_BUILD_TARGET=metavr`) whatever `dev.emulator.injectOnBuild` says, and keeps the `native` section out of the browser bundle. `npm create @iwsdk@latest -- --metavr-native` (VR starter) adds `@iwer/native`, a `native` section and a `build:metavr` script (`vite build --mode metavr && iwer-native pack`).

### Patch Changes

- 20c1f60: `--metavr-native` also works with `--target ar` (the native runtime runs immersive-ar over passthrough), prints the native build, install and run commands with the next steps, and, when it adds IWSDK to an existing project, adds `dist-metavr/` to `.gitignore` and names the `native` section to add to an `iwsdk.config.json` it keeps.
- 2938382: New projects pin sharp 0.35.5 (in the `package.json` and `pnpm-workspace.yaml` overrides) instead of 0.35.4, which has a high-severity advisory (GHSA-wq5f-xc86-pv6w, fixed in 0.35.5). `@iwsdk/vite-plugin-dev` requires sharp ^0.35.5. Existing projects keep their own override; change it to 0.35.5 to get the fix.
- 8386b74: The VR and AR starters' welcome panel is now `PokeInteractable` as well as `RayInteractable`, so a fingertip press on its buttons (Exit to browser) works with hand tracking. Before, only a controller ray or a pinch ray could press them, although the generated guidance tells agents to give every panel both components.

## 1.2.0-rc.1

### Patch Changes

- fd13b90: Adding IWSDK to an existing project now works when its `package.json` doesn't declare `"type": "module"`, which includes projects made with `npm init -y`: the new Vite config is written as `vite.config.mjs`/`.mts`. A Vite config that Vite loads as CommonJS is left alone, with renaming it to `.mjs`/`.mts` listed as a step, also when it already imports the IWSDK plugin (as the configs that 1.2.0-rc.0 wrote do). With several Vite configs, Create edits none and names the one Vite loads. Adoption also leaves locomotion off unless you ask for it (`--locomotion`, or Yes in the customize prompt, which now starts at No), because the scene it writes has no floor and the player would fall; the report says so, and lists the floor when an existing `iwsdk.config.json` turns locomotion on over a scene without `LocomotionEnvironment`. Requests for the same release no longer print "newer than this release", and a dist-tag such as `latest` is reported as one.

## 1.2.0-rc.0

### Minor Changes

- ee00260: Ship coding-agent guidance with `@iwsdk/core` and add `iwsdk agents sync`. The AGENTS.md block, skills, rules, and code-review subagent that new apps receive now come from `@iwsdk/core`, stamped with the release and a content hash. `npx @iwsdk/cli@latest agents sync` installs or refreshes them from the installed `@iwsdk/core`, so upgrading IWSDK can also upgrade the guidance: unedited files are replaced, retired IWSDK skills are removed, and edited files are reported and left alone (`--force` replaces them). An existing `AGENTS.md` keeps its text and gains a managed block. Guidance from earlier releases is recognized and upgraded. `iwsdk agents check` reports drift for CI, and `iwsdk adapter sync` now runs the guidance sync too.
- 13f1046: `@iwsdk/create` now adds IWSDK to an existing project instead of scaffolding over it. When the target already has a `package.json`, Create checks everything before writing and never overwrites a file, even with `--force`. A project on a Vite major the plugin does not support yet, or with an invalid `package.json`, is refused with nothing changed, and `--canary` is refused. Otherwise Create adds a minimal skeleton in its own `src/iwsdk/` folder (world entry, empty asset and component manifests) plus `iwsdk.config.json` and an empty scene. It merges `package.json` in its own formatting: versions are only raised, `workspace:`/`file:`/`catalog:` specs are kept, and scripts are kept, with `iwsdk:dev` added when `dev` is taken. Overrides go where the package manager reads them (npm and bun `overrides`, yarn `resolutions`, `pnpm-workspace.yaml`). `iwsdkDev()` is added to the Vite config when its top-level `plugins` array is unambiguous. Dependencies install with the package manager found from the nearest lockfile, and coding-agent guidance is installed while an existing `AGENTS.md` keeps its text. Create prints what it kept and the steps left to finish, even when the install fails. Previously `create . --force` replaced the project's `package.json`, `index.html`, Vite config, and entry file. `@iwsdk/cli` exports the guidance sync as `@iwsdk/cli/agent-guidance`.

### Patch Changes

- eb090e5: The generated `iwsdk-dev` skill gains a headless-rendering reference: headless managed sessions render on demand, screenshots draw a fresh frame themselves, `ecs pause` / `ecs step` / `browser screenshot` and `browser filmstrip` capture exact simulation frames, the runtime-only `RuntimeSettings` component switches the render mode live, and `browser profile` (not headless frame rates) is the way to judge performance.

## 1.1.0

### Minor Changes

- 3c6c2f3: The emulator now uses IWER 2.6.0's built-in GLTS rooms as its environments: `dev.emulator.environment` accepts `sunlit_living_room` (the new default for AR projects), `home_office`, `conference_room`, `open_office`, `kitchen`, `bedroom`, `music_studio` and `open_studio`, and the DevUI environment menu lists only these rooms. The legacy capture rooms are no longer offered; configurations that still name one get a deprecation warning and load its replacement (`living_room` → `sunlit_living_room`, `meeting_room` → `conference_room`, `music_room` → `music_studio`, `office_large` → `open_office`, `office_small` → `home_office`). The emulator runtime is now code-split: the room you pick and the GLTS runtime load on demand, and the capture data is no longer shipped.
- a1ab306: Agents and scripts can now drive the emulator's hands the way a person moves them, so an app's real poke, pinch and grab code reacts. The emulator moves to IWER 2.7.0, and its hand tools are new MCP tools and `iwsdk xr` commands: `xr_run_sequence` (`xr run-sequence`) runs a whole interaction in one call (press a button with the index fingertip, pinch-grab an object, carry it, set it down, gesture), with `xr_cancel_sequence` and `xr_list_targets`; `xr_set_hand_pose`, `xr_get_hand_state` and `xr_microgesture` shape, read and gesture a hand. `xr_set_transform` and `xr_animate_to` also place a hand by a point on it (`anchor`) and orient it by direction or `"auto"`, `xr_set_select_value` ramps over `duration`, and `xr_set_device_state` takes each hand's `poseId` and `pinchValue`. The schemas mirror IWER's, and a misspelt key inside a union now names that key instead of reporting "a supported shape". Hand sequences get a 40 s command timeout, and the default timeout of a pose fade, select ramp or animation grows by its `duration`.

  Sequence steps name their targets: IWSDK registers a target resolver with the emulator that finds interactable entities by name (`Map Pin 1`), the UIKitML element IDs inside them (`counter-button`), scene node IDs and UUIDs, and reports surface points, normals and boxes relative to the XR origin (`MCPRuntime.targetResolver`, `SceneTargetResolver`). The generated agent skills include hand recipes for pressing UI and pinch-grabbing.

- fcf7825: Move to Three.js r185 (`super-three@0.185.0`, `@types/three` 0.185). Apps pin the same version: update `three` and its override to `npm:super-three@0.185.0` (new projects from `@iwsdk/create` get it). The r185 changes are handled so apps see no warnings or visual changes: scene `shadowMapType: 'pcf-soft'` uses `PCFShadowMap` (soft since r182, which deprecated `PCFSoftShadowMap`), the render loop uses `Timer` instead of the deprecated `Clock`, the `room` IBL keeps its lighting, controller and hand visuals compile with r183+'s vec4 vertex colors (and still with older Three.js for `@iwsdk/xr-input`), and production builds no longer bundle the unused Draco and Basis decoders that r185's loaders reference.

### Patch Changes

- 5d15732: Redesign the starter scene for the VR, AR, and Desktop 3D targets as a clay studio with three numbered stations under a dark welcome panel: dark pieces you can grab, the robot you select, and a ring you can spin in place, each on a plinth with a short label. VR and Desktop 3D set the stations on a lattice floor under a soft gradient sky, with a marble sculpture, a sideboard, and a floor lamp in the background; AR keeps passthrough visible and grounds the stations with soft shadows. The desk environment model, the plant, and the WebXR banner are gone from the scene and the asset catalog. The sky, the floor's fade into it, the contact shadows and the AR shadow floor use the built-in `DomeGradient` (tilted and dithered), `DomeFade`, `ContactShadow` and `ShadowCatcher` components, so they are edited in the scene and the editor rather than in code. The props are built in code in `src/scene-assets/studio.scene-asset.ts` and the background furniture in `src/scene-assets/decor.scene-asset.ts` (`.js` in JavaScript projects), with no DOM access, so they add no model downloads. The bundled compose-scene skill gains `references/environment-recipes.md` with the studio, a default sky and AR passthrough setups. Projects now prefer the dark Horizon color scheme, and every target's desktop view frames the scene head-on from 1 m behind the origin.
- 7a92e16: New `DomeFade` node component (`{ start, end }`, meters) fades a node's meshes into the level's `DomeGradient` sky with horizontal distance from the node's origin, so a floor has no visible edge. Each faded pixel samples the live sky from the camera, so dome edits (colors, tilt, dither) reach it without a recompile. It patches per-node copies of MeshBasic, Lambert, Phong, Standard, Physical and Toon materials (sources are never changed or disposed), skips and counts other materials, does nothing without a visible `DomeGradient`, and hides the faded meshes, not child nodes, with the sky during AR passthrough. `scene_get_render_stats` reports each fade in `sceneEnvironment.domeFades` with its `inactiveReason`. Scene validation rejects a `DomeFade` whose `start` is not less than its `end`, and the editor viewport renders `DomeFade` the same way the runtime does. The generated agent guidance, the reviewer agent and the CLI's `AGENTS.md` point hand-built sky fades at `DomeFade`.
- 96b451a: `DomeGradient` gains `elevationDeg` and `azimuthDeg`, which tilt the sky pole away from straight up (azimuth uses a scene node's Y rotation convention, so 90 faces -X), and `dither`, which adds ±0.5/255 screen noise against banding. The defaults render exactly as before. `DomeGradient` and `IBLGradient` now apply edits on the next frame without `_needsUpdate` (setting it still forces a refresh; `DomeTexture` and `IBLTexture` still need it), their fields carry labels, help and limits, and `intensity: 0` now means off instead of 1 (negative values fail validation). `IBLGradient` applies `intensity` once, as `scene.environmentIntensity`; 1.0.x applied it twice, so square any 1.0.x value other than 1 to keep its look (`0.45` becomes `0.2025`). Switching between `DomeTexture` and `DomeGradient`, or between `IBLTexture` and `IBLGradient`, no longer leaves a stale dome, background, IBL rotation or intensity behind, and removing the IBL source resets `environmentIntensity`. `scene_get_render_stats` now reports gradient and texture skies (`dome-gradient`, `dome-texture`) and image-based lighting (`ibl-gradient`, `ibl-texture`) instead of `null`. Scenes that use the new fields need `@iwsdk/core` 1.1.0. The generated agent guidance and the CLI's `AGENTS.md` now ask for `_needsUpdate` only on `DomeTexture` and `IBLTexture`.
- 08250e6: `GrabSystem`'s `useHandPinchForGrab` option now takes effect. Hand pinch grabs `OneHandGrabbable` and `TwoHandsGrabbable` objects by default, as it already did on Quest and in IWER while the option was ignored, and `grabbing: { useHandPinchForGrab: false }` now turns it off. Pinch-to-grab also works on hand input sources that expose no Gamepad. The new `XRInputManager.getSelectState(handedness)` returns this frame's select edges for either kind of source. The generated agent guidance now describes the actual default.
- 0251c03: Add `ContactShadow` and `ShadowCatcher`, node components that ground content without hand-built shadow meshes. `ContactShadow` draws a soft round blob under its node (`size`, `opacity`, `color`, `height`); `ShadowCatcher` is an invisible floor that shows only the shadows it receives, for AR passthrough (`size`, `opacity`, `color`; it needs `environment.shadows` and a light with `castShadow`). The new `GroundShadowSystem` builds their meshes, which move and scale with the node, never cast shadows or take ray, grab or touch pointer hits, and stay visible in AR. Meshes marked runtime-only, as both are, are left out of auto-detected physics shapes, locomotion collision, gaze target bounds and `entity.dispose()`. The editor viewport renders both, and its selection and framing bounds, geometry lens and preview ghosting leave them out, as do the framing bounds and asset mesh counts in `scene_get_render_stats`, the emulator's hand targets and the grab setup warning. Render stats count them in `sceneEnvironment.groundShadows`, and scene validation rejects a `size` that is not positive. Scenes that use the components need @iwsdk/core 1.1.0. The generated agent guidance points to them instead of canvas blob cards and `ShadowMaterial` planes.

## 1.1.0-rc.2

### Minor Changes

- a1ab306: Agents and scripts can now drive the emulator's hands the way a person moves them, so an app's real poke, pinch and grab code reacts. The emulator moves to IWER 2.7.0, and its hand tools are new MCP tools and `iwsdk xr` commands: `xr_run_sequence` (`xr run-sequence`) runs a whole interaction in one call (press a button with the index fingertip, pinch-grab an object, carry it, set it down, gesture), with `xr_cancel_sequence` and `xr_list_targets`; `xr_set_hand_pose`, `xr_get_hand_state` and `xr_microgesture` shape, read and gesture a hand. `xr_set_transform` and `xr_animate_to` also place a hand by a point on it (`anchor`) and orient it by direction or `"auto"`, `xr_set_select_value` ramps over `duration`, and `xr_set_device_state` takes each hand's `poseId` and `pinchValue`. The schemas mirror IWER's, and a misspelt key inside a union now names that key instead of reporting "a supported shape". Hand sequences get a 40 s command timeout, and the default timeout of a pose fade, select ramp or animation grows by its `duration`.

  Sequence steps name their targets: IWSDK registers a target resolver with the emulator that finds interactable entities by name (`Map Pin 1`), the UIKitML element IDs inside them (`counter-button`), scene node IDs and UUIDs, and reports surface points, normals and boxes relative to the XR origin (`MCPRuntime.targetResolver`, `SceneTargetResolver`). The generated agent skills include hand recipes for pressing UI and pinch-grabbing.

### Patch Changes

- 5d15732: Redesign the starter scene for the VR, AR, and Desktop 3D targets as a clay studio with three numbered stations under a dark welcome panel: dark pieces you can grab, the robot you select, and a ring you can spin in place, each on a plinth with a short label. VR and Desktop 3D set the stations on a lattice floor under a soft gradient sky, with a marble sculpture, a sideboard, and a floor lamp in the background; AR keeps passthrough visible and grounds the stations with soft shadows. The desk environment model, the plant, and the WebXR banner are gone from the scene and the asset catalog. The sky, the floor's fade into it, the contact shadows and the AR shadow floor use the built-in `DomeGradient` (tilted and dithered), `DomeFade`, `ContactShadow` and `ShadowCatcher` components, so they are edited in the scene and the editor rather than in code. The props are built in code in `src/scene-assets/studio.scene-asset.ts` and the background furniture in `src/scene-assets/decor.scene-asset.ts` (`.js` in JavaScript projects), with no DOM access, so they add no model downloads. The bundled compose-scene skill gains `references/environment-recipes.md` with the studio, a default sky and AR passthrough setups. Projects now prefer the dark Horizon color scheme, and every target's desktop view frames the scene head-on from 1 m behind the origin.
- 7a92e16: New `DomeFade` node component (`{ start, end }`, meters) fades a node's meshes into the level's `DomeGradient` sky with horizontal distance from the node's origin, so a floor has no visible edge. Each faded pixel samples the live sky from the camera, so dome edits (colors, tilt, dither) reach it without a recompile. It patches per-node copies of MeshBasic, Lambert, Phong, Standard, Physical and Toon materials (sources are never changed or disposed), skips and counts other materials, does nothing without a visible `DomeGradient`, and hides the faded meshes, not child nodes, with the sky during AR passthrough. `scene_get_render_stats` reports each fade in `sceneEnvironment.domeFades` with its `inactiveReason`. Scene validation rejects a `DomeFade` whose `start` is not less than its `end`, and the editor viewport renders `DomeFade` the same way the runtime does. The generated agent guidance, the reviewer agent and the CLI's `AGENTS.md` point hand-built sky fades at `DomeFade`.
- 96b451a: `DomeGradient` gains `elevationDeg` and `azimuthDeg`, which tilt the sky pole away from straight up (azimuth uses a scene node's Y rotation convention, so 90 faces -X), and `dither`, which adds ±0.5/255 screen noise against banding. The defaults render exactly as before. `DomeGradient` and `IBLGradient` now apply edits on the next frame without `_needsUpdate` (setting it still forces a refresh; `DomeTexture` and `IBLTexture` still need it), their fields carry labels, help and limits, and `intensity: 0` now means off instead of 1 (negative values fail validation). `IBLGradient` applies `intensity` once, as `scene.environmentIntensity`; 1.0.x applied it twice, so square any 1.0.x value other than 1 to keep its look (`0.45` becomes `0.2025`). Switching between `DomeTexture` and `DomeGradient`, or between `IBLTexture` and `IBLGradient`, no longer leaves a stale dome, background, IBL rotation or intensity behind, and removing the IBL source resets `environmentIntensity`. `scene_get_render_stats` now reports gradient and texture skies (`dome-gradient`, `dome-texture`) and image-based lighting (`ibl-gradient`, `ibl-texture`) instead of `null`. Scenes that use the new fields need `@iwsdk/core` 1.1.0. The generated agent guidance and the CLI's `AGENTS.md` now ask for `_needsUpdate` only on `DomeTexture` and `IBLTexture`.
- 08250e6: `GrabSystem`'s `useHandPinchForGrab` option now takes effect. Hand pinch grabs `OneHandGrabbable` and `TwoHandsGrabbable` objects by default, as it already did on Quest and in IWER while the option was ignored, and `grabbing: { useHandPinchForGrab: false }` now turns it off. Pinch-to-grab also works on hand input sources that expose no Gamepad. The new `XRInputManager.getSelectState(handedness)` returns this frame's select edges for either kind of source. The generated agent guidance now describes the actual default.
- 0251c03: Add `ContactShadow` and `ShadowCatcher`, node components that ground content without hand-built shadow meshes. `ContactShadow` draws a soft round blob under its node (`size`, `opacity`, `color`, `height`); `ShadowCatcher` is an invisible floor that shows only the shadows it receives, for AR passthrough (`size`, `opacity`, `color`; it needs `environment.shadows` and a light with `castShadow`). The new `GroundShadowSystem` builds their meshes, which move and scale with the node, never cast shadows or take ray, grab or touch pointer hits, and stay visible in AR. Meshes marked runtime-only, as both are, are left out of auto-detected physics shapes, locomotion collision, gaze target bounds and `entity.dispose()`. The editor viewport renders both, and its selection and framing bounds, geometry lens and preview ghosting leave them out, as do the framing bounds and asset mesh counts in `scene_get_render_stats`, the emulator's hand targets and the grab setup warning. Render stats count them in `sceneEnvironment.groundShadows`, and scene validation rejects a `size` that is not positive. Scenes that use the components need @iwsdk/core 1.1.0. The generated agent guidance points to them instead of canvas blob cards and `ShadowMaterial` planes.

## 1.1.0-rc.1

## 1.1.0-rc.0

### Minor Changes

- 6026060: The emulator now uses IWER 2.6.0's built-in GLTS rooms as its environments: `dev.emulator.environment` accepts `sunlit_living_room` (the new default for AR projects), `home_office`, `conference_room`, `open_office`, `kitchen`, `bedroom`, `music_studio` and `open_studio`, and the DevUI environment menu lists only these rooms. The legacy capture rooms are no longer offered; configurations that still name one get a deprecation warning and load its replacement (`living_room` → `sunlit_living_room`, `meeting_room` → `conference_room`, `music_room` → `music_studio`, `office_large` → `open_office`, `office_small` → `home_office`). The emulator runtime is now code-split: the room you pick and the GLTS runtime load on demand, and the capture data is no longer shipped.
- 0f10007: Move to Three.js r185 (`super-three@0.185.0`, `@types/three` 0.185). Apps pin the same version: update `three` and its override to `npm:super-three@0.185.0` (new projects from `@iwsdk/create` get it). The r185 changes are handled so apps see no warnings or visual changes: scene `shadowMapType: 'pcf-soft'` uses `PCFShadowMap` (soft since r182, which deprecated `PCFSoftShadowMap`), the render loop uses `Timer` instead of the deprecated `Clock`, the `room` IBL keeps its lighting, controller and hand visuals compile with r183+'s vec4 vertex colors (and still with older Three.js for `@iwsdk/xr-input`), and production builds no longer bundle the unused Draco and Basis decoders that r185's loaders reference.

## 1.0.1

### Patch Changes

- 3ddfa9c: Generate new projects with `@meta-quest/metavr` `^1.8.1`, and explain before the next steps what metavr CLI does, that it collects essential usage data under the Meta Platform Technologies SDK License, and how to uninstall it.

## 1.0.0

### Major Changes

- a79f1ff: Release IWSDK 1.0, the first stable release of the Immersive Web SDK runtime
  and tooling packages. The SDK packages continue to share one fixed version, and
  breaking API changes now require a new major version.

### Minor Changes

- d0b24a1: Add bounded live UIKitML element inspection to the CLI and MCP runtime, including
  current ID, class, text, layout, interaction, property, and effective visibility
  state. Teach generated UI-agent guidance to use the inspection command for
  runtime verification.
- faf9709: Add isolated multi-view model previews with authored-material and clay modes,
  named-part focus, and deterministic geometry diagnostics. Split generated scene
  guidance into `iwsdk-build-model` for object-local asset authoring and
  `iwsdk-compose-scene` for world-relative composition and review, with a bundled
  hard-surface starter library for efficient procedural authoring. Agent-facing
  model previews default to a context-efficient 640 by 480 contact sheet while still
  allowing explicit higher-resolution focused inspection. Scene-composition guidance
  uses a smaller correction-verification render so delivery-quality captures do not
  inflate the agent loop. Screenshot-producing MCP tools now persist PNGs locally and
  return `screenshotPath` instead of embedding base64 image data in tool responses.
- 13a5cbe: Add opt-in native Quest WebXR control sessions, session-grant launch support,
  deterministic physical-browser routing, and generated-project guidance for
  running IWSDK tests through an ADB-reversed localhost connection.
- e18c42a: Harden the CLI-managed development runtime with one fail-closed workspace
  owner, an explicit managed-browser lifecycle, exact managed and physical target
  routing, bounded command execution, and runtime status/recovery tools. Dev
  startup uses Vite's resolved application port and may return before the browser
  command path is ready; inspect `browserCommandReady` or use `runtime wait` before
  issuing browser-backed commands. A configured `server.port` is the runtime's
  address, so an occupied port now fails startup instead of moving to the next
  free port; an explicit `server.strictPort` still wins. Recovery reports `browser_relaunched` without
  replaying the command, while failures after dispatch report `outcome_unknown`.

  Managed Chromium uses a private profile in OS temporary storage that survives
  automatic browser recovery while retained. Stop active dev processes before
  upgrading the CLI and Vite plugin together. Native pose overrides are enabled
  only for explicitly configured Quest sessions; other browsers continue using
  IWER emulation.

### Patch Changes

- b853e70: Pre-optimize the application-owned Three.js entry in generated projects and
  development servers so the runtime and UIKit dependencies share one Three.js
  module instance.
- ce9cdad: Run the starter `npm run dev` script through `iwsdk dev restart`, so starting it
  again stops the runtime already running for the project and takes over the
  terminal instead of attaching to the existing runtime and exiting.
- f80787e: Generate npm- and pnpm-installable projects with deterministic local tarball
  overrides and pnpm 10/11 lifecycle policy, including deferred bundle installs.

  Pin the compatible Sharp 0.35.4 release, refresh dependency security overrides,
  use project-local TypeScript commands, and migrate Quest tooling guidance from
  the legacy HzDB package to the owned `@meta-quest/metavr` package.

- ef2c68c: Generate new projects with `@meta-quest/metavr` `^1.8.0`.
- 9a1f046: Use the bundled UIKit default font in generated starter panels instead of
  requiring runtime downloads from Google Fonts. Canonical examples now follow
  the same network-font-free pattern.
- 438f10c: Existing `physics: true` projects now run Havok in a Web Worker at a fixed 60
  Hz by default, using transferable ArrayBuffer exchanges and render
  interpolation. Add a shared main-thread mode for debugging and compatibility,
  plus debugger pause/step synchronization across both execution modes.
- 9348db4: Use the owned scoped CLI package for documented and automated IWSDK commands.
- 0ebd993: Canonicalize aliased workspace paths for browser scripts and HMR, retain the
  UIKitML default Inter font, and make hidden-editor runtime reloads deterministic.

  Install missing managed Chromium builds through the plugin-owned Playwright CLI,
  stabilize managed test-server readiness, and compare CLI/MCP screenshots by valid
  PNG metadata instead of timing-sensitive compressed size.

  Keep generated Claude guidance aligned with the canonical AGENTS.md source
  instead of shipping a second, drifting copy.

  Keep package lifecycle scripts portable when pnpm is installed without a global
  Corepack command.

## 1.0.0-rc.2

## 1.0.0-rc.1

### Patch Changes

- 5384bc0: Run the starter `npm run dev` script through `iwsdk dev restart`, so starting it
  again stops the runtime already running for the project and takes over the
  terminal instead of attaching to the existing runtime and exiting.

## 1.0.0-rc.0

### Major Changes

- Release IWSDK 1.0, the first stable release of the Immersive Web SDK runtime
  and tooling packages. The SDK packages continue to share one fixed version, and
  breaking API changes now require a new major version.

### Minor Changes

- d0b24a1: Add bounded live UIKitML element inspection to the CLI and MCP runtime, including
  current ID, class, text, layout, interaction, property, and effective visibility
  state. Teach generated UI-agent guidance to use the inspection command for
  runtime verification.
- faf9709: Add isolated multi-view model previews with authored-material and clay modes,
  named-part focus, and deterministic geometry diagnostics. Split generated scene
  guidance into `iwsdk-build-model` for object-local asset authoring and
  `iwsdk-compose-scene` for world-relative composition and review, with a bundled
  hard-surface starter library for efficient procedural authoring. Agent-facing
  model previews default to a context-efficient 640 by 480 contact sheet while still
  allowing explicit higher-resolution focused inspection. Scene-composition guidance
  uses a smaller correction-verification render so delivery-quality captures do not
  inflate the agent loop. Screenshot-producing MCP tools now persist PNGs locally and
  return `screenshotPath` instead of embedding base64 image data in tool responses.
- 13a5cbe: Add opt-in native Quest WebXR control sessions, session-grant launch support,
  deterministic physical-browser routing, and generated-project guidance for
  running IWSDK tests through an ADB-reversed localhost connection.
- e18c42a: Harden the CLI-managed development runtime with one fail-closed workspace
  owner, an explicit managed-browser lifecycle, exact managed and physical target
  routing, bounded command execution, and runtime status/recovery tools. Dev
  startup uses Vite's resolved application port and may return before the browser
  command path is ready; inspect `browserCommandReady` or use `runtime wait` before
  issuing browser-backed commands. A configured `server.port` is the runtime's
  address, so an occupied port now fails startup instead of moving to the next
  free port; an explicit `server.strictPort` still wins. Recovery reports `browser_relaunched` without
  replaying the command, while failures after dispatch report `outcome_unknown`.

  Managed Chromium uses a private profile in OS temporary storage that survives
  automatic browser recovery while retained. Stop active dev processes before
  upgrading the CLI and Vite plugin together. Native pose overrides are enabled
  only for explicitly configured Quest sessions; other browsers continue using
  IWER emulation.

### Patch Changes

- b853e70: Pre-optimize the application-owned Three.js entry in generated projects and
  development servers so the runtime and UIKit dependencies share one Three.js
  module instance.
- f80787e: Generate npm- and pnpm-installable projects with deterministic local tarball
  overrides and pnpm 10/11 lifecycle policy, including deferred bundle installs.

  Pin the compatible Sharp 0.35.4 release, refresh dependency security overrides,
  use project-local TypeScript commands, and migrate Quest tooling guidance from
  the legacy HzDB package to the owned `@meta-quest/metavr` package.

- 9a1f046: Use the bundled UIKit default font in generated starter panels instead of
  requiring runtime downloads from Google Fonts. Canonical examples now follow
  the same network-font-free pattern.
- 438f10c: Existing `physics: true` projects now run Havok in a Web Worker at a fixed 60
  Hz by default, using transferable ArrayBuffer exchanges and render
  interpolation. Add a shared main-thread mode for debugging and compatibility,
  plus debugger pause/step synchronization across both execution modes.
- 9348db4: Use the owned scoped CLI package for documented and automated IWSDK commands.
- 0ebd993: Canonicalize aliased workspace paths for browser scripts and HMR, retain the
  UIKitML default Inter font, and make hidden-editor runtime reloads deterministic.

  Install missing managed Chromium builds through the plugin-owned Playwright CLI,
  stabilize managed test-server readiness, and compare CLI/MCP screenshots by valid
  PNG metadata instead of timing-sensitive compressed size.

  Keep generated Claude guidance aligned with the canonical AGENTS.md source
  instead of shipping a second, drifting copy.

  Keep package lifecycle scripts portable when pnpm is installed without a global
  Corepack command.

## 0.5.3

### Patch Changes

- c9bf4ae: Light scaffolded AR scenes by default, restore the workspace button that opens
  the runtime in the default browser, and return an actionable error when an
  editor command requires a scene to be open.

## 0.5.2

### Patch Changes

- 0b3ddc3: Improve managed editor and local launch reliability. Add an editor action to open
  the runtime in the default browser, serve generated-app test assets from the app
  origin, persist local HTTPS certificates, bootstrap fresh tarball builds, improve
  controller UI clicks, clarify XR player framing, and tolerate slower isolated
  render previews.

## 0.5.0

### Minor Changes

- c259681: Add a target-first Create flow and dedicated Desktop 3D starter recipes alongside
  the VR and mixed reality starters. Harden managed-workspace readiness and retain
  configured initial player positions when locomotion runs in a worker. Support
  agent-first in-place scaffolding with `.` and explicit `--force` confirmation
  for non-empty repositories. Keep the common starter source target-agnostic and
  leave browser camera interaction to the application instead of scaffolding an
  assumed mouse-look control scheme. Standardize generated coding-agent guidance
  on `AGENTS.md`, add native OpenCode support and narrow per-harness MCP approval
  settings, and provide `iwsdk adapter prompt` as a catch-all setup path.
  Seed the starter panel with explicit Horizon-kit components, bundled Lucide icons,
  and remotely loaded DM Sans font weights.
  Replace the legacy `@meta-quest/hzdb` compatibility shim with
  `@meta-quest/metavr` 1.3.2, migrate its MCP server name, and launch MetaVR
  telemetry and MCP through Node rather than platform shell shims so Windows uses
  the same safe process path as macOS and Linux.
- 91047c5: Replace the Meta Spatial Editor integration path with the native IWSDK 3D scene
  editor and native scene JSON workflow.

  Meta Spatial Editor integration is deprecated from this release onward. New and
  migrated projects should use `public/scenes/*.iwsdk.scene.json`, the clean managed
  origin workspace, and direct file authoring with the compact `scene_*` observation
  tools. Code remains supported for procedural behavior, systems,
  animation, and advanced app logic.

  The replacement includes WebGL/IWSDK editor rendering, real scene asset loading,
  camera and orientation controls, transform gizmos, scene hierarchy editing,
  schema-driven component editing, agent screenshots from the editor viewport,
  migrated examples/starters, Meta Spatial removal audits, and automated app plus
  editor render-proof evidence. Authored transforms support zero scale and mirrored
  negative scale; world-preserving reparent operations retain reflections and report
  an operation-specific error only when a singular transform cannot be decomposed.

  The legacy `@iwsdk/glxf` package and fallback level importer are removed.
  `World.loadLevel()` now accepts native `.iwsdk.scene.json` and `.scene.json`
  documents only.

  Projects now declare their scene, asset/component modules, serializable world
  options, and emulator settings in `iwsdk.config.json`. Vite exposes those
  options through `virtual:iwsdk-project`; application code keeps ordinary
  `World.create()` and explicit system registration. Create embeds one common
  starter source instead of fetching Chef recipes, and the retired
  `@iwsdk/starter-assets` workspace package is removed.

  Native scene documents use one manifest-backed `asset` content kind plus groups,
  lights, prefabs, deterministic patterns, components, and constraints. glTF assets,
  procedural Three.js geometry, PBR materials, and custom shaders live in a dedicated
  application asset manifest imported independently by the runtime and editor. The
  editor exposes one unified asset catalog with manifest-derived bounds while keeping
  geometry and material authoring in code.

  The editor and runtime share lowering and expose scene metadata for parity checks.
  Generated Claude and Codex projects include the `iwsdk-scene-composer` skill for
  text, image, and hybrid static scene composition through direct files and the native
  editor. Scene roots can recursively import standalone modules with deterministic
  namespaces, and the managed editor watches root and module changes while preserving
  the last valid render on invalid edits.

  Release artifact verification now records package and documentation hashes and
  rejects package-manager-specific nested `node_modules`. Core and XR input use
  Three.js's public `MathUtils` export so packed modules remain portable.
  The reference-enabled starter and example paths pin patched Sharp 0.35.3 while
  upstream Transformers retains its older dependency range, and the reference
  package now ships complete warmup and offline-hosting guidance.

## 0.4.2

### Patch Changes

- Changelog-formatted bullets (one per user-facing change). Copy into your changeset
  summary / changeset `.md`. `@iwsdk/*` is a fixed group, so all packages bump to 0.4.2.
  - Fix cylinder physics collider configuration when calling the Havok API so cylinder colliders collide correctly.
  - Keep the Havok physics engine and its ~2 MB WASM out of bundles when `features.physics` is disabled; physics is now code-split so `physics: false` apps no longer download it on first load.
  - Break a value-level import cycle (`ecs/world` ↔ `init/world-initializer`) that could leave a component reference `undefined` at class-body evaluation and crash `QueryManager.registerQuery` with `Cannot read properties of undefined (reading 'bitmask')` in bundled apps.
  - Guard `PhysicsSystem` against an unregistered `Grabbed` component, avoiding unnecessary coupling with the grab system (and a crash) when physics is used without grab.
  - Skip XR input visual initialization when the controller/hand GLTF asset fails to load (e.g. offline or firewalled CDN); input is still tracked without a visual instead of throwing `TypeError: Cannot set properties of undefined (setting 'frustumCulled')`.
  - Spawn the dev runtime with `shell: true` on Windows so the `npm`/`pnpm`/`yarn` `.cmd` shims resolve — fixes `iwsdk dev up` failing with "Failed to start the dev process". Also fixes silent hzdb telemetry on Windows.

## 0.4.1

### Patch Changes

- Version-only release to keep the `@iwsdk/*` package set aligned for 0.4.1.

## 0.4.0

### Minor Changes

- Browser-first runtime, action-backed locomotion, ECS-native player rig,
  reference/RAG tooling, runtime-first MCP, quad/cylinder layers, and
  cloud-friendly headless browser.

  ### Browser-First Runtime

  First-class non-XR support: `World.create({ xr: false })` keeps a
  persistent `world.player` origin with `world.camera` parented under it,
  so the same scene runs in a desktop browser and on-device.
  - New `world.input` facade with `input.xr`, stateful keyboard,
    browser gamepad, and deprecated XR compatibility aliases.
  - `input.canvasPointerEvents` config + `CanvasPointerSystem` lifts
    canvas DOM pointer forwarding out of spatial UI into a first-class
    input source.
  - `CameraSystem` now runs while the world is visible (browser
    non-immersive included), only stopping on hidden page/session.
  - `examples/browser-first/`: `xr: false` scene with WASD locomotion,
    RMB-hold pointer-lock mouselook (gimbaled yaw on player + pitch on
    camera), 1st/3rd-person toggle, ray + audio + grab + physics.

  ### Action-Backed Locomotion

  New `world.input.actions` (`InputActionManager`) and
  `ActionLocomotionInputProvider` so locomotion reads intent
  (`locomotion.move`, `.jump`, `.turn`, `.teleport`) instead of polling
  raw devices.
  - Slide, Turn, and Teleport refactored onto the shared provider; XR
    thumbsticks and opt-in browser bindings (WASD, arrow keys, Space,
    standard gamepad) feed the same code paths.
  - New `features.locomotion.browserControls` for first-person browser
    apps.
  - Slide vignette parents to `world.camera` so it tracks the active
    viewport in both XR and browser modes.

  ### ECS-Native Player Rig

  XROrigin and its 7 child spaces (head, raySpaces, gripSpaces,
  indexTipSpaces) are now persistent ECS entities, so apps can parent
  entities under the player rig.
  - New `world.playerEntity`, `world.playerHeadEntity`, and
    `world.playerSpaceEntities` accessors, mirrored on `System`.

  ### Reference & RAG Tooling
  - New `@iwsdk/reference` workspace package with warmup/cache flow and
    a dedicated CLI/MCP parity harness.
  - New `@iwsdk/reference-assets` producer-side ingestion pipeline for
    reference corpus generation, model archive packaging, and versioned
    payload metadata.
  - Reference search wired into the CLI/runtime surface with adapter
    and browser error-handling guardrails.

  ### Runtime-First MCP / CLI Consolidation

  Session resolution, MCP stdio, and adapter management moved into
  `@iwsdk/cli` so generated apps and examples share one entrypoint.
  - MCP adapter configs (Claude Code, Cursor, Codex, Copilot) are
    written at project creation by `create-iwsdk` — or on demand via
    `iwsdk adapter sync` — instead of by `dev up` at runtime.
  - `ai.tools` removed from the vite plugin config and dev-up auto-sync
    flow; configs are now a project-level concern.
  - New `iwsdk adapter sync` is the single adapter-write entry point.

  ### Quad & Cylinder Layers

  WebXR composition layers support for quad and cylinder layers, with
  `examples/layers/` demonstrating correct depth occlusion against a
  spinning ball.

  ### Cloud-Friendly Headless Browser

  `@iwsdk/vite-plugin-dev` auto-detects GPUs and falls back to
  SwiftShader (Playwright Chromium's bundled software renderer) on
  GPU-less Linux cloud VMs.
  - Linux `/dev/dri` probe via `hasGpuDevice()`.
  - `IWSDK_GPU=auto|gpu|swiftshader` env override.
  - Selected backend logged on every launch.
  - Auto-installs Chromium and simplifies MCP config lifecycle.

  ### Scaffolding
  - `--canary [url]` replaces `--from <url>`; bare `--canary` uses a
    baked-in CloudFront CDN URL, custom URLs still accepted.
  - `--xr / --no-xr` for browser-only projects.
  - MSE AI Scene Creation knowledge bundled into the project template
    so AI agents can discover/install/launch Meta Spatial Editor and
    drive `mse-agent`.
  - iwer bumped 2.2.0 → 2.2.1 (RemoteControlInterface duration-action
    error handling and upfront device validation in
    `executeSelectSequence`).

  ### Bug Fixes
  - XR pointers, rays, and cursors now hide until controllers connect,
    fixing the origin-flash on session entry. New
    `XRInputManager.disablePointers()` is invoked on no-session,
    no-frame/reference-space, and session-ended paths.
  - Depth occlusion: `isGPUDepth` is now derived from
    `session.depthUsage === 'gpu-optimized'` so the preprocessing and
    material shaders agree, and MinMax-occluded entities persist across
    XR session re-entry.
  - `InputSystem` no longer drops all descendants on the first frame
    (the `dirty`-bit + `isDescendantOf` filter raced with
    `TransformSystem` parenting); descendant arrays now rebuild every
    frame.
  - UI scroll containers: `localClippingEnabled` set so images no
    longer overflow.
  - `vite-plugin-dev`: avoid pointer ID collision between the
    injection bundle and the host app.
  - `Grabbed` component added and used for physics kinematic override.

## 0.3.1

### Patch Changes

- Truncate CAS asset filenames to stay under jsDelivr's 100-character path component limit, fixing 404 errors during project scaffolding.

## 0.3.0

### Minor Changes

- AI-native development with MCP tooling, depth occlusion, poke interactions, environment raycast, and grab system improvements

  ### AI-Native Development

  Integrated AI agent tooling that turns the dev server into an autonomous development environment for Claude Code, Cursor, GitHub Copilot, and OpenAI Codex.
  - **MCP server (`iwsdk-dev-mcp`)** with 34 tools for XR session management, device control, browser observation (screenshots, console logs), and scene/ECS introspection (hierarchy, pause/step/snapshot/diff).
  - **RAG code intelligence (`iwsdk-rag-local`)** for semantic code search, API reference lookup, and ECS component/system discovery.
  - **Three AI modes**: `agent` (headless Playwright), `oversight` (visible browser), `collaborate` (shared browser with DevUI).
  - **Headless browser with auto-recovery** via Playwright-managed Chromium with auto-install, crash recovery, and server-side screenshots.
  - **Per-tool scaffolding** via `--ai-tools` flag generating config files and project context docs for each assistant.
  - **Six Claude Code skills**: planner, grab, ray, UI, debug, physics.

  ### Depth Sensing & Occlusion
  - `DepthSensingSystem` with `DepthOccludable` component supporting `SoftOcclusion`, `HardOcclusion`, and `MinMaxSoftOcclusion` modes, plus stereo support.

  ### Poke / Touch Interaction
  - `TouchPointer` with priority-based pointer selection (Touch > Grab > Ray) and hysteresis thresholds for hand tracking.

  ### Environment Raycast
  - `EnvironmentRaycastSystem` wrapping WebXR Hit Test API for tap-to-place and controller-driven hit testing.

  ### Locomotion
  - Expanded `WorldOptions.features.locomotion` with `enableJumping`, `initialPlayerPosition`, `comfortAssistLevel`, and `turningMethod`.

  ### Grab System
  - `detachOnGrab`, `targetPositionOffset`/`targetQuaternionOffset` on `DistanceGrabbable`, and `useHandPinchForGrab` for hand tracking.

  ### CLI & Scaffolding
  - `--from <url>` for bundle-based project creation, full CLI flags with `-y`, and integrated Meta Spatial Editor installer.

  ### Other
  - `entity.dispose()` for GPU resource cleanup.
  - Migrated to `super-three@0.181.0`.
  - Renamed `@iwsdk/vite-plugin-iwer` to `@iwsdk/vite-plugin-dev`.
  - Physics: center of mass, angular/linear damping, gravity factor.
  - Scene understanding: persistent anchors, shared materials, recentering fix.
