/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdtemp, rm, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { describe, expect, test } from 'vitest';
import {
  buildDevRuntimeEnvironment,
  resolveConfiguredDevRuntime,
  resolveDevSessionOptions,
} from '../src/commands/dev.js';
import { buildDevCommandHelp } from '../src/help.js';

describe('dev session options', () => {
  test('preserves headed/open defaults and clears stale session overrides', () => {
    expect(resolveDevSessionOptions({})).toEqual({
      allowBrowserAutomation: false,
      headless: false,
      open: true,
      nativeXRControl: false,
    });

    const environment = buildDevRuntimeEnvironment(
      {},
      {
        KEEP_ME: 'yes',
        IWSDK_DEV_ALLOW_BROWSER_AUTOMATION: 'true',
        IWSDK_DEV_AI_MODE: 'agent',
        IWSDK_DEV_HEADLESS: 'true',
        IWSDK_DEV_OPEN: 'false',
        IWSDK_DEV_NATIVE_XR_CONTROL: 'true',
        IWSDK_DEV_SCREENSHOT_HEIGHT: '10',
        IWSDK_DEV_SCREENSHOT_WIDTH: '10',
      },
    );
    expect(environment).toMatchObject({
      KEEP_ME: 'yes',
      IWSDK_DEV_ALLOW_BROWSER_AUTOMATION: 'false',
      IWSDK_DEV_HEADLESS: 'false',
      IWSDK_DEV_OPEN: 'true',
      IWSDK_DEV_NATIVE_XR_CONTROL: 'false',
    });
    expect(environment.IWSDK_DEV_AI_MODE).toBeUndefined();
    expect(environment.IWSDK_DEV_SCREENSHOT_WIDTH).toBeUndefined();
    expect(environment.IWSDK_DEV_SCREENSHOT_HEIGHT).toBeUndefined();
  });

  test('maps explicit AI, launch, and screenshot settings to child env', () => {
    const options = {
      aiMode: 'agent',
      allowBrowserAutomation: true,
      headless: true,
      noOpen: true,
      nativeXrControl: true,
      screenshotHeight: '720',
      screenshotWidth: '1280',
    };

    expect(resolveDevSessionOptions(options)).toEqual({
      allowBrowserAutomation: true,
      aiMode: 'agent',
      headless: true,
      open: false,
      nativeXRControl: true,
      screenshotHeight: 720,
      screenshotWidth: 1280,
    });
    expect(buildDevRuntimeEnvironment(options, {})).toEqual({
      IWSDK_DEV_ALLOW_BROWSER_AUTOMATION: 'true',
      IWSDK_DEV_AI_MODE: 'agent',
      IWSDK_DEV_HEADLESS: 'true',
      IWSDK_DEV_OPEN: 'false',
      IWSDK_DEV_NATIVE_XR_CONTROL: 'true',
      IWSDK_DEV_SCREENSHOT_HEIGHT: '720',
      IWSDK_DEV_SCREENSHOT_WIDTH: '1280',
    });
  });

  test('supports explicit headed/open choices and AI-derived launch mode', () => {
    expect(resolveDevSessionOptions({ headed: true, open: true })).toEqual({
      allowBrowserAutomation: false,
      headless: false,
      open: true,
      nativeXRControl: false,
    });
    expect(resolveDevSessionOptions({ aiMode: 'agent' })).toMatchObject({
      aiMode: 'agent',
      headless: true,
      nativeXRControl: false,
    });
    expect(resolveDevSessionOptions({ aiMode: 'collaborate' })).toMatchObject({
      aiMode: 'collaborate',
      headless: false,
    });
  });

  test('rejects conflicts and malformed session values', () => {
    expect(() =>
      resolveDevSessionOptions({ headed: true, headless: true }),
    ).toThrow('--headless and --headed cannot be used together');
    expect(() =>
      resolveDevSessionOptions({ noOpen: true, open: true }),
    ).toThrow('--open and --no-open cannot be used together');
    // On agent time the managed runtime is the page: --no-open would leave nothing to boot or advance.
    expect(() =>
      resolveDevSessionOptions({
        aiMode: 'agent',
        runtime: 'node',
        clock: 'agent',
        noOpen: true,
      }),
    ).toThrow(/cannot be combined with --no-open/);
    // One rule: --runtime node is agent time, and --clock agent is the Node runtime.
    expect(() =>
      resolveDevSessionOptions({ runtime: 'node', noOpen: true }),
    ).toThrow(/cannot be combined with --no-open/);
    expect(resolveDevSessionOptions({ runtime: 'node' })).toMatchObject({
      runtime: 'node',
      clock: 'agent',
    });
    expect(resolveDevSessionOptions({ clock: 'agent' })).toMatchObject({
      runtime: 'node',
      clock: 'agent',
      headless: true,
    });
    expect(() =>
      resolveDevSessionOptions({ runtime: 'node', clock: 'realtime' }),
    ).toThrow(/--runtime node contradicts --clock realtime/);
    // Chromium keeps --no-open (a server without a managed browser).
    expect(
      resolveDevSessionOptions({ runtime: 'chromium', noOpen: true }),
    ).toMatchObject({ open: false });
    expect(() =>
      resolveDevSessionOptions({ aiMode: 'agent', headed: true }),
    ).toThrow('--ai-mode agent is headless and cannot use --headed');
    expect(() =>
      resolveDevSessionOptions({ aiMode: 'collaborate', headless: true }),
    ).toThrow('--ai-mode collaborate is headed and cannot use --headless');
    expect(() => resolveDevSessionOptions({ aiMode: 'oversight' })).toThrow(
      '--ai-mode must be either "agent" or "collaborate"',
    );
    expect(() => resolveDevSessionOptions({ screenshotWidth: true })).toThrow(
      '--screenshot-width requires a positive integer value',
    );
    expect(() => resolveDevSessionOptions({ open: 'false' })).toThrow(
      '--open does not take a value',
    );
  });
});

describe('dev agent-time options', () => {
  test('maps --clock, --boot and --seed to IWSDK_DEV_CLOCK/BOOT/SEED and implies headless', () => {
    const options = {
      runtime: 'node',
      clock: 'agent',
      boot: 'none',
      seed: '42',
    };
    expect(resolveDevSessionOptions(options)).toMatchObject({
      runtime: 'node',
      clock: 'agent',
      boot: 'none',
      seed: 42,
      headless: true,
    });
    expect(resolveDevSessionOptions({ clock: 'agent' }).headless).toBe(true);
    expect(
      buildDevRuntimeEnvironment(options, {
        IWSDK_DEV_CLOCK: 'stale',
        IWSDK_DEV_BOOT: 'stale',
        IWSDK_DEV_SEED: 'stale',
      }),
    ).toMatchObject({
      IWSDK_DEV_RUNTIME: 'node',
      IWSDK_DEV_CLOCK: 'agent',
      IWSDK_DEV_BOOT: 'none',
      IWSDK_DEV_SEED: '42',
      IWSDK_DEV_HEADLESS: 'true',
    });
    const realtime = buildDevRuntimeEnvironment(
      { clock: 'realtime' },
      { IWSDK_DEV_BOOT: 'stale', IWSDK_DEV_SEED: 'stale' },
    );
    expect(realtime.IWSDK_DEV_CLOCK).toBe('realtime');
    expect(realtime.IWSDK_DEV_BOOT).toBeUndefined();
    expect(realtime.IWSDK_DEV_SEED).toBeUndefined();
    const unset = buildDevRuntimeEnvironment({}, { IWSDK_DEV_CLOCK: 'agent' });
    expect(unset.IWSDK_DEV_CLOCK).toBeUndefined();
  });

  test('rejects agent-time flags that cannot work', () => {
    for (const [options, message] of [
      [{ clock: 'virtual' }, '--clock must be either "agent" or "realtime"'],
      [{ boot: 'none' }, '--boot needs the Node runtime'],
      [{ clock: 'realtime', seed: '3' }, '--seed needs the Node runtime'],
      [
        { clock: 'agent', boot: 'later' },
        '--boot must be either "ready" or "none"',
      ],
      [{ clock: 'agent', seed: '0' }, '--seed must be a positive integer'],
      [{ clock: 'agent', seed: '1.5' }, '--seed must be a positive integer'],
      [
        { clock: 'agent', runtime: 'chromium' },
        '--runtime chromium contradicts --clock agent',
      ],
      [{ clock: 'agent', headed: true }, 'cannot be combined with --headed'],
      [
        { clock: 'agent', aiMode: 'collaborate' },
        'cannot be combined with --ai-mode collaborate',
      ],
    ] as const) {
      expect(() => resolveDevSessionOptions(options)).toThrow(message);
    }
    // `auto` with agent time is the Node runtime.
    expect(
      resolveDevSessionOptions({ clock: 'agent', runtime: 'auto' }),
    ).toMatchObject({ runtime: 'node' });
  });

  test('a configured Node runtime takes the agent-time flags and refuses a window, like --runtime node', () => {
    const configured = { runtime: 'node', source: 'IWSDK_RUNTIME' };
    expect(
      buildDevRuntimeEnvironment({ seed: '3', boot: 'none' }, {}, configured),
    ).toMatchObject({
      IWSDK_DEV_CLOCK: 'agent',
      IWSDK_DEV_SEED: '3',
      IWSDK_DEV_BOOT: 'none',
      IWSDK_DEV_HEADLESS: 'true',
    });
    // The dev server reports what selected the runtime, so the CLI does not claim `--runtime`.
    expect(
      buildDevRuntimeEnvironment({}, {}, configured).IWSDK_DEV_RUNTIME,
    ).toBeUndefined();
    expect(() =>
      resolveDevSessionOptions({ headed: true }, configured),
    ).toThrow('selected by IWSDK_RUNTIME, is headless');
    expect(
      resolveDevSessionOptions(
        { runtime: 'chromium', headed: true },
        configured,
      ),
    ).toMatchObject({ runtime: 'chromium', headless: false });
    expect(() =>
      resolveDevSessionOptions({ runtime: 'chromium', seed: '3' }, configured),
    ).toThrow('--seed needs the Node runtime');
    expect(() =>
      resolveDevSessionOptions({ clock: 'realtime' }, configured),
    ).toThrow('--clock realtime needs --runtime chromium');
    expect(
      resolveDevSessionOptions(
        { clock: 'realtime', runtime: 'chromium' },
        configured,
      ),
    ).toMatchObject({ runtime: 'chromium', clock: 'realtime' });
  });

  test('a configured runtime resolves from IWSDK_RUNTIME, then iwsdk.config.json, else chromium', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'iwsdk-clock-runtime-'));
    try {
      expect(resolveConfiguredDevRuntime(root, {})).toEqual({
        runtime: 'chromium',
        source: 'the default',
      });
      expect(
        resolveConfiguredDevRuntime(root, { IWSDK_RUNTIME: 'node' }),
      ).toEqual({ runtime: 'node', source: 'IWSDK_RUNTIME' });
      await writeFile(
        path.join(root, 'iwsdk.config.json'),
        JSON.stringify({ dev: { runtime: 'node' } }),
      );
      expect(resolveConfiguredDevRuntime(root, {})).toEqual({
        runtime: 'node',
        source: 'iwsdk.config.json dev.runtime',
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe('dev command help', () => {
  test('documents all operator-owned launch flags and their defaults', () => {
    const help = buildDevCommandHelp('up').join('\n');

    expect(help).toContain('--ai-mode <mode>');
    expect(help).toContain('--headless');
    expect(help).toContain('--headed');
    expect(help).toContain('--open');
    expect(help).toContain('--no-open');
    expect(help).toContain('--screenshot-width <pixels>');
    expect(help).toContain('--screenshot-height <pixels>');
    expect(help).toContain('--allow-browser-automation');
    expect(help).toContain('headed (default)');
    expect(help).toContain('Open the managed browser on startup (default)');
    expect(help).toContain('--clock <agent|realtime>');
    expect(help).toContain('--boot <ready|none>');
    expect(help).toContain('--seed <n>');
    expect(help).toContain('180000 with --clock agent');
  });
});
