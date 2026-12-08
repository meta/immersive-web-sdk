/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
} from '@iwsdk/core';

/**
 * Showroom props built in code (no downloads). Registered in src/assets.ts
 * and placed by public/scenes/main.iwsdk.scene.json. The floor and plinths
 * come from the scaffold's src/scene-assets/studio.scene-asset.ts.
 */

/** Edge length of the material sample cube (m); the scene's PhysicsShape uses it too. */
export const SAMPLE_SIZE = 0.12;

/**
 * Material sample: the cube you pick up. src/game.ts paints it in the
 * selected colour, so its material is its own.
 */
export function createSampleCube(): Mesh {
  const cube = new Mesh(
    new BoxGeometry(SAMPLE_SIZE, SAMPLE_SIZE, SAMPLE_SIZE),
    new MeshStandardMaterial({ color: 0xb3263a, roughness: 0.85 }),
  );
  cube.name = 'Material Sample';
  cube.castShadow = true;
  cube.receiveShadow = true;
  return cube;
}

/**
 * Swatch board: a slightly slanted dark board on a short post; src/game.ts mounts the
 * colour buttons on its face (the child named "board-face", +Z out).
 */
export function createSwatchBoard(): Group {
  const group = new Group();
  const dark = new MeshStandardMaterial({ color: 0x2b2f3a, roughness: 0.5, metalness: 0.2 });
  const post = new Mesh(new CylinderGeometry(0.025, 0.04, 0.98, 16), dark);
  post.position.y = 0.49;
  const foot = new Mesh(new CylinderGeometry(0.16, 0.18, 0.03, 32), dark);
  foot.position.y = 0.015;
  const face = new Group();
  face.name = 'board-face';
  // Nearly upright, facing the player: comfortable to poke standing, readable on a desktop.
  face.position.set(0, 1.1, 0);
  face.rotation.x = -0.2;
  const board = new Mesh(new BoxGeometry(0.42, 0.28, 0.025), dark);
  board.position.z = -0.0125;
  face.add(board);
  for (const mesh of [post, foot, board]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  }
  group.add(post, foot, face);
  return group;
}

/** Small warm bulb shared by every product style. */
export function createBulb(): Mesh {
  return new Mesh(
    new SphereGeometry(0.03, 16, 12),
    new MeshStandardMaterial({ color: 0xfff1c9, emissive: 0xffd27a, emissiveIntensity: 2 }),
  );
}
