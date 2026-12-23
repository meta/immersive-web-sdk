/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Showroom: a walkable store. Glide, turn or teleport around the shop floor,
 * ride the lift to the loft, point at a product to see its name and price,
 * and pick products up to turn them over.
 *
 * What lives where:
 * - public/scenes/main.iwsdk.scene.json: every fixture and product node. A
 *   product is a node with Product { name, price, blurb } plus one grab
 *   component (OneHandGrabbable, TwoHandsGrabbable or DistanceGrabbable) and
 *   RayInteractable.
 * - src/scene-assets/*.scene-asset.ts: the building (STORE), fixtures and
 *   procedural products.
 * - src/settings.ts: the comfort settings panel (LocomotionSystem config).
 * - src/product-info.ts: the shared product card.
 * - src/elevator.ts: the lift.
 * - src/restock.ts: near-grabbed products glide back to their display spot.
 *
 * Edit CONFIG for the store name, guide text and wall signs.
 */

import {
  CanvasTexture,
  createSystem,
  DoubleSide,
  LocomotionSystem,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  UIKit,
  UIKitMLAsset,
  Vector3,
  VisibilityState,
  World,
} from '@iwsdk/core';
import { exposeDebug } from './blocks/kit/debug.js';
import { ElevatorSystem } from './elevator.js';
import { ProductInfoSystem } from './product-info.js';
import { RestockSystem } from './restock.js';
import { STORE } from './scene-assets/store.scene-asset.js';
import { SettingsSystem } from './settings.js';
import { Product } from './store-components.js';

export const CONFIG = {
  storeName: 'Juniper Home',
  guideTitle: 'Welcome to Juniper Home',
  /** Store guide panel width in meters (markup is 440 px; UIKit units are cm). */
  guideWidth: 0.56,
  /** Flat wall signs: text, position, yaw (degrees, 0 faces +Z), letter height (m). */
  signs: [
    { text: 'JUNIPER HOME', at: [-1.85, STORE.loft.top + 0.02 - STORE.loft.signBand / 2, STORE.loft.frontZ + 0.03], yaw: 0, height: 0.3, color: '#f4efe6' },
    { text: 'THE LOFT  /  Smart home', at: [-1.85, STORE.loft.top + 1.95, STORE.minZ + 0.02], yaw: 0, height: 0.16 },
    { text: 'LIFT TO THE LOFT', at: [STORE.maxX - 0.02, 2.1, STORE.lift.z], yaw: -90, height: 0.2 },
    { text: 'CHECKOUT', at: [STORE.maxX - 0.02, 2.4, 0.6], yaw: -90, height: 0.2 },
    { text: 'KITCHEN & HOME', at: [STORE.minX + 0.02, 2.55, -4.2], yaw: 90, height: 0.16 },
  ] as { text: string; at: [number, number, number]; yaw: number; height: number; color?: string }[],
};

/** A flat, unlit sign: dark letters on the wall, sized by letter height. */
function createSign(text: string, height: number, color = '#2d3036'): Mesh {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const fontPx = 128;
  const font = `700 ${fontPx}px Georgia, 'Times New Roman', serif`;
  ctx.font = font;
  canvas.width = Math.ceil(ctx.measureText(text).width) + 48;
  canvas.height = fontPx + 48;
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const scale = height / fontPx;
  const mesh = new Mesh(
    new PlaneGeometry(canvas.width * scale, canvas.height * scale),
    new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, side: DoubleSide }),
  );
  mesh.raycast = () => {};
  return mesh;
}

/** Wires the store guide panel, puts up the signs and exposes test hooks. */
export class ShowroomSystem extends createSystem({}) {
  init(): void {
    const signs: Mesh[] = [];
    for (const sign of CONFIG.signs) {
      const mesh = createSign(sign.text, sign.height, sign.color);
      mesh.position.set(...sign.at);
      mesh.rotation.y = (sign.yaw * Math.PI) / 180;
      this.scene.add(mesh);
      signs.push(mesh);
    }
    this.cleanupFuncs.push(() => {
      for (const sign of signs) {
        const material = sign.material as MeshBasicMaterial;
        sign.removeFromParent();
        sign.geometry.dispose();
        material.map?.dispose();
        material.dispose();
      }
    });
    this.wireGuide();
    // Looked up on every call: a reload replaces the systems.
    const settings = () => this.world.getSystem(SettingsSystem);
    const info = () => this.world.getSystem(ProductInfoSystem);
    exposeDebug('showroom', {
      /** Move the player (feet) to a point, e.g. goTo(3.2, 0, -7.4) in front of the lift. */
      goTo: (x: number, y: number, z: number) => this.world.getSystem(LocomotionSystem)?.setPlayerPosition(new Vector3(x, y, z)),
      toggleSettings: (open?: boolean) => settings()?.toggle(open),
      choose: (id: string) => settings()?.choose(id),
      inspect: (id?: string) => info()?.inspect(id ? this.world.getSceneEntity(id) : undefined),
      state: () => ({
        player: this.player.position.toArray().map((v) => Number(v.toFixed(3))),
        settingsOpen: settings()?.isOpen ?? false,
        locomotion: settings()?.values(),
        lift: this.world.getSystem(ElevatorSystem)?.state(),
        card: info()?.current?.getValue(Product, 'name') ?? null,
      }),
    });
  }

  private wireGuide(): void {
    const guide = this.world.getSceneObject<UIKitMLAsset>('store-guide');
    if (!guide) return;
    guide.scale.setScalar(CONFIG.guideWidth / 4.4);
    guide.getElementById<UIKit.Text>('guide-title')?.setProperties({ text: CONFIG.guideTitle });
    const settings = () => this.world.getSystem(SettingsSystem);
    const on = (id: string, fn: () => void) => {
      const button = guide.getElementById(id);
      const press = () => {
        settings()?.click();
        fn();
      };
      button?.addEventListener('click', press);
      this.cleanupFuncs.push(() => button?.removeEventListener('click', press));
    };
    on('guide-settings', () => settings()?.toggle());
    on('guide-xr', () => this.world.launchXR());
    on('guide-exit', () => this.world.exitXR());
    const xr = guide.getElementById('guide-xr');
    const exit = guide.getElementById('guide-exit');
    this.cleanupFuncs.push(
      this.world.visibilityState.subscribe((state) => {
        const immersive = state !== VisibilityState.NonImmersive;
        xr?.setProperties({ display: immersive || !this.world.xrEnabled ? 'none' : 'flex' });
        exit?.setProperties({ display: immersive ? 'flex' : 'none' });
      }),
    );
  }
}

export function setupShowroom(world: World): void {
  world
    .registerSystem(SettingsSystem)
    .registerSystem(ProductInfoSystem)
    .registerSystem(ElevatorSystem)
    .registerSystem(RestockSystem)
    .registerSystem(ShowroomSystem);
}
