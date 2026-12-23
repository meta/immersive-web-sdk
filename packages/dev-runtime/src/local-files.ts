/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { AssetManager } from '@iwsdk/core';

/**
 * The page of the Node runtime loads only from the dev server. The dev server has copies of the files the SDK loads
 * from a CDN by default (the Draco and KTX2 decoders, the default controller and hand models) and lists them here:
 * a pattern for the CDN URL, and the path of the copy. Every SDK loader shares one LoadingManager, so one URL
 * modifier covers them all. In a browser the list is not set, and nothing changes.
 */
export function useLocalFiles(
  files: ReadonlyArray<readonly [pattern: string, path: string]>,
): void {
  const local = files.map(([pattern, path]) => ({
    pattern: new RegExp(pattern),
    path,
  }));
  const init = AssetManager.init;
  AssetManager.init = function (this: typeof AssetManager, ...args) {
    init.apply(this, args);
    this.loadingManager.setURLModifier(
      (url) => local.find(({ pattern }) => pattern.test(url))?.path ?? url,
    );
  };
}
