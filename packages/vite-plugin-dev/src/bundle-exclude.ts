/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * `iwsdkDev({ bundle: { exclude } })`: remove whole IWSDK features from a
 * build. `@iwsdk/core` loads each optional feature through one module in
 * `dist/init/features/` (see core's `init/features/loaders.ts`); an excluded
 * feature's module is replaced with a stub, so none of its systems or
 * dependencies are bundled. Three checks keep the result honest:
 *
 * - the project manifest must not enable an excluded feature,
 * - scene files must not use an excluded feature's components,
 * - after tree-shaking, no excluded feature code may remain in the bundle
 *   (for example because app code imports `PanelUISystem`).
 */

import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

/** Optional IWSDK features. Mirrors `FEATURE_NAMES` in core. */
export const IWSDK_FEATURES = [
  'audio',
  'camera',
  'environmentRaycast',
  'gaze',
  'grabbing',
  'layers',
  'locomotion',
  'physics',
  'sceneUnderstanding',
  'spatialUI',
] as const;

export type IwsdkFeatureName = (typeof IWSDK_FEATURES)[number];

/** Core feature module file (in `dist/init/features/`) for each feature. */
export const FEATURE_MODULE_FILES: Record<IwsdkFeatureName, string> = {
  audio: 'audio.js',
  camera: 'camera.js',
  environmentRaycast: 'environment-raycast.js',
  gaze: 'gaze.js',
  grabbing: 'grabbing.js',
  layers: 'layers.js',
  locomotion: 'locomotion.js',
  physics: 'physics.js',
  sceneUnderstanding: 'scene-understanding.js',
  spatialUI: 'spatial-ui.js',
};

interface FeatureFootprint {
  /** Core `dist/` directory holding the feature's systems. */
  coreDirectory: string;
  /**
   * Component definitions inside `coreDirectory`. These stay registered so
   * scenes and the editor can name every built-in component; they are small
   * and carry no feature logic.
   */
  componentFiles: readonly string[];
  /** Packages used only by this feature. */
  packages: readonly string[];
  /** Built-in component names (as written in scene files). */
  components: readonly string[];
}

const FEATURE_FOOTPRINTS: Record<IwsdkFeatureName, FeatureFootprint> = {
  audio: {
    coreDirectory: 'audio',
    componentFiles: ['audio.js'],
    packages: [],
    components: ['AudioSource'],
  },
  camera: {
    coreDirectory: 'camera',
    componentFiles: ['camera-source.js', 'types.js'],
    packages: [],
    components: ['CameraSource'],
  },
  environmentRaycast: {
    coreDirectory: 'environment-raycast',
    componentFiles: ['raycast-target.js'],
    packages: [],
    components: ['EnvironmentRaycastTarget'],
  },
  gaze: {
    coreDirectory: 'gaze',
    componentFiles: [],
    packages: [],
    components: [],
  },
  grabbing: {
    coreDirectory: 'grab',
    componentFiles: [
      'distance-grabbable.js',
      'grabbed.js',
      'handles.js',
      'one-hand-grabbable.js',
      'two-hands-grabbable.js',
      'grab-warnings.js',
    ],
    packages: [],
    components: [
      'DistanceGrabbable',
      'Grabbed',
      'Handle',
      'OneHandGrabbable',
      'TwoHandsGrabbable',
    ],
  },
  layers: {
    coreDirectory: 'layers',
    componentFiles: [
      'xr-cylinder-layer.js',
      'xr-layer-state.js',
      'xr-quad-layer.js',
    ],
    packages: [],
    components: ['XRCylinderLayer', 'XRLayerState', 'XRQuadLayer'],
  },
  locomotion: {
    coreDirectory: 'locomotion',
    componentFiles: ['locomotion-environment.js'],
    packages: [],
    components: ['LocomotionEnvironment'],
  },
  physics: {
    coreDirectory: 'physics',
    componentFiles: [
      'physicsBody.js',
      'physicsManipulation.js',
      'physicsShape.js',
    ],
    packages: ['@babylonjs/havok'],
    components: ['PhysicsBody', 'PhysicsManipulation', 'PhysicsShape'],
  },
  sceneUnderstanding: {
    coreDirectory: 'scene-understanding',
    componentFiles: ['anchor.js', 'mesh.js', 'plane.js'],
    packages: [],
    components: ['XRAnchor', 'XRMesh', 'XRPlane'],
  },
  spatialUI: {
    coreDirectory: 'ui',
    componentFiles: [
      'follow-component.js',
      'panel-components.js',
      'screenspace-component.js',
    ],
    packages: [
      '@drawcall/uikitml',
      '@pmndrs/msdfonts',
      '@pmndrs/uikit',
      '@pmndrs/uikit-horizon',
      '@pmndrs/uikit-lucide',
      'yoga-layout',
    ],
    components: ['Follower', 'PanelDocument', 'PanelUI', 'ScreenSpace'],
  },
};

const SCENE_COMPONENT_PREFIX = 'com.iwsdk.components.';

function normalizeId(id: string): string {
  return id.split('?')[0].replace(/\\/g, '/');
}

/** Validate `bundle.exclude`, suggesting the right name for near misses. */
export function resolveExcludedFeatures(
  configured: readonly string[] | undefined,
): ReadonlySet<IwsdkFeatureName> {
  const result = new Set<IwsdkFeatureName>();
  for (const name of configured ?? []) {
    if (!(IWSDK_FEATURES as readonly string[]).includes(name)) {
      const normalized = name.replace(/[-_\s]/g, '').toLowerCase();
      const suggestion =
        IWSDK_FEATURES.find(
          (feature) => feature.toLowerCase() === normalized,
        ) ?? (normalized === 'ui' ? 'spatialUI' : undefined);
      throw new Error(
        `[IWSDK] iwsdkDev().bundle.exclude contains unknown feature "${name}"` +
          (suggestion ? ` (did you mean "${suggestion}"?)` : '') +
          `. Features: ${IWSDK_FEATURES.join(', ')}.`,
      );
    }
    result.add(name as IwsdkFeatureName);
  }
  return result;
}

export interface ManifestWorldFeatures {
  world?: {
    xr?: unknown;
    features?: object;
  };
}

/** Manifest settings that turn on each feature, for the conflict message. */
export function enabledManifestSettings(
  manifest: ManifestWorldFeatures,
): Partial<Record<IwsdkFeatureName, string>> {
  const settings: Partial<Record<IwsdkFeatureName, string>> = {};
  const features = (manifest.world?.features ?? {}) as Record<string, unknown>;
  const isOn = (value: unknown) =>
    value === true || (typeof value === 'object' && value !== null);
  for (const name of [
    'camera',
    'environmentRaycast',
    'grabbing',
    'locomotion',
    'physics',
    'sceneUnderstanding',
    'spatialUI',
  ] as const) {
    if (isOn(features[name])) {
      settings[name] = `world.features.${name}`;
    }
  }
  const xr = manifest.world?.xr;
  const xrFeatures =
    typeof xr === 'object' && xr !== null
      ? ((xr as { features?: Record<string, unknown> }).features ?? {})
      : {};
  if (isOn(xrFeatures.layers)) {
    settings.layers = 'world.xr.features.layers';
  }
  for (const key of ['gazeTracking', 'eyeTracking']) {
    if (isOn(xrFeatures[key])) {
      settings.gaze = `world.xr.features.${key}`;
    }
  }
  return settings;
}

/** Reject a manifest that enables a feature the build excludes. */
export function assertExcludedFeaturesDisabled(
  manifest: ManifestWorldFeatures,
  excluded: ReadonlySet<IwsdkFeatureName>,
): void {
  const settings = enabledManifestSettings(manifest);
  const conflicts = [...excluded]
    .filter((name) => settings[name] != null)
    .map((name) => `"${name}" (${settings[name]} in iwsdk.config.json)`);
  if (conflicts.length > 0) {
    throw new Error(
      `[IWSDK] iwsdkDev().bundle.exclude removes ${conflicts.join(', ')}, ` +
        `but the project enables ${conflicts.length === 1 ? 'it' : 'them'}. ` +
        'Turn each one off in iwsdk.config.json (set it to false or delete ' +
        'it), or remove it from bundle.exclude.',
    );
  }
}

function collectComponentNames(value: unknown, result: Set<string>): void {
  if (Array.isArray(value)) {
    for (const entry of value) {
      collectComponentNames(entry, result);
    }
    return;
  }
  if (value == null || typeof value !== 'object') {
    return;
  }
  for (const [key, entry] of Object.entries(value)) {
    if (
      key === 'components' &&
      entry != null &&
      typeof entry === 'object' &&
      !Array.isArray(entry)
    ) {
      for (const name of Object.keys(entry)) {
        result.add(
          name.startsWith(SCENE_COMPONENT_PREFIX)
            ? name.slice(SCENE_COMPONENT_PREFIX.length)
            : name,
        );
      }
    }
    collectComponentNames(entry, result);
  }
}

async function collectSceneFiles(directory: string): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return [];
    }
    throw error;
  }
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const entryPath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        return collectSceneFiles(entryPath);
      }
      return entry.isFile() && entry.name.endsWith('.iwsdk.scene.json')
        ? [entryPath]
        : [];
    }),
  );
  return nested.flat();
}

export interface SceneFeatureUsage {
  /** Scene file, relative to the project root. */
  file: string;
  feature: IwsdkFeatureName;
  components: string[];
}

/**
 * Which of `features` each scene uses, by built-in component name. Reads the
 * project scene and every `*.iwsdk.scene.json` under `public/`.
 */
export async function findSceneFeatureUsage(
  sceneFiles: readonly string[],
  publicDirectory: string | undefined,
  projectRoot: string,
  features: Iterable<IwsdkFeatureName>,
): Promise<SceneFeatureUsage[]> {
  const wanted = [...features];
  if (wanted.length === 0) {
    return [];
  }
  const files = new Set(sceneFiles.map((file) => path.resolve(file)));
  if (publicDirectory) {
    for (const file of await collectSceneFiles(publicDirectory)) {
      files.add(path.resolve(file));
    }
  }
  const usage: SceneFeatureUsage[] = [];
  for (const file of [...files].sort()) {
    let document: unknown;
    try {
      document = JSON.parse(await readFile(file, 'utf8'));
    } catch {
      // Scene validation reports unreadable scenes with a precise message.
      continue;
    }
    const names = new Set<string>();
    collectComponentNames(document, names);
    for (const feature of wanted) {
      const components = FEATURE_FOOTPRINTS[feature].components.filter((name) =>
        names.has(name),
      );
      if (components.length > 0) {
        usage.push({
          file: path.relative(projectRoot, file),
          feature,
          components,
        });
      }
    }
  }
  return usage;
}

/**
 * Reject scene files that use an excluded feature's components: the scene
 * would load, but those components would do nothing.
 */
export async function assertScenesAvoidExcludedFeatures(
  sceneFiles: readonly string[],
  publicDirectory: string | undefined,
  projectRoot: string,
  excluded: ReadonlySet<IwsdkFeatureName>,
): Promise<void> {
  const usage = await findSceneFeatureUsage(
    sceneFiles,
    publicDirectory,
    projectRoot,
    excluded,
  );
  if (usage.length > 0) {
    const problems = usage.map(
      ({ file, feature, components }) =>
        `${file} uses ${components.join(', ')} from "${feature}"`,
    );
    throw new Error(
      `[IWSDK] iwsdkDev().bundle.exclude removes features that scenes still ` +
        `use:\n  - ${problems.join('\n  - ')}\nRemove those components from ` +
        'the scenes or remove the features from bundle.exclude.',
    );
  }
}

const FEATURE_LOADERS_MODULE = /\/init\/features\/loaders\.js$/;

/**
 * Rewrite core's feature loader table so each excluded feature resolves to a
 * module without `install` instead of importing its real module. Returns
 * null for any other module.
 */
export function rewriteFeatureLoaders(
  code: string,
  id: string,
  excluded: ReadonlySet<IwsdkFeatureName>,
): string | null {
  if (excluded.size === 0 || !FEATURE_LOADERS_MODULE.test(normalizeId(id))) {
    return null;
  }
  let rewritten = code;
  for (const feature of excluded) {
    const file = FEATURE_MODULE_FILES[feature].replace('.', '\\.');
    const pattern = new RegExp(`import\\((['"])\\./${file}\\1\\)`);
    if (!pattern.test(rewritten)) {
      throw new Error(
        `[IWSDK] @iwsdk/core no longer loads the "${feature}" feature from ` +
          `./${FEATURE_MODULE_FILES[feature]}; update rewriteFeatureLoaders.`,
      );
    }
    rewritten = rewritten.replace(
      pattern,
      // An excluded feature: no install(), so World.create skips it.
      'Promise.resolve({})',
    );
  }
  return rewritten;
}

/**
 * The feature (among `features`) whose systems or feature-only packages a
 * bundled module belongs to, if any. Component definitions belong to none.
 */
export function featureOfModule(
  moduleId: string,
  features: Iterable<IwsdkFeatureName>,
): IwsdkFeatureName | undefined {
  const id = normalizeId(moduleId);
  for (const feature of features) {
    const footprint = FEATURE_FOOTPRINTS[feature];
    const core = id.match(/\/(?:@iwsdk\/core|packages\/core)\/dist\/(.+)$/);
    if (core) {
      const [directory, ...rest] = core[1].split('/');
      if (
        directory === footprint.coreDirectory &&
        !footprint.componentFiles.includes(rest.join('/'))
      ) {
        return feature;
      }
      continue;
    }
    if (
      footprint.packages.some((name) => id.includes(`/node_modules/${name}/`))
    ) {
      return feature;
    }
  }
  return undefined;
}

/** Minimal ESTree shape read by {@link collectFeatureComponentImports}. */
interface ImportNode {
  type: string;
  source?: { value?: unknown };
  specifiers?: Array<{
    type: string;
    imported?: { name?: string; value?: string };
  }>;
}

/**
 * Names an app module imports from `@iwsdk/core`. Reads value imports only
 * (TypeScript type imports are gone by the time the plugin sees the code).
 */
export function collectCoreImports(program: {
  body: readonly ImportNode[];
}): string[] {
  const names: string[] = [];
  for (const node of program.body) {
    if (
      node.type !== 'ImportDeclaration' ||
      node.source?.value !== '@iwsdk/core'
    ) {
      continue;
    }
    for (const specifier of node.specifiers ?? []) {
      const name =
        specifier.type === 'ImportSpecifier'
          ? (specifier.imported?.name ?? specifier.imported?.value)
          : undefined;
      if (name) {
        names.push(name);
      }
    }
  }
  return names;
}

/**
 * Which feature components are among `names`, by feature. Component
 * definitions are always bundled, so this is how a build sees an app that
 * adds, say, `AudioSource` in code rather than in a scene.
 */
export function featureComponents(
  names: readonly string[],
): Map<IwsdkFeatureName, string[]> {
  const result = new Map<IwsdkFeatureName, string[]>();
  for (const name of names) {
    for (const feature of IWSDK_FEATURES) {
      if (FEATURE_FOOTPRINTS[feature].components.includes(name)) {
        result.set(feature, [...(result.get(feature) ?? []), name]);
      }
    }
  }
  return result;
}

/** {@link featureComponents} of an app module's `@iwsdk/core` imports. */
export function collectFeatureComponentImports(program: {
  body: readonly ImportNode[];
}): Map<IwsdkFeatureName, string[]> {
  return featureComponents(collectCoreImports(program));
}

/** App files and the names each imports from `@iwsdk/core`. */
export type AppCoreImports = ReadonlyMap<string, readonly string[]>;

/** Describe app imports of excluded features' components, or return null. */
export function describeExcludedComponentImports(
  imports: AppCoreImports,
  excluded: ReadonlySet<IwsdkFeatureName>,
  root: string,
): string | null {
  const lines: string[] = [];
  for (const [file, imported] of [...imports].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    for (const [feature, names] of featureComponents(imported)) {
      if (excluded.has(feature)) {
        lines.push(
          `  - ${shortName(file, root)} imports ${names.join(', ')} from "${feature}"`,
        );
      }
    }
  }
  return lines.length === 0
    ? null
    : '[IWSDK] iwsdkDev().bundle.exclude removes features whose components ' +
        `app code still uses (they would do nothing):\n${lines.join('\n')}\n` +
        'Remove those imports or remove the features from bundle.exclude.';
}

/** The parts of Rollup's plugin context the leak check reads. */
export interface ModuleGraph {
  getModuleInfo(id: string): {
    importers: readonly string[];
    dynamicImporters: readonly string[];
    /** Names the module exports (Rollup fills this in after parsing). */
    exports?: readonly string[] | null;
  } | null;
}

/**
 * Explain why feature modules are bundled: the app file that imports one of
 * their exports from `@iwsdk/core`, or else the shortest importer chain from
 * an app file (every app file imports the barrel, so a chain alone can name
 * the wrong one).
 */
export function explainBundledModules(
  ids: readonly string[],
  graph: ModuleGraph,
  imports: AppCoreImports,
  root: string,
): string {
  for (const id of ids) {
    const exported = new Set(graph.getModuleInfo(id)?.exports ?? []);
    for (const [file, names] of [...imports].sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      const used = names.filter((name) => exported.has(name));
      if (used.length > 0) {
        return `${shortName(file, root)} imports ${used.join(', ')}`;
      }
    }
  }
  // Start from an IWSDK module when there is one: its chain shows which
  // IWSDK export the app reached, rather than a file deep in a dependency.
  const representative =
    ids.find((id) =>
      /\/(?:@iwsdk\/core|packages\/core)\/dist\//.test(normalizeId(id)),
    ) ?? ids[0];
  return `via ${appImportChain(graph, representative)
    .map((id) => shortName(id, root))
    .join(' → ')}`;
}

/** Shortest importer chain from an app module (outside node_modules) to `id`. */
export function appImportChain(graph: ModuleGraph, id: string): string[] {
  const previous = new Map<string, string | null>([[id, null]]);
  const queue = [id];
  while (queue.length > 0) {
    const current = queue.shift()!;
    const normalized = normalizeId(current);
    if (
      current !== id &&
      !current.startsWith('\0') &&
      !normalized.includes('/node_modules/') &&
      !/\/packages\/[^/]+\/dist\//.test(normalized)
    ) {
      const chain = [current];
      let step = previous.get(current);
      while (step != null) {
        chain.push(step);
        step = previous.get(step);
      }
      return chain;
    }
    const info = graph.getModuleInfo(current);
    for (const importer of [
      ...(info?.importers ?? []),
      ...(info?.dynamicImporters ?? []),
    ]) {
      if (!previous.has(importer)) {
        previous.set(importer, current);
        queue.push(importer);
      }
    }
  }
  return [id];
}

export function shortName(id: string, root: string): string {
  const normalized = normalizeId(id);
  const nodeModules = normalized.lastIndexOf('/node_modules/');
  if (nodeModules >= 0) {
    return normalized.slice(nodeModules + '/node_modules/'.length);
  }
  const core = normalized.match(/\/packages\/core\/(dist\/.+)$/);
  if (core) {
    return `@iwsdk/core/${core[1]}`;
  }
  return path.relative(root, normalized) || normalized;
}

/**
 * Describe excluded-feature code that survived tree-shaking, or return null.
 * `modules` maps each bundled module id to its rendered length.
 */
export function describeExcludedFeatureLeaks(
  modules: Iterable<[string, number]>,
  graph: ModuleGraph,
  excluded: ReadonlySet<IwsdkFeatureName>,
  root: string,
  imports: AppCoreImports = new Map(),
): string | null {
  const leaks = new Map<IwsdkFeatureName, string[]>();
  for (const [id, renderedLength] of modules) {
    if (renderedLength === 0) {
      continue;
    }
    const feature = featureOfModule(id, excluded);
    if (feature) {
      leaks.set(feature, [...(leaks.get(feature) ?? []), id]);
    }
  }
  if (leaks.size === 0) {
    return null;
  }
  const lines = [...leaks].map(
    ([feature, ids]) =>
      `  - "${feature}": ${ids.length} module(s) still bundled; ` +
      explainBundledModules(ids, graph, imports, root),
  );
  return (
    '[IWSDK] iwsdkDev().bundle.exclude removes features that app code still ' +
    `imports:\n${lines.join('\n')}\n` +
    'Remove those imports, or remove the features from bundle.exclude.'
  );
}

/** Whether `public/` contains `.uikitml` files (unused when UI is excluded). */
export async function hasUIKitMLFiles(
  directory: string | undefined,
): Promise<boolean> {
  if (!directory) {
    return false;
  }
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch {
    return false;
  }
  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isFile() && entry.name.endsWith('.uikitml')) {
      return true;
    }
    if (entry.isDirectory() && (await hasUIKitMLFiles(entryPath))) {
      return true;
    }
  }
  return false;
}
