#!/usr/bin/env node
/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Packs the IWSDK preview: @iwsdk/dev (bin `iwsdk`) and every package an app it creates needs, as one self-contained
 * set of tarballs. Package names and sources are not changed; each tarball's package.json is rewritten at pack time:
 * the set's version, inter-package dependencies pointing at the sibling tarballs, no scripts, no source maps.
 *
 *   node scripts/preview/pack-preview.mjs [--build] [--version 0.1.0-preview.N]
 *        [--out ~/iwsdk-preview] [--base-url http://host:8765 | file] [--no-latest]
 *
 * --base-url  where the set is served: inter-package dependencies become `<base-url>/<version>/<file>.tgz`.
 *             `file` (the default) uses absolute `file:` paths into --out (one machine).
 *             Defaults to $IWSDK_PREVIEW_BASE_URL.
 * --build     run scripts/build-tgz.sh (bundling this checkout's IWER) and @iwsdk/dev's build first.
 * --no-latest leave the `latest` link alone (it moves only after a pack with no problems).
 *
 * IWER (iwer, @iwer/native, @iwer/native-node's JS) comes from this checkout's immersive-web-emulation-runtime, built
 * (`pnpm run build` in packages/iwer and packages/native, `pnpm run build:ts` in packages/native-node; never
 * @iwer/native-metavr: the set carries no APK, and the check fails on any). Only compiled
 * binaries come from outside, and only when built from the same native source (checked by hash):
 *   --native-binaries  an immersive-web-emulation-runtime checkout with packages/native-node/prebuilds/<platform>/
 *                  and packages/angle-<platform>/bundle/ for every platform ($IWSDK_PREVIEW_NATIVE_BINARIES;
 *                  defaults to this checkout's own)
 * A missing binary fails the pack. index.json (written last, only for a pack with no problems) records the IWER
 * commit and the native source hash.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { previewPackageJson } from '../../packages/dev/src/create.js';

const repo = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
);
const packagesDir = path.join(repo, 'packages');

function parseFlags(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith('--')) {
      throw new Error(`Unexpected argument ${token}`);
    }
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next != null && !next.startsWith('--')) {
      flags[key] = next;
      i++;
    } else {
      flags[key] = true;
    }
  }
  return flags;
}

const flags = parseFlags(process.argv.slice(2));
const home = homedir();
const outRoot = path.resolve(flags.out ?? path.join(home, 'iwsdk-preview'));
const iwerRoot = path.resolve(repo, '..', 'immersive-web-emulation-runtime');
const binariesRoot = path.resolve(
  flags['native-binaries'] ??
    process.env.IWSDK_PREVIEW_NATIVE_BINARIES ??
    iwerRoot,
);
const baseUrl = String(
  flags['base-url'] ?? process.env.IWSDK_PREVIEW_BASE_URL ?? 'file',
).replace(/\/+$/u, '');
const PLATFORMS = ['linux-x64', 'darwin-arm64', 'win32-x64'];
const LOCK_TEMPLATE = 'package-lock.template.json';
/** The registry the lockfile is resolved against. */
const lockRegistry = (
  process.env.IWSDK_PREVIEW_LOCK_REGISTRY ??
  process.env.npm_config_registry ??
  'https://registry.npmjs.org/'
).replace(/\/?$/u, '/');
const NODE_ABI_DIR = 'node-137'; // Node 24

/** A set directory without index.json is what a failed run left behind (this script writes index.json last). */
function removeIncompleteSets() {
  if (!existsSync(outRoot)) {
    return;
  }
  for (const entry of readdirSync(outRoot)) {
    const dir = path.join(outRoot, entry);
    if (
      /^0\.1\.0-preview\.\d+$/u.test(entry) &&
      statSync(dir).isDirectory() &&
      !existsSync(path.join(dir, 'index.json'))
    ) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
}
removeIncompleteSets();

function nextVersion() {
  if (typeof flags.version === 'string') {
    return flags.version;
  }
  let n = 1;
  if (existsSync(outRoot)) {
    for (const entry of readdirSync(outRoot)) {
      const match = /^0\.1\.0-preview\.(\d+)$/u.exec(entry);
      if (match) {
        n = Math.max(n, Number(match[1]) + 1);
      }
    }
  }
  return `0.1.0-preview.${n}`;
}

const version = nextVersion();
const outDir = path.join(outRoot, version);

function sh(command, args, options = {}) {
  return execFileSync(command, args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
    maxBuffer: 64 * 1024 * 1024,
    ...options,
  });
}

/** The set: package name -> where its tarball comes from, and the file name it gets in the set. */
const SET = [
  {
    name: '@iwsdk/dev',
    file: 'iwsdk-dev.tgz',
    dir: path.join(packagesDir, 'dev'),
  },
  {
    name: '@iwsdk/blocks',
    file: 'iwsdk-blocks.tgz',
    tgz: 'blocks/iwsdk-blocks.tgz',
  },
  { name: '@iwsdk/cli', file: 'iwsdk-cli.tgz', tgz: 'cli/iwsdk-cli.tgz' },
  {
    name: '@iwsdk/create',
    file: 'iwsdk-create.tgz',
    tgz: 'create/iwsdk-create.tgz',
  },
  { name: '@iwsdk/core', file: 'iwsdk-core.tgz', tgz: 'core/iwsdk-core.tgz' },
  {
    name: '@iwsdk/dev-runtime',
    file: 'iwsdk-dev-runtime.tgz',
    tgz: 'dev-runtime/iwsdk-dev-runtime.tgz',
  },
  {
    name: '@iwsdk/scene-composition',
    file: 'iwsdk-scene-composition.tgz',
    tgz: 'scene-composition/iwsdk-scene-composition.tgz',
  },
  {
    name: '@iwsdk/xr-input',
    file: 'iwsdk-xr-input.tgz',
    tgz: 'xr-input/iwsdk-xr-input.tgz',
  },
  {
    name: '@iwsdk/locomotor',
    file: 'iwsdk-locomotor.tgz',
    tgz: 'locomotor/iwsdk-locomotor.tgz',
  },
  {
    name: '@iwsdk/vite-plugin-dev',
    file: 'iwsdk-vite-plugin-dev.tgz',
    tgz: 'vite-plugin-dev/iwsdk-vite-plugin-dev.tgz',
  },
  {
    name: '@iwsdk/reference',
    file: 'iwsdk-reference.tgz',
    tgz: 'reference/iwsdk-reference.tgz',
  },
  {
    name: '@iwsdk/runtime-node',
    file: 'iwsdk-runtime-node.tgz',
    tgz: 'runtime-node/iwsdk-runtime-node.tgz',
  },
  {
    name: '@iwer/native-node',
    file: 'iwer-native-node.tgz',
    dir: path.join(iwerRoot, 'packages', 'native-node'),
    iwer: true,
  },
  {
    name: '@iwer/native',
    file: 'iwer-native.tgz',
    dir: path.join(iwerRoot, 'packages', 'native'),
    iwer: true,
  },
  ...PLATFORMS.map((platform) => ({
    name: `@iwer/angle-${platform}`,
    file: `iwer-angle-${platform}.tgz`,
    dir: path.join(iwerRoot, 'packages', `angle-${platform}`),
    iwer: true,
  })),
];
const NAMES = new Set(SET.map((entry) => entry.name));

/**
 * `file` → absolute paths into --out; `file:<dir>` → absolute paths into <dir> on the machine the set is copied to
 * (e.g. `file:/Users/me/iwsdk-preview`); anything else is the URL the set is served from.
 */
function tarballSpec(entry) {
  if (baseUrl === 'file') {
    return `file:${path.join(outDir, entry.file)}`;
  }
  if (baseUrl.startsWith('file:')) {
    return `file:${path.posix.join(baseUrl.slice('file:'.length), version, entry.file)}`;
  }
  return `${baseUrl}/${version}/${entry.file}`;
}

/** Dependencies an app's install needs that the sources leave implicit or optional. */
function adjustManifest(pkg) {
  if (pkg.name === '@iwsdk/runtime-node') {
    // The runtime loads the addon at run time; in the preview it always comes with it.
    pkg.dependencies = { ...pkg.dependencies, '@iwer/native-node': version };
  }
  if (pkg.name === '@iwsdk/vite-plugin-dev') {
    const { '@iwsdk/runtime-node': runtimeNode, ...optional } =
      pkg.optionalDependencies ?? {};
    pkg.optionalDependencies = optional;
    pkg.dependencies = {
      ...pkg.dependencies,
      '@iwsdk/runtime-node': runtimeNode ?? version,
    };
    // The set runs on Node only, so it leaves out Playwright (the Chromium runtime). The IWER devui is
    // bundled into dist/injection at build time, so it is not a runtime dependency.
    delete pkg.dependencies.playwright;
    delete pkg.dependencies['@iwer/devui'];
  }
  if (pkg.name === '@iwsdk/cli') {
    // A library here: `iwsdk` is @iwsdk/dev's bin.
    delete pkg.bin;
  }
  if (pkg.name === '@iwsdk/create') {
    delete pkg.bin;
  }
}

function rewriteManifest(pkg, specFor) {
  pkg.version = version;
  delete pkg.private;
  delete pkg.scripts;
  delete pkg.devDependencies;
  delete pkg.publishConfig;
  adjustManifest(pkg);
  for (const field of [
    'dependencies',
    'optionalDependencies',
    'peerDependencies',
  ]) {
    if (!pkg[field]) {
      continue;
    }
    for (const name of Object.keys(pkg[field])) {
      if (NAMES.has(name)) {
        pkg[field][name] = specFor(name);
      } else if (
        String(pkg[field][name]).startsWith('workspace:') ||
        String(pkg[field][name]).startsWith('file:')
      ) {
        throw new Error(
          `${pkg.name}: ${field}.${name} is ${pkg[field][name]}, outside the preview set`,
        );
      }
    }
    if (Object.keys(pkg[field]).length === 0) {
      delete pkg[field];
    }
  }
  pkg.iwsdkPreview = { version, built: new Date().toISOString() };
  return pkg;
}

function removeSourceMaps(dir) {
  let removed = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules') {
        removed += removeSourceMaps(full);
      }
    } else if (entry.name.endsWith('.map')) {
      unlinkSync(full);
      removed++;
    }
  }
  return removed;
}

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

/** Packs a source package directory the way its repository releases it (pnpm: workspace ranges, nested ignores). */
function pnpmPack(dir, destination) {
  mkdirSync(destination, { recursive: true });
  const before = new Set(readdirSync(destination));
  sh(
    'pnpm',
    ['--config.ignore-scripts=true', 'pack', '--pack-destination', destination],
    {
      cwd: dir,
    },
  );
  const created = readdirSync(destination).filter(
    (file) => file.endsWith('.tgz') && !before.has(file),
  );
  if (created.length !== 1) {
    throw new Error(`pnpm pack in ${dir} produced ${created.length} tarballs`);
  }
  return path.join(destination, created[0]);
}

// --- build -----------------------------------------------------------------------------------------------------
if (flags.build) {
  sh(
    'bash',
    [
      'scripts/build-tgz.sh',
      '--skip-reference-assets',
      '--local-iwer',
      path.join(iwerRoot, 'packages', 'iwer'),
    ],
    {
      cwd: repo,
      stdio: 'inherit',
    },
  );
}
sh(process.execPath, [path.join(packagesDir, 'dev', 'scripts', 'build.mjs')], {
  stdio: ['ignore', 2, 2],
});

// --- native binaries ---------------------------------------------------------------------------------------------
/**
 * A hash of the native addon's source: the C/C++ and CMake files the prebuilt binaries are compiled from, i.e.
 * packages/native-node (CMakeLists.txt, src/) and the @iwer/native runtime modules it compiles (packages/native/runtime,
 * shared at source level). TypeScript and JS (native-node's loader, the preludes) are not compiled into the addon and
 * are packed from this checkout, so they are left out.
 */
const NATIVE_SOURCE =
  /(^|\/)CMakeLists\.txt$|\.(c|cc|cpp|h|hh|hpp|inc|cmake)$/u;
function nativeSourceHash(root) {
  const hash = createHash('sha256');
  const walk = (base, relative) => {
    for (const entry of readdirSync(path.join(base, relative), {
      withFileTypes: true,
    }).sort((a, b) => a.name.localeCompare(b.name))) {
      const child = path.join(relative, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules') {
          walk(base, child);
        }
      } else if (NATIVE_SOURCE.test(child)) {
        hash.update(child).update(readFileSync(path.join(base, child)));
      }
    }
  };
  const packages = path.join(root, 'packages');
  walk(packages, path.join('native-node', 'src'));
  hash.update(
    readFileSync(path.join(packages, 'native-node', 'CMakeLists.txt')),
  );
  walk(packages, path.join('native', 'runtime'));
  return hash.digest('hex');
}
const nativeSource = nativeSourceHash(iwerRoot);
if (nativeSourceHash(binariesRoot) !== nativeSource) {
  throw new Error(
    `The native binaries in ${binariesRoot} were built from another native-node source than ${iwerRoot}: rebuild them from this checkout, or point --native-binaries at a matching build.`,
  );
}
const iwerCommit = sh('git', [
  '-C',
  iwerRoot,
  'log',
  '-1',
  '--format=%H',
  '--',
  '.',
]).trim();
const iwerDirty =
  sh('git', ['-C', iwerRoot, 'status', '--porcelain', '--', '.']).trim() !== '';

// --- stage -----------------------------------------------------------------------------------------------------
const work = path.join(tmpdir(), `iwsdk-preview-pack-${process.pid}`);
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
if (existsSync(outDir)) {
  throw new Error(`${outDir} exists; pass another --version`);
}
mkdirSync(outDir, { recursive: true });

const report = [];
const stagedDirs = new Map();
for (const entry of SET) {
  const raw = path.join(work, 'raw', entry.file.replace(/\.tgz$/u, ''));
  mkdirSync(raw, { recursive: true });
  let source;
  if (entry.tgz) {
    source = path.join(packagesDir, entry.tgz);
    if (!existsSync(source)) {
      throw new Error(
        `${source} is missing: run with --build (scripts/build-tgz.sh)`,
      );
    }
  } else {
    if (!existsSync(path.join(entry.dir, 'package.json'))) {
      throw new Error(`${entry.dir} is missing`);
    }
    source = pnpmPack(entry.dir, path.join(work, 'source'));
  }
  sh('tar', ['xzf', source, '-C', raw]);
  const pkgDir = path.join(raw, 'package');
  if (entry.name === '@iwer/native-node') {
    // The compiled addon for each platform (built from the same native source: checked above).
    for (const platform of PLATFORMS) {
      const file = path.join(
        binariesRoot,
        'packages',
        'native-node',
        'prebuilds',
        platform,
        NODE_ABI_DIR,
        'iwn_native.node',
      );
      if (!existsSync(file)) {
        throw new Error(
          `no ${platform} addon at ${file}: the set would not run there`,
        );
      }
      const target = path.join(pkgDir, 'prebuilds', platform, NODE_ABI_DIR);
      mkdirSync(target, { recursive: true });
      copyFileSync(file, path.join(target, 'iwn_native.node'));
    }
  }
  if (entry.name.startsWith('@iwer/angle-')) {
    const bundle = path.join(
      binariesRoot,
      'packages',
      path.basename(entry.dir),
      'bundle',
    );
    if (!existsSync(bundle)) {
      throw new Error(`${entry.name}: no ANGLE bundle at ${bundle}`);
    }
    cpSync(bundle, path.join(pkgDir, 'bundle'), { recursive: true });
  }
  const maps = removeSourceMaps(pkgDir);
  stagedDirs.set(entry.name, { pkgDir, maps });
}

// preview.json: what @iwsdk/dev's create writes into apps.
function writePreviewJson(pkgDir, specFor, mode) {
  const packages = {};
  for (const entry of SET) {
    packages[entry.name] = specFor(entry.name);
  }
  writeFileSync(
    path.join(pkgDir, 'preview.json'),
    `${JSON.stringify({ version, mode, packages }, null, 2)}\n`,
  );
}

const tarballSpecFor = (name) =>
  tarballSpec(SET.find((entry) => entry.name === name));

/** Tars an entry's staged tree into the set (as it is: it came out of `npm pack`, and a second pack would re-apply
 * nested ignore files) and records it in the report. */
function tarStaged(entry) {
  const { pkgDir, maps } = stagedDirs.get(entry.name);
  const final = path.join(outDir, entry.file);
  sh('tar', [
    '-czf',
    final,
    '--owner=0',
    '--group=0',
    '-C',
    path.dirname(pkgDir),
    'package',
  ]);
  const files = sh('tar', ['tzf', final]).trim().split('\n');
  const row = {
    name: entry.name,
    file: entry.file,
    bytes: statSync(final).size,
    files: files.length,
    sourceMapsRemoved: maps,
    sha256: sha256(final),
  };
  const at = report.findIndex((existing) => existing.name === entry.name);
  if (at >= 0) {
    report[at] = row;
  } else {
    report.push(row);
  }
}

for (const entry of SET) {
  const { pkgDir } = stagedDirs.get(entry.name);
  const manifestPath = path.join(pkgDir, 'package.json');
  const pkg = rewriteManifest(
    JSON.parse(readFileSync(manifestPath, 'utf8')),
    tarballSpecFor,
  );
  if (entry.name === '@iwsdk/dev') {
    writePreviewJson(
      pkgDir,
      tarballSpecFor,
      baseUrl.startsWith('file') ? 'file' : 'url',
    );
    for (const file of ['preview.json', LOCK_TEMPLATE]) {
      if (!pkg.files.includes(file)) {
        pkg.files.push(file);
      }
    }
  }
  writeFileSync(manifestPath, `${JSON.stringify(pkg, null, 2)}\n`);
  tarStaged(entry);
}

// --- lockfile ----------------------------------------------------------------------------------------------------
// @iwsdk/dev's package-lock.template.json: the dependency tree of a created app, so create's npm install fetches
// tarballs instead of resolving ~300 packuments (cold: ~30 s -> ~8 s). Resolved here from this set's tarballs (by
// local path, via the app's overrides) and the registry; registry URLs are stored as registry.npmjs.org (the
// canonical form) and create re-points them at the app's configured registry (packages/dev/src/install.js: npm
// itself maps npmjs only under its default replace-registry-host), and points the preview packages at the set's own
// specs.
function lockTemplate() {
  const parent = path.join(work, 'lock');
  mkdirSync(parent, { recursive: true });
  sh(
    process.execPath,
    [
      path.join(packagesDir, 'create', 'dist', 'cli.js'),
      'lockapp',
      '--yes',
      '--no-install',
      '--no-git',
      '--template',
      'studio',
    ],
    { cwd: parent, stdio: ['ignore', 'ignore', 'inherit'] },
  );
  const app = path.join(parent, 'lockapp');
  const local = Object.fromEntries(
    SET.map((entry) => [entry.name, `file:${path.join(outDir, entry.file)}`]),
  );
  const manifest = path.join(app, 'package.json');
  writeFileSync(
    manifest,
    `${JSON.stringify(previewPackageJson(JSON.parse(readFileSync(manifest, 'utf8')), { packages: local }), null, 2)}\n`,
  );
  const env = { ...process.env };
  for (const key of [
    'HTTPS_PROXY',
    'HTTP_PROXY',
    'https_proxy',
    'http_proxy',
  ]) {
    delete env[key];
  }
  sh(
    'npm',
    [
      'install',
      '--package-lock-only',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      '--loglevel=error',
    ],
    {
      cwd: app,
      env: {
        ...env,
        npm_config_registry: lockRegistry,
        npm_config_cache: path.join(work, 'npm-cache'),
      },
    },
  );
  const lock = JSON.parse(
    readFileSync(path.join(app, 'package-lock.json'), 'utf8'),
  );
  for (const [key, entry] of Object.entries(lock.packages)) {
    if (key === '') {
      continue;
    }
    if (NAMES.has(key.split('node_modules/').pop())) {
      // create writes the set's spec here; a re-packed set's tarballs have other hashes.
      entry.resolved = '';
      delete entry.integrity;
    } else if (entry.resolved?.startsWith(lockRegistry)) {
      entry.resolved = `https://registry.npmjs.org/${entry.resolved.slice(lockRegistry.length)}`;
    }
  }
  return lock;
}
{
  const dev = SET.find((entry) => entry.name === '@iwsdk/dev');
  writeFileSync(
    path.join(stagedDirs.get(dev.name).pkgDir, LOCK_TEMPLATE),
    `${JSON.stringify(lockTemplate(), null, 2)}\n`,
  );
  tarStaged(dev);
}

// --- check -----------------------------------------------------------------------------------------------------
const problems = [];
const required = {
  '@iwsdk/dev': [
    'package/bin/iwsdk.js',
    'package/src/cli.js',
    'package/preview.json',
    `package/${LOCK_TEMPLATE}`,
    'package/dist/agent-guidance/manifest.json',
  ],
  '@iwsdk/blocks': [
    'package/src/index.mjs',
    'package/registry/starters/sandbox/starter.json',
  ],
  '@iwsdk/cli': [
    'package/dist/index.js',
    'package/dist/contract.js',
    'package/dist/agent-guidance.js',
  ],
  '@iwsdk/create': [
    'package/dist/cli.js',
    'package/dist/template/studio/template.json',
    'package/dist/template/native/public/example-assets/robot/robot.gltf',
  ],
  '@iwsdk/core': [
    'package/dist/index.js',
    'package/dist/agent-guidance/manifest.json',
  ],
  '@iwsdk/dev-runtime': ['package/dist/index.js'],
  '@iwsdk/vite-plugin-dev': ['package/dist/index.js'],
  '@iwsdk/runtime-node': ['package/dist/index.js'],
  '@iwsdk/reference': ['package/dist/cli.js', 'package/dist/corpus.json.gz'],
  '@iwer/native-node': [
    'package/lib/src/index.js',
    `package/prebuilds/linux-x64/${NODE_ABI_DIR}/iwn_native.node`,
    `package/prebuilds/darwin-arm64/${NODE_ABI_DIR}/iwn_native.node`,
    `package/prebuilds/win32-x64/${NODE_ABI_DIR}/iwn_native.node`,
  ],
  '@iwer/angle-linux-x64': [
    'package/bundle/libGLESv2_angle.so',
    'package/bundle/libvulkan_lvp.so',
  ],
  '@iwer/angle-darwin-arm64': ['package/bundle/libGLESv2_angle.dylib'],
  '@iwer/angle-win32-x64': ['package/bundle/libGLESv2_angle.dll'],
};
for (const row of report) {
  const files = new Set(
    sh('tar', ['tzf', path.join(outDir, row.file)])
      .trim()
      .split('\n'),
  );
  for (const file of required[row.name] ?? []) {
    if (!files.has(file)) {
      problems.push(`${row.file} lacks ${file}`);
    }
  }
  for (const file of files) {
    if (file.endsWith('.map')) {
      problems.push(`${row.file} still has ${file}`);
    }
    // No APKs in the preview: the headset template is @iwer/native-metavr's, which the set does not include.
    if (file.endsWith('.apk')) {
      problems.push(`${row.file} has an APK: ${file}`);
    }
  }
  const pkg = JSON.parse(
    sh('tar', [
      'xzf',
      path.join(outDir, row.file),
      '-O',
      'package/package.json',
    ]),
  );
  for (const field of [
    'dependencies',
    'optionalDependencies',
    'peerDependencies',
  ]) {
    for (const [name, spec] of Object.entries(pkg[field] ?? {})) {
      if (NAMES.has(name) && spec !== tarballSpecFor(name)) {
        problems.push(`${row.file}: ${field}.${name} = ${spec}`);
      }
      if (name === 'playwright' && field !== 'peerDependencies') {
        problems.push(`${row.file}: playwright in ${field}`);
      }
    }
  }
}

// --- index, latest -------------------------------------------------------------------------------------------
// The command names this version's own path: npx caches by spec, so a moving `latest` path can run a stale copy.
const cliCommand =
  baseUrl === 'file'
    ? `npx -y file:${path.join(outDir, 'iwsdk-dev.tgz')} create my-app`
    : baseUrl.startsWith('file:')
      ? `npx -y file:${path.posix.join(baseUrl.slice('file:'.length), version, 'iwsdk-dev.tgz')} create my-app`
      : `npx -y ${baseUrl}/${version}/iwsdk-dev.tgz create my-app`;
copyFileSync(
  path.join(repo, 'scripts', 'preview', 'serve.sh'),
  path.join(outRoot, 'serve.sh'),
);
if (problems.length === 0) {
  // Written last, and only for a set with no problems: a set without index.json is removed by the next run.
  writeFileSync(
    path.join(outDir, 'README.txt'),
    `IWSDK preview ${version} (Node 24 required)\n\n  ${cliCommand}\n  cd my-app\n  npx @iwsdk/dev clock advance 3s     (starts the app; for a person: npm run dev prints the URL)\n\ncreate options: [--title "<app name>"] [--template studio|starter] [--target vr|ar|browser] [--language ts|js]\nThen follow the next steps it prints; coding agents read my-app/AGENTS.md.\n`,
  );
  writeFileSync(
    path.join(outDir, 'index.json'),
    `${JSON.stringify(
      {
        version,
        baseUrl,
        command: cliCommand,
        node: '24.x',
        iwer: {
          commit: iwerCommit,
          dirty: iwerDirty,
          nativeSourceSha256: nativeSource,
          binaries: binariesRoot,
        },
        packages: report,
      },
      null,
      2,
    )}\n`,
  );
  if (!flags['no-latest']) {
    const latest = path.join(outRoot, 'latest');
    try {
      unlinkSync(latest);
    } catch {}
    symlinkSync(version, latest);
  }
}

rmSync(work, { recursive: true, force: true });
const total = report.reduce((sum, row) => sum + row.bytes, 0);
console.log(
  JSON.stringify(
    {
      ok: problems.length === 0,
      version,
      outDir,
      baseUrl,
      command: cliCommand,
      totalBytes: total,
      packages: report.map(
        ({ name, file, bytes, files, sourceMapsRemoved }) => ({
          name,
          file,
          bytes,
          files,
          sourceMapsRemoved,
        }),
      ),
      problems,
    },
    null,
    2,
  ),
);
process.exitCode = problems.length ? 1 : 0;
