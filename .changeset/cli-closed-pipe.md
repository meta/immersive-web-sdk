---
'@iwsdk/cli': patch
---

`iwsdk … | head` ends quietly when the reader closes early, instead of printing an `EPIPE` stack trace.
