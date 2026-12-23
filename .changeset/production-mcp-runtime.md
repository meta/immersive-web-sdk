---
'@iwsdk/core': patch
---

Production builds made without `@iwsdk/vite-plugin-dev` leave out the development MCP runtime. Builds that use the
plugin already did since 1.3.
