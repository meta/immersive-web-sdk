/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { findPlaceholders } from '../src/check.js';

const require = createRequire(import.meta.url);
const createBin = path.join(
  path.dirname(require.resolve('@iwsdk/create/package.json')),
  'dist',
  'cli.js',
);

function scaffold(language, target = 'vr', extra = []) {
  const dir = mkdtempSync(path.join(tmpdir(), 'iwsdk-template-'));
  execFileSync(
    process.execPath,
    [
      createBin,
      'app',
      '--yes',
      '--no-install',
      '--no-git',
      '--target',
      target,
      '--language',
      language,
      ...extra,
    ],
    {
      cwd: dir,
      stdio: 'ignore',
    },
  );
  return path.join(dir, 'app');
}

function sources(root) {
  const out = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else {
        out.push(full);
      }
    }
  };
  walk(path.join(root, 'src'));
  return out;
}

for (const [language, target, title] of [
  ['ts', 'vr', ''],
  ['js', 'vr', ''],
  ['ts', 'ar', ''],
  ['ts', 'vr', 'Snow Globe'],
  ['js', 'vr', 'Drum <Pads>'],
]) {
  test(`@iwsdk/create --template studio (${language}, ${target}${title ? `, --title ${title}` : ''}): environment kept, no demo or panel left`, () => {
    const root = scaffold(language, target, [
      '--template',
      'studio',
      ...(title ? ['--title', title] : []),
    ]);
    for (const gone of [
      `src/robot.${language}`,
      `src/panel.${language}`,
      `src/scene-assets/decor.scene-asset.${language}`,
      'public/ui/label-grab.uikitml',
      'public/ui/welcome.uikitml',
      'public/audio',
    ]) {
      assert.equal(existsSync(path.join(root, gone)), false, gone);
    }
    // The environment is @iwsdk/core's studioEnvironmentAssets: no studio source file in the app.
    assert.equal(
      existsSync(
        path.join(root, `src/scene-assets/studio.scene-asset.${language}`),
      ),
      false,
    );
    assert.match(
      readFileSync(path.join(root, `src/assets.${language}`), 'utf8'),
      /\.\.\.studioEnvironmentAssets\(\)/u,
    );
    for (const file of sources(root)) {
      const text = readFileSync(file, 'utf8');
      assert.doesNotMatch(
        text,
        /robot|decor\.scene-asset|label-|welcome|\bPanelSystem\b/u,
        file,
      );
    }
    const scene = JSON.parse(
      readFileSync(
        path.join(root, 'public/scenes/main.iwsdk.scene.json'),
        'utf8',
      ),
    );
    const ids = scene.nodes.map((node) => node.id);
    for (const id of ids) {
      assert.match(
        id,
        /^(studio-floor|stage|key-light|fill-light|shadow-catcher|title-panel)$/u,
      );
    }
    if (target === 'vr') {
      assert.ok(ids.includes('studio-floor') && ids.includes('stage'));
    }
    assert.equal(ids.includes('title-panel'), Boolean(title));
    const assets = readFileSync(
      path.join(root, `src/assets.${language}`),
      'utf8',
    );
    // studioEnvironmentAssets() provides studio-floor and stage; every other placed asset is in the catalog.
    const fromCore = ['studio-floor', 'stage'];
    for (const node of scene.nodes) {
      if (node.content?.asset) {
        assert.ok(
          (fromCore.includes(node.content.asset) &&
            assets.includes('...studioEnvironmentAssets(')) ||
            assets.includes(`'${node.content.asset}'`) ||
            assets.includes(`${node.content.asset}:`),
          node.content.asset,
        );
      }
    }
    if (language === 'js') {
      for (const file of sources(root)) {
        assert.doesNotMatch(
          readFileSync(file, 'utf8'),
          / as HTMLDivElement|\(filePath: string\)|<UIKitMLAsset>|\): void/u,
          file,
        );
      }
    }
    const placeholders = findPlaceholders(root);
    if (title) {
      const ui = readFileSync(
        path.join(root, 'public/ui/title.uikitml'),
        'utf8',
      );
      assert.ok(ui.includes(title.replace('<', '&lt;').replace('>', '&gt;')));
      assert.doesNotMatch(ui, /PLACEHOLDER|exit-button|station/u);
      assert.ok(existsSync(path.join(root, `src/title-panel.${language}`)));
      // A --title panel is the app's own: check does not ask to remove it (create and check agree).
      assert.equal(
        placeholders.some((entry) => entry.where.includes('title')),
        false,
      );
    } else {
      assert.ok(
        placeholders.some((entry) =>
          entry.what.startsWith('Nothing of the app yet'),
        ),
      );
      assert.equal(placeholders.length, 1);
    }
  });
}

test('check: the starter demo and the welcome panel are listed', () => {
  const root = scaffold('ts');
  const found = findPlaceholders(root);
  assert.ok(found.some((entry) => entry.where === 'src/robot.ts'));
  assert.ok(found.some((entry) => entry.where.includes('welcome-panel')));
  assert.ok(
    found.some((entry) => entry.what.includes('Hello, Immersive Web!')),
  );
});

test('create --local-assets: the starter serves its stock model from public/', () => {
  const root = scaffold('ts', 'vr', ['--local-assets']);
  assert.ok(
    existsSync(path.join(root, 'public/example-assets/robot/robot.gltf')),
  );
  assert.match(
    readFileSync(path.join(root, '.env'), 'utf8'),
    /^VITE_IWSDK_EXAMPLE_ASSET_BASE_URL=\.\/example-assets$/mu,
  );
  assert.match(
    readFileSync(path.join(root, 'vite.config.ts'), 'utf8'),
    /host: true/u,
  );
});

test('check: the --title panel is a leftover once the app has its own content, unless adapted', async () => {
  const { writeFileSync } = await import('node:fs');
  const root = scaffold('ts', 'vr', [
    '--template',
    'studio',
    '--title',
    'Drums',
  ]);
  const sceneFile = path.join(root, 'public/scenes/main.iwsdk.scene.json');
  const scene = JSON.parse(readFileSync(sceneFile, 'utf8'));
  scene.nodes.push({ id: 'pad-1', name: 'Pad 1' });
  writeFileSync(sceneFile, JSON.stringify(scene));
  const leftover = (found) =>
    found.find((entry) =>
      entry.what.startsWith('A leftover: the create --title panel'),
    );
  assert.match(
    leftover(findPlaceholders(root)).fix,
    /Delete it .* or adapt it/u,
  );
  const ui = path.join(root, 'public/ui/title.uikitml');
  writeFileSync(
    ui,
    readFileSync(ui, 'utf8').replace(
      '</Panel>',
      '<div id="score">Score 0</div></Panel>',
    ),
  );
  assert.equal(leftover(findPlaceholders(root)), undefined);
});
