/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const packageRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const templateRoot = path.join(packageRoot, 'template');
const outputRoot = path.join(packageRoot, 'dist', 'template');
const guidanceOutputRoot = path.join(packageRoot, 'dist', 'guidance');

await rm(outputRoot, { recursive: true, force: true });
await rm(guidanceOutputRoot, { recursive: true, force: true });
await mkdir(outputRoot, { recursive: true });
await cp(path.join(templateRoot, 'common'), path.join(outputRoot, 'common'), {
  recursive: true,
});
await cp(path.join(templateRoot, 'scenes'), path.join(outputRoot, 'scenes'), {
  recursive: true,
});
await copyNativeInputProfiles(path.join(outputRoot, 'native'));
// Agent guidance is rendered from @iwsdk/core's sources, so a new app gets the
// same stamped files that `iwsdk agents sync` installs from @iwsdk/core.
execFileSync(
  process.execPath,
  [
    path.join(packageRoot, '..', 'core', 'scripts', 'build-agent-guidance.mjs'),
    guidanceOutputRoot,
  ],
  { stdio: 'inherit' },
);
await emitJavaScriptTemplate(
  path.join(templateRoot, 'common'),
  path.join(outputRoot, 'common-js'),
);
// --template studio: its manifest, scenes and title node as they are; its files (and the --title files) in TS
// and JS, like the common source.
await cp(path.join(templateRoot, 'studio'), path.join(outputRoot, 'studio'), {
  recursive: true,
});
for (const files of ['studio/files', 'studio/title/files']) {
  await emitJavaScriptTemplate(
    path.join(templateRoot, files),
    path.join(outputRoot, `${files}-js`),
  );
}

/**
 * --metavr-native starters bundle their controller and hand models and their
 * stock model so the APK runs offline (src/native-alpha.ts
 * NATIVE_INPUT_PROFILES and NATIVE_STOCK_ASSETS; keep in sync).
 */
async function copyNativeInputProfiles(destinationRoot) {
  const assetsRoot = path.dirname(
    createRequire(import.meta.url).resolve(
      '@webxr-input-profiles/assets/package.json',
    ),
  );
  const profilesRoot = path.join(destinationRoot, 'public', 'input-profiles');
  for (const profileId of [
    'meta-quest-touch-plus',
    'meta-quest-touch-pro',
    'oculus-touch-v3',
    'generic-hand',
  ]) {
    await mkdir(path.join(profilesRoot, profileId), { recursive: true });
    for (const handedness of ['left', 'right']) {
      await cp(
        path.join(
          assetsRoot,
          'dist',
          'profiles',
          profileId,
          `${handedness}.glb`,
        ),
        path.join(profilesRoot, profileId, `${handedness}.glb`),
      );
    }
  }
  await cp(
    path.join(assetsRoot, 'LICENSE.md'),
    path.join(profilesRoot, 'LICENSE.md'),
  );
  // The starter's one stock model (src/assets.ts stockAssetUrl), served from
  // public/ in metavr builds through .env.metavr.
  const exampleAssetsRoot = path.join(packageRoot, '..', 'example-assets');
  const stockRoot = path.join(destinationRoot, 'public', 'example-assets');
  await cp(
    path.join(exampleAssetsRoot, 'assets', 'robot'),
    path.join(stockRoot, 'robot'),
    { recursive: true },
  );
  await cp(
    path.join(exampleAssetsRoot, 'LICENSE'),
    path.join(stockRoot, 'LICENSE'),
  );
}

async function emitJavaScriptTemplate(
  sourceRoot,
  destinationRoot,
  relative = '',
) {
  const sourceDirectory = path.join(sourceRoot, relative);
  const entries = await readdir(sourceDirectory, { withFileTypes: true });
  for (const entry of entries) {
    const childRelative = path.join(relative, entry.name);
    if (entry.isDirectory()) {
      await emitJavaScriptTemplate(sourceRoot, destinationRoot, childRelative);
      continue;
    }
    if (!entry.isFile()) {
      throw new Error(`Template entry is not a regular file: ${childRelative}`);
    }
    if (entry.name === 'tsconfig.json' || entry.name.endsWith('.d.ts')) {
      continue;
    }
    const sourcePath = path.join(sourceRoot, childRelative);
    const isTypeScript = entry.name.endsWith('.ts');
    const outputRelative = isTypeScript
      ? childRelative.slice(0, -3) + '.js'
      : childRelative;
    const outputPath = path.join(destinationRoot, outputRelative);
    await mkdir(path.dirname(outputPath), { recursive: true });
    if (isTypeScript) {
      const source = await readFile(sourcePath, 'utf8');
      const result = ts.transpileModule(source, {
        compilerOptions: {
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ES2021,
          importsNotUsedAsValues: ts.ImportsNotUsedAsValues.Remove,
        },
        fileName: childRelative,
        reportDiagnostics: true,
      });
      const errors = (result.diagnostics ?? []).filter(
        (diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error,
      );
      if (errors.length > 0) {
        throw new Error(
          `Failed to transpile starter template ${childRelative}: ${errors
            .map((diagnostic) =>
              ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'),
            )
            .join('; ')}`,
        );
      }
      await writeFile(outputPath, result.outputText, 'utf8');
      continue;
    }
    if (entry.name === 'index.html') {
      const source = await readFile(sourcePath, 'utf8');
      await writeFile(
        outputPath,
        source.replace('/src/index.ts', '/src/index.js'),
        'utf8',
      );
      continue;
    }
    await cp(sourcePath, outputPath);
  }
}
