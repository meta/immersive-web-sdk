/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { inspectReloadability } from '../src/reloadability.js';

function project(t, source) {
  const root = mkdtempSync(path.join(tmpdir(), 'iwsdk-review-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(path.join(root, 'src'));
  writeFileSync(path.join(root, 'src/app.ts'), source);
  return root;
}

const system = (body) => `import { createSystem as make } from '@iwsdk/core';
  class Paint extends make({}) { ${body} }`;

test('points to the first write per field and includes callbacks, private fields and collections', (t) => {
  const root = project(
    t,
    system(`
    #ticks = 0; points: number[] = []; active?: Entity;
    init() {
      const onStart = (e) => { this.active = e; };
      window.addEventListener('start', onStart);
      this.cleanupFuncs.push(() => window.removeEventListener("start", onStart));
    }
    update() {
      if (this.active) this.points.push(this.#ticks++);
      this.active = undefined;
      this.#ticks += 2;
    }
  `),
  );
  const r = inspectReloadability(root);
  assert.equal(r.systems, 1);
  assert.equal(r.total, 3);
  assert.match(r.warnings[0].where, /^src\/app\.ts:5:\d+$/u);
  assert.ok(
    r.warnings.every((w) => w.system === 'Paint' && w.rule === 'state'),
  );
  for (const name of ['active', '#ticks', 'points']) {
    assert.ok(r.warnings.some((w) => w.what.includes('this.' + name)));
  }
});

test('allows derived views, setup, paired callbacks, timers, subscriptions and owned resources', (t) => {
  const root = project(
    t,
    `import * as sdk from '@iwsdk/core';
    class Different extends Other { update() { this.foo++ } }
    const View = class extends sdk.createSystem({}) {
      temp = new Vector3(); material = new MeshBasicMaterial();
      init() {
        this.mesh = createMesh();
        this.cleanupFuncs.push(this.queries.hit.subscribe("qualify", this.onHit));
        const off = this.world.visibilityState.subscribe(this.onChange);
        this.cleanupFuncs.push(off);
        const handle = window.setInterval(this.refresh, 50);
        this.cleanupFuncs.push(() => clearInterval(handle));
        window.addEventListener("click", this.click, {capture:true});
      }
      update() { this.temp.set(1,2,3); this.mesh.visible = readComponent(); }
      destroy() {
        this.material?.dispose();
        window.removeEventListener("click", this.click, true);
        super.destroy();
      }
    };`,
  );
  const review = inspectReloadability(root);
  assert.equal(review.systems, 1);
  assert.deepEqual(review.warnings, []);
});

test('warns if cleanup targets another handler, object, capture mode or timer', (t) => {
  const root = project(
    t,
    system(`
    async init() {
      this.material = new MeshBasicMaterial();
      this.worker = new Worker(url);
      this.queries.hit.subscribe("qualify", this.play);
      this.frame = requestAnimationFrame(this.refresh);
      window.addEventListener("click", this.click, true);
      document.addEventListener("click", this.click);
      addEventListener("click", () => this.click());
      this.cleanupFuncs.push(() => {
        cancelAnimationFrame(this.previous);
        window.removeEventListener("click", this.click);
        window.removeEventListener("click", () => this.click());
      });
    }
    destroy() {}
  `),
  );
  assert.deepEqual(
    inspectReloadability(root)
      .warnings.map((w) => w.rule)
      .sort(),
    [
      'lifecycle',
      'lifecycle',
      'listener',
      'listener',
      'listener',
      'resource',
      'resource',
      'subscription',
      'timer',
    ],
  );
});

test('reports incomplete scans, ignores declarations and stops at symlinks', (t) => {
  const root = project(t, 'const broken = ;');
  const risky = system('update() { this.value++ }');
  writeFileSync(path.join(root, 'src/ignored.d.ts'), risky);
  writeFileSync(path.join(root, 'outside.ts'), risky);
  symlinkSync(root, path.join(root, 'src/external'), 'junction');
  const review = inspectReloadability(root);
  assert.equal(review.ran, false);
  assert.match(review.note, /syntax errors/u);
  assert.equal(review.total, 0);
});

test('limits output while counting all warnings and ignores unrelated imports', (t) => {
  const root = project(
    t,
    system(
      'update() {' +
        Array.from({ length: 23 }, (_, i) => 'this.p' + i + '++;').join('') +
        '}',
    ),
  );
  writeFileSync(
    path.join(root, 'src/other.js'),
    system('update() { this.hidden++ }').replace('@iwsdk/core', 'other'),
  );
  const review = inspectReloadability(root);
  assert.equal(review.systems, 1);
  assert.equal(review.files, 2);
  assert.equal(review.total, 23);
  assert.equal(review.warnings.length, 20);
});
