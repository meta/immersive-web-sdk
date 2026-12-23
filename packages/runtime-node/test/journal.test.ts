/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/** The run journal's writer (host/journal.ts): a log of what reached the page, as `iwsdk` lines and `#` comments. */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { gitCommit } from '../src/host/run.js';
import {
  formatBrowserRun,
  formatCommand,
  formatHeader,
  formatPageComment,
  formatResult,
  formatScriptResult,
  formatUnrecorded,
  isJournaledMethod,
  type JournalHeader,
  quoteWord,
} from '../src/index.js';
import { OPERATIONS } from './operations-fixture.js';

const HEADER: JournalHeader = {
  setup:
    '--ai-mode agent --runtime node --clock agent --boot ready --screenshot-width 800 --screenshot-height 800',
  device: 'metaQuest3',
  seed: 1,
  commit: { sha: '1a2b3c4d', dirty: ['src/systems/grab.ts'] },
  versions: '@iwsdk/core 1.2.0, iwer 2.10.0, @iwsdk/cli 1.2.0',
};
const SHA = 'ab'.repeat(32);

describe('run journal writer', () => {
  it('writes the header as # key: value lines', () => {
    expect(formatHeader(HEADER).split('\n')).toEqual([
      '# iwsdk-journal: log',
      `# setup: ${HEADER.setup}`,
      '# device: metaQuest3',
      '# seed: 1',
      '# commit: 1a2b3c4d dirty: src/systems/grab.ts',
      '# versions: @iwsdk/core 1.2.0, iwer 2.10.0, @iwsdk/cli 1.2.0',
    ]);
    expect(
      formatHeader({ ...HEADER, commit: { sha: null, dirty: [] } }).split(
        '\n',
      )[4],
    ).toBe('# commit: unknown');
  });

  it('quotes words the POSIX way', () => {
    expect(quoteWord("it's")).toBe("'it'\\''s'");
    expect(quoteWord('')).toBe("''");
    expect(quoteWord('$obj("a") #12 `x`')).toBe('\'$obj("a") #12 `x`\'');
    expect(() => quoteWord('a\nb')).toThrow(RangeError);
  });

  it('writes commands in CLI words, without page selection params', () => {
    expect(formatCommand(OPERATIONS, 'accept_session', {})).toBe(
      "iwsdk 'xr' 'enter'",
    );
    expect(formatCommand(OPERATIONS, 'accept_session', undefined)).toBe(
      "iwsdk 'xr' 'enter'",
    );
    expect(
      formatCommand(OPERATIONS, 'set_input_mode', {
        mode: 'hand',
        expectedTab: { id: 't', generation: 2 },
        runtimeTarget: { role: 'app' },
      }),
    ).toBe(`iwsdk 'xr' 'set-input-mode' '--input-json' '{"mode":"hand"}'`);
    expect(formatCommand(OPERATIONS, 'reload_page', { boot: 'none' })).toBe(
      "iwsdk 'browser' 'reload' '--boot' 'none'",
    );
    expect(() => formatCommand(OPERATIONS, 'no_such_method', {})).toThrow(
      /no_such_method/,
    );
  });

  it('writes an advance as flags, with --capture unless it is last, and drops outputDir', () => {
    expect(
      formatCommand(OPERATIONS, 'clock_advance', {
        length: '2s',
        until: ['xr presenting', "enters Grabbed on 'mug'"],
        trace: ['speed #12'],
        wallBudget: '30s',
        allowUnloaded: true,
        capture: 'every:5',
        outputDir: '/tmp/out',
      }),
    ).toBe(
      "iwsdk 'clock' 'advance' '2s' '--until' 'xr presenting' '--until' 'enters Grabbed on '\\''mug'\\''' '--trace' 'speed #12' '--wall-budget' '30s' '--capture' 'every:5' '--allow-unloaded'",
    );
    expect(
      formatCommand(OPERATIONS, 'clock_advance', {
        length: '1f',
        capture: 'last',
      }),
    ).toBe("iwsdk 'clock' 'advance' '1f'");
    expect(() =>
      formatCommand(OPERATIONS, 'clock_advance', { length: '1f', capture: 3 }),
    ).toThrow(/capture/);
  });

  it('writes browser run, result and comment lines', () => {
    expect(formatBrowserRun('scripts/grab it.mjs', SHA)).toBe(
      `iwsdk 'browser' 'run' 'scripts/grab it.mjs' '--sha256' '${SHA}'`,
    );
    expect(
      formatResult({
        exit: 0,
        stop: { reason: 'condition', page: 1, frame: 97 },
        errorCount: 0,
        firstError: null,
        wallMs: 310,
        digest: '0c1d22aa',
      }),
    ).toBe(
      '# => {"exit":0,"stop":{"reason":"condition","page":1,"frame":97},"errorCount":0,"firstError":null,"wallMs":310,"digest":"0c1d22aa"}',
    );
    expect(formatPageComment('relaunched: stalled')).toBe(
      '# --- relaunched: stalled ---',
    );
    expect(formatUnrecorded('x (y)')).toBe('# unrecorded: x (y)');
  });

  it('formats a failure as one line, its error collapsed and capped', () => {
    expect(formatScriptResult({ ok: false, error: 'boom\n  at x.mjs:1' })).toBe(
      '# => {"ok":false,"error":"boom at x.mjs:1"}',
    );
    const long = formatScriptResult({ ok: false, error: 'x'.repeat(1000) });
    expect(long.length).toBeLessThan(330);
    expect(long).toContain('…');
  });

  it('journals state-changing page commands only', () => {
    expect(isJournaledMethod('set_input_mode')).toBe(true);
    expect(isJournaledMethod('get_session_status')).toBe(false);
    expect(isJournaledMethod('clock_advance')).toBe(false);
    expect(isJournaledMethod('reload_page')).toBe(false);
    expect(isJournaledMethod('__iwsdk_browser_lease')).toBe(false);
  });

  it("the commit line leaves out the session's own files, also in an app below the repository's root", () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'iwsdk-journal-'));
    try {
      const app = path.join(repo, 'apps', 'game');
      const git = (...args: string[]) =>
        execFileSync(
          'git',
          ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args],
          { cwd: repo, stdio: 'ignore' },
        );
      fs.mkdirSync(path.join(app, '.iwsdk'), { recursive: true });
      fs.writeFileSync(path.join(app, 'main.ts'), '1');
      git('init');
      git('add', '.');
      git('commit', '--no-verify', '-m', 'app');
      fs.writeFileSync(path.join(app, 'main.ts'), '2');
      fs.writeFileSync(path.join(app, '.iwsdk', 'run.log'), '');
      expect(gitCommit(app)).toEqual({
        sha: expect.stringMatching(/^[0-9a-f]{8}$/),
        dirty: ['apps/game/main.ts'],
      });
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });
});
