/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ColorRepresentation } from '@iwsdk/core';
import type { P } from './core.js';

/** What every prop builder receives. */
export interface Ctx {
  /** The main colour: the caller's `color` if given, otherwise `fallback`. */
  c(fallback: ColorRepresentation): ColorRepresentation;
  /** True if the caller passed a colour. */
  custom: boolean;
  variant: string;
  seed: number;
  rnd: () => number;
}

export interface PropDef {
  desc: string;
  /** How held/holdTool should hold it: shape and the local direction the business end points. */
  tool?: { shape: 'stick' | 'compact' | 'shield' | 'nozzle'; forward: [number, number, number] };
  variants?: readonly string[];
  parts?: readonly string[];
  build(o: Ctx): P;
}
