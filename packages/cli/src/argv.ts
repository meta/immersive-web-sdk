/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { CliOptionValue, CliOptions, ParsedArgv } from './cli-types.js';

function toCamelCase(flagName: string): string {
  return flagName.replace(/-([a-z])/g, (_, letter: string) =>
    letter.toUpperCase(),
  );
}

type ArgvToken =
  | { kind: 'positional'; value: string }
  | { kind: 'option'; key: string; value: CliOptionValue };

/** Flags that never take a value other than `true`/`false` (camelCase). Runtime schemas add theirs (runCli). */
export const BOOLEAN_FLAGS: ReadonlySet<string> = new Set([
  'raw',
  'help',
  'helpAll',
  'version',
  'force',
  'foreground',
  'allowUnloaded',
  'headless',
  'headed',
  'open',
  'reload',
]);

/**
 * `--name value` takes the next word as its value unless that starts with `--` (so `--upto -1` has the value
 * `-1`); `--name` alone is `true`; `--name=value` is the value; `--no-name` is `false`. A boolean flag (`booleans`)
 * takes the next word only if it is `true` or `false`, so it never swallows a positional. Words are used as given:
 * the shell already removed its quoting.
 */
function tokenizeArgv(
  argv: string[],
  booleans: ReadonlySet<string> = BOOLEAN_FLAGS,
): ArgvToken[] {
  const tokens: ArgvToken[] = [];
  for (let index = 0; index < argv.length; index++) {
    const token = argv[index];
    if (!token.startsWith('--') || token === '--') {
      tokens.push({ kind: 'positional', value: token });
      continue;
    }
    const equals = token.indexOf('=');
    if (equals > 2) {
      const key = toCamelCase(token.slice(2, equals));
      tokens.push({ kind: 'option', key, value: token.slice(equals + 1) });
      continue;
    }
    if (/^--no-[a-z]/.test(token)) {
      tokens.push({
        kind: 'option',
        key: toCamelCase(token.slice(5)),
        value: false,
      });
      continue;
    }

    const key = toCamelCase(token.slice(2));
    const next = argv[index + 1];
    if (booleans.has(key)) {
      const isBool = next === 'true' || next === 'false';
      tokens.push({
        kind: 'option',
        key,
        value: isBool ? next === 'true' : true,
      });
      index += isBool ? 1 : 0;
      continue;
    }

    if (next && !next.startsWith('--')) {
      tokens.push({ kind: 'option', key, value: next });
      index++;
      continue;
    }

    tokens.push({ kind: 'option', key, value: true });
  }
  return tokens;
}

export function parseArgv(
  argv: string[],
  booleans?: ReadonlySet<string>,
): ParsedArgv {
  const positionals: string[] = [];
  const options: CliOptions = {};

  for (const token of tokenizeArgv(argv, booleans)) {
    if (token.kind === 'positional') {
      positionals.push(token.value);
    } else {
      // A repeated flag keeps its last value here; collectOptionValues returns every one.
      options[token.key] = token.value;
    }
  }

  return { positionals, options };
}

/**
 * Every value of a repeatable flag, in order (`--until a --until b` gives `['a', 'b']`). `key` is the camelCase
 * option name. An occurrence without a value is `true`.
 */
export function collectOptionValues(
  argv: string[],
  key: string,
  booleans?: ReadonlySet<string>,
): CliOptionValue[] {
  return tokenizeArgv(argv, booleans).flatMap((token) =>
    token.kind === 'option' && token.key === key ? [token.value] : [],
  );
}

export function safeJsonParse<T = unknown>(raw: string, label: string): T {
  try {
    return JSON.parse(raw) as T;
  } catch (error) {
    throw new Error(`${label} must be valid JSON: ${String(error)}`);
  }
}

export function parseIntegerOption(
  value: CliOptionValue | undefined,
  label: string,
  fallback: number,
): number {
  if (value == null) {
    return fallback;
  }

  const parsed = Number.parseInt(String(value), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${label} must be a positive integer`);
  }

  return parsed;
}

export function parseOptionalPositiveIntegerOption(
  value: CliOptionValue | undefined,
  label: string,
): number | undefined {
  if (value == null) {
    return undefined;
  }
  if (typeof value !== 'string') {
    throw new Error(`${label} requires a positive integer value`);
  }

  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error(`${label} must be a positive integer`);
  }
  return parsed;
}
