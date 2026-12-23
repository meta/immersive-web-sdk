/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { fileURLToPath } from 'url';

export default {
  root: fileURLToPath(new URL('.', import.meta.url)),
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    // The CLI end-to-end (`dev up` on an installed app) is opt-in: `pnpm run test:dev-up` (vitest.dev-up.config.ts).
    exclude: [
      'test/dev-up.e2e.test.ts',
      'test/local-files.e2e.test.ts',
      'test/agent-time-session.e2e.test.ts',
      'test/agent-time-fuzz.e2e.test.ts',
      '**/node_modules/**',
    ],
    testTimeout: 60_000,
    // Fails the run when the native addon is expected but missing; otherwise says once why the e2e suites skip.
    globalSetup: ['test/native-node-setup.ts'],
  },
};
