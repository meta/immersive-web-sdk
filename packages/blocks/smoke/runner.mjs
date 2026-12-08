/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Child process: boots a built IWSDK app (outDir from build.mjs) under the
// DOM/WebGL shims, drives frames, and prints one JSON line prefixed with
// "SMOKE_RESULT ".
//
// usage: node --enable-source-maps runner.mjs <outDir> [seconds]

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { installDomShim } from './dom-shim.mjs';

const outDir = path.resolve(process.argv[2]);
const simSeconds = Number(process.argv[3] ?? 3);
const projectDir = process.argv[4] ? path.resolve(process.argv[4]) : null;
const bootTimeoutMs = Number(process.env.SMOKE_BOOT_TIMEOUT_MS ?? 20000);
const FALL_LIMIT_M = 2;

const result = {
  ok: false,
  booted: false,
  worldCreated: false,
  frames: 0,
  simulatedSeconds: 0,
  errors: [],
  consoleErrors: [],
  network: [],
  player: null,
  camera: null,
  falling: false,
  interactables: [],
  panels: [],
  warnings: [],
  hiddenPanels: 0,
  notes: [],
};

const seen = new Set();
const srcHint = (stack = '') => {
  const m = stack.match(/\/src\/[^\s):]+:\d+(:\d+)?/);
  return m ? m[0].replace(/^\//, '') : undefined;
};
const recordError = (kind, err) => {
  const message = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  const key = kind + message;
  if (seen.has(key)) return;
  seen.add(key);
  const stack = err instanceof Error ? err.stack : undefined;
  result.errors.push({
    kind,
    message,
    at: srcHint(stack),
    stack: stack?.split('\n').slice(0, 8).join('\n'),
  });
};

process.on('uncaughtException', (err) => recordError('uncaughtException', err));
process.on('unhandledRejection', (err) => recordError('unhandledRejection', err));

const origConsoleError = console.error.bind(console);
const origConsoleWarn = console.warn.bind(console);
const fmt = (args) =>
  args.map((a) => (a instanceof Error ? `${a.name}: ${a.message}` : typeof a === 'string' ? a : (() => { try { return JSON.stringify(a); } catch { return String(a); } })())).join(' ');
console.error = (...args) => {
  if (result.consoleErrors.length < 50) {
    const err = args.find((a) => a instanceof Error);
    result.consoleErrors.push({ message: fmt(args).slice(0, 500), at: srcHint(err?.stack) });
  }
};
console.warn = () => {};
console.log = () => {};
console.info = () => {};
console.debug = () => {};

const shim = installDomShim({
  rootDir: outDir,
  onNetwork: (u) => {
    if (result.network.length < 50) result.network.push(u);
  },
  onFrameError: (err) => recordError('uncaughtException (animation frame)', err),
  onWorkerError: (href, err) => recordError(`workerError(${href.startsWith('data:') ? 'inline' : path.basename(new URL(href).pathname)})`, err),
});

// Instrumentation hooks (see build.mjs).
let resolvedWorld = null;
let baseline = null;
globalThis.__IWSDK_SMOKE__ = {
  onCreateStart() {},
  onCreateResolved(w) {
    resolvedWorld = w;
    result.worldCreated = true;
    // Baseline = where the app put the rig/camera when World.create() resolved,
    // before any frame-driven locomotion/physics moved it.
    try {
      baseline = { player: w.player ? vec(w.player) : null, camera: w.camera ? vec(w.camera) : null };
    } catch {
      /* ignore */
    }
  },
  onCreateRejected(err) {
    recordError('World.create rejected', err);
  },
};

// Recreate the containers declared in index.html (e.g. #scene-container).
const html = readFileSync(path.join(outDir, 'index.html'), 'utf8');
for (const m of html.matchAll(/<(\w+)[^>]*\bid="([^"]+)"/g)) {
  const el = document.createElement(m[1]);
  el.setAttribute('id', m[2]);
  document.body.appendChild(el);
}
const entries = [...html.matchAll(/<script[^>]*type="module"[^>]*src="([^"]+)"/g)].map((m) => m[1]);
if (!entries.length) {
  result.notes.push('no module script in built index.html');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function vec(obj) {
  const p = obj.getWorldPosition ? obj.getWorldPosition(new obj.position.constructor()) : obj.position;
  return [p.x, p.y, p.z].map((n) => Math.round(n * 1000) / 1000);
}

function finish(code) {
  const out = JSON.stringify(result);
  process.stdout.write(`SMOKE_RESULT ${out}\n`);
  // Give stdout a moment, then hard exit (workers, timers, sockets).
  setTimeout(() => process.exit(code), 50);
}

const hardTimer = setTimeout(() => {
  result.notes.push('runner hard timeout');
  finish(3);
}, bootTimeoutMs + simSeconds * 1000 * 20 + 10000);
hardTimer.unref?.();

try {
  for (const src of entries) {
    const url = new URL(src, pathToFileURL(path.join(outDir, 'index.html'))).href;
    await import(url).catch((err) => recordError('entry import failed', err));
  }

  // Phase 1: boot in real time, pumping animation frames like a browser would,
  // until World.create() resolves (or fails / times out), then let the app's
  // .then() callback and pending loads settle.
  const bootStart = Date.now();
  while (!resolvedWorld && Date.now() - bootStart < bootTimeoutMs) {
    if (result.errors.some((e) => e.kind === 'World.create rejected' || e.kind === 'entry import failed')) break;
    shim.runAnimationFrame();
    await sleep(16);
  }
  const world = resolvedWorld ?? globalThis.__IWSDK_SMOKE_WORLDS__?.[0] ?? null;
  if (!resolvedWorld && !result.errors.some((e) => e.kind === 'World.create rejected')) {
    result.notes.push(
      world
        ? `World.create() did not resolve within ${bootTimeoutMs} ms (asset/level load hang?)`
        : 'no World was constructed (entry did not reach World.create?)',
    );
  }
  // Settle ~1 s: the app's .then() often awaits more loads (UIKitML panels).
  for (let i = 0; i < 60; i++) {
    shim.runAnimationFrame();
    await sleep(16);
  }
  result.booted = Boolean(resolvedWorld);

  if (world) {
    // Phase 2: fixed 60 Hz frames (deterministic deltas on a virtual clock),
    // paced in real time.
    shim.enableVirtualClock();
    const player = world.player;
    const camera = world.camera;

    // Start-view inspection (what the user sees first), before the sim moves things.
    let THREE = null;
    try {
      const req = createRequire(path.join(projectDir ?? outDir, 'package.json'));
      THREE = await import(pathToFileURL(req.resolve('three')).href);
    } catch (err) {
      result.notes.push(`three not resolvable for inspection: ${err.message}`);
    }
    let inspectWorld = null;
    let startView = null;
    try {
      ({ inspectWorld } = await import('./inspect.mjs'));
      startView = inspectWorld(world, THREE);
    } catch (err) {
      result.notes.push(`inspect failed: ${err.message}`);
      if (process.env.SMOKE_DEBUG) result.notes.push(String(err.stack));
    }

    // Baseline = post-boot pose (after the app's World.create().then() ran and
    // placed the rig). The pose at World.create() resolution is reported too.
    const p0 = player ? vec(player) : null;
    const c0 = camera ? vec(camera) : null;
    let pMin = p0?.[1] ?? 0;
    let pMax = pMin;
    let cMin = c0?.[1] ?? 0;
    let cMax = cMin;
    const frames = Math.round(simSeconds * 60);
    for (let i = 0; i < frames; i++) {
      shim.advance(1000 / 60);
      const ran = shim.runAnimationFrame();
      if (ran) result.frames += 1;
      // Real-time pacing: worker-hosted engines (locomotor, physics) step on
      // their own setTimeout clocks, so simulated seconds must be real seconds.
      await sleep(16);
      if (player) {
        const y = vec(player)[1];
        pMin = Math.min(pMin, y);
        pMax = Math.max(pMax, y);
      }
      if (camera) {
        const y = vec(camera)[1];
        cMin = Math.min(cMin, y);
        cMax = Math.max(cMax, y);
      }
    }
    result.simulatedSeconds = Math.round((result.frames / 60) * 100) / 100;

    // Inspect again after the sim. A panel only counts as hidden if it was
    // hidden at both points (filters out panels still gliding into place).
    if (startView) {
      let endView = null;
      try {
        endView = inspectWorld(world, THREE);
      } catch {
        /* ignore */
      }
      const endById = new Map((endView?.panels ?? []).map((p) => [p.entity, p]));
      for (const p of startView.panels) {
        const e = endById.get(p.entity);
        if (e) p.end = { position: e.position, inView: e.inView, occluded: e.occluded, hidden: e.hidden };
        p.hidden = Boolean(p.hidden && (!e || e.hidden));
      }
      result.interactables = endView?.interactables ?? startView.interactables;
      result.panels = startView.panels;
      const hiddenNames = new Set(startView.panels.filter((p) => p.hidden).map((p) => p.name ?? `entity ${p.entity}`));
      result.warnings.push(...startView.warnings.filter((w) => [...hiddenNames].some((n) => w.includes(`"${n}"`))));
    }
    if (result.frames === 0) {
      result.notes.push(
        result.errors.length
          ? 'render loop had already stopped before the simulated window (see errors)'
          : 'render loop never ran (setAnimationLoop not called?)',
      );
    }
    else if (result.frames < frames) result.notes.push(`render loop stopped after ${result.frames} of ${frames} frames`);
    if (player) {
      const p1 = vec(player);
      result.player = { atCreate: baseline?.player, start: p0, end: p1, minY: pMin, maxY: pMax, driftY: Math.round((p1[1] - p0[1]) * 1000) / 1000 };
    }
    if (camera) {
      const c1 = vec(camera);
      result.camera = { atCreate: baseline?.camera, start: c0, end: c1, minY: cMin, maxY: cMax, driftY: Math.round((c1[1] - c0[1]) * 1000) / 1000 };
    }
    const drift = (r) => (r ? Math.max(Math.abs(r.start[1] - r.minY), Math.abs(r.maxY - r.start[1])) : 0);
    result.falling = drift(result.player) > FALL_LIMIT_M || drift(result.camera) > FALL_LIMIT_M;
    if (result.falling) {
      const r = result.player ?? result.camera;
      result.warnings = [
        ...(result.warnings ?? []),
        `player rig moved ${Math.round((r.end[1] - r.start[1]) * 10) / 10} m vertically in ${result.simulatedSeconds} s (falling? missing floor / LocomotionEnvironment?)`,
      ];
    }
  }
} catch (err) {
  recordError('runner', err);
}

result.workers = shim.workers();
result.hiddenPanels = (result.panels ?? []).filter((p) => p.hidden).length;
result.ok = result.booted && result.errors.length === 0 && !result.falling && result.frames > 0;
finish(result.ok ? 0 : 1);
