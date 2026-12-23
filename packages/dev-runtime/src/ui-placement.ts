/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  Box3,
  DistanceGrabbable,
  type Entity,
  Matrix4,
  type Object3D,
  OneHandGrabbable,
  PokeInteractable,
  RayInteractable,
  TwoHandsGrabbable,
  UIKit,
  Vector3,
  type World,
} from '@iwsdk/core';
import { preservingMatrices } from './read-only-bounds.js';
import { measureWorldBounds } from './scene-tools.js';
import {
  describeElement,
  listPanels,
  worldPlacement,
} from './ui-debug-tools.js';

// UIKit's Component from the app's @iwsdk/core: one UIKit on the page, so instanceof holds.
const { Component } = UIKit;
type Component<T extends UIKit.BaseOutProperties = any> = UIKit.Component<T>;

/**
 * Legibility and placement rules `ui placement` checks, measured from where the player starts in XR (the rig's
 * origin plus 1.6 m, looking down the rig's -Z): the view a person gets after entering XR.
 */
export const PLACEMENT_RULES = {
  /** The smallest text should be at least this tall (degrees of the view): body text that reads comfortably. */
  minTextDeg: 1.4,
  /**
   * A main readout (a score or timer the player checks while playing) should sit within this angle of straight
   * ahead. A panel's main readout is its largest text when that text holds a digit and stands out (larger than the
   * panel's other text, or the panel's only text).
   */
  maxReadoutOffAxisDeg: 20,
  /** The front view: half-angles from straight ahead a panel should stay within. */
  frontViewYawDeg: 45,
  frontViewPitchDeg: 40,
  /** Closer than this to the head is uncomfortable. */
  minDistance: 0.5,
  /** The head's height above the rig at the XR start pose. */
  eyeHeight: 1.6,
} as const;

const INTERACTABLES = [
  RayInteractable,
  PokeInteractable,
  DistanceGrabbable,
  OneHandGrabbable,
  TwoHandsGrabbable,
];

export interface PanelPlacement {
  entityIndex: number;
  name?: string;
  nodeId?: string;
  center: [number, number, number];
  size: [number, number];
  distance: number;
  /** The smallest visible text: its font size, its height in degrees of view, and the text. */
  smallestText: { fontSizePx: number; deg: number; text: string } | null;
  frontView: 'inside' | 'partly' | 'outside';
  /** Angle between straight ahead (XR start pose) and the panel's centre, degrees. */
  offAxisDeg: number;
  /** The panel's main readout (see PLACEMENT_RULES.maxReadoutOffAxisDeg), or null when it has none. */
  mainReadout: { text: string; fontSizePx: number } | null;
  /** Content that does not fit: text wider/taller than its box, elements past the panel edge or clipped. */
  overflow: string[];
  facesPlayer: boolean;
  /** Interactable objects this panel hides from the start view (it is between the player and them). */
  hides: string[];
}

export interface UiPlacementResult {
  viewer: { position: [number, number, number]; note: string };
  panels: PanelPlacement[];
  /** One line per problem, with the fix. Empty when every panel reads and stays out of the way. */
  warnings: string[];
  note?: string;
  rules: string;
}

const round = (value: number, digits = 2) =>
  Math.round(value * 10 ** digits) / 10 ** digits;

/** Whether `object` is `ancestor` or one of its descendants. */
function isWithin(object: Object3D | null, ancestor: Object3D | null): boolean {
  for (let current = object; current && ancestor; current = current.parent) {
    if (current === ancestor) {
      return true;
    }
  }
  return false;
}

function isShown(object: Object3D): boolean {
  for (
    let current: Object3D | null = object;
    current;
    current = current.parent
  ) {
    if (!(current instanceof Component) && current.visible === false) {
      return false;
    }
  }
  return true;
}

/** Visible text of a panel: each Component with a non-empty `text`, its font size (px, UIKit default 16). */
function visibleTexts(
  root: Component<any>,
): Array<{ text: string; fontSizePx: number }> {
  const texts: Array<{ text: string; fontSizePx: number }> = [];
  root.traverse((object) => {
    if (!(object instanceof Component)) {
      return;
    }
    const properties = object.properties?.peek() as
      | Record<string, unknown>
      | undefined;
    const text = properties?.text;
    if (
      typeof text !== 'string' ||
      text.trim() === '' ||
      object.displayed?.value === false ||
      object.isVisible?.value === false
    ) {
      return;
    }
    // UIKitML gives CSS lengths ("16px"); UIKit's default is 16.
    const fontSize = Number.parseFloat(String(properties?.fontSize ?? 16));
    texts.push({
      text: text.replace(/\s+/gu, ' ').trim().slice(0, 40),
      fontSizePx: Number.isFinite(fontSize) && fontSize > 0 ? fontSize : 16,
    });
  });
  return texts;
}

/** The main readout: the largest text when it holds a digit and stands out (see PLACEMENT_RULES). */
function mainReadout(
  texts: Array<{ text: string; fontSizePx: number }>,
): { text: string; fontSizePx: number } | null {
  if (texts.length === 0) {
    return null;
  }
  const largest = texts.reduce((a, b) => (b.fontSizePx > a.fontSizePx ? b : a));
  const smallest = Math.min(...texts.map((t) => t.fontSizePx));
  const standsOut = texts.length === 1 || largest.fontSizePx > smallest;
  return standsOut && /\d/u.test(largest.text) ? largest : null;
}

type Rect = { x: number; y: number; w: number; h: number };

/** A component's layout box in px, centred on the panel root's centre (y up); null before layout. */
function layoutRect(
  component: Component<any>,
  root: Component<any>,
): Rect | null {
  const size = component.size?.peek?.() ?? component.size?.value;
  if (!size) {
    return null;
  }
  let x = 0;
  let y = 0;
  for (
    let current: Component<any> | undefined = component;
    current && current !== root;
    current = current.parentContainer?.peek?.()
  ) {
    const center =
      current.relativeCenter?.peek?.() ?? current.relativeCenter?.value;
    if (!center) {
      return null;
    }
    x += center[0];
    y += center[1];
  }
  return { x, y, w: size[0], h: size[1] };
}

/** How far (px) `inner` reaches past `outer`, and on which side; null when it fits (1 px slack). */
function excess(inner: Rect, outer: Rect): { px: number; side: string } | null {
  const sides: Array<[number, string]> = [
    [inner.x + inner.w / 2 - (outer.x + outer.w / 2), 'right'],
    [outer.x - outer.w / 2 - (inner.x - inner.w / 2), 'left'],
    [inner.y + inner.h / 2 - (outer.y + outer.h / 2), 'top'],
    [outer.y - outer.h / 2 - (inner.y - inner.h / 2), 'bottom'],
  ];
  const [px, side] = sides.reduce((a, b) => (b[0] > a[0] ? b : a));
  return px > 1 ? { px: Math.round(px), side } : null;
}

/**
 * Content that does not fit its panel: text wider or taller than its own box (a clipped or spilling label), an
 * element reaching past the panel's edge, or one cut off by a container with `overflow: hidden`. Scroll containers
 * are skipped (they overflow on purpose); an element inside one already reported is not repeated.
 */
function measureOverflow(root: Component<any>): string[] {
  const rootRect = layoutRect(root, root);
  if (!rootRect) {
    return [];
  }
  const problems: string[] = [];
  const reported = new Set<Component<any>>();
  root.traverse((object) => {
    if (!(object instanceof Component) || object === root) {
      return;
    }
    const properties = (object.properties?.peek() ?? {}) as Record<
      string,
      unknown
    >;
    if (
      object.displayed?.value === false ||
      properties.visibility === 'hidden'
    ) {
      return;
    }
    let scrolls = false;
    for (
      let parent = object.parentContainer?.peek?.();
      parent;
      parent = parent.parentContainer?.peek?.()
    ) {
      if (reported.has(parent)) {
        return;
      }
      if ((parent.properties?.peek() as any)?.overflow === 'scroll') {
        scrolls = true;
      }
    }
    if (scrolls) {
      return;
    }
    const text =
      typeof properties.text === 'string'
        ? properties.text.replace(/\s+/gu, ' ').trim().slice(0, 40)
        : '';
    const name = text ? `text "${text}"` : describeElement(object);
    const layout = (object as any).textLayout?.peek?.() as
      | {
          lines: Array<{ nonWhitespaceWidth: number }>;
          availableWidth: number;
          availableHeight: number;
          lineHeight: number;
        }
      | undefined;
    if (text && layout?.lines?.length) {
      const wide =
        Math.max(...layout.lines.map((line) => line.nonWhitespaceWidth)) -
        layout.availableWidth;
      const tall =
        layout.lines.length * layout.lineHeight - layout.availableHeight;
      if (wide > 1 || tall > 1) {
        problems.push(
          `${name} is ${wide > 1 ? `${Math.round(wide)} px wider` : `${Math.round(tall)} px taller`} than its box (cut off or spilling)`,
        );
        reported.add(object);
        return;
      }
    }
    const rect = layoutRect(object, root);
    if (!rect) {
      return;
    }
    const pastPanel = excess(rect, rootRect);
    if (pastPanel) {
      problems.push(
        `${name} reaches ${pastPanel.px} px past the panel's ${pastPanel.side} edge`,
      );
      reported.add(object);
      return;
    }
    const parent = object.parentContainer?.peek?.();
    if (
      parent &&
      parent !== root &&
      (parent.properties?.peek() as any)?.overflow === 'hidden'
    ) {
      const parentRect = layoutRect(parent, root);
      const clipped = parentRect && excess(rect, parentRect);
      if (clipped) {
        problems.push(
          `${name} is cut off ${clipped.px} px at the ${clipped.side} of ${describeElement(parent)} (overflow: hidden)`,
        );
        reported.add(object);
      }
    }
  });
  return problems;
}

/**
 * `ui placement`: for every UI panel in the world, its distance from the player's XR start view, how tall its smallest
 * text looks, whether it fits the front view, faces the player, and whether it hides interactable objects. Panels
 * attached to the player (a wrist menu, a head-locked HUD) are skipped. Read-only.
 */
export function uiPlacement(world: World): UiPlacementResult {
  const rig = world.player ?? null;
  return preservingMatrices(world.scene, () => {
    rig?.updateWorldMatrix(true, false);
    const rigMatrix = rig ? rig.matrixWorld.clone() : new Matrix4();
    const toRig = rigMatrix.clone().invert();
    const eye = new Vector3(0, PLACEMENT_RULES.eyeHeight, 0).applyMatrix4(
      rigMatrix,
    );
    const eyeLocal = new Vector3(0, PLACEMENT_RULES.eyeHeight, 0);

    // Interactable objects' centres, for the "hides" check.
    const targets: Array<{ entity: Entity; name: string; center: Vector3 }> =
      [];
    const lookup = (world.entityManager as any)
      .indexLookup as (Entity | null)[];
    for (const entity of lookup) {
      const object = entity?.object3D;
      if (
        !entity?.active ||
        !object ||
        isWithin(object, rig) ||
        !INTERACTABLES.some((component) => entity.hasComponent(component))
      ) {
        continue;
      }
      object.updateWorldMatrix(true, true);
      const bounds: Box3 = measureWorldBounds(object);
      if (bounds.isEmpty()) {
        continue;
      }
      targets.push({
        entity,
        name: object.name || `#${entity.index}`,
        center: bounds.getCenter(new Vector3()),
      });
    }

    const panels: PanelPlacement[] = [];
    const warnings: string[] = [];
    for (const { entity, document } of listPanels(world)) {
      const object = entity.object3D!;
      if (isWithin(object, rig) || !isShown(object)) {
        continue;
      }
      const root = document.rootElement;
      const quad = worldPlacement(root);
      const layoutHeight = (root.size?.value as number[] | undefined)?.[1];
      if (!quad || !layoutHeight) {
        continue;
      }
      root.updateWorldMatrix(true, false);
      const matrix = root.matrixWorld.clone();
      const center = new Vector3(...quad.center);
      const distance = center.distanceTo(eye);
      const label = `"${object.name || object.userData?.iwsdkSceneNodeId || `#${entity.index}`}"`;

      // The smallest text, as an angle at the panel's distance.
      const metresPerPx = quad.size[1] / layoutHeight;
      let smallest: PanelPlacement['smallestText'] = null;
      const texts = visibleTexts(root);
      for (const { text, fontSizePx } of texts) {
        const deg =
          (2 * Math.atan((fontSizePx * metresPerPx) / 2 / distance) * 180) /
          Math.PI;
        if (!smallest || deg < smallest.deg) {
          smallest = { fontSizePx, deg: round(deg), text };
        }
      }

      // The front view: the quad's corners as yaw/pitch from the start view.
      let inside = 0;
      let worst = { yaw: 0, pitch: 0, excess: -Infinity };
      for (const [x, y] of [
        [-0.5, -0.5],
        [0.5, -0.5],
        [0.5, 0.5],
        [-0.5, 0.5],
      ]) {
        const local = new Vector3(x, y, 0)
          .applyMatrix4(matrix)
          .applyMatrix4(toRig)
          .sub(eyeLocal);
        const yaw = (Math.atan2(local.x, -local.z) * 180) / Math.PI;
        const pitch =
          (Math.atan2(local.y, Math.hypot(local.x, local.z)) * 180) / Math.PI;
        const excess = Math.max(
          Math.abs(yaw) - PLACEMENT_RULES.frontViewYawDeg,
          Math.abs(pitch) - PLACEMENT_RULES.frontViewPitchDeg,
        );
        if (excess <= 0) {
          inside += 1;
        }
        if (excess > worst.excess) {
          worst = { yaw, pitch, excess };
        }
      }
      const frontView =
        inside === 4 ? 'inside' : inside > 0 ? 'partly' : 'outside';
      const centerLocal = center
        .clone()
        .applyMatrix4(toRig)
        .sub(eyeLocal)
        .normalize();
      const offAxisDeg = round(
        (Math.acos(Math.min(1, Math.max(-1, -centerLocal.z))) * 180) / Math.PI,
        0,
      );
      const readout = mainReadout(texts);
      const overflow = measureOverflow(root);

      const normal = new Vector3(...quad.normal);
      const facesPlayer = normal.dot(eye.clone().sub(center)) > 0;

      // Interactables the panel hides: the line from the eye to their centre crosses the panel's quad.
      const toQuad = matrix.clone().invert();
      const hides = targets
        .filter(({ entity: target }) => !isWithin(target.object3D!, object))
        .filter(({ center: targetCenter }) => {
          const a = eye.clone().applyMatrix4(toQuad);
          const b = targetCenter.clone().applyMatrix4(toQuad);
          if (Math.sign(a.z) === Math.sign(b.z) || a.z === b.z) {
            return false;
          }
          const t = a.z / (a.z - b.z);
          const x = a.x + (b.x - a.x) * t;
          const y = a.y + (b.y - a.y) * t;
          return Math.abs(x) <= 0.5 && Math.abs(y) <= 0.5;
        })
        .map(({ name }) => name);

      panels.push({
        entityIndex: entity.index,
        name: object.name || undefined,
        nodeId: object.userData?.iwsdkSceneNodeId,
        center: quad.center,
        size: quad.size,
        distance: round(distance),
        smallestText: smallest,
        frontView,
        offAxisDeg,
        mainReadout: readout,
        overflow,
        facesPlayer,
        hides,
      });

      if (smallest && smallest.deg < PLACEMENT_RULES.minTextDeg) {
        warnings.push(
          `${label}: its smallest text ("${smallest.text}", ${smallest.fontSizePx} px) is ${smallest.deg}° tall at ${round(distance)} m; text under ${PLACEMENT_RULES.minTextDeg}° is hard to read in a headset. Raise the panel's scale or the font-size, or bring it closer (rule of thumb: scale ≈ 0.1 × distance in m with body text ≥ 28 px).`,
        );
      }
      if (readout && offAxisDeg > PLACEMENT_RULES.maxReadoutOffAxisDeg) {
        warnings.push(
          `${label}: its main readout ("${readout.text}", ${readout.fontSizePx} px, the panel's largest text) is ${offAxisDeg}° from straight ahead at the XR start pose; a score or timer the player checks while playing should sit within ${PLACEMENT_RULES.maxReadoutOffAxisDeg}°. Move the panel to about 15-20° off centre (just above or beside the play area, not over it) and keep the readout at least 1.5° tall.`,
        );
      }
      if (overflow.length > 0) {
        warnings.push(
          `${label}: content does not fit: ${overflow.slice(0, 3).join('; ')}${overflow.length > 3 ? `; and ${overflow.length - 3} more` : ''}. Give the container room (a larger width/height, or none so it sizes to its content), shorten the label or lower its font-size, or let a row wrap (flexWrap: wrap).`,
        );
      }
      if (frontView !== 'inside') {
        warnings.push(
          `${label}: ${frontView === 'partly' ? 'partly outside' : 'outside'} the front view (a corner is ${round(Math.abs(worst.yaw), 0)}° ${worst.yaw >= 0 ? 'right' : 'left'}, ${round(Math.abs(worst.pitch), 0)}° ${worst.pitch >= 0 ? 'up' : 'down'} of straight ahead from the XR start pose). Keep panels within about ${PLACEMENT_RULES.frontViewYawDeg}° left/right and ${PLACEMENT_RULES.frontViewPitchDeg}° up/down, or make the panel smaller.`,
        );
      }
      if (!facesPlayer) {
        warnings.push(
          `${label}: faces away from the player (its front points away from the XR start pose). Turn it (rotationDeg y) to face the player.`,
        );
      }
      if (distance < PLACEMENT_RULES.minDistance) {
        warnings.push(
          `${label}: only ${round(distance)} m from the head at the XR start pose; place panels 0.8-2 m away.`,
        );
      }
      if (hides.length > 0) {
        warnings.push(
          `${label}: sits between the player and ${hides.slice(0, 5).join(', ')}${hides.length > 5 ? ` and ${hides.length - 5} more` : ''} (interactable objects it hides from the start view, and a ray at them hits the panel first). Move it off the interaction axis: to the side, 25-35° off centre, angled to face the player (a score/timer readout: 15-20° off centre, above the play area).`,
        );
      }
    }
    return {
      viewer: {
        position: [round(eye.x), round(eye.y), round(eye.z)],
        note: 'The XR start view: the player rig origin plus 1.6 m, looking down the rig -Z. Panels attached to the player are not checked.',
      },
      panels,
      warnings,
      ...(panels.length === 0
        ? {
            note: 'No world-space UI panel is laid out. A panel appears a few frames after the page loads: run clock advance 1s first.',
          }
        : {}),
      rules: `Text at least ${PLACEMENT_RULES.minTextDeg}° tall; a main readout (score/timer: the largest text, with a digit) within ${PLACEMENT_RULES.maxReadoutOffAxisDeg}° of straight ahead; content fits its boxes and the panel; inside ±${PLACEMENT_RULES.frontViewYawDeg}° × ±${PLACEMENT_RULES.frontViewPitchDeg}° of straight ahead; facing the player; at least ${PLACEMENT_RULES.minDistance} m away; not between the player and interactable objects.`,
    };
  });
}
