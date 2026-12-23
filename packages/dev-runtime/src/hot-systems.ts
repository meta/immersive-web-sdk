/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Replaces edited systems in the running world (`dev.hotSystems`). vite-plugin-dev adds a footer to each source file
 * with systems; it reports the file's classes here every time the file is evaluated. The first report is the app
 * loading. A later one is an edit: the registered instances are torn down and built again from the new classes, on
 * the same page, with every entity and component left alone.
 *
 * The system has to do its part: undo in `destroy` (or `cleanupFuncs`) what `init` did, and build in `init` from
 * current component values. `ecs check-reload` tests that (check-reload.ts).
 */

import type { System, World } from '@iwsdk/core';

export type SystemInstance = System<any, any>;
export interface SystemClass {
  new (...args: any[]): SystemInstance;
  schema: Record<string, { type: unknown; default: unknown }>;
}

/** One evaluation of a source file: its exported systems, or why it cannot be replaced in place. */
interface ModuleReport {
  file: string;
  systems?: Record<string, SystemClass>;
  reason?: string;
}

/** What an edit did. `error`: the new code failed and the old systems run again. */
export type HotOutcome =
  | { kind: 'updated'; systems: string[] }
  | { kind: 'reload'; reason: string }
  | { kind: 'error'; message: string };

interface Slot {
  instance: SystemInstance;
  old: SystemClass;
  next: SystemClass;
  index: number;
}

const GLOBAL = '__IWSDK_HOT_SYSTEMS__';

export class HotSystems {
  private world: World | null = null;
  private readonly modules = new Map<string, Record<string, SystemClass>>();
  private readonly skipped = new Map<string, string>();
  private readonly outcomes = new Map<string, HotOutcome>();
  /** Each replaced class to its successor: app code that imported the old class still finds the system. */
  private readonly successors = new WeakMap<SystemClass, SystemClass>();
  private lookupsPatched = false;

  /** @param settle Acts on an edit's outcome. On agent time the host reads it instead (`takeOutcome`). */
  constructor(private readonly settle: (file: string, o: HotOutcome) => void) {}

  attach(world: World): void {
    this.world = world;
    this.lookupsPatched = false;
  }

  /** Called by the footer, at the end of a file's evaluation. */
  push(report: ModuleReport): void {
    const { file, systems } = report;
    const live = this.modules.get(file);
    if (!live) {
      if (systems) {
        this.modules.set(file, systems);
        this.skipped.delete(file);
      } else {
        this.skipped.set(file, report.reason ?? 'it cannot be replaced');
      }
      return;
    }
    const outcome: HotOutcome = systems
      ? this.replace(live, systems)
      : { kind: 'reload', reason: report.reason ?? 'it cannot be replaced' };
    if (outcome.kind === 'updated') {
      this.modules.set(file, systems!);
    }
    this.outcomes.set(file, outcome);
    this.settle(file, outcome);
  }

  /** The outcome of the last edit to `file`, once. */
  takeOutcome(file: string): HotOutcome | undefined {
    const outcome = this.outcomes.get(file);
    this.outcomes.delete(file);
    return outcome;
  }

  /** Registered systems that an edit can replace, in update order. */
  live(): Array<{ file: string; system: SystemClass }> {
    const files = new Map<unknown, string>();
    for (const [file, systems] of this.modules) {
      for (const system of Object.values(systems)) {
        files.set(system, file);
      }
    }
    return (this.world?.getSystems() ?? []).flatMap((instance) => {
      const file = files.get(instance.constructor);
      return file
        ? [{ file, system: instance.constructor as unknown as SystemClass }]
        : [];
    });
  }

  /** Files with systems whose edits reload the page, and why. */
  notReplaceable(): Array<{ file: string; reason: string }> {
    return [...this.skipped].map(([file, reason]) => ({ file, reason }));
  }

  /** Tears a registered system down and builds it again from the same class. */
  rebuild(system: SystemClass): HotOutcome {
    return this.replace({ system }, { system });
  }

  private replace(
    old: Record<string, SystemClass>,
    next: Record<string, SystemClass>,
  ): HotOutcome {
    const names = Object.keys(old);
    const changed = [
      ...names.filter((name) => !(name in next)),
      ...Object.keys(next).filter((name) => !(name in old)),
    ];
    if (changed.length > 0) {
      return {
        kind: 'reload',
        reason: `its exports changed (${changed.join(', ')})`,
      };
    }
    const olds = new Set<unknown>(Object.values(old));
    const slots: Slot[] = [];
    for (const [index, instance] of this.systems().entries()) {
      const name = names.find((n) => old[n] === instance.constructor);
      if (name) {
        slots.push({ instance, old: old[name]!, next: next[name]!, index });
      } else if ([...olds].some((c) => instance instanceof (c as any))) {
        return {
          kind: 'reload',
          reason: `${instance.constructor.name} in another file extends one of its systems`,
        };
      }
    }

    for (const slot of [...slots].reverse()) {
      try {
        slot.instance.destroy();
        this.world!.endQuerySubscriptions(slot.instance);
      } catch (error) {
        return {
          kind: 'reload',
          reason: `${slot.old.name} failed to clean up (${text(error)})`,
        };
      }
      remove(this.systems(), slot.instance);
    }
    const failure = this.build(slots, 'next');
    if (failure) {
      const rollback = this.build(slots, 'old');
      return rollback
        ? {
            kind: 'reload',
            reason: `the previous version did not start again (${rollback})`,
          }
        : { kind: 'error', message: failure };
    }
    for (const name of names) {
      if (old[name] !== next[name]) {
        this.successors.set(old[name]!, next[name]!);
        this.patchLookups();
      }
    }
    return { kind: 'updated', systems: slots.map((slot) => slot.next.name) };
  }

  /** Builds every slot from its new or old class, each at its old place in the update order. All or none. */
  private build(slots: Slot[], version: 'next' | 'old'): string | null {
    const built: SystemInstance[] = [];
    for (const slot of slots) {
      const Class = slot[version];
      try {
        const instance = this.register(Class, slot);
        built.push(instance);
        remove(this.systems(), instance);
        this.systems().splice(slot.index, 0, instance);
        instance.isPaused = slot.instance.isPaused;
      } catch (error) {
        for (const instance of built.reverse()) {
          release(instance);
          this.world!.endQuerySubscriptions(instance);
          remove(this.systems(), instance);
        }
        return `${Class.name}: ${text(error)}`;
      }
    }
    return null;
  }

  /** The array the world iterates. Edits arrive between frames, never during an update. */
  private systems(): SystemInstance[] {
    return (this.world?.getSystems() ?? []) as unknown as SystemInstance[];
  }

  private register(Class: SystemClass, slot: Slot): SystemInstance {
    // The world adds a system only after its init returned. Hold the instance here, so that one whose init throws
    // can still undo what it did.
    let instance: SystemInstance | undefined;
    const own = Object.getOwnPropertyDescriptor(Class.prototype, 'init');
    const init = Class.prototype.init;
    Object.defineProperty(Class.prototype, 'init', {
      configurable: true,
      writable: true,
      value(this: SystemInstance) {
        instance = this;
        return init.call(this);
      },
    });
    try {
      this.world!.registerSystem(Class as any, {
        priority: slot.instance.priority,
        configData: keptConfig(slot.instance, slot.old, Class) as any,
      });
    } catch (error) {
      if (instance) {
        release(instance);
      }
      throw error;
    } finally {
      if (own) {
        Object.defineProperty(Class.prototype, 'init', own);
      } else {
        delete (Class.prototype as { init?: unknown }).init;
      }
    }
    if (!instance) {
      throw new Error('the world did not register it');
    }
    return instance;
  }

  /** App code keeps the class it imported at startup. Make the world's lookups follow it to the current one. */
  private patchLookups(): void {
    if (this.lookupsPatched || !this.world) {
      return;
    }
    this.lookupsPatched = true;
    const world = this.world as any;
    for (const method of [
      'getSystem',
      'hasSystem',
      'registerSystem',
      'unregisterSystem',
    ]) {
      const original = world[method].bind(world);
      world[method] = (system: SystemClass, ...rest: unknown[]) => {
        let current = system;
        for (;;) {
          const successor = this.successors.get(current);
          if (!successor) {
            return original(current, ...rest);
          }
          current = successor;
        }
      };
    }
  }
}

/** Config set at registration or later survives an edit. An untouched field takes the new version's default. */
function keptConfig(
  instance: SystemInstance,
  old: SystemClass,
  next: SystemClass,
): Record<string, unknown> {
  const kept: Record<string, unknown> = {};
  for (const [key, signal] of Object.entries(instance.config)) {
    const was = old.schema[key];
    const value = (signal as { value: unknown }).value;
    if (
      was &&
      next.schema[key]?.type === was.type &&
      !same(value, was.default)
    ) {
      kept[key] = value;
    }
  }
  return kept;
}

function same(a: unknown, b: unknown): boolean {
  return (
    Object.is(a, b) ||
    (Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((value, i) => Object.is(value, b[i])))
  );
}

function remove(systems: SystemInstance[], instance: SystemInstance): void {
  const index = systems.indexOf(instance);
  if (index >= 0) {
    systems.splice(index, 1);
  }
}

function release(instance: SystemInstance): void {
  try {
    instance.destroy();
  } catch {
    // It never finished starting; the failure that stopped it is the one to report.
  }
}

function text(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Takes over the page global. Files evaluated before this one left their reports in an array. */
export function installHotSystems(agentTime: () => boolean): HotSystems {
  const page = globalThis as { [GLOBAL]?: ModuleReport[] | HotSystems };
  const early = page[GLOBAL];
  if (early instanceof HotSystems) {
    return early;
  }
  const hot = new HotSystems((file, outcome) => {
    if (agentTime()) {
      return;
    }
    if (outcome.kind === 'updated') {
      console.info(`[IWSDK] Updated ${file} in place.`);
    } else if (outcome.kind === 'error') {
      console.error(
        `[IWSDK] The edit to ${file} failed, so the previous version still runs. ${outcome.message}`,
      );
    } else {
      console.info(`[IWSDK] Reloading for ${file}: ${outcome.reason}.`);
      location.reload();
    }
  });
  page[GLOBAL] = hot;
  for (const report of Array.isArray(early) ? early : []) {
    hot.push(report);
  }
  return hot;
}
