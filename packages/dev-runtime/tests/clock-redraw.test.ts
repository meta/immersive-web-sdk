/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { World } from '@iwsdk/core';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { ClockRuntime } from '../src/clock/clock-runtime.js';

// The evaluator reaches @iwsdk/xr-input, which draws a cursor at module load.
vi.hoisted(() => {
  const context = new Proxy({}, { get: () => () => {}, set: () => true });
  (globalThis as any).document = {
    createElement: () => ({ getContext: () => context, height: 0, width: 0 }),
  };
});

const page = globalThis as { IWER_DEVICE?: object };

afterEach(() => {
  delete page.IWER_DEVICE;
});

describe('redraw of the frozen frame', () => {
  test.each([
    ['in AR, the emulated room is drawn after the app', 'alpha-blend', 'room'],
    ['in VR, there is no room to draw', 'opaque'],
    ['outside XR, there is no room to draw', undefined],
  ])('%s', (_, environmentBlendMode, ...room) => {
    const drawn: string[] = [];
    page.IWER_DEVICE = {
      activeSession: environmentBlendMode && { environmentBlendMode },
      sem: { draw: () => drawn.push('room') },
    };
    const clock = new ClockRuntime({
      camera: {},
      renderer: { render: () => drawn.push('app') },
      scene: {},
    } as unknown as World);
    expect(clock.redraw()).toBe(true);
    expect(drawn).toEqual(['app', ...room]);
  });
});
