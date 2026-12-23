Turns a fresh scaffold into a passthrough MR game: critters pop out of real walls (detected planes, with a virtual fallback), the player zaps them (trigger/pinch, mouse in the browser) or swats them by hand, with combo scoring, a timer, HUD, results and juice. The game lives in `src/game.ts`.

It also shows the scene understanding stack end to end:
- `src/room-scan.ts`: detected planes (XRPlane) and bounded meshes (XRMesh, `isBounded3D`) stay hidden with an invisible material (still raycastable); with "Show room scan" on (room panel, between rounds) they get a RayInteractable at runtime and light up under the ray (pointerenter / pointerleave). Everything is restored when the headset drops them.
- `src/play-area.ts`: the spawn beacon (tag `play_center`, XRAnchor + DistanceGrabbable) is the centre of the play area. Real-surface spawns prefer points near it, the virtual room is a ring around it, and "Place beacon in front of me" drops it on the floor with a WebXR hit test (1.2 m ahead without one). `src/play-center.ts` holds its options and moves far spawns closer to it.
- XR: unbounded reference space (falls back to local-floor, local, viewer); hit-test, plane/mesh detection, anchors and unbounded are optional, and every one has a fallback.

Test hooks: `__iwsdkBlocks.room.showScan(true)`, `.placeBeacon()`, `.moveBeacon([x, y, z])`, `.state()`.

Lives: off by default (escapes only break the combo); set `CONFIG.lives` (3-5) when the request says escapes matter;
`CONFIG.roundSeconds = 0` plays until out of lives.

**No shooting in the request?** Run `npx --no-install iwsdk-blocks remove blaster` right after `use`: otherwise both hands hold guns that fire red rays (round 8 laser maze). Use `toucher` (touch with the hands) or `held.pickable` instead.
