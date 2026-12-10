#!/usr/bin/env node
/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Writes registry/blocks/props/props-index.json: every makeProp kind with its default bounding size in metres, built
// from the real props block (tests/helpers/blocks-runtime.mjs). `iwsdk-blocks check` reads it to size small items
// (a gem or coin prop at scale 0.5) without running TypeScript. Re-run after changing a prop: node tools/props-index.mjs
import fs from 'node:fs';
import path from 'node:path';
import { loadBlocks, ROOT } from '../tests/helpers/blocks-runtime.mjs';

const { props } = await loadBlocks();
const index = props.PROP_KINDS.map((kind) => ({ kind, size: props.propInfo(kind).size.map((v) => +v.toFixed(3)) }));
const out = path.join(ROOT, 'registry/blocks/props/props-index.json');
const text = JSON.stringify(index) + '\n';
if (process.argv.includes('--check')) {
  const existing = fs.existsSync(out)
    ? fs.readFileSync(out, 'utf8').replace(/\r\n/g, '\n')
    : null;
  const same = existing === text;
  console.log(same ? 'props-index.json is up to date' : 'props-index.json is stale: run node tools/props-index.mjs');
  process.exit(same ? 0 : 1);
}
fs.writeFileSync(out, text);
console.log(`${index.length} props -> ${path.relative(ROOT, out)}`);
