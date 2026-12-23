/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The packages `create` writes into an app: those this @iwsdk/dev was released with.
 * - From npm: the IWSDK version it depends on, and the native addon that version was tested with (`iwsdk.nativeNode`
 *   in package.json).
 * - From a packed set (scripts/preview/pack-preview.mjs): `preview.json` next to package.json maps every IWSDK/IWER
 *   package to its tarball.
 */
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { PreviewError } from './errors.js';

const PREVIEW_FILE = fileURLToPath(new URL('../preview.json', import.meta.url));
const PACKAGE_FILE = fileURLToPath(new URL('../package.json', import.meta.url));

/** The packages an app names itself. Their own dependencies bring the rest, at the same version. */
const APP_PACKAGES = [
  '@iwsdk/blocks',
  '@iwsdk/core',
  '@iwsdk/reference',
  '@iwsdk/vite-plugin-dev',
];

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

/** Whether this is the npm package: no packed set, and not a checkout (`scripts/` is not published). */
export function isReleased(file = PREVIEW_FILE) {
  return (
    !existsSync(file) &&
    !existsSync(new URL('../scripts/build.mjs', import.meta.url))
  );
}

/** The released versions. All `@iwsdk/*` packages but this one share a version: @iwsdk/create's, an exact dependency. */
export function releasedPackageSet(
  own = readJson(PACKAGE_FILE),
  version = readJson(
    createRequire(import.meta.url).resolve('@iwsdk/create/package.json'),
  ).version,
) {
  return {
    version: own.version,
    mode: 'registry',
    packages: {
      ...Object.fromEntries(APP_PACKAGES.map((name) => [name, version])),
      '@iwsdk/dev': own.version,
      '@iwer/native-node': own.iwsdk.nativeNode,
    },
  };
}

export function previewPackageSet(file = PREVIEW_FILE) {
  if (isReleased(file)) {
    return releasedPackageSet();
  }
  if (!existsSync(file)) {
    throw new PreviewError(
      'This @iwsdk/dev runs from a checkout, so create does not know which IWSDK packages to install. Use the released one (npx @iwsdk/dev@next create <app>), or pack a set.',
      'no_preview_set',
      {
        next: [
          'npx -y @iwsdk/dev@next create my-app',
          'node scripts/preview/pack-preview.mjs   (in an immersive-web-sdk checkout)',
        ],
      },
    );
  }
  const set = readJson(file);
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
    const set = readJson(file);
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
