/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The CLI operations the NodeSession tests journal (a subset of `@iwsdk/cli/contract`'s
 * RUNTIME_OPERATIONS, which vite-plugin-dev's clock-journal test checks in full): runtime-node doesn't depend on the CLI.
 */
import type { JournalOperations } from '../src/index.js';

export const OPERATIONS: JournalOperations = [
  { wsMethod: 'screenshot', cliPath: ['browser', 'screenshot'] },
  { wsMethod: 'browser_snapshot', cliPath: ['browser', 'snapshot'] },
  { wsMethod: 'browser_interact', cliPath: ['browser', 'interact'] },
  { wsMethod: 'get_console_logs', cliPath: ['browser', 'logs'] },
  { wsMethod: 'reload_page', cliPath: ['browser', 'reload'] },
  { wsMethod: 'ecs_query_entity', cliPath: ['ecs', 'query'] },
  { wsMethod: 'ecs_set_component', cliPath: ['ecs', 'set-component'] },
  { wsMethod: 'accept_session', cliPath: ['xr', 'enter'] },
  { wsMethod: 'set_input_mode', cliPath: ['xr', 'set-input-mode'] },
];
