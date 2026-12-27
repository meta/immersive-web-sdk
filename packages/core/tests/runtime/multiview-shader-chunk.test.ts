/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { describe, expect, it } from 'vitest';
import { REVISION, ShaderChunk } from '../../src/runtime/index.js';

describe('multiview shader compatibility', () => {
  it('keeps viewMatrix out of shader function parameter lists', () => {
    // Multiview #defines viewMatrix as viewMatrices[VIEW_ID], which is not a
    // valid parameter declaration.
    expect(ShaderChunk.common).not.toMatch(/in mat4 viewMatrix\s*\)/);
  });

  it('still defines the r185 inverse-view helpers', () => {
    if (Number(REVISION) < 185) {
      return;
    }
    for (const [name, vector] of [
      ['transformNormalByInverseViewMatrix', 'normal'],
      ['transformDirectionByInverseViewMatrix', 'dir'],
    ]) {
      const [, parameter] =
        new RegExp(
          `vec3 ${name}\\( in vec3 ${vector}, in mat4 (\\w+) \\)`,
        ).exec(ShaderChunk.common) ?? [];
      expect(parameter, name).toBeDefined();
      expect(ShaderChunk.common).toContain(
        `( vec4( ${vector}, 0.0 ) * ${parameter} ).xyz`,
      );
    }
  });
});
