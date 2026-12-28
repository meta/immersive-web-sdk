---
'@iwsdk/create': minor
'@iwsdk/core': patch
---

`create --metavr-native` installs `@iwer/native-metavr` 2.11.0, the new package with the APK packer and the `iwer-native` command. Before, it
installed `@iwer/native` 2.9.2. Scripts and the `native` section of `iwsdk.config.json` stay the same. To move an existing project, run
`npm uninstall @iwer/native`, then `npm install --save-dev --save-exact @iwer/native-metavr`.
