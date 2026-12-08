---
'@iwsdk/create': minor
---

New projects can start as an `@iwsdk/blocks` starter.
`npx @iwsdk/create@latest <dir> --yes --plan "<request>"` picks the starter that
fits the request, and `--starter <id>` names one. Create writes the base, applies
the starter and then installs once, so nothing is scaffolded and then replaced.
The starter sets the target: a `--target` that disagrees is ignored, with a
warning. When `--plan` finds no starter, Create scaffolds the usual starting
point from `--target` and the feature flags.

Both flags also add `@iwsdk/blocks` (the same version as Create) and its
`iwsdk-blocks` agent skill. `npm run build` runs `iwsdk-blocks check` first.
`--plan` records the request in `iwsdk.plan.json`. Both flags are refused when
adding IWSDK to an existing project; Create prints the
`npm install -D @iwsdk/blocks` and `npx iwsdk-blocks use <starter>` steps instead.
