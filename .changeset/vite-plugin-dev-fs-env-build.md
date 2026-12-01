---
'@iwsdk/vite-plugin-dev': patch
---

`vite build` (any mode, including `metavr`) now fails with a clear message when a client env variable such as `VITE_IWSDK_EXAMPLE_ASSET_BASE_URL` holds a dev-server-only `/@fs/` URL, often a shell export meant for `npm run dev` that overrides the app's `.env` files. Such builds used to succeed and then fail at run time (in a native APK the level never loaded and XR was never offered).
