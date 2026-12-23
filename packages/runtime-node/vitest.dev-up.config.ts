/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { fileURLToPath } from 'url';

/** The opt-in CLI end-to-end only (`pnpm run test:dev-up`); the default config excludes it. */
export default {
  root: fileURLToPath(new URL('.', import.meta.url)),
  test: {
    environment: 'node',
    include: [
      'test/dev-up.e2e.test.ts',
      'test/local-files.e2e.test.ts',
      'test/agent-time-session.e2e.test.ts',
      'test/agent-time-fuzz.e2e.test.ts',
    ],
    testTimeout: 60_000,
    // afterAll stops every isolated app copy's session (`dev down`, up to 60 s each).
    hookTimeout: 15 * 60_000,
  },
};
