/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createSystem, Grabbed } from '@iwsdk/core';
import { playCue } from './blocks/kit/sfx.js';

/** A soft tick whenever any prop is picked up, so every grab is audible. */
export class GrabCueSystem extends createSystem({ held: { required: [Grabbed] } }) {
  init(): void {
    this.cleanupFuncs.push(this.queries.held.subscribe('qualify', () => playCue('tick')));
  }
}
