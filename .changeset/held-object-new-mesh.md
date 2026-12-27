---
'@iwsdk/core': patch
---

An object you hold keeps following the hand, and can be let go, when its mesh is replaced (a tool upgrade, or a hot
reload of the system that draws it). It used to stay behind and keep `Grabbed`.

"No raycastable mesh … Grab will not work" is reported two seconds after a grabbable appears, so an object whose
mesh a system adds a moment later no longer logs it. A new warning names the grab component that works when an entity
has several: an entity has one grab type.
