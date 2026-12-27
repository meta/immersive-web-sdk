---
'@iwsdk/core': minor
'@iwsdk/create': minor
'@iwsdk/cli': minor
'@iwsdk/blocks': minor
'@iwsdk/vite-plugin-dev': minor
---

IWSDK now runs on `perf3@0.187.4` instead of `super-three@0.185.0`. perf3 is a
three.js r187 build with the same one-pass stereo rendering (multiview). Apps
keep `WebGLRenderer`, so `onBeforeCompile` and `ShaderMaterial` work as before.
`npx @iwsdk/cli upgrade` changes the `three` dependency and its override.

Fixed in immersive sessions on Quest:

- Materials with `transmission` draw. They used to stop the frame with an error.
- three.js `BatchedMesh` draws.
- Skinned meshes, `BatchedMesh` and other data stored in textures are no longer
  drawn one frame late.

`bundle.legacy` builds include `WeakRef` and `FinalizationRegistry` for browsers
without them, because the renderer now uses both.

Check these when you upgrade:

- Shaders that include or patch `cube_uv_reflection_fragment`, or call
  `textureCubeUV()`, stop compiling. three.js now keeps blurred environment maps
  in cube textures.
- Lit materials look slightly different: diffuse light is a little lower.
- Apps that copied the offline service worker need `three@0.187.0` in its
  `PINNED` pattern, or the Draco and KTX2 decoders are not cached.
- super-three's own additions `xr.setPoseTarget()`, `xr.getCameraPose()`,
  `xr.addLayer()`, `xr.removeLayer()`, `xr.updateLayers()`, `xr.layersEnabled`
  and `renderer.setTexture2D()` are gone.
- `EffectComposer` and full-screen passes no longer turn XR off while they draw.

The upgrade guide has the details.
