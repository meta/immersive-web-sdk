/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createComponent, Types } from '@iwsdk/core';

/**
 * A product on sale. Pointing at a node with Product (and RayInteractable)
 * shows the shared info card next to it.
 */
export const Product = createComponent('Product', {
  name: { type: Types.String, default: 'Product' },
  price: { type: Types.String, default: '' },
  blurb: { type: Types.String, default: '' },
});

/**
 * A lift: moves its node up by deltaY (m) at speed (m/s), waits dwell
 * seconds at each end, and comes back down. Give the same node
 * LocomotionEnvironment { type: "kinematic" } so the player rides it.
 */
export const Elevator = createComponent('Elevator', {
  deltaY: { type: Types.Float32, default: 2.6 },
  speed: { type: Types.Float32, default: 0.6 },
  dwell: { type: Types.Float32, default: 4 },
  /** Floor height of the lower stop; captured from the node at load. */
  _baseY: { type: Types.Float32, default: 0 },
});
