/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import commonjs from '@rollup/plugin-commonjs';
import resolve from '@rollup/plugin-node-resolve';
import typescript from '@rollup/plugin-typescript';
import json from '@rollup/plugin-json';
import { readFileSync } from 'fs';
import path from 'path';

/** `import text from './file.txt?raw'` inlines the file as a string, as Vite does (src/raw-text.d.ts). */
const rawText = {
  name: 'raw-text',
  resolveId(source, importer) {
    if (!source.endsWith('?raw') || importer == null) {
      return null;
    }
    return `${path.resolve(path.dirname(importer), source.slice(0, -4))}?raw`;
  },
  load(id) {
    if (!id.endsWith('?raw')) {
      return null;
    }
    const file = id.slice(0, -4);
    this.addWatchFile(file);
    return `export default ${JSON.stringify(readFileSync(file, 'utf8'))};`;
  },
};

const external = [
  'buffer',
  'child_process',
  'crypto',
  'events',
  'fs',
  'fs/promises',
  'http',
  'https',
  'module',
  'net',
  'os',
  'path',
  'process',
  'stream',
  'tls',
  'url',
  'util',
  'zlib',
];

const plugins = [
  rawText,
  typescript({
    tsconfig: './tsconfig.json',
    declaration: false,
    declarationMap: false,
    sourceMap: true,
  }),
  resolve({ preferBuiltins: true }),
  json(),
  commonjs(),
];

export default [
  {
    input: 'src/index.ts',
    external,
    plugins,
    output: {
      file: 'dist/index.js',
      format: 'es',
      sourcemap: true,
      inlineDynamicImports: true,
    },
  },
  {
    input: 'src/cli.ts',
    external,
    plugins,
    output: {
      file: 'dist/cli.js',
      format: 'es',
      sourcemap: true,
      inlineDynamicImports: true,
      banner: '#!/usr/bin/env node',
    },
  },
  {
    input: 'src/runtime-contract.ts',
    external,
    plugins,
    output: {
      file: 'dist/contract.js',
      format: 'es',
      sourcemap: true,
      inlineDynamicImports: true,
    },
  },
  {
    input: 'src/runtime-files.ts',
    external,
    plugins,
    output: {
      file: 'dist/runtime-files.js',
      format: 'es',
      sourcemap: true,
      inlineDynamicImports: true,
    },
  },
  {
    input: 'src/agent-guidance.ts',
    external,
    plugins,
    output: {
      file: 'dist/agent-guidance.js',
      format: 'es',
      sourcemap: true,
      inlineDynamicImports: true,
    },
  },
  {
    input: 'src/runtime-owner.ts',
    external,
    plugins,
    output: {
      file: 'dist/runtime-owner.js',
      format: 'es',
      sourcemap: true,
      inlineDynamicImports: true,
    },
  },
];
