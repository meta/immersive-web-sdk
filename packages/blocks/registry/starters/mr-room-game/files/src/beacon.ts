/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  RingGeometry,
  SphereGeometry,
} from '@iwsdk/core';

export const BEACON_COLOR = 0x5ce1ff;

/** Procedural beacon: a floor ring, a stem and a floating crystal (origin on the floor). */
export function createBeacon(): Group {
  const group = new Group();
  group.name = 'spawn-beacon';
  const glow = new MeshBasicMaterial({ color: BEACON_COLOR, transparent: true, opacity: 0.85, side: DoubleSide });
  const ring = new Mesh(new RingGeometry(0.15, 0.21, 48), glow);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.006;
  group.add(ring);
  const pad = new Mesh(
    new CircleGeometry(0.15, 40),
    new MeshBasicMaterial({ color: BEACON_COLOR, transparent: true, opacity: 0.18, depthWrite: false }),
  );
  pad.rotation.x = -Math.PI / 2;
  pad.position.y = 0.004;
  group.add(pad);
  const stem = new Mesh(
    new CylinderGeometry(0.01, 0.014, 0.86, 10),
    new MeshStandardMaterial({ color: 0xdfe6ee, roughness: 0.4, metalness: 0.3 }),
  );
  stem.position.y = 0.43;
  group.add(stem);
  const crystal = new Mesh(
    new OctahedronGeometry(0.08),
    new MeshStandardMaterial({
      color: BEACON_COLOR,
      emissive: new Color(BEACON_COLOR),
      emissiveIntensity: 0.6,
      roughness: 0.25,
    }),
  );
  crystal.name = 'beacon-crystal';
  crystal.position.y = 0.96;
  crystal.scale.set(1, 1.4, 1);
  group.add(crystal);
  // A larger invisible handle so a ray or pinch finds the beacon easily.
  // material.visible = false hides it but keeps it raycastable.
  const handleMaterial = new MeshBasicMaterial();
  handleMaterial.visible = false;
  const handle = new Mesh(new SphereGeometry(0.16, 12, 8), handleMaterial);
  handle.position.y = 0.92;
  group.add(handle);
  return group;
}
