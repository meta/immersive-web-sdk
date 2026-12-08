/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Blocks publish small test hooks on `globalThis.__iwsdkBlocks` so a game can
 * be verified from the page console, `iwsdk browser run` or a test without
 * simulating input: `__iwsdkBlocks.game.start()`, `__iwsdkBlocks.score()`.
 */
export function exposeDebug(name: string, value: unknown): void {
  const root = globalThis as { __iwsdkBlocks?: Record<string, unknown> };
  root.__iwsdkBlocks ??= {};
  root.__iwsdkBlocks[name] = value;
}
