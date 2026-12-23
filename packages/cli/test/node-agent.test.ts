/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawn } from 'child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import { mkdtemp, rm } from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { nextLine } from '../src/envelope.js';
import { runCli } from '../src/index.js';
import {
  ensureSession,
  phase,
  runWithSession,
  sessionDeps,
  type CommandContext,
} from '../src/node-agent.js';
import {
  claimLaunchMetadata,
  clearLaunchMetadata,
  getRuntimeSessionFilePath,
} from '../src/runtime-state.js';
import { RuntimeCommandExecutionError } from '../src/runtime-transport.js';
import { registerRuntimeSession } from './runtime-session-fixture.js';

let root: string;
const realDeps = { ...sessionDeps };
const io = () => {
  let out = '';
  let err = '';
  return {
    io: {
      stdout: { write: (c: string) => ((out += c), true) },
      stderr: { write: (c: string) => ((err += c), true) },
      cwd: root,
    } as any,
    out: () => out,
    err: () => err,
  };
};
const ready = (sessionId: string, startedBy = 'agent') =>
  registerRuntimeSession({
    sessionId,
    startedBy,
    workspaceRoot: root,
    pid: process.pid,
    port: 1,
    localUrl: 'https://localhost:8081/',
    browser: {
      status: 'connected',
      connected: true,
      commandReady: true,
      lastTransitionAt: '',
      clock: { mode: 'agent', state: 'ready' },
    } as any,
  });
const refusal = (code: string, outcome = 'not_executed') =>
  new RuntimeCommandExecutionError(code, { details: { code, outcome } });

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'iwsdk-node-agent-'));
  const pkg = {
    name: 'app',
    devDependencies: {
      '@iwsdk/dev': '1',
      '@iwsdk/vite-plugin-dev': '1',
      vite: '7',
    },
  };
  writeFileSync(path.join(root, 'package.json'), JSON.stringify(pkg));
  writeFileSync(path.join(root, 'iwsdk.config.json'), '{}');
  for (const name of ['vite', '@iwsdk/vite-plugin-dev']) {
    mkdirSync(path.join(root, 'node_modules', name, 'bin'), {
      recursive: true,
    });
    writeFileSync(path.join(root, 'node_modules', name, 'package.json'), '{}');
  }
});
afterEach(async () => {
  Object.assign(sessionDeps, realDeps);
  await rm(root, { recursive: true, force: true });
});

/** Replaces the app's Vite with a small Node script (same spawn options: detached, env, log fds). */
const fakeVite = (code: string) => {
  sessionDeps.spawn = (_command, _args, options) =>
    spawn(process.execPath, ['-e', code], options);
};

describe('ensureSession (DESIGN §4.2)', () => {
  test('a startup timeout terminates the Vite process before returning', async () => {
    let vite: ReturnType<typeof spawn> | undefined;
    sessionDeps.spawn = (_command, _args, options) => {
      vite = spawn(
        process.execPath,
        ['-e', 'setInterval(() => {}, 1000)'],
        options,
      );
      return vite;
    };
    try {
      await expect(
        ensureSession(root, { ...io(), timeoutMs: 350 }),
      ).rejects.toMatchObject({
        code: 'start_failed',
        details: { reason: 'timeout' },
      });
      expect(vite?.pid).toBeDefined();
      expect(vite?.exitCode != null || vite?.signalCode != null).toBe(true);
    } finally {
      if (vite && vite.exitCode == null && vite.signalCode == null) {
        vite.kill();
      }
    }
  }, 15000);

  test('a failed start: the winner and the loser both answer start_failed within seconds, with the log', async () => {
    fakeVite(
      "console.error('Error: vite.config.ts is broken'); setTimeout(() => process.exit(1), 300)",
    );
    const t0 = Date.now();
    const results = await Promise.allSettled(
      [ensureSession(root, io()), ensureSession(root, io())].map((p) => p),
    );
    expect(Date.now() - t0).toBeLessThan(5000);
    for (const r of results) {
      expect(r.status).toBe('rejected');
      const e = (r as PromiseRejectedResult).reason;
      expect(e.code).toBe('start_failed');
      expect(e.details.reason).toBe('exited');
      expect(e.details.log.join('\n')).toContain('vite.config.ts is broken');
    }
  });

  test('a failed start names the error line, not a stack frame; a busy port is named with its own next', async () => {
    fakeVite(
      "console.error('error when starting dev server:\\nError: Port 8081 is already in use\\n    at Server.onError (vite.js:1:1)\\n    at emitErrorNT (node:net:1976:8)'); setTimeout(() => process.exit(1), 100)",
    );
    const busy = await ensureSession(root, io()).catch((e) => e);
    expect(busy).toMatchObject({
      code: 'start_failed',
      details: { reason: 'port_busy', port: 8081 },
    });
    expect(busy.message).toContain('Port 8081 is in use');
    expect(busy.next[0]).toBe('lsof -nP -iTCP:8081 -sTCP:LISTEN');
    expect(busy.next.join(' ')).not.toContain('npm install');
    fakeVite(
      "console.error('Error: something broke\\n    at x (y.js:1:1)'); setTimeout(() => process.exit(1), 100)",
    );
    const other = await ensureSession(root, io()).catch((e) => e);
    expect(other.message).toContain('Server error: Error: something broke');
    expect(other.next[0]).toMatch(/^tail -n 40 .*dev-\d+\.log$/);
  });

  test('a start: the spawned server gets the session env, the last port, and the event says started', async () => {
    mkdirSync(path.join(root, '.iwsdk', 'runtime'), { recursive: true });
    writeFileSync(
      path.join(root, '.iwsdk', 'runtime', 'last-session.json'),
      JSON.stringify({ ended: 'idle', at: '2026-12-08T14:32:10Z', port: 8099 }),
    );
    const sessionFile = getRuntimeSessionFilePath(root);
    fakeVite(`
      const fs = require('fs');
      const e = process.env;
      fs.writeFileSync(${JSON.stringify(path.join(root, 'env.json'))}, JSON.stringify({ idle: e.IWSDK_DEV_IDLE, by: e.IWSDK_DEV_STARTED_BY, port: e.IWSDK_DEV_PORT, profile: e.IWSDK_CLI_PROFILE, seed: e.IWSDK_DEV_SEED, clock: e.IWSDK_DEV_CLOCK }));
      fs.writeFileSync(${JSON.stringify(sessionFile)}, JSON.stringify({ schemaVersion: 2, sessionId: 's1', workspaceRoot: ${JSON.stringify(root)}, pid: process.pid, port: 8099, localUrl: 'https://localhost:8099/', networkUrls: [],
        browser: { status: 'connected', connected: true, commandReady: true, clock: { mode: 'agent', state: 'ready', startup: { ready: true, to: { frame: 12 }, capture: { files: ['/x/f000012.png'] } } } } }));
      setInterval(() => {}, 1000);`);
    const ensured = await ensureSession(root, { ...io(), start: { seed: 7 } });
    try {
      expect(ensured.event).toMatchObject({
        event: 'started',
        readyFrame: 12,
        startupImage: '/x/f000012.png',
        previous: { ended: 'idle' },
      });
      expect(
        JSON.parse(readFileSync(path.join(root, 'env.json'), 'utf8')),
      ).toEqual({
        idle: '15m',
        by: 'agent',
        port: '8099',
        profile: 'full',
        seed: '7',
        clock: 'agent',
      });
      // Attaching to the running session starts nothing.
      expect((await ensureSession(root, io())).event).toBeUndefined();
    } finally {
      ensured.child!.kill('SIGKILL');
    }
  });

  const WINGET =
    'winget install --id Microsoft.VCRedist.2015+.x64 -e --accept-package-agreements --accept-source-agreements';
  const DOWNLOAD = `powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing https://aka.ms/vs/17/release/vc_redist.x64.exe -OutFile vc_redist.x64.exe -ErrorAction Stop; exit (Start-Process -Wait -PassThru -FilePath .\\vc_redist.x64.exe -ArgumentList '/install /quiet /norestart').ExitCode } catch { throw }"`;
  /** What the dev server publishes when @iwer/native-node throws vc_runtime_missing (no agent clock: no runtime). */
  const vcMissing = {
    status: 'launch_failed',
    connected: false,
    commandReady: false,
    lastTransitionAt: '',
    lastError: {
      cause: 'runtime_unavailable',
      message:
        'The Node runtime cannot run here: @iwer/native-node cannot load on this Windows host: the Microsoft Visual C++ Redistributable (x64) is not installed (C:\\app\\iwn_native.node needs VCRUNTIME140.dll, VCRUNTIME140_1.dll). …',
      at: '',
      reason: 'vc_runtime_missing',
      details: {
        missingDlls: ['VCRUNTIME140.dll', 'VCRUNTIME140_1.dll'],
        addonPath: 'C:\\app\\iwn_native.node',
        install: {
          winget: WINGET,
          download: DOWNLOAD,
          url: 'https://aka.ms/vs/17/release/vc_redist.x64.exe',
          needsAdmin: true,
        },
      },
    },
  };

  test('vc_runtime_missing: runtime_unavailable with the install commands, the approval note and the same command again; the server it started is stopped', async () => {
    const sessionFile = getRuntimeSessionFilePath(root);
    fakeVite(`
      require('fs').writeFileSync(${JSON.stringify(sessionFile)}, JSON.stringify({ schemaVersion: 2, sessionId: 's1', startedBy: 'agent', workspaceRoot: ${JSON.stringify(root)}, pid: process.pid, port: 8099, localUrl: 'https://localhost:8099/', networkUrls: [],
        browser: ${JSON.stringify(vcMissing)} }));
      setInterval(() => {}, 1000);`);
    const terminated: string[] = [];
    sessionDeps.terminate = async (r) => {
      terminated.push(r);
      await rm(sessionFile, { force: true });
    };
    const t0 = Date.now();
    const e = await ensureSession(root, {
      ...io(),
      argv: ['clock', 'advance', '3s'],
    }).catch((error) => error);
    expect(Date.now() - t0).toBeLessThan(5000);
    expect(e).toMatchObject({
      code: 'runtime_unavailable',
      details: {
        reason: 'vc_runtime_missing',
        missingDlls: ['VCRUNTIME140.dll', 'VCRUNTIME140_1.dll'],
        needsAdmin: true,
        stopped: true,
      },
    });
    expect(e.next).toEqual([
      WINGET,
      DOWNLOAD,
      nextLine(root, ['clock', 'advance', '3s']),
    ]);
    expect(e.message).toBe(
      "The Node runtime cannot run on this Windows host: the Microsoft Visual C++ Redistributable (x64) is not installed (missing VCRUNTIME140.dll, VCRUNTIME140_1.dll). Install it with the first command in next (if winget is not found, the second downloads Microsoft's installer and runs it). It installs for the whole machine, so Windows shows an administrator (UAC) prompt that the person at this machine must approve: tell them before you run it, and if it fails or is declined, ask them to install it; do not retry. Then run the same command again (this session was stopped; nothing else needs restarting).",
    );
    expect(terminated).toEqual([root]);
  });

  test('an outdated runtime asks for an update and names the DLL', async () => {
    const browser = structuredClone(vcMissing);
    Object.assign(browser.lastError.details, {
      missingDlls: [],
      outdatedDlls: ['MSVCP140.dll'],
    });
    await registerRuntimeSession({
      sessionId: 'old',
      startedBy: 'foreground',
      workspaceRoot: root,
      pid: process.pid,
      port: 1,
      localUrl: 'https://localhost:8081/',
      browser: browser as any,
    });
    const e = await ensureSession(root, io()).catch((error) => error);
    expect(e.details.outdatedDlls).toEqual(['MSVCP140.dll']);
    expect(e.message).toContain('too old (MSVCP140.dll). Update it');
    expect(e.next).toEqual([WINGET, DOWNLOAD]);
  });

  test('a session it could not stop: the answer says why', async () => {
    await registerRuntimeSession({
      sessionId: 'mine',
      startedBy: 'agent',
      workspaceRoot: root,
      pid: process.pid,
      port: 1,
      localUrl: 'https://localhost:8081/',
      browser: vcMissing as any,
    });
    sessionDeps.terminate = async () => {
      throw new Error('its owner could not be verified');
    };
    const e = await ensureSession(root, io()).catch((error) => error);
    expect(e.details).toMatchObject({
      stopped: false,
      stopError: 'its owner could not be verified',
    });
  });

  test("runtime_unavailable on a person's session: not stopped, says to restart their dev server; any other reason keeps its message", async () => {
    await registerRuntimeSession({
      sessionId: 'p',
      startedBy: 'foreground',
      workspaceRoot: root,
      pid: process.pid,
      port: 1,
      localUrl: 'https://localhost:8081/',
      browser: vcMissing as any,
    });
    sessionDeps.terminate = async () => {
      throw new Error('must not stop a person’s session');
    };
    const e = await ensureSession(root, io()).catch((error) => error);
    expect(e.code).toBe('runtime_unavailable');
    expect(e.details.stopped).toBe(false);
    expect(e.next).toEqual([WINGET, DOWNLOAD]);
    expect(e.message).toMatch(
      /Then restart the dev server a person started here \(npm run dev\), or ask them to\.$/,
    );
    // Not the clock mismatch a runtime-less server used to read as.
    expect(e.message).not.toContain('real-time');

    await registerRuntimeSession({
      sessionId: 'q',
      startedBy: 'agent',
      workspaceRoot: root,
      pid: process.pid,
      port: 1,
      localUrl: 'https://localhost:8081/',
      browser: {
        ...vcMissing,
        lastError: {
          cause: 'runtime_unavailable',
          message:
            'The Node runtime cannot run here: @iwer/angle-linux-x64 is not installed.',
          at: '',
        },
      } as any,
    });
    sessionDeps.terminate = async () => {};
    const other = await ensureSession(root, io()).catch((error) => error);
    expect(other).toMatchObject({
      code: 'runtime_unavailable',
      message:
        'The Node runtime cannot run here: @iwer/angle-linux-x64 is not installed. Then run the same command again (this session was stopped; nothing else needs restarting).',
      details: { stopped: true },
    });
    expect(other.next).toBeUndefined();
  });

  test('requirements before a spawn: an app of @iwsdk/cli 1.x, missing dependencies', async () => {
    writeFileSync(
      path.join(root, 'package.json'),
      JSON.stringify({ devDependencies: { '@iwsdk/cli': '1' } }),
    );
    await expect(ensureSession(root, io())).rejects.toMatchObject({
      code: 'start_failed',
      details: { reason: 'cli_1x_app' },
    });
    // Attaching to a running server (test servers started by @iwsdk/cli) needs none.
    await ready('s');
    await expect(ensureSession(root, io())).resolves.toBeTruthy();
    await rm(getRuntimeSessionFilePath(root));
    writeFileSync(
      path.join(root, 'package.json'),
      JSON.stringify({ devDependencies: { '@iwsdk/dev': '1' } }),
    );
    await rm(path.join(root, 'node_modules', 'vite'), { recursive: true });
    await expect(ensureSession(root, io())).rejects.toMatchObject({
      code: 'deps_not_installed',
    });
  });
});

describe('sync, reconnect and busy rules (DESIGN §4.8, §4.9, §6.2)', () => {
  const context = (): CommandContext => ({
    root,
    argv: ['ecs', 'find'],
    io: io().io,
    info: {},
    notes: [],
    busyCapMs: 30_000,
  });
  const fakeSend = (handler: (method: string, port: number) => unknown) => {
    sessionDeps.sleep = async () => {};
    sessionDeps.send = (async (o: {
      method: string;
      runtimeSession: { sessionId: string };
    }) => {
      const r = await handler(o.method, 0);
      return { result: r };
    }) as any;
  };

  test('session_stopping before the operation ran: a new session, resent once', async () => {
    await ready('old');
    let ops = 0;
    fakeSend(async (method) => {
      if (method !== 'op') {
        return {};
      }
      if (++ops === 1) {
        await ready('new');
        throw refusal('session_stopping');
      }
      return { answered: true };
    });
    const ctx = context();
    await expect(
      runWithSession(ctx, true, () =>
        sessionDeps.send({ method: 'op' } as any).then((r) => r.result),
      ),
    ).resolves.toEqual({ answered: true });
    expect(ops).toBe(2);
    expect(ctx.session!.sessionId).toBe('new');
  });

  test('an operation that may have run is never resent; session_stopping twice is the answer', async () => {
    await ready('s');
    let ops = 0;
    fakeSend((method) => {
      if (method === 'op' && ++ops) {
        throw refusal('runtime_error', 'outcome_unknown');
      }
      return {};
    });
    await expect(
      runWithSession(context(), true, () =>
        sessionDeps.send({ method: 'op' } as any),
      ),
    ).rejects.toThrow();
    expect(ops).toBe(1);
  });

  test('a config restart waits for a different sessionId and syncs again; a second restart is restart_failed', async () => {
    await ready('gen1');
    let syncs = 0;
    fakeSend(async (method) => {
      if (method !== 'session_sync') {
        return {};
      }
      syncs++;
      if (syncs === 1) {
        setTimeout(() => void ready('gen2'), 20);
        return {
          restart: 'config',
          because: ['vite.config.ts'],
          sessionId: 'gen1',
        };
      }
      return {};
    });
    const ctx = context();
    await runWithSession(ctx, true, async () => 'ran');
    expect(ctx.session!.sessionId).toBe('gen2');
    expect(ctx.info).toMatchObject({
      event: 'restarted',
      because: ['vite.config.ts'],
    });
    expect(syncs).toBe(2);

    fakeSend((method) =>
      method === 'session_sync'
        ? { restart: 'config', because: ['x'], sessionId: 'other' }
        : {},
    );
    await expect(
      runWithSession(context(), true, async () => 'ran'),
    ).rejects.toMatchObject({ code: 'restart_failed' });
  });

  test('a dependency change: the new server keeps the options the session was started with', async () => {
    const sessionFile = getRuntimeSessionFilePath(root);
    const seeds = path.join(root, 'seeds.txt');
    fakeVite(`
      const fs = require('fs');
      fs.appendFileSync(${JSON.stringify(seeds)}, [process.env.IWSDK_DEV_SEED, process.env.IWSDK_DEV_SCREENSHOT_WIDTH, process.env.IWSDK_DEV_BOOT].join() + '\\n');
      fs.writeFileSync(${JSON.stringify(sessionFile)}, JSON.stringify({ schemaVersion: 2, sessionId: 's' + process.pid, startedBy: 'agent', workspaceRoot: ${JSON.stringify(root)}, pid: process.pid, port: 8099, localUrl: 'https://localhost:8099/', networkUrls: [],
        browser: { status: 'connected', connected: true, commandReady: true, clock: { mode: 'agent', state: 'ready', startup: { ready: true, to: { frame: 12 }, capture: { files: [] } } } } }));
      setInterval(() => {}, 1000);`);
    const pids: number[] = [];
    const spawnVite = sessionDeps.spawn;
    sessionDeps.spawn = (...args) => {
      const child = spawnVite(...args);
      pids.push(child.pid!);
      return child;
    };
    sessionDeps.terminate = async (r) => {
      process.kill(pids[0]!, 'SIGKILL');
      await rm(sessionFile, { force: true });
      await clearLaunchMetadata(r);
    };
    try {
      await ensureSession(root, {
        ...io(),
        start: { seed: 42, size: '1024x768', boot: 'none' },
      });
      let syncs = 0;
      const sleep = sessionDeps.sleep;
      fakeSend((method) =>
        method === 'session_sync' && ++syncs === 1
          ? { restart: 'dependencies', because: ['package-lock.json'] }
          : {},
      );
      sessionDeps.sleep = sleep;
      const ctx = context();
      await runWithSession(ctx, true, async () => 'ran');
      expect(ctx.info).toMatchObject({ restart: 'dependencies' });
      expect(readFileSync(seeds, 'utf8')).toBe('42,1024,none\n42,1024,none\n');
    } finally {
      for (const pid of pids.slice(1)) {
        process.kill(pid, 'SIGKILL');
      }
    }
  });

  test('a failed config restart (the old server stays, same sessionId): restart_failed within seconds, not a timeout', async () => {
    await ready('gen1');
    let syncs = 0;
    fakeSend((method) => {
      if (method !== 'session_sync') {
        return {};
      }
      if (++syncs === 1) {
        return {
          restart: 'config',
          because: ['vite.config.ts'],
          sessionId: 'gen1',
        };
      }
      throw refusal('restart_failed');
    });
    sessionDeps.sleep = realDeps.sleep;
    const t0 = Date.now();
    await expect(
      runWithSession(context(), true, async () => 'ran'),
    ).rejects.toMatchObject({ details: { code: 'restart_failed' } });
    expect(Date.now() - t0).toBeLessThan(5000);
    expect(syncs).toBe(2);
  });

  test('a busy session: wait, report waitedMs; past the cap, clock_busy is the answer', async () => {
    await ready('s');
    let calls = 0;
    fakeSend((method) => {
      if (method === 'op' && ++calls < 3) {
        throw refusal('clock_busy');
      }
      return { reloaded: method === 'session_sync' ? undefined : undefined };
    });
    const ctx = context();
    await runWithSession(ctx, true, () =>
      sessionDeps.send({ method: 'op' } as any),
    );
    expect(calls).toBe(3);
    expect(ctx.info.waitedMs).toBeGreaterThanOrEqual(0);
    const capped = { ...context(), busyCapMs: 0 };
    fakeSend(() => {
      throw refusal('clock_busy');
    });
    await expect(
      runWithSession(capped, false, () =>
        sessionDeps.send({ method: 'op' } as any),
      ),
    ).rejects.toMatchObject({ details: { code: 'clock_busy' } });
  });

  test('a reload during the sync becomes the session event', async () => {
    await ready('s');
    fakeSend((method) =>
      method === 'session_sync'
        ? {
            reloaded: {
              because: ['src/game.ts'],
              page: 2,
              xr: 're-entered',
              droppedInputs: [],
            },
          }
        : {},
    );
    const ctx = context();
    await runWithSession(ctx, true, async () => 'ran');
    expect(ctx.info).toMatchObject({
      event: 'reloaded',
      because: ['src/game.ts'],
      xr: 're-entered',
    });
  });
});

describe('profiles (both ways)', () => {
  const run = async (argv: string[], profile?: 'node-agent') => {
    const c = io();
    const exit = await runCli(argv, {
      ...c.io,
      ...(profile ? { bin: 'npx @iwsdk/dev', profile } : {}),
    });
    return { exit, out: c.out(), err: c.err() };
  };

  test('@iwsdk/cli 1.x: no session start, today’s messages and shapes', async () => {
    const xr = await run(['xr', 'status']);
    expect(xr.exit).toBe(1);
    expect(JSON.parse(xr.err).error.message).toContain(
      'Start the dev server with "iwsdk dev up"',
    );
    const status = await run(['status']);
    expect(JSON.parse(status.out)).toMatchObject({
      ok: true,
      data: { workspaceRoot: expect.any(String) },
    });
    expect(JSON.parse(status.out).summary).toBeUndefined();
  });

  test('@iwsdk/cli 1.x dev up as the loser of a launch whose winner died: answers at once, not at its timeout (F6)', async () => {
    process.env.IWSDK_AGENT_GUIDANCE = 'off';
    const claim = await claimLaunchMetadata({
      claimId: 'winner',
      workspaceRoot: root,
      pid: process.pid,
      command: 'npm',
      args: ['run', 'dev'],
      logPath: null,
    });
    expect(claim.acquired).toBe(true);
    setTimeout(() => void clearLaunchMetadata(root, 'winner'), 300);
    const t0 = Date.now();
    const up = await run(['dev', 'up', '--timeout', '60000']);
    expect(Date.now() - t0).toBeLessThan(10_000);
    expect(up.exit).toBe(1);
    expect(JSON.parse(up.err || up.out).error.code).toBe(
      'dev_up_missing_runtime',
    );
  });

  test('node-agent: status never starts, stop with nothing running, start options, session_not_yours', async () => {
    const status = await run(['status'], 'node-agent');
    expect(JSON.parse(status.out)).toMatchObject({
      ok: true,
      summary: 'Not running.',
      data: { running: false },
    });
    const stop = await run(['stop'], 'node-agent');
    expect(JSON.parse(stop.out)).toMatchObject({
      ok: true,
      data: { wasRunning: false },
    });

    await ready('s', 'foreground');
    fakeSendStatus({});
    const differ = await run(['start', '--seed', '7'], 'node-agent');
    expect(differ.exit).toBe(1);
    const failure = JSON.parse(differ.out);
    expect(failure.error.code).toBe('session_options_differ');
    expect(failure.error.next[0]).toMatch(/ stop && .* start --seed 7$/);
    expect(failure.summary).toContain('Next: ');
    const notYours = JSON.parse((await run(['stop'], 'node-agent')).out);
    expect(notYours.error).toMatchObject({
      code: 'session_not_yours',
      details: { startedBy: 'foreground' },
    });
    expect(notYours.error.next[0]).toMatch(/stop --force$/);

    // Still starting: there is no session yet, only the launch record.
    await rm(getRuntimeSessionFilePath(root));
    await claimLaunchMetadata({
      claimId: 'person',
      workspaceRoot: root,
      pid: process.pid,
      command: 'node',
      startedBy: 'foreground',
    });
    expect(JSON.parse((await run(['stop'], 'node-agent')).out).error.code).toBe(
      'session_not_yours',
    );
  });

  test('node-agent runtime commands: flags reach the request; xr_not_presenting gets next lines in the caller form', async () => {
    await ready('s');
    const sent: Array<{ method: string; params: unknown }> = [];
    sessionDeps.send = (async (o: { method: string; params: unknown }) => {
      sent.push({ method: o.method, params: o.params });
      if (o.method === 'select') {
        throw refusal('xr_not_presenting');
      }
      return {
        result:
          o.method === 'clock_status'
            ? { run: 1, page: 3, frame: 40 }
            : { entities: [{ name: 'Pad 1' }], total: 1 },
      };
    }) as any;
    const found = JSON.parse(
      (
        await run(
          ['ecs', 'find', '--name-pattern', 'pad', '--limit=5'],
          'node-agent',
        )
      ).out,
    );
    expect(found).toMatchObject({
      ok: true,
      summary: 'ecs find: 1 entity (Pad 1)',
      session: { run: 1, page: 3, frame: 40 },
    });
    expect(sent.map((s) => s.method)).toEqual([
      'session_sync',
      'ecs_find_entities',
      'clock_status',
    ]);
    expect(sent[1].params).toEqual({ namePattern: 'pad', limit: 5 });
    sent.length = 0;
    const select = await run(
      ['xr', 'select', '--device', 'controller-right', '--no-reload'],
      'node-agent',
    );
    expect(select.exit).toBe(1);
    const error = JSON.parse(select.out).error;
    expect(error.code).toBe('xr_not_presenting');
    expect(error.next[0]).toMatch(/ && .* xr enter$/);
    expect(error.next[1]).toMatch(
      / xr select --device controller-right --no-reload$/,
    );
    expect(sent[0].method).toBe('select');
  });

  test('node-agent errors say commands, not tool names (the page answers in tool names)', async () => {
    await ready('s');
    sessionDeps.send = (async (o: { method: string }) => {
      if (o.method === 'ecs_query_entity') {
        throw new RuntimeCommandExecutionError(
          'Entity 9 not found or has been destroyed. Use get_scene_hierarchy or ecs_find_entities to find active entities.',
          { details: { code: 'runtime_error', outcome: 'not_executed' } },
        );
      }
      return { result: o.method === 'clock_status' ? { run: 1 } : {} };
    }) as any;
    const query = await run(
      ['ecs', 'query', '--entity-index', '9', '--no-reload'],
      'node-agent',
    );
    expect(query.exit).toBe(1);
    const answer = JSON.parse(query.out);
    expect(answer.error.message).toContain(
      'Use scene runtime-hierarchy or ecs find to find active entities.',
    );
    expect(query.out).not.toMatch(/get_scene_hierarchy|ecs_find_entities/);
  });
});

describe('ecs check-reload', () => {
  test.each([
    [false, 1],
    [true, 0],
    // No system could be checked.
    [null, 0],
  ])(
    'clean %s exits with %i, and the report is the answer',
    async (clean, exit) => {
      await ready('s');
      sessionDeps.send = (async (o: { method: string }) => ({
        result:
          o.method === 'ecs_check_reload'
            ? { verdict: 'the verdict', clean, systems: [] }
            : {},
      })) as any;
      const c = io();
      expect(
        await runCli(['ecs', 'check-reload'], {
          ...c.io,
          bin: 'npx @iwsdk/dev',
          profile: 'node-agent',
        }),
      ).toBe(exit);
      expect(JSON.parse(c.out())).toMatchObject({ ok: true, data: { clean } });
    },
  );
});

describe('notes', () => {
  test("a dependency change on a person's server: the command runs and a note says how to load it; the front end's notes are added", async () => {
    await ready('s', 'foreground');
    const methods: string[] = [];
    sessionDeps.send = (async (o: { method: string }) => {
      methods.push(o.method);
      return {
        result:
          o.method === 'session_sync'
            ? {
                restartNeeded: {
                  because: ['package-lock.json'],
                  message: 'package-lock.json changed: restart npm run dev',
                },
              }
            : o.method === 'clock_status'
              ? { run: 1, page: 1, frame: 3 }
              : { entities: [], total: 0 },
      };
    }) as any;
    const c = io();
    const exit = await runCli(['ecs', 'find'], {
      ...c.io,
      bin: 'npx @iwsdk/dev',
      profile: 'node-agent',
      notes: ['`browser` is now `page`'],
    });
    expect(exit).toBe(0);
    expect(methods).toEqual([
      'session_sync',
      'ecs_find_entities',
      'clock_status',
    ]);
    expect(JSON.parse(c.out()).notes).toEqual([
      'package-lock.json changed: restart npm run dev',
      '`browser` is now `page`',
    ]);
  });
});

describe('clock advance in the node-agent profile (DESIGN §6.3)', () => {
  const advance = async (report: Record<string, unknown>) => {
    await ready('s');
    sessionDeps.send = (async (o: { method: string }) => ({
      result: o.method === 'clock_advance' ? report : {},
    })) as any;
    const c = io();
    const exit = await runCli(['clock', 'advance', '3s', '--until', 'error'], {
      ...c.io,
      bin: 'npx @iwsdk/dev',
      profile: 'node-agent',
    });
    return { exit, answer: JSON.parse(c.out()) };
  };

  test('exit = data.exit (5: the app threw); condition_error is a failure (exit 1)', async () => {
    const threw = await advance({
      to: { frame: 9 },
      stop: {
        reason: 'condition',
        frame: 9,
        fired: [{ condition: 'error', at: 'src/a.ts:1:2' }],
      },
      errors: [{ frame: 9, name: 'Error', message: 'x', stack: '' }],
      exit: 5,
    });
    expect(threw.exit).toBe(5);
    expect(threw.answer.summary).toContain(
      'the app threw at frame 9: Error: x at src/a.ts:1:2',
    );
    const bad = await advance({
      stop: {
        reason: 'condition_error',
        frame: 0,
        error: { message: 'unknown component Foo' },
      },
      exit: 4,
    });
    expect(bad.exit).toBe(1);
    expect(bad.answer.error).toMatchObject({
      code: 'condition_error',
      message: 'unknown component Foo',
    });
  });
});

function fakeSendStatus(status: Record<string, unknown>) {
  sessionDeps.send = (async (o: { method: string }) => ({
    result: o.method === 'clock_status' ? status : {},
  })) as any;
}

describe('phase', () => {
  test("the plugin's first record (not_launched, no clock) is booting, not a real-time server", () => {
    expect(phase({ browser: { status: 'not_launched' } } as any)).toBe(
      'booting',
    );
    expect(
      phase({
        browser: { status: 'not_launched', runtime: { kind: 'chromium' } },
      } as any),
    ).toBe('realtime');
    expect(phase({ browser: { status: 'connected' } } as any)).toBe('realtime');
    expect(
      phase({
        browser: {
          status: 'connected',
          clock: { mode: 'agent', state: 'ready' },
        },
      } as any),
    ).toBe('ready');
  });
});
