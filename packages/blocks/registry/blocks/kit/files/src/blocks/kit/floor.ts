/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Floor surfaces: the material the request names, on whatever floor the app has.
 *
 *   setFloor(world, 'cobblestone');                       // the room's, the scene kit's or the starter's floor
 *   buildRoom(world, { style: 'park', floor: 'stone' });  // room block option
 *   dressSet(world, 'archeryRange', { ground: 'stone' }); // scene kit option (paves the play area)
 *   floorKind('cobbled') === 'cobblestone'; floorMaterial('wood')  // the pieces
 *
 * Every surface is a procedural tiling texture (DOM-free, deterministic) mapped in metres, and none is brighter than
 * a mid-light stone (linear albedo <= 0.45; snow 0.6), so a floor never blows out to white under the bright starter
 * and kit lights. Muse round 2 castle archery (v95): "the floor is overexposed white" / "a large bare white plane" (s2
 * kept the starter's pale clay floor) and "the floor is lawn rather than stone" (s1: the archery range's grass under a
 * stone castle courtyard).
 */
import {
  BufferAttribute,
  type BufferGeometry,
  DataTexture,
  LinearMipmapLinearFilter,
  LinearFilter,
  type Material,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  Vector3,
} from '@iwsdk/core';

export const FLOOR_KINDS = [
  'stone',
  'cobblestone',
  'wood',
  'parquet',
  'sand',
  'marble',
  'tile',
  'grass',
  'dirt',
  'gravel',
  'snow',
  'ice',
  'concrete',
  'carpet',
  'metal',
  'brick',
  'tatami',
  'asphalt',
  'clay',
] as const;
export type FloorKind = (typeof FLOOR_KINDS)[number];

/** Words a request uses for each surface (whole words; plurals and -ed forms included). */
export const FLOOR_WORDS: Record<FloorKind, string[]> = {
  stone: ['stone', 'stones', 'flagstone', 'flagstones', 'flagged', 'paving', 'paved', 'pavers', 'slate', 'limestone', 'sandstone', 'granite'],
  cobblestone: ['cobblestone', 'cobblestones', 'cobbled', 'cobbles', 'cobble'],
  wood: ['wood', 'wooden', 'plank', 'planks', 'planked', 'floorboards', 'boards', 'boardwalk', 'deck', 'decking', 'timber', 'hardwood', 'oak', 'pine'],
  parquet: ['parquet', 'herringbone'],
  sand: ['sand', 'sandy', 'dunes', 'dune'],
  marble: ['marble'],
  tile: ['tile', 'tiles', 'tiled', 'checkerboard', 'chequered', 'checkered', 'mosaic', 'terrazzo', 'linoleum', 'lino'],
  grass: ['grass', 'grassy', 'lawn', 'turf', 'meadow'],
  dirt: ['dirt', 'earth', 'earthen', 'mud', 'muddy', 'soil'],
  gravel: ['gravel', 'pebbles', 'pebble', 'shingle'],
  snow: ['snow', 'snowy'],
  ice: ['ice', 'icy', 'frozen'],
  concrete: ['concrete', 'cement'],
  carpet: ['carpet', 'carpeted', 'rug'],
  metal: ['metal', 'steel', 'iron', 'grating', 'grated'],
  brick: ['brick', 'bricks'],
  tatami: ['tatami'],
  asphalt: ['asphalt', 'tarmac', 'blacktop'],
  clay: ['clay'],
};

/** The surface a word names ('cobbled' -> 'cobblestone', 'wooden' -> 'wood'), or null. */
export function floorKind(word: string): FloorKind | null {
  const w = word.toLowerCase().trim();
  if ((FLOOR_KINDS as readonly string[]).includes(w)) return w as FloorKind;
  for (const k of FLOOR_KINDS) if (FLOOR_WORDS[k].includes(w)) return k;
  return null;
}

// ------------------------------------------------------------------ procedural textures (DOM-free)

type RGB = [number, number, number];
const hex = (c: number): RGB => [(c >> 16) & 255, (c >> 8) & 255, c & 255];

function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Tileable value noise (period n cells over the texture), 0..1. */
function noiseField(size: number, cells: number, seed: number): (x: number, y: number) => number {
  const r = rng(seed);
  const g = new Float32Array(cells * cells).map(() => r());
  const at = (i: number, j: number) => g[((j % cells) + cells) % cells * cells + (((i % cells) + cells) % cells)];
  return (x: number, y: number) => {
    const fx = (x / size) * cells;
    const fy = (y / size) * cells;
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const u = fx - i;
    const v = fy - j;
    const su = u * u * (3 - 2 * u);
    const sv = v * v * (3 - 2 * v);
    return (at(i, j) * (1 - su) + at(i + 1, j) * su) * (1 - sv) + (at(i, j + 1) * (1 - su) + at(i + 1, j + 1) * su) * sv;
  };
}

function fbm(size: number, seed: number, octaves = 4, base = 4): (x: number, y: number) => number {
  const layers = Array.from({ length: octaves }, (_, o) => noiseField(size, base << o, seed + o * 17));
  return (x, y) => {
    let v = 0;
    let a = 0.5;
    let t = 0;
    for (const l of layers) {
      v += l(x, y) * a;
      t += a;
      a *= 0.5;
    }
    return v / t;
  };
}

interface Painter {
  /** Texel colour (sRGB 0..255) at pixel x, y of a size x size tile. */
  (x: number, y: number, size: number): RGB;
}

const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const shade = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

/** Irregular rectangular slabs in rows, grout between them (flagstones, pavers). */
function slabs(base: number, grout: number, rows: number, seed: number, size: number): Painter {
  const r = rng(seed);
  const rowCuts: number[][] = [];
  const tones: number[][] = [];
  for (let j = 0; j < rows; j++) {
    const cuts = [0];
    let x = 0;
    while (x < 1) {
      x += 0.18 + r() * 0.3;
      cuts.push(Math.min(1, x));
    }
    cuts[cuts.length - 1] = 1;
    const shift = r();
    rowCuts.push(cuts.map((c) => c + shift));
    tones.push(cuts.map(() => 0.86 + r() * 0.24));
  }
  const n = fbm(size, seed + 3, 4, 8);
  const b = hex(base);
  const gr = hex(grout);
  const gw = 2.2 / size;
  return (x, y) => {
    const u = x / size;
    const v = y / size;
    const j = Math.min(rows - 1, Math.floor(v * rows));
    const vr = v * rows - j;
    const cuts = rowCuts[j];
    let uu = u + 0;
    let k = 0;
    // find the slab: cuts are shifted, wrap u into [shift, shift + 1)
    if (uu < cuts[0]) uu += 1;
    while (k < cuts.length - 2 && uu >= cuts[k + 1]) k++;
    const du = Math.min(uu - cuts[k], cuts[k + 1] - uu);
    const dv = Math.min(vr, 1 - vr) / rows;
    const edge = Math.min(du, dv);
    const g = n(x, y);
    if (edge < gw) return shade(gr, 0.8 + 0.4 * g);
    const t = tones[j][k] * (0.88 + 0.24 * g);
    const bevel = edge < gw * 2.2 ? 0.85 : 1;
    return shade(b, t * bevel);
  };
}

/** Rounded, irregular cobbles in offset rows with narrow dark gaps (setts). */
function cobbles(base: number, gap: number, rows: number, seed: number, size: number): Painter {
  const r = rng(seed);
  const cols = Math.round(rows * 0.75);
  const cells: [number, number, number, number, number][] = [];
  for (let i = 0; i < rows * cols; i++) cells.push([(r() - 0.5) * 0.18, (r() - 0.5) * 0.14, 0.78 + r() * 0.36, 0.92 + r() * 0.1, 0.86 + r() * 0.12]);
  const n = fbm(size, seed + 5, 4, 16);
  const b = hex(base);
  const gp = hex(gap);
  return (x, y) => {
    const fy = (y / size) * rows;
    const j = Math.floor(fy);
    const off = j % 2 ? 0.5 : 0;
    const fx = (x / size) * cols + off;
    const i = Math.floor(fx);
    const [jx, jy, tone, sx, sy] = cells[(j % rows) * cols + (((i % cols) + cols) % cols)];
    const lx = (fx - i - 0.5 - jx) / (0.5 * sx);
    const ly = (fy - j - 0.5 - jy) / (0.5 * sy);
    // a rounded rectangle (superellipse) reads as a worn sett
    const d = Math.pow(Math.pow(Math.abs(lx), 3) + Math.pow(Math.abs(ly), 3), 1 / 3);
    const g = n(x, y);
    if (d > 0.97) return shade(gp, 0.85 + 0.3 * g);
    const dome = 1 - 0.28 * Math.pow(d, 4);
    return shade(b, tone * dome * (0.88 + 0.24 * g));
  };
}

/** Planks with grain and staggered joints (wood decks, floorboards). */
function planks(base: number, rows: number, seed: number, size: number): Painter {
  const r = rng(seed);
  const joints = Array.from({ length: rows }, () => [r(), r()]);
  const tones = Array.from({ length: rows * 3 }, () => 0.84 + r() * 0.3);
  const grain = fbm(size, seed + 9, 3, 4);
  const b = hex(base);
  return (x, y) => {
    const u = x / size;
    const v = y / size;
    const j = Math.min(rows - 1, Math.floor(v * rows));
    const vr = v * rows - j;
    const [a, c] = joints[j];
    const seg = u < Math.min(a, c) ? 0 : u < Math.max(a, c) ? 1 : 2;
    const nearJoint = Math.min(Math.abs(u - a), Math.abs(u - c)) < 0.6 / size;
    const line = vr < 1.4 / (size / rows) || nearJoint;
    const gn = grain(x * 0.25, y * 3);
    const streak = 0.9 + 0.2 * Math.sin((v * rows * 6 + gn * 7) * Math.PI);
    const t = tones[j * 3 + seg] * streak;
    return shade(b, line ? t * 0.55 : t);
  };
}

/** Parquet in a basket weave: blocks of `per` short boards, alternating direction block by block. */
function parquetWeave(base: number, blocks: number, per: number, seed: number, size: number): Painter {
  const r = rng(seed);
  const tones = Array.from({ length: blocks * blocks * per }, () => 0.82 + r() * 0.32);
  const grainN = fbm(size, seed + 9, 3, 8);
  const b = hex(base);
  const bs = size / blocks;
  return (x, y) => {
    const bi = Math.floor(x / bs);
    const bj = Math.floor(y / bs);
    let lu = (x - bi * bs) / bs;
    let lv = (y - bj * bs) / bs;
    if ((bi + bj) % 2) [lu, lv] = [lv, lu];
    const k = Math.min(per - 1, Math.floor(lv * per));
    const kr = lv * per - k;
    const edge = Math.min(kr, 1 - kr) * (bs / per) < 1 || Math.min(lu, 1 - lu) * bs < 1;
    const t = tones[((bj % blocks) * blocks + (bi % blocks)) * per + k] * (0.9 + 0.2 * Math.sin((lu * 3 + grainN(x, y) * 4) * Math.PI));
    return shade(b, edge ? t * 0.55 : t);
  };
}

/** Square tiles (optionally checkerboard) with grout. */
function tiles(a: number, b2: number | null, grout: number, n: number, seed: number, size: number): Painter {
  const r = rng(seed);
  const tones = Array.from({ length: n * n }, () => 0.94 + r() * 0.12);
  const nz = fbm(size, seed, 3, 16);
  const ca = hex(a);
  const cb = b2 === null ? ca : hex(b2);
  const gr = hex(grout);
  return (x, y) => {
    const fx = (x / size) * n;
    const fy = (y / size) * n;
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const e = Math.min(fx - i, 1 - (fx - i), fy - j, 1 - (fy - j)) * (size / n);
    if (e < 1.6) return gr;
    const c = (i + j) % 2 ? cb : ca;
    return shade(c, tones[(j % n) * n + (i % n)] * (0.96 + 0.08 * nz(x, y)));
  };
}

/** Noisy fill with speckles (sand, dirt, gravel, concrete, asphalt, carpet, snow, clay). */
function grain(base: number, amp: number, speck: number, seed: number, size: number, scale = 8, dark?: number, light?: number): Painter {
  const n = fbm(size, seed, 4, scale);
  const r = rng(seed + 1);
  const s = new Float32Array(size * size).map(() => r());
  const b = hex(base);
  const dk = dark !== undefined ? hex(dark) : shade(b, 0.6);
  const lt = light !== undefined ? hex(light) : shade(b, 1.12);
  return (x, y) => {
    const v = n(x, y);
    let c = shade(b, 1 - amp / 2 + amp * v);
    const sp = s[(y | 0) * size + (x | 0)];
    if (sp < speck) c = mix(c, dk, 0.55);
    else if (sp > 1 - speck) c = mix(c, lt, 0.5);
    return c;
  };
}

/** Rippled sand: grain plus soft parallel ripples. */
function sandRipples(base: number, seed: number, size: number): Painter {
  const g = grain(base, 0.12, 0.08, seed, size, 8);
  const warp = fbm(size, seed + 4, 3, 4);
  return (x, y, sz) => {
    const c = g(x, y, sz);
    const rip = 0.94 + 0.06 * Math.sin(((y / size) * 10 + warp(x, y) * 3) * Math.PI * 2);
    return shade(c, rip);
  };
}

/** Grass: two greens with blade flecks. */
function grassy(base: number, seed: number, size: number): Painter {
  const n = fbm(size, seed, 4, 8);
  const r = rng(seed + 2);
  const s = new Float32Array(size * size).map(() => r());
  const b = hex(base);
  return (x, y) => {
    const v = n(x, y);
    let c = shade(b, 0.8 + 0.4 * v);
    const f = s[(y | 0) * size + (x | 0)];
    if (f < 0.12) c = shade(c, 0.7);
    else if (f > 0.9) c = mix(c, [150, 175, 80], 0.35);
    return c;
  };
}

/** Marble: a pale base with soft grey veins. */
function marbled(base: number, vein: number, seed: number, size: number): Painter {
  const n = fbm(size, seed, 5, 4);
  const b = hex(base);
  const vc = hex(vein);
  return (x, y) => {
    const t = Math.abs(Math.sin(((x + y) / size) * Math.PI * 3 + n(x, y) * 9));
    const vv = Math.pow(1 - t, 12);
    return mix(shade(b, 0.95 + 0.08 * n(x * 2, y * 2)), vc, vv * 0.7);
  };
}

/** Running-bond bricks with mortar. */
function brickBond(base: number, mortar: number, rows: number, cols: number, seed: number, size: number): Painter {
  const r = rng(seed);
  const tones = Array.from({ length: rows * (cols + 1) }, () => 0.8 + r() * 0.35);
  const n = fbm(size, seed, 3, 16);
  const b = hex(base);
  const m = hex(mortar);
  return (x, y) => {
    const fy = (y / size) * rows;
    const j = Math.floor(fy);
    const fx = (x / size) * cols + (j % 2 ? 0.5 : 0);
    const i = Math.floor(fx);
    const e = Math.min((fx - i) * (size / cols), (1 - (fx - i)) * (size / cols), (fy - j) * (size / rows), (1 - (fy - j)) * (size / rows));
    if (e < 2) return shade(m, 0.9 + 0.2 * n(x, y));
    return shade(b, tones[(j % rows) * (cols + 1) + (((i % (cols + 1)) + cols + 1) % (cols + 1))] * (0.92 + 0.16 * n(x, y)));
  };
}

/** Diamond tread plate. */
function treadPlate(base: number, seed: number, size: number): Painter {
  const n = fbm(size, seed, 3, 8);
  const b = hex(base);
  const cells = 16;
  return (x, y) => {
    const fx = (x / size) * cells;
    const fy = (y / size) * cells;
    const lx = fx - Math.floor(fx) - 0.5;
    const ly = fy - Math.floor(fy) - 0.5;
    const flip = (Math.floor(fx) + Math.floor(fy)) % 2 ? 1 : -1;
    const ax = lx * 0.7 + ly * 0.7 * flip;
    const ay = -lx * 0.7 * flip + ly * 0.7;
    const bump = Math.abs(ax) < 0.32 && Math.abs(ay) < 0.07 ? 1.25 : 1;
    return shade(b, bump * (0.9 + 0.2 * n(x, y)));
  };
}

/** Tatami mats (woven straw) with dark cloth borders. */
function tatamiMats(base: number, border: number, seed: number, size: number): Painter {
  const n = fbm(size, seed, 3, 8);
  const b = hex(base);
  const bd = hex(border);
  return (x, y) => {
    const u = x / size;
    const v = y / size;
    // two mats per tile, each 1 x 2 units, rotated in a classic layout
    const mat = u < 0.5 ? 0 : 1;
    const lu = mat === 0 ? u * 2 : (u - 0.5) * 2;
    const edge = Math.min(lu, 1 - lu) * (size / 2);
    const end = Math.min(v, 1 - v) * size;
    if (edge < 5 || end < 2) return shade(bd, 0.9 + 0.2 * n(x, y));
    const weave = 0.92 + 0.08 * Math.sin((mat === 0 ? y : y) * 1.7);
    return shade(b, weave * (0.92 + 0.14 * n(x, y)));
  };
}

interface FloorSpec {
  paint: (seed: number, size: number) => Painter;
  /** Metres one texture tile covers. */
  tile: number;
  roughness: number;
  metalness?: number;
}

const SPECS: Record<FloorKind, FloorSpec> = {
  stone: { paint: (s, z) => slabs(0x8c877d, 0x4f4b45, 4, s, z), tile: 2.4, roughness: 0.85 },
  cobblestone: { paint: (s, z) => cobbles(0x8a857c, 0x45423d, 8, s, z), tile: 1.2, roughness: 0.8 },
  wood: { paint: (s, z) => planks(0x8a5c38, 10, s, z), tile: 2, roughness: 0.6 },
  parquet: { paint: (s, z) => parquetWeave(0x96683f, 4, 4, s, z), tile: 1.2, roughness: 0.45 },
  sand: { paint: (s, z) => sandRipples(0xb09872, s, z), tile: 3, roughness: 1 },
  marble: { paint: (s, z) => marbled(0xa9a69f, 0x6f6c68, s, z), tile: 2.4, roughness: 0.25 },
  tile: { paint: (s, z) => tiles(0xa7a199, null, 0x6a655f, 4, s, z), tile: 1.2, roughness: 0.4 },
  grass: { paint: (s, z) => grassy(0x527f35, s, z), tile: 2, roughness: 1 },
  dirt: { paint: (s, z) => grain(0x6f5439, 0.3, 0.1, s, z, 8), tile: 3, roughness: 1 },
  gravel: { paint: (s, z) => grain(0x8a857c, 0.25, 0.3, s, z, 32, 0x55524c, 0xa8a399), tile: 1.5, roughness: 1 },
  snow: { paint: (s, z) => grain(0xcbd3db, 0.08, 0.04, s, z, 6, 0xb3bdc8, 0xd8dee4), tile: 4, roughness: 0.9 },
  ice: { paint: (s, z) => marbled(0x9fbccc, 0xc8dbe6, s, z), tile: 4, roughness: 0.12, metalness: 0.1 },
  concrete: { paint: (s, z) => grain(0x8d8b87, 0.14, 0.05, s, z, 8), tile: 3, roughness: 0.85 },
  carpet: { paint: (s, z) => grain(0x5d6875, 0.1, 0.25, s, z, 64), tile: 1.5, roughness: 1 },
  metal: { paint: (s, z) => treadPlate(0x6e747c, s, z), tile: 1.2, roughness: 0.45, metalness: 0.6 },
  brick: { paint: (s, z) => brickBond(0x8a4b36, 0x6a625a, 8, 4, s, z), tile: 1.6, roughness: 0.9 },
  tatami: { paint: (s, z) => tatamiMats(0xa49b63, 0x2d2b23, s, z), tile: 1.8, roughness: 0.9 },
  asphalt: { paint: (s, z) => grain(0x3d3e41, 0.12, 0.2, s, z, 32, 0x2a2b2d, 0x5a5b5e), tile: 3, roughness: 0.9 },
  clay: { paint: (s, z) => grain(0xa59e94, 0.08, 0.02, s, z, 6), tile: 2.4, roughness: 0.9 },
};

/** Highest linear albedo a floor may have (snow excepted): mid-light stone, so bright scene lights never blow it out. */
export const FLOOR_MAX_ALBEDO = 0.45;
const SNOW_MAX_ALBEDO = 0.6;

const srgbToLinear = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
};
const linearToSrgb = (v: number) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));

/** RGBA sRGB texels of a surface (size x size), capped at its albedo limit. Exported for tests. */
export function floorTexels(kind: FloorKind, size = 256, seed = 7): Uint8Array {
  const spec = SPECS[kind];
  const paint = spec.paint(seed, size);
  const cap = kind === 'snow' ? SNOW_MAX_ALBEDO : FLOOR_MAX_ALBEDO;
  // the brightest 8-bit sRGB value whose linear albedo is within the cap
  let capS = Math.min(255, linearToSrgb(cap) + 1);
  while (capS > 0 && srgbToLinear(capS) > cap) capS--;
  const out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const c = paint(x, y, size);
      const i = (y * size + x) * 4;
      for (let k = 0; k < 3; k++) out[i + k] = Math.max(0, Math.min(capS, Math.round(c[k])));
      out[i + 3] = 255;
    }
  }
  return out;
}

/** Brightest linear albedo in a texel buffer (tests and the floor guard). */
export function maxAlbedo(texels: Uint8Array): number {
  let m = 0;
  for (let i = 0; i < texels.length; i += 4) m = Math.max(m, srgbToLinear(texels[i]), srgbToLinear(texels[i + 1]), srgbToLinear(texels[i + 2]));
  return m;
}

const materials = new Map<FloorKind, MeshStandardMaterial>();
/**
 * The shared material of a surface: a 256 px tiling texture covering `floorTile(kind)` metres, repeat-wrapped. Map it
 * in metres (applyFloor / setFloor do: planar UVs from world x, z).
 */
export function floorMaterial(kind: FloorKind): MeshStandardMaterial {
  let m = materials.get(kind);
  if (m) return m;
  const spec = SPECS[kind];
  const size = 256;
  const tex = new DataTexture(floorTexels(kind, size), size, size, RGBAFormat);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  m = new MeshStandardMaterial({ map: tex, roughness: spec.roughness, metalness: spec.metalness ?? 0 });
  m.name = `kit_floor_${kind}`;
  m.userData.floorKind = kind;
  materials.set(kind, m);
  return m;
}

/** Metres one texture tile of `kind` covers. */
export function floorTile(kind: FloorKind): number {
  return SPECS[kind].tile;
}

const wp = new Vector3();
/**
 * Give a flat floor mesh the surface: planar UVs from its world x, z in tiles of `floorTile(kind)` metres, and the
 * shared material. The mesh keeps its shape and collisions.
 */
export function applyFloor(mesh: Mesh, kind: FloorKind): Mesh {
  const geo = mesh.geometry as BufferGeometry;
  const pos = geo.getAttribute('position');
  const tile = floorTile(kind);
  mesh.updateWorldMatrix(true, false);
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    wp.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    uv[i * 2] = wp.x / tile;
    uv[i * 2 + 1] = -wp.z / tile;
  }
  geo.setAttribute('uv', new BufferAttribute(uv, 2));
  mesh.material = floorMaterial(kind);
  mesh.receiveShadow = true;
  mesh.userData.floorKind = kind;
  return mesh;
}

/**
 * A paved area: a w x d plane of the surface (centre [x, z], `y` above the ground so it covers ground decals), facing
 * up, receiving shadows. Visual only (the floor collider stays where it is).
 */
export function floorOverlay(kind: FloorKind, w: number, d: number, centre: [number, number] = [0, 0], y = 0.013): Mesh {
  const g = new PlaneGeometry(w, d, 1, 1).rotateX(-Math.PI / 2);
  const m = new Mesh(g, floorMaterial(kind));
  m.name = 'kit-paving';
  m.position.set(centre[0], y, centre[1]);
  m.receiveShadow = true;
  m.castShadow = false;
  m.updateMatrixWorld(true);
  applyFloor(m, kind);
  return m;
}

/** The visible floor meshes of a scene: a room's floor, a scene kit's paving, the starter's studio floor (and stage). */
export function findFloors(world: { scene: Object3D; getSceneObject?: (id: string) => Object3D | undefined }): Mesh[] {
  const found: Mesh[] = [];
  const add = (o: Object3D | undefined) =>
    o?.traverse((x) => {
      if ((x as Mesh).isMesh && !found.includes(x as Mesh) && (x as Mesh).visible !== false) found.push(x as Mesh);
    });
  world.scene.traverse((o) => {
    if (o.name === 'room-floor' || o.name === 'room-vestibule-floor' || o.name === 'kit-paving') found.push(o as Mesh);
  });
  // The starters' studio floor, and the low stage disc on it (paved too, so it reads as a dais of the same stone).
  if (!found.length) {
    add(world.getSceneObject?.('studio-floor'));
    if (found.length) add(world.getSceneObject?.('stage'));
  }
  return found.filter((m) => (m as Mesh).isMesh);
}

/**
 * Pave the scene's floor with the surface the request names: the room's floor (buildRoom), a scene kit's paving
 * (dressSet ground) or the starter's studio floor. Returns the meshes changed (none: call it after building the scene).
 */
export function setFloor(world: { scene: Object3D; getSceneObject?: (id: string) => Object3D | undefined }, kind: FloorKind | string): Mesh[] {
  const k = typeof kind === 'string' ? floorKind(kind) : kind;
  if (!k) {
    console.warn(`[floor] unknown surface "${kind}". Known: ${FLOOR_KINDS.join(', ')}`);
    return [];
  }
  const floors = findFloors(world);
  for (const m of floors) applyFloor(m, k);
  if (!floors.length && typeof setTimeout === 'function') {
    // The starter's scene can finish loading after setup: look again for a few seconds.
    let tries = 0;
    const again = () => {
      const later = findFloors(world);
      for (const m of later) applyFloor(m, k);
      if (!later.length && ++tries < 6) setTimeout(again, 250 * 2 ** tries);
      else if (!later.length) console.warn('[floor] no floor found (buildRoom, dressSet ground or the starter studio floor): nothing paved');
    };
    setTimeout(again, 250);
  }
  return floors;
}

/** Albedo cap tameFloor uses by default: measured in the emulator under the arcade-targets starter lights (key 2.3,
 * hemisphere 1.15, exposure 1.2, ACES), the studio floor showed at sRGB 228 (v95), 195 at a 0.45 cap and 165-170 at
 * 0.3: a light floor, no longer a white plane. */
export const TAME_ALBEDO = 0.3;

/**
 * Cap the brightness of a floor's materials so it reads as a surface under bright lights: each material is cloned
 * (shared template materials stay as they are) and its colour scaled so a white texel stays at or below `max` linear
 * albedo (default TAME_ALBEDO). For floors the app keeps from a template (the starters' studio floor and stage: pale
 * clay at ~0.8 albedo showed as a white plane).
 */
export function tameFloor<T extends Object3D>(obj: T, max = TAME_ALBEDO): T {
  const done = new Map<Material, Material>();
  obj.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const tame = (mat: Material): Material => {
      const hit = done.get(mat);
      if (hit) return hit;
      let out = mat;
      const c = (mat as { color?: { r: number; g: number; b: number } }).color;
      if (c) {
        // A texture's brightest texels are near white; a plain colour is its own brightest value.
        const top = (mat as { map?: unknown }).map ? 1 : Math.max(c.r, c.g, c.b);
        if (top > max) {
          out = mat.clone();
          out.userData = { ...mat.userData, tamedFloor: max };
          delete out.userData.iwsdkSceneMaterialPooled;
          (out as unknown as { color: { multiplyScalar(k: number): void } }).color.multiplyScalar(max / top);
        }
      }
      done.set(mat, out);
      return out;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(tame) : tame(mesh.material);
  });
  return obj;
}
