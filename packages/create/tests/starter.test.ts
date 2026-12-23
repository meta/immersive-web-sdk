/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { getRecommendedConfiguration } from '../src/catalog.js';
import { buildStarterProjectFiles } from '../src/project-files.js';
import { applyStarterChoice, resolveStarterChoice } from '../src/starter.js';

const PACKAGE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const TEMPLATE_ROOT = path.join(PACKAGE_ROOT, 'dist', 'template');
const npmSource = { getPackageInstallSpec: () => undefined };
const temp: string[] = [];

afterEach(async () => {
  await Promise.all(
    temp.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

async function files(extraPackages: string[] = []) {
  const configuration = getRecommendedConfiguration('vr');
  return buildStarterProjectFiles({
    appName: 'app',
    configuration: { ...configuration, target: 'vr' },
    language: 'ts',
    packageSource: npmSource,
    templateRoot: TEMPLATE_ROOT,
    extraPackages,
  });
}

describe('guidance that requires @iwsdk/blocks', () => {
  it('leaves the iwsdk-blocks skill and its permission out of a plain project', async () => {
    const output = await files();
    expect(
      output.some((file) => file.path.includes('/skills/iwsdk-blocks/')),
    ).toBe(false);
    const settings = output.find(
      (file) => file.path === '.claude/settings.json',
    );
    expect(String(settings?.contents)).not.toContain('Skill(iwsdk-blocks)');
    expect(String(settings?.contents)).toContain('Skill(iwsdk-dev)');
    const pkg = JSON.parse(
      String(output.find((file) => file.path === 'package.json')?.contents),
    );
    expect(pkg.devDependencies['@iwsdk/blocks']).toBeUndefined();
  });

  it('adds the skill, its permission and the dependency for a blocks project', async () => {
    const output = await files(['@iwsdk/blocks']);
    for (const root of ['.claude/skills', '.agents/skills']) {
      expect(
        output.some((file) => file.path === `${root}/iwsdk-blocks/SKILL.md`),
        root,
      ).toBe(true);
    }
    const settings = output.find(
      (file) => file.path === '.claude/settings.json',
    );
    expect(String(settings?.contents)).toContain('Skill(iwsdk-blocks)');
    const pkg = JSON.parse(
      String(output.find((file) => file.path === 'package.json')?.contents),
    );
    expect(pkg.devDependencies['@iwsdk/blocks']).toBeDefined();
  });
});

describe('--starter and --plan', () => {
  it('resolves nothing without either flag', async () => {
    expect(await resolveStarterChoice({})).toBeNull();
  });

  it('keeps Studio separate from Blocks starters and plans', async () => {
    await expect(
      resolveStarterChoice({ template: 'studio' }),
    ).resolves.toBeNull();
    for (const options of [{ starter: 'sandbox' }, { plan: 'a ring toss' }]) {
      await expect(
        resolveStarterChoice({ template: 'studio', ...options }),
      ).rejects.toThrow(/--template studio cannot be combined/);
    }
  });

  it('takes the target from the starter', async () => {
    expect(
      await resolveStarterChoice({ starter: 'ar-placement' }),
    ).toMatchObject({ starter: 'ar-placement', target: 'ar', request: null });
  });

  it('routes a request to a starter with --plan', async () => {
    const choice = await resolveStarterChoice({
      plan: 'A carnival ring toss: I throw rings onto bottles for points',
    });
    expect(choice?.starter).toBe('ball-toss');
    expect(choice?.target).toBe('vr');
  });

  it('rejects an unknown starter and an empty plan', async () => {
    await expect(resolveStarterChoice({ starter: 'nope' })).rejects.toThrow(
      /Unknown starter "nope"/,
    );
    await expect(resolveStarterChoice({ plan: '  ' })).rejects.toThrow(
      /--plan needs the request/,
    );
  });

  it('applies the starter to a scaffolded project and records the plan', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'create-starter-'));
    temp.push(dir);
    for (const file of await files(['@iwsdk/blocks'])) {
      await mkdir(path.dirname(path.join(dir, file.path)), { recursive: true });
      await writeFile(path.join(dir, file.path), file.contents);
    }
    const lines = await applyStarterChoice(dir, {
      starter: 'sandbox',
      target: 'vr',
      request: 'a pottery wheel',
      title: 'Sandbox',
    });
    expect(lines[0]).toMatch(/^Starter sandbox: \d+ blocks in src\/blocks\//);
    expect(existsSync(path.join(dir, 'src/robot.ts'))).toBe(false);
    expect(existsSync(path.join(dir, 'src/blocks/index.ts'))).toBe(true);
    const pkg = JSON.parse(
      await readFile(path.join(dir, 'package.json'), 'utf8'),
    );
    expect(pkg.scripts.build).toBe('iwsdk-blocks check && vite build');
    const plan = JSON.parse(
      await readFile(path.join(dir, 'iwsdk.plan.json'), 'utf8'),
    );
    expect(plan).toMatchObject({
      request: 'a pottery wheel',
      starter: 'sandbox',
    });
  });
});
