/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { describe, expect, test } from 'vitest';
import {
  ALLOWED_NEAR_COLLISIONS,
  buildFlagHelp,
  coerceFlag,
  flagProperties,
  paramsFromFlags,
  RESERVED_FLAGS,
} from '../src/flags.js';
import {
  commandText,
  getRuntimeOperationByCliPath,
  RUNTIME_OPERATIONS,
  resolveRuntimeOperationRequest,
  RUNTIME_OPERATIONS,
  usesRuntimeHeartbeatTimeout,
} from '../src/runtime-contract.js';

const op = (path: string) =>
  getRuntimeOperationByCliPath(...(path.split(' ') as [string, string]))!;
const COMMON = new Set([
  'help',
  'inputJson',
  'raw',
  'timeout',
  'workspace',
  'reload',
]);

describe('schema flags', () => {
  test('types: string, number, integer, boolean, enum with did-you-mean, arrays, points, untyped value', () => {
    expect(
      paramsFromFlags(
        op('ecs find'),
        { namePattern: 'pad', withComponents: 'A,B', limit: '5' },
        COMMON,
      ),
    ).toEqual({
      namePattern: 'pad',
      withComponents: ['A', 'B'],
      limit: 5,
    });
    expect(coerceFlag('x', '0.5', { type: 'number' })).toBe(0.5);
    expect(() => coerceFlag('x', 'abc', { type: 'number' })).toThrow(
      'must be a number',
    );
    expect(() => coerceFlag('x', '1.5', { type: 'integer' })).toThrow(
      'whole number',
    );
    expect(coerceFlag('x', 'false', { type: 'boolean' })).toBe(false);
    expect(() =>
      coerceFlag(
        'device',
        'controler-right',
        op('xr select').inputSchema.properties!.device,
      ),
    ).toThrow('did you mean controller-right?');
    expect(
      coerceFlag('p', '1,2', { type: 'array', items: { type: 'number' } }),
    ).toEqual([1, 2]);
    expect(coerceFlag('value', 'null', {})).toBeNull();
    expect(coerceFlag('value', 'red', {})).toBe('red');
    for (const raw of ['800,abc', '800,']) {
      expect(() =>
        coerceFlag('p', raw, { type: 'array', items: { type: 'number' } }),
      ).toThrow('--p must be numbers separated by commas');
    }
    expect(
      coerceFlag('p', '[{"a":1}]', {
        type: 'array',
        items: { type: 'object' },
      }),
    ).toEqual([{ a: 1 }]);
    const position = op('xr set-transform').inputSchema.properties!.position;
    expect(coerceFlag('position', '0.2,1.2,-0.4', position)).toEqual({
      x: 0.2,
      y: 1.2,
      z: -0.4,
    });
    expect(coerceFlag('position', 'Play Button', position)).toBe('Play Button');
    expect(coerceFlag('position', '1.2.3,0,0', position)).toBe('1.2.3,0,0');
    expect(coerceFlag('position', '{"x":1,"y":2,"z":3}', position)).toEqual({
      x: 1,
      y: 2,
      z: 3,
    });
    expect(
      coerceFlag(
        'level',
        'error,warn',
        op('browser logs').inputSchema.properties!.level,
      ),
    ).toEqual(['error', 'warn']);
    const value = op('ecs set-component').inputSchema.properties!.value;
    expect(coerceFlag('value', '1', value)).toBe(1);
    expect(coerceFlag('value', '[0,1,0]', value)).toEqual([0, 1, 0]);
    expect(coerceFlag('value', 'hello', value)).toBe('hello');
    expect(() => coerceFlag('limit', true, { type: 'number' })).toThrow(
      'needs a value',
    );
  });

  test('unknown flags suggest the closest; --input-json under flags (a flag wins); --x for --x-id; clock has no generated flags', () => {
    expect(() =>
      paramsFromFlags(op('ecs find'), { namePatern: 'x' }, COMMON),
    ).toThrow('did you mean --name-pattern?');
    expect(
      paramsFromFlags(
        op('ecs find'),
        { inputJson: '{"namePattern":"x","limit":9}', limit: '2' },
        COMMON,
      ),
    ).toEqual({ namePattern: 'x', limit: 2 });
    expect(() =>
      paramsFromFlags(op('ecs find'), { inputJson: '[1]' }, COMMON),
    ).toThrow('--input-json takes one JSON object');
    expect(
      paramsFromFlags(
        op('ecs set-component'),
        { component: 'Pad', entityIndex: '3', field: 'lit', value: 'true' },
        COMMON,
      ),
    ).toMatchObject({ componentId: 'Pad', entityIndex: 3 });
    expect(flagProperties(op('clock advance'))).toEqual([]);
  });

  test('page interact: errors name the command; help has a step for every action and points at xr press-ui', () => {
    const interact = op('browser interact');
    expect(() =>
      resolveRuntimeOperationRequest(
        interact,
        { steps: [{ x: 1, y: 2 }] },
        'page interact',
      ),
    ).toThrow(/^page interact: steps\[0\]\.action is required$/);
    expect(() =>
      resolveRuntimeOperationRequest(interact, { steps: [{ x: 1, y: 2 }] }),
    ).toThrow(/^browser_interact\.steps\[0\]/);
    const help = buildFlagHelp(interact, 'npx @iwsdk/dev').join('\n');
    expect(help).toContain('xr press-ui');
    const actions = interact.inputSchema.properties!.steps.items!.properties!
      .action.enum as string[];
    for (const action of actions) {
      expect(help, action).toMatch(new RegExp(`\\b${action}\\b`));
    }
    const steps = [
      ...JSON.parse(/--steps '(.*?)'/.exec(help)![1]),
      ...[...help.matchAll(/^ {2}\w+ +(\{.*?\})(?: |$)/gm)].map(([, step]) =>
        JSON.parse(step),
      ),
    ];
    expect(steps.length).toBeGreaterThan(9);
    for (const step of steps) {
      expect(() =>
        resolveRuntimeOperationRequest(interact, { steps: [step] }),
      ).not.toThrow();
    }
  });

  test('collision contract: no generated flag is a global or reserved name; near-collisions are listed', () => {
    const near: string[] = [];
    for (const operation of RUNTIME_OPERATIONS) {
      for (const [name] of flagProperties(operation)) {
        expect(
          RESERVED_FLAGS as readonly string[],
          `${operation.id} --${name}`,
        ).not.toContain(name);
        if (RESERVED_FLAGS.some((r) => name !== r && name.startsWith(r))) {
          near.push(name);
        }
      }
    }
    expect(
      [...new Set(near)].every((n) => ALLOWED_NEAR_COLLISIONS.includes(n)),
    ).toBe(true);
  });

  test('per-action help lists typed flags and one example that resolves', () => {
    const help = buildFlagHelp(op('xr look-at'), 'npx @iwsdk/dev').join('\n');
    expect(help).toContain('--device <headset|head|');
    expect(help).toContain('(default headset)');
    expect(help).toContain('--target <x,y,z|name>');
    const example = /Example: npx @iwsdk\/dev xr look-at (.*)/.exec(help)![1];
    expect(example).toBe('--target 0,1.5,-1');
    expect(() =>
      resolveRuntimeOperationRequest(
        op('xr look-at'),
        paramsFromFlags(op('xr look-at'), { target: '0,1.5,-1' }, COMMON),
      ),
    ).not.toThrow();
  });
});

describe('contract additions', () => {
  test('requiresPresenting, per operation (CONTRACT xr_not_presenting)', () => {
    // IWER refuses every pose write without a session, the headset's too.
    for (const path of [
      'xr look-at',
      'xr set-transform',
      'xr animate-to',
      'xr select',
      'xr set-select-value',
      'xr press-ui',
      'xr run-sequence',
      'xr set-gamepad-state',
      'xr set-hand-pose',
      'xr microgesture',
    ]) {
      expect(op(path).requiresPresenting, path).toBe(true);
    }
    const withPredicate = RUNTIME_OPERATIONS.filter(
      (o) => o.requiresPresenting,
    ).map((o) => o.id);
    expect(withPredicate).toHaveLength(10);
    expect(op('xr enter').requiresPresenting).toBeUndefined();
    expect(op('xr get-transform').requiresPresenting).toBeUndefined();
  });

  test('session_sync is heartbeat-timed; xr look-at defaults to the headset', () => {
    expect(usesRuntimeHeartbeatTimeout('session_sync')).toBe(true);
    expect(
      resolveRuntimeOperationRequest(op('xr look-at'), { target: 'Pad 1' })
        .params,
    ).toEqual({ target: 'Pad 1', device: 'headset' });
  });
});

describe('help and errors say commands, not tool names', () => {
  const names = [
    ...new Set(
      RUNTIME_OPERATIONS.flatMap((operation) => [
        operation.mcpName,
        ...(operation.wsMethod.includes('_') ? [operation.wsMethod] : []),
      ]).concat('scene_get_hierarchy'),
    ),
  ];
  const toolName = new RegExp(`\\b(?:${names.join('|')})\\b`, 'u');

  test('commandText: tool and page method names become commands; error codes stay; the MCP note goes', () => {
    expect(
      commandText(
        'Prefer refs from browser_snapshot. Use ecs_find_entities or get_scene_hierarchy, then the xr_look_at tool; scene_get_hierarchy for the editor. Requires FRAMEWORK_MCP_RUNTIME.',
      ),
    ).toBe(
      'Prefer refs from page snapshot. Use ecs find or scene runtime-hierarchy, then the xr look-at; scene hierarchy for the editor.',
    );
    const codes =
      'press_ui_missed, xr_not_presenting, clock_owns_time, session_not_yours';
    expect(commandText(codes)).toBe(codes);
  });

  test('page interact --help points at page snapshot, not browser_snapshot', () => {
    const help = buildFlagHelp(
      getRuntimeOperationByCliPath('browser', 'interact')!,
      'npx @iwsdk/dev',
    ).join('\n');
    expect(help).toContain('Prefer refs from page snapshot;');
    expect(help).not.toContain('browser_snapshot');
  });

  test('no operation help names a tool', () => {
    for (const operation of RUNTIME_OPERATIONS) {
      const help = buildFlagHelp(operation, 'npx @iwsdk/dev').join('\n');
      expect(help.match(toolName)?.[0], help.split('\n')[0]).toBeUndefined();
      expect(help).not.toContain('FRAMEWORK_MCP_RUNTIME');
    }
  });
});
