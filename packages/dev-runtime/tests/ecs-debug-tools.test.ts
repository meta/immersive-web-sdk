/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Mock @iwsdk/core (the ELICS ComponentRegistry the tools read) — must be declared before any imports that use it
// ---------------------------------------------------------------------------

vi.mock('@iwsdk/core', () => {
  const components = new Map<string, any>();
  return {
    ComponentRegistry: {
      getById: (id: string) => components.get(id),
      getAllComponents: () => Array.from(components.values()),
      _register: (comp: any) => components.set(comp.id, comp),
      _clear: () => components.clear(),
    },
  };
});

// ---------------------------------------------------------------------------
// ecsStep timeout tests
// ---------------------------------------------------------------------------

describe('ecsStep', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('should reject with timeout error when render loop is not running', async () => {
    // Use dynamic import with resetModules to get fresh singleton state
    vi.resetModules();
    const { installDebugHook, ecsPause, ecsStep } = await import(
      '../src/ecs-debug-tools.js'
    );

    // Create a minimal mock world
    const mockWorld = {
      update: (_delta: number, _time: number) => {},
      getSystems: () => [],
      entityManager: {
        getEntityByIndex: () => null,
        indexLookup: [],
      },
    } as any;

    installDebugHook(mockWorld);
    ecsPause(mockWorld);

    // ecsStep waits for world.update to fire stepResolve.
    // Without a render loop, the 5s timeout should reject.
    // Use fake timers to avoid waiting 5 real seconds.
    vi.useFakeTimers();

    // Capture the rejection immediately so it doesn't become unhandled
    let rejectionError: Error | null = null;
    const stepPromise = ecsStep(mockWorld, { count: 1 }).catch((err: Error) => {
      rejectionError = err;
    });

    // Advance past the 5s timeout
    await vi.advanceTimersByTimeAsync(5001);
    await stepPromise;

    expect(rejectionError).not.toBeNull();
    expect(rejectionError!.message).toContain('Step timeout');
    expect(rejectionError!.message).toContain('render loop may not be running');

    vi.useRealTimers();
  });

  it('should resolve normally when render loop calls update within timeout', async () => {
    vi.resetModules();
    const { installDebugHook, ecsPause, ecsStep } = await import(
      '../src/ecs-debug-tools.js'
    );

    const mockWorld = {
      update: (_delta: number, _time: number) => {},
      getSystems: () => [],
      entityManager: { getEntityByIndex: () => null, indexLookup: [] },
    } as any;

    installDebugHook(mockWorld);
    ecsPause(mockWorld);

    vi.useFakeTimers();

    const stepPromise = ecsStep(mockWorld, { count: 1 });

    // Simulate the render loop calling the patched update
    // (which triggers stepResolve)
    mockWorld.update(1 / 72, 100);

    // Allow microtasks to settle
    await vi.advanceTimersByTimeAsync(0);

    const result = await stepPromise;
    expect(result.framesAdvanced).toBe(1);

    vi.useRealTimers();
  });

  it('waits for asynchronous systems before pause returns', async () => {
    vi.resetModules();
    const { ecsPause } = await import('../src/ecs-debug-tools.js');
    let release!: () => void;
    const flushDebugFrame = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const mockWorld = {
      getSystems: () => [{ flushDebugFrame }],
    } as any;

    let paused = false;
    const pausePromise = ecsPause(mockWorld).then(() => {
      paused = true;
    });
    await Promise.resolve();
    expect(paused).toBe(false);

    release();
    await pausePromise;
    expect(paused).toBe(true);
    expect(flushDebugFrame).toHaveBeenCalledOnce();
  });

  it('rejects pause instead of hanging when a system never settles', async () => {
    vi.resetModules();
    const { ecsPause } = await import('../src/ecs-debug-tools.js');
    const mockWorld = {
      getSystems: () => [{ flushDebugFrame: () => new Promise(() => {}) }],
    } as any;
    vi.useFakeTimers();

    let rejection: Error | undefined;
    const pausePromise = ecsPause(mockWorld).catch((error: Error) => {
      rejection = error;
    });
    await vi.advanceTimersByTimeAsync(5001);
    await pausePromise;

    expect(rejection?.message).toContain('Pause timed out');
    vi.useRealTimers();
  });

  it('does not resolve a debugger step until asynchronous systems settle', async () => {
    vi.resetModules();
    const { installDebugHook, ecsPause, ecsStep } = await import(
      '../src/ecs-debug-tools.js'
    );
    let releaseStep!: () => void;
    const prepareDebugFrame = vi.fn();
    const flushDebugFrame = vi
      .fn<() => Promise<void>>()
      .mockResolvedValueOnce()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            releaseStep = resolve;
          }),
      );
    const mockWorld = {
      update: vi.fn(),
      getSystems: () => [{ prepareDebugFrame, flushDebugFrame }],
      entityManager: { getEntityByIndex: () => null, indexLookup: [] },
    } as any;

    installDebugHook(mockWorld);
    await ecsPause(mockWorld);
    let stepped = false;
    const stepPromise = ecsStep(mockWorld, { count: 1 }).then(() => {
      stepped = true;
    });
    mockWorld.update(1 / 72, 100);
    await Promise.resolve();
    expect(stepped).toBe(false);

    releaseStep();
    await stepPromise;
    expect(stepped).toBe(true);
    expect(prepareDebugFrame).toHaveBeenCalledWith(1 / 72);
    expect(flushDebugFrame).toHaveBeenCalledTimes(2);
  });

  it('does not overlap a retry with a step whose flush timed out', async () => {
    vi.resetModules();
    const { installDebugHook, ecsPause, ecsStep } = await import(
      '../src/ecs-debug-tools.js'
    );
    let releaseFirstStep!: () => void;
    const flushDebugFrame = vi
      .fn<() => Promise<void>>()
      .mockResolvedValueOnce()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            releaseFirstStep = resolve;
          }),
      )
      .mockResolvedValueOnce();
    const originalUpdate = vi.fn();
    const mockWorld = {
      update: originalUpdate,
      getSystems: () => [{ flushDebugFrame }],
      entityManager: { getEntityByIndex: () => null, indexLookup: [] },
    } as any;

    installDebugHook(mockWorld);
    await ecsPause(mockWorld);
    vi.useFakeTimers();

    let firstError: Error | undefined;
    const firstStep = ecsStep(mockWorld, { count: 1 }).catch((error: Error) => {
      firstError = error;
    });
    mockWorld.update(1 / 72, 100);
    await vi.advanceTimersByTimeAsync(5001);
    await firstStep;
    expect(firstError?.message).toContain('Step timeout');

    const retry = ecsStep(mockWorld, { count: 1 });
    mockWorld.update(1 / 72, 101);
    expect(originalUpdate).toHaveBeenCalledTimes(1);

    releaseFirstStep();
    await vi.advanceTimersByTimeAsync(0);
    mockWorld.update(1 / 72, 102);
    await vi.advanceTimersByTimeAsync(0);
    await retry;

    expect(originalUpdate).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('should throw when not paused', async () => {
    vi.resetModules();
    const { installDebugHook, ecsStep } = await import(
      '../src/ecs-debug-tools.js'
    );

    const mockWorld = {
      update: () => {},
      getSystems: () => [],
      entityManager: { getEntityByIndex: () => null, indexLookup: [] },
    } as any;

    installDebugHook(mockWorld);

    await expect(ecsStep(mockWorld, { count: 1 })).rejects.toThrow(
      'Cannot step when ECS is not paused',
    );
  });
});

describe('ecsFindEntities', () => {
  beforeEach(async () => {
    vi.resetModules();
    const { ComponentRegistry } = (await import('@iwsdk/core')) as any;
    ComponentRegistry._clear();
  });

  it('lists mutable content before LevelRoot infrastructure entities', async () => {
    const { ComponentRegistry } = (await import('@iwsdk/core')) as any;
    const { ecsFindEntities } = await import('../src/ecs-debug-tools.js');

    const Transform = { id: 'Transform', schema: {} };
    const LevelTag = { id: 'LevelTag', schema: {} };
    const LevelRoot = { id: 'LevelRoot', schema: {} };
    ComponentRegistry._register(Transform);
    ComponentRegistry._register(LevelTag);
    ComponentRegistry._register(LevelRoot);

    const createEntity = (index: number, name: string, components: any[]) => ({
      index,
      active: true,
      object3D: { name },
      hasComponent: (component: any) => components.includes(component),
      getComponents: () => components,
    });

    const world = {
      entityManager: {
        indexLookup: [
          null,
          createEntity(1, 'LevelRoot', [Transform, LevelTag, LevelRoot]),
          createEntity(2, 'Robot', [Transform, LevelTag]),
        ],
      },
    } as any;

    const result = ecsFindEntities(world, { withComponents: ['LevelTag'] });

    expect(result.entities.map((entity) => entity.entityIndex)).toEqual([2, 1]);
    expect(result.total).toBe(2);
  });

  it('falls back to component ids when debug queries see an unregistered component bitmask', async () => {
    const { ComponentRegistry } = (await import('@iwsdk/core')) as any;
    const { ecsFindEntities } = await import('../src/ecs-debug-tools.js');

    const Robot = { bitmask: null, id: 'Robot', schema: {} };
    ComponentRegistry._register(Robot);

    const world = {
      entityManager: {
        indexLookup: [
          null,
          {
            active: true,
            getComponents: () => [Robot],
            hasComponent: vi.fn(() => {
              throw new Error('hasComponent should not be called');
            }),
            index: 1,
            object3D: { name: 'Robot' },
          },
        ],
      },
    } as any;

    expect(ecsFindEntities(world, { withComponents: ['Robot'] })).toMatchObject(
      {
        entities: [
          {
            componentIds: ['Robot'],
            entityIndex: 1,
            name: 'Robot',
          },
        ],
        total: 1,
      },
    );
    expect(
      ecsFindEntities(world, { withoutComponents: ['Robot'] }),
    ).toMatchObject({
      entities: [],
      total: 0,
    });
  });
});

describe('ecsSnapshot retention', () => {
  it('keeps rolling retention active for repeated unlabeled snapshots', async () => {
    vi.resetModules();
    const { ecsSnapshot } = await import('../src/ecs-debug-tools.js');
    const world = {
      entityManager: { indexLookup: [] },
    } as any;

    const first = ecsSnapshot(world, {});
    const second = ecsSnapshot(world, {});
    const third = ecsSnapshot(world, {});
    const fourth = ecsSnapshot(world, {});

    expect([first.label, second.label, third.label, fourth.label]).toEqual([
      'snap-0',
      'snap-1',
      'snap-2',
      'snap-3',
    ]);
    expect(third).toMatchObject({
      evictedSnapshots: ['snap-0'],
      storedSnapshots: ['snap-1', 'snap-2'],
    });
    expect(fourth).toMatchObject({
      evictedSnapshots: ['snap-1'],
      storedSnapshots: ['snap-2', 'snap-3'],
    });
  });

  it('does not overwrite an explicit label with an automatic label', async () => {
    vi.resetModules();
    const { ecsSnapshot } = await import('../src/ecs-debug-tools.js');
    const world = {
      entityManager: { indexLookup: [] },
    } as any;

    ecsSnapshot(world, { label: 'snap-0' });
    const automatic = ecsSnapshot(world, {});

    expect(automatic).toMatchObject({
      label: 'snap-1',
      storedSnapshots: ['snap-0', 'snap-1'],
    });
  });

  it('keeps a configurable rolling window and reports evictions', async () => {
    vi.resetModules();
    const { ecsSnapshot } = await import('../src/ecs-debug-tools.js');
    const world = {
      entityManager: { indexLookup: [] },
    } as any;

    ecsSnapshot(world, { capacity: 3, label: 'one' });
    ecsSnapshot(world, { label: 'two' });
    ecsSnapshot(world, { label: 'three' });
    const fourth = ecsSnapshot(world, { label: 'four' });

    expect(fourth).toMatchObject({
      evictedSnapshots: ['one'],
      snapshotCapacity: 3,
      storedSnapshots: ['two', 'three', 'four'],
    });
  });

  it('retains a replaced label when reducing the rolling capacity', async () => {
    vi.resetModules();
    const { ecsSnapshot } = await import('../src/ecs-debug-tools.js');
    const world = {
      entityManager: { indexLookup: [] },
    } as any;

    ecsSnapshot(world, { capacity: 3, label: 'one' });
    ecsSnapshot(world, { label: 'two' });
    ecsSnapshot(world, { label: 'three' });
    const replacement = ecsSnapshot(world, { capacity: 2, label: 'one' });

    expect(replacement).toMatchObject({
      label: 'one',
      evictedSnapshots: ['two'],
      snapshotCapacity: 2,
      storedSnapshots: ['three', 'one'],
    });
  });

  it('rejects unbounded snapshot capacities', async () => {
    vi.resetModules();
    const { ecsSnapshot } = await import('../src/ecs-debug-tools.js');
    const world = {
      entityManager: { indexLookup: [] },
    } as any;

    expect(() => ecsSnapshot(world, { capacity: 21 })).toThrow(
      'integer from 2 to 20',
    );
  });
});

// ---------------------------------------------------------------------------
// Frame counting
// ---------------------------------------------------------------------------

describe('ECS debug frame counter', () => {
  it('counts simulated ECS frames, not render-loop ticks while paused', async () => {
    vi.resetModules();
    const {
      installDebugHook,
      ecsPause,
      ecsStep,
      ecsResume,
      ecsSnapshot,
      ecsDiff,
    } = await import('../src/ecs-debug-tools.js');
    // A system whose step flush stays pending until released, so the render
    // loop keeps ticking while a step is in flight.
    let releaseFlush: (() => void) | null = null;
    const flushDebugFrame = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          releaseFlush = resolve;
        }),
    );
    const system = {
      flushDebugFrame: () =>
        releaseFlush === null ? Promise.resolve() : flushDebugFrame(),
    };
    const simulated = vi.fn();
    const world = {
      update: simulated,
      getSystems: () => [system],
      entityManager: { getEntityByIndex: () => null, indexLookup: [] },
    } as any;
    installDebugHook(world);

    // Three normal frames.
    world.update(1 / 72, 1);
    world.update(1 / 72, 2);
    world.update(1 / 72, 3);

    await ecsPause(world);
    ecsSnapshot(world, { label: 'before' });
    // The render loop keeps ticking while paused; nothing is simulated.
    for (let tick = 0; tick < 10; tick++) {
      world.update(1 / 72, 4 + tick);
    }

    // One step whose flush is still pending across several ticks.
    releaseFlush = () => {};
    const step = ecsStep(world, { count: 1 });
    world.update(1 / 72, 20);
    for (let tick = 0; tick < 5; tick++) {
      world.update(1 / 72, 21 + tick);
    }
    releaseFlush!();
    const result = await step;
    releaseFlush = null;

    expect(simulated).toHaveBeenCalledTimes(4);
    expect(result).toEqual({ framesAdvanced: 1, totalFrame: 4 });

    ecsSnapshot(world, { label: 'after' });
    expect(ecsDiff(world, { from: 'before', to: 'after' }).frameDelta).toBe(1);
    expect(ecsResume(world).framesWhilePaused).toBe(1);
  });
});

describe('ecsListComponents', () => {
  it('reports field limits and choices when the schema declares them', async () => {
    const { ComponentRegistry } = (await import('@iwsdk/core')) as any;
    ComponentRegistry._clear();
    ComponentRegistry._register({
      id: 'DomeGradient',
      description: 'sky',
      schema: {
        intensity: { type: 'Float32', default: 1, min: 0 },
        elevationDeg: { type: 'Float32', default: 90, min: -90, max: 90 },
        mode: { type: 'Enum', default: 'a', enum: { A: 'a', B: 'b' } },
        sky: { type: 'Color', default: [1, 1, 1, 1] },
      },
    });
    const { ecsListComponents } = await import('../src/ecs-debug-tools.js');

    expect(ecsListComponents().components[0].fields).toEqual({
      intensity: { type: 'Float32', default: 1, min: 0 },
      elevationDeg: { type: 'Float32', default: 90, min: -90, max: 90 },
      mode: { type: 'Enum', default: 'a', enum: { A: 'a', B: 'b' } },
      sky: { type: 'Color', default: [1, 1, 1, 1] },
    });
    ComponentRegistry._clear();
  });
});

describe('ecsSetComponent', () => {
  async function setUp() {
    vi.resetModules();
    const elics = (await import('@iwsdk/core')) as any;
    elics.ComponentRegistry._clear();
    const Mover = {
      id: 'Mover',
      schema: {
        speed: { type: 'Float32', default: 1 },
        mode: { type: 'Enum', default: 'walk' },
        offset: { type: 'Vec3', default: [0, 0, 0] },
      },
    };
    elics.ComponentRegistry._register(Mover);
    const values: Record<string, unknown> = { speed: 1, mode: 'walk' };
    const offset = new Float32Array([0, 0, 0]);
    const entity = {
      hasComponent: () => true,
      getValue: (_c: unknown, key: string) => values[key],
      setValue: (_c: unknown, key: string, value: unknown) => {
        if (key === 'mode' && value !== 'walk' && value !== 'run') {
          throw new Error(`Invalid enum value '${String(value)}' for 'mode'`);
        }
        values[key] = value;
      },
      getVectorView: () => offset,
    };
    const world = {
      entityManager: { getEntityByIndex: () => entity },
    } as any;
    const { ecsSetComponent } = await import('../src/ecs-debug-tools.js');
    return { ecsSetComponent, world, values, offset };
  }

  it('writes several fields in one call', async () => {
    const { ecsSetComponent, world, values, offset } = await setUp();
    const result = ecsSetComponent(world, {
      entityIndex: 3,
      componentId: 'Mover',
      values: { speed: 2, offset: [1, 2, 3] },
    });
    expect(values.speed).toBe(2);
    expect(Array.from(offset)).toEqual([1, 2, 3]);
    expect(result).toMatchObject({
      entityIndex: 3,
      componentId: 'Mover',
      fields: [
        { field: 'speed', previousValue: 1, newValue: 2 },
        { field: 'offset', previousValue: [0, 0, 0], newValue: [1, 2, 3] },
      ],
    });
  });

  it('writes nothing when one field is refused (all or nothing)', async () => {
    const { ecsSetComponent, world, values, offset } = await setUp();
    expect(() =>
      ecsSetComponent(world, {
        entityIndex: 3,
        componentId: 'Mover',
        values: { speed: 5, offset: [4, 4, 4], mode: 'fly' },
      }),
    ).toThrow("Invalid enum value 'fly' for 'mode' Nothing was written.");
    expect(values.speed).toBe(1);
    expect(Array.from(offset)).toEqual([0, 0, 0]);
  });

  it('suggests the field that was meant, and takes one of field+value or values', async () => {
    const { ecsSetComponent, world } = await setUp();
    expect(() =>
      ecsSetComponent(world, {
        entityIndex: 3,
        componentId: 'Mover',
        field: 'sped',
        value: 2,
      }),
    ).toThrow(
      "Field 'sped' not found on 'Mover'. Did you mean 'speed'? Available: speed, mode, offset",
    );
    expect(() =>
      ecsSetComponent(world, {
        entityIndex: 3,
        componentId: 'Mover',
        field: 'speed',
        value: 2,
        values: { speed: 3 },
      }),
    ).toThrow('Pass either field and value');
  });

  it('suggests the component that was meant in set-component, query and find', async () => {
    const { ecsSetComponent, world } = await setUp();
    const { ecsQueryEntity, ecsFindEntities } = await import(
      '../src/ecs-debug-tools.js'
    );
    expect(() =>
      ecsSetComponent(world, {
        entityIndex: 3,
        componentId: 'Movr',
        field: 'speed',
        value: 2,
      }),
    ).toThrow(
      "Component 'Movr' not found in registry. Did you mean 'Mover'? Ids match exactly; list them with: iwsdk ecs components",
    );
    const queryWorld = {
      entityManager: {
        getEntityByIndex: () => ({ getComponents: () => [], active: true }),
        indexLookup: [],
      },
    } as any;
    expect(() =>
      ecsQueryEntity(queryWorld, { entityIndex: 1, components: ['mover'] }),
    ).toThrow("Did you mean 'Mover'?");
    expect(() =>
      ecsFindEntities(queryWorld, { withoutComponents: ['Zzzzzz'] }),
    ).toThrow(
      "Component 'Zzzzzz' not found in registry. Ids match exactly; list them with: iwsdk ecs components",
    );
  });
});

describe('coerceFieldValue (set-component value by field type)', () => {
  async function load() {
    vi.resetModules();
    return (await import('../src/ecs-debug-tools.js')).coerceFieldValue;
  }

  it('writes numbers and booleans on a String field as text', async () => {
    const coerce = await load();
    expect(coerce({ type: 'String' }, 'label', 1)).toBe('1');
    expect(coerce({ type: 'String' }, 'label', true)).toBe('true');
    expect(coerce({ type: 'FilePath' }, 'src', 'a.glb')).toBe('a.glb');
  });

  it('reads numbers from numeric strings and refuses the rest', async () => {
    const coerce = await load();
    expect(coerce({ type: 'Float32' }, 'speed', '2.5')).toBe(2.5);
    expect(coerce({ type: 'Int32' }, 'count', ' 3 ')).toBe(3);
    expect(() => coerce({ type: 'Float32' }, 'speed', 'fast')).toThrow(
      `Float32 field 'speed' needs a number; got "fast".`,
    );
    expect(() => coerce({ type: 'Float32' }, 'speed', '')).toThrow(
      'needs a number',
    );
    expect(() => coerce({ type: 'Int8' }, 'count', 1.5)).toThrow(
      "Int8 field 'count' needs a whole number; got 1.5.",
    );
  });

  it('reads booleans from "true"/"false"', async () => {
    const coerce = await load();
    expect(coerce({ type: 'Boolean' }, 'on', 'true')).toBe(true);
    expect(coerce({ type: 'Boolean' }, 'on', 'false')).toBe(false);
    expect(coerce({ type: 'Boolean' }, 'on', 0)).toBe(false);
    expect(() => coerce({ type: 'Boolean' }, 'on', 'yes')).toThrow(
      `Boolean field 'on' needs true or false; got "yes".`,
    );
  });

  it('reads vectors from arrays, JSON text or a,b,c', async () => {
    const coerce = await load();
    expect(coerce({ type: 'Vec3' }, 'offset', [0, '1.5', -2])).toEqual([
      0, 1.5, -2,
    ]);
    expect(coerce({ type: 'Vec3' }, 'offset', '[0, 1, 2]')).toEqual([0, 1, 2]);
    expect(coerce({ type: 'Color' }, 'tint', '1,0.5,0,1')).toEqual([
      1, 0.5, 0, 1,
    ]);
    expect(() => coerce({ type: 'Vec2' }, 'uv', 'up')).toThrow(
      "Vec2 field 'uv' needs an array of numbers",
    );
  });

  it('converts an enum value to the form the enum uses', async () => {
    const coerce = await load();
    const numeric = { type: 'Enum', enum: { Low: 1, High: 2 } };
    const text = { type: 'Enum', enum: { A: '1', B: '2' } };
    expect(coerce(numeric, 'level', '2')).toBe(2);
    expect(coerce(text, 'level', 2)).toBe('2');
    expect(coerce(numeric, 'level', 'High')).toBe('High');
  });

  it('applies through ecsSetComponent', async () => {
    vi.resetModules();
    const elics = (await import('@iwsdk/core')) as any;
    elics.ComponentRegistry._clear();
    elics.ComponentRegistry._register({
      id: 'Label',
      schema: { text: { type: 'String', default: '' } },
    });
    const values: Record<string, unknown> = { text: '' };
    const entity = {
      hasComponent: () => true,
      getValue: (_c: unknown, key: string) => values[key],
      setValue: (_c: unknown, key: string, value: unknown) => {
        values[key] = value;
      },
    };
    const world = { entityManager: { getEntityByIndex: () => entity } } as any;
    const { ecsSetComponent } = await import('../src/ecs-debug-tools.js');
    const result = ecsSetComponent(world, {
      entityIndex: 0,
      componentId: 'Label',
      field: 'text',
      value: 1,
    });
    expect(values.text).toBe('1');
    expect(result).toMatchObject({ previousValue: '', newValue: '1' });
  });
});
