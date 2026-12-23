/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Runs before `npm publish` or `changeset publish` in this folder. The preview is published only by hand, from a packed
 * and tested tarball (which does not run this script), after the packages its apps need: @iwsdk/runtime-node,
 * @iwer/native-node and @iwer/angle-*.
 */
console.error(
  '@iwsdk/dev is a preview and is not released with the other packages. Publish its tested tarball by hand: npm publish <tarball> --tag next',
);
process.exit(1);
