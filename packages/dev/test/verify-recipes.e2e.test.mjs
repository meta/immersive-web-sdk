/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Every `iwsdk help verify` recipe (src/verify.js) runs against the fixture app through the preview CLI and must
// succeed. Set IWSDK_DEV_E2E_RECIPES=<app dir>: an installed preview app (e.g. `npx -y <set>/iwsdk-dev.tgz create
// /tmp/verify-app`); the test copies test/fixtures/verify-app/{src,public} over it (pads, a settings panel with a
// slider and a mute button, a bouncing ball, a sound from an AudioBuffer), runs the recipes in order on one session,
// then stops it.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { VERIFY_RECIPES } from '../src/verify.js';

const app = process.env.IWSDK_DEV_E2E_RECIPES;
const skip =
  app && existsSync(path.join(app, 'node_modules', '@iwsdk', 'core'))
    ? false
    : 'set IWSDK_DEV_E2E_RECIPES to an installed preview app';
const bin = fileURLToPath(new URL('../bin/iwsdk.js', import.meta.url));
const fixture = fileURLToPath(new URL('fixtures/verify-app', import.meta.url));
const recipes = new Map(VERIFY_RECIPES);

/** Shell words: '…' and "…" quote, spaces split. */
function words(line) {
  return [...line.matchAll(/'([^']*)'|"([^"]*)"|(\S+)/gu)].map(
    ([, single, double, bare]) => single ?? double ?? bare,
  );
}

function iwsdk(args) {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [bin, ...args],
      { cwd: app, timeout: 300_000, maxBuffer: 64 * 1024 * 1024 },
      (error, stdout) => {
        let json = null;
        try {
          json = JSON.parse(stdout);
        } catch {}
        resolve({ code: error ? (error.code ?? 1) : 0, json, stdout });
      },
    );
  });
}

/**
 * Runs `line` of recipe `name`: it must be in the recipe's text (so the help and this test stay one recipe), with
 * `fill` replacing its placeholders.
 */
async function step(name, line, fill = {}) {
  assert.ok(
    recipes.get(name).includes(line),
    `${name} no longer says: ${line}`,
  );
  let filled = line;
  for (const [placeholder, value] of Object.entries(fill)) {
    filled = filled.replace(placeholder, value);
  }
  const result = await iwsdk(words(filled));
  assert.equal(result.code, 0, `${line}: ${result.stdout.slice(0, 2000)}`);
  assert.equal(result.json?.ok, true, line);
  return result.json.data;
}

const RUNNERS = {
  'An app error': async (name) => {
    const report = await step(name, 'clock advance 3s');
    assert.equal(report.exit, 0);
    assert.deepEqual(report.errors, []);
  },
  'A state change': async (name) => {
    const report = await step(
      name,
      `clock advance 2s --until "becomes Game.phase == 'over' on 'Game'"`,
    );
    assert.equal(report.stop.reason, 'condition');
  },
  'A controller strike': async (name) => {
    await step(name, 'xr enter');
    assert.equal((await step(name, 'ecs find --name-pattern pad')).total, 4);
    await step(
      name,
      "xr animate-to --device controller-right --position 'Pad 1' --duration 0.2",
    );
    const report = await step(
      name,
      `clock advance 1s --until "becomes Pad.lit == true on 'Pad 1'"`,
    );
    assert.equal(report.stop.reason, 'condition');
  },
  'A ray click / UI press': async (name) => {
    await step(name, `xr press-ui --panel "Settings" --selector '#mute'`);
    const report = await step(
      name,
      'clock advance 1s --until "input last done"',
    );
    assert.equal(report.stop.reason, 'condition');
    const label = await iwsdk(
      words("ui inspect --panel Settings --selector '#mute-label'"),
    );
    assert.equal(label.json.data.elements[0].text, 'Muted');
  },
  'A slider drag': async (name) => {
    const thumb = await step(
      name,
      "ui inspect --panel Settings --selector '#volume-thumb'",
    );
    const [x, y, z] = thumb.elements[0].world.center;
    await step(name, 'xr look-at --device controller-right --target P', {
      '--target P': `--target ${x},${y},${z}`,
    });
    await step(name, 'xr set-select-value --device controller-right --value 1');
    // The panel faces +Z, so its track runs along world X.
    await step(
      name,
      'xr animate-to --device controller-right --position <P moved 0.2 m along the track> --duration 0.5',
      { '<P moved 0.2 m along the track>': `${x + 0.2},${y},${z}` },
    );
    await step(name, 'xr set-select-value --device controller-right --value 0');
    await step(name, 'clock advance 1s');
    const value = await step(
      name,
      "ui inspect --panel Settings --selector '#volume-value'",
    );
    assert.ok(Number(value.elements[0].text) > 50, value.elements[0].text);
  },
  'A throw or a bounce': async (name) => {
    // The fixture's ball bounces by itself (no grab needed); the trace part of the recipe is what is checked.
    const report = await step(
      name,
      `clock advance 3s --trace "speed 'Ball'" --trace "Object3D.worldPosition[0] on 'Ball'"`,
    );
    const x = report.trace[1];
    assert.ok(x.min.value < 0 && x.max.value > 0, JSON.stringify(x));
  },
  'A sound': async (name) => {
    // A pad hit starts a sound: move away, strike Pad 2, then the recipe's advance.
    for (const line of [
      'xr animate-to --device controller-right --position 0.3,1.3,-0.2 --duration 0.1',
      "xr animate-to --device controller-right --position 'Pad 2' --duration 0.2",
    ]) {
      assert.equal((await iwsdk(words(line))).json?.ok, true, line);
    }
    const report = await step(name, 'clock advance 1s --until "audio started"');
    assert.equal(report.stop.reason, 'condition');
    assert.ok(report.audio.length >= 1);
  },
  'How it looks': async (name) => {
    const check = await step(name, 'check');
    assert.equal(check.views.length, 3);
    await iwsdk(['clock', 'advance', '1f']);
    const shot = await step(name, 'page screenshot');
    assert.ok(existsSync(shot.screenshotPath));
  },
};

before(() => {
  if (skip) {
    return;
  }
  for (const dir of ['src', 'public']) {
    cpSync(path.join(fixture, dir), path.join(app, dir), { recursive: true });
  }
  for (const leftover of ['src/title-panel.ts', 'public/ui/title.uikitml']) {
    rmSync(path.join(app, leftover), { force: true });
  }
});

after(async () => {
  if (!skip) {
    await iwsdk(['stop', '--force']);
  }
});

test('every help verify recipe has a runner', { skip }, () => {
  assert.deepEqual(Object.keys(RUNNERS), [...recipes.keys()]);
});

for (const [name] of VERIFY_RECIPES) {
  test(`help verify: ${name}`, { skip }, () => RUNNERS[name](name));
}
