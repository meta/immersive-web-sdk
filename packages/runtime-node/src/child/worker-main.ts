/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Entry of a Worker's thread: one worker realm (worker preludes, image and canvas2d natives, net with blocking
 * requests, workers for nested workers), its script loaded from the dev server, then message delivery starts on the
 * global's port. Logs and errors go to the creating thread as control messages, labelled with the worker.
 */
import {
  type MessagePort,
  parentPort,
  Worker,
  workerData,
} from 'node:worker_threads';
import { DELIVERY_BUDGET } from '../clock-protocol.js';
import { MessageCounters, ThreadClock, inTask } from './agent-clock.js';
import { RuntimeEnvironment } from './environment.js';
import { gateNativeCompletions } from './native-ordering.js';
import { cryptoNatives, createNetNatives, deviceNatives } from './natives.js';
import { Realm, type RealmEvents, describeError } from './realm.js';
import { SyncFetcher } from './sync-fetch.js';
import {
  type WorkerControlMessage,
  type WorkerRoundMessage,
  type WorkerSpec,
  type WorkerThreadConfig,
  type WorkersNatives,
  createWorkersNatives,
} from './workers.js';

const { spec, config, insidePort } = workerData as {
  spec: WorkerSpec;
  config: WorkerThreadConfig;
  insidePort: MessagePort;
};

const post = (message: WorkerControlMessage) =>
  parentPort!.postMessage(message);

const env = new RuntimeEnvironment({
  origin: config.origin,
  addonPath: config.addonPath,
  bootstrapPath: config.bootstrapPath,
  preludePaths: config.preludePaths,
  sensitiveValues: config.sensitiveValues,
});
const syncFetcher = new SyncFetcher(config.origin);

/**
 * Agent time: this worker's virtual clock. It moves only when the creator runs a round (see runRound); between
 * rounds the worker is frozen, and messages to it wait in its inbox.
 */
const agentConfig = config.agent;
const notes = new Set<string>();
const counters = new MessageCounters(agentConfig.counters);
const clock = new ThreadClock({
  seed: agentConfig.seed,
  dateBaseMs: agentConfig.dateBaseMs,
  startMs: agentConfig.startMs ?? 0,
  notes,
  counters,
});

async function reportError(error: unknown, rejection: boolean): Promise<void> {
  const described = await env.describeError(error);
  post({ kind: 'pageerror', ...described, label: spec.label, rejection });
  if (rejection) {
    // An unhandled rejection stays in the worker (Chromium logs it there as "Uncaught (in promise)"); only an
    // uncaught exception fires `error` at the Worker object in the creator (HTML "report an exception").
    return;
  }
  const where = /\(?((?:https?|blob|data):[^\s()]*?):(\d+):(\d+)\)?/.exec(
    described.stack,
  );
  post({
    kind: 'error',
    message: `Uncaught ${described.name}: ${described.message}`,
    filename: where?.[1] ?? spec.url,
    lineno: Number(where?.[2] ?? 0),
    colno: Number(where?.[3] ?? 0),
    label: spec.label,
  });
}

function closeSelf(): void {
  realm.close();
  syncFetcher.close();
  process.exit(0);
}

const requestFailed: RealmEvents['requestFailed'] = (
  url,
  method,
  failure,
  type,
) =>
  post({
    kind: 'requestfailed',
    url: env.redact(url),
    method,
    failure: env.redact(failure),
    label: spec.label,
    type,
  });

let workers: WorkersNatives;
const realm = new Realm({
  time: clock.realmTime(
    'worker',
    spec.id,
    spec.creator ? { creator: spec.creator } : {},
  ),
  kind: 'worker',
  label: spec.label,
  contextName: `IWSDK ${spec.label}`,
  url: spec.url,
  origin: config.origin,
  documentSource: null,
  bootstrap: env.bootstrap,
  preludes: env.preludes,
  addon: env.addon,
  modules: ['image', 'canvas2d'],
  http: env.http,
  sourceMaps: env.sourceMaps,
  inspectorSessions: () => 0,
  events: {
    log: (level, text) =>
      post({
        kind: 'log',
        level,
        // A stack printed into the text names the worker's sources (this thread has the worker's maps).
        text: env.redact(
          text.includes('\n    at ') ? env.sourceMaps.mapStack(text) : text,
        ),
        label: spec.label,
      }),
    error: (error, kind) =>
      void reportError(error, kind === 'unhandledrejection'),
    requestFailed,
    frameRequested: () => {},
  },
  hostNatives: (r) => {
    workers = createWorkersNatives({
      realm: r,
      origin: config.origin,
      agent: {
        counters,
        realmIndex: spec.id,
        now: () => clock.timeMs,
        notes,
      },
      spawn: (child: WorkerSpec, port: MessagePort) =>
        new Worker(new URL('./worker-main.js', import.meta.url), {
          workerData: {
            spec: child,
            config: {
              ...config,
              agent: { ...agentConfig, startMs: clock.timeMs },
            },
            insidePort: port,
          },
          transferList: [port],
          name: child.label,
          stdout: false,
          stderr: false,
        }),
      onControl: (_child, message) => post(message),
      onLifecycle: (phase, child) =>
        post({
          kind: 'nested',
          event: phase,
          id: child.id,
          url: child.url,
          name: child.name,
        }),
      self: {
        spec,
        insidePort,
        readScript: (url: string) => {
          const r = syncFetcher.fetch(url, {
            method: 'GET',
            headers: [['accept', '*/*']],
            body: null,
            timeoutMs: 60_000,
          });
          if (!r.ok || r.status !== 200) {
            if (!r.ok) {
              requestFailed(url, 'GET', r.message, 'script');
            }
            const DOMExceptionCtor = realm.global
              .DOMException as typeof DOMException;
            throw new DOMExceptionCtor(
              `The script at '${url}' failed to load.`,
              'NetworkError',
            );
          }
          const text = Buffer.from(r.body).toString('utf8');
          env.sourceMaps.register(url, text);
          return text;
        },
        closeSelf,
        forwardError: (message, filename, lineno, colno) =>
          post({
            kind: 'error',
            message,
            filename,
            lineno,
            colno,
            label: spec.label,
          }),
      },
    });
    return {
      net: createNetNatives({
        realm: r,
        http: env.http,
        origin: config.origin,
        onRequestFailed: requestFailed,
        syncFetch: (url, init) => syncFetcher.fetch(url, init),
      }),
      workers: workers.natives,
      crypto: cryptoNatives(clock.cryptoStream('worker', spec.id)),
      device: deviceNatives(true),
      config: { scope: 'worker', url: spec.url },
      app: {},
    };
  },
});

process.on('unhandledRejection', (reason, promise) =>
  realm.reportRejection(reason, promise),
);
process.on('rejectionHandled', (promise) => realm.rejectionHandled(promise));

async function loadScript(): Promise<void> {
  if (spec.type === 'module') {
    await realm.importModule(spec.url, spec.source ?? undefined);
  } else if (spec.source != null) {
    realm.runClassic(spec.source, spec.url);
  } else {
    await realm.loadClassic(spec.url);
  }
}

async function start(): Promise<void> {
  try {
    realm.boot();
    gateNativeCompletions(realm);
  } catch (error) {
    post({
      kind: 'loaderror',
      message: `worker realm failed to start: ${describeError(error)}`,
    });
    await reportError(error, false);
    post({ kind: 'booted' });
    return;
  }
  try {
    const loaded = loadScript();
    // The worker loads its script on its own (it is isolated: its timers can't fire and its inbox waits), delivering
    // its own loads as they finish, in its own op order.
    let done = false;
    loaded.then(
      () => (done = true),
      () => (done = true),
    );
    while (!done) {
      await clock.ops.waitOpen();
      const delivered = await inTask(() =>
        clock.ops.deliverWave(DELIVERY_BUDGET),
      );
      if (delivered === 0 && !done) {
        await new Promise((resolve) => setImmediate(resolve));
      }
    }
    await loaded;
  } catch (error) {
    if (/Failed to fetch|failed to load/.test(describeError(error))) {
      post({ kind: 'loaderror', message: describeError(error) });
    }
    await reportError(error, false);
  }
  workers.startSelfPort();
  post({ kind: 'booted' });
}

/**
 * Agent time: one round at the creator's virtual time `t`. The worker fires its timers due by `t`, delivers its own
 * finished host work and its inbox (stamp order), runs its own children's rounds, and repeats until nothing is left,
 * then reports. The creator waits for the report before it moves on, so workers run one at a time, in creation
 * order.
 */
async function runRound(t: number, budget: number): Promise<number> {
  const c = clock;
  let total = 0;
  while (total < budget) {
    const due = c.timers.nextDue();
    if (due !== undefined && due <= t) {
      c.timeMs = Math.max(c.timeMs, due);
      total += await inTask(() => c.timers.fireDue(c.timeMs, budget - total));
      continue;
    }
    await c.ops.waitOpen();
    let n = await inTask(() => c.ops.deliverWave(budget - total));
    total += n;
    if (n > 0) {
      continue;
    }
    await counters.settle(notes);
    if (c.ops.openCount > 0 || c.ops.hasDeliverable()) {
      // A woken Atomics.waitAsync became an op while messages settled: host work goes first.
      continue;
    }
    n = await inTask(() => workers.deliverInbox(budget - total));
    total += n;
    if (n > 0) {
      continue;
    }
    n = await workers.runRounds(c.timeMs, Math.max(1, budget - total));
    total += n;
    if (n > 0) {
      continue;
    }
    break;
  }
  c.timeMs = Math.max(c.timeMs, t);
  return total;
}

function earliest(
  a: number | undefined | null,
  b: number | null,
): number | null {
  if (a == null) {
    return b;
  }
  return b == null ? a : Math.min(a, b);
}

function takeNotes(): string[] {
  const out = [...notes];
  notes.clear();
  return out;
}

parentPort!.on('message', (message: WorkerRoundMessage) => {
  if (message?.kind !== 'round') {
    return;
  }
  runRound(message.t, message.budget).then(
    (deliveries) =>
      post({
        kind: 'roundDone',
        deliveries,
        nextDue: earliest(clock.timers.nextDue(), workers.childrenNextDue()),
        busy: clock.ops.openCount > 0 || workers.inboxSize() > 0,
        // This worker's notes (external mode, parked messages, GC observers) belong in the page's report.
        ...(notes.size > 0 ? { notes: takeNotes() } : {}),
      }),
    (error) => {
      void reportError(error, false);
      post({ kind: 'roundDone', deliveries: 0, nextDue: null, busy: false });
    },
  );
});

void start();
