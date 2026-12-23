#!/usr/bin/env node
/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { nodeVersionProblem } from '../src/node-version.js';

// A reader that closes early (`| head`) is not an error: stop quietly.
for (const stream of [process.stdout, process.stderr]) {
  stream.on('error', (error) => {
    if (error.code === 'EPIPE') {
      process.exit(process.exitCode ?? 0);
    }
    throw error;
  });
}

// Checked before anything else is loaded (help still works on any Node).
const argv = process.argv.slice(2);
const helpOnly =
  argv.length === 0 ||
  argv[0] === 'help' ||
  argv[0] === '--help' ||
  argv[0] === '--help-all';
const problem = nodeVersionProblem();
if (problem && !helpOnly) {
  process.stdout.write(
    `${JSON.stringify({ ok: false, summary: problem, error: { code: 'node_version', message: problem } }, null, 2)}\n`,
  );
  process.exitCode = 1;
} else {
  const { main } = await import('../src/cli.js');
  process.exitCode = await main(argv);
}
