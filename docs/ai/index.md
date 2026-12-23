---
outline: [2, 4]
---

# AI-Native Development

IWSDK is built from the ground up for AI-assisted immersive web development. AI agents can see, interact with, compose, and debug your WebXR experience through [MCP](https://modelcontextprotocol.io/) (Model Context Protocol) tools for browser inspection and input, controller input, native scene composition, scene inspection, ECS (Entity-Component-System) debugging, and more.

## How It Works

When you enable AI in your Vite config and start the app through the `iwsdk` CLI, the stack sets up three things automatically:

1. **[Playwright](https://playwright.dev/) Browser** — A managed Chromium instance that loads your app and provides semantic snapshots, bounded interaction, screenshots, performance diagnostics, and browser event capture for the AI agent.
2. **Runtime-Resolved MCP Server** — `iwsdk mcp stdio` exposes the installed runtime contract for controlling the current application, emulated XR runtime, native scenes, and ECS state by resolving the active workspace runtime created by `iwsdk dev up`.
3. **MCP Config Files** — `iwsdk adapter sync` writes workspace-based config files (for example `.mcp.json` for Claude) so your AI tool discovers that server on startup.

```text
┌──────────────────────┐
│  AI Tool             │
│  (Claude, Cursor...) │
└──────────┬───────────┘
           │ MCP protocol (stdio)
┌──────────▼───────────┐
│  iwsdk mcp stdio     │◄── screenshots, console logs
└──────────┬───────────┘
           │ WebSocket
┌──────────▼───────────┐     ┌──────────────────────┐
│  Vite Dev Server     │────►│  Normal Browser      │
│                      │     │  (developer)         │
└──────────┬───────────┘     └──────────────────────┘
           │
┌──────────▼───────────┐
│  Playwright Browser  │
│  (managed)           │
└──────────────────────┘
```

The AI agent communicates with `iwsdk mcp stdio` over stdio. `iwsdk dev up` records the active workspace runtime, and `iwsdk mcp stdio` resolves that runtime before relaying commands to the Playwright browser via WebSocket, where the IWER runtime processes them (move controllers, trigger inputs, query state). The dev server accepts a command only with the session's command credential, which it writes to `.iwsdk/runtime/command-credential.json` for local tools to read; pages and processes that cannot read that file (on macOS and Linux, other local users among them) cannot send commands. Browser commands automatically resolve the current application, including the runtime frame inside the managed workspace, rather than asking the agent to select a target.

The common browser surface is deliberately small: exactly eight MCP tools provide
screenshots, frame-accurate filmstrips, semantic snapshots, bounded Playwright interaction, uncalibrated
host-browser profiling, structured browser diagnostics, current-app reload, and tab
audio muting. These tools do not provide arbitrary URL navigation. For advanced
development tasks, an operator can explicitly enable
`iwsdk dev up --allow-browser-automation` and run a trusted workspace script with
`iwsdk browser run <script>`. That escape hatch exposes the same managed session
through loopback CDP and is disabled by default.

Your normal browser runs independently with its own XR session, so you can develop and test manually while the agent works in the background.

### Additional MCP Servers

The runtime-first adapter sync can also register optional MCP servers alongside `iwsdk-runtime`:

- **`iwsdk-reference`** — If `@iwsdk/reference` is installed, a local reference server is registered that searches IWSDK source, examples, guides and dependency type definitions. The corpus ships inside the package, so it works offline with no warmup.
- **`metavr`** — If `@meta-quest/metavr` is installed, the MetaVR MCP server is registered. This provides Meta Quest device management, 3D asset search from Meta's asset library, and IWSDK documentation lookup.

These appear automatically in the generated MCP config files when the corresponding packages are present in `node_modules`.

## Two Modes

IWSDK supports two usage modes built on the same managed runtime/editor workspace:

| Mode            | Description                             | Playwright               | DevUI |
| --------------- | --------------------------------------- | ------------------------ | ----- |
| **Collaborate** | You and the AI share the same workspace | Visible, resizable       | On    |
| **Agent**       | AI works autonomously in the background | Headless, fixed viewport | Off   |

Collaborate mode is the default. It opens one visible managed browser containing
the runtime preview and editor, so the dev server does not also open a separate
normal-browser window. Select agent mode explicitly for unattended headless work;
it renders on demand (see [Modes](./modes#rendering-in-headless-sessions)).

See [Modes](./modes) for the full deep dive.

Headless agent sessions can also run the app without a browser, on the [Node runtime](./node-runtime). Started with
`--clock agent`, the app runs on [agent time](./agent-time): it stops between frames, and the agent moves time with
`iwsdk clock advance <length> --until <condition>`. That makes every run repeatable, so an agent can stop on the exact
frame something happens and read values per frame.

## What Can the Agent Do?

The `iwsdk-runtime` MCP server exposes tools across several categories:

- **Session** — Accept, monitor, and end XR sessions
- **Transforms** — Position and orient the headset, controllers, and hands
- **Input** — Trigger selects, manipulate gamepad buttons and axes, switch input modes
- **Browser** — Snapshot and interact with the current app, take screenshots, profile host-browser behavior, read structured diagnostics, and reload the app
- **Scene** — Inspect the Three.js scene hierarchy and object transforms
- **ECS** — Pause/step the simulation, query entities, diff state snapshots
- **Clock** — On agent time, advance until a condition holds, trace values per frame ([Agent Time](./agent-time))

See [MCP Tools Reference](./mcp-tools) for the complete list.

## Next Steps

- [Getting Started](./getting-started) — Set up AI in 5 minutes
- [Modes](./modes) — Understand collaborate and agent modes
- [MCP Tools Reference](./mcp-tools) — The canonical runtime tool surface
- [Workflows](./workflows) — Practical agent workflow patterns
- [Node Runtime](./node-runtime) — Run headless sessions without a browser
- [Agent Time](./agent-time) — Let the agent control the app's clock
