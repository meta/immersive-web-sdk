/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The page side of every runtime command: one dispatcher, shared by the browser bridge (ws-client.ts, which calls it
 * for each request on its WebSocket) and the Node runtime (which calls it over IPC through the page global
 * `__IWSDK_PAGE_DISPATCH`; the Node page never opens a bridge socket). The same function answers both, so a tool
 * behaves the same on either runtime by construction.
 */

/** IWER's TargetResolver: turns run_sequence target names into scene points. */
export interface MCPTargetResolver {
  resolve(target: unknown, context: unknown): unknown;
  list?(): unknown[];
}

export interface MCPDevice {
  remote: {
    dispatch(
      method: string,
      params: Record<string, unknown>,
    ): Promise<unknown> | unknown;
    /** Registers how hand sequences resolve target names (IWER 2.7+). */
    setTargetResolver?(resolver: MCPTargetResolver | null): void;
  };
}

/**
 * Interface that any framework can implement to provide MCP tools.
 * The vite plugin will route requests to this runtime when available.
 */
export interface FrameworkMCPRuntime {
  /**
   * False while the app is still initializing (IWSDK: until `World.create`
   * settles). Absent means ready.
   */
  initialized?: boolean;
  /** Release framework-owned resources that must settle before navigation. */
  prepareForReload?(): Promise<void>;
  /**
   * Returns true if this runtime handles the given method.
   */
  handles(method: string): boolean;

  /**
   * Dispatch a method call. Returns result or throws an error. `context.xr` sends IWER methods through this page's
   * dispatcher (a framework operation that moves an emulated device, such as press_ui).
   */
  dispatch(
    method: string,
    params: Record<string, unknown>,
    context?: {
      xr?: (
        method: string,
        params: Record<string, unknown>,
      ) => Promise<unknown>;
    },
  ): Promise<unknown>;

  /** Resolves the target names of emulated hand sequences in the scene. */
  targetResolver?: MCPTargetResolver;

  /** Draw fresh frames before pixels are captured (on-demand render mode). */
  requestRender?(frames?: number): Promise<void>;

  /** Draw every frame until the hold with the returned id is released. */
  acquireRenderHold?(): string;

  /** Release a hold from `acquireRenderHold`. */
  releaseRenderHold?(id: string): boolean;

  /** `'continuous'` or `'on-demand'`. */
  readonly renderMode?: 'continuous' | 'on-demand';

  /** Whether the ECS debug hook has paused system updates. */
  readonly ecsPaused?: boolean;
}

type MCPPageRole = 'app' | 'editor' | 'preview';

declare global {
  interface Window {
    FRAMEWORK_MCP_RUNTIME?: FrameworkMCPRuntime;
    __IWSDK_MCP_TRACE?: boolean;
    __IWSDK_MCP_PAGE_ID?: string;
    __IWSDK_MCP_PAGE_ROLE?: MCPPageRole;
    __IWSDK_MCP_TAB_GENERATION?: number;
    __IWSDK_AGENT_TIME?: boolean;
    /** The Node runtime: commands come over IPC through `__IWSDK_PAGE_DISPATCH` (no bridge socket). */
    __IWSDK_NODE_RUNTIME?: boolean;
    __IWSDK_SCENE_SESSION_ID?: string;
  }
}

/** The dispatcher a Node runtime page exposes as `globalThis.__IWSDK_PAGE_DISPATCH`. */
export type PageDispatch = (
  method: string,
  params: Record<string, unknown>,
) => Promise<unknown>;

/**
 * Dispatch a method call to the appropriate handler. Priority:
 * 1. `reload_page` (only relayed to physical headset pages: the managed runtimes reload on the host side)
 * 2. Framework runtime (IWSDK or any framework providing FRAMEWORK_MCP_RUNTIME)
 * 3. IWER device control (device.remote.dispatch)
 */
export async function dispatchPageCommand(
  device: MCPDevice | null,
  method: string,
  params: Record<string, unknown>,
): Promise<unknown> {
  // Reload the page locally when native XR routing sends this request to the physical browser. Defer teardown so
  // the WebSocket response flushes.
  if (method === 'reload_page') {
    // Quest can leave a blank, disconnected page when navigation tears down an active immersive session. Let its
    // owner finish XR teardown first.
    await window.FRAMEWORK_MCP_RUNTIME?.prepareForReload?.();
    // Quest may serve a script-free offline MHTML snapshot even for an ordinary same-URL navigation. Request a
    // fresh document; bootstrap removes the private query without adding a browser history entry.
    const nonce = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const url = window.location.href.replace(
      /^[^#]*/u,
      (address) =>
        `${address}${address.includes('?') ? '&' : '?'}__iwsdk_reload=${nonce}`,
    );
    setTimeout(() => window.location.replace(url), 50);
    return { success: true, message: 'Page reload initiated' };
  }

  // The player rig is no IWER device: the framework knows where it is.
  if (
    method === 'get_transform' &&
    params.device === 'player' &&
    window.FRAMEWORK_MCP_RUNTIME?.handles('get_player_transform')
  ) {
    return window.FRAMEWORK_MCP_RUNTIME.dispatch('get_player_transform', {});
  }

  if (window.FRAMEWORK_MCP_RUNTIME?.handles(method)) {
    return window.FRAMEWORK_MCP_RUNTIME.dispatch(method, params, {
      xr: (xrMethod, xrParams) =>
        dispatchPageCommand(device, xrMethod, xrParams),
    });
  }

  // All other methods go to IWER's RemoteControlInterface when this page owns an emulated device. Workspace-only
  // editor pages deliberately use a device-less bridge so browser-first apps keep native non-XR behavior.
  if (device == null) {
    throw new Error(
      `Method "${method}" requires IWER device emulation and is unavailable in this workspace-only page`,
    );
  }
  if (method === 'accept_session' || method === 'end_session') {
    // IWER throws when the session is already in the requested state ("No session has been offered" once one is
    // active, "No active session"), and agents routinely ask again. Treat a request for the current state as done.
    const status = await device.remote.dispatch('get_session_status', {});
    const active = (status as { sessionActive?: unknown } | null)
      ?.sessionActive;
    if (method === 'accept_session' && active === true) {
      return { success: true, alreadyActive: true };
    }
    if (method === 'end_session' && active === false) {
      return { success: true, alreadyEnded: true };
    }
  }
  return device.remote.dispatch(method, resolveEntityPositions(method, params));
}

/** The Node runtime's entry point: the dispatcher bound to this page's emulated device, on a page global. */
export function exposePageDispatch(device: MCPDevice | null): void {
  (
    globalThis as { __IWSDK_PAGE_DISPATCH?: PageDispatch }
  ).__IWSDK_PAGE_DISPATCH = (method, params) =>
    dispatchPageCommand(device, method, params ?? {});
}

/**
 * `xr` methods whose `position`/`target` (and `moves[].position`, `steps[].target`/`steps[].position`) may name an
 * entity.
 */
const POSITION_METHODS = new Set([
  'set_transform',
  'look_at',
  'animate_to',
  'run_sequence',
]);

/**
 * One way to name entities, in conditions and `xr` inputs (agent time): `"#12"` and the built-ins
 * (`player`, `headset`/`head`, `controller-*`, `hand-*`) become rig-space positions now, when the command is sent;
 * `'name'`/`"name"` lose their quotes and go to IWER as target names, which it follows while the input runs. Without
 * the framework's resolver (older cores, pages without IWSDK) the params pass through unchanged.
 */
function resolveEntityPositions(
  method: string,
  params: Record<string, unknown>,
): Record<string, unknown> {
  if (!POSITION_METHODS.has(method)) {
    return params;
  }
  const clock = (
    window.FRAMEWORK_MCP_RUNTIME as
      | {
          clock?: {
            rigPosition?(
              text: string,
            ):
              | { ok: true; position: { x: number; y: number; z: number } }
              | { ok: false; error: { code: string; message: string } };
          };
        }
      | undefined
  )?.clock;
  const resolve = (value: unknown): unknown => {
    if (typeof value !== 'string') {
      return value;
    }
    const quoted = /^'(.*)'$|^"(.*)"$/.exec(value);
    if (quoted) {
      return quoted[1] ?? quoted[2];
    }
    if (
      !clock?.rigPosition ||
      !/^#\d+$|^(player|headset|head|controller-(left|right)|hand-(left|right))$/.test(
        value,
      )
    ) {
      return value;
    }
    const resolved = clock.rigPosition(value);
    if (!resolved.ok) {
      throw Object.assign(new Error(resolved.error.message), {
        code: resolved.error.code,
      });
    }
    return resolved.position;
  };
  const out: Record<string, unknown> = { ...params };
  for (const key of ['position', 'target']) {
    if (key in out) {
      out[key] = resolve(out[key]);
    }
  }
  if (method === 'run_sequence' && Array.isArray(out.steps)) {
    // A step's `target` is a name IWER resolves (quotes dropped, also in `{name}`); `#12` and the built-ins have no
    // name there, so they become the step's `position` instead.
    out.steps = out.steps.map((step) => {
      if (!step || typeof step !== 'object') {
        return step;
      }
      const next: Record<string, unknown> = { ...(step as object) };
      if ('position' in next) {
        next.position = resolve(next.position);
      }
      const target = next.target;
      if (typeof target === 'string') {
        const resolved = resolve(target);
        if (typeof resolved === 'string') {
          next.target = resolved;
        } else {
          delete next.target;
          next.position = resolved;
        }
      } else if (
        target &&
        typeof target === 'object' &&
        typeof (target as { name?: unknown }).name === 'string'
      ) {
        const name = resolve((target as { name: string }).name);
        if (typeof name === 'string') {
          next.target = { ...(target as object), name };
        }
      }
      return next;
    });
  }
  if (Array.isArray(out.moves)) {
    out.moves = out.moves.map((move) =>
      move && typeof move === 'object'
        ? {
            ...(move as Record<string, unknown>),
            ...('position' in (move as Record<string, unknown>)
              ? {
                  position: resolve((move as Record<string, unknown>).position),
                }
              : {}),
          }
        : move,
    );
  }
  return out;
}
