/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  BoxGeometry,
  CircleGeometry,
  createSceneMaterial,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  TorusGeometry,
} from '@iwsdk/core';

/**
 * The media room, built in code so the starter downloads no models. Sizes
 * are shared with the scene (node positions) through ROOM.
 *
 * Origin: the viewing seat, on the floor, facing -Z toward the screen.
 */
export const ROOM = {
  width: 7,
  /** Front wall (screen wall) and back wall z. */
  front: -4.6,
  back: 2.6,
  height: 3,
  /** Screen frame: centre and the visible area of the quad layer in front of it. */
  screen: { y: 2.1, width: 3.2, height: 1.8 },
};

const mat = (color: number, roughness = 0.8, metalness = 0) => new MeshStandardMaterial({ color, roughness, metalness });

const floorMaterial = createSceneMaterial({
  id: 'media-room-floor',
  model: 'standard',
  roughness: 0.7,
  textures: {
    albedo: {
      type: 'procedural',
      algorithm: 'periodic-fbm-v1',
      resolution: [256, 256],
      seed: 21,
      // Long thin bands read as wood grain.
      bands: [
        { frequency: [4, 90], amplitude: 0.7 },
        { frequency: [12, 200], amplitude: 0.3 },
      ],
      ramp: [
        { at: 0, color: '#3B2A20' },
        { at: 1, color: '#5A4030' },
      ],
      sampler: { repeat: [4, 4] },
    },
  },
});

const rugMaterial = createSceneMaterial({
  id: 'media-room-rug',
  model: 'standard',
  roughness: 1,
  textures: {
    albedo: {
      type: 'procedural',
      algorithm: 'periodic-fbm-v1',
      resolution: [128, 128],
      seed: 5,
      bands: [{ frequency: [60, 60], amplitude: 1 }],
      ramp: [
        { at: 0, color: '#3A2F4F' },
        { at: 1, color: '#4A3D63' },
      ],
    },
  },
});

const wallMaterial = mat(0x24222b, 0.95);
const panelMaterial = mat(0x34303f, 1);
const trimMaterial = mat(0x15141a, 0.6);

function add(parent: Object3D, mesh: Mesh, x: number, y: number, z: number): Mesh {
  mesh.position.set(x, y, z);
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Floor, rug, four walls with acoustic panels, the screen riser and frame, a couch and wall sconces. */
export function createRoomShell(): Group {
  const { width, front, back, height, screen } = ROOM;
  const depth = back - front;
  const midZ = (front + back) / 2;
  const root = new Group();

  const floor = add(root, new Mesh(new PlaneGeometry(width, depth), floorMaterial), 0, 0, midZ);
  floor.rotation.x = -Math.PI / 2;
  const rug = add(root, new Mesh(new CircleGeometry(1.5, 64), rugMaterial), 0, 0.004, -0.6);
  rug.rotation.x = -Math.PI / 2;
  rug.scale.set(1.3, 1, 1);

  // Walls (boxes so the backs are solid from outside too).
  const t = 0.1;
  add(root, new Mesh(new BoxGeometry(width, height, t), wallMaterial), 0, height / 2, front - t / 2);
  add(root, new Mesh(new BoxGeometry(width, height, t), wallMaterial), 0, height / 2, back + t / 2);
  add(root, new Mesh(new BoxGeometry(t, height, depth), wallMaterial), -width / 2 - t / 2, height / 2, midZ);
  add(root, new Mesh(new BoxGeometry(t, height, depth), wallMaterial), width / 2 + t / 2, height / 2, midZ);

  // Acoustic panels along the side walls.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const z = front + 1.2 + i * 1.5;
      add(root, new Mesh(new BoxGeometry(0.06, 1.2, 1.1), panelMaterial), side * (width / 2 - 0.03), 1.5, z);
    }
  }
  // Skirting.
  add(root, new Mesh(new BoxGeometry(width, 0.08, 0.02), trimMaterial), 0, 0.04, front + 0.01);

  // Riser and screen frame. The quad layer sits 5 cm in front of the frame.
  add(root, new Mesh(new BoxGeometry(width - 0.4, 0.18, 0.9), mat(0x1d1b22, 0.7)), 0, 0.09, front + 0.45);
  add(
    root,
    new Mesh(new BoxGeometry(screen.width + 0.16, screen.height + 0.16, 0.04), mat(0x0b0b0e, 0.4)),
    0,
    screen.y,
    front + 0.03,
  );

  // Couch behind the seat.
  const couch = new Group();
  const fabric = mat(0x5b3a3a, 0.95);
  add(couch, new Mesh(new BoxGeometry(2.0, 0.42, 0.85), fabric), 0, 0.21, 0);
  add(couch, new Mesh(new BoxGeometry(2.0, 0.5, 0.2), fabric), 0, 0.66, 0.33);
  for (const x of [-1.05, 1.05]) add(couch, new Mesh(new BoxGeometry(0.18, 0.62, 0.85), fabric), x, 0.31, 0);
  couch.position.set(0, 0, 1.15);
  root.add(couch);

  // Sconces where the scene's point lights hang.
  const glow = new MeshStandardMaterial({ color: 0xffe2b0, emissive: 0xffc070, emissiveIntensity: 2 });
  for (const x of [-width / 2 + 0.06, width / 2 - 0.06]) {
    for (const z of [-2.6, 0.4]) {
      const sconce = add(root, new Mesh(new CylinderGeometry(0.08, 0.12, 0.22, 20, 1, true), glow), x, 2.25, z);
      sconce.rotation.z = Math.PI;
    }
  }

  root.traverse((child) => {
    child.castShadow = false;
  });
  return root;
}

/**
 * A speaker on a stand, origin on the floor, front facing +Z (an AudioSource
 * cone points along +Z). Named parts the speaker system animates:
 * `woofer` (pumps while playing) and `ring` (glows on hover/press/play; the
 * system clones its material per speaker and tints it with the track color).
 */
export function createSpeaker(): Group {
  const root = new Group();
  const metal = mat(0x2a2a30, 0.35, 0.7);
  add(root, new Mesh(new CylinderGeometry(0.17, 0.19, 0.03, 32), metal), 0, 0.015, 0);
  add(root, new Mesh(new CylinderGeometry(0.025, 0.025, 0.7, 12), metal), 0, 0.37, 0);
  add(root, new Mesh(new BoxGeometry(0.3, 0.02, 0.26), metal), 0, 0.73, 0);

  const cabinet = add(root, new Mesh(new BoxGeometry(0.3, 0.46, 0.26), mat(0x1a1716, 0.5)), 0, 0.97, 0);
  cabinet.name = 'cabinet';
  const baffle = mat(0x0c0c0e, 0.9);
  add(root, new Mesh(new BoxGeometry(0.28, 0.44, 0.005), baffle), 0, 0.97, 0.131);

  const woofer = add(root, new Mesh(new CylinderGeometry(0.1, 0.04, 0.05, 32, 1, true), mat(0x2b2b2e, 0.7)), 0, 0.91, 0.12);
  woofer.rotation.x = Math.PI / 2;
  woofer.name = 'woofer';
  const dust = add(root, new Mesh(new CircleGeometry(0.035, 24), mat(0x3a3a3e, 0.5)), 0, 0.91, 0.1);
  dust.name = 'woofer-cap';
  const tweeter = add(root, new Mesh(new CircleGeometry(0.03, 24), mat(0x9a9aa4, 0.3, 0.6)), 0, 1.11, 0.135);
  tweeter.name = 'tweeter';

  const ring = add(
    root,
    new Mesh(
      new TorusGeometry(0.108, 0.013, 10, 48),
      new MeshStandardMaterial({ color: 0x222222, emissive: 0xffffff, emissiveIntensity: 0.3, roughness: 0.4 }),
    ),
    0,
    0.91,
    0.134,
  );
  ring.name = 'ring';
  return root;
}
