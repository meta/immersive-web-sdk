/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { defineComponents } from '@iwsdk/core';
import { Ball, Game, Pad, Settings } from './fixture-components.js';

export default defineComponents([Pad, Game, Ball, Settings]);
