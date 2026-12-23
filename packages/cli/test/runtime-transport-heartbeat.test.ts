/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { afterEach, describe, expect, test } from 'vitest';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  RUNTIME_TRANSPORT_SILENCE_TIMEOUT_MS,
  usesRuntimeHeartbeatTimeout,
  type RuntimeBrowserState,
  type RuntimeSession,
} from '../src/runtime-contract.js';
import {
  RuntimeCommandExecutionError,
  sendRuntimeCommand,
} from '../src/runtime-transport.js';

type Request = { id: string; method: string; deadline?: number };
type Behaviour = (socket: WebSocket, request: Request) => void;

const servers: WebSocketServer[] = [];
const timers: Array<ReturnType<typeof setInterval>> = [];

afterEach(async () => {
  timers.splice(0).forEach((timer) => clearInterval(timer));
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.clients.forEach((client) => client.terminate());
          server.close(() => resolve());
        }),
    ),
  );
});

/** A fake dev server: records each request and answers it as `behaviour` says. */
async function fakeServer(behaviour: Behaviour) {
  const server = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  servers.push(server);
  await new Promise((resolve) => server.once('listening', resolve));
  const requests: Request[] = [];
  server.on('connection', (socket) => {
    socket.on('message', (raw) => {
      const request = JSON.parse(raw.toString()) as Request;
      requests.push(request);
      behaviour(socket, request);
    });
  });
  return { port: (server.address() as { port: number }).port, requests };
}

function session(port: number, clock?: RuntimeBrowserState['clock']) {
  const now = new Date().toISOString();
  return {
    schemaVersion: 2,
    sessionId: 'heartbeat-test',
    workspaceRoot: '/nonexistent/heartbeat-test',
    pid: process.pid,
    port,
    localUrl: `http://127.0.0.1:${port}`,
    networkUrls: [],
    registeredAt: now,
    updatedAt: now,
    browser: {
      status: 'connected',
      connected: true,
      commandReady: true,
      connectedClientCount: 1,
      lastTransitionAt: now,
      ...(clock ? { clock } : {}),
    },
  } satisfies RuntimeSession;
}

/** Sends a progress frame every `everyMs`, then the result after `resultAfterMs` (never when null). */
function heartbeat(everyMs: number, resultAfterMs: number | null): Behaviour {
  return (socket, request) => {
    let frame = 0;
    const timer = setInterval(() => {
      frame += 10;
      socket.send(JSON.stringify({ id: request.id, progress: { frame } }));
    }, everyMs);
    timers.push(timer);
    if (resultAfterMs != null) {
      setTimeout(() => {
        clearInterval(timer);
        socket.send(
          JSON.stringify({ id: request.id, result: { exit: 0, frame } }),
        );
      }, resultAfterMs);
    }
  };
}

describe('progress heartbeat', () => {
  test('clock_advance is heartbeat-timed; reload_page only on agent time', () => {
    expect(RUNTIME_TRANSPORT_SILENCE_TIMEOUT_MS).toBe(60_000);
    expect(usesRuntimeHeartbeatTimeout('clock_advance')).toBe(true);
    expect(usesRuntimeHeartbeatTimeout('clock_status')).toBe(false);
    expect(usesRuntimeHeartbeatTimeout('clock_cancel')).toBe(false);
    expect(usesRuntimeHeartbeatTimeout('reload_page', session(1))).toBe(false);
    expect(
      usesRuntimeHeartbeatTimeout(
        'reload_page',
        session(1, { mode: 'agent', state: 'ready' }),
      ),
    ).toBe(true);
    expect(usesRuntimeHeartbeatTimeout('screenshot')).toBe(false);
  });

  test('a heartbeat keeps a clock call alive past the silence budget and reports each progress frame', async () => {
    const server = await fakeServer(heartbeat(40, 450));
    const progress: unknown[] = [];
    const startedAt = Date.now();
    const response = await sendRuntimeCommand({
      port: server.port,
      method: 'clock_advance',
      params: { length: '2s' },
      runtimeSession: session(server.port),
      silenceTimeoutMs: 150,
      onProgress: (value) => progress.push(value),
    });
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(400);
    expect(response.result).toMatchObject({ exit: 0 });
    expect(progress.length).toBeGreaterThanOrEqual(5);
    expect(progress[0]).toEqual({ frame: 10 });
    // No fixed budget to share with the server.
    expect(server.requests[0]).not.toHaveProperty('deadline');
  });

  test('silence fails a clock call with runtime_transport_silent', async () => {
    const server = await fakeServer(() => {});
    const startedAt = Date.now();
    const error = await sendRuntimeCommand({
      port: server.port,
      method: 'clock_advance',
      params: { length: '1s' },
      runtimeSession: session(server.port),
      silenceTimeoutMs: 150,
    }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(RuntimeCommandExecutionError);
    expect((error as RuntimeCommandExecutionError).details).toMatchObject({
      code: 'runtime_transport_silent',
      outcome: 'outcome_unknown',
    });
    expect((error as Error).message).toContain(
      'No message from the dev server',
    );
    expect(Date.now() - startedAt).toBeLessThan(2_000);
  });

  test('silence after a few heartbeats also fails', async () => {
    const server = await fakeServer((socket, request) => {
      socket.send(JSON.stringify({ id: request.id, progress: { frame: 1 } }));
    });
    const error = await sendRuntimeCommand({
      port: server.port,
      method: 'clock_advance',
      params: { length: '1s' },
      runtimeSession: session(server.port),
      silenceTimeoutMs: 150,
    }).catch((caught: unknown) => caught);
    expect((error as RuntimeCommandExecutionError).details?.code).toBe(
      'runtime_transport_silent',
    );
  });

  test('an explicit timeout is a fixed budget even while progress arrives', async () => {
    const server = await fakeServer(heartbeat(30, null));
    const error = await sendRuntimeCommand({
      port: server.port,
      method: 'clock_advance',
      params: { length: '10s' },
      runtimeSession: session(server.port),
      timeoutMs: 250,
      silenceTimeoutMs: 100,
    }).catch((caught: unknown) => caught);
    expect((error as Error).message).toBe('Request timeout for clock_advance');
    expect(typeof server.requests[0].deadline).toBe('number');
  });

  test('a progress frame is never taken for the reply of an ordinary command', async () => {
    const server = await fakeServer(heartbeat(20, 120));
    const progress: unknown[] = [];
    const response = await sendRuntimeCommand({
      port: server.port,
      method: 'get_session_status',
      runtimeSession: session(server.port),
      onProgress: (value) => progress.push(value),
    });
    expect(response.result).toMatchObject({ exit: 0 });
    expect(progress.length).toBeGreaterThan(0);
    expect(typeof server.requests[0].deadline).toBe('number');
  });

  test('a reload on agent time waits on the heartbeat; a real-time reload keeps its budget', async () => {
    const server = await fakeServer(heartbeat(30, 60));
    await sendRuntimeCommand({
      port: server.port,
      method: 'reload_page',
      params: { boot: 'ready' },
      runtimeSession: session(server.port, { mode: 'agent', state: 'ready' }),
    });
    await sendRuntimeCommand({
      port: server.port,
      method: 'reload_page',
      runtimeSession: session(server.port),
    });
    expect(server.requests[0]).not.toHaveProperty('deadline');
    expect(typeof server.requests[1].deadline).toBe('number');
  });
});

describe('runtime command errors', () => {
  test('carry a summary of the browser state: lifecycle state, runtime, clock {mode, state}', () => {
    const browser = {
      status: 'connected',
      connected: true,
      commandReady: true,
      connectedClientCount: 1,
      lastTransitionAt: '2026-12-02T00:00:00.000Z',
      lifecycle: {
        state: 'running',
        history: Array.from({ length: 20 }, (_, revision) => ({
          revision,
          state: 'running' as const,
          at: '2026-12-02T00:00:00.000Z',
          reason: 'x'.repeat(100),
        })),
      } as unknown as RuntimeBrowserState['lifecycle'],
      runtime: {
        kind: 'node',
        roles: ['app'],
        pid: 1,
        selection: { requested: 'node', selected: 'node', reason: 'asked' },
      },
      clock: {
        mode: 'agent',
        state: 'ready',
        startup: { banner: 'x'.repeat(8000), log: [{ level: 'info' }] },
      },
    } satisfies RuntimeBrowserState;
    const error = new RuntimeCommandExecutionError('boom', { browser });
    expect(error.browser).toEqual({
      status: 'connected',
      state: 'running',
      connected: true,
      commandReady: true,
      runtime: 'node',
      clock: { mode: 'agent', state: 'ready' },
    });
    expect(JSON.stringify(error.browser).length).toBeLessThan(200);
    expect(browser.clock.startup).toBeDefined();
    const { clock: _clock, ...plain } = browser;
    expect(
      new RuntimeCommandExecutionError('boom', {
        browser: {
          ...plain,
          lastError: { cause: 'connection_lost', message: 'm', at: 'a' },
        },
      }).browser,
    ).toEqual({
      status: 'connected',
      state: 'running',
      connected: true,
      commandReady: true,
      runtime: 'node',
      issueCause: 'connection_lost',
    });
  });
});
