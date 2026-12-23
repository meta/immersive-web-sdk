/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Scene understanding made visible: every detected plane (XRPlane) and every
 * bounded 3D mesh (XRMesh with isBounded3D, e.g. a table or a couch) stays in
 * the scene with an invisible material, so it still takes rays but does not
 * cover passthrough. With "Show room scan" on (room panel, between rounds)
 * each one gets a RayInteractable and lights up while a ray is on it.
 * Everything is restored when the headset drops a plane or mesh.
 */

import {
  createSystem,
  DoubleSide,
  type Entity,
  eq,
  type Material,
  Mesh,
  MeshBasicMaterial,
  RayInteractable,
  XRMesh,
  XRPlane,
} from '@iwsdk/core';
import { game } from './blocks/game-state/game-state.js';
import { on } from './blocks/kit/events.js';
import { RoomScan } from './components.js';

type MeshMaterial = Material | Material[];

interface ScanState {
  object: Mesh;
  kind: 'plane' | 'object';
  originalMaterial: MeshMaterial;
  hiddenMaterial: MeshMaterial;
  originalVisible: boolean;
  pointerEnter: () => void;
  pointerLeave: () => void;
  /** True while this system owns the entity's RayInteractable. */
  addedRay: boolean;
}

/** What the room scan found, for the room panel. */
export interface RoomScanStats {
  planes: number;
  objects: number;
  /** Label of the plane/object under the ray while the scan is shown, or ''. */
  pointing: string;
  shown: boolean;
}

export class RoomScanSystem extends createSystem({
  planes: { required: [XRPlane] },
  meshes: {
    required: [XRMesh],
    where: [eq(XRMesh, 'isBounded3D', true)],
  },
}) {
  private states = new Map<Entity, ScanState>();
  private hiddenMaterials = new Map<Material, Material>();
  private revealPlane = new MeshBasicMaterial({
    color: 0x5ce1ff,
    transparent: true,
    opacity: 0.32,
    side: DoubleSide,
    depthWrite: false,
  });
  private revealObject = new MeshBasicMaterial({
    color: 0xffb86c,
    transparent: true,
    opacity: 0.45,
    side: DoubleSide,
    depthWrite: false,
  });
  /** shown, and not in a round: reveal never distracts during play. */
  private active = false;
  private hovered: Entity | null = null;

  init(): void {
    this.active = this.shown && !game.playing;
    this.cleanupFuncs.push(
      this.queries.planes.subscribe('qualify', (entity) => this.track(entity, 'plane'), true),
      this.queries.planes.subscribe('disqualify', (entity) => this.untrack(entity)),
      this.queries.meshes.subscribe('qualify', (entity) => this.track(entity, 'object'), true),
      this.queries.meshes.subscribe('disqualify', (entity) => this.untrack(entity)),
      on('phase', () => this.sync()),
      () => {
        for (const entity of [...this.states.keys()]) this.untrack(entity);
        for (const material of this.hiddenMaterials.values()) material.dispose();
        this.hiddenMaterials.clear();
        this.revealPlane.dispose();
        this.revealObject.dispose();
      },
    );
  }

  /** Turn the room scan reveal on or off (it pauses itself during rounds). */
  setShown(value: boolean): void {
    const entity = game.entity;
    if (entity?.hasComponent(RoomScan)) entity.setValue(RoomScan, 'shown', value);
    else entity?.addComponent(RoomScan, { shown: value });
    this.sync();
  }

  get shown(): boolean {
    return !!game.entity?.hasComponent(RoomScan) && game.entity.getValue(RoomScan, 'shown')!;
  }

  stats(): RoomScanStats {
    let planes = 0;
    let objects = 0;
    for (const state of this.states.values()) {
      if (state.kind === 'plane') planes++;
      else objects++;
    }
    return {
      planes,
      objects,
      pointing: this.hovered && this.active ? this.label(this.hovered) : '',
      shown: this.shown,
    };
  }

  /** Semantic label of a plane or mesh ("wall", "table"...), or a generic name. */
  label(entity: Entity): string {
    const state = this.states.get(entity);
    if (!state) return '';
    if (state.kind === 'object') {
      const label = entity.getValue(XRMesh, 'semanticLabel') as string | undefined;
      return label ? `${label} (object)` : 'object';
    }
    const plane = entity.getValue(XRPlane, '_plane') as
      | (globalThis.XRPlane & { semanticLabel?: string })
      | undefined;
    const label = plane?.semanticLabel || (plane?.orientation === 'vertical' ? 'wall' : 'floor or surface');
    return `${label} (plane)`;
  }

  private sync(): void {
    const next = this.shown && !game.playing;
    if (next === this.active) return;
    this.active = next;
    for (const [entity, state] of this.states) this.applyRay(entity, state);
  }

  /** RayInteractable only while the scan is shown, so walls never catch rays in play. */
  private applyRay(entity: Entity, state: ScanState): void {
    if (this.active && !state.addedRay && !entity.hasComponent(RayInteractable)) {
      entity.addComponent(RayInteractable);
      state.addedRay = true;
    } else if (!this.active && state.addedRay) {
      if (entity.active && entity.hasComponent(RayInteractable)) entity.removeComponent(RayInteractable);
      state.addedRay = false;
    }
    if (!this.active) {
      state.object.material = state.hiddenMaterial;
      if (this.hovered === entity) this.hovered = null;
    }
  }

  private track(entity: Entity, kind: ScanState['kind']): void {
    const object = entity.object3D;
    if (this.states.has(entity) || !(object instanceof Mesh)) return;
    const originalMaterial = object.material as MeshMaterial;
    const hiddenMaterial = this.hiddenFor(originalMaterial);
    const reveal = kind === 'plane' ? this.revealPlane : this.revealObject;
    const pointerEnter = () => {
      if (!this.active) return;
      object.material = reveal;
      this.hovered = entity;
    };
    const pointerLeave = () => {
      object.material = hiddenMaterial;
      if (this.hovered === entity) this.hovered = null;
    };
    const state: ScanState = {
      object,
      kind,
      originalMaterial,
      hiddenMaterial,
      originalVisible: object.visible,
      pointerEnter,
      pointerLeave,
      addedRay: false,
    };
    this.states.set(entity, state);
    object.material = hiddenMaterial;
    // Keep the object visible so pointer filtering can hit it; the material
    // (visible = false) is what keeps it from rendering over passthrough.
    object.visible = true;
    object.addEventListener('pointerenter', pointerEnter);
    object.addEventListener('pointerleave', pointerLeave);
    this.applyRay(entity, state);
  }

  private untrack(entity: Entity): void {
    const state = this.states.get(entity);
    if (!state) return;
    state.object.removeEventListener('pointerenter', state.pointerEnter);
    state.object.removeEventListener('pointerleave', state.pointerLeave);
    state.object.material = state.originalMaterial;
    state.object.visible = state.originalVisible;
    if (state.addedRay && entity.active && entity.hasComponent(RayInteractable)) {
      entity.removeComponent(RayInteractable);
    }
    if (this.hovered === entity) this.hovered = null;
    // Entities are pooled: drop per-entity state so a reused entity starts clean.
    this.states.delete(entity);
  }

  private hiddenFor(material: MeshMaterial): MeshMaterial {
    if (Array.isArray(material)) return material.map((entry) => this.hiddenClone(entry));
    return this.hiddenClone(material);
  }

  private hiddenClone(material: Material): Material {
    let hidden = this.hiddenMaterials.get(material);
    if (!hidden) {
      hidden = material.clone();
      hidden.visible = false;
      this.hiddenMaterials.set(material, hidden);
    }
    return hidden;
  }
}
