/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  createComponent,
  createSystem,
  Sprite,
  SpriteMaterial,
  Types,
  Vector3,
} from '@iwsdk/core';
import { game, Phase } from '../game-state/game-state.js';
import { exposeDebug } from '../kit/debug.js';
import { emit, on } from '../kit/events.js';
import { createTextSprite } from '../kit/text-sprite.js';

/** Score, combo and best score. Lives on the `game-state` entity. */
export const Score = createComponent(
  'Score',
  {
    score: { type: Types.Int32, default: 0 },
    best: { type: Types.Int32, default: 0 },
    combo: { type: Types.Int32, default: 0 },
    multiplier: { type: Types.Float32, default: 1 },
    hits: { type: Types.Int32, default: 0 },
    misses: { type: Types.Int32, default: 0 },
  },
  'Score, combo multiplier and best score.',
);

export interface ScoreOptions {
  /** Consecutive hits per multiplier step. 0 disables combos. */
  comboStep: number;
  maxMultiplier: number;
  /** A miss resets the combo. */
  missBreaksCombo: boolean;
  /** Floating "+10" text at the hit position. */
  popups: boolean;
  /** localStorage key for the best score. Empty disables persistence. */
  storageKey: string;
}

const options: ScoreOptions = {
  comboStep: 5,
  maxMultiplier: 4,
  missBreaksCombo: true,
  popups: true,
  storageKey: 'iwsdk-best-score',
};

export function configureScore(next: Partial<ScoreOptions>): void {
  Object.assign(options, next);
}

const pendingPopups: Array<{ text: string; at: Vector3; color: string }> = [];

function scoreEntity() {
  const entity = game.entity;
  return entity?.hasComponent(Score) ? entity : null;
}

/**
 * Add points (multiplied by the current combo multiplier) and count a hit.
 * Ignored outside the playing phase. Returns the points actually awarded.
 */
export function addScore(points: number, at?: Vector3): number {
  const entity = scoreEntity();
  if (!entity || !game.playing) return 0;
  const multiplier = entity.getValue(Score, 'multiplier') ?? 1;
  const awarded = Math.round(points * multiplier);
  const total = (entity.getValue(Score, 'score') ?? 0) + awarded;
  const combo = (entity.getValue(Score, 'combo') ?? 0) + 1;
  entity.setValue(Score, 'score', total);
  entity.setValue(Score, 'combo', combo);
  entity.setValue(Score, 'hits', (entity.getValue(Score, 'hits') ?? 0) + 1);
  if (options.comboStep > 0) {
    entity.setValue(
      Score,
      'multiplier',
      Math.min(options.maxMultiplier, 1 + Math.floor(combo / options.comboStep)),
    );
  }
  if (at && options.popups) {
    pendingPopups.push({
      text: multiplier > 1 ? `+${awarded} x${multiplier}` : `+${awarded}`,
      at: at.clone(),
      color: multiplier > 1 ? '#ffd23f' : '#ffffff',
    });
  }
  emit('score', { points: awarded, total, combo, at });
  return awarded;
}

/** Subtract points (bombs, friendly fire) without touching the combo. */
export function addPenalty(points: number, at?: Vector3): void {
  const entity = scoreEntity();
  if (!entity || !game.playing) return;
  const total = Math.max(0, (entity.getValue(Score, 'score') ?? 0) - Math.abs(points));
  entity.setValue(Score, 'score', total);
  if (at && options.popups) {
    pendingPopups.push({ text: `-${Math.abs(points)}`, at: at.clone(), color: '#ff6b6b' });
  }
  emit('score', { points: -Math.abs(points), total, combo: entity.getValue(Score, 'combo') ?? 0, at });
}

/** Count a miss. Breaks the combo when configured to. */
export function registerMiss(at?: Vector3): void {
  const entity = scoreEntity();
  if (!entity || !game.playing) return;
  entity.setValue(Score, 'misses', (entity.getValue(Score, 'misses') ?? 0) + 1);
  if (options.missBreaksCombo) {
    entity.setValue(Score, 'combo', 0);
    entity.setValue(Score, 'multiplier', 1);
  }
  if (at && options.popups) {
    pendingPopups.push({ text: 'miss', at: at.clone(), color: '#ff6b6b' });
  }
}

export function getScore(): { score: number; best: number; combo: number; multiplier: number; hits: number; misses: number } {
  const entity = scoreEntity();
  return {
    score: entity?.getValue(Score, 'score') ?? 0,
    best: entity?.getValue(Score, 'best') ?? 0,
    combo: entity?.getValue(Score, 'combo') ?? 0,
    multiplier: entity?.getValue(Score, 'multiplier') ?? 1,
    hits: entity?.getValue(Score, 'hits') ?? 0,
    misses: entity?.getValue(Score, 'misses') ?? 0,
  };
}

interface Popup {
  sprite: Sprite;
  age: number;
}

/** Popups on screen. Kept outside the system, so they go on after a reload. */
const popups: Popup[] = [];

/** Take a popup out of the scene and free it (three.js uploads it again if it comes back). */
function removeSprite(sprite: Sprite): void {
  sprite.removeFromParent();
  sprite.material.map?.dispose();
  sprite.material.dispose();
}

export class ScoreSystem extends createSystem({}) {
  init(): void {
    for (const { sprite } of popups) this.scene.add(sprite);
    exposeDebug('score', getScore);
    const attach = () => {
      const entity = game.entity;
      if (!entity || entity.hasComponent(Score)) return;
      let best = 0;
      try {
        best = Number(localStorage.getItem(options.storageKey) ?? 0) || 0;
      } catch {
        // Storage can be unavailable (private mode, sandboxed frames).
      }
      entity.addComponent(Score, { best });
    };
    attach();
    this.cleanupFuncs.push(
      on('reset', () => {
        attach();
        const entity = scoreEntity();
        if (!entity) return;
        for (const field of ['score', 'combo', 'hits', 'misses'] as const) {
          entity.setValue(Score, field, 0);
        }
        entity.setValue(Score, 'multiplier', 1);
      }),
      on('phase', ({ phase }) => {
        const entity = scoreEntity();
        if (phase !== Phase.Over || !entity) return;
        const score = entity.getValue(Score, 'score') ?? 0;
        if (score > (entity.getValue(Score, 'best') ?? 0)) {
          entity.setValue(Score, 'best', score);
          try {
            if (options.storageKey) localStorage.setItem(options.storageKey, String(score));
          } catch {
            // Ignore storage failures; the best score still shows this session.
          }
        }
      }),
      () => popups.forEach(({ sprite }) => removeSprite(sprite)),
    );
  }

  update(delta: number): void {
    if (!game.entity?.hasComponent(Score)) {
      game.entity && game.entity.addComponent(Score);
    }
    while (pendingPopups.length) {
      const { text, at, color } = pendingPopups.shift()!;
      // Readable at any distance: about 4% of the distance to the head, never smaller than 0.2 m (v24 frisbee
      // hoops at 12 m showed no visible "+5").
      const head = new Vector3();
      this.player.head.getWorldPosition(head);
      const sprite = createTextSprite(text, { color, height: Math.max(0.2, head.distanceTo(at) * 0.04), onTop: true });
      sprite.position.copy(at);
      this.scene.add(sprite);
      popups.push({ sprite, age: 0 });
    }
    for (let i = popups.length - 1; i >= 0; i--) {
      const popup = popups[i];
      popup.age += delta;
      popup.sprite.position.y += delta * 0.45;
      const material = popup.sprite.material as SpriteMaterial;
      material.opacity = Math.max(0, 1 - popup.age / 0.9);
      if (popup.age > 0.9) {
        removeSprite(popup.sprite);
        popups.splice(i, 1);
      }
    }
  }
}
