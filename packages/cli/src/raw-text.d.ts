/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/** A text file inlined as a string: Vite (tests) natively, rollup through raw-text in rollup.config.js. */
declare module '*.txt?raw' {
  const text: string;
  export default text;
}
