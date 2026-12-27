/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFile, spawn } from 'child_process';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { afterEach, describe, expect, test } from 'vitest';

const execFileAsync = promisify(execFile);
const fixtures: string[] = [];

afterEach(async () => {
  await Promise.all(
    fixtures
      .splice(0)
      .map((fixture) => rm(fixture, { force: true, recursive: true })),
  );
});

describe('source CLI launcher', () => {
  test('explains how to build a directory-linked CLI', async () => {
    const fixture = await mkdtemp(path.join(os.tmpdir(), 'iwsdk-cli-source-'));
    fixtures.push(fixture);
    const binDir = path.join(fixture, 'bin');
    await mkdir(binDir);
    const launcher = path.join(binDir, 'iwsdk.js');
    await cp(new URL('../bin/iwsdk.js', import.meta.url), launcher);

    await expect(
      execFileAsync(process.execPath, [launcher]),
    ).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringContaining('pnpm --filter @iwsdk/cli build'),
    });
  });

  test('stops quietly when the reader of its output is gone', async () => {
    const fixture = await mkdtemp(path.join(os.tmpdir(), 'iwsdk-cli-pipe-'));
    fixtures.push(fixture);
    const launcher = path.join(fixture, 'bin', 'iwsdk.js');
    await mkdir(path.dirname(launcher));
    await mkdir(path.join(fixture, 'dist'));
    await cp(new URL('../bin/iwsdk.js', import.meta.url), launcher);
    await writeFile(path.join(fixture, 'package.json'), '{"type":"module"}');
    await writeFile(
      path.join(fixture, 'dist', 'cli.js'),
      "process.stdin.once('data', () => process.stdout.write('x'.repeat(1 << 20)));\n",
    );

    const child = spawn(process.execPath, [launcher]);
    let stderr = '';
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.stdout.destroy();
    child.stdin.end('go');
    const code = await new Promise((resolve) => child.on('close', resolve));
    expect({ code, stderr }).toEqual({ code: 0, stderr: '' });
  });
});
