---
'@iwsdk/core': minor
'@iwsdk/cli': minor
---

Projects that depend on `@iwsdk/blocks` get an `iwsdk-blocks` agent skill.
It tells agents to look for a block before hand-writing a mechanic, and makes
`iwsdk-blocks verify` the check before calling the work done. `AGENTS.md` points
agents at the skill first. Guidance units can now require a package:
`npx @iwsdk/cli agents sync` installs a unit, and grants its `Skill(...)`
permission, only when the project's `package.json` lists that package. If you
add the package later, the next sync installs the unit. If you remove the
package, sync leaves the unit in place.

Block files copied into `src/blocks/` belong to the project.
`npx @iwsdk/cli upgrade` updates `@iwsdk/blocks` itself but not those files;
the skill explains how to take newer versions.
