/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Conditions the host can evaluate without the app: `error [/re/]`, `log [level] [/re/]`, `ready`, `quiet`,
 * `inputs idle`, `input <id|last> done`, `audio started`, joined with `&&` and an optional `for <length>` on states.
 *
 * Everything else (ECS queries, fields, distances, `js`, built-in entities, `xr presenting`) is evaluated in the
 * page by @iwsdk/core's clock evaluator, which also handles these kinds there. The host evaluates a condition
 * itself only when every clause of it is one of these kinds, so that `--until error` works before the app exists:
 * during a page load under `--boot none`, or on a page without IWSDK. The grammar is CLI-HELP Part 2 "Conditions in
 * full"; this is its host-fact subset, with the same semantics.
 */

export interface HostFacts {
  frame: number;
  timeMs: number;
  ready: boolean;
  quiet: boolean;
  inputsDone: string[];
  pendingInputs: string[];
  /** Audio sources started in this frame. */
  audioStarts: number;
  errors: Array<{ name: string; message: string }>;
  logs: Array<{ level: string; text: string }>;
}

type Clause =
  | { kind: 'error'; re: RegExp | null }
  | { kind: 'log'; level: string | null; re: RegExp | null }
  | { kind: 'ready' }
  | { kind: 'quiet' }
  | { kind: 'inputs-idle' }
  | { kind: 'input-done'; id: string }
  | { kind: 'audio-started' };

const EVENT_KINDS = new Set(['error', 'log', 'audio-started']);
const LEVELS = new Set(['debug', 'info', 'log', 'warn', 'error']);

export interface HostCondition {
  until: number;
  text: string;
  clauses: Clause[];
  forMs: number | null;
  /** Frames the whole chain has held (for `for`), and since when. */
  heldSinceMs: number | null;
  longestMs: number;
  trueAtStart: boolean;
  everHeld: boolean;
}

/** Parses `text` if it is entirely host-evaluable; returns null otherwise (the page evaluates it). */
export function parseHostCondition(
  text: string,
  until: number,
  lastInput: string | null,
  frameMs: number,
): HostCondition | null {
  if (/[\r\n]/.test(text)) {
    return null;
  }
  let rest = text.trim();
  let forMs: number | null = null;
  const forMatch = /\s+for\s+(\d+(?:\.\d+)?)(ms|s|f)$/.exec(rest);
  if (forMatch) {
    const n = Number(forMatch[1]);
    forMs =
      forMatch[2] === 's' ? n * 1000 : forMatch[2] === 'f' ? n * frameMs : n;
    rest = rest.slice(0, forMatch.index).trim();
  }
  const clauses: Clause[] = [];
  for (const part of splitAnd(rest)) {
    const clause = parseClause(part.trim(), lastInput);
    if (!clause) {
      return null;
    }
    clauses.push(clause);
  }
  if (clauses.length === 0) {
    return null;
  }
  if (forMs !== null && clauses.some((c) => EVENT_KINDS.has(c.kind))) {
    return null; // `for` on an event is the page evaluator's error to report (one place for the message)
  }
  return {
    until,
    text,
    clauses,
    forMs,
    heldSinceMs: null,
    longestMs: 0,
    trueAtStart: false,
    everHeld: false,
  };
}

/** Splits on `&&` outside `/regex/` literals. */
function splitAnd(text: string): string[] {
  const out: string[] = [];
  let depth = false;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '/' && text[i - 1] !== '\\') {
      depth = !depth;
    } else if (!depth && ch === '&' && text[i + 1] === '&') {
      out.push(text.slice(start, i));
      start = i + 2;
      i++;
    }
  }
  out.push(text.slice(start));
  return out;
}

function parseRegex(text: string): RegExp | null | undefined {
  const t = text.trim();
  if (t === '') {
    return null;
  }
  const m = /^\/(.*)\/([a-z]*)$/.exec(t);
  if (!m) {
    return undefined;
  }
  try {
    return new RegExp(m[1]!, m[2]);
  } catch {
    return undefined;
  }
}

function parseClause(text: string, lastInput: string | null): Clause | null {
  if (text === 'ready') {
    return { kind: 'ready' };
  }
  if (text === 'quiet') {
    return { kind: 'quiet' };
  }
  if (text === 'inputs idle') {
    return { kind: 'inputs-idle' };
  }
  if (text === 'audio started') {
    return { kind: 'audio-started' };
  }
  const input = /^input\s+(in-\d+|last)\s+done$/.exec(text);
  if (input) {
    const id = input[1] === 'last' ? lastInput : input[1]!;
    return id ? { kind: 'input-done', id } : null;
  }
  const error = /^error(\s+.*)?$/.exec(text);
  if (error) {
    const re = parseRegex(error[1] ?? '');
    return re === undefined ? null : { kind: 'error', re };
  }
  const log = /^log(?:\s+(debug|info|log|warn|error))?(\s+.*)?$/.exec(text);
  if (log) {
    const re = parseRegex(log[2] ?? '');
    if (re === undefined) {
      return null;
    }
    return { kind: 'log', level: log[1] ?? null, re };
  }
  void LEVELS;
  return null;
}

function clauseHolds(clause: Clause, facts: HostFacts): boolean {
  switch (clause.kind) {
    case 'ready':
      return facts.ready;
    case 'quiet':
      return facts.quiet;
    case 'inputs-idle':
      return facts.pendingInputs.length === 0;
    case 'input-done':
      return facts.inputsDone.includes(clause.id);
    case 'audio-started':
      return facts.audioStarts > 0;
    case 'error':
      return facts.errors.some(
        (e) => !clause.re || clause.re.test(`${e.name}: ${e.message}`),
      );
    case 'log':
      return facts.logs.some(
        (l) =>
          (!clause.level || normalizeLevel(l.level) === clause.level) &&
          (!clause.re || clause.re.test(l.text)),
      );
  }
}

function normalizeLevel(level: string): string {
  return level === 'trace' ? 'log' : level;
}

/** Records the frozen frame's state (trueAtStart; events never count at start). */
export function startHostCondition(c: HostCondition, facts: HostFacts): void {
  const states = c.clauses.every((cl) => !EVENT_KINDS.has(cl.kind));
  c.trueAtStart = states && c.clauses.every((cl) => clauseHolds(cl, facts));
  if (c.trueAtStart && c.forMs !== null) {
    c.heldSinceMs = facts.timeMs;
  }
}

/** True when the condition holds at the end of this frame (with `for`: has held long enough). */
export function evaluateHostCondition(
  c: HostCondition,
  facts: HostFacts,
): boolean {
  const holds = c.clauses.every((cl) => clauseHolds(cl, facts));
  if (!holds) {
    c.heldSinceMs = null;
    return false;
  }
  c.everHeld = true;
  if (c.forMs === null) {
    return true;
  }
  c.heldSinceMs ??= facts.timeMs;
  const held = facts.timeMs - c.heldSinceMs;
  c.longestMs = Math.max(c.longestMs, held);
  return held + 1e-6 >= c.forMs;
}

export function hostConditionErrorFired(c: HostCondition): boolean {
  return c.clauses.some((cl) => cl.kind === 'error');
}

export function hostUnmet(c: HostCondition): Record<string, unknown> {
  return {
    until: c.until,
    condition: c.text,
    ...(c.forMs !== null && c.everHeld ? { longestMs: c.longestMs } : {}),
    ...(c.everHeld ? {} : { matched: false }),
  };
}
