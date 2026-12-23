---
'@iwsdk/core': patch
---

Physics: bodies move evenly when the display is faster than the physics, for example in a 90 Hz headset with 60 Hz physics. They moved back by up to one step whenever a new step was sent.
