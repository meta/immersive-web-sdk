/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * glassShell(): transparent box / cylinder with a visible frame (vitrine, tank, jar).
 * flame(): a flickering fire tongue with a glow halo on a pivot part (fireMesh() for your own flame shapes).
 * puffs(): rising steam / smoke puffs. stream(): a pouring liquid stream.
 */

import {
  AdditiveBlending,
  BufferAttribute,
  type BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  LinearFilter,
  type Mesh,
  MeshBasicMaterial,
  RGBAFormat,
  Sprite,
  SpriteMaterial,
} from '@iwsdk/core';
import { lathe, merge, rbox, rng, type V3 } from '../core.js';
import type { B } from '../builder.js';
import { blob, cyl, sweep, torus } from '../geo.js';
import { isToken, type Look, M, tokenColor } from '../look.js';

export interface GlassShellOpts {
  /** Box size, or `r` for a cylinder. */
  w?: number;
  h: number;
  d?: number;
  r?: number;
  look?: Look;
  /** Frame material and bar width (frames make glass read). */
  frame?: Look;
  frameW?: number;
  /** Leave the top open (tank, jar without lid). */
  open?: boolean;
}

/** Transparent shell standing on y = 0; marks `inside` at the floor. */
export function glassShell(b: B, o: GlassShellOpts): void {
  const glass = o.look ?? 'glass.clear';
  const f = o.frameW ?? 0.012;
  if (o.r) {
    const r = o.r;
    b.add(lathe(o.open ? [[r, 0], [r, o.h]] : [[0, 0], [r, 0], [r, o.h], [0, o.h]], 32, 30), glass);
    if (o.frame) {
      b.add(torus(r, f * 0.6, 6, 32).rotateX(Math.PI / 2), o.frame, { p: [0, f * 0.3, 0] });
      b.add(torus(r, f * 0.6, 6, 32).rotateX(Math.PI / 2), o.frame, { p: [0, o.h, 0] });
    }
  } else {
    const w = o.w ?? 0.4;
    const d = o.d ?? w;
    const h = o.h;
    const t = 0.004;
    const panes: [number, number, number, V3][] = [
      [w, h, t, [0, h / 2, d / 2]],
      [w, h, t, [0, h / 2, -d / 2]],
      [t, h, d, [w / 2, h / 2, 0]],
      [t, h, d, [-w / 2, h / 2, 0]],
    ];
    if (!o.open) panes.push([w, t, d, [0, h, 0]]);
    for (const [a, c, e, p] of panes) b.add(rbox(a, c, e, 0.0015), glass, { p });
    if (o.frame) {
      const fr = o.frame;
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) b.add(rbox(f, h + f, f, f * 0.25), fr, { p: [(sx * w) / 2, h / 2, (sz * d) / 2] });
      for (const y of o.open ? [f / 2] : [f / 2, h]) {
        for (const sz of [-1, 1]) b.add(rbox(w + f, f, f, f * 0.25), fr, { p: [0, y, (sz * d) / 2] });
        for (const sx of [-1, 1]) b.add(rbox(f, f, d + f, f * 0.25), fr, { p: [(sx * w) / 2, y, 0] });
      }
    }
  }
  b.mark('inside', [0, 0.004, 0]);
}

// ------------------------------------------------------------------ fire

/**
 * v96 fire. Muse round 2 castle archery (v95): "the torch flame is a pale blob that does not glow" (both runs). The
 * flames were emissive standard materials (orange x 1.3), which the scene's ACES tone mapping and exposure washed out
 * to a pale peach, with no glow and no motion. Now: an unlit flame in saturated vertex colours (white-yellow core,
 * orange body, red tips fading out) that is not tone mapped, a vertex-shader flicker from one shared clock (sway and
 * stretch, phase from the flame's position: no per-flame CPU work), and an additive glow halo sprite. No real lights:
 * two draw calls per flame and nothing per frame but one clock write.
 */
const FIRE_HOT = 0xff6a10;
const FIRE_CORE = 0xfff0b8;
const fireClock = { value: 0 };
let fireMat: MeshBasicMaterial | null = null;

/** The shared flame material (unlit, RGBA vertex colours, not tone mapped, flickers in the vertex shader). */
export function fireMaterial(): MeshBasicMaterial {
  if (fireMat) return fireMat;
  const m = new MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false });
  m.name = 'kit_fire';
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uFireTime = fireClock;
    shader.vertexShader = `attribute vec2 fireH;\nuniform float uFireTime;\n${shader.vertexShader}`
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
  float fireT = uFireTime * 6.0 + dot(modelMatrix[3].xyz, vec3(3.1, 1.7, 2.3));
  #ifdef USE_COLOR_ALPHA
  vColor.rgb *= 0.88 + 0.12 * sin(fireT * 2.7 + fireH.x * 4.0);
  #endif`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  float fireSway = fireH.x * fireH.x * fireH.y;
  transformed.x += (sin(fireT + fireH.x * 2.5) * 0.11 + sin(fireT * 2.3 + 1.3) * 0.05) * fireSway;
  transformed.z += cos(fireT * 0.87 + fireH.x * 2.0) * 0.09 * fireSway;
  transformed.y *= 1.0 + (0.12 * sin(fireT * 1.7) + 0.07 * sin(fireT * 3.9 + 0.7)) * fireH.x;`,
      );
  };
  m.customProgramCacheKey = () => 'kit-fire-1';
  fireMat = m;
  return m;
}

let haloTex: DataTexture | null = null;
/** A soft round glow (white, alpha falling off to the rim), DOM-free. */
function haloTexture(): DataTexture {
  if (haloTex) return haloTex;
  const n = 64;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const r = Math.hypot((x + 0.5) / n - 0.5, (y + 0.5) / n - 0.5) * 2;
      const a = Math.max(0, 1 - r);
      const i = (y * n + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(255 * a * a * (0.6 + 0.4 * a));
    }
  }
  haloTex = new DataTexture(data, n, n, RGBAFormat);
  haloTex.magFilter = LinearFilter;
  haloTex.minFilter = LinearFilter;
  haloTex.generateMipmaps = false;
  haloTex.needsUpdate = true;
  return haloTex;
}
const haloMats = new Map<number, SpriteMaterial>();
function haloMaterial(color: number): SpriteMaterial {
  let m = haloMats.get(color);
  if (!m) {
    m = new SpriteMaterial({ map: haloTexture(), color, blending: AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.55, toneMapped: false });
    m.name = 'kit_fire_halo';
    haloMats.set(color, m);
  }
  return m;
}

function colourOf(look: Look | undefined, fallback: number): number {
  if (look === undefined) return fallback;
  if (typeof look === 'number') return look;
  if (isToken(look)) return tokenColor(look).getHex();
  return M(look).color.getHex();
}

/**
 * Turn `geo` (a flame shape on part `b`, base at the part origin, RGBA vertex colours) into a flickering flame mesh
 * with a glow halo. `size` is its height in metres. Returns the mesh (named `name`); hide the part to put it out.
 */
export function fireMesh(b: B, name: string, geo: BufferGeometry, size: number, o: { halo?: boolean; haloColor?: number; haloScale?: number } = {}): Mesh {
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const pos = geo.getAttribute('position');
  const h = new Float32Array(pos.count * 2);
  const span = Math.max(1e-6, bb.max.y - Math.min(0, bb.min.y));
  for (let i = 0; i < pos.count; i++) {
    h[i * 2] = Math.min(1, Math.max(0, pos.getY(i) / span));
    h[i * 2 + 1] = size;
  }
  geo.setAttribute('fireH', new BufferAttribute(h, 2));
  const m = b.mesh(name, geo, 'glow.hot');
  m.material = fireMaterial();
  m.castShadow = false;
  m.receiveShadow = false;
  m.renderOrder = 3;
  m.onBeforeRender = () => {
    fireClock.value = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
  };
  if (o.halo !== false) {
    const halo = new Sprite(haloMaterial(o.haloColor ?? FIRE_HOT));
    halo.name = `${name}Halo`;
    const base = size * (o.haloScale ?? 2.6);
    halo.scale.setScalar(base);
    halo.position.set(0, size * 0.42, 0);
    halo.castShadow = false;
    halo.renderOrder = 4;
    halo.raycast = () => {}; // a glow never takes a pointer or a pick
    const phase = Math.random() * 10;
    halo.onBeforeRender = () => {
      const t = fireClock.value;
      halo.scale.setScalar(base * (1 + 0.07 * Math.sin(t * 9.1 + phase) + 0.05 * Math.sin(t * 14.3 + phase * 1.3)));
      halo.updateMatrixWorld();
    };
    m.add(halo);
  }
  return m;
}

/** A teardrop flame shape (lathe), base at the origin. */
function fireDrop(r: number, h: number, seg = 12): BufferGeometry {
  return lathe(
    [
      [0, 0],
      [r * 0.55, h * 0.06],
      [r, h * 0.28],
      [r * 0.78, h * 0.58],
      [r * 0.3, h * 0.88],
      [0, h],
    ],
    seg,
    70,
  );
}

/** Paint RGBA vertex colours on a flame shape: `base` at the bottom to `tip` at the top, fading out toward the tip. */
function fireColours(g: BufferGeometry, h: number, base: Color, tip: Color, alpha: number): BufferGeometry {
  const pos = g.getAttribute('position');
  const col = new Float32Array(pos.count * 4);
  const c = new Color();
  for (let i = 0; i < pos.count; i++) {
    const t = Math.min(1, Math.max(0, pos.getY(i) / h));
    c.copy(base).lerp(tip, Math.pow(t, 0.8));
    col.set([c.r, c.g, c.b, alpha * (1 - Math.pow(t, 1.8))], i * 4);
  }
  g.setAttribute('color', new BufferAttribute(col, 4));
  return g;
}

/**
 * A flickering flame with a glow halo on its own part (name default 'flame'; hide the part to put it out); marks `top`.
 * Base at the origin, `size` = height in metres. `look` / `core` recolour the body and the core (default fire orange
 * and pale yellow, whatever the theme).
 */
export function flame(b: B, o: { size?: number; look?: Look; core?: Look; name?: string; halo?: boolean }): B {
  const s = o.size ?? 0.04;
  const f = b.part(o.name ?? 'flame');
  const hot = new Color(colourOf(o.look, FIRE_HOT));
  const core = new Color(colourOf(o.core, FIRE_CORE));
  const tip = hot.clone().lerp(new Color(0xc81e08), 0.55);
  const body = fireColours(fireDrop(s * 0.42, s), s, core.clone().lerp(hot, 0.35), tip, 0.92);
  const inner = fireColours(fireDrop(s * 0.22, s * 0.62, 10), s * 0.62, new Color(0xffffff).lerp(core, 0.3), core, 0.95);
  inner.translate(0, s * 0.03, 0);
  const geo = merge([body, inner], true);
  // merge keeps RGB only: put the RGBA colours back
  const col = new Float32Array(geo.getAttribute('position').count * 4);
  let o4 = 0;
  for (const g of [body, inner]) {
    const c = g.getAttribute('color');
    for (let i = 0; i < c.count; i++, o4 += 4) col.set([c.getX(i), c.getY(i), c.getZ(i), c.getW(i)], o4);
  }
  geo.setAttribute('color', new BufferAttribute(col, 4));
  body.dispose();
  inner.dispose();
  fireMesh(f, `${o.name ?? 'flame'}Fx`, geo, s, { halo: o.halo, haloColor: hot.getHex() });
  f.mark('top', [0, s, 0]);
  return f;
}

/** Rising puffs (steam / smoke) on a part (name default 'steam'), base at the origin. */
export function puffs(b: B, o: { n?: number; r?: number; rise?: number; look?: Look; seed?: number; name?: string }): B {
  const p = b.part(o.name ?? 'steam');
  const n = o.n ?? 4;
  const r = o.r ?? 0.018;
  const rise = o.rise ?? 0.12;
  const rnd = rng(o.seed ?? 3);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const rr = r * (0.6 + t * 0.9);
    p.add(blob(rr, { seed: i + 1, amp: 0.25, detail: 1, smoothDeg: 80 }), o.look ?? 'steam', {
      p: [(rnd() - 0.5) * r * 1.4 + Math.sin(t * 5) * r * 0.6, t * rise, (rnd() - 0.5) * r * 0.8],
    });
  }
  return p;
}

/** A falling liquid stream from `from` leaving along `dir` (m/s-ish speed in dir length), on a part (default 'stream'). */
export function stream(b: B, o: { from: V3; dir: V3; drop: number; r?: number; look: Look; name?: string }): B {
  const s = b.part(o.name ?? 'stream');
  const r = o.r ?? 0.005;
  const pts: V3[] = [];
  const [dx, dy, dz] = o.dir;
  const n = 10;
  // ballistic arc: x = v t, y = v_y t - g t^2 / 2, until it has fallen `drop`
  const vy = dy;
  const g = 9.8;
  const tEnd = (vy + Math.sqrt(vy * vy + 2 * g * o.drop)) / g;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * tEnd;
    pts.push([o.from[0] + dx * t, o.from[1] + vy * t - 0.5 * g * t * t, o.from[2] + dz * t]);
  }
  s.add(sweep(pts, (t) => r * (1 - 0.35 * t), { seg: 16, radial: 8, caps: 'round' }), o.look);
  const end = pts[pts.length - 1];
  s.add(cyl(r * 2.2, 0.002, 10), o.look, { p: [end[0], end[1], end[2]] });
  return s;
}
