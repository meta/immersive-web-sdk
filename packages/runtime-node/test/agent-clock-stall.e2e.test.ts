/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Agent time, end to end: cancel, the wall budget, frames that never end (the watchdog), `debugger;`, navigations
// inside and outside an advance, sessionStorage handed back at shutdown. The two
// stuck-frame tests take ~15-20 s each by design (the watchdog's floor). Skipped when the Node runtime is
// unsupported here.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type {
  ClockNavigationEvent,
  NodeRuntimeExit,
  RuntimeMarker,
} from '../dist/index.js';
import {
  advance,
  AppServer,
  DRAW_LOOP,
  errorCode,
  evaluate,
  killAll,
  launch,
  PAGE,
  skip,
  skipTitle,
  sleep,
} from './agent-clock-harness.js';

/**
 * The watchdog ends a stalled child with process.kill(process.pid, 'SIGKILL'): a SIGKILL on POSIX; on Windows, which
 * has no signals, TerminateProcess with exit code 1.
 */
function expectWatchdogKill(exit: NodeRuntimeExit): void {
  if (process.platform === 'win32') {
    expect(exit).toMatchObject({ signal: null, code: 1 });
  } else {
    expect(exit.signal).toBe('SIGKILL');
  }
}

const server = new AppServer();
beforeAll(() => server.start());
afterEach(() => killAll());
afterAll(() => server.stop());

/** Every frame burns ~30 ms of CPU; `hang` makes the next frame never end; `pause` hits a `debugger;` statement. */
const HEAVY = `${DRAW_LOOP}
  globalThis.hang = false;
  globalThis.pause = false;
  function burn() {
    const end = performance.timeOrigin; // virtual: use a work count instead of time
    let x = 0;
    for (let i = 0; i < 6e6; i++) x += Math.sqrt(i + end % 7);
    globalThis.sink = x;
  }
  function hangForever() { for (;;) {} }
  function heavyFrame() {
    if (globalThis.hang) hangForever();
    if (globalThis.pause) { debugger; globalThis.pausedThrough = (globalThis.pausedThrough ?? 0) + 1; }
    if (globalThis.heavy) burn();
    requestAnimationFrame(heavyFrame);
  }
  requestAnimationFrame(heavyFrame);`;

describe.skipIf(skip)(`agent time: cancel and wall budget${skipTitle}`, () => {
  it('cancel over the control pipe stops a CPU-heavy advance at a frame boundary', async () => {
    const url = server.app('cancel', { '': PAGE, 'main.js': HEAVY });
    const { proc, dir } = await launch(url);
    await evaluate(proc, '() => { globalThis.heavy = true; }');
    const started = performance.now();
    const running = advance(proc, dir, '60s', { wallBudgetMs: 60_000 });
    await sleep(1000);
    // IPC is served between frames: status shows the advance.
    const status = await proc.request('clockStatus', undefined, 5000);
    expect(status.advancing).toMatchObject({ wallBudgetMs: 60_000 });
    expect(status.advancing!.frame).toBeGreaterThan(0);
    expect(proc.cancel()).toBe(true);
    const r = await running;
    expect(r.stop.reason).toBe('cancelled');
    expect(r.stop.frame).toBe(r.to.frame);
    expect(r.to.frame).toBeGreaterThan(0);
    expect(r.to.frame).toBeLessThan(3600);
    expect(performance.now() - started).toBeLessThan(5000);
    // The page is intact and frozen at that boundary.
    expect(await evaluate(proc, '() => frames')).toBe(r.to.frame);
    // The next advance starts clean (the cancel flag was reset).
    await evaluate(proc, '() => { globalThis.heavy = false; }');
    const next = await advance(proc, dir, '10f');
    expect(next.stop).toMatchObject({ reason: 'duration' });
    expect(next.to.frame).toBe(r.to.frame + 10);
  });

  it('`clockCancel` over IPC also cancels at a boundary', async () => {
    const url = server.app('cancel-ipc', { '': PAGE, 'main.js': HEAVY });
    const { proc, dir } = await launch(url);
    await evaluate(proc, '() => { globalThis.heavy = true; }');
    const running = advance(proc, dir, '60s');
    await sleep(500);
    expect(await proc.request('clockCancel', undefined, 5000)).toEqual({
      cancelled: true,
    });
    const r = await running;
    expect(r.stop.reason).toBe('cancelled');
    // Nothing running: cancelled false.
    expect(await proc.request('clockCancel', undefined)).toEqual({
      cancelled: false,
    });
  });

  it('a 1 s wall budget ends the advance with wall_budget', async () => {
    const url = server.app('wall', { '': PAGE, 'main.js': HEAVY });
    const { proc, dir } = await launch(url);
    await evaluate(proc, '() => { globalThis.heavy = true; }');
    const r = await advance(proc, dir, '60s', { wallBudgetMs: 1000 });
    expect(r.stop.reason).toBe('wall_budget');
    expect(r.stop.frame).toBe(r.to.frame);
    expect(r.cost.wallMs).toBeGreaterThanOrEqual(1000);
    expect(r.cost.wallMs).toBeLessThan(3000);
    expect(r.to.frame).toBeGreaterThan(0);
  });

  it('`debugger;` in page code does not block (no inspector attached)', async () => {
    const url = server.app('debugger', { '': PAGE, 'main.js': HEAVY });
    const { proc, dir } = await launch(url);
    const started = performance.now();
    expect(await evaluate(proc, '() => { debugger; return 42; }')).toBe(42);
    await evaluate(proc, '() => { globalThis.pause = true; }');
    const r = await advance(proc, dir, '30f', { wallBudgetMs: 10_000 });
    expect(r.stop).toMatchObject({ reason: 'duration', frame: 30 });
    expect(await evaluate(proc, '() => pausedThrough')).toBe(30);
    expect(performance.now() - started).toBeLessThan(5000);
  });
});

describe.skipIf(skip)(`agent time: frames that never end${skipTitle}`, () => {
  const hangOnce = async (cancelAfterMs: number | null) => {
    const url = server.app(`hang-${cancelAfterMs ?? 'budget'}`, {
      '': PAGE,
      'main.js': HEAVY,
    });
    const { proc, dir } = await launch(url);
    const markers: RuntimeMarker[] = [];
    proc.onMarker((m) => markers.push(m));
    const exited = new Promise<NodeRuntimeExit>((resolve) =>
      proc.onExit(resolve),
    );
    await advance(proc, dir, '5f');
    await evaluate(proc, '() => { globalThis.hang = true; }');
    const started = performance.now();
    const running = advance(proc, dir, '5s', {
      wallBudgetMs: cancelAfterMs === null ? 10_000 : 120_000,
      timeoutMs: 90_000,
    });
    if (cancelAfterMs !== null) {
      await sleep(cancelAfterMs);
      expect(proc.cancel()).toBe(true);
    }
    expect(await errorCode(running)).toBe('runtime_exited');
    const exit = await exited;
    const elapsed = performance.now() - started;
    expectWatchdogKill(exit);
    const stall = markers.find((m) => m.kind === 'stalled');
    expect(stall).toBeDefined();
    expect(stall!.kind === 'stalled' && stall!.stack).toMatch(/hangForever/);
    expect(stall!.kind === 'stalled' && stall!.stack).toMatch(/heavyFrame/);
    return elapsed;
  };

  it('a frame that never ends under a 10 s wall budget: the watchdog kills the child with a stalled marker and the stack', async () => {
    const elapsed = await hangOnce(null);
    // The trigger is the wall budget (10 s), then 10 s more: ~20 s.
    expect(elapsed).toBeGreaterThan(18_000);
    expect(elapsed).toBeLessThan(27_000);
  }, 60_000);

  it('a cancel on a stuck frame gives stalled at the 15 s floor', async () => {
    const elapsed = await hangOnce(1000);
    // max(cancel + 10 s, entered + 15 s): ~15 s.
    expect(elapsed).toBeGreaterThan(14_000);
    expect(elapsed).toBeLessThan(22_000);
  }, 60_000);

  it('a refused advance leaves no wall deadline behind: a later 16 s command is not killed', async () => {
    const url = server.app('stale-deadline', {
      '': PAGE,
      // Blocks the page thread for 16.5 s of real time.
      'main.js': `globalThis.slowSync = () => {
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 16500);
          return 'done';
        };`,
    });
    const { proc, dir } = await launch(url);
    const markers: RuntimeMarker[] = [];
    proc.onMarker((m) => markers.push(m));
    await advance(proc, dir, '10f');
    // Refused before it runs (in the past), with a 1 s wall budget.
    expect(
      await errorCode(advance(proc, dir, '@2f', { wallBudgetMs: 1000 })),
    ).toBe('clock_bad_length');
    // A command that blocks the page for 16.5 s: within the 60 s stuck-frame rule for code outside advances.
    expect(await evaluate(proc, '() => slowSync()')).toBe('done');
    // Only progress markers (one a second while the page thread is busy), no stall.
    expect(markers.filter((m) => m.kind !== 'busy')).toEqual([]);
    expect(markers.length).toBeGreaterThanOrEqual(10);
  }, 60_000);
});

describe.skipIf(skip)(
  `agent time: navigation and sessionStorage${skipTitle}`,
  () => {
    const navApp = () =>
      server.app('nav', {
        '': PAGE,
        'other.html': PAGE,
        'main.js': `${DRAW_LOOP}
        globalThis.carried = sessionStorage.getItem('carried');
        globalThis.navAt = (ms, how) => setTimeout(() => {
          if (how === 'reload') location.reload(); else location.href = './other.html?from=timer';
        }, ms);
        document.getElementById('c').addEventListener('click', () => location.reload());`,
      });

    it('`location.reload()` inside an advance stops it with navigation', async () => {
      const url = navApp();
      const { proc, dir } = await launch(url);
      await evaluate(proc, '() => navAt(100, "reload")');
      const r = await advance(proc, dir, '1s', { until: ['error'] });
      // 100 ms is in the interval ended by frame 6.
      expect(r.stop).toMatchObject({ reason: 'navigation', frame: 6, url });
      expect(r.to.frame).toBe(6);
    });

    it('`location.href = …` inside an advance stops it with navigation and the url', async () => {
      const url = navApp();
      const { proc, dir } = await launch(url);
      await evaluate(proc, '() => navAt(200, "href")');
      const r = await advance(proc, dir, '1s');
      expect(r.stop).toMatchObject({
        reason: 'navigation',
        frame: 12,
        url: `${url}other.html?from=timer`,
      });
    });

    it('a navigation from a command task sends clockNavigation before the reply (the parent follows it after the command)', async () => {
      const url = navApp();
      const { proc, dir } = await launch(url);
      await advance(proc, dir, '3f');
      const events: ClockNavigationEvent[] = [];
      proc.on('clockNavigation', (e) => events.push(e));
      // The order on the wire (both messages can arrive in one chunk, before any promise reaction runs).
      const order: string[] = [];
      (
        proc as unknown as {
          channel: { child: import('node:child_process').ChildProcess };
        }
      ).channel.child.on(
        'message',
        (m: { kind: string; event?: string }) =>
          // Pushed facts go before every reply, the ack before the request runs; this is about the reply and the
          // navigation.
          m.event !== 'clockFacts' &&
          m.kind !== 'ack' &&
          order.push(m.kind === 'event' ? `event:${m.event}` : m.kind),
      );
      const reply = await evaluate(
        proc,
        '() => { location.href = "./other.html?from=evaluate"; return "navigating"; }',
      );
      expect(reply).toBe('navigating');
      await sleep(200);
      expect(events).toEqual([
        {
          url: `${url}other.html?from=evaluate`,
          kind: 'navigate',
          frame: 3,
          detail: `the app navigated to ${url}other.html?from=evaluate`,
        },
      ]);
      expect(order).toEqual(['event:clockNavigation', 'response']);

      // An input whose handler reloads: the same.
      order.length = 0;
      await proc.request('input', { events: [{ kind: 'click', x: 5, y: 5 }] });
      await sleep(200);
      expect(order).toEqual(['event:clockNavigation', 'response']);
      expect(events[1]).toMatchObject({ url, kind: 'reload', frame: 3 });
    });

    it('sessionStorage comes in with the page and is handed back by shutdown', async () => {
      const url = navApp();
      const { proc } = await launch(url, {
        sessionStore: [['carried', 'from page 0']],
      });
      expect(await evaluate(proc, '() => carried')).toBe('from page 0');
      await evaluate(
        proc,
        '() => sessionStorage.setItem("written", "on page 1")',
      );
      const store = await proc.close();
      expect(store).toEqual([
        ['carried', 'from page 0'],
        ['written', 'on page 1'],
      ]);
    });
  },
);

/** Serves a module after `ms` of real time (a slow dev-server compile). */
const slowModule =
  (ms: number, body: string) =>
  (
    _req: import('node:http').IncomingMessage,
    res: import('node:http').ServerResponse,
  ) => {
    setTimeout(() => {
      res.setHeader('content-type', 'text/javascript');
      res.end(body);
    }, ms);
  };

describe.skipIf(skip)(
  `agent time: slow loads and cancel races${skipTitle}`,
  () => {
    it('a cancel sent as the advance starts applies to it; a stale one does not', async () => {
      const url = server.app('cancel-race', { '': PAGE, 'main.js': HEAVY });
      const { proc, dir } = await launch(url);
      // Stale: sent while nothing runs, for the previous advance.
      expect(proc.cancel()).toBe(true);
      await sleep(100);
      const quiet = await advance(proc, dir, '10f');
      expect(quiet.stop.reason).toBe('duration');
      // Sent right after the request, possibly before the child began the advance: it still stops it.
      await evaluate(proc, '() => { globalThis.heavy = true; }');
      const running = advance(proc, dir, '60s');
      expect(proc.cancel()).toBe(true);
      const r = await running;
      expect(r.stop.reason).toBe('cancelled');
      expect(r.to.frame).toBeLessThan(quiet.to.frame + 600);
    });

    it('a cancel during an advance that waits on a slow module load stops at the boundary after the load', async () => {
      const url = server.app('cancel-slow-load', {
        '': PAGE,
        'main.js': `${DRAW_LOOP}
        setTimeout(() => import('./slow.js').then((m) => { globalThis.loaded = m.value; }), 100);`,
        'slow.js': slowModule(5000, 'export const value = 42;'),
      });
      const { proc, dir } = await launch(url);
      const started = performance.now();
      const running = advance(proc, dir, '10s');
      await sleep(1500);
      expect(proc.cancel()).toBe(true);
      const r = await running;
      expect(r.stop.reason).toBe('cancelled');
      // Not killed, not stalled: the load finished, then the advance stopped at its next boundary.
      expect(performance.now() - started).toBeGreaterThan(4500);
      expect(r.to.frame).toBeLessThan(60);
      expect(await evaluate(proc, '() => globalThis.loaded')).toBe(42);
    });

    it('a command whose settle is slow answers when it ends (the session is the busy authority); its pushed facts say settling meanwhile', async () => {
      const url = server.app('slow-settle', {
        '': PAGE,
        'main.js': DRAW_LOOP,
        'slow.js': slowModule(3_000, 'export const value = 7;'),
      });
      const { proc, dir } = await launch(url);
      const facts: Array<{ settling: boolean }> = [];
      proc.on('clockFacts', (pushed) => facts.push(pushed));
      const started = performance.now();
      // The evaluation waits on the load itself: it answers once the load (and its settle) has finished.
      expect(
        await evaluate(
          proc,
          '() => import("./slow.js").then((m) => (globalThis.v = m.value))',
        ),
      ).toBe(7);
      expect(performance.now() - started).toBeGreaterThan(2_500);
      // A heartbeat each second while it settled (the parent hears from the child), then facts before the reply.
      expect(facts.some((f) => f.settling)).toBe(true);
      expect(facts.at(-1)?.settling).toBe(false);
      const r = await advance(proc, dir, '1f');
      expect(r.stop.reason).toBe('duration');
    }, 60_000);
  },
);

describe.skipIf(skip)(
  `agent time: a page blocked in a native call${skipTitle}`,
  () => {
    it('a frame blocked in a native wait (Atomics.wait, no timeout) is stalled within the stuck-frame rule, child killed', async () => {
      const url = server.app('native-block', {
        '': PAGE,
        'main.js': `${DRAW_LOOP}
        globalThis.block = false;
        requestAnimationFrame(function frame() {
          // A wait in native code that never returns (as a host call that never comes back would).
          if (globalThis.block) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);
          requestAnimationFrame(frame);
        });`,
      });
      const { proc, dir } = await launch(url);
      const markers: RuntimeMarker[] = [];
      proc.onMarker((m) => markers.push(m));
      const exited = new Promise<NodeRuntimeExit>((resolve) =>
        proc.onExit(resolve),
      );
      await advance(proc, dir, '5f');
      await evaluate(proc, '() => { globalThis.block = true; }');
      const started = performance.now();
      const running = advance(proc, dir, '5s', {
        wallBudgetMs: 10_000,
        timeoutMs: 90_000,
      });
      expect(await errorCode(running)).toBe('runtime_exited');
      const exit = await exited;
      const elapsed = performance.now() - started;
      expectWatchdogKill(exit);
      // The wall budget (10 s), then 10 s more.
      expect(elapsed).toBeGreaterThan(18_000);
      expect(elapsed).toBeLessThan(30_000);
      const stall = markers.find((m) => m.kind === 'stalled');
      expect(stall).toBeDefined();
      // Either the JS frame that made the call, or the native-call text when no JS stack can be taken.
      expect(stall!.kind === 'stalled' && stall!.stack).toMatch(
        /frame|blocked in a native call/,
      );
    }, 60_000);
  },
);

describe.skipIf(skip)(
  `agent time: stall stacks are source-mapped${skipTitle}`,
  () => {
    it('stop.stack names the original source position from the module source map', async () => {
      // Generated line n maps to original.ts line n + 10 (one segment at column 0 per line).
      const lines = [
        'globalThis.go = false;',
        'function spinHere() {',
        '  for (;;) {}',
        '}',
        'requestAnimationFrame(function frame() {',
        '  if (globalThis.go) spinHere();',
        '  requestAnimationFrame(frame);',
        '});',
      ];
      const map = {
        version: 3,
        sources: ['src/original.ts'],
        names: [],
        mappings: ['AAUA', ...lines.slice(1).map(() => 'AACA')].join(';'),
      };
      const body = `${lines.join('\n')}\n//# sourceMappingURL=data:application/json;base64,${Buffer.from(JSON.stringify(map)).toString('base64')}\n`;
      const url = server.app('mapped-stall', { '': PAGE, 'main.js': body });
      const { proc, dir } = await launch(url);
      const markers: RuntimeMarker[] = [];
      proc.onMarker((m) => markers.push(m));
      await advance(proc, dir, '5f');
      await evaluate(proc, '() => { globalThis.go = true; }');
      expect(
        await errorCode(
          advance(proc, dir, '5s', { wallBudgetMs: 1000, timeoutMs: 90_000 }),
        ),
      ).toBe('runtime_exited');
      const stall = markers.find((m) => m.kind === 'stalled');
      expect(stall).toBeDefined();
      // spinHere's loop is generated line 3: original line 13.
      expect(stall!.kind === 'stalled' && stall!.stack).toMatch(
        /spinHere \(.*original\.ts:13:\d+\)/,
      );
    }, 60_000);
  },
);
