/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { World } from '@iwsdk/core';
import { DashboardSystem } from './app.js';
import { AssistantSystem } from './assistant.js';
import { exposeDebug } from './blocks/kit/debug.js';
import { createDataPanels } from './data-panels.js';

/** Registers the dashboard's systems and builds the data panels. Called once from src/index.ts. */
export function setupApp(world: World): void {
  void createDataPanels(world).then((data) => exposeDebug('dataPanels', { resetLayout: () => data.resetLayout(), ids: () => [...data.panels.keys()] }));
  world.registerSystem(DashboardSystem);
  world.registerSystem(AssistantSystem);
  // Looked up on every call: a reload replaces the systems.
  const dashboard = () => world.getSystem(DashboardSystem)!;
  exposeDebug('dashboard', {
    state: () => ({ ...dashboard().state(), assistantTaps: world.getSystem(AssistantSystem)!.taps }),
    pressCard: (id: string) => dashboard().pressCard(id),
    setTheme: (i: number) => dashboard().setTheme(i),
    resetWidget: () => dashboard().resetWidget(),
  });
}
