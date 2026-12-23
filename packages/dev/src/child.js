/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/** How long to wait for the rest of a finished child's output when something it started still holds the pipes. */
const DRAIN_MS = 2000;

/** Calls `done(code, signal)` once, when the child has exited and its output has been read to the end. */
export function onceDone(child, done) {
  let timer;
  child.once('exit', (code, signal) => {
    timer = setTimeout(() => done(code, signal), DRAIN_MS);
  });
  child.once('close', (code, signal) => {
    if (timer) {
      clearTimeout(timer);
      done(code, signal);
    }
  });
}
