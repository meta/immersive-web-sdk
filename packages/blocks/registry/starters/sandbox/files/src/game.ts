/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Sandbox starter: a themed room, a welcome/status panel and the building blocks, for any request that no
 * other starter fits. Replace the EXPERIENCE section with the request; keep the rest.
 *
 * Blocks already installed (USAGE: `npx --no-install iwsdk-blocks info <block>`):
 *   room   buildRoom(world, { style, size, sign, floor }) walkable themed room, walls block the player
 *   props  makeProp(kind, { variant, color })          ~45 good-looking models (fish, flower, bat, car, fan, ...)
 *   panel  createPanel(world, { title, rows })         UI panels: text, stats, buttons, bars, charts, lists
 *   motion wander/seek/orbit/bob/spin/tween/pulse, createMusic, sfx
 *   fx     burst/confetti/splash/popText/celebrate, stream (hose, fan, fountain) with hits, glow/flash/trail
 *   held   holdTool(world, obj, { hand }) -> swingHit / rub / block / onTrigger; pickable tools;
 *          pressable(world, obj, { onPress, toggle }) for 3D buttons and switches; lever(..., { onPull }) for pulls
 * Readouts (strokes, par, lives, score) go on the panel below. Optional: npx --no-install iwsdk-blocks add score hit-feedback --force;
 * the hud block (arcade SCORE/TIME/COMBO/BEST board) is opt-in: add it only when the request wants one and configure only those rows.
 * There is no Start gate: the player's first real action (or the first scored()/missed()) starts the round and its clock;
 * Start on the panel restarts. Never answer an action with "Press Start first".
 */
import { Vector3, type World } from '@iwsdk/core';
import { exposeDebug } from './blocks/kit/debug.js';
import { onFirstAction } from './blocks/kit/first-action.js';
import { createPanel } from './blocks/panel/panel.js';
import { buildRoom, type RoomStyle } from './blocks/room/room.js';
import { makeProp } from './blocks/props/props.js';
import { bob, spin } from './blocks/motion/motion.js';
import { fx } from './blocks/fx/fx.js';
import { pressable } from './blocks/held/held.js';

export const CONFIG = {
  title: 'Sandbox',
  instructions: 'Point at the star and pull the trigger or pinch to score. Your first try starts the round.',
  /** shop, office, club, gym, gallery, kitchen, garage, cafe, classroom, arena, park, space, living */
  room: 'living' as RoomStyle,
  roomSize: [8, 10] as [number, number],
  sign: '',
  /** Floor surface the request names ('' = the room style's own): stone, cobblestone, wood, sand, marble, tile, grass, snow... */
  floor: '',
  /** Games: tries per round (throws, swings, shots...); 0 = endless (apps, sims, tools). */
  tries: 5,
};

export async function setupGame(world: World): Promise<void> {
  const room = buildRoom(world, { style: CONFIG.room, size: CONFIG.roomSize, sign: CONFIG.sign || undefined, floor: CONFIG.floor || undefined });
  // The player starts 1.5 m inside the front (+Z) wall, facing -Z.
  const start = new Vector3(0, 0, room.bounds.maxZ - 1.5);

  const ui = await createPanel(world, {
    title: CONFIG.title,
    subtitle: CONFIG.instructions,
    at: [-0.8, 1.4, start.z - 1.3],
    faceTowards: [start.x, 1.5, start.z],
    width: 0.72,
    follow: true, // glides back in front of the player if they walk away; set false for a fixed scoreboard
    rows: [
      { stat: 'score', label: 'Score', value: '0' },
      { stat: 'tries', label: 'Tries left', value: String(CONFIG.tries) },
      { buttons: [{ id: 'start', label: 'Start' }, { id: 'reset', label: 'Reset', variant: 'secondary' }] },
      { text: 'status', value: 'Ready: your first try starts the round.', size: 'md' },
    ],
  });
  if (!CONFIG.tries) ui.show('tries', false);

  // ---------------------------------------------------------------- ROUND (keep for games)
  // Call `scored(points, at, label)` or `missed(at)` once per try; the round ends itself after CONFIG.tries
  // with a summary, and the next try starts a new one. Apps and sims: set CONFIG.tries = 0 and ignore this.
  let score = 0;
  let triesLeft = CONFIG.tries;
  let best = 0;
  let playing = false;
  let startedAt = 0;
  let endedAt = -Infinity;
  /** Seconds since the round started: the game's own clock (escape timer, lap time). 0 until the first action. */
  const roundSeconds = () => (playing ? (performance.now() - startedAt) / 1000 : 0);
  const startRound = () => {
    score = 0;
    triesLeft = CONFIG.tries;
    playing = true;
    startedAt = performance.now();
    ui.set('score', '0');
    ui.set('tries', String(triesLeft));
    ui.set('status', CONFIG.instructions);
    ui.set('start', 'Restart');
  };
  // The round starts on the first real action in XR (trigger, pinch, squeeze, a grab, a pressable press; not a panel
  // button) or on the first scored()/missed(). Muse round 2: apps that answered "Press Start first!" ignored the tour's
  // actions and showed 0:00 on their timers until someone found Start.
  onFirstAction(world, () => {
    if (!playing) startRound();
  });
  /** A try outside a round starts one (not the bounce or echo of the try that just ended the last round). */
  const inRound = (): boolean => {
    if (!playing && performance.now() - endedAt > 1500) startRound();
    return playing;
  };
  const useTry = () => {
    if (!CONFIG.tries) return;
    triesLeft -= 1;
    ui.set('tries', String(Math.max(0, triesLeft)));
    if (triesLeft <= 0) {
      playing = false;
      endedAt = performance.now();
      best = Math.max(best, score);
      ui.set('status', `Round over: ${score} points (best ${best}). Your next try starts a new round.`);
      ui.set('start', 'Play again');
      fx.celebrate({ x: start.x, y: 1.6, z: start.z - 1.6 }, `${score} pts`);
    }
  };
  const scored = (points: number, at: { x: number; y: number; z: number }, label = `+${points}`) => {
    if (!inRound()) return;
    score += points;
    ui.set('score', String(score));
    ui.set('status', `${label}  Score ${score}`);
    fx.celebrate(at, label);
    useTry();
  };
  const missed = (at: { x: number; y: number; z: number }) => {
    if (!inRound()) return;
    ui.set('status', 'Miss! Try again.');
    fx.popText(at, 'miss', { color: '#ff8a8a', size: 0.1 });
    useTry();
  };
  ui.on('start', startRound);
  ui.on('reset', startRound);

  // ---------------------------------------------------------------- EXPERIENCE (replace this demo)
  // Demo: pressing the star scores (poke it, or point at it and pull the trigger or pinch). Replace it with the real
  // action and call scored/missed. 3D buttons, switches and pads are pressable(): every way of pressing works, once.
  const star = makeProp('star', { color: '#ffd23f' });
  star.position.set(0.4, 1.3, start.z - 1.6);
  world.createTransformEntity(star);
  pressable(world, star, { name: 'demo-star', onPress: () => scored(10, star.position) });
  bob(star, { amplitude: 0.05, speed: 2 });
  spin(star, { speed: 1.5 });
  // ----------------------------------------------------------------

  exposeDebug('game', {
    get score() { return score; },
    get triesLeft() { return triesLeft; },
    get playing() { return playing; },
    roundSeconds,
    startRound,
    scored,
    missed,
    room,
    ui,
  });
}
