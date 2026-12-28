# @iwsdk/dev-runtime

## 1.4.0

### Minor Changes

- 34698b6: New package `@iwsdk/dev-runtime`: IWSDK's in-page development tools, loaded by `@iwsdk/vite-plugin-dev` into served
  pages (the managed browser, the Node runtime, a person's browser) in development only; apps never import it and
  production builds never contain it. It extends `@iwsdk/core`'s `MCPRuntime` (`DevMCPRuntime`) with the page side of
  agent-controlled time (`clock`: `iwsdk clock advance` conditions and traces against the live world, unmet conditions,
  trace summaries, ECS changes, a deterministic digest of component values and world matrices, redraws of the frozen
  frame), `press_ui`, `ui_placement`, `ui_list_assets`, `get_player_transform`, entity references, and the improved
  inspection tools (`ecs set-component` with several values, did-you-mean errors, field limits, `ui_inspect` by panel
  name with world placement, transforms by entity index). Its read tools (`get_render_stats`, hand-target resolution, UI
  placement) no longer create `boundingBox` caches or leave refreshed matrices behind. On agent-time pages
  (`globalThis.__IWSDK_AGENT_TIME`), `get_render_stats` answers from the last drawn frame instead of waiting for a new one.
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

### Patch Changes

- 845d6fc: On agent time, `browser screenshot` always shows the frame the page is frozen at. After `clock advance --capture none`,
  or after a `browser run` script that changed the scene, it returned the last image drawn before.

  In emulated AR, the last image of an advance and `browser screenshot` show the synthetic room behind the app. Only
  the frames of `--capture every:<N>` did.

- Updated dependencies [dccb4d4]
- Updated dependencies [ec1a12d]
- Updated dependencies [ac12f0d]
- Updated dependencies [29e7ef7]
- Updated dependencies [d51df92]
- Updated dependencies [fa47378]
- Updated dependencies [e8ef871]
- Updated dependencies [f1b0e52]
- Updated dependencies [fa47378]
- Updated dependencies [845d6fc]
- Updated dependencies [20376eb]
- Updated dependencies [c4283eb]
- Updated dependencies [fb43d53]
- Updated dependencies [fd43aa0]
- Updated dependencies [fd2e312]
- Updated dependencies [379d2d7]
  - @iwsdk/core@1.4.0
  - @iwsdk/scene-composition@1.4.0
