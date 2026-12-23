/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  CacheManager,
  ComponentRegistry,
  Grabbed,
  Group,
  loadUIKitMLAsset,
  Matrix4,
  Object3D,
  Vector3,
  World as EcsWorld,
} from '@iwsdk/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AIM_FRAMES, playerTransform, pressUi } from '../src/press-ui.js';
import { resolvePanel, worldPlacement } from '../src/ui-debug-tools.js';

// Core's grab Handle component (internal to core), by its registered id.
const Handle = ComponentRegistry.getById('Handle')!;

const PANEL_SOURCE = `
<style>.action {}</style>
<Panel id="hud-root">
  <Button id="play-button" class="action">Play</Button>
  <Button id="quit-button" class="action">Quit</Button>
</Panel>
`;

afterEach(() => {
  CacheManager.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Lays an element out as a 0.4 x 0.1 m quad (tests run no UIKit layout). */
function layOut(element: Object3D) {
  Object.defineProperty(element, 'size', { value: { value: [400, 100] } });
  Object.defineProperty(element, 'isVisible', { value: { value: true } });
  Object.defineProperty(element, 'globalPanelMatrix', {
    value: { peek: () => new Matrix4() },
  });
  element.scale.set(0.4, 0.1, 1);
}

async function setUp() {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(new Response(PANEL_SOURCE, { status: 200 })),
  );
  const asset = await loadUIKitMLAsset('/ui/hud.uikitml');
  asset.name = 'Hud Panel';
  asset.position.set(0, 1.5, -2);
  const scene = new Group();
  // The rig is moved, turned and scaled: aims must go through its whole matrix.
  const player = new Group();
  player.position.set(1, 0, 3);
  player.rotation.y = Math.PI / 2;
  player.scale.setScalar(2);
  scene.add(player, asset);
  const play = asset.requireElementById('play-button') as unknown as Object3D;
  const quit = asset.requireElementById('quit-button') as unknown as Object3D;
  layOut(play);
  layOut(quit);
  const entity = {
    active: true,
    index: 7,
    object3D: asset,
    getComponents: () => [],
    getValue: () => null,
    hasComponent: () => false,
  };
  let rayOn: { object: Object3D; point: Vector3 } | undefined;
  const afterFrames = vi.fn(async () => {});
  const world = {
    scene,
    player,
    entityManager: {
      indexLookup: [null, entity],
      getEntityByIndex: (index: number) => (index === 7 ? entity : null),
    },
    input: {
      multiPointers: { right: { getRayIntersection: () => rayOn } },
    },
    afterFrames,
  } as any;
  const state = { sessionActive: true, inputMode: 'controller' };
  const calls: Array<[string, Record<string, unknown>]> = [];
  const xr = vi.fn(async (method: string, params: Record<string, unknown>) => {
    calls.push([method, params]);
    if (method === 'get_session_status') {
      return { sessionActive: state.sessionActive };
    }
    if (method === 'get_device_state') {
      return { inputMode: state.inputMode };
    }
    return { done: method };
  });
  const point = (object: Object3D, x = 0, y = 0) => {
    object.updateWorldMatrix(true, false);
    return new Vector3(x, y, 0).applyMatrix4(object.matrixWorld);
  };
  return {
    asset,
    world,
    play,
    quit,
    xr,
    calls,
    state,
    afterFrames,
    rayOnto: (object: Object3D, at = point(object)) => {
      rayOn = { object, point: at };
    },
    point,
  };
}

const methods = (calls: Array<[string, unknown]>) =>
  calls.map(([method]) => method);

describe('pressUi', () => {
  it('aims at the element centre in the rig frame, lets the aim apply, sees the ray on it, then selects', async () => {
    const t = await setUp();
    t.rayOnto(t.play);
    const result = await pressUi(
      t.world,
      { panel: 'hud-panel', selector: '#play-button', duration: 0.2 },
      t.xr,
    );

    const center = worldPlacement(t.play as any)!.center;
    const expected = t.world.player.worldToLocal(new Vector3(...center));
    const [, look] = t.calls.find(([method]) => method === 'look_at')!;
    expect(look.device).toBe('controller-right');
    const target = look.target as { x: number; y: number; z: number };
    expect(target.x).toBeCloseTo(expected.x, 3);
    expect(target.y).toBeCloseTo(expected.y, 3);
    expect(target.z).toBeCloseTo(expected.z, 3);
    expect(t.afterFrames).toHaveBeenCalledWith(AIM_FRAMES);
    expect(methods(t.calls)).toEqual([
      'get_session_status',
      'get_device_state',
      'look_at',
      'select',
    ]);
    expect(t.calls[3][1]).toEqual({
      device: 'controller-right',
      duration: 0.2,
    });
    expect(result).toMatchObject({
      entityIndex: 7,
      selector: '#play-button',
      hit: { on: '#play-button' },
      select: { done: 'select' },
    });
    t.asset.dispose();
  });

  it('misses without selecting when the ray is on another element, and says which', async () => {
    const t = await setUp();
    t.rayOnto(t.quit);
    await expect(
      pressUi(t.world, { entityIndex: 7, selector: '#play-button' }, t.xr),
    ).rejects.toMatchObject({
      code: 'press_ui_missed',
      message: expect.stringContaining('is on #quit-button, not on it'),
      details: expect.objectContaining({ on: '#quit-button' }),
    });
    expect(methods(t.calls)).not.toContain('select');
    t.asset.dispose();
  });

  it('misses when the ray is on nothing', async () => {
    const t = await setUp();
    await expect(
      pressUi(t.world, { entityIndex: 7, selector: '#play-button' }, t.xr),
    ).rejects.toMatchObject({
      code: 'press_ui_missed',
      message: expect.stringContaining('is on nothing'),
    });
    t.asset.dispose();
  });

  it('a miss says what the controller is holding and how to let go first', async () => {
    const t = await setUp();
    // The right controller's grab pointer (id 11) holds "Snow Globe"; its ray pointer is 12.
    const ecs = new EcsWorld();
    ecs.registerComponent(Grabbed).registerComponent(Handle);
    const globe = ecs.createEntity() as any;
    globe.object3D = Object.assign(new Object3D(), { name: 'Snow Globe' });
    globe.addComponent(Grabbed);
    globe.addComponent(Handle, {
      instance: { inputState: new Map([[11, {}]]) },
    });
    t.world.entityManager.indexLookup.push(globe);
    t.world.input.multiPointers.right.getPointer = (kind: string) => ({
      id: kind === 'grab' ? 11 : 12,
    });
    const miss = pressUi(
      t.world,
      { entityIndex: 7, selector: '#play-button' },
      t.xr,
    );
    await expect(miss).rejects.toMatchObject({
      code: 'press_ui_missed',
      details: expect.objectContaining({ holding: ['"Snow Globe"'] }),
    });
    const { message } = await miss.catch((error) => error);
    expect(message).toContain('is on nothing, not on it');
    expect(message).toContain(
      'controller-right is holding "Snow Globe": release it first (xr set-gamepad-state --device controller-right --buttons \'[{"index":1,"value":0}]\', then clock advance 1f) or press with --device controller-left.',
    );
    expect(methods(t.calls)).not.toContain('select');

    // Held by the ray (a distance grab): let go with the trigger. The other controller holding it is not this one's.
    globe.getValue(Handle, 'instance').inputState = new Map([[12, {}]]);
    await expect(
      pressUi(t.world, { entityIndex: 7, selector: '#play-button' }, t.xr),
    ).rejects.toThrow(
      'release it first (xr set-select-value --device controller-right --value 0',
    );
    globe.getValue(Handle, 'instance').inputState = new Map([[99, {}]]);
    const free = await pressUi(
      t.world,
      { entityIndex: 7, selector: '#play-button' },
      t.xr,
    ).catch((error) => error);
    expect(free.message).not.toContain('holding');
    expect(free.details.holding).toBeUndefined();
    t.asset.dispose();
  });

  it('a parent that takes the pointer presses the element only inside its rectangle', async () => {
    const t = await setUp();
    const root = t.play.parent!;
    t.rayOnto(root, t.point(t.play, 0.3, 0.2));
    await expect(
      pressUi(t.world, { entityIndex: 7, selector: '#play-button' }, t.xr),
    ).resolves.toMatchObject({ hit: { on: '#hud-root' } });

    t.calls.length = 0;
    t.rayOnto(root, t.point(t.play, 0.9, 0));
    await expect(
      pressUi(t.world, { entityIndex: 7, selector: '#play-button' }, t.xr),
    ).rejects.toMatchObject({ code: 'press_ui_missed' });
    expect(methods(t.calls)).not.toContain('select');
    t.asset.dispose();
  });

  it('refuses before aiming: no XR session, hand mode, an unknown element, no layout', async () => {
    const t = await setUp();
    t.state.sessionActive = false;
    await expect(
      pressUi(t.world, { entityIndex: 7, selector: '#play-button' }, t.xr),
    ).rejects.toMatchObject({ code: 'press_ui_not_presenting' });
    t.state.sessionActive = true;
    await expect(
      pressUi(
        t.world,
        { entityIndex: 7, selector: '#play-button', device: 'hand-left' },
        t.xr,
      ),
    ).rejects.toMatchObject({
      code: 'press_ui_usage',
      message: expect.stringContaining('got "hand-left"'),
    });
    t.state.inputMode = 'hand';
    await expect(
      pressUi(t.world, { entityIndex: 7, selector: '#play-button' }, t.xr),
    ).rejects.toMatchObject({ code: 'press_ui_input_mode' });
    t.state.inputMode = 'controller';
    await expect(
      pressUi(t.world, { entityIndex: 7, selector: '#nope' }, t.xr),
    ).rejects.toMatchObject({ code: 'press_ui_not_found' });
    const root = t.play.parent!;
    await expect(
      pressUi(
        t.world,
        { entityIndex: 7, selector: `#${(root as any).properties.peek().id}` },
        t.xr,
      ),
    ).rejects.toMatchObject({ code: 'press_ui_not_visible' });
    await expect(
      pressUi(t.world, { entityIndex: 7, selector: '#play-button' }, undefined),
    ).rejects.toMatchObject({ code: 'press_ui_unavailable' });
    expect(methods(t.calls)).not.toContain('look_at');
    t.asset.dispose();
  });
});

describe('resolvePanel', () => {
  it('finds a panel by name or node id exactly (case, spaces, - and _ ignored) and suggests otherwise', async () => {
    const t = await setUp();
    expect(resolvePanel(t.world, { panel: 'HUD PANEL' }).entity.index).toBe(7);
    expect(resolvePanel(t.world, { panel: 'hud_panel' }).entity.index).toBe(7);
    expect(() => resolvePanel(t.world, { panel: 'hud' })).toThrow(
      'No UI panel named "hud". Panels: Hud Panel.',
    );
    expect(() => resolvePanel(t.world, { panel: 'Hud Panl' })).toThrow(
      'Did you mean "Hud Panel"?',
    );
    const [, first] = t.world.entityManager.indexLookup;
    t.world.entityManager.indexLookup.push({ ...first, index: 9 });
    expect(() => resolvePanel(t.world, { panel: 'Hud Panel' })).toThrow(
      '2 UI panels are named "Hud Panel": entities 7, 9. Name one by entityIndex.',
    );
    t.asset.dispose();
  });
});

describe('playerTransform', () => {
  it('reports the rig in world space with its scale', async () => {
    const t = await setUp();
    expect(playerTransform(t.world)).toMatchObject({
      device: 'player',
      position: [1, 0, 3],
      orientation: [0, 0.7071, 0, 0.7071],
      scale: [2, 2, 2],
      space: 'world',
    });
    t.asset.dispose();
  });
});
