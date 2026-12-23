---
'@iwsdk/vite-plugin-dev': patch
'@iwsdk/blocks': patch
---

`vite build` and `iwsdk-blocks check` no longer fail with "Unknown component"
on UIKitML files that use tags from the app's own `spatialUI.componentSets`.
The build cannot load those definitions, so it warns with the tag names and
still checks the rest of the file. Apps that pass no `componentSets` get the
same error as before.
