---
'@iwsdk/core': patch
---

`getValue(Transform, 'parent')` returns the parent when that parent reuses the slot of a destroyed entity. It returned
`null` before.
