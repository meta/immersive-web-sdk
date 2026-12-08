/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  buildHostedAgentDocs,
  compareStable,
  insertBanner,
  retargetLinks,
} from './build-hosted-agent-docs.mjs';

const SKILL = (body) => `---\nname: iwsdk-dev\n---\n\n# IWSDK\n\n${body}\n`;

async function commit(root, files, message) {
  for (const [relativePath, contents] of Object.entries(files)) {
    const target = path.join(root, relativePath);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, contents);
  }
  execFileSync('git', ['add', '-A'], { cwd: root });
  execFileSync(
    'git',
    ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', message],
    { cwd: root },
  );
}

const version = (v) =>
  `${JSON.stringify({ name: '@iwsdk/core', version: v })}\n`;

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'iwsdk-hosted-docs-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  execFileSync('git', ['init', '-q'], { cwd: root });
  await commit(
    root,
    {
      'packages/core/package.json': version('1.0.0'),
      'docs/public/skill.md': SKILL('one-zero'),
      'docs/public/go.md': '# Go\n\nRead https://iwsdk.dev/skill.md\n',
    },
    'release 1.0.0',
  );
  await commit(root, { 'docs/public/skill.md': SKILL('one-one') }, 'docs');
  await commit(
    root,
    { 'packages/core/package.json': version('1.1.0-rc.0') },
    'rc',
  );
  await commit(
    root,
    { 'packages/core/package.json': version('1.1.0') },
    'release 1.1.0',
  );
  await commit(
    root,
    { 'docs/public/skill.md': SKILL('one-two-feature') },
    'docs',
  );
  await commit(
    root,
    { 'packages/core/package.json': version('1.2.0-rc.0') },
    'rc',
  );
  return root;
}

test('compareStable orders numerically', () => {
  assert.ok(compareStable('1.10.0', '1.9.3') > 0);
  assert.equal(compareStable('2.0.0', '2.0.0'), 0);
});

test('insertBanner keeps frontmatter on the first line', () => {
  const result = insertBanner(SKILL('x'), '> banner');
  assert.ok(result.startsWith('---\nname: iwsdk-dev\n---\n\n> banner\n'));
  assert.equal(insertBanner('# Go\n', '> b'), '> b\n\n# Go\n');
});

test('retargetLinks keeps hosted files in one channel', () => {
  assert.equal(
    retargetLinks(
      'see https://iwsdk.dev/skill.md and https://iwsdk.dev/go.md',
      'next',
    ),
    'see https://iwsdk.dev/next/skill.md and https://iwsdk.dev/next/go.md',
  );
});

test('serves the published release, archives and unreleased main', async (t) => {
  const root = await fixture(t);
  const outputRoot = path.join(root, 'dist');
  // VitePress copies main's public files first; they must be replaced.
  await mkdir(outputRoot);
  await writeFile(path.join(outputRoot, 'skill.md'), SKILL('one-two-feature'));

  const { release } = await buildHostedAgentDocs({
    root,
    outputRoot,
    latest: '1.1.0',
  });
  assert.equal(release, '1.1.0');

  const read = (p) => readFile(path.join(outputRoot, p), 'utf8');
  const latest = await read('skill.md');
  assert.match(latest, /one-one/u);
  assert.doesNotMatch(latest, /one-two-feature/u);
  assert.match(latest, /\*\*IWSDK v1\.1\.0\.\*\*/u);
  assert.ok(latest.startsWith('---\nname: iwsdk-dev\n'));

  assert.match(await read('v1.0.0/skill.md'), /one-zero/u);
  assert.match(await read('v1.1.0/skill.md'), /one-one/u);
  assert.match(await read('v1.0.0/go.md'), /iwsdk\.dev\/v1\.0\.0\/skill\.md/u);
  assert.match(await read('go.md'), /Read https:\/\/iwsdk\.dev\/skill\.md/u);

  const next = await read('next/skill.md');
  assert.match(next, /one-two-feature/u);
  assert.match(next, /Unreleased IWSDK/u);
  assert.match(await read('next/go.md'), /iwsdk\.dev\/next\/skill\.md/u);
  assert.equal(existsSync(path.join(outputRoot, 'v1.1.0-rc.0')), false);
});

test('falls back to the newest stable version in git history', async (t) => {
  const root = await fixture(t);
  const { release } = await buildHostedAgentDocs({
    root,
    outputRoot: path.join(root, 'dist'),
    latest: null,
  });
  assert.equal(release, '1.1.0');
});

test('does not archive versions newer than the published release', async (t) => {
  const root = await fixture(t);
  const outputRoot = path.join(root, 'dist');
  await buildHostedAgentDocs({ root, outputRoot, latest: '1.0.0' });
  assert.match(
    await readFile(path.join(outputRoot, 'skill.md'), 'utf8'),
    /one-zero/u,
  );
  assert.equal(existsSync(path.join(outputRoot, 'v1.1.0')), false);
});

test('fails when the published release is not in git history', async (t) => {
  const root = await fixture(t);
  await assert.rejects(
    buildHostedAgentDocs({
      root,
      outputRoot: path.join(root, 'dist'),
      latest: '9.9.9',
    }),
    /Release 9\.9\.9 has no version bump/u,
  );
});
