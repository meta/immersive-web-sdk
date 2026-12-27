/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Entity } from '../ecs/entity.js';
import { devToolsEnabled } from '../runtime/build-flags.js';
import { Mesh, Object3D } from '../runtime/index.js';

export type GrabComponentName =
  | 'DistanceGrabbable'
  | 'OneHandGrabbable'
  | 'TwoHandsGrabbable';

let warnedNoRaycastableMesh = new WeakMap<Object3D, Set<GrabComponentName>>();

function shouldEmitDevWarning(): boolean {
  return devToolsEnabled();
}

export function hasRaycastableMesh(object: Object3D): boolean {
  let found = false;

  object.traverse((child) => {
    if (found) {
      return;
    }

    const mesh = child as Mesh;
    // Runtime-only meshes, such as ground shadows, never take grab hits.
    found =
      mesh.isMesh === true &&
      Boolean(mesh.geometry) &&
      typeof mesh.raycast === 'function' &&
      mesh.userData.iwsdkRuntimeOnly !== true;
  });

  return found;
}

export function warnIfNoRaycastableMesh(
  entity: Pick<Entity, 'index' | 'object3D'>,
  componentName: GrabComponentName,
): void {
  const object = entity.object3D;
  if (!(object instanceof Object3D)) {
    return;
  }

  if (!shouldEmitDevWarning() || hasRaycastableMesh(object)) {
    return;
  }

  let warnedComponents = warnedNoRaycastableMesh.get(object);
  if (!warnedComponents) {
    warnedComponents = new Set();
    warnedNoRaycastableMesh.set(object, warnedComponents);
  }

  if (warnedComponents.has(componentName)) {
    return;
  }

  warnedComponents.add(componentName);

  const entityLabel = object.name
    ? `"${object.name}" (index ${entity.index})`
    : `#${entity.index}`;

  console.warn(
    `[IWSDK] Entity ${entityLabel} has ${componentName} but no raycastable mesh in its Object3D subtree. Grab will not work. Attach a Mesh as a child or to the entity's root Object3D.`,
  );
}

/** An entity has one grab handle, so a second grab component does nothing. */
export function warnIfSeveralGrabbables(
  entity: Pick<Entity, 'index' | 'object3D'>,
  working: GrabComponentName,
  components: GrabComponentName[],
): void {
  if (!shouldEmitDevWarning() || components.length < 2) {
    return;
  }
  const name = entity.object3D?.name;
  console.warn(
    `[IWSDK] Entity ${name ? `"${name}" (index ${entity.index})` : `#${entity.index}`} has ${components.join(' and ')}. An entity has one grab type, so only ${working} works. Remove the other.`,
  );
}

export function resetGrabWarningStateForTests(): void {
  warnedNoRaycastableMesh = new WeakMap();
}
