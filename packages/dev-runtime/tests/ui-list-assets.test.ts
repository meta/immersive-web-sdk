/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { expect, test } from 'vitest';
import { DevMCPRuntime as MCPRuntime } from '../src/mcp-runtime.js';

// The app answers ui_list_assets for runtimes without a scene editor (the Node runtime), with the editor's shape.
test('ui_list_assets lists the UIKitML manifest entries, filtered by id and name', async () => {
  const world = {
    update() {},
    assets: {
      catalog: () => [
        { id: 'robot', kind: 'gltf', name: 'Robot' },
        {
          id: 'welcome',
          kind: 'uikitml',
          name: 'Welcome Panel',
          url: '/ui/welcome.json',
        },
        {
          id: 'settings',
          kind: 'uikitml',
          name: 'settings',
          url: '/ui/settings.json',
        },
      ],
    },
  };
  const runtime = new MCPRuntime(world as any);
  expect(runtime.handles('ui_list_assets')).toBe(true);
  expect(await runtime.dispatch('ui_list_assets', {})).toEqual({
    assets: [
      {
        id: 'welcome',
        kind: 'uikitml',
        name: 'Welcome Panel',
        url: '/ui/welcome.json',
      },
      {
        id: 'settings',
        kind: 'uikitml',
        name: 'settings',
        url: '/ui/settings.json',
      },
    ],
  });
  expect(await runtime.dispatch('ui_list_assets', { query: 'PANEL' })).toEqual({
    assets: [
      {
        id: 'welcome',
        kind: 'uikitml',
        name: 'Welcome Panel',
        url: '/ui/welcome.json',
      },
    ],
  });
});
