/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Which hands are busy. Kit hand gestures (pinch-and-hold teleport, kit/hand-teleport.ts) must never fire from a hand
 * that holds something or whose pinch started an interaction, so blocks report both here:
 * - `claimHand(hand, owner)` while something stays in the hand (a held tool, a litter picker, a bow) and
 *   `releaseHand(owner)` when it leaves it;
 * - `usePinch(hand)` when a pinch (or trigger) grabs a control (a lever, a wheel, a climbing hold, the bow string):
 *   gestures ignore that pinch until it is let go.
 * The held block reports its tools and controls. Code with its own pinch handling (a custom raycast on selectstart
 * instead of RayInteractable) can do the same (Muse round 2 coral reef: hands could not teleport at all, and the
 * teleport gesture now shares the pinch with everything else).
 */
export type HandSide = 'left' | 'right';

const claims = new Map<object, HandSide>();
const pinchUsed: Record<HandSide, boolean> = { left: false, right: false };

/** `owner` holds something in `hand` until `releaseHand(owner)`; claiming again moves it to the other hand. */
export function claimHand(hand: HandSide, owner: object): void {
  claims.set(owner, hand);
}

export function releaseHand(owner: object): void {
  claims.delete(owner);
}

/** True while any block holds something in `hand`. */
export function handClaimed(hand: HandSide): boolean {
  for (const claimed of claims.values()) if (claimed === hand) return true;
  return false;
}

/** The pinch now down on `hand` started an interaction: hand gestures ignore it until it is released. */
export function usePinch(hand: HandSide): void {
  pinchUsed[hand] = true;
}

/** True when a block used the pinch now down on `hand`. */
export function pinchWasUsed(hand: HandSide): boolean {
  return pinchUsed[hand];
}

/** Hand gestures call this once the pinch on `hand` is let go. */
export function resetPinch(hand: HandSide): void {
  pinchUsed[hand] = false;
}
