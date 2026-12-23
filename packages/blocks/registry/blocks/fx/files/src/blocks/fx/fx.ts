/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Visual juice in one call: sparks, confetti, splashes, smoke, ripples,
 * floating text, continuous streams (hose spray, fan wind, fountains), and
 * object effects (glow, flash, shake, trail, highlight).
 *
 * Register `FxSystem` once, then call the functions from anywhere. Everything
 * is pooled: particles live in two shared instanced meshes, text sprites,
 * rings and trails are reused, so calling these every frame is fine.
 */

import {
  AdditiveBlending,
  BackSide,
  Blending,
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  ColorRepresentation,
  createSystem,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Material,
  Mesh,
  MeshBasicMaterial,
  NormalBlending,
  Object3D,
  Quaternion,
  Ray,
  RingGeometry,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
  Vector3,
} from '@iwsdk/core';
import { playCue } from '../kit/sfx.js';
import { createTextSprite, setSpriteText, type TextSpriteOptions } from '../kit/text-sprite.js';

// ---------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------

export interface FxOptions {
  /** Play synthesized cues (celebrate). */
  sound: boolean;
  /** Global multiplier on particle counts (lower on slow devices). */
  density: number;
  /** Effect time scale: 0.2 = slow motion for a big moment, 1 = normal. */
  timeScale: number;
}

const options: FxOptions = { sound: true, density: 1, timeScale: 1 };

export function configureFx(next: Partial<FxOptions>): void {
  Object.assign(options, next);
}

type Vec3Like = { x: number; y: number; z: number };

export interface BurstOptions {
  color?: ColorRepresentation;
  count?: number;
  /** Initial speed, m/s. */
  speed?: number;
  /** Particle radius, meters. */
  size?: number;
  /** Vertical acceleration, m/s^2 (negative falls). */
  gravity?: number;
  /** Seconds. */
  life?: number;
}

export interface ConfettiOptions {
  colors?: ColorRepresentation[];
  count?: number;
  speed?: number;
}

export interface SplashOptions {
  color?: ColorRepresentation;
  count?: number;
  speed?: number;
  size?: number;
}

export interface SmokeOptions {
  color?: ColorRepresentation;
  count?: number;
  size?: number;
}

export interface RippleOptions {
  color?: ColorRepresentation;
  /** Final ring radius, meters. */
  radius?: number;
  duration?: number;
  /** Number of rings, staggered. */
  rings?: number;
}

export interface PopTextOptions {
  color?: string;
  /** Text height, meters. */
  size?: number;
  /** Seconds. */
  duration?: number;
  /** How far it rises, meters. */
  rise?: number;
}

export type StreamPreset = 'hose' | 'fountain' | 'sparks' | 'fan' | 'mist';

export interface StreamOptions {
  preset?: StreamPreset;
  color?: ColorRepresentation;
  /** Particles per second. */
  rate?: number;
  /** m/s along the emit direction. */
  speed?: number;
  /** Cone half-angle in degrees. */
  spread?: number;
  /** m/s^2 vertical. */
  gravity?: number;
  /** Max travel distance (meters); sets particle life to length / speed. */
  length?: number;
  /** Particle radius, meters. */
  size?: number;
  /** Streak length in seconds of motion (0 = round dots). */
  stretch?: number;
  opacity?: number;
  /** Emit direction in the emitter's local space. Default -Z (forward). */
  direction?: Vec3Like;
  /** Emit point offset in the emitter's local space. */
  offset?: Vec3Like;
  blend?: 'add' | 'normal';
  /** Air drag per second (0..5). */
  drag?: number;
  /** Start emitting immediately. Default true. */
  autoStart?: boolean;
}

export interface WindOptions {
  /** World direction the air moves. Default +X. */
  direction?: Vec3Like;
  speed?: number;
  rate?: number;
  color?: ColorRepresentation;
  opacity?: number;
  /** Streak length in seconds of motion. */
  stretch?: number;
  autoStart?: boolean;
}

export type TargetList = Object3D[] | (() => readonly Object3D[]);
export type StreamHitCallback = (target: Object3D, point: Vector3) => void;

export interface StreamHandle {
  start(): void;
  stop(): void;
  setRate(rate: number): void;
  readonly active: boolean;
  /** Live particle count for this emitter. */
  readonly particles: number;
  /** The emitter options; edit fields (color, speed, spread...) live. */
  readonly options: Required<Omit<StreamOptions, 'preset' | 'direction' | 'offset' | 'autoStart' | 'color'>> & {
    color: Color;
    direction: Vector3;
    offset: Vector3;
  };
  /**
   * Call `cb` for every particle that enters a target this frame (segment test
   * against the target's world bounding box, so fast spray does not tunnel).
   * The particle dies and leaves a tiny splash unless `keepParticles`.
   */
  onHit(targets: TargetList, cb: StreamHitCallback, hitOptions?: { keepParticles?: boolean; splash?: boolean }): () => void;
  /** Number of this stream's particles inside or crossing `target` this frame. */
  hits(target: Object3D): number;
  /** Stop and free the emitter (particles in flight finish). */
  dispose(): void;
}

export interface TrailHandle {
  stop(): void;
  setColor(color: ColorRepresentation): void;
}

// ---------------------------------------------------------------------------
// Particle pools
// ---------------------------------------------------------------------------

const SHAPE_DOT = 0;
const SHAPE_RECT = 1;
const SHAPE_RING = 2; // a bubble: bright rim, faint middle (processState boils)
const FADE_OUT = 0; // linear fade over life
const FADE_INOUT = 1; // sine in and out (streaks, wind)
const FADE_LATE = 2; // hold, fade the last 30% (confetti, text-like)

const VERT = /* glsl */ `
attribute vec3 iPos;
attribute vec3 iAxis;
attribute vec4 iColor;
attribute vec2 iSize;
varying vec4 vColor;
varying vec2 vCorner;
varying float vShape;
void main() {
  vec4 a = modelViewMatrix * vec4(iPos, 1.0);
  vec4 b = modelViewMatrix * vec4(iPos - iAxis, 1.0);
  vec2 d = a.xy - b.xy;
  float len = length(d);
  vec2 along = len > 1e-5 ? d / len : vec2(1.0, 0.0);
  vec2 perp = vec2(-along.y, along.x);
  vec3 center = (a.xyz + b.xyz) * 0.5;
  float s = iSize.x;
  vec3 p = center + vec3(along * position.x * (len * 0.5 + s) + perp * position.y * s, 0.0);
  gl_Position = projectionMatrix * vec4(p, 1.0);
  vColor = iColor;
  vCorner = position.xy;
  vShape = iSize.y;
}`;

const FRAG = /* glsl */ `
varying vec4 vColor;
varying vec2 vCorner;
varying float vShape;
void main() {
  float a;
  if (vShape > 1.5) {
    float r = length(vCorner);
    a = smoothstep(0.5, 0.72, r) * (1.0 - smoothstep(0.86, 1.0, r)) + 0.22 * (1.0 - smoothstep(0.0, 0.7, r));
  } else if (vShape > 0.5) {
    vec2 e = 1.0 - abs(vCorner);
    a = smoothstep(0.0, 0.15, min(e.x, e.y));
  } else {
    float r = length(vCorner);
    a = 1.0 - smoothstep(0.0, 1.0, r);
    a *= a;
  }
  if (a * vColor.a < 0.01) discard;
  gl_FragColor = vec4(vColor.rgb, vColor.a * a);
  #include <colorspace_fragment>
}`;

/** Shared fill-in record for spawning, so callers never allocate. */
export type FxSpawn = Spawn;
interface Spawn {
  px: number; py: number; pz: number;
  vx: number; vy: number; vz: number;
  r: number; g: number; b: number;
  alpha: number;
  life: number;
  size: number;
  sizeEnd: number;
  gravity: number;
  drag: number;
  stretch: number;
  shape: number;
  fade: number;
  stream: number;
}

const spawnSpec: Spawn = {
  px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, r: 1, g: 1, b: 1, alpha: 1, life: 1,
  size: 0.02, sizeEnd: 0.02, gravity: 0, drag: 0, stretch: 0, shape: SHAPE_DOT, fade: FADE_OUT, stream: 0,
};

function resetSpawn(): Spawn {
  const s = spawnSpec;
  s.alpha = 1; s.drag = 0; s.stretch = 0; s.shape = SHAPE_DOT; s.fade = FADE_OUT; s.stream = 0; s.gravity = 0;
  return s;
}

class ParticlePool {
  readonly mesh: Mesh;
  count = 0;
  readonly pos: Float32Array;
  readonly prev: Float32Array;
  readonly vel: Float32Array;
  readonly col: Float32Array; // r g b alpha
  readonly age: Float32Array;
  readonly life: Float32Array;
  readonly size: Float32Array; // start end
  readonly phys: Float32Array; // gravity drag stretch
  readonly kind: Float32Array; // shape fade spinPhase spinRate
  readonly stream: Int32Array;
  private readonly aPos: InstancedBufferAttribute;
  private readonly aAxis: InstancedBufferAttribute;
  private readonly aColor: InstancedBufferAttribute;
  private readonly aSize: InstancedBufferAttribute;
  private readonly geometry: InstancedBufferGeometry;

  constructor(readonly max: number, blending: Blending) {
    this.pos = new Float32Array(max * 3);
    this.prev = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.age = new Float32Array(max);
    this.life = new Float32Array(max);
    this.size = new Float32Array(max * 2);
    this.phys = new Float32Array(max * 3);
    this.kind = new Float32Array(max * 4);
    this.stream = new Int32Array(max);
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const make = (n: number) => {
      const attribute = new InstancedBufferAttribute(new Float32Array(max * n), n);
      attribute.setUsage(DynamicDrawUsage);
      return attribute;
    };
    this.aPos = make(3);
    this.aAxis = make(3);
    this.aColor = make(4);
    this.aSize = make(2);
    geometry.setAttribute('iPos', this.aPos);
    geometry.setAttribute('iAxis', this.aAxis);
    geometry.setAttribute('iColor', this.aColor);
    geometry.setAttribute('iSize', this.aSize);
    geometry.instanceCount = 0;
    this.geometry = geometry;
    const material = new ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending,
      toneMapped: false,
    });
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.raycast = () => {};
    this.mesh.renderOrder = blending === AdditiveBlending ? 6 : 5;
    this.mesh.name = 'fx-particles';
  }

  spawn(s: Spawn): number {
    let i: number;
    if (this.count < this.max) i = this.count++;
    else i = (Math.random() * this.max) | 0; // pool full: recycle a random slot
    const i3 = i * 3;
    this.pos[i3] = this.prev[i3] = s.px;
    this.pos[i3 + 1] = this.prev[i3 + 1] = s.py;
    this.pos[i3 + 2] = this.prev[i3 + 2] = s.pz;
    this.vel[i3] = s.vx;
    this.vel[i3 + 1] = s.vy;
    this.vel[i3 + 2] = s.vz;
    const i4 = i * 4;
    this.col[i4] = s.r;
    this.col[i4 + 1] = s.g;
    this.col[i4 + 2] = s.b;
    this.col[i4 + 3] = s.alpha;
    this.age[i] = 0;
    this.life[i] = s.life;
    this.size[i * 2] = s.size;
    this.size[i * 2 + 1] = s.sizeEnd;
    this.phys[i3] = s.gravity;
    this.phys[i3 + 1] = s.drag;
    this.phys[i3 + 2] = s.stretch;
    this.kind[i4] = s.shape;
    this.kind[i4 + 1] = s.fade;
    this.kind[i4 + 2] = Math.random() * Math.PI * 2;
    this.kind[i4 + 3] = 6 + Math.random() * 10;
    this.stream[i] = s.stream;
    return i;
  }

  kill(i: number): void {
    this.life[i] = 0;
  }

  private copySlot(from: number, to: number): void {
    const f3 = from * 3, t3 = to * 3, f4 = from * 4, t4 = to * 4;
    for (let k = 0; k < 3; k++) {
      this.pos[t3 + k] = this.pos[f3 + k];
      this.prev[t3 + k] = this.prev[f3 + k];
      this.vel[t3 + k] = this.vel[f3 + k];
      this.phys[t3 + k] = this.phys[f3 + k];
    }
    for (let k = 0; k < 4; k++) {
      this.col[t4 + k] = this.col[f4 + k];
      this.kind[t4 + k] = this.kind[f4 + k];
    }
    this.size[to * 2] = this.size[from * 2];
    this.size[to * 2 + 1] = this.size[from * 2 + 1];
    this.age[to] = this.age[from];
    this.life[to] = this.life[from];
    this.stream[to] = this.stream[from];
  }

  update(dt: number): void {
    const P = this.pos, V = this.vel, Q = this.prev;
    const ap = this.aPos.array as Float32Array;
    const ax = this.aAxis.array as Float32Array;
    const ac = this.aColor.array as Float32Array;
    const as = this.aSize.array as Float32Array;
    let i = 0;
    while (i < this.count) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) {
        this.count--;
        if (i !== this.count) this.copySlot(this.count, i);
        continue;
      }
      const i3 = i * 3, i4 = i * 4;
      const gravity = this.phys[i3], drag = this.phys[i3 + 1], stretch = this.phys[i3 + 2];
      V[i3 + 1] += gravity * dt;
      if (drag > 0) {
        const k = Math.max(0, 1 - drag * dt);
        V[i3] *= k;
        V[i3 + 1] *= k;
        V[i3 + 2] *= k;
      }
      Q[i3] = P[i3];
      Q[i3 + 1] = P[i3 + 1];
      Q[i3 + 2] = P[i3 + 2];
      P[i3] += V[i3] * dt;
      P[i3 + 1] += V[i3 + 1] * dt;
      P[i3 + 2] += V[i3 + 2] * dt;
      const t = this.age[i] / this.life[i];
      const fade = this.kind[i4 + 1];
      let alpha: number;
      if (fade === FADE_INOUT) alpha = Math.sin(Math.PI * t);
      else if (fade === FADE_LATE) alpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
      else alpha = 1 - t;
      const size = this.size[i * 2] + (this.size[i * 2 + 1] - this.size[i * 2]) * t;
      ap[i3] = P[i3];
      ap[i3 + 1] = P[i3 + 1];
      ap[i3 + 2] = P[i3 + 2];
      const shape = this.kind[i4];
      if (shape === SHAPE_RECT) {
        // Confetti: a flat rectangle that flutters (spins) as it falls.
        const phase = this.kind[i4 + 2] + this.age[i] * this.kind[i4 + 3];
        ax[i3] = Math.cos(phase) * size * 1.4;
        ax[i3 + 1] = Math.sin(phase * 0.7) * size * 1.4;
        ax[i3 + 2] = Math.sin(phase) * size * 1.4;
      } else {
        ax[i3] = V[i3] * stretch;
        ax[i3 + 1] = V[i3 + 1] * stretch;
        ax[i3 + 2] = V[i3 + 2] * stretch;
      }
      ac[i4] = this.col[i4];
      ac[i4 + 1] = this.col[i4 + 1];
      ac[i4 + 2] = this.col[i4 + 2];
      ac[i4 + 3] = this.col[i4 + 3] * alpha;
      as[i * 2] = size;
      as[i * 2 + 1] = shape;
      i++;
    }
    this.geometry.instanceCount = this.count;
    if (this.count > 0) {
      for (const attribute of [this.aPos, this.aAxis, this.aColor, this.aSize]) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, this.count * attribute.itemSize);
        attribute.needsUpdate = true;
      }
    }
  }

  countStream(id: number): number {
    let n = 0;
    for (let i = 0; i < this.count; i++) if (this.stream[i] === id) n++;
    return n;
  }
}

// ---------------------------------------------------------------------------
// Module state (driven by whichever FxSystem is registered)
// ---------------------------------------------------------------------------

let system: FxSystem | null = null;
let warned = false;

/** Per-frame callbacks of sibling fx modules (process.ts), run by FxSystem before the particles move. */
type FxTicker = (dt: number, fx: FxSystem) => void;
const tickers = new Set<FxTicker>();
const failedTickers = new WeakSet<FxTicker>();

/**
 * @internal For sibling fx modules (process.ts): run `fn` every FxSystem frame with the effect delta (seconds,
 * timeScale applied). Returns the unsubscribe function.
 */
export function addFxTicker(fn: FxTicker): () => void {
  tickers.add(fn);
  return () => {
    tickers.delete(fn);
  };
}

/**
 * @internal Particle access for sibling fx modules: fill the record from `spec()`, then `spawn()` it into the shared
 * pools (no extra draw calls, no allocation).
 */
export const fxParticles = {
  SHAPE_DOT,
  SHAPE_RECT,
  SHAPE_RING,
  FADE_OUT,
  FADE_INOUT,
  FADE_LATE,
  /** Reset and return the shared spawn record. */
  spec: (): FxSpawn => resetSpawn(),
  /** Spawn into the alpha-blended pool (or the additive one). False while no FxSystem runs. */
  spawn(s: FxSpawn, additive = false): boolean {
    if (!system) return false;
    (additive ? system.add : system.normal).spawn(s);
    return true;
  },
  /** fx.configure({ density }) multiplier. */
  density: (): number => options.density,
};

function sys(): FxSystem | null {
  if (!system && !warned) {
    warned = true;
    console.warn('[fx] FxSystem is not registered; call world.registerSystem(FxSystem) first.');
  }
  return system;
}

const tmpColor = new Color();
const tmpV = new Vector3();
const tmpV2 = new Vector3();
const tmpV3 = new Vector3();
const tmpQ = new Quaternion();
const tmpBox = new Box3();
const tmpRay = new Ray();
const Z_AXIS = new Vector3(0, 0, 1);
const UP = new Vector3(0, 1, 0);

function rand(a: number, b: number): number {
  return a + Math.random() * (b - a);
}

function setColor(s: Spawn, color: ColorRepresentation | Color | undefined, fallback: number): void {
  if (color instanceof Color) tmpColor.copy(color);
  else tmpColor.set(color ?? fallback);
  s.r = tmpColor.r;
  s.g = tmpColor.g;
  s.b = tmpColor.b;
}

/** Random unit vector inside a cone of half-angle `angle` (radians) around `axis`. */
function coneDirection(axis: Vector3, angle: number, out: Vector3): Vector3 {
  const cosA = Math.cos(angle);
  const z = cosA + Math.random() * (1 - cosA);
  const phi = Math.random() * Math.PI * 2;
  const r = Math.sqrt(Math.max(0, 1 - z * z));
  out.set(r * Math.cos(phi), r * Math.sin(phi), z);
  tmpQ.setFromUnitVectors(Z_AXIS, axis);
  return out.applyQuaternion(tmpQ);
}

function count(n: number): number {
  return Math.max(1, Math.round(n * options.density));
}

// ---------------------------------------------------------------------------
// One-shot effects
// ---------------------------------------------------------------------------

/** Sparks flying out from `pos`. */
export function burst(pos: Vec3Like, opts: BurstOptions = {}): void {
  const fx = sys();
  if (!fx) return;
  const n = count(opts.count ?? 28);
  const speed = opts.speed ?? 2.4;
  const size = opts.size ?? 0.02;
  const s = resetSpawn();
  setColor(s, opts.color, 0xffd23f);
  for (let i = 0; i < n; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const v = speed * rand(0.45, 1.15);
    s.px = pos.x; s.py = pos.y; s.pz = pos.z;
    s.vx = Math.sin(phi) * Math.cos(theta) * v;
    s.vy = Math.abs(Math.cos(phi)) * v * 0.9 + speed * 0.2;
    s.vz = Math.sin(phi) * Math.sin(theta) * v;
    s.life = rand(0.45, 0.85) * (opts.life ?? 1);
    s.size = size * rand(0.7, 1.3);
    s.sizeEnd = s.size * 0.4;
    s.gravity = opts.gravity ?? -4;
    s.drag = 1.2;
    s.stretch = 0.035;
    fx.normal.spawn(s); // alpha-blended: reads on bright and dark scenes
  }
  // A white-hot core so the burst reads at a distance.
  s.r = s.g = s.b = 1;
  for (let i = 0; i < Math.max(2, n >> 3); i++) {
    s.px = pos.x; s.py = pos.y; s.pz = pos.z;
    s.vx = rand(-0.3, 0.3); s.vy = rand(-0.3, 0.3); s.vz = rand(-0.3, 0.3);
    s.life = 0.16; s.size = size * 4; s.sizeEnd = size * 7; s.gravity = 0; s.drag = 0; s.stretch = 0;
    fx.add.spawn(s);
  }
}

const CONFETTI = [0xff4d6d, 0xffd23f, 0x3ddc97, 0x4cc9f0, 0x9b5de5, 0xff8c42];

/** Celebratory paper confetti popping up from `pos` and fluttering down. */
export function confetti(pos: Vec3Like, opts: ConfettiOptions = {}): void {
  const fx = sys();
  if (!fx) return;
  const colors = opts.colors && opts.colors.length > 0 ? opts.colors : CONFETTI;
  const n = count(opts.count ?? 90);
  const speed = opts.speed ?? 3.6;
  const s = resetSpawn();
  for (let i = 0; i < n; i++) {
    setColor(s, colors[i % colors.length], 0xffffff);
    coneDirection(UP, 0.6, tmpV);
    const v = speed * rand(0.55, 1.1);
    s.px = pos.x; s.py = pos.y; s.pz = pos.z;
    s.vx = tmpV.x * v; s.vy = tmpV.y * v; s.vz = tmpV.z * v;
    s.life = rand(1.8, 2.8);
    s.size = rand(0.012, 0.02);
    s.sizeEnd = s.size;
    s.gravity = -3.2;
    s.drag = 2.2;
    s.shape = SHAPE_RECT;
    s.fade = FADE_LATE;
    fx.normal.spawn(s);
  }
}

/** Water droplets thrown up from `pos` (hit a puddle, a ball lands in water). */
export function splash(pos: Vec3Like, opts: SplashOptions = {}): void {
  const fx = sys();
  if (!fx) return;
  const n = count(opts.count ?? 22);
  const speed = opts.speed ?? 1.8;
  const size = opts.size ?? 0.012;
  const s = resetSpawn();
  setColor(s, opts.color, 0x8fd8ff);
  for (let i = 0; i < n; i++) {
    coneDirection(UP, 1.0, tmpV);
    const v = speed * rand(0.5, 1.2);
    s.px = pos.x; s.py = pos.y; s.pz = pos.z;
    s.vx = tmpV.x * v; s.vy = tmpV.y * v; s.vz = tmpV.z * v;
    s.life = rand(0.4, 0.7);
    s.size = size * rand(0.7, 1.3);
    s.sizeEnd = s.size * 0.7;
    s.gravity = -9.8;
    s.stretch = 0.03;
    s.alpha = 0.9;
    s.fade = FADE_LATE;
    fx.normal.spawn(s);
  }
}

/** A soft puff of smoke rising from `pos`. */
export function smoke(pos: Vec3Like, opts: SmokeOptions = {}): void {
  const fx = sys();
  if (!fx) return;
  const n = count(opts.count ?? 14);
  const size = opts.size ?? 0.06;
  const s = resetSpawn();
  setColor(s, opts.color, 0x9a9a9a);
  for (let i = 0; i < n; i++) {
    s.px = pos.x + rand(-0.04, 0.04); s.py = pos.y + rand(-0.02, 0.04); s.pz = pos.z + rand(-0.04, 0.04);
    s.vx = rand(-0.15, 0.15); s.vy = rand(0.25, 0.6); s.vz = rand(-0.15, 0.15);
    s.life = rand(1.1, 1.8);
    s.size = size * rand(0.6, 1);
    s.sizeEnd = size * rand(2.5, 3.5);
    s.drag = 0.8;
    s.alpha = 0.45;
    fx.normal.spawn(s);
  }
}

/** An expanding ring on a surface (`normal` is the surface normal). */
export function ripple(pos: Vec3Like, normal: Vec3Like = UP, opts: RippleOptions = {}): void {
  const fx = sys();
  if (!fx) return;
  const rings = opts.rings ?? 2;
  for (let k = 0; k < rings; k++) {
    fx.addRipple(pos, normal, opts.color ?? 0xffffff, opts.radius ?? 0.3, opts.duration ?? 0.7, k * 0.16);
  }
}

/** Floating text that pops in, rises and fades (ASCII only; other characters are dropped). */
export function popText(pos: Vec3Like, text: string, opts: PopTextOptions = {}): void {
  sys()?.addText(pos, text, opts);
}

/** Confetti + sparks + a floating label + a cheer cue: the "you scored / won" call. */
export function celebrate(pos: Vec3Like, label = 'NICE!', color = '#ffd23f'): void {
  confetti(pos);
  burst(pos, { color, count: 36, speed: 3 });
  popText({ x: pos.x, y: pos.y + 0.15, z: pos.z }, label, { color, size: 0.16, duration: 1.6, rise: 0.45 });
  if (options.sound) {
    playCue('start', 0.9);
    playCue('score', 0.8);
  }
}

// ---------------------------------------------------------------------------
// Streams
// ---------------------------------------------------------------------------

const PRESETS: Record<StreamPreset, Partial<StreamOptions>> = {
  hose: { color: 0x4db2ff, rate: 200, speed: 6, spread: 4, gravity: -9.8, length: 4, size: 0.02, stretch: 0.045, opacity: 0.9, blend: 'normal' },
  fountain: { color: 0x7fd0ff, rate: 120, speed: 3.2, spread: 8, gravity: -9.8, length: 3, size: 0.014, stretch: 0.03, opacity: 0.85, blend: 'normal', direction: { x: 0, y: 1, z: 0 } },
  sparks: { color: 0xffb347, rate: 90, speed: 2.5, spread: 35, gravity: -6, length: 1.2, size: 0.01, stretch: 0.04, opacity: 1, blend: 'add', drag: 1 },
  fan: { color: 0xeaf6ff, rate: 50, speed: 2.5, spread: 12, gravity: 0, length: 2.5, size: 0.007, stretch: 0.12, opacity: 0.6, blend: 'normal' },
  mist: { color: 0xe6f6ff, rate: 60, speed: 1.2, spread: 25, gravity: 0.2, length: 1, size: 0.03, stretch: 0, opacity: 0.25, blend: 'normal', drag: 1.5 },
};

interface HitListener {
  targets: TargetList;
  cb: StreamHitCallback;
  keep: boolean;
  splash: boolean;
}

let nextStreamId = 1;
const streams = new Set<Stream>();

class Stream implements StreamHandle {
  readonly id = nextStreamId++;
  active = false;
  disposed = false;
  acc = 0;
  readonly listeners: HitListener[] = [];
  /** The controller ray of a ray-aimed held emitter, refreshed every emitted frame. */
  readonly aimRay = new Ray();
  aimValid = false;
  readonly frameHits = new Map<Object3D, number>();
  readonly options: StreamHandle['options'];
  /** Wind: spawn in a world region instead of at an emitter. */
  region: { center: Vector3; size: Vector3 } | Object3D | null = null;
  windDir = new Vector3(1, 0, 0);
  fade = FADE_OUT;

  constructor(readonly from: Object3D | null, opts: StreamOptions) {
    const preset = opts.preset ? PRESETS[opts.preset] : PRESETS.hose;
    const merged = { ...preset, ...opts };
    const d = merged.direction ?? { x: 0, y: 0, z: -1 };
    const o = merged.offset ?? { x: 0, y: 0, z: 0 };
    this.options = {
      color: new Color(merged.color ?? 0xffffff),
      rate: merged.rate ?? 100,
      speed: merged.speed ?? 4,
      spread: merged.spread ?? 5,
      gravity: merged.gravity ?? -9.8,
      length: merged.length ?? 3,
      size: merged.size ?? 0.012,
      stretch: merged.stretch ?? 0.02,
      opacity: merged.opacity ?? 0.9,
      blend: merged.blend ?? 'add',
      drag: merged.drag ?? 0,
      direction: new Vector3(d.x, d.y, d.z).normalize(),
      offset: new Vector3(o.x, o.y, o.z),
    };
    if (opts.preset === 'fan') this.fade = FADE_INOUT;
    streams.add(this);
    if (opts.autoStart !== false) this.start();
  }

  start(): void {
    if (!this.disposed) this.active = true;
  }
  stop(): void {
    this.active = false;
    this.acc = 0;
  }
  setRate(rate: number): void {
    this.options.rate = Math.max(0, rate);
  }
  get particles(): number {
    const fx = system;
    if (!fx) return 0;
    return (this.options.blend === 'add' ? fx.add : fx.normal).countStream(this.id);
  }
  onHit(targets: TargetList, cb: StreamHitCallback, hitOptions: { keepParticles?: boolean; splash?: boolean } = {}): () => void {
    const listener: HitListener = { targets, cb, keep: hitOptions.keepParticles ?? false, splash: hitOptions.splash ?? true };
    this.listeners.push(listener);
    return () => {
      const i = this.listeners.indexOf(listener);
      if (i >= 0) this.listeners.splice(i, 1);
    };
  }
  hits(target: Object3D): number {
    const known = this.frameHits.get(target);
    if (known !== undefined) return known;
    const fx = system;
    if (!fx) return 0;
    const pool = this.options.blend === 'add' ? fx.add : fx.normal;
    tmpBox.setFromObject(target).expandByScalar(this.options.size);
    let n = 0;
    for (let i = 0; i < pool.count; i++) {
      if (pool.stream[i] === this.id && segmentHitsBox(pool, i, tmpBox, tmpV)) n++;
    }
    return n;
  }
  dispose(): void {
    this.stop();
    this.disposed = true;
    streams.delete(this);
  }

  emit(fx: FxSystem, dt: number): void {
    if (!this.active || this.options.rate <= 0) return;
    if (this.from && !this.from.parent) return; // emitter not in the scene
    this.acc += this.options.rate * options.density * dt;
    let n = Math.floor(this.acc);
    if (n <= 0) return;
    this.acc -= n;
    n = Math.min(n, 400);
    const o = this.options;
    const pool = o.blend === 'add' ? fx.add : fx.normal;
    const s = resetSpawn();
    s.r = o.color.r; s.g = o.color.g; s.b = o.color.b;
    s.alpha = o.opacity;
    s.gravity = o.gravity;
    s.drag = o.drag;
    s.stretch = o.stretch;
    s.stream = this.id;
    s.fade = this.fade;
    if (this.region) {
      this.emitWind(pool, s, n);
      return;
    }
    const from = this.from!;
    from.updateWorldMatrix(true, false);
    const origin = tmpV2.copy(o.offset).applyMatrix4(from.matrixWorld);
    // A ray-aimed held tool (holdTool on a nozzle, hose, wand) sprays along its controller ray.
    let aimFrom: Object3D | null = from;
    while (aimFrom && !aimFrom.userData.iwsdkAimRay) aimFrom = aimFrom.parent;
    const aimRay = aimFrom ? (aimFrom.userData.iwsdkAimRay as () => Object3D | undefined)() : undefined;
    let axis: Vector3;
    if (aimRay) {
      axis = aimRay.getWorldDirection(tmpV3).negate().normalize();
      this.aimRay.set(origin, axis);
      this.aimValid = true;
    } else {
      this.aimValid = false;
      from.getWorldQuaternion(tmpQ);
      axis = tmpV3.copy(o.direction).applyQuaternion(tmpQ).normalize();
    }
    const spread = (o.spread * Math.PI) / 180;
    const life = o.length / Math.max(0.1, o.speed);
    for (let i = 0; i < n; i++) {
      coneDirection(axis, spread, tmpV);
      const v = o.speed * rand(0.9, 1.1);
      // Spread spawns over the frame so low frame rates do not clump the spray.
      const lead = Math.random() * dt;
      s.vx = tmpV.x * v; s.vy = tmpV.y * v + o.gravity * lead; s.vz = tmpV.z * v;
      s.px = origin.x + s.vx * lead; s.py = origin.y + s.vy * lead; s.pz = origin.z + s.vz * lead;
      s.life = life * rand(0.85, 1.1);
      s.size = o.size * rand(0.8, 1.2);
      s.sizeEnd = s.size * (o.gravity < 0 ? 1.3 : 1);
      pool.spawn(s);
    }
  }

  private emitWind(pool: ParticlePool, s: Spawn, n: number): void {
    const o = this.options;
    let center: Vector3, size: Vector3;
    if (this.region instanceof Object3D) {
      tmpBox.setFromObject(this.region);
      center = tmpBox.getCenter(tmpV2);
      size = tmpBox.getSize(tmpV3);
    } else {
      center = this.region!.center;
      size = this.region!.size;
    }
    const dir = this.windDir;
    const extent = Math.abs(size.x * dir.x) + Math.abs(size.y * dir.y) + Math.abs(size.z * dir.z);
    const life = extent / Math.max(0.1, o.speed);
    for (let i = 0; i < n; i++) {
      tmpV.set(rand(-0.5, 0.5) * size.x, rand(-0.5, 0.5) * size.y, rand(-0.5, 0.5) * size.z);
      tmpV.addScaledVector(dir, -tmpV.dot(dir) - extent * 0.5).add(center);
      const v = o.speed * rand(0.8, 1.2);
      s.px = tmpV.x; s.py = tmpV.y; s.pz = tmpV.z;
      s.vx = dir.x * v + rand(-0.08, 0.08); s.vy = dir.y * v + rand(-0.08, 0.08); s.vz = dir.z * v + rand(-0.08, 0.08);
      s.life = life * rand(0.8, 1.0);
      s.size = o.size * rand(0.7, 1.3);
      s.sizeEnd = s.size;
      pool.spawn(s);
    }
  }

  testHits(fx: FxSystem): void {
    this.frameHits.clear();
    if (this.listeners.length === 0) return;
    const pool = this.options.blend === 'add' ? fx.add : fx.normal;
    for (const listener of this.listeners) {
      const targets = typeof listener.targets === 'function' ? listener.targets() : listener.targets;
      for (const target of targets) {
        if (!target.parent || !target.visible) continue;
        tmpBox.setFromObject(target);
        if (tmpBox.isEmpty()) continue;
        tmpBox.expandByScalar(this.options.size);
        let hits = 0;
        for (let i = 0; i < pool.count; i++) {
          if (pool.stream[i] !== this.id || pool.life[i] <= 0) continue;
          if (!segmentHitsBox(pool, i, tmpBox, tmpV)) continue;
          hits++;
          if (!listener.keep) {
            pool.kill(i);
            if (listener.splash && Math.random() < 0.25) fx.droplet(tmpV, this.options.color);
          }
          try {
            listener.cb(target, tmpV);
          } catch (error) {
            console.error('[fx] stream hit callback failed', error);
          }
        }
        // A ray-aimed hose hits what the player points at: the drawn arc falls under gravity, and over a
        // couple of metres it would pass under a target the player is aiming straight at (round 5 firefighter).
        if (hits === 0 && this.active && this.aimValid) {
          const point = this.aimRay.intersectBox(tmpBox, tmpV);
          if (point && point.distanceTo(this.aimRay.origin) <= this.options.length) {
            hits = 1;
            try {
              listener.cb(target, point);
            } catch (error) {
              console.error('[fx] stream hit callback failed', error);
            }
          }
        }
        this.frameHits.set(target, (this.frameHits.get(target) ?? 0) + hits);
      }
    }
  }
}

/** Did particle `i` end inside `box` or cross it this frame? Writes the hit point to `out`. */
function segmentHitsBox(pool: ParticlePool, i: number, box: Box3, out: Vector3): boolean {
  const i3 = i * 3;
  out.set(pool.pos[i3], pool.pos[i3 + 1], pool.pos[i3 + 2]);
  const start = tmpV3.set(pool.prev[i3], pool.prev[i3 + 1], pool.prev[i3 + 2]);
  if (box.containsPoint(start)) {
    out.copy(start);
    return true;
  }
  const length = start.distanceTo(out);
  if (length < 1e-6) return box.containsPoint(out);
  tmpRay.origin.copy(start);
  tmpRay.direction.copy(out).sub(start).divideScalar(length);
  const hit = tmpRay.intersectBox(box, tmpV2);
  if (!hit || hit.distanceTo(start) > length) return false;
  out.copy(hit);
  return true;
}

/**
 * A continuous emitter attached to `from` (follows it), shooting along its
 * local -Z by default. Use a preset (`'hose'`, `'fountain'`, `'sparks'`,
 * `'fan'`, `'mist'`) and override what you need.
 */
export function stream(from: Object3D, opts: StreamOptions = {}): StreamHandle {
  return new Stream(from, opts);
}

/**
 * Faint white air streaks moving through a region: a fan, a wind tunnel, a
 * breeze. `region` is a world box or an Object3D whose bounds are used.
 */
export function wind(region: { center: Vec3Like; size: Vec3Like } | Object3D, opts: WindOptions = {}): StreamHandle {
  const handle = new Stream(null, {
    preset: 'fan',
    color: opts.color ?? 0xeaf6ff,
    rate: opts.rate ?? 60,
    speed: opts.speed ?? 2.2,
    opacity: opts.opacity ?? 0.6,
    stretch: opts.stretch ?? 0.14,
    gravity: 0,
    autoStart: opts.autoStart,
  });
  handle.region =
    region instanceof Object3D
      ? region
      : { center: new Vector3(region.center.x, region.center.y, region.center.z), size: new Vector3(region.size.x, region.size.y, region.size.z) };
  const d = opts.direction ?? { x: 1, y: 0, z: 0 };
  handle.windDir.set(d.x, d.y, d.z).normalize();
  return handle;
}

// ---------------------------------------------------------------------------
// Object effects: glow, flash, highlight, shake, trail
// ---------------------------------------------------------------------------

type EmissiveMaterial = Material & { emissive?: Color; emissiveIntensity?: number; color?: Color };

interface MatState {
  materials: EmissiveMaterial[];
  baseEmissive: Color[];
  baseIntensity: number[];
  baseColor: Color[];
  glow: boolean;
  glowColor: Color;
  glowIntensity: number;
  highlight: boolean;
  highlightColor: Color;
  flashColor: Color;
  flashTime: number;
  flashDuration: number;
  outline: Mesh | null;
}

const matStates = new WeakMap<Mesh, MatState>();
const flashing = new Set<Mesh>();
const mixColor = new Color();

function stateOf(mesh: Mesh): MatState | null {
  let state = matStates.get(mesh);
  if (state) return state;
  if (!mesh.material) return null;
  // Own the materials so shared ones (other copies of the prop) are untouched.
  const source = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const materials = source.map((m) => m.clone() as EmissiveMaterial);
  mesh.material = Array.isArray(mesh.material) ? materials : materials[0];
  state = {
    materials,
    baseEmissive: materials.map((m) => (m.emissive ? m.emissive.clone() : new Color(0))),
    baseIntensity: materials.map((m) => m.emissiveIntensity ?? 1),
    baseColor: materials.map((m) => (m.color ? m.color.clone() : new Color(1, 1, 1))),
    glow: false,
    glowColor: new Color(),
    glowIntensity: 1,
    highlight: false,
    highlightColor: new Color(0xffffff),
    flashColor: new Color(),
    flashTime: 0,
    flashDuration: 0,
    outline: null,
  };
  matStates.set(mesh, state);
  return state;
}

function applyState(state: MatState): void {
  const flashK = state.flashDuration > 0 ? Math.max(0, 1 - state.flashTime / state.flashDuration) : 0;
  for (let i = 0; i < state.materials.length; i++) {
    const m = state.materials[i];
    if (m.emissive) {
      mixColor.copy(state.baseEmissive[i]);
      let intensity = state.baseIntensity[i];
      if (state.glow) {
        mixColor.copy(state.glowColor);
        intensity = state.glowIntensity;
      }
      if (state.highlight) {
        mixColor.lerp(state.highlightColor, state.glow ? 0.3 : 1);
        intensity = Math.max(intensity, state.glow ? intensity : 0.35);
      }
      if (flashK > 0) {
        mixColor.lerp(state.flashColor, flashK);
        intensity = intensity + (2 - intensity) * flashK;
      }
      m.emissive.copy(mixColor);
      m.emissiveIntensity = intensity;
    } else if (m.color) {
      mixColor.copy(state.baseColor[i]);
      if (state.glow) mixColor.lerp(state.glowColor, Math.min(1, 0.5 * state.glowIntensity));
      if (state.highlight) mixColor.lerp(state.highlightColor, 0.25);
      if (flashK > 0) mixColor.lerp(state.flashColor, flashK);
      m.color.copy(mixColor);
    }
  }
}

function forEachMesh(obj: Object3D, fn: (mesh: Mesh) => void): void {
  obj.traverse((child) => {
    const mesh = child as Mesh;
    if (mesh.isMesh && !mesh.userData.fxOutline && mesh.material) fn(mesh);
  });
}

/** Make `obj` glow (emissive) or stop glowing. */
export function glow(obj: Object3D, on: boolean, opts: { color?: ColorRepresentation; intensity?: number } = {}): void {
  forEachMesh(obj, (mesh) => {
    const state = stateOf(mesh);
    if (!state) return;
    state.glow = on;
    if (on) {
      state.glowColor.set(opts.color ?? 0xffe680);
      state.glowIntensity = opts.intensity ?? 1;
    }
    applyState(state);
  });
}

/** A brief bright flash on `obj` (hit confirmation, damage). */
export function flash(obj: Object3D, opts: { color?: ColorRepresentation; duration?: number } = {}): void {
  forEachMesh(obj, (mesh) => {
    const state = stateOf(mesh);
    if (!state) return;
    state.flashColor.set(opts.color ?? 0xffffff);
    state.flashTime = 0;
    state.flashDuration = opts.duration ?? 0.2;
    flashing.add(mesh);
    applyState(state);
  });
}

const outlineMaterials = new Map<number, MeshBasicMaterial>();
function outlineMaterial(color: Color): MeshBasicMaterial {
  const key = color.getHex();
  let material = outlineMaterials.get(key);
  if (material) return material;
  material = new MeshBasicMaterial({ color, side: BackSide, transparent: true, opacity: 0.85, depthWrite: false });
  material.onBeforeCompile = (shader) => {
    // Push the back faces out along the normal by a constant view-space width.
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      mvPosition.xyz += normalize(normalMatrix * normal) * 0.007;
      gl_Position = projectionMatrix * mvPosition;`,
    );
  };
  outlineMaterials.set(key, material);
  return material;
}

/** Hover highlight: an outline shell plus a light emissive lift. */
export function highlight(obj: Object3D, on: boolean, opts: { color?: ColorRepresentation } = {}): void {
  const meshes: Mesh[] = [];
  forEachMesh(obj, (mesh) => meshes.push(mesh));
  for (const mesh of meshes) {
    const state = stateOf(mesh);
    if (!state) continue;
    state.highlight = on;
    if (opts.color !== undefined) state.highlightColor.set(opts.color);
    if (on && !state.outline) {
      state.outline = new Mesh(mesh.geometry, outlineMaterial(state.highlightColor));
      state.outline.userData.fxOutline = true;
      state.outline.raycast = () => {};
      mesh.add(state.outline);
    }
    if (state.outline) {
      state.outline.material = outlineMaterial(state.highlightColor);
      state.outline.visible = on;
    }
    applyState(state);
  }
}

interface Shake {
  obj: Object3D;
  amount: number;
  duration: number;
  time: number;
  offset: Vector3;
  lastSet: Vector3;
}
const shakes: Shake[] = [];
const freeShakes: Shake[] = [];

/** Shake `obj` around its position (amount in meters), decaying over `duration`. */
export function shake(obj: Object3D, opts: { amount?: number; duration?: number } = {}): void {
  let record = shakes.find((s) => s.obj === obj);
  if (!record) {
    record = freeShakes.pop() ?? { obj, amount: 0, duration: 0, time: 0, offset: new Vector3(), lastSet: new Vector3() };
    record.obj = obj;
    record.offset.set(0, 0, 0);
    record.lastSet.copy(obj.position);
    shakes.push(record);
  }
  record.amount = opts.amount ?? 0.02;
  record.duration = opts.duration ?? 0.3;
  record.time = 0;
}

function updateShakes(dt: number): void {
  for (let i = shakes.length - 1; i >= 0; i--) {
    const s = shakes[i];
    // If someone else moved the object since our last write, their value is the new base.
    if (s.obj.position.equals(s.lastSet)) s.obj.position.sub(s.offset);
    s.time += dt;
    const k = 1 - s.time / s.duration;
    if (k <= 0) {
      s.offset.set(0, 0, 0);
      shakes.splice(i, 1);
      freeShakes.push(s);
      continue;
    }
    const a = s.amount * k * k;
    s.offset.set(rand(-a, a), rand(-a, a), rand(-a, a));
    s.obj.position.add(s.offset);
    s.lastSet.copy(s.obj.position);
  }
}

const TRAIL_SAMPLES = 32;

class Trail implements TrailHandle {
  obj: Object3D | null = null;
  readonly color = new Color();
  seconds = 0.3;
  width = 0.05;
  stopped = false;
  opacity = 0.85;
  /** Clock time to stop sampling automatically (Infinity = until stop()). */
  stopAt = Infinity;
  readonly points = new Float32Array(TRAIL_SAMPLES * 3);
  readonly times = new Float32Array(TRAIL_SAMPLES);
  head = 0;
  size = 0;
  readonly mesh: Mesh;
  readonly positions: BufferAttribute;
  readonly colors: BufferAttribute;
  /** `offset` in obj local space (e.g. the bat tip); null = world position. */
  readonly offset = new Vector3();
  useOffset = false;

  constructor() {
    const geometry = new BufferGeometry();
    this.positions = new BufferAttribute(new Float32Array(TRAIL_SAMPLES * 2 * 3), 3);
    this.colors = new BufferAttribute(new Float32Array(TRAIL_SAMPLES * 2 * 4), 4);
    this.positions.setUsage(DynamicDrawUsage);
    this.colors.setUsage(DynamicDrawUsage);
    geometry.setAttribute('position', this.positions);
    geometry.setAttribute('color', this.colors);
    const index: number[] = [];
    for (let i = 0; i < TRAIL_SAMPLES - 1; i++) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    geometry.setIndex(index);
    this.mesh = new Mesh(
      geometry,
      // RGBA vertex colors with normal blending: an additive ribbon washes out to white in bright scenes.
      new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.raycast = () => {};
    this.mesh.renderOrder = 4;
    this.mesh.name = 'fx-trail';
  }

  stop(): void {
    this.stopped = true;
  }
  setColor(color: ColorRepresentation): void {
    this.color.set(color);
  }

  /** Returns false once fully faded (back to the pool). */
  update(time: number, camera: Vector3): boolean {
    if (this.obj && !this.obj.parent) this.stopped = true;
    if (time >= this.stopAt) this.stopped = true;
    if (!this.stopped && this.obj) {
      this.obj.updateWorldMatrix(true, false);
      if (this.useOffset) tmpV.copy(this.offset).applyMatrix4(this.obj.matrixWorld);
      else tmpV.setFromMatrixPosition(this.obj.matrixWorld);
      if (this.size > 0) {
        const h = this.head * 3;
        tmpV2.set(this.points[h], this.points[h + 1], this.points[h + 2]);
        // A jump of over a meter in one frame is a respawn: start a fresh ribbon.
        if (tmpV2.distanceToSquared(tmpV) > 1) this.size = 0;
      }
      this.head = (this.head + 1) % TRAIL_SAMPLES;
      this.points[this.head * 3] = tmpV.x;
      this.points[this.head * 3 + 1] = tmpV.y;
      this.points[this.head * 3 + 2] = tmpV.z;
      this.times[this.head] = time;
      this.size = Math.min(TRAIL_SAMPLES, this.size + 1);
    }
    // Drop samples older than the trail length.
    while (this.size > 0) {
      const tail = (this.head - this.size + 1 + TRAIL_SAMPLES) % TRAIL_SAMPLES;
      if (time - this.times[tail] <= this.seconds) break;
      this.size--;
    }
    const pos = this.positions.array as Float32Array;
    const col = this.colors.array as Float32Array;
    pos.fill(0);
    col.fill(0);
    const n = this.size;
    for (let k = 0; k < n; k++) {
      const idx = (this.head - k + TRAIL_SAMPLES) % TRAIL_SAMPLES;
      const prevIdx = (this.head - Math.max(0, k - 1) + TRAIL_SAMPLES) % TRAIL_SAMPLES;
      const nextIdx = (this.head - Math.min(n - 1, k + 1) + TRAIL_SAMPLES) % TRAIL_SAMPLES;
      const p = tmpV.set(this.points[idx * 3], this.points[idx * 3 + 1], this.points[idx * 3 + 2]);
      const tangent = tmpV2
        .set(this.points[prevIdx * 3], this.points[prevIdx * 3 + 1], this.points[prevIdx * 3 + 2])
        .sub(tmpV3.set(this.points[nextIdx * 3], this.points[nextIdx * 3 + 1], this.points[nextIdx * 3 + 2]));
      const toCam = tmpV3.copy(camera).sub(p);
      const side = tangent.cross(toCam);
      const len = side.length();
      if (len > 1e-6) side.divideScalar(len);
      else side.set(0, 1, 0);
      const age = Math.min(1, (time - this.times[idx]) / this.seconds);
      const fade = 1 - age;
      const half = this.width * 0.5 * fade;
      const o = k * 6;
      const oc = k * 8;
      pos[o] = p.x + side.x * half;
      pos[o + 1] = p.y + side.y * half;
      pos[o + 2] = p.z + side.z * half;
      pos[o + 3] = p.x - side.x * half;
      pos[o + 4] = p.y - side.y * half;
      pos[o + 5] = p.z - side.z * half;
      col[oc] = col[oc + 4] = this.color.r;
      col[oc + 1] = col[oc + 5] = this.color.g;
      col[oc + 2] = col[oc + 6] = this.color.b;
      col[oc + 3] = col[oc + 7] = this.opacity * fade * fade;
    }
    this.positions.needsUpdate = true;
    this.colors.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, Math.max(0, n - 1) * 6);
    return !(this.stopped && this.size <= 1);
  }
}

/**
 * A fading ribbon behind `obj` (thrown balls, swung bats). `length` is how
 * many seconds of motion the trail shows. Pass `offset` (obj local) to trail a
 * point such as a bat tip.
 */
export function trail(
  obj: Object3D,
  opts: {
    color?: ColorRepresentation;
    length?: number;
    width?: number;
    offset?: Vec3Like;
    opacity?: number;
    /** Stop by itself after this many seconds (thrown balls). Default: until stop(). */
    duration?: number;
  } = {},
): TrailHandle {
  const fx = sys();
  const t = fx?.takeTrail() ?? new Trail();
  t.obj = obj;
  t.color.set(opts.color ?? 0xffffff);
  t.seconds = opts.length ?? 0.3;
  t.width = opts.width ?? 0.05;
  t.useOffset = !!opts.offset;
  if (opts.offset) t.offset.set(opts.offset.x, opts.offset.y, opts.offset.z);
  t.opacity = opts.opacity ?? 0.85;
  t.stopAt = fx && opts.duration !== undefined ? fx.time + opts.duration : Infinity;
  t.stopped = !fx;
  t.size = 0;
  return t;
}

// ---------------------------------------------------------------------------
// System
// ---------------------------------------------------------------------------

interface RippleSlot {
  mesh: Mesh;
  age: number;
  delay: number;
  duration: number;
  radius: number;
  busy: boolean;
}

interface TextSlot {
  sprite: Sprite;
  opts: TextSpriteOptions;
  age: number;
  duration: number;
  rise: number;
  baseX: number;
  baseY: number;
  start: Vector3;
  busy: boolean;
}

const MAX_TEXT = 16;
const MAX_RIPPLES = 16;

/** Effects on screen and their clock. Kept outside the system, like the streams, so they go on after a reload. */
const live = {
  add: null as ParticlePool | null,
  normal: null as ParticlePool | null,
  ripples: [] as RippleSlot[],
  texts: [] as TextSlot[],
  trails: [] as Trail[],
  freeTrails: [] as Trail[],
  clock: 0,
};

/** Drives every fx call. Register once: `world.registerSystem(FxSystem)`. */
export class FxSystem extends createSystem({}) {
  add!: ParticlePool;
  normal!: ParticlePool;
  private readonly ripples = live.ripples;
  private readonly texts = live.texts;
  private readonly trails = live.trails;
  private readonly freeTrails = live.freeTrails;
  private ringGeometry!: BufferGeometry;
  /** @internal Effect clock (seconds, scaled by timeScale). */
  get time(): number {
    return live.clock;
  }
  private cameraPos = new Vector3();

  init(): void {
    this.add = live.add ??= new ParticlePool(3000, AdditiveBlending);
    this.normal = live.normal ??= new ParticlePool(2500, NormalBlending);
    this.ringGeometry = this.ripples[0]?.mesh.geometry ?? new RingGeometry(0.82, 1, 48);
    this.scene.add(...this.objects());
    system = this;
    this.cleanupFuncs.push(() => {
      if (system === this) system = null;
      // Three.js uploads them again if a reloaded system goes on with them.
      for (const object of this.objects()) {
        object.removeFromParent();
        if (object instanceof Sprite) object.material.map?.dispose();
        else object.geometry.dispose();
        (object.material as Material).dispose();
      }
      this.ringGeometry.dispose();
    });
  }

  /** Everything this system keeps in the scene. */
  private objects(): Array<Mesh | Sprite> {
    const meshes = [this.add, this.normal, ...this.ripples, ...this.trails, ...this.freeTrails].map((owner) => owner.mesh);
    return [...meshes, ...this.texts.map((slot) => slot.sprite)];
  }

  /** @internal */
  droplet(at: Vector3, color: Color): void {
    const s = resetSpawn();
    s.r = color.r; s.g = color.g; s.b = color.b;
    for (let i = 0; i < 2; i++) {
      coneDirection(UP, 1.1, tmpV2);
      const v = rand(0.5, 1.2);
      s.px = at.x; s.py = at.y; s.pz = at.z;
      s.vx = tmpV2.x * v; s.vy = tmpV2.y * v; s.vz = tmpV2.z * v;
      s.life = rand(0.25, 0.4); s.size = 0.009; s.sizeEnd = 0.006; s.gravity = -9.8; s.alpha = 0.8; s.fade = FADE_LATE;
      this.normal.spawn(s);
    }
  }

  /** @internal */
  addRipple(pos: Vec3Like, normal: Vec3Like, color: ColorRepresentation, radius: number, duration: number, delay: number): void {
    let slot = this.ripples.find((r) => !r.busy);
    if (!slot) {
      if (this.ripples.length < MAX_RIPPLES) {
        const mesh = new Mesh(
          this.ringGeometry,
          new MeshBasicMaterial({ transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 }),
        );
        mesh.raycast = () => {};
        mesh.renderOrder = 3;
        slot = { mesh, age: 0, delay: 0, duration: 1, radius: 1, busy: false };
        this.ripples.push(slot);
      } else {
        slot = this.ripples.reduce((a, b) => (a.age > b.age ? a : b));
      }
    }
    const n = tmpV.set(normal.x, normal.y, normal.z).normalize();
    slot.mesh.quaternion.setFromUnitVectors(Z_AXIS, n);
    slot.mesh.position.set(pos.x, pos.y, pos.z).addScaledVector(n, 0.004);
    (slot.mesh.material as MeshBasicMaterial).color.set(color);
    slot.mesh.scale.setScalar(0.001);
    slot.mesh.visible = false;
    slot.age = 0;
    slot.delay = delay;
    slot.duration = duration;
    slot.radius = radius;
    slot.busy = true;
    if (!slot.mesh.parent) this.scene.add(slot.mesh);
  }

  /** @internal */
  addText(pos: Vec3Like, text: string, opts: PopTextOptions): void {
    // eslint-disable-next-line no-control-regex
    const safe = text.replace(/[^\x20-\x7e]/g, '').trim() || '!';
    let slot = this.texts.find((t) => !t.busy);
    if (!slot) {
      if (this.texts.length < MAX_TEXT) {
        const textOptions: TextSpriteOptions = { color: '#ffffff', height: 0.12, onTop: true };
        const sprite = createTextSprite(' ', textOptions);
        (sprite.material as SpriteMaterial).depthTest = false;
        sprite.raycast = () => {};
        slot = { sprite, opts: textOptions, age: 0, duration: 1, rise: 0.3, baseX: 1, baseY: 1, start: new Vector3(), busy: false };
        this.texts.push(slot);
      } else {
        slot = this.texts.reduce((a, b) => (a.age > b.age ? a : b));
      }
    }
    slot.opts.color = opts.color ?? '#ffffff';
    slot.opts.height = opts.size ?? 0.1;
    slot.sprite.userData.text = undefined; // force a redraw with the new style
    setSpriteText(slot.sprite, safe);
    slot.baseX = slot.sprite.scale.x;
    slot.baseY = slot.sprite.scale.y;
    slot.start.set(pos.x, pos.y, pos.z);
    slot.sprite.position.copy(slot.start);
    slot.age = 0;
    slot.duration = opts.duration ?? 1.1;
    slot.rise = opts.rise ?? 0.3;
    slot.busy = true;
    slot.sprite.visible = true;
    if (!slot.sprite.parent) this.scene.add(slot.sprite);
  }

  /** @internal */
  takeTrail(): Trail {
    const t = this.freeTrails.pop() ?? new Trail();
    this.trails.push(t);
    if (!t.mesh.parent) this.scene.add(t.mesh);
    t.mesh.visible = true;
    return t;
  }

  update(delta: number): void {
    const dt = Math.min(delta, 0.1) * options.timeScale;
    live.clock += dt;
    for (const tick of tickers) {
      try {
        tick(dt, this);
      } catch (error) {
        if (!failedTickers.has(tick)) console.error('[fx] per-frame update failed (logged once)', error);
        failedTickers.add(tick);
      }
    }
    for (const s of streams) s.emit(this, dt);
    this.add.update(dt);
    this.normal.update(dt);
    for (const s of streams) s.testHits(this);

    for (const r of this.ripples) {
      if (!r.busy) continue;
      r.age += dt;
      const t = (r.age - r.delay) / r.duration;
      if (t < 0) continue;
      if (t >= 1) {
        r.busy = false;
        r.mesh.visible = false;
        continue;
      }
      r.mesh.visible = true;
      const ease = 1 - (1 - t) * (1 - t);
      r.mesh.scale.setScalar(Math.max(0.001, r.radius * ease));
      (r.mesh.material as MeshBasicMaterial).opacity = 0.9 * (1 - t);
    }

    for (const slot of this.texts) {
      if (!slot.busy) continue;
      slot.age += dt;
      const t = slot.age / slot.duration;
      if (t >= 1) {
        slot.busy = false;
        slot.sprite.visible = false;
        continue;
      }
      const pop = t < 0.12 ? 0.6 + (t / 0.12) * 0.55 : t < 0.22 ? 1.15 - ((t - 0.12) / 0.1) * 0.15 : 1;
      slot.sprite.scale.set(slot.baseX * pop, slot.baseY * pop, 1);
      slot.sprite.position.copy(slot.start);
      slot.sprite.position.y += slot.rise * (1 - (1 - t) * (1 - t));
      (slot.sprite.material as SpriteMaterial).opacity = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
    }

    for (const mesh of flashing) {
      const state = matStates.get(mesh);
      if (!state) {
        flashing.delete(mesh);
        continue;
      }
      state.flashTime += dt;
      if (state.flashTime >= state.flashDuration) {
        state.flashDuration = 0;
        flashing.delete(mesh);
      }
      applyState(state);
    }

    updateShakes(dt);

    if (this.trails.length > 0) {
      this.camera.getWorldPosition(this.cameraPos);
      for (let i = this.trails.length - 1; i >= 0; i--) {
        const t = this.trails[i];
        if (!t.update(live.clock, this.cameraPos)) {
          t.mesh.visible = false;
          t.obj = null;
          this.trails.splice(i, 1);
          this.freeTrails.push(t);
        }
      }
    }
  }
}

/** Everything above in one namespace: `fx.burst(...)`, `fx.celebrate(...)`. */
export const fx = {
  burst,
  confetti,
  splash,
  smoke,
  ripple,
  popText,
  celebrate,
  stream,
  wind,
  glow,
  flash,
  shake,
  trail,
  highlight,
  configure: configureFx,
};
