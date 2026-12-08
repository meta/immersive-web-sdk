---
'@iwsdk/core': minor
---

Add stereo rendering of the browser view through a WebXR `inline` session with the `inline-stereo` feature. Turn it on with `xr: { inlineStereo: true }` (`world.xr.inlineStereo` in `iwsdk.config.json`) and control it at runtime with `world.inlineStereo`. Browsers that offer the feature, such as Meta Quest Browser with `chrome://flags/#webxr-experiments` enabled, show the canvas with depth; other browsers keep rendering mono. Screen-space panels nearer than the window surface move back to it while stereo is on, and immersive sessions render as before.
