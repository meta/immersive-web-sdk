/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Agent time's session plumbing: the `dev up` flags as the CLI passes them (`IWSDK_DEV_CLOCK`, `IWSDK_DEV_BOOT`,
 * `IWSDK_DEV_SEED`), and the journal header's versions.
 */
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

export interface AgentClockOptions {
  boot: 'ready' | 'none';
  seed: number;
}

/** Null on real time (the default). */
export function resolveAgentClockOptions(
  env: NodeJS.ProcessEnv,
): AgentClockOptions | null {
  const clock = env.IWSDK_DEV_CLOCK?.trim();
  if (!clock || clock === 'realtime') {
    return null;
  }
  if (clock !== 'agent') {
    throw new Error('IWSDK_DEV_CLOCK must be "agent" or "realtime"');
  }
  const boot = env.IWSDK_DEV_BOOT?.trim() || 'ready';
  if (boot !== 'ready' && boot !== 'none') {
    throw new Error('IWSDK_DEV_BOOT must be "ready" or "none"');
  }
  const seedText = env.IWSDK_DEV_SEED?.trim() || '1';
  const seed = Number(seedText);
  if (!Number.isSafeInteger(seed) || seed < 1) {
    throw new Error('IWSDK_DEV_SEED must be a positive integer');
  }
  return { boot, seed };
}

/** Written next to the emulator injection by its build (rollup.injection.config.js): the IWER it bundles. */
export const INJECTION_IWER_VERSION_FILE = 'iwer-version.json';

/**
 * The IWER version bundled into the plugin's emulator injection (what the page runs), from the file its build
 * writes; null when the injection was built without it.
 */
export function bundledIwerVersion(
  pluginDir: string = path.dirname(fileURLToPath(import.meta.url)),
): string | null {
  // dist/index.js (published), src/managed-browser/*.ts (tests and the source layout).
  const candidates = [
    path.join(pluginDir, 'injection', INJECTION_IWER_VERSION_FILE),
    path.join(
      pluginDir,
      '..',
      'dist',
      'injection',
      INJECTION_IWER_VERSION_FILE,
    ),
    path.join(
      pluginDir,
      '..',
      '..',
      'dist',
      'injection',
      INJECTION_IWER_VERSION_FILE,
    ),
  ];
  for (const file of candidates) {
    try {
      const version = (
        JSON.parse(fs.readFileSync(file, 'utf8')) as {
          iwer?: unknown;
        }
      ).iwer;
      if (typeof version === 'string' && version) {
        return version;
      }
    } catch {
      // Try the next layout.
    }
  }
  return null;
}

/**
 * The journal header's `versions:` line: the app's @iwsdk/core, the IWER the page runs (bundled into the plugin's
 * injection; the app's node_modules/iwer only if the injection doesn't say) and the app's @iwsdk/cli.
 */
export function agentClockVersions(
  projectRoot: string,
  iwerVersion: string | null = bundledIwerVersion(),
): string {
  const version = (name: string): string => {
    // Packages may not export ./package.json: look it up in node_modules, from the project up.
    for (let dir = projectRoot; ; dir = path.dirname(dir)) {
      const file = path.join(dir, 'node_modules', name, 'package.json');
      if (fs.existsSync(file)) {
        try {
          return String(
            JSON.parse(fs.readFileSync(file, 'utf8')).version ?? '?',
          );
        } catch {
          return '?';
        }
      }
      if (path.dirname(dir) === dir) {
        return 'not installed';
      }
    }
  };
  const iwer = iwerVersion ?? version('iwer');
  return `@iwsdk/core ${version('@iwsdk/core')}, iwer ${iwer}, @iwsdk/cli ${version('@iwsdk/cli')}`;
}
