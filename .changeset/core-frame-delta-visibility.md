---
'@iwsdk/core': patch
---

Clamp the frame delta handed to systems to 0.1 s, so the first frame after a pause (headset asleep, app paused) no longer carries the whole pause, and update `world.visibilityState` from the XR session's `visibilitychange` and `end` events, so systems see `hidden` while no frames run.
