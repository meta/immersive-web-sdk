/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  AudioUtils,
  createSystem,
  Entity,
  InputComponent,
  LocomotionSystem,
  Quaternion,
  UIKitMLAsset,
  Vector3,
} from '@iwsdk/core';
import { headPosition } from './blocks/kit/pose.js';
import { SettingsPanel } from './store-components.js';

type SettingKey = 'comfortAssist' | 'slidingSpeed' | 'rayGravity' | 'turningMethod' | 'turningAngle' | 'turningSpeed';

/**
 * Panel button id -> LocomotionSystem config key and value. Buttons with the
 * same key form one choice group. TurningMethod: 1 snap, 2 smooth.
 */
export const OPTIONS: Record<string, [SettingKey, number]> = {
  'no-assist': ['comfortAssist', 0],
  'standard-assist': ['comfortAssist', 0.5],
  'high-assist': ['comfortAssist', 1],
  'slow-speed': ['slidingSpeed', 3],
  'normal-speed': ['slidingSpeed', 5],
  'fast-speed': ['slidingSpeed', 8],
  'near-range': ['rayGravity', -0.6],
  'normal-range': ['rayGravity', -0.4],
  'far-range': ['rayGravity', -0.2],
  'snap-turn': ['turningMethod', 1],
  'smooth-turn': ['turningMethod', 2],
  'angle-30': ['turningAngle', 30],
  'angle-45': ['turningAngle', 45],
  'angle-90': ['turningAngle', 90],
  'speed-90': ['turningSpeed', 90],
  'speed-120': ['turningSpeed', 120],
  'speed-180': ['turningSpeed', 180],
  'speed-360': ['turningSpeed', 360],
};

/** Distance from the eyes and drop below eye level when the panel opens (within poke reach). */
const PANEL_DISTANCE = 0.65;
const PANEL_DROP = 0.08;
/** Panel width in meters (the markup is 540 px wide; UIKit units are cm). */
const PANEL_WIDTH = 0.6;
const HIDDEN_Y = -50;
/**
 * A fingertip poke can deliver two clicks (press and release) to the same
 * button; open/close ignores a second request this soon after the first.
 */
const TOGGLE_DEBOUNCE_MS = 400;

/**
 * Locomotion comfort settings: a panel whose buttons write LocomotionSystem
 * config at runtime. The left controller's X button (or the store guide's
 * button) opens it in front of the head and closes it again. Every button
 * press plays the shared `ui-click` AudioSource (non-positional, fade-restart).
 */
export class SettingsSystem extends createSystem({}) {
  private panel?: UIKitMLAsset;
  private lastToggle = -Infinity;
  private head = new Vector3();
  private forward = new Vector3();
  private quat = new Quaternion();

  init(): void {
    this.panel = this.world.getSceneObject<UIKitMLAsset>('locomotion-settings');
    if (!this.panel) return;
    this.panel.scale.setScalar(PANEL_WIDTH / 5.4);
    if (!this.panelEntity()?.hasComponent(SettingsPanel)) {
      this.panelEntity()?.addComponent(SettingsPanel);
      this.hide();
    }
    const listen = (id: string, fn: () => void) => {
      const button = this.panel?.getElementById(id);
      button?.addEventListener('click', fn);
      this.cleanupFuncs.push(() => button?.removeEventListener('click', fn));
    };
    const locomotion = this.world.getSystem(LocomotionSystem);
    for (const [id, [key, value]] of Object.entries(OPTIONS)) {
      listen(id, () => this.choose(id));
      // Show the values the locomotion system starts with.
      if (locomotion && Number(locomotion.config[key].value) === value) this.highlight(id);
    }
    listen('settings-close', () => {
      this.click();
      this.toggle(false);
    });
    this.updateTurnRows();
  }

  /** Plays the shared button click. */
  click(): void {
    const sound = this.world.getSceneEntity('ui-click');
    if (sound) AudioUtils.play(sound);
  }

  /** Apply one option (a button id from OPTIONS). */
  choose(id: string): void {
    const option = OPTIONS[id];
    const locomotion = this.world.getSystem(LocomotionSystem);
    if (!option || !locomotion) return;
    const [key, value] = option;
    locomotion.config[key].value = value;
    this.highlight(id);
    this.click();
    if (key === 'turningMethod') this.updateTurnRows();
  }

  /** Current LocomotionSystem values this panel controls. */
  values(): Record<SettingKey, number> {
    const config = this.world.getSystem(LocomotionSystem)!.config;
    const keys: SettingKey[] = ['comfortAssist', 'slidingSpeed', 'rayGravity', 'turningMethod', 'turningAngle', 'turningSpeed'];
    return Object.fromEntries(keys.map((k) => [k, Number(config[k].value)])) as Record<SettingKey, number>;
  }

  get isOpen(): boolean {
    return this.panelEntity()?.getValue(SettingsPanel, 'open') ?? false;
  }

  private panelEntity(): Entity | undefined {
    return this.world.getSceneEntity('locomotion-settings');
  }

  private highlight(id: string): void {
    const [key] = OPTIONS[id];
    for (const [other, [otherKey]] of Object.entries(OPTIONS)) {
      if (otherKey !== key) continue;
      this.panel?.getElementById(other)?.setProperties({ variant: other === id ? 'primary' : 'secondary' });
    }
  }

  /** Snap angle only matters for snap turning, speed only for smooth turning. */
  private updateTurnRows(): void {
    const smooth = Number(this.world.getSystem(LocomotionSystem)?.config.turningMethod.value) === 2;
    this.panel?.getElementById('turning-angle')?.setProperties({ display: smooth ? 'none' : 'flex' });
    this.panel?.getElementById('turning-speed')?.setProperties({ display: smooth ? 'flex' : 'none' });
  }

  /** Open (in front of the head) or close the panel; no argument flips it. */
  toggle(open = !this.isOpen): void {
    if (!this.panel) return;
    const now = performance.now();
    if (now - this.lastToggle < TOGGLE_DEBOUNCE_MS) return;
    this.lastToggle = now;
    this.panelEntity()?.setValue(SettingsPanel, 'open', open);
    if (!open) return this.hide();
    headPosition(this.player.head, this.head);
    this.forward.set(0, 0, -1).applyQuaternion(this.player.head.getWorldQuaternion(this.quat));
    this.forward.y = 0;
    if (this.forward.lengthSq() < 1e-4) this.forward.set(0, 0, -1);
    this.forward.normalize();
    this.panel.position.copy(this.head).addScaledVector(this.forward, PANEL_DISTANCE);
    this.panel.position.y -= PANEL_DROP;
    this.panel.lookAt(this.head);
    this.panel.visible = true;
  }

  /** Hidden panels also move out of the way so they never catch a ray. */
  private hide(): void {
    if (!this.panel) return;
    this.panel.visible = false;
    this.panel.position.set(0, HIDDEN_Y, 0);
  }

  update(): void {
    if (this.input.xr.gamepads.left?.getButtonDown(InputComponent.X_Button)) {
      this.click();
      this.toggle();
    }
  }
}
