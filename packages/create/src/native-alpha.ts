/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ExperienceTarget } from './types.js';

/**
 * Alpha: `--metavr-native` (or IWSDK_CREATE_METAVR_NATIVE=1) adds the native
 * Quest build to a new VR or AR project. `npm run build:metavr` builds with Vite in
 * the `metavr` mode (the dev plugin then leaves the IWER emulator out) and packs
 * dist/ into dist-metavr/<appName>.apk with @iwer/native-metavr, which runs the
 * app without a browser. Off by default while it is an alpha.
 */
export const NATIVE_ALPHA_FLAG = '--metavr-native';
export const NATIVE_ALPHA_ENV = 'IWSDK_CREATE_METAVR_NATIVE';

/** Pinned exactly: experimental releases may change commands and config keys. */
export const IWER_NATIVE_ALPHA_VERSION = '2.11.0';

export const BUILD_METAVR_SCRIPT =
  'vite build --mode metavr && iwer-native pack';

export const NATIVE_ALPHA_GITIGNORE =
  '\n# Native Quest builds (npm run build:metavr)\ndist-metavr/\n';

export function nativeAlphaRequested(
  args: readonly string[],
  env: Record<string, string | undefined> = process.env,
): boolean {
  return (
    args.includes(NATIVE_ALPHA_FLAG) ||
    env[NATIVE_ALPHA_ENV] === '1' ||
    env[NATIVE_ALPHA_ENV] === 'true'
  );
}

/**
 * The native runtime runs immersive sessions only: immersive-vr, and
 * immersive-ar over passthrough, which pack declares from world.xr.mode "ar".
 * It has no 2D page, so the Desktop 3D starting point cannot be packed.
 */
export function validateNativeAlphaTarget(target: ExperienceTarget): void {
  if (target !== 'vr' && target !== 'ar') {
    throw new Error(
      `${NATIVE_ALPHA_FLAG} is available for --target vr or ar only (the @iwer/native-metavr alpha runs immersive sessions, with no 2D page; got ${target}).`,
    );
  }
}

// aapt2 rejects package segments that are Java keywords or literals.
const JAVA_KEYWORDS = new Set(
  'abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while true false null _'.split(
    ' ',
  ),
);

/** Android application id from the project name: com.example.<name>, which the packer flags as a placeholder. */
export function nativePackageId(appName: string): string {
  let segment = appName
    .replace(/^@[^/]+\//, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!/^[a-z]/.test(segment)) {
    segment = `app${segment ? `_${segment}` : ''}`;
  }
  if (JAVA_KEYWORDS.has(segment)) {
    segment = `${segment}_app`;
  }
  return `com.example.${segment}`;
}

/**
 * Origins the starter fetches from at run time. The native runtime refuses
 * every origin outside native.network.allow, and a non-empty list adds the
 * INTERNET permission. A new native starter needs none: its controller and
 * hand models (NATIVE_INPUT_PROFILES) and its robot ship in public/, so the
 * APK is offline.
 */
export const NATIVE_ALPHA_NETWORK_ALLOW: readonly string[] = [];

/**
 * Origin of the WebXR input-profile models (@iwsdk/xr-input
 * DEFAULT_PROFILES_PATH), for projects that load them from the CDN.
 */
export const INPUT_PROFILES_CDN_ORIGIN = 'https://cdn.jsdelivr.net';

/**
 * Controller and hand models a native starter bundles under public/, from
 * @webxr-input-profiles/assets: Touch Plus (Quest 3 and 3S), Touch Pro (pairs
 * with a Quest 3) and Quest 2 Touch, plus the generic hand model.
 * `world.input.profilesPath` points at them; any other model still loads from
 * the CDN when allowed. Keep in sync with scripts/build-template.mjs.
 */
export const NATIVE_INPUT_PROFILES = {
  profilesPath: './input-profiles',
  directory: 'public/input-profiles',
  profileIds: [
    'meta-quest-touch-plus',
    'meta-quest-touch-pro',
    'oculus-touch-v3',
    'generic-hand',
  ],
} as const;

/** The `native` section of iwsdk.config.json (validated by @iwer/native-metavr). */
export function createNativeTargetSection(appName: string): {
  packageId: string;
  appName: string;
  network: { allow: string[] };
} {
  return {
    packageId: nativePackageId(appName),
    appName: appName.replace(/^@[^/]+\//, ''),
    network: { allow: [...NATIVE_ALPHA_NETWORK_ALLOW] },
  };
}
