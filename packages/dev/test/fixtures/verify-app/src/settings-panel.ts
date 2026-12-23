/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createSystem, UIKitMLAsset, Vector3 } from '@iwsdk/core';
import { Settings } from './fixture-components.js';

/** Track width in panel px (400) less the thumb (48): how far the thumb moves. */
const THUMB_RANGE_PX = 352;

/**
 * The settings panel: drag the volume thumb along its track with the controller ray held (select), and the mute
 * button toggles Settings.muted.
 */
export class SettingsPanelSystem extends createSystem({
  settings: { required: [Settings] },
}) {
  private local = new Vector3();

  init(): void {
    const panel = this.world.requireSceneObject<UIKitMLAsset>('settings-panel');
    const entity = this.world.requireSceneEntity('settings-panel');
    const track = panel.requireElementById('volume-track');
    const thumb = panel.requireElementById('volume-thumb');
    const value = panel.requireElementById('volume-value');
    const mute = panel.requireElementById('mute');
    const muteLabel = panel.requireElementById('mute-label');
    // Panel-local x of a world point, in px (a UIKit px is 1 cm at scale 1).
    const px = (point: Vector3) =>
      entity.object3D!.worldToLocal(this.local.copy(point)).x * 100;
    let drag: { startPx: number; startVolume: number } | null = null;
    const show = (volume: number) => {
      entity.setValue(Settings, 'volume', volume);
      thumb.setProperties({ marginLeft: volume * THUMB_RANGE_PX });
      value.setProperties({ text: String(Math.round(volume * 100)) });
    };
    track.addEventListener('pointerdown', (event) => {
      drag = {
        startPx: px(event.point),
        startVolume: entity.getValue(Settings, 'volume')!,
      };
    });
    track.addEventListener('pointermove', (event) => {
      if (drag) {
        const moved = (px(event.point) - drag.startPx) / THUMB_RANGE_PX;
        show(Math.min(1, Math.max(0, drag.startVolume + moved)));
      }
    });
    track.addEventListener('pointerup', () => {
      drag = null;
    });
    mute.addEventListener('click', () => {
      const muted = !entity.getValue(Settings, 'muted');
      entity.setValue(Settings, 'muted', muted);
      muteLabel.setProperties({ text: muted ? 'Muted' : 'Mute' });
    });
  }
}
