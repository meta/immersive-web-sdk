/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * ASSETS layer: composed objects with named parts, standard anchors, states and colour slots.
 *
 *   const kettle = makeAsset('kettle', { variant: 'tetsubin' });
 *   getAnchor(kettle, 'spout');            // empty at the spout, +Z = pour direction
 *   setAssetState(kettle, 'pour', 1);      // tilts it and shows the stream
 *
 * Every asset: real metres, origin at the base centre (y = 0), front +Z,
 * merged per material, deterministic and DOM-free (labels apart: see setDrawText).
 */

import {
  Box3,
  BoxGeometry,
  type BufferGeometry,
  type Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  Quaternion,
  Vector3,
} from '@iwsdk/core';
import { rng, type V3 } from './core.js';
import { CATEGORY_FILES } from './assets/categories.js';
import { B, type BuildCtx, type StateValue } from './builder.js';
import { ao, finishOf, getTheme, isToken, type Look, M, safeMaterialNames, setTheme, type ThemeName, type Token } from './look.js';

export type { BuildCtx, StateValue } from './builder.js';

export type AssetCategory =
  | 'tools'
  | 'kitchen'
  | 'shop'
  | 'sports'
  | 'music'
  | 'vehicles'
  | 'characters'
  | 'creatures'
  | 'buildings'
  | 'nature'
  | 'furniture'
  | 'lab'
  | 'space'
  | 'game';

export const CATEGORIES: readonly AssetCategory[] = [
  'tools',
  'kitchen',
  'shop',
  'sports',
  'music',
  'vehicles',
  'characters',
  'creatures',
  'buildings',
  'nature',
  'furniture',
  'lab',
  'space',
  'game',
];

/** The standard anchor vocabulary. Assets use exactly these names so held / toucher / goal-zone / fx can rely on them. */
export const ANCHORS = {
  grip: 'where the hand holds (+Y along the handle towards the business end, +Z forward)',
  grip2: 'second hand for two-handed tools (saw, oar, broom, axe)',
  tip: 'business end: hit-test point',
  strike: 'striking face of a hammer / mallet',
  edge: 'cutting edge centre (+Z = cutting direction)',
  aim: 'direction of fire or spray (+Z)',
  spout: 'where liquid leaves when tilted (+Z = pour direction)',
  inside: 'container origin (floor of the interior)',
  surface: 'liquid / fill surface (moves with the fill state)',
  top: 'where to place things on top',
  shelfN: 'shelf N placement point',
  tierN: 'tier N placement point',
  slotN: 'slot / compartment N',
  seat: 'where a player or NPC sits',
  standOn: 'where a player or NPC stands',
  eye: 'eye point for a seated / standing rider',
  mountN: 'snap socket N for assembly',
  pivot: 'moving sub-part pivot (also hinge, axle)',
  hinge: 'hinge pivot of a lid or door',
  axle: 'wheel / rotor axle pivot',
  label: 'text slot (a plane mesh; see setLabel)',
  hit: 'simplified invisible collider (makeAsset({ hit: true }))',
  handL: 'character left hand attach point',
  handR: 'character right hand attach point',
  head: 'character head (hit target, look-at)',
  hat: 'top of the head for hats',
  mouth: 'mouth attach point (carry, eat)',
} as const;

/** Triangle budgets (TAXONOMY 2b). */
export const BUDGET = { held: 3000, medium: 8000, large: 25000, character: 6000, crowd: 2000 } as const;
export type Budget = keyof typeof BUDGET;

export type ToolShape = 'stick' | 'compact' | 'shield' | 'nozzle';

export interface ToolMeta {
  /** held.holdTool shape hint. */
  shape: ToolShape;
  /** Local direction the business end points (props `toolForward`). */
  forward: V3;
  /** Grip anchor name (default 'grip'). */
  grip?: string;
  /** Tip anchor name (default 'tip'). */
  tip?: string;
  /** Second-hand anchor for two-handed tools (usually 'grip2'). */
  twoHanded?: string;
}

export interface StateApi {
  root: Object3D;
  variant: string;
  part(name: string): Object3D | undefined;
}

export interface StateDef {
  desc: string;
  default: StateValue;
  /** Allowed values for string states. */
  values?: readonly string[];
  /** Range for numeric states. */
  range?: readonly [number, number];
  apply(obj: Object3D, value: StateValue, api: StateApi): void;
}

export interface AssetDef {
  desc: string;
  category: AssetCategory;
  /** Extra search words for listAssets / planners. */
  tags?: readonly string[];
  variants?: readonly string[];
  /** Colour slots: slot name -> default token. makeAsset({ slots: { body: '#c33' } }) recolours a slot. */
  slots?: Readonly<Record<string, Token>>;
  /** Anchors this asset guarantees (documentation; makeAsset warns in dev if one is missing). */
  anchors?: readonly string[];
  tool?: ToolMeta;
  states?: Readonly<Record<string, StateDef>>;
  /** Suggested scale factor for gameplay readability at distance (TAXONOMY 2b hero scale). */
  heroScale?: number;
  /** Triangle budget class (default: from size). */
  budget?: Budget;
  /** Fake-AO strength; default 0.35 for objects taller than 30 cm, 0 below. false = off. */
  ao?: number | false;
  /** Documented asset-specific params (name -> description) for makeAsset({ params }). */
  params?: Readonly<Record<string, string>>;
  /** Extra gallery entries: suffix -> options, e.g. { pouring: { state: { pour: 1 } } } shows as "kettle:pouring". */
  gallery?: Readonly<Record<string, AssetOptions>>;
  build(c: BuildCtx): void;
}

export interface AssetOptions {
  /** One of assetInfo(id).variants (default the first). */
  variant?: string;
  /** Seed for looks / layout randomness (default stable per id + variant). */
  seed?: number;
  /** Uniform scale of the returned group. Keep 1 for furniture and characters. */
  scale?: number;
  /** Theme palette for this asset only (default: the current setTheme()). */
  theme?: ThemeName;
  /** Colour slot overrides: token ('fabric.accent') or CSS / hex colour (keeps the slot's finish). */
  slots?: Record<string, Look>;
  /** Shorthand for the first slot. */
  color?: Look;
  /** Initial states, e.g. { fill: 0.3, lid: 1 }. */
  state?: Record<string, StateValue>;
  /** Asset-specific parameters (see assetInfo(id).params). */
  params?: Record<string, unknown>;
  /** Override fake-AO strength (false = off). */
  ao?: number | false;
  /** Add an invisible box collider named 'hit'. */
  hit?: boolean;
}

export interface AssetInfo {
  id: string;
  desc: string;
  category: AssetCategory;
  tags: string[];
  /** Bounding size [x, y, z] in metres of the default build. */
  size: [number, number, number];
  variants: string[];
  slots: Record<string, Token>;
  anchors: string[];
  parts: string[];
  states: Record<string, { desc: string; default: StateValue; values?: readonly string[]; range?: readonly [number, number] }>;
  params: Record<string, string>;
  tool?: ToolMeta;
  heroScale?: number;
  tris: number;
  /** One-line summary for docs and planners. */
  line: string;
}

// ------------------------------------------------------------------ registry

/** A category file exports one of these: asset id -> definition. */
export type AssetCatalog = Record<string, AssetDef>;

const DEFS = new Map<string, AssetDef>();

export type AssetId = string;

/** Register (or replace) an asset so makeAsset / setAssetState / listAssets know it. */
export function defineAsset(id: string, def: AssetDef): void {
  if (DEFS.has(id) && DEFS.get(id) !== def) console.warn(`defineAsset: "${id}" is defined twice; the later definition wins`);
  DEFS.set(id, def);
  infoCache.delete(id);
}

/** Register every asset of a catalog (a category file's export). */
export function defineAssets(catalog: AssetCatalog): void {
  for (const [id, def] of Object.entries(catalog)) defineAsset(id, def);
}

/** The definition of an asset (read-only use: docs, planners, galleries). */
export function assetDef(id: AssetId): AssetDef | undefined {
  return DEFS.get(id);
}

/**
 * Gallery / showcase entries: every asset once, plus the extra variants and
 * states each definition lists in `gallery` (named "<id>:<suffix>").
 */
export function galleryEntries(filter?: AssetCategory | (string & {})): { name: string; id: string; opts: AssetOptions }[] {
  const out: { name: string; id: string; opts: AssetOptions }[] = [];
  for (const id of listAssets(filter)) {
    out.push({ name: id, id, opts: {} });
    for (const [suffix, opts] of Object.entries(DEFS.get(id)!.gallery ?? {})) out.push({ name: `${id}:${suffix}`, id, opts });
  }
  return out;
}

function hashId(s: string): number {
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 100003;
  return h;
}

function requireDef(id: string): AssetDef {
  const def = DEFS.get(id);
  if (!def) throw new Error(`makeAsset: unknown asset "${id}". Known: ${[...DEFS.keys()].join(', ')}`);
  return def;
}

const Q_MARK_TO_GRIP = new Quaternion().setFromRotationMatrix(
  new Matrix4().makeBasis(new Vector3(-1, 0, 0), new Vector3(0, 0, -1), new Vector3(0, -1, 0)),
);

/** Build an asset. Returns a Group ready to add to the scene. */
export function makeAsset(id: AssetId, opts: AssetOptions = {}): Group {
  const def = requireDef(id);
  const variants = def.variants ?? [];
  let variant = opts.variant ?? variants[0] ?? '';
  if (variants.length && !variants.includes(variant)) {
    console.warn(`makeAsset('${id}'): unknown variant "${variant}", using "${variants[0]}". Variants: ${variants.join(', ')}`);
    variant = variants[0];
  }
  const prevTheme = getTheme();
  if (opts.theme) setTheme(opts.theme);
  try {
    const seed = opts.seed ?? hashId(id + variant);
    const slotDefaults = def.slots ?? {};
    const overrides: Record<string, Look> = {};
    const firstSlot = Object.keys(slotDefaults)[0];
    if (opts.color !== undefined && firstSlot) overrides[firstSlot] = opts.color;
    Object.assign(overrides, opts.slots ?? {});
    const states: Record<string, StateValue> = {};
    for (const [k, s] of Object.entries(def.states ?? {})) states[k] = s.default;
    for (const [k, v] of Object.entries(opts.state ?? {})) {
      if (!def.states?.[k]) console.warn(`makeAsset('${id}'): unknown state "${k}"`);
      else states[k] = v;
    }
    const slotLook = (name: string): Look => overrides[name] ?? slotDefaults[name];
    const b = new B();
    const ctx: BuildCtx = {
      b,
      id,
      variant,
      seed,
      rnd: rng(seed * 9301 + 49297),
      m(x, fallback) {
        if (typeof x === 'string' && x in slotDefaults) {
          const o = overrides[x];
          const base = fallback ?? slotDefaults[x];
          if (o === undefined) return M(base);
          if (isToken(o) || typeof o === 'object') return M(o);
          return M(o, finishOf(base) ?? finishOf(slotDefaults[x]));
        }
        return M(x);
      },
      slot: (name) => slotLook(name) ?? 'paint.primary',
      overridden: (name) => overrides[name] !== undefined,
      param: <T>(key: string, fallback: T): T => (opts.params && key in opts.params ? (opts.params[key] as T) : fallback),
      state: <T extends StateValue>(key: string): T => states[key] as T,
    };
    def.build(ctx);
    const parts: Record<string, Object3D> = {};
    const root = b.p.build(parts);
    root.name = `asset:${id}${variant ? `:${variant}` : ''}`;
    // pre-state bounds decide default AO and budget
    root.updateMatrixWorld(true);
    const box0 = new Box3().setFromObject(root, true);
    const size0 = box0.getSize(new Vector3());
    const aoStrength = opts.ao ?? def.ao ?? (size0.y >= 0.3 || Math.max(size0.x, size0.z) >= 0.6 ? 0.35 : 0);
    if (aoStrength) ao(root, { strength: aoStrength });
    Object.defineProperty(root.userData, 'parts', { value: parts, enumerable: false, configurable: true, writable: true });
    // Other blocks (fx processState) set states without importing this block: obj.userData.setState?.('lid', 1).
    Object.defineProperty(root.userData, 'setState', {
      value: (key: string, value: StateValue) => setAssetState(root, key, value),
      enumerable: false,
      configurable: true,
      writable: true,
    });
    root.userData.asset = id;
    root.userData.kind = id;
    root.userData.variant = variant;
    root.userData.category = def.category;
    root.userData.theme = getTheme();
    root.userData.states = { ...states };
    if (def.heroScale) root.userData.heroScale = def.heroScale;
    const api: StateApi = { root, variant, part: (n) => getAnchor(root, n) };
    for (const [k, s] of Object.entries(def.states ?? {})) s.apply(root, states[k], api);
    const s = opts.scale ?? 1;
    root.scale.setScalar(s);
    root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(root, true);
    root.userData.size = box.getSize(new Vector3());
    let tris = 0;
    root.traverseVisible((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      const g = m.geometry as BufferGeometry;
      tris += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    });
    root.userData.tris = Math.round(tris);
    root.userData.anchors = Object.keys(parts);
    if (def.tool) {
      const t = def.tool;
      const g = getAnchor(root, t.grip ?? 'grip');
      root.userData.tool = {
        ...t,
        grip: g ? [+g.position.x.toFixed(4), +g.position.y.toFixed(4), +g.position.z.toFixed(4)] : undefined,
        gripName: t.grip ?? 'grip',
        tip: t.tip ?? 'tip',
      };
      root.userData.toolShape = t.shape;
      root.userData.toolForward = t.forward;
    }
    if (opts.hit) {
      const hit = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ visible: false }));
      hit.name = 'hit';
      const c = box.getCenter(new Vector3());
      const z = box.getSize(new Vector3());
      hit.position.copy(c).divideScalar(s);
      hit.scale.copy(z).divideScalar(s);
      root.add(hit);
      parts.hit = hit;
    }
    for (const a of def.anchors ?? []) {
      if (!parts[a] && !root.getObjectByName(a)) console.warn(`makeAsset('${id}'): declared anchor "${a}" is missing`);
    }
    // Catalog code names some materials itself: keep every name a GLSL identifier (see shaderSafeName).
    safeMaterialNames(root);
    return root;
  } finally {
    setTheme(prevTheme);
  }
}

// ------------------------------------------------------------------ queries

const infoCache = new Map<string, AssetInfo>();

/** Description, default size, variants, slots, anchors, states, params and tool meta of an asset. */
export function assetInfo(id: AssetId): AssetInfo {
  const hit = infoCache.get(id);
  if (hit) return hit;
  const def = requireDef(id);
  const g = makeAsset(id);
  const sz = g.userData.size as Vector3;
  const size: [number, number, number] = [+sz.x.toFixed(2), +sz.y.toFixed(2), +sz.z.toFixed(2)];
  const parts = Object.keys(g.userData.parts as object);
  const anchors = [...new Set([...(def.anchors ?? []), ...parts.filter((p) => p in ANCHORS || /^(shelf|tier|slot|mount|seat)\d+$/.test(p))])];
  const states: AssetInfo['states'] = {};
  for (const [k, s] of Object.entries(def.states ?? {})) states[k] = { desc: s.desc, default: s.default, values: s.values, range: s.range };
  const variants = [...(def.variants ?? [])];
  const tris = g.userData.tris as number;
  disposeAsset(g);
  const line =
    `${id} (${def.category}): ${def.desc} ~${size.join('x')} m` +
    (variants.length ? `; variants ${variants.join('|')}` : '') +
    (Object.keys(def.slots ?? {}).length ? `; slots ${Object.keys(def.slots ?? {}).join(', ')}` : '') +
    (anchors.length ? `; anchors ${anchors.join(', ')}` : '') +
    (Object.keys(states).length
      ? `; states ${Object.entries(states)
          .map(([k, s]) => `${k}${s.values ? `=${s.values.join('|')}` : s.range ? `=${s.range[0]}..${s.range[1]}` : typeof s.default === 'boolean' ? '=bool' : ''}`)
          .join(', ')}`
      : '');
  const info: AssetInfo = {
    id,
    desc: def.desc,
    category: def.category,
    tags: [...(def.tags ?? [])],
    size,
    variants,
    slots: { ...(def.slots ?? {}) },
    anchors,
    parts,
    states,
    params: { ...(def.params ?? {}) },
    tool: def.tool,
    heroScale: def.heroScale,
    tris,
    line,
  };
  infoCache.set(id, info);
  return info;
}

/** Asset ids, optionally filtered by category or a search word (matches id, desc and tags). */
export function listAssets(filter?: AssetCategory | (string & {})): string[] {
  const ids = [...DEFS.keys()];
  if (!filter) return ids;
  if ((CATEGORIES as readonly string[]).includes(filter)) return ids.filter((id) => DEFS.get(id)!.category === filter);
  const q = filter.toLowerCase();
  return ids.filter((id) => {
    const d = DEFS.get(id)!;
    return id.toLowerCase().includes(q) || d.desc.toLowerCase().includes(q) || (d.tags ?? []).some((t) => t.toLowerCase().includes(q));
  });
}

/** A named part or anchor of an asset (works on clones too: falls back to getObjectByName). */
export function getAnchor(obj: Object3D, name: string): Object3D | undefined {
  const parts = obj.userData.parts as Record<string, Object3D> | undefined;
  return parts?.[name] ?? obj.getObjectByName(name) ?? undefined;
}

/** World position of an anchor (null when missing). */
export function anchorPosition(obj: Object3D, name: string, out = new Vector3()): Vector3 | null {
  const a = getAnchor(obj, name);
  if (!a) return null;
  a.updateWorldMatrix(true, false);
  return out.setFromMatrixPosition(a.matrixWorld);
}

/** Set a state declared by the asset (fill, open, pose, expression...). */
export function setAssetState(obj: Object3D, key: string, value: StateValue): void {
  const id = obj.userData.asset as string | undefined;
  const def = id ? DEFS.get(id) : undefined;
  const s = def?.states?.[key];
  if (!def || !s) {
    console.warn(`setAssetState: ${id ?? 'object'} has no state "${key}"${def?.states ? ` (states: ${Object.keys(def.states).join(', ')})` : ''}`);
    return;
  }
  if (s.values && typeof value === 'string' && !s.values.includes(value)) {
    console.warn(`setAssetState('${id}', '${key}'): unknown value "${value}". Values: ${s.values.join(', ')}`);
    return;
  }
  s.apply(obj, value, { root: obj, variant: obj.userData.variant as string, part: (n) => getAnchor(obj, n) });
  (obj.userData.states ??= {})[key] = value;
}

export function getAssetState(obj: Object3D, key: string): StateValue | undefined {
  return (obj.userData.states as Record<string, StateValue> | undefined)?.[key];
}

/**
 * Placement for held.holdTool(world, obj, holdOptions(obj)): puts the asset's
 * grip anchor in the fist (anchor +Y = towards the thumb, +Z = forward) and
 * passes the tip anchor and shape hint. Use 'grip2' for the second hand.
 */
export function holdOptions(obj: Object3D, which: 'grip' | 'grip2' = 'grip'): { grip?: { position: Vector3; rotation: Quaternion }; tip?: Object3D; shape?: ToolShape } {
  const meta = obj.userData.tool as (ToolMeta & { gripName?: string }) | undefined;
  const name = which === 'grip' ? meta?.gripName ?? 'grip' : meta?.twoHanded ?? 'grip2';
  const anchor = getAnchor(obj, name);
  const tip = getAnchor(obj, meta?.tip ?? 'tip');
  if (!anchor) return { tip, shape: meta?.shape };
  obj.updateMatrixWorld(true);
  const rel = obj.matrixWorld.clone().invert().multiply(anchor.matrixWorld);
  const pa = new Vector3();
  const qa = new Quaternion();
  rel.decompose(pa, qa, new Vector3());
  pa.multiply(obj.scale);
  const rotation = Q_MARK_TO_GRIP.clone().multiply(qa.invert());
  const position = pa.applyQuaternion(rotation).negate();
  return { grip: { position, rotation }, tip, shape: meta?.shape };
}

/** Free an asset's geometry (materials are shared and kept). */
export function disposeAsset(obj: Object3D): void {
  obj.traverse((o) => {
    const m = o as Object3D & { geometry?: { dispose(): void } };
    m.geometry?.dispose();
  });
}

// built-in catalogs (one file per category, listed in assets/categories.ts); a missing catalog is skipped, not fatal
CATEGORY_FILES.forEach((catalog, i) => {
  if (catalog && typeof catalog === 'object') defineAssets(catalog);
  else console.warn(`assets: catalog #${i} in assets/categories.ts is missing (check its export name)`);
});
