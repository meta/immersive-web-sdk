/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Physics toy box: a table of grabbable physics props to stack, throw and
 * knock over, a dispenser for more, and a reset. Edit CONFIG and the toy
 * builders below; the toy-box block handles physics, grabbing and reset.
 *
 * Around the player, three more stations are authored entirely in the scene
 * JSON (PhysicsBody, PhysicsShape, grab components, Resettable on each node):
 * shapes (left bench), grab styles (right bench) and forces (the lane behind
 * you). This file only fills their labels (STATIONS) and wires the Push pad.
 */

import {
  BoxGeometry,
  createSystem,
  CylinderGeometry,
  Grabbed,
  Mesh,
  MeshStandardMaterial,
  PhysicsManipulation,
  PhysicsShapeType,
  SphereGeometry,
  UIKit,
  UIKitMLAsset,
  VisibilityState,
  World,
} from '@iwsdk/core';
import { playCue } from './blocks/kit/sfx.js';
import { exposeDebug } from './blocks/kit/debug.js';
import { dispenseToy, makeToy, registerToy, resetToys, setMaxToys, toyCount } from './blocks/toy-box/toy-box.js';

export const CONFIG = {
  title: 'Toy Box',
  maxToys: 40,
  /** A starting tower on the table: rows x columns of blocks. */
  tower: { rows: 5, columns: 3, block: 0.12 },
  palette: [0xff6b6b, 0xffd23f, 0x4ecdc4, 0x5e81f4, 0xb388eb],
  /** Height of the table top (matches the play-table node in the scene). */
  tableTop: 0.78,
  /** Impulse (N s, along +x) the Push pad gives each lane ball; balls weigh about 0.26 kg. */
  pushImpulse: 0.4,
  /** Scene nodes the Push pad pushes. */
  pushed: ['force-ball-free', 'force-ball-damped'],
};

/**
 * Station labels, keyed by scene node id (each node instantiates
 * ui/station-label.uikitml). Printable ASCII only. A station with `action`
 * shows a button; ACTIONS below says what it does.
 */
export const STATIONS: Record<string, { title: string; body: string; action?: string }> = {
  'label-stack': {
    title: 'Stack and spawn',
    body: 'Physics steps at 90 Hz here (physics.updateFrequency, default 60): smaller steps keep the tower steady. Spawn drops toys in; Reset puts everything back.',
  },
  'label-shapes': {
    title: 'Collision shapes',
    body: 'Ball: Sphere. Crate: Box. Can: Cylinder. Book: Auto (size read from its mesh). Gem: ConvexHull. This bench and the floor are static TriMesh.',
  },
  'label-grab': {
    title: 'Grab styles',
    body: 'Mug: one hand, up close. Plank: two hands. Cube: distance pull. Capsule: distance pull, returns to origin. Slider: stays on its track, turns 45 deg.',
  },
  'label-forces': {
    title: 'Forces and damping',
    body: 'Push gives both balls the same impulse (PhysicsManipulation force). Grey ball: damping 3. Balloon: gravityFactor 0.15. Plant: gravityFactor 2.',
    action: 'Push',
  },
};

const ACTIONS: Record<string, (world: World) => void> = {
  Push: (world) => pushBalls(world),
};

/** Push the lane balls with a one-shot impulse (PhysicsManipulation.force). */
export function pushBalls(world: World): number {
  let pushed = 0;
  for (const id of CONFIG.pushed) {
    const entity = world.getSceneEntity(id);
    if (!entity || entity.hasComponent(Grabbed)) continue;
    // The physics system applies the force once and removes the component.
    entity.addComponent(PhysicsManipulation, { force: [CONFIG.pushImpulse, 0, 0] });
    pushed++;
  }
  playCue(pushed ? 'shoot' : 'miss');
  return pushed;
}

/** A soft tick whenever any prop is picked up, so every grab is audible. */
class GrabCueSystem extends createSystem({ held: { required: [Grabbed] } }) {
  init(): void {
    this.cleanupFuncs.push(this.queries.held.subscribe('qualify', () => playCue('tick')));
  }
}

const color = (i: number) => CONFIG.palette[i % CONFIG.palette.length];
const mat = (c: number) => new MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.05 });

function crate(size: number, c: number): Mesh {
  const mesh = new Mesh(new BoxGeometry(size, size, size), mat(c));
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

function ball(radius: number, c: number): Mesh {
  const mesh = new Mesh(new SphereGeometry(radius, 24, 16), mat(c));
  mesh.castShadow = true;
  return mesh;
}

function can(radius: number, height: number, c: number): Mesh {
  const mesh = new Mesh(new CylinderGeometry(radius, radius, height, 24), mat(c));
  mesh.castShadow = true;
  return mesh;
}

let toyIndex = 0;

export function setupGame(world: World): void {
  setMaxToys(CONFIG.maxToys);
  registerToy('crate', {
    create: () => crate(0.14, color(toyIndex++)),
    shape: PhysicsShapeType.Box,
    dimensions: [0.14, 0.14, 0.14],
    density: 0.6,
  });
  registerToy('ball', {
    create: () => ball(0.07, color(toyIndex++)),
    shape: PhysicsShapeType.Sphere,
    dimensions: [0.07, 0, 0],
    restitution: 0.6,
  });
  registerToy('can', {
    create: () => can(0.05, 0.14, color(toyIndex++)),
    shape: PhysicsShapeType.Cylinder,
    dimensions: [0.05, 0.14, 0],
    density: 0.4,
  });

  // Starting tower: scene-independent so it always sits on the table.
  const { rows, columns, block } = CONFIG.tower;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const mesh = crate(block, color(r + c));
      mesh.position.set(
        (c - (columns - 1) / 2) * (block + 0.004) - 0.25,
        CONFIG.tableTop + block / 2 + r * (block + 0.002) + 0.003,
        -0.85,
      );
      const entity = world.createTransformEntity(mesh);
      makeToy(entity, {
        shape: PhysicsShapeType.Box,
        dimensions: [block, block, block],
        density: 0.5,
      });
    }
  }
  for (let i = 0; i < 3; i++) {
    const mesh = ball(0.06, color(i + 2));
    mesh.position.set(0.35 + i * 0.14, CONFIG.tableTop + 0.07, -0.75);
    makeToy(world.createTransformEntity(mesh), {
      shape: PhysicsShapeType.Sphere,
      dimensions: [0.06, 0, 0],
      restitution: 0.6,
    });
  }

  wirePanel(world);
  wireStations(world);
  world.registerSystem(GrabCueSystem);
}

function wireStations(world: World): void {
  for (const [id, station] of Object.entries(STATIONS)) {
    const panel = world.getSceneObject<UIKitMLAsset>(id);
    if (!panel) continue;
    panel.getElementById<UIKit.Text>('station-title')?.setProperties({ text: station.title });
    panel.getElementById<UIKit.Text>('station-body')?.setProperties({ text: station.body });
    const button = panel.getElementById('station-action');
    const run = station.action ? ACTIONS[station.action] : undefined;
    if (!button || !station.action || !run) continue;
    panel.getElementById<UIKit.Text>('station-action-label')?.setProperties({ text: station.action });
    button.setProperties({ display: 'flex' });
    button.addEventListener('click', () => run(world));
  }
}

function wirePanel(world: World): void {
  const panel = world.getSceneObject<UIKitMLAsset>('toy-panel');
  if (!panel) return;
  const count = panel.getElementById<UIKit.Text>('toy-count');
  const title = panel.getElementById<UIKit.Text>('toy-title');
  const spawn = panel.getElementById('toy-spawn');
  const reset = panel.getElementById('toy-reset');
  const xr = panel.getElementById('toy-xr');
  title?.setProperties({ text: CONFIG.title });
  const refresh = () => {
    const toys = toyCount();
    count?.setProperties({ text: `${toys} extra toy${toys === 1 ? '' : 's'}` });
  };
  spawn?.addEventListener('click', () => {
    if (!dispenseToy()) playCue('miss');
    refresh();
  });
  reset?.addEventListener('click', () => {
    resetToys();
    refresh();
  });
  xr?.addEventListener('click', () => world.launchXR());
  world.visibilityState.subscribe((state) => {
    const inXR = state !== VisibilityState.NonImmersive;
    xr?.setProperties({ display: inXR || !world.xrEnabled ? 'none' : 'flex' });
  });
  exposeDebug('toyBox', {
    spawn: () => Boolean(dispenseToy()),
    reset: resetToys,
    count: toyCount,
    push: () => pushBalls(world),
  });
  refresh();
}
