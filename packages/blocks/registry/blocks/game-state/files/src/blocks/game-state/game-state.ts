/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createComponent, createSystem, Entity, Types } from '@iwsdk/core';
import { exposeDebug } from '../kit/debug.js';
import { emit, type GamePhase } from '../kit/events.js';
import { onFirstAction } from '../kit/first-action.js';
import { playCue } from '../kit/sfx.js';

export const Phase = {
  Ready: 'ready',
  Playing: 'playing',
  Over: 'over',
} as const;

/**
 * The single game-state entity (runtime name `game-state`). Everything that
 * the loop decides lives here, so `npx @iwsdk/cli ecs query GameState` shows the
 * whole loop and `ecs set-component` can drive it during verification.
 */
export const GameState = createComponent(
  'GameState',
  {
    phase: { type: Types.Enum, enum: Phase, default: Phase.Ready },
    elapsed: { type: Types.Float32, default: 0 },
    round: { type: Types.Int32, default: 0 },
    lives: { type: Types.Int32, default: 0 },
    maxLives: { type: Types.Int32, default: 0, help: '0 disables lives.' },
    endReason: { type: Types.String, default: '' },
  },
  'Ready / playing / over loop state.',
);

let gameEntity: Entity | null = null;
let autoStart = false;
/**
 * v95: the first round starts on the player's first real action in XR (trigger, pinch, squeeze, a grab, a throw, a
 * pressable press; not a press on a menu button). Muse round 2: haunted library, space launch, castle archery and
 * ramen apps sat at 0:00 behind a Start press the tour had to hunt for, while castle archery s1's clock, started at
 * load, burned most of round 1 before anyone played.
 */
let firstActionStart = true;
/**
 * Set by start(): the next update begins a fresh round even if the phase
 * reads 'playing' already (reset() then start() in one frame, or start()
 * during a round), so lives, timer and score always reset.
 */
let freshRound = false;
/** The first action already came (or the round started another way): it never restarts a round. */
let firstActionTaken = false;

function setPhase(next: GamePhase, reason: string): void {
  if (!gameEntity) return;
  const previous = gameEntity.getValue(GameState, 'phase') as GamePhase;
  if (previous === next) return;
  gameEntity.setValue(GameState, 'phase', next);
}

/** Loop controls. Safe to call from UI handlers, systems and the console. */
export const game = {
  start(): void {
    freshRound = true;
    setPhase(Phase.Playing, 'start');
  },
  end(reason = 'ended'): void {
    if (gameEntity?.getValue(GameState, 'phase') !== Phase.Playing) return;
    gameEntity.setValue(GameState, 'endReason', reason);
    setPhase(Phase.Over, reason);
  },
  reset(): void {
    setPhase(Phase.Ready, 'reset');
  },
  get phase(): GamePhase {
    return (gameEntity?.getValue(GameState, 'phase') as GamePhase) ?? 'ready';
  },
  get playing(): boolean {
    return this.phase === Phase.Playing;
  },
  get elapsed(): number {
    return gameEntity?.getValue(GameState, 'elapsed') ?? 0;
  },
  get entity(): Entity | null {
    return gameEntity;
  },
  /**
   * Start the first round by itself instead of waiting for the Start button
   * (calm, endless or sandbox experiences: "starts when I enter"). The menu
   * stays hidden while playing; after a game over it offers Play again.
   */
  autoStart(enabled = true): void {
    autoStart = enabled;
  },
  /**
   * The first round starts on the player's first real action in XR (default on): trigger, pinch, squeeze, a grab, a
   * throw or a pressable press; a press on a menu button does not count (Start starts it anyway). Pass false when
   * the round must wait for Start (a match against an AI, rules to read, a setup step first). Space/Enter and the
   * Start button work either way; later rounds start with Play again.
   */
  startOnFirstAction(enabled = true): void {
    firstActionStart = enabled;
  },
  /** True while the first round waits for the first real action (the hud tells the player). */
  get waitingForFirstAction(): boolean {
    return firstActionStart && !autoStart && !firstActionTaken && this.phase === Phase.Ready;
  },
  /** Enable lives; `loseLife()` ends the game at zero. */
  setLives(maxLives: number): void {
    gameEntity?.setValue(GameState, 'maxLives', maxLives);
    gameEntity?.setValue(GameState, 'lives', maxLives);
  },
  loseLife(): void {
    if (!gameEntity || !this.playing) return;
    const max = gameEntity.getValue(GameState, 'maxLives') ?? 0;
    if (max <= 0) return;
    const lives = Math.max(0, (gameEntity.getValue(GameState, 'lives') ?? 0) - 1);
    gameEntity.setValue(GameState, 'lives', lives);
    playCue('hurt');
    emit('life', { lives });
    if (lives === 0) this.end('out-of-lives');
  },
};

export class GameStateSystem extends createSystem(
  { states: { required: [GameState] } },
  {
    /** Space or Enter starts and restarts in the browser. */
    keyboardStart: { type: Types.Boolean, default: true },
  },
) {
  private lastPhase: GamePhase = Phase.Ready;
  private autoStarted = false;

  init(): void {
    // After a reload the entity is still there: carry on with its round.
    gameEntity = this.queries.states.entities.values().next().value ?? null;
    if (!gameEntity) {
      gameEntity = this.world.createTransformEntity(undefined, {
        persistent: true,
      });
      gameEntity.object3D!.name = 'game-state';
      gameEntity.addComponent(GameState);
    }
    this.lastPhase = game.phase;
    this.autoStarted = (gameEntity.getValue(GameState, 'round') ?? 0) > 0;
    (globalThis as Record<string, unknown>).__iwsdkGame = game;
    exposeDebug('game', game);

    const onKey = (event: KeyboardEvent) => {
      if (!this.config.keyboardStart.value) return;
      if (event.code !== 'Space' && event.code !== 'Enter') return;
      if (game.phase !== Phase.Playing) game.start();
    };
    window.addEventListener('keydown', onKey);
    this.cleanupFuncs.push(() => window.removeEventListener('keydown', onKey));
    this.cleanupFuncs.push(
      onFirstAction(this.world, () => {
        if (firstActionTaken || !firstActionStart || autoStart || game.phase !== Phase.Ready) return;
        firstActionTaken = true;
        game.start();
        // Reset now, before the action that started the round is applied (the blaster's first shot, the switch the
        // pressable is flipping, the ball in the hand), so that action counts in the new round.
        this.sync();
      }),
    );
  }

  update(delta: number): void {
    if (!gameEntity) return;
    if (autoStart && !this.autoStarted) {
      this.autoStarted = true;
      if (game.phase === Phase.Ready) game.start();
    }
    const phase = this.sync();
    if (phase === Phase.Playing) {
      gameEntity.setValue(
        GameState,
        'elapsed',
        (gameEntity.getValue(GameState, 'elapsed') ?? 0) + delta,
      );
    }
  }

  /** Emit the transitions since the last call (start, end, reset; also phases written through the ECS). */
  private sync(): GamePhase {
    if (!gameEntity) return Phase.Ready;
    const phase = gameEntity.getValue(GameState, 'phase') as GamePhase;
    // Transitions are detected here rather than in game.start()/end(), so a
    // phase written through the ECS (CLI, editor, tests) behaves the same.
    const restart = freshRound && phase === Phase.Playing;
    freshRound = false;
    if (phase !== this.lastPhase || restart) {
      const previous = this.lastPhase;
      this.lastPhase = phase;
      if (phase === Phase.Playing) {
        firstActionTaken = true;
        gameEntity.setValue(GameState, 'elapsed', 0);
        gameEntity.setValue(GameState, 'endReason', '');
        gameEntity.setValue(
          GameState,
          'round',
          (gameEntity.getValue(GameState, 'round') ?? 0) + 1,
        );
        gameEntity.setValue(
          GameState,
          'lives',
          gameEntity.getValue(GameState, 'maxLives') ?? 0,
        );
        emit('reset', {});
        playCue('start');
      } else if (phase === Phase.Over) {
        playCue('end');
      } else {
        emit('reset', {});
      }
      emit('phase', {
        phase,
        previous,
        reason: gameEntity.getValue(GameState, 'endReason') || phase,
      });
    }
    return phase;
  }
}
