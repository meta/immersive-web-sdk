/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { copyFile, mkdir } from 'fs/promises';
import path from 'path';
import {
  createRawOutput,
  createSuccess,
  isCliExitOutput,
  isCliFailure,
  isCliRawOutput,
} from '../cli-results.js';
import type {
  CliOptions,
  CliRawOutput,
  CliSuccess,
  ResolvedCliIo,
} from '../cli-types.js';
import { handleClockCommand } from './clock.js';
import { handleRuntimeOperation } from './runtime.js';

/** Where each view points the headset, relative to its position (metres, XR origin axes: -Z is ahead). */
export const SCREENSHOT_VIEWS: Record<string, [number, number, number]> = {
  front: [0, 0, -2],
  left: [-2, -0.2, -1],
  right: [2, -0.2, -1],
  down: [0, -1.4, -1.2],
  up: [0, 1.6, -1.2],
  back: [0, 0, 2],
};

const DEFAULT_VIEWS = ['front', 'left', 'right'];

function payload(output: unknown): any {
  const inner = isCliExitOutput(output) ? output.output : output;
  if (isCliFailure(inner)) {
    throw new Error(inner.error.message);
  }
  return isCliRawOutput(inner) ? inner.value : inner;
}

/**
 * `browser screenshot --views front,left,right` (agent time): the visual self-review in one call. Enters XR if no
 * session is presenting, then for each view points the headset (`xr look-at`), advances one frame and copies that
 * frame's image to `<output-dir>/<view>.png` (default artifacts/views). The headset gets its pose back at the end.
 */
export async function handleScreenshotViews(
  options: CliOptions,
  io: ResolvedCliIo,
): Promise<CliRawOutput | CliSuccess<unknown>> {
  const views =
    typeof options.views === 'string'
      ? options.views
          .split(',')
          .map((view) => view.trim())
          .filter(Boolean)
      : DEFAULT_VIEWS;
  const unknown = views.filter((view) => !(view in SCREENSHOT_VIEWS));
  if (views.length === 0 || unknown.length > 0) {
    throw new Error(
      `--views takes a comma-separated list of ${Object.keys(SCREENSHOT_VIEWS).join(', ')}${unknown.length ? `; unknown: ${unknown.join(', ')}` : ''}`,
    );
  }
  const outputDir = path.resolve(
    io.cwd,
    typeof options.outputDir === 'string'
      ? options.outputDir
      : 'artifacts/views',
  );
  const common: CliOptions = {
    raw: true,
    ...(typeof options.workspace === 'string'
      ? { workspace: options.workspace }
      : {}),
  };
  const xr = async (action: string, input: Record<string, unknown>) =>
    payload(
      await handleRuntimeOperation(
        'xr',
        action,
        { ...common, inputJson: JSON.stringify(input) },
        io,
      ),
    );
  const advance = async (input: Record<string, unknown>) => {
    const report = payload(
      await handleClockCommand(
        'advance',
        [],
        { ...common, inputJson: JSON.stringify(input) },
        [],
        io,
      ),
    );
    if (report?.exit !== 0) {
      throw new Error(
        `clock advance ${JSON.stringify(input)} did not complete (exit ${report?.exit}, stop ${report?.stop?.reason})${report?.errors?.length ? `: ${report.errors[0].message}` : ''}`,
      );
    }
    return report;
  };

  const notes: string[] = [];
  const status = await xr('status', {});
  const enteredXr = status?.sessionActive !== true;
  if (enteredXr) {
    await xr('enter', {});
    await advance({ length: '2s', until: ['xr presenting'] });
    notes.push('Entered XR first (no session was presenting).');
  }
  const head = await xr('get-transform', { device: 'headset' });
  // xr get-transform answers {x, y, z} (rig metres).
  const at = (head?.position ?? {}) as { x?: number; y?: number; z?: number };
  const [x, y, z] = [at.x ?? 0, at.y ?? 1.6, at.z ?? 0];
  await mkdir(outputDir, { recursive: true });
  const shots: Array<{ view: string; file: string; frame: number }> = [];
  for (const view of [...views, null]) {
    if (view === null) {
      // The headset goes back to the pose it had (one more frame applies it).
      await xr('set-transform', {
        device: 'headset',
        position: head?.position ?? { x, y, z },
        ...(head?.orientation ? { orientation: head.orientation } : {}),
      });
      await advance({ length: '1f' });
      break;
    }
    const [dx, dy, dz] = SCREENSHOT_VIEWS[view];
    await xr('look-at', {
      device: 'headset',
      target: { x: x + dx, y: y + dy, z: z + dz },
    });
    const report = await advance({ length: '1f' });
    const source = report?.capture?.files?.[0];
    if (typeof source !== 'string') {
      throw new Error(`clock advance drew no frame for the ${view} view`);
    }
    const file = path.join(outputDir, `${view}.png`);
    await copyFile(source, file);
    shots.push({ view, file, frame: report.stop?.frame ?? report.to?.frame });
  }
  const result = {
    views: shots,
    enteredXr,
    note: 'Read each image. The headset is back where it was; time moved one frame per view (and one to restore it).',
    ...(notes.length ? { notes } : {}),
  };
  return options.raw ? createRawOutput(result) : createSuccess(result);
}
