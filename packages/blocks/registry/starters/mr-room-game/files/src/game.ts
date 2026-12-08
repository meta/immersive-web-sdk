/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Mixed reality room game: critters pop out of your real walls (detected
 * planes; a virtual ring when there are none) and you zap them with the
 * trigger/pinch or swat them with your hands before they duck back in.
 *
 * Edit CONFIG and createCritter() below; the blocks handle room surfaces,
 * spawning, hits, scoring, HUD and feedback.
 *
 * Mixed reality extras in this starter:
 * - src/play-area.ts: an anchored spawn beacon you can drag around (the
 *   centre of the play area, placed with a hit test) and the room panel.
 * - src/room-scan.ts: "Show room scan" reveals the detected planes and
 *   furniture meshes under your ray between rounds.
 */

import {
  Color,
  ConeGeometry,
  createSystem,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  World,
} from '@iwsdk/core';
import { configureBlaster } from './blocks/blaster/blaster.js';
import { game } from './blocks/game-state/game-state.js';
import { configureFeedback } from './blocks/hit-feedback/hit-feedback.js';
import { configureHud } from './blocks/hud/hud.js';
import { on } from './blocks/kit/events.js';
import { configureRoomSpawns } from './blocks/room-spawns/room-spawns.js';
import { configureTimer } from './blocks/round-timer/round-timer.js';
import { configureScore } from './blocks/score/score.js';
import { configureWaves, registerPrefab, Spawned } from './blocks/spawner/spawner.js';
import { Target, TargetMotion } from './blocks/targets/targets.js';
import { configurePlayArea, PlayAreaSystem, rehomeSpawn } from './play-area.js';
import { RoomScanSystem } from './room-scan.js';

export const CONFIG = {
  title: 'Wall Critters',
  instructions: 'Critters are poking out of your walls! Zap them with the trigger or pinch, or swat the close ones with your hands.',
  /** Seconds per round; 0 = untimed (play until out of lives). */
  roundSeconds: 60,
  /** Critters that escape before the game ends; 0 = no lives (escapes only break the combo). */
  lives: 0,
  /** Real surfaces critters use: 'wall', 'floor', 'table' or 'any'. */
  surfaces: ['wall'] as Array<'wall' | 'floor' | 'table' | 'any'>,
  waves: { interval: 2.2, minInterval: 0.9, rampPerSecond: 0.01, maxAlive: 3 },
  critter: { points: 10, radius: 0.18, lifetime: 5.5, colors: [0x7ee081, 0x8be9fd, 0xff79c6, 0xffb86c] },
  zapColor: 0x9bff6b,
  /**
   * The spawn beacon is the centre of the play area: real-surface spawns
   * prefer points within `radius` m of it; without a room scan critters use a
   * virtual ring of `fallbackRadius` m around it.
   */
  playArea: { radius: 3, fallbackRadius: 1.3 },
};

function material(color: number, emissive = 0.2): MeshStandardMaterial {
  return new MeshStandardMaterial({ color, emissive: new Color(color), emissiveIntensity: emissive, roughness: 0.5 });
}

/** A round critter facing +Z (out of the wall it spawns on). */
function createCritter(): Group {
  const { radius, colors } = CONFIG.critter;
  const color = colors[Math.floor(Math.random() * colors.length)];
  const group = new Group();
  const body = new Mesh(new SphereGeometry(radius, 24, 16), material(color));
  body.scale.set(1, 1.1, 0.85);
  group.add(body);
  for (const side of [-1, 1]) {
    const eye = new Mesh(new SphereGeometry(radius * 0.28, 12, 10), material(0xffffff, 0.4));
    eye.position.set(side * radius * 0.38, radius * 0.25, radius * 0.72);
    const pupil = new Mesh(new SphereGeometry(radius * 0.13, 10, 8), material(0x111111, 0));
    pupil.position.set(0, 0, radius * 0.22);
    eye.add(pupil);
    group.add(eye);
    const antenna = new Mesh(new ConeGeometry(radius * 0.08, radius * 0.7, 8), material(color));
    antenna.position.set(side * radius * 0.4, radius * 1.15, 0);
    antenna.rotation.z = -side * 0.35;
    group.add(antenna);
  }
  return group;
}

/** Critters grow out of the surface instead of appearing at full size. */
export class PopInSystem extends createSystem({ spawned: { required: [Spawned] } }) {
  update(): void {
    for (const entity of this.queries.spawned.entities) {
      const object = entity.object3D;
      const age = entity.getValue(Spawned, 'age') ?? 0;
      if (!object || age > 0.3 || (entity.getValue(Target, 'dying') ?? 0) > 0) continue;
      const t = Math.min(1, age / 0.25);
      object.scale.setScalar(0.05 + 0.95 * (1 - (1 - t) ** 3));
    }
  }
}

export function setupGame(world: World): void {
  // Setup comes first in a real room (drag or place the beacon, show the room scan), so the round waits for Start
  // instead of starting on the first trigger or grab.
  game.startOnFirstAction(false);
  configureHud({ title: CONFIG.title, instructions: CONFIG.instructions });
  configureTimer(CONFIG.roundSeconds);
  configureScore({ comboStep: 4, maxMultiplier: 4, storageKey: 'wall-critters-best' });
  configureBlaster({ color: CONFIG.zapColor });
  configureFeedback({ particles: 26 });
  // The virtual-room fallback comes from play-area.ts (a ring around the
  // beacon), so room-spawns only supplies real surfaces.
  configureRoomSpawns({ surfaces: CONFIG.surfaces, wallHeight: [0.8, 1.9], fallbackAfter: Infinity });
  configurePlayArea({ ...CONFIG.playArea, height: [0.8, 1.9] });

  registerPrefab('critter', {
    create: () => createCritter(),
    setup: (entity, { elapsed, point }) => {
      rehomeSpawn(entity, point);
      entity.addComponent(Target, {
        points: CONFIG.critter.points,
        radius: CONFIG.critter.radius * 1.2,
        lifetime: Math.max(3.5, CONFIG.critter.lifetime - elapsed * 0.02),
        motion: TargetMotion.Bob,
        speed: 0.8,
        amplitude: 0.04,
      });
    },
  });
  // Room surfaces win when the headset has scanned the room; otherwise the
  // beacon ring (play-area.ts) and, last, the tagged spawn-fallback node.
  configureWaves({ prefabs: ['critter'], facePlayer: false, preferProviders: true, ...CONFIG.waves });
  world.registerSystem(PopInSystem);
  world.registerSystem(RoomScanSystem);
  world.registerSystem(PlayAreaSystem);

  // Lives: each target that escapes (expires unhit) costs one; 0 disables.
  if (CONFIG.lives > 0) {
    game.setLives(CONFIG.lives);
    on('miss', ({ reason }) => {
      if (reason === 'expired') game.loseLife();
    });
  }
}
