/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The built-in catalogs: one import per category file. A category file exports
 * an AssetCatalog (id -> AssetDef) and only imports parts, look and builder
 * (plus `import type` from ../asset.js). Add a line here for a new file.
 */

import type { AssetCatalog } from '../asset.js';
import { characters } from './characters.js';
import { kitchen } from './kitchen.js';
import { tools } from './tools.js';
import { market } from './market.js';
import { boats } from './boats.js';
import { lib31a } from './c3-1a.js';
import { lib31b } from './c3-1b.js';
import { lib31c } from './c3-1c.js';
import { lib32a } from './c3-2a.js';
import { lib32b } from './c3-2b.js';
import { lib33a } from './c3-3a.js';
import { lib33b } from './c3-3b.js';
import { lib34a } from './c3-4a.js';
import { lib34b } from './c3-4b.js';
import { lib34c } from './c3-4c.js';
import { lib35 } from './c3-5.js';
import { lib36a } from './c3-6a.js';
import { lib36b } from './c3-6b.js';
import { lib37 } from './c3-7.js';
import { lib38 } from './c3-8.js';
import { lib39a } from './c3-9a.js';
import { lib39b } from './c3-9b.js';
import { lib310a } from './c3-10a.js';
import { lib310b } from './c3-10b.js';
import { lib311a } from './c3-11a.js';
import { lib311b } from './c3-11b.js';
import { lib312a } from './c3-12a.js';
import { lib312b } from './c3-12b.js';
import { lib313 } from './c3-13.js';
import { lib314a } from './c3-14a.js';
import { lib314b } from './c3-14b.js';
import { lib41 } from './c4-1.js';
import { lib42 } from './c4-2.js';
import { lib43 } from './c4-3.js';
import { lib44 } from './c4-4.js';
import { lib45 } from './c4-5.js';
import { lib46 } from './c4-6.js';
import { lib47 } from './c4-7.js';
import { lib48 } from './c4-8.js';

export const CATEGORY_FILES: AssetCatalog[] = [kitchen, tools, characters, market, boats, lib31a, lib31b, lib31c, lib32a, lib32b, lib33a, lib33b, lib34a, lib34b, lib34c, lib35, lib36a, lib36b, lib37, lib38, lib39a, lib39b, lib310a, lib310b, lib311a, lib311b, lib312a, lib312b, lib313, lib314a, lib314b, lib41, lib42, lib43, lib44, lib45, lib46, lib47, lib48];
