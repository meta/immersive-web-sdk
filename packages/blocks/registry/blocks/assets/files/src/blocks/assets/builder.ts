/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * B: a framed view on the props `P` builder. Parts add geometry through a B,
 * and the caller places a part by handing it `b.at({ p, r, s })`. Frames
 * compose, every frame of one builder merges into the same per-material
 * meshes (few draw calls), and `part(name)` starts a named pivot group.
 */

import {
  BufferAttribute,
  type BufferGeometry,
  Euler,
  Matrix4,
  type Mesh,
  type MeshStandardMaterial,
  Quaternion,
  Vector3,
} from '@iwsdk/core';
import { P, type Tf, tfMatrix, type V3 } from './core.js';
import { type Look, M } from './look.js';

const _p = new Vector3();
const _q = new Quaternion();
const _s = new Vector3();
const _e = new Euler();

function toTf(m: Matrix4): Tf {
  m.decompose(_p, _q, _s);
  _e.setFromQuaternion(_q);
  return { p: [_p.x, _p.y, _p.z], r: [_e.x, _e.y, _e.z], s: [_s.x, _s.y, _s.z] };
}

export class B {
  /** The underlying props builder (one merge bucket per named part). */
  readonly p: P;
  private readonly frame: Matrix4 | null;

  constructor(p: P = new P(), frame: Matrix4 | null = null) {
    this.p = p;
    this.frame = frame;
  }

  /** A child frame placed by `t` (composes with this one). Same merge bucket, no extra draw calls. */
  at(t: Tf): B {
    const m = tfMatrix(t).clone();
    return new B(this.p, this.frame ? this.frame.clone().multiply(m) : m);
  }

  /** Add geometry (baked by `t`, then by the frame). */
  add(geo: BufferGeometry, look: Look, t?: Tf): this {
    if (t) geo.applyMatrix4(tfMatrix(t));
    if (this.frame) geo.applyMatrix4(this.frame);
    this.p.add(geo, M(look));
    return this;
  }

  /** A named pivot group (lid, door, trigger, wheel, limb). Its origin is the pivot. */
  part(name: string, t: Tf = {}): B {
    const m = tfMatrix(t).clone();
    const full = this.frame ? this.frame.clone().multiply(m) : m;
    return new B(this.p.sub(name, toTf(full)));
  }

  /**
   * A named empty (anchor). Orientation convention: +Z is the anchor's "out"
   * direction (spout pour, aim, label normal); for grips +Y runs along the
   * handle towards the business end and +Z faces forward (see holdOptions).
   */
  mark(name: string, pos: V3 = [0, 0, 0], rot?: V3): this {
    if (!this.frame) {
      this.p.mark(name, pos, rot);
      return this;
    }
    const t = toTf(this.frame.clone().multiply(tfMatrix({ p: pos, r: rot }).clone()));
    this.p.mark(name, t.p!, t.r);
    return this;
  }

  /** A collision box that moves with this part (see P.collider); `pos` / `rot` are in this frame. */
  collider(size: V3, pos: V3 = [0, 0, 0], rot?: V3): this {
    if (!this.frame) {
      this.p.collider(size, pos, rot);
      return this;
    }
    const t = toTf(this.frame.clone().multiply(tfMatrix({ p: pos, r: rot }).clone()));
    this.p.collider(size, t.p!, t.r);
    return this;
  }

  /** A standalone named mesh (keeps UVs; for labels, screens, liquids). */
  mesh(name: string, geo: BufferGeometry, look: Look, t?: Tf): Mesh {
    const m = tfMatrix(t ?? {}).clone();
    const full = this.frame ? this.frame.clone().multiply(m) : m;
    const mat = M(look) as MeshStandardMaterial;
    // look materials multiply vertex colours: give plain geometry a white colour attribute
    if (mat.vertexColors && !geo.getAttribute('color')) {
      geo.setAttribute('color', new BufferAttribute(new Float32Array(geo.getAttribute('position').count * 3).fill(1), 3));
    }
    return this.p.mesh(name, geo, mat, toTf(full));
  }

  /** Transform a local point by this frame (to compute anchors in asset space). */
  point(v: V3): V3 {
    _p.set(v[0], v[1], v[2]);
    if (this.frame) _p.applyMatrix4(this.frame);
    return [_p.x, _p.y, _p.z];
  }
}

/** Euler angles that turn +Z towards `dir` (and +Y towards `up` as far as possible). */
export function aim(dir: V3, up: V3 = [0, 1, 0]): V3 {
  const z = new Vector3(...dir).normalize();
  let u = new Vector3(...up);
  if (Math.abs(u.clone().normalize().dot(z)) > 0.999) u = Math.abs(z.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(0, 0, -1);
  const x = new Vector3().crossVectors(u, z).normalize();
  const y = new Vector3().crossVectors(z, x);
  const m = new Matrix4().makeBasis(x, y, z);
  _e.setFromRotationMatrix(m);
  return [_e.x, _e.y, _e.z];
}

/** Euler angles for a grip anchor: +Y along the handle (`along`), +Z facing `forward`. */
export function gripRot(along: V3, forward: V3): V3 {
  const y = new Vector3(...along).normalize();
  const f = new Vector3(...forward);
  const z = f.sub(y.clone().multiplyScalar(f.dot(y))).normalize();
  const x = new Vector3().crossVectors(y, z);
  const m = new Matrix4().makeBasis(x, y, z);
  _e.setFromRotationMatrix(m);
  return [_e.x, _e.y, _e.z];
}

/** Euler angles of the rotation whose columns are the images of X, Y and Z (to place canonical parts). */
export function basis(x: V3, y: V3, z: V3): V3 {
  _e.setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(...x), new Vector3(...y), new Vector3(...z)));
  return [_e.x, _e.y, _e.z];
}

export type StateValue = number | boolean | string;

/** What every asset builder receives. */
export interface BuildCtx {
  /** Root builder (asset space: metres, y = 0 base, +Z front). */
  b: B;
  id: string;
  variant: string;
  seed: number;
  /** Seeded random in [0, 1). */
  rnd: () => number;
  /**
   * Material for a colour slot (honours makeAsset({ slots, color })) or any Look.
   * `fallback` replaces the slot's default when the caller did not override it
   * (variants that change a slot's colour: c.m('glaze', 'ceramic.celadon')).
   */
  m(slotOrLook: Look, fallback?: Look): MeshStandardMaterial;
  /** The Look of a slot: the caller's override or the default token. */
  slot(name: string): Look;
  /** True when the caller recoloured this slot. */
  overridden(name: string): boolean;
  /** Asset-specific parameter from makeAsset({ params }). */
  param<T>(key: string, fallback: T): T;
  /** Initial value of a declared state. */
  state<T extends StateValue>(key: string): T;
}
