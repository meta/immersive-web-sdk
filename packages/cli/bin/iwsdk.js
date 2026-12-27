#!/usr/bin/env node
/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from 'fs';
import { fileURLToPath } from 'url';

// A reader that closes early (`| head`) is not an error: stop quietly.
for (const stream of [process.stdout, process.stderr]) {
  stream.on('error', (error) => {
    if (error.code === 'EPIPE') {
      process.exit(process.exitCode ?? 0);
    }
    throw error;
  });
}

const entrypoint = new URL('../dist/cli.js', import.meta.url);
if (!existsSync(fileURLToPath(entrypoint))) {
  console.error(
    'The local @iwsdk/cli package has not been built. Run "pnpm --filter @iwsdk/cli build" from the immersive-web-sdk repository, then retry.',
  );
  process.exitCode = 1;
} else {
  await import(entrypoint.href);
}
