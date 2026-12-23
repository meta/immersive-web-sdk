/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Vitest global setup: the e2e suites need @iwer/native-node and skip themselves without it. Run once per
 * `vitest run`, this makes the skip loud. When the addon is expected (IWSDK_REQUIRE_NATIVE_NODE=1, or
 * IWSDK_NATIVE_NODE_PATH points at a build) and can't be used, the run fails; otherwise the reason is printed once
 * to stderr. Plain CI=1 doesn't require it: the unit test job has no addon build.
 */
export default async function setup(): Promise<void> {
  let reason: string | undefined;
  try {
    const { checkNodeRuntimeSupport } = await import('../dist/index.js');
    const support = await checkNodeRuntimeSupport();
    reason = support.supported ? undefined : support.reason;
  } catch (error) {
    reason = `dist/ isn't usable (npm run build): ${error instanceof Error ? error.message : String(error)}`;
  }
  if (reason == null) {
    return;
  }
  const expected =
    process.env.IWSDK_REQUIRE_NATIVE_NODE === '1'
      ? 'IWSDK_REQUIRE_NATIVE_NODE=1'
      : process.env.IWSDK_NATIVE_NODE_PATH
        ? `IWSDK_NATIVE_NODE_PATH=${process.env.IWSDK_NATIVE_NODE_PATH}`
        : null;
  if (expected) {
    throw new Error(
      `@iwsdk/runtime-node e2e: ${expected} expects the native addon, but the Node runtime is unavailable: ${reason}`,
    );
  }
  process.stderr.write(
    `\n@iwsdk/runtime-node: the Node runtime e2e suites are SKIPPED: ${reason}\n` +
      `  Set IWSDK_NATIVE_NODE_PATH=<immersive-web-emulation-runtime>/packages/native-node to run them; ` +
      `IWSDK_REQUIRE_NATIVE_NODE=1 makes a missing addon an error.\n\n`,
  );
}
