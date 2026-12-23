/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { EventEmitter } from 'events';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { FileTracker } from '../src/managed-browser/file-tracker.js';
import {
  alreadyRunningLine,
  IdleStop,
  parseIdle,
  stopPhase,
} from '../src/managed-browser/idle-stop.js';
import {
  NodeSessionHost,
  nodeRoute,
  type NodeSessionHostOptions,
} from '../src/managed-browser/node-session-host.js';

let root: string;
beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'iwsdk-sync-'));
  writeFileSync(path.join(root, 'vite.config.ts'), 'export default {}');
  writeFileSync(path.join(root, 'package-lock.json'), '{}');
  mkdirSync(path.join(root, 'src'));
  writeFileSync(path.join(root, 'src/game.ts'), 'export const a = 1;');
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(root, { recursive: true, force: true });
});

type Payload = Record<string, any>;
/** A host over a fake NodeSession: `session_sync` reloads when `changed` is non-empty, like runtime-node's. */
function makeHost(extra: Partial<NodeSessionHostOptions> = {}) {
  const forwarded: Payload[] = [];
  let release: (() => void) | null = null;
  const session = {
    handle: async (req: Payload, io: { reply(p: Payload): void }) => {
      forwarded.push(req);
      if (req.method === 'clock_advance') {
        await new Promise<void>((resolve) => (release = resolve));
      }
      io.reply({
        id: req.id,
        result:
          req.method === 'session_sync'
            ? req.params.changed.length
              ? { reloaded: { because: req.params.because, page: 2 } }
              : {}
            : req.method === 'clock_status'
              ? { run: 1, codeChanged: ['/src/held.ts'] }
              : { ok: true },
      });
    },
    describe: () => ({ run: 1 }),
    close: async () => {},
  };
  const tracker = new FileTracker({
    root,
    mode: 'development',
    configFile: path.join(root, 'vite.config.ts'),
  });
  const invalidated: string[][] = [];
  const restarts = { calls: 0, works: false };
  const host: NodeSessionHost = new (NodeSessionHost as any)(
    session,
    {},
    {
      sync: {
        tracker,
        sessionId: 'gen-1',
        invalidate: (files: string[]) => {
          invalidated.push(files);
          return null;
        },
        restartServer: async () => {
          restarts.calls++;
          return restarts.works;
        },
        serverLog: () => ['error when starting dev server'],
      },
      ...extra,
    },
  );
  const ask = async (method: string, params: Payload = {}) => {
    const replies: Payload[] = [];
    await host.handle(
      { id: String(Math.random()), method, params },
      { reply: (p) => replies.push(p) },
    );
    return replies[0]!;
  };
  return {
    host,
    tracker,
    forwarded,
    invalidated,
    restarts,
    ask,
    finishAdvance: () => release?.(),
  };
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

describe('session_sync on the host', () => {
  test('is routed to the session', () => {
    expect(nodeRoute('session_sync')).toBe('session');
  });

  test('an edit: invalidate, forward {changed, because}, re-baseline after the reload', async () => {
    const h = makeHost();
    h.tracker.read(path.join(root, 'src/game.ts'));
    expect((await h.ask('session_sync')).result).toEqual({});
    writeFileSync(path.join(root, 'src/game.ts'), 'export const a = 22;');
    const reply = await h.ask('session_sync');
    expect(reply.result.reloaded.because).toEqual(['src/game.ts']);
    expect(h.invalidated).toEqual([['src/game.ts']]);
    expect(h.forwarded.at(-1)!.params).toEqual({
      changed: ['src/game.ts'],
      because: ['src/game.ts'],
    });
    expect((await h.ask('session_sync')).result).toEqual({});
  });

  test('reload_page carries changed too', async () => {
    const h = makeHost();
    h.tracker.read(path.join(root, 'src/game.ts'));
    writeFileSync(path.join(root, 'src/game.ts'), 'export const a = 3;');
    await h.ask('reload_page', { boot: 'ready' });
    expect(h.forwarded.at(-1)!.params).toEqual({
      boot: 'ready',
      changed: ['src/game.ts'],
      because: ['src/game.ts'],
    });
  });

  test('broken vite.config: restart, restart_failed after it fails, recovery after a fix', async () => {
    const h = makeHost();
    writeFileSync(path.join(root, 'vite.config.ts'), 'export default {');
    expect((await h.ask('session_sync')).result).toEqual({
      restart: 'config',
      because: ['vite.config.ts'],
      sessionId: 'gen-1',
    });
    // While the restart runs, every request is refused retryably.
    expect((await h.ask('clock_status')).error.data).toMatchObject({
      code: 'session_stopping',
      outcome: 'not_executed',
      retryable: true,
    });
    await tick();
    expect(h.restarts.calls).toBe(1);
    const failed = (await h.ask('session_sync')).error;
    expect(failed.data).toMatchObject({
      code: 'restart_failed',
      file: 'vite.config.ts',
      log: ['error when starting dev server'],
    });
    expect((await h.ask('session_sync')).error.data.code).toBe(
      'restart_failed',
    );
    expect(h.restarts.calls).toBe(1);
    expect(h.forwarded).toEqual([]);
    // Fixed (differently from the running config): restart again, and this time it works.
    writeFileSync(path.join(root, 'vite.config.ts'), 'export default { a: 1 }');
    h.restarts.works = true;
    expect((await h.ask('session_sync')).result.restart).toBe('config');
    await tick();
    expect(h.restarts.calls).toBe(2);
    expect(h.host.state).toBe('restarting');
  });

  test('a lockfile change answers dependencies and runs nothing', async () => {
    const h = makeHost({ startedBy: 'agent' });
    writeFileSync(path.join(root, 'package-lock.json'), '{"v":3}');
    expect((await h.ask('session_sync')).result).toEqual({
      restart: 'dependencies',
      because: ['package-lock.json'],
      sessionId: 'gen-1',
    });
    await tick();
    expect(h.restarts.calls).toBe(0);
    expect(h.host.state).toBe('running');
  });

  test("a lockfile change on a person's server: no restart, the edit still reloads, restartNeeded says how", async () => {
    const h = makeHost({ startedBy: 'foreground' });
    h.tracker.read(path.join(root, 'src/game.ts'));
    writeFileSync(path.join(root, 'package-lock.json'), '{"v":3}');
    writeFileSync(path.join(root, 'src/game.ts'), 'export const a = 5;');
    const reply = (await h.ask('session_sync')).result;
    expect(reply.restart).toBeUndefined();
    expect(reply.reloaded.because).toEqual(['src/game.ts']);
    expect(reply.restartNeeded.because).toEqual(['package-lock.json']);
    expect(reply.restartNeeded.message).toContain('npm run dev');
    expect(h.host.state).toBe('running');
    expect(h.restarts.calls).toBe(0);
  });

  test('clock_status adds idleStopAt, startedBy and codeChanged (tracker + held HMR)', async () => {
    const idle = new IdleStop(60_000, () => {});
    const h = makeHost({ activity: idle, startedBy: 'agent' });
    h.tracker.read(path.join(root, 'src/game.ts'));
    writeFileSync(path.join(root, 'src/game.ts'), 'export const a = 4;');
    const status = (await h.ask('clock_status')).result;
    expect(status).toMatchObject({
      run: 1,
      startedBy: 'agent',
      codeChanged: ['src/game.ts', 'src/held.ts'],
    });
    expect(Date.parse(status.idleStopAt)).toBeGreaterThan(Date.now());
    idle.dispose();
  });
});

describe('idle stop', () => {
  test('parses durations', () => {
    expect(parseIdle('15m')).toBe(900_000);
    expect(parseIdle('90s')).toBe(90_000);
    expect(parseIdle('1s')).toBe(1000);
    expect(parseIdle('never')).toBeNull();
    expect(parseIdle(undefined)).toBeNull();
  });

  test('racing a request: the stopping server answers session_stopping', async () => {
    vi.useFakeTimers();
    let h!: ReturnType<typeof makeHost>;
    const idle = new IdleStop(1000, () => (h.host.state = 'stopping'));
    h = makeHost({ activity: idle });
    vi.advanceTimersByTime(1000);
    expect(idle.stopping).toBe(true);
    expect((await h.ask('session_sync')).error.data).toMatchObject({
      code: 'session_stopping',
      retryable: true,
    });
    expect(h.forwarded).toEqual([]);
  });

  test('a long operation is not cut; the timer starts when it ends', async () => {
    vi.useFakeTimers();
    const onIdle = vi.fn();
    const idle = new IdleStop(5000, onIdle);
    const h = makeHost({ activity: idle });
    const advance = h.ask('clock_advance', { duration: '20s' });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(onIdle).not.toHaveBeenCalled();
    expect(idle.idleStopAt()).toBeNull();
    h.finishAdvance();
    await advance;
    await vi.advanceTimersByTimeAsync(4999);
    expect(onIdle).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  test('polling clock_status (and an idle clock_cancel) does not keep it alive', async () => {
    vi.useFakeTimers();
    const onIdle = vi.fn();
    const idle = new IdleStop(1000, onIdle);
    const h = makeHost({ activity: idle });
    for (let i = 0; i < 9; i++) {
      await vi.advanceTimersByTimeAsync(100);
      await h.ask(i % 3 ? 'clock_status' : 'clock_cancel');
    }
    await vi.advanceTimersByTimeAsync(100);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  test("a person's page keeps it alive; the Node runtime's own socket doesn't", () => {
    vi.useFakeTimers();
    const onIdle = vi.fn();
    const idle = new IdleStop(1000, onIdle);
    const person = new EventEmitter();
    idle.connection(new EventEmitter(), 'Mozilla/5.0 IWSDK-NodeRuntime/1');
    idle.connection(person, 'Mozilla/5.0 (X11; Linux x86_64) Chrome/140');
    vi.advanceTimersByTime(5000);
    expect(onIdle).not.toHaveBeenCalled();
    person.emit('close');
    vi.advanceTimersByTime(1000);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  test('never set: no timer', () => {
    const idle = new IdleStop(null, () => {});
    expect(idle.idleStopAt()).toBeNull();
  });

  test('the stopping phase writes last-session.json, clears records, exits 0 after the grace', async () => {
    const dir = path.join(root, '.iwsdk/runtime');
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      path.join(dir, 'launch.json'),
      JSON.stringify({ phase: 'running', logPath: '/tmp/iwsdk-dev.log' }),
    );
    writeFileSync(
      path.join(dir, 'owner.json'),
      JSON.stringify({ pid: process.pid }),
    );
    const steps: string[] = [];
    const exit = vi.fn();
    await stopPhase({
      root,
      ended: 'idle',
      run: 3,
      port: 8081,
      closeServer: async () => void steps.push('close'),
      unregister: async () => void steps.push('unregister'),
      graceMs: 20,
      exit,
    });
    expect(steps).toEqual(['close', 'unregister']);
    expect(
      JSON.parse(readFileSync(path.join(dir, 'last-session.json'), 'utf8')),
    ).toMatchObject({
      ended: 'idle',
      run: 3,
      port: 8081,
      serverLog: '/tmp/iwsdk-dev.log',
    });
    expect(existsSync(path.join(dir, 'launch.json'))).toBe(false);
    expect(existsSync(path.join(dir, 'owner.json'))).toBe(false);
    // Kept alive by a test timer: the unref'd exit timer fires.
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(exit).toHaveBeenCalledWith(0);
  });

  test('plain vite meets a live CLI session: one line; an unverifiable owner: none', () => {
    const dir = path.join(root, '.iwsdk/runtime');
    mkdirSync(dir, { recursive: true });
    const session = {
      pid: 4242,
      workspaceRoot: root,
      localUrl: 'https://localhost:8081/',
      startedBy: 'agent',
      idleMs: 900_000,
    };
    writeFileSync(path.join(dir, 'session.json'), JSON.stringify(session));
    const owner = { pid: 4242, workspaceRoot: root };
    expect(alreadyRunningLine(root, owner, () => true)).toBe(
      `IWSDK: ${path.basename(root)} is already running at https://localhost:8081/ (started by npx @iwsdk/dev; it stops itself after 15 min unused; npx @iwsdk/dev stop frees it)`,
    );
    expect(alreadyRunningLine(root, { ...owner, pid: 1 }, () => true)).toBe(
      null,
    );
    expect(alreadyRunningLine(root, owner, () => false)).toBe(null);
    writeFileSync(
      path.join(dir, 'session.json'),
      JSON.stringify({ ...session, startedBy: 'vite' }),
    );
    expect(alreadyRunningLine(root, owner, () => true)).toBe(null);
  });
});
