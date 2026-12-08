/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * LOOK layer: semantic material tokens mapped per theme palette.
 *
 *   mat('wood.light')            // cached MeshStandardMaterial for the current theme
 *   setTheme('cozyWood')         // later mat() calls (and makeAsset) use the cozy palette
 *   M('#ff8800') / M(0xff8800)   // raw colours still work (satin finish)
 *
 * Every look material has `vertexColors: true`: vertex colours act as a multiplier
 * (fake AO, wood grain, gradients) on top of the token colour. Geometry without a
 * colour attribute is fine inside the asset builder (it fills white). Use the
 * `vc.*` tokens (white base) when vertex colours carry absolute colours.
 */

import {
  BackSide,
  type BufferGeometry,
  Box3,
  BufferAttribute,
  Color,
  type ColorRepresentation,
  DoubleSide,
  FrontSide,
  type Mesh,
  MeshStandardMaterial,
  type Object3D,
  Vector3,
} from '@iwsdk/core';

export type Finish =
  | 'matte'
  | 'satin'
  | 'gloss'
  | 'plastic'
  | 'ceramic'
  | 'lacquer'
  | 'metal'
  | 'brushed'
  | 'iron'
  | 'chrome'
  | 'gold'
  | 'glass'
  | 'tinted'
  | 'water'
  | 'liquid'
  | 'glow'
  | 'lit'
  | 'screen'
  | 'flat'
  | 'gem'
  | 'leaf'
  | 'rubber'
  | 'cloth'
  | 'velvet'
  | 'skin'
  | 'paper'
  | 'ghost';

const FINISH: Record<Finish, [roughness: number, metalness: number]> = {
  matte: [0.85, 0],
  satin: [0.55, 0],
  gloss: [0.3, 0],
  plastic: [0.42, 0],
  ceramic: [0.22, 0],
  lacquer: [0.16, 0],
  metal: [0.34, 0.5],
  brushed: [0.44, 0.4],
  iron: [0.58, 0.35],
  chrome: [0.16, 0.7],
  gold: [0.32, 0.55],
  glass: [0.05, 0],
  tinted: [0.12, 0],
  water: [0.08, 0],
  liquid: [0.2, 0],
  glow: [0.4, 0],
  lit: [0.6, 0],
  screen: [0.25, 0],
  flat: [0.88, 0],
  gem: [0.18, 0.1],
  leaf: [0.7, 0],
  rubber: [0.92, 0],
  cloth: [0.97, 0],
  velvet: [1, 0],
  skin: [0.62, 0],
  paper: [0.9, 0],
  ghost: [0.5, 0],
};

/** A token value: colour plus finish, with optional opacity / emissive strength overrides. */
export interface TokenSpec {
  c: number;
  f: Finish;
  /** Opacity for transparent finishes. */
  o?: number;
  /** Emissive intensity override (glow / lit). */
  e?: number;
}

const T = (c: number, f: Finish, extra: Partial<TokenSpec> = {}): TokenSpec => ({ c, f, ...extra });

/** Baseline palette (theme `casual`): warm, slightly desaturated casual-game colours. */
const BASE = {
  // woods
  'wood.light': T(0xdcb07c, 'satin'),
  'wood.mid': T(0xb97c48, 'satin'),
  'wood.dark': T(0x7e5132, 'satin'),
  'wood.raw': T(0xe4c99c, 'matte'),
  'wood.painted': T(0xf1ebde, 'satin'),
  bamboo: T(0xd8c07e, 'satin'),
  // metals
  'metal.steel': T(0xc6ccd4, 'metal'),
  'metal.brushed': T(0xb8bec6, 'brushed'),
  'metal.dark': T(0x5a5f68, 'metal'),
  'metal.iron': T(0x4f4b47, 'iron'),
  'metal.brass': T(0xd9a441, 'gold'),
  'metal.copper': T(0xc87a4a, 'metal'),
  'metal.chrome': T(0xe8ecf0, 'chrome'),
  'metal.gold': T(0xf1b43a, 'gold'),
  // painted / plastic man-made surfaces
  'paint.primary': T(0xe2523f, 'satin'),
  'paint.secondary': T(0x2f9e96, 'satin'),
  'paint.accent': T(0xf5c84a, 'satin'),
  'paint.white': T(0xf3efe6, 'satin'),
  'paint.dark': T(0x2e3038, 'satin'),
  'plastic.primary': T(0xe2523f, 'plastic'),
  'plastic.secondary': T(0x2f9e96, 'plastic'),
  'plastic.accent': T(0xf5c84a, 'plastic'),
  'plastic.white': T(0xf2f0ea, 'plastic'),
  'plastic.grey': T(0x9a9ea7, 'plastic'),
  'plastic.dark': T(0x34363d, 'plastic'),
  'rubber.black': T(0x2a2b2f, 'rubber'),
  'rubber.grip': T(0x3a3c42, 'rubber'),
  'rubber.accent': T(0xe2523f, 'rubber'),
  // textiles, paper, leather
  'fabric.primary': T(0xe2523f, 'cloth'),
  'fabric.secondary': T(0x2f9e96, 'cloth'),
  'fabric.accent': T(0xf5c84a, 'cloth'),
  'fabric.light': T(0xf3e7d0, 'cloth'),
  'fabric.dark': T(0x2d3f68, 'cloth'),
  'fabric.denim': T(0x46618c, 'cloth'),
  'fabric.velvet': T(0x9e2235, 'velvet'),
  leather: T(0x7a4a2c, 'satin'),
  'paper.kraft': T(0xc49a6c, 'paper'),
  'paper.white': T(0xf4f1ea, 'paper'),
  'paper.money': T(0x9cc59a, 'paper'),
  cardboard: T(0xc69c6d, 'paper'),
  cotton: T(0xfbfaf6, 'cloth'),
  straw: T(0xd8b65e, 'matte'),
  // ceramics, glass, lacquer
  'ceramic.white': T(0xf2efe8, 'ceramic'),
  'ceramic.glaze': T(0x3f7fa0, 'ceramic'),
  'ceramic.dark': T(0x2e2724, 'ceramic'),
  'ceramic.celadon': T(0x9fbfa6, 'ceramic'),
  'ceramic.clay': T(0xc99872, 'matte'),
  'ceramic.terracotta': T(0xc9683f, 'matte'),
  'lacquer.black': T(0x1b191c, 'lacquer'),
  'lacquer.red': T(0x9c2a20, 'lacquer'),
  'glass.clear': T(0xdff2f5, 'glass'),
  'glass.tinted': T(0x7fb8a8, 'tinted'),
  'glass.amber': T(0xb8742a, 'tinted'),
  // liquids
  'liquid.water': T(0x9ad3ef, 'water', { o: 0.8 }),
  'liquid.tea': T(0x7fae3e, 'liquid'),
  'liquid.coffee': T(0x4a2c1a, 'liquid'),
  'liquid.milk': T(0xf4efe6, 'liquid'),
  'liquid.juice': T(0xf2a33a, 'liquid'),
  'liquid.glue': T(0xf7f6f0, 'liquid'),
  // emissive meaning
  'glow.interact': T(0x5fe0ff, 'glow'),
  'glow.hot': T(0xff7a2a, 'glow'),
  'glow.ok': T(0x5be37a, 'glow'),
  'glow.bad': T(0xff4a4a, 'glow'),
  'glow.warm': T(0xffd38a, 'lit', { e: 0.9 }),
  'glow.screen': T(0x7fd8ff, 'screen'),
  // people
  'skin.pale': T(0xf6d7c3, 'skin'),
  'skin.light': T(0xf0c3a0, 'skin'),
  'skin.tan': T(0xd9a27c, 'skin'),
  'skin.mid': T(0xc0855a, 'skin'),
  'skin.brown': T(0x8d5a3b, 'skin'),
  'skin.deep': T(0x5e3a26, 'skin'),
  'hair.black': T(0x24211f, 'satin'),
  'hair.brown': T(0x5a3825, 'satin'),
  'hair.auburn': T(0x8a3f22, 'satin'),
  'hair.blond': T(0xe0b866, 'satin'),
  'hair.grey': T(0xb9b6b2, 'satin'),
  'hair.dyed': T(0x7a5bd6, 'satin'),
  // nature
  'foliage.leaf': T(0x6aac46, 'leaf'),
  'foliage.dark': T(0x3e7f3d, 'leaf'),
  'foliage.light': T(0x9ccc5a, 'leaf'),
  'foliage.dry': T(0xb59a52, 'leaf'),
  'foliage.flower': T(0xf28db1, 'leaf'),
  bark: T(0x6c4a33, 'flat'),
  'stone.light': T(0xb9b4aa, 'flat'),
  'stone.dark': T(0x7c7870, 'flat'),
  'stone.marble': T(0xece8e0, 'satin'),
  'stone.brick': T(0xb5573f, 'matte'),
  soil: T(0x4b3425, 'flat'),
  sand: T(0xe7d09c, 'flat'),
  grass: T(0x7cb24f, 'flat'),
  snow: T(0xf4f8fb, 'satin'),
  'water.sea': T(0x2f8fb0, 'water', { o: 0.82 }),
  'water.canal': T(0x2f7f78, 'water', { o: 0.86 }),
  // food
  'food.waffle': T(0xd9a05b, 'matte'),
  'food.vanilla': T(0xf6e7c1, 'satin'),
  'food.chocolate': T(0x6b3e26, 'satin'),
  'food.strawberry': T(0xf3a3b5, 'satin'),
  'food.mint': T(0xa8e6c9, 'satin'),
  'food.cherry': T(0xc8102e, 'gloss'),
  'food.apple': T(0xd8342a, 'gloss'),
  'food.appleGreen': T(0x8cc63e, 'gloss'),
  'food.orange': T(0xf28a1e, 'satin'),
  'food.lemon': T(0xf3d23a, 'satin'),
  'food.greens': T(0x5fa83a, 'leaf'),
  'food.bread': T(0xd49a55, 'matte'),
  'food.matcha': T(0x9cc25a, 'matte'),
  // character details
  ink: T(0x1e1f24, 'satin'),
  'eye.white': T(0xfbfbfb, 'gloss'),
  'mouth.dark': T(0x5a1f24, 'satin'),
  blush: T(0xf2a0a0, 'skin'),
  ghost: T(0xf2f4ff, 'ghost', { e: 0.22 }),
  // v95: a soft self-lit white, more see-through: at a night stall the lit 50% white read as grey blobs over the order
  // panel (Muse round 2 ramen s2 judges: "steam renders as grey hexagonal blobs").
  steam: T(0xffffff, 'satin', { o: 0.36, e: 0.4 }),
  // absolute vertex colours (white base)
  'vc.matte': T(0xffffff, 'matte'),
  'vc.satin': T(0xffffff, 'satin'),
  'vc.gloss': T(0xffffff, 'gloss'),
  'vc.flat': T(0xffffff, 'flat'),
  'vc.leaf': T(0xffffff, 'leaf'),
} satisfies Record<string, TokenSpec>;

export type Token = keyof typeof BASE;
export const TOKENS = Object.keys(BASE) as Token[];

/** Anything that resolves to a material: a token, a CSS/hex colour, or a ready material. */
export type Look = Token | (string & {}) | number | MeshStandardMaterial;

// ------------------------------------------------------------------ themes

export const THEMES = [
  'casual',
  'cozyWood',
  'brightRetail',
  'neonNight',
  'carnival',
  'nature',
  'beach',
  'snow',
  'lab',
  'medieval',
  'space',
  'haunted',
  'venetian',
] as const;
export type ThemeName = (typeof THEMES)[number];

interface ThemeDef {
  desc: string;
  /** Token colour overrides (hex) or full specs. */
  set?: Partial<Record<Token, number | TokenSpec>>;
  /** Applied to every token colour that the theme does not override. */
  grade?: { sat?: number; light?: number; tint?: number; tintAmount?: number };
  /** Multiplier on emissive strength. */
  glow?: number;
}

/** Fill the paint/plastic/fabric families from three theme colours. */
function family(primary: number, secondary: number, accent: number, light?: number, dark?: number): Partial<Record<Token, number>> {
  const out: Partial<Record<Token, number>> = {
    'paint.primary': primary,
    'paint.secondary': secondary,
    'paint.accent': accent,
    'plastic.primary': primary,
    'plastic.secondary': secondary,
    'plastic.accent': accent,
    'fabric.primary': primary,
    'fabric.secondary': secondary,
    'fabric.accent': accent,
    'rubber.accent': primary,
  };
  if (light !== undefined) out['fabric.light'] = light;
  if (dark !== undefined) out['fabric.dark'] = dark;
  return out;
}

const THEME_DEFS: Record<ThemeName, ThemeDef> = {
  casual: { desc: 'default warm, slightly desaturated casual-game colours' },
  cozyWood: {
    desc: 'honey woods, cream, sage, rust, brass: cafe, tea room, bakery, workshop',
    set: {
      ...family(0xc2694b, 0x8fae8b, 0xd9a441, 0xf1e4cc, 0x5a4636),
      'wood.light': 0xe2b77f,
      'wood.mid': 0xc08a52,
      'wood.dark': 0x8a5a36,
      'paint.white': 0xf4ead8,
      'metal.steel': 0xcac3b8,
      'ceramic.glaze': 0x8fae8b,
    },
  },
  brightRetail: {
    desc: 'white and pale grey with one strong brand blue: shops, showrooms, configurators',
    set: {
      ...family(0x2f6fe4, 0xdfe3e8, 0xffc531, 0xf7f8fa, 0x22324f),
      'wood.light': 0xe8d3b5,
      'wood.mid': 0xcfae86,
      'paint.white': 0xf7f8fa,
      'plastic.white': 0xfafbfc,
      'ceramic.glaze': 0x2f6fe4,
    },
  },
  neonNight: {
    desc: 'near-black surfaces with magenta / cyan / amber emissive accents: club, arcade, night market',
    set: {
      ...family(0xd02a9a, 0x1fb8d0, 0xffb020, 0x3a3346, 0x15141c),
      'paint.white': 0x2c2a36,
      'plastic.white': 0x34313f,
      'paint.dark': 0x121118,
      'wood.light': 0x8a6a56,
      'wood.mid': 0x6a4a3a,
      'wood.dark': 0x3e2b24,
      'glow.interact': 0x2ff3ff,
      'glow.warm': 0xff5fd0,
    },
    grade: { light: 0.85 },
    glow: 1.6,
  },
  carnival: {
    desc: 'red/white stripes, sunny yellow, sky blue, warm bulbs: midway booths, circus',
    set: { ...family(0xe8322e, 0x2e8fe0, 0xffd23a, 0xfaf6ee, 0x2a3f8f), 'wood.light': 0xe3a463, 'wood.mid': 0xc9834a },
    grade: { sat: 1.12 },
  },
  nature: {
    desc: 'grass greens, bark browns, flower accents: park, meadow, garden, forest',
    set: { ...family(0x5e8f3e, 0x8a6a46, 0xf2b33a, 0xefe6cf, 0x3f5a35), 'wood.mid': 0xa8774a },
  },
  beach: {
    desc: 'sand, turquoise water, coral, driftwood: beach, sandcastle',
    set: {
      ...family(0x2fb5c4, 0xf2d6a2, 0xff7e5f, 0xfbf7ee, 0x1f6f8a),
      'wood.light': 0xd8c8ae,
      'wood.mid': 0xb9a17e,
      'wood.dark': 0x8a7458,
    },
    grade: { light: 1.04 },
  },
  snow: {
    desc: 'blue-white, pine green, red accents: snowball, ski, sled',
    set: {
      ...family(0xc8302e, 0x2a5c7a, 0xf4f8fb, 0xf4f8fb, 0x24384a),
      'foliage.leaf': 0x3f7a55,
      'foliage.dark': 0x2a5a42,
      'stone.light': 0xc9d3dc,
      'stone.dark': 0x8a96a2,
      grass: 0xe8f0f6,
    },
    grade: { tint: 0xdfeaff, tintAmount: 0.08 },
  },
  lab: {
    desc: 'clean white, steel, cyan indicator glow, hazard yellow: lab, clinic, station',
    set: {
      ...family(0xf2f4f6, 0x9aa4ad, 0xf5c400, 0xeef2f5, 0x33404d),
      'plastic.primary': 0xf4f6f8,
      'fabric.primary': 0xeef2f5,
      'glow.interact': 0x38e1ff,
      'paint.white': 0xf6f8fa,
    },
  },
  medieval: {
    desc: 'stone greys, dark wood, iron, banner red/blue/gold: castle, forge, alchemy',
    set: {
      ...family(0x8c2b2b, 0x2b4c8c, 0xd4a73a, 0xe8dcc0, 0x3a2e28),
      'wood.light': 0xb08a5e,
      'wood.mid': 0x8a6440,
      'wood.dark': 0x5a3f28,
      'metal.steel': 0x9aa0a6,
      'paint.white': 0xe6dcc6,
    },
    grade: { sat: 0.9 },
  },
  space: {
    desc: 'white panels, gunmetal, cyan / orange emissive: station, cockpit, planets',
    set: {
      ...family(0xe9edf2, 0x4a5260, 0xff8a2a, 0xdfe4ea, 0x2a2f38),
      'plastic.dark': 0x3a404b,
      'glow.interact': 0x40e8ff,
      'glow.hot': 0xff8a2a,
    },
    glow: 1.2,
  },
  haunted: {
    desc: 'desaturated purple-greys with sickly green glow: haunted house, ghosts',
    set: {
      ...family(0x6a5a6e, 0x4f5a52, 0x9c8a4a, 0xbdb6a8, 0x2a2430),
      'glow.interact': 0x9cff5a,
      'glow.warm': 0xffb45a,
      ghost: { c: 0xe6f2ff, f: 'ghost', e: 0.45 },
    },
    grade: { sat: 0.5, light: 0.82, tint: 0x6a5a7a, tintAmount: 0.14 },
  },
  venetian: {
    desc: 'ochre / terracotta / rose facades, teal water, bordeaux and gold: canal, gondola',
    set: {
      ...family(0xc8693f, 0x2e7d7a, 0xe8b04a, 0xf0e0c0, 0x2a2a3a),
      'fabric.primary': 0x9e2235,
      'stone.light': 0xe4d3b5,
      'stone.marble': 0xf0e8da,
      'paint.white': 0xf1e6cf,
    },
  },
};

let current: ThemeName = 'casual';

/** Switch the palette used by mat() and makeAsset() from now on. Existing objects keep theirs (see applyTheme). */
export function setTheme(theme: ThemeName): void {
  if (!THEME_DEFS[theme]) throw new Error(`setTheme: unknown theme "${theme}". Themes: ${THEMES.join(', ')}`);
  current = theme;
}

export function getTheme(): ThemeName {
  return current;
}

export function themeInfo(theme: ThemeName = current): { theme: ThemeName; desc: string } {
  return { theme, desc: THEME_DEFS[theme].desc };
}

export function isToken(x: unknown): x is Token {
  return typeof x === 'string' && x in BASE;
}

const _c = new Color();
const _hsl = { h: 0, s: 0, l: 0 };

/** Resolved token for a theme: colour and finish after theme overrides and grading. */
export function tokenSpec(token: Token, theme: ThemeName = current): TokenSpec {
  const def = THEME_DEFS[theme];
  const base = BASE[token] as TokenSpec;
  const o = def.set?.[token];
  if (o !== undefined) return typeof o === 'number' ? { ...base, c: o } : o;
  const g = def.grade;
  if (!g || token.startsWith('vc.')) return base;
  _c.setHex(base.c);
  if (g.sat !== undefined || g.light !== undefined) {
    _c.getHSL(_hsl);
    _c.setHSL(_hsl.h, Math.min(1, _hsl.s * (g.sat ?? 1)), Math.min(1, _hsl.l * (g.light ?? 1)));
  }
  if (g.tint !== undefined) _c.lerp(new Color(g.tint), g.tintAmount ?? 0.1);
  return { ...base, c: _c.getHex() };
}

/** The colour of a token in a theme (handy for UI panels that should match the props). */
export function tokenColor(token: Token, theme: ThemeName = current): Color {
  return new Color(tokenSpec(token, theme).c);
}

// ------------------------------------------------------------------ materials

const MATS = new Map<string, MeshStandardMaterial>();

/**
 * A material name that is safe inside GLSL. three.js writes `#define SHADER_NAME <material.name>` verbatim into every
 * program it compiles, and Quest's (Adreno) preprocessor rejects tokens such as the `2ea05a` in "look:#2ea05a|satin"
 * ("Invalid Floating point exponent"). The failed program is cached under a key that ignores the name, so every
 * other material sharing that shader variant draws nothing too (balloon darts on Quest: the booth and all five darts
 * vanished, 44 GLSL errors; the emulator's desktop GL accepted it). Names the kit makes are therefore one GLSL
 * identifier: letters, digits and underscores, starting with a letter, readable and stable:
 * 'look:#2ea05a|satin' -> 'look_2ea05a_satin', 'look:casual:wood.light' -> 'look_casual_wood_light'.
 */
export function shaderSafeName(name: string): string {
  const s = String(name ?? '')
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/_{2,}/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!s) return '';
  return /^[A-Za-z]/.test(s) ? s : `m_${s}`;
}

/** Give every material under `obj` a shader-safe name (see shaderSafeName). Cheap; materials are shared, so idempotent. */
export function safeMaterialNames(obj: Object3D): Object3D {
  obj.traverse((o) => {
    const mesh = o as Mesh;
    for (const m of [mesh.material].flat() as ({ name?: string } | undefined)[]) {
      if (m && typeof m.name === 'string' && m.name) {
        const safe = shaderSafeName(m.name);
        if (safe !== m.name) m.name = safe;
      }
    }
  });
  return obj;
}

function build(color: number, finish: Finish, opts: { o?: number; e?: number; glow?: number; double?: boolean }): MeshStandardMaterial {
  const [roughness, metalness] = FINISH[finish];
  const transparent = finish === 'glass' || finish === 'water' || finish === 'tinted' || opts.o !== undefined;
  const m = new MeshStandardMaterial({
    color,
    roughness,
    metalness,
    vertexColors: true,
    flatShading: finish === 'flat' || finish === 'gem',
    side: opts.double || finish === 'leaf' || finish === 'glass' || finish === 'tinted' || finish === 'velvet' ? DoubleSide : FrontSide,
  });
  // double-sided sheets self-shadow (acne) when both faces cast: cast from the back faces only, like single-sided ones
  if (m.side === DoubleSide) m.shadowSide = BackSide;
  if (transparent) {
    m.transparent = true;
    m.opacity = opts.o ?? (finish === 'glass' ? 0.24 : finish === 'water' ? 0.72 : 0.6);
    m.depthWrite = finish === 'water' || finish === 'liquid';
  }
  const g = opts.glow ?? 1;
  if (finish === 'glow' || finish === 'lit' || finish === 'gem' || finish === 'ghost' || opts.e !== undefined) {
    m.emissive = new Color(color);
    const e = opts.e ?? (finish === 'glow' ? 1.3 : finish === 'lit' ? 0.35 : finish === 'ghost' ? 0.2 : 0.16);
    m.emissiveIntensity = e * g;
  }
  if (finish === 'gold') {
    m.emissive = new Color(color);
    m.emissiveIntensity = 0.08;
  }
  if (finish === 'screen') {
    m.color = new Color(0x0e1622);
    m.emissive = new Color(color);
    m.emissiveIntensity = 0.75 * g;
  }
  return m;
}

/**
 * Cached material for a token in the current (or given) theme. Shared: never
 * mutate it, clone first. `double` gives a double-sided variant (cloth, paper).
 */
export function mat(token: Token, opts: { theme?: ThemeName; double?: boolean } = {}): MeshStandardMaterial {
  const theme = opts.theme ?? current;
  const key = `${theme}|${token}${opts.double ? '|2' : ''}`;
  let m = MATS.get(key);
  if (m) return m;
  const s = tokenSpec(token, theme);
  m = build(s.c, s.f, { o: s.o, e: s.e, glow: THEME_DEFS[theme].glow, double: opts.double });
  m.name = shaderSafeName(`look_${theme}_${token}`);
  m.userData.token = token;
  m.userData.theme = theme;
  if (opts.double) m.userData.double = true;
  MATS.set(key, m);
  return m;
}

/** Cached material for a raw colour (keeps vertex-colour multiply like tokens do). */
export function colorMat(color: ColorRepresentation, finish: Finish = 'satin', double = false): MeshStandardMaterial {
  const hex = new Color(color).getHex();
  const key = `#${hex.toString(16)}|${finish}${double ? '|2' : ''}`;
  let m = MATS.get(key);
  if (m) return m;
  m = build(hex, finish, { double });
  m.name = shaderSafeName(`look_${hex.toString(16).padStart(6, '0')}_${finish}${double ? '_ds' : ''}`);
  MATS.set(key, m);
  return m;
}

/**
 * Resolve any Look to a material. A raw colour takes `finish` (default satin);
 * use this to honour a caller's colour override while keeping a token's finish.
 */
export function M(look: Look, finish?: Finish, double = false): MeshStandardMaterial {
  if (typeof look === 'object') return look;
  if (isToken(look)) {
    if (!finish) return mat(look, { double });
    const s = tokenSpec(look);
    return s.f === finish ? mat(look, { double }) : colorMat(s.c, finish, double);
  }
  return colorMat(look, finish ?? 'satin', double);
}

/** Finish of a token (for colour overrides that should keep it). */
export function finishOf(look: Look): Finish | undefined {
  if (isToken(look)) return tokenSpec(look).f;
  if (typeof look === 'object') return undefined;
  return undefined;
}

/** Same material, double-sided (cached). */
export function doubleSided(look: Look): MeshStandardMaterial {
  if (isToken(look)) return mat(look, { double: true });
  const m = M(look);
  if (m.side === DoubleSide) return m;
  const key = `${m.uuid}|2`;
  let d = MATS.get(key);
  if (!d) {
    d = m.clone();
    d.side = DoubleSide;
    d.name = shaderSafeName(`${m.name || 'look'}_ds`);
    MATS.set(key, d);
  }
  return d;
}

/** Re-skin an existing object to another theme: swaps every token material for that theme's version. */
export function applyTheme(obj: Object3D, theme: ThemeName = current): void {
  obj.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const swap = (m: MeshStandardMaterial) => {
      const token = m.userData?.token as Token | undefined;
      return token ? mat(token, { theme, double: !!m.userData.double }) : m;
    };
    if (Array.isArray(mesh.material)) mesh.material = (mesh.material as MeshStandardMaterial[]).map(swap);
    else mesh.material = swap(mesh.material as MeshStandardMaterial);
  });
  obj.userData.theme = theme;
}

// ------------------------------------------------------------------ vertex-colour helpers

function colorAttr(g: BufferGeometry): BufferAttribute {
  let c = g.getAttribute('color') as BufferAttribute | undefined;
  if (!c) {
    c = new BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).fill(1), 3);
    g.setAttribute('color', c);
  }
  return c;
}

/**
 * Multiply vertex colours by fn(x, y, z) (a grey factor or an [r, g, b] factor).
 * Works on any geometry; creates a white colour attribute first if needed.
 */
export function tint(g: BufferGeometry, fn: (x: number, y: number, z: number) => number | [number, number, number]): BufferGeometry {
  const p = g.getAttribute('position');
  const c = colorAttr(g);
  for (let i = 0; i < p.count; i++) {
    const f = fn(p.getX(i), p.getY(i), p.getZ(i));
    if (typeof f === 'number') c.setXYZ(i, c.getX(i) * f, c.getY(i) * f, c.getZ(i) * f);
    else c.setXYZ(i, c.getX(i) * f[0], c.getY(i) * f[1], c.getZ(i) * f[2]);
  }
  c.needsUpdate = true;
  return g;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export interface AoOptions {
  /** 0..1, default 0.35. */
  strength?: number;
  /** Height of the contact-darkening band (m). Default: 18 % of the object height, 2-30 cm. */
  band?: number;
  /** Darken surfaces that face the object's vertical axis (bowl insides, recesses). Default true. */
  cavity?: boolean;
}

const _v = new Vector3();
const _n = new Vector3();

/**
 * Fake ambient occlusion baked into vertex colours: darkens the bottom band and
 * downward / inward-facing surfaces and lifts the top a little. Bakes in the
 * object's current pose; call it once after building (makeAsset does this for
 * props taller than ~30 cm unless `ao: false`).
 */
export function ao(obj: Object3D, opts: AoOptions = {}): void {
  const s = opts.strength ?? 0.35;
  if (s <= 0) return;
  obj.updateMatrixWorld(true);
  const inv = obj.matrixWorld.clone().invert();
  const box = new Box3();
  const meshes: Mesh[] = [];
  obj.traverse((o) => {
    const m = o as Mesh;
    if (m.isMesh && m.visible && (m.material as MeshStandardMaterial).vertexColors && !(m.material as MeshStandardMaterial).transparent) meshes.push(m);
  });
  for (const m of meshes) {
    const rel = inv.clone().multiply(m.matrixWorld);
    const p = m.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) box.expandByPoint(_v.fromBufferAttribute(p, i).applyMatrix4(rel));
  }
  if (box.isEmpty()) return;
  const H = Math.max(1e-3, box.max.y - box.min.y);
  const band = opts.band ?? Math.min(0.3, Math.max(0.02, H * 0.18));
  const cx = (box.min.x + box.max.x) / 2;
  const cz = (box.min.z + box.max.z) / 2;
  const cavity = opts.cavity ?? true;
  for (const m of meshes) {
    const g = m.geometry;
    const rel = inv.clone().multiply(m.matrixWorld);
    const nm = new Vector3();
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const c = colorAttr(g);
    const e = rel.elements;
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i).applyMatrix4(rel);
      if (n) {
        _n.fromBufferAttribute(n, i);
        // rotate the normal by the upper 3x3 (uniform-ish scale assumed)
        nm.set(e[0] * _n.x + e[4] * _n.y + e[8] * _n.z, e[1] * _n.x + e[5] * _n.y + e[9] * _n.z, e[2] * _n.x + e[6] * _n.y + e[10] * _n.z).normalize();
      } else nm.set(0, 1, 0);
      const y = _v.y - box.min.y;
      let f = 1 - s * (1 - smooth(0, band, y)) * 0.85;
      f *= 1 - 0.3 * s * Math.max(0, -nm.y);
      f *= 1 + 0.12 * s * smooth(0.8, 1, y / H) * Math.max(0, nm.y);
      if (cavity) {
        const rx = _v.x - cx;
        const rz = _v.z - cz;
        const rl = Math.hypot(rx, rz);
        if (rl > 1e-4) {
          const inward = -(nm.x * rx + nm.z * rz) / rl;
          if (inward > 0.2) f *= 1 - 0.45 * s * (inward - 0.2) * (1 - 0.5 * (y / H));
        }
      }
      c.setXYZ(i, c.getX(i) * f, c.getY(i) * f, c.getZ(i) * f);
    }
    c.needsUpdate = true;
  }
}
