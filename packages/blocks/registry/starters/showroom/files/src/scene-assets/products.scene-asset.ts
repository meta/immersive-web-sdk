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
  TorusGeometry,
} from '@iwsdk/core';

/**
 * Products built in code so the starter needs no model downloads. Swap any of
 * them for a GLTF: add the model in src/assets.ts and point the scene node's
 * asset at it. The scene node carries the interaction (grab type, Product info).
 */

const mat = (color: number, roughness = 0.6, metalness = 0) =>
  new MeshStandardMaterial({ color, roughness, metalness });

function finish(group: Group): Group {
  group.traverse((child) => {
    child.castShadow = true;
    child.receiveShadow = true;
  });
  return group;
}

/** Over-ear headphones, origin at their center so they turn in place. */
export function createHeadphones(): Group {
  const group = new Group();
  const shell = mat(0x23262c, 0.35, 0.3);
  const cushion = mat(0x4a4d55, 0.95);
  const metal = mat(0xc9ccd2, 0.25, 0.9);
  const band = new Mesh(new TorusGeometry(0.085, 0.011, 12, 48, Math.PI), shell);
  band.position.y = 0.0;
  group.add(band);
  const pad = new Mesh(new TorusGeometry(0.07, 0.008, 8, 40, Math.PI * 0.6), cushion);
  pad.rotation.z = Math.PI * 0.2;
  pad.scale.setScalar(1.08);
  group.add(pad);
  for (const side of [-1, 1]) {
    const yoke = new Mesh(new BoxGeometry(0.008, 0.05, 0.02), metal);
    yoke.position.set(side * 0.085, -0.02, 0);
    group.add(yoke);
    const cup = new Mesh(new CylinderGeometry(0.042, 0.045, 0.03, 32), shell);
    cup.rotation.z = Math.PI / 2;
    cup.position.set(side * 0.082, -0.06, 0);
    group.add(cup);
    const cap = new Mesh(new CylinderGeometry(0.03, 0.03, 0.004, 32), metal);
    cap.rotation.z = Math.PI / 2;
    cap.position.set(side * 0.099, -0.06, 0);
    group.add(cap);
    const ear = new Mesh(new TorusGeometry(0.034, 0.011, 10, 32), cushion);
    ear.rotation.y = Math.PI / 2;
    ear.position.set(side * 0.064, -0.06, 0);
    group.add(ear);
  }
  group.position.y = 0;
  return finish(group);
}

/** A coiled braided cable with a plug. */
export function createCableCoil(): Group {
  const group = new Group();
  const braid = mat(0xb58a4c, 0.7, 0.2);
  for (let i = 0; i < 3; i++) {
    const loop = new Mesh(new TorusGeometry(0.03 + i * 0.004, 0.0035, 6, 32), braid);
    loop.rotation.x = Math.PI / 2;
    loop.position.y = i * 0.006;
    group.add(loop);
  }
  const plug = new Mesh(new CylinderGeometry(0.004, 0.004, 0.03, 10), mat(0xc9ccd2, 0.25, 0.9));
  plug.rotation.z = Math.PI / 2;
  plug.position.set(0.045, 0.006, 0);
  group.add(plug);
  return finish(group);
}

/** A hard-shell travel case with a zip line and a brass pull. */
export function createTravelCase(): Group {
  const group = new Group();
  const shell = new Mesh(new SphereGeometry(0.1, 32, 16), mat(0x6f7d76, 0.85));
  shell.scale.set(1, 0.36, 0.82);
  group.add(shell);
  const zip = new Mesh(new TorusGeometry(0.1, 0.003, 6, 48), mat(0x2d3036, 0.6));
  zip.rotation.x = Math.PI / 2;
  zip.scale.set(1.0, 0.82, 1);
  group.add(zip);
  const pull = new Mesh(new BoxGeometry(0.02, 0.006, 0.01), mat(0xb58a4c, 0.35, 0.85));
  pull.position.set(0.1, 0, 0);
  group.add(pull);
  return finish(group);
}

/** A ceramic mug, origin on its base. */
export function createMug(color = 0xd9a46b): Group {
  const group = new Group();
  const glaze = mat(color, 0.4);
  const body = new Mesh(new CylinderGeometry(0.042, 0.038, 0.1, 32, 1, true), glaze);
  body.position.y = 0.05;
  group.add(body);
  const base = new Mesh(new CylinderGeometry(0.038, 0.038, 0.008, 32), glaze);
  base.position.y = 0.004;
  group.add(base);
  const inside = new Mesh(new CylinderGeometry(0.039, 0.036, 0.004, 32), mat(0xf3eadb, 0.4));
  inside.position.y = 0.012;
  group.add(inside);
  const handle = new Mesh(new TorusGeometry(0.026, 0.007, 8, 20, Math.PI * 1.2), glaze);
  handle.rotation.z = -Math.PI * 0.6;
  handle.position.set(0.046, 0.055, 0);
  group.add(handle);
  return finish(group);
}

export const createMugTerracotta = () => createMug(0xc76a4f);
export const createMugSage = () => createMug(0x8aa38b);
export const createMugInk = () => createMug(0x3f566e);

/** A pocket speaker with a fabric grille, origin on its base. */
export function createPocketSpeaker(): Group {
  const group = new Group();
  const body = new Mesh(new CylinderGeometry(0.045, 0.045, 0.14, 32), mat(0xd8a32b, 0.9));
  body.position.y = 0.07;
  group.add(body);
  for (const y of [0.004, 0.136]) {
    const cap = new Mesh(new CylinderGeometry(0.047, 0.047, 0.008, 32), mat(0x2d3036, 0.4, 0.3));
    cap.position.y = y;
    group.add(cap);
  }
  const button = new Mesh(new CylinderGeometry(0.012, 0.012, 0.004, 16), mat(0xf3eadb, 0.5));
  button.position.y = 0.142;
  group.add(button);
  return finish(group);
}

/** A lounge armchair, origin on the floor, front facing +Z. */
export function createArmchair(): Group {
  const group = new Group();
  const fabric = mat(0xb3263a, 0.95);
  const wood = mat(0x8a5a36, 0.55);
  const add = (mesh: Mesh, x: number, y: number, z: number) => {
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  for (const x of [-0.3, 0.3]) {
    for (const z of [-0.28, 0.28]) {
      add(new Mesh(new CylinderGeometry(0.02, 0.014, 0.2, 10), wood), x, 0.1, z).rotation.set(z > 0 ? 0.12 : -0.12, 0, x > 0 ? -0.12 : 0.12);
    }
  }
  add(new Mesh(new BoxGeometry(0.72, 0.16, 0.66), fabric), 0, 0.28, 0);
  add(new Mesh(new BoxGeometry(0.6, 0.08, 0.56), fabric), 0, 0.4, 0.04);
  add(new Mesh(new BoxGeometry(0.72, 0.5, 0.14), fabric), 0, 0.6, -0.27).rotation.x = -0.12;
  for (const x of [-0.33, 0.33]) add(new Mesh(new BoxGeometry(0.08, 0.2, 0.6), fabric), x, 0.45, 0);
  return finish(group);
}

/** A fabric-wrapped smart speaker with a light ring, origin on its base. */
export function createSmartSpeaker(): Group {
  const group = new Group();
  const body = new Mesh(new CylinderGeometry(0.06, 0.065, 0.2, 32), mat(0x5b6670, 0.95));
  body.position.y = 0.1;
  group.add(body);
  const top = new Mesh(new CylinderGeometry(0.06, 0.06, 0.01, 32), mat(0x2d3036, 0.4, 0.3));
  top.position.y = 0.205;
  group.add(top);
  const ring = new Mesh(
    new TorusGeometry(0.045, 0.004, 8, 40),
    new MeshStandardMaterial({ color: 0x1a1a1a, emissive: 0x5ee7ff, emissiveIntensity: 1.2 }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.211;
  group.add(ring);
  return finish(group);
}

/** A smart bulb on a little stand, origin on its base. */
export function createSmartBulb(): Group {
  const group = new Group();
  const base = new Mesh(new CylinderGeometry(0.035, 0.04, 0.03, 24), mat(0x2d3036, 0.4, 0.3));
  base.position.y = 0.015;
  group.add(base);
  const neck = new Mesh(new CylinderGeometry(0.018, 0.022, 0.04, 20), mat(0xc9ccd2, 0.25, 0.9));
  neck.position.y = 0.05;
  group.add(neck);
  const glass = new Mesh(
    new SphereGeometry(0.04, 28, 20),
    new MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffd89a, emissiveIntensity: 0.9, roughness: 0.2 }),
  );
  glass.position.y = 0.1;
  group.add(glass);
  return finish(group);
}
