/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { defineAssets } from '@iwsdk/core';
import { blockAssets } from './blocks/assets.js';
import { CARDS } from './content.js';

import {
  assistantBot,
  cardBoard,
  dashboardCard,
  focusWidget,
  workDesk,
} from './scene-assets/dashboard.scene-asset.js';
import { createStudioFloor } from './scene-assets/studio.scene-asset.js';

const card = (id: string) => {
  const spec = CARDS.find((entry) => entry.id === id);
  if (!spec) throw new Error(`No card ${id} in content.ts CARDS`);
  return spec;
};

/**
 * Object3D entries are renderable prototypes: the scene references them by id
 * exactly like a glTF, and nothing is downloaded.
 */
export default defineAssets({
  ...blockAssets,
  'studio-floor': createStudioFloor(),
  'work-desk': workDesk(),
  'card-board': cardBoard(),
  // One line per card in content.ts CARDS (check reads these ids; add a line when you add a card).
  'card-tasks': dashboardCard(card('card-tasks')),
  'card-calendar': dashboardCard(card('card-calendar')),
  'card-notes': dashboardCard(card('card-notes')),
  'card-mail': dashboardCard(card('card-mail')),
  'card-focus': dashboardCard(card('card-focus')),
  'card-stats': dashboardCard(card('card-stats')),
  'focus-widget': focusWidget(),
  'assistant-bot': assistantBot(),
});
