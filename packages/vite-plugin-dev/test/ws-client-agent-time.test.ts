/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The page dispatcher on agent time: `xr` positions that name entities (`"#12"`, built-ins) are resolved to rig-space
 * positions through `FRAMEWORK_MCP_RUNTIME.clock.rigPosition`, and the Node runtime's page dispatcher
 * (`__IWSDK_PAGE_DISPATCH`) and the browser bridge's make the same calls.
 */
import { RUNTIME_OPERATIONS } from '@iwsdk/cli/contract';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { managedPageInitScripts } from '../src/managed-browser/managed-page-init.js';
import {
  NODE_RUNTIME_PAGE_SCRIPT,
  nodeRoute,
} from '../src/managed-browser/node-session-host.js';
import { exposePageDispatch } from '../src/mcp/page-dispatch.js';
import { MCPWebSocketClient } from '../src/mcp/ws-client.js';

type Win = Record<string, unknown>;

let originalWindow: unknown;
let originalSessionStorage: PropertyDescriptor | undefined;
let storage: {
  getItem: ReturnType<typeof vi.fn>;
  setItem: ReturnType<typeof vi.fn>;
};
let device: { remote: { dispatch: ReturnType<typeof vi.fn> } };

beforeEach(() => {
  originalWindow = (globalThis as Win).window;
  originalSessionStorage = Object.getOwnPropertyDescriptor(
    globalThis,
    'sessionStorage',
  );
  storage = { getItem: vi.fn(() => null), setItem: vi.fn() };
  Object.defineProperty(globalThis, 'sessionStorage', {
    value: storage,
    configurable: true,
    writable: true,
  });
  (globalThis as Win).window = {
    history: { state: null, replaceState: vi.fn() },
    location: {
      protocol: 'http:',
      hostname: '127.0.0.1',
      pathname: '/',
      port: '5173',
      href: 'http://127.0.0.1:5173/',
      replace: vi.fn(),
      reload: vi.fn(),
    },
  };
  device = { remote: { dispatch: vi.fn(async () => ({ success: true })) } };
});

afterEach(() => {
  (globalThis as Win).window = originalWindow;
  if (originalSessionStorage) {
    Object.defineProperty(globalThis, 'sessionStorage', originalSessionStorage);
  } else {
    delete (globalThis as Win).sessionStorage;
  }
  vi.restoreAllMocks();
});

const win = () => (globalThis as Win).window as Win;

describe('the Node runtime page', () => {
  test('its init scripts mark it as the Node runtime on agent time (no bridge); Chromium pages are not', () => {
    const shared = managedPageInitScripts({
      renderMode: 'on-demand',
      traceEnabled: false,
    });
    const page: Win = { addEventListener: () => {} };
    for (const script of [...shared, NODE_RUNTIME_PAGE_SCRIPT]) {
      new Function('window', script)(page);
    }
    expect(page).toMatchObject({
      __IWSDK_AGENT_TIME: true,
      __IWSDK_NODE_RUNTIME: true,
    });
    expect(shared.join('\n')).not.toContain('__IWSDK_NODE_RUNTIME');
  });
});

describe('entity names in xr positions', () => {
  function dispatch(method: string, params: Record<string, unknown>) {
    const client = new MCPWebSocketClient(device as never);
    return (
      client as unknown as {
        dispatch(m: string, p: Record<string, unknown>): Promise<unknown>;
      }
    ).dispatch(method, params);
  }

  function withResolver() {
    const rigPosition = vi.fn((text: string) =>
      text === '#404'
        ? {
            ok: false as const,
            error: {
              code: 'clock_entity_not_found',
              message: 'no entity #404',
            },
          }
        : {
            ok: true as const,
            position: { x: text.length, y: 1, z: -2 },
          },
    );
    win().FRAMEWORK_MCP_RUNTIME = {
      handles: () => false,
      dispatch: vi.fn(),
      clock: { rigPosition },
    };
    return rigPosition;
  }

  test('#12 and built-ins become rig-space positions; quoted names lose their quotes', async () => {
    const rigPosition = withResolver();
    await dispatch('look_at', { device: 'headset', target: '#12' });
    expect(device.remote.dispatch).toHaveBeenLastCalledWith('look_at', {
      device: 'headset',
      target: { x: 3, y: 1, z: -2 },
    });
    for (const name of [
      'player',
      'headset',
      'head',
      'controller-left',
      'controller-right',
      'hand-left',
      'hand-right',
    ]) {
      await dispatch('set_transform', {
        device: 'controller-left',
        position: name,
      });
      expect(device.remote.dispatch).toHaveBeenLastCalledWith('set_transform', {
        device: 'controller-left',
        position: { x: name.length, y: 1, z: -2 },
      });
    }
    await dispatch('animate_to', {
      device: 'controller-right',
      position: "'mug'",
      duration: 0.5,
      moves: [
        { device: 'controller-left', position: '"tray"' },
        { device: 'hand-right', position: '#7' },
        { device: 'headset', rotate: { axis: 'y', degrees: 90 } },
      ],
    });
    expect(device.remote.dispatch).toHaveBeenLastCalledWith('animate_to', {
      device: 'controller-right',
      position: 'mug',
      duration: 0.5,
      moves: [
        { device: 'controller-left', position: 'tray' },
        { device: 'hand-right', position: { x: 2, y: 1, z: -2 } },
        { device: 'headset', rotate: { axis: 'y', degrees: 90 } },
      ],
    });
    // Quoted names are not resolved here: IWER follows them while the input runs.
    expect(rigPosition).not.toHaveBeenCalledWith("'mug'");
    expect(rigPosition).not.toHaveBeenCalledWith('mug');
  });

  test('run_sequence steps: #12 and built-ins become positions, quoted names lose their quotes', async () => {
    withResolver();
    await dispatch('run_sequence', {
      device: 'hand-right',
      steps: [
        { target: '#18', press: {} },
        { target: "'Map Pin 1'", press: {} },
        { target: { name: '"lid"', face: 'top' }, pinch: 1 },
        { target: 'plain name' },
        { position: 'head', duration: 0.5 },
        { duration: 1 },
      ],
    });
    expect(device.remote.dispatch).toHaveBeenLastCalledWith('run_sequence', {
      device: 'hand-right',
      steps: [
        { position: { x: 3, y: 1, z: -2 }, press: {} },
        { target: 'Map Pin 1', press: {} },
        { target: { name: 'lid', face: 'top' }, pinch: 1 },
        { target: 'plain name' },
        { position: { x: 4, y: 1, z: -2 }, duration: 0.5 },
        { duration: 1 },
      ],
    });
  });

  test('other params, plain names, objects and other methods are left alone', async () => {
    const rigPosition = withResolver();
    const position = { x: 1, y: 2, z: 3 };
    await dispatch('set_transform', {
      device: 'headset',
      position,
      orientation: '#3',
    });
    expect(device.remote.dispatch).toHaveBeenLastCalledWith('set_transform', {
      device: 'headset',
      position,
      orientation: '#3',
    });
    await dispatch('look_at', { device: 'headset', target: 'mug' });
    expect(device.remote.dispatch).toHaveBeenLastCalledWith('look_at', {
      device: 'headset',
      target: 'mug',
    });
    await dispatch('get_transform', { device: 'headset', target: '#12' });
    expect(device.remote.dispatch).toHaveBeenLastCalledWith('get_transform', {
      device: 'headset',
      target: '#12',
    });
    expect(rigPosition).not.toHaveBeenCalled();
  });

  test("a name the resolver can't find fails with its clock_* code", async () => {
    withResolver();
    await expect(
      dispatch('look_at', { device: 'headset', target: '#404' }),
    ).rejects.toMatchObject({ code: 'clock_entity_not_found' });
    expect(device.remote.dispatch).not.toHaveBeenCalled();
  });

  test('without the framework resolver (older cores) #12 passes through; quotes are still stripped', async () => {
    await dispatch('look_at', { device: 'headset', target: '#12' });
    expect(device.remote.dispatch).toHaveBeenLastCalledWith('look_at', {
      device: 'headset',
      target: '#12',
    });
    await dispatch('look_at', { device: 'headset', target: "'it''s'" });
    expect(device.remote.dispatch).toHaveBeenLastCalledWith('look_at', {
      device: 'headset',
      target: "it''s",
    });
  });
});

describe('one page dispatcher for both runtimes', () => {
  test("the Node page's __IWSDK_PAGE_DISPATCH and the bridge's dispatch make the same calls", async () => {
    win().FRAMEWORK_MCP_RUNTIME = {
      handles: (m: string) => m === 'ecs_query',
      dispatch: vi.fn(async (m: string) => ({ framework: m })),
      clock: {
        rigPosition: () => ({ ok: true, position: { x: 1, y: 2, z: 3 } }),
      },
    };
    exposePageDispatch(device as never);
    const viaNode = (globalThis as Win).__IWSDK_PAGE_DISPATCH as (
      m: string,
      p: Record<string, unknown>,
    ) => Promise<unknown>;
    const viaBridge = (m: string, p: Record<string, unknown>) =>
      (
        new MCPWebSocketClient(device as never) as unknown as {
          dispatch(m: string, p: Record<string, unknown>): Promise<unknown>;
        }
      ).dispatch(m, p);
    for (const [method, params] of [
      ['ecs_query', { name: 'x' }],
      ['look_at', { device: 'headset', target: '#12' }],
      ['get_session_status', {}],
    ] as const) {
      device.remote.dispatch.mockClear();
      const a = await viaNode(method, params);
      const nodeCalls = device.remote.dispatch.mock.calls.slice();
      device.remote.dispatch.mockClear();
      const b = await viaBridge(method, params);
      expect(a).toEqual(b);
      expect(device.remote.dispatch.mock.calls).toEqual(nodeCalls);
    }
    delete (globalThis as Win).__IWSDK_PAGE_DISPATCH;
  });

  test('every managed-app operation has one route on Node; every page-routed one makes the same calls as the bridge', async () => {
    win().FRAMEWORK_MCP_RUNTIME = {
      handles: (m: string) => m.startsWith('ecs_') || m.startsWith('scene_'),
      dispatch: vi.fn(async (m: string, p: unknown) => ({ framework: m, p })),
      clock: {
        rigPosition: () => ({ ok: true, position: { x: 1, y: 2, z: 3 } }),
      },
    };
    exposePageDispatch(device as never);
    const viaNode = (globalThis as Win).__IWSDK_PAGE_DISPATCH as (
      m: string,
      p: Record<string, unknown>,
    ) => Promise<unknown>;
    const viaBridge = (m: string, p: Record<string, unknown>) =>
      (
        new MCPWebSocketClient(device as never) as unknown as {
          dispatch(m: string, p: Record<string, unknown>): Promise<unknown>;
        }
      ).dispatch(m, p);
    const outcome = async (
      call: (m: string, p: Record<string, unknown>) => Promise<unknown>,
      method: string,
    ) => {
      device.remote.dispatch.mockClear();
      const value = await call(method, {}).then(
        (result) => ({ result }),
        (error) => ({ error: String(error?.code ?? error?.message) }),
      );
      return { ...value, calls: device.remote.dispatch.mock.calls.slice() };
    };
    const routes: Record<string, string[]> = {};
    // Every managed-app operation (`runtime`: the page's; `host`: the dev server's on the page); `server` tools never
    // reach a runtime.
    for (const op of RUNTIME_OPERATIONS.filter(
      (o) => o.execution !== 'server',
    )) {
      const route = nodeRoute(op.wsMethod);
      (routes[route] ??= []).push(op.wsMethod);
      if (route === 'page') {
        expect(await outcome(viaNode, op.wsMethod), op.wsMethod).toEqual(
          await outcome(viaBridge, op.wsMethod),
        );
      }
    }
    expect(Object.keys(routes).sort()).toEqual([
      'clock_owns_time',
      'editor_unavailable',
      'host',
      'page',
      'session',
    ]);
    expect(routes.page!.length).toBeGreaterThan(20);
    expect(routes.session).toEqual(
      expect.arrayContaining(['screenshot', 'browser_interact', 'reload_page']),
    );
    expect(routes.clock_owns_time).toEqual(
      expect.arrayContaining(['ecs_pause', 'ecs_step']),
    );
    delete (globalThis as Win).__IWSDK_PAGE_DISPATCH;
  });
});
