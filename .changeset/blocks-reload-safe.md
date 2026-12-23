---
'@iwsdk/blocks': patch
---

Starters and blocks can be hot reloaded at any moment. Their systems pick up from the current components, remove the objects, listeners and subscriptions they added, and no longer reset a running round, the desktop camera, placed products, an open settings panel or a moving lift. The panel block's `on()` and `onChange()` return an unsubscribe function, and `configureBlaster()` now also recolors the blasters already in the player's hands.
