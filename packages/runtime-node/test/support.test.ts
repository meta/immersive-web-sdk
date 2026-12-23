/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  checkNodeRuntimeSupport,
  NATIVE_NODE_PATH_ENV,
  SUPPORTED_HOSTS,
} from '../src/index.js';

const supportedHost =
  (SUPPORTED_HOSTS as readonly string[]).includes(
    `${process.platform}-${process.arch}`,
  ) && Number(process.versions.node.split('.')[0]) >= 24;

describe.skipIf(!supportedHost)('checkNodeRuntimeSupport', () => {
  const saved = process.env[NATIVE_NODE_PATH_ENV];
  afterEach(() => {
    if (saved === undefined) {
      delete process.env[NATIVE_NODE_PATH_ENV];
    } else {
      process.env[NATIVE_NODE_PATH_ENV] = saved;
    }
  });

  it('blames a bad override path, not a missing install', async () => {
    process.env[NATIVE_NODE_PATH_ENV] = '/nonexistent/native-node';
    const support = await checkNodeRuntimeSupport();
    expect(support.supported).toBe(false);
    expect(support.reason).toContain(
      `${NATIVE_NODE_PATH_ENV}=/nonexistent/native-node is not a loadable @iwer/native-node package directory`,
    );
    expect(support.reason).not.toContain('is not installed');
  });

  it('names the tarball route when the package is not installed', async () => {
    delete process.env[NATIVE_NODE_PATH_ENV];
    const support = await checkNodeRuntimeSupport({
      projectRoot: '/nonexistent-app',
    });
    // A checkout with @iwer/native-node linked next to this package resolves it; only check the message otherwise.
    if (!support.supported) {
      expect(support.reason).toMatch(
        /@iwer\/native-node is not installed .*`npm install --save-dev @iwer\/native-node`/,
      );
    }
  });
});

describe.skipIf(!supportedHost)(
  'checkNodeRuntimeSupport: a coded native-node error',
  () => {
    const saved = process.env[NATIVE_NODE_PATH_ENV];
    let dir = '';
    afterEach(() => {
      if (saved === undefined) {
        delete process.env[NATIVE_NODE_PATH_ENV];
      } else {
        process.env[NATIVE_NODE_PATH_ENV] = saved;
      }
      if (dir) {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    /** A stand-in @iwer/native-node whose addon load throws `error` (an expression evaluated in its module). */
    const stub = (error: string): string => {
      dir = mkdtempSync(path.join(tmpdir(), 'iwsdk-native-stub-'));
      writeFileSync(
        path.join(dir, 'package.json'),
        JSON.stringify({
          name: '@iwer/native-node',
          type: 'module',
          main: 'index.js',
        }),
      );
      writeFileSync(
        path.join(dir, 'index.js'),
        `export const nativeSupport = () => ({ supported: true });\nexport const resolveNativeArtifacts = () => { throw ${error}; };\n`,
      );
      return dir;
    };

    it('passes vc_runtime_missing on with the missing DLLs and how to install', async () => {
      process.env[NATIVE_NODE_PATH_ENV] = stub(
        `Object.assign(new Error('the Microsoft Visual C++ Redistributable (x64) is not installed'), { code: 'vc_runtime_missing', missingDlls: ['VCRUNTIME140.dll'], addonPath: 'C:\\\\a\\\\iwn_native.node', install: { winget: 'winget install x', needsAdmin: true } })`,
      );
      const support = await checkNodeRuntimeSupport();
      expect(support).toEqual({
        supported: false,
        reason:
          'the Microsoft Visual C++ Redistributable (x64) is not installed',
        code: 'vc_runtime_missing',
        details: {
          missingDlls: ['VCRUNTIME140.dll'],
          addonPath: 'C:\\a\\iwn_native.node',
          install: { winget: 'winget install x', needsAdmin: true },
        },
      });
    });

    it('preserves outdated DLLs for the update instructions', async () => {
      process.env[NATIVE_NODE_PATH_ENV] = stub(
        `Object.assign(new Error('too old'), { code: 'vc_runtime_missing', outdatedDlls: ['MSVCP140.dll'] })`,
      );
      expect(await checkNodeRuntimeSupport()).toMatchObject({
        supported: false,
        code: 'vc_runtime_missing',
        details: { outdatedDlls: ['MSVCP140.dll'] },
      });
    });

    it("leaves Node's own error codes out (only the message)", async () => {
      process.env[NATIVE_NODE_PATH_ENV] = stub(
        `Object.assign(new Error('The specified module could not be found.'), { code: 'ERR_DLOPEN_FAILED' })`,
      );
      expect(await checkNodeRuntimeSupport()).toEqual({
        supported: false,
        reason: 'The specified module could not be found.',
      });
    });
  },
);
