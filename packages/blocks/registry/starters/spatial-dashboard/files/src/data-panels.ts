/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Data panels: real charts, lists and stats (DATA_PANELS in src/content.ts)
 * on panels the user arranges. Point at a panel and hold the trigger (or
 * pinch) to slide it; it stays where it is let go and keeps facing you.
 * "Reset layout" on the first panel puts every panel back.
 */

import { DistanceGrabbable, GrabSystem, MovementMode, Vector3, World } from '@iwsdk/core';
import { createPanel, type PanelHandle, type PanelRow } from './blocks/panel/panel.js';
import { DATA_PANELS, type DataPanelSpec } from './content.js';

export interface DataPanels {
  panels: Map<string, PanelHandle>;
  /** Put every panel back where it started. */
  resetLayout(): void;
  /** The handle for one panel by id, to update its rows (ui.setChart / setList / set). */
  get(id: string): PanelHandle | undefined;
}

function rowsFor(spec: DataPanelSpec, withReset: boolean): PanelRow[] {
  const rows: PanelRow[] = [];
  if (spec.chart) rows.push({ chart: 'chart', unit: spec.chart.unit, items: spec.chart.labels.map((label) => ({ label, color: spec.chart!.color })) });
  if (spec.stats) for (const [i, s] of spec.stats.entries()) rows.push({ stat: `stat-${i}`, label: s.label, value: s.value });
  if (spec.list) rows.push({ list: 'list', max: spec.list.length });
  if (spec.note) rows.push({ text: 'note', value: spec.note, size: 'sm' });
  if (withReset) rows.push({ buttons: [{ id: 'reset-layout', label: 'Reset layout', variant: 'secondary' }], columns: 1 });
  return rows;
}

export async function createDataPanels(world: World, specs: readonly DataPanelSpec[] = DATA_PANELS): Promise<DataPanels> {
  const panels = new Map<string, PanelHandle>();
  const homes = new Map<string, Vector3>();
  for (const [i, spec] of specs.entries()) {
    const ui = await createPanel(world, {
      title: spec.title,
      subtitle: spec.subtitle,
      at: spec.at,
      width: spec.width ?? 0.62,
      // These panels are the content: keep them where the layout puts them.
      place: 'exact',
      rows: rowsFor(spec, i === 0),
    });
    if (spec.chart) ui.setChart('chart', spec.chart.values);
    if (spec.list) ui.setList('list', spec.list);
    // Slide with a ray pinch or trigger (translate only), and stay where let go.
    ui.entity.addComponent(DistanceGrabbable, {
      movementMode: MovementMode.MoveAtSource,
      translate: true,
      rotate: false,
      scale: false,
    });
    panels.set(spec.id, ui);
    homes.set(spec.id, ui.object.position.clone());
  }
  const resetLayout = () => {
    const grab = world.getSystem(GrabSystem);
    for (const [id, ui] of panels) {
      grab?.forceRelease(ui.entity);
      ui.object.position.copy(homes.get(id)!);
    }
  };
  panels.values().next().value?.on('reset-layout', resetLayout);
  return { panels, resetLayout, get: (id) => panels.get(id) };
}
