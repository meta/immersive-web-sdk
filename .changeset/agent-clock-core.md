---
'@iwsdk/core': minor
---

A development hook for in-page tools: `setMCPRuntimeFactory(factory)` makes `World.create` build the page's MCP runtime
with `factory` (a subclass of `MCPRuntime`) instead of `new MCPRuntime(world)`; `@iwsdk/dev-runtime` registers itself
through it. Like the runtime, it is used only behind `import.meta.env.DEV !== false`. `MCPRuntime.initialized` turns
true once `World.create` has settled (`initError` holds the message of a failed load) and `iwsdk:mcp-runtime-ready` is
dispatched again then, so the development bridge reports the page command-ready only when the app has started.
