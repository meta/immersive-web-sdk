/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace } from '@iwsdk/core';

export interface TextSpriteOptions {
  color?: string;
  outline?: string;
  /** World-space height of the text in meters. */
  height?: number;
  fontWeight?: number;
  /**
   * Draw over everything (score popups at a hit point). Default false: world
   * labels sort with other transparent objects, so a panel in front hides them.
   */
  onTop?: boolean;
}

/**
 * A billboarded text label backed by a canvas texture. Good for score popups
 * and world labels; use UIKitML panels for anything interactive.
 */
export function createTextSprite(
  text: string,
  options: TextSpriteOptions = {},
): Sprite {
  const canvas = document.createElement('canvas');
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const material = new SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
  });
  const sprite = new Sprite(material);
  sprite.raycast = () => {}; // labels never block pointers (and see kit/tags.ts)
  if (options.onTop) sprite.renderOrder = 10;
  sprite.userData.textOptions = options;
  setSpriteText(sprite, text);
  return sprite;
}

export function setSpriteText(sprite: Sprite, text: string): void {
  if (sprite.userData.text === text) return;
  sprite.userData.text = text;
  const options = sprite.userData.textOptions as TextSpriteOptions;
  const material = sprite.material as SpriteMaterial;
  let texture = material.map as CanvasTexture;
  let canvas = texture.image as HTMLCanvasElement;
  let ctx = canvas.getContext('2d')!;
  const fontPx = 96;
  const font = `${options.fontWeight ?? 800} ${fontPx}px system-ui, sans-serif`;
  ctx.font = font;
  const width = Math.ceil(ctx.measureText(text).width) + 32;
  const canvasHeight = fontPx + 32;
  // WebGL texture storage keeps its first size: an uploaded texture cannot take a
  // canvas of another size (GL_INVALID_VALUE, garbled text), so swap in a new one.
  if (texture.version > 0 && (canvas.width !== width || canvas.height !== canvasHeight)) {
    canvas = document.createElement('canvas');
    const next = new CanvasTexture(canvas);
    next.colorSpace = texture.colorSpace;
    texture.dispose();
    material.map = texture = next;
    material.needsUpdate = true;
    ctx = canvas.getContext('2d')!;
  }
  canvas.width = width;
  canvas.height = canvasHeight;
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 12;
  ctx.strokeStyle = options.outline ?? 'rgba(0,0,0,0.65)';
  ctx.strokeText(text, width / 2, canvas.height / 2);
  ctx.fillStyle = options.color ?? '#ffffff';
  ctx.fillText(text, width / 2, canvas.height / 2);
  texture.needsUpdate = true;
  const height = options.height ?? 0.12;
  sprite.scale.set((height * width) / canvas.height, height, 1);
}
