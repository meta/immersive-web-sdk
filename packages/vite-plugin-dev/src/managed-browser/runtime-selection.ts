/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from 'fs';
import type { NodeRuntimeSupport } from '@iwsdk/runtime-node';
/** Why the session's runtime was chosen (`--runtime`, `IWSDK_RUNTIME`, iwsdk.config.json `dev.runtime`, or `auto`). */
export interface ManagedRuntimeSelection {
  requested: 'chromium' | 'node' | 'auto';
  selected: 'chromium' | 'node';
  reason: string;
}

/** The Node majors the runtime child runs on (`@iwsdk/runtime-node` engines). The plugin itself runs on Node 20+. */
const NODE_RUNTIME_MIN_MAJOR = 24;

const INSTALL_HINT =
  '`npm install --save-dev @iwsdk/runtime-node` (it needs Node 24 or later)';

/**
 * Whether the Node runtime can run here, without loading `@iwsdk/runtime-node` unless the running Node can use it:
 * it is an optional dependency of this plugin (npm skips it on Node < 24, or an install may leave it out), so a
 * missing module or an old Node is an answer with the fix, never a crash. Never throws.
 */
export async function checkNodeRuntimeAvailability(options: {
  projectRoot?: string;
  nodeVersion?: string;
  importRuntimeNode?: () => Promise<
    Pick<typeof import('@iwsdk/runtime-node'), 'checkNodeRuntimeSupport'>
  >;
}): Promise<NodeRuntimeSupport> {
  const nodeVersion = options.nodeVersion ?? process.versions.node;
  if (Number(nodeVersion.split('.')[0]) < NODE_RUNTIME_MIN_MAJOR) {
    return {
      supported: false,
      reason: `the Node runtime needs Node ${NODE_RUNTIME_MIN_MAJOR} or later; this dev server runs on Node ${nodeVersion}`,
    };
  }
  let runtimeNode: Pick<
    typeof import('@iwsdk/runtime-node'),
    'checkNodeRuntimeSupport'
  >;
  try {
    runtimeNode = await (
      options.importRuntimeNode ?? (() => import('@iwsdk/runtime-node'))
    )();
  } catch (error) {
    return {
      supported: false,
      reason: `@iwsdk/runtime-node is not installed (${error instanceof Error ? error.message.split('\n')[0] : String(error)}); install it with ${INSTALL_HINT}`,
    };
  }
  try {
    return await runtimeNode.checkNodeRuntimeSupport({
      projectRoot: options.projectRoot,
    });
  } catch (error) {
    return {
      supported: false,
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}

export type ManagedRuntimeRequest = 'chromium' | 'node' | 'auto';

const RUNTIMES: readonly ManagedRuntimeRequest[] = ['chromium', 'node', 'auto'];

/**
 * The requested runtime and where it came from, by precedence: `IWSDK_DEV_RUNTIME` (what `iwsdk dev --runtime`
 * sets), `IWSDK_RUNTIME`, iwsdk.config.json `dev.runtime`, else `chromium`. An invalid value throws with its
 * source named.
 */
export function resolveRuntimeRequest(
  env: NodeJS.ProcessEnv,
  manifestRuntime: unknown,
): { requested: ManagedRuntimeRequest; source: string } {
  const candidates: Array<[string, unknown]> = [
    ['--runtime (IWSDK_DEV_RUNTIME)', env.IWSDK_DEV_RUNTIME],
    ['IWSDK_RUNTIME', env.IWSDK_RUNTIME],
    ['iwsdk.config.json dev.runtime', manifestRuntime],
  ];
  for (const [source, raw] of candidates) {
    if (raw == null || raw === '') {
      continue;
    }
    const value = String(raw).trim().toLowerCase();
    if (!(RUNTIMES as readonly string[]).includes(value)) {
      throw new Error(
        `[IWSDK] ${source} must be one of ${RUNTIMES.join(', ')}; got ${JSON.stringify(raw)}`,
      );
    }
    return { requested: value as ManagedRuntimeRequest, source };
  }
  return { requested: 'chromium', source: 'default' };
}

export interface RuntimeSelectionInput {
  requested: ManagedRuntimeRequest;
  source: string;
  headless: boolean;
  checkNodeSupport(): Promise<NodeRuntimeSupport>;
  /** Whether the host has a GPU device Chromium can use (default: /dev/dri exists). */
  hasGpu?: () => boolean;
  platform?: NodeJS.Platform;
  /**
   * The session's clock (`--clock`): the Node runtime runs on agent time only, so `realtime` refuses `node`, and
   * `auto` picks Node only for agent time.
   */
  clock?: 'agent' | 'realtime' | null;
}

export class RuntimeSelectionError extends Error {
  readonly code = 'runtime_unavailable';
  /** Why, as a stable code when the support check gave one (`vc_runtime_missing`), with its structured fields. */
  readonly reason?: string;
  readonly details?: Record<string, unknown>;
  constructor(
    message: string,
    cause?: { reason?: string; details?: Record<string, unknown> },
  ) {
    super(message);
    if (cause?.reason) {
      this.reason = cause.reason;
      this.details = cause.details;
    }
  }
}

/**
 * Picks the managed runtime. `node` (always agent time) is headless-only and must be supported here, else a
 * {@link RuntimeSelectionError} says why and what to do; `auto` picks Node for agent-time sessions on GPU-less Linux
 * hosts where it is installed, Chromium otherwise (real time is Chromium's), and records the reason either way.
 */
export async function selectManagedRuntime(
  input: RuntimeSelectionInput,
): Promise<{
  selection: ManagedRuntimeSelection;
  support: NodeRuntimeSupport | null;
}> {
  const { requested, source, headless } = input;
  const chromium = (
    reason: string,
    support: NodeRuntimeSupport | null = null,
  ) => ({
    selection: { requested, selected: 'chromium' as const, reason },
    support,
  });
  if (requested === 'chromium') {
    return chromium(
      source === 'default' ? 'default runtime' : `requested by ${source}`,
    );
  }
  if (input.clock === 'realtime') {
    if (requested === 'node') {
      throw new RuntimeSelectionError(
        'The Node runtime runs on agent time only (`iwsdk clock advance` moves its time); real-time sessions run in Chromium. Drop --clock realtime, or use --runtime chromium.',
      );
    }
    return chromium(
      'auto: real time runs in Chromium (the Node runtime is agent time only)',
    );
  }
  if (requested === 'auto' && input.clock !== 'agent') {
    return chromium(
      'auto: real time runs in Chromium (the Node runtime is agent time only: use --runtime node for it)',
    );
  }
  if (!headless) {
    if (requested === 'node') {
      throw new RuntimeSelectionError(
        `The Node runtime is headless-only, and this session is headed (a person watches the browser). Use \`iwsdk dev up --runtime node\` without --headed / collaborate mode, or --runtime chromium.`,
      );
    }
    return chromium('auto: headed sessions use Chromium');
  }
  const platform = input.platform ?? process.platform;
  if (requested === 'auto') {
    if (platform !== 'linux') {
      return chromium(
        `auto: ${platform} hosts have a GPU, so headless Chromium renders with it (use --runtime node for the Node runtime)`,
      );
    }
    if ((input.hasGpu ?? (() => existsSync('/dev/dri')))()) {
      return chromium(
        'auto: this host has a GPU (/dev/dri), so headless Chromium renders with it',
      );
    }
  }
  const support = await input.checkNodeSupport();
  if (!support.supported) {
    if (requested === 'node') {
      throw new RuntimeSelectionError(
        nodeOnlyCli()
          ? `The Node runtime cannot run here: ${support.reason}.`
          : `The Node runtime was requested by ${source} but cannot run here: ${support.reason}. Fix that, or use --runtime chromium.`,
        { reason: support.code, details: support.details },
      );
    }
    return chromium(
      `auto: the Node runtime is unavailable (${support.reason})`,
      support,
    );
  }
  return {
    selection: {
      requested,
      selected: 'node',
      reason:
        requested === 'node'
          ? `requested by ${source}`
          : 'auto: headless agent-time session on a GPU-less Linux host with @iwer/native-node installed',
    },
    support,
  };
}

/**
 * The dev server was started by a CLI that runs only the Node runtime on agent time (`@iwsdk/dev`; @iwsdk/cli's
 * `runCli({ profile: 'node-agent' })` passes IWSDK_CLI_PROFILE): its hints don't offer Chromium.
 */
export function nodeOnlyCli(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.IWSDK_CLI_PROFILE === 'node-agent';
}
