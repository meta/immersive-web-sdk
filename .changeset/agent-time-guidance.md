---
'@iwsdk/core': patch
---

Agent guidance for agent-controlled time: a new `iwsdk-agent-time` skill teaches the workflow on a Node session (`iwsdk dev up --runtime node`): when to use it instead of real time, start and settle, the read → input → `clock advance --until` → read loop, the exit codes, reading reports and the run's journal, inputs, retrying with `browser reload` or `dev restart`, seed sweeps, limits and recovery. AGENTS.md says when to use agent time and routes to the skill, and `iwsdk-dev`, `iwsdk-debug`, `iwsdk-grab` and `iwsdk-physics` say what changes on agent time (`ecs pause|step` and `browser filmstrip` answer `clock_owns_time`; advance with a condition instead).
