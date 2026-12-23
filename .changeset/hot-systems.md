---
'@iwsdk/core': minor
'@iwsdk/create': minor
'@iwsdk/cli': minor
'@iwsdk/dev-runtime': minor
'@iwsdk/runtime-node': minor
'@iwsdk/vite-plugin-dev': minor
---

Edit a system while the app runs. With `"dev": { "hotSystems": true }` in `iwsdk.config.json`, saving a source file
whose exports are all systems replaces those systems in the running app: entities, components, physics and the XR
session stay as they are. App code does not change. Every other edit reloads the page, as before, and so does an edit
that cannot be applied in place. If the new version of a system fails to start, the previous one keeps running.

New projects turn it on. Existing projects keep page reloads until they add the setting. Before you turn it on, run
`iwsdk ecs check-reload`: it rebuilds each system and reports state that is not in components, and listeners,
objects and GPU resources that `destroy` leaves behind. It exits with 1 when it finds a problem, so
a script can use it. It compares one moment, so it does not notice a private field that only matters to later frames.
Development only.

`world.unregisterSystem` now ends the query subscriptions the system made. Before, its handlers kept running.
