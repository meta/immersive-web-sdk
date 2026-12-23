/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The Verify recipes: the one source of `iwsdk help verify` and the Verify section of the generated AGENTS.md
 * (scripts/guidance.mjs). test/verify-recipes.e2e.test.mjs runs every recipe against test/fixtures/verify-app.
 */
export const VERIFY_RECIPES = [
  [
    'An app error',
    `clock advance 3s
exit 5 = an error fired: summary has the message and file:line; data.errors[] has the stack.
exit 0 = it ran without one. To stop at the first error: --until error.`,
  ],
  [
    'A state change',
    `clock advance 2s --until "becomes Game.phase == 'over' on 'Game'"   (data.stop.reason: condition |
duration; duration = it did NOT happen in time, and the summary says so)`,
  ],
  [
    'A controller strike',
    `xr enter; ecs find --name-pattern pad
xr animate-to --device controller-right --position 'Pad 1' --duration 0.2
clock advance 1s --until "becomes Pad.lit == true on 'Pad 1'"
(--position takes an entity name. To use coordinates instead, use the XR-origin ones:
scene transform --entity-index N -> data.positionRelativeToXROrigin)`,
  ],
  [
    'A ray click / UI press',
    `xr press-ui --panel "Settings" --selector '#mute'; clock advance 1s --until "input last done"
(data.inputs[0].hit, or press_ui_missed with what the ray is on)`,
  ],
  [
    'A slider drag',
    `ui inspect --panel Settings --selector '#volume-thumb'     -> the element's world centre (.world) = P
xr look-at --device controller-right --target P            (P as x,y,z; '#12' means an entity)
xr set-select-value --device controller-right --value 1
xr animate-to --device controller-right --position <P moved 0.2 m along the track> --duration 0.5
xr set-select-value --device controller-right --value 0
clock advance 1s; ui inspect --panel Settings --selector '#volume-value' (or ecs query) for the value`,
  ],
  [
    'A throw or a bounce',
    `xr run-sequence (the iwsdk-grab skill), then
clock advance 3s --trace "speed 'Ball'" --trace "Object3D.worldPosition[0] on 'Ball'"
(data.trace: the velocity reverses at the wall)`,
  ],
  [
    'A sound',
    `clock advance 1s --until "audio started"    data.audio lists each source started (frame, node)
Web Audio runs on app time; not every node exists (OscillatorNode does not: the error names
it; use an AudioBuffer you fill). Starts are recorded, not the samples heard.`,
  ],
  [
    'How it looks',
    'check (front/left/right views), or page screenshot after clock advance',
  ],
];

const COLUMN = 23;

/** The recipes as `help verify` prints them: the name in a 23-character column, the lines beside it. */
export function verifyRecipesText() {
  return VERIFY_RECIPES.map(([name, body]) =>
    body
      .split('\n')
      .map((line, index) =>
        `${index === 0 ? name.padEnd(COLUMN) : ' '.repeat(COLUMN)}${line}`.trimEnd(),
      )
      .join('\n'),
  ).join('\n');
}

export function verifyHelp() {
  return `Verify with real input, then read the result. Copy and adapt. (Each recipe is tested against a fixture app.)

${verifyRecipesText()}`;
}
