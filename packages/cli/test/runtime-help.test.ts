/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { expect, test } from 'vitest';
import { buildRuntimeCommandHelp } from '../src/help.js';
import {
  getRuntimeOperationByCliPath,
  resolveRuntimeOperationRequest,
} from '../src/runtime-contract.js';

test('prints fields nested inside array items in runtime help', () => {
  const help = buildRuntimeCommandHelp('browser', 'interact').join('\n');

  expect(help).toContain('steps[].action (required) [enum]');
  expect(help).toContain('keyDown');
  expect(help).toContain('keyUp');
  expect(help).toContain('steps[].durationMs [integer]');
  expect(help).toContain('steps[].locator.role [string]');
  expect(help).toContain('released automatically at the end of the batch');
});

test('shows a working hand sequence example, not an empty step', () => {
  const help = buildRuntimeCommandHelp('xr', 'run-sequence').join('\n');
  for (const action of ['run-sequence', 'set-hand-pose']) {
    const example = buildRuntimeCommandHelp('xr', action)
      .join('\n')
      .match(/--input-json '(.+)'/)![1];
    expect(() =>
      resolveRuntimeOperationRequest(
        getRuntimeOperationByCliPath('xr', action)!,
        JSON.parse(example),
      ),
    ).not.toThrow();
  }

  expect(help).toContain(
    `iwsdk xr run-sequence --input-json '{"device":"hand-right","steps":[{"label":"press","target":"counter-button","press":{}}]}'`,
  );
  expect(help).not.toContain('"steps":[{}]');
  expect(buildRuntimeCommandHelp('xr', 'set-hand-pose').join('\n')).toContain(
    `--input-json '{"device":"hand-right","poseId":"point"}'`,
  );
});

test('animate-to help shows entity positions, head and a valid example', () => {
  const help = buildRuntimeCommandHelp('xr', 'animate-to').join('\n');
  expect(help).toContain('position [object | string]');
  expect(help).toContain('headset (or head)');
  expect(help).toContain('moves[].rotate.axis (required) [enum | array]');
  const example = help.match(/--input-json '(.+)'/)![1];
  expect(() =>
    resolveRuntimeOperationRequest(
      getRuntimeOperationByCliPath('xr', 'animate-to')!,
      JSON.parse(example),
    ),
  ).not.toThrow();
});

test('clock help by profile: the node-agent text has v2 start/edits/end, the v2 exit table and audio started', async () => {
  const { buildClockHelp } = await import('../src/clock-help.js');
  const { setCliIdentity } = await import('../src/cli-profile.js');
  const full = buildClockHelp().join('\n');
  expect(full).toContain('exit 2 is the pass');
  expect(full).not.toContain('audio started');
  setCliIdentity({ bin: 'npx @iwsdk/dev', profile: 'node-agent' });
  try {
    const agent = buildClockHelp().join('\n');
    expect(agent).toContain('Start:  nothing to start.');
    expect(agent).toContain('Edits:  the next command after a code edit');
    expect(agent).toContain('End:    nothing to end.');
    expect(agent).toMatch(/^4 +the app stalled or crashed/m);
    expect(agent).not.toMatch(/^2 +duration/m);
    expect(agent).toContain('audio started');
    expect(agent).not.toContain('exit 2 is the pass');
    expect(agent).not.toContain('iwsdk dev up');
  } finally {
    setCliIdentity({});
  }
});
