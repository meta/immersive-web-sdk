/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Runtime parameters as flags (DESIGN §3.5, node-agent profile): each top-level property of an operation's
 * inputSchema is `--<kebab-name>`, converted by its schema type. Clock operations keep their own grammar.
 */
import { BOOLEAN_FLAGS } from './argv.js';
import type { CliOptionValue, CliOptions } from './cli-types.js';
import {
  commandName,
  commandText,
  didYouMean,
  RUNTIME_OPERATIONS,
  type JsonSchema,
  type RuntimeOperationDefinition,
} from './runtime-contract.js';

/** Global and reserved names: a generated flag never takes one (contract test). */
export const RESERVED_FLAGS = [
  'timeout',
  'help',
  'helpAll',
  'raw',
  'cwd',
  'workspace',
  'inputJson',
  'reload',
  'version',
] as const;
/** Near-collisions the contract test allows. */
export const ALLOWED_NEAR_COLLISIONS = ['timeoutMs', 'outputDir'];

const INTERNAL = new Set(['expectedTab', 'runtimeTarget']);

export const kebab = (key: string): string =>
  key.replace(/[A-Z]/g, (l) => `-${l.toLowerCase()}`);

/** The schema properties that become flags (none for clock operations). */
/** The command an operation is typed as: the node-agent profile names @iwsdk/cli's `browser` domain `page`. */
export const cliPath = commandName;

export function flagProperties(
  operation: RuntimeOperationDefinition,
): Array<[string, JsonSchema]> {
  if (operation.domain === 'clock') {
    return [];
  }
  return Object.entries(operation.inputSchema.properties ?? {}).filter(
    ([name]) => !INTERNAL.has(name),
  );
}

/** Flags that are boolean wherever they appear, plus the CLI's own: they never take a positional as value. */
export function booleanFlagSet(): Set<string> {
  const kinds = new Map<string, boolean>();
  for (const operation of RUNTIME_OPERATIONS) {
    for (const [name, schema] of flagProperties(operation)) {
      kinds.set(name, (kinds.get(name) ?? true) && schema.type === 'boolean');
    }
  }
  return new Set([
    ...BOOLEAN_FLAGS,
    ...[...kinds].filter(([, b]) => b).map(([n]) => n),
  ]);
}

function tryJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

const POINT =
  /^\s*(-?[\d.]+(?:e-?\d+)?)\s*,\s*(-?[\d.]+(?:e-?\d+)?)\s*,\s*(-?[\d.]+(?:e-?\d+)?)\s*$/i;

function hasXyzVariant(variants: JsonSchema[]): boolean {
  return variants.some(
    (v) =>
      v.type === 'object' && ['x', 'y', 'z'].every((k) => v.properties?.[k]),
  );
}

/** One flag's text as its schema type (§3.5 "Types"). */
export function coerceFlag(
  flag: string,
  raw: CliOptionValue,
  schema: JsonSchema,
): unknown {
  if (schema.type === 'boolean') {
    if (raw === true || raw === 'true') {
      return true;
    }
    if (raw === false || raw === 'false') {
      return false;
    }
    throw new Error(`--${flag} is true or false (got "${raw}")`);
  }
  if (typeof raw !== 'string') {
    throw new Error(`--${flag} needs a value (${typeName(schema)})`);
  }
  const variants = schema.oneOf ?? schema.anyOf;
  if (variants) {
    const parsed = tryJson(raw);
    if (parsed !== null && typeof parsed === 'object') {
      return parsed;
    }
    const point = POINT.exec(raw);
    if (point && hasXyzVariant(variants)) {
      const [x, y, z] = point.slice(1).map(Number);
      if ([x, y, z].every(Number.isFinite)) {
        return { x, y, z };
      }
    }
    if (raw.includes(',') && variants.some((v) => v.type === 'array')) {
      return raw.split(',').map((part) => part.trim());
    }
    return raw;
  }
  if (schema.enum) {
    if (!schema.enum.includes(raw)) {
      const guess = didYouMean(raw, schema.enum);
      throw new Error(
        `--${flag} must be one of ${schema.enum.join(', ')}${guess ? `; did you mean ${guess}?` : ''} (got "${raw}")`,
      );
    }
    return raw;
  }
  switch (schema.type) {
    case 'string':
      return raw;
    case 'number':
    case 'integer': {
      const n = Number(raw);
      if (raw.trim() === '' || !Number.isFinite(n)) {
        throw new Error(`--${flag} must be a number (got "${raw}")`);
      }
      if (schema.type === 'integer' && !Number.isInteger(n)) {
        throw new Error(`--${flag} must be a whole number (got "${raw}")`);
      }
      return n;
    }
    case 'array': {
      const item = schema.items?.type;
      if (
        (item === 'string' || item === 'number') &&
        !raw.trim().startsWith('[')
      ) {
        const parts = raw.split(',').map((part) => part.trim());
        if (item === 'string') {
          return parts;
        }
        const numbers = parts.map(Number);
        if (parts.includes('') || !numbers.every(Number.isFinite)) {
          throw new Error(
            `--${flag} must be numbers separated by commas (got "${raw}")`,
          );
        }
        return numbers;
      }
      return jsonFlag(flag, raw);
    }
    case 'object':
      return jsonFlag(flag, raw);
    default: {
      // Untyped (`ecs set-component --value`): JSON if it parses, otherwise the text; core converts by field type.
      const parsed = tryJson(raw);
      return parsed === undefined ? raw : parsed;
    }
  }
}

function jsonFlag(flag: string, raw: string): unknown {
  const parsed = tryJson(raw);
  if (parsed === undefined) {
    throw new Error(`--${flag} takes JSON text (got "${raw}")`);
  }
  return parsed;
}

/**
 * The operation's params: `--input-json`'s object, then each flag on top of it (a flag wins over the same field in
 * `--input-json`). `--<name>` also answers for a `<name>Id` parameter (`--component` for `--component-id`). `extra`
 * names options the caller handles itself (globals, aliases).
 */
export function paramsFromFlags(
  operation: RuntimeOperationDefinition,
  options: CliOptions,
  extra: ReadonlySet<string>,
): Record<string, unknown> {
  const properties = new Map(flagProperties(operation));
  let params: Record<string, unknown> = {};
  if (typeof options.inputJson === 'string') {
    const parsed = tryJson(options.inputJson);
    if (
      parsed === null ||
      typeof parsed !== 'object' ||
      Array.isArray(parsed)
    ) {
      throw new Error(
        `--input-json takes one JSON object (got ${options.inputJson.slice(0, 80)})`,
      );
    }
    params = { ...(parsed as Record<string, unknown>) };
  }
  for (const [given, value] of Object.entries(options)) {
    if (extra.has(given)) {
      continue;
    }
    const key =
      !properties.has(given) && properties.has(`${given}Id`)
        ? `${given}Id`
        : given;
    const schema = properties.get(key);
    if (!schema) {
      const guess = didYouMean(key, [...properties.keys()]);
      throw new Error(
        `Unknown option --${kebab(key)} for ${cliPath(operation)}${guess ? `; did you mean --${kebab(guess)}?` : ''} (${cliPath(operation)} --help lists its flags)`,
      );
    }
    params[key] = coerceFlag(kebab(key), value, schema);
  }
  return params;
}

function typeName(schema: JsonSchema): string {
  if (schema.enum) {
    return schema.enum.join('|');
  }
  const variants = schema.oneOf ?? schema.anyOf;
  if (variants) {
    return hasXyzVariant(variants)
      ? 'x,y,z|name'
      : variants.map(typeName).join('|');
  }
  if (schema.type === 'array') {
    const item = schema.items?.type;
    return item === 'string' || item === 'number'
      ? `${item}s a,b`
      : 'json array';
  }
  if (schema.type === 'object') {
    return 'json';
  }
  return schema.type ?? 'json or text';
}

function sample(name: string, schema: JsonSchema): string {
  if (schema.enum) {
    return schema.enum.find((v) => v !== 'headset') ?? schema.enum[0];
  }
  const variants = schema.oneOf ?? schema.anyOf;
  if (variants && hasXyzVariant(variants)) {
    return '0,1.5,-1';
  }
  if (schema.type === 'number' || schema.type === 'integer') {
    return '1';
  }
  if (schema.type === 'boolean') {
    return 'true';
  }
  if (schema.items?.type === 'string') {
    return 'A,B';
  }
  if (schema.items?.type === 'number') {
    return '1,2';
  }
  if (schema.type === 'object' || schema.type === 'array') {
    return `'${JSON.stringify(schema.type === 'array' ? [] : {})}'`;
  }
  return `<${kebab(name)}>`;
}

/** `page interact`: one step per action (its `--steps` items differ by action). */
const INTERACT_STEPS = `One step per action:
  click        {"action":"click","point":{"x":640,"y":360}}   (or "locator":{"text":"Enter XR"}; doubleClick, hover alike)
  pointerMove  {"action":"pointerMove","point":{"x":100,"y":200}}
  pointerDown  {"action":"pointerDown","button":"left"}   (pointerUp alike; at the last point)
  drag         {"action":"drag","point":{"x":100,"y":200},"targetPoint":{"x":300,"y":200}}
  wheel        {"action":"wheel","point":{"x":640,"y":360},"deltaY":300}   (scroll alike)
  press        {"action":"press","key":"Space"}   (keyDown, keyUp alike; "Shift+A" for a chord)
  fill         {"action":"fill","locator":{"testId":"name"},"value":"Ada"}   (type alike; clear needs no value)
  check        {"action":"check","locator":{"testId":"sound"}}   (uncheck alike)
  select       {"action":"select","locator":{"testId":"level"},"values":["hard"]}
  wait         not on agent time: end the batch and run clock advance`;

/** Help lines beyond the generated ones, in place of its generated example. */
const EXTRA_HELP: Record<string, (form: string) => string[]> = {
  browser_interact: (form) => [
    '',
    'Input on the flat page (DOM elements or canvas pixels). A button on a UI panel in the 3D scene: xr press-ui.',
    ...INTERACT_STEPS.split('\n'),
    `Example: ${form} page interact --steps '[{"action":"click","point":{"x":640,"y":360}}]'; then clock advance 1f`,
  ],
};

/** `iwsdk <domain> <action> --help` (node-agent): the flags with their types, one example, the JSON form. */
export function buildFlagHelp(
  operation: RuntimeOperationDefinition,
  form: string,
): string[] {
  const properties = flagProperties(operation);
  const required = new Set(operation.inputSchema.required ?? []);
  const flags = properties.map(([name, schema]) => {
    const head = `  --${kebab(name)} <${typeName(schema)}>`;
    const note = `${required.has(name) ? '(required) ' : ''}${schema.default !== undefined ? `(default ${schema.default}) ` : ''}`;
    return `${head.padEnd(34)} ${note}${commandText((schema.description ?? '').split('\n')[0]!)}`;
  });
  const exampleProps = properties.filter(([name]) => required.has(name));
  const example = (exampleProps.length ? exampleProps : properties.slice(0, 1))
    .map(([name, schema]) => `--${kebab(name)} ${sample(name, schema)}`)
    .join(' ');
  return [
    `Usage: ${form} ${cliPath(operation)}${properties.length ? ' [flags]' : ''}`,
    '',
    commandText(operation.description),
    ...(flags.length ? ['', ...flags] : []),
    ...(EXTRA_HELP[operation.mcpName]?.(form) ?? [
      '',
      `Example: ${form} ${cliPath(operation)}${example ? ` ${example}` : ''}`,
    ]),
    `Also accepted: --input-json '<the whole parameter object>'; a flag given with it wins over the same field. --timeout <ms> (default 30000).`,
  ];
}
