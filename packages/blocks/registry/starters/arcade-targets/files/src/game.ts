/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Arcade target game: targets appear in the `spawn_area`, the player shoots
 * them for points before they vanish, combos multiply the score, and a timed
 * round ends on a results menu.
 *
 * This file is the game. The blocks under src/blocks/ provide the loop,
 * spawning, hit detection, scoring, HUD and feedback; edit the CONFIG and the
 * prefab builders below to make it your game.
 */

import {
  CircleGeometry,
  Color,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  World,
} from '@iwsdk/core';
import { configureBlaster } from './blocks/blaster/blaster.js';
import { game } from './blocks/game-state/game-state.js';
import { configureFeedback } from './blocks/hit-feedback/hit-feedback.js';
import { configureHud } from './blocks/hud/hud.js';
import { on } from './blocks/kit/events.js';
import { configureTimer } from './blocks/round-timer/round-timer.js';
import { configureScore } from './blocks/score/score.js';
import { configureWaves, registerPrefab } from './blocks/spawner/spawner.js';
import { Target, TargetMotion } from './blocks/targets/targets.js';

export const CONFIG = {
  title: 'Target Rush',
  instructions: 'Shoot the targets before they fade. Gold is worth more; never hit a bomb. Pull the trigger, pinch, or click.',
  /** Seconds per round; 0 = untimed (endless, survival with lives). */
  roundSeconds: 60,
  /** Escaped targets that end the game; 0 = no lives. */
  lives: 0,
  waves: { interval: 1.2, minInterval: 0.5, rampPerSecond: 0.01, maxAlive: 5 },
  /** Lifetimes leave a first-time player time to find, aim and hit (in VR that takes 2-3 s). */
  target: { points: 10, radius: 0.3, lifetime: 5.5, color: 0xff4f6d },
  bonus: { points: 50, radius: 0.2, lifetime: 3.5, color: 0xffd23f, weight: 0.6 },
  bomb: { points: -30, radius: 0.22, lifetime: 3.5, weight: 0.5 },
  beamColor: 0x5ee7ff,
};

function material(color: number, emissive = 0.35): MeshStandardMaterial {
  return new MeshStandardMaterial({
    color,
    emissive: new Color(color),
    emissiveIntensity: emissive,
    roughness: 0.35,
    metalness: 0.1,
  });
}

/** A bullseye facing +Z (the spawner turns it toward the player). */
function createBullseye(radius: number, color: number): Group {
  const group = new Group();
  const rings = [color, 0xffffff, color, 0xffffff];
  rings.forEach((ringColor, i) => {
    const r = radius * (1 - i * 0.24);
    const disc = new Mesh(new CircleGeometry(r, 40), material(ringColor, 0.25));
    disc.position.z = i * 0.004;
    group.add(disc);
  });
  const rim = new Mesh(new TorusGeometry(radius, radius * 0.08, 10, 40), material(0x1d1f2b, 0.05));
  group.add(rim);
  const back = new Mesh(new CircleGeometry(radius, 40), material(0x1d1f2b, 0));
  back.rotation.y = Math.PI;
  group.add(back);
  return group;
}

function createBomb(radius: number): Group {
  const group = new Group();
  group.add(new Mesh(new SphereGeometry(radius, 24, 16), material(0x15161d, 0)));
  const spikes = new Mesh(new IcosahedronGeometry(radius * 1.18, 0), material(0xff2a2a, 0.9));
  spikes.scale.setScalar(0.92);
  (spikes.material as MeshStandardMaterial).wireframe = true;
  group.add(spikes);
  return group;
}

/** Wire the blocks for this game. Called once from src/index.ts. */
export function setupGame(_world: World): void {
  // The first trigger pull in XR starts the round (game-state); the menu's Start works too.
  configureHud({ title: CONFIG.title, instructions: CONFIG.instructions, startHint: 'Or just shoot: your first shot starts the round.' });
  configureTimer(CONFIG.roundSeconds);
  configureScore({ comboStep: 5, maxMultiplier: 4, storageKey: 'target-rush-best' });
  configureBlaster({ color: CONFIG.beamColor, missOnEmptyShot: false });
  configureFeedback({ particles: 30 });

  registerPrefab('target', {
    create: () => createBullseye(CONFIG.target.radius, CONFIG.target.color),
    setup: (entity, { elapsed }) =>
      entity.addComponent(Target, {
        points: CONFIG.target.points,
        radius: CONFIG.target.radius,
        lifetime: Math.max(3.5, CONFIG.target.lifetime - elapsed * 0.02),
        motion: Math.random() < 0.5 ? TargetMotion.Bob : TargetMotion.Strafe,
        speed: 0.35 + Math.random() * 0.4,
        amplitude: 0.15 + Math.random() * 0.2,
      }),
    weight: 3,
  });
  registerPrefab('bonus', {
    create: () => createBullseye(CONFIG.bonus.radius, CONFIG.bonus.color),
    setup: (entity) =>
      entity.addComponent(Target, {
        points: CONFIG.bonus.points,
        radius: CONFIG.bonus.radius,
        lifetime: CONFIG.bonus.lifetime,
        motion: TargetMotion.Orbit,
        speed: 0.5,
        amplitude: 0.35,
      }),
    weight: CONFIG.bonus.weight,
  });
  registerPrefab('bomb', {
    create: () => createBomb(CONFIG.bomb.radius),
    setup: (entity) =>
      entity.addComponent(Target, {
        points: CONFIG.bomb.points,
        radius: CONFIG.bomb.radius,
        lifetime: CONFIG.bomb.lifetime,
        missOnExpire: false,
        motion: TargetMotion.Bob,
        speed: 0.3,
        amplitude: 0.1,
      }),
    weight: CONFIG.bomb.weight,
  });
  configureWaves({ prefabs: ['target', 'bonus', 'bomb'], ...CONFIG.waves });

  // Lives: each target that escapes (expires unhit) costs one; 0 disables.
  if (CONFIG.lives > 0) {
    game.setLives(CONFIG.lives);
    on('miss', ({ reason }) => {
      if (reason === 'expired') game.loseLife();
    });
  }
}
