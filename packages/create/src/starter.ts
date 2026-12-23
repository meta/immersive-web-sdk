/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ExperienceTarget } from './types.js';

/** What `--starter` / `--plan` resolved to before scaffolding. */
export interface StarterChoice {
  /** The @iwsdk/blocks starter to scaffold as, or null (plan found none). */
  starter: string | null;
  /** The starter's target; null keeps --target and the feature flags. */
  target: ExperienceTarget | null;
  /** The request `--plan` routed, recorded in iwsdk.plan.json. */
  request: string | null;
  title: string | null;
}

type BlocksLibrary = typeof import('@iwsdk/blocks');

/** @iwsdk/blocks, loaded from create's own dependencies (not bundled: its registry sits next to it). */
export async function loadBlocks(): Promise<BlocksLibrary> {
  return import('@iwsdk/blocks');
}

/**
 * Resolve `--starter <id>` and `--plan "<request>"`. A starter decides the
 * target; `--plan` with no matching starter keeps the plain starting point.
 */
export async function resolveStarterChoice(options: {
  template?: string;
  starter?: string;
  plan?: string;
}): Promise<StarterChoice | null> {
  if (options.starter === undefined && options.plan === undefined) {
    return null;
  }
  if (options.template === 'studio') {
    throw new Error(
      '--template studio cannot be combined with --starter or --plan.',
    );
  }
  const blocks = await loadBlocks();
  const request = options.plan?.trim() || null;
  if (options.plan !== undefined && request === null) {
    throw new Error(
      '--plan needs the request, for example --plan "a ring toss at a fair".',
    );
  }
  const id =
    options.starter ?? (request != null ? blocks.plan(request).starter : null);
  if (id == null) {
    return { starter: null, target: null, request, title: null };
  }
  const starter = blocks.getStarter(id);
  if (starter == null) {
    throw new Error(
      `Unknown starter "${id}". Starters: ${blocks
        .listStarters()
        .map((entry) => entry.id)
        .join(', ')}.`,
    );
  }
  return {
    starter: starter.id,
    target: starter.mode,
    request,
    title: starter.title,
  };
}

/** Apply the chosen starter to the project just scaffolded, and record the plan. */
export async function applyStarterChoice(
  outDir: string,
  choice: StarterChoice,
): Promise<string[]> {
  const blocks = await loadBlocks();
  const lines: string[] = [];
  if (choice.starter != null) {
    const result = blocks.applyStarter(outDir, choice.starter);
    lines.push(
      `Starter ${choice.starter}: ${result.blocks.length} blocks in src/blocks/ (${result.blocks.join(', ')})`,
    );
    for (const step of result.report.manual) {
      lines.push(`Manual step: ${step}`);
    }
    if (result.next.length > 0) {
      lines.push(
        '',
        'Starter next steps:',
        ...result.next.map((step) => `  - ${step}`),
      );
    }
  }
  if (choice.request != null) {
    blocks.recordPlan(outDir, choice.request, choice.starter);
  }
  return lines;
}
