---
'@iwsdk/core': minor
'@iwsdk/vite-plugin-dev': minor
---

Production bundles now contain only the features an app uses. `World.create`
loads each optional feature (spatial UI, audio, locomotion, grabbing, physics,
scene understanding, environment raycast, camera, layers, gaze) from its own
chunk, and only when the feature is on. Rect-area light tables and HDR/EXR
decoders load the first time a scene needs them, and the agent (MCP) runtime
is left out of production builds. A no-UI app's startup JavaScript drops from
about 658 KB to 350 KB gzipped; the VR starter's drops from about 690 KB to
545 KB.

New `iwsdkDev({ bundle: { exclude: [...] } })` removes features from the build
entirely and also turns off the default-on `spatialUI` and `audio`. The build
fails, naming the file to change, if `iwsdk.config.json` enables an excluded
feature, a scene uses its components, or app code still imports it.
