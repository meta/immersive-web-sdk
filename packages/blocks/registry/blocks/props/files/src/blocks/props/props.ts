/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Props catalog: polished, stylised low-poly models built procedurally.
 *
 *   import { makeProp } from './blocks/props/props.js';
 *   scene.add(makeProp('flower', { variant: 'rose' }));
 *
 * Every prop: origin at the base centre (sits on y = 0), real-world metres,
 * front towards +Z (so `Object3D.lookAt` aims it), `userData.kind`,
 * `userData.variant`, `userData.size` (Vector3) and `userData.parts` (named
 * Object3Ds to animate, attach to or hit-test). Deterministic and DOM-free, so
 * it is safe inside `src/assets.ts` factories.
 */

import { Box3, Group, type Mesh, type Object3D, Vector3 } from '@iwsdk/core';
import { rng } from './core.js';
import type { Ctx, PropDef } from './ctx.js';
import { furniture } from './furniture.js';
import { items } from './items.js';
import { machines } from './machines.js';
import { nature } from './nature.js';

export const PROP_KINDS = [
  // furniture and fixtures
  'table', 'desk', 'counter', 'shelf', 'stand', 'chair', 'stool', 'sofa', 'bench', 'floorLamp',
  'plant', 'crate', 'barrel', 'bucket', 'bin', 'cabinet', 'rug', 'frame', 'screen', 'speaker',
  // sports and tools
  'bat', 'ball', 'paddle', 'racket', 'sponge', 'nozzle', 'shield', 'hammer', 'wrench', 'screwdriver', 'oilCan', 'carKeys', 'espressoMachine', 'coffeeGrinder', 'milkJug', 'sword', 'cup', 'bottle', 'can', 'book',
  // nature
  'tree', 'rock', 'bush', 'flower', 'grass',
  // creatures
  'fish', 'bird', 'butterfly',
  // vehicles and machines
  'car', 'kart', 'fan', 'catapult', 'tank',
  // game items
  'coin', 'gem', 'star', 'heart', 'trophy', 'target', 'arrow',
] as const;

export type PropKind = (typeof PROP_KINDS)[number];

export const PROP_GROUPS: Record<string, readonly PropKind[]> = {
  furniture: PROP_KINDS.slice(0, 20),
  sports: PROP_KINDS.slice(20, 33),
  nature: ['tree', 'rock', 'bush', 'flower', 'grass'],
  creatures: ['fish', 'bird', 'butterfly'],
  machines: ['car', 'kart', 'fan', 'catapult', 'tank'],
  game: ['coin', 'gem', 'star', 'heart', 'trophy', 'target', 'arrow'],
};

const DEFS = { ...furniture, ...items, ...nature, ...machines } as Record<PropKind, PropDef>;

export interface PropOptions {
  /** Main colour (body, petals, paint...). CSS string or hex number. */
  color?: string | number;
  /** One of `propInfo(kind).variants`; defaults to the first. */
  variant?: string;
  /** Uniform scale applied to the returned group (userData.size includes it). */
  scale?: number;
  /** Seed for kinds with random layout (tree, rock, bush, grass, shelf books...). */
  seed?: number;
}

export interface PropInfo {
  kind: PropKind;
  description: string;
  /** Bounding size in metres [x, y, z] of the default variant. */
  size: [number, number, number];
  variants: string[];
  parts: string[];
  /** One-line summary for docs and planners. */
  line: string;
}

function hashKind(kind: string): number {
  let h = 7;
  for (let i = 0; i < kind.length; i++) h = (h * 31 + kind.charCodeAt(i)) % 100003;
  return h;
}

/** Build a prop. Returns a Group ready to add to the scene. */
export function makeProp(kind: PropKind, opts: PropOptions = {}): Group {
  const def = DEFS[kind];
  if (!def) throw new Error(`makeProp: unknown kind "${kind}". Known: ${PROP_KINDS.join(', ')}`);
  const variants = def.variants ?? [];
  let variant = opts.variant ?? variants[0] ?? '';
  if (variants.length && !variants.includes(variant)) {
    console.warn(`makeProp('${kind}'): unknown variant "${variant}", using "${variants[0]}". Variants: ${variants.join(', ')}`);
    variant = variants[0];
  }
  const seed = opts.seed ?? hashKind(kind + variant);
  const ctx: Ctx = {
    c: (fallback) => opts.color ?? fallback,
    custom: opts.color !== undefined,
    variant,
    seed,
    rnd: rng(seed * 9301 + 49297),
  };
  const parts: Record<string, Object3D> = {};
  const root = def.build(ctx).build(parts);
  root.name = `prop:${kind}${variant ? `:${variant}` : ''}`;
  // Material names reach GLSL (`#define SHADER_NAME`): keep each one a single identifier, or Quest fails to compile
  // the shader (core.ts names its materials safely; this also covers materials a prop builder names itself).
  root.traverse((o) => {
    for (const m of [(o as Mesh).material].flat() as ({ name?: string } | undefined)[]) {
      if (m?.name && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(m.name)) m.name = `prop_${m.name.replace(/[^A-Za-z0-9]+/g, '_')}`.replace(/_{2,}/g, '_').replace(/_+$/, '');
    }
  });
  const s = opts.scale ?? 1;
  root.scale.setScalar(s);
  root.updateMatrixWorld(true);
  const box = new Box3().setFromObject(root, true);
  const size = box.getSize(new Vector3());
  root.userData.kind = kind;
  root.userData.variant = variant;
  root.userData.size = size;
  root.userData.parts = parts;
  if (def.tool) {
    root.userData.toolShape = def.tool.shape;
    root.userData.toolForward = def.tool.forward;
  }
  return root;
}

const infoCache = new Map<PropKind, PropInfo>();

/** Description, default size, variants and named parts of a kind. */
export function propInfo(kind: PropKind): PropInfo {
  const hit = infoCache.get(kind);
  if (hit) return hit;
  const def = DEFS[kind];
  const g = makeProp(kind);
  const sz = g.userData.size as Vector3;
  const size: [number, number, number] = [+sz.x.toFixed(2), +sz.y.toFixed(2), +sz.z.toFixed(2)];
  const variants = [...(def.variants ?? [])];
  const parts = Object.keys(g.userData.parts as object);
  for (const p of def.parts ?? []) if (!parts.includes(p)) parts.push(p);
  disposeProp(g, false);
  const line =
    `${kind}: ${def.desc} ~${size.join('x')} m` +
    (variants.length ? `; variants ${variants.join('|')}` : '') +
    (parts.length ? `; parts ${parts.join(', ')}` : '');
  const info: PropInfo = { kind, description: def.desc, size, variants, parts, line };
  infoCache.set(kind, info);
  return info;
}

/** Free a prop's geometry (materials are shared and kept unless `materials`). */
export function disposeProp(obj: Object3D, materials = false): void {
  obj.traverse((o) => {
    const m = o as Object3D & { geometry?: { dispose(): void }; material?: { dispose(): void } };
    m.geometry?.dispose();
    if (materials) m.material?.dispose();
  });
}
