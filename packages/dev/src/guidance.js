/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The preview's agent guidance (AGENTS.md, CLAUDE.md, skills and rules for this CLI), rendered at build time by
 * @iwsdk/core's guidance builder from agent-guidance/, written into apps by @iwsdk/cli's guidance sync.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GUIDANCE_TOOLS,
  loadGuidanceSource,
  syncAgentGuidance,
} from '@iwsdk/cli/agent-guidance';

const GUIDANCE_ROOT = fileURLToPath(
  new URL('../dist/agent-guidance/', import.meta.url),
);

export async function syncPreviewGuidance(
  projectRoot,
  { force = false, dryRun = false } = {},
) {
  const source = await loadGuidanceSource(GUIDANCE_ROOT, 'explicit');
  return syncAgentGuidance({
    projectRoot,
    source,
    tools: GUIDANCE_TOOLS,
    force,
    dryRun,
  });
}

/** The app's generated guidance predates CLI v2 (its stamp's major version is below 2). */
export function guidancePredatesV2(projectRoot) {
  for (const name of ['AGENTS.md', 'CLAUDE.md']) {
    let text = '';
    try {
      text = readFileSync(path.join(projectRoot, name), 'utf8');
    } catch {}
    const stamp = /iwsdk-agent-guidance version=(\d+)\./u.exec(text);
    if (stamp) {
      return Number(stamp[1]) < 2;
    }
  }
  return false;
}
