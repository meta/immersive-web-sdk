/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// The preview CLI against a real app in XR: poke (examples/poke, installed with test-prep). Set
// IWSDK_DEV_E2E_POKE=<poke dir> to run it. It reloads the page of a running dev server, or starts one and stops it.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const app = process.env.IWSDK_DEV_E2E_POKE;
const skip =
  app && existsSync(path.join(app, 'node_modules', '@iwsdk', 'core'))
    ? false
    : 'set IWSDK_DEV_E2E_POKE to an installed examples/poke';
const bin = fileURLToPath(new URL('../bin/iwsdk.js', import.meta.url));

/** Runs `iwsdk <args>` in the app: exit code, parsed stdout (or its text) and stderr. */
const iwsdk = (...args) => invoke(bin, ...args);
// test-prep installs @iwsdk/cli in poke. Only that CLI owns its server lifecycle.
const server = (...args) =>
  invoke(
    path.join(app, 'node_modules/@iwsdk/cli/bin/iwsdk.js'),
    'dev',
    ...args,
  );

function invoke(executable, ...args) {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [executable, ...args],
      { cwd: app, timeout: 300_000, maxBuffer: 64 * 1024 * 1024 },
      (error, stdout, stderr) => {
        let json = null;
        try {
          json = JSON.parse(stdout);
        } catch {}
        resolve({ code: error ? (error.code ?? 1) : 0, json, stdout, stderr });
      },
    );
  });
}

const raw = async (...args) => (await iwsdk(...args)).json.data;
const counterText = async () =>
  (
    await raw(
      'ui',
      'inspect',
      '--input-json',
      '{"panel":"welcome-panel","selector":"#counter-button"}',
    )
  ).elements[0].text;
const presenting = async () => (await raw('clock', 'status')).xr.presenting;

async function enterXr() {
  assert.equal((await iwsdk('xr', 'enter')).code, 0);
  await iwsdk('clock', 'advance', '2s', '--until', 'xr presenting');
  assert.equal(await presenting(), true);
}

let started = false;

before(async () => {
  if (skip) {
    return;
  }
  const up = await server('up', '--runtime', 'node');
  assert.equal(up.code, 0, up.stderr || up.stdout);
  started = up.json?.data?.action === 'started';
  // A fresh page either way (a running server keeps its state).
  assert.equal((await iwsdk('browser', 'reload')).code, 0);
  await iwsdk('clock', 'advance', '3s');
  await enterXr();
});

after(async () => {
  if (started) {
    await server('down');
  }
});

/** The input an advance report lists for `input` (its result, or its error). */
const reported = (report, input) =>
  report.inputs.find((entry) => entry.input === input);

test(
  'xr press-ui increments the counter in XR and stays in XR',
  { skip },
  async () => {
    assert.equal(await counterText(), 'Click - 0');
    const press = await iwsdk(
      'xr',
      'press-ui',
      '--input-json',
      '{"panel":"Welcome Panel","selector":"#counter-button"}',
    );
    assert.equal(press.code, 0, press.stderr);
    // On agent time the press runs in the next advance: aim, 2 frames, the ray check, select.
    const { input, pending } = press.json.data;
    assert.equal(pending, true);
    const applied = await raw(
      'clock',
      'advance',
      '1s',
      '--until',
      'input last done',
    );
    assert.equal(applied.stop.reason, 'condition');
    assert.equal(applied.xrEnded, undefined);
    const { result, error } = reported(applied, input);
    assert.equal(error, undefined, JSON.stringify(error));
    // The aim is the button list-targets measures (0.592 x 0.088 m), not a metre-wide sphere.
    assert.deepEqual(result.element.world.size, [0.592, 0.088]);
    const listed = (await raw('xr', 'list-targets')).targets.find(
      (target) => target.name === 'counter-button',
    );
    assert.ok(Math.abs(result.aimedAt.xrOrigin.y - listed.position.y) < 0.002);
    assert.equal(result.hit.on, '#counter-button');
    assert.equal(await counterText(), 'Click - 1');
    assert.equal(await presenting(), true);
  },
);

test(
  'ui inspect takes the panel by name; xr get-transform takes player',
  { skip },
  async () => {
    const inspected = await raw(
      'ui',
      'inspect',
      '--input-json',
      '{"panel":"Welcome Panel","selector":"#exit-button"}',
    );
    assert.equal(inspected.elements[0].id, 'exit-button');
    const unknown = await iwsdk(
      'ui',
      'inspect',
      '--input-json',
      '{"panel":"Welcom Panel"}',
    );
    assert.match(
      JSON.parse(unknown.stdout).error.message,
      /Did you mean "Welcome Panel"\?/u,
    );
    const player = await raw(
      'xr',
      'get-transform',
      '--input-json',
      '{"device":"player"}',
    );
    assert.equal(player.device, 'player');
    assert.equal(player.position.length, 3);
    assert.equal(player.orientation.length, 4);
    const headset = await raw('xr', 'get-transform');
    assert.equal(headset.position.y > 1, true);
  },
);

test(
  'ecs pause names the clock advance; dropped snapshots and queued inputs are said at the source',
  { skip },
  async () => {
    const pause = await iwsdk('ecs', 'pause');
    assert.equal(pause.code, 1);
    assert.equal(JSON.parse(pause.stdout).error.code, 'clock_owns_time');
    let last;
    for (const label of ['a', 'b', 'c']) {
      last = await raw(
        'ecs',
        'snapshot',
        '--input-json',
        JSON.stringify({ label }),
      );
    }
    assert.match(last.note, /Dropped the oldest snapshot\(s\) a/u);
    await iwsdk(
      'xr',
      'animate-to',
      '--input-json',
      '{"device":"controller-left","position":{"x":-0.3,"y":1.2,"z":-0.5},"duration":0.5}',
    );
    const second = await raw(
      'xr',
      'animate-to',
      '--input-json',
      '{"device":"controller-right","position":{"x":0.3,"y":1.2,"z":-0.5},"duration":0.5}',
    );
    assert.equal(second.runsAfter, 1);
    assert.match(second.note, /one after another/u);
    const done = await raw(
      'clock',
      'advance',
      '2s',
      '--until',
      'input last done',
    );
    assert.equal(done.stop.reason, 'condition');
  },
);

test(
  'pressing Exit ends XR: the advance says so, and xr enter points at browser reload',
  { skip },
  async () => {
    const press = await raw(
      'xr',
      'press-ui',
      '--input-json',
      '{"panel":"welcome-panel","selector":"#exit-button"}',
    );
    const applied = await raw(
      'clock',
      'advance',
      '1s',
      '--until',
      'input last done',
    );
    assert.equal(reported(applied, press.input).error, undefined);
    assert.equal(typeof applied.xrEnded.frame, 'number');
    assert.equal(await presenting(), false);
    const enter = await iwsdk('xr', 'enter');
    assert.equal(enter.code, 1);
    assert.match(
      JSON.parse(enter.stdout).error.message,
      /offered\. If the app offered a session that has since ended \(an Exit button\), iwsdk browser reload/u,
    );
    // press-ui outside XR says how to get there, at once.
    const outside = await iwsdk(
      'xr',
      'press-ui',
      '--input-json',
      '{"panel":"welcome-panel","selector":"#counter-button"}',
    );
    assert.equal(outside.code, 1);
    const { error } = JSON.parse(outside.stdout);
    assert.equal(error.code, 'xr_not_presenting');
    assert.equal(error.outcome, 'not_executed');
    assert.match(error.next[0], /xr enter/u);
  },
);
