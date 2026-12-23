/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  Box3,
  type BufferGeometry,
  Matrix4,
  type Object3D,
  Vector3,
} from '@iwsdk/core';

/**
 * Bounds for MCP read tools that leave three.js' caches alone.
 *
 * `computeBoundingBox()` stores its result on the geometry or the mesh, and
 * three's `Mesh.raycast`, IWSDK's collider sizing and its pointer patch reuse
 * any non-null box. A read tool that created one would change what the app
 * does later (and what the same commands would do on a fresh run), so these helpers
 * compute into scratch boxes instead.
 */

interface BoundsGeometry {
  attributes?: BufferGeometry['attributes'];
  morphAttributes?: BufferGeometry['morphAttributes'];
  morphTargetsRelative?: boolean;
  boundingBox: Box3 | null;
}

interface BoundsObject extends Object3D {
  boundingBox?: Box3 | null;
  computeBoundingBox?: () => void;
  geometry?: BoundsGeometry;
  count?: number;
  isBatchedMesh?: boolean;
  isInstancedMesh?: boolean;
  isSkinnedMesh?: boolean;
  getMatrixAt?: (index: number, matrix: Matrix4) => Matrix4;
  getVertexPosition?: (index: number, target: Vector3) => Vector3;
}

const scratchBox = new Box3();
const scratchGeometryBox = new Box3();
const scratchVector = new Vector3();
const scratchMatrix = new Matrix4();

/**
 * What `geometry.computeBoundingBox()` would compute (position attribute plus
 * morph targets), written to `target` without touching `geometry.boundingBox`.
 */
export function geometryBoundsInto(
  geometry: BoundsGeometry,
  target: Box3,
): Box3 {
  const position = geometry.attributes?.position as
    | (BufferGeometry['attributes']['position'] & {
        isGLBufferAttribute?: boolean;
      })
    | undefined;
  if (position == null) {
    return target.makeEmpty();
  }
  if (position.isGLBufferAttribute === true) {
    // three treats these as unbounded too.
    target.min.set(-Infinity, -Infinity, -Infinity);
    target.max.set(Infinity, Infinity, Infinity);
    return target;
  }
  target.setFromBufferAttribute(position as never);
  const morphs = geometry.morphAttributes?.position;
  if (morphs) {
    for (const morph of morphs) {
      scratchBox.setFromBufferAttribute(morph as never);
      if (geometry.morphTargetsRelative) {
        scratchVector.addVectors(target.min, scratchBox.min);
        target.expandByPoint(scratchVector);
        scratchVector.addVectors(target.max, scratchBox.max);
        target.expandByPoint(scratchVector);
      } else {
        target.expandByPoint(scratchBox.min);
        target.expandByPoint(scratchBox.max);
      }
    }
  }
  return target;
}

/**
 * Local bounds of what `object` draws, into `target`, or null when it has no
 * geometry. Instanced, batched and skinned meshes cover their instances and
 * skinned positions, like their own `computeBoundingBox()`.
 *
 * With `reuseCached`, a box three already holds (on the mesh, or on the
 * geometry for plain meshes) is copied as is; otherwise the bounds are always
 * computed fresh. Either way no cache is created or changed.
 */
export function localBoundsInto(
  value: Object3D,
  target: Box3,
  reuseCached: boolean,
): Box3 | null {
  const object = value as BoundsObject;
  const geometry = object.geometry;
  if (geometry == null) {
    return null;
  }
  if (
    object.isInstancedMesh === true ||
    object.isBatchedMesh === true ||
    object.isSkinnedMesh === true
  ) {
    if (reuseCached && object.boundingBox != null) {
      return target.copy(object.boundingBox);
    }
    if (object.isInstancedMesh === true) {
      if (typeof object.getMatrixAt !== 'function') {
        // Look-alikes that only flag themselves instanced (UIKit's panel and glyph meshes extend Mesh with a no-op
        // computeBoundingBox): their own box if they keep one, else nothing, as computeBoundingBox() gave before.
        return object.boundingBox != null
          ? target.copy(object.boundingBox)
          : null;
      }
      return instancedBoundsInto(object, geometry, target);
    }
    if (object.isSkinnedMesh === true) {
      return skinnedBoundsInto(object, geometry, target);
    }
    return batchedBoundsInto(object, target);
  }
  if (
    (reuseCached || geometry.attributes == null) &&
    geometry.boundingBox != null
  ) {
    return target.copy(geometry.boundingBox);
  }
  return geometryBoundsInto(geometry, target);
}

/** InstancedMesh.computeBoundingBox, into `target`. */
function instancedBoundsInto(
  object: BoundsObject,
  geometry: BoundsGeometry,
  target: Box3,
): Box3 {
  // three reuses the geometry's box when there is one.
  const local =
    geometry.boundingBox ?? geometryBoundsInto(geometry, scratchGeometryBox);
  target.makeEmpty();
  const count = object.count ?? 0;
  for (let i = 0; i < count; i++) {
    object.getMatrixAt!(i, scratchMatrix);
    target.union(scratchBox.copy(local).applyMatrix4(scratchMatrix));
  }
  return target;
}

/** SkinnedMesh.computeBoundingBox (bone- and morph-transformed positions), into `target`. */
function skinnedBoundsInto(
  object: BoundsObject,
  geometry: BoundsGeometry,
  target: Box3,
): Box3 {
  target.makeEmpty();
  const position = geometry.attributes?.position;
  if (position == null || typeof object.getVertexPosition !== 'function') {
    return target;
  }
  for (let i = 0; i < position.count; i++) {
    object.getVertexPosition(i, scratchVector);
    target.expandByPoint(scratchVector);
  }
  return target;
}

/**
 * BatchedMesh.computeBoundingBox, into `target`. It caches per-geometry boxes
 * in private bookkeeping, so this saves and restores those and the mesh's own
 * box around the call.
 */
function batchedBoundsInto(object: BoundsObject, target: Box3): Box3 {
  if (typeof object.computeBoundingBox !== 'function') {
    return target.makeEmpty();
  }
  const infos = (
    object as unknown as {
      _geometryInfo?: Array<{ boundingBox: Box3 | null }>;
    }
  )._geometryInfo;
  const savedInfoBoxes = infos?.map((info) => info.boundingBox);
  const savedBox = object.boundingBox ?? null;
  // A fresh box, so the call can't write into the app's.
  object.boundingBox = new Box3();
  try {
    object.computeBoundingBox();
    return target.copy(object.boundingBox);
  } finally {
    object.boundingBox = savedBox;
    infos?.forEach((info, index) => {
      info.boundingBox = savedInfoBoxes![index];
    });
  }
}

/**
 * Runs `read` and puts every `matrix`, `matrixWorld` and `matrixWorldNeedsUpdate` under `root` back as it was.
 * Read tools measure with `updateWorldMatrix`, which also writes those caches; UIKit, for one, leaves an element's
 * `matrixWorld` stale until a pointer casts against it. A read that refreshed them would change app state, though reads
 * are not part of the run (they aren't journaled): the agent-time digest hashes every `matrixWorld`.
 */
export function preservingMatrices<T>(
  root: Object3D | undefined,
  read: () => T,
): T {
  if (typeof root?.traverse !== 'function') {
    return read();
  }
  const saved: Array<{
    object: Object3D;
    matrix: number[];
    matrixWorld: number[];
    needsUpdate: boolean;
  }> = [];
  root.traverse((object) => {
    saved.push({
      object,
      matrix: object.matrix.elements.slice(),
      matrixWorld: object.matrixWorld.elements.slice(),
      needsUpdate: object.matrixWorldNeedsUpdate,
    });
  });
  try {
    return read();
  } finally {
    for (const entry of saved) {
      entry.object.matrix.fromArray(entry.matrix);
      entry.object.matrixWorld.fromArray(entry.matrixWorld);
      entry.object.matrixWorldNeedsUpdate = entry.needsUpdate;
    }
  }
}
