/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { MCPRuntime, type World } from '@iwsdk/core';
import { ecsCheckReload } from './check-reload.js';
import { ClockRuntime } from './clock/clock-runtime.js';
import type { IwsdkClockRuntime } from './clock/types.js';
import {
  installDebugHook,
  isEcsPaused,
  ecsPause,
  ecsResume,
  ecsStep,
  ecsQueryEntity,
  ecsFindEntities,
  ecsListSystems,
  ecsListComponents,
  ecsToggleSystem,
  ecsSetComponent,
  ecsSnapshot,
  ecsDiff,
} from './ecs-debug-tools.js';
import { installHotSystems, type HotSystems } from './hot-systems.js';
import { playerTransform, pressUi, type XrDispatch } from './press-ui.js';
import {
  getObjectTransform,
  getRenderStats,
  getSceneHierarchy,
} from './scene-tools.js';
import { SceneTargetResolver } from './target-resolver.js';
import { uiInspect } from './ui-debug-tools.js';
import { uiPlacement } from './ui-placement.js';

// Before the app's modules: they report their systems as they load.
const hotSystems = installHotSystems(isAgentTime);

const SUPPORTED_METHODS = [
  'get_scene_hierarchy',
  'get_object_transform',
  'get_render_stats',
  'ecs_pause',
  'ecs_resume',
  'ecs_step',
  'ecs_query_entity',
  'ecs_find_entities',
  'ecs_list_systems',
  'ecs_list_components',
  'ecs_toggle_system',
  'ecs_set_component',
  'ecs_snapshot',
  'ecs_diff',
  'ecs_check_reload',
  'ui_inspect',
  'ui_list_assets',
  'ui_placement',
  'press_ui',
  'get_player_transform',
] as const;
type SupportedMethod = (typeof SUPPORTED_METHODS)[number];

/**
 * The development MCP runtime: @iwsdk/core's MCPRuntime (readiness, render holds, reload) extended with the
 * development tools of this package, agent time's page side (`clock`) and the read-only target resolver. Registered
 * with core's `setMCPRuntimeFactory` when this package is loaded (see index.ts), so World.create builds it as
 * `window.FRAMEWORK_MCP_RUNTIME` in development.
 *
 * @category Runtime
 */
export class DevMCPRuntime extends MCPRuntime {
  /**
   * Agent-controlled time's page side: condition evaluation, traces and the
   * determinism digest. The Node runtime's scheduler calls it between frames.
   */
  readonly clock: IwsdkClockRuntime;

  /** Replaces edited systems in place (`dev.hotSystems`). The Node runtime's host reads what an edit did here. */
  readonly hotSystems: HotSystems = hotSystems;

  constructor(world: World) {
    super(world);
    installDebugHook(world);
    // This package's resolver (read-only measuring, UI owners) replaces core's: vite-plugin-dev registers
    // `targetResolver` with IWER. Same shape; a separate class, so it is assigned past core's declared type.
    (this as { targetResolver: unknown }).targetResolver =
      new SceneTargetResolver(world);
    this.clock = new ClockRuntime(world);
    this.hotSystems.attach(world);
  }

  /**
   * Whether `ecs_pause` is in effect (this package's ECS debug hook). Lets the development bridge restore the
   * caller's pause state after a sequence that pauses for its own steps.
   */
  override get ecsPaused(): boolean {
    return isEcsPaused();
  }

  /**
   * Returns true if this runtime handles the given method.
   * Used by vite-plugin-dev to route requests appropriately.
   */
  override handles(method: string): boolean {
    return SUPPORTED_METHODS.includes(method as SupportedMethod);
  }

  /**
   * Dispatch a method call. Returns result or throws an error.
   * @param method - The MCP tool name (e.g., 'get_scene_hierarchy')
   * @param params - Parameters passed to the tool
   * @param context - `xr`: the page's dispatcher for IWER methods (press_ui aims and selects through it)
   * @returns Promise resolving to the tool result
   */
  override async dispatch(
    method: string,
    params: Record<string, unknown>,
    context: { xr?: XrDispatch } = {},
  ): Promise<unknown> {
    switch (method) {
      case 'press_ui':
        return pressUi(this.world, params, context.xr);
      case 'ui_placement':
        return uiPlacement(this.world);
      case 'get_player_transform':
        return playerTransform(this.world);
      case 'get_scene_hierarchy':
        return getSceneHierarchy(this.world, params);
      case 'get_object_transform':
        return getObjectTransform(this.world, params);
      case 'get_render_stats':
        // renderer.info describes the last drawn frame. On agent time the
        // clock owns frames, so answer from the last one drawn.
        if (this.world.renderMode === 'on-demand' && !isAgentTime()) {
          await this.drawFrameForStats();
        }
        return getRenderStats(this.world);
      case 'ecs_pause':
        return ecsPause(this.world);
      case 'ecs_resume':
        return ecsResume(this.world);
      case 'ecs_step':
        return ecsStep(this.world, params);
      case 'ecs_query_entity':
        return ecsQueryEntity(this.world, params);
      case 'ecs_find_entities':
        return ecsFindEntities(this.world, params);
      case 'ecs_list_systems':
        return ecsListSystems(this.world);
      case 'ecs_list_components':
        return ecsListComponents();
      case 'ecs_toggle_system':
        return ecsToggleSystem(this.world, params);
      case 'ecs_set_component':
        return ecsSetComponent(this.world, params);
      case 'ecs_snapshot':
        return ecsSnapshot(this.world, params);
      case 'ecs_diff':
        return ecsDiff(this.world, params);
      case 'ecs_check_reload':
        return ecsCheckReload(this.world, this.hotSystems, params);
      case 'ui_inspect':
        return uiInspect(this.world, params);
      case 'ui_list_assets':
        // Served by the scene editor where one runs; the app answers it too,
        // for runtimes without an editor (the Node runtime). Same result shape.
        return uiListAssets(this.world, params);
      default:
        throw new Error(
          `Unknown IWSDK method '${method}'. Available methods: ${SUPPORTED_METHODS.join(', ')}`,
        );
    }
  }
}

/** Set by the development plugin on agent-time pages (`--clock agent`). */
function isAgentTime(): boolean {
  return (
    (globalThis as { __IWSDK_AGENT_TIME?: unknown }).__IWSDK_AGENT_TIME === true
  );
}

/** UIKitML entries of the world's asset manifest, optionally filtered by id and name. */
function uiListAssets(world: World, params: Record<string, unknown>) {
  const query =
    typeof params.query === 'string' && params.query.length > 0
      ? params.query.toLowerCase()
      : undefined;
  const assets = (world.assets?.catalog() ?? []).filter(
    (asset) =>
      asset.kind === 'uikitml' &&
      (query == null ||
        `${asset.id} ${asset.name ?? ''}`.toLowerCase().includes(query)),
  );
  return { assets };
}
