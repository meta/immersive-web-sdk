/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/** xr-standard gamepad slots → the button indices and names `iwsdk xr set-gamepad-state` uses. */
const BUTTONS: Record<number, { index: number; name: string }> = {
  0: { index: 0, name: 'trigger' },
  1: { index: 1, name: 'squeeze' },
  3: { index: 2, name: 'thumbstick' },
  4: { index: 3, name: 'a/x' },
  5: { index: 4, name: 'b/y' },
  6: { index: 5, name: 'thumbrest' },
};

export interface HeldXrButton {
  device: string;
  index: number;
  name: string;
  value: number;
}

/**
 * The controller buttons IWER holds down (`clock status` `held.xr`), read through IWER's public API: the device's
 * `controllers[side].inputSource.gamepad.buttons` (the values applied at the last frame; a value set since then
 * shows after the next frame).
 */
export function heldXrButtons(device: unknown): HeldXrButton[] {
  const held: HeldXrButton[] = [];
  const controllers = (device as { controllers?: Record<string, unknown> })
    ?.controllers;
  for (const side of ['left', 'right'] as const) {
    const controller = controllers?.[side] as
      | { inputSource?: { gamepad?: { buttons?: ArrayLike<unknown> } } }
      | undefined;
    const buttons = controller?.inputSource?.gamepad?.buttons ?? [];
    for (let i = 0; i < buttons.length; i++) {
      const value = Number((buttons[i] as { value?: number })?.value ?? 0);
      const map = BUTTONS[i];
      if (value > 0 && map) {
        held.push({
          device: `controller-${side}`,
          index: map.index,
          name: map.name,
          value,
        });
      }
    }
  }
  return held;
}
