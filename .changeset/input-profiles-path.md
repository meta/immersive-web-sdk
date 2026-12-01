---
'@iwsdk/core': minor
'@iwsdk/xr-input': minor
'@iwsdk/create': patch
---

Controller and hand models can load from the app itself: `world.input.profilesPath` (in `iwsdk.config.json` or `World.create` options; `setInputProfilesPath()` in `@iwsdk/xr-input`) sets the base URL, laid out like `@webxr-input-profiles/assets/dist/profiles`, and a model missing there still loads from jsDelivr. `--metavr-native` starters now bundle the Touch Plus (Quest 3/3S), Touch Pro and Quest 2 controller models and the hand model in `public/input-profiles` and the robot in `public/example-assets` (through `.env.metavr`), and leave `native.network.allow` empty, so the APK runs offline and does not ask for the INTERNET permission. Adopting an existing project with `--metavr-native` adds the models and explains both choices.
