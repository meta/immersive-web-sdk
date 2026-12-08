---
outline: [2, 4]
---

# Chapter 20: Inline Stereo

Inline stereo renders your app's browser view with depth, without entering an immersive session. The page keeps its normal browser window, but each eye sees its own view of the scene, so the canvas looks like a window into 3D space.

It uses the WebXR `inline-stereo` feature: an `inline` session that reports a left and a right view instead of a single one. The browser shows one half of the canvas to each eye.

## Browser support

- **Meta Quest Browser** supports it behind a flag: open `chrome://flags/#webxr-experiments`, set **WebXR Experiments** to **Enabled**, and restart the browser.
- Other browsers reject the request. IWSDK then keeps rendering mono, so you can leave the option on everywhere.

The IWSDK emulator does not emulate inline stereo, so desktop development stays mono.

## Enable it

```ts
const world = await World.create(container, {
  xr: { sessionMode: SessionMode.ImmersiveVR, inlineStereo: true },
});
```

Or in `iwsdk.config.json`:

```json
{
  "world": {
    "xr": { "mode": "vr", "inlineStereo": true }
  }
}
```

IWSDK requests the inline session once the world is ready. It needs no user gesture.

## Control it at runtime

`world.inlineStereo` controls the session:

```ts
// Start or stop stereo, for example from a "3D view" toggle.
await world.inlineStereo.start(); // resolves false where the browser has no inline stereo
world.inlineStereo.stop();

// React to stereo turning on and off.
world.inlineStereo.active.subscribe((stereo) => {
  console.log(stereo ? 'stereo' : 'mono');
});
```

## How it renders

The world stays in browser mode while inline stereo runs. `world.session` stays unset, canvas pointer events and browser locomotion work as before, and `world.camera` stays under your control. IWSDK places the two views around `world.camera` on every frame, so any camera style (first person, orbit, scripted) works unchanged.

- **Framing** matches the mono view. IWSDK passes the camera's field of view to the browser, so the stereo pair shows the same part of the scene.
- **Depth**: content `world.inlineStereo.convergenceDistance` meters in front of the camera (1 m in Quest Browser) appears at the window's surface. Nearer content appears in front of the window and farther content behind it. Content very close to the camera can be uncomfortable, especially near the window edges.
- **Screen-space UI**: `ScreenSpace` panels nearer than the window's surface move back to it while stereo is active, so they read like flat page UI. They keep the same position and size on screen. Panels whose `zOffset` is already beyond the surface keep their depth. Scene content nearer than the window's surface can cover a panel, as it would cover writing on a real window.

## Immersive sessions

When the app enters VR or AR, the immersive session renders as usual. The inline session stays open in the background, and stereo resumes when the immersive session ends. A `start()` call made during an immersive session waits until that session ends.

## Limitations

- IWSDK uses the fixed viewer pose (the `viewer` reference space). Head-tracked inline stereo, which needs the `local` reference space and a permission prompt, is not supported yet.
- Inline stereo renders the scene once per eye, which roughly doubles draw calls compared with the mono view.
