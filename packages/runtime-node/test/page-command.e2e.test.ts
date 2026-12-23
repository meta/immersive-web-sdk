/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// The IPC command path end to end: `pageCommand` calls the page's `__IWSDK_PAGE_DISPATCH` as a task at the
// boundary (the bridge's reply shapes, `queued`/`pending` for commands that need app time, their real result in the
// next report), and the child pushes its clock facts (`clockFacts`) before every reply.
// Skipped when the Node runtime is unsupported here.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { ClockChildStatus } from '../dist/index.js';
import {
  advance,
  AppServer,
  killAll,
  launch,
  PAGE,
  skip,
  skipTitle,
} from './agent-clock-harness.js';

const server = new AppServer();
beforeAll(() => server.start());
afterEach(() => killAll());
afterAll(() => server.stop());

const DISPATCH = `
  globalThis.applied = [];
  globalThis.__IWSDK_PAGE_DISPATCH = async (method, params) => {
    if (method === 'echo') { applied.push(params.value); return { echoed: params.value, now: Date.now() }; }
    if (method === 'fail') { throw Object.assign(new Error('no such entity'), { code: -32602, details: { id: 7 } }); }
    if (method === 'later') { return new Promise((resolve) => setTimeout(() => resolve({ later: true }), 100)); }
    if (method === 'spin') { for (;;) {} }
    throw new Error('unknown method ' + method);
  };
`;

describe.skipIf(skip)(`agent time: page commands over IPC${skipTitle}`, () => {
  it('answers with the bridge shapes, and pushes facts before each reply', async () => {
    const url = server.app('page-command', { '': PAGE, 'main.js': DISPATCH });
    const { proc, dir } = await launch(url);
    const facts: ClockChildStatus[] = [];
    proc.on('clockFacts', (f) => facts.push(f));
    const ok = await proc.request('pageCommand', {
      method: 'echo',
      params: { value: 3 },
    });
    expect(ok).toEqual({ result: { echoed: 3, now: expect.any(Number) } });
    // The facts of the task arrived before its reply (one IPC channel, in order).
    expect(facts.length).toBeGreaterThan(0);
    expect(facts.at(-1)!.frame).toBe(0);
    const failed = await proc.request('pageCommand', {
      method: 'fail',
      params: {},
    });
    expect(failed).toEqual({
      error: {
        code: -32602,
        message: 'no such entity',
        data: { code: -32602, details: { id: 7 } },
      },
    });
    // A command that waits for app time is answered at once with its input id; its result is in the next report.
    const later = (await proc.request('pageCommand', {
      method: 'later',
      params: {},
    })) as { result: { queued?: boolean; pending?: boolean; input: string } };
    expect(later.result.input).toMatch(/^in-\d+$/);
    expect(later.result).not.toHaveProperty('runsAfter');
    // A second one runs after the first: its answer says so.
    const second = (await proc.request('pageCommand', {
      method: 'later',
      params: {},
    })) as { result: { input: string; runsAfter?: number; note?: string } };
    expect(second.result.runsAfter).toBe(1);
    expect(second.result.note).toMatch(/^Runs after 1 queued input/u);
    const report = await advance(proc, dir, '500ms');
    expect(report.inputs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          input: later.result.input,
          command: 'later',
          result: { later: true },
        }),
      ]),
    );
    const before = facts.length;
    await advance(proc, dir, '2s');
    // An advance pushes at its end at least (and every 250 ms of wall time while it runs).
    expect(facts.length).toBeGreaterThan(before);
    expect(facts.at(-1)!.timeMs).toBeGreaterThan(2000);
  });

  it('a page without the dispatcher answers clock_app_not_ready', async () => {
    const url = server.app('page-command-none', {
      '': PAGE,
      'main.js': 'globalThis.x = 1;',
    });
    const { proc } = await launch(url);
    const reply = (await proc.request('pageCommand', {
      method: 'echo',
      params: {},
    })) as { error: { message: string } };
    expect(reply.error.message).toMatch(/no command dispatcher/);
  });
});
