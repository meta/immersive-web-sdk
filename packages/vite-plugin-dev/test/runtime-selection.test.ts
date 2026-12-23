/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { describe, expect, it } from 'vitest';
import { managedPageInitScripts } from '../src/managed-browser/managed-page-init.js';
import {
  checkNodeRuntimeAvailability,
  resolveRuntimeRequest,
  RuntimeSelectionError,
  selectManagedRuntime,
} from '../src/managed-browser/runtime-selection.js';

const supported = async () => ({
  supported: true,
  native: {
    addonPath: '/x/iwn_native.node',
    addonVersion: '0',
    bootstrapPath: '/x/b.js',
    pagePreludes: [],
    workerPreludes: [],
    canvas2dFontDir: '/x/fonts',
  },
});
const unsupported = async () => ({
  supported: false,
  reason: '@iwer/native-node is not installed',
});

describe('runtime request precedence', () => {
  it('prefers --runtime, then IWSDK_RUNTIME, then iwsdk.config.json, else chromium', () => {
    expect(
      resolveRuntimeRequest(
        { IWSDK_DEV_RUNTIME: 'node', IWSDK_RUNTIME: 'auto' },
        'chromium',
      ),
    ).toEqual({
      requested: 'node',
      source: '--runtime (IWSDK_DEV_RUNTIME)',
    });
    expect(
      resolveRuntimeRequest({ IWSDK_RUNTIME: 'auto' }, 'node').requested,
    ).toBe('auto');
    expect(resolveRuntimeRequest({}, 'node')).toEqual({
      requested: 'node',
      source: 'iwsdk.config.json dev.runtime',
    });
    expect(resolveRuntimeRequest({}, undefined)).toEqual({
      requested: 'chromium',
      source: 'default',
    });
    expect(() =>
      resolveRuntimeRequest({ IWSDK_RUNTIME: 'firefox' }, undefined),
    ).toThrow(/IWSDK_RUNTIME must be one of/);
  });
});

describe('runtime selection', () => {
  it('runs node when requested and supported', async () => {
    const { selection, support } = await selectManagedRuntime({
      requested: 'node',
      source: 'IWSDK_RUNTIME',
      headless: true,
      checkNodeSupport: supported,
    });
    expect(selection).toMatchObject({
      selected: 'node',
      reason: 'requested by IWSDK_RUNTIME',
    });
    expect(support?.supported).toBe(true);
  });

  it('refuses node with an actionable error when unsupported or headed', async () => {
    await expect(
      selectManagedRuntime({
        requested: 'node',
        source: 'x',
        headless: true,
        checkNodeSupport: unsupported,
      }),
    ).rejects.toThrow(
      /cannot run here: @iwer\/native-node is not installed.*--runtime chromium/,
    );
    await expect(
      selectManagedRuntime({
        requested: 'node',
        source: 'x',
        headless: false,
        checkNodeSupport: supported,
      }),
    ).rejects.toBeInstanceOf(RuntimeSelectionError);
  });

  it('passes a coded support failure on (vc_runtime_missing) with its details; the node-only CLI names no restart command', async () => {
    const details = {
      missingDlls: ['VCRUNTIME140.dll'],
      install: { winget: 'winget install x', needsAdmin: true },
    };
    const vcMissing = async () => ({
      supported: false,
      reason: 'the Microsoft Visual C++ Redistributable (x64) is not installed',
      code: 'vc_runtime_missing',
      details,
    });
    const saved = process.env.IWSDK_CLI_PROFILE;
    process.env.IWSDK_CLI_PROFILE = 'node-agent';
    try {
      const error = await selectManagedRuntime({
        requested: 'node',
        source: 'x',
        headless: true,
        checkNodeSupport: vcMissing,
      }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(RuntimeSelectionError);
      expect(error).toMatchObject({
        code: 'runtime_unavailable',
        reason: 'vc_runtime_missing',
        details,
        message:
          'The Node runtime cannot run here: the Microsoft Visual C++ Redistributable (x64) is not installed.',
      });
    } finally {
      if (saved === undefined) {
        delete process.env.IWSDK_CLI_PROFILE;
      } else {
        process.env.IWSDK_CLI_PROFILE = saved;
      }
    }
    // Without a code: no reason, as before.
    const plain = await selectManagedRuntime({
      requested: 'node',
      source: 'x',
      headless: true,
      checkNodeSupport: unsupported,
    }).catch((e: unknown) => e);
    expect((plain as RuntimeSelectionError).reason).toBeUndefined();
    expect((plain as RuntimeSelectionError).details).toBeUndefined();
  });

  it('node is agent time only: real time refuses it, and auto picks it only for agent time', async () => {
    await expect(
      selectManagedRuntime({
        requested: 'node',
        source: 'x',
        headless: true,
        checkNodeSupport: supported,
        clock: 'realtime',
      }),
    ).rejects.toThrow(/agent time only/);
    for (const clock of ['realtime', null] as const) {
      const auto = await selectManagedRuntime({
        requested: 'auto',
        source: 'x',
        headless: true,
        checkNodeSupport: supported,
        hasGpu: () => false,
        platform: 'linux',
        clock,
      });
      expect(auto.selection).toMatchObject({
        selected: 'chromium',
        reason: expect.stringContaining('real time runs in Chromium'),
      });
    }
  });

  it('auto falls back to chromium with the reason', async () => {
    const pick = (
      overrides: Partial<Parameters<typeof selectManagedRuntime>[0]>,
    ) =>
      selectManagedRuntime({
        requested: 'auto',
        source: 'IWSDK_RUNTIME',
        headless: true,
        checkNodeSupport: supported,
        hasGpu: () => false,
        platform: 'linux',
        clock: 'agent',
        ...overrides,
      }).then((r) => r.selection);
    expect(await pick({})).toMatchObject({ selected: 'node' });
    expect(await pick({ headless: false })).toMatchObject({
      selected: 'chromium',
      reason: 'auto: headed sessions use Chromium',
    });
    expect(await pick({ hasGpu: () => true })).toMatchObject({
      selected: 'chromium',
      reason: expect.stringContaining('/dev/dri'),
    });
    expect(await pick({ platform: 'darwin' })).toMatchObject({
      selected: 'chromium',
      reason: expect.stringMatching(
        /^auto: darwin hosts have a GPU.*--runtime node/,
      ),
    });
    expect(await pick({ checkNodeSupport: unsupported })).toMatchObject({
      selected: 'chromium',
      reason: expect.stringContaining('not installed'),
    });
  });
});

describe('Node runtime availability (optional @iwsdk/runtime-node)', () => {
  it('answers for Node < 24 without loading the package', async () => {
    let imported = false;
    const support = await checkNodeRuntimeAvailability({
      nodeVersion: '22.12.0',
      importRuntimeNode: async () => {
        imported = true;
        throw new Error('must not load');
      },
    });
    expect(imported).toBe(false);
    expect(support).toEqual({
      supported: false,
      reason:
        'the Node runtime needs Node 24 or later; this dev server runs on Node 22.12.0',
    });
  });

  it('says how to install it when the optional package is missing', async () => {
    const support = await checkNodeRuntimeAvailability({
      nodeVersion: '24.10.0',
      importRuntimeNode: async () => {
        throw Object.assign(
          new Error(
            "Cannot find package '@iwsdk/runtime-node' imported from /app/node_modules/@iwsdk/vite-plugin-dev/dist/index.js\nRequire stack:",
          ),
          { code: 'ERR_MODULE_NOT_FOUND' },
        );
      },
    });
    expect(support.supported).toBe(false);
    expect(support.reason).toContain(
      "@iwsdk/runtime-node is not installed (Cannot find package '@iwsdk/runtime-node'",
    );
    expect(support.reason).toContain(
      'npm install --save-dev @iwsdk/runtime-node',
    );
    expect(support.reason).not.toContain('Require stack');
  });

  it('passes the project root to the package check and never throws', async () => {
    const roots: Array<string | undefined> = [];
    expect(
      await checkNodeRuntimeAvailability({
        projectRoot: '/app',
        nodeVersion: '24.10.0',
        importRuntimeNode: async () => ({
          checkNodeRuntimeSupport: async (options) => {
            roots.push(options?.projectRoot);
            return supported();
          },
        }),
      }),
    ).toMatchObject({ supported: true });
    expect(roots).toEqual(['/app']);
    expect(
      await checkNodeRuntimeAvailability({
        nodeVersion: '24.10.0',
        importRuntimeNode: async () => ({
          checkNodeRuntimeSupport: async () => {
            throw new Error('boom');
          },
        }),
      }),
    ).toEqual({ supported: false, reason: 'boom' });
  });

  it('explicit node turns a missing package into an actionable error; auto falls back', async () => {
    const missing = () =>
      checkNodeRuntimeAvailability({
        nodeVersion: '24.10.0',
        importRuntimeNode: async () => {
          throw new Error("Cannot find package '@iwsdk/runtime-node'");
        },
      });
    await expect(
      selectManagedRuntime({
        requested: 'node',
        source: '--runtime (IWSDK_DEV_RUNTIME)',
        headless: true,
        checkNodeSupport: missing,
      }),
    ).rejects.toThrow(
      /requested by --runtime \(IWSDK_DEV_RUNTIME\) but cannot run here: @iwsdk\/runtime-node is not installed .*`npm install --save-dev @iwsdk\/runtime-node` \(it needs Node 24 or later\)\. Fix that, or use --runtime chromium\./,
    );
    const auto = await selectManagedRuntime({
      requested: 'auto',
      source: 'IWSDK_RUNTIME',
      headless: true,
      platform: 'linux',
      hasGpu: () => false,
      checkNodeSupport: missing,
      clock: 'agent',
    });
    expect(auto.selection.selected).toBe('chromium');
    expect(auto.selection.reason).toMatch(
      /^auto: the Node runtime is unavailable \(@iwsdk\/runtime-node is not installed/,
    );
  });
});

describe('managed page init scripts', () => {
  it('sets the same managed globals for every runtime', () => {
    const scripts = managedPageInitScripts({
      renderMode: 'on-demand',
      traceEnabled: false,
    });
    const window: Record<string, unknown> = { addEventListener() {} };
    for (const script of scripts) {
      new Function('window', script)(window);
    }
    expect(window).toMatchObject({
      __IWER_MCP_MANAGED: true,
      __IWSDK_MANAGED_BROWSER_TARGET: true,
      __IWSDK_RENDER_MODE: 'on-demand',
    });
  });
});
