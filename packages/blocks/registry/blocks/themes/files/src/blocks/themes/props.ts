/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Procedural set dressing for `iwsdk-blocks theme <preset>`. Every factory is
 * deterministic and side-effect free because the asset manifest is evaluated
 * by both the app and the editor.
 */

import {
  BoxGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  SphereGeometry,
  TorusGeometry,
} from '@iwsdk/core';

function mat(color: number, options: { emissive?: number; roughness?: number; metalness?: number } = {}) {
  return new MeshStandardMaterial({
    color,
    roughness: options.roughness ?? 0.8,
    metalness: options.metalness ?? 0,
    emissive: new Color(options.emissive !== undefined ? color : 0x000000),
    emissiveIntensity: options.emissive ?? 0,
  });
}

function add(group: Group, mesh: Mesh, x = 0, y = 0, z = 0): Mesh {
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

/** Small deterministic PRNG so props vary without breaking manifest determinism. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function ground(color: number, radius = 14): Group {
  const group = new Group();
  const disc = new Mesh(new CircleGeometry(radius, 64), mat(color, { roughness: 0.95 }));
  disc.rotation.x = -Math.PI / 2;
  // Just above the scaffold floor so it wins the depth test.
  disc.position.y = 0.004;
  disc.receiveShadow = true;
  group.add(disc);
  return group;
}

// ---------------------------------------------------------------- night-fog

export const createNightGround = () => ground(0x23302a);

export function createGravestone(): Group {
  const g = new Group();
  const stone = mat(0x6b6f73, { roughness: 0.95 });
  add(g, new Mesh(new BoxGeometry(0.45, 0.6, 0.12), stone), 0, 0.3, 0);
  const top = add(g, new Mesh(new CylinderGeometry(0.225, 0.225, 0.12, 20, 1, false, 0, Math.PI), stone), 0, 0.6, 0);
  top.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  add(g, new Mesh(new BoxGeometry(0.6, 0.06, 0.3), stone), 0, 0.03, 0.04);
  return g;
}

export function createDeadTree(): Group {
  const g = new Group();
  const bark = mat(0x2b2420, { roughness: 1 });
  add(g, new Mesh(new CylinderGeometry(0.08, 0.16, 2.6, 8), bark), 0, 1.3, 0);
  const r = rng(7);
  for (let i = 0; i < 5; i++) {
    const branch = add(g, new Mesh(new CylinderGeometry(0.02, 0.05, 0.9, 6), bark), 0, 1.4 + i * 0.25, 0);
    branch.rotation.set(0.9 + r() * 0.4, i * 1.3, 0);
    branch.translateY(0.4);
  }
  return g;
}

export function createMoon(): Group {
  const g = new Group();
  add(g, new Mesh(new SphereGeometry(1.4, 32, 16), mat(0xe8ecf2, { emissive: 1.1 })), 0, 0, 0);
  return g;
}

// ---------------------------------------------------------------- carnival

export const createCarnivalGround = () => ground(0x8a5a3c);

export function createBooth(): Group {
  const g = new Group();
  const wood = mat(0xb07a46);
  for (const x of [-1.6, 1.6]) add(g, new Mesh(new BoxGeometry(0.12, 2.8, 0.12), wood), x, 1.4, 0);
  add(g, new Mesh(new BoxGeometry(3.4, 1.0, 0.25), mat(0xc0392b)), 0, 0.5, 0);
  const stripes = [0xffffff, 0xe74c3c];
  for (let i = 0; i < 8; i++) {
    const s = add(g, new Mesh(new BoxGeometry(0.43, 0.06, 0.9), mat(stripes[i % 2])), -1.5 + i * 0.43, 2.85, 0.25);
    s.rotation.x = 0.35;
  }
  for (let i = 0; i < 7; i++) {
    add(g, new Mesh(new SphereGeometry(0.06, 12, 8), mat(0xffe08a, { emissive: 1.4 })), -1.5 + i * 0.5, 2.6, 0.5);
  }
  return g;
}

export function createBunting(): Group {
  const g = new Group();
  const colors = [0xe74c3c, 0xf1c40f, 0x3498db, 0x2ecc71, 0x9b59b6];
  for (let i = 0; i < 12; i++) {
    const flag = add(g, new Mesh(new ConeGeometry(0.12, 0.28, 3), mat(colors[i % colors.length])), -3 + i * 0.55, 0, 0);
    flag.rotation.z = Math.PI;
    flag.position.y = -Math.sin((i / 11) * Math.PI) * 0.35;
  }
  return g;
}

export function createBarrel(): Group {
  const g = new Group();
  add(g, new Mesh(new CylinderGeometry(0.3, 0.3, 0.8, 18), mat(0x8e5b32)), 0, 0.4, 0);
  for (const y of [0.15, 0.65]) add(g, new Mesh(new TorusGeometry(0.305, 0.02, 6, 24), mat(0x444444, { metalness: 0.6 })), 0, y, 0).rotation.x = Math.PI / 2;
  return g;
}

// ---------------------------------------------------------------- neon

export const createNeonGround = () => ground(0x0c0b1d);

export function createNeonPillar(): Group {
  const g = new Group();
  add(g, new Mesh(new BoxGeometry(0.25, 3.2, 0.25), mat(0x15132b, { roughness: 0.4 })), 0, 1.6, 0);
  for (const [x, color] of [[-0.14, 0xff3cac], [0.14, 0x2bd2ff]] as const) {
    add(g, new Mesh(new BoxGeometry(0.03, 3.1, 0.03), mat(color, { emissive: 2.2 })), x, 1.6, 0.13);
  }
  return g;
}

export function createNeonArch(): Group {
  const g = new Group();
  const arch = add(g, new Mesh(new TorusGeometry(2.2, 0.05, 8, 48, Math.PI), mat(0xff3cac, { emissive: 2 })), 0, 0, 0);
  arch.rotation.z = 0;
  return g;
}

export function createNeonGrid(): Group {
  const g = new Group();
  const line = mat(0x2bd2ff, { emissive: 1.4 });
  for (let i = -6; i <= 6; i++) {
    add(g, new Mesh(new BoxGeometry(0.02, 0.005, 16), line), i * 1.2, 0.006, -4);
  }
  for (let j = 0; j < 12; j++) add(g, new Mesh(new BoxGeometry(14.4, 0.005, 0.02), line), 0, 0.006, 2 - j * 1.2);
  return g;
}

// ---------------------------------------------------------------- meadow

export const createMeadowGround = () => ground(0x6fa35a);

export function createTree(): Group {
  const g = new Group();
  add(g, new Mesh(new CylinderGeometry(0.12, 0.18, 1.6, 10), mat(0x7a5232)), 0, 0.8, 0);
  const leaves = mat(0x4f9a46, { roughness: 0.9 });
  add(g, new Mesh(new IcosahedronGeometry(0.9, 1), leaves), 0, 2.0, 0);
  add(g, new Mesh(new IcosahedronGeometry(0.6, 1), leaves), 0.45, 1.7, 0.2);
  return g;
}

export function createBush(): Group {
  const g = new Group();
  const leaves = mat(0x5aa84f, { roughness: 0.9 });
  add(g, new Mesh(new IcosahedronGeometry(0.42, 1), leaves), 0, 0.32, 0);
  add(g, new Mesh(new IcosahedronGeometry(0.3, 1), leaves), 0.35, 0.24, 0.1);
  return g;
}

export function createFlowers(): Group {
  const g = new Group();
  const r = rng(11);
  const colors = [0xff8fb1, 0xffe066, 0xffffff, 0xb28dff];
  for (let i = 0; i < 14; i++) {
    const x = (r() - 0.5) * 1.6;
    const z = (r() - 0.5) * 1.6;
    add(g, new Mesh(new CylinderGeometry(0.008, 0.008, 0.25, 4), mat(0x3d7a35)), x, 0.125, z);
    add(g, new Mesh(new SphereGeometry(0.045, 8, 6), mat(colors[i % colors.length])), x, 0.26, z);
  }
  return g;
}

export function createRock(): Group {
  const g = new Group();
  const rock = add(g, new Mesh(new DodecahedronGeometry(0.4, 0), mat(0x8d8f94, { roughness: 1 })), 0, 0.22, 0);
  rock.scale.set(1.3, 0.7, 1);
  return g;
}

// ---------------------------------------------------------------- snow

export const createSnowGround = () => ground(0xeef3f8);

export function createSnowPine(): Group {
  const g = new Group();
  add(g, new Mesh(new CylinderGeometry(0.1, 0.14, 0.7, 8), mat(0x6b4a2f)), 0, 0.35, 0);
  const needles = mat(0x2f5d45, { roughness: 0.9 });
  const snow = mat(0xf7fbff, { roughness: 1 });
  [
    [1.0, 0.9, 1.05],
    [0.78, 0.8, 1.65],
    [0.52, 0.7, 2.2],
  ].forEach(([radius, height, y]) => {
    add(g, new Mesh(new ConeGeometry(radius, height, 9), needles), 0, y, 0);
    // A snow cap on the upper half of each tier.
    add(g, new Mesh(new ConeGeometry(radius * 0.55, height * 0.45, 9), snow), 0, y + height * 0.3, 0);
  });
  return g;
}

export function createSnowMound(): Group {
  const g = new Group();
  const snow = mat(0xf2f6fb, { roughness: 1 });
  const big = add(g, new Mesh(new SphereGeometry(0.6, 16, 10), snow), 0, 0, 0);
  big.scale.set(1.4, 0.45, 1);
  const small = add(g, new Mesh(new SphereGeometry(0.35, 14, 8), snow), 0.6, 0, 0.25);
  small.scale.set(1.2, 0.5, 1);
  return g;
}

// ---------------------------------------------------------------- space

export const createSpaceGround = () => ground(0x2a2d36);

export function createPlanet(): Group {
  const g = new Group();
  add(g, new Mesh(new SphereGeometry(1.6, 32, 16), mat(0xd9824a, { emissive: 0.25 })), 0, 0, 0);
  const ring = add(g, new Mesh(new TorusGeometry(2.6, 0.12, 4, 64), mat(0xe8d3a8, { emissive: 0.3 })), 0, 0, 0);
  ring.rotation.x = Math.PI / 2.4;
  return g;
}

export function createMoonlet(): Group {
  const g = new Group();
  add(g, new Mesh(new SphereGeometry(0.7, 24, 12), mat(0x7fb3ff, { emissive: 0.35 })), 0, 0, 0);
  return g;
}

export function createAsteroid(): Group {
  const g = new Group();
  const a = add(g, new Mesh(new DodecahedronGeometry(0.5, 0), mat(0x5b5550, { roughness: 1 })), 0, 0.3, 0);
  a.scale.set(1.2, 0.8, 1);
  return g;
}

/**
 * A cockpit around the player (origin at their feet, facing -Z): floor plate,
 * angled dashboard with glowing screens, side consoles and canopy ribs, so
 * "my ship" requests read as being inside a ship.
 */
export function createCockpit(): Group {
  const g = new Group();
  const hull = mat(0x3a3f4b, { roughness: 0.6, metalness: 0.5 });
  const trim = mat(0x22262e, { roughness: 0.5, metalness: 0.6 });
  const floor = add(g, new Mesh(new CircleGeometry(1.3, 48), trim), 0, 0.006, 0);
  floor.rotation.x = -Math.PI / 2;
  const dash = add(g, new Mesh(new BoxGeometry(1.5, 0.08, 0.5), hull), 0, 0.88, -0.7);
  dash.rotation.x = 0.35;
  for (const [x, color] of [[-0.42, 0x5ee7ff], [0, 0xffb347], [0.42, 0x5ee7ff]] as const) {
    const screen = add(g, new Mesh(new BoxGeometry(0.3, 0.01, 0.2), mat(color, { emissive: 1.4 })), x, 0.93, -0.68);
    screen.rotation.x = 0.35;
  }
  add(g, new Mesh(new BoxGeometry(1.5, 0.85, 0.1), trim), 0, 0.42, -0.93);
  for (const x of [-0.95, 0.95]) {
    add(g, new Mesh(new BoxGeometry(0.28, 0.7, 1.0), hull), x, 0.35, -0.3);
  }
  // Canopy ribs: half-torus arcs over the player.
  for (const z of [-0.95, -0.2]) {
    const rib = add(g, new Mesh(new TorusGeometry(1.3, 0.035, 6, 32, Math.PI), trim), 0, 0.95, z);
    rib.castShadow = false;
  }
  return g;
}

/** Near-black floor that hides the scaffold floor, so space reads as a void. */
export function createVoidFloor(): Group {
  return ground(0x05060b, 30);
}

export function createStarfield(): Group {
  const g = new Group();
  const r = rng(23);
  const star = mat(0xffffff, { emissive: 2 });
  const geometry = new SphereGeometry(0.06, 6, 4);
  for (let i = 0; i < 120; i++) {
    const theta = r() * Math.PI * 2;
    const phi = r() * Math.PI * 0.45;
    const radius = 30;
    const mesh = new Mesh(geometry, star);
    mesh.position.set(Math.cos(theta) * Math.sin(phi) * radius, Math.cos(phi) * radius * 0.6 + 4, Math.sin(theta) * Math.sin(phi) * radius);
    g.add(mesh);
  }
  return g;
}

// ---------------------------------------------------------------- gym

export const createGymGround = () => ground(0xc8915a);

export function createBleachers(): Group {
  const g = new Group();
  const seat = mat(0x2e6fb7);
  for (let i = 0; i < 4; i++) add(g, new Mesh(new BoxGeometry(4, 0.12, 0.45), seat), 0, 0.35 + i * 0.4, -i * 0.45);
  add(g, new Mesh(new BoxGeometry(4, 1.8, 0.1), mat(0x9aa3ad, { metalness: 0.4 })), 0, 0.9, -1.75);
  return g;
}

export function createBanner(): Group {
  const g = new Group();
  add(g, new Mesh(new BoxGeometry(1.2, 2.0, 0.03), mat(0xd63b3b)), 0, 0, 0);
  add(g, new Mesh(new BoxGeometry(1.0, 0.25, 0.035), mat(0xffffff)), 0, 0.5, 0);
  return g;
}

// ---------------------------------------------------------------- cozy

export const createCozyGround = () => ground(0xb69a7a);

export function createRug(): Group {
  const g = new Group();
  const rug = new Mesh(new CircleGeometry(1.6, 48), mat(0x8c4a5e, { roughness: 1 }));
  rug.rotation.x = -Math.PI / 2;
  rug.position.y = 0.006;
  rug.receiveShadow = true;
  g.add(rug);
  return g;
}

export function createSofa(): Group {
  const g = new Group();
  const fabric = mat(0x4f6d7a, { roughness: 0.95 });
  add(g, new Mesh(new BoxGeometry(2, 0.45, 0.9), fabric), 0, 0.3, 0);
  add(g, new Mesh(new BoxGeometry(2, 0.6, 0.2), fabric), 0, 0.75, -0.35);
  for (const x of [-0.95, 0.95]) add(g, new Mesh(new BoxGeometry(0.2, 0.55, 0.9), fabric), x, 0.5, 0);
  return g;
}

export function createFloorLamp(): Group {
  const g = new Group();
  add(g, new Mesh(new CylinderGeometry(0.18, 0.2, 0.04, 20), mat(0x333333, { metalness: 0.5 })), 0, 0.02, 0);
  add(g, new Mesh(new CylinderGeometry(0.015, 0.015, 1.5, 8), mat(0x333333, { metalness: 0.5 })), 0, 0.77, 0);
  add(g, new Mesh(new ConeGeometry(0.25, 0.3, 20, 1, true), mat(0xf4e3c1, { emissive: 0.8 })), 0, 1.6, 0);
  return g;
}

export function createShelf(): Group {
  const g = new Group();
  const wood = mat(0x9c7350);
  for (let i = 0; i < 4; i++) add(g, new Mesh(new BoxGeometry(1.2, 0.04, 0.35), wood), 0, 0.1 + i * 0.45, 0);
  for (const x of [-0.6, 0.6]) add(g, new Mesh(new BoxGeometry(0.04, 1.5, 0.35), wood), x, 0.75, 0);
  const r = rng(5);
  const colors = [0xe76f51, 0x2a9d8f, 0xe9c46a, 0x264653];
  for (let i = 0; i < 9; i++) {
    add(g, new Mesh(new BoxGeometry(0.06, 0.28, 0.22), mat(colors[i % 4])), -0.5 + i * 0.12, 0.26 + Math.floor(r() * 3) * 0.45, 0);
  }
  return g;
}

export type PropFactory = () => Object3D;
