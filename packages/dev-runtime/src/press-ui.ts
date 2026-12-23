/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  ComponentRegistry,
  type Entity,
  Grabbed,
  Matrix4,
  type Object3D,
  Quaternion,
  type UIKit,
  Vector3,
  type World,
} from '@iwsdk/core';
import { preservingMatrices } from './read-only-bounds.js';
import {
  describeElement,
  findUiElements,
  resolvePanel,
  worldPlacement,
} from './ui-debug-tools.js';

type Component<T extends UIKit.BaseOutProperties = any> = UIKit.Component<T>;

/** Sends an `xr` method to the page's emulated device (IWER), through the page's shared dispatcher. */
export type XrDispatch = (
  method: string,
  params: Record<string, unknown>,
) => Promise<unknown>;

/** A press that could not be made: `code` (press_ui_missed, press_ui_not_presenting, …) is the answer's error code. */
export class PressUiError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

/** Frames between the aim and the check: the aim applies in one, the ray pointer intersects in the next. */
export const AIM_FRAMES = 2;

const round4 = (value: number) => Math.round(value * 10000) / 10000;

/**
 * `xr press-ui`: points a controller at a UIKit element and clicks, the way a person does. Aims at the element's
 * world centre (converted to the XR origin with the player rig's matrixWorld), lets the aim apply for
 * {@link AIM_FRAMES} frames, reads what the ray pointer is on, and selects only when that is the element (or inside
 * it, or the panel at the element's rectangle when the element itself takes no pointer). A miss selects nothing and
 * throws `press_ui_missed` naming what the ray is on.
 *
 * Validation fails at once; the aim, the check and the select take frames, so on agent time the press runs in the
 * next clock advance.
 */
export async function pressUi(
  world: World,
  params: Record<string, unknown>,
  xr: XrDispatch | undefined,
): Promise<Record<string, unknown>> {
  if (!xr) {
    throw new PressUiError(
      'xr press-ui needs the IWER emulated device (the managed runtime injects it).',
      'press_ui_unavailable',
    );
  }
  const selector = params.selector;
  if (typeof selector !== 'string') {
    throw new PressUiError(
      'xr press-ui needs a selector ("#play-button") and the panel ("panel": its name, or "entityIndex").',
      'press_ui_usage',
    );
  }
  const device = params.device ?? 'controller-right';
  if (device !== 'controller-left' && device !== 'controller-right') {
    throw new PressUiError(
      `xr press-ui presses with controller-left or controller-right (got ${JSON.stringify(device)}).`,
      'press_ui_usage',
    );
  }
  const hand = device === 'controller-left' ? 'left' : 'right';
  const status = (await xr('get_session_status', {})) as {
    sessionActive?: boolean;
  };
  if (status?.sessionActive !== true) {
    throw new PressUiError(
      'xr press-ui needs a presenting XR session (the controller ray exists only in XR): run xr enter, then clock advance 2s --until "xr presenting".',
      'press_ui_not_presenting',
    );
  }
  const state = (await xr('get_device_state', {})) as { inputMode?: string };
  if (state?.inputMode && state.inputMode !== 'controller') {
    throw new PressUiError(
      `xr press-ui uses a controller ray; the input mode is ${state.inputMode}. Run xr set-input-mode {"mode":"controller"} and advance a frame first.`,
      'press_ui_input_mode',
    );
  }
  const { entity, document } = resolvePanel(world, params);
  const [element] = findUiElements(document, selector);
  if (!element) {
    throw new PressUiError(
      `No element "${selector}" in panel #${entity.index}${entity.object3D?.name ? ` (${entity.object3D.name})` : ''}. List its elements with ui inspect.`,
      'press_ui_not_found',
      { entityIndex: entity.index },
    );
  }
  const placement = preservingMatrices(world.scene, () =>
    worldPlacement(element),
  );
  if (!placement || element.isVisible?.value === false) {
    throw new PressUiError(
      `Element "${selector}" is not visible or not laid out yet: advance a frame, or check its display.`,
      'press_ui_not_visible',
      { entityIndex: entity.index },
    );
  }
  const target = toXrOrigin(world, placement.center);
  await xr('look_at', { device, target });
  await world.afterFrames(AIM_FRAMES);

  const hit = rayHit(world, hand, element);
  const aimedAt = {
    world: placement.center,
    xrOrigin: target,
  };
  if (!hit.pressed) {
    const held = heldBy(world, hand);
    const other =
      device === 'controller-left' ? 'controller-right' : 'controller-left';
    throw new PressUiError(
      `The controller ray aimed at "${selector}" is on ${hit.on ?? 'nothing'}, not on it. Nothing was selected.${
        held.length
          ? ` ${device} is holding ${held.map((h) => h.name).join(' and ')}: release it first (${releaseCommand(device, held[0]!.by)}, then clock advance 1f) or press with --device ${other}.`
          : ''
      }`,
      'press_ui_missed',
      {
        entityIndex: entity.index,
        aimedAt,
        on: hit.on ?? null,
        ...(held.length ? { holding: held.map((h) => h.name) } : {}),
      },
    );
  }
  const selected = await xr('select', {
    device,
    duration: typeof params.duration === 'number' ? params.duration : 0.15,
  });
  return {
    entityIndex: entity.index,
    selector,
    element: {
      id: describeElement(element),
      world: placement,
    },
    aimedAt,
    hit: { on: hit.on, point: hit.point },
    select: selected,
  };
}

/** A world point in the space `xr` commands take: the player rig's local frame (its scale and turn included). */
function toXrOrigin(
  world: World,
  point: [number, number, number],
): { x: number; y: number; z: number } {
  const local = new Vector3(...point);
  const player = world.player;
  if (player) {
    preservingMatrices(world.scene, () => {
      player.updateWorldMatrix(true, false);
      player.worldToLocal(local);
    });
  }
  return { x: round4(local.x), y: round4(local.y), z: round4(local.z) };
}

/**
 * What the controller's ray pointer is on, and whether a select there presses `element`: the ray is on the element
 * or inside it, or on a parent of it (a panel or a button that takes the pointer for it) at a point inside the
 * element's rectangle.
 */
function rayHit(
  world: World,
  hand: 'left' | 'right',
  element: Component<any>,
): { pressed: boolean; on?: string; point?: [number, number, number] } {
  const intersection = (
    world.input as unknown as {
      multiPointers?: Record<
        'left' | 'right',
        {
          getRayIntersection?():
            | { object: Object3D; point: Vector3 }
            | undefined;
        }
      >;
    }
  )?.multiPointers?.[hand]?.getRayIntersection?.();
  if (!intersection) {
    return { pressed: false };
  }
  const object = intersection.object;
  const point: [number, number, number] = [
    round4(intersection.point.x),
    round4(intersection.point.y),
    round4(intersection.point.z),
  ];
  const on = describeObject(object);
  if (isWithin(object, element)) {
    return { pressed: true, on, point };
  }
  if (isWithin(element, object)) {
    // A parent took the pointer: it presses the element when the ray is inside the element's rectangle.
    const inside = preservingMatrices(world.scene, () => {
      element.updateWorldMatrix(true, false);
      const local = intersection.point
        .clone()
        .applyMatrix4(new Matrix4().copy(element.matrixWorld).invert());
      return Math.abs(local.x) <= 0.5 && Math.abs(local.y) <= 0.5;
    });
    return { pressed: inside, on, point };
  }
  return { pressed: false, on, point };
}

/**
 * What `hand`'s controller holds: every grabbed entity whose grab handle that controller's grab pointer (a near grab)
 * or ray pointer (a distance grab) captured, by name, with the pointer that holds it.
 */
function heldBy(
  world: World,
  hand: 'left' | 'right',
): Array<{ name: string; by: 'grab' | 'ray' }> {
  const pointers = (
    world.input as unknown as {
      multiPointers?: Record<
        'left' | 'right',
        { getPointer?(kind: 'grab' | 'ray'): { id: number } | undefined }
      >;
    }
  )?.multiPointers?.[hand];
  const lookup = (world.entityManager as any)?.indexLookup as
    | (Entity | null)[]
    | undefined;
  if (!pointers?.getPointer || !lookup || !Grabbed.bitmask) {
    return [];
  }
  const ids = (['grab', 'ray'] as const).map(
    (kind) => [kind, pointers.getPointer!(kind)?.id] as const,
  );
  // Core's grab Handle component (internal to core), by its registered id.
  const Handle = ComponentRegistry.getById('Handle') as
    | { data: { instance: unknown[] } }
    | undefined;
  const held: Array<{ name: string; by: 'grab' | 'ray' }> = [];
  for (const entity of lookup) {
    if (!entity?.active || !entity.hasComponent(Grabbed)) {
      continue;
    }
    const handle = Handle?.data.instance[entity.index] as
      | { inputState?: Map<number, unknown> }
      | undefined;
    const by = ids.find(
      ([, id]) => id !== undefined && handle?.inputState?.has(id),
    )?.[0];
    if (by) {
      held.push({
        name: entity.object3D
          ? describeObject(entity.object3D)
          : `entity #${entity.index}`,
        by,
      });
    }
  }
  return held;
}

/** The input that lets go of a grab: squeeze (button 1) for a near grab, the trigger for a distance grab. */
function releaseCommand(device: string, by: 'grab' | 'ray'): string {
  return by === 'grab'
    ? `xr set-gamepad-state --device ${device} --buttons '[{"index":1,"value":0}]'`
    : `xr set-select-value --device ${device} --value 0`;
}

/** Whether `object` is `ancestor` or one of its descendants. */
function isWithin(object: Object3D | null, ancestor: Object3D): boolean {
  for (let current = object; current; current = current.parent) {
    if (current === ancestor) {
      return true;
    }
  }
  return false;
}

/** The nearest UIKit element (by #id or type) or named object at or above `object`. */
function describeObject(object: Object3D): string {
  for (
    let current: Object3D | null = object;
    current;
    current = current.parent
  ) {
    const id = (
      (current as unknown as Component<any>).properties?.peek?.() as
        | Record<string, unknown>
        | undefined
    )?.id;
    if (typeof id === 'string' && id !== '') {
      return `#${id}`;
    }
    if (current.name) {
      return `"${current.name}"`;
    }
  }
  return object.type;
}

/**
 * `xr get-transform {"device":"player"}`: the player rig (the XR origin) in world space. IWER does not track it as a
 * device: every xr device pose is relative to it.
 */
export function playerTransform(world: World): Record<string, unknown> {
  const player = world.player;
  if (!player) {
    throw new Error('This world has no player rig (world.player).');
  }
  return preservingMatrices(world.scene, () => {
    player.updateWorldMatrix(true, false);
    const position = new Vector3();
    const orientation = new Quaternion();
    const scale = new Vector3();
    player.matrixWorld.decompose(position, orientation, scale);
    return {
      device: 'player',
      position: position.toArray().map(round4),
      orientation: orientation.toArray().map(round4),
      scale: scale.toArray().map(round4),
      space: 'world',
      note: 'The player rig (XR origin) in world space; the other xr devices (get-transform, look-at, set-transform) are relative to it.',
    };
  });
}
