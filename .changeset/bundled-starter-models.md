---
'@iwsdk/create': minor
'@iwsdk/blocks': minor
---

New projects have the starter's robot model in `public/models/`, and the showroom starter also has its plant, so they work
offline, on the Node runtime and in a packaged headset app. The models are smaller versions: 44 kB for the robot, 69 kB for the
plant. `--no-local-assets` loads the robot from the CDN as before; `--local-assets` is now the default. Existing projects do not
change.
