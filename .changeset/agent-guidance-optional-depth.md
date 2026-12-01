---
'@iwsdk/core': patch
---

The iwsdk-depth-occlusion skill requests depth sensing as an optional feature: a required one rejects the session when a Quest user denies spatial data, and after a second denial the app can never start XR. Without depth, `DepthOccludable` objects render unoccluded.
