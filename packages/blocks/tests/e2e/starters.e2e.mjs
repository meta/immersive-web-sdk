/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Every starter through the public entry point: `@iwsdk/create <dir> --yes --starter <id>` from this workspace's
// built create, dependencies from the workspace tarballs (`pnpm build:tgz:dev` first), then `iwsdk-blocks verify`
// (check, typecheck, production build, 3 s headless boot). Manual, like the other e2e suites:
//
//   node packages/blocks/tests/e2e/starters.e2e.mjs [starter...] [--registry <url>] [--keep]
//
// One project installs the dependencies; the others share them through hard links, so a full run takes a few minutes.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listStarters } from '../../src/index.mjs';

const PACKAGES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const CREATE = path.join(PACKAGES, 'create/dist/cli.js');
const BLOCKS_CLI = path.join(PACKAGES, 'blocks/bin/iwsdk-blocks.mjs');
const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const [, value] = args.splice(i, 2);
  return value;
};
const registry = flag('--registry') ?? process.env.IWSDK_EXAMPLE_NPM_REGISTRY ?? 'https://registry.npmjs.org/';
const keep = args.includes('--keep') ? (args.splice(args.indexOf('--keep'), 1), true) : false;
const ids = args.length > 0 ? args : listStarters().map((starter) => starter.id);

const tarballs = Object.fromEntries(
  fs
    .readdirSync(PACKAGES)
    .map((name) => [name, path.join(PACKAGES, name, `iwsdk-${name}.tgz`)])
    .filter(([, file]) => fs.existsSync(file))
    .map(([name, file]) => [`@iwsdk/${name}`, `file:${file}`]),
);
if (!fs.existsSync(CREATE) || !tarballs['@iwsdk/core'] || !tarballs['@iwsdk/blocks']) {
  console.error('Build first: `pnpm build:tgz:dev` (create/dist/cli.js and the package tarballs).');
  process.exit(2);
}

const env = { ...process.env };
for (const name of ['HTTPS_PROXY', 'HTTP_PROXY', 'https_proxy', 'http_proxy', 'VITE_IWSDK_EXAMPLE_ASSET_BASE_URL']) delete env[name];
const run = (cmd, argv, cwd) => spawnSync(cmd, argv, { cwd, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'iwsdk-starters-e2e-'));
let shared = null;
const results = [];
for (const id of ids) {
  const dir = path.join(root, id);
  const created = run(process.execPath, [CREATE, id, '--yes', '--starter', id, '--no-install', '--no-git'], root);
  if (created.status !== 0) {
    results.push({ id, ok: false, step: 'create', output: created.stdout + created.stderr });
    continue;
  }
  // The released versions are not on the registry yet: point every @iwsdk package at this workspace's tarballs.
  const pkgFile = path.join(dir, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
  for (const field of ['dependencies', 'devDependencies']) {
    for (const name of Object.keys(pkg[field] ?? {})) if (tarballs[name]) pkg[field][name] = tarballs[name];
  }
  pkg.overrides = { ...(pkg.overrides ?? {}), ...tarballs };
  for (const name of Object.keys(pkg.overrides)) {
    if (pkg.dependencies?.[name] || pkg.devDependencies?.[name]) pkg.overrides[name] = `$${name}`;
  }
  fs.writeFileSync(pkgFile, `${JSON.stringify(pkg, null, 2)}\n`);
  if (shared == null) {
    const installed = run('npm', ['install', '--registry', registry, '--no-audit', '--no-fund', '--no-package-lock'], dir);
    if (installed.status !== 0) {
      results.push({ id, ok: false, step: 'npm install', output: installed.stdout + installed.stderr });
      break;
    }
    shared = path.join(dir, 'node_modules');
  } else {
    const linked = run('cp', ['-al', shared, path.join(dir, 'node_modules')], dir);
    if (linked.status !== 0) run('cp', ['-a', shared, path.join(dir, 'node_modules')], dir);
  }
  const verify = run(process.execPath, [BLOCKS_CLI, 'verify', '--dir', dir], dir);
  results.push({ id, ok: verify.status === 0 && /VERIFY PASS/.test(verify.stdout), step: 'verify', output: verify.stdout + verify.stderr });
}

for (const r of results) {
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.id}${r.ok ? '' : ` (${r.step})`}`);
  if (!r.ok) console.log(r.output.split('\n').filter((line) => /FAIL|error|Error/.test(line)).slice(0, 12).map((line) => `      ${line}`).join('\n'));
}
const passed = results.filter((r) => r.ok).length;
console.log(`${passed}/${ids.length} starters: create --starter, then verify`);
if (keep) console.log(`projects kept in ${root}`);
else fs.rmSync(root, { recursive: true, force: true });
process.exitCode = passed === ids.length ? 0 : 1;
