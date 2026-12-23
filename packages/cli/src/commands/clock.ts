/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from 'path';
import {
  collectOptionValues,
  parseIntegerOption,
  safeJsonParse,
} from '../argv.js';
import {
  createFailure,
  createRawOutput,
  createSuccess,
  withExitCode,
} from '../cli-results.js';
import type {
  CliExitOutput,
  CliFailure,
  CliOptions,
  CliOptionValue,
  ResolvedCliIo,
} from '../cli-types.js';
import { CLOCK_COMMANDS } from '../clock-help.js';
import {
  getRuntimeOperationByCliPath,
  resolveRuntimeOperationRequest,
} from '../runtime-contract.js';
import {
  formatMissingRuntimeMessage,
  getRuntimeSession,
  resolveWorkspaceRoot,
} from '../runtime-state.js';
import {
  getRuntimeFailureReason,
  startRuntimeOperationTelemetry,
} from '../runtime-telemetry.js';
import {
  RuntimeCommandExecutionError,
  sendRuntimeCommand,
} from '../runtime-transport.js';

const COMMON_OPTIONS = ['help', 'raw', 'timeout', 'workspace'];
const COMMAND_OPTIONS: Record<string, string[]> = {
  status: [],
  cancel: [],
  advance: [
    'until',
    'trace',
    'capture',
    'wallBudget',
    'outputDir',
    'allowUnloaded',
    'inputJson',
  ],
};
const BOOLEAN_OPTIONS = ['raw', 'allowUnloaded'];

function toFlag(key: string): string {
  return `--${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireString(value: CliOptionValue | undefined, key: string) {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== 'string') {
    throw new Error(`${toFlag(key)} requires a value`);
  }
  return value;
}

function requireStrings(argv: string[], key: string): string[] | undefined {
  const values = collectOptionValues(argv, key);
  if (values.length === 0) {
    return undefined;
  }
  return values.map((value) => requireString(value, key)!);
}

/**
 * Boolean flags take no value, but the argv parser gives a flag the next word: `--raw 2s` is `--raw` and the
 * positional `2s`.
 */
function takeBooleanFlags(
  options: CliOptions,
  positionals: string[],
): Record<string, boolean> {
  const flags: Record<string, boolean> = {};
  for (const key of BOOLEAN_OPTIONS) {
    const value = options[key];
    if (value === undefined || value === false || value === 'false') {
      continue;
    }
    flags[key] = true;
    if (typeof value === 'string' && value !== 'true') {
      positionals.push(value);
    }
  }
  return flags;
}

function resolvePath(cwd: string, value: unknown): unknown {
  return typeof value === 'string' && value.length > 0
    ? path.resolve(cwd, value)
    : value;
}

/** clock_advance params: --input-json first, then the positional length and the flags, which win. */
function buildAdvanceParams(
  argv: string[],
  options: CliOptions,
  positionals: string[],
  flags: Record<string, boolean>,
  cwd: string,
): Record<string, unknown> {
  const inputJson = requireString(options.inputJson, 'inputJson');
  const base =
    inputJson === undefined ? {} : safeJsonParse(inputJson, '--input-json');
  if (!isRecord(base)) {
    throw new Error('--input-json must be a JSON object');
  }
  const params: Record<string, unknown> = { ...base };
  if (positionals.length > 1) {
    throw new Error(
      `iwsdk clock advance takes one <length>; got ${positionals.map((entry) => JSON.stringify(entry)).join(', ')}. Quote a condition that contains spaces.`,
    );
  }
  if (positionals[0] !== undefined) {
    params.length = positionals[0];
  }
  const until = requireStrings(argv, 'until');
  if (until) {
    params.until = until;
  }
  const trace = requireStrings(argv, 'trace');
  if (trace) {
    params.trace = trace;
  }
  for (const key of ['capture', 'wallBudget'] as const) {
    const value = requireString(options[key], key);
    if (value !== undefined) {
      params[key] = value;
    }
  }
  const outputDir = requireString(options.outputDir, 'outputDir');
  if (outputDir !== undefined) {
    params.outputDir = outputDir;
  }
  if (flags.allowUnloaded) {
    params.allowUnloaded = true;
  }
  // The dev server runs elsewhere; a relative directory means one under this shell's cwd.
  params.outputDir = resolvePath(cwd, params.outputDir);
  if (params.outputDir === undefined) {
    delete params.outputDir;
  }
  if (params.length === undefined) {
    throw new Error(
      'iwsdk clock advance needs a <length>: 2s, 500ms, 30f, @10s or @400f (iwsdk clock advance --help)',
    );
  }
  return params;
}

/** The params `iwsdk clock <command> …` sends; exported for tests. */
export function buildClockParams(
  command: string,
  argv: string[],
  options: CliOptions,
  extraPositionals: string[],
  cwd: string,
): { params: Record<string, unknown>; raw: boolean } {
  const allowed = COMMAND_OPTIONS[command];
  if (!allowed) {
    throw new Error(
      `Unknown clock command "${command}". Available: ${CLOCK_COMMANDS.join(', ')} (iwsdk clock --help)`,
    );
  }
  const permitted = new Set([...COMMON_OPTIONS, ...allowed]);
  const unknown = Object.keys(options).find((key) => !permitted.has(key));
  if (unknown) {
    throw new Error(
      `Unknown option ${toFlag(unknown)} for iwsdk clock ${command} (iwsdk clock ${command} --help)`,
    );
  }
  const positionals = [...extraPositionals];
  const flags = takeBooleanFlags(options, positionals);
  if (command === 'advance') {
    return {
      params: buildAdvanceParams(argv, options, positionals, flags, cwd),
      raw: flags.raw === true,
    };
  }
  if (positionals.length > 0) {
    throw new Error(`iwsdk clock ${command} takes no arguments`);
  }
  return { params: {}, raw: flags.raw === true };
}

/** advance exits with the result's `exit`; status and cancel with 0. */
export function clockExitCode(command: string, result: unknown): number {
  if (command !== 'advance') {
    return 0;
  }
  const exit = isRecord(result) ? result.exit : undefined;
  return typeof exit === 'number' &&
    Number.isInteger(exit) &&
    exit >= 0 &&
    exit <= 255
    ? exit
    : 0;
}

/**
 * `iwsdk clock status|advance|cancel`. Writes the result like other runtime commands (the JSON envelope,
 * or the bare result with --raw) and exits with the result's `exit` for advance. An error is the
 * failure JSON on stderr, exit 1, with the dev server's code (`clock_busy`, …) as `error.code`.
 */
export async function handleClockCommand(
  command: string | undefined,
  argv: string[],
  options: CliOptions,
  extraPositionals: string[],
  io: ResolvedCliIo,
): Promise<CliExitOutput | CliFailure> {
  const operation = command
    ? getRuntimeOperationByCliPath('clock', command)
    : undefined;
  if (!command || !operation) {
    throw new Error(
      `Unknown clock command "${command ?? ''}". Available: ${CLOCK_COMMANDS.join(', ')} (iwsdk clock --help)`,
    );
  }

  const telemetry = startRuntimeOperationTelemetry(operation);
  let request: ReturnType<typeof resolveRuntimeOperationRequest>;
  let raw: boolean;
  let timeoutMs: number | undefined;
  try {
    const built = buildClockParams(
      command,
      argv,
      options,
      extraPositionals,
      io.cwd,
    );
    raw = built.raw;
    request = resolveRuntimeOperationRequest(operation, built.params);
    // Without --timeout, advance is timed by the server's progress heartbeat.
    timeoutMs =
      options.timeout === undefined
        ? undefined
        : parseIntegerOption(options.timeout, '--timeout', 0);
  } catch (error) {
    telemetry.fail('invalid_input');
    throw error;
  }

  const workspaceRoot = await resolveWorkspaceRoot({
    cwd: io.cwd,
    workspace:
      typeof options.workspace === 'string' ? options.workspace : undefined,
    requireRunning: true,
  });
  const session = await getRuntimeSession(workspaceRoot);
  if (!session) {
    telemetry.fail('no_runtime');
    throw new Error(formatMissingRuntimeMessage(workspaceRoot));
  }
  telemetry.attachSession(session);

  let response;
  try {
    response = await sendRuntimeCommand({
      port: session.port,
      method: operation.wsMethod,
      params: request.params,
      target: request.target,
      timeoutMs,
      runtimeSession: session,
    });
  } catch (error) {
    telemetry.fail(getRuntimeFailureReason(error));
    if (error instanceof RuntimeCommandExecutionError) {
      const details = error.details ?? {};
      return createFailure(
        error.message,
        typeof details.code === 'string'
          ? details.code
          : 'runtime_command_failed',
        {
          ...details,
          ...(error.issueCause ? { cause: error.issueCause } : {}),
        },
      );
    }
    throw error;
  }
  telemetry.succeed();

  const result = response.result ?? response;
  const exitCode = clockExitCode(command, result);
  return withExitCode(
    raw
      ? createRawOutput(result)
      : createSuccess({ workspaceRoot, operation: operation.id, result }),
    exitCode,
  );
}
