/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { skippedSite } from '../src/child/http.js';

const REPOSITORY = path.resolve(import.meta.dirname, '../../..');
const read = (file: string) =>
  readFileSync(path.join(REPOSITORY, file), 'utf8');

describe('the line about another site', () => {
  const line = skippedSite(
    new URL('https://models.example.com/chair.glb?key=1'),
  );

  it('names the site, not the URL, and the site a WebSocket belongs to', () => {
    expect(line).toMatch(/^Skipped https:\/\/models\.example\.com: /);
    expect(skippedSite(new URL('wss://models.example.com/live'))).toBe(line);
    expect(skippedSite(new URL('ws://localhost:9/'))).toMatch(
      /^Skipped http:\/\/localhost:9: /,
    );
    expect(skippedSite(new URL('mailto:a@example.com'))).toMatch(
      /^Skipped mailto: /,
    );
  });

  it('points to a section of the guide that exists and shows this line', () => {
    const [, page, section] =
      /https:\/\/iwsdk\.dev\/(\S+)#(\S+)$/.exec(line) ?? [];
    const guide = read(`docs/${page}.md`);
    const anchors = [...guide.matchAll(/^#+ (.+)$/gm)].map(([, heading]) =>
      heading!.toLowerCase().replace(/ /g, '-'),
    );
    expect(anchors).toContain(section);
    expect(guide).toContain(line);
  });

  it('has the same options in the guidance that ships with the packages', () => {
    const skill = read(
      'packages/core/agent-guidance/claude/.claude/skills/iwsdk-agent-time/SKILL.md',
    );
    const section = /## Other websites\n([\s\S]*?)\n## /.exec(skill)?.[1];
    for (const option of ['Browser mode', '`public/`', '`server.proxy`']) {
      expect(section).toContain(option);
    }
    expect(read('packages/core/agent-guidance/common/AGENTS.md')).toContain(
      'Other websites',
    );
    expect(read('packages/dev/agent-guidance/common/AGENTS.md')).toContain(
      'Other websites',
    );
  });
});
