/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Entity, Vector3 } from '@iwsdk/core';

export type Hand = 'left' | 'right' | 'mouse' | 'none';
export type GamePhase = 'ready' | 'playing' | 'over';

/** Events shared by blocks. Game code may listen to any of them. */
export interface GameEventMap {
  phase: { phase: GamePhase; previous: GamePhase; reason: string };
  score: { points: number; total: number; combo: number; at?: Vector3 };
  hit: { target: Entity; points: number; at: Vector3; hand: Hand };
  miss: { at?: Vector3; hand: Hand; reason: 'shot' | 'expired' };
  spawn: { entity: Entity; prefab: string };
  despawn: { entity: Entity; prefab: string };
  reached: { entity: Entity };
  /** A target fired at the player (Target.fireInterval). */
  'enemy-fire': { entity: Entity; at: Vector3 };
  /** A shot reached the player's head; the player lost a life. */
  'player-hit': { at: Vector3 };
  /** A shot in flight was deflected or shot down (destroyProjectile). */
  'projectile-destroyed': { at: Vector3 };
  life: { lives: number };
  /** A held projectile was released (thrower block): one throw. */
  throw: { entity: Entity };
  /**
   * Any grabbed physics body was let go (kit held-physics): `velocity` is the throw velocity, null for a plain drop.
   * Count bowls, rolls and throws here, never only from a panel button (round 13 bowling: flicked balls knocked
   * pins over but the game only advanced on its Roll button).
   */
  released: { entity: Entity; velocity: Vector3 | null };
  /**
   * The player teleported with a hand pinch (kit/hand-teleport.ts); `from` and `to` are the rig's floor positions.
   * IWSDK's controller (thumbstick) teleport does not fire it.
   */
  teleport: { hand: Hand; from: Vector3; to: Vector3 };
  reset: Record<string, never>;
}

type Listener<K extends keyof GameEventMap> = (event: GameEventMap[K]) => void;

const listeners = new Map<keyof GameEventMap, Set<Listener<never>>>();

/** Subscribe to a game event. Returns an unsubscribe function. */
export function on<K extends keyof GameEventMap>(
  type: K,
  listener: Listener<K>,
): () => void {
  let set = listeners.get(type);
  if (!set) listeners.set(type, (set = new Set()));
  set.add(listener as Listener<never>);
  return () => set.delete(listener as Listener<never>);
}

export function emit<K extends keyof GameEventMap>(
  type: K,
  event: GameEventMap[K],
): void {
  for (const listener of listeners.get(type) ?? []) {
    try {
      (listener as Listener<K>)(event);
    } catch (error) {
      console.error(`[blocks] ${String(type)} listener failed`, error);
    }
  }
}
