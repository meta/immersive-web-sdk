/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { getUnsupportedNodeMessage } from './node-engine.js';
import { NODE_ENGINE } from './version.js';
import { commandExitsWhenDone, runCli } from './index.js';

const nodeError = getUnsupportedNodeMessage(process.versions.node, NODE_ENGINE);
if (nodeError) {
  console.error(nodeError);
  process.exitCode = 1;
} else {
  const argv = process.argv.slice(2);
  const exitCode = await runCli(argv);
  if (typeof exitCode === 'number') {
    process.exitCode = exitCode;
  }
  if (commandExitsWhenDone(argv)) {
    const flushed = (stream: NodeJS.WriteStream) =>
      new Promise<void>((resolve) => stream.write('', () => resolve()));
    await Promise.all([flushed(process.stdout), flushed(process.stderr)]);
    process.exit();
  }
}
