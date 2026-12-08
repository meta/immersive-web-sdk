/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Ball toss: grab balls from a rack, throw them into a goal (a hoop here),
 * score against a round timer. Edit CONFIG and createBall(); the court lives
 * in src/scene-assets/court.scene-asset.ts and the scene JSON.
 */

import {
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  World,
} from '@iwsdk/core';
import { game } from './blocks/game-state/game-state.js';
import { configureFeedback } from './blocks/hit-feedback/hit-feedback.js';
import { on } from './blocks/kit/events.js';
import { configureHud } from './blocks/hud/hud.js';
import { configureTimer } from './blocks/round-timer/round-timer.js';
import { configureScore } from './blocks/score/score.js';
import { configureThrower } from './blocks/thrower/thrower.js';

export const CONFIG = {
  title: 'Hoop Shot',
  instructions: 'Grab a ball from the rack (squeeze or pinch), throw it through the hoop. 2 points a basket; streaks multiply.',
  roundSeconds: 60,
  /** Throws per round (0 = unlimited). With a throw limit, set roundSeconds to 0 unless the request also names a timer. */
  throws: 0,
  ballsOnRack: 4,
  ballRadius: 0.12,
};

/** An orange ball with dark seams. */
function createBall(): Group {
  const r = CONFIG.ballRadius;
  const group = new Group();
  group.add(
    new Mesh(
      new SphereGeometry(r, 28, 20),
      new MeshStandardMaterial({ color: 0xe8711c, roughness: 0.7 }),
    ),
  );
  const seam = new MeshStandardMaterial({ color: 0x2a1408, roughness: 0.8 });
  for (const [rx, ry] of [
    [0, 0],
    [Math.PI / 2, 0],
    [0, Math.PI / 2],
  ]) {
    const ring = new Mesh(new TorusGeometry(r * 1.002, r * 0.04, 6, 32), seam);
    ring.rotation.set(rx, ry, 0);
    group.add(ring);
  }
  group.traverse((child) => {
    child.castShadow = true;
  });
  return group;
}

export function setupGame(_world: World): void {
  configureHud({
    title: CONFIG.title,
    instructions: CONFIG.instructions,
    // Taking the first ball in XR starts the round (game-state); the menu's Start works too.
    startHint: 'Or just grab a ball: that starts the round.',
    result: (score, best) => `Final score ${score}${score >= best && score > 0 ? ' - new best!' : ` (best ${best})`}`,
    // Untimed rounds (a fixed number of throws) drop the clock; set combo: false if streaks mean nothing.
    cells: { time: CONFIG.roundSeconds > 0, combo: true },
  });
  configureTimer(CONFIG.roundSeconds);
  // A fixed number of throws: count releases while playing and end the round once the last ball has had time to land.
  let thrown = 0;
  on('phase', ({ phase }) => {
    if (phase === 'playing') thrown = 0;
  });
  on('throw', () => {
    if (CONFIG.throws <= 0 || !game.playing) return;
    thrown += 1;
    if (thrown >= CONFIG.throws) setTimeout(() => game.playing && game.end('All throws used'), 3500);
  });
  configureScore({ comboStep: 3, maxMultiplier: 3, storageKey: 'hoop-shot-best' });
  configureFeedback({ particles: 36 });
  configureThrower({
    perRack: CONFIG.ballsOnRack,
    radius: CONFIG.ballRadius,
    spacing: CONFIG.ballRadius * 2.15,
    rackWidth: 0.85,
    createProjectile: createBall,
  });
}
