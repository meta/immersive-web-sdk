/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * @iwsdk/dev-runtime: the in-page development tools of IWSDK (agent time's conditions, traces and digest, `xr
 * press-ui`, `ui placement`, the read-only scene/ECS/UI inspection tools). Development only: vite-plugin-dev loads
 * this module into a served page, in a script ahead of the app's, so the registration below runs before the app's
 * World.create. Apps never import it, and production builds never contain it.
 *
 * Importing it registers {@link DevMCPRuntime} with @iwsdk/core's development hook (`setMCPRuntimeFactory`): the
 * page's `window.FRAMEWORK_MCP_RUNTIME` is then a DevMCPRuntime, which extends core's MCPRuntime.
 *
 * @packageDocumentation
 */

import { setMCPRuntimeFactory } from '@iwsdk/core';
import { useLocalFiles } from './local-files.js';
import { DevMCPRuntime } from './mcp-runtime.js';

setMCPRuntimeFactory((world) => new DevMCPRuntime(world));

const { __IWSDK_LOCAL_FILES: localFiles } = globalThis as {
  __IWSDK_LOCAL_FILES?: Array<[pattern: string, path: string]>;
};
if (localFiles) {
  useLocalFiles(localFiles);
}

export { DevMCPRuntime };
export { SceneTargetResolver } from './target-resolver.js';
export type {
  ClockEcsChange,
  ClockEntityInfo,
  ClockError,
  ClockErrorCode,
  ClockFacts,
  ClockFinishResult,
  ClockFrameResult,
  ClockPrepareRequest,
  ClockPrepareResult,
  Fired as ClockFired,
  IwsdkClockRuntime,
  TracePoint as ClockTracePoint,
  TraceSummary as ClockTraceSummary,
  Unmet as ClockUnmet,
} from './clock/types.js';
export type { TargetSummary } from './target-resolver.js';
export type { ComponentFieldInfo } from './ecs-debug-tools.js';
export type { UiElementInspection, UiInspectParams } from './ui-debug-tools.js';
