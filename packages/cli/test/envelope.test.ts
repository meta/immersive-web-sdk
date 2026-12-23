/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFileSync, spawnSync } from 'child_process';
import { existsSync } from 'fs';
import { describe, expect, test } from 'vitest';
import {
  advanceSummary,
  composeSummary,
  genericSummary,
  nextLine,
  inProject,
  progressAllowed,
} from '../src/envelope.js';

const ROOT = '/work/app';

describe('summaries (DESIGN §6.1)', () => {
  test('a condition that did not hold says so plainly, with the last value', () => {
    const report = {
      from: { frame: 30, timeMs: 500 },
      to: { frame: 90, timeMs: 1500 },
      stop: {
        reason: 'duration',
        frame: 90,
        fired: [],
        unmet: [
          {
            until: 0,
            condition: "becomes Pad.lit == true on 'Pad 1'",
            last: false,
          },
        ],
      },
      errors: [],
      capture: { files: [`${ROOT}/.iwsdk/runtime/clock/run-1/p2/f000090.png`] },
      exit: 0,
    };
    expect(
      advanceSummary(
        report,
        { length: '1s', until: ["becomes Pad.lit == true on 'Pad 1'"] },
        ROOT,
      ),
    ).toBe(
      "Ran 1s to frame 90; the condition `becomes Pad.lit == true on 'Pad 1'` did NOT happen within 1s (last value: false at frame 90); no app error. Last frame: .iwsdk/runtime/clock/run-1/p2/f000090.png",
    );
  });

  test('an early stop says how far it got', () => {
    const report = {
      from: { frame: 0, timeMs: 0 },
      to: { frame: 72, timeMs: 1200 },
      stop: { reason: 'wall_budget', frame: 72 },
      errors: [],
      exit: 0,
    };
    expect(advanceSummary(report, { length: '3s' }, ROOT)).toContain(
      'stopped early: wall budget after 1.2 s of 3s',
    );
  });

  test('the first app error is named with its source file:line; exit 5; sounds counted', () => {
    const report = {
      to: { frame: 192 },
      stop: { reason: 'duration', frame: 192, fired: [] },
      errors: [
        {
          frame: 87,
          name: 'TypeError',
          message: "Cannot read properties of undefined (reading 'x')",
          stack: 'TypeError: …',
          // runtime-node's firstLocation (its own test covers the stack rules)
          at: 'src/drums.ts:42:17',
        },
      ],
      audio: [{ frame: 3 }, { frame: 9 }],
      exit: 5,
    };
    expect(advanceSummary(report, { length: '3s' }, ROOT)).toBe(
      "Ran 3s to frame 192; the app threw at frame 87: TypeError: Cannot read properties of undefined (reading 'x') at src/drums.ts:42:17; 2 sounds started. Exit 5.",
    );
  });

  test('a held condition; the generic line; the session event prefix', () => {
    const held = {
      to: { frame: 97 },
      stop: {
        reason: 'condition',
        frame: 97,
        fired: [{ condition: 'xr presenting', trueAtStart: true }],
      },
      errors: [],
      exit: 0,
    };
    expect(
      advanceSummary(held, { length: '2s', until: ['xr presenting'] }, ROOT),
    ).toContain(
      'the condition `xr presenting` held at frame 97 (already true at the start)',
    );
    expect(
      genericSummary('ecs find', {
        entities: [
          { name: 'Pad 1' },
          { name: 'Pad 2' },
          { name: 'Pad 3' },
          { name: 'Pad 4' },
        ],
        total: 4,
      }),
    ).toBe('ecs find: 4 entities (Pad 1, Pad 2, Pad 3, …)');
    // Number tuples are values, not lists to count.
    expect(
      genericSummary('scene transform', { localPosition: [0, 1, 2] }),
    ).toBe('scene transform: done');
    expect(
      composeSummary({ event: 'reloaded', because: [] }, 'page reload: done'),
    ).toBe('Loaded a fresh page; then page reload: done');
    expect(
      composeSummary(
        {
          event: 'reloaded',
          because: ['src/drums.ts'],
          xr: 're-entered',
          inputMode: 'hand',
          droppedInputs: ['in-7 xr select'],
          posesReset: true,
        },
        'ecs find: 4 entities',
      ),
    ).toBe(
      'Applied your edit (src/drums.ts) on a fresh page, re-entered XR (hand mode), dropped 1 queued input (in-7 xr select), device poses reset; then ecs find: 4 entities',
    );
    expect(
      composeSummary(
        {
          event: 'reloaded',
          because: ['src/xr.ts'],
          xr: 're-enter failed',
          xrErrors: [{ message: 'TypeError: boom', at: 'src/xr.ts:12:3' }],
        },
        'X',
      ),
    ).toContain('could NOT re-enter XR: TypeError: boom at src/xr.ts:12:3');
    expect(
      composeSummary(
        {
          event: 'reloaded',
          because: ['src/index.ts'],
          loadErrors: [
            { name: 'Error', message: 'boom', at: 'src/index.ts:9:7' },
            { message: 'other' },
          ],
        },
        'ecs find: 4 entities',
      ),
    ).toBe(
      'Applied your edit (src/index.ts) on a fresh page, but the app THREW while it loaded: Error: boom at src/index.ts:9:7 (+1 more in session.loadErrors); then ecs find: 4 entities',
    );
    expect(
      composeSummary(
        {
          event: 'started',
          readyFrame: 12,
          previous: { ended: 'idle', at: '2026-12-08T14:32:10Z' },
        },
        'X',
      ),
    ).toMatch(
      /^The previous session stopped \(idle since \d\d:\d\d\); started a new run \(ready at frame 12\): XR, inputs and state are reset; then x$/,
    );
    expect(nextLine(ROOT, ['xr', 'press-ui', '--selector', '#play'])).toMatch(
      / xr press-ui --selector '#play'( \})?$/,
    );
  });
});

test('project commands guard paths and chained installs on PowerShell 5.1 and POSIX', () => {
  const root = "C:\\XR apps\\O'Brien [1]";
  expect(
    inProject(root, 'npm install', 'npx @iwsdk/dev agents sync', 'win32'),
  ).toBe(
    "if (Set-Location -LiteralPath 'C:\\XR apps\\O''Brien [1]' -PassThru) { npm install; if ($LASTEXITCODE -eq 0) { npx @iwsdk/dev agents sync } }",
  );
  expect(inProject('/my app', 'npm install', undefined, 'linux')).toBe(
    "cd '/my app' && npm install",
  );
  expect(inProject(null, 'npm install', undefined, 'win32')).toBe(
    'npm install',
  );
  const restart = nextLine(
    'C:\\app',
    ['stop'],
    ['start', '--size', '800x600'],
    'win32',
  );
  expect(restart).not.toContain('&&');
  expect(restart).toMatch(
    /^if \(Set-Location .* stop; if \(\$LASTEXITCODE -eq 0\) \{ .* start --size 800x600 \} \}$/,
  );
});

describe('streams (DESIGN §6.2)', () => {
  const stat =
    (a: { dev: number; ino: number }, b: { dev: number; ino: number }) =>
    (fd: number) => (fd === 1 ? a : b);
  test('progress on a TTY, or when stderr is another file; never when fd 1 and 2 are the same (or ino 0)', () => {
    expect(
      progressAllowed(() => true, stat({ dev: 1, ino: 5 }, { dev: 1, ino: 5 })),
    ).toBe(true);
    expect(
      progressAllowed(
        () => false,
        stat({ dev: 1, ino: 5 }, { dev: 1, ino: 5 }),
      ),
    ).toBe(false);
    expect(
      progressAllowed(
        () => false,
        stat({ dev: 1, ino: 5 }, { dev: 1, ino: 6 }),
      ),
    ).toBe(true);
    expect(
      progressAllowed(
        () => false,
        stat({ dev: 1, ino: 0 }, { dev: 1, ino: 0 }),
      ),
    ).toBe(false);
  });

  const dist = new URL('../dist/index.js', import.meta.url).href;
  const script = `const m = await import(${JSON.stringify(dist)}); m.installWarningRule(process.stderr); process.emitWarning('a dependency is deprecated'); await new Promise((r) => setTimeout(r, 20)); process.stdout.write(JSON.stringify({ ok: true }) + '\\n');`;
  const built = existsSync(new URL('../dist/index.js', import.meta.url));

  test.skipIf(!built)(
    'a real process: merged pipe parses; separate stderr and a pty show progress and warnings',
    () => {
      const merged = execFileSync(
        'sh',
        [
          '-c',
          `${JSON.stringify(process.execPath)} --input-type=module -e "$S" 2>&1`,
        ],
        { env: { ...process.env, S: script } },
      ).toString();
      expect(JSON.parse(merged)).toEqual({ ok: true });
      const separate = spawnSync(process.execPath, [
        '--input-type=module',
        '-e',
        script,
      ]);
      expect(JSON.parse(separate.stdout.toString())).toEqual({ ok: true });
      expect(separate.stderr.toString()).toContain(
        '[iwsdk] Warning: a dependency is deprecated',
      );
      const hasScript =
        spawnSync('sh', ['-c', 'command -v script']).status === 0;
      if (hasScript) {
        const pty = spawnSync(
          'script',
          [
            '-qec',
            `${process.execPath} --input-type=module -e "$S"`,
            '/dev/null',
          ],
          { env: { ...process.env, S: script } },
        );
        expect(pty.stdout.toString()).toContain('a dependency is deprecated');
      }
    },
  );
});
