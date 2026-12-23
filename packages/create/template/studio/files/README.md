# IWSDK App

This project uses `iwsdk.config.json` for declarative scene, asset, component,
XR, and emulator configuration. Application systems remain explicit in
`src/index.ts`.

```sh
npm install
npm run dev
```

Use the Runtime and Editor controls in the managed browser to switch between
the running experience and its authored scene.

## What is in this app

A neutral studio environment and nothing else: a floor and a low stage (`src/scene-assets/studio.scene-asset`),
the sky gradient, image-based light and lights on the scene (`public/scenes/main.iwsdk.scene.json`). Add
components in `src/components`, systems in `src/index`, assets in `src/assets`, and place things in the scene JSON
or create them in code. Restyle or replace the environment to fit the app.

- Minimal scene walkthrough: https://iwsdk.dev/guides/01b-minimal-scene.html
- XR-enabled projects — IWER emulator controls: https://iwsdk.dev/guides/02-testing-experience.html#iwer-controls
