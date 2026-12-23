/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createComponent, defineComponents, Types } from '@iwsdk/core';
import { blockComponents } from './blocks/index.js';

/**
 * The desk assistant. Its scene node also carries PokeInteractable (fingertip
 * taps), RayInteractable (rays and gaze + pinch) and an AudioSource (the
 * chime it plays, positional so it comes from the desk).
 */
export const Assistant = createComponent(
  'Assistant',
  {
    /** Seconds left of the hop after a tap. */
    hop: { type: Types.Float32, default: 0 },
    taps: { type: Types.Int32, default: 0 },
  },
  'Desk assistant that faces the user and chimes when tapped',
);

/** What the panels show; on the welcome panel, added by DashboardSystem. */
export const Dashboard = createComponent('Dashboard', {
  /** Focus widget color, an index into WIDGET_THEMES. */
  theme: { type: Types.Int32, default: 0 },
  /** Presses of the welcome panel's counter button. */
  done: { type: Types.Int32, default: 0 },
  /** A short message shown over the live status, and for how much longer. */
  message: { type: Types.String, default: '' },
  messageColor: { type: Types.String, default: '' },
  messageSeconds: { type: Types.Float32, default: 0 },
});

/** State of one dashboard card; added by DashboardSystem. */
export const Card = createComponent('Card', {
  pinned: { type: Types.Boolean, default: false },
  emissive: { type: Types.Float32, default: 0 },
  pinOpacity: { type: Types.Float32, default: 0 },
  rest: { type: Types.Vec3, default: [0, 0, 0] },
  restScale: { type: Types.Vec3, default: [1, 1, 1] },
});

/** State of the focus widget; added by DashboardSystem. */
export const FocusWidget = createComponent('FocusWidget', {
  /** Its dock. */
  rest: { type: Types.Vec3, default: [0, 0, 0] },
  grabOrigin: { type: Types.Vec3, default: [0, 0, 0] },
  returnStart: { type: Types.Vec3, default: [0, 0, 0] },
  returnElapsed: { type: Types.Float32, default: 0 },
  returning: { type: Types.Boolean, default: false },
  wasGrabbed: { type: Types.Boolean, default: false },
  haloStrength: { type: Types.Float32, default: 0 },
});

export default defineComponents([...blockComponents, Assistant, Dashboard, Card, FocusWidget]);
