/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Query } from 'elics';

let owned: (() => void)[] | undefined;

const subscribe = Query.prototype.subscribe;
Query.prototype.subscribe = function (this: Query, ...args) {
  const unsubscribe = subscribe.apply(this, args);
  owned?.push(unsubscribe);
  return unsubscribe;
};

/**
 * Run `init` and return the unsubscribe functions of every query subscription
 * it made, so they can end with the system that made them.
 */
export function ownSubscriptions(init: () => void): (() => void)[] {
  const outer = owned;
  const subscriptions: (() => void)[] = [];
  owned = subscriptions;
  try {
    init();
  } catch (error) {
    subscriptions.forEach((unsubscribe) => unsubscribe());
    throw error;
  } finally {
    owned = outer;
  }
  return subscriptions;
}
