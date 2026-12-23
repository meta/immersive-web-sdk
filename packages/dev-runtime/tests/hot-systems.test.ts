/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createComponent, createSystem, Types, World } from '@iwsdk/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ecsCheckReload } from '../src/check-reload.js';
import {
  HotSystems,
  type HotOutcome,
  type SystemClass,
} from '../src/hot-systems.js';

let id = 0;
const FILE = 'src/spin.ts';

function setup() {
  const world = new World();
  const settled: HotOutcome[] = [];
  const hot = new HotSystems((_file, outcome) => settled.push(outcome));
  hot.attach(world);
  const Spin = createComponent(`Spin${id++}`, {
    angle: { type: Types.Float32, default: 0 },
  });
  world.registerComponent(Spin);
  const load = (systems: Record<string, unknown>) =>
    hot.push({ file: FILE, systems: systems as Record<string, SystemClass> });
  return { world, hot, settled, Spin, load };
}

describe('HotSystems', () => {
  it('runs the new version on the entities the old one had', () => {
    const { world, settled, Spin, load } = setup();
    const entity = world.createEntity().addComponent(Spin, { angle: 1 });
    const spin = (speed: number) =>
      class SpinSystem extends createSystem({ items: { required: [Spin] } }) {
        update(delta: number) {
          for (const e of this.queries.items.entities) {
            e.setValue(
              Spin,
              'angle',
              e.getValue(Spin, 'angle')! + speed * delta,
            );
          }
        }
      };
    const First = spin(1);
    load({ SpinSystem: First });
    world.registerSystem(First);
    world.update(1, 1);
    load({ SpinSystem: spin(10) });
    expect(settled).toEqual([{ kind: 'updated', systems: ['SpinSystem'] }]);
    world.update(1, 2);
    expect(entity.getValue(Spin, 'angle')).toBe(12);
    expect(world.getSystems()).toHaveLength(1);
  });

  it('keeps the update order, the config that was set, and the paused state', () => {
    const { world, load } = setup();
    const named = (name: string) => {
      const System = class extends createSystem({}) {};
      Object.defineProperty(System, 'name', { value: name });
      return System;
    };
    const make = (speed: number) =>
      class Middle extends createSystem(
        {},
        {
          speed: { type: Types.Float32, default: speed },
          size: { type: Types.Float32, default: speed },
        },
      ) {};
    const Middle = make(1);
    load({ Middle });
    world.registerSystem(named('Before'));
    world.registerSystem(Middle, { configData: { speed: 5 } });
    world.registerSystem(named('After'));
    world.getSystem(Middle)!.stop();
    load({ Middle: make(2) });
    const system = world.getSystem(Middle)!;
    expect(world.getSystems().map((s) => s.constructor.name)).toEqual([
      'Before',
      'Middle',
      'After',
    ]);
    expect(system).not.toBeInstanceOf(Middle);
    expect(system.config.speed.value).toBe(5);
    expect(system.config.size.value).toBe(2);
    expect(system.isPaused).toBe(true);
  });

  it('lets app code use the class it imported at startup, after several edits', () => {
    const { world, load } = setup();
    const make = () => class Door extends createSystem({}) {};
    const Door = make();
    load({ Door });
    world.registerSystem(Door);
    load({ Door: make() });
    const Latest = make();
    load({ Door: Latest });
    expect(world.hasSystem(Door)).toBe(true);
    expect(world.getSystem(Door)).toBeInstanceOf(Latest);
    world.registerSystem(Door); // already registered
    expect(world.getSystems()).toHaveLength(1);
    world.unregisterSystem(Door);
    expect(world.getSystems()).toHaveLength(0);
  });

  it('stops the handlers of versions it replaced, even without a cleanup', () => {
    const { world, Spin, load } = setup();
    const calls: number[] = [];
    const listener = (version: number) =>
      class Listener extends createSystem({ items: { required: [Spin] } }) {
        init() {
          this.queries.items.subscribe('qualify', () => calls.push(version));
        }
      };
    const Listener = listener(1);
    load({ Listener });
    world.registerSystem(Listener);
    load({ Listener: listener(2) });
    load({ Listener: listener(3) });
    world.createEntity().addComponent(Spin);
    expect(calls).toEqual([3]);
  });

  it('puts the old version back when the new one does not start', () => {
    const { world, settled, load } = setup();
    const log: string[] = [];
    class Good extends createSystem({}) {
      init() {
        log.push('start');
        this.cleanupFuncs.push(() => log.push('stop'));
      }
    }
    class Bad extends createSystem({}) {
      init() {
        this.cleanupFuncs.push(() => log.push('undo bad'));
        throw new Error('no such panel');
      }
    }
    load({ Good });
    world.registerSystem(Good);
    load({ Good: Bad });
    expect(settled).toEqual([{ kind: 'error', message: 'Bad: no such panel' }]);
    expect(log).toEqual(['start', 'stop', 'undo bad', 'start']);
    expect(world.getSystem(Good)).toBeInstanceOf(Good);
    // The next edit replaces the version that runs.
    class Fixed extends createSystem({}) {}
    load({ Good: Fixed });
    expect(world.getSystem(Good)).toBeInstanceOf(Fixed);
    expect(log.at(-1)).toBe('stop');
  });

  it('asks for a page reload when it cannot apply an edit', () => {
    const { world, hot, settled, load } = setup();
    class A extends createSystem({}) {}
    class B extends A {}
    load({ A });
    world.registerSystem(B);
    load({ A: class extends createSystem({}) {} });
    load({ A, Extra: A });
    hot.push({ file: FILE, reason: 'it also exports SPEED' });
    expect(settled.map((o) => o.kind)).toEqual(['reload', 'reload', 'reload']);
    expect(world.getSystem(B)).toBeInstanceOf(B);
  });

  it('asks for a page reload when the old version fails to clean up', () => {
    const { world, settled, load } = setup();
    class Messy extends createSystem({}) {
      destroy() {
        throw new Error('gone');
      }
    }
    load({ Messy });
    world.registerSystem(Messy);
    load({ Messy: class extends createSystem({}) {} });
    expect(settled).toEqual([
      { kind: 'reload', reason: 'Messy failed to clean up (gone)' },
    ]);
  });

  it('applies an edit made before the app registers the system', () => {
    const { world, load } = setup();
    class Late extends createSystem({}) {}
    class Newer extends createSystem({}) {}
    load({ Late });
    load({ Late: Newer });
    world.registerSystem(Late);
    expect(world.getSystems()[0]).toBeInstanceOf(Newer);
  });
});

describe('ecsCheckReload', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  function checked(System: unknown, prepare?: (s: any) => void) {
    const s = setup();
    prepare?.(s);
    // No GPU here: the scene is not drawn, and the check says so.
    Object.assign(s.world, {
      scene: { traverse: (visit: () => void) => visit() },
      renderer: {
        xr: { enabled: true },
        info: { memory: { geometries: 0, textures: 0 } },
        getRenderTarget: () => null,
        setRenderTarget: () => {},
        clear: () => {},
        render: () => {
          throw new Error('no GPU');
        },
      },
    });
    const Class = (
      typeof System === 'function' && !('isSystem' in System)
        ? (System as (x: typeof s) => unknown)(s)
        : System
    ) as SystemClass;
    s.load({ [Class.name]: Class });
    s.world.registerSystem(Class as any);
    s.world.update(0.5, 0.5);
    return ecsCheckReload(s.world, s.hot);
  }
  const kinds = (result: ReturnType<typeof checked>) =>
    result.systems.flatMap((s) => s.findings.map((f) => f.kind));

  it('passes a system that keeps its state in components', () => {
    const result = checked((s: ReturnType<typeof setup>) => {
      s.world.createEntity().addComponent(s.Spin);
      return class Tidy extends createSystem({
        items: { required: [s.Spin] },
      }) {
        init() {
          this.cleanupFuncs.push(
            this.queries.items.subscribe('qualify', () => {}, true),
          );
        }
        update(delta: number) {
          for (const e of this.queries.items.entities) {
            e.setValue(s.Spin, 'angle', e.getValue(s.Spin, 'angle')! + delta);
          }
        }
      };
    });
    expect(kinds(result)).toEqual([]);
    expect(result.clean).toBe(true);
    expect(result.verdict).toBe('clean, 1 rebuilt (Tidy)');
    expect(result.notes.join()).toContain('could not be drawn');
  });

  it('finds state kept in a private field', () => {
    const result = checked((s: ReturnType<typeof setup>) => {
      s.world.createEntity().addComponent(s.Spin);
      return class Forgetful extends createSystem({
        items: { required: [s.Spin] },
      }) {
        private angle = 0;
        update(delta: number) {
          this.angle += delta;
          for (const e of this.queries.items.entities) {
            e.setValue(s.Spin, 'angle', this.angle);
          }
        }
      };
    });
    expect(kinds(result)).toEqual(['state']);
    expect(result.systems[0]!.findings[0]!.message).toContain('from 0.5 to 0');
  });

  it('finds listeners, intervals and entities left behind', () => {
    const target = new EventTarget();
    const ids: unknown[] = [];
    const result = checked((s: ReturnType<typeof setup>) => {
      return class Leaky extends createSystem({
        items: { required: [s.Spin] },
      }) {
        init() {
          target.addEventListener('ping', () => {});
          ids.push(setInterval(() => {}, 1000));
          this.world.createEntity().addComponent(s.Spin);
        }
      };
    });
    ids.forEach((handle) => clearInterval(handle as never));
    const messages = result.systems[0]!.findings.map((f) => f.message).join();
    expect(messages).toContain('"ping" listener on EventTarget');
    expect(messages).toContain('an interval');
    expect(messages).toContain('2 more entities');
  });

  it('accepts listeners and intervals that are removed', () => {
    const target = new EventTarget();
    class Tidy extends createSystem({}) {
      init() {
        const abort = new AbortController();
        const ping = () => {};
        const timer = setInterval(() => {}, 1000);
        target.addEventListener('ping', ping);
        target.addEventListener('pong', ping, { signal: abort.signal });
        this.cleanupFuncs.push(
          () => target.removeEventListener('ping', ping),
          () => abort.abort(),
          () => clearInterval(timer),
        );
      }
    }
    const result = checked(Tidy);
    expect(kinds(result)).toEqual([]);
    const { world } = setup();
    world.registerSystem(Tidy);
    world.unregisterSystem(Tidy);
  });

  it('counts more GPU resources as left behind, but not fewer', () => {
    const run = (step: number) => {
      const s = setup();
      const memory = { geometries: 10, textures: 10 };
      Object.assign(s.world, {
        scene: { traverse: () => {} },
        renderer: {
          xr: {},
          info: { memory },
          getRenderTarget: () => null,
          setRenderTarget: () => {},
          clear: () => {},
          render: () => {},
          readRenderTargetPixels: () => {},
        },
      });
      let started = false;
      class Builder extends createSystem({}) {
        init() {
          if (started) {
            memory.geometries += step;
          }
          started = true;
        }
      }
      s.load({ Builder });
      s.world.registerSystem(Builder);
      return kinds(ecsCheckReload(s.world, s.hot));
    };
    expect(run(1)).toEqual(['leftover']);
    expect(run(-1)).toEqual([]);
  });

  it('does not blame a rebuild for what changes on every update', () => {
    const result = checked((s: ReturnType<typeof setup>) => {
      s.world.createEntity().addComponent(s.Spin);
      return class PerFrame extends createSystem({
        items: { required: [s.Spin] },
      }) {
        update() {
          for (const e of this.queries.items.entities) {
            e.setValue(s.Spin, 'angle', e.getValue(s.Spin, 'angle')! + 1);
          }
        }
      };
    });
    expect(kinds(result)).toEqual([]);
    expect(result.notes.join()).toContain('scale changes by delta');
  });

  it('does not blame a rebuild for entities that every update adds', () => {
    const result = checked(
      (s: ReturnType<typeof setup>) =>
        class Spawner extends createSystem({}) {
          update() {
            s.world.createEntity().addComponent(s.Spin);
          }
        },
    );
    expect(kinds(result)).toEqual([]);
    expect(result.notes.join()).toContain('Not counted');
    expect(result.notes.join()).toContain('entities');
  });

  it('says how to turn it on when no system can be replaced', () => {
    const { world, hot } = setup();
    expect(ecsCheckReload(world, hot).notes[0]).toContain('hotSystems');
    expect(ecsCheckReload(world, hot).clean).toBeNull();
    hot.push({ file: 'src/a.ts', reason: 'it also exports SPEED' });
    expect(ecsCheckReload(world, hot).notReplaceable).toEqual([
      { file: 'src/a.ts', reason: 'it also exports SPEED' },
    ]);
    expect(() => ecsCheckReload(world, hot, { system: 'Nope' })).toThrow(
      'No replaceable system is named Nope',
    );
  });
});
