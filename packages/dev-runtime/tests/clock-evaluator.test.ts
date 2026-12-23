/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  AudioSource,
  BoxGeometry,
  createComponent,
  type Entity,
  Group,
  LevelTag,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  signal,
  Transform,
  Types,
  Visibility,
  World,
} from '@iwsdk/core';
import { describe, expect, it, vi } from 'vitest';
import { ClockRuntime } from '../src/clock/clock-runtime.js';
import { traceValueChanged } from '../src/clock/evaluator.js';
import type {
  ClockFacts,
  ClockFrameResult,
  ClockPrepareResult,
} from '../src/clock/types.js';
import { DevMCPRuntime as MCPRuntime } from '../src/mcp-runtime.js';
import { getRenderStats } from '../src/scene-tools.js';

// world.ts -> @iwsdk/xr-input -> cursor-visual.ts touches `document` at module
// load; provide a minimal canvas stub before importing.
vi.hoisted(() => {
  (globalThis as any).document = {
    createElement: () => ({
      getContext: () => ({
        arc: () => {},
        beginPath: () => {},
        clearRect: () => {},
        fill: () => {},
        fillStyle: '',
        lineWidth: 0,
        stroke: () => {},
        strokeStyle: '',
      }),
      height: 0,
      width: 0,
    }),
  };
});

const Score = createComponent('ClockScore', {
  value: { type: Types.Float32, default: 0 },
  count: { type: Types.Int32, default: 0 },
  label: { type: Types.String, default: '' },
  on: { type: Types.Boolean, default: false },
  mode: {
    type: Types.Enum,
    enum: { Idle: 'idle', Run: 'run' },
    default: 'idle',
  },
  target: { type: Types.Entity, default: null },
  dir: { type: Types.Vec3, default: [0, 0, 0] },
  extra: { type: Types.Object, default: null },
});
const Grabbed = createComponent('ClockGrabbed', {});
const Enemy = createComponent('ClockEnemy', {
  hp: { type: Types.Float32, default: 10 },
});
const Dead = createComponent('ClockDead', {});

const FRAME_MS = 1000 / 60;

interface Fixture {
  world: World;
  clock: ClockRuntime;
  xr: { isPresenting: boolean };
  spawn(name: string, position?: [number, number, number]): Entity;
  facts(frame: number, extra?: Partial<ClockFacts>): ClockFacts;
}

function fixture(): Fixture {
  const world = new World();
  world
    .registerComponent(Transform)
    .registerComponent(LevelTag)
    .registerComponent(Visibility)
    .registerComponent(Score)
    .registerComponent(Grabbed)
    .registerComponent(Enemy)
    .registerComponent(Dead);
  world.scene = new Scene();
  world.sceneEntity = world.createTransformEntity(world.scene);
  const level = world.createTransformEntity(undefined, {
    parent: world.sceneEntity,
  });
  world.activeLevel = signal(level);
  const rig = new Group();
  const playerEntity = world.createTransformEntity(rig, {
    parent: world.sceneEntity,
    persistent: true,
  });
  world.camera = new PerspectiveCamera();
  world.camera.position.set(0, 1.6, 0);
  world.cameraEntity = world.createTransformEntity(world.camera, {
    parent: playerEntity,
    persistent: true,
  });
  const persistent = (object: Group) =>
    world.createTransformEntity(object, {
      parent: playerEntity,
      persistent: true,
    });
  const head = new Group();
  head.position.set(0, 1.7, 0.5);
  const headEntity = persistent(head);
  const gripLeft = persistent(new Group());
  const gripRight = persistent(new Group());
  gripRight.object3D!.position.set(0.3, 1, -0.3);
  world.playerEntity = playerEntity;
  world.playerHeadEntity = headEntity;
  world.playerSpaceEntities = {
    head: headEntity,
    raySpaces: { left: gripLeft, right: gripRight },
    gripSpaces: { left: gripLeft, right: gripRight },
    indexTipSpaces: { left: gripLeft, right: gripRight },
  };
  const xr = { isPresenting: false };
  (world as any).renderer = { xr };
  world.scene.updateMatrixWorld(true);
  return {
    world,
    clock: new ClockRuntime(world),
    xr,
    spawn(name, position = [0, 0, 0]) {
      const object = new Group();
      object.name = name;
      object.position.set(...position);
      const entity = world.createTransformEntity(object);
      world.scene.updateMatrixWorld(true);
      return entity;
    },
    facts(frame, extra = {}) {
      return {
        frame,
        timeMs: frame * FRAME_MS,
        ready: true,
        quiet: true,
        inputsDone: [],
        pendingInputs: [],
        errors: [],
        logs: [],
        ...extra,
      };
    },
  };
}

function prepare(
  f: Fixture,
  until: string[],
  trace: string[] = [],
  options: { allowUnloaded?: boolean; lastInput?: string | null } = {},
): number {
  const result = f.clock.prepare({
    until,
    trace,
    allowUnloaded: options.allowUnloaded ?? false,
    lastInput: options.lastInput ?? null,
  });
  if (!result.ok) {
    throw new Error(`${result.error.code}: ${result.error.message}`);
  }
  return result.handle;
}

function prepareError(
  f: Fixture,
  until: string[],
  trace: string[] = [],
  options: { allowUnloaded?: boolean; lastInput?: string | null } = {},
) {
  const result: ClockPrepareResult = f.clock.prepare({
    until,
    trace,
    allowUnloaded: options.allowUnloaded ?? false,
    lastInput: options.lastInput ?? null,
  });
  expect(result.ok).toBe(false);
  return (result as Extract<ClockPrepareResult, { ok: false }>).error;
}

/** Run frames start+1 … until `stop` or `frames` run out; `each` mutates before a frame's check. */
function run(
  f: Fixture,
  handle: number,
  frames: number,
  each: (frame: number) => void = () => {},
  extra: (frame: number) => Partial<ClockFacts> = () => ({}),
): { frame: number; result: ClockFrameResult; samples: unknown[][] } {
  let result: ClockFrameResult = { stop: null };
  const samples: unknown[][] = [];
  let frame = 0;
  for (frame = 1; frame <= frames; frame++) {
    each(frame);
    f.world.scene.updateMatrixWorld(true);
    result = f.clock.afterFrame(handle, f.facts(frame, extra(frame)));
    if (result.samples) {
      samples.push(result.samples);
    }
    if (result.stop || result.conditionError) {
      break;
    }
  }
  return { frame, result, samples };
}

describe('clock evaluator: states', () => {
  it('fires a query state when an entity gains the component, with its entities', () => {
    const f = fixture();
    const mug = f.spawn('mug');
    const handle = prepare(f, ["ClockGrabbed on 'mug'"]);
    f.clock.start(handle, f.facts(0));
    const { frame, result } = run(f, handle, 10, (n) => {
      if (n === 3) {
        mug.addComponent(Grabbed);
      }
    });
    expect(frame).toBe(3);
    expect(result.stop).toEqual({
      fired: [
        {
          until: 0,
          condition: "ClockGrabbed on 'mug'",
          entities: [{ index: mug.index, name: 'mug' }],
        },
      ],
      error: false,
    });
  });

  it('none, count, without and where', () => {
    const f = fixture();
    const a = f.spawn('a');
    const b = f.spawn('b');
    a.addComponent(Enemy, { hp: 5 });
    b.addComponent(Enemy, { hp: 0 });
    const handle = prepare(f, [
      'none ClockEnemy',
      'count ClockEnemy without ClockDead where ClockEnemy.hp > 0 == 2',
    ]);
    f.clock.start(handle, f.facts(0));
    const { frame, result } = run(f, handle, 10, (n) => {
      if (n === 2) {
        b.setValue(Enemy, 'hp', 3);
      }
    });
    expect(frame).toBe(2);
    expect(result.stop?.fired.map((x) => x.until)).toEqual([1]);
    expect(result.stop?.fired[0].entities.map((e) => e.name)).toEqual([
      'a',
      'b',
    ]);

    const g = fixture();
    const c = g.spawn('c');
    c.addComponent(Enemy);
    const h2 = prepare(g, ['none ClockEnemy without ClockDead']);
    g.clock.start(h2, g.facts(0));
    expect(run(g, h2, 5, (n) => n === 4 && c.addComponent(Dead)).frame).toBe(4);
  });

  it('field conditions: numbers, text, booleans, enums, entity refs and vector indexes', () => {
    const f = fixture();
    const game = f.spawn('game');
    const other = f.spawn('other');
    game.addComponent(Score);
    const handle = prepare(f, [
      "ClockScore.value >= 3 on 'game'",
      'ClockScore.label == "won" on \'game\'',
      "ClockScore.on == true on 'game'",
      "ClockScore.mode in ('run') on 'game'",
      `ClockScore.target == #${other.index} on 'game'`,
      "ClockScore.dir[2] < -1 on 'game'",
      "ClockScore.count != 0 on 'game'",
    ]);
    f.clock.start(handle, f.facts(0));
    const mutations: Array<() => void> = [
      () => game.setValue(Score, 'value', 3),
      () => game.setValue(Score, 'label', 'won'),
      () => game.setValue(Score, 'on', true),
      () => game.setValue(Score, 'mode', 'run'),
      () => game.setValue(Score, 'target', other),
      () => {
        game.getVectorView(Score, 'dir')[2] = -2;
      },
      () => game.setValue(Score, 'count', 1),
    ];
    mutations.forEach((mutate, index) => {
      mutate();
      f.world.scene.updateMatrixWorld(true);
      const result = f.clock.afterFrame(handle, f.facts(index + 1));
      expect(result.stop?.fired.map((x) => x.until)).toEqual(
        Array.from({ length: index + 1 }, (_, i) => i),
      );
    });
  });

  it('Object3D fields: worldPosition, visible and worldVisible', () => {
    const f = fixture();
    const parent = f.spawn('parent', [0, 2, 0]);
    const child = new Group();
    child.name = 'child';
    child.position.set(0, 1, 0);
    const childEntity = f.world.createTransformEntity(child, parent);
    f.world.scene.updateMatrixWorld(true);
    const handle = prepare(f, [
      "Object3D.worldPosition[1] > 3.5 on 'child'",
      "Object3D.worldVisible == false on 'child'",
      "Object3D.visible == false on 'child'",
    ]);
    f.clock.start(handle, f.facts(0));
    const first = run(f, handle, 1, () => {
      parent.object3D!.position.y = 3;
    });
    expect(first.result.stop?.fired.map((x) => x.until)).toEqual([0]);
    expect(first.result.stop?.fired[0].entities).toEqual([
      { index: childEntity.index, name: 'child' },
    ]);
    parent.object3D!.visible = false;
    const second = f.clock.afterFrame(handle, f.facts(2));
    expect(second.stop?.fired.map((x) => x.until)).toEqual([0, 1]);
  });

  it('distance (entity, any query, point), speed and facing', () => {
    const f = fixture();
    const ball = f.spawn('ball', [0, 0, -5]);
    const hud = f.spawn('hud', [0, 1.6, -1]);
    const e1 = f.spawn('e1', [10, 0, 0]);
    const e2 = f.spawn('e2', [0, 0, 10]);
    e1.addComponent(Enemy);
    e2.addComponent(Enemy);
    const handle = prepare(f, [
      "distance 'ball' [0, 0, 0] < 1",
      "distance any ClockEnemy 'ball' < 2",
      "speed 'ball' > 30",
      "facing headset 'hud' < 5",
    ]);
    f.clock.start(handle, f.facts(0));
    // Frame 1: the ball moves 1 m in one frame: 60 m/s. headset is the camera
    // outside XR (at 0,1.6,0, looking down -Z), so the hud straight ahead was
    // already faced on the frozen frame: trueAtStart. Speed is undefined on
    // the frozen frame (no previous position), so it never is.
    let r = run(f, handle, 1, () => ball.object3D!.position.set(0, 0, -4));
    expect(r.result.stop?.fired.map((x) => x.until)).toEqual([2, 3]);
    expect(r.result.stop?.fired[0].trueAtStart).toBeUndefined();
    expect(r.result.stop?.fired[1]).toMatchObject({
      trueAtStart: true,
      entities: [{ index: f.world.cameraEntity.index }],
    });

    ball.object3D!.position.set(9, 0, 0);
    f.world.scene.updateMatrixWorld(true);
    r = { ...r, result: f.clock.afterFrame(handle, f.facts(2)) };
    const fired = r.result.stop?.fired.find((x) => x.until === 1);
    expect(fired?.entities).toEqual([{ index: e1.index, name: 'e1' }]);
    void hud;
  });

  it('host facts: ready, quiet, inputs idle, input <id|last> done, xr presenting', () => {
    const f = fixture();
    const handle = prepare(
      f,
      [
        'input last done',
        'input in-2 done',
        'inputs idle',
        'xr presenting',
        'becomes ready',
        'becomes quiet',
      ],
      [],
      { lastInput: 'in-1' },
    );
    f.clock.start(
      handle,
      f.facts(0, {
        ready: false,
        quiet: false,
        pendingInputs: ['in-1', 'in-2'],
      }),
    );
    const step = (frame: number, extra: Partial<ClockFacts>) =>
      f.clock
        .afterFrame(handle, f.facts(frame, extra))
        .stop?.fired.map((x) => x.until) ?? [];
    expect(
      step(1, { ready: false, quiet: false, pendingInputs: ['in-1', 'in-2'] }),
    ).toEqual([]);
    expect(
      step(2, {
        ready: true,
        quiet: false,
        inputsDone: ['in-1'],
        pendingInputs: ['in-2'],
      }),
    ).toEqual([0, 4]);
    expect(
      step(3, { quiet: true, inputsDone: ['in-1', 'in-2'], pendingInputs: [] }),
    ).toEqual([0, 1, 2, 5]);
    f.xr.isPresenting = true;
    expect(step(4, {})).toContain(3);
  });

  it('input last without an input is clock_bad_condition', () => {
    const f = fixture();
    expect(prepareError(f, ['ready', 'input last done'])).toMatchObject({
      code: 'clock_bad_condition',
      until: 1,
    });
  });
});

describe('clock evaluator: resolution errors', () => {
  it('unknown components and fields, vector indexes, enum values', () => {
    const f = fixture();
    f.spawn('game').addComponent(Score);
    expect(prepareError(f, ['Nope'])).toMatchObject({
      code: 'clock_unknown_component',
      until: 0,
    });
    expect(
      prepareError(f, ['ready'], ["ClockScore.nope on 'game'"]),
    ).toMatchObject({
      code: 'clock_unknown_field',
      trace: 0,
    });
    expect(prepareError(f, ["ClockScore.dir == 1 on 'game'"]).code).toBe(
      'clock_vector_needs_index',
    );
    expect(prepareError(f, ["Object3D.worldPosition > 1 on 'game'"]).code).toBe(
      'clock_vector_needs_index',
    );
    const range = prepareError(f, ["ClockScore.dir[3] > 1 on 'game'"]);
    expect(range.code).toBe('clock_bad_condition');
    expect(range.message).toMatch(/indexes 0-2/);
    expect(
      prepareError(f, ["ClockScore.value[0] > 1 on 'game'"]).message,
    ).toMatch(/not a vector/);
    expect(prepareError(f, ["Object3D.scale == 1 on 'game'"]).code).toBe(
      'clock_unknown_field',
    );
    const enumError = prepareError(f, ["ClockScore.mode == 'fly' on 'game'"]);
    expect(enumError.code).toBe('clock_bad_condition');
    expect(enumError.message).toMatch(/'idle', 'run'/);
    expect(
      prepareError(f, ["ClockScore.value == 'x' on 'game'"]).message,
    ).toMatch(/takes a number/);
    expect(
      prepareError(f, ["ClockScore.target == 3 on 'game'"]).message,
    ).toMatch(/an entity/);
  });

  it('allowUnloaded defers unknown components until they register', () => {
    const f = fixture();
    const thing = f.spawn('thing');
    const handle = prepare(
      f,
      ['ClockLater', "ClockLater.level > 1 on 'thing'"],
      ["ClockLater.level on 'thing'"],
      { allowUnloaded: true },
    );
    f.clock.start(handle, f.facts(0));
    expect(f.clock.afterFrame(handle, f.facts(1)).stop).toBeNull();
    const Later = createComponent('ClockLater', {
      level: { type: Types.Float32, default: 0 },
    });
    thing.addComponent(Later, { level: 2 });
    const result = f.clock.afterFrame(handle, f.facts(2));
    expect(result.stop?.fired.map((x) => x.until)).toEqual([0, 1]);
    expect(result.samples).toEqual([2]);
  });

  it('entities: not found, ambiguous names, and built-ins that need XR', () => {
    const f = fixture();
    const a = f.spawn('twin');
    const b = f.spawn('twin');
    expect(prepareError(f, ['speed #999 > 1']).code).toBe(
      'clock_entity_not_found',
    );
    expect(prepareError(f, ["speed 'ghost' > 1"]).code).toBe(
      'clock_entity_not_found',
    );
    // The suggested command is for a shell.
    expect(prepareError(f, ['speed "Bob\'s cube" > 1']).message).toContain(
      `--input-json '{"namePattern":"Bob'\\''s cube"}'`,
    );
    const ambiguous = prepareError(f, ["speed 'twin' > 1"]);
    expect(ambiguous.code).toBe('clock_entity_ambiguous');
    expect(ambiguous.message).toContain(`#${a.index}, #${b.index}`);
    // A query's `on` matches every entity with the name.
    a.addComponent(Grabbed);
    b.addComponent(Grabbed);
    const handle = prepare(f, ["count ClockGrabbed on 'twin' == 2"]);
    f.clock.start(handle, f.facts(0));
    expect(
      f.clock.afterFrame(handle, f.facts(1)).stop?.fired[0].entities,
    ).toHaveLength(2);
    const needsXr = prepareError(f, ['speed controller-left > 1']);
    expect(needsXr.code).toBe('clock_entity_not_found');
    expect(needsXr.message).toMatch(/needs XR presenting/);
    expect(prepareError(f, ['ClockGrabbed on hand-right']).code).toBe(
      'clock_entity_not_found',
    );
  });

  it('a name that is not exact is refused with the name it probably meant, never acted on', () => {
    const f = fixture();
    f.spawn('Bowling Ball');
    f.spawn('Pin 1');
    const loose = prepareError(f, ["enters ClockGrabbed on 'ball'"]);
    expect(loose.code).toBe('clock_entity_not_found');
    expect(loose.message).toContain("Did you mean 'Bowling Ball'?");
    expect(prepareError(f, ["speed 'bowling-ball' > 1"]).message).toContain(
      "Did you mean 'Bowling Ball'?",
    );
    expect(prepareError(f, ["speed 'ghost' > 1"]).message).not.toContain(
      'Did you mean',
    );
  });

  it('headset follows XR; controllers become unavailable when XR ends', () => {
    const f = fixture();
    f.xr.isPresenting = true;
    const handle = prepare(
      f,
      ['Object3D.worldPosition[1] > 5 on controller-right'],
      [
        'Object3D.worldPosition[1] on headset',
        'Object3D.worldPosition[0] on controller-right',
      ],
    );
    f.clock.start(handle, f.facts(0));
    const r1 = f.clock.afterFrame(handle, f.facts(1));
    // In XR the headset is the head entity (y 1.7).
    expect(r1.samples?.[0]).toBeCloseTo(1.7);
    expect(r1.samples?.[1]).toBeCloseTo(0.3);
    f.xr.isPresenting = false;
    const r2 = f.clock.afterFrame(handle, f.facts(2));
    // Outside XR it is the camera (y 1.6); the controller is gone.
    expect(r2.samples?.[0]).toBeCloseTo(1.6);
    expect(r2.samples?.[1]).toBeNull();
    const finish = f.clock.finish(handle);
    expect(finish.unmet[0]).toMatchObject({
      until: 0,
      matched: false,
      unavailableFrom: 2,
      last: null,
    });
  });
});

describe('clock evaluator: events and timing', () => {
  it('trueAtStart for states; events never fire for what was already true', () => {
    const f = fixture();
    const mug = f.spawn('mug');
    mug.addComponent(Grabbed);
    const handle = prepare(f, [
      "enters ClockGrabbed on 'mug'",
      "ClockGrabbed on 'mug'",
    ]);
    f.clock.start(handle, f.facts(0));
    const result = f.clock.afterFrame(handle, f.facts(1));
    expect(result.stop?.fired).toEqual([
      {
        until: 1,
        condition: "ClockGrabbed on 'mug'",
        entities: [{ index: mug.index, name: 'mug' }],
        trueAtStart: true,
      },
    ]);
    expect(f.clock.finish(handle).unmet).toEqual([
      {
        until: 0,
        condition: "enters ClockGrabbed on 'mug'",
        matched: false,
        trueAtStart: true,
      },
    ]);
  });

  it('enters and leaves report the entities that changed', () => {
    const f = fixture();
    const a = f.spawn('a');
    const b = f.spawn('b');
    a.addComponent(Grabbed);
    const enters = prepare(f, ['enters ClockGrabbed']);
    const leaves = prepare(f, ['leaves ClockGrabbed']);
    f.clock.start(enters, f.facts(0));
    f.clock.start(leaves, f.facts(0));
    b.addComponent(Grabbed);
    expect(
      f.clock.afterFrame(enters, f.facts(1)).stop?.fired[0].entities,
    ).toEqual([{ index: b.index, name: 'b' }]);
    expect(f.clock.afterFrame(leaves, f.facts(1)).stop).toBeNull();
    a.destroy();
    expect(
      f.clock.afterFrame(leaves, f.facts(2)).stop?.fired[0].entities,
    ).toEqual([{ index: a.index, name: 'a' }]);
  });

  it('becomes is a false→true edge relative to the previous frame', () => {
    const f = fixture();
    const game = f.spawn('game');
    game.addComponent(Score, { value: 5 });
    const handle = prepare(f, ["becomes ClockScore.value >= 3 on 'game'"]);
    f.clock.start(handle, f.facts(0));
    expect(run(f, handle, 3).result.stop).toBeNull();
    const unmet = f.clock.finish(handle).unmet[0];
    expect(unmet).toMatchObject({ trueAtStart: true, last: 5 });
    const h2 = prepare(f, ["becomes ClockScore.value >= 3 on 'game'"]);
    game.setValue(Score, 'value', 0);
    f.clock.start(h2, f.facts(0));
    const r = run(f, h2, 5, (n) => n === 3 && game.setValue(Score, 'value', 4));
    expect(r.frame).toBe(3);
  });

  it('for holds the whole chain for the length (ms and frames) and reports longestMs', () => {
    const f = fixture();
    const game = f.spawn('game');
    game.addComponent(Score);
    const ms = prepare(f, [
      "ClockScore.on == true on 'game' && ready for 100ms",
    ]);
    const frames = prepare(f, ["ClockScore.on == true on 'game' for 3f"]);
    f.clock.start(ms, f.facts(0));
    f.clock.start(frames, f.facts(0));
    const fired: Record<string, number> = {};
    for (let n = 1; n <= 20; n++) {
      if (n === 2) {
        game.setValue(Score, 'on', true);
      }
      if (n === 4) {
        game.setValue(Score, 'on', false); // breaks the hold
      }
      if (n === 6) {
        game.setValue(Score, 'on', true);
      }
      for (const [label, handle] of [
        ['ms', ms],
        ['frames', frames],
      ] as const) {
        if (fired[label] === undefined) {
          const result = f.clock.afterFrame(handle, f.facts(n));
          if (result.stop) {
            fired[label] = n;
          }
        }
      }
    }
    // Held from frame 6: 3 frames later is 9; 100 ms (6 frames) later is 12.
    expect(fired).toEqual({ frames: 9, ms: 12 });

    const g = fixture();
    const handle = prepare(g, ['ready for 1s']);
    g.clock.start(handle, g.facts(0, { ready: false }));
    for (let n = 1; n <= 30; n++) {
      g.clock.afterFrame(handle, g.facts(n, { ready: n > 10 }));
    }
    const unmet = g.clock.finish(handle).unmet[0];
    expect(unmet.longestMs).toBeCloseTo(19 * FRAME_MS);
    expect(unmet.matched).toBeUndefined();
  });

  it('error and log events; error wins and sets error: true', () => {
    const f = fixture();
    const handle = prepare(f, ['ready', 'error /boom/', 'log warn /fps/']);
    f.clock.start(handle, f.facts(0, { ready: false }));
    expect(
      f.clock.afterFrame(
        handle,
        f.facts(1, {
          ready: false,
          errors: [{ name: 'TypeError', message: 'other' }],
          logs: [{ level: 'error', text: 'fps low' }],
        }),
      ).stop,
    ).toBeNull();
    const result = f.clock.afterFrame(
      handle,
      f.facts(2, {
        errors: [{ name: 'Error', message: 'boom!' }],
        logs: [{ level: 'warn', text: 'fps low' }],
      }),
    );
    expect(result.stop?.error).toBe(true);
    expect(result.stop?.fired.map((x) => x.until)).toEqual([0, 1, 2]);
    // log error without a regex matches any error-level line.
    const h2 = prepare(f, ['log error']);
    f.clock.start(h2, f.facts(0));
    expect(
      f.clock.afterFrame(
        h2,
        f.facts(1, { logs: [{ level: 'error', text: 'anything' }] }),
      ).stop?.error,
    ).toBe(false);
  });

  it('audio started joins ECS clauses with &&', () => {
    const f = fixture();
    const handle = prepare(f, ['audio started && ready']);
    f.clock.start(handle, f.facts(0, { audioStarts: 1 }));
    expect(
      f.clock.afterFrame(handle, f.facts(1, { ready: false, audioStarts: 1 }))
        .stop,
    ).toBeNull();
    expect(f.clock.afterFrame(handle, f.facts(2)).stop).toBeNull();
    const result = f.clock.afterFrame(handle, f.facts(3, { audioStarts: 2 }));
    expect(result.stop?.fired.map((x) => x.until)).toEqual([0]);
  });

  it('OR across until[]: the first frame where any holds stops, listing all that hold', () => {
    const f = fixture();
    const handle = prepare(f, ['inputs idle', 'quiet', 'ready']);
    f.clock.start(
      handle,
      f.facts(0, { ready: false, quiet: false, pendingInputs: ['in-1'] }),
    );
    const r = run(f, handle, 5, undefined, (n) =>
      n < 3
        ? { ready: false, quiet: false, pendingInputs: ['in-1'] }
        : { ready: false, quiet: true, pendingInputs: [] },
    );
    expect(r.frame).toBe(3);
    expect(r.result.stop?.fired.map((x) => x.until)).toEqual([0, 1]);
    expect(f.clock.finish(handle).unmet).toEqual([
      { until: 2, condition: 'ready', matched: false, last: false },
    ]);
  });
});

describe('clock evaluator: js', () => {
  it('evaluates with $world, $scene, $obj and $entity', () => {
    const f = fixture();
    const lamp = f.spawn('lamp');
    lamp.object3D!.userData.intensity = 0;
    const handle = prepare(
      f,
      [
        `js $obj("lamp").userData.intensity > 0 && $entity(${lamp.index}).object3D === $obj('lamp') && $scene === $world.scene`,
      ],
      ['js $obj("lamp").userData.intensity'],
    );
    f.clock.start(handle, f.facts(0));
    const r = run(f, handle, 5, (n) => {
      if (n === 2) {
        lamp.object3D!.userData.intensity = 3;
      }
    });
    expect(r.frame).toBe(2);
    expect(r.samples).toEqual([[0], [3]]);
  });

  it('$obj falls back to scene objects and rejects shared entity names', () => {
    const f = fixture();
    const plain = new Group();
    plain.name = 'decor';
    plain.userData.on = true;
    f.world.scene.add(plain);
    f.spawn('twin');
    f.spawn('twin');
    const ok = prepare(f, ['js $obj("decor").userData.on']);
    f.clock.start(ok, f.facts(0));
    expect(f.clock.afterFrame(ok, f.facts(1)).stop?.fired[0].trueAtStart).toBe(
      true,
    );
    const shared = prepare(f, ['js $obj("twin")']);
    f.clock.start(shared, f.facts(0));
    const result = f.clock.afterFrame(shared, f.facts(1));
    expect(result.stop).toBeNull();
    expect(result.conditionError).toMatchObject({ until: 0 });
    expect(result.conditionError?.message).toMatch(/2 entities have that name/);
  });

  it('a thrown js condition or trace is a conditionError; a syntax error is clock_bad_condition', () => {
    const f = fixture();
    const handle = prepare(f, ['ready', 'js $frame > 3 ? null.x : false']);
    f.clock.start(handle, f.facts(0, { ready: false }));
    const result = f.clock.afterFrame(handle, f.facts(1, { ready: false }));
    expect(result.conditionError).toMatchObject({ until: 1 });
    expect(result.conditionError?.message).toMatch(/ReferenceError/);

    const t = prepare(f, ['ready'], ['js undefinedThing.x']);
    f.clock.start(t, f.facts(0, { ready: false }));
    expect(
      f.clock.afterFrame(t, f.facts(1, { ready: false })).conditionError,
    ).toMatchObject({
      trace: 0,
    });
    expect(prepareError(f, ['js 1 +'])).toMatchObject({
      code: 'clock_bad_condition',
      until: 0,
    });
  });

  it('an error condition wins over a thrown js condition in the same frame', () => {
    const f = fixture();
    const handle = prepare(f, ['js null.x', 'error']);
    f.clock.start(handle, f.facts(0));
    // start's throw is reported on the first frame.
    expect(f.clock.afterFrame(handle, f.facts(1)).conditionError).toBeDefined();
    const result = f.clock.afterFrame(
      handle,
      f.facts(2, { errors: [{ name: 'Error', message: 'x' }] }),
    );
    expect(result.stop?.error).toBe(true);
    expect(result.conditionError).toBeUndefined();
  });
});

describe('clock evaluator: unmet details and traces', () => {
  it('closest, last, parts, neverDefined and matched:false', () => {
    const f = fixture();
    const game = f.spawn('game');
    const bare = f.spawn('bare');
    game.addComponent(Score);
    const handle = prepare(f, [
      "ClockScore.value >= 10 on 'game'",
      "ClockScore.value >= 10 on 'game' && ready",
      "ClockScore.value > 0 on 'bare'",
    ]);
    f.clock.start(handle, f.facts(0, { ready: false }));
    const values = [2, 7, 4];
    run(
      f,
      handle,
      3,
      (n) => game.setValue(Score, 'value', values[n - 1]),
      () => ({ ready: false }),
    );
    const { unmet } = f.clock.finish(handle);
    expect(unmet[0]).toEqual({
      until: 0,
      condition: "ClockScore.value >= 10 on 'game'",
      matched: false,
      closest: { frame: 2, value: 7 },
      last: 4,
    });
    expect(unmet[1]).toMatchObject({
      until: 1,
      matched: false,
      parts: [
        {
          until: 1,
          condition: "ClockScore.value >= 10 on 'game'",
          closest: { frame: 2, value: 7 },
          last: 4,
          matched: false,
        },
        { until: 1, condition: 'ready', matched: false, last: false },
      ],
    });
    expect(unmet[2]).toEqual({
      until: 2,
      condition: "ClockScore.value > 0 on 'bare'",
      matched: false,
      neverDefined: true,
    });
    void bare;
  });

  it('trace summaries: start, end, firstChange, min, max; per-frame samples', () => {
    const f = fixture();
    const ball = f.spawn('ball', [0, 5, 0]);
    const handle = prepare(
      f,
      ['ready'],
      [
        "Object3D.worldPosition[1] on 'ball'",
        "speed 'ball'",
        "distance 'ball' player",
      ],
    );
    f.clock.start(handle, f.facts(0, { ready: false }));
    const heights = [5, 4, 3, 3.5];
    const r = run(
      f,
      handle,
      4,
      (n) => (ball.object3D!.position.y = heights[n - 1]),
      () => ({ ready: false }),
    );
    expect(r.samples.map((s) => s[0])).toEqual(heights);
    expect(r.samples[0][1]).toBe(0);
    expect(r.samples[1][1]).toBeCloseTo(60);
    expect(r.samples[3][2]).toBeCloseTo(3.5);
    const [height, speed] = f.clock.finish(handle).trace;
    expect(height).toEqual({
      expr: "Object3D.worldPosition[1] on 'ball'",
      entity: { index: ball.index, name: 'ball' },
      start: { frame: 0, timeMs: 0, value: 5 },
      end: { frame: 4, timeMs: 4 * FRAME_MS, value: 3.5 },
      firstChange: { frame: 2, timeMs: 2 * FRAME_MS, value: 4 },
      min: { frame: 3, timeMs: 3 * FRAME_MS, value: 3 },
      max: { frame: 0, timeMs: 0, value: 5 },
    });
    // Speed is undefined on the frozen frame (no previous position).
    expect(speed.start).toEqual({ frame: 0, timeMs: 0, value: null });
    expect(speed.max?.value).toBeCloseTo(60);
  });

  it('trace firstChange ignores float noise (a relative epsilon)', () => {
    const f = fixture();
    const ball = f.spawn('ball', [0, 5, 0]);
    const handle = prepare(
      f,
      ['ready'],
      ["Object3D.worldPosition[1] on 'ball'"],
    );
    f.clock.start(handle, f.facts(0, { ready: false }));
    const heights = [5, 5 + 1e-8, 5 - 2e-8, 4.9];
    run(
      f,
      handle,
      4,
      (n) => (ball.object3D!.position.y = heights[n - 1]),
      () => ({ ready: false }),
    );
    const [height] = f.clock.finish(handle).trace;
    expect(height.firstChange).toMatchObject({ frame: 4 });
    expect(height.firstChange?.value).toBeCloseTo(4.9);
  });

  it('traceValueChanged: numbers within a millionth (relative, at least 1e-6) are the same', () => {
    expect(traceValueChanged(1.6, 1.6 + 1e-8)).toBe(false);
    expect(traceValueChanged(0, 1e-8)).toBe(false);
    expect(traceValueChanged(0, 1e-3)).toBe(true);
    expect(traceValueChanged(1e6, 1e6 + 0.5)).toBe(false);
    expect(traceValueChanged(1e6, 1e6 + 5)).toBe(true);
    expect(traceValueChanged([1, 2, 3], [1, 2 + 1e-9, 3])).toBe(false);
    expect(traceValueChanged([1, 2, 3], [1, 2.1, 3])).toBe(true);
    expect(traceValueChanged({ a: 1 }, { a: 1 + 1e-9 })).toBe(false);
    expect(traceValueChanged({ a: 1 }, { b: 1 })).toBe(true);
    expect(traceValueChanged('x', 'y')).toBe(true);
    expect(traceValueChanged(null, 0)).toBe(true);
    expect(traceValueChanged(true, true)).toBe(false);
  });

  it('reports ECS changes between start and finish', () => {
    const f = fixture();
    const game = f.spawn('game');
    game.addComponent(Score);
    const handle = prepare(f, ['ready']);
    f.clock.start(handle, f.facts(0, { ready: false }));
    game.setValue(Score, 'value', 2);
    game.addComponent(Grabbed);
    f.spawn('new');
    f.clock.afterFrame(handle, f.facts(1, { ready: false }));
    const { ecs } = f.clock.finish(handle);
    expect(ecs.created).toBe(1);
    expect(ecs.destroyed).toBe(0);
    expect(ecs.changes).toEqual(
      expect.arrayContaining([
        {
          entity: game.index,
          name: 'game',
          component: 'ClockScore',
          field: 'value',
          from: 0,
          to: 2,
        },
        {
          entity: game.index,
          name: 'game',
          component: 'ClockGrabbed',
          field: '*',
          from: null,
          to: {},
        },
      ]),
    );
  });

  it('handles are independent and released handles answer empty', () => {
    const f = fixture();
    const a = prepare(f, ['ready']);
    const b = prepare(f, ['quiet']);
    expect(b).not.toBe(a);
    f.clock.release(a);
    expect(f.clock.afterFrame(a, f.facts(1))).toEqual({ stop: null });
    expect(f.clock.finish(a).unmet).toEqual([]);
  });
});

describe('clock digest', () => {
  it('is 8 hex chars, stable for the same world and sensitive to one field', () => {
    const f = fixture();
    const game = f.spawn('game', [1, 2, 3]);
    game.addComponent(Score, { extra: { b: 1, a: [1, 2] } });
    const d1 = f.clock.digest();
    expect(d1).toMatch(/^[0-9a-f]{8}$/);
    expect(f.clock.digest()).toBe(d1);

    // Same construction, separate world: same digest.
    const g = fixture();
    g.spawn('game', [1, 2, 3]).addComponent(Score, {
      extra: { a: [1, 2], b: 1 },
    });
    expect(g.clock.digest()).toBe(d1);

    game.setValue(Score, 'value', 1e-7);
    expect(f.clock.digest()).not.toBe(d1);
    game.setValue(Score, 'value', 0);
    expect(f.clock.digest()).toBe(d1);

    game.object3D!.position.x = 1.0000001;
    f.world.scene.updateMatrixWorld(true);
    expect(f.clock.digest()).not.toBe(d1);
  });

  it('is independent of read-only caches and read tools', () => {
    const f = fixture();
    const mesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
    mesh.name = 'crate';
    const entity = f.world.createTransformEntity(mesh);
    entity.addComponent(Score);
    f.world.scene.updateMatrixWorld(true);
    const before = f.clock.digest();
    (f.world as any).getActiveRoot = () => f.world.scene;
    Object.assign((f.world as any).renderer, {
      constructor: { name: 'R' },
      domElement: { width: 1, height: 1 },
      getClearAlpha: () => 1,
      getPixelRatio: () => 1,
      info: {
        memory: { geometries: 0, textures: 0 },
        programs: [],
        render: { calls: 0, lines: 0, points: 0, triangles: 0 },
      },
      shadowMap: { enabled: false },
      toneMapping: 0,
      toneMappingExposure: 1,
    });
    getRenderStats(f.world);
    expect(mesh.geometry.boundingBox).toBeNull();
    mesh.geometry.computeBoundingBox();
    mesh.geometry.computeBoundingSphere();
    expect(f.clock.digest()).toBe(before);
  });
});

describe('clock digest and audio', () => {
  it('covers AudioSource playback state (virtual audio clock) and configuration', () => {
    // Core's AudioSource (registered when @iwsdk/core loads); playback state lives in `_` fields.
    const AudioSourceLike = AudioSource;
    const f = fixture();
    const speaker = f.spawn('speaker');
    speaker.addComponent(AudioSourceLike);
    const before = f.clock.digest();
    speaker.setValue(AudioSourceLike, '_isPlaying', true);
    const playing = f.clock.digest();
    expect(playing).not.toBe(before);
    speaker.setValue(AudioSourceLike, 'volume', 0.5);
    expect(f.clock.digest()).not.toBe(playing);
  });
});

describe('clock runtime wiring', () => {
  it('MCPRuntime exposes clock; afterCommand updates world matrices', () => {
    const f = fixture();
    const runtime = new MCPRuntime(f.world);
    expect(runtime.clock.version).toBe(1);
    const box = f.spawn('box');
    box.object3D!.position.set(4, 0, 0);
    expect(box.object3D!.matrixWorld.elements[12]).toBe(0);
    runtime.clock.afterCommand();
    expect(box.object3D!.matrixWorld.elements[12]).toBe(4);
  });

  it('redraw renders without counting a frame or changing the digest', () => {
    const f = fixture();
    const before = f.clock.digest();
    const drawn = f.world.drawnFrames;
    expect(f.clock.redraw()).toBe(false); // the stub renderer has no render()
    const render = vi.fn();
    (f.world as any).renderer.render = render;
    expect(f.clock.redraw()).toBe(true);
    expect(render).toHaveBeenCalledWith(f.world.scene, f.world.camera);
    expect(f.world.drawnFrames).toBe(drawn);
    expect(f.clock.digest()).toBe(before);
  });

  it('a throw from the draw (a render callback) propagates to the runtime, which reports it as an app error', () => {
    const f = fixture();
    (f.world as any).renderer.render = () => {
      throw new Error('draw-time boom');
    };
    expect(() => f.clock.redraw()).toThrow('draw-time boom');
  });

  it('redraw is a real draw: what the render does (callbacks, matrices) stays, as in the render step', () => {
    const f = fixture();
    const box = f.spawn('box');
    f.clock.afterCommand();
    const before = f.clock.digest();
    // A billboard-style onBeforeRender: the draw turns the object and refreshes its matrices.
    (f.world as any).renderer.render = () => {
      box.object3D!.rotation.set(0, Math.PI / 2, 0);
      box.object3D!.updateMatrixWorld(true);
    };
    expect(f.clock.redraw()).toBe(true);
    expect(box.object3D!.rotation.y).toBeCloseTo(Math.PI / 2);
    expect(box.object3D!.matrixWorld.elements[0]).toBeCloseTo(0);
    expect(f.clock.digest()).not.toBe(before);
  });

  it('never throws for bad requests', () => {
    const f = fixture();
    expect(
      f.clock.prepare({
        until: [42 as any],
        trace: [],
        allowUnloaded: false,
        lastInput: null,
      }),
    ).toMatchObject({
      ok: false,
      error: { code: 'clock_bad_condition', until: 0 },
    });
    expect(() => f.clock.start(999, f.facts(0))).not.toThrow();
  });
});
