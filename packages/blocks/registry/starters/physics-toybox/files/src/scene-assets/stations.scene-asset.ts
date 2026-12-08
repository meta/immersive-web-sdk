/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  BoxGeometry,
  CapsuleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
} from '@iwsdk/core';

/**
 * Procedural benches and props for the physics stations, built in code so the
 * starter downloads no models. Each one is registered in src/assets.ts; its
 * physics (body, shape, grab style) is authored on the scene node in
 * public/scenes/main.iwsdk.scene.json, so you can change behaviour without
 * touching code. Sizes here must match the PhysicsShape dimensions in the
 * scene (except Auto, TriMesh and ConvexHull, which read the mesh).
 *
 * Since IWSDK 1.2, Box shapes are built from their exact corners, so thin
 * bodies (e.g. 2 cm dominoes) stack and topple correctly.
 */

const mat = (color: number, roughness = 0.5) =>
  new MeshStandardMaterial({ color, roughness, metalness: 0.05 });

const wood = mat(0xb48a60, 0.7);
const legMetal = mat(0x3c3f46, 0.4);

function mesh(geometry: ConstructorParameters<typeof Mesh>[0], material: MeshStandardMaterial): Mesh {
  const m = new Mesh(geometry, material);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Height of every bench top, matching the play table (CONFIG.tableTop). */
export const BENCH_TOP = 0.78;

/**
 * A workbench: top plus four legs, origin on the floor at its centre. Its
 * scene node uses PhysicsShape TriMesh, so the collider is the exact mesh
 * (legs included), merged from every child.
 */
export function createWorkbench(length = 1.4, depth = 0.6): Group {
  const root = new Group();
  const top = mesh(new BoxGeometry(length, 0.05, depth), wood);
  top.position.y = BENCH_TOP - 0.025;
  root.add(top);
  const legHeight = BENCH_TOP - 0.05;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = mesh(new BoxGeometry(0.05, legHeight, 0.05), legMetal);
      leg.position.set(sx * (length / 2 - 0.06), legHeight / 2, sz * (depth / 2 - 0.06));
      root.add(leg);
    }
  }
  return root;
}

/**
 * The forces lane: a bench with raised rims around a rolling section (left)
 * and an open shelf (right). Also a static TriMesh in the scene; the rims are
 * part of the same collider.
 */
export const LANE = { length: 1.8, depth: 0.5, rollEnd: 0.25, rim: 0.05 };

export function createLane(): Group {
  const { length, depth, rollEnd, rim } = LANE;
  const root = createWorkbench(length, depth);
  const rimMat = mat(0x5e81f4, 0.45);
  const rimY = BENCH_TOP + rim / 2;
  const half = length / 2;
  const rollLength = rollEnd + half;
  const addRim = (w: number, d: number, x: number, z: number) => {
    const r = mesh(new BoxGeometry(w, rim, d), rimMat);
    r.position.set(x, rimY, z);
    root.add(r);
  };
  // Back rim along the whole lane, front rim and both end rims around the rolling section.
  addRim(length, 0.03, 0, -depth / 2 + 0.015);
  addRim(rollLength, 0.03, -half + rollLength / 2, depth / 2 - 0.015);
  addRim(0.03, depth, -half + 0.015, 0);
  addRim(0.03, depth, rollEnd, 0);
  // A divider between the two tracks.
  addRim(rollLength - 0.2, 0.02, -half + 0.1 + (rollLength - 0.2) / 2, 0);
  return root;
}

/** A thin painted strip that shows the slider's allowed travel (visual only). */
export function createSliderTrack(length = 0.5): Mesh {
  const strip = new Mesh(new BoxGeometry(0.03, 0.004, length), mat(0xffd23f, 0.6));
  strip.receiveShadow = true;
  return strip;
}

// --- Props. Every prop mesh is centred on its origin. ---

export const createShapeBall = () => mesh(new SphereGeometry(0.06, 28, 18), mat(0xff6b6b, 0.35));
export const createShapeCrate = () => mesh(new BoxGeometry(0.12, 0.12, 0.12), mat(0xffd23f));
export const createShapeCan = () => mesh(new CylinderGeometry(0.045, 0.045, 0.15, 24), mat(0x4ecdc4, 0.3));
/** Auto reads a BoxGeometry as a Box of the same size. 7 cm thick, so its edges stay sharp. */
export const createShapeBook = () => mesh(new BoxGeometry(0.16, 0.07, 0.22), mat(0x5e81f4, 0.8));
/** ConvexHull wraps the vertices: a faceted gem that tumbles like one. */
export const createShapeGem = () => mesh(new IcosahedronGeometry(0.07, 0), mat(0xb388eb, 0.25));

/** A mug with a handle; collides as a Cylinder (the handle is decoration). */
export function createMug(): Group {
  const root = new Group();
  const body = mesh(new CylinderGeometry(0.045, 0.04, 0.11, 24), mat(0xfafaf7, 0.35));
  const handle = mesh(new TorusGeometry(0.03, 0.009, 8, 16, Math.PI), mat(0xfafaf7, 0.35));
  handle.rotation.z = -Math.PI / 2;
  handle.position.x = 0.045;
  root.add(body, handle);
  return root;
}

/** The two-handed plank: 0.9 m long, 7 cm thick. */
export const PLANK = [0.9, 0.07, 0.16] as const;
export const createPlank = () => mesh(new BoxGeometry(...PLANK), wood);

export const createPullCube = () => mesh(new BoxGeometry(0.1, 0.1, 0.1), mat(0xff9f43));
export const createReturnCapsule = () => mesh(new CapsuleGeometry(0.035, 0.09, 6, 16), mat(0x26de81, 0.35));
export const createSliderBlock = () => mesh(new BoxGeometry(0.12, 0.07, 0.08), mat(0xffd23f, 0.4));

export const createRollBall = (color: number) => mesh(new SphereGeometry(0.05, 24, 16), mat(color, 0.4));
export const createBalloon = () => mesh(new SphereGeometry(0.08, 24, 16), mat(0xff7eb6, 0.3));

/** A potted plant (pot + leaves). Auto picks a ConvexHull for a group like this. */
export function createPottedPlant(): Group {
  const root = new Group();
  const pot = mesh(new CylinderGeometry(0.06, 0.045, 0.1, 20), mat(0xc0643c, 0.8));
  pot.position.y = -0.05;
  root.add(pot);
  const leaf = mat(0x2f9e44, 0.6);
  for (let i = 0; i < 5; i++) {
    const blade = mesh(new ConeGeometry(0.018, 0.2, 6), leaf);
    const a = (i / 5) * Math.PI * 2;
    blade.position.set(Math.cos(a) * 0.02, 0.09, Math.sin(a) * 0.02);
    blade.rotation.set(Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25);
    root.add(blade);
  }
  return root;
}
