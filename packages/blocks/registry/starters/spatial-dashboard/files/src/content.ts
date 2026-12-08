/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { CardSpec } from './scene-assets/dashboard.scene-asset.js';

/** One data panel (src/data-panels.ts): a chart, stats and/or a list. Positions are metres from the player start. */
export interface DataPanelSpec {
  id: string;
  title: string;
  subtitle?: string;
  at: [number, number, number];
  width?: number;
  chart?: { labels: string[]; values: number[]; unit?: string; color?: string };
  stats?: { label: string; value: string }[];
  list?: string[];
  note?: string;
}

/**
 * Dashboard content. Each card becomes an asset `card-<n>` (src/assets.ts)
 * placed by a scene node with RayInteractable. Keep text plain ASCII.
 */
export const CARDS: CardSpec[] = [
  { id: 'card-tasks', title: 'Tasks', subtitle: '3 open today', detail: 'Ship the review notes, then lunch', accent: 0xff5470, surface: 0x3a1824, icon: 'tasks' },
  { id: 'card-calendar', title: 'Calendar', subtitle: 'Next: 10:30', detail: 'Standup at 10:30 in Room 4', accent: 0xfde74c, surface: 0x3a3216, icon: 'calendar' },
  { id: 'card-notes', title: 'Notes', subtitle: '2 drafts', detail: 'Draft: Q3 plan, page 2 of 5', accent: 0x9bc53d, surface: 0x1c351f, icon: 'notes' },
  { id: 'card-mail', title: 'Inbox', subtitle: '5 unread', detail: '5 unread, 1 flagged from Sam', accent: 0x5bc0eb, surface: 0x173344, icon: 'mail' },
  { id: 'card-focus', title: 'Focus', subtitle: '25 min block', detail: 'Focus block: 25 minutes, do not disturb', accent: 0xc3a8ff, surface: 0x2c2545, icon: 'focus' },
  { id: 'card-stats', title: 'Progress', subtitle: '68% of goal', detail: 'Weekly goal at 68 percent', accent: 0xff9f1c, surface: 0x3c2613, icon: 'stats' },
];

/** Colors for the focus widget, one palette button each (widget-panel ids theme-0..2). */
export const WIDGET_THEMES = [
  { label: 'Ember', core: 0xff7a18, emissive: 0xff5a12, accent: 0xffb36b, idle: '#3a2015', hover: '#65341b', selected: '#b64d0b' },
  { label: 'Tide', core: 0x42c7e8, emissive: 0x1598ba, accent: 0x9ce8f7, idle: '#15313a', hover: '#1d5362', selected: '#1686a3' },
  { label: 'Orchid', core: 0xb98cff, emissive: 0x8058c7, accent: 0xd9c1ff, idle: '#2d2340', hover: '#4a3768', selected: '#7651b5' },
] as const;

/** What the assistant says, in turn, each time it is poked or pressed. */
export const ASSISTANT_LINES = [
  'Hi! Look at a card and pinch to pin it.',
  'Your next meeting is at 10:30.',
  'Pull the focus cube closer with a pinch.',
  'Nice work. 3 tasks left today.',
];

/**
 * Data panels for dashboards and reports: replace these with the request's own data (charts for trends, lists for
 * items, stats for single numbers). Each panel can be slid around and "Reset layout" puts them back.
 */
export const DATA_PANELS: DataPanelSpec[] = [
  {
    id: 'data-trend',
    title: 'Weekly trend',
    subtitle: 'Demo data: replace in src/content.ts',
    at: [-0.95, 1.55, -1.45],
    chart: { labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], values: [12, 9, 14, 7, 11], unit: '', color: '#5bc0eb' },
  },
  {
    id: 'data-items',
    title: 'Open items',
    subtitle: 'Demo data: replace in src/content.ts',
    at: [0.95, 1.55, -1.45],
    stats: [{ label: 'Open', value: '4' }],
    list: ['Demo item one', 'Demo item two', 'Demo item three', 'Demo item four'],
  },
];
