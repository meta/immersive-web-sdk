/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The preview package set this @iwsdk/dev belongs to: `preview.json`, written next to package.json when the set is
 * packed (scripts/preview/pack-preview.mjs). It maps every IWSDK/IWER package an app needs to the spec `create`
 * writes: an absolute tarball path (`file:`), or an npm alias in a registry build.
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PreviewError } from './errors.js';

const PREVIEW_FILE = fileURLToPath(new URL('../preview.json', import.meta.url));

export function previewPackageSet(file = PREVIEW_FILE) {
  if (!existsSync(file)) {
    throw new PreviewError(
      'This @iwsdk/dev is not from a preview package set (no preview.json), so create does not know which IWSDK packages to install. Use a packed set: npx <dir>/iwsdk-dev.tgz create <app>.',
      'no_preview_set',
      {
        next: [
          'node scripts/preview/pack-preview.mjs   (in an immersive-web-sdk checkout)',
        ],
      },
    );
  }
  const set = JSON.parse(readFileSync(file, 'utf8'));
  if (typeof set.packages?.['@iwsdk/core'] !== 'string') {
    throw new PreviewError(
      `${file} does not list @iwsdk/core`,
      'bad_preview_set',
    );
  }
  return set;
}

/** The hosts the set's tarballs are served from (none for a file: set, or outside a set). */
export function previewHosts(file = PREVIEW_FILE) {
  try {
    const set = JSON.parse(readFileSync(file, 'utf8'));
    return [
      ...new Set(
        Object.values(set.packages ?? {})
          .filter((spec) => /^https?:\/\//u.test(spec))
          .map((spec) => new URL(spec).hostname),
      ),
    ];
  } catch {
    return [];
  }
}
