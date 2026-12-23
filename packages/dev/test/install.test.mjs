/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from 'node:assert/strict';
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  NPMJS,
  installApp,
  npmRegistries,
  registriesFromConfig,
  registryResolved,
  writeLockfile,
} from '../src/install.js';

const sink = () => {
  let text = '';
  return {
    write(chunk) {
      text += chunk;
      return true;
    },
    get text() {
      return text;
    },
  };
};

function app() {
  const root = mkdtempSync(path.join(tmpdir(), 'iwsdk-install-'));
  writeFileSync(
    path.join(root, 'package.json'),
    JSON.stringify({
      name: 'snow-globe',
      version: '0.1.0',
      dependencies: { '@iwsdk/core': 'file:/sets/p12/iwsdk-core.tgz' },
      devDependencies: { vite: '^7.1.4' },
    }),
  );
  const template = path.join(root, 'template.json');
  writeFileSync(
    template,
    JSON.stringify({
      name: 'lockapp',
      lockfileVersion: 3,
      packages: {
        '': { name: 'lockapp', dependencies: {} },
        'node_modules/@iwsdk/core': {
          version: '0.1.0-preview.12',
          resolved: '',
          integrity: 'sha512-old',
        },
        'node_modules/vite': {
          version: '7.1.4',
          resolved: 'https://registry.npmjs.org/vite/-/vite-7.1.4.tgz',
          integrity: 'sha512-v',
        },
        'node_modules/@types/node': {
          version: '24.0.0',
          resolved: 'https://registry.npmjs.org/@types/node/-/node-24.0.0.tgz',
          integrity: 'sha512-t',
        },
        'node_modules/vite/node_modules/esbuild': {
          version: '0.25.0',
          resolved: 'https://registry.npmjs.org/esbuild/-/esbuild-0.25.0.tgz',
          integrity: 'sha512-e',
        },
      },
    }),
  );
  return { root, template };
}

const SET = { packages: { '@iwsdk/core': 'file:/sets/p12/iwsdk-core.tgz' } };
const readLock = (root) =>
  JSON.parse(readFileSync(path.join(root, 'package-lock.json'), 'utf8'));

test('registriesFromConfig: default and scoped registries, with a trailing slash', () => {
  assert.deepEqual(
    registriesFromConfig({
      registry: 'https://npm.example.com',
      '@acme:registry': 'https://npm.acme.dev/api/npm/',
      'replace-registry-host': 'registry.example.com',
    }),
    {
      registry: 'https://npm.example.com/',
      scopes: { '@acme': 'https://npm.acme.dev/api/npm/' },
    },
  );
  assert.deepEqual(registriesFromConfig({}), { registry: NPMJS, scopes: {} });
});

test('registryResolved re-points npmjs tarballs at the scope registry, keeps the path, leaves other URLs', () => {
  const registries = {
    registry: 'https://mirror.example/npm/',
    scopes: { '@acme': 'https://acme.example/' },
  };
  assert.equal(
    registryResolved(
      'https://registry.npmjs.org/vite/-/vite-7.1.4.tgz',
      'vite',
      registries,
    ),
    'https://mirror.example/npm/vite/-/vite-7.1.4.tgz',
  );
  assert.equal(
    registryResolved(
      'https://registry.npmjs.org/@acme/x/-/x-1.0.0.tgz',
      '@acme/x',
      registries,
    ),
    'https://acme.example/@acme/x/-/x-1.0.0.tgz',
  );
  assert.equal(
    registryResolved('file:/sets/a.tgz', 'a', registries),
    'file:/sets/a.tgz',
  );
  assert.equal(registryResolved(undefined, 'a', registries), undefined);
});

test("writeLockfile: registry URLs against the app's registry, set packages at the set's specs, integrity kept", () => {
  const { root, template } = app();
  const registries = {
    registry: 'https://npm.example.com/',
    scopes: {},
  };
  assert.equal(writeLockfile(root, SET, template, registries), true);
  const lock = readLock(root);
  assert.equal(lock.name, 'snow-globe');
  assert.deepEqual(lock.packages[''].dependencies, {
    '@iwsdk/core': 'file:/sets/p12/iwsdk-core.tgz',
  });
  const core = lock.packages['node_modules/@iwsdk/core'];
  assert.equal(core.resolved, 'file:/sets/p12/iwsdk-core.tgz');
  assert.equal(core.integrity, undefined);
  assert.equal(
    lock.packages['node_modules/vite'].resolved,
    'https://npm.example.com/vite/-/vite-7.1.4.tgz',
  );
  assert.equal(lock.packages['node_modules/vite'].integrity, 'sha512-v');
  assert.equal(
    lock.packages['node_modules/@types/node'].resolved,
    'https://npm.example.com/@types/node/-/node-24.0.0.tgz',
  );
  assert.equal(
    lock.packages['node_modules/vite/node_modules/esbuild'].resolved,
    'https://npm.example.com/esbuild/-/esbuild-0.25.0.tgz',
  );
  assert.equal(
    JSON.stringify(lock).includes('registry.npmjs.org'),
    false,
    'no npmjs URL left',
  );
  // No registries given: npmjs URLs stay (npm's default replace-registry-host maps them).
  writeLockfile(root, SET, template);
  assert.equal(
    readLock(root).packages['node_modules/vite'].resolved,
    'https://registry.npmjs.org/vite/-/vite-7.1.4.tgz',
  );
  assert.equal(writeLockfile(root, SET, path.join(root, 'none.json')), false);
});

/** A fake `npm` on PATH: config list prints `$FAKE_REGISTRY`; install with a lockfile per `$FAKE_LOCKED`. */
function fakeNpm() {
  const bin = mkdtempSync(path.join(tmpdir(), 'iwsdk-fake-npm-'));
  const script = path.join(bin, 'npm');
  writeFileSync(
    script,
    `#!${process.execPath}
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const args = process.argv.slice(2);
if (args[0] === 'config') {
  console.log(JSON.stringify({ registry: process.env.FAKE_REGISTRY }));
  process.exit(0);
}
fs.appendFileSync('npm-calls.txt', (fs.existsSync('package-lock.json') ? 'locked' : 'plain') + '\\n');
fs.writeFileSync('npm-args.txt', args.join(' '));
if (fs.existsSync('package-lock.json') && process.env.FAKE_LOCKED === 'fail') {
  console.error('npm error code ECONNRESET');
  process.exit(1);
}
fs.mkdirSync('node_modules/vite', { recursive: true });
fs.writeFileSync('node_modules/vite/package.json', '{}');
`,
  );
  chmodSync(script, 0o755);
  return bin;
}

test("installApp: a failed lockfile install is retried once without the lockfile; npm's fetch flags bound each try", async () => {
  const { root, template } = app();
  const bin = fakeNpm();
  const env = {
    ...process.env,
    PATH: `${bin}${path.delimiter}${process.env.PATH}`,
    FAKE_REGISTRY: 'https://npm.example.com/',
    FAKE_LOCKED: 'fail',
  };
  const stderr = sink();
  const { result, locked, registry, notes } = await installApp(root, SET, {
    stderr,
    template,
    env,
  });
  assert.equal(result.code, 0);
  assert.equal(locked, true);
  assert.equal(registry, 'https://npm.example.com/');
  assert.match(notes[0], /failed \(npm exited 1; registry/u);
  assert.match(stderr.text, /npm error code ECONNRESET/u);
  assert.match(stderr.text, /installed again without it/u);
  assert.deepEqual(
    readFileSync(path.join(root, 'npm-calls.txt'), 'utf8').trim().split('\n'),
    ['locked', 'plain'],
  );
  assert.equal(existsSync(path.join(root, 'package-lock.json')), false);
  assert.match(
    readFileSync(path.join(root, 'npm-args.txt'), 'utf8'),
    /--fetch-retries=1 --fetch-retry-maxtimeout=10000 --fetch-timeout=60000/u,
  );
});

test('installApp: a working lockfile install runs once, with the configured registry in the lockfile', async () => {
  const { root, template } = app();
  const bin = fakeNpm();
  const env = {
    ...process.env,
    PATH: `${bin}${path.delimiter}${process.env.PATH}`,
    FAKE_REGISTRY: 'https://mirror.example/npm',
    FAKE_LOCKED: 'ok',
  };
  assert.deepEqual(npmRegistries(root, env), {
    registry: 'https://mirror.example/npm/',
    scopes: {},
  });
  const { result, notes } = await installApp(root, SET, {
    stderr: sink(),
    template,
    env,
  });
  assert.equal(result.code, 0);
  assert.deepEqual(notes, []);
  assert.equal(
    readLock(root).packages['node_modules/vite'].resolved,
    'https://mirror.example/npm/vite/-/vite-7.1.4.tgz',
  );
  assert.equal(
    readFileSync(path.join(root, 'npm-calls.txt'), 'utf8').trim(),
    'locked',
  );
});
