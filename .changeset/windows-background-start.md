---
'@iwsdk/cli': patch
---

On Windows, a command that starts the dev server in the background ends its output when it exits. From PowerShell, the
output stayed open until the server stopped, so scripts and agents that waited for it hung.
