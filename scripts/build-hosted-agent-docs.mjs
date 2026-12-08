/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Publishes the hosted agent entry points (iwsdk.dev/skill.md, go.md) so they
// describe the IWSDK release that `npx @iwsdk/create@latest` installs, rather
// than whatever is on main. Runs after `vitepress build docs` and rewrites the
// copies VitePress placed in the output directory:
//
//   /skill.md, /go.md            the latest stable release
//   /v<version>/skill.md, ...    every stable release found in git history
//   /next/skill.md, ...          the working tree (unreleased main)
//
// A release is the commit that set packages/core/package.json to its version
// (the `release(iwsdk): ...` bump). The latest version comes from the npm
// `latest` dist-tag of @iwsdk/create, falling back to the newest stable version
// in git history when the registry is unreachable. Needs full git history
// (`fetch-depth: 0` in CI).
//
//   node scripts/build-hosted-agent-docs.mjs [outputDirectory]
//
// IWSDK_HOSTED_DOCS_RELEASE=<version> skips the npm lookup.

import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const HOSTED_FILES = ['skill.md', 'go.md'];
export const SITE = 'https://iwsdk.dev';
const VERSION_FILE = 'packages/core/package.json';
const SOURCE_DIR = 'docs/public';

const STABLE = /^(\d+)\.(\d+)\.(\d+)$/u;

export function isStable(version) {
  return STABLE.test(version);
}

export function compareStable(left, right) {
  const a = left.match(STABLE).slice(1).map(Number);
  const b = right.match(STABLE).slice(1).map(Number);
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) {
      return a[index] - b[index];
    }
  }
  return 0;
}

/**
 * Inserts `banner` after YAML frontmatter (skill loaders need the frontmatter
 * on line 1), or at the top when there is none.
 */
export function insertBanner(text, banner) {
  const frontmatter = text.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n/u);
  if (frontmatter == null) {
    return `${banner}\n\n${text}`;
  }
  const head = frontmatter[0];
  return `${head}\n${banner}\n${text.slice(head.length)}`;
}

/** Points links between hosted files at the same channel (`v1.2.0`, `next`). */
export function retargetLinks(text, channel) {
  let result = text;
  for (const file of HOSTED_FILES) {
    result = result.replaceAll(`${SITE}/${file}`, `${SITE}/${channel}/${file}`);
  }
  return result;
}

export function latestBanner(version) {
  return [
    `> **IWSDK v${version}.** This guide matches the release that`,
    `> \`npx @iwsdk/create@latest\` installs. In an existing project, prefer the`,
    `> version-matched skills under \`.claude/skills/\` or \`.agents/skills/\``,
    `> (\`npx @iwsdk/cli@latest agents sync\` installs them). Older releases:`,
    `> \`${SITE}/v<version>/skill.md\`. Unreleased changes: ${SITE}/next/skill.md.`,
  ].join('\n');
}

export function archiveBanner(version, latest) {
  return [
    `> **IWSDK v${version}.** This guide is for projects on v${version}.`,
    `> The current release (v${latest}) is described at ${SITE}/skill.md.`,
  ].join('\n');
}

export function nextBanner(commit, latest) {
  return [
    `> **Unreleased IWSDK (main at ${commit}).** This guide can describe`,
    `> features that are not published yet: \`@latest\` commands install v${latest}.`,
    `> The released guide is at ${SITE}/skill.md.`,
  ].join('\n');
}

async function git(root, args) {
  const { stdout } = await execFileAsync('git', args, {
    cwd: root,
    maxBuffer: 64 * 1024 * 1024,
  });
  return stdout;
}

async function gitShow(root, commit, relativePath) {
  try {
    return await git(root, ['show', `${commit}:./${relativePath}`]);
  } catch {
    return null;
  }
}

/** Maps each stable version to the first commit that set it, oldest first. */
export async function findReleaseCommits(root) {
  if (
    (await git(root, ['rev-parse', '--is-shallow-repository'])).trim() ===
    'true'
  ) {
    throw new Error(
      'build-hosted-agent-docs needs full git history; fetch with depth 0.',
    );
  }
  const commits = (
    await git(root, ['log', '--reverse', '--format=%H', '--', VERSION_FILE])
  )
    .split('\n')
    .filter(Boolean);
  const releases = new Map();
  for (const commit of commits) {
    const manifest = await gitShow(root, commit, VERSION_FILE);
    let version;
    try {
      version = JSON.parse(manifest ?? '').version;
    } catch {
      continue;
    }
    if (
      typeof version === 'string' &&
      isStable(version) &&
      !releases.has(version)
    ) {
      releases.set(version, commit);
    }
  }
  return releases;
}

async function publishedLatest() {
  const override = process.env.IWSDK_HOSTED_DOCS_RELEASE;
  if (override) {
    return override;
  }
  try {
    const { stdout } = await execFileAsync(
      'npm',
      ['view', '@iwsdk/create@latest', 'version', '--json'],
      { timeout: 60_000 },
    );
    const version = JSON.parse(stdout);
    if (typeof version === 'string' && isStable(version)) {
      return version;
    }
    console.warn(`npm returned an unexpected latest version: ${stdout.trim()}`);
  } catch (error) {
    console.warn(
      `Could not read @iwsdk/create@latest from npm: ${error.message}`,
    );
  }
  return null;
}

async function writeHosted(outputRoot, relativePath, contents) {
  const target = path.join(outputRoot, relativePath);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, contents);
}

export async function buildHostedAgentDocs({ root, outputRoot, latest }) {
  const releases = await findReleaseCommits(root);
  if (releases.size === 0) {
    throw new Error(
      `No stable versions found in the history of ${VERSION_FILE}.`,
    );
  }
  const newestInGit = [...releases.keys()].sort(compareStable).at(-1);
  const release = latest ?? newestInGit;
  if (latest == null) {
    console.warn(`Using the newest stable version in git history: ${release}`);
  }
  if (!releases.has(release)) {
    throw new Error(
      `Release ${release} has no version bump in the history of ${VERSION_FILE}; ` +
        'cannot tell which skill.md it shipped with.',
    );
  }

  const written = [];
  for (const [version, commit] of releases) {
    if (compareStable(version, release) > 0) {
      continue;
    }
    for (const file of HOSTED_FILES) {
      const source = await gitShow(root, commit, `${SOURCE_DIR}/${file}`);
      if (source == null) {
        continue;
      }
      const archived = `v${version}/${file}`;
      await writeHosted(
        outputRoot,
        archived,
        insertBanner(
          retargetLinks(source, `v${version}`),
          archiveBanner(version, release),
        ),
      );
      written.push(archived);
      if (version === release) {
        await writeHosted(
          outputRoot,
          file,
          insertBanner(source, latestBanner(release)),
        );
        written.push(file);
      }
    }
  }

  const head = (await git(root, ['rev-parse', '--short', 'HEAD'])).trim();
  for (const file of HOSTED_FILES) {
    const sourcePath = path.join(root, SOURCE_DIR, file);
    if (!existsSync(sourcePath)) {
      continue;
    }
    const source = await readFile(sourcePath, 'utf8');
    const next = `next/${file}`;
    await writeHosted(
      outputRoot,
      next,
      insertBanner(retargetLinks(source, 'next'), nextBanner(head, release)),
    );
    written.push(next);
  }

  if (!written.includes('skill.md')) {
    throw new Error(`Release ${release} did not ship ${SOURCE_DIR}/skill.md.`);
  }
  return { release, written };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const outputRoot = path.resolve(
    process.argv[2] ?? path.join(root, 'docs', '.vitepress', 'dist'),
  );
  const { release, written } = await buildHostedAgentDocs({
    root,
    outputRoot,
    latest: await publishedLatest(),
  });
  console.log(
    `Hosted agent docs: ${SITE}/skill.md -> v${release}; wrote ${written.length} files.`,
  );
}
