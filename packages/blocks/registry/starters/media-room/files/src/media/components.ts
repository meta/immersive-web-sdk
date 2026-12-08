/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createComponent, Types } from '@iwsdk/core';

/**
 * A pressable speaker. Put it on a scene node next to AudioSource,
 * RayInteractable and PokeInteractable; `track` picks the entry in
 * CONFIG.tracks (title, color, synthesized sound).
 */
export const Speaker = createComponent(
  'Speaker',
  {
    track: { type: Types.String, default: '' },
  },
  'Pressable speaker that plays its AudioSource and shows its playback mode',
);
