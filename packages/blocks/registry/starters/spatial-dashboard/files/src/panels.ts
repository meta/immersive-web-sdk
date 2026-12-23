/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { AudioUtils, UIKitMLAsset, VisibilityState, World } from '@iwsdk/core';
import type { DashboardSystem } from './app.js';
import { playCue } from './blocks/kit/sfx.js';
import { Dashboard } from './components.js';
import { WIDGET_THEMES } from './content.js';

/**
 * Wires both panels. Element ids are the contract with the .uikitml files:
 * welcome-panel: interaction-status, counter-button, xr-button, exit-button;
 * widget-panel: theme-0..2, ui-status, reset-widget-button.
 * DashboardSystem calls it when it starts; `cleanup` takes the functions that undo the wiring.
 */
export function configurePanels(world: World, dashboard: DashboardSystem, cleanup: Array<() => void>): void {
  const listen = (element: ReturnType<UIKitMLAsset['requireElementById']>, type: 'click' | 'pointerenter' | 'pointerleave', fn: () => void) => {
    element.addEventListener(type, fn);
    cleanup.push(() => element.removeEventListener(type, fn));
  };
  // Welcome panel: ScreenSpace in the browser, a world panel in XR.
  const welcome = world.requireSceneObject<UIKitMLAsset>('welcome-panel');
  const welcomeEntity = world.requireSceneEntity('welcome-panel');
  const counter = welcome.requireElementById('counter-button');
  const showDone = () => counter.setProperties({ text: `Done today: ${welcomeEntity.getValue(Dashboard, 'done')}` });
  if (welcomeEntity.getValue(Dashboard, 'done')! > 0) showDone();
  listen(counter, 'click', () => {
    welcomeEntity.setValue(Dashboard, 'done', welcomeEntity.getValue(Dashboard, 'done')! + 1);
    showDone();
    // The button's own sound: the AudioSource on the welcome-panel node.
    AudioUtils.play(welcomeEntity);
  });
  const xrButton = welcome.requireElementById('xr-button');
  const exitButton = welcome.requireElementById('exit-button');
  listen(xrButton, 'click', () => world.launchXR());
  listen(exitButton, 'click', () => world.exitXR());
  cleanup.push(
    world.visibilityState.subscribe((state) => {
      const browser = state === VisibilityState.NonImmersive;
      xrButton.setProperties({ display: browser && world.xrEnabled ? 'flex' : 'none' });
      exitButton.setProperties({ display: browser ? 'none' : 'flex' });
    }),
  );

  // Widget panel: palette and reset for the focus widget.
  const panel = world.requireSceneObject<UIKitMLAsset>('widget-panel');
  const uiStatus = panel.requireElementById('ui-status');
  const idleText = 'Pinch a color to apply it';
  let statusTimer: number | undefined;
  const show = (text: string, resetAfter = 0) => {
    window.clearTimeout(statusTimer);
    statusTimer = undefined;
    uiStatus.setProperties({ text });
    if (resetAfter) statusTimer = window.setTimeout(() => (uiStatus.setProperties({ text: idleText }), (statusTimer = undefined)), resetAfter);
  };
  cleanup.push(() => statusTimer !== undefined && show(idleText));
  const buttons = WIDGET_THEMES.map((theme, i) => ({ theme, i, element: panel.requireElementById(`theme-${i}`) }));
  const paint = () => {
    for (const { theme, i, element } of buttons) {
      const selected = i === dashboard.theme;
      element.setProperties({
        backgroundColor: selected ? theme.selected : theme.idle,
        borderColor: selected ? '#ffffff' : '#50586a',
        hover: { backgroundColor: selected ? theme.selected : theme.hover, borderColor: '#ffffff' },
      });
    }
  };
  for (const { theme, i, element } of buttons) {
    listen(element, 'pointerenter', () => statusTimer === undefined && show(`Targeting ${theme.label}`));
    listen(element, 'pointerleave', () => statusTimer === undefined && show(idleText));
    listen(element, 'click', () => {
      dashboard.setTheme(i);
      paint();
      playCue('click');
      show(`${theme.label} applied to the focus cube`, 1800);
    });
  }
  paint();
  listen(panel.requireElementById('reset-widget-button'), 'click', () => {
    dashboard.resetWidget();
    paint();
    playCue('pop');
    show(`Focus cube back on its dock in ${WIDGET_THEMES[0].label}`, 1800);
  });
}
