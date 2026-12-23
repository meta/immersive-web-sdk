/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Every condition and trace the agent-time help and guidance show parses with the grammar: the `--until` and
 * `--trace` words of their command lines, and the quoted conditions in their prose. The texts an agent copies must
 * work as written. Files a lower layer of the stack doesn't have yet are skipped.
 */
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { describe, expect, it } from 'vitest';
import { parseTrace, parseUntil } from '../src/clock/grammar.js';

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../..',
);
const FILES = [
  'packages/cli/src/clock-help.txt',
  'docs/ai/agent-time.md',
  '.claude/skills/iwsdk-agent-time/SKILL.md',
  'packages/core/agent-guidance/claude/.claude/skills/iwsdk-agent-time/SKILL.md',
].filter((file) => fs.existsSync(path.join(ROOT, file)));

/** A placeholder (`<condition>`, `…`) is grammar notation, not an example. */
const isPlaceholder = (text: string) => /<[a-z][a-z -]*>|…/.test(text);

function examples(
  text: string,
): Array<{ kind: 'until' | 'trace'; text: string }> {
  const out: Array<{ kind: 'until' | 'trace'; text: string }> = [];
  // Command-line words: `--until "…"`, `--until '…'`, `--trace "…"`.
  for (const m of text.matchAll(/--(until|trace) (?:"([^"]*)"|'([^']*)')/g)) {
    out.push({ kind: m[1] as 'until' | 'trace', text: m[2] ?? m[3]! });
  }
  // Prose: a double-quoted condition in backticks that names an entity (`"field < 0.3 on 'ball'"`).
  for (const m of text.matchAll(/`"([^"`]+ on '[^'`]+'[^"`]*)"`/g)) {
    out.push({ kind: 'until', text: m[1]! });
  }
  // A long example wrapped in the text is meant on one line (the help says so where it wraps one).
  return out
    .map((e) => ({ ...e, text: e.text.replace(/\s*\n\s*/g, ' ') }))
    .filter((e) => !isPlaceholder(e.text));
}

describe('the conditions and traces the agent-time help and guidance show', () => {
  it('finds the help and its examples', () => {
    if (!FILES.includes('packages/cli/src/clock-help.txt')) {
      return;
    }
    const help = fs.readFileSync(
      path.join(ROOT, 'packages/cli/src/clock-help.txt'),
      'utf8',
    );
    expect(examples(help).length).toBeGreaterThan(10);
  });

  for (const file of FILES) {
    it(`all parse: ${file}`, () => {
      const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
      const failed: string[] = [];
      for (const example of examples(text)) {
        // A prose example with a comparison is a condition; one without may be a trace (`"speed 'ball'"`).
        const comparison = /[<>]|[=!]=/.test(example.text);
        const ok =
          example.kind === 'trace'
            ? parseTrace(example.text).ok
            : parseUntil(example.text).ok ||
              (!comparison && parseTrace(example.text).ok);
        if (!ok) {
          failed.push(`--${example.kind} ${example.text}`);
        }
      }
      expect(failed).toEqual([]);
    });
  }
});
