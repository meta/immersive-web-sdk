/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createSceneMaterial } from '../level/level-scene-material.js';
import { createScenePrimitiveObject } from '../level/level-scene-primitive.js';
import {
  Color,
  DataTexture,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  UnsignedByteType,
} from '../runtime/index.js';

/**
 * The studio environment's look. Every field is optional; the defaults are the neutral clay studio that
 * `@iwsdk/create --template studio` starts with.
 * @category Environment
 */
export interface StudioEnvironmentTheme {
  /** Floor colour (CSS hex). Default `#EAE6DF` (warm clay). */
  floorColor?: string;
  /** Colour of the faint diamond lattice on the floor. Default `#979BA6`. */
  lineColor?: string;
  /** How strongly the lattice shows, 0 (none) to 1. Default 0.26. */
  lineOpacity?: number;
  /** Stage disc colour. Default `#EEE9E0`. */
  stageColor?: string;
  /** Colour of the stone ring inset in the stage. Default `#A59E93`. */
  inlayColor?: string;
  /** Floor side length in metres. Default 36 (DomeFade blends its edge into the sky). */
  floorSize?: number;
  /** Stage radius in metres. Default 1.85. */
  stageRadius?: number;
}

/**
 * The studio environment as asset-catalog entries, for `defineAssets({ ...studioEnvironmentAssets(theme) })`:
 * `studio-floor` (a clay floor with a faint lattice) and `stage` (a low turned disc with a stone ring), built in
 * code (no downloads). The scene JSON places them by those ids; the sky (`DomeGradient`), its fade into the floor
 * (`DomeFade`) and the lights are scene components there.
 * @category Environment
 */
export function studioEnvironmentAssets(theme: StudioEnvironmentTheme = {}): {
  'studio-floor': Group;
  stage: Group;
} {
  return {
    'studio-floor': createStudioFloor(theme),
    stage: createStudioStage(theme),
  };
}

/** sRGB bytes of a CSS colour (the texture holds sRGB). */
function hex(color: string): [number, number, number] {
  const value = new Color(color).getHex();
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/**
 * One tile of the floor lattice: a faint diamond through the middle of each edge. Each texel takes its distance
 * to the diamond and covers a 2.5 px line, so it needs no DOM.
 */
/** A theme colour as the `#rrggbb` text scene materials take. */
const cssHex = (color: string): `#${string}` =>
  `#${new Color(color).getHexString()}`;

function createLatticeTexture(
  floor: string,
  line: string,
  opacity: number,
  size = 512,
): DataTexture {
  const base = hex(floor);
  const ink = hex(line);
  const half = size / 2;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const distance =
        Math.abs(Math.abs(x + 0.5 - half) + Math.abs(y + 0.5 - half) - half) /
        Math.SQRT2;
      const alpha = opacity * Math.min(1, Math.max(0, 1.25 + 0.5 - distance));
      const index = (y * size + x) * 4;
      for (let channel = 0; channel < 3; channel += 1) {
        pixels[index + channel] = Math.round(
          base[channel] + (ink[channel] - base[channel]) * alpha,
        );
      }
      pixels[index + 3] = 255;
    }
  }
  const texture = new DataTexture(
    pixels,
    size,
    size,
    RGBAFormat,
    UnsignedByteType,
  );
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

function createStudioFloor(theme: StudioEnvironmentTheme): Group {
  const size = theme.floorSize ?? 36;
  const lattice = createLatticeTexture(
    theme.floorColor ?? '#EAE6DF',
    theme.lineColor ?? '#979BA6',
    theme.lineOpacity ?? 0.26,
  );
  lattice.wrapS = lattice.wrapT = RepeatWrapping;
  // 1.2 m x 1.92 m diamonds: 1.6x longer in depth than across.
  lattice.repeat.set(size / (0.6 * 2), size / (0.6 * 3.2));
  const floor = createScenePrimitiveObject(
    { geometry: { type: 'plane', size: [size, size] } },
    new MeshStandardMaterial({ map: lattice, roughness: 0.95 }),
  );
  floor.rotation.x = -Math.PI / 2;
  const root = new Group();
  root.add(floor);
  return root;
}

function createStudioStage(theme: StudioEnvironmentTheme): Group {
  const radius = theme.stageRadius ?? 1.85;
  const height = 0.035;
  const inlay = theme.inlayColor ?? '#A59E93';
  const disc = createScenePrimitiveObject(
    {
      geometry: {
        type: 'lathe',
        profile: [
          [0.001, 0],
          [radius, 0],
          [radius + 0.004, height * 0.5],
          [radius - 0.012, height],
          [0.001, height],
        ],
        segments: 128,
      },
    },
    createSceneMaterial({
      id: 'studio-clay',
      model: 'standard',
      baseColor: cssHex(theme.stageColor ?? '#EEE9E0'),
      roughness: 0.9,
    }),
  );
  const ring = createScenePrimitiveObject(
    {
      geometry: {
        type: 'torus',
        radius: radius - 0.16,
        tube: 0.012,
        radialSegments: 8,
        tubularSegments: 192,
      },
    },
    createSceneMaterial({
      id: 'studio-stone',
      model: 'standard',
      roughness: 0.7,
      textures: {
        albedo: {
          type: 'procedural',
          algorithm: 'periodic-fbm-v1',
          resolution: [256, 256],
          seed: 7,
          bands: [
            { frequency: [110, 110], amplitude: 0.7 },
            { frequency: [240, 240], amplitude: 0.3 },
          ],
          ramp: [
            { at: 0, color: cssHex(inlay) },
            {
              at: 1,
              color: `#${new Color(inlay).offsetHSL(0, 0, 0.03).getHexString()}`,
            },
          ],
          // Tiled twice: a quarter of the pixels to generate, same grain size.
          sampler: { repeat: [2, 2] },
        },
        roughness: {
          type: 'procedural',
          algorithm: 'periodic-fbm-v1',
          resolution: [256, 256],
          seed: 8,
          bands: [{ frequency: [30, 30], amplitude: 1 }],
          range: [0.72, 0.8],
        },
      },
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.scale.z = 0.3;
  ring.position.y = height;
  const stage = new Group();
  stage.add(disc, ring);
  return stage;
}
