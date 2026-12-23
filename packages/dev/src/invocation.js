/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Where the app is (DESIGN §3.7) and how the caller runs this CLI (§3.6). Inside an app the bin is local
 * (`npx @iwsdk/dev`). Outside the app, use the full
 * form: `npx -y @iwsdk/dev@<version> …` from npm, `npx -y <set>/iwsdk-dev.tgz …` from a packed set.
 */
import { inProject } from '@iwsdk/cli';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isReleased } from './preview-set.js';

const SELF = fileURLToPath(import.meta.url);
const PREVIEW_FILE = fileURLToPath(new URL('../preview.json', import.meta.url));
const PACKAGE_FILE = fileURLToPath(new URL('../package.json', import.meta.url));

/** Whether this CLI runs from `<app>/node_modules/` (an app's own install) rather than the npx cache or a checkout. */
export function isLocalInstall(self = SELF) {
  const parts = self.split(path.sep);
  const at = parts.lastIndexOf('node_modules');
  return (
    at > 0 &&
    existsSync(
      path.join(parts.slice(0, at).join(path.sep), 'iwsdk.config.json'),
    )
  );
}

/** The full first-run form (`npx -y <spec>`), or null in a checkout. */
export function fullForm(previewFile = PREVIEW_FILE) {
  if (isReleased(previewFile)) {
    const { version } = JSON.parse(readFileSync(PACKAGE_FILE, 'utf8'));
    return `npx -y @iwsdk/dev@${version}`;
  }
  try {
    const spec = JSON.parse(readFileSync(previewFile, 'utf8')).packages?.[
      '@iwsdk/dev'
    ];
    return typeof spec === 'string' ? `npx -y ${spec}` : null;
  } catch {
    return null;
  }
}

/** How the caller runs this CLI: `npx @iwsdk/dev` inside an app, else the full form (`npx @iwsdk/dev` in a checkout). */
export function callerBin({ self = SELF, previewFile = PREVIEW_FILE } = {}) {
  return isLocalInstall(self)
    ? 'npx @iwsdk/dev'
    : (fullForm(previewFile) ?? 'npx @iwsdk/dev');
}

/** One runnable line in the caller's form, using the host shell. */
export function hint(command, root = null, bin = callerBin()) {
  return inProject(root, `${bin} ${command}`);
}

/** The first command a new user types: `create <dir>` in the full form. */
export function createLine(dir = '<dir>', previewFile = PREVIEW_FILE) {
  return `${fullForm(previewFile) ?? 'npx -y @iwsdk/dev@next'} create ${dir}`;
}
