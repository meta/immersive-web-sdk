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
 * Store fixtures built in code: plinths, a display table, a chair stage, the
 * counter, wall shelving and a lounge corner. Origins sit on the floor. The
 * scene marks them LocomotionEnvironment so you walk around them, not through.
 * Products are separate scene nodes placed on top (never children of these).
 */

/** Heights the scene uses to stand products on the fixtures. */
export const FIXTURE = {
  heroPlinthTop: 0.95,
  tableTop: 0.78,
  lowPlinthTop: 0.42,
  stageTop: 0.08,
  counterTop: 1.0,
  loftPlinthTop: 0.9,
  consoleTop: 0.56,
};

const mat = (color: number, roughness = 0.7, metalness = 0) =>
  new MeshStandardMaterial({ color, roughness, metalness });

const stone = mat(0xe9e4da, 0.85);
const charcoal = mat(0x2d3036, 0.55, 0.2);
const oak = mat(0xa8774a, 0.6);
const brass = mat(0xb58a4c, 0.35, 0.85);

function shadows(group: Group): Group {
  group.traverse((child) => {
    child.castShadow = true;
    child.receiveShadow = true;
  });
  return group;
}

function add(group: Group, mesh: Mesh, x: number, y: number, z: number): Mesh {
  mesh.position.set(x, y, z);
  group.add(mesh);
  return mesh;
}

/** Round stone plinth with a brass ring, for the hero product. */
export function createHeroPlinth(top = FIXTURE.heroPlinthTop): Group {
  const group = new Group();
  add(group, new Mesh(new CylinderGeometry(0.42, 0.46, 0.08, 40), charcoal), 0, 0.04, 0);
  add(group, new Mesh(new CylinderGeometry(0.34, 0.38, top - 0.12, 40), stone), 0, 0.08 + (top - 0.12) / 2, 0);
  add(group, new Mesh(new CylinderGeometry(0.4, 0.4, 0.04, 40), stone), 0, top - 0.02, 0);
  add(group, new Mesh(new CylinderGeometry(0.405, 0.405, 0.012, 40), brass), 0, top - 0.045, 0);
  return shadows(group);
}

/** Square low plinth (plants, small furniture). */
export function createLowPlinth(top = FIXTURE.lowPlinthTop, width = 0.6): Group {
  const group = new Group();
  add(group, new Mesh(new BoxGeometry(width, top, width), stone), 0, top / 2, 0);
  add(group, new Mesh(new BoxGeometry(width + 0.02, 0.02, width + 0.02), charcoal), 0, top - 0.01, 0);
  return shadows(group);
}

/** Oak display table, 1.5 x 0.7 m. */
export function createDisplayTable(): Group {
  const group = new Group();
  const top = FIXTURE.tableTop;
  add(group, new Mesh(new BoxGeometry(1.5, 0.05, 0.7), oak), 0, top - 0.025, 0);
  for (const x of [-0.68, 0.68]) {
    add(group, new Mesh(new BoxGeometry(0.06, top - 0.05, 0.6), charcoal), x, (top - 0.05) / 2, 0);
  }
  add(group, new Mesh(new BoxGeometry(1.3, 0.04, 0.04), charcoal), 0, 0.25, 0);
  return shadows(group);
}

/** Low round stage for a large product (the armchair). */
export function createChairStage(): Group {
  const group = new Group();
  add(group, new Mesh(new CylinderGeometry(0.85, 0.88, FIXTURE.stageTop, 48), stone), 0, FIXTURE.stageTop / 2, 0);
  // Brass band around the edge, kept below the top so the two faces never z-fight.
  add(group, new Mesh(new CylinderGeometry(0.886, 0.886, 0.012, 48), brass), 0, FIXTURE.stageTop - 0.016, 0);
  return shadows(group);
}

/** Checkout counter, 2 m long, front facing +Z. */
export function createCounter(): Group {
  const group = new Group();
  const top = FIXTURE.counterTop;
  add(group, new Mesh(new BoxGeometry(2, top - 0.04, 0.6), charcoal), 0, (top - 0.04) / 2, 0);
  add(group, new Mesh(new BoxGeometry(2.06, 0.04, 0.66), oak), 0, top - 0.02, 0);
  add(group, new Mesh(new BoxGeometry(1.9, 0.02, 0.01), brass), 0, top - 0.25, 0.305);
  // Card terminal.
  add(group, new Mesh(new BoxGeometry(0.1, 0.03, 0.16), charcoal), 0.55, top + 0.015, 0.05).rotation.x = -0.3;
  return shadows(group);
}

/** Wall shelving, 2.4 m long, 0.4 m deep, front facing +Z, with boxed goods as dressing. */
export function createWallShelving(): Group {
  const group = new Group();
  for (const x of [-1.2, 0, 1.2]) add(group, new Mesh(new BoxGeometry(0.04, 2.2, 0.4), charcoal), x, 1.1, 0);
  const colors = [0xd9a46b, 0x6f8f7d, 0xc76a4f, 0x3f566e, 0xe6d8bf, 0x8a7aa8];
  let k = 0;
  for (const y of [0.45, 1.0, 1.55, 2.1]) {
    add(group, new Mesh(new BoxGeometry(2.44, 0.03, 0.4), oak), 0, y, 0);
    if (y > 2) continue;
    for (let x = -1.05; x < 1.05; x += 0.24 + (k % 3) * 0.03) {
      const w = 0.16 + (k % 2) * 0.05;
      const h = 0.18 + ((k * 7) % 4) * 0.05;
      add(group, new Mesh(new BoxGeometry(w, h, 0.26), mat(colors[k % colors.length], 0.8)), x + w / 2, y + 0.015 + h / 2, 0);
      k++;
    }
  }
  return shadows(group);
}

/** Lounge corner under the loft: rug, sofa, coffee table and a floor lamp. */
export function createLoungeSet(): Group {
  const group = new Group();
  const fabric = mat(0x7d8b86, 0.95);
  add(group, new Mesh(new BoxGeometry(3, 0.01, 2), mat(0xcbbca4, 1)), 0, 0.005, 0);
  add(group, new Mesh(new BoxGeometry(2.1, 0.4, 0.85), fabric), 0, 0.2, -0.55);
  add(group, new Mesh(new BoxGeometry(2.1, 0.45, 0.2), fabric), 0, 0.62, -0.88);
  for (const x of [-1.0, 1.0]) add(group, new Mesh(new BoxGeometry(0.16, 0.6, 0.85), fabric), x, 0.3, -0.55);
  add(group, new Mesh(new CylinderGeometry(0.4, 0.4, 0.04, 32), oak), 0, 0.42, 0.35);
  add(group, new Mesh(new CylinderGeometry(0.05, 0.08, 0.4, 16), charcoal), 0, 0.2, 0.35);
  add(group, new Mesh(new CylinderGeometry(0.015, 0.015, 1.6, 8), brass), 1.35, 0.8, -0.7);
  add(group, new Mesh(new SphereGeometry(0.16, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xf3eadb, 0.6)), 1.35, 1.6, -0.7).rotation.x = Math.PI;
  return shadows(group);
}

/**
 * Loft corner: a low media console against the back wall (front facing +Z),
 * a rug in front of it and a framed print above it.
 */
export function createLoftSet(): Group {
  const group = new Group();
  const top = FIXTURE.consoleTop;
  add(group, new Mesh(new BoxGeometry(1.8, 0.01, 1.6), mat(0x8a9a8f, 1)), 0, 0.005, 1.15);
  add(group, new Mesh(new BoxGeometry(1.6, top - 0.12, 0.42), oak), 0, 0.12 + (top - 0.12) / 2, 0);
  for (const x of [-0.74, 0.74]) add(group, new Mesh(new BoxGeometry(0.04, 0.12, 0.36), charcoal), x, 0.06, 0);
  for (const x of [-0.4, 0.4]) add(group, new Mesh(new BoxGeometry(0.76, top - 0.18, 0.005), mat(0x8f6440, 0.6)), x, 0.12 + (top - 0.12) / 2, 0.211);
  // Framed print: three colour blocks in a dark frame.
  add(group, new Mesh(new BoxGeometry(1.1, 0.75, 0.03), charcoal), 0, 1.5, -0.19);
  add(group, new Mesh(new BoxGeometry(1.0, 0.65, 0.01), mat(0xf3eadb, 0.9)), 0, 1.5, -0.17);
  const blocks: [number, number, number, number][] = [
    [0xc76a4f, -0.22, 1.56, 0.32],
    [0x3f566e, 0.12, 1.44, 0.26],
    [0xd8a32b, 0.27, 1.62, 0.12],
  ];
  for (const [color, x, y, size] of blocks) add(group, new Mesh(new BoxGeometry(size, size, 0.004), mat(color, 0.9)), x, y, -0.163);
  return shadows(group);
}
