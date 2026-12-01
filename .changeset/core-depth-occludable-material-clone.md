---
'@iwsdk/core': patch
---

`DepthOccludable` no longer patches an entity's materials in place. The entity's meshes get per-entity occluding clones, so objects that share a material (common in glTF assets) are no longer occluded too; removing the component restores the original materials and disposes the clones.
