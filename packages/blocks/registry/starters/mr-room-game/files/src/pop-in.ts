/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createSystem } from '@iwsdk/core';
import { Spawned } from './blocks/spawner/spawner.js';
import { Target } from './blocks/targets/targets.js';

/** Critters grow out of the surface instead of appearing at full size. */
export class PopInSystem extends createSystem({ spawned: { required: [Spawned] } }) {
  update(): void {
    for (const entity of this.queries.spawned.entities) {
      const object = entity.object3D;
      const age = entity.getValue(Spawned, 'age') ?? 0;
      if (!object || age > 0.3 || (entity.getValue(Target, 'dying') ?? 0) > 0) continue;
      const t = Math.min(1, age / 0.25);
      object.scale.setScalar(0.05 + 0.95 * (1 - (1 - t) ** 3));
    }
  }
}
