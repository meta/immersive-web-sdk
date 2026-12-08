/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

// Material names reach GLSL verbatim: three.js writes `#define SHADER_NAME <material.name>` into every program, and
// Quest's (Adreno) preprocessor fails on tokens such as the `2ea05a` in "look:#2ea05a|satin" ("Invalid Floating point
// exponent"). The failed program is cached under a key that ignores the name, so every material sharing the variant
// draws nothing (Muse benchmark, balloon darts on Quest: 44 GLSL errors, the booth and all darts invisible).
// Every material name the kit generates must be one GLSL identifier.
//
// Builds every asset (each variant, gallery entry and state value), every scene kit (VR and MR) and every prop with
// the real block sources bundled for Node (tests/helpers/blocks-runtime.mjs: esbuild + three from devDependencies).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadBlocks, loadEsbuild, materialNames } from './helpers/blocks-runtime.mjs';

const SAFE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const skip = loadEsbuild() ? false : 'esbuild/three not installed: run `npm install` in packages/blocks';

/** Run fn with console.warn silenced (catalog builds warn about unknown variants on purpose in a few galleries). */
function quiet(fn) {
  const warn = console.warn;
  console.warn = () => {};
  try {
    return fn();
  } finally {
    console.warn = warn;
  }
}

function unsafe(names) {
  return [...names].filter(([name]) => name !== '' && !SAFE.test(name));
}

test('shaderSafeName keeps names readable, stable and a single GLSL identifier', { skip }, async () => {
  const { assets } = await loadBlocks();
  const { shaderSafeName, colorMat, mat, M, doubleSided } = assets;
  assert.equal(shaderSafeName('look:#2ea05a|satin'), 'look_2ea05a_satin');
  assert.equal(shaderSafeName('look:casual:wood.light'), 'look_casual_wood_light');
  assert.equal(shaderSafeName('c313:fade|#ff8800|0.5|satin'), 'c313_fade_ff8800_0_5_satin');
  assert.equal(shaderSafeName('2ea05a'), 'm_2ea05a');
  assert.equal(shaderSafeName('a__b'), 'a_b');
  assert.equal(shaderSafeName(''), '');
  // The exact material that broke the balloon-darts booth on Quest, and its relatives.
  assert.equal(colorMat(0x2ea05a, 'satin').name, 'look_2ea05a_satin');
  assert.equal(colorMat('#2ea05a', 'cloth', true).name, 'look_2ea05a_cloth_ds');
  assert.equal(colorMat(0x0000ff).name, 'look_0000ff_satin');
  assert.equal(M('#1e5a00').name, 'look_1e5a00_satin');
  assert.equal(mat('wood.light').name, 'look_casual_wood_light');
  assert.equal(doubleSided(colorMat(0x8ea4e8, 'metal')).name, 'look_8ea4e8_metal_ds');
  // Same input, same material and name (names are stable across calls).
  assert.equal(colorMat(0x2ea05a, 'satin'), colorMat('#2ea05a', 'satin'));
});

test('every token material in every theme has a shader-safe name', { skip }, async () => {
  const { assets } = await loadBlocks();
  const names = new Map();
  for (const theme of assets.THEMES) {
    for (const token of assets.TOKENS) {
      for (const double of [false, true]) names.set(assets.mat(token, { theme, double }).name, `${theme} ${token}`);
    }
  }
  assert.deepEqual(unsafe(names), []);
  assert.ok(names.size > 100, `only ${names.size} token materials`);
});

test('no asset, scene kit or prop generates a material name outside [A-Za-z0-9_]', { skip, timeout: 600_000 }, async () => {
  const { assets, props } = await loadBlocks();
  const names = new Map();
  const add = (source, root) => {
    for (const name of materialNames(root)) if (!names.has(name)) names.set(name, source);
  };
  let builds = 0;
  quiet(() => {
    // Assets: default, every variant, every gallery entry, then every state value / range end applied at runtime
    // (setAssetState creates materials on the fly, e.g. forge heat ramps).
    for (const id of assets.listAssets()) {
      const def = assets.assetDef(id);
      const optsList = [{}, ...(def.variants ?? []).map((variant) => ({ variant })), ...Object.values(def.gallery ?? {})];
      for (const opts of optsList) {
        const obj = assets.makeAsset(id, opts);
        builds++;
        add(`asset ${id} ${JSON.stringify(opts)}`, obj);
        for (const [key, st] of Object.entries(def.states ?? {})) {
          const values = st.values ?? (st.range ? [st.range[0], st.range[1], (st.range[0] + st.range[1]) / 2] : [!st.default]);
          for (const v of values) assets.setAssetState(obj, key, v);
          add(`asset ${id} states`, obj);
        }
      }
    }
    // Scene kits, VR and passthrough, plus the time-of-day and carnival options.
    for (const id of assets.listKits()) {
      for (const opts of [{}, { mr: true }]) add(`kit ${id} ${JSON.stringify(opts)}`, assets.buildKitScene(id, opts).root);
    }
    for (const opts of [{ time: 'dusk' }, { time: 'night' }, { params: { carnival: true } }]) {
      add(`kit miniGolfHole ${JSON.stringify(opts)}`, assets.buildKitScene('miniGolfHole', opts).root);
    }
    // Props (their own block and material cache).
    for (const kind of props.PROP_KINDS) {
      for (const variant of [undefined, ...(props.propInfo(kind).variants ?? [])]) add(`prop ${kind} ${variant}`, props.makeProp(kind, { variant }));
    }
  });
  const bad = unsafe(names);
  assert.deepEqual(
    bad.slice(0, 20).map(([name, source]) => `${JSON.stringify(name)} from ${source}`),
    [],
    `${bad.length} material names are not shader-safe`,
  );
  assert.ok(builds > 500, `only ${builds} asset builds`);
  assert.ok(names.size > 1000, `only ${names.size} distinct material names`);
});
