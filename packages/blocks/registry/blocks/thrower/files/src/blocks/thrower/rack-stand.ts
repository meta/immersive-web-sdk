/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial } from '@iwsdk/core';

/**
 * Default rack stand that `iwsdk-blocks add thrower` places when the level has
 * no `ball_rack` yet: a 0.8 x 0.35 m shelf with its top at 0.85 m (origin at
 * the floor). The matching collider and `ball_rack` node come from block.json.
 */
export function createRackStand(): Group {
  const g = new Group();
  const wood = new MeshStandardMaterial({ color: 0x8a5a36, roughness: 0.8 });
  const metal = new MeshStandardMaterial({ color: 0x3a3f47, roughness: 0.5, metalness: 0.6 });
  const top = new Mesh(new BoxGeometry(0.8, 0.04, 0.35), wood);
  top.position.y = 0.83;
  g.add(top);
  const lip = new Mesh(new BoxGeometry(0.8, 0.04, 0.02), wood);
  lip.position.set(0, 0.87, 0.165);
  g.add(lip);
  for (const x of [-0.34, 0.34]) {
    const leg = new Mesh(new CylinderGeometry(0.02, 0.02, 0.81, 10), metal);
    leg.position.set(x, 0.405, 0);
    g.add(leg);
  }
  const foot = new Mesh(new BoxGeometry(0.76, 0.02, 0.3), metal);
  foot.position.y = 0.01;
  g.add(foot);
  for (const m of g.children) m.castShadow = m.receiveShadow = true;
  return g;
}
