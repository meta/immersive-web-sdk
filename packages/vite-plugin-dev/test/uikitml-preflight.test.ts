/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  validateUIKitMLDirectory,
  validateUIKitMLSource,
} from '../src/uikitml-preflight.js';

const tempDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe('UIKitML production preflight', () => {
  it('accepts valid Horizon UIKitML', async () => {
    await expect(
      validateUIKitMLSource(
        '<Button style="padding: 12px">Continue</Button>',
        '/public/ui/menu.uikitml',
      ),
    ).resolves.toBeUndefined();
  });

  it('reports unsupported shorthand with file and source location', async () => {
    await expect(
      validateUIKitMLSource(
        '<div style="padding: 12px 24px">Continue</div>',
        '/public/ui/menu.uikitml',
      ),
    ).rejects.toThrow(
      /Invalid UIKitML \/public\/ui\/menu\.uikitml:.*Invalid value for property "padding".*0:1/s,
    );
  });

  it('aggregates invalid files while returning valid files for watching', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'iwsdk-uikitml-'));
    tempDirectories.push(root);
    await mkdir(path.join(root, 'ui'), { recursive: true });
    await writeFile(path.join(root, 'ui', 'valid.uikitml'), '<div>OK</div>');
    await expect(validateUIKitMLDirectory(root)).resolves.toEqual({
      files: [path.join(root, 'ui', 'valid.uikitml')],
      warnings: [],
    });

    await writeFile(
      path.join(root, 'ui', 'invalid.uikitml'),
      '<style>.card { padding: 8px 16px; }</style><div class="card" />',
    );
    await expect(validateUIKitMLDirectory(root)).rejects.toThrow(
      /invalid\.uikitml.*Invalid value for property "padding"/s,
    );
  });

  describe('app-defined componentSets', () => {
    async function app(source: string, uikitml: string) {
      const root = await mkdtemp(path.join(os.tmpdir(), 'iwsdk-uikitml-'));
      tempDirectories.push(root);
      await mkdir(path.join(root, 'public', 'ui'), { recursive: true });
      await mkdir(path.join(root, 'src'));
      await writeFile(path.join(root, 'src', 'index.ts'), source);
      await writeFile(path.join(root, 'public', 'ui', 'a.uikitml'), uikitml);
      return validateUIKitMLDirectory(path.join(root, 'public'), root);
    }
    const custom = 'const o = { spatialUI: { componentSets: [appSet] } };';

    it('warns about tags the build cannot check', async () => {
      const result = await app(
        custom,
        '<div><app-badge level="3"><AppIcon /></app-badge></div>',
      );
      expect(result.warnings).toHaveLength(1);
      expect(result.warnings[0]).toContain('<app-badge>, <AppIcon>');
    });

    it('accepts shorthand and assigned componentSets', async () => {
      for (const source of [
        'const o = { spatialUI: { kit, componentSets } };',
        'spatialUI.componentSets = sets;',
      ]) {
        await expect(app(source, '<app-badge />')).resolves.toBeDefined();
      }
    });

    it('still rejects other mistakes in and around custom tags', async () => {
      await expect(
        app(
          custom,
          '<div><app-badge><div style="padding: 1px 2px" /></app-badge></div>',
        ),
      ).rejects.toThrow(/Invalid value for property "padding"/);
    });

    it('still rejects unknown tags without custom componentSets', async () => {
      for (const source of [
        'World.create(el, {});',
        'const o = { spatialUI: { componentSets: [] } };',
      ]) {
        await expect(app(source, '<app-badge />')).rejects.toThrow(
          /Unknown component <app-badge>/,
        );
      }
    });
  });

  it('deduplicates unsupported glyphs and identifies their source element', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'iwsdk-uikitml-'));
    tempDirectories.push(root);
    await mkdir(path.join(root, 'ui'), { recursive: true });
    const file = path.join(root, 'ui', 'localized.uikitml');
    await writeFile(file, '<div id="greeting">Café Café 日本語 😀😀</div>');

    const result = await validateUIKitMLDirectory(root);

    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain(file);
    expect(result.warnings[0]).toContain('"é" (U+00E9)');
    expect(result.warnings[0].match(/U\+00E9/g)).toHaveLength(1);
    expect(result.warnings[0].match(/U\+1F600/g)).toHaveLength(1);
    expect(result.warnings[0]).toContain('<div#greeting> 1:20');
    expect(result.warnings[0]).toContain('custom @font-face');
  });
});
