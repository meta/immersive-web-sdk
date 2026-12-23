/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * What the preview exposes of @iwsdk/cli: the commands that work on the Node runtime, and an answer for every other
 * one. The runtime commands are derived from @iwsdk/cli's own operation table (RUNTIME_OPERATIONS), with the rule the
 * dev server's Node session applies (vite-plugin-dev node-session-host.ts `nodeRoute`): editor operations and
 * Chromium-only tools are out.
 */
import { RUNTIME_OPERATIONS } from '@iwsdk/cli/contract';

/** Runtime command domains (`iwsdk <domain> <action>`): @iwsdk/cli's `browser` is the preview's `page`. */
export const RUNTIME_DOMAINS = ['xr', 'ecs', 'page', 'scene', 'ui'];

/** @iwsdk/cli's domain for a preview domain (`page` → `browser`; `browser` stays accepted for good). */
export const cliDomain = (domain) => (domain === 'page' ? 'browser' : domain);

/** Help tiers (DESIGN §3.1): the actions `--help` lists; `--help-all` adds the rest. */
export const COMMON_ACTIONS = {
  xr: [
    'enter',
    'exit',
    'look-at',
    'select',
    'press-ui',
    'run-sequence',
    'animate-to',
    'set-transform',
    'get-transform',
    'list-targets',
    'set-input-mode',
    'set-gamepad-state',
  ],
  ecs: ['find', 'query', 'set-component', 'components'],
  page: ['screenshot', 'logs', 'interact', 'reload'],
};

/** Tools a Node session answers with nothing useful (Chromium tab audio, Chrome profiles) or that need a headset. */
const NODE_EXCLUDED_TOOLS = new Set([
  'browser_set_muted',
  'browser_profile',
  'browser_filmstrip',
  'runtime_pair_headset',
  'runtime_recover',
]);

/** Operations the Node session refuses on agent time with what to run instead (kept: their answer teaches it). */
const AGENT_TIME_REFUSED = new Set(['ecs_pause', 'ecs_resume', 'ecs_step']);

function isEditorOperation(operation) {
  return operation.target?.role === 'editor' && operation.appFallback !== true;
}

/** The runtime operations the preview accepts, in @iwsdk/cli's order. */
export const PREVIEW_OPERATIONS = RUNTIME_OPERATIONS.filter(
  (operation) =>
    RUNTIME_DOMAINS.map(cliDomain).includes(operation.domain) &&
    !isEditorOperation(operation) &&
    !NODE_EXCLUDED_TOOLS.has(operation.mcpName),
);

/** The operations to list in help (the ones that only refuse on agent time are left out). */
export const LISTED_OPERATIONS = PREVIEW_OPERATIONS.filter(
  (operation) => !AGENT_TIME_REFUSED.has(operation.mcpName),
);

export function findPreviewOperation(domain, action) {
  return PREVIEW_OPERATIONS.find(
    (operation) =>
      operation.domain === cliDomain(domain) && operation.action === action,
  );
}

/** Whether `iwsdk <domain> <action>` exists in the full CLI (so the answer is "not in the preview", not "unknown"). */
export function isFullCliOperation(domain, action) {
  return RUNTIME_OPERATIONS.some(
    (operation) =>
      operation.domain === cliDomain(domain) && operation.action === action,
  );
}

/**
 * Commands of the full @iwsdk/cli that the preview leaves out, with what to do instead. Keys are `<command>` or
 * `<command> <subcommand>`.
 */
export const NOT_IN_PREVIEW = {
  'dev open':
    'The preview opens nothing. Give a person the app URL from `iwsdk status` (.data.forPeople) to open in their own browser.',
  'page run':
    'Scripts against a browser page are not in the preview. Use `iwsdk page interact`, `iwsdk xr …` and `iwsdk ecs …` commands, then `iwsdk clock advance`.',
  'page filmstrip':
    'Use `iwsdk clock advance <length> --capture every:<N>`: it writes the frames and a contact sheet.',
  'page profile':
    'Profiling a Chromium page is not in the preview (the Node runtime has no browser).',
  'page set-muted': 'The Node runtime has no browser tab to mute.',
  'runtime pair-headset':
    'Headsets are not in the preview. Open the app URL in Quest Browser yourself (no control from the CLI).',
  'runtime recover':
    'Use `iwsdk page reload` (a fresh page) or `iwsdk stop` (the next command starts a new run).',
  'runtime targets':
    'The preview has one page per app: `iwsdk status` shows it (run, page, frame, xr).',
  'runtime wait':
    'Nothing to wait for: every command starts the app when it is not running. `iwsdk status` shows the session.',
  mcp: 'The preview is CLI only: run `iwsdk <command>` from a shell.',
  adapter: 'The preview is CLI only (no MCP adapters).',
  upgrade:
    'Preview apps are upgraded by creating them again from a newer preview set.',
  asset:
    'Asset previews need the scene editor (not in the preview). Put the model in the scene and use `iwsdk page screenshot`.',
  device: 'Headsets are not in the preview.',
  apk: 'APKs are not in the preview.',
  init: 'Adopting an existing Vite app is not in the preview. Use `iwsdk create <dir>`.',
  'scene capabilities':
    "It is the scene editor's summary. `iwsdk ecs components` lists every registered component with its fields (type, default, min/max, enum).",
};

/** Runnable next steps for some of the answers above. */
export const NOT_IN_PREVIEW_NEXT = {
  'scene capabilities': ['ecs components', 'reference components'],
  'runtime targets': ['status'],
  'runtime wait': ['status'],
};

/** `start` flags that are already what the preview does: accepted, ignored, reported in notes. */
export const NO_OP_DEV_FLAGS = {
  noOpen: '--no-open',
  headless: '--headless',
};

/** `start` flag values that are already the preview's only choice. */
export const FIXED_DEV_VALUES = {
  runtime: 'node',
  clock: 'agent',
  aiMode: 'agent',
};

/** `start` flags the preview refuses: they ask for a browser or a person-watched session. */
export const REFUSED_DEV_FLAGS = {
  headed: 'The preview runs headless only (the Node runtime has no window).',
  open: 'The preview opens nothing. Give a person the app URL (.data.appUrl) instead.',
  nativeXrControl: 'Headsets are not in the preview.',
  allowBrowserAutomation:
    '`page run` is not in the preview, so there is nothing to allow.',
};
