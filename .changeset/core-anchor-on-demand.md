---
'@iwsdk/core': patch
---

`SceneUnderstandingSystem` creates its anchor only once an `XRAnchor` entity exists, instead of whenever the `anchors` feature is enabled. Failed anchor requests back off from 0.25 s to 30 s, log their "triggering creation" line only once, and stop with a single warning after ten failures in a row (until the next session), instead of retrying every 5 s forever.
