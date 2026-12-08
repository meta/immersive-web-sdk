/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Test stand-in for '@iwsdk/core' when block sources are bundled for Node (tests/helpers/blocks-runtime.mjs):
// every three.js export (IWSDK re-exports super-three) plus small ECS / physics stand-ins with the same names.
export * from 'three';

const component = (name) => ({ name, toString: () => name });
export const DomeGradient = component('DomeGradient');
export const IBLGradient = component('IBLGradient');
export const LocomotionEnvironment = component('LocomotionEnvironment');
export const PhysicsBody = component('PhysicsBody');
export const PhysicsManipulation = component('PhysicsManipulation');
export const PhysicsShape = component('PhysicsShape');
export const PhysicsShapeType = { Sphere: 'Sphere', Box: 'Box', Cylinder: 'Cylinder', Capsules: 'Capsules', ConvexHull: 'ConvexHull', TriMesh: 'TriMesh', Auto: 'Auto' };
export const PhysicsState = { Static: 'STATIC', Dynamic: 'DYNAMIC', Kinematic: 'KINEMATIC' };
export class LocomotionSystem {}
export const PokeInteractable = component('PokeInteractable');
export const RayInteractable = component('RayInteractable');
export const Grabbed = component('Grabbed');
export const Pressed = component('Pressed');
export const Types = { Float32: 'Float32', Int32: 'Int32', Boolean: 'Boolean', String: 'String', Vec3: 'Vec3', Entity: 'Entity', Object: 'Object' };
/** The schema rides along so a fake world can fill in field defaults (tests/kit95-projectiles.test.mjs). */
export function createComponent(name, schema = {}) {
  return { ...component(name), schema };
}
/**
 * createSystem(queries, schema) -> a base class; the fake world sets `world` and calls init()/update(). The query and
 * config definitions ride along as statics so a fake world can build `queries` and `config`.
 */
export function createSystem(queries = {}, schema = {}) {
  return class {
    static queryDefs = queries;
    static configSchema = schema;
    constructor() {
      this.queries = {};
      this.cleanupFuncs = [];
      this.config = {};
    }
  };
}
/** UIKit panels need a browser: tests that import the panel block only use its pure helpers (placement maths). */
export async function loadUIKitMLAsset() {
  throw new Error('loadUIKitMLAsset is not available in Node tests');
}
