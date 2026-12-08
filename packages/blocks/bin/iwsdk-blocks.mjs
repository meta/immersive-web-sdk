#!/usr/bin/env node
/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Every command this CLI prints is written as `npx --no-install iwsdk-blocks ...`. Under bun (Node-less sandboxes and
// VMs) npx does not exist, so print the invocation that works where we are running, with absolute paths: sandboxed
// agents run commands from their home folder, not the project.
if (process.versions.bun) {
  const self = fileURLToPath(import.meta.url);
  const nm = self.lastIndexOf(`${path.sep}node_modules${path.sep}`);
  const project = nm > 0 ? self.slice(0, nm) : process.cwd();
  const run = `bun ${self} --dir ${project}`;
  const fix = (args) => args.map((a) => (typeof a === 'string' ? a.replaceAll('npx --no-install iwsdk-blocks', run) : a));
  for (const name of ['log', 'error', 'warn']) {
    const original = console[name].bind(console);
    console[name] = (...args) => original(...fix(args));
  }
}

const { main } = await import('../src/iwsdk-blocks.mjs');
await main(process.argv.slice(2));
