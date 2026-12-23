---
'@iwsdk/cli': minor
---

Screenshot commands with `--raw` write the image to a file and print its path as `screenshotPath`. Before, they printed the image
itself as base64 (`imageData`), and with an output path the answer was wrapped in `data`.
