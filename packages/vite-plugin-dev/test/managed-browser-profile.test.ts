/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { ensureManagedBrowserProfileRoot } from '../src/managed-browser/launch.js';

// The shared root of the managed browser profiles must be private: Chromium refuses to start otherwise, so it is
// created 0700 whatever the umask, and a root left too open by an earlier tool is repaired.
describe.skipIf(process.platform === 'win32')(
  'managed browser profile root',
  () => {
    const savedTmp = process.env.TMPDIR;
    let tmp = '';
    afterEach(() => {
      if (savedTmp === undefined) {
        delete process.env.TMPDIR;
      } else {
        process.env.TMPDIR = savedTmp;
      }
      fs.rmSync(tmp, { recursive: true, force: true });
    });

    const root = () =>
      path.join(tmp, `.iwsdk-browser-${process.getuid?.() ?? 'user'}`);

    it('is created private whatever the umask', () => {
      tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'iwsdk-profile-'));
      process.env.TMPDIR = tmp;
      const umask = process.umask(0o022);
      try {
        expect(ensureManagedBrowserProfileRoot()).toBe(root());
      } finally {
        process.umask(umask);
      }
      expect(fs.statSync(root()).mode & 0o777).toBe(0o700);
    });

    it('repairs a root an earlier version left world-readable', () => {
      tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'iwsdk-profile-'));
      process.env.TMPDIR = tmp;
      fs.mkdirSync(root(), { mode: 0o755 });
      fs.chmodSync(root(), 0o755);
      ensureManagedBrowserProfileRoot();
      expect(fs.statSync(root()).mode & 0o777).toBe(0o700);
    });

    it('refuses a root that is a symbolic link or a file, saying which', () => {
      tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'iwsdk-profile-'));
      process.env.TMPDIR = tmp;
      fs.mkdirSync(path.join(tmp, 'elsewhere'), { mode: 0o700 });
      fs.symlinkSync(path.join(tmp, 'elsewhere'), root());
      expect(() => ensureManagedBrowserProfileRoot()).toThrow(
        /is a symbolic link.*remove it/,
      );
      fs.unlinkSync(root());
      fs.writeFileSync(root(), '');
      expect(() => ensureManagedBrowserProfileRoot()).toThrow(
        /is not a directory.*remove it/,
      );
    });
  },
);
