/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * NodeSession, CLI v2 (DESIGN §4.3, §4.4, §4.7, §4.10, §6.3): `session_sync`, the XR restore after a reload,
 * `xr_not_presenting`, `xr enter` post-processing, the v2 exit table and `stop.fired[]` error details.
 */
import { afterEach, describe, expect, it } from 'vitest';
import {
  evaluateHostCondition,
  parseHostCondition,
  startHostCondition,
} from '../src/child/host-conditions.js';
import type { JournalOperations } from '../src/index.js';
import {
  body,
  createSessionHarness,
  type FakeChild,
  segment,
  type SessionHarness,
} from './node-session-fakes.js';
import { OPERATIONS } from './operations-fixture.js';

let h: SessionHarness;
afterEach(async () => {
  await h?.session.close();
  h?.cleanup();
});

const code = (reply: Record<string, unknown>) =>
  (reply.error as { data?: { code?: string } } | undefined)?.data?.code;
const data = (reply: Record<string, unknown>) =>
  (reply.error as { data?: Record<string, unknown> }).data!;

/** The cli's `requiresPresenting` (CONTRACT), on a fake operations table. */
const XR_OPERATIONS: JournalOperations = [
  ...OPERATIONS,
  ...[
    ['look_at', 'look-at'],
    ['set_transform', 'set-transform'],
    ['animate_to', 'animate-to'],
    ['select', 'select'],
    ['set_select_value', 'set-select-value'],
    ['press_ui', 'press-ui'],
    ['run_sequence', 'run-sequence'],
    ['set_gamepad_state', 'set-gamepad-state'],
    ['set_hand_pose', 'set-hand-pose'],
    ['microgesture', 'microgesture'],
  ].map(([wsMethod, word]) => ({
    wsMethod: wsMethod!,
    cliPath: ['xr', word!],
    requiresPresenting: true,
  })),
  {
    wsMethod: 'get_transform',
    cliPath: ['xr', 'get-transform'],
    requiresPresenting: false,
  },
];

/** A child whose `xr enter` presents (with `mode` as its input mode) and whose `set-input-mode` applies. */
function xrCapable(child: FakeChild, mode = 'controller'): void {
  child.command = (method, params) => {
    if (method === 'accept_session') {
      child.xr = { presenting: true, inputMode: mode };
    } else if (method === 'set_input_mode') {
      child.xr = { ...child.xr, inputMode: String(params.mode) };
    }
    return { result: { success: true } };
  };
}

/** The page reports these XR facts (as a real child pushes them). */
function push(child: FakeChild, xr: FakeChild['xr']): void {
  child.xr = xr;
  child.emit('clockFacts', child.facts());
}

async function started(
  overrides: Parameters<typeof createSessionHarness>[0] = {},
): Promise<SessionHarness> {
  h = createSessionHarness({ operations: XR_OPERATIONS, ...overrides });
  await h.session.start();
  return h;
}

const methods = (child: FakeChild) =>
  child.delivered
    .filter((r) => r.method === 'pageCommand')
    .map((r) => (r.params as { method: string }).method);

describe('session_sync', () => {
  it('answers {} when the page is ready and nothing changed (no reload)', async () => {
    await started();
    const reply = await h.send('session_sync', { changed: [], because: [] });
    expect(reply.result).toEqual({});
    expect(h.children).toHaveLength(1);
  });

  it('reloads on a change: a journal comment (no reload_page line), what was lost, no XR when none was', async () => {
    await started();
    h.child().pendingInputs = [
      { input: 'in-7', command: 'select', appliedAtFrame: 40 },
    ];
    h.child().emit('clockFacts', h.child().facts());
    const reply = await h.send('session_sync', {
      changed: ['src/game.ts'],
      because: ['src/game.ts'],
    });
    expect(h.children).toHaveLength(2);
    expect(reply.result).toEqual({
      reloaded: {
        because: ['src/game.ts'],
        page: 2,
        readyFrame: 31,
        xr: null,
        inputMode: null,
        droppedInputs: ['in-7 xr select'],
        posesReset: false,
      },
    });
    const lines = body(h.journal());
    expect(lines).toContain('# session_sync: reloaded because src/game.ts');
    expect(lines.some((l) => l.includes("'reload'"))).toBe(false);
  });

  it('re-enters XR when the old page was presenting and restores its input mode', async () => {
    await started();
    push(h.child(), { presenting: true, inputMode: 'hand' });
    h.onLaunch = (child) => xrCapable(child, 'controller');
    const reply = await h.send('session_sync', {
      changed: ['src/drums.ts'],
      because: ['src/drums.ts'],
    });
    expect(reply.result).toMatchObject({
      reloaded: {
        page: 2,
        xr: 're-entered',
        inputMode: 'hand',
        posesReset: true,
      },
    });
    expect(methods(h.child())).toEqual(['accept_session', 'set_input_mode']);
    // Entering presented at once: no frames ran.
    expect(h.child().delivered.some((r) => r.method === 'clockAdvance')).toBe(
      false,
    );
  });

  it('reports a failed re-entry with its errors; the next XR input answers xr_not_presenting with them', async () => {
    await started();
    push(h.child(), { presenting: true, inputMode: 'controller' });
    h.onLaunch = (child) => {
      child.command = (method) => {
        if (method === 'accept_session') {
          child.emit('pageerror', {
            name: 'TypeError',
            message: 'boom',
            stack: 'TypeError: boom\n    at onStart (src/xr.ts:12:5)',
            kind: 'exception',
            realm: 'page',
            timestamp: 0,
          });
        }
        return { result: { success: true } };
      };
    };
    const reply = await h.send('session_sync', {
      changed: ['src/xr.ts'],
      because: ['src/xr.ts'],
    });
    const reloaded = (reply.result as { reloaded: Record<string, unknown> })
      .reloaded;
    expect(reloaded.xr).toBe('re-enter failed');
    expect(reloaded.xrErrors).toEqual([
      {
        name: 'TypeError',
        message: 'boom',
        stack: 'TypeError: boom\n    at onStart (src/xr.ts:12:5)',
        at: 'src/xr.ts:12:5',
      },
    ]);
    // It ran frames (capped at 2 s) waiting for the session.
    const advance = h
      .child()
      .delivered.find((r) => r.method === 'clockAdvance');
    expect(advance?.params).toMatchObject({
      length: { text: '2s' },
      until: ['xr presenting'],
    });
    const select = await h.send('select', { device: 'controller-right' });
    expect(code(select)).toBe('xr_not_presenting');
    expect(data(select)).toMatchObject({
      outcome: 'not_executed',
      details: { xrErrors: [{ name: 'TypeError', message: 'boom' }] },
    });
  });

  it('says "not re-entered" with the refusal when the reloaded app offers no session', async () => {
    await started();
    push(h.child(), { presenting: true, inputMode: 'controller' });
    h.onLaunch = (child) => {
      child.command = () => ({
        error: { code: -32000, message: 'No session has been offered' },
      });
    };
    const reply = await h.send('session_sync', {
      changed: ['src/a.ts'],
      because: ['src/a.ts'],
    });
    expect(reply.result).toMatchObject({
      reloaded: {
        xr: 'not re-entered',
        xrReason: 'No session has been offered',
      },
    });
  });

  it('says what the app threw while a page loaded that got ready all the same', async () => {
    await started();
    const error = { frame: 0, realm: 'page', name: 'Error', message: 'bad' };
    h.boots.push(segment({ errors: [{ ...error, stack: 'Error: bad' }] }));
    const sync = async () =>
      (
        (
          await h.send('session_sync', {
            changed: ['src/main.ts'],
            because: ['src/main.ts'],
          })
        ).result as { reloaded: Record<string, unknown> }
      ).reloaded;
    expect(await sync()).toMatchObject({
      loadErrors: [{ message: 'bad' }],
      loadReport: expect.stringMatching(/advance-0\.json$/),
    });
    expect(await sync()).not.toHaveProperty('loadErrors');
  });

  it('answers clock_app_not_ready with the new page errors when it does not become ready', async () => {
    await started();
    const error = {
      frame: 3,
      realm: 'page',
      name: 'SyntaxError',
      message: 'bad',
      stack: 'SyntaxError: bad\n    at src/main.ts:1:1',
    };
    h.boots.push(segment({ ready: false, errors: [error] }));
    const reply = await h.send('session_sync', {
      changed: ['src/main.ts'],
      because: ['src/main.ts'],
    });
    expect(code(reply)).toBe('clock_app_not_ready');
    expect(data(reply).details).toEqual({ errors: [error] });
    // The page is not ready: the next sync reloads although nothing changed (a fix the broken page never loaded).
    const again = await h.send('session_sync', { changed: [], because: [] });
    expect(h.children).toHaveLength(3);
    expect(again.result).toMatchObject({
      reloaded: { because: ['the page was not ready'], page: 3 },
    });
  });

  it('is accepted while there is no page, and reloads', async () => {
    await started();
    h.launchError = () =>
      Object.assign(new Error('stalled'), {
        stall: { stack: 'at loop (src/main.ts:3:1)' },
      });
    await h.send('reload_page', {});
    expect(h.session.describe().state).toBe('no_page');
    h.launchError = undefined;
    const reply = await h.send('session_sync', { changed: [], because: [] });
    expect(reply.result).toMatchObject({ reloaded: { xr: null } });
    expect(h.session.describe().state).toBe('running');
  });
});

describe('reload_page', () => {
  it('restores XR like a sync and echoes changedFiles', async () => {
    await started();
    push(h.child(), { presenting: true, inputMode: 'controller' });
    h.onLaunch = (child) => xrCapable(child);
    const reply = await h.send('reload_page', { changed: ['src/x.ts'] });
    expect(reply.result).toMatchObject({
      reloaded: { xr: 're-entered', page: 2 },
      changedFiles: ['src/x.ts'],
      commandReady: true,
    });
    expect(body(h.journal())).toContain(`iwsdk 'browser' 'reload'`);
  });

  it('does not re-enter XR with --boot none', async () => {
    await started();
    push(h.child(), { presenting: true, inputMode: 'controller' });
    const reply = await h.send('reload_page', { boot: 'none' });
    expect(reply.result).toMatchObject({
      reloaded: { xr: 'not re-entered' },
      changedFiles: [],
    });
    expect(methods(h.child())).toEqual([]);
  });
});

describe('xr_not_presenting', () => {
  const cases: Array<[string, Record<string, unknown>, boolean]> = [
    // IWER refuses every pose write without a session, the headset's too.
    ['look_at', { device: 'headset' }, true],
    ['look_at', { device: 'controller-left' }, true],
    ['set_transform', { device: 'headset' }, true],
    ['set_transform', { device: 'hand-right' }, true],
    ['animate_to', { device: 'controller-right' }, true],
    ['select', {}, true],
    ['set_select_value', {}, true],
    ['press_ui', {}, true],
    ['run_sequence', {}, true],
    ['set_gamepad_state', {}, true],
    ['set_hand_pose', {}, true],
    ['microgesture', {}, true],
    ['get_transform', {}, false],
    ['ecs_set_component', {}, false],
  ];
  it.each(cases)('%s %j refused: %s', async (method, params, refused) => {
    await started();
    const reply = await h.send(method, params);
    if (refused) {
      expect(code(reply)).toBe('xr_not_presenting');
      expect(data(reply).outcome).toBe('not_executed');
      expect(methods(h.child())).toEqual([]);
      expect(data(reply).details).toEqual(
        method === 'press_ui' ? { was: 'press_ui_not_presenting' } : {},
      );
    } else {
      expect(code(reply)).toBeUndefined();
    }
  });

  it('forwards XR inputs once the page presents', async () => {
    await started();
    push(h.child(), { presenting: true, inputMode: 'controller' });
    const reply = await h.send('select', {});
    expect(reply.result).toEqual({});
    expect(methods(h.child())).toEqual(['select']);
  });
});

describe('xr enter', () => {
  it('answers presenting at once when the request presents (no frames)', async () => {
    await started();
    xrCapable(h.child());
    const reply = await h.send('accept_session', {});
    expect(reply.result).toEqual({ success: true, presenting: true });
    expect(h.child().delivered.some((r) => r.method === 'clockAdvance')).toBe(
      false,
    );
  });

  it('answers alreadyPresenting without forwarding when the page presents', async () => {
    await started();
    push(h.child(), { presenting: true, inputMode: 'controller' });
    const reply = await h.send('accept_session', {});
    expect(reply.result).toEqual({
      success: true,
      presenting: true,
      alreadyPresenting: true,
    });
    expect(methods(h.child())).toEqual([]);
  });

  it('runs frames (at most 2 s) when the session is not presenting after the request', async () => {
    await started();
    const child = h.child();
    child.advance = (request) => {
      child.xr = { presenting: true, inputMode: 'controller' };
      expect(request.length.text).toBe('2s');
      return segment({
        from: { frame: child.frame, timeMs: child.timeMs },
        to: { frame: child.frame + 2, timeMs: child.timeMs + 33.3 },
      });
    };
    const reply = await h.send('accept_session', {});
    expect(reply.result).toEqual({
      success: true,
      presenting: true,
      frames: 2,
    });
  });

  it('passes the page refusal through', async () => {
    await started();
    h.child().command = () => ({
      error: { code: -32000, message: 'No session has been offered' },
    });
    const reply = await h.send('accept_session', {});
    expect((reply.error as { message: string }).message).toBe(
      'No session has been offered',
    );
  });
});

describe('exit table and report', () => {
  const thrown = {
    frame: 91,
    realm: 'page',
    name: 'TypeError',
    message: 'x is undefined',
    stack:
      'TypeError: x is undefined\n    at update (src/game.ts:40:7)\n    at tick (src/loop.ts:2:1)',
    at: 'src/game.ts:40:7', // agent-session's firstLocation
  };

  it('v2: an uncaught error in the advance exits 5 (report, journal, data.exit agree); duration exits 0', async () => {
    await started({ exitTable: 'v2' });
    const child = h.child();
    child.advance = () =>
      segment({
        from: { frame: 31, timeMs: 516.7 },
        to: { frame: 91, timeMs: 1516.7 },
        stop: { reason: 'duration', frame: 91 },
        errors: [thrown],
      });
    const failed = await h.send('clock_advance', {
      length: '1s',
      until: ['Pad.lit == true on #1'],
    });
    expect((failed.result as { exit: number }).exit).toBe(5);
    expect(body(h.journal()).at(-1)).toMatch(/^# => \{"exit":5,/);
    child.advance = () =>
      segment({
        from: { frame: 91, timeMs: 1516.7 },
        to: { frame: 151, timeMs: 2516.7 },
        stop: { reason: 'duration', frame: 151 },
      });
    const ran = await h.send('clock_advance', {
      length: '1s',
      until: ['Pad.lit == true on #1'],
    });
    expect((ran.result as { exit: number }).exit).toBe(0);
  });

  it('classic stays: a duration with an unmet --until exits 2', async () => {
    await started();
    h.child().advance = () => segment({ stop: { reason: 'duration' } });
    const reply = await h.send('clock_advance', {
      length: '1s',
      until: ['Pad.lit == true on #1'],
    });
    expect((reply.result as { exit: number }).exit).toBe(2);
  });

  it('stop.fired[] for an error condition carries the message and first location', async () => {
    await started();
    h.child().advance = () =>
      segment({
        to: { frame: 91, timeMs: 1516.7 },
        stop: {
          reason: 'condition',
          frame: 91,
          errorFired: true,
          fired: [{ until: 0, condition: 'error', entities: [] }],
        },
        errors: [thrown],
      });
    const reply = await h.send('clock_advance', {
      length: '2s',
      until: ['error'],
    });
    const report = reply.result as {
      exit: number;
      stop: { fired: unknown[] };
    };
    expect(report.exit).toBe(5);
    expect(report.stop.fired).toEqual([
      {
        until: 0,
        condition: 'error',
        entities: [],
        message: 'TypeError: x is undefined',
        at: 'src/game.ts:40:7',
      },
    ]);
  });

  it('reports audio starts, capped like errors', async () => {
    await started();
    const audio = Array.from({ length: 60 }, (_, i) => ({
      frame: 40 + i,
      timeMs: 650 + i,
      node: 'AudioBufferSourceNode',
      contextTime: i / 10,
    }));
    h.child().advance = () => segment({ audio });
    const reply = await h.send('clock_advance', { length: '1s' });
    const report = reply.result as { audio: unknown[] };
    expect(report.audio).toHaveLength(50);
    expect(report.audio[0]).toEqual(audio[0]);
  });

  it('status carries the facts clock_status needs', async () => {
    await started();
    push(h.child(), { presenting: true, inputMode: 'hand' });
    expect(h.session.status()).toMatchObject({
      run: 1,
      page: 1,
      frame: 31,
      ready: true,
      xr: { presenting: true, inputMode: 'hand' },
      pendingInputs: [],
      advance: null,
    });
  });
});

describe('audio started (host condition)', () => {
  const facts = (audioStarts: number) => ({
    frame: 1,
    timeMs: 16.7,
    ready: true,
    quiet: true,
    inputsDone: [],
    pendingInputs: [],
    audioStarts,
    errors: [],
    logs: [],
  });
  it('is host-evaluable, an event (never true at start), true in a frame a source started', () => {
    const c = parseHostCondition('audio started', 0, null, 1000 / 60)!;
    expect(c).not.toBeNull();
    startHostCondition(c, facts(1));
    expect(c.trueAtStart).toBe(false);
    expect(evaluateHostCondition(c, facts(0))).toBe(false);
    expect(evaluateHostCondition(c, facts(2))).toBe(true);
    expect(
      parseHostCondition('audio started && ready', 0, null, 16),
    ).not.toBeNull();
    // `for` on an event is the page evaluator's error to report.
    expect(parseHostCondition('audio started for 1s', 0, null, 16)).toBeNull();
  });
});
