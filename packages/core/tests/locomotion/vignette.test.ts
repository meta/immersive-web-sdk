/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { describe, expect, it, vi } from 'vitest';
import { createVignette } from '../../src/locomotion/slide.js';
import { Vector3 } from '../../src/runtime/index.js';

// slide.ts reaches xr-input's cursor-visual.ts, which draws at module load.
vi.hoisted(() => {
  const context = new Proxy({}, { get: () => () => {}, set: () => true });
  (globalThis as any).document = {
    createElement: () => ({ getContext: () => context, height: 0, width: 0 }),
  };
});

describe('comfort vignette', () => {
  it('has no corner in the camera plane, where its edge would not be soft', () => {
    const vignette = createVignette(0.3);
    vignette.updateMatrixWorld();
    const { position } = vignette.geometry.attributes;
    const corner = new Vector3();
    for (let i = 0; i < position.count; i++) {
      corner.fromBufferAttribute(position as never, i);
      // The camera looks along -z.
      expect(corner.applyMatrix4(vignette.matrixWorld).z).toBeLessThan(-0.0005);
    }
  });
});
