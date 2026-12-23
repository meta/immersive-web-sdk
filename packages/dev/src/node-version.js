/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The preview's one Node check (the bin runs it before loading anything else, so it imports nothing). The Node
 * runtime loads a native addon that links V8 directly, built for Node 24 only.
 */
export const NODE_REQUIREMENT =
  'Node 24 (the Node runtime loads a native addon built for Node 24 only)';

/** The error text for this Node, or null on Node 24. */
export function nodeVersionProblem(version = process.versions.node) {
  if (Number(version.split('.')[0]) === 24) {
    return null;
  }
  return `The IWSDK preview needs ${NODE_REQUIREMENT}; this is Node ${version}. Install Node 24 and run it again, for example: \`nvm install 24 && nvm use 24\` (or \`fnm use 24\`, \`volta install node@24\`).`;
}
