/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  BoxGeometry,
  CacheManager,
  Group,
  loadUIKitMLAsset,
  Matrix4,
  Mesh,
  Object3D,
} from '@iwsdk/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { uiPlacement } from '../src/ui-placement.js';

const TITLE_SOURCE = `
<Panel id="title-root">
  <div id="title" style="font-size: 16px">Drum Pads</div>
</Panel>
`;

const PANEL_SOURCE = `
<Panel id="hud-root">
  <div id="score" style="font-size: 16px">Score 0</div>
</Panel>
`;

afterEach(() => {
  CacheManager.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Lays the panel root out as a 400 x 100 px quad of `width` x `width / 4` m (tests run no UIKit layout). */
function layOut(element: Object3D, width: number) {
  Object.defineProperty(element, 'size', { value: { value: [400, 100] } });
  Object.defineProperty(element, 'globalPanelMatrix', {
    value: { peek: () => new Matrix4() },
  });
  element.scale.set(width, width / 4, 1);
}

async function setUp(width: number, source = PANEL_SOURCE) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(new Response(source, { status: 200 })),
  );
  const asset = await loadUIKitMLAsset('/ui/hud.uikitml');
  asset.name = 'Hud Panel';
  asset.position.set(0, 1.5, -2);
  layOut(asset.document.rootElement as unknown as Object3D, width);
  // Without a layout pass UIKit reports nothing displayed.
  asset.document.rootElement.traverse((object) => {
    for (const key of ['displayed', 'isVisible']) {
      Object.defineProperty(object, key, { value: { value: true } });
    }
  });
  const ball = new Mesh(new BoxGeometry(0.2, 0.2, 0.2));
  ball.name = 'Ball';
  ball.position.set(0, 1.45, -4);
  const scene = new Group();
  const player = new Group();
  scene.add(player, asset, ball);
  const entity = (
    index: number,
    object3D: Object3D,
    interactable: boolean,
  ) => ({
    active: true,
    index,
    object3D,
    getComponents: () => [],
    getValue: () => null,
    hasComponent: () => interactable,
  });
  const world = {
    scene,
    player,
    entityManager: {
      indexLookup: [null, entity(1, asset, false), entity(2, ball, true)],
    },
  } as any;
  return { world, asset, ball, player };
}

describe('uiPlacement', () => {
  it('flags small text and a panel between the player and an interactable, with the fix', async () => {
    // 0.4 m wide for 400 px: 1 mm per px, so 16 px text is 16 mm at 2 m (~0.46°).
    const { world } = await setUp(0.4);
    const result = uiPlacement(world);
    expect(result.viewer.position).toEqual([0, 1.6, 0]);
    expect(result.panels).toHaveLength(1);
    const [panel] = result.panels;
    expect(panel.name).toBe('Hud Panel');
    expect(panel.distance).toBeCloseTo(2, 1);
    expect(panel.smallestText).toMatchObject({
      fontSizePx: 16,
      text: 'Score 0',
    });
    expect(panel.smallestText!.deg).toBeCloseTo(0.46, 1);
    expect(panel.frontView).toBe('inside');
    expect(panel.facesPlayer).toBe(true);
    expect(panel.hides).toEqual(['Ball']);
    expect(result.warnings).toHaveLength(2);
    expect(result.warnings[0]).toMatch(
      /"Hud Panel": its smallest text .* 16 px\) is 0\.4\d° tall at 2 m/u,
    );
    expect(result.warnings[0]).toMatch(/Raise the panel's scale/u);
    expect(result.warnings[1]).toMatch(/sits between the player and Ball/u);
  });

  it('passes a large panel off to the side, and flags one outside the front view or facing away', async () => {
    const { world, asset } = await setUp(1.3, TITLE_SOURCE);
    asset.position.set(-0.8, 1.4, -1.8);
    asset.lookAt(0, 1.4, 0);
    const side = uiPlacement(world);
    expect(side.panels[0].hides).toEqual([]);
    expect(side.panels[0].smallestText!.deg).toBeGreaterThan(1.4);
    expect(side.panels[0].mainReadout).toBeNull();
    expect(side.warnings).toEqual([]);

    asset.position.set(-3, 1.5, -1);
    asset.rotation.set(0, Math.PI, 0);
    const behind = uiPlacement(world);
    expect(behind.panels[0].frontView).not.toBe('inside');
    expect(behind.panels[0].facesPlayer).toBe(false);
    expect(behind.warnings.join('\n')).toMatch(/outside the front view/u);
    expect(behind.warnings.join('\n')).toMatch(/faces away from the player/u);
  });

  it('skips panels attached to the player rig', async () => {
    const { world, asset, player } = await setUp(0.4);
    player.add(asset);
    expect(uiPlacement(world).panels).toEqual([]);
  });

  it('warns on 1.3° text: 1.4° is the floor', async () => {
    // 16 px on a 1.13 m wide, 400 px panel at 2 m: about 1.3°.
    const { world } = await setUp(1.13);
    world.entityManager.indexLookup.pop();
    const result = uiPlacement(world);
    expect(result.panels[0].smallestText!.deg).toBeCloseTo(1.3, 1);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatch(/text under 1\.4° is hard to read/u);
  });

  it('flags a score readout more than 20° from straight ahead, with the fix', async () => {
    const { world, asset } = await setUp(1.3);
    asset.position.set(-0.8, 1.4, -1.8);
    asset.lookAt(0, 1.4, 0);
    const result = uiPlacement(world);
    const [panel] = result.panels;
    expect(panel.mainReadout).toEqual({ text: 'Score 0', fontSizePx: 16 });
    expect(panel.offAxisDeg).toBeGreaterThan(20);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatch(
      /"Hud Panel": its main readout \("Score 0", 16 px, the panel's largest text\) is 2\d° from straight ahead .* within 20°\. Move the panel to about 15-20° off centre/u,
    );

    // The same panel nearer the centre passes.
    asset.position.set(-0.4, 1.7, -1.8);
    asset.lookAt(0, 1.6, 0);
    const near = uiPlacement(world);
    expect(near.panels[0].offAxisDeg).toBeLessThanOrEqual(20);
    expect(near.warnings).toEqual([]);
  });

  it('flags text wider than its box and content past the panel edge', async () => {
    const { world, asset } = await setUp(1.3);
    asset.position.set(-0.4, 1.7, -1.8);
    asset.lookAt(0, 1.6, 0);
    const root = asset.document.rootElement as unknown as Object3D;
    let label: Object3D | undefined;
    let score: Object3D | undefined;
    root.traverse((object: any) => {
      const props = object.properties?.peek?.() ?? {};
      if (props.text === 'Score 0') {
        label = object;
      }
      if (props.id === 'score') {
        score = object;
      }
    });
    expect(label).toBeDefined();
    Object.defineProperty(label!, 'textLayout', {
      value: {
        peek: () => ({
          lines: [{ nonWhitespaceWidth: 130 }],
          availableWidth: 100,
          availableHeight: 20,
          lineHeight: 19.2,
        }),
      },
    });
    const wide = uiPlacement(world);
    expect(wide.panels[0].overflow).toEqual([
      'text "Score 0" is 30 px wider than its box (cut off or spilling)',
    ]);
    expect(wide.warnings).toHaveLength(1);
    expect(wide.warnings[0]).toMatch(
      /"Hud Panel": content does not fit: text "Score 0" is 30 px wider .* let a row wrap \(flexWrap: wrap\)\./u,
    );

    Object.defineProperty(label!, 'textLayout', { value: undefined });
    expect(uiPlacement(world).warnings).toEqual([]);
    // #score laid out 500 px wide, 50 px right of centre, in the 400 px panel: 100 px past the right edge.
    for (const [key, value] of [
      ['size', [500, 20]],
      ['relativeCenter', [50, 0]],
    ] as const) {
      Object.defineProperty(score!, key, { value: { peek: () => value } });
    }
    Object.defineProperty(score!, 'parentContainer', {
      value: { peek: () => root },
    });
    expect(uiPlacement(world).panels[0].overflow).toEqual([
      "#score reaches 100 px past the panel's right edge",
    ]);
  });
});
