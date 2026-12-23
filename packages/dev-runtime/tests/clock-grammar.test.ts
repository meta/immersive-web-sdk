/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { describe, expect, it } from 'vitest';
import { parseTrace, parseUntil } from '../src/clock/grammar.js';
import type { Clause, UntilAst } from '../src/clock/grammar.js';

function chain(text: string): Extract<UntilAst, { kind: 'chain' }> {
  const result = parseUntil(text);
  if (!result.ok) {
    throw new Error(result.message);
  }
  expect(result.value.kind).toBe('chain');
  return result.value as Extract<UntilAst, { kind: 'chain' }>;
}

function clause(text: string): Clause {
  const parsed = chain(text);
  expect(parsed.clauses).toHaveLength(1);
  return parsed.clauses[0];
}

function bad(text: string): string {
  const result = parseUntil(text);
  expect(result.ok).toBe(false);
  return (result as { message: string }).message;
}

describe('clock grammar: states', () => {
  it('parses a bare query, exists and none', () => {
    expect(clause('Grabbed')).toMatchObject({
      kind: 'exists',
      query: { components: ['Grabbed'], without: [], where: [], on: null },
    });
    expect(clause('exists Grabbed, Hovered')).toMatchObject({
      kind: 'exists',
      query: { components: ['Grabbed', 'Hovered'] },
    });
    expect(clause('none Enemy')).toMatchObject({
      kind: 'none',
      query: { components: ['Enemy'] },
    });
  });

  it('parses without, where … and …, and on', () => {
    expect(
      clause(
        "Enemy, Target without Dead, Frozen where Enemy.hp > 0 and Target.tag == 'boss' on 'orc'",
      ),
    ).toMatchObject({
      kind: 'exists',
      query: {
        components: ['Enemy', 'Target'],
        without: ['Dead', 'Frozen'],
        where: [
          {
            field: { component: 'Enemy', field: 'hp', index: null },
            op: {
              kind: 'compare',
              op: '>',
              value: { kind: 'number', value: 0 },
            },
          },
          {
            field: { component: 'Target', field: 'tag' },
            op: {
              kind: 'compare',
              op: '==',
              value: { kind: 'text', value: 'boss' },
            },
          },
        ],
        on: { kind: 'name', name: 'orc' },
      },
    });
  });

  it('parses count with an integer', () => {
    expect(clause('count Target >= 3')).toMatchObject({
      kind: 'count',
      op: { kind: 'compare', op: '>=', value: { value: 3 } },
    });
    expect(bad('count Target >= 2.5')).toMatch(/whole numbers/);
    expect(bad("count Target == 'x'")).toMatch(/an integer/);
  });

  it('parses field conditions with every value kind and vector indexes', () => {
    expect(clause("Door.angle >= 89.5 on 'door'")).toMatchObject({
      kind: 'field',
      field: { component: 'Door', field: 'angle', index: null },
      op: { op: '>=', value: { kind: 'number', value: 89.5 } },
      entity: { kind: 'name', name: 'door' },
    });
    expect(clause('Transform.position[1] < -0.5 on #12')).toMatchObject({
      field: { field: 'position', index: 1 },
      op: { value: { kind: 'number', value: -0.5 } },
      entity: { kind: 'index', index: 12 },
    });
    expect(clause('Light.on == true on "lamp"')).toMatchObject({
      op: { value: { kind: 'boolean', value: true } },
      entity: { kind: 'name', name: 'lamp' },
    });
    expect(clause('Follow.target == #4 on player')).toMatchObject({
      op: { value: { kind: 'entity', index: 4 } },
      entity: { kind: 'builtin', name: 'player' },
    });
    expect(clause('State.mode in (\'idle\', "run") on head')).toMatchObject({
      op: {
        kind: 'in',
        negated: false,
        values: [
          { kind: 'text', value: 'idle' },
          { kind: 'text', value: 'run' },
        ],
      },
      entity: { kind: 'builtin', name: 'headset' },
    });
    expect(clause('State.level not in (1, 2) on #3')).toMatchObject({
      op: { kind: 'in', negated: true },
    });
    expect(clause('Object3D.worldVisible == false on #3')).toMatchObject({
      field: { component: 'Object3D', field: 'worldVisible' },
    });
  });

  it('requires on <entity> and numbers for ordering operators', () => {
    expect(bad('Door.angle > 3')).toMatch(/on <entity>/);
    expect(bad("Door.name > 'a' on #1")).toMatch(/> needs a number/);
    expect(bad('Door.angle > 3 on mug')).toMatch(/quote names: 'mug'/);
  });

  it('parses distance, speed and facing', () => {
    expect(clause('distance any Enemy headset < 1')).toMatchObject({
      kind: 'distance',
      from: { kind: 'any', query: { components: ['Enemy'] } },
      to: { kind: 'entity', entity: { kind: 'builtin', name: 'headset' } },
      op: { op: '<', value: { value: 1 } },
    });
    expect(clause("distance 'hud' [0, 1.5, -2] > 0.3")).toMatchObject({
      from: { kind: 'entity', entity: { kind: 'name', name: 'hud' } },
      to: { kind: 'point', point: [0, 1.5, -2] },
    });
    expect(clause("speed 'ball' < 0.01")).toMatchObject({
      kind: 'speed',
      entity: { name: 'ball' },
    });
    expect(clause('facing headset #7 <= 20')).toMatchObject({
      kind: 'facing',
      from: { kind: 'builtin', name: 'headset' },
      to: { kind: 'index', index: 7 },
    });
  });

  it('parses the host-fact states', () => {
    expect(clause('xr presenting')).toMatchObject({
      kind: 'xr',
      presenting: true,
    });
    expect(clause('xr not presenting')).toMatchObject({
      kind: 'xr',
      presenting: false,
    });
    expect(clause('ready')).toMatchObject({ kind: 'ready' });
    expect(clause('quiet')).toMatchObject({ kind: 'quiet' });
    expect(clause('inputs idle')).toMatchObject({ kind: 'inputsIdle' });
    expect(clause('input in-3 done')).toMatchObject({
      kind: 'inputDone',
      input: 'in-3',
    });
    expect(clause('input last done')).toMatchObject({
      kind: 'inputDone',
      input: null,
    });
    expect(bad('input 3 done')).toMatch(/in-N/);
    expect(bad('xr entered')).toMatch(/"presenting"/);
  });

  it('accepts every built-in entity', () => {
    for (const [text, name] of [
      ['player', 'player'],
      ['headset', 'headset'],
      ['head', 'headset'],
      ['controller-left', 'controller-left'],
      ['controller-right', 'controller-right'],
      ['hand-left', 'hand-left'],
      ['hand-right', 'hand-right'],
    ]) {
      expect(clause(`speed ${text} > 1`)).toMatchObject({
        entity: { kind: 'builtin', name },
      });
    }
  });
});

describe('clock grammar: events, chains and for', () => {
  it('parses enters, leaves and becomes', () => {
    expect(clause("enters Grabbed on 'mug'")).toMatchObject({
      kind: 'enters',
      query: { components: ['Grabbed'], on: { name: 'mug' } },
    });
    expect(clause('leaves Pressed')).toMatchObject({ kind: 'leaves' });
    expect(clause("becomes Door.angle >= 89.5 on 'door'")).toMatchObject({
      kind: 'becomes',
      state: { kind: 'field', field: { field: 'angle' } },
    });
    expect(clause('becomes xr presenting')).toMatchObject({
      kind: 'becomes',
      state: { kind: 'xr' },
    });
    expect(bad('becomes error')).toMatch(/a state after "becomes"/);
  });

  it('parses error and log with levels and regexes', () => {
    expect(clause('error')).toMatchObject({ kind: 'error', regex: null });
    const error = clause('error /undefined \\/ x/i') as Extract<
      Clause,
      { kind: 'error' }
    >;
    expect(error.regex?.source).toBe('undefined \\/ x');
    expect(error.regex?.flags).toBe('i');
    expect(clause('log')).toMatchObject({
      kind: 'log',
      level: null,
      regex: null,
    });
    expect(clause('log error')).toMatchObject({ level: 'error', regex: null });
    const log = clause('log warn /low [/] fps/') as Extract<
      Clause,
      { kind: 'log' }
    >;
    expect(log.level).toBe('warn');
    expect(log.regex?.test('low / fps')).toBe(true);
    expect(bad('error /a/g')).toMatch(/flags g and y/);
    expect(bad('error /(/')).toMatch(/bad regular expression/);
    expect(bad('error /abc')).toMatch(/closing \//);
  });

  it('parses && chains and for lengths', () => {
    const parsed = chain("Grabbed on 'mug' && speed 'mug' < 0.1 for 300ms");
    expect(parsed.clauses.map((c) => c.kind)).toEqual(['exists', 'speed']);
    expect(parsed.clauses.map((c) => c.text)).toEqual([
      "Grabbed on 'mug'",
      "speed 'mug' < 0.1",
    ]);
    expect(parsed.forLength).toEqual({
      unit: 'ms',
      amount: 300,
      text: '300ms',
    });
    expect(chain('quiet for 2s').forLength).toEqual({
      unit: 'ms',
      amount: 2000,
      text: '2s',
    });
    expect(chain('ready for 30f').forLength).toEqual({
      unit: 'f',
      amount: 30,
      text: '30f',
    });
    expect(chain('enters Grabbed && error').clauses).toHaveLength(2);
    expect(bad('ready for 2.5f')).toMatch(/whole number/);
    expect(bad('ready for 2 s')).toMatch(/a length/);
    expect(bad('ready for 2s && quiet')).toMatch(/the end/);
  });

  it('rejects for on a chain with an event', () => {
    expect(bad('enters Grabbed for 1s')).toMatch(/is an event/);
    expect(bad('ready && error for 300ms')).toMatch(/"error" is an event/);
    expect(bad("becomes Door.open == true on 'door' for 1s")).toMatch(
      /is an event/,
    );
  });

  it('names the condition to write instead of for on an event', () => {
    const becomes = bad("becomes Door.open == true on 'door' for 1s");
    expect(becomes).toContain(
      `drop "becomes": "Door.open == true on 'door' for 1s"`,
    );
    expect(becomes).not.toContain('Use becomes');
    expect(bad('enters Grabbed for 1s')).toContain('"<query> for 1s"');
    expect(bad('leaves Grabbed for 1s')).toContain('"none <query> for 1s"');
  });

  it('rejects trailing text and empty conditions', () => {
    expect(bad('')).toMatch(/empty/);
    expect(bad('ready quiet')).toMatch(/"&&", "for" or the end/);
    expect(bad('ready &&')).toMatch(/a condition/);
    expect(bad('Grabbed on')).toMatch(/an entity/);
    expect(bad("Grabbed on ''")).toMatch(/non-empty/);
    expect(bad("Grabbed on 'mug")).toMatch(/closing '/);
  });
});

describe('clock grammar: js and lines', () => {
  it('js takes the rest of the line, && and for included', () => {
    const result = parseUntil('js $obj("lamp").intensity > 0 && $x for 2s');
    expect(result).toEqual({
      ok: true,
      value: {
        kind: 'js',
        source: '$obj("lamp").intensity > 0 && $x for 2s',
        text: 'js $obj("lamp").intensity > 0 && $x for 2s',
      },
    });
    expect(bad('js')).toMatch(/needs an expression/);
    expect(bad('ready && js 1')).toMatch(/js takes the whole condition/);
  });

  it('a word that starts with js is not js', () => {
    expect(clause('jsonReady')).toMatchObject({
      kind: 'exists',
      query: { components: ['jsonReady'] },
    });
  });

  it('a newline anywhere is clock_bad_condition', () => {
    expect(bad('ready\n&& quiet')).toMatch(/one line/);
    expect(bad('js 1 +\n2')).toMatch(/one line/);
    expect(bad('ready\r')).toMatch(/one line/);
    expect(parseTrace('js 1\n').ok).toBe(false);
  });
});

describe('clock grammar: traces', () => {
  it('parses every trace form', () => {
    expect(parseTrace("Object3D.worldPosition[1] on 'ball'")).toMatchObject({
      ok: true,
      value: {
        kind: 'field',
        field: { component: 'Object3D', field: 'worldPosition', index: 1 },
        entity: { kind: 'name', name: 'ball' },
      },
    });
    expect(parseTrace("speed 'ball'")).toMatchObject({
      ok: true,
      value: { kind: 'speed' },
    });
    expect(parseTrace('distance headset #3')).toMatchObject({
      ok: true,
      value: { kind: 'distance', from: { name: 'headset' }, to: { index: 3 } },
    });
    expect(parseTrace('facing head "hud"')).toMatchObject({
      ok: true,
      value: { kind: 'facing', to: { name: 'hud' } },
    });
    expect(parseTrace('js $world.entityManager && 1')).toMatchObject({
      ok: true,
      value: { kind: 'js', source: '$world.entityManager && 1' },
    });
  });

  it('rejects malformed traces', () => {
    expect(parseTrace('Score.value').ok).toBe(false);
    expect(parseTrace("speed 'ball' < 1").ok).toBe(false);
    expect(parseTrace('ready').ok).toBe(false);
  });
});

describe('clock grammar: refusals say what was meant', () => {
  it('suggests the comparison before "on <entity>" and lists what conditions look like', () => {
    const parsed = parseUntil("Score.value on 'game' > 3");
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.message).toContain(
        `Did you mean "Score.value > 3 on 'game'"?`,
      );
      expect(parsed.message).toContain('Conditions look like:');
    }
    const becomes = parseUntil('becomes Mole.up on #12 == true');
    expect(!becomes.ok && becomes.message).toContain(
      'Did you mean "becomes Mole.up == true on #12"?',
    );
  });

  it('never rewrites: the suggested order is not accepted in its place', () => {
    expect(parseUntil("Score.value on 'game' > 3").ok).toBe(false);
    expect(parseUntil("Score.value > 3 on 'game'").ok).toBe(true);
  });
});
