/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createSuccess } from '../cli-results.js';
import type { CliOptions, CliSuccess, ResolvedCliIo } from '../cli-types.js';
import { findNearestIwsdkAppRoot } from '../runtime-state.js';

/** Must match `BUNDLE_REPORT_ENV` in @iwsdk/vite-plugin-dev. */
const BUNDLE_REPORT_ENV = 'IWSDK_BUNDLE_REPORT';

function runBuild(
  viteBin: string,
  appRoot: string,
  outDir: string,
  reportPath: string,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        viteBin,
        'build',
        '--outDir',
        outDir,
        '--emptyOutDir',
        '--logLevel',
        'warn',
      ],
      {
        cwd: appRoot,
        env: {
          ...process.env,
          NODE_ENV: 'production',
          [BUNDLE_REPORT_ENV]: reportPath,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0
        ? resolve()
        : reject(
            new Error(
              `Production build failed (vite build exited ${code}):\n${output.slice(-4000)}`,
            ),
          ),
    );
  });
}

/**
 * `iwsdk bundle report`: build the app for production into a temporary
 * directory and report what each optional IWSDK feature costs, whether the
 * project uses it, and which features `bundle.exclude` could drop.
 */
export async function handleBundleReport(
  options: CliOptions,
  io: ResolvedCliIo,
): Promise<CliSuccess<unknown>> {
  const start =
    typeof options.workspace === 'string'
      ? path.resolve(io.cwd, options.workspace)
      : io.cwd;
  const appRoot = findNearestIwsdkAppRoot(start);
  if (!appRoot) {
    throw new Error(
      `No IWSDK app found at or above ${start}. Run this command inside an IWSDK app.`,
    );
  }
  const viteBin = path.join(appRoot, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!existsSync(viteBin)) {
    throw new Error(
      `Vite is not installed in ${appRoot}. Install the app's dependencies first.`,
    );
  }
  const workDir = await mkdtemp(path.join(os.tmpdir(), 'iwsdk-bundle-report-'));
  const reportPath = path.join(workDir, 'report.json');
  try {
    await runBuild(viteBin, appRoot, path.join(workDir, 'dist'), reportPath);
    if (!existsSync(reportPath)) {
      throw new Error(
        'The build did not write a bundle report. Update @iwsdk/vite-plugin-dev ' +
          'and make sure vite.config uses iwsdkDev().',
      );
    }
    const report = JSON.parse(await readFile(reportPath, 'utf8')) as {
      suggestedExclude?: string[];
      suggestedConfig?: string | null;
    };
    return createSuccess({
      appRoot,
      ...report,
      next:
        report.suggestedExclude && report.suggestedExclude.length > 0
          ? `In vite.config, set ${report.suggestedConfig} and rebuild. ` +
            'The build fails, naming the file, if anything still uses an excluded feature.'
          : 'Every optional feature in the build is in use.',
    });
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}
