---
'@iwsdk/dev-runtime': patch
'@iwsdk/runtime-node': patch
'@iwsdk/vite-plugin-dev': patch
---

On agent time, `browser screenshot` always shows the frame the page is frozen at. After `clock advance --capture none`,
or after a `browser run` script that changed the scene, it returned the last image drawn before.

In emulated AR, the last image of an advance and `browser screenshot` show the synthetic room behind the app. Only
the frames of `--capture every:<N>` did.
