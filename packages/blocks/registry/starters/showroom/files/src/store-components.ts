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
  _captured: { type: Types.Boolean, default: false },
});

/** The settings panel; added by SettingsSystem. */
export const SettingsPanel = createComponent('SettingsPanel', {
  open: { type: Types.Boolean, default: false },
});

/** The product card; added by ProductInfoSystem. */
export const ProductCard = createComponent('ProductCard', {
  /** The product it shows, if any. */
  shown: { type: Types.Entity, default: null },
  /** The product it is told to show without pointing (debug). */
  forced: { type: Types.Entity, default: null },
  /** Seconds it stays up after the ray leaves. */
  linger: { type: Types.Float32, default: 0 },
});

/** Display spot of a near-grab product and its way back there; added by RestockSystem. */
export const ShelfSpot = createComponent('ShelfSpot', {
  position: { type: Types.Vec3, default: [0, 0, 0] },
  quaternion: { type: Types.Vec4, default: [0, 0, 0, 1] },
  scale: { type: Types.Vec3, default: [1, 1, 1] },
  /** Seconds since release; negative while held or at home. */
  idle: { type: Types.Float32, default: -1 },
  /** Where the glide home started. */
  fromPosition: { type: Types.Vec3, default: [0, 0, 0] },
  fromQuaternion: { type: Types.Vec4, default: [0, 0, 0, 1] },
  fromScale: { type: Types.Vec3, default: [1, 1, 1] },
});
