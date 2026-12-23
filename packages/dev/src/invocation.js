/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Where the app is (DESIGN §3.7) and how the caller runs this CLI (§3.6). Inside an app the bin is local
 * (`npx @iwsdk/dev`). Outside the app, use the
 * preview set's full form (`npx -y <set>/iwsdk-dev.tgz …`).
 */
import { inProject } from '@iwsdk/cli';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
const PREVIEW_FILE = fileURLToPath(new URL('../preview.json', import.meta.url));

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

/** The full first-run form from the set's preview.json (`npx -y <spec>`), or null outside a packed set. */
export function fullForm(previewFile = PREVIEW_FILE) {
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
  return `${fullForm(previewFile) ?? 'npx -y <set>/iwsdk-dev.tgz'} create ${dir}`;
}
