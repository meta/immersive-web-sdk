/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * The agent-time journal (`run-<k>/journal.log`): a log of what reached the page, in the order it did, written as
 * `iwsdk` command lines with `#` comments (page loads, relaunches, results). It is a record for reading, not a script
 * to run again. Pure: no fs, no session state.
 */

/** A runtime operation as the journal needs it: its ws method and its CLI words (`@iwsdk/cli/contract`'s list). */
export interface JournalOperation {
  wsMethod: string;
  cliPath: readonly string[];
  /** The operation needs the page in XR (NodeSession answers `xr_not_presenting`). */
  requiresPresenting?: boolean;
}

/**
 * The CLI's operations (`RUNTIME_OPERATIONS` of `@iwsdk/cli/contract`), which map ws methods to the CLI words a
 * journal line is written in. The writer takes them as an argument: the runtime package doesn't depend
 * on the CLI.
 */
export type JournalOperations = readonly JournalOperation[];

// ---------------------------------------------------------------------------------------------------------------
// Types

export interface JournalHeader {
  /** `dev up` flags with defaults filled in; pasteable onto `iwsdk dev up`. */
  setup: string;
  /** The app's `iwer.device` setting. */
  device: string;
  seed: number;
  /** `sha: null` outside git (`# commit: unknown`). */
  commit: { sha: string | null; dirty: string[] };
  versions: string;
}

/** An advance as journaled: `capture` when it is not the default `last`; never `outputDir`. */
export interface AdvanceParams {
  length: string;
  until?: string[];
  trace?: string[];
  wallBudget?: string;
  allowUnloaded?: boolean;
  /** `--capture` as typed: `last` (the default), `none` or `every:N`. */
  capture?: string;
}

/** `# => <json>` after an advance: how it ended. */
export interface ResultLine {
  exit: number;
  stop: { reason: string; page: number; frame: number };
  errorCount: number;
  firstError: string | null;
  wallMs: number;
  digest: string | null;
}

/** `# => {"ok":false,"error":"…"}` after a command or `browser run` line that failed on the page. */
export interface ScriptResultLine {
  ok: boolean;
  error?: string;
}

// ---------------------------------------------------------------------------------------------------------------
// Constants

export const CLOCK_ADVANCE_METHOD = 'clock_advance';
export const BROWSER_RUN_METHOD = 'browser_run';
export const RELOAD_PAGE_METHOD = 'reload_page';
/** Params the writer leaves out of `--input-json`: they select a page or carry a grant, not what the command did. */
export const SESSION_BOUND_PARAMS: ReadonlySet<string> = new Set([
  'expectedTab',
  'runtimeTarget',
  'browserEpoch',
]);

/** Methods that only read (never journaled; they must not change app-visible state). */
const READ_ONLY_METHODS = new Set([
  'get_session_status',
  'get_transform',
  'get_select_value',
  'get_gamepad_state',
  'get_device_state',
  'get_hand_state',
  'list_targets',
  'get_world_state',
  'get_objects',
  'get_scene_hierarchy',
  'get_object_transform',
  'get_render_stats',
  'ecs_query_entity',
  'ecs_find_entities',
  'ecs_list_systems',
  'ecs_list_components',
  'ecs_snapshot',
  'ecs_diff',
  'ui_inspect',
  'ui_list_assets',
  'ui_placement',
  'screenshot',
  'browser_snapshot',
  'get_console_logs',
  'browser_set_muted',
  'browser_profile',
  'browser_filmstrip',
]);

/**
 * Whether a successful relayed command belongs in the journal: state-changing page commands only. Never clock,
 * runtime, scene or internal (`__`) methods, nor `reload_page` (the PageLoadController journals reloads itself).
 */
export function isJournaledMethod(method: string): boolean {
  return (
    !READ_ONLY_METHODS.has(method) &&
    !method.startsWith('clock_') &&
    !method.startsWith('runtime_') &&
    !method.startsWith('scene_') &&
    !method.startsWith('__') &&
    method !== RELOAD_PAGE_METHOD
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Writer

function assertOneLine(value: string, what: string): void {
  if (/[\r\n]/.test(value)) {
    throw new RangeError(`${what} must be one line: ${JSON.stringify(value)}`);
  }
}

/** The `# key: value` header lines of a run's log, joined with `\n` (no trailing newline). */
export function formatHeader(h: JournalHeader): string {
  return Object.entries({
    'iwsdk-journal': 'log',
    setup: h.setup,
    device: h.device,
    seed: String(h.seed),
    commit: formatCommit(h.commit),
    versions: h.versions,
  })
    .map(([key, value]) => {
      assertOneLine(value, `header ${key}`);
      return `# ${key}: ${value}`.trimEnd();
    })
    .join('\n');
}

/**
 * `1a2b3c4d`, `1a2b3c4d dirty: src/a.ts, src/b.ts`, or `unknown` outside git. Dirty files are separated by `, `
 * (informational only).
 */
function formatCommit(commit: JournalHeader['commit']): string {
  const sha = commit.sha ?? 'unknown';
  return commit.dirty.length > 0
    ? `${sha} dirty: ${commit.dirty.join(', ')}`
    : sha;
}

/** POSIX single quoting: `it's` → `'it'\''s'`. Everything inside is literal to sh. */
export function quoteWord(word: string): string {
  assertOneLine(word, 'a journal word');
  return `'${word.replace(/'/g, "'\\''")}'`;
}

function commandLine(words: string[]): string {
  return ['iwsdk', ...words.map(quoteWord)].join(' ');
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toList(value: unknown, what: string): string[] {
  if (value == null) {
    return [];
  }
  const list = Array.isArray(value) ? value : [value];
  return list.map((item) => {
    if (typeof item !== 'string') {
      throw new TypeError(`clock_advance ${what} must be strings`);
    }
    return item;
  });
}

function advanceWords(params: unknown): string[] {
  if (!isPlainObject(params) || typeof params.length !== 'string') {
    throw new TypeError('clock_advance needs params.length (a string)');
  }
  const words = ['clock', 'advance', params.length];
  for (const until of toList(params.until, 'until')) {
    words.push('--until', until);
  }
  for (const trace of toList(params.trace, 'trace')) {
    words.push('--trace', trace);
  }
  if (params.wallBudget != null) {
    if (typeof params.wallBudget !== 'string') {
      throw new TypeError('clock_advance wallBudget must be a length string');
    }
    words.push('--wall-budget', params.wallBudget);
  }
  if (params.capture != null && params.capture !== 'last') {
    if (typeof params.capture !== 'string') {
      throw new TypeError('clock_advance capture must be a string');
    }
    words.push('--capture', params.capture);
  }
  if (params.allowUnloaded === true) {
    words.push('--allow-unloaded');
  }
  return words;
}

function journaledParams(
  method: string,
  params: unknown,
): Record<string, unknown> {
  if (params == null) {
    return {};
  }
  if (!isPlainObject(params)) {
    throw new TypeError(`${method} params must be an object`);
  }
  return Object.fromEntries(
    Object.entries(params).filter(
      ([key, value]) => !SESSION_BOUND_PARAMS.has(key) && value !== undefined,
    ),
  );
}

function inputJsonWords(params: Record<string, unknown>): string[] {
  return Object.keys(params).length > 0
    ? ['--input-json', JSON.stringify(params)]
    : [];
}

/**
 * A ws method and its params as a journal command line, through the CLI's operations (wsMethod ↔ cliPath):
 * `iwsdk 'xr' 'set-input-mode' '--input-json' '{"mode":"hand"}'`. Empty params write no `--input-json`.
 * - `clock_advance` is written as flags from its AdvanceParams; `--capture` only when it is not `last`, and
 *   `outputDir` is dropped.
 * - `reload_page` writes `params.boot` as `--boot <value>`.
 * - `browser_run` takes `{path, sha256}` (see formatBrowserRun).
 * - `expectedTab` and `runtimeTarget` are never journaled (see SESSION_BOUND_PARAMS).
 * Throws on a method that has no CLI words.
 */
export function formatCommand(
  operations: JournalOperations,
  method: string,
  params: unknown,
): string {
  if (method === CLOCK_ADVANCE_METHOD) {
    return commandLine(advanceWords(params));
  }
  if (method === BROWSER_RUN_METHOD) {
    const p = journaledParams(method, params);
    if (typeof p.path !== 'string' || typeof p.sha256 !== 'string') {
      throw new TypeError('browser_run needs params {path, sha256}');
    }
    return formatBrowserRun(p.path, p.sha256);
  }
  const operation = operations.find((op) => op.wsMethod === method);
  if (!operation) {
    throw new Error(`No CLI command for ws method ${method}`);
  }
  const rest = journaledParams(method, params);
  const words = [...operation.cliPath];
  if (method === RELOAD_PAGE_METHOD && rest.boot !== undefined) {
    if (rest.boot !== 'ready' && rest.boot !== 'none') {
      throw new TypeError('reload_page boot must be "ready" or "none"');
    }
    words.push('--boot', rest.boot);
    delete rest.boot;
  }
  return commandLine([...words, ...inputJsonWords(rest)]);
}

/** `iwsdk 'browser' 'run' '<path>' '--sha256' '<hex>'`; the sha256 covers the script's entry file. */
export function formatBrowserRun(path: string, sha256: string): string {
  return commandLine(['browser', 'run', path, '--sha256', sha256]);
}

/** `# => ` + JSON, with CLI-HELP's field order. */
export function formatResult(r: ResultLine): string {
  const ordered: ResultLine = {
    exit: r.exit,
    stop: { reason: r.stop.reason, page: r.stop.page, frame: r.stop.frame },
    errorCount: r.errorCount,
    firstError: r.firstError,
    wallMs: r.wallMs,
    digest: r.digest,
  };
  return `# => ${JSON.stringify(ordered)}`;
}

/** Longest `error` a result line keeps (one line). */
const SCRIPT_ERROR_MAX = 300;

/** `# => {"ok":false,"error":"…"}`: the result line of a `browser run` whose script started and failed. */
export function formatScriptResult(r: ScriptResultLine): string {
  const error =
    r.error == null
      ? undefined
      : (() => {
          const line = r.error.replace(/\s+/g, ' ').trim();
          return line.length > SCRIPT_ERROR_MAX
            ? `${line.slice(0, SCRIPT_ERROR_MAX - 1)}…`
            : line;
        })();
  return `# => ${JSON.stringify({ ok: r.ok, ...(error == null ? {} : { error }) })}`;
}

/** `# --- … ---` */
export function formatPageComment(text: string): string {
  assertOneLine(text, 'a page comment');
  return `# --- ${text} ---`;
}

/** `# unrecorded: …` */
export function formatUnrecorded(text: string): string {
  assertOneLine(text, 'an unrecorded comment');
  return `# unrecorded: ${text}`;
}
