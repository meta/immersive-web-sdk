/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createSystem, UIKitMLAsset, VisibilityState } from '@iwsdk/core';

/** The title panel's Enter XR button (shown only on the flat page). Replace the panel with your app's UI. */
export class TitlePanelSystem extends createSystem({}) {
  init(): void {
    // getSceneObject returns undefined when the scene has no such node.
    const panel = this.world.getSceneObject<UIKitMLAsset>('title-panel');
    const xrButton = panel?.getElementById('xr-button');
    if (xrButton == null) {
      return;
    }
    if (!this.world.xrEnabled) {
      xrButton.setProperties({ display: 'none' });
      return;
    }
    const launchXR = () => this.world.launchXR();
    xrButton.addEventListener('click', launchXR);
    this.cleanupFuncs.push(
      () => xrButton.removeEventListener('click', launchXR),
      this.world.visibilityState.subscribe((visibilityState) => {
        xrButton.setProperties({
          display:
            visibilityState === VisibilityState.NonImmersive ? 'flex' : 'none',
        });
      }),
    );
  }
}
