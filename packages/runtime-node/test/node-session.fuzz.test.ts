/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * A model-based concurrency fuzzer for the Node runtime session: it drives `NodeSession.handle()` directly, as the
 * dev server's WebSocket handler does, with fake runtime children (no processes).
 *
 * Each seed runs a random sequence of steps. A step fires one to three requests at once, as different clients (CLI
 * and MCP) would, with random delays between them:
 * - advances (some cancelled) and reloads;
 * - page commands that answer, navigate, hang until the watchdog stops the page, crash it, or hang it after
 *   answering; frames that hang or navigate; a navigation into a page whose boot never returns;
 * - `browser run` leases whose runner releases, or disconnects without a release;
 * - `kill -9` of the page while it is idle, and a command 0-30 ms after one (inside the window in which a killed
 *   child's channel is still open: 0-100 ms here, 24-100 ms for real processes);
 * - SIGSTOP of the idle page (it reads nothing; the session's backstop kills it when an operation waits on it);
 * - status, logs and cancel at any time (they never touch the child, so they answer at once, even during a hang).
 *
 * After every step, once the session is idle:
 * - it is idle within a bounded time (no permanent clock_busy);
 * - at most one child is alive, and exactly one when a page is up;
 * - every request answered success or an expected refusal;
 * - the journal (a log) holds exactly the commands the page acknowledged (started running), in that order, plus
 *   advance, reload and `browser run` lines that match what answered; a command answered `clock_page_replaced`
 *   is journaled once if its outcome is `applied` and never if it is `not_executed`;
 * - **exactly one relaunch per page loss** (a child that died on its own while it was the page);
 * - `Date` never runs backwards from one child to the next.
 * A quarter of the seeds send `dev down` while other requests run: everything waiting is answered, **nothing answers
 * after close() resolves**, and no child is left.
 *
 * The fake page is deterministic (its digest covers the commands applied on it, the frame and `Date.now()`), so any
 * difference is the session's. Short mode (CI) runs 6 seeds; `IWSDK_CLOCK_FUZZ=long` runs 150
 * (`IWSDK_CLOCK_FUZZ_SEEDS=3,17` picks seeds, `IWSDK_CLOCK_FUZZ_STEPS=n` sets the length).
 */
import { createHash } from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { describe, expect, it } from 'vitest';
import type { ClockAdvanceRequest } from '../src/index.js';
import {
  APP_URL,
  createSessionHarness,
  FakeChild,
  segment,
  type SessionHarness,
} from './node-session-fakes.js';

const LONG = process.env.IWSDK_CLOCK_FUZZ === 'long';
const SEEDS = process.env.IWSDK_CLOCK_FUZZ_SEEDS
  ? process.env.IWSDK_CLOCK_FUZZ_SEEDS.split(',').map(Number)
  : Array.from({ length: LONG ? 150 : 6 }, (_, i) => i + 1);
const STEPS = Number(process.env.IWSDK_CLOCK_FUZZ_STEPS ?? (LONG ? 60 : 30));

/** The watchdog's stop of a hung page (fake ms). */
const WATCHDOG_MS = 1_500;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Mode =
  | 'ok'
  | 'nav'
  | 'hang'
  | 'hangAfter'
  | 'crash'
  | 'frameHang'
  | 'frameNav'
  | 'navSpin';

interface PageModel {
  applied: string[];
  hung: boolean;
  frameHang: boolean;
  frameNav: boolean;
  cancel: (() => void) | null;
}

const EXPECTED_REFUSALS = new Set([
  'clock_busy',
  'clock_app_not_ready',
  'clock_page_replaced',
]);

interface Outcome {
  op: string;
  ok: boolean;
  code?: string;
  message?: string;
  detail?: string;
}

const codeOf = (reply: Record<string, unknown>) =>
  (reply.error as { data?: { code?: string } } | undefined)?.data?.code;

class Model {
  readonly h: SessionHarness;
  readonly pages = new WeakMap<FakeChild, PageModel>();
  readonly outcomes: Outcome[] = [];
  readonly log: string[] = [];
  dump = '';
  uidSeq = 0;
  /** Client command uids in the order they reached a page (the page ran them: the journal's order). */
  readonly dispatched: number[] = [];
  readonly cmdResults: Array<{
    uid: number;
    ok: boolean;
    code?: string;
    outcome?: string;
  }> = [];
  leasesJournaled = 0;
  advancesOk = 0;
  reloadsOk = 0;
  readonly launchOrder: FakeChild[] = [];
  crashedAdvances = 0;
  /** Children that died on their own while they were the page (page losses), and relaunch lines seen at the base. */
  losses = 0;
  readonly scripts: Record<string, string>;
  /** Replies sent after close() resolved (must stay empty). */
  readonly lateReplies: string[] = [];
  /** When close() was called and when it resolved (a request opened before the call must not answer after it). */
  closeCalledAt = 0;
  closedAt = 0;

  late(openedAt: number): boolean {
    return (
      this.closedAt > 0 &&
      openedAt < this.closeCalledAt &&
      Date.now() > this.closedAt
    );
  }

  constructor(readonly rand: () => number) {
    this.h = createSessionHarness({
      // A crash loop would end in "no page"; the fuzzer counts every loss's relaunch instead.
      crashLoop: { relaunches: 1_000_000, windowMs: 1 },
      // Above the fake watchdog (hung pages die at WATCHDOG_MS): only a stopped page meets the backstop.
      backstopMs: 2_500,
      stallGraceMs: 50,
    });
    // A real child's `exit` follows its channel's close by tens of ms: the page is lost at the close.
    this.h.exitLagMs = () => Math.floor(this.rand() * 11);
    // ...and its channel closes 24-100 ms after a SIGKILL: requests written in between are never read.
    this.h.closeLagMs = () => Math.floor(this.rand() * 101);
    const scriptsDir = path.join(this.h.root, 'scripts');
    fs.mkdirSync(scriptsDir, { recursive: true });
    this.scripts = {};
    for (const name of ['ok', 'gone']) {
      const file = path.join(scriptsDir, `${name}.mjs`);
      fs.writeFileSync(file, `export default async () => '${name}';\n`);
      this.scripts[name] = createHash('sha256')
        .update(fs.readFileSync(file))
        .digest('hex');
    }
    // A navigation into `?spin` never boots: the watchdog stops it (a boot failure with the stall's stack).
    this.h.launchError = (_init, url) =>
      url.includes('spin')
        ? Object.assign(new Error('The Node runtime failed to start'), {
            stall: { stack: 'at <top> (src/index.ts:2:3)' },
          })
        : null;
    this.h.launchDelay = () => Math.floor(this.rand() * 12);
    this.h.onLaunch = (child) => {
      this.launchOrder.push(child);
      this.wire(child);
    };
  }

  get s() {
    return this.h.session;
  }

  /** Sends a request as a client would; the reply, with late replies after close() recorded. */
  send(
    method: string,
    params: Record<string, unknown> = {},
    closed?: AbortSignal,
  ): Promise<Record<string, unknown>> {
    return new Promise((resolve) => {
      const id = `f${++this.uidSeq}`;
      const openedAt = Date.now();
      void this.s.handle(
        { id, method, params },
        {
          reply: (payload) => {
            if (this.late(openedAt)) {
              this.lateReplies.push(
                `${method} ${JSON.stringify(payload).slice(0, 200)}`,
              );
            }
            if (payload.progress === undefined) {
              resolve(payload);
            }
          },
          ...(closed ? { closed } : {}),
        },
      );
    });
  }

  private wire(child: FakeChild): void {
    const page: PageModel = {
      applied: [],
      hung: false,
      frameHang: false,
      frameNav: false,
      cancel: null,
    };
    this.pages.set(child, page);
    child.cancel.mockImplementation(() => {
      page.cancel?.();
      return !child.closed;
    });
    // The session's backstop kills a stopped page: a page loss (relaunched like a crash).
    const kill = child.kill.getMockImplementation()!;
    child.kill.mockImplementation(() => {
      if (child.stopped && !child.dead) {
        this.lost.add(child);
      }
      kill();
    });
    // A loss is the channel closing (up to 100 ms after the death): it is relaunched if the child is still the page
    // then (a reload or navigation that replaced it meanwhile needs none). Runs before the session's own handler.
    child.onClosed(() => {
      if (
        this.lost.has(child) &&
        this.s.current === child &&
        !this.navigating.has(child)
      ) {
        this.losses++;
      }
    });
    child.advance = (request) => this.advanceOn(child, page, request);
    child.command = (method, params) =>
      this.commandOn(child, page, method, params);
    child.evaluate = ({ functionSource }) => {
      page.applied.push(functionSource);
      return 0;
    };
  }

  private digest(child: FakeChild, page: PageModel, frame: number): string {
    return createHash('sha256')
      .update(
        JSON.stringify([
          page.applied,
          frame,
          child.init.dateBaseMs,
          child.init.seed,
        ]),
      )
      .digest('hex')
      .slice(0, 8);
  }

  private async advanceOn(
    child: FakeChild,
    page: PageModel,
    request: ClockAdvanceRequest,
  ) {
    const from = { frame: child.frame, timeMs: child.timeMs };
    if (page.hung || page.frameHang) {
      page.frameHang = false;
      this.hang(child, page, 30);
      return new Promise<never>(() => {});
    }
    const length = request.length;
    const target =
      length.unit === 'f'
        ? length.absolute
          ? length.value
          : from.frame + length.value
        : from.frame + Math.max(1, Math.round((length.value * 60) / 1000));
    const frames = Math.max(0, target - from.frame);
    let cancelled = false;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 2 + Math.min(frames, 40));
      page.cancel = () => {
        cancelled = true;
        clearTimeout(timer);
        resolve();
      };
    });
    page.cancel = null;
    const at = (frame: number) => ({
      frame,
      timeMs: Math.round((frame * 1_000_000) / 60) / 1000,
    });
    if (page.frameNav && frames > 0) {
      page.frameNav = false;
      const frame = from.frame + 1;
      return segment({
        from,
        to: at(frame),
        stop: { reason: 'navigation', frame, url: APP_URL },
        digest: this.digest(child, page, frame),
      });
    }
    if (cancelled) {
      const frame = Math.min(target, from.frame + 1);
      return segment({
        from,
        to: at(frame),
        stop: { reason: 'cancelled', frame },
        digest: this.digest(child, page, frame),
      });
    }
    return segment({
      from,
      to: at(target),
      stop: { reason: 'duration', frame: target },
      digest: this.digest(child, page, target),
    });
  }

  /** The page hangs: it stops pushing anything, and the watchdog kills it after `ms` with its stall marker. */
  private hang(child: FakeChild, page: PageModel, ms: number): void {
    page.hung = true;
    child.pushes = false;
    const frame = child.frame + 1;
    setTimeout(
      () =>
        this.die(child, {
          marker: {
            kind: 'stalled',
            stack: 'at spin (src/j7.ts:9:3)',
            frame,
            ranMs: 60_000,
          },
        }),
      ms,
    );
  }

  /** Children that reported a navigation: they are being replaced already (a death then needs no relaunch). */
  readonly navigating = new WeakSet<FakeChild>();

  /** Children that died on their own or were killed by the backstop (a loss if still the page when their channel closes). */
  readonly lost = new WeakSet<FakeChild>();

  /** A child dies on its own (its channel closes 0-100 ms later). */
  die(child: FakeChild, options: Parameters<FakeChild['die']>[0] = {}): void {
    if (child.closed || child.dead) {
      return;
    }
    this.lost.add(child);
    child.die(options);
  }

  /** What a page command does on the fake page (its `value` carries the mode and the client's uid). */
  private async commandOn(
    child: FakeChild,
    page: PageModel,
    method: string,
    params: Record<string, unknown>,
  ) {
    if (method !== 'ecs_set_component') {
      return { result: {} };
    }
    const value = String(params.value);
    const uid = Number(value.split('~')[1] ?? 0);
    if (uid > 0) {
      this.dispatched.push(uid);
    }
    if (page.hung) {
      return new Promise<never>(() => {});
    }
    const mode = value.split('~')[0] as Mode;
    page.applied.push(mode);
    switch (mode) {
      case 'nav':
      case 'navSpin':
        this.navigating.add(child);
        child.emit('clockNavigation', {
          url: mode === 'navSpin' ? `${APP_URL}?spin=1` : APP_URL,
          kind: 'navigate',
          frame: child.frame,
        });
        break;
      case 'hang':
        this.hang(child, page, WATCHDOG_MS);
        return new Promise<never>(() => {});
      case 'crash':
        setTimeout(() => this.die(child, { signal: 'SIGKILL' }), 1);
        return new Promise<never>(() => {});
      case 'frameHang':
        page.frameHang = true;
        break;
      case 'frameNav':
        page.frameNav = true;
        break;
      default:
        break;
    }
    await sleep(Math.floor(this.rand() * 6));
    if (mode === 'hangAfter') {
      // The page's main thread is stuck right after the reply (as a handler that loops after answering): whatever
      // comes next meets the hang.
      this.hang(child, page, WATCHDOG_MS);
    }
    return { result: {} };
  }

  async command(mode: Mode): Promise<{ ok: boolean; code?: string }> {
    const uid = ++this.uidSeq;
    const reply = await this.send('ecs_set_component', {
      entityIndex: 1,
      componentId: 'J7',
      field: 'mode',
      value: `${mode}~${uid}`,
    });
    const code = codeOf(reply);
    const outcome = (reply.error as { data?: { outcome?: string } } | undefined)
      ?.data?.outcome;
    const r = {
      uid,
      ok: !reply.error,
      ...(code ? { code } : {}),
      ...(outcome ? { outcome } : {}),
    };
    this.cmdResults.push(r);
    return r;
  }

  /**
   * A `browser run`: the lease, one page call, then a release (`ok`) or the runner's connection closing without one
   * (`gone`: the lease ends, the page stays).
   */
  async lease(
    name: 'ok' | 'gone',
  ): Promise<{ ok: boolean; code?: string; message?: string }> {
    const closed = new AbortController();
    const id = `L${++this.uidSeq}`;
    let granted = false;
    let ended!: () => void;
    const done = new Promise<void>((resolve) => {
      ended = resolve;
    });
    const openedAt = Date.now();
    const grant = await new Promise<Record<string, unknown>>((resolve) => {
      void this.s
        .handle(
          {
            id,
            method: '__iwsdk_browser_lease',
            params: {
              timeoutMs: 5_000,
              script: {
                path: `scripts/${name}.mjs`,
                sha256: this.scripts[name],
              },
            },
          },
          {
            reply: (payload) => {
              if (this.late(openedAt)) {
                this.lateReplies.push(`lease ${JSON.stringify(payload)}`);
              }
              resolve(payload);
            },
            closed: closed.signal,
          },
        )
        .then(() => ended());
    });
    if (grant.error) {
      return { ok: false, code: codeOf(grant) };
    }
    granted = true;
    void granted;
    await sleep(Math.floor(this.rand() * 4));
    const call = await this.send('__iwsdk_browser_lease_call', {
      lease: id,
      call: 'evaluate',
      args: { functionSource: `script:${name}` },
    });
    // Its line is written when the call reaches the page: a call that answered, or one lost after that (applied).
    const callOutcome = (
      call.error as { data?: { outcome?: string } } | undefined
    )?.data?.outcome;
    if (!call.error || callOutcome === 'applied') {
      this.leasesJournaled++;
    }
    await sleep(3);
    if (name === 'gone' || call.error) {
      closed.abort();
      await done;
      return {
        ok: false,
        code: call.error ? codeOf(call) : 'clock_page_replaced',
      };
    }
    // The release names the lease by the request id (as the CLI sends it).
    await new Promise<void>((resolve) => {
      void this.s
        .handle(
          {
            id,
            method: '__iwsdk_browser_lease_release',
            params: { outcome: { ok: true, started: true } },
          },
          { reply: () => resolve() },
        )
        .then(() => resolve());
    });
    await done;
    return { ok: true };
  }

  aliveChildren(): FakeChild[] {
    return this.h.children.filter((child) => !child.closed);
  }
}

/** IWSDK_CLOCK_FUZZ_TRACE=<file>: every request's start and end, as they happen (to find a wedge). */
const TRACE = process.env.IWSDK_CLOCK_FUZZ_TRACE;
const trace = (text: string) =>
  TRACE && fs.appendFileSync(TRACE, `${Date.now() % 100000} ${text}\n`);

async function perform(m: Model, op: string): Promise<void> {
  trace(`start ${op}`);
  const record = (outcome: Omit<Outcome, 'op'>) => {
    trace(`end ${op} ${JSON.stringify(outcome).slice(0, 200)}`);
    m.outcomes.push({ op, ...outcome });
  };
  try {
    const [kind, arg] = op.split(':') as [string, string | undefined];
    switch (kind) {
      case 'advance':
      case 'advanceCancel': {
        const running = m.send('clock_advance', {
          length: kind === 'advance' ? (arg ?? '10f') : '600f',
        });
        if (kind === 'advanceCancel') {
          await sleep(1 + Math.floor(m.rand() * 10));
          await m.send('clock_cancel');
        }
        const reply = await running;
        if (reply.error) {
          record({
            ok: false,
            code: codeOf(reply),
            message: JSON.stringify(reply.error),
          });
          break;
        }
        const report = reply.result as {
          exit: number;
          stop: { reason: string };
        };
        m.advancesOk++;
        if (report.stop.reason === 'crashed') {
          m.crashedAdvances++;
        }
        record({ ok: true, code: `exit ${report.exit}` });
        break;
      }
      case 'reload': {
        const reply = await m.send('reload_page');
        if (!reply.error) {
          m.reloadsOk++;
          record({ ok: true });
        } else {
          // A reload whose page didn't boot was applied (its line is journaled).
          if (codeOf(reply) === 'clock_app_not_ready') {
            m.reloadsOk++;
          }
          record({ ok: false, code: codeOf(reply) });
        }
        break;
      }
      case 'command':
        record(await m.command(arg as Mode));
        break;
      case 'lease':
        record(await m.lease(arg as 'ok' | 'gone'));
        break;
      case 'kill':
      case 'killCommand': {
        const child = m.s.current as FakeChild | null;
        if (child && !child.closed && !child.dead && !m.s.busy) {
          m.die(child, { signal: 'SIGKILL' });
        }
        if (kind === 'killCommand') {
          // Inside the dead-but-open window (or just after it): never ran unless the page acknowledged it.
          await sleep(Math.floor(m.rand() * 31));
          record(await m.command('ok'));
        } else {
          record({ ok: true });
        }
        break;
      }
      case 'sigstop': {
        const child = m.s.current as FakeChild | null;
        if (child && !child.closed && !child.dead && !m.s.busy) {
          child.stop();
        }
        record({ ok: true });
        break;
      }
      case 'status':
      case 'cancel': {
        const started = Date.now();
        const reply = await m.send(
          kind === 'status' ? 'clock_status' : 'clock_cancel',
        );
        const took = Date.now() - started;
        record(
          took < 50 && (!reply.error || kind !== 'status')
            ? { ok: true }
            : {
                ok: false,
                code: 'slow',
                message: `${kind} took ${took} ms: ${JSON.stringify(reply).slice(0, 300)}`,
              },
        );
        break;
      }
      default:
        throw new Error(`unknown op ${op}`);
    }
  } catch (error) {
    record({
      ok: false,
      code: (error as { code?: string }).code ?? 'thrown',
      message: error instanceof Error ? error.stack : String(error),
    });
  }
}

const OPS: Array<[number, (r: () => number) => string]> = [
  [6, (r) => `advance:${[1, 5, 20, 45][Math.floor(r() * 4)]}f`],
  [1, () => 'advanceCancel'],
  [3, () => 'reload'],
  [5, () => 'command:ok'],
  [2, () => 'command:nav'],
  [1, () => 'command:hang'],
  [1, () => 'command:hangAfter'],
  [1, () => 'command:crash'],
  [1, () => 'command:frameHang'],
  [1, () => 'command:frameNav'],
  [1, () => 'command:navSpin'],
  [1, () => 'lease:ok'],
  [1, () => 'lease:gone'],
  [1, () => 'kill'],
  [1, () => 'killCommand'],
  [1, () => 'sigstop'],
  [1, () => 'status'],
  [2, () => 'status'],
  [1, () => 'cancel'],
];
const OPS_TOTAL = OPS.reduce((sum, [w]) => sum + w, 0);

function pick(r: () => number): string {
  let x = r() * OPS_TOTAL;
  for (const [weight, make] of OPS) {
    x -= weight;
    if (x < 0) {
      return make(r);
    }
  }
  return 'status';
}

async function quiescent(m: Model, what: string): Promise<void> {
  const deadline = Date.now() + 4 * WATCHDOG_MS + 8_000;
  // A hung command waits for the watchdog; then the relaunch it causes.
  for (let settled = 0; settled < 3; ) {
    if (Date.now() > deadline) {
      throw new Error(
        `${what}: still busy (${m.s.state}: ${m.s.busyMessage()})`,
      );
    }
    await sleep(10);
    // A killed page's channel closes up to 100 ms later; its relaunch follows.
    const dying = m.h.children.some((child) => child.dead && !child.closed);
    settled = m.s.busy || dying ? 0 : settled + 1;
  }
}

async function checkInvariants(m: Model, what: string): Promise<void> {
  await quiescent(m, what);
  for (const outcome of m.outcomes.splice(0)) {
    const fine =
      outcome.ok ||
      (outcome.code != null && EXPECTED_REFUSALS.has(outcome.code));
    if (!fine && outcome.detail) {
      m.dump = outcome.detail;
    }
    const { detail: _detail, ...shown } = outcome;
    expect(fine, `${what}: ${JSON.stringify(shown)}`).toBe(true);
  }
  const alive = m.aliveChildren();
  expect(alive.length, `${what}: alive children`).toBeLessThanOrEqual(1);
  if (m.s.describe().state !== 'no_page') {
    expect(alive.length, `${what}: a page is up`).toBe(1);
  }
  const status = (await m.send('clock_status')).result as {
    journal: { file: string };
  };
  expect(status, `${what}: status answers`).toBeTruthy();
  expect(
    (await m.send('clock_cancel')).result,
    `${what}: cancel answers`,
  ).toEqual({
    cancelled: false,
    advance: null,
  });
  const journal = fs.readFileSync(status.journal.file, 'utf8');
  journalAccuracy(m, what, journal.trimEnd().split('\n'));
}

function journalAccuracy(m: Model, what: string, all: string[]): void {
  const lines = all;
  const seen: number[] = [];
  for (const line of lines) {
    const match = /"value":"[a-zA-Z]+~(\d+)"/.exec(line);
    if (line.startsWith("iwsdk 'ecs' 'set-component'") && match) {
      seen.push(Number(match[1]));
    }
  }
  // Exactly the commands a page acknowledged (started running), in that order.
  expect(seen, `${what}: journal == commands the page ran`).toEqual(
    m.dispatched,
  );
  const acked = m.launchOrder.flatMap((child) =>
    child.delivered.flatMap(({ method, params }) => {
      const p = params as { method?: string; params?: { value?: unknown } };
      const match =
        method === 'pageCommand' && p.method === 'ecs_set_component'
          ? /~(\d+)$/.exec(String(p.params?.value))
          : null;
      return match ? [Number(match[1])] : [];
    }),
  );
  expect(seen, `${what}: journal == acknowledged commands`).toEqual(acked);
  for (const r of m.cmdResults) {
    const n = seen.filter((uid) => uid === r.uid).length;
    if (r.code === 'clock_page_replaced' && r.outcome === 'not_executed') {
      expect(
        n,
        `${what}: command ${r.uid} (not_executed) journaled ${n} times`,
      ).toBe(0);
    } else if (r.ok || r.code === 'clock_page_replaced') {
      expect(
        n,
        `${what}: command ${r.uid} (${r.code ?? 'ok'}${r.outcome ? `, ${r.outcome}` : ''}) journaled ${n} times`,
      ).toBe(1);
    } else if (r.code === 'clock_busy' || r.code === 'clock_app_not_ready') {
      expect(
        n,
        `${what}: refused command ${r.uid} (${r.code}) journaled ${n} times`,
      ).toBe(0);
    }
  }
  const count = (prefix: string) =>
    lines.filter((line) => line.startsWith(prefix)).length;
  expect(count("iwsdk 'clock' 'advance'"), `${what}: advance lines`).toBe(
    m.advancesOk,
  );
  expect(
    lines.filter((line) => line === "iwsdk 'browser' 'reload'").length,
    `${what}: reload lines`,
  ).toBe(m.reloadsOk);
  expect(count("iwsdk 'browser' 'run'"), `${what}: browser run lines`).toBe(
    m.leasesJournaled,
  );
  const relaunches = all.filter((l) =>
    l.startsWith('# --- relaunched:'),
  ).length;
  expect(relaunches, `${what}: exactly one relaunch per page loss`).toBe(
    m.losses,
  );
  const pages = lines
    .map((line) => /^# --- page (\d+)/.exec(line))
    .filter((match): match is RegExpExecArray => match != null)
    .map((match) => Number(match[1]));
  for (let i = 1; i < pages.length; i++) {
    expect(
      pages[i],
      `${what}: page comments ${pages.join(',')}`,
    ).toBeGreaterThan(pages[i - 1]!);
  }
  for (let i = 1; i < m.launchOrder.length; i++) {
    const previous = m.launchOrder[i - 1]!;
    const next = m.launchOrder[i]!;
    expect(
      next.init.dateBaseMs + 0.5,
      `${what}: Date.now() ran backwards from child ${previous.pid} (page ${previous.init.page}) to ${next.pid} (page ${next.init.page})`,
    ).toBeGreaterThanOrEqual(previous.init.dateBaseMs + previous.timeMs);
  }
}

async function runSeed(seed: number, steps: number): Promise<void> {
  const rand = mulberry32(seed);
  const m = new Model(rand);
  try {
    await m.s.start();
    const downAt = rand() < 0.25 ? Math.floor(rand() * steps) : -1;
    for (let step = 0; step < steps; step++) {
      const count = 1 + Math.floor(rand() * 3);
      const ops = Array.from({ length: count }, () => pick(rand));
      if (step === downAt) {
        m.log.push(`${step}: ${ops.join(' | ')} | devDown`);
        const running = ops.map(async (op, i) => {
          if (i > 0) {
            await sleep(Math.floor(rand() * 8));
          }
          await perform(m, op);
        });
        await sleep(Math.floor(rand() * 10));
        m.closeCalledAt = Date.now();
        await m.s.close();
        m.closedAt = Date.now();
        await Promise.all(running);
        for (const outcome of m.outcomes.splice(0)) {
          const fine =
            outcome.ok ||
            (outcome.code != null &&
              (EXPECTED_REFUSALS.has(outcome.code) ||
                outcome.code === 'clock_runtime_lost'));
          expect(
            fine,
            `seed ${seed} dev down: ${JSON.stringify({ ...outcome, detail: undefined })}`,
          ).toBe(true);
        }
        await sleep(WATCHDOG_MS * 2);
        expect(m.lateReplies, `seed ${seed}: replies after close()`).toEqual(
          [],
        );
        expect(
          m.aliveChildren(),
          `seed ${seed}: children after dev down`,
        ).toEqual([]);
        expect(m.s.childCount).toBe(0);
        return;
      }
      m.log.push(`${step}: ${ops.join(' | ')}`);
      trace(`step ${step}: ${ops.join(' | ')}`);
      const crashedBefore = m.crashedAdvances;
      await Promise.all(
        ops.map(async (op, i) => {
          if (i > 0) {
            await sleep(Math.floor(rand() * 8));
          }
          await perform(m, op);
        }),
      );
      if (m.crashedAdvances > crashedBefore) {
        expect(
          ops.some(
            (op) =>
              op === 'kill' ||
              op === 'killCommand' ||
              op === 'sigstop' ||
              op === 'command:crash',
          ),
          `seed ${seed} step ${step} (${ops.join(' | ')}): an advance answered crashed with no crash in the step`,
        ).toBe(true);
      }
      await checkInvariants(
        m,
        `seed ${seed} step ${step} (${ops.join(' | ')})`,
      );
    }
    if (m.s.describe().state === 'no_page') {
      await m.send('reload_page');
    }
    m.closeCalledAt = Date.now();
    await m.s.close();
    m.closedAt = Date.now();
    await sleep(5);
    expect(m.aliveChildren(), `seed ${seed}: children after close`).toEqual([]);
    expect(codeOf(await m.send('clock_advance', { length: '1f' }))).toBe(
      'clock_runtime_lost',
    );
    expect(m.lateReplies).toEqual([]);
  } catch (error) {
    const dumpFile = path.join(os.tmpdir(), `iwsdk-session-fuzz-${seed}.txt`);
    const runs = fs.existsSync(m.h.clockRoot)
      ? fs
          .readdirSync(m.h.clockRoot)
          .filter((name) => name.startsWith('run-'))
          .sort((a, b) => Number(a.slice(4)) - Number(b.slice(4)))
      : [];
    const journals = runs
      .slice(-2)
      .map(
        (name) =>
          `--- ${name}\n${fs.readFileSync(path.join(m.h.clockRoot, name, 'journal.log'), 'utf8')}`,
      )
      .join('\n');
    const children = m.h.children
      .map(
        (child) =>
          `${child.pid} p${child.init.page} ${child.url} exited=${child.exited}`,
      )
      .join('\n');
    fs.writeFileSync(
      dumpFile,
      `${(error as Error).message}\n\n${m.log.join('\n')}\n\nchildren:\n${children}\nlogs:\n${m.h.logs.join('\n')}\n\n${journals}\n\n${m.dump}\n`,
    );
    throw Object.assign(error as Error, {
      message: `${(error as Error).message}\nseed ${seed} (details: ${dumpFile}), steps:\n${m.log.join('\n')}`,
    });
  } finally {
    await m.s.close();
    m.h.cleanup();
  }
}

describe('NodeSession: concurrency fuzzer (fake children, handle() directly)', () => {
  for (const seed of SEEDS) {
    it(
      `seed ${seed}: ${STEPS} steps of overlapping requests keep every invariant`,
      async () => {
        await runSeed(seed, STEPS);
      },
      Number(
        process.env.IWSDK_CLOCK_FUZZ_TIMEOUT_MS ?? (LONG ? 600_000 : 60_000),
      ),
    );
  }
});
