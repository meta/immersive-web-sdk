/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Procedural asset library: composed, themeable, anchored 3D assets built from parametric parts.
 *
 *   import { makeAsset, listAssets, getAnchor, setAssetState, setTheme } from './blocks/assets/index.js';
 *   setTheme('cozyWood');
 *   const bowl = makeAsset('teaBowl', { variant: 'raku' });
 *   setAssetState(bowl, 'fill', 0.8);
 *   getAnchor(bowl, 'surface');
 *
 * Layers: look (tokens, themes, AO) -> geo + parts (parametric pieces) -> assets (catalog) -> kits.
 */

// assets: build, query, states, anchors
export {
  ANCHORS,
  anchorPosition,
  assetDef,
  assetInfo,
  BUDGET,
  CATEGORIES,
  defineAsset,
  defineAssets,
  disposeAsset,
  galleryEntries,
  getAnchor,
  getAssetState,
  holdOptions,
  listAssets,
  makeAsset,
  setAssetState,
} from './asset.js';
export type { AssetCatalog, AssetCategory, AssetDef, AssetId, AssetInfo, AssetOptions, Budget, StateApi, StateDef, ToolMeta, ToolShape } from './asset.js';

// look: tokens, themes, materials, fake AO
export { ao, applyTheme, colorMat, doubleSided, finishOf, getTheme, isToken, M, mat, safeMaterialNames, setTheme, shaderSafeName, THEMES, themeInfo, tint, tokenColor, TOKENS, tokenSpec } from './look.js';
export type { AoOptions, Finish, Look, ThemeName, Token, TokenSpec } from './look.js';

// builder and geometry helpers for composing new assets
export { aim, B, basis, gripRot } from './builder.js';
export type { BuildCtx, StateValue } from './builder.js';
export * from './geo.js';
export { crease, ext, hash3, lathe, mix, noise3, P, paint, petal, PI, polyShape, rbox, rng, rod, rrectShape, TAU, tube } from './core.js';
export type { Tf, V3 } from './core.js';

// parts
export * from './parts/arch.js';
export * from './parts/blade.js';
export * from './parts/body.js';
export * from './parts/bristles.js';
export * from './parts/cloth.js';
export * from './parts/controls.js';
export * from './parts/creature.js';
export * from './parts/fx.js';
export * from './parts/handle.js';
export * from './parts/head.js';
export * from './parts/hull.js';
export * from './parts/mech.js';
export * from './parts/nature.js';
export * from './parts/nozzle.js';
export * from './parts/rope.js';
export * from './parts/structure.js';
export * from './parts/vessel.js';

// scene kits: dressSet(world, kitId, opts) -> { root, spots, ground, dispose } (see USAGE.md "Scene kits")
export { buildKitScene, defineKit, defineKits, dressSet, gradientSky, instanceObject, KinematicColliderSystem, kinematicColliders, KitCtx, kitInfo, kitMaterials, listKits, starPoints, tileFloor } from './kits.js';
export type { KitCatalog, KitDef, KitDensity, KitEnv, KitHandle, KitInfo, KitOptions, KitScene, KitSpots, KitTime, MovingColliders, Place, SolidBox } from './kits.js';
