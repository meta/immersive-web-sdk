/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { afterEach, expect, test } from 'vitest';
import type { World } from '../../src/ecs/world.js';
import {
  createMCPRuntime,
  MCPRuntime,
  setMCPRuntimeFactory,
} from '../../src/mcp/mcp-runtime.js';

const world = { update() {} } as unknown as World;

afterEach(() => setMCPRuntimeFactory(null));

test('World.create builds the built-in runtime until a development runtime registers its factory', () => {
  expect(createMCPRuntime(world).constructor).toBe(MCPRuntime);

  class DevRuntime extends MCPRuntime {
    override handles(method: string): boolean {
      return method === 'dev_tool' || super.handles(method);
    }
  }
  setMCPRuntimeFactory((w) => new DevRuntime(w));
  const runtime = createMCPRuntime(world);
  expect(runtime).toBeInstanceOf(DevRuntime);
  expect(runtime.handles('dev_tool')).toBe(true);
  expect(runtime.handles('ecs_pause')).toBe(true);
  // Readiness is core's, whichever runtime is built.
  expect(runtime.initialized).toBe(false);
  expect(runtime.initError).toBeNull();

  setMCPRuntimeFactory(null);
  expect(createMCPRuntime(world).constructor).toBe(MCPRuntime);
});
