/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  FORBIDDEN,
  TOOL_NAME,
  generatePreviewGuidance,
} from '../scripts/guidance.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const generate = (outDir) =>
  generatePreviewGuidance({
    coreGuidance: path.join(root, '..', 'core', 'agent-guidance'),
    overlay: path.join(root, 'agent-guidance'),
    outDir,
  });

test('the built guidance is what core + the overlay generate now (no stale or hand-edited copy)', () => {
  const fresh = mkdtempSync(path.join(tmpdir(), 'iwsdk-guidance-'));
  const files = generate(fresh);
  const built = path.join(root, 'build', 'guidance', 'agent-guidance');
  for (const file of files) {
    assert.equal(
      readFileSync(path.join(built, file), 'utf8'),
      readFileSync(path.join(fresh, file), 'utf8'),
      `${file} differs: run node scripts/build.mjs`,
    );
  }
});

test('the generic agent-time guidance comes from core; nothing the preview lacks is named', () => {
  const out = mkdtempSync(path.join(tmpdir(), 'iwsdk-guidance-'));
  const files = generate(out);
  const agentTime = readFileSync(
    path.join(out, 'claude/.claude/skills/iwsdk-agent-time/SKILL.md'),
    'utf8',
  );
  assert.match(agentTime, /Queued inputs run one after another/u);
  assert.match(agentTime, /`xrEnded`/u);
  assert.match(agentTime, /xr press-ui/u);
  assert.match(agentTime, /## Agent time only/u);
  for (const file of files) {
    const text = readFileSync(path.join(out, file), 'utf8');
    for (const word of FORBIDDEN) {
      assert.equal(
        typeof word === 'string' ? text.includes(word) : word.test(text),
        false,
        `${file} names ${word}`,
      );
    }
    assert.equal(text.match(TOOL_NAME)?.[0], undefined, `${file} names a tool`);
  }
  assert.match(
    readFileSync(
      path.join(out, 'claude/.claude/skills/iwsdk-grab/SKILL.md'),
      'utf8',
    ),
    /## Throw or roll \(controller\)[\s\S]*npx @iwsdk\/dev xr animate-to/u,
  );
});

test('an edit whose core text is gone fails generation instead of passing silently', async () => {
  const { cpSync, writeFileSync } = await import('node:fs');
  const core = mkdtempSync(path.join(tmpdir(), 'iwsdk-core-guidance-'));
  cpSync(path.join(root, '..', 'core', 'agent-guidance'), core, {
    recursive: true,
  });
  const skill = path.join(
    core,
    'claude/.claude/skills/iwsdk-agent-time/SKILL.md',
  );
  writeFileSync(
    skill,
    readFileSync(skill, 'utf8').replace(
      '## Agent time or real time',
      '## Renamed',
    ),
  );
  assert.throws(
    () =>
      generatePreviewGuidance({
        coreGuidance: core,
        overlay: path.join(root, 'agent-guidance'),
        outDir: mkdtempSync(path.join(tmpdir(), 'iwsdk-guidance-')),
      }),
    /iwsdk-agent-time\/SKILL\.md no longer has the section "## Agent time or real time"/u,
  );
});

test('the preview copies teach the v2 rules: no exit 2 pass rule, no lifecycle, page not browser', () => {
  const out = mkdtempSync(path.join(tmpdir(), 'iwsdk-guidance-'));
  const files = generate(out);
  for (const file of files) {
    const text = readFileSync(path.join(out, file), 'utf8');
    assert.doesNotMatch(
      text,
      /exit 2|exit 3|dev up|dev down|browser reload|npx @iwsdk\/dev browser/u,
      file,
    );
  }
  const agentTime = readFileSync(
    path.join(out, 'claude/.claude/skills/iwsdk-agent-time/SKILL.md'),
    'utf8',
  );
  assert.match(agentTime, /`stop\.reason`\n {2}`"duration"` is the pass/u);
  assert.match(agentTime, /Nothing to start or stop/u);
  assert.match(agentTime, /\| `xr_not_presenting` \|/u);
});

test('AGENTS.md: the loop, the trap row, Output, check, and the Verify recipes from the help verify source', async () => {
  const { verifyRecipesText } = await import('../src/verify.js');
  const out = mkdtempSync(path.join(tmpdir(), 'iwsdk-guidance-'));
  generate(out);
  const agents = readFileSync(path.join(out, 'common/AGENTS.md'), 'utf8');
  assert.ok(agents.includes(`\`\`\`text\n${verifyRecipesText()}\n\`\`\``));
  assert.match(agents, /## Before you finish: npx @iwsdk\/dev check/u);
  assert.match(
    agents,
    /an edit applied mid-scenario .*`session\.droppedInputs`/u,
  );
  assert.match(agents, /`2>&1` is never needed, but safe/u);
  assert.match(agents, /npx @iwsdk\/dev page screenshot/u);
  assert.match(agents, /--name-pattern robot/u);
  assert.doesNotMatch(agents, /REQUIRED after edits|when the task is done/u);
});

test('the guidance version marks v2 (agents check reports apps with older guidance)', () => {
  const manifest = JSON.parse(
    readFileSync(path.join(root, 'dist/agent-guidance/manifest.json'), 'utf8'),
  );
  assert.equal(Number(manifest.version.split('.')[0]) >= 2, true);
});
