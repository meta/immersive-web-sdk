/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  MathUtils,
  Matrix4,
  Quaternion,
  Vector3,
  type PerspectiveCamera,
  type WebGLRenderer,
} from '../runtime/index.js';

const position = new Vector3();
const rightEye = new Vector3();
const offset = new Vector3();
const scale = new Vector3();
const quaternion = new Quaternion();
const matrix = new Matrix4();

/**
 * Keeps the app's camera in the middle of the head in XR, a little behind the
 * eyes, with a projection that covers both of them.
 *
 * three.js did this up to r185. Since r187 it puts the app's camera at the left
 * eye, which moves everything an app adds to its camera about 3 cm to the left.
 * Only the app's camera changes here: three.js draws with its own eye cameras.
 */
export function centerXRCamera(xr: WebGLRenderer['xr']): void {
  const updateCamera = xr.updateCamera;
  xr.updateCamera = (camera: PerspectiveCamera) => {
    updateCamera.call(xr, camera);
    const [left, right] = xr.getCamera().cameras;
    if (!xr.isPresenting || !right) {
      return; // One view, such as AR on a phone.
    }

    // The slopes of the outer planes of both views, and the point behind the
    // eyes where those planes meet.
    const l = left.projectionMatrix.elements;
    const r = right.projectionMatrix.elements;
    const slopeLeft = (l[8] - 1) / l[0];
    const slopeRight = (r[8] + 1) / r[0];
    left.matrixWorld.decompose(position, quaternion, scale);
    const ipd = position.distanceTo(
      rightEye.setFromMatrixPosition(right.matrixWorld),
    );
    const back = ipd / (slopeRight - slopeLeft);
    const across = -slopeLeft * back;
    position.add(offset.set(across, 0, back).applyQuaternion(quaternion));

    matrix.compose(position, quaternion, scale);
    if (camera.parent) {
      camera.matrix.copy(camera.parent.matrixWorld).invert().multiply(matrix);
    } else {
      camera.matrix.copy(matrix);
    }
    camera.matrix.decompose(camera.position, camera.quaternion, camera.scale);
    camera.updateMatrixWorld(true);

    // With an infinite far plane, the left eye's projection stays.
    if (l[10] !== -1) {
      const near = l[14] / (l[10] - 1);
      const far = l[14] / (l[10] + 1);
      const height = (far / (far + back)) * (near + back);
      camera.projectionMatrix.makePerspective(
        near * slopeLeft - across,
        near * slopeRight + ipd - across,
        ((l[9] + 1) / l[5]) * height,
        ((l[9] - 1) / l[5]) * height,
        near + back,
        far + back,
      );
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      camera.fov =
        2 *
        MathUtils.RAD2DEG *
        Math.atan(1 / camera.projectionMatrix.elements[5]);
    }
  };
}
