/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * `ecs check-reload`: can each system be rebuilt from components? Tears every replaceable system down and builds it
 * again, at one moment of app time, and compares the world before and after: component values, the rendered image,
 * and what a missing cleanup leaves behind (entities, objects, subscriptions, listeners, timers, GPU resources).
 *
 * No frame passes, so physics, input and animation stay where they are. That is also its limit: a private field that
 * only matters to later frames goes unnoticed.
 */

import { EventDispatcher, WebGLRenderTarget, type World } from '@iwsdk/core';
import { captureEcsEntities, lastUpdateTime } from './ecs-debug-tools.js';
import type { HotSystems, SystemClass } from './hot-systems.js';

export interface ReloadFinding {
  kind: 'state' | 'image' | 'leftover' | 'error';
  message: string;
}

export interface CheckReloadResult {
  /** The result in one line. */
  verdict: string;
  /** Null when no system was checked. */
  clean: boolean | null;
  systems: Array<{
    system: string;
    file: string;
    clean: boolean;
    findings: ReloadFinding[];
  }>;
  /** Files whose edits reload the page, and why. */
  notReplaceable: Array<{ file: string; reason: string }>;
  notes: string[];
}

const WIDTH = 320;
const HEIGHT = 180;
const MAX_FIELDS = 5;

interface Observation {
  /** `entity component.field` to its serialized value. */
  fields: Map<string, string>;
  counts: Record<string, number>;
  image: Uint8Array | null;
}

export function ecsCheckReload(
  world: World,
  hot: HotSystems,
  params: Record<string, unknown> = {},
): CheckReloadResult {
  const wanted = params.system;
  const live = hot.live();
  const chosen = live.filter(
    ({ system }) => wanted === undefined || system.name === wanted,
  );
  if (wanted !== undefined && chosen.length === 0) {
    throw new Error(
      `No replaceable system is named ${String(wanted)}. There are: ${live.map(({ system }) => system.name).join(', ') || 'none'}.`,
    );
  }
  const notes: string[] = [];
  const notReplaceable = hot.notReplaceable();
  if (chosen.length === 0) {
    notes.push(
      notReplaceable.length > 0
        ? 'No registered system can be replaced in place: see notReplaceable.'
        : 'No replaceable systems. Set "dev": { "hotSystems": true } in iwsdk.config.json and export each registered system from a file under the project.',
    );
    return {
      verdict: `nothing checked. ${notes[0]}`,
      clean: null,
      systems: [],
      notReplaceable,
      notes,
    };
  }

  const classes = new Set<unknown>(live.map(({ system }) => system));
  const target = new WebGLRenderTarget(WIDTH, HEIGHT);
  try {
    const observe = () => observeWorld(world, classes, target);
    // Two looks without a rebuild. What differs between them changes by itself and says nothing about a rebuild.
    let before = observe();
    const again = observe();
    const unstable = new Set(
      [...before.fields.keys(), ...again.fields.keys()].filter(
        (key) => before.fields.get(key) !== again.fields.get(key),
      ),
    );
    if (unstable.size > 0) {
      notes.push(
        `Not compared, because they change when a system updates with no time passing: ${list([...unstable])}. Systems should scale changes by delta.`,
      );
    }
    const unstableCounts = new Set(
      Object.keys(again.counts).filter(
        (what) => before.counts[what] !== again.counts[what],
      ),
    );
    if (unstableCounts.size > 0) {
      notes.push(
        `Not counted, because an update with no time passing changes it: ${list([...unstableCounts])}.`,
      );
    }
    let compareImage = before.image !== null && again.image !== null;
    if (!compareImage) {
      notes.push('The image was not compared: the scene could not be drawn.');
    } else if (changedPixels(before.image!, again.image!) > 0) {
      compareImage = false;
      notes.push(
        'The image was not compared: it changes between two draws of the same frame.',
      );
    }
    before = again;

    const systems: CheckReloadResult['systems'] = [];
    for (const { file, system } of chosen) {
      const findings: ReloadFinding[] = [];
      const failure = rebuildTwice(hot, system, findings);
      let after: Observation | null = null;
      if (!failure) {
        try {
          after = observe();
          compare(
            before,
            after,
            unstable,
            unstableCounts,
            compareImage,
            findings,
          );
        } catch (error) {
          findings.push({ kind: 'error', message: `update failed: ${error}` });
        }
      }
      systems.push({
        system: system.name,
        file,
        clean: findings.length === 0,
        findings,
      });
      if (failure || !after) {
        notes.push('Stopped at the first failure. Reload the page.');
        break;
      }
      before = after;
    }
    const failed = systems.filter((entry) => !entry.clean);
    const clean = failed.length === 0;
    if (!clean) {
      notes.push(
        'What a system left behind stays until the page is reloaded (browser reload).',
      );
    }
    return {
      verdict: clean
        ? `clean, ${systems.length} rebuilt (${systems.map((s) => s.system).join(', ')})`
        : `${failed.length} of ${chosen.length} not rebuilt correctly: ${failed.map((s) => `${s.system}: ${s.findings[0]!.message}`).join('; ')}`,
      clean,
      systems,
      notReplaceable,
      notes,
    };
  } finally {
    target.dispose();
  }
}

/**
 * The second teardown shows what the first rebuild's `init` added and its `destroy` does not remove. Returns whether
 * the system could not be rebuilt.
 */
function rebuildTwice(
  hot: HotSystems,
  system: SystemClass,
  findings: ReloadFinding[],
): boolean {
  const effects = trackEffects();
  try {
    for (let i = 0; i < 2; i++) {
      const outcome = hot.rebuild(system);
      if (outcome.kind !== 'updated') {
        findings.push({
          kind: 'error',
          message:
            outcome.kind === 'error'
              ? `it did not start again: ${outcome.message}`
              : outcome.reason,
        });
        return true;
      }
      if (i === 0) {
        effects.mark();
      }
    }
    for (const what of effects.left()) {
      findings.push({
        kind: 'leftover',
        message: `${what} is not removed when the system is torn down`,
      });
    }
    return false;
  } finally {
    effects.stop();
  }
}

function observeWorld(
  world: World,
  classes: Set<unknown>,
  target: WebGLRenderTarget,
): Observation {
  const time = lastUpdateTime();
  // The checked systems project their components onto the scene. No time passes, so nothing advances.
  for (const system of world.getSystems()) {
    if (classes.has(system.constructor) && !system.isPaused) {
      system.update(0, time);
    }
  }
  const fields = new Map<string, string>();
  const entities = captureEcsEntities(world);
  for (const { entityIndex, name, components } of entities) {
    for (const [component, values] of Object.entries(components)) {
      for (const [field, value] of Object.entries(values)) {
        fields.set(
          `entity ${entityIndex}${name ? ` (${name})` : ''} ${component}.${field}`,
          JSON.stringify(value) ?? 'undefined',
        );
      }
    }
  }
  const image = draw(world, target);
  let objects = 0;
  world.scene.traverse(() => objects++);
  let subscriptions = 0;
  const queries = (
    world.queryManager as unknown as {
      queries: Map<string, { subscribers: Record<string, Set<unknown>> }>;
    }
  ).queries;
  for (const query of queries.values()) {
    for (const callbacks of Object.values(query.subscribers)) {
      subscriptions += callbacks.size;
    }
  }
  const { geometries, textures } = world.renderer.info.memory;
  return {
    fields,
    counts: {
      entities: entities.length,
      'scene objects': objects,
      'query subscriptions': subscriptions,
      geometries,
      textures,
    },
    image,
  };
}

/** Draws the scene off screen. Null when it cannot be drawn. */
function draw(world: World, target: WebGLRenderTarget): Uint8Array | null {
  const { renderer, scene, camera } = world;
  const previous = renderer.getRenderTarget();
  const xr = renderer.xr.enabled;
  try {
    renderer.xr.enabled = false;
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, camera);
    const pixels = new Uint8Array(WIDTH * HEIGHT * 4);
    renderer.readRenderTargetPixels(target, 0, 0, WIDTH, HEIGHT, pixels);
    return pixels;
  } catch {
    return null;
  } finally {
    renderer.setRenderTarget(previous);
    renderer.xr.enabled = xr;
  }
}

function compare(
  before: Observation,
  after: Observation,
  unstable: Set<string>,
  unstableCounts: Set<string>,
  compareImage: boolean,
  findings: ReloadFinding[],
): void {
  // An entity that appeared or went is the counts' to report, when they are stable.
  const same = !unstableCounts.has('entities');
  const changed = [
    ...new Set([...before.fields.keys(), ...after.fields.keys()]),
  ].filter(
    (key) =>
      !unstable.has(key) &&
      (same || (before.fields.has(key) && after.fields.has(key))) &&
      before.fields.get(key) !== after.fields.get(key),
  );
  if (changed.length > 0) {
    findings.push({
      kind: 'state',
      message: `component values changed: ${list(
        changed.map(
          (key) =>
            `${key} from ${before.fields.get(key) ?? 'absent'} to ${after.fields.get(key) ?? 'absent'}`,
        ),
      )}`,
    });
  }
  for (const [what, count] of Object.entries(after.counts)) {
    if (unstableCounts.has(what)) {
      continue;
    }
    const extra = count - before.counts[what]!;
    // Three.js uploads a rebuilt geometry or texture when it is next drawn, so one out of view is not counted yet.
    const lazy = what === 'geometries' || what === 'textures';
    if (extra > 0 || (extra < 0 && !lazy)) {
      findings.push({
        kind: 'leftover',
        message:
          extra > 0
            ? `two rebuilds left ${extra} more ${what}`
            : `two rebuilds lost ${-extra} ${what}`,
      });
    }
  }
  if (compareImage) {
    const pixels = after.image
      ? changedPixels(before.image!, after.image)
      : WIDTH * HEIGHT;
    if (pixels > 0) {
      findings.push({
        kind: 'image',
        message: `the image changed (${((100 * pixels) / (WIDTH * HEIGHT)).toFixed(1)}% of it): init does not rebuild all that the system shows`,
      });
    }
  }
}

function changedPixels(a: Uint8Array, b: Uint8Array): number {
  let count = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (
      a[i] !== b[i] ||
      a[i + 1] !== b[i + 1] ||
      a[i + 2] !== b[i + 2] ||
      a[i + 3] !== b[i + 3]
    ) {
      count++;
    }
  }
  return count;
}

function list(items: string[]): string {
  return items.length > MAX_FIELDS
    ? `${items.slice(0, MAX_FIELDS).join('; ')}; and ${items.length - MAX_FIELDS} more`
    : items.join('; ');
}

type Listen = (
  this: unknown,
  type: string,
  listener: unknown,
  options?: unknown,
) => unknown;

interface Effect {
  what: string;
  gone(): boolean;
}

/**
 * Records the event listeners (DOM and three.js, which UIKit elements use) and intervals added while it runs, and
 * which are still there.
 */
function trackEffects() {
  const effects: Effect[] = [];
  let marked: Effect[] = [];
  const removed: Array<[unknown, string, unknown, boolean]> = [];
  const cleared = new Set<unknown>();
  const undo: Array<() => void> = [];
  const capture = (options: unknown): boolean =>
    typeof options === 'object' && options !== null
      ? Boolean((options as AddEventListenerOptions).capture)
      : Boolean(options);

  // Wherever the page defines them: some runtimes give `window` its own.
  const owners = new Set<object>([EventDispatcher.prototype]);
  for (const target of [EventTarget.prototype, globalThis]) {
    let owner: object | null = target;
    while (owner && !Object.hasOwn(owner, 'addEventListener')) {
      owner = Object.getPrototypeOf(owner);
    }
    if (owner) {
      owners.add(owner);
    }
  }
  for (const owner of owners) {
    const listeners = owner as Record<string, Listen>;
    const { addEventListener: add, removeEventListener: remove } = listeners;
    listeners.addEventListener = function (type, listener, options) {
      const from = removed.length;
      const signal = (options as AddEventListenerOptions | undefined)?.signal;
      const target = this ?? globalThis;
      // An aborted signal goes away with its controller. Some runtimes listen to it themselves.
      if (listener && !(target instanceof AbortSignal)) {
        effects.push({
          what: `a "${type}" listener on ${target === globalThis ? 'window' : (target as object).constructor?.name || 'an object'}`,
          gone: () =>
            signal?.aborted === true ||
            removed
              .slice(from)
              .some(
                ([t, name, fn, c]) =>
                  t === target &&
                  name === type &&
                  fn === listener &&
                  c === capture(options),
              ),
        });
      }
      return add!.call(this, type, listener, options);
    };
    listeners.removeEventListener = function (type, listener, options) {
      removed.push([this ?? globalThis, type, listener, capture(options)]);
      return remove!.call(this, type, listener, options);
    };
    undo.push(() => {
      listeners.addEventListener = add!;
      listeners.removeEventListener = remove!;
    });
  }

  const page = globalThis as unknown as Record<string, (...a: any[]) => any>;
  const { setInterval: start, clearInterval: clear } = page;
  page.setInterval = (...args) => {
    const id = start!(...args);
    effects.push({ what: 'an interval', gone: () => cleared.has(id) });
    return id;
  };
  page.clearInterval = (id) => {
    cleared.add(id);
    return clear!(id);
  };
  undo.push(() => {
    page.setInterval = start!;
    page.clearInterval = clear!;
  });
  return {
    /** Everything added so far should be gone by `left()`. */
    mark() {
      marked = [...effects];
    },
    left: () => marked.filter((e) => !e.gone()).map((e) => e.what),
    stop: () => undo.forEach((restore) => restore()),
  };
}
