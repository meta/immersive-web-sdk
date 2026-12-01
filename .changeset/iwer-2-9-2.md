---
'@iwsdk/vite-plugin-dev': patch
'@iwsdk/create': patch
---

The emulator dependencies (`iwer`, `@iwer/sem`, `@iwer/devui`) move to ^2.9.2, and `--metavr-native` projects pin `@iwer/native` 2.9.2. 2.9.1 brings the native runtime and packer fixes from the Quest device matrix (`pack` and `compat` flag `/@fs/` URLs, depth and haptics fixes, a calmer performance-level manager, the Horizon OS SDK manifest entry); 2.9.2 restores the bundled template that 2.9.1's packer could not find. In the emulator, `session.depthUsage` and `session.depthDataFormat` now throw on sessions without 'depth-sensing', as the spec says; IWSDK reads them only when the feature is enabled.
