/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { World } from '../../ecs/world.js';

/**
 * A feature install module. `World.create` imports one of these per enabled
 * feature (see `./loaders.ts`), so a disabled feature's systems and
 * dependencies are never downloaded.
 *
 * `@iwsdk/vite-plugin-dev` replaces a module with a stub whose `install` is
 * `undefined` when the feature is listed in `bundle.exclude`.
 */
export interface FeatureModule<Options = undefined> {
  install?: (world: World, options: Options) => void;
}

/** Drop `undefined` entries so system config defaults apply. */
export function definedEntries<T extends Record<string, unknown>>(
  value: T,
): Partial<T> {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as Partial<T>;
}
