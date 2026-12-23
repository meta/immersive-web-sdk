/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/** The parent's IPC channel to the runtime child, against a fake child process. */
import type { ChildProcess } from 'child_process';
import { EventEmitter } from 'events';
import { PassThrough } from 'stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  describeExit,
  parseMarker,
  RuntimeChannel,
  RuntimeRequestError,
  withoutInspectorBanner,
} from '../src/index.js';

class FakeChild extends EventEmitter {
  readonly pid = 1234;
  readonly stderr = new PassThrough();
  readonly sent: Array<{ id: number; method: string; params: unknown }> = [];
  failSend = false;
  /** Like a real child whose IPC channel has closed before `exit`: the send's error reaches its callback. */
  channelClosed = false;
  send(
    message: { id: number; method: string; params: unknown },
    callback?: (error: Error | null) => void,
  ): boolean {
    if (this.failSend) {
      throw new Error('channel closed');
    }
    if (this.channelClosed) {
      const error = Object.assign(new Error('Channel closed'), {
        code: 'ERR_IPC_CHANNEL_CLOSED',
      });
      process.nextTick(() =>
        callback ? callback(error) : this.emit('error', error),
      );
      return false;
    }
    this.sent.push(message);
    callback?.(null);
    return true;
  }
  respond(id: number, result: unknown): void {
    this.emit('message', { kind: 'response', id, ok: true, result });
  }
  fail(id: number, code: string, message: string): void {
    this.emit('message', {
      kind: 'response',
      id,
      ok: false,
      error: { code, message },
    });
  }
  event(event: string, data: unknown): void {
    this.emit('message', { kind: 'event', event, data });
  }
}

function channel(): { child: FakeChild; channel: RuntimeChannel } {
  const child = new FakeChild();
  vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  return {
    child,
    channel: new RuntimeChannel(child as unknown as ChildProcess),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('RuntimeChannel requests', () => {
  it('matches responses to requests by id, in any order', async () => {
    const { child, channel: c } = channel();
    const a = c.request('clockStatus', undefined, 1000);
    const b = c.request('evaluate', undefined, 1000);
    expect(child.sent.map((m) => m.method)).toEqual([
      'clockStatus',
      'evaluate',
    ]);
    child.respond(child.sent[1]!.id, 'metrics-result');
    child.respond(child.sent[0]!.id, 'status-result');
    await expect(a).resolves.toBe('status-result');
    await expect(b).resolves.toBe('metrics-result');
    // A late duplicate response is ignored.
    child.respond(child.sent[0]!.id, 'again');
  });

  it('rejects with the child error code', async () => {
    const { child, channel: c } = channel();
    const pending = c.request('evaluate', { functionSource: '' }, 1000);
    child.fail(child.sent[0]!.id, 'evaluation_failed', 'nope');
    const error = await pending.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RuntimeRequestError);
    expect(error).toMatchObject({ code: 'evaluation_failed', message: 'nope' });
  });

  it('times out with code timeout and ignores the late answer', async () => {
    vi.useFakeTimers();
    const { child, channel: c } = channel();
    const pending = c.request('capture', {}, 500);
    const assertion = expect(pending).rejects.toMatchObject({
      code: 'timeout',
      message: 'Node runtime request capture timed out after 500 ms',
    });
    await vi.advanceTimersByTimeAsync(501);
    await assertion;
    child.respond(child.sent[0]!.id, 'late');
  });

  it('rejects when the message cannot be sent', async () => {
    const { child, channel: c } = channel();
    child.failSend = true;
    await expect(c.request('clockStatus', undefined, 1000)).rejects.toThrow(
      'channel closed',
    );
  });
});

describe('RuntimeChannel exit', () => {
  it('rejects in-flight and later requests with runtime_exited and reports the stderr tail', async () => {
    const { child, channel: c } = channel();
    const pending = c.request('clockStatus', undefined, 10_000);
    child.stderr.write('FATAL: heap out of memory\n');
    await new Promise((resolve) => setImmediate(resolve));
    const exits: unknown[] = [];
    c.onExit((exit) => exits.push(exit));
    child.emit('exit', null, 'SIGABRT');
    await expect(pending).rejects.toMatchObject({ code: 'runtime_exited' });
    await expect(
      c.request('clockStatus', undefined, 1000),
    ).rejects.toMatchObject({
      code: 'runtime_exited',
    });
    expect(exits).toEqual([
      {
        code: null,
        signal: 'SIGABRT',
        stderr: 'FATAL: heap out of memory\n',
      },
    ]);
    // onExit after the exit is called immediately.
    const late = vi.fn();
    c.onExit(late);
    expect(late).toHaveBeenCalledTimes(1);
  });

  it('keeps only the last 8 KiB of stderr', async () => {
    const { child, channel: c } = channel();
    child.stderr.write('x'.repeat(20_000));
    child.stderr.write('tail');
    await new Promise((resolve) => setImmediate(resolve));
    expect(c.stderrTail.length).toBe(8 * 1024);
    expect(c.stderrTail.endsWith('tail')).toBe(true);
  });
});

describe('RuntimeChannel events', () => {
  it('buffers events sent before the first subscriber and replays them in order', () => {
    const { child, channel: c } = channel();
    child.event('console', { text: 'boot 1' });
    child.event('pageerror', { message: 'early error' });
    child.event('console', { text: 'boot 2' });
    const seen: string[] = [];
    c.subscribe('console', (data) =>
      seen.push((data as { text: string }).text),
    );
    expect(seen).toEqual(['boot 1', 'boot 2']);
    child.event('console', { text: 'live' });
    expect(seen).toEqual(['boot 1', 'boot 2', 'live']);
    // Other events stay buffered for their own subscriber.
    const errors: unknown[] = [];
    c.subscribe('pageerror', (data) => errors.push(data));
    expect(errors).toEqual([{ message: 'early error' }]);
  });

  it('bounds the early-event buffer to the newest 1000 events', () => {
    const { child, channel: c } = channel();
    for (let i = 0; i < 1100; i++) {
      child.event('console', { i });
    }
    const seen: number[] = [];
    c.subscribe('console', (data) => seen.push((data as { i: number }).i));
    expect(seen).toHaveLength(1000);
    expect(seen[0]).toBe(100);
    expect(seen.at(-1)).toBe(1099);
  });

  it('a second subscriber does not replay the buffer again', () => {
    const { child, channel: c } = channel();
    child.event('console', { text: 'boot' });
    const first = vi.fn();
    const second = vi.fn();
    c.subscribe('console', first);
    c.subscribe('console', second);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });
});

describe('crash stderr', () => {
  it("drops Node's inspector banner from the tail", () => {
    const tail = [
      'Debugger listening on ws://127.0.0.1:40605/0b7e0c2e-1f5a-4a7c-9d39-1f1b8f3a2c11',
      'For help, see: https://nodejs.org/en/docs/inspector',
      'Debugger attached.',
      'FATAL ERROR: out of memory',
      'Debugger ending on ws://127.0.0.1:40605/0b7e0c2e-1f5a-4a7c-9d39-1f1b8f3a2c11',
      'Waiting for the debugger to disconnect...',
    ].join('\n');
    expect(withoutInspectorBanner(tail)).toBe('FATAL ERROR: out of memory');
  });

  it("a crash's detail names the signal and the line that says why, not the native stack after it", () => {
    const oom = [
      '<--- Last few GCs --->',
      '[123:0x5]   61234 ms: Mark-Compact 4041.2 (4130.5) -> 4038.9 (4130.7) MB',
      'iwsdk-watchdog: paused',
      'FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory',
      '----- Native stack trace -----',
      ' 1: 0xb8d0a3 node::OOMErrorHandler(char const*, v8::OOMDetails const&) [node]',
      ' 2: 0xf06b70 v8::Utils::ReportOOMFailure(v8::internal::Isolate*, char const*) [node]',
      '',
    ].join('\n');
    expect(describeExit(null, 'SIGABRT', oom)).toBe(
      'The Node runtime exited (signal SIGABRT): FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory',
    );
    expect(describeExit(3, null, 'starting\nsomething odd\n')).toBe(
      'The Node runtime exited (exit code 3): something odd',
    );
    expect(describeExit(null, 'SIGKILL', '')).toBe(
      'The Node runtime exited (signal SIGKILL)',
    );
  });
});

describe('watchdog markers', () => {
  it('parses busy markers (the frame a long entry is computing) and keeps them out of crash details', () => {
    expect(
      parseMarker('iwsdk-watchdog: busy {"frame":120,"ranMs":8012}\n'),
    ).toEqual({
      kind: 'busy',
      frame: 120,
      ranMs: 8012,
    });
    expect(parseMarker('iwsdk-watchdog: busy not-json')).toEqual({
      kind: 'busy',
      frame: 0,
      ranMs: 0,
    });
    expect(
      describeExit(
        null,
        'SIGKILL',
        'iwsdk-watchdog: busy {"frame":3,"ranMs":1000}\n',
      ),
    ).toBe('The Node runtime exited (signal SIGKILL)');
  });
});

describe('a channel that closes before exit', () => {
  it('a send on a closed channel rejects that request (no uncaught ChildProcess error)', async () => {
    const child = new FakeChild();
    const channel = new RuntimeChannel(child as unknown as ChildProcess);
    child.channelClosed = true;
    await expect(
      channel.request('status', undefined, 1000),
    ).rejects.toMatchObject({ code: 'runtime_exited' });
  });

  it('a disconnect rejects the requests waiting and refuses later ones until exit', async () => {
    const child = new FakeChild();
    const channel = new RuntimeChannel(child as unknown as ChildProcess);
    const waiting = channel.request('status', undefined, 5000);
    child.emit('disconnect');
    await expect(waiting).rejects.toMatchObject({ code: 'runtime_exited' });
    await expect(
      channel.request('status', undefined, 1000),
    ).rejects.toMatchObject({ code: 'runtime_exited' });
    expect(child.sent).toHaveLength(1);
  });

  it('an error event on the child (a send without a callback) is handled, not thrown', () => {
    const child = new FakeChild();
    new RuntimeChannel(child as unknown as ChildProcess);
    expect(() =>
      child.emit('error', new Error('Channel closed')),
    ).not.toThrow();
  });
});

describe('a child killed with unread bytes on its control pipe', () => {
  it("resets the pipe without an unhandled stream error (the dev server survives a stopped child's kill)", async () => {
    const { fork } = await import('child_process');
    const child = fork('-e', ['setInterval(() => {}, 1000)'], {
      stdio: ['ignore', 'ignore', 'pipe', 'ipc', 'pipe'],
    });
    new RuntimeChannel(child);
    await new Promise((resolve) => child.once('spawn', resolve));
    process.kill(child.pid!, 'SIGSTOP');
    // What the backstop does: `stall` (and more than a pipe buffer, so bytes stay unread), then the kill.
    const pipe = child.stdio[4] as NodeJS.WritableStream;
    pipe.write(`stall\n${'x'.repeat(256 * 1024)}\n`);
    const exited = new Promise((resolve) => child.once('exit', resolve));
    child.kill('SIGKILL');
    await exited;
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(child.killed).toBe(true);
  });
});

describe('acknowledged delivery (a killed child keeps its channel open for tens of ms)', () => {
  it('onDelivered runs at the ack; at the close an unacknowledged request rejects sent:false, an acknowledged one does not', async () => {
    const { child, channel: c } = channel();
    const delivered: string[] = [];
    const read = c.request('pageCommand', {} as never, undefined, () =>
      delivered.push('read'),
    );
    const unread = c.request('clockStatus', undefined, undefined, () =>
      delivered.push('unread'),
    );
    child.emit('message', { kind: 'ack', id: child.sent[0]!.id });
    expect(delivered).toEqual(['read']);
    child.emit('disconnect');
    const [a, b] = await Promise.allSettled([read, unread]);
    expect(a).toMatchObject({
      status: 'rejected',
      reason: { code: 'runtime_exited' },
    });
    expect((a as PromiseRejectedResult).reason.sent).toBeUndefined();
    expect(b).toMatchObject({
      status: 'rejected',
      reason: { code: 'runtime_exited', sent: false },
    });
    expect(delivered).toEqual(['read']);
  });

  it('a reply counts as delivery when no ack came first', async () => {
    const { child, channel: c } = channel();
    const onDelivered = vi.fn();
    const pending = c.request('clockStatus', undefined, undefined, onDelivered);
    child.respond(child.sent[0]!.id, 1);
    await expect(pending).resolves.toBe(1);
    expect(onDelivered).toHaveBeenCalledTimes(1);
  });

  it('real process: a request written right after SIGKILL is never acknowledged and rejects sent:false; the one it acknowledged before does not', async () => {
    const { fork } = await import('child_process');
    const child = fork(
      '-e',
      [
        "process.on('message', (m) => { if (m && m.kind === 'request') process.send({ kind: 'ack', id: m.id }); });",
      ],
      { stdio: ['ignore', 'ignore', 'pipe', 'ipc'], serialization: 'advanced' },
    );
    const c = new RuntimeChannel(child);
    let acked = false;
    const running = c.request('pageCommand', {} as never, undefined, () => {
      acked = true;
    });
    await vi.waitFor(() => expect(acked).toBe(true), { timeout: 10_000 });
    child.kill('SIGKILL');
    // The kernel has not torn the process down yet: the channel still takes the write.
    expect(c.disconnected).toBe(false);
    const late = c.request('pageCommand', {} as never);
    const [a, b] = await Promise.allSettled([running, late]);
    expect(a).toMatchObject({
      status: 'rejected',
      reason: { code: 'runtime_exited' },
    });
    expect((a as PromiseRejectedResult).reason.sent).toBeUndefined();
    expect(b).toMatchObject({
      status: 'rejected',
      reason: { code: 'runtime_exited', sent: false },
    });
  });
});
