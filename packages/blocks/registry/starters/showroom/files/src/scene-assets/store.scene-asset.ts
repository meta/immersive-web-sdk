/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  BoxGeometry,
  CylinderGeometry,
  DataTexture,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshStandardMaterial,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  UnsignedByteType,
} from '@iwsdk/core';

/**
 * The store building, built in code: floor, walls, ceiling, the loft
 * (mezzanine) with its glass balustrade, and the lift platform. Shared numbers
 * live in STORE so the scene, the lift and src/showroom.ts agree.
 *
 * Everything in createStoreShell() is walkable / blocking locomotion geometry
 * (the scene gives it LocomotionEnvironment static): the player stands on the
 * floor and loft deck and cannot walk through walls, columns or the glass.
 */
export const STORE = {
  /** Interior extents (m). The entrance side is +Z, the back wall -Z. */
  minX: -6,
  maxX: 6,
  minZ: -10,
  maxZ: 2.5,
  height: 5.2,
  wall: 0.2,
  /** Loft deck along the back wall. */
  loft: { maxX: 2.3, minZ: -10, frontZ: -6.8, top: 2.6, thickness: 0.18, signBand: 0.46 },
  /** Lift shaft next to the loft: the platform docks at the loft edge (x = loft.maxX). */
  lift: { x: 3.2, z: -8.6, width: 1.7, depth: 1.6 },
  railHeight: 1.05,
};

const mat = (color: number, roughness = 0.7, metalness = 0) =>
  new MeshStandardMaterial({ color, roughness, metalness });

const wallMaterial = mat(0xeee8de, 0.92);
const trimMaterial = mat(0x2d3036, 0.55, 0.2);
const deckMaterial = mat(0xd9d2c5, 0.8);
const glassMaterial = new MeshStandardMaterial({
  color: 0xcfe6ee,
  roughness: 0.1,
  metalness: 0,
  transparent: true,
  opacity: 0.22,
  depthWrite: false,
});
const brassMaterial = mat(0xb58a4c, 0.35, 0.85);

/** Warm oak planks, 4 planks across one tile, staggered joints. */
function createPlankTexture(): DataTexture {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  const planks = 4;
  const plankH = size / planks;
  let seed = 11;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const tones = Array.from({ length: planks * 2 }, () => 0.86 + rand() * 0.18);
  for (let y = 0; y < size; y++) {
    const row = Math.floor(y / plankH);
    const offset = row % 2 ? size / 2 : 0;
    for (let x = 0; x < size; x++) {
      const segment = Math.floor(((x + offset) % size) / (size / 2));
      const tone = tones[row * 2 + segment];
      const grain = 0.94 + 0.06 * Math.sin((x + offset) * 0.21 + Math.sin(y * 0.9 + row) * 2.2);
      const joint = y % plankH < 2 || ((x + offset) % (size / 2)) < 2 ? 0.72 : 1;
      const k = tone * grain * joint;
      const i = (y * size + x) * 4;
      data[i] = Math.min(255, 196 * k);
      data[i + 1] = Math.min(255, 150 * k);
      data[i + 2] = Math.min(255, 104 * k);
      data[i + 3] = 255;
    }
  }
  const texture = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function box(group: Group, material: MeshStandardMaterial, size: [number, number, number], at: [number, number, number]): Mesh {
  const mesh = new Mesh(new BoxGeometry(...size), material);
  mesh.position.set(...at);
  group.add(mesh);
  return mesh;
}

/** A glass balustrade panel with a brass handrail from (x0, z0) to (x1, z1) at floor height y. */
function rail(group: Group, x0: number, z0: number, x1: number, z1: number, y: number): void {
  const length = Math.hypot(x1 - x0, z1 - z0);
  const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const h = STORE.railHeight;
  box(group, glassMaterial, alongX ? [length, h, 0.04] : [0.04, h, length], [cx, y + h / 2, cz]);
  box(group, brassMaterial, alongX ? [length, 0.05, 0.07] : [0.07, 0.05, length], [cx, y + h, cz]);
}

/** Floor, walls, loft deck, columns, balustrade and the lift shaft guards. */
export function createStoreShell(): Group {
  const { minX, maxX, minZ, maxZ, height, wall, loft, lift } = STORE;
  const group = new Group();
  const width = maxX - minX;
  const depth = maxZ - minZ;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;

  const planks = createPlankTexture();
  planks.repeat.set(width / 1.6, depth / 1.6);
  const floorMaterial = new MeshStandardMaterial({ map: planks, roughness: 0.62 });
  const floor = box(group, floorMaterial, [width + wall * 2, 0.1, depth + wall * 2], [cx, -0.05, cz]);
  floor.receiveShadow = true;

  // Walls, with a dark skirting board.
  box(group, wallMaterial, [wall, height, depth + wall * 2], [minX - wall / 2, height / 2, cz]);
  box(group, wallMaterial, [wall, height, depth + wall * 2], [maxX + wall / 2, height / 2, cz]);
  box(group, wallMaterial, [width, height, wall], [cx, height / 2, minZ - wall / 2]);
  box(group, wallMaterial, [width, height, wall], [cx, height / 2, maxZ + wall / 2]);
  box(group, trimMaterial, [0.02, 0.12, depth], [minX + 0.01, 0.06, cz]);
  box(group, trimMaterial, [0.02, 0.12, depth], [maxX - 0.01, 0.06, cz]);
  box(group, trimMaterial, [width, 0.12, 0.02], [cx, 0.06, minZ + 0.01]);
  box(group, trimMaterial, [width, 0.12, 0.02], [cx, 0.06, maxZ - 0.01]);

  // Loft deck on two columns, with a dark fascia.
  const loftWidth = loft.maxX - minX;
  const loftDepth = loft.frontZ - loft.minZ;
  const deck = box(
    group,
    deckMaterial,
    [loftWidth, loft.thickness, loftDepth],
    [minX + loftWidth / 2, loft.top - loft.thickness / 2, loft.minZ + loftDepth / 2],
  );
  deck.castShadow = true;
  deck.receiveShadow = true;
  // Dark sign band along the loft front (the store name goes on it, see src/showroom.ts).
  const band = loft.signBand;
  box(group, trimMaterial, [loftWidth, band, 0.05], [minX + loftWidth / 2, loft.top + 0.02 - band / 2, loft.frontZ]);
  for (const x of [-3.2, loft.maxX - 0.25]) {
    const column = new Mesh(new CylinderGeometry(0.12, 0.12, loft.top - loft.thickness, 20), trimMaterial);
    column.position.set(x, (loft.top - loft.thickness) / 2, loft.frontZ + 0.3);
    column.castShadow = true;
    group.add(column);
  }

  // Loft balustrade: along the front, and along the side except the lift opening.
  const liftNear = lift.z + lift.depth / 2;
  const liftFar = lift.z - lift.depth / 2;
  rail(group, minX, loft.frontZ, loft.maxX, loft.frontZ, loft.top);
  rail(group, loft.maxX, loft.frontZ, loft.maxX, liftNear, loft.top);
  rail(group, loft.maxX, liftFar, loft.maxX, loft.minZ, loft.top);

  // Lift shaft: two brass guide posts behind the platform and ground-floor glass
  // on the back and outer side, so you board from the front (+Z).
  const outerX = lift.x + lift.width / 2 + 0.08;
  for (const z of [liftNear - 0.1, liftFar + 0.1]) {
    const post = new Mesh(new CylinderGeometry(0.05, 0.05, loft.top + 1.4, 12), brassMaterial);
    post.position.set(outerX + 0.06, (loft.top + 1.4) / 2, z);
    post.castShadow = true;
    group.add(post);
  }
  rail(group, outerX, liftNear, outerX, liftFar, 0);
  rail(group, loft.maxX + 0.05, liftFar - 0.06, outerX, liftFar - 0.06, 0);
  return group;
}

/** Ceiling with light coves. Not walkable (no LocomotionEnvironment), casts no shadow. */
export function createCeiling(): Group {
  const { minX, maxX, minZ, maxZ, height } = STORE;
  const group = new Group();
  const width = maxX - minX;
  const depth = maxZ - minZ;
  box(group, mat(0xf4f1ec, 0.95), [width, 0.08, depth], [(minX + maxX) / 2, height + 0.04, (minZ + maxZ) / 2]);
  const glow = new MeshStandardMaterial({ color: 0xfff6e6, emissive: 0xfff1d6, emissiveIntensity: 1.4 });
  for (const x of [-3.5, 0, 3.5]) {
    box(group, glow, [0.14, 0.03, depth - 2], [x, height - 0.02, (minZ + maxZ) / 2]);
  }
  group.traverse((child) => (child.raycast = () => {}));
  return group;
}

/**
 * The lift platform, origin at its walking surface. Its edge strips are
 * tagged userData.liftLamp so src/elevator.ts can tint them (green when
 * docked, amber while moving).
 */
export function createLiftPlatform(): Group {
  const { width, depth } = STORE.lift;
  const group = new Group();
  const plate = box(group, mat(0x3a3e46, 0.5, 0.4), [width, 0.12, depth], [0, -0.06, 0]);
  plate.receiveShadow = true;
  plate.castShadow = true;
  box(group, mat(0x5a5f69, 0.8, 0.1), [width - 0.2, 0.004, depth - 0.2], [0, 0.002, 0]);
  const lamp = new MeshStandardMaterial({ color: 0x1a1a1a, emissive: 0x39d98a, emissiveIntensity: 1.5 });
  lamp.userData.liftLamp = true;
  box(group, lamp, [width, 0.012, 0.04], [0, 0.006, depth / 2 - 0.02]);
  box(group, lamp, [width, 0.012, 0.04], [0, 0.006, -depth / 2 + 0.02]);
  return group;
}
