---
'@iwsdk/blocks': patch
'@iwsdk/core': patch
'@iwsdk/create': patch
'@iwsdk/cli': patch
---

The `thrower` block's balls have one grab component. They also had `DistanceGrabbable`, which did nothing: an entity
has one grab type. The physics guide for coding agents no longer combines the two, and imports Three.js classes from
`@iwsdk/core`.
