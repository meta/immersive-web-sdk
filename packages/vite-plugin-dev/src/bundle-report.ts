/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Production bundle report: what each optional IWSDK feature costs, whether
 * the project uses it, and which features `bundle.exclude` could drop.
 * `npx @iwsdk/cli bundle report` runs a build with `IWSDK_BUNDLE_REPORT` set to a
 * file path and prints this report; every production build also prints a
 * one-line hint when a default-on feature downloads at startup unused.
 */

import { gzipSync } from 'node:zlib';
import {
  FEATURE_MODULE_FILES,
  IWSDK_FEATURES,
  enabledManifestSettings,
  explainBundledModules,
  featureComponents,
  featureOfModule,
  shortName,
  type AppCoreImports,
  type IwsdkFeatureName,
  type ManifestWorldFeatures,
  type ModuleGraph,
  type SceneFeatureUsage,
} from './bundle-exclude.js';

/** Environment variable naming the JSON file a build writes its report to. */
export const BUNDLE_REPORT_ENV = 'IWSDK_BUNDLE_REPORT';

/** Features `World.create` turns on unless the project turns them off. */
const DEFAULT_ON: readonly IwsdkFeatureName[] = ['audio', 'spatialUI'];

export interface FeatureReport {
  feature: IwsdkFeatureName;
  /**
   * `on`: downloads at startup. `off`: its chunk is built but never fetched.
   * `excluded`: not in the build.
   */
  status: 'on' | 'off' | 'excluded';
  /** Where it is turned on: an iwsdk.config.json setting or `default`. */
  enabledBy?: string;
  /** Gzipped size of the feature's own chunk (0 when excluded). */
  chunkGzipBytes: number;
  /** Evidence the project uses it. Empty means nothing was found. */
  usedBy: string[];
  /**
   * `exclude`: nothing uses it, so `bundle.exclude` can drop it.
   * `keep`: something uses it. `excluded`: already dropped.
   */
  recommendation: 'exclude' | 'keep' | 'excluded';
  /**
   * What excluding it saves: `startup` (bytes every visit downloads) or
   * `dist` (only build output size; the chunk never downloads anyway).
   */
  saves?: 'startup' | 'dist';
}

export interface BundleReport {
  version: 1;
  /** Gzipped JavaScript of the entry chunk. */
  entryGzipBytes: number;
  /**
   * Gzipped JavaScript every visit downloads before the first frame: the
   * entry, the world initializer and the chunks of features that are on.
   * Excludes assets (fonts, models) and chunks loaded later on demand.
   */
  startupGzipBytes: number;
  /** Gzipped JavaScript of every chunk in the build. */
  totalGzipBytes: number;
  features: FeatureReport[];
  /** Features `bundle.exclude` could add, with what each saves. */
  suggestedExclude: IwsdkFeatureName[];
  /** `bundle.exclude` with the suggestions merged in. */
  suggestedConfig: string | null;
}

/** The chunk fields the report reads. */
export interface ReportChunk {
  fileName: string;
  code: string;
  isEntry: boolean;
  /** Chunks this chunk imports statically. */
  imports: readonly string[];
  modules: Record<string, { renderedLength: number }>;
}

export interface BundleReportInput {
  chunks: readonly ReportChunk[];
  graph: ModuleGraph;
  root: string;
  manifest: ManifestWorldFeatures | null;
  excluded: ReadonlySet<IwsdkFeatureName>;
  sceneUsage: readonly SceneFeatureUsage[];
  coreImports: AppCoreImports;
  hasUIKitMLFiles: boolean;
}

function normalizeId(id: string | null): string {
  return (id ?? '').split('?')[0].replace(/\\/g, '/');
}

function chunkFeature(chunk: ReportChunk): IwsdkFeatureName | undefined {
  // Match on modules: Rollup gives a chunk no facade when it merges entries.
  const ids = Object.keys(chunk.modules).map(normalizeId);
  return IWSDK_FEATURES.find((feature) =>
    ids.some((id) =>
      id.endsWith(`/init/features/${FEATURE_MODULE_FILES[feature]}`),
    ),
  );
}

function holdsModule(chunk: ReportChunk, suffix: string): boolean {
  return Object.keys(chunk.modules).some((id) =>
    normalizeId(id).endsWith(suffix),
  );
}

/** Where the manifest (or the defaults) turn each feature on. */
function featureSwitches(
  manifest: ManifestWorldFeatures | null,
): Partial<Record<IwsdkFeatureName, string>> {
  const switches: Partial<Record<IwsdkFeatureName, string>> = manifest
    ? enabledManifestSettings(manifest)
    : {};
  const features = (manifest?.world?.features ?? {}) as Record<string, unknown>;
  for (const feature of DEFAULT_ON) {
    if (switches[feature] == null && features[feature] !== false) {
      switches[feature] = 'default';
    }
  }
  return switches;
}

export function buildBundleReport(input: BundleReportInput): BundleReport {
  const gzip = (code: string) => gzipSync(code).length;
  const featureChunks = new Map<IwsdkFeatureName, ReportChunk>();
  let entryGzipBytes = 0;
  let initializerGzipBytes = 0;
  let totalGzipBytes = 0;
  const byFile = new Map(input.chunks.map((chunk) => [chunk.fileName, chunk]));
  // Chunks every visit loads before the first frame: the entry, the world
  // initializer (World.create imports it), and what those import statically.
  const startup = new Set<ReportChunk>();
  const addStartup = (chunk: ReportChunk | undefined) => {
    if (chunk && !startup.has(chunk)) {
      startup.add(chunk);
      chunk.imports.forEach((file) => addStartup(byFile.get(file)));
    }
  };
  for (const chunk of input.chunks) {
    const size = gzip(chunk.code);
    totalGzipBytes += size;
    const feature = chunkFeature(chunk);
    if (feature) {
      featureChunks.set(feature, chunk);
    } else if (chunk.isEntry) {
      entryGzipBytes += size;
      addStartup(chunk);
    } else if (holdsModule(chunk, '/init/world-initializer.js')) {
      initializerGzipBytes += size;
      addStartup(chunk);
    }
  }

  // Feature systems in a startup chunk were pulled in statically by the app.
  // (Lazy chunks such as physics-runtime or a font load only on demand.)
  const startupModules = new Map<IwsdkFeatureName, string[]>();
  for (const chunk of startup) {
    for (const [id, info] of Object.entries(chunk.modules)) {
      const feature =
        info.renderedLength > 0
          ? featureOfModule(id, IWSDK_FEATURES)
          : undefined;
      if (feature) {
        startupModules.set(feature, [
          ...(startupModules.get(feature) ?? []),
          id,
        ]);
      }
    }
  }

  const switches = featureSwitches(input.manifest);
  let startupGzipBytes = entryGzipBytes + initializerGzipBytes;
  const features = IWSDK_FEATURES.map((feature): FeatureReport => {
    const chunk = featureChunks.get(feature);
    const chunkGzipBytes = chunk ? gzip(chunk.code) : 0;
    const excluded = input.excluded.has(feature);
    const enabledBy = excluded ? undefined : switches[feature];
    const status = excluded ? 'excluded' : enabledBy ? 'on' : 'off';
    if (status === 'on') {
      startupGzipBytes += chunkGzipBytes;
    }
    const usedBy: string[] = [];
    if (enabledBy && enabledBy !== 'default') {
      usedBy.push(`turned on by ${enabledBy} in iwsdk.config.json`);
    }
    for (const usage of input.sceneUsage) {
      if (usage.feature === feature) {
        usedBy.push(`${usage.file} uses ${usage.components.join(', ')}`);
      }
    }
    for (const [file, imported] of input.coreImports) {
      const names = featureComponents(imported).get(feature);
      if (names) {
        usedBy.push(
          `${shortName(file, input.root)} imports ${names.join(', ')}`,
        );
      }
    }
    const bundledAtStartup = startupModules.get(feature);
    if (bundledAtStartup) {
      usedBy.push(
        'its code is in the startup bundle: ' +
          explainBundledModules(
            bundledAtStartup,
            input.graph,
            input.coreImports,
            input.root,
          ),
      );
    }
    if (feature === 'spatialUI' && input.hasUIKitMLFiles) {
      usedBy.push('public/ has .uikitml files');
    }
    const report: FeatureReport = {
      feature,
      status,
      ...(enabledBy ? { enabledBy } : {}),
      chunkGzipBytes,
      usedBy,
      recommendation: excluded
        ? 'excluded'
        : usedBy.length > 0
          ? 'keep'
          : 'exclude',
    };
    if (report.recommendation === 'exclude') {
      report.saves = status === 'on' ? 'startup' : 'dist';
    }
    return report;
  });

  const suggestedExclude = features
    .filter((feature) => feature.recommendation === 'exclude')
    .map((feature) => feature.feature);
  const merged = [...new Set([...input.excluded, ...suggestedExclude])].sort();
  return {
    version: 1,
    entryGzipBytes,
    startupGzipBytes,
    totalGzipBytes,
    features,
    suggestedExclude,
    suggestedConfig:
      suggestedExclude.length === 0
        ? null
        : `iwsdkDev({ bundle: { exclude: ${JSON.stringify(merged).replace(/,/g, ', ')} } })`,
  };
}

const kB = (bytes: number) => `${(bytes / 1024).toFixed(0)} KB`;

/** Below this, an unused default feature is not worth a warning per build. */
const HINT_MIN_GZIP_BYTES = 10 * 1024;

/**
 * One line for a production build when default-on features download at
 * startup, nothing uses them, and together they add at least 10 KB gzipped;
 * null otherwise.
 */
export function unusedStartupFeatureHint(report: BundleReport): string | null {
  const unused = report.features.filter(
    (feature) =>
      feature.recommendation === 'exclude' && feature.saves === 'startup',
  );
  if (unused.length === 0) {
    return null;
  }
  const bytes = unused.reduce(
    (sum, feature) => sum + feature.chunkGzipBytes,
    0,
  );
  if (bytes < HINT_MIN_GZIP_BYTES) {
    return null;
  }
  return (
    `[IWSDK] ${unused.map((feature) => feature.feature).join(' and ')} ` +
    `${unused.length === 1 ? 'is' : 'are'} on but nothing in the project ` +
    `uses ${unused.length === 1 ? 'it' : 'them'} (${kB(bytes)} gzipped at ` +
    `startup). Drop with ${report.suggestedConfig}, or run ` +
    '`npx @iwsdk/cli bundle report` for details.'
  );
}
