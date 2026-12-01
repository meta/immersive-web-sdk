---
'@iwsdk/vite-plugin-dev': patch
---

Production builds keep the default Inter font when the app builds UIKitML at runtime (a Blob URL from generated markup passed to `loadUIKitMLAsset`, or `parseUIKitMLSource` on a template string). Before, the font gate saw no static `.uikitml` file, dropped Inter, and every panel rendered with no text in the build and in native APKs.
