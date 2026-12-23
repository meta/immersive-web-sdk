/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * NodeSession (runtime-node host/session.ts) on fake children: one operation at a time, journal on delivery, the one
 * failure path (every page loss is a child exit, relaunched once), reads that never touch the child, close().
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  APP_URL,
  body,
  createSessionHarness,
  segment,
  type SessionHarness,
} from './node-session-fakes.js';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let h: SessionHarness;
afterEach(async () => {
  await h?.session.close();
  h?.cleanup();
});

async function started(
  overrides: Parameters<typeof createSessionHarness>[0] = {},
): Promise<SessionHarness> {
  h = createSessionHarness(overrides);
  await h.session.start();
  return h;
}

const code = (reply: Record<string, unknown>) =>
  (reply.error as { data?: { code?: string } } | undefined)?.data?.code;

async function idle(): Promise<void> {
  for (let i = 0; i < 200 && h.session.busy; i++) {
    await sleep(5);
  }
}

describe('NodeSession', () => {
  it('boots page 1 and answers a command with the page reply', async () => {
    await started();
    expect(h.children).toHaveLength(1);
    expect(h.session.startupReport).toMatchObject({ page: 1, advance: 0 });
    const reply = await h.send('ecs_set_component', {
      entityIndex: 1,
      componentId: 'A',
      field: 'x',
      value: 2,
    });
    expect(reply).toEqual({ id: expect.any(String), result: {} });
    expect(body(h.journal())).toEqual([
      `iwsdk 'ecs' 'set-component' '--input-json' '{"entityIndex":1,"componentId":"A","field":"x","value":2}'`,
    ]);
  });

  it('journals a command when the page acknowledges it; a page error adds a result line', async () => {
    await started();
    h.child().command = () => ({
      error: { code: -32602, message: 'no entity 9' },
    });
    const reply = await h.send('ecs_set_component', {
      entityIndex: 9,
      componentId: 'A',
      field: 'x',
      value: 1,
    });
    expect((reply.error as { message: string }).message).toBe('no entity 9');
    const lines = body(h.journal());
    expect(lines[0]).toMatch(/^iwsdk 'ecs' 'set-component'/);
    expect(lines[1]).toBe('# => {"ok":false,"error":"no entity 9"}');
    // Reads are never journaled.
    await h.send('ecs_query_entity', { entityIndex: 1 });
    expect(body(h.journal())).toHaveLength(2);
  });

  it('refuses a second operation with clock_busy; status answers while the child is hung', async () => {
    await started();
    const child = h.child();
    child.pushes = false;
    child.advance = () => new Promise(() => {});
    const advance = h.send('clock_advance', { length: '1s' });
    await sleep(5);
    const busy = await h.send('ecs_set_component', { entityIndex: 1 });
    expect(code(busy)).toBe('clock_busy');
    // The CLI's busy wait names what it waits for from this, not from the message.
    expect((busy.error as { data: Record<string, unknown> }).data.state).toBe(
      'advancing',
    );
    const before = Date.now();
    const status = await h.send('clock_status');
    expect(Date.now() - before).toBeLessThan(50);
    expect(status.result).toMatchObject({ page: 1 });
    // The watchdog stops the frame: the advance answers stalled with the stack; one relaunch follows.
    child.die({
      marker: {
        kind: 'stalled',
        stack: 'at spin (a.js:1:1)',
        ranMs: 60_000,
        frame: 32,
      },
    });
    const report = (await advance).result as {
      stop: { reason: string; stack: string };
      exit: number;
    };
    expect(report.stop).toMatchObject({
      reason: 'stalled',
      stack: 'at spin (a.js:1:1)',
    });
    expect(report.exit).toBe(4);
    await idle();
    expect(h.children).toHaveLength(2);
    const lines = body(h.journal());
    expect(lines[0]).toMatch(/^iwsdk 'clock' 'advance' '1s'/);
    expect(lines[1]).toMatch(/^# => /);
    expect(lines[2]).toBe('# --- relaunched: stalled ---');
    expect(lines[3]).toBe('# --- page 2 ---');
  });

  it('relaunches an idle crash exactly once and notes it in the next report', async () => {
    await started();
    h.child().die({ signal: 'SIGSEGV' });
    await sleep(5);
    await idle();
    expect(h.children).toHaveLength(2);
    expect(
      body(h.journal()).filter((l) => l.startsWith('# --- relaunched:')),
    ).toHaveLength(1);
    const report = (await h.send('clock_advance', { length: '10f' }))
      .result as {
      determinism: { notes: string[] };
      page: number;
    };
    expect(report.page).toBe(2);
    expect(report.determinism.notes.join(' ')).toMatch(
      /relaunched while no advance ran/,
    );
  });

  it('ends a crash loop as no page; a reload brings a page back', async () => {
    await started({ crashLoop: { relaunches: 2, windowMs: 10_000 } });
    for (let i = 0; i < 3; i++) {
      h.child().die();
      await sleep(5);
      await idle();
    }
    expect(h.session.describe().state).toBe('no_page');
    expect(code(await h.send('ecs_set_component', { entityIndex: 1 }))).toBe(
      'clock_app_not_ready',
    );
    const reload = await h.send('reload_page');
    expect(reload.result).toMatchObject({ reloaded: expect.any(Object) });
    expect(h.session.describe().state).toBe('running');
  });

  it('kills a child that stops answering (the one backstop) and relaunches it', async () => {
    await started({ backstopMs: 40 });
    const child = h.child();
    child.pushes = false;
    child.command = () => new Promise(() => {});
    const reply = await h.send('ecs_set_component', { entityIndex: 1 });
    expect(code(reply)).toBe('clock_page_replaced');
    expect(child.exited).toBe(true);
    await idle();
    expect(h.children).toHaveLength(2);
    expect(body(h.journal()).join('\n')).toMatch(
      /# --- relaunched: unresponsive/,
    );
  });

  it("answers a command still running at the caller's deadline (applied) and stays busy until the page is relaunched", async () => {
    await started();
    const child = h.child();
    child.command = () => new Promise(() => {});
    const reply = await new Promise<Record<string, unknown>>(
      (resolve) =>
        void h.session.handle(
          {
            id: 'late',
            method: 'ecs_set_component',
            deadline: Date.now() + 600,
            params: { entityIndex: 1 },
          },
          { reply: resolve },
        ),
    );
    expect(code(reply)).toBe('clock_still_running');
    expect((reply.error as { data: { outcome: string } }).data.outcome).toBe(
      'applied',
    );
    expect(code(await h.send('ecs_query_entity'))).toBe('clock_busy');
    // The watchdog stops the page code: the page is relaunched once, and the session is free again.
    child.die({
      marker: {
        kind: 'stalled',
        stack: 'at loop (k.js:1:1)',
        ranMs: 20_000,
        frame: 31,
      },
    });
    await sleep(5);
    await idle();
    expect(h.children).toHaveLength(2);
    expect(await h.send('ecs_query_entity')).toHaveProperty('result');
  });

  it('follows a navigation a command started, after the command (its comment follows its line)', async () => {
    await started();
    h.child().command = () => {
      h.child().emit('clockNavigation', {
        url: `${APP_URL}next.html`,
        kind: 'navigate',
        frame: 31,
      });
      return { result: { ok: true } };
    };
    await h.send('ecs_set_component', { entityIndex: 1 });
    await idle();
    expect(h.children).toHaveLength(2);
    expect(h.child().url).toBe(`${APP_URL}next.html`);
    const lines = body(h.journal());
    expect(lines[0]).toMatch(/^iwsdk 'ecs' 'set-component'/);
    expect(lines[1]).toMatch(
      /^# --- page 2: the app navigated at page-1 frame 31/,
    );
    expect(h.session.describe().page).toBe(2);
  });

  it('never hands Chromium targeting (expectedTab, runtimeTarget) to the page', async () => {
    await started();
    const ok = await h.send('ecs_query_entity', {
      expectedTab: { id: 'x', generation: 9 },
      runtimeTarget: { deviceClass: 'managed' },
    });
    expect(ok).toHaveProperty('result');
    expect(h.child().requests.at(-1)).toMatchObject({
      method: 'pageCommand',
      params: { method: 'ecs_query_entity', params: {} },
    });
  });

  it('a command whose page reply is slow keeps its operation open (the one busy rule)', async () => {
    await started();
    let finish!: () => void;
    h.child().command = () =>
      new Promise((resolve) => {
        finish = () => resolve({ result: { done: true } });
      });
    const slow = h.send('ecs_set_component', { entityIndex: 1 });
    await sleep(5);
    expect(code(await h.send('clock_advance', { length: '1f' }))).toBe(
      'clock_busy',
    );
    expect((await h.send('clock_status')).result).toMatchObject({ page: 1 });
    finish();
    expect(await slow).toMatchObject({ result: { done: true } });
    expect(h.session.busy).toBe(false);
  });

  it('runtime_wait resolves on the next change, without polling', async () => {
    await started();
    const revision = h.session.revision;
    let woke = false;
    const waiting = h.session.wait(revision, 5_000).then(() => {
      woke = true;
    });
    await sleep(5);
    expect(woke).toBe(false);
    await h.send('ecs_set_component', { entityIndex: 1 });
    await waiting;
    expect(woke).toBe(true);
  });

  it('a reload journals its line first, then the new page; Date never runs backwards', async () => {
    await started();
    await h.send('clock_advance', { length: '2s' });
    const first = h.child();
    const reload = await h.send('reload_page');
    expect(reload.result).toMatchObject({
      reloaded: expect.any(Object),
      clock: { page: 2 },
    });
    const second = h.child();
    expect(second.init.dateBaseMs).toBeGreaterThanOrEqual(
      first.init.dateBaseMs + first.timeMs,
    );
    expect(body(h.journal()).slice(-2)).toEqual([
      "iwsdk 'browser' 'reload'",
      '# --- page 2 ---',
    ]);
  });

  it('keeps Date monotonic after a crash inside an advance (counts to the planned end)', async () => {
    await started();
    const first = h.child();
    first.advance = () => {
      setTimeout(() => first.die({ signal: 'SIGKILL' }), 5);
      return new Promise(() => {});
    };
    const report = (await h.send('clock_advance', { length: '10s' }))
      .result as {
      stop: { reason: string };
    };
    expect(report.stop.reason).toBe('crashed');
    await idle();
    expect(h.child().init.dateBaseMs).toBeGreaterThanOrEqual(
      first.init.dateBaseMs + first.timeMs + 10_000 - 20,
    );
  });

  it('no page after a boot that never returned; commands say so; a reload fixes it', async () => {
    await started();
    h.launchError = () =>
      Object.assign(new Error('failed to start'), {
        stall: { stack: 'at top (main.js:1:1)' },
      });
    const reload = await h.send('reload_page');
    expect(code(reload)).toBe('clock_app_not_ready');
    expect(h.session.describe().state).toBe('no_page');
    expect(code(await h.send('xr_look_at', {}))).toBe('clock_app_not_ready');
    h.launchError = undefined;
    expect((await h.send('reload_page')).result).toMatchObject({
      reloaded: expect.any(Object),
    });
  });

  it('close() answers what waits, kills the child, and nothing answers after it', async () => {
    await started();
    const child = h.child();
    child.advance = () => new Promise(() => {});
    const replies: Array<{ at: number; payload: Record<string, unknown> }> = [];
    const pending = h.send(
      'clock_advance',
      { length: '1s' },
      {
        reply: (payload) => replies.push({ at: Date.now(), payload }),
      },
    );
    await sleep(5);
    await h.session.close();
    const closedAt = Date.now();
    expect(code(await pending)).toBe('clock_runtime_lost');
    expect(child.exited).toBe(true);
    expect(h.session.childCount).toBe(0);
    await sleep(30);
    expect(replies.every((r) => r.at <= closedAt)).toBe(true);
    // Every later request is refused, and none starts a child.
    expect(code(await h.send('reload_page'))).toBe('clock_runtime_lost');
    expect(h.children).toHaveLength(1);
  });

  it('a browser run lease holds the page; its calls run there; its line is written at its first call', async () => {
    await started();
    const closed = new AbortController();
    const replies: Array<Record<string, unknown>> = [];
    let leaseDone = false;
    void h.session
      .handle(
        {
          id: 'L1',
          method: '__iwsdk_browser_lease',
          params: {
            timeoutMs: 10_000,
            script: { path: 'scripts/a.mjs', sha256: 'ab'.repeat(32) },
          },
        },
        { reply: (p) => replies.push(p), closed: closed.signal },
      )
      .then(() => {
        leaseDone = true;
      });
    await sleep(5);
    expect(replies[0]).toMatchObject({ id: 'L1', result: { leased: true } });
    expect(code(await h.send('ecs_query_entity'))).toBe('clock_busy');
    const call = await new Promise<Record<string, unknown>>(
      (resolve) =>
        void h.session.handle(
          {
            id: 'c1',
            method: '__iwsdk_browser_lease_call',
            params: {
              lease: 'L1',
              call: 'evaluate',
              args: { functionSource: '() => 1' },
            },
          },
          { reply: resolve },
        ),
    );
    expect(call).toMatchObject({ id: 'c1', result: 0 });
    expect(body(h.journal())).toEqual([
      `iwsdk 'browser' 'run' 'scripts/a.mjs' '--sha256' '${'ab'.repeat(32)}'`,
    ]);
    // The runner disconnects without a release: the lease ends, the page stays (no relaunch).
    closed.abort();
    await sleep(5);
    expect(leaseDone).toBe(true);
    expect(body(h.journal())[1]).toMatch(/^# => \{"ok":false/);
    expect(h.children).toHaveLength(1);
    expect(h.session.busy).toBe(false);
  });

  it('a page is lost when its channel closes: a command right after is refused unjournaled, not sent to the dead child', async () => {
    await started();
    const child = h.child();
    child.exitLagMs = 30;
    child.die();
    const reply = await h.send('ecs_set_component', {
      entityIndex: 1,
      componentId: 'A',
      field: 'x',
      value: 1,
    });
    expect(code(reply)).toBe('clock_busy');
    expect(child.requests.some((r) => r.method === 'pageCommand')).toBe(false);
    await idle();
    expect(
      body(h.journal()).filter((l) => l.startsWith("iwsdk 'ecs'")),
    ).toEqual([]);
    expect(h.children).toHaveLength(2);
  });

  it('a command whose page dies under it answers after the relaunch, so the next request is not refused', async () => {
    await started();
    const child = h.child();
    child.exitLagMs = 30;
    child.command = () => {
      setTimeout(() => child.die(), 5);
      return new Promise(() => {});
    };
    const reply = await h.send('ecs_set_component', { entityIndex: 1 });
    expect(code(reply)).toBe('clock_page_replaced');
    expect(h.session.busy).toBe(false);
    expect((await h.send('clock_status')).result).toMatchObject({
      page: 2,
      ready: true,
    });
    expect(await h.send('ecs_query_entity')).toHaveProperty('result');
    // The loss happened inside the command: no "relaunched while no advance ran" note.
    const report = (await h.send('clock_advance', { length: '1f' })).result as {
      determinism: { notes: string[] };
    };
    expect(report.determinism.notes.join(' ')).not.toMatch(/while no advance/);
  });

  it('a lease holding a page that dies ends at once; the page is relaunched', async () => {
    await started();
    const replies: Array<Record<string, unknown>> = [];
    let leaseDone = false;
    void h.session
      .handle(
        {
          id: 'L2',
          method: '__iwsdk_browser_lease',
          params: { timeoutMs: 60_000 },
        },
        { reply: (p) => replies.push(p) },
      )
      .then(() => {
        leaseDone = true;
      });
    await sleep(5);
    expect(replies[0]).toMatchObject({ result: { leased: true } });
    h.child().die();
    await sleep(60);
    await idle();
    expect(leaseDone).toBe(true);
    expect(h.children).toHaveLength(2);
    expect(h.session.busy).toBe(false);
  });

  it('a child killed during its boot is loaded again once (no "no page")', async () => {
    await started();
    let failures = 1;
    h.launchError = () =>
      failures-- > 0
        ? Object.assign(new Error('IPC channel closed (disconnect)'), {
            code: 'runtime_exited',
          })
        : null;
    const reload = await h.send('reload_page');
    expect(reload.result).toMatchObject({ reloaded: expect.any(Object) });
    expect(h.session.describe().state).toBe('running');
    expect(body(h.journal()).join('\n')).toMatch(
      /the runtime died during boot .*loading it again/,
    );
  });

  it("a page loaded again after its boot died keeps the last page's sessionStorage", async () => {
    await started();
    h.child().sessionStore = [['level', '3']];
    let failures = 1;
    h.launchError = () => (failures-- > 0 ? new Error('killed') : null);
    await h.send('reload_page');
    expect(h.children).toHaveLength(2);
    expect(h.child().init.sessionStore).toEqual([['level', '3']]);
    // A page that cleared it: the next one starts empty.
    h.child().sessionStore = [];
    await h.send('reload_page');
    expect(h.child().init.sessionStore).toEqual([]);
  });

  it('a session whose folder cannot be created says so at once, instead of booting forever', async () => {
    h = createSessionHarness();
    fs.mkdirSync(path.dirname(h.clockRoot), { recursive: true });
    fs.writeFileSync(h.clockRoot, 'a file in the way');
    await expect(h.session.start()).rejects.toThrow(/EEXIST|ENOTDIR/);
    expect(h.children).toHaveLength(0);
    expect(h.session.describe()).toMatchObject({
      state: 'no_page',
      noPage: { message: expect.stringContaining('could not be prepared') },
    });
    for (const method of ['clock_advance', 'session_sync']) {
      const reply = await h.send(method, { length: '1f' });
      expect(code(reply)).toBe('clock_app_not_ready');
      expect((reply.error as Error).message).toMatch(/could not be prepared/);
    }
  });

  it('a page load that cannot even prepare its folders ends in "no page" with the reason', async () => {
    let full = false;
    await started({
      httpCacheScope: () => {
        if (full) {
          throw new Error('ENOSPC: no space left on device');
        }
        return null;
      },
    });
    full = true;
    h.child().die();
    await sleep(60);
    await idle();
    expect(h.session.describe()).toMatchObject({
      state: 'no_page',
      noPage: { message: expect.stringContaining('ENOSPC') },
    });
    full = false;
    expect((await h.send('reload_page')).result).toMatchObject({
      reloaded: expect.any(Object),
    });
  });

  it('a contact sheet that could not be written is named in the report, not listed as a file', async () => {
    let fail = false;
    await started({
      contactSheet: async () => {
        if (fail) {
          throw new Error('unsupported image');
        }
      },
    });
    const shoot = async () => {
      h.child().advance = () => {
        const files = [31, 41].map((frame) => {
          const file = path.join(h.root, `f0000${frame}.png`);
          fs.writeFileSync(file, 'png');
          return file;
        });
        return { ...segment(), capture: { files, width: 8, height: 8 } };
      };
      const reply = await h.send('clock_advance', {
        length: '10f',
        capture: 'every:10',
      });
      return (reply.result as { capture: Record<string, unknown> }).capture;
    };
    expect(await shoot()).toMatchObject({
      sheet: expect.stringMatching(/-sheet\.png$/),
    });
    fail = true;
    const capture = await shoot();
    expect(capture.sheet).toBeUndefined();
    expect(capture.sheetError).toBe('unsupported image');
  });

  it('the backstop asks the watchdog for the stack first, then kills', async () => {
    await started({ backstopMs: 40 });
    const child = h.child();
    child.pushes = false;
    child.stall.mockImplementation(() => {
      setTimeout(
        () =>
          child.die({
            marker: {
              kind: 'stalled',
              stack: 'at onSessionStart (xr.js:1:1)',
              ranMs: 65_000,
              frame: 31,
            },
          }),
        5,
      );
      return true;
    });
    child.advance = () => new Promise(() => {});
    const report = (await h.send('clock_advance', { length: '1s' })).result as {
      stop: { reason: string; stack: string };
    };
    expect(child.stall).toHaveBeenCalled();
    expect(report.stop).toMatchObject({
      reason: 'stalled',
      stack: 'at onSessionStart (xr.js:1:1)',
    });
  });

  it("drops a page event of a child that is no longer the page (a retired child's late navigation)", async () => {
    await started();
    const old = h.child();
    await h.send('reload_page');
    expect(h.children).toHaveLength(2);
    // The retired child reports a navigation (and closes) after it was replaced: neither is the page's.
    old.emit('clockNavigation', {
      url: `${APP_URL}next.html`,
      kind: 'navigate',
      frame: 31,
    });
    await sleep(20);
    expect(h.session.busy).toBe(false);
    expect(h.children).toHaveLength(2);
    expect(h.child().url).toBe(APP_URL);
  });
  it("a command sent while a killed page's channel is still open never ran: not_executed, not journaled", async () => {
    await started();
    const child = h.child();
    // A SIGKILLed child's channel stays open for tens of ms: the session still sees the page.
    child.closeLagMs = 60;
    child.die();
    const reply = await h.send('ecs_set_component', {
      entityIndex: 1,
      componentId: 'A',
      field: 'x',
      value: 1,
    });
    expect(code(reply)).toBe('clock_page_replaced');
    expect((reply.error as { data?: { outcome?: string } }).data?.outcome).toBe(
      'not_executed',
    );
    // It was written into the channel, never read.
    expect(child.requests.some((r) => r.method === 'pageCommand')).toBe(true);
    expect(child.delivered.some((r) => r.method === 'pageCommand')).toBe(false);
    await idle();
    expect(
      body(h.journal()).filter((l) => l.startsWith("iwsdk 'ecs'")),
    ).toEqual([]);
    expect(
      body(h.journal()).filter((l) => l.startsWith('# --- relaunched:')),
    ).toHaveLength(1);
    expect(h.children).toHaveLength(2);
    expect(await h.send('ecs_query_entity')).toHaveProperty('result');
  });

  it('a command the page acknowledged and then lost is applied and journaled', async () => {
    await started();
    const child = h.child();
    child.closeLagMs = 40;
    child.command = () => {
      setTimeout(() => child.die(), 5);
      return new Promise(() => {});
    };
    const reply = await h.send('ecs_set_component', { entityIndex: 7 });
    expect(code(reply)).toBe('clock_page_replaced');
    expect((reply.error as { data?: { outcome?: string } }).data?.outcome).toBe(
      'applied',
    );
    expect(
      body(h.journal()).filter((l) => l.startsWith("iwsdk 'ecs'")),
    ).toHaveLength(1);
  });

  it('a stopped page (SIGSTOP) never reads a command: the backstop relaunches it and the command answers not_executed, unjournaled', async () => {
    await started({ backstopMs: 150, stallGraceMs: 20 });
    const child = h.child();
    child.stop();
    const reply = await h.send('ecs_set_component', { entityIndex: 1 });
    expect(code(reply)).toBe('clock_page_replaced');
    expect((reply.error as { data?: { outcome?: string } }).data?.outcome).toBe(
      'not_executed',
    );
    expect(child.kill).toHaveBeenCalled();
    await idle();
    const lines = body(h.journal());
    expect(lines.filter((l) => l.startsWith("iwsdk 'ecs'"))).toEqual([]);
    expect(
      lines.some((l) => l.startsWith('# --- relaunched: unresponsive')),
    ).toBe(true);
    expect(h.children).toHaveLength(2);
  });

  it('a page that recovers from a hang is asked for its stack again at the next one', async () => {
    await started({ backstopMs: 60, stallGraceMs: 10_000 });
    const child = h.child();
    child.command = () => new Promise(() => {});
    void h.send('ecs_set_component', { entityIndex: 1 });
    const asked = async (times: number) => {
      for (let i = 0; i < 100 && child.stall.mock.calls.length < times; i++) {
        await sleep(10);
      }
      expect(child.stall).toHaveBeenCalledTimes(times);
    };
    await asked(1);
    child.emit('clockFacts', child.facts());
    await asked(2);
    expect(child.kill).not.toHaveBeenCalled();
  });

  it("a deadline before the page read the command says it hasn't reached the page (outcome_unknown, not applied)", async () => {
    await started({ backstopMs: 3_000, stallGraceMs: 20 });
    h.child().stop();
    const reply = await new Promise<Record<string, unknown>>((resolve) => {
      void h.session.handle(
        {
          id: 'd1',
          method: 'ecs_set_component',
          params: { entityIndex: 1 },
          deadline: Date.now() + 900,
        },
        {
          reply: (payload) =>
            payload.progress === undefined && resolve(payload),
        },
      );
    });
    expect(code(reply)).toBe('clock_still_running');
    expect(reply.error).toMatchObject({
      data: { outcome: 'outcome_unknown' },
    });
    expect((reply.error as { message: string }).message).toMatch(
      /has not reached the page/,
    );
    await idle();
  });

  it('an unknown or removed clock method is refused before the page (no queued input)', async () => {
    await started();
    for (const method of ['clock_replay', 'clock_cancle']) {
      const reply = await h.send(method, {});
      expect(code(reply)).toBe('unknown_method');
      expect(reply.error).toMatchObject({
        data: { outcome: 'not_executed' },
      });
    }
    expect(h.child().requests.some((r) => r.method === 'pageCommand')).toBe(
      false,
    );
  });

  it('advance reports come from the segment; a boot that is not ready exits 2', async () => {
    h = createSessionHarness();
    h.boots.push(
      segment({ ready: false, stop: { reason: 'duration', frame: 31 } }),
    );
    const report = await h.session.start();
    expect(report.exit).toBe(2);
  });
});
