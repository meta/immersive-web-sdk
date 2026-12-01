---
'@iwsdk/core': patch
---

The iwsdk-metavr-native skill is up to date with rc.2 on device: native apps can be VR or AR; a denied spatial-data permission rejects a session that requires depth, planes, meshes or hit test (and keeps the app on its splash after a second denial); depth sensing works on Quest 3S; a starter build has no static compat warning (only `--trace` reports `instantiateStreaming`); and a working recipe answers system permission panels over adb, which a plain `uiautomator dump` cannot see.
