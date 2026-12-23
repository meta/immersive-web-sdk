/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import sharp from 'sharp';

export interface EncodedScreenshot {
  bytes: Buffer;
  downscaled: boolean;
  height: number;
  mimeType: 'image/jpeg' | 'image/png';
  width: number;
}

/** Raw RGBA pixels, top row first (what the Node runtime reads from the canvas). */
export interface RawPixels {
  height: number;
  rgba: Uint8Array;
  width: number;
}

/**
 * The final screenshot every runtime returns: fits `maxSize` (aspect kept, never enlarged) and uses the requested
 * format. `source` is an encoded image (Chromium's `page.screenshot`) or raw pixels (the Node runtime); an encoded
 * source that already fits is returned as is.
 */
export async function encodeScreenshot(
  source: Buffer | RawPixels,
  format: 'jpeg' | 'png',
  quality: number,
  maxSize: { width: number; height: number },
): Promise<EncodedScreenshot> {
  const mimeType = format === 'jpeg' ? 'image/jpeg' : 'image/png';
  const input = () =>
    Buffer.isBuffer(source)
      ? sharp(source)
      : sharp(
          Buffer.from(
            source.rgba.buffer,
            source.rgba.byteOffset,
            source.rgba.byteLength,
          ),
          {
            raw: { width: source.width, height: source.height, channels: 4 },
          },
        );
  const sourceSize = Buffer.isBuffer(source)
    ? await sharp(source).metadata()
    : { width: source.width, height: source.height };
  const downscaled =
    (sourceSize.width ?? 0) > maxSize.width ||
    (sourceSize.height ?? 0) > maxSize.height;
  if (!downscaled && Buffer.isBuffer(source)) {
    return {
      bytes: source,
      downscaled,
      height: sourceSize.height ?? 0,
      mimeType,
      width: sourceSize.width ?? 0,
    };
  }
  // Raw canvas pixels may be translucent; the page behind a canvas is white, as in a browser screenshot.
  let pipeline = Buffer.isBuffer(source)
    ? input()
    : input().flatten({ background: '#ffffff' });
  if (downscaled) {
    pipeline = pipeline.resize(maxSize.width, maxSize.height, {
      fit: 'inside',
      withoutEnlargement: true,
    });
  }
  const bytes =
    format === 'jpeg'
      ? await pipeline.flatten().jpeg({ quality }).toBuffer()
      : await pipeline.png().toBuffer();
  const metadata = await sharp(bytes).metadata();
  return {
    bytes,
    downscaled,
    height: metadata.height ?? 0,
    mimeType,
    width: metadata.width ?? 0,
  };
}
