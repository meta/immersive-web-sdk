---
'@iwsdk/dev-runtime': minor
'@iwsdk/vite-plugin-dev': minor
---

New package `@iwsdk/dev-runtime`: IWSDK's in-page development tools, loaded by `@iwsdk/vite-plugin-dev` into served
pages (the managed browser, the Node runtime, a person's browser) in development only; apps never import it and
production builds never contain it. It extends `@iwsdk/core`'s `MCPRuntime` (`DevMCPRuntime`) with the page side of
agent-controlled time (`clock`: `iwsdk clock advance` conditions and traces against the live world, unmet conditions,
trace summaries, ECS changes, a deterministic digest of component values and world matrices, redraws of the frozen
frame), `press_ui`, `ui_placement`, `ui_list_assets`, `get_player_transform`, entity references, and the improved
inspection tools (`ecs set-component` with several values, did-you-mean errors, field limits, `ui_inspect` by panel
name with world placement, transforms by entity index). Its read tools (`get_render_stats`, hand-target resolution, UI
placement) no longer create `boundingBox` caches or leave refreshed matrices behind. On agent-time pages
(`globalThis.__IWSDK_AGENT_TIME`), `get_render_stats` answers from the last drawn frame instead of waiting for a new one.
