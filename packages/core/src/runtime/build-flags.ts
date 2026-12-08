/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Set to `false` by `@iwsdk/vite-plugin-dev` in production builds. A plain
 * identifier, unlike `import.meta.env`, folds to a constant, so the bundler
 * drops dev-only code such as the MCP runtime.
 */
declare const __IWSDK_DEV_TOOLS__: boolean | undefined;

/**
 * Whether development tooling (the MCP runtime, authoring warnings) should
 * run. Without the IWSDK Vite plugin this falls back to `import.meta.env.DEV`,
 * and to `true` where `import.meta.env` doesn't exist (Node, other bundlers).
 *
 * @internal
 */
export function devToolsEnabled(): boolean {
  return typeof __IWSDK_DEV_TOOLS__ !== 'undefined'
    ? __IWSDK_DEV_TOOLS__
    : !(import.meta as any).env || (import.meta as any).env.DEV !== false;
}
