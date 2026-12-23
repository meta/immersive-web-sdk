/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * AR placement: point at a real surface, pull the trigger to place a
 * product, then rotate it and switch its color/variant from a panel.
 *
 * How the room is used (each falls back gracefully when the device or
 * browser lacks it):
 * - Surface finder (hit-test): a see-through preview of the product rides
 *   on an entity with EnvironmentRaycastTarget (right controller ray), so
 *   IWSDK moves it to the real surface you point at. The trigger places a
 *   copy of the product template there with world.createTransformEntity.
 *   Without hit-test (browser, emulator without a room, unscanned room) a
 *   ring on the floor plane (y = 0) is the target instead, and wall products
 *   go in front of the viewer.
 * - Depth occlusion: placed products are DepthOccludable, so a real sofa or
 *   table in front of them hides them (Quest 3/3S). The panel cycles Soft,
 *   Hard edges, Smooth (min/max) and Off. Without depth sensing the products
 *   simply always draw on top of passthrough.
 * - Anchors: placed products get XRAnchor so they stay put in the room.
 * - Point at a placed product and hold the trigger to slide it
 *   (DistanceGrabbable, MoveFromTarget, which rides the ray's select);
 *   floor products settle back onto their surface when let go. The same
 *   press selects it for the panel (rotate, color, remove).
 *
 * CONFIG.surface picks where products go: 'floor' (furniture, lamps; tables
 * and other upward surfaces count too) or 'wall' (posters, notes, art, TVs).
 * CONFIG.multiple keeps every placement (sticky notes, stickers) instead of
 * moving the one product.
 *
 * Edit CONFIG and createProduct() to make it your product.
 */

import {
  Box3,
  BoxGeometry,
  CircleGeometry,
  Color,
  createSystem,
  CylinderGeometry,
  DepthOccludable,
  DepthSensingSystem,
  DistanceGrabbable,
  EnvironmentRaycastTarget,
  Entity,
  Grabbed,
  Group,
  InputComponent,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  MovementMode,
  Object3D,
  OcclusionShadersMode,
  Plane,
  PlaneGeometry,
  Raycaster,
  Quaternion,
  Ray,
  RaycastSpace,
  RayInteractable,
  RingGeometry,
  setWorldPosition,
  setWorldQuaternion,
  UIKit,
  UIKitMLAsset,
  Vector2,
  Vector3,
  VisibilityState,
  World,
  XRAnchor,
} from '@iwsdk/core';
import { exposeDebug } from './blocks/kit/debug.js';
import { headPosition } from './blocks/kit/pose.js';
import { playCue } from './blocks/kit/sfx.js';
import { PlacedProduct, Placement } from './components.js';

type TapHandler = (product: { group: Group; entity: Entity }) => void;
const tapHandlers: TapHandler[] = [];
/**
 * Run `fn` when the player taps a placed product (a short trigger press without dragging it). Use it for
 * interactive products (show a fact, play a sound, animate). Holding the trigger still slides the product.
 */
export function onTap(fn: TapHandler): void {
  tapHandlers.push(fn);
}
/** A grab shorter than this, moving the product less than TAP_MAX_MOVE, is a tap, not a move. */
const TAP_MAX_MS = 450;
const TAP_MAX_MOVE = 0.05;

export const CONFIG = {
  title: 'Chair Studio',
  productName: 'chair',
  /** Upholstery / finish options shown as swatches (max 6). */
  variants: [
    { name: 'Crimson', color: 0xb3263a },
    { name: 'Navy', color: 0x23395d },
    { name: 'Sage', color: 0x8aa38b },
    { name: 'Mustard', color: 0xd8a32b },
    { name: 'Charcoal', color: 0x3b3d42 },
    { name: 'Cream', color: 0xece3d0 },
  ],
  rotateStepDeg: 15,
  /** Degrees per second for thumbstick rotation. */
  stickRotateSpeed: 90,
  /** 'floor': upward surfaces (floor, tables). 'wall': vertical surfaces, product +Z faces out of the wall. */
  surface: 'floor' as 'floor' | 'wall',
  /** Keep every placement (notes, stickers) instead of moving one product. */
  multiple: false,
  /** Cap for multiple placements; the oldest is removed beyond it. */
  maxPlaced: 30,
  /** "Place in front of me" puts products shorter than this (m) at tableHeight instead of on the floor. */
  smallProductHeight: 0.5,
  tableHeight: 0.75,
  /** Reach (m) of the surface finder on the right controller ray. */
  maxDistance: 8,
  /**
   * The panel's occlusion button cycles these. 'off' never hides the product.
   * Needs depth sensing (Quest 3/3S); elsewhere it has no visible effect.
   */
  occlusionModes: ['SoftOcclusion', 'HardOcclusion', 'MinMaxSoftOcclusion', 'off'] as const,
  /** Hold the trigger on a placed product to slide it around (DistanceGrabbable). */
  grabToMove: true,
  /**
   * While holding it, turning the hand turns the product about its vertical axis (floor products).
   * The grab owns the product's transform while it is held: never set its rotation yourself then,
   * or the grab restores its own pose on release ("turn it with my hand" requests).
   */
  turnByHand: true,
};

type OcclusionMode = (typeof CONFIG.occlusionModes)[number];
const OCCLUSION_LABELS: Record<OcclusionMode, string> = {
  SoftOcclusion: 'Soft',
  HardOcclusion: 'Hard edges',
  MinMaxSoftOcclusion: 'Smooth',
  off: 'Off',
};

/**
 * The product, origin on the floor, front facing +Z. Meshes whose material
 * has userData.variant = true take the selected variant color.
 */
function createProduct(): Group {
  const group = new Group();
  const wood = new MeshStandardMaterial({ color: 0x8a5a36, roughness: 0.6 });
  const fabric = new MeshStandardMaterial({ color: CONFIG.variants[0].color, roughness: 0.9 });
  fabric.userData.variant = true;
  const add = (mesh: Mesh, x: number, y: number, z: number) => {
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  for (const x of [-0.21, 0.21]) {
    for (const z of [-0.2, 0.2]) add(new Mesh(new CylinderGeometry(0.02, 0.018, 0.44, 10), wood), x, 0.22, z);
  }
  add(new Mesh(new BoxGeometry(0.5, 0.05, 0.48), wood), 0, 0.46, 0);
  add(new Mesh(new BoxGeometry(0.48, 0.07, 0.46), fabric), 0, 0.52, 0.01);
  for (const x of [-0.21, 0.21]) add(new Mesh(new BoxGeometry(0.04, 0.5, 0.04), wood), x, 0.73, -0.22);
  add(new Mesh(new BoxGeometry(0.46, 0.34, 0.06), fabric), 0, 0.78, -0.21);
  return group;
}

const ray = new Ray();
const floor = new Plane(new Vector3(0, 1, 0), 0);
const hit = new Vector3();
const aim = new Vector3();
const picker = new Raycaster();
const productBox = new Box3();
/** A ray passing this close (m) to a placed product's box counts as aiming at it. */
const PICK_SLOP = 0.12;
const tmp = new Vector3();
const up = new Vector3(0, 1, 0);
const normal = new Vector3();
const quat = new Quaternion();
const desired = new Quaternion();
const facing = new Vector3();
const FORWARD = new Vector3(0, 0, 1);

const CUE_OPACITY = 0.75;
const cueMaterial = new MeshBasicMaterial({ color: 0x5ee7ff, transparent: true, opacity: CUE_OPACITY, depthWrite: false });

/**
 * Floor cue that turns with the product: a ring around its footprint and a
 * bold pointer (stripe + arrowhead) toward its front (+Z), so rotation reads
 * even for symmetric products like lamps or round tables.
 */
function createRotationCue(product: Group): Group {
  const size = new Box3().setFromObject(product).getSize(new Vector3());
  const radius = Math.max(size.x, size.z) / 2 + 0.08;
  const cue = new Group();
  cue.userData.rotationCue = true;
  const ring = new Mesh(new RingGeometry(radius, radius + 0.03, 64), cueMaterial);
  const stripe = new Mesh(new PlaneGeometry(0.04, radius + 0.1), cueMaterial);
  stripe.position.set(0, -(radius + 0.1) / 2, 0);
  // A 3-segment circle is a triangle; this one points along +Z (the product front).
  const arrow = new Mesh(new CircleGeometry(0.13, 3, Math.PI / 2), cueMaterial);
  arrow.position.set(0, -(radius + 0.16), 0);
  arrow.rotation.z = Math.PI;
  cue.add(ring, stripe, arrow);
  cue.rotation.x = -Math.PI / 2;
  cue.position.y = 0.004;
  return cue;
}

const noRaycast = () => {};
const meshes = (root: Object3D): Mesh[] => {
  const list: Mesh[] = [];
  root.traverse((child) => {
    if ((child as Mesh).isMesh) list.push(child as Mesh);
  });
  return list;
};

/** Tint every variant material under `root`. */
function paint(root: Object3D, variant: number): void {
  const color = new Color(CONFIG.variants[variant].color);
  for (const mesh of meshes(root)) {
    const material = mesh.material as MeshStandardMaterial;
    if (material.userData?.variant) material.color.copy(color);
  }
}

/** Give every mesh under `root` its own fresh material (own color, own occlusion shader). */
function freshMaterials(root: Object3D, variant: number, dispose: boolean): void {
  for (const mesh of meshes(root)) {
    const old = mesh.material as Material;
    mesh.material = old.clone();
    if (dispose) old.dispose();
  }
  paint(root, variant);
}

/** Flash the rotation cue under `group` (it settles back in update()). */
function flashCue(group: Group): void {
  for (const child of group.children) {
    if (child.userData.rotationCue) for (const mesh of meshes(child)) (mesh.material as MeshBasicMaterial).opacity = 1;
  }
}

function settleCue(group: Group, delta: number): void {
  for (const child of group.children) {
    if (!child.userData.rotationCue || !child.visible) continue;
    for (const mesh of meshes(child)) {
      const material = mesh.material as MeshBasicMaterial;
      material.opacity = Math.max(CUE_OPACITY, material.opacity - delta);
    }
  }
}

/** A placed product: its entity and its Object3D. PlacedProduct on the entity holds the state the panel edits. */
interface Placed {
  entity: Entity;
  group: Group;
}

export class PlacementSystem extends createSystem({
  grabbed: { required: [Grabbed, DistanceGrabbable] },
  previews: { required: [Placement, EnvironmentRaycastTarget] },
  placed: { required: [PlacedProduct] },
}) {
  /** Product template: never in the scene, every placement is a copy of it. */
  private template!: Group;
  /** All placed products, oldest first. Without CONFIG.multiple there is at most one. */
  private placedList: Placed[] = [];
  /** The product the panel rotates and recolors (the newest unless you select another). */
  private selected?: Placed;
  private grabStart: { t: number; at: Vector3 } | null = null;
  /** Hit-test preview entity: IWSDK moves it to the surface the right ray hits and hides it when there is none. */
  private preview!: Entity;
  /** See-through copy of the product on the preview entity. */
  private ghost!: Group;
  /** Fallback target on the floor plane when there is no hit-test result. */
  private reticle!: Mesh;
  private yawDeg = 0;
  private reticleValid = false;
  private previewValid = false;
  private aimingAtPanel = false;
  private aimedProduct?: Placed;
  private pendingClick: Vector2 | null = null;
  private status?: UIKit.Text;
  private sensing?: UIKit.Text;
  /** Surface normal at the last valid aim point (wall products face along it). */
  private aimNormal = new Vector3(0, 1, 0);
  private wasPresenting = false;
  private sensingText = 'Enter AR to find real surfaces.';

  init(): void {
    this.template = createProduct();
    // The floor ring only reads for floor products.
    if (CONFIG.surface === 'floor') this.template.add(createRotationCue(this.template));

    // Preview: a see-through copy of the product on an EnvironmentRaycastTarget entity.
    this.ghost = this.template.clone(true);
    for (const mesh of meshes(this.ghost)) {
      const source = mesh.material as MeshStandardMaterial;
      const material = new MeshBasicMaterial({ color: source.color, transparent: true, opacity: 0.4, depthWrite: false });
      material.userData.variant = source.userData.variant;
      mesh.material = material;
      mesh.castShadow = false;
      mesh.raycast = noRaycast;
    }
    const previewRing = new Mesh(
      new RingGeometry(0.11, 0.14, 40),
      new MeshBasicMaterial({ color: 0x5ee7ff, transparent: true, opacity: 0.9, depthWrite: false }),
    );
    // The preview entity's +Y is the surface normal: lay the ring flat on it.
    previewRing.rotation.x = -Math.PI / 2;
    previewRing.position.y = 0.003;
    previewRing.raycast = noRaycast;
    // After a reload the entity, with the panel's choices, is still there: only its content is built again.
    const reloaded = this.queries.previews.entities.values().next().value;
    if (reloaded) this.preview = reloaded;
    else {
      this.preview = this.world.createTransformEntity(new Group());
      this.preview.addComponent(EnvironmentRaycastTarget, { space: RaycastSpace.Right, maxDistance: CONFIG.maxDistance });
      this.preview.addComponent(Placement);
    }
    this.ghost.visible = previewRing.visible = false; // until update() finds a surface
    this.preview.object3D!.add(this.ghost, previewRing);

    this.reticle = new Mesh(
      new RingGeometry(0.11, 0.14, 40),
      new MeshBasicMaterial({ color: 0x5ee7ff, transparent: true, opacity: 0.9, depthWrite: false }),
    );
    // RingGeometry lies in XY facing +Z; update() turns it to the surface normal.
    this.reticle.visible = false;
    this.reticle.raycast = noRaycast;
    this.scene.add(this.reticle);

    // Products placed before a reload.
    for (const entity of this.queries.placed.entities) this.placedList.push({ entity, group: entity.object3D as unknown as Group });
    this.cleanupFuncs.push(() => {
      for (const object of [this.ghost, previewRing, this.reticle]) object.removeFromParent();
      // Placed products share the template's geometries.
      const inUse = new Set(this.placedList.flatMap(({ group }) => meshes(group)).map((mesh) => mesh.geometry));
      for (const mesh of [this.template, this.ghost, previewRing, this.reticle].flatMap(meshes)) {
        if (!inUse.has(mesh.geometry)) mesh.geometry.dispose();
        (mesh.material as Material).dispose();
      }
    });

    // Nudging: grabbing a product selects it; floor products settle back onto their surface on release.
    this.cleanupFuncs.push(
      this.queries.grabbed.subscribe('qualify', (entity) => {
        const product = this.find(entity);
        if (!product) return;
        this.grabStart = { t: performance.now(), at: product.group.getWorldPosition(new Vector3()) };
        this.select(product);
        this.say(`Moving the ${CONFIG.productName}. Let go of the trigger to set it down.`);
      }),
      this.queries.grabbed.subscribe('disqualify', (entity) => {
        const product = this.find(entity);
        if (!product) return;
        const start = this.grabStart;
        this.grabStart = null;
        product.group.getWorldPosition(tmp);
        if (start && performance.now() - start.t < TAP_MAX_MS && tmp.distanceTo(start.at) < TAP_MAX_MOVE) {
          // A quick press is a tap: put it back exactly and let the game react (onTap).
          setWorldPosition(product.group, start.at);
          this.select(product);
          this.tap(product);
          return;
        }
        if (CONFIG.surface === 'floor') {
          product.group.getWorldPosition(tmp);
          setWorldPosition(product.group, tmp.setY(product.entity.getValue(PlacedProduct, 'surfaceY')!));
        }
        // Keep the panel's Turn buttons in step with a turn made by hand.
        this.select(product);
        playCue('pop');
        this.say('Moved. Hold the trigger on it again to keep adjusting.');
      }),
    );

    const canvas = this.renderer.domElement;
    const onDown = (event: PointerEvent) => {
      if (this.renderer.xr.isPresenting || event.button !== 0) return;
      const rect = canvas.getBoundingClientRect();
      this.pendingClick = new Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      );
    };
    canvas.addEventListener('pointerdown', onDown);
    this.cleanupFuncs.push(() => canvas.removeEventListener('pointerdown', onDown));
    this.wirePanel();
    const selected = this.placedList.find(({ entity }) => entity.getValue(PlacedProduct, 'selected'));
    if (selected) this.select(selected);
    else if (!reloaded) this.say(`Point at the ${CONFIG.surface} and pull the trigger to place.`);
    paint(this.ghost, this.variant);
    // Desktop preview: a light backdrop so the dark panel reads. Cleared in AR so passthrough shows.
    const background = this.scene.background;
    const previewBackground = new Color(0xb8bec6);
    const setBackdrop = () => {
      this.scene.background = this.renderer.xr.isPresenting ? null : previewBackground;
    };
    setBackdrop();
    this.renderer.xr.addEventListener('sessionstart', setBackdrop);
    this.renderer.xr.addEventListener('sessionend', setBackdrop);
    this.cleanupFuncs.push(() => {
      this.renderer.xr.removeEventListener('sessionstart', setBackdrop);
      this.renderer.xr.removeEventListener('sessionend', setBackdrop);
      this.scene.background = background;
    });
    exposeDebug('placement', {
      placeAt: (x: number, z: number, y = 0) => this.placeAt(new Vector3(x, y, z)),
      placeInFront: () => this.placeInFront(),
      rotate: (deg: number) => this.rotate(deg),
      setVariant: (i: number) => this.setVariant(i),
      remove: () => this.remove(),
      cycleOcclusion: () => this.cycleOcclusion(),
      select: (i: number) => this.placedList[i] && this.select(this.placedList[i]),
      state: () => this.state(),
    });
  }

  /** The color new placements use: the selected product's, or the last one picked. */
  private get variant(): number {
    return this.preview.getValue(Placement, 'variant')!;
  }

  private set variant(i: number) {
    this.preview.setValue(Placement, 'variant', i);
  }

  private get occlusion(): number {
    return this.preview.getValue(Placement, 'occlusion')!;
  }

  private state() {
    const depth = this.world.getSystem(DepthSensingSystem);
    const session = this.renderer.xr.getSession();
    const product = this.selected;
    return {
      placed: Boolean(product),
      count: this.placedList.length,
      yawDeg: this.yawDeg,
      variant: CONFIG.variants[this.variant].name,
      position: product ? product.group.getWorldPosition(new Vector3()).toArray() : null,
      reticle: this.reticle.visible ? this.reticle.position.toArray() : null,
      preview: this.previewValid ? this.preview.object3D!.getWorldPosition(new Vector3()).toArray() : null,
      /** Raw hit-test result (any surface), before the floor/wall filter. */
      surfaceHit: this.preview.object3D!.visible && this.preview.getValue(EnvironmentRaycastTarget, 'xrHitTestResult')
        ? {
            position: this.preview.object3D!.getWorldPosition(new Vector3()).toArray(),
            normal: up.clone().applyQuaternion(this.preview.object3D!.getWorldQuaternion(new Quaternion())).toArray(),
          }
        : null,
      aimingAtPanel: this.aimingAtPanel,
      aimingAtProduct: Boolean(this.aimedProduct),
      occlusion: CONFIG.occlusionModes[this.occlusion],
      products: this.placedList.map((p) => ({
        position: p.group.getWorldPosition(new Vector3()).toArray(),
        occludable: p.entity.hasComponent(DepthOccludable) ? p.entity.getValue(DepthOccludable, 'mode') : null,
        anchored: p.entity.hasComponent(XRAnchor) ? Boolean(p.entity.getValue(XRAnchor, 'attached')) : null,
        grabbable: p.entity.hasComponent(DistanceGrabbable),
        grabbed: p.entity.hasComponent(Grabbed),
      })),
      session: session ? [...(session.enabledFeatures ?? [])] : null,
      depthFrames: depth ? depth.gpuDepthData.length + depth.cpuDepthData.length : null,
      sensing: this.sensingText,
    };
  }

  private panel(): UIKitMLAsset | undefined {
    return this.world.getSceneObject<UIKitMLAsset>('placement-panel');
  }

  private wirePanel(): void {
    const panel = this.panel();
    if (!panel) return;
    panel.getElementById<UIKit.Text>('place-title')?.setProperties({ text: CONFIG.title });
    this.status = panel.getElementById<UIKit.Text>('place-status') ?? undefined;
    this.sensing = panel.getElementById<UIKit.Text>('place-sensing') ?? undefined;
    const on = (id: string, fn: () => void) => {
      const button = panel.getElementById(id);
      const press = () => (playCue('click'), fn());
      button?.addEventListener('click', press);
      this.cleanupFuncs.push(() => button?.removeEventListener('click', press));
    };
    on('rotate-left', () => this.rotate(CONFIG.rotateStepDeg));
    on('rotate-right', () => this.rotate(-CONFIG.rotateStepDeg));
    on('place-front', () => this.placeInFront());
    on('occlusion', () => this.cycleOcclusion());
    on('remove', () => this.remove());
    on('place-xr', () => this.world.launchXR());
    CONFIG.variants.forEach((variant, i) => {
      panel.getElementById(`variant-${i}`)?.setProperties({ backgroundColor: `#${variant.color.toString(16).padStart(6, '0')}` });
      on(`variant-${i}`, () => this.setVariant(i));
    });
    for (let i = CONFIG.variants.length; i < 6; i++) panel.getElementById(`variant-${i}`)?.setProperties({ display: 'none' });
    this.highlightVariant();
    this.showOcclusion();
    const xr = panel.getElementById('place-xr');
    this.cleanupFuncs.push(
      this.world.visibilityState.subscribe((state) => {
        xr?.setProperties({ display: state !== VisibilityState.NonImmersive || !this.world.xrEnabled ? 'none' : 'flex' });
      }),
    );
  }

  private tap(product: Placed): void {
    for (const fn of tapHandlers) fn({ group: product.group, entity: product.entity });
  }

  private say(text: string): void {
    this.status?.setProperties({ text });
  }

  private highlightVariant(): void {
    const panel = this.panel();
    CONFIG.variants.forEach((_, i) =>
      panel?.getElementById(`variant-${i}`)?.setProperties({ borderColor: i === this.variant ? '#ffffff' : '#6b6f7a' }),
    );
  }

  private showOcclusion(): void {
    const label = OCCLUSION_LABELS[CONFIG.occlusionModes[this.occlusion]];
    this.panel()?.getElementById<UIKit.Text>('occlusion-label')?.setProperties({ text: `Hide behind furniture: ${label}` });
  }

  /** Session capabilities on the panel: what the room can do on this device. */
  private updateSensing(): void {
    const session = this.renderer.xr.getSession();
    let text = 'Enter AR to find real surfaces.';
    if (session) {
      const features = session.enabledFeatures ?? [];
      const surfaces = features.includes('hit-test') ? 'Surfaces: point to find them' : 'Surfaces: floor only';
      const depth = features.includes('depth-sensing') ? 'Furniture can hide products' : 'No depth: products draw on top';
      text = `${surfaces}. ${depth}.`;
    }
    if (text !== this.sensingText) {
      this.sensingText = text;
      this.sensing?.setProperties({ text });
    }
  }

  private find(entity: Entity): Placed | undefined {
    return this.placedList.find((p) => p.entity === entity);
  }

  private select(product: Placed): void {
    this.selected = product;
    this.variant = product.entity.getValue(PlacedProduct, 'variant')!;
    tmp.set(0, 0, 1).applyQuaternion(product.group.getWorldQuaternion(quat));
    this.yawDeg = ((((Math.atan2(tmp.x, tmp.z) * 180) / Math.PI) % 360) + 360) % 360;
    for (const p of this.placedList) {
      p.entity.setValue(PlacedProduct, 'selected', p === product);
      // Only the selected product shows its rotation cue.
      for (const child of p.group.children) if (child.userData.rotationCue) child.visible = p === product;
    }
    this.highlightVariant();
    paint(this.ghost, this.variant);
  }

  /** World rotation for a product at `point`: wall products along the normal, floor products facing the viewer. */
  private placementRotation(point: Vector3, wallNormal: Vector3 | undefined, out: Quaternion): number {
    headPosition(this.player.head, tmp);
    if (CONFIG.surface === 'wall') {
      facing.copy(wallNormal ?? tmp.clone().sub(point).setY(0)).normalize();
      out.setFromUnitVectors(FORWARD, facing.lengthSq() > 0 ? facing : FORWARD);
      return 0;
    }
    const yaw = (Math.atan2(tmp.x - point.x, tmp.z - point.z) * 180) / Math.PI;
    out.setFromAxisAngle(up, (yaw * Math.PI) / 180);
    return yaw;
  }

  /** A new product entity, cloned from the template with its own materials. */
  private spawn(): Placed {
    const group = this.template.clone(true);
    freshMaterials(group, this.variant, false);
    // clone() does not copy per-object raycast overrides: keep the floor cue out of pointer hits.
    for (const child of group.children) if (child.userData.rotationCue) child.traverse((c) => (c.raycast = noRaycast));
    const entity = this.world.createTransformEntity(group);
    entity.addComponent(PlacedProduct, { variant: this.variant });
    const product: Placed = { entity, group };
    this.placedList.push(product);
    return product;
  }

  /** Interaction and room components, added once the product stands at its first spot. */
  private equip(product: Placed): void {
    const { entity } = product;
    entity.addComponent(RayInteractable);
    if (CONFIG.grabToMove) {
      entity.addComponent(DistanceGrabbable, {
        movementMode: MovementMode.MoveFromTarget,
        // Yaw only: x/z stay locked so the product never tips over.
        rotate: CONFIG.turnByHand && CONFIG.surface === 'floor',
        rotateMin: [0, -Infinity, 0],
        rotateMax: [0, Infinity, 0],
        scale: false,
      });
    }
    // XRAnchor moves it under IWSDK's room anchor, keeping its world pose.
    entity.addComponent(XRAnchor);
    this.applyOcclusion(product);
  }

  private applyOcclusion(product: Placed): void {
    const mode = CONFIG.occlusionModes[this.occlusion];
    if (product.entity.hasComponent(DepthOccludable)) {
      product.entity.removeComponent(DepthOccludable);
      // The occlusion shader is injected when a material first compiles and
      // three.js caches the compiled program, so a new mode needs fresh materials.
      freshMaterials(product.group, product.entity.getValue(PlacedProduct, 'variant')!, true);
    }
    if (mode !== 'off') product.entity.addComponent(DepthOccludable, { mode: OcclusionShadersMode[mode] });
  }

  cycleOcclusion(): void {
    this.preview.setValue(Placement, 'occlusion', (this.occlusion + 1) % CONFIG.occlusionModes.length);
    for (const product of this.placedList) this.applyOcclusion(product);
    this.showOcclusion();
    const mode = CONFIG.occlusionModes[this.occlusion];
    const depth = this.renderer.xr.getSession()?.enabledFeatures?.includes('depth-sensing');
    this.say(
      mode === 'off'
        ? `Real furniture no longer hides the ${CONFIG.productName}.`
        : `Real furniture hides the ${CONFIG.productName}: ${OCCLUSION_LABELS[mode]}.${depth ? '' : ' Needs depth sensing (Quest 3).'}`,
    );
  }

  /**
   * Places the product at `point`. Floor products stand on it facing the
   * viewer; wall products sit flat on it with +Z along `wallNormal` (or
   * facing the viewer when no normal is known). Without CONFIG.multiple the
   * one product moves; with it every placement is a new copy.
   */
  placeAt(point: Vector3, wallNormal?: Vector3): void {
    const fresh = CONFIG.multiple || !this.selected;
    const product = fresh ? this.spawn() : this.selected!;
    this.yawDeg = this.placementRotation(point, wallNormal, desired);
    setWorldPosition(product.group, point);
    setWorldQuaternion(product.group, desired);
    product.entity.setValue(PlacedProduct, 'surfaceY', point.y);
    if (fresh) this.equip(product);
    while (this.placedList.length > CONFIG.maxPlaced) this.discard(this.placedList[0]);
    this.select(product);
    flashCue(product.group);
    playCue('pop');
    const count = CONFIG.multiple ? ` (${this.placedList.length} placed)` : '';
    this.say(`${CONFIG.variants[this.variant].name} ${CONFIG.productName} placed${count}. Rotate it or pick a color.`);
  }

  placeInFront(): void {
    headPosition(this.player.head, tmp);
    const forward = new Vector3(0, 0, -1).applyQuaternion(this.player.head.getWorldQuaternion(new Quaternion()));
    forward.y = 0;
    if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1);
    forward.normalize();
    const head = tmp.clone();
    if (CONFIG.surface === 'wall') {
      // At eye height 1.2 m ahead, facing the viewer.
      this.placeAt(head.addScaledVector(forward, 1.2), forward.clone().negate());
    } else {
      // Furniture goes on the floor 1.2 m ahead. Small products (shoes, lamps, mugs) go
      // 0.8 m ahead at table height, where the viewer is already looking.
      const height = new Box3().setFromObject(this.template).getSize(new Vector3()).y;
      const small = height < CONFIG.smallProductHeight;
      this.placeAt(head.addScaledVector(forward, small ? 0.8 : 1.2).setY(small ? CONFIG.tableHeight : 0));
    }
  }

  rotate(deg: number): void {
    const product = this.selected;
    if (!product) return this.say(`Place the ${CONFIG.productName} first.`);
    this.yawDeg = (((this.yawDeg + deg) % 360) + 360) % 360;
    // Wall products spin in the wall's plane (around their own +Z).
    if (CONFIG.surface === 'wall') product.group.rotateZ((deg * Math.PI) / 180);
    else setWorldQuaternion(product.group, desired.setFromAxisAngle(up, (this.yawDeg * Math.PI) / 180));
    flashCue(product.group);
    this.say(`Turned ${deg > 0 ? 'left' : 'right'}.`);
  }

  /** Recolors the selected product; new placements use this color too. */
  setVariant(i: number): void {
    this.variant = Math.max(0, Math.min(CONFIG.variants.length - 1, i));
    if (this.selected) {
      this.selected.entity.setValue(PlacedProduct, 'variant', this.variant);
      paint(this.selected.group, this.variant);
    }
    this.highlightVariant();
    paint(this.ghost, this.variant);
    this.say(`Color: ${CONFIG.variants[this.variant].name}.`);
  }

  private discard(product: Placed): void {
    this.placedList = this.placedList.filter((p) => p !== product);
    if (this.selected === product) this.selected = undefined;
    product.entity.destroy();
    product.group.removeFromParent();
  }

  /** Removes the selected product; the newest remaining one becomes selected. */
  remove(): void {
    if (!this.selected) return this.say(`Nothing placed yet. Point at the ${CONFIG.surface} and pull the trigger.`);
    this.discard(this.selected);
    const next = this.placedList[this.placedList.length - 1];
    if (next) {
      this.select(next);
      this.say(`Removed one. ${this.placedList.length} left.`);
    } else {
      this.say(`Removed. Point at the ${CONFIG.surface} and pull the trigger to place again.`);
    }
  }

  /** True when `rayIn` hits the panel; the panel then owns the click. */
  private hitsPanel(rayIn: Ray): boolean {
    const panel = this.world.getSceneObject('placement-panel');
    if (!panel?.visible) return false;
    picker.set(rayIn.origin, rayIn.direction);
    return picker.intersectObject(panel, true).length > 0;
  }

  /** The placed product `rayIn` points at, if any. */
  private productUnder(rayIn: Ray): Placed | undefined {
    picker.set(rayIn.origin, rayIn.direction);
    let best: { product: Placed; distance: number } | undefined;
    for (const product of this.placedList) {
      const [first] = picker.intersectObject(product.group, true);
      if (first && (!best || first.distance < best.distance)) best = { product, distance: first.distance };
    }
    if (best) return best.product;
    // Small products (headphones on a desk) are easy to miss by a few centimetres, and a miss
    // re-places them instead of grabbing. Count a ray through the product's box grown by PICK_SLOP;
    // the box, not a bounding sphere, so aiming at the floor beside a sofa still places (playtest v18).
    let near: { product: Placed; gap: number } | undefined;
    for (const product of this.placedList) {
      // The product itself, not its floor rotation cue (the cue's pointer reaches well past it).
      productBox.makeEmpty();
      for (const child of product.group.children) if (!child.userData.rotationCue) productBox.expandByObject(child);
      if (productBox.isEmpty()) continue;
      productBox.expandByScalar(PICK_SLOP);
      if (!rayIn.intersectsBox(productBox)) continue;
      const gap = rayIn.distanceSqToPoint(productBox.getCenter(tmp));
      if (!near || gap < near.gap) near = { product, gap };
    }
    return near?.product;
  }

  update(delta: number): void {
    // The selected product's rotation cue flashes on each turn, then settles.
    for (const product of this.placedList) settleCue(product.group, delta);
    const presenting = this.renderer.xr.isPresenting;
    if (presenting || presenting !== this.wasPresenting) this.updateSensing();
    this.wasPresenting = presenting;

    // Aim: the preview entity (EnvironmentRaycastTarget) when there is a real
    // surface hit, otherwise the floor plane. Floor products only take
    // upward-facing surfaces (a wall or sofa back hit shows no target rather
    // than a spot on the floor behind it); wall products only vertical ones.
    const previewObject = this.preview.object3D!;
    const hasHit = Boolean(this.preview.getValue(EnvironmentRaycastTarget, 'xrHitTestResult')) && previewObject.visible;
    if (hasHit) normal.copy(up).applyQuaternion(previewObject.getWorldQuaternion(quat));
    const wall = CONFIG.surface === 'wall';
    const hitFits = hasHit && (wall ? Math.abs(normal.y) < 0.3 : normal.y > 0.8);
    this.reticleValid = false;
    this.previewValid = false;
    this.aimingAtPanel = false;
    this.aimedProduct = undefined;
    if (presenting) {
      const space = this.player.raySpaces.right;
      space.getWorldPosition(ray.origin);
      ray.direction.set(0, 0, -1).applyQuaternion(space.getWorldQuaternion(quat));
      // Test the right ray itself, not the panel's Hovered tag: Hovered is
      // set by any pointer, and the left controller's resting ray lands on
      // the panel, which used to hide the target and swallow every trigger.
      this.aimingAtPanel = this.hitsPanel(ray);
      this.aimedProduct = this.aimingAtPanel ? undefined : this.productUnder(ray);
      const free = !this.aimingAtPanel && !this.aimedProduct;
      if (hasHit) {
        previewObject.getWorldPosition(aim);
        this.aimNormal.copy(normal);
        this.previewValid = hitFits && free;
      } else if (!wall && ray.intersectPlane(floor, aim) && aim.distanceTo(ray.origin) < CONFIG.maxDistance) {
        this.aimNormal.copy(up);
        this.reticleValid = free;
      }
    }
    // The ghost shows the product as it would land: its color, facing the viewer.
    for (const child of previewObject.children) child.visible = this.previewValid;
    if (this.previewValid) {
      this.placementRotation(aim, wall ? this.aimNormal : undefined, desired);
      this.ghost.quaternion.copy(previewObject.getWorldQuaternion(quat).invert().multiply(desired));
    }
    if (this.reticleValid) {
      // Lie flat on the surface, lifted a little so it does not z-fight.
      this.reticle.quaternion.setFromUnitVectors(FORWARD, this.aimNormal);
      this.reticle.position.copy(aim).addScaledVector(this.aimNormal, 0.003);
    }
    this.reticle.visible = this.reticleValid;

    const pad = this.input.xr.gamepads.right;
    if (pad?.getSelectStart() && !this.aimingAtPanel) {
      if (this.aimedProduct) {
        // Trigger on a product selects it for the panel instead of placing
        // another; with grabToMove the same press also drags it (see init()).
        this.select(this.aimedProduct);
        // Without grabToMove there is no grab to time, so every press on a product is a tap.
        if (!CONFIG.grabToMove) this.tap(this.aimedProduct);
        playCue('click');
        this.say(`Selected. Rotate it or pick a color.${CONFIG.grabToMove ? ' Hold the trigger to slide it.' : ''}`);
      } else if (this.previewValid || this.reticleValid) this.placeAt(aim.clone(), wall ? this.aimNormal : undefined);
      // No wall detected (emulator, unscanned room): place in front instead of doing nothing.
      else if (wall) this.placeInFront();
    }
    const stick = pad?.getAxesValues(InputComponent.Thumbstick) as { x?: number } | undefined;
    if (this.selected && stick?.x && Math.abs(stick.x) > 0.3) {
      this.rotate(-stick.x * CONFIG.stickRotateSpeed * delta);
    }

    // Browser preview: click the floor to place.
    const click = this.pendingClick;
    this.pendingClick = null;
    if (click) {
      ray.origin.setFromMatrixPosition(this.camera.matrixWorld);
      ray.direction.set(click.x, click.y, 0.5).unproject(this.camera).sub(ray.origin).normalize();
      // Clicks on the panel are button presses, not placements.
      if (!this.hitsPanel(ray) && ray.intersectPlane(floor, hit) && hit.distanceTo(ray.origin) < 10) this.placeAt(hit.clone());
    }
  }
}

export function setupGame(world: World): void {
  // Depth occlusion: real furniture hides DepthOccludable products (no-op without depth sensing).
  world.registerSystem(DepthSensingSystem, {
    configData: {
      enableDepthTexture: true,
      enableOcclusion: true,
      useFloat32: true,
      blurRadius: 20,
    },
  });
  world.registerSystem(PlacementSystem);
}
