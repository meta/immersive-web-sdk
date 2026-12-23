/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { MCPRuntime, World } from '@iwsdk/core';
import { expect, test, vi } from 'vitest';

const registered = vi.hoisted(() => ({ factory: null as unknown }));
vi.mock('@iwsdk/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@iwsdk/core')>()),
  setMCPRuntimeFactory: (factory: unknown) => {
    registered.factory = factory;
  },
}));

test('loading the package registers DevMCPRuntime, which extends core’s MCPRuntime, with core’s hook', async () => {
  const { DevMCPRuntime } = await import('../src/index.js');
  expect(typeof registered.factory).toBe('function');
  const runtime = (registered.factory as (world: World) => MCPRuntime)(
    new World(),
  );
  expect(runtime).toBeInstanceOf(DevMCPRuntime);
  expect(runtime).toBeInstanceOf(MCPRuntime);
  for (const method of ['press_ui', 'ui_placement', 'ecs_set_component']) {
    expect(runtime.handles(method)).toBe(true);
  }
  expect((runtime as InstanceType<typeof DevMCPRuntime>).clock.version).toBe(1);
  expect(runtime.initialized).toBe(false);
});
