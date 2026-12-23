/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { defineComponents } from '@iwsdk/core';
import { blockComponents } from './blocks/index.js';
import { Elevator, Product, ProductCard, SettingsPanel, ShelfSpot } from './store-components.js';

export default defineComponents([...blockComponents, Elevator, Product, ProductCard, SettingsPanel, ShelfSpot]);
