---
'@iwsdk/create': patch
---

The starters' Welcome Panel hides its "Exit to Browser" button when the app runs in a native APK (`IWERNative` user agent), where ending the session only made the runtime start a new one at once.
