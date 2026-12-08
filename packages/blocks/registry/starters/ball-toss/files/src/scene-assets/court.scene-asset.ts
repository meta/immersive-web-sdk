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
  TorusGeometry,
} from '@iwsdk/core';

/** Court dimensions shared by the assets, the scene and src/game.ts. */
export const COURT = {
  /** Rim height and distance from the player (VR-friendly, lower than regulation). */
  rimHeight: 2.3,
  rimDistance: 3.1,
  rimRadius: 0.23,
  backboard: { width: 1.2, height: 0.8, thickness: 0.04 },
  table: { width: 0.9, depth: 0.45, height: 0.85 },
};

const mat = (color: number, roughness = 0.6, metalness = 0) =>
  new MeshStandardMaterial({ color, roughness, metalness });

/**
 * Pole, backboard, rim and net, with the origin on the floor under the rim.
 * The rim faces the player (+Z).
 */
export function createHoop(): Group {
  const { rimHeight, rimRadius, backboard } = COURT;
  const group = new Group();
  const pole = new Mesh(new CylinderGeometry(0.06, 0.08, rimHeight + 0.5, 16), mat(0x2b2f3a, 0.4, 0.6));
  pole.position.set(0, (rimHeight + 0.5) / 2, -0.75);
  group.add(pole);
  const arm = new Mesh(new BoxGeometry(0.08, 0.08, 0.5), mat(0x2b2f3a, 0.4, 0.6));
  arm.position.set(0, rimHeight + 0.35, -0.5);
  group.add(arm);
  const board = new Mesh(
    new BoxGeometry(backboard.width, backboard.height, backboard.thickness),
    mat(0xf4f6fb, 0.2),
  );
  board.position.set(0, rimHeight + 0.3, -0.3);
  group.add(board);
  const square = new Mesh(new BoxGeometry(0.46, 0.34, 0.01), mat(0xe8442e, 0.5));
  square.position.set(0, rimHeight + 0.2, -0.275);
  group.add(square);
  const rim = new Mesh(new TorusGeometry(rimRadius, 0.012, 10, 40), mat(0xff5a1f, 0.3, 0.5));
  rim.rotation.x = Math.PI / 2;
  rim.position.set(0, rimHeight, 0);
  group.add(rim);
  const net = new Mesh(
    new CylinderGeometry(rimRadius, rimRadius * 0.6, 0.38, 16, 4, true),
    new MeshStandardMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.8 }),
  );
  net.position.set(0, rimHeight - 0.19, 0);
  group.add(net);
  group.traverse((child) => {
    child.castShadow = true;
  });
  return group;
}

/** A low table for the ball rack, origin on the floor at its center. */
export function createRackTable(): Group {
  const { width, depth, height } = COURT.table;
  const group = new Group();
  const top = new Mesh(new BoxGeometry(width, 0.05, depth), mat(0x9a6b45, 0.7));
  top.position.y = height - 0.025;
  group.add(top);
  const lip = new Mesh(new BoxGeometry(width, 0.04, 0.02), mat(0x7a5235, 0.7));
  lip.position.set(0, height + 0.02, depth / 2 - 0.01);
  group.add(lip);
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      const leg = new Mesh(new BoxGeometry(0.05, height - 0.05, 0.05), mat(0x5c3d28, 0.8));
      leg.position.set((x * (width - 0.08)) / 2, (height - 0.05) / 2, (z * (depth - 0.08)) / 2);
      group.add(leg);
    }
  }
  group.traverse((child) => {
    child.castShadow = true;
    child.receiveShadow = true;
  });
  return group;
}
