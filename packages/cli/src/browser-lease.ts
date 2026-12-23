/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from 'crypto';
import WebSocket from 'ws';
import type { RuntimeSession } from './runtime-contract.js';
import { getRuntimeCommandToken } from './runtime-state.js';

/** How a `browser run` ended: `started` once the script's function was called. */
export interface BrowserRunOutcome {
  ok: boolean;
  started: boolean;
  error?: string;
}

/** Keep a command connection open for the complete secondary-CDP operation. */
export async function acquireBrowserLease(
  session: RuntimeSession,
  timeoutMs: number,
  /** The script's workspace-relative path and sha256 (agent time journals `browser run` lines from it). */
  script?: { path: string; sha256: string },
): Promise<{
  /**
   * Resolves once the lease connection has closed (the release is sent), at most 2 s. `outcome` says how the script
   * ended (agent time journals a script that started, with its failure).
   */
  release(outcome?: BrowserRunOutcome): Promise<void>;
  /** Resolves once the lease connection has closed, at most 2 s. */
  abandon(): Promise<void>;
  lost: Promise<never>;
  /**
   * The Node runtime: a page call (`evaluate`, `input`, `screenshot`, `status`) the dev server runs on the page this
   * lease holds, over the lease's own connection (the session sees every call).
   */
  call(name: string, args?: Record<string, unknown>): Promise<any>;
}> {
  const id = randomUUID();
  const commandToken = getRuntimeCommandToken(session);
  const protocol = session.localUrl.startsWith('https:') ? 'wss' : 'ws';
  const ws = new WebSocket(
    `${protocol}://127.0.0.1:${session.port}/__iwer_mcp`,
    { rejectUnauthorized: false },
  );
  let granted = false;
  let released = false;
  let closed = false;
  const calls = new Map<
    string,
    { resolve(value: unknown): void; reject(error: Error): void }
  >();
  let rejectLost!: (error: Error) => void;
  const lost = new Promise<never>((_resolve, reject) => {
    rejectLost = reject;
  });
  // A connection can die between granting and the caller's Promise.race.
  void lost.catch(() => {});
  // `browser run` exits the CLI explicitly once its result is written (cli.ts), so the release message and the
  // close must be on the wire first; otherwise the runtime would see a lost lease and retire the browser.
  const socketClosed = new Promise<void>((resolve) => {
    ws.once('close', () => resolve());
  });
  const whenClosed = () =>
    ws.readyState === WebSocket.CLOSED
      ? Promise.resolve()
      : Promise.race([
          socketClosed,
          new Promise<void>((resolve) => setTimeout(resolve, 2000).unref()),
        ]);
  const release = (outcome?: BrowserRunOutcome) => {
    if (closed) {
      return whenClosed();
    }
    closed = true;
    released = true;
    if (granted && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          id,
          method: '__iwsdk_browser_lease_release',
          commandToken,
          ...(outcome == null ? {} : { outcome }),
        }),
      );
    }
    ws.close();
    return whenClosed();
  };
  // Closing without a release is deliberate: the runtime treats the lost
  // lease as an uncertain command outcome and retires the owned browser before
  // admitting another command. This prevents a rejected or timed-out runner
  // from continuing CDP work concurrently with a later command.
  const abandon = () => {
    if (closed) {
      return whenClosed();
    }
    closed = true;
    ws.close();
    return whenClosed();
  };
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('Timed out acquiring the managed browser lease.'));
        ws.close();
      }, 20000);
      const failed = (error: Error) => {
        clearTimeout(timer);
        if (granted && !released) {
          rejectLost(error);
        } else if (!granted) {
          reject(error);
        }
      };
      ws.on('error', failed);
      ws.on('close', (_code: number, reason: Buffer) =>
        failed(
          new Error(
            // The dev server says why when it ends the lease (the page was relaunched under the script).
            reason?.length
              ? `Managed browser lease was lost: ${reason.toString()}.`
              : 'Managed browser lease was lost. The script outcome is unknown.',
          ),
        ),
      );
      ws.on('open', () =>
        ws.send(
          JSON.stringify({
            id,
            method: '__iwsdk_browser_lease',
            expectedSessionId: session.sessionId,
            params: {
              browserEpoch: session.browser?.lifecycle?.browserEpoch,
              targetId: session.browserAutomation?.targetId,
              timeoutMs,
              ...(script == null ? {} : { script }),
            },
            commandToken,
          }),
        ),
      );
      ws.on('message', (raw) => {
        try {
          const response = JSON.parse(raw.toString());
          const waiter = calls.get(response.id);
          if (waiter) {
            calls.delete(response.id);
            if (response.error) {
              const code = response.error.data?.code;
              waiter.reject(
                Object.assign(
                  new Error(response.error.message),
                  typeof code === 'string' ? { code } : {},
                ),
              );
            } else {
              waiter.resolve(response.result);
            }
            return;
          }
          if (response.id !== id) {
            return;
          }
          clearTimeout(timer);
          if (response.error) {
            // An agent-time refusal keeps its code (clock_bad_script, …): the CLI reports it as the error code.
            const code = response.error.data?.code;
            failed(
              Object.assign(
                new Error(response.error.message),
                typeof code === 'string' ? { code } : {},
              ),
            );
            return;
          }
          granted = true;
          resolve();
        } catch (error) {
          failed(error as Error);
        }
      });
    });
    ws.on('close', () => {
      for (const waiter of calls.values()) {
        waiter.reject(
          Object.assign(new Error('The lease connection closed.'), {
            code: 'clock_page_replaced',
          }),
        );
      }
      calls.clear();
    });
    const call = (name: string, args: Record<string, unknown> = {}) =>
      new Promise<any>((resolve, reject) => {
        if (closed || ws.readyState !== WebSocket.OPEN) {
          reject(new Error('The lease has ended.'));
          return;
        }
        const callId = randomUUID();
        calls.set(callId, { resolve, reject });
        ws.send(
          JSON.stringify({
            id: callId,
            method: '__iwsdk_browser_lease_call',
            params: { lease: id, call: name, args },
            commandToken,
          }),
        );
      });
    return { abandon, release, lost, call };
  } catch (error) {
    void release();
    throw error;
  }
}
