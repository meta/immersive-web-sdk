/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The player's first real action in an XR session: a trigger or pinch, a squeeze, a grab, a throw or a press on a 3D
 * control. Rounds start on it instead of behind a Start press, and their clocks start with it.
 *
 * ```ts
 * onFirstAction(world, () => startRound());
 * ```
 *
 * Muse round 2: haunted library, space launch, castle archery and ramen apps gated every action behind "Press Start
 * first" (the tour had to find a Start button per app, and the timer read 0:00 through its shot), while a round clock
 * that started at load used up most of castle archery round 1 before anyone played. So a round starts when the player
 * first does something. A press on a UI panel or menu button does not count (the button handles itself: Start starts,
 * Settings must not), nothing counts before the XR session, and nothing fires at page load.
 */

import { createSystem, Grabbed, type Object3D, type World } from '@iwsdk/core';
import { on } from './events.js';

type HandSide = 'left' | 'right';
const HANDS: HandSide[] = ['left', 'right'];

/**
 * Input held while entering XR (the trigger that pressed "Enter XR", a pinch) can arrive as a start edge on the first
 * frames; it is not an action in the game.
 */
const ARM_SECONDS = 0.3;

/** Does `object` belong to a UI panel (a createPanel panel, the hud menu, any UIKitML document)? */
export function isUIObject(object: Object3D | null | undefined): boolean {
  for (let o: Object3D | null | undefined = object; o; o = o.parent) {
    const u = o as Object3D & { isUIKitMLAsset?: boolean; getElementById?: unknown };
    if (u.isUIKitMLAsset || typeof u.getElementById === 'function' || o.userData?.ui === true) return true;
  }
  return false;
}

/** Pending callbacks per world (each fires once), kept outside the system so they outlive a reload. */
const pending = new WeakMap<World, Array<() => void>>();

/** Runs the first-action callbacks of one world. Registered by `onFirstAction` (priority -0.5, see there). */
export class FirstActionSystem extends createSystem({ grabbed: { required: [Grabbed] } }) {
  /** Pending callbacks (each fires once). */
  callbacks: Array<() => void> = [];
  private xrTime = 0;
  private seen = false;

  init(): void {
    this.callbacks = pending.get(this.world) ?? this.callbacks;
    pending.set(this.world, this.callbacks);
    // A grab or a throw is a real action too (a ball taken off the rack, a bowling ball let go). They are noted here
    // and handled in update(): never while the grab system is still iterating its handles.
    const note = () => {
      this.seen = true;
    };
    this.cleanupFuncs.push(this.queries.grabbed.subscribe('qualify', note), on('released', note), on('throw', note));
  }

  /** Fire every pending callback now (only in XR). Returns true when something fired. */
  fire(): boolean {
    if (!this.world.renderer?.xr?.isPresenting || this.callbacks.length === 0) return false;
    const callbacks = this.callbacks.splice(0);
    for (const cb of callbacks) {
      try {
        cb();
      } catch (error) {
        console.error('[first-action] callback failed', error);
      }
    }
    return true;
  }

  update(delta: number): void {
    const seen = this.seen;
    this.seen = false;
    if (!this.world.renderer?.xr?.isPresenting) {
      this.xrTime = 0;
      return;
    }
    this.xrTime += delta;
    if (this.callbacks.length === 0 || this.xrTime < ARM_SECONDS) return;
    if (seen || this.detect()) this.fire();
  }

  /** A trigger / pinch / squeeze start not aimed at UI, or a fingertip press on something that is not UI. */
  private detect(): boolean {
    const input = this.world.input?.xr;
    if (!input) return false;
    for (const hand of HANDS) {
      const pad = input.gamepads?.[hand];
      const select = !!input.getSelectState?.(hand)?.start;
      const squeeze = !!pad?.getButtonDown?.('xr-standard-squeeze');
      const mp = input.multiPointers?.[hand];
      if (select || squeeze) {
        // Aimed at a panel or menu button: the button handles the press (Start starts the round itself).
        const target = mp?.getPointer?.('ray')?.getIntersection?.();
        if (target && !(target.object as { isVoidObject?: boolean }).isVoidObject && isUIObject(target.object)) continue;
        return true;
      }
      // A fingertip pressing a 3D control (a poke has no select edge).
      if (mp?.getActiveKind?.() === 'touch') {
        const touch = mp.getPointer('touch');
        const hit = touch.getIntersection();
        if (touch.getButtonsDown().size > 0 && hit && !(hit.object as { isVoidObject?: boolean }).isVoidObject && !isUIObject(hit.object)) return true;
      }
    }
    return false;
  }
}

function system(world: World): FirstActionSystem {
  let s = world.getSystem(FirstActionSystem);
  if (!s) {
    // After IWSDK's input, locomotion and grab systems (priorities -4..-1), before game systems (0): a first trigger
    // pull starts the round before the blaster reads it, so the shot counts in the new round.
    world.registerSystem(FirstActionSystem, { priority: -0.5 });
    s = world.getSystem(FirstActionSystem)!;
  }
  return s;
}

/**
 * Call `cb` once, on the player's first real action in an XR session (trigger, pinch, squeeze, a grab, a throw, a
 * pressable press). Presses on UI panels and menu buttons do not count; nothing fires outside XR. Returns an
 * unsubscribe function. game-state uses it to start the first round; apps without game-state start their own round
 * and clock with it.
 */
export function onFirstAction(world: World, cb: () => void): () => void {
  const s = system(world);
  s.callbacks.push(cb);
  return () => {
    const i = s.callbacks.indexOf(cb);
    if (i >= 0) s.callbacks.splice(i, 1);
  };
}

/**
 * Report a real action from code (blocks call it for pressable presses). Fires pending first-action callbacks right
 * away, before the caller applies the action, so a round started by it counts that action. Ignored outside XR.
 */
export function noteAction(world: World): void {
  world.getSystem(FirstActionSystem)?.fire();
}
