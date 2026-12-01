---
'@iwsdk/core': patch
---

Compile the scene's shaders in the first frame of each XR session and after each level change, while the browser's or native runtime's transition still covers the view, instead of the first time each object comes into view (a hitch of about 0.6 s on a Quest).
