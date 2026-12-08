/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import type { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import {
  EquirectangularReflectionMapping,
  LoadingManager,
  Texture,
} from '../../runtime/index.js';
import { CacheManager } from '../cache-manager.js';
import {
  DEFAULT_ASSET_LOAD_TIMEOUT_MS,
  loadCachedAsset,
} from './cached-asset-load.js';

/** HDR equirectangular texture loader with de-duplication and caching.
 * @category Assets
 */
export class HDRTextureAssetLoader {
  private static loadingManager: LoadingManager | undefined;
  // Each decoder is fetched the first time a texture of that format loads.
  private static hdrLoader: Promise<HDRLoader> | undefined;
  private static exrLoader: Promise<EXRLoader> | undefined;

  static init(loadingManager: LoadingManager): void {
    this.loadingManager = loadingManager;
    this.hdrLoader = undefined;
    this.exrLoader = undefined;
  }

  private static getLoader(isEXR: boolean): Promise<HDRLoader | EXRLoader> {
    if (isEXR) {
      return (this.exrLoader ??= import(
        'three/examples/jsm/loaders/EXRLoader.js'
      ).then(({ EXRLoader }) => new EXRLoader(this.loadingManager)));
    }
    return (this.hdrLoader ??= import(
      'three/examples/jsm/loaders/HDRLoader.js'
    ).then(({ HDRLoader }) => new HDRLoader(this.loadingManager)));
  }

  /** Load an HDR `.hdr`/`.exr` texture by URL, returning a cached instance when possible. */
  static loadHDRTexture(
    urlOrKey: string,
    timeoutMs = DEFAULT_ASSET_LOAD_TIMEOUT_MS,
  ): Promise<Texture> {
    const url = CacheManager.resolveUrl(urlOrKey);
    // Normalize extension
    const u = url.toLowerCase();
    const isEXR = u.endsWith('.exr');
    const isHDR = u.endsWith('.hdr');

    if (!isEXR && !isHDR) {
      // Fall back to standard texture loader if the extension is not HDR/EXR
      // but keep API compatibility for callers that route through here.
      return Promise.reject(
        new Error(`Unsupported HDR texture extension in url: ${url}`),
      );
    }

    return loadCachedAsset({
      discard: (texture) => texture.dispose(),
      load: (resolve, reject) => {
        const onLoad = (texture: Texture) => {
          texture.mapping = EquirectangularReflectionMapping;
          resolve(texture);
        };
        this.getLoader(isEXR).then(
          (loader) => loader.load(url, onLoad, undefined, reject),
          reject,
        );
      },
      timeoutMs,
      url,
    });
  }
}
