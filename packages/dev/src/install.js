/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * create's `npm install`: from the set's lockfile when it has one, with one plain retry.
 *
 * The lockfile template (scripts/preview/pack-preview.mjs) stores registry tarballs as `https://registry.npmjs.org/…`.
 * npm maps that host to the configured registry only under its default `replace-registry-host=npmjs`; with any other
 * setting, or a mirror that is not npmjs, it fetches npmjs directly and, when npmjs is unreachable, retries for
 * minutes without failing. npm's own `--replace-registry-host=npmjs` fixes this install only: it
 * saves the npmjs URLs, so every later install there hangs the same way (measured: 70 s, then a network error). So
 * create writes each registry URL against the registry this app's npm uses (`npm config list --json` in the app:
 * env, project, user and global npmrc, scoped registries too), the same rewrite npm does for the default case.
 *
 * npm's fetch flags bound the install (one retry, a 60 s timeout per request) instead of minutes of retries; a failed
 * lockfile install removes node_modules and the lockfile and runs one plain `npm install`.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { onceDone } from './child.js';

export const NPMJS = 'https://registry.npmjs.org/';
/** npm's own bounds for one install: one retry, at most 10 s between tries, 60 s per request. */
const FETCH_FLAGS = [
  '--fetch-retries=1',
  '--fetch-retry-maxtimeout=10000',
  '--fetch-timeout=60000',
];

const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';

/** The set's lockfile (package-lock.template.json next to preview.json), packed with the set. */
const LOCK_TEMPLATE = fileURLToPath(
  new URL('../package-lock.template.json', import.meta.url),
);

function withSlash(url) {
  return url.endsWith('/') ? url : `${url}/`;
}

/**
 * The registries npm uses in `cwd`: `{ registry, scopes: { '@scope': url } }`. Falls back to npmjs (no rewrite)
 * when npm cannot say.
 */
export function npmRegistries(cwd, env = process.env) {
  try {
    const config = JSON.parse(
      execFileSync(NPM, ['config', 'list', '--json'], {
        cwd,
        env,
        encoding: 'utf8',
        timeout: 15_000,
        stdio: ['ignore', 'pipe', 'ignore'],
        shell: process.platform === 'win32',
      }),
    );
    return registriesFromConfig(config);
  } catch {
    return { registry: NPMJS, scopes: {} };
  }
}

/** `npm config list --json` → the default and scoped registries (trailing slash). */
export function registriesFromConfig(config) {
  const scopes = {};
  for (const [key, value] of Object.entries(config ?? {})) {
    const scope = /^(@[^:]+):registry$/u.exec(key)?.[1];
    if (scope && typeof value === 'string' && value) {
      scopes[scope] = withSlash(value);
    }
  }
  const registry =
    typeof config?.registry === 'string' && config.registry
      ? withSlash(config.registry)
      : NPMJS;
  return { registry, scopes };
}

/**
 * The URL npm should fetch a lockfile entry from: an npmjs tarball URL re-pointed at the registry configured for the
 * package's scope (path kept, as npm's own `replace-registry-host` does). Other URLs are returned unchanged.
 */
export function registryResolved(resolved, name, registries) {
  if (typeof resolved !== 'string' || !resolved.startsWith(NPMJS)) {
    return resolved;
  }
  const scope = name.startsWith('@') ? name.split('/')[0] : '';
  const registry = registries.scopes?.[scope] ?? registries.registry ?? NPMJS;
  return `${withSlash(registry)}${resolved.slice(NPMJS.length)}`;
}

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

/**
 * Writes the app's package-lock.json from the set's lockfile template, so npm fetches tarballs instead of resolving
 * the whole tree (a cold install drops from ~30 s to ~8 s). The set's packages point at wherever this set lives (their
 * specs in preview.json, no integrity: the set stays relocatable); registry packages at `registries` (default npmjs,
 * i.e. unchanged). Returns false when the set has no template.
 */
export function writeLockfile(
  projectRoot,
  set,
  template = LOCK_TEMPLATE,
  registries = { registry: NPMJS, scopes: {} },
) {
  if (!existsSync(template)) {
    return false;
  }
  const lock = readJson(template);
  const pkg = readJson(path.join(projectRoot, 'package.json'));
  lock.name = pkg.name;
  lock.version = pkg.version;
  for (const [key, entry] of Object.entries(lock.packages ?? {})) {
    if (key === '') {
      Object.assign(entry, {
        name: pkg.name,
        version: pkg.version,
        dependencies: pkg.dependencies,
        devDependencies: pkg.devDependencies,
      });
      continue;
    }
    const name = key.split('node_modules/').pop();
    const spec = set.packages[name];
    if (spec) {
      entry.resolved = spec;
      delete entry.integrity;
    } else {
      entry.resolved = registryResolved(entry.resolved, name, registries);
    }
  }
  writeFileSync(
    path.join(projectRoot, 'package-lock.json'),
    `${JSON.stringify(lock, null, 2)}\n`,
  );
  return true;
}

/** One `npm install` (npm's error lines forwarded to `stderr`): resolves `{ code, signal, output }`. */
export function npmInstall(projectRoot, { stderr, env = process.env }) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      NPM,
      [
        'install',
        '--prefer-offline',
        '--no-audit',
        '--no-fund',
        ...FETCH_FLAGS,
      ],
      {
        cwd: projectRoot,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: process.platform === 'win32',
      },
    );
    let output = '';
    const keep = (chunk) => {
      const text = chunk.toString();
      output = (output + text).slice(-32_768);
      for (const line of text.split('\n')) {
        if (line.startsWith('npm error')) {
          stderr.write(`${line}\n`);
        }
      }
    };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    child.once('error', reject);
    onceDone(child, (code, signal) => resolve({ code, signal, output }));
  });
}

/** Why an attempt failed, in a few words. */
export function failureReason(result) {
  return `npm exited ${result.code ?? result.signal}`;
}

/**
 * Installs the app's dependencies: from the set's lockfile (registry URLs against this app's registry) when the set
 * has one, else plain. A lockfile install that fails is retried once without the lockfile. Resolves
 * `{ result, locked, registry, notes }`; `result.code === 0` on success.
 */
export async function installApp(
  projectRoot,
  set,
  { stderr, template, env = process.env, onStart },
) {
  const registries = npmRegistries(projectRoot, env);
  const locked = writeLockfile(projectRoot, set, template, registries);
  onStart?.({ locked, registry: registries.registry });
  const notes = [];
  const first = await npmInstall(projectRoot, { stderr, env });
  if (first.code === 0 || !locked) {
    return { result: first, locked, registry: registries.registry, notes };
  }
  const note = `npm install with the set's lockfile failed (${failureReason(first)}; registry ${registries.registry}); installed again without it.`;
  stderr.write(`[iwsdk create] ${note}\n`);
  notes.push(note);
  rmSync(path.join(projectRoot, 'node_modules'), {
    recursive: true,
    force: true,
  });
  rmSync(path.join(projectRoot, 'package-lock.json'), { force: true });
  const second = await npmInstall(projectRoot, { stderr, env });
  return { result: second, locked, registry: registries.registry, notes };
}
