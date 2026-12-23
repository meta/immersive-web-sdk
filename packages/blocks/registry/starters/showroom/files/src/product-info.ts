/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  Box3,
  createSystem,
  Entity,
  Grabbed,
  Hovered,
  Object3D,
  Quaternion,
  Raycaster,
  UIKit,
  UIKitMLAsset,
  Vector3,
} from '@iwsdk/core';
import { headPosition } from './blocks/kit/pose.js';
import { playCue } from './blocks/kit/sfx.js';
import { Product, ProductCard } from './store-components.js';

/**
 * Card width in meters (the markup is 360 px wide; UIKit units are cm): it
 * grows with distance so the text stays readable, within 0.4-0.8 m.
 */
const CARD_MIN_WIDTH = 0.4;
const CARD_MAX_WIDTH = 0.8;
const CARD_WIDTH_PER_METER = 0.22;
/** Rendered card height over width (three short lines). */
const CARD_ASPECT = 0.42;
/** Gap between the product's edge and the card (m). */
const CARD_GAP = 0.12;
/** Keep the card up this long after the ray leaves, so it does not flicker. */
const LINGER = 0.35;
const HIDDEN_Y = -50;
/** How far a controller or hand ray reaches for the card (m). */
const POINT_RANGE = 10;

/**
 * Point to inspect: a ray over any Product shows the shared product card
 * (name, price, one line) beside it, on the side away from the line between
 * you and the product, turned to face you. Grabbing a product hides the card
 * while you hold it and plays a pop; letting go plays a click.
 *
 * Two sources of "pointed at": the Hovered tag (rays over DistanceGrabbable
 * products, the mouse in the browser preview, a hand reaching for a near
 * product) and a ray test of our own from both controller / hand rays. The
 * second is needed because core GrabSystem denies ray events on
 * OneHandGrabbable and TwoHandsGrabbable objects (their pointerEventsType is
 * { deny: 'ray' }, so a far ray never squeezes them), which also means those
 * products never get Hovered from a ray.
 */
export class ProductInfoSystem extends createSystem({
  products: { required: [Product] },
  hovered: { required: [Product, Hovered] },
  grabbed: { required: [Product, Grabbed] },
}) {
  private card?: UIKitMLAsset;
  private nameText?: UIKit.Text;
  private priceText?: UIKit.Text;
  private blurbText?: UIKit.Text;
  /** The card's entity; its ProductCard component says what it shows. */
  private cardEntity!: Entity;
  private hoverOrder: Entity[] = [];
  private box = new Box3();
  private center = new Vector3();
  private size = new Vector3();
  private head = new Vector3();
  private side = new Vector3();
  private up = new Vector3(0, 1, 0);
  private raycaster = new Raycaster();
  private rayQuat = new Quaternion();
  private targets: Object3D[] = [];
  private byObject = new Map<Object3D, Entity>();

  init(): void {
    this.card = this.world.getSceneObject<UIKitMLAsset>('product-card');
    if (!this.card) return;
    this.card.traverse((child) => (child.raycast = () => {}));
    this.nameText = this.card.getElementById<UIKit.Text>('card-name') ?? undefined;
    this.priceText = this.card.getElementById<UIKit.Text>('card-price') ?? undefined;
    this.blurbText = this.card.getElementById<UIKit.Text>('card-blurb') ?? undefined;
    this.cardEntity = this.world.requireSceneEntity('product-card');
    if (!this.cardEntity.hasComponent(ProductCard)) {
      this.cardEntity.addComponent(ProductCard);
      this.hide();
    }
    this.raycaster.far = POINT_RANGE;
    this.hoverOrder = [...this.queries.hovered.entities];
    this.cleanupFuncs.push(
      this.queries.hovered.subscribe('qualify', (entity) => {
        this.hoverOrder = this.hoverOrder.filter((e) => e !== entity);
        this.hoverOrder.push(entity);
      }),
      this.queries.hovered.subscribe('disqualify', (entity) => {
        this.hoverOrder = this.hoverOrder.filter((e) => e !== entity);
      }),
      this.queries.grabbed.subscribe('qualify', () => playCue('pop')),
      this.queries.grabbed.subscribe('disqualify', () => playCue('click', 2)),
    );
  }

  /** The product the card shows now (debug and tests). */
  get current(): Entity | undefined {
    return this.card && (this.cardEntity.getValue(ProductCard, 'shown') ?? undefined);
  }

  /** Show the card for a product without pointing at it (debug); pass undefined to stop. */
  inspect(entity: Entity | undefined): void {
    if (this.card) this.cardEntity.setValue(ProductCard, 'forced', entity ?? null);
  }

  /**
   * The newest hovered product, skipping held ones. A ray over an accessory
   * also hovers its parent product; the accessory (the deeper node) wins.
   */
  private pick(): Entity | undefined {
    for (let i = this.hoverOrder.length - 1; i >= 0; i--) {
      const entity = this.hoverOrder[i];
      if (!entity.active || entity.hasComponent(Grabbed)) continue;
      const object = entity.object3D;
      const covered = this.hoverOrder.some((other) => {
        if (other === entity || other.hasComponent(Grabbed)) return false;
        let parent = other.object3D?.parent;
        while (parent) {
          if (parent === object) return true;
          parent = parent.parent;
        }
        return false;
      });
      if (!covered) return entity;
    }
    return undefined;
  }

  /**
   * The product under the right (then left) controller or hand ray, if any.
   * Walking up from the hit mesh finds the deepest product, so an accessory
   * wins over the product it is attached to.
   */
  private rayPick(): Entity | undefined {
    if (!this.renderer.xr.isPresenting) return undefined;
    this.targets.length = 0;
    this.byObject.clear();
    for (const entity of this.queries.products.entities) {
      if (entity.object3D && !entity.hasComponent(Grabbed)) this.byObject.set(entity.object3D, entity);
    }
    // Ray-test top-level products only; accessories are found through their parent.
    for (const object of this.byObject.keys()) if (!this.isUnderProduct(object)) this.targets.push(object);
    for (const space of [this.player.raySpaces.right, this.player.raySpaces.left]) {
      if (!space) continue;
      space.getWorldPosition(this.raycaster.ray.origin);
      this.raycaster.ray.direction.set(0, 0, -1).applyQuaternion(space.getWorldQuaternion(this.rayQuat));
      const hit = this.raycaster.intersectObjects(this.targets, true)[0];
      let object: Object3D | null = hit?.object ?? null;
      while (object) {
        const entity = this.byObject.get(object);
        if (entity) return entity;
        object = object.parent;
      }
    }
    return undefined;
  }

  private isUnderProduct(object: Object3D): boolean {
    let parent = object.parent;
    while (parent) {
      if (this.byObject.has(parent)) return true;
      parent = parent.parent;
    }
    return false;
  }

  private show(entity: Entity): void {
    if (this.current === entity) return;
    this.cardEntity.setValue(ProductCard, 'shown', entity);
    playCue('tick', 0.5);
    this.nameText?.setProperties({ text: entity.getValue(Product, 'name') ?? '' });
    this.priceText?.setProperties({ text: entity.getValue(Product, 'price') ?? '' });
    this.blurbText?.setProperties({ text: entity.getValue(Product, 'blurb') ?? '' });
    this.card!.visible = true;
  }

  private hide(): void {
    if (!this.card) return;
    this.cardEntity.setValue(ProductCard, 'shown', null);
    this.card.visible = false;
    this.card.position.set(0, HIDDEN_Y, 0);
  }

  update(delta: number): void {
    if (!this.card) return;
    const target = this.cardEntity.getValue(ProductCard, 'forced') ?? this.rayPick() ?? this.pick();
    if (target) {
      this.cardEntity.setValue(ProductCard, 'linger', LINGER);
      this.show(target);
    } else if (this.card.visible) {
      const linger = this.cardEntity.getValue(ProductCard, 'linger')! - delta;
      this.cardEntity.setValue(ProductCard, 'linger', linger);
      if (linger <= 0 || this.current?.hasComponent(Grabbed)) return this.hide();
    }
    const object = this.current?.object3D;
    if (!object) return;
    // Beside the product on the right as you look at it, its lower edge level
    // with the product's top so it covers neither the product nor its
    // neighbours on a shelf or table, turned to face you.
    this.box.setFromObject(object);
    this.box.getCenter(this.center);
    this.box.getSize(this.size);
    headPosition(this.player.head, this.head);
    const distance = this.head.distanceTo(this.center);
    const width = Math.min(CARD_MAX_WIDTH, Math.max(CARD_MIN_WIDTH, distance * CARD_WIDTH_PER_METER));
    this.card.scale.setScalar(width / 3.6);
    this.side.subVectors(this.center, this.head).setY(0).normalize().cross(this.up);
    const halfWidth = Math.max(this.size.x, this.size.z) / 2;
    this.card.position.copy(this.center).addScaledVector(this.side, halfWidth + CARD_GAP + width / 2);
    this.card.position.y = this.box.max.y + (width * CARD_ASPECT) / 2;
    this.card.lookAt(this.head);
  }
}
