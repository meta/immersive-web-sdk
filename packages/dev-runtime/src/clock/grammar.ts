/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Parser for agent-time `--until` conditions and `--trace` values. The
 * grammar is CLI-HELP Part 2, "Conditions in full":
 *
 * ```
 * until    := clause ("&&" clause)* ["for" length]  |  "js" <rest of the line>
 * clause   := state | event
 * state    := [exists] query | none query | count query op integer | field op value on entity
 *           | distance (entity | any query) (entity | [x,y,z]) op number | speed entity op number
 *           | facing entity entity op number
 *           | xr presenting | xr not presenting | ready | quiet | inputs idle | input (in-N | last) done
 * event    := (enters | leaves) query | becomes state | error [/re/] | log [debug|info|log|warn|error] [/re/]
 *           | audio started
 * query    := Component ("," Component)* ["without" Component ("," Component)*]
 *             ["where" field op value ("and" field op value)*] ["on" entity]
 * entity   := #index | 'name' | "name" | player | headset | head | controller-left | controller-right | hand-left | hand-right
 * field    := Component.field | Component.field[i] | Object3D.worldPosition[i] | Object3D.visible | Object3D.worldVisible
 * op       := == | != | < | <= | > | >=  |  in (value, …)  |  not in (value, …)
 * value    := number | true | false | 'text' | "text" | #index
 * trace    := field on entity | speed entity | distance entity entity | facing entity entity | js <rest of the line>
 * ```
 *
 * Parsing is purely syntactic (plus the operator/value typing the grammar
 * itself implies); names are resolved against the world by the evaluator.
 */

export type CompareOp = '==' | '!=' | '<' | '<=' | '>' | '>=';

export type Value =
  | { kind: 'number'; value: number }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'text'; value: string }
  | { kind: 'entity'; index: number };

export type Operator =
  | { kind: 'compare'; op: CompareOp; value: Value }
  | { kind: 'in'; negated: boolean; values: Value[] };

export type BuiltinEntity =
  | 'player'
  | 'headset'
  | 'controller-left'
  | 'controller-right'
  | 'hand-left'
  | 'hand-right';

export type EntityRef =
  | { kind: 'index'; index: number; text: string }
  | { kind: 'name'; name: string; text: string }
  | { kind: 'builtin'; name: BuiltinEntity; text: string };

export interface FieldRef {
  component: string;
  field: string;
  index: number | null;
  text: string;
}

export interface WhereTerm {
  field: FieldRef;
  op: Operator;
}

export interface Query {
  components: string[];
  without: string[];
  where: WhereTerm[];
  on: EntityRef | null;
  text: string;
}

export type LogLevel = 'debug' | 'info' | 'log' | 'warn' | 'error';

export type DistanceFrom =
  | { kind: 'entity'; entity: EntityRef }
  | { kind: 'any'; query: Query };
export type DistanceTo =
  | { kind: 'entity'; entity: EntityRef }
  | { kind: 'point'; point: [number, number, number] };

export type State =
  | { kind: 'exists'; query: Query; text: string }
  | { kind: 'none'; query: Query; text: string }
  | { kind: 'count'; query: Query; op: Operator; text: string }
  | {
      kind: 'field';
      field: FieldRef;
      op: Operator;
      entity: EntityRef;
      text: string;
    }
  | {
      kind: 'distance';
      from: DistanceFrom;
      to: DistanceTo;
      op: Operator;
      text: string;
    }
  | { kind: 'speed'; entity: EntityRef; op: Operator; text: string }
  | {
      kind: 'facing';
      from: EntityRef;
      to: EntityRef;
      op: Operator;
      text: string;
    }
  | { kind: 'xr'; presenting: boolean; text: string }
  | { kind: 'ready'; text: string }
  | { kind: 'quiet'; text: string }
  | { kind: 'inputsIdle'; text: string }
  | { kind: 'inputDone'; input: string | null; text: string };

export type Event =
  | { kind: 'enters' | 'leaves'; query: Query; text: string }
  | { kind: 'becomes'; state: State; text: string }
  | { kind: 'error'; regex: RegExp | null; text: string }
  | { kind: 'audio'; text: string }
  | {
      kind: 'log';
      level: LogLevel | null;
      regex: RegExp | null;
      text: string;
    };

export type Clause = State | Event;

/** A `for` length: `ms` of app time (seconds are converted) or frames. */
export interface Length {
  unit: 'ms' | 'f';
  amount: number;
  text: string;
}

export type UntilAst =
  | {
      kind: 'chain';
      clauses: Clause[];
      forLength: Length | null;
      text: string;
    }
  | { kind: 'js'; source: string; text: string };

export type TraceAst =
  | { kind: 'field'; field: FieldRef; entity: EntityRef; text: string }
  | { kind: 'speed'; entity: EntityRef; text: string }
  | { kind: 'distance'; from: EntityRef; to: EntityRef; text: string }
  | { kind: 'facing'; from: EntityRef; to: EntityRef; text: string }
  | { kind: 'js'; source: string; text: string };

export type ParseResult<T> =
  | { ok: true; value: T }
  | { ok: false; message: string };

const EVENT_KINDS = new Set([
  'enters',
  'leaves',
  'becomes',
  'error',
  'log',
  'audio',
]);
const LOG_LEVELS = new Set<LogLevel>(['debug', 'info', 'log', 'warn', 'error']);
const BUILTINS: Record<string, BuiltinEntity> = {
  player: 'player',
  headset: 'headset',
  head: 'headset',
  'controller-left': 'controller-left',
  'controller-right': 'controller-right',
  'hand-left': 'hand-left',
  'hand-right': 'hand-right',
};
/** Words that end a query or can't be component names. */
const RESERVED = new Set([
  'exists',
  'none',
  'count',
  'distance',
  'any',
  'speed',
  'facing',
  'xr',
  'ready',
  'quiet',
  'inputs',
  'input',
  'enters',
  'leaves',
  'becomes',
  'error',
  'log',
  'audio',
  'without',
  'where',
  'and',
  'on',
  'for',
  'in',
  'not',
  'js',
  'true',
  'false',
]);

/** Whether a clause is an event (true only in its frame). */
export function isEvent(clause: Clause): clause is Event {
  return EVENT_KINDS.has(clause.kind);
}

class Failure extends Error {}

class Scanner {
  pos = 0;
  constructor(readonly src: string) {}

  fail(expected: string): never {
    const rest = this.src.slice(this.pos).trim();
    const where = rest.length === 0 ? 'at the end' : `at "${clip(rest)}"`;
    throw new Failure(`expected ${expected} ${where} in "${this.src}"`);
  }

  ws(): void {
    while (this.pos < this.src.length && /[ \t]/.test(this.src[this.pos])) {
      this.pos++;
    }
  }

  atEnd(): boolean {
    this.ws();
    return this.pos >= this.src.length;
  }

  /** The next bare word (identifier, built-in name, input id), not consumed. */
  peekWord(): string | null {
    this.ws();
    const match = /^[A-Za-z_$][\w$:-]*/.exec(this.src.slice(this.pos));
    return match ? match[0] : null;
  }

  word(): string | null {
    const word = this.peekWord();
    if (word !== null) {
      this.pos += word.length;
    }
    return word;
  }

  /** Consume `keyword` when it is the next whole word. */
  keyword(keyword: string): boolean {
    if (this.peekWord() === keyword) {
      this.pos += keyword.length;
      return true;
    }
    return false;
  }

  expectKeyword(keyword: string): void {
    if (!this.keyword(keyword)) {
      this.fail(`"${keyword}"`);
    }
  }

  /** Consume a punctuation token. */
  punct(token: string): boolean {
    this.ws();
    if (this.src.startsWith(token, this.pos)) {
      this.pos += token.length;
      return true;
    }
    return false;
  }

  peekChar(): string {
    this.ws();
    return this.src[this.pos] ?? '';
  }

  number(): number | null {
    this.ws();
    const match = /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(
      this.src.slice(this.pos),
    );
    if (!match) {
      return null;
    }
    // A number glued to letters (`2s`, `3abc`) is not a number here.
    if (/^[A-Za-z_$]/.test(this.src.slice(this.pos + match[0].length))) {
      return null;
    }
    this.pos += match[0].length;
    return Number(match[0]);
  }

  quoted(): string | null {
    this.ws();
    const quote = this.src[this.pos];
    if (quote !== "'" && quote !== '"') {
      return null;
    }
    const end = this.src.indexOf(quote, this.pos + 1);
    if (end < 0) {
      this.fail(`a closing ${quote}`);
    }
    const text = this.src.slice(this.pos + 1, end);
    this.pos = end + 1;
    return text;
  }

  regex(): RegExp | null {
    this.ws();
    if (this.src[this.pos] !== '/') {
      return null;
    }
    let i = this.pos + 1;
    let inClass = false;
    for (; i < this.src.length; i++) {
      const ch = this.src[i];
      if (ch === '\\') {
        i++;
      } else if (ch === '[') {
        inClass = true;
      } else if (ch === ']') {
        inClass = false;
      } else if (ch === '/' && !inClass) {
        break;
      }
    }
    if (i >= this.src.length) {
      this.fail('a closing / for the regular expression');
    }
    const source = this.src.slice(this.pos + 1, i);
    const flags = /^[a-z]*/.exec(this.src.slice(i + 1))![0];
    if (/[gy]/.test(flags)) {
      throw new Failure(
        `regular expression flags g and y are not supported in "${this.src}"`,
      );
    }
    try {
      const regex = new RegExp(source, flags);
      this.pos = i + 1 + flags.length;
      return regex;
    } catch (error) {
      throw new Failure(
        `bad regular expression /${source}/${flags}: ${(error as Error).message}`,
      );
    }
  }

  slice(from: number): string {
    return this.src.slice(from, this.pos).trim();
  }
}

function clip(text: string): string {
  return text.length > 40 ? `${text.slice(0, 40)}…` : text;
}

function checkOneLine(text: string): void {
  if (/[\r\n\u2028\u2029]/.test(text)) {
    throw new Failure(
      `a condition is one line; this one spans several: ${JSON.stringify(text)}`,
    );
  }
}

/** `js <rest>` when the text is a js form, else null. */
function jsSource(text: string): string | null {
  const match = /^[ \t]*js(?:[ \t]+|$)/.exec(text);
  if (!match) {
    return null;
  }
  const source = text.slice(match[0].length).trim();
  if (source.length === 0) {
    throw new Failure('js needs an expression: js <expression>');
  }
  return source;
}

function guard<T>(fn: () => T): ParseResult<T> {
  try {
    return { ok: true, value: fn() };
  } catch (error) {
    if (error instanceof Failure) {
      return { ok: false, message: error.message };
    }
    throw error;
  }
}

/** What conditions look like, appended to a condition the grammar refused. */
export const CONDITION_EXAMPLES =
  "Conditions look like: Score.value > 3 on 'game' | becomes Mole.up == true on #12 | enters Grabbed on 'mug' | distance 'ball' 'pin-1' < 0.3 | speed 'ball' < 0.05 for 500ms | Object3D.worldPosition[1] < 0.3 on 'ball' | xr presenting | input last done | quiet for 500ms | error (full grammar: iwsdk clock --help-all).";

/**
 * `Comp.field on 'X' > v` (the entity before the comparison): the condition it was meant as, for the error's
 * did-you-mean. Nothing is rewritten: the agent runs the corrected condition itself.
 */
export function reorderedCondition(text: string): string | null {
  const match =
    /^(\s*(?:becomes\s+)?)([A-Za-z_][\w.]*(?:\[\d+\])?)\s+on\s+('[^']*'|"[^"]*"|#\d+|[A-Za-z][\w-]*)\s*(==|!=|<=|>=|<|>|not in|in)\s*(.+?)\s*$/u.exec(
      text,
    );
  if (!match) {
    return null;
  }
  const [, prefix, field, target, operator, value] = match;
  const candidate = `${prefix.trim() ? `${prefix.trim()} ` : ''}${field} ${operator} ${value} on ${target}`;
  return guard(() => parseUntilStrict(candidate)).ok ? candidate : null;
}

/** Parse one `--until` condition. A refusal says what was meant (`reorderedCondition`) and what conditions look like. */
export function parseUntil(text: string): ParseResult<UntilAst> {
  const parsed = guard(() => parseUntilStrict(text));
  if (parsed.ok || typeof text !== 'string') {
    return parsed;
  }
  const meant = reorderedCondition(text);
  return {
    ok: false,
    message: `${parsed.message}${
      meant
        ? ` Did you mean "${meant}"? (the comparison comes before "on <entity>")`
        : ''
    } ${CONDITION_EXAMPLES}`,
  };
}

function parseUntilStrict(text: string): UntilAst {
  if (typeof text !== 'string' || text.trim().length === 0) {
    throw new Failure('an empty condition');
  }
  checkOneLine(text);
  const source = jsSource(text);
  if (source !== null) {
    return { kind: 'js', source, text: text.trim() };
  }
  const s: Scanner = new Scanner(text);
  const clauses: Clause[] = [];
  do {
    clauses.push(parseClause(s));
  } while (s.punct('&&'));
  let forLength: Length | null = null;
  if (s.keyword('for')) {
    forLength = parseLength(s);
    const event = clauses.find(isEvent);
    if (event) {
      const hint =
        event.kind === 'becomes'
          ? `To wait until the state has held for ${forLength.text}, drop "becomes": "${event.state.text} for ${forLength.text}". To stop at the change, drop "for".`
          : event.kind === 'enters' || event.kind === 'leaves'
            ? `To wait until it has held, use the state: "${event.kind === 'enters' ? '' : 'none '}<query> for ${forLength.text}". To stop at the change, drop "for".`
            : 'Drop "for".';
      throw new Failure(
        `"for" holds a state for a length; "${event.text}" is an event (true only in its frame). ${hint}`,
      );
    }
  }
  if (!s.atEnd()) {
    s.fail(clauses.length > 0 ? '"&&", "for" or the end' : 'a condition');
  }
  return { kind: 'chain', clauses, forLength, text: text.trim() };
}

/** Parse one `--trace` value. */
export function parseTrace(text: string): ParseResult<TraceAst> {
  return guard(() => {
    if (typeof text !== 'string' || text.trim().length === 0) {
      throw new Failure('an empty trace');
    }
    checkOneLine(text);
    const source = jsSource(text);
    if (source !== null) {
      return { kind: 'js', source, text: text.trim() };
    }
    const s: Scanner = new Scanner(text);
    const start = s.pos;
    let trace: TraceAst;
    if (s.keyword('speed')) {
      const entity = parseEntity(s);
      trace = { kind: 'speed', entity, text: s.slice(start) };
    } else if (s.keyword('distance')) {
      const from = parseEntity(s);
      const to = parseEntity(s);
      trace = { kind: 'distance', from, to, text: s.slice(start) };
    } else if (s.keyword('facing')) {
      const from = parseEntity(s);
      const to = parseEntity(s);
      trace = { kind: 'facing', from, to, text: s.slice(start) };
    } else {
      const field = parseField(s);
      if (!field) {
        s.fail(
          'a trace: <Component.field> on <entity>, speed <entity>, distance <a> <b>, facing <a> <b> or js <expression>',
        );
      }
      s.expectKeyword('on');
      const entity = parseEntity(s);
      trace = { kind: 'field', field, entity, text: s.slice(start) };
    }
    if (!s.atEnd()) {
      s.fail('the end of the trace');
    }
    return trace;
  });
}

function parseClause(s: Scanner): Clause {
  const start = s.pos;
  const word = s.peekWord();
  if (word === 'js') {
    throw new Failure(
      `js takes the whole condition (it can't be combined with && or for) in "${s.src}"`,
    );
  }
  if (word === 'enters' || word === 'leaves') {
    s.word();
    const query = parseQuery(s);
    return { kind: word, query, text: s.slice(start) };
  }
  if (word === 'becomes') {
    s.word();
    if (EVENT_KINDS.has(s.peekWord() ?? '')) {
      s.fail('a state after "becomes" (events have no edge)');
    }
    const state = parseState(s);
    return { kind: 'becomes', state, text: s.slice(start) };
  }
  if (word === 'error') {
    s.word();
    const regex = s.regex();
    return { kind: 'error', regex, text: s.slice(start) };
  }
  if (word === 'audio') {
    s.word();
    s.expectKeyword('started');
    return { kind: 'audio', text: s.slice(start) };
  }
  if (word === 'log') {
    s.word();
    let level: LogLevel | null = null;
    const next = s.peekWord();
    if (next !== null && LOG_LEVELS.has(next as LogLevel)) {
      s.word();
      level = next as LogLevel;
    }
    const regex = s.regex();
    return { kind: 'log', level, regex, text: s.slice(start) };
  }
  return parseState(s);
}

function parseState(s: Scanner): State {
  const start = s.pos;
  const word = s.peekWord();
  switch (word) {
    case 'exists': {
      s.word();
      const query = parseQuery(s);
      return { kind: 'exists', query, text: s.slice(start) };
    }
    case 'none': {
      s.word();
      const query = parseQuery(s);
      return { kind: 'none', query, text: s.slice(start) };
    }
    case 'count': {
      s.word();
      const query = parseQuery(s);
      const op = parseOp(s, 'integer');
      return { kind: 'count', query, op, text: s.slice(start) };
    }
    case 'distance': {
      s.word();
      let from: DistanceFrom;
      if (s.keyword('any')) {
        from = { kind: 'any', query: parseQuery(s) };
      } else {
        from = { kind: 'entity', entity: parseEntity(s) };
      }
      let to: DistanceTo;
      if (s.peekChar() === '[') {
        to = { kind: 'point', point: parsePoint(s) };
      } else {
        to = { kind: 'entity', entity: parseEntity(s) };
      }
      const op = parseOp(s, 'number');
      return { kind: 'distance', from, to, op, text: s.slice(start) };
    }
    case 'speed': {
      s.word();
      const entity = parseEntity(s);
      const op = parseOp(s, 'number');
      return { kind: 'speed', entity, op, text: s.slice(start) };
    }
    case 'facing': {
      s.word();
      const from = parseEntity(s);
      const to = parseEntity(s);
      const op = parseOp(s, 'number');
      return { kind: 'facing', from, to, op, text: s.slice(start) };
    }
    case 'xr': {
      s.word();
      const presenting = !s.keyword('not');
      s.expectKeyword('presenting');
      return { kind: 'xr', presenting, text: s.slice(start) };
    }
    case 'ready':
      s.word();
      return { kind: 'ready', text: s.slice(start) };
    case 'quiet':
      s.word();
      return { kind: 'quiet', text: s.slice(start) };
    case 'inputs':
      s.word();
      s.expectKeyword('idle');
      return { kind: 'inputsIdle', text: s.slice(start) };
    case 'input': {
      s.word();
      const id = s.word();
      if (id === null || (id !== 'last' && !/^in-\d+$/.test(id))) {
        if (id !== null) {
          s.pos -= id.length;
        }
        s.fail('an input id (in-N) or "last"');
      }
      s.expectKeyword('done');
      return {
        kind: 'inputDone',
        input: id === 'last' ? null : id,
        text: s.slice(start),
      };
    }
    default:
      break;
  }
  const save = s.pos;
  const field = parseField(s);
  if (field) {
    const op = parseOp(s, 'value');
    if (!s.keyword('on')) {
      s.fail(`"on <entity>" after "${s.slice(start)}"`);
    }
    const entity = parseEntity(s);
    return { kind: 'field', field, op, entity, text: s.slice(start) };
  }
  s.pos = save;
  if (word === null || RESERVED.has(word)) {
    s.fail('a condition');
  }
  const query = parseQuery(s);
  return { kind: 'exists', query, text: s.slice(start) };
}

function parseComponentName(s: Scanner, after: string): string {
  const name = s.peekWord();
  if (name === null || RESERVED.has(name) || name in BUILTINS) {
    s.fail(`a component name${after}`);
  }
  s.word();
  if (s.src[s.pos] === '.') {
    s.pos -= name.length;
    s.fail(`a component name${after} (a field can't stand alone here)`);
  }
  return name;
}

function parseQuery(s: Scanner): Query {
  const start = s.pos;
  const components = [parseComponentName(s, '')];
  while (s.punct(',')) {
    components.push(parseComponentName(s, ' after ","'));
  }
  const without: string[] = [];
  if (s.keyword('without')) {
    without.push(parseComponentName(s, ' after "without"'));
    while (s.punct(',')) {
      without.push(parseComponentName(s, ' after ","'));
    }
  }
  const where: WhereTerm[] = [];
  if (s.keyword('where')) {
    do {
      const field = parseField(s);
      if (!field) {
        s.fail('a field (Component.field) after "where"/"and"');
      }
      where.push({ field, op: parseOp(s, 'value') });
    } while (s.keyword('and'));
  }
  let on: EntityRef | null = null;
  if (s.keyword('on')) {
    on = parseEntity(s);
  }
  return { components, without, where, on, text: s.slice(start) };
}

/** `Component.field` or `Component.field[i]`, or null (nothing consumed). */
function parseField(s: Scanner): FieldRef | null {
  s.ws();
  const start = s.pos;
  const match = /^([A-Za-z_$][\w$:-]*)\.([A-Za-z_$][\w$]*)/.exec(
    s.src.slice(s.pos),
  );
  if (!match) {
    return null;
  }
  s.pos += match[0].length;
  let index: number | null = null;
  if (s.src[s.pos] === '[') {
    const indexMatch = /^\[\s*(\d+)\s*\]/.exec(s.src.slice(s.pos));
    if (!indexMatch) {
      s.fail('a vector index like [0]');
    }
    index = Number(indexMatch[1]);
    s.pos += indexMatch[0].length;
  }
  return {
    component: match[1],
    field: match[2],
    index,
    text: s.src.slice(start, s.pos),
  };
}

function parseEntity(s: Scanner): EntityRef {
  s.ws();
  const start = s.pos;
  if (s.peekChar() === '#') {
    const match = /^#(\d+)/.exec(s.src.slice(s.pos));
    if (!match) {
      s.fail('an entity index like #12');
    }
    s.pos += match[0].length;
    return { kind: 'index', index: Number(match[1]), text: match[0] };
  }
  const name = s.quoted();
  if (name !== null) {
    if (name.length === 0) {
      s.pos = start;
      s.fail('a non-empty entity name');
    }
    return { kind: 'name', name, text: s.slice(start) };
  }
  const word = s.peekWord();
  if (word !== null && word in BUILTINS) {
    s.word();
    return { kind: 'builtin', name: BUILTINS[word], text: word };
  }
  return s.fail(
    `an entity: #index, 'name', "name", player, headset, controller-left, controller-right, hand-left or hand-right${
      word !== null ? ` (quote names: '${word}')` : ''
    }`,
  );
}

function parsePoint(s: Scanner): [number, number, number] {
  s.punct('[');
  const values: number[] = [];
  for (let i = 0; i < 3; i++) {
    if (i > 0 && !s.punct(',')) {
      s.fail('"," in [x, y, z]');
    }
    const value = s.number();
    if (value === null) {
      s.fail('a number in [x, y, z]');
    }
    values.push(value);
  }
  if (!s.punct(']')) {
    s.fail('"]" closing [x, y, z]');
  }
  return values as [number, number, number];
}

function parseValue(s: Scanner): Value | null {
  s.ws();
  const number = s.number();
  if (number !== null) {
    return { kind: 'number', value: number };
  }
  if (s.keyword('true')) {
    return { kind: 'boolean', value: true };
  }
  if (s.keyword('false')) {
    return { kind: 'boolean', value: false };
  }
  const text = s.quoted();
  if (text !== null) {
    return { kind: 'text', value: text };
  }
  if (s.peekChar() === '#') {
    const match = /^#(\d+)/.exec(s.src.slice(s.pos));
    if (match) {
      s.pos += match[0].length;
      return { kind: 'entity', index: Number(match[1]) };
    }
  }
  return null;
}

/**
 * An operator and its value(s). `want` narrows the values: `number` and
 * `integer` for measurements and counts, `value` for fields (typed against
 * the field later).
 */
function parseOp(s: Scanner, want: 'number' | 'integer' | 'value'): Operator {
  const expected =
    want === 'value'
      ? "a value (number, true, false, 'text' or #index)"
      : want === 'integer'
        ? 'an integer'
        : 'a number';
  const readValue = (): Value => {
    const value = parseValue(s);
    if (value === null) {
      s.fail(expected);
    }
    if (want !== 'value' && value.kind !== 'number') {
      s.fail(expected);
    }
    if (
      want === 'integer' &&
      value.kind === 'number' &&
      !Number.isInteger(value.value)
    ) {
      throw new Failure(
        `count compares with whole numbers; got ${describeValue(value)} in "${s.src}"`,
      );
    }
    return value;
  };
  let negated = false;
  if (s.keyword('not')) {
    negated = true;
    if (s.peekWord() !== 'in') {
      s.fail('"in (…)" after "not"');
    }
  }
  if (s.keyword('in')) {
    if (!s.punct('(')) {
      s.fail('"(" after "in"');
    }
    const values = [readValue()];
    while (s.punct(',')) {
      values.push(readValue());
    }
    if (!s.punct(')')) {
      s.fail('")" closing the list');
    }
    return { kind: 'in', negated, values };
  }
  s.ws();
  const match = /^(==|!=|<=|>=|<|>)/.exec(s.src.slice(s.pos));
  if (!match) {
    s.fail('an operator (== != < <= > >= in not in)');
  }
  s.pos += match[0].length;
  const op = match[0] as CompareOp;
  const value = readValue();
  if (op !== '==' && op !== '!=' && value.kind !== 'number') {
    throw new Failure(
      `${op} needs a number; got ${describeValue(value)} in "${s.src}"`,
    );
  }
  return { kind: 'compare', op, value };
}

function parseLength(s: Scanner): Length {
  s.ws();
  const match = /^(\d+(?:\.\d+)?)(ms|s|f)(?![\w$])/.exec(s.src.slice(s.pos));
  if (!match) {
    s.fail('a length like 300ms, 2s or 30f after "for"');
  }
  s.pos += match[0].length;
  const amount = Number(match[1]);
  const unit = match[2];
  if (unit === 'f' && !Number.isInteger(amount)) {
    throw new Failure(`a frame count is a whole number; got ${match[0]}`);
  }
  return unit === 'f'
    ? { unit: 'f', amount, text: match[0] }
    : {
        unit: 'ms',
        amount: unit === 's' ? amount * 1000 : amount,
        text: match[0],
      };
}

export function describeValue(value: Value): string {
  switch (value.kind) {
    case 'number':
      return String(value.value);
    case 'boolean':
      return String(value.value);
    case 'text':
      return `'${value.value}'`;
    case 'entity':
      return `#${value.index}`;
  }
}
