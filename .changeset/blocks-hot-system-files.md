---
'@iwsdk/blocks': patch
---

Every system in the starters now sits in a file that exports only systems and defines no components, so an edit to it can replace the running system without a page reload. App startup moved to `src/setup.ts` in the showroom, spatial-dashboard, ar-placement and browser-configurator starters, and ar-placement's `onTap()` to `src/on-tap.ts`.
