/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { describe, expect, it, vi } from 'vitest';
import { centerXRCamera } from '../../src/init/center-xr-camera.js';
import {
  ArrayCamera,
  Group,
  Object3D,
  PerspectiveCamera,
  Vector3,
} from '../../src/runtime/index.js';

// The runtime barrel reaches xr-input's cursor-visual.ts, which draws at load.
vi.hoisted(() => {
  const context = new Proxy({}, { get: () => () => {}, set: () => true });
  (globalThis as any).document = {
    createElement: () => ({ getContext: () => context, height: 0, width: 0 }),
  };
});

const IPD = 0.064;
const NEAR = 0.1;
const FAR = 100;

/** An eye with the wider view on its outer side, as in a headset. */
function eye(side: -1 | 1): PerspectiveCamera {
  const camera = new PerspectiveCamera();
  const [outer, inner] = [1.4 * NEAR, 1 * NEAR];
  const [left, right] = side < 0 ? [-outer, inner] : [-inner, outer];
  camera.projectionMatrix.makePerspective(
    left,
    right,
    1.2 * NEAR,
    -1.1 * NEAR,
    NEAR,
    FAR,
  );
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  camera.position.set((side * IPD) / 2, 0, 0);
  return camera;
}

/** A session whose update puts the app's camera at the left eye, like r187. */
function session(eyes: PerspectiveCamera[]) {
  const player = new Group();
  player.position.set(3, 0, -2);
  player.rotation.y = 0.7;
  const head = new Group();
  head.position.set(0.1, 1.6, 0.2);
  head.rotation.set(0.3, -0.4, 0.1);
  player.add(head.add(...eyes));
  const camera = new PerspectiveCamera();
  player.add(camera);
  player.updateMatrixWorld(true);
  const xr = {
    getCamera: () => new ArrayCamera(eyes),
    isPresenting: true,
    updateCamera(app: PerspectiveCamera) {
      app.matrix
        .copy(player.matrixWorld)
        .invert()
        .multiply(eyes[0].matrixWorld)
        .decompose(app.position, app.quaternion, app.scale);
      app.updateMatrixWorld(true);
      app.projectionMatrix.copy(eyes[0].projectionMatrix);
    },
  };
  return { camera, head, xr };
}

describe('centerXRCamera', () => {
  it('puts the camera and its children in the middle of the head', () => {
    const { camera, head, xr } = session([eye(-1), eye(1)]);
    const hud = new Object3D();
    hud.position.z = -1;
    camera.add(hud);
    centerXRCamera(xr as never);
    xr.updateCamera(camera);

    // Seen from the head: centered, and behind the eyes.
    const inHead = head.worldToLocal(camera.getWorldPosition(new Vector3()));
    expect(inHead.x).toBeCloseTo(0, 6);
    expect(inHead.y).toBeCloseTo(0, 6);
    expect(inHead.z).toBeCloseTo(IPD / (1.4 + 1.4), 6);
    const hudInHead = head.worldToLocal(hud.getWorldPosition(new Vector3()));
    expect(hudInHead.x).toBeCloseTo(0, 6);
    expect(hudInHead.z).toBeCloseTo(inHead.z - 1, 6);
  });

  it('has a projection that covers the view of both eyes', () => {
    const eyes = [eye(-1), eye(1)];
    const { camera, xr } = session(eyes);
    centerXRCamera(xr as never);
    xr.updateCamera(camera);

    const extent = new Vector3();
    for (const view of eyes) {
      for (const [x, y, z] of [
        [-1, -1, -1],
        [1, 1, -1],
        [-1, 1, 0.999],
        [1, -1, 0.999],
      ]) {
        const corner = new Vector3(x, y, z)
          .applyMatrix4(view.projectionMatrixInverse)
          .applyMatrix4(view.matrixWorld)
          .applyMatrix4(camera.matrixWorldInverse)
          .applyMatrix4(camera.projectionMatrix);
        extent.max(
          new Vector3(Math.abs(corner.x), Math.abs(corner.y), corner.z),
        );
      }
    }
    expect(extent.x).toBeLessThan(1.0001);
    expect(extent.x).toBeGreaterThan(0.99);
    expect(extent.y).toBeLessThan(1.05);
  });

  it('changes nothing with one view', () => {
    const { camera, xr } = session([eye(-1)]);
    xr.updateCamera(camera);
    const before = camera.matrixWorld.toArray();
    centerXRCamera(xr as never);
    xr.updateCamera(camera);
    expect(camera.matrixWorld.toArray()).toEqual(before);
  });
});
