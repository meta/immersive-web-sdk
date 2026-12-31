/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ScaffoldConfiguration } from './catalog.js';
import {
  BUILD_METAVR_SCRIPT,
  IWER_NATIVE_ALPHA_VERSION,
  NATIVE_ALPHA_GITIGNORE,
  createNativeTargetSection,
  NATIVE_INPUT_PROFILES,
} from './native-alpha.js';
import { createPnpmWorkspaceYaml } from './pnpm-workspace.js';
import { createProjectManifest } from './project-manifest.js';
import type { ProjectFileInput } from './scaffold.js';
import type { Language } from './types.js';
import { VERSION } from './version.js';

export interface ProjectPackageSource {
  getPackageInstallSpec(name: string): string | undefined;
}

export interface BuildStarterProjectOptions {
  appName: string;
  configuration: ScaffoldConfiguration;
  language: Language;
  packageSource: ProjectPackageSource;
  templateRoot?: string;
  /**
   * Packages the project depends on besides the starter's own (for example
   * @iwsdk/blocks). Guidance that requires a package is included only when
   * the project depends on it.
   */
  extraPackages?: readonly string[];
}

/** Materialize one target/language output from the packaged common source. */
export async function buildStarterProjectFiles({
  appName,
  configuration,
  language,
  packageSource,
  templateRoot = resolvePackagedTemplateRoot(),
  extraPackages = [],
}: BuildStarterProjectOptions): Promise<ProjectFileInput[]> {
  const sourceDirectory = path.join(
    templateRoot,
    language === 'ts' ? 'common' : 'common-js',
  );
  let files = await readDirectoryFiles(sourceDirectory);
  const studio = configuration.template === 'studio';
  const sceneFile =
    configuration.target === 'ar'
      ? 'ar.iwsdk.scene.json'
      : 'immersive.iwsdk.scene.json';
  let scene = await readFile(
    path.join(templateRoot, studio ? 'studio' : '', 'scenes', sceneFile),
  );
  if (studio) {
    const studioRoot = path.join(templateRoot, 'studio');
    const manifest = await readStudioManifest(templateRoot);
    const suffix = language === 'ts' ? 'files' : 'files-js';
    const omitted = (file: string) =>
      manifest.omit.some(
        (entry) => file === entry || file.replace(/\.[jt]s$/u, '') === entry,
      );
    files = overlay(
      files.filter((file) => !omitted(file.path)),
      await readDirectoryFiles(path.join(studioRoot, suffix)),
    );
    const title = configuration.title?.trim();
    if (title) {
      const titleFiles = await readDirectoryFiles(
        path.join(studioRoot, 'title', suffix),
      );
      for (const file of titleFiles) {
        if (typeof file.contents === 'string') {
          file.contents = file.contents.replaceAll(
            '{{title}}',
            escapeHtml(title),
          );
        }
      }
      files = overlay(files, titleFiles);
      const document = JSON.parse(scene.toString('utf8'));
      document.nodes.push(
        JSON.parse(
          await readFile(path.join(studioRoot, 'title', 'node.json'), 'utf8'),
        ),
      );
      scene = Buffer.from(`${JSON.stringify(document, null, 2)}\n`);
    }
  }
  files.push(
    ...(await readGuidanceFiles(
      path.join(templateRoot, '..', 'guidance'),
      new Set(extraPackages),
    )),
  );
  files.push({
    path: 'public/scenes/main.iwsdk.scene.json',
    contents: scene,
  });
  // A native app loads nothing from the network (cli.ts refuses the two flags together).
  if (
    configuration.localAssets === false &&
    !studio &&
    !configuration.nativeAlpha
  ) {
    files = withRobotFromCdn(files);
  }
  const manifest = createProjectManifest(configuration);
  if (configuration.nativeAlpha) {
    manifest.native = createNativeTargetSection(appName);
    // Bundle the controller and hand models so the APK needs no network.
    manifest.world.input = {
      ...manifest.world.input,
      profilesPath: NATIVE_INPUT_PROFILES.profilesPath,
    };
    files.push(
      ...(await readDirectoryFiles(path.join(templateRoot, 'native'))),
    );
  }
  files.push({
    path: 'iwsdk.config.json',
    contents: `${JSON.stringify(manifest, null, 2)}\n`,
  });
  files.push({
    path: 'package.json',
    contents: `${JSON.stringify(
      createProjectPackageJson(
        appName,
        language,
        packageSource,
        configuration.nativeAlpha === true,
        extraPackages.includes('@iwsdk/blocks'),
      ),
      null,
      2,
    )}\n`,
  });
  if (configuration.nativeAlpha) {
    const gitignore = files.find((file) => file.path === '.gitignore');
    if (gitignore != null && typeof gitignore.contents === 'string') {
      gitignore.contents = `${gitignore.contents.trimEnd()}\n${NATIVE_ALPHA_GITIGNORE}`;
    }
  }
  files.push({
    path: 'pnpm-workspace.yaml',
    contents: createPnpmWorkspaceYaml(),
  });

  const index = files.find((file) => file.path === 'index.html');
  if (index != null && typeof index.contents === 'string') {
    index.contents = index.contents.replace(
      '<title>IWSDK App</title>',
      `<title>${escapeHtml(appName)}</title>`,
    );
  }
  return files.sort((left, right) => left.path.localeCompare(right.path));
}

interface GuidanceManifestUnit {
  path: string;
  kind: string;
  requires?: string[];
}

/**
 * The rendered guidance files for a new project, without the units that
 * require a package the project does not depend on (the iwsdk-blocks skill
 * needs @iwsdk/blocks) and without their skill permissions.
 */
async function readGuidanceFiles(
  guidanceRoot: string,
  packages: ReadonlySet<string>,
): Promise<ProjectFileInput[]> {
  const files = await readDirectoryFiles(path.join(guidanceRoot, 'files'));
  const manifestPath = path.join(guidanceRoot, 'manifest.json');
  if (!existsSync(manifestPath)) {
    return files;
  }
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as {
    units: GuidanceManifestUnit[];
  };
  const excluded = manifest.units.filter((unit) =>
    (unit.requires ?? []).some((name) => !packages.has(name)),
  );
  if (excluded.length === 0) {
    return files;
  }
  const skills = new Set(
    excluded
      .filter((unit) => unit.kind === 'directory')
      .map((unit) => path.posix.basename(unit.path)),
  );
  return files
    .filter(
      (file) =>
        !excluded.some(
          (unit) =>
            file.path === unit.path || file.path.startsWith(`${unit.path}/`),
        ),
    )
    .map((file) => {
      if (
        file.path !== '.claude/settings.json' ||
        typeof file.contents !== 'string'
      ) {
        return file;
      }
      const settings = JSON.parse(file.contents) as {
        permissions?: { allow?: string[] };
      };
      if (settings.permissions?.allow) {
        settings.permissions.allow = settings.permissions.allow.filter(
          (rule) => !skills.has(rule.match(/^Skill\(([^)]+)\)$/u)?.[1] ?? ''),
        );
      }
      return { ...file, contents: `${JSON.stringify(settings, null, 2)}\n` };
    });
}

/** template/studio/template.json: what --template studio leaves out of the starter, and what `iwsdk check` reads. */
export interface StudioTemplateManifest {
  omit: string[];
  environmentNodes: string[];
  placeholderNodes: string[];
  /** The --title panel's node: the app's own (check keeps it), but not app content yet. */
  titleNode: string;
  placeholderText: string[];
  starterSystems: string[];
}

export async function readStudioManifest(
  templateRoot = resolvePackagedTemplateRoot(),
): Promise<StudioTemplateManifest> {
  return JSON.parse(
    await readFile(path.join(templateRoot, 'studio', 'template.json'), 'utf8'),
  );
}

const LOCAL_ROBOT = "publicAssetUrl('models/robot.glb')";
const CDN_ROBOT =
  "'https://cdn.jsdelivr.net/npm/@iwsdk/example-assets@0.4.2/assets/robot/robot.gltf'";

/** --no-local-assets: the starter's robot comes from the CDN, and its file is not in the project. */
function withRobotFromCdn(files: ProjectFileInput[]): ProjectFileInput[] {
  return files
    .filter((file) => !file.path.startsWith('public/models/'))
    .map((file) =>
      /^src\/assets\.[jt]s$/u.test(file.path)
        ? {
            ...file,
            contents: String(file.contents).replace(LOCAL_ROBOT, CDN_ROBOT),
          }
        : file,
    );
}

/** `base` with `extra`'s files added, replacing those at the same path. */
function overlay(
  base: ProjectFileInput[],
  extra: ProjectFileInput[],
): ProjectFileInput[] {
  const replaced = new Set(extra.map((file) => file.path));
  return [...base.filter((file) => !replaced.has(file.path)), ...extra];
}

function createProjectPackageJson(
  appName: string,
  language: Language,
  source: ProjectPackageSource,
  nativeAlpha = false,
  blocks = false,
): Record<string, unknown> {
  const packageSpec = (name: string) =>
    source.getPackageInstallSpec(name) ?? VERSION;
  return {
    name: appName,
    version: '0.1.0',
    private: true,
    type: 'module',
    scripts: {
      dev: 'iwsdk dev restart --open --foreground',
      'dev:runtime': 'vite',
      'dev:down': 'iwsdk dev down',
      'dev:status': 'iwsdk dev status',
      'reference:status': 'iwsdk reference status',
      ...(language === 'ts' ? { typecheck: 'tsc --noEmit' } : {}),
      build: 'vite build',
      ...(nativeAlpha ? { 'build:metavr': BUILD_METAVR_SCRIPT } : {}),
      preview: 'vite preview',
    },
    dependencies: {
      '@iwsdk/core': packageSpec('@iwsdk/core'),
      // Declared so Vite resolve.dedupe / optimizeDeps.include can resolve from
      // the app root under pnpm (transitive-only installs break `vite build`).
      '@pmndrs/uikit': '^1.0.74',
      '@pmndrs/uikit-horizon': '^1.0.74',
      '@pmndrs/uikit-lucide': '^1.0.74',
      three: 'npm:perf3@0.187.4',
    },
    devDependencies: {
      ...(blocks ? { '@iwsdk/blocks': packageSpec('@iwsdk/blocks') } : {}),
      '@iwsdk/reference': packageSpec('@iwsdk/reference'),
      '@iwsdk/cli': packageSpec('@iwsdk/cli'),
      '@iwsdk/vite-plugin-dev': packageSpec('@iwsdk/vite-plugin-dev'),
      ...(nativeAlpha
        ? { '@iwer/native-metavr': IWER_NATIVE_ALPHA_VERSION }
        : {}),
      '@meta-quest/metavr': '^1.8.1',
      ...(language === 'ts'
        ? { '@types/three': '^0.187.0', typescript: '^5.5.0' }
        : {}),
      vite: '^7.1.4',
    },
    overrides: {
      sharp: '0.35.5',
      three: 'npm:perf3@0.187.4',
    },
    engines: {
      node: '>=20.19.0 <21.0.0-0 || >=22.12.0 <23.0.0-0 || >=24.0.0',
    },
  };
}

async function readDirectoryFiles(
  root: string,
  relative = '',
): Promise<ProjectFileInput[]> {
  const directory = path.join(root, relative);
  const entries = await readdir(directory, { withFileTypes: true });
  const files: ProjectFileInput[] = [];
  for (const entry of entries.sort((left, right) =>
    left.name.localeCompare(right.name),
  )) {
    const childRelative = path.posix.join(relative, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await readDirectoryFiles(root, childRelative)));
      continue;
    }
    if (!entry.isFile()) {
      throw new Error(`Template entry is not a regular file: ${childRelative}`);
    }
    const outputPath = templateOutputPath(childRelative);
    const contents = await readFile(path.join(root, childRelative));
    files.push({
      path: outputPath,
      contents: isTextTemplate(outputPath)
        ? contents.toString('utf8')
        : contents,
    });
  }
  return files;
}

function templateOutputPath(relativePath: string): string {
  if (relativePath === 'gitignore.template') {
    return '.gitignore';
  }
  if (relativePath === 'nvmrc.template') {
    return '.nvmrc';
  }
  if (relativePath === 'aiignore.template') {
    return '.aiignore';
  }
  return relativePath;
}

function isTextTemplate(filePath: string): boolean {
  return !/\.(mp3|png|glb)$/.test(filePath);
}

/** Rendered agent guidance next to the packaged templates. */
export function resolvePackagedGuidanceRoot(): string {
  return path.join(resolvePackagedTemplateRoot(), '..', 'guidance');
}

function resolvePackagedTemplateRoot(): string {
  const adjacent = fileURLToPath(new URL('./template/', import.meta.url));
  if (existsSync(adjacent)) {
    return adjacent;
  }
  const source = fileURLToPath(new URL('../template/', import.meta.url));
  if (existsSync(path.join(source, 'common-js'))) {
    return source;
  }
  const builtFromSource = fileURLToPath(
    new URL('../dist/template/', import.meta.url),
  );
  if (existsSync(builtFromSource)) {
    return builtFromSource;
  }
  throw new Error(
    'The @iwsdk/create package is missing its packaged starter templates.',
  );
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
