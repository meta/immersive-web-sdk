/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * `iwsdk create <dir>`: @iwsdk/create's starter or studio template (its own CLI, run non-interactively without
 * installing), turned into a preview app: dependencies from this preview set and the Node runtime configured, then
 * `npm install` and the preview's agent guidance.
 */
import { spawn } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inProject } from '@iwsdk/cli';
import { onceDone } from './child.js';
import { PreviewError } from './errors.js';
import { createLine } from './invocation.js';
import { syncPreviewGuidance } from './guidance.js';
import { failureReason, installApp } from './install.js';
import { previewPackageSet } from './preview-set.js';

const require = createRequire(import.meta.url);
const PACKAGE_ROOT = fileURLToPath(new URL('..', import.meta.url));

/** @iwsdk/create flags passed through unchanged (all are boolean or take one value). */
const CREATE_VALUE_FLAGS = ['target', 'language', 'starter', 'plan'];
const CREATE_BOOLEAN_FLAGS = [
  'locomotion',
  'grabbing',
  'physics',
  'sceneUnderstanding',
  'environmentRaycast',
  'force',
];

function kebab(name) {
  return name.replace(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`);
}

/**
 * The create CLI's argv for this request (always --yes, never its own install or adapter sync).
 */
export function createArgs(dir, options, argv, template) {
  const args = [dir, '--yes', '--no-install', '--template', template];
  if (template === 'studio' && typeof options.title === 'string') {
    args.push('--title', options.title.trim());
  }
  for (const name of CREATE_VALUE_FLAGS) {
    if (typeof options[name] === 'string') {
      args.push(`--${kebab(name)}`, options[name]);
    }
  }
  for (const name of CREATE_BOOLEAN_FLAGS) {
    if (argv.includes(`--no-${kebab(name)}`)) {
      args.push(`--no-${kebab(name)}`);
    } else if (options[name] === true) {
      args.push(`--${kebab(name)}`);
    }
  }
  if (argv.includes('--no-git')) {
    args.push('--no-git');
  }
  return args;
}

function run(command, args, { cwd, stderr, timeoutMs, env, quiet = false }) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env: env ?? process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
    });
    let output = '';
    const forward = (chunk) => {
      output = (output + chunk.toString()).slice(-16_384);
      if (!quiet) {
        stderr.write(chunk);
      }
    };
    child.stdout.on('data', forward);
    child.stderr.on('data', forward);
    const timer = setTimeout(() => child.kill('SIGTERM'), timeoutMs);
    child.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    onceDone(child, (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal, output });
    });
  });
}

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function writeJson(file, value) {
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

/** Rewrites the starter's package.json for the preview set. */
export function previewPackageJson(pkg, set) {
  const spec = (name) => set.packages[name];
  const dependencies = { ...pkg.dependencies };
  dependencies['@iwsdk/core'] = spec('@iwsdk/core');
  const devDependencies = { ...pkg.devDependencies };
  for (const name of [
    '@iwsdk/cli',
    '@iwsdk/reference',
    '@meta-quest/metavr',
    '@iwer/native-metavr',
    'playwright',
  ]) {
    delete devDependencies[name];
  }
  if (devDependencies['@iwsdk/blocks']) {
    devDependencies['@iwsdk/blocks'] = spec('@iwsdk/blocks');
  }
  devDependencies['@iwsdk/dev'] = spec('@iwsdk/dev');
  devDependencies['@iwsdk/vite-plugin-dev'] = spec('@iwsdk/vite-plugin-dev');
  if (spec('@iwsdk/reference')) {
    // `npx @iwsdk/dev reference …`: the API corpus, offline.
    devDependencies['@iwsdk/reference'] = spec('@iwsdk/reference');
  }
  const released = set.mode === 'registry';
  if (released) {
    devDependencies['@iwer/native-node'] = spec('@iwer/native-node');
  }
  const scripts = {
    // For a person: `npm run dev` plays the app in this terminal. Agents need no script (commands start the app).
    dev: 'iwsdk start --foreground',
    stop: 'iwsdk stop',
    'dev:runtime': 'vite',
    ...(pkg.scripts?.typecheck ? { typecheck: pkg.scripts.typecheck } : {}),
    build: pkg.scripts?.build ?? 'vite build',
    preview: 'vite preview',
  };
  return {
    ...pkg,
    scripts,
    dependencies: sortKeys(dependencies),
    devDependencies: sortKeys(devDependencies),
    // Every package of a packed set resolves to that set wherever it appears in the tree.
    overrides: sortKeys({
      ...pkg.overrides,
      ...(released ? {} : set.packages),
    }),
    engines: { node: '>=24.0.0 <25.0.0-0' },
  };
}

function sortKeys(record) {
  return Object.fromEntries(
    Object.entries(record).sort(([a], [b]) => a.localeCompare(b)),
  );
}

const README_PREVIEW = `
## IWSDK preview

This app was created by the IWSDK preview (\`@iwsdk/dev\`, Node 24): the app runs headless in the Node runtime on
agent time, driven from the CLI. Coding agents: read AGENTS.md first.

\`\`\`sh
npm run dev                 # play it: prints the URL for your own browser; Ctrl-C stops
npx @iwsdk/dev clock advance 3s  # agents: starts the app if needed, moves app time
npx @iwsdk/dev check             # before you finish
\`\`\`
`;

/** One line of create's options, printed first (the full list: create --help). */
export const CREATE_USAGE = `usage: ${createLine('<dir>')} [--title "<app name>"] [--template studio|starter] [--target vr|ar|browser] [--language ts|js] [--no-install]  (all options: create --help)`;

export { writeLockfile } from './install.js';

export async function handleCreate({ positionals, options, argv, io }) {
  const dir = positionals[1];
  if (!dir) {
    throw new PreviewError(
      `create needs a directory: ${createLine('<dir>')}`,
      'usage',
      { next: [createLine('my-app')] },
    );
  }
  const blocks = options.starter !== undefined || options.plan !== undefined;
  if (blocks && options.template === 'studio') {
    throw new PreviewError(
      '--template studio cannot be combined with --starter or --plan.',
      'usage',
    );
  }
  for (const flag of ['starter', 'plan']) {
    if (options[flag] === true) {
      throw new PreviewError(`--${flag} needs a value.`, 'usage');
    }
  }
  const set = previewPackageSet();
  const projectRoot = path.resolve(io.cwd, dir);
  if (existsSync(path.join(projectRoot, 'package.json'))) {
    throw new PreviewError(
      `${projectRoot} already has a package.json. The preview creates new apps only (adopting an existing app is not in the preview).`,
      'already_exists',
      { projectRoot, next: [createLine(`${dir}-2`)] },
    );
  }
  const template =
    typeof options.template === 'string'
      ? options.template
      : blocks
        ? 'starter'
        : 'studio';
  if (template !== 'studio' && template !== 'starter') {
    throw new PreviewError(
      `--template must be studio or starter, not ${template}.`,
      'usage',
      {
        next: [createLine(dir), createLine(`${dir} --template starter`)],
      },
    );
  }
  const title = typeof options.title === 'string' ? options.title.trim() : '';
  if (title && template !== 'studio') {
    throw new PreviewError(
      '--title adds a title panel to the studio template only.',
      'usage',
      { next: [createLine(`${dir} --title "${title}"`)] },
    );
  }
  const notes = [];
  const timings = {};
  const started = Date.now();
  // The options up front: an agent reading this progress learns them without a separate create --help.
  io.stderr.write(`[iwsdk create] ${CREATE_USAGE}\n`);
  const step = async (label, name, work) => {
    const t0 = Date.now();
    io.stderr.write(`[iwsdk create] ${label} …\n`);
    const result = await work();
    timings[name] = Math.round((Date.now() - t0) / 100) / 10;
    io.stderr.write(`[iwsdk create] ${label}: done in ${timings[name]} s\n`);
    return result;
  };
  const createCli = require.resolve('@iwsdk/create/package.json', {
    paths: [PACKAGE_ROOT],
  });
  const createBin = path.join(path.dirname(createCli), 'dist', 'cli.js');
  mkdirSync(path.dirname(projectRoot), { recursive: true });
  const scaffold = await step('1/3 writing the app files', 'scaffold', () =>
    // @iwsdk/create takes a project name, not a path: run it in the parent directory.
    run(
      process.execPath,
      [
        createBin,
        ...createArgs(path.basename(projectRoot), options, argv, template),
      ],
      {
        cwd: path.dirname(projectRoot),
        stderr: io.stderr,
        timeoutMs: 120_000,
        quiet: true,
      },
    ),
  );
  if (
    scaffold.code !== 0 ||
    !existsSync(path.join(projectRoot, 'package.json'))
  ) {
    throw new PreviewError(
      `Scaffolding failed (create exited ${scaffold.code ?? scaffold.signal}): ${scaffold.output.trim().split('\n').slice(-5).join(' ')}`,
      'create_failed',
      { projectRoot },
    );
  }

  const packageFile = path.join(projectRoot, 'package.json');
  writeJson(packageFile, previewPackageJson(readJson(packageFile), set));
  const configFile = path.join(projectRoot, 'iwsdk.config.json');
  const config = readJson(configFile);
  config.dev = { ...config.dev, runtime: 'node', agentGuidance: 'off' };
  writeJson(configFile, config);
  // npm's update notice would land in `npx @iwsdk/dev … 2>&1` after the one JSON document.
  writeFileSync(
    path.join(projectRoot, '.npmrc'),
    `${set.npmrc ? `${set.npmrc.trimEnd()}\n` : ''}update-notifier=false\n`,
  );
  const language = existsSync(path.join(projectRoot, 'src', 'index.js'))
    ? 'js'
    : 'ts';
  if (existsSync(path.join(projectRoot, 'README.md'))) {
    appendFileSync(path.join(projectRoot, 'README.md'), README_PREVIEW);
  }

  const install = !argv.includes('--no-install');
  let installed = false;
  if (install) {
    const {
      result,
      registry,
      notes: installNotes,
    } = await step(
      '2/3 installing preview packages and dependencies with npm',
      'install',
      () =>
        installApp(projectRoot, set, {
          stderr: io.stderr,
          onStart: ({ locked, registry }) =>
            io.stderr.write(
              `[iwsdk create] ${locked ? 'from the set lockfile, ' : ''}registry ${registry}\n`,
            ),
        }),
    );
    notes.push(...installNotes);
    if (result.code !== 0) {
      throw new PreviewError(
        `npm install failed in ${projectRoot} (${failureReason(result)}; registry ${registry}). The files are written; fix the error above and run npm install there.`,
        'install_failed',
        {
          projectRoot,
          next: [inProject(projectRoot, 'npm install')],
          output: result.output.trim().split('\n').slice(-20),
        },
      );
    }
    installed = true;
  } else {
    notes.push('Dependencies are not installed: run npm install in the app.');
  }

  const guidance = await step('3/3 agent guidance', 'guidance', () =>
    syncPreviewGuidance(projectRoot, { force: true }),
  );
  timings.total = Math.round((Date.now() - started) / 100) / 10;
  const ext = language;
  return {
    ok: true,
    data: {
      projectRoot,
      template,
      installed,
      previewVersion: set.version,
      made: [
        template === 'studio'
          ? `A neutral studio environment (floor and stage from @iwsdk/core's studioEnvironmentAssets in src/assets, sky gradient, soft lights and shadows in the scene JSON) and no app content${title ? `, plus a small title panel "${title}" with an Enter XR button (src/title-panel, public/ui/title.uikitml, scene node title-panel): it is yours to keep, restyle or delete` : ': add your app; give it an Enter XR control (world.launchXR()) if it has a flat-page UI'}.`
          : blocks
            ? 'A project with @iwsdk/blocks. See src/blocks for any starter added by the request.'
            : 'The starter demo: grab, select (robot) and spin stations, decor and the welcome panel, to learn from. Remove what you do not use (npx @iwsdk/dev check lists it).',
        `src/index.${ext}: World.create(...) and system registration (add your systems here)`,
        `src/components.${ext}: defineComponents([...]); src/assets.${ext}: the asset catalog (models, panels, procedural meshes)`,
        'public/scenes/main.iwsdk.scene.json: what is placed in the world (by asset id); iwsdk.config.json: XR features, scene, dev runtime (node)',
        'package.json: the IWSDK preview packages (@iwsdk/core, @iwsdk/dev = this CLI, @iwsdk/vite-plugin-dev, @iwsdk/reference) and vite',
        'AGENTS.md, CLAUDE.md, .claude/ and .agents/: how to build and verify with this CLI (start with AGENTS.md)',
      ],
      guidance: {
        skills: guidance.skills.map((skill) => skill.name),
      },
      timings,
      next: [
        ...(installed ? [] : [inProject(projectRoot, 'npm install')]),
        `read ${path.join(projectRoot, 'AGENTS.md')} (then the iwsdk-app-api and iwsdk-agent-time skills)`,
        inProject(projectRoot, 'npx @iwsdk/dev clock advance 3s'),
        inProject(projectRoot, 'npx @iwsdk/dev check'),
      ],
      ...(notes.length ? { notes } : {}),
    },
  };
}
