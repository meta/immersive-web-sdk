/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { CanvasTexture, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, Points, SRGBColorSpace } from '@iwsdk/core';

/**
 * A flat plane textured with a 2D canvas: labels in the room and the text
 * parts of the layer scenes. Call `draw` with a painter; it repaints and
 * uploads only when the `key` changes, so it is cheap to call every frame.
 */
export interface CanvasPlane {
  mesh: Mesh;
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  draw(key: string, paint: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): void;
}

export function createCanvasPlane(
  widthM: number,
  heightM: number,
  pixelsPerMeter: number,
  options: { transparent?: boolean } = {},
): CanvasPlane {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(widthM * pixelsPerMeter);
  canvas.height = Math.round(heightM * pixelsPerMeter);
  const ctx = canvas.getContext('2d')!;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const material = new MeshBasicMaterial({
    map: texture,
    transparent: options.transparent ?? true,
    depthWrite: false,
  });
  const mesh = new Mesh(new PlaneGeometry(widthM, heightM), material);
  let lastKey: string | null = null;
  return {
    mesh,
    ctx,
    width: canvas.width,
    height: canvas.height,
    draw(key, paint) {
      if (key === lastKey) return;
      lastKey = key;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      paint(ctx, canvas.width, canvas.height);
      texture.needsUpdate = true;
    },
  };
}

/** Free the geometries, materials and textures under `root`. */
export function disposeTree(root: Object3D): void {
  root.traverse((child) => {
    if (!(child instanceof Mesh || child instanceof Points)) return;
    child.geometry.dispose();
    child.material.map?.dispose();
    child.material.dispose();
  });
}

/** Rounded rectangle path helper for canvas painters. */
export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Fill text at `size` px, shrunk until it fits `maxWidth`. */
export function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  size: number,
  weight = 600,
): void {
  let px = size;
  ctx.font = `${weight} ${px}px system-ui, sans-serif`;
  while (px > 8 && ctx.measureText(text).width > maxWidth) {
    px -= 1;
    ctx.font = `${weight} ${px}px system-ui, sans-serif`;
  }
  ctx.fillText(text, x, y);
}

/** Seconds as m:ss. */
export function timecode(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
