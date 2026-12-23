/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  createSystem,
  LocomotionSystem,
  Object3D,
  UIKit,
  UIKitMLAsset,
  Vector3,
  VisibilityState,
} from '@iwsdk/core';
import { game, GameState, Phase } from '../game-state/game-state.js';
import { on } from '../kit/events.js';
import { playCue } from '../kit/sfx.js';
import { RoundTimer } from '../round-timer/round-timer.js';
import { Score } from '../score/score.js';

export interface HudOptions {
  title: string;
  /** How to play, shown before the first round. */
  instructions: string;
  /** Results line; receives the final score and best. */
  result: (score: number, best: number, reason: string) => string;
  startLabel: string;
  restartLabel: string;
  /**
   * Shown under the instructions in XR while the first round waits for the player's first action (game-state starts
   * it on the first trigger, pinch, squeeze, grab or throw; Start works too). Name the game's own first action:
   * 'Or just shoot: your first shot starts the round.' Empty hides it.
   */
  startHint: string;
  /**
   * Menu title after a round: a string, or a function of the end reason (`game.end(reason)`). The default reads a
   * win from the reason ('win', 'won', 'clear', 'complete', 'victory', 'escaped', 'rescued') and says "You win!",
   * otherwise "Game over" (round 6 laser tag: clearing all three waves was titled "Game over").
   */
  overTitle: string | ((reason: string) => string);
  /** Hide the scoreboard between rounds. */
  hideHudWhenIdle: boolean;
  /**
   * Keep the scoreboard and menu in front of a player who walks around (mazes, stores, arenas).
   * 'auto' follows when locomotion is on; world-fixed panels end up behind walls (playtest v9 maze).
   */
  follow: boolean | 'auto';
  /**
   * Scoreboard cells to show. Turn off the ones a game does not use (an untimed throw game has
   * no clock, a puzzle no combo): leftover TIME and COMBO read as template residue (playtest v16).
   * time 'auto' (the default) shows the clock only for a timed round (configureTimer(seconds)) or a survival game
   * with lives, where it counts up; an untimed game without lives shows no clock (Muse benchmark desk mini golf: an
   * unconfigured HUD ran a clock nobody asked for over the course). Partial objects merge: { combo: false } keeps time.
   */
  cells: { time: boolean | 'auto'; combo: boolean };
  /**
   * Rename cells to what the request calls them (round 7 drone delivery: a SCORE/TIME/BEST HUD where a battery was
   * asked for): `labels: { time: 'BATTERY', lives: 'HEALTH', score: 'DELIVERED' }`.
   */
  labels: Partial<Record<HudCell, string>>;
  /** Fill cells from the game every frame: `values: { time: () => `${battery}%`, lives: () => `Wave ${wave}/3` }`. */
  values: Partial<Record<HudCell, () => string>>;
}

export type HudCell = 'score' | 'time' | 'combo' | 'lives' | 'best';

const options: HudOptions = {
  title: 'Game',
  instructions: 'Press Start.',
  result: (score, best, reason) =>
    `${endLabel(reason)}: ${score} points${score >= best && score > 0 ? ' - new best!' : ` (best ${best})`}`,
  startLabel: 'Start',
  restartLabel: 'Play again',
  startHint: 'Or just play: your first action starts the round.',
  overTitle: (reason: string) =>
    /\b(win|wins|won|clear|cleared|complete|completed|victory|escaped|rescued|survived)\b/i.test(reason) ? 'You win!' : 'Game over',
  hideHudWhenIdle: true,
  follow: 'auto',
  cells: { time: 'auto', combo: true },
  labels: {},
  values: {},
};

/** Set once the game calls configureHud: an unconfigured HUD is template residue (`iwsdk-blocks check` fails on it). */
let configured = false;

/** configureHud's argument: any option, with `cells` partial (it merges, so { combo: false } keeps TIME on auto). */
export type HudConfig = Omit<Partial<HudOptions>, 'cells'> & { cells?: Partial<HudOptions['cells']> };

export function configureHud(next: HudConfig): void {
  const cells = next.cells ? { ...options.cells, ...next.cells } : options.cells;
  Object.assign(options, next, { cells });
  configured = true;
  dirty = true;
}

let dirty = true;
const HUD_NODE = 'game-hud';
const MENU_NODE = 'game-menu';
const head = new Vector3();
const forward = new Vector3();
const target = new Vector3();
const UP = new Vector3(0, 1, 0);

function show(object: Object3D | undefined, visible: boolean): void {
  if (!object) return;
  // Hidden panels are also scaled away so their buttons stop taking rays.
  const original = (object.userData.hudScale ??= object.scale.x) as number;
  object.visible = visible;
  object.scale.setScalar(visible ? original : 0.0001);
}

/**
 * Where the level puts a panel. Remembered on the panel, because following moves it and a reloaded HudSystem must not
 * take that spot for the authored one.
 */
function authoredPosition(object: Object3D | undefined): Vector3 | undefined {
  if (!object) return undefined;
  return (object.userData.hudPosition ??= new Vector3().copy(object.position)) as Vector3;
}

/** Menu wording for GameState.endReason: built-in reasons, or a custom game.end('All cups sunk!'). */
function endLabel(reason: string): string {
  if (reason === 'time') return "Time's up";
  if (reason === 'out-of-lives') return 'Out of lives';
  if (!reason || reason === 'ended' || reason === 'over') return 'Round over';
  return reason;
}

/**
 * Drives two scene panels: `game-hud` (score, time, combo, lives, best) and
 * `game-menu` (title, instructions, results, Start / Play again, Enter XR).
 * Move or restyle them freely; keep the node and element ids.
 */
export class HudSystem extends createSystem({}) {
  private hud?: UIKitMLAsset;
  private menu?: UIKitMLAsset;
  private texts = new Map<string, string>();
  private lastPhase = '';
  private wired = false;
  private warnedUnconfigured = false;

  init(): void {
    this.cleanupFuncs.push(
      on('phase', () => {
        dirty = true;
      }),
    );
  }

  private text(panel: UIKitMLAsset | undefined, id: string, value: string): void {
    const key = `${panel === this.hud ? 'h' : 'm'}:${id}`;
    if (this.texts.get(key) === value) return;
    const element = panel?.getElementById<UIKit.Text>(id);
    if (!element) return;
    element.setProperties({ text: value });
    this.texts.set(key, value);
  }

  private wire(): void {
    this.hud = this.world.getSceneObject<UIKitMLAsset>(HUD_NODE);
    this.menu = this.world.getSceneObject<UIKitMLAsset>(MENU_NODE);
    if (!this.menu || this.wired) return;
    this.wired = true;
    const start = this.menu.getElementById('menu-start');
    const xr = this.menu.getElementById('menu-xr');
    const onStart = () => {
      playCue('click');
      game.start();
    };
    const onXR = () => this.world.launchXR();
    start?.addEventListener('click', onStart);
    xr?.addEventListener('click', onXR);
    this.cleanupFuncs.push(
      () => start?.removeEventListener('click', onStart),
      () => xr?.removeEventListener('click', onXR),
      this.world.visibilityState.subscribe((state) => {
        const inXR = state !== VisibilityState.NonImmersive;
        xr?.setProperties({ display: inXR || !this.world.xrEnabled ? 'none' : 'flex' });
        dirty = true; // the first-action hint shows only in XR
      }),
    );
  }

  /** Authored offsets from a standing player, kept when the panels follow (meters). */
  private offsets?: { hud: Vector3; menu: Vector3 };

  private following(): boolean {
    return options.follow === 'auto' ? !!this.world.getSystem(LocomotionSystem) : options.follow;
  }

  /** Place a panel at its authored offset in front of the player, turned toward them (`tilt`: toward the eyes). */
  private place(node: string, offset: Vector3, blend: number, tilt = false): void {
    const object = this.world.getSceneEntity(node)?.object3D;
    if (!object) return;
    this.player.head.getWorldPosition(head);
    this.player.head.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1);
    forward.normalize();
    // getWorldDirection points out of the back of the camera: face the other way.
    forward.negate();
    target.copy(head).addScaledVector(forward, -offset.z).addScaledVector(UP, offset.y);
    object.position.lerp(target, blend);
    // The menu sits below the play area (v94), so it tilts up to face the eyes; the scoreboard stays upright.
    object.lookAt(head.x, tilt ? head.y : object.position.y, head.z);
  }

  private placeMenuIfAway(offset: Vector3): void {
    const object = this.world.getSceneEntity(MENU_NODE)?.object3D;
    if (!object) return;
    this.player.head.getWorldPosition(head);
    const dx = object.position.x - head.x;
    const dz = object.position.z - head.z;
    const flat = Math.hypot(dx, dz);
    this.player.head.getWorldDirection(forward);
    // Head forward is -direction (see place()); the menu is behind when it lies along +direction.
    // v95: only after a round (Play again must come to the player). Before the first round a head turn does not move
    // it: Muse round 2 castle archery s2 looked around before playing and the menu jumped into the 90-degree, close-up
    // and side views; walking away still brings it back.
    const behind = game.phase === Phase.Over && flat > 0.3 && (dx * forward.x + dz * forward.z) / flat > 0.5;
    // Generous limits: players lean or step in to press a button, and the menu must not dodge them.
    if (flat > Math.abs(offset.z) + 1.5 || behind || Math.abs(object.position.y - (head.y + offset.y)) > 0.8) {
      this.place(MENU_NODE, offset, 1, offset.y < -0.3);
    }
  }

  update(delta = 0): void {
    if (!this.wired) this.wire();
    if (this.following()) {
      if (!this.offsets) {
        const hud = authoredPosition(this.world.getSceneEntity(HUD_NODE)?.object3D);
        const menu = authoredPosition(this.world.getSceneEntity(MENU_NODE)?.object3D);
        // Offsets relative to a 1.6 m head at the origin, the authoring pose.
        this.offsets = {
          hud: new Vector3(0, (hud?.y ?? 2.75) - 1.6, hud?.z ?? -3.2),
          menu: new Vector3(0, (menu?.y ?? 1.0) - 1.6, menu?.z ?? -1.25),
        };
      }
      this.place(HUD_NODE, this.offsets.hud, 1 - Math.exp(-delta * 3));
      // The menu jumps in front of the player whenever it is out of place (it appeared, the
      // player walked off or entered XR), then stays put so it can be pressed.
      if (game.phase !== Phase.Playing) this.placeMenuIfAway(this.offsets.menu);
    }
    const entity = game.entity;
    if (!entity) return;
    const phase = game.phase;
    const score = entity.hasComponent(Score) ? (entity.getValue(Score, 'score') ?? 0) : 0;
    const best = entity.hasComponent(Score) ? (entity.getValue(Score, 'best') ?? 0) : 0;
    const multiplier = entity.hasComponent(Score) ? (entity.getValue(Score, 'multiplier') ?? 1) : 1;
    const timed =
      entity.hasComponent(RoundTimer) && (entity.getValue(RoundTimer, 'duration') ?? 0) > 0;
    const remaining = timed ? (entity.getValue(RoundTimer, 'remaining') ?? 0) : undefined;
    const maxLives = entity.getValue(GameState, 'maxLives') ?? 0;
    const lives = entity.getValue(GameState, 'lives') ?? 0;

    this.text(this.hud, 'hud-score', String(score));
    // Endless rounds count survival time up instead of showing a dash.
    const elapsed = Math.floor(game.elapsed);
    this.text(
      this.hud,
      'hud-time',
      remaining === undefined ? `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}` : String(Math.ceil(remaining)),
    );
    // The streak itself, so players see it build before the multiplier kicks in.
    const combo = entity.hasComponent(Score) ? (entity.getValue(Score, 'combo') ?? 0) : 0;
    this.text(this.hud, 'hud-combo', multiplier > 1 ? `${combo} x${multiplier}` : String(combo));
    // The stored best only: it is committed from the final score when the round ends, so the
    // readout never drops after a penalty and always matches the results panel (playtests v7, v9).
    this.text(this.hud, 'hud-best', String(best));
    this.text(this.hud, 'hud-lives', maxLives > 0 ? String(lives) : '-');
    // Games without lives drop the cell instead of showing a dash.
    this.hud?.getElementById('hud-lives-cell')?.setProperties({ display: maxLives > 0 ? 'flex' : 'none' });
    const showTime = options.cells.time === 'auto' ? timed || maxLives > 0 : options.cells.time;
    this.hud?.getElementById('hud-time-cell')?.setProperties({ display: showTime ? 'flex' : 'none' });
    this.hud?.getElementById('hud-combo-cell')?.setProperties({ display: options.cells.combo ? 'flex' : 'none' });
    for (const [cell, label] of Object.entries(options.labels)) if (label) this.text(this.hud, `hud-${cell}-label`, label);
    for (const [cell, value] of Object.entries(options.values)) {
      if (!value) continue;
      this.text(this.hud, `hud-${cell}`, value());
      // A cell the game fills is shown even without lives or a timer behind it.
      if (cell === 'lives' || cell === 'time' || cell === 'combo') this.hud?.getElementById(`hud-${cell}-cell`)?.setProperties({ display: 'flex' });
    }

    if (phase !== this.lastPhase || dirty) {
      dirty = false;
      this.lastPhase = phase;
      const playing = phase === Phase.Playing;
      if (!configured && !this.warnedUnconfigured) {
        this.warnedUnconfigured = true;
        console.warn(
          '[hud] configureHud() was never called, so the game-hud scoreboard shows its template cells (SCORE, TIME, COMBO, BEST) and a "Game" menu. ' +
            "Configure it with the readouts the request names (configureHud({ title, instructions, cells: { time: false, combo: false } })) or remove it: npx --no-install iwsdk-blocks remove hud",
        );
      }
      show(this.menu, !playing);
      show(this.hud, playing || !options.hideHudWhenIdle || phase === Phase.Over);
      this.text(this.menu, 'menu-title', options.title);
      // The instructions stay up after a round: a blank subtitle leaves an empty
      // three-line gap above the result (playtest v8).
      this.text(this.menu, 'menu-subtitle', options.instructions);
      this.text(
        this.menu,
        'menu-start-label',
        phase === Phase.Over ? options.restartLabel : options.startLabel,
      );
      // The results line doubles as the subtitle after a round, so it never
      // depends on toggling display (which inline UIKitML styles can pin).
      // v95: before the first round in XR it also says that the first action starts the round (game-state).
      const inXR = this.world.visibilityState.value !== VisibilityState.NonImmersive;
      const hint = inXR && game.waitingForFirstAction ? options.startHint : '';
      this.text(
        this.menu,
        'menu-result',
        phase === Phase.Over
          ? options.result(score, best, entity.getValue(GameState, 'endReason') ?? '')
          : [hint, best > 0 ? `Best: ${best}` : ''].filter(Boolean).join('  ') || ' ',
      );
      if (phase === Phase.Over) {
        const reason = entity.getValue(GameState, 'endReason') ?? '';
        this.text(this.menu, 'menu-title', typeof options.overTitle === 'function' ? options.overTitle(reason) : options.overTitle);
      }
    }
  }
}
