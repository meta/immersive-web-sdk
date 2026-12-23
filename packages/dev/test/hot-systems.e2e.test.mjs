/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * Hot systems in an installed app, through the CLI on the Node runtime. Opt-in, about 30 s:
 *   IWSDK_DEV_E2E_APP=<app made by `npx @iwsdk/dev create`> node --test test/hot-systems.e2e.test.mjs
 * It works on a copy of the app's files and links its node_modules.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

const source = process.env.IWSDK_DEV_E2E_APP;
const skip = source ? false : 'set IWSDK_DEV_E2E_APP to an installed app';
let app;

const write = (file, text) => writeFileSync(path.join(app, file), text);
let lastExit;
const run = (...args) => {
  const result = spawnSync(
    process.execPath,
    [path.join(app, 'node_modules/@iwsdk/dev/bin/iwsdk.js'), ...args],
    { cwd: app, encoding: 'utf8', timeout: 180_000 },
  );
  lastExit = result.status;
  return JSON.parse(result.stdout);
};
const advance = (length) => run('clock', 'advance', length);

const COMPONENT = `import { createComponent, Types } from '@iwsdk/core';
export const Spin = createComponent('Spin', { angle: { type: Types.Float32, default: 0 } });
`;
/** A system that adds a mesh, turns it at `speed` rad/s and cleans up. */
const system = ({ speed = 1, init = '' } = {}) => `
import { BoxGeometry, createSystem, Mesh, MeshBasicMaterial } from '@iwsdk/core';
import { factor } from './factor.js';
import { Spin } from './spin-component.js';
export class SpinSystem extends createSystem({ items: { required: [Spin] } }) {
  mesh!: Mesh;
  init() {
    const material = new MeshBasicMaterial({ color: 0xff8800 });
    const mesh = (this.mesh = new Mesh(new BoxGeometry(0.4, 0.4, 0.4), material));
    mesh.position.set(0, 1.4, -1.5);
    this.scene.add(mesh);
    this.cleanupFuncs.push(() => { mesh.removeFromParent(); mesh.geometry.dispose(); material.dispose(); });
    ${init}
  }
  update(delta: number) {
    for (const e of this.queries.items.entities) {
      const angle = e.getValue(Spin, 'angle')! + delta * ${speed} * factor();
      e.setValue(Spin, 'angle', angle);
      this.mesh.rotation.y = angle;
    }
  }
}
`;

const topSystem = (init = '') => `
import { createSystem } from '@iwsdk/core';
export class TopSystem extends createSystem({}) {
  init() {
    ${init}
  }
}
`;
const index = (
  imports = '',
  setup = '',
) => `import { World } from '@iwsdk/core';
import projectOptions from 'virtual:iwsdk-project';
import { Spin } from './spin-component.js';
import { SpinSystem } from './spin.js';
${imports}
World.create(document.getElementById('scene-container') as HTMLDivElement, projectOptions).then((world) => {
  world.registerSystem(SpinSystem);
  ${setup}
  const spinner = world.createTransformEntity();
  spinner.object3D!.name = 'spinner';
  spinner.addComponent(Spin);
});`;

function angle() {
  const { entityIndex } = run('ecs', 'find', '--name-pattern', 'spinner').data
    .entities[0];
  return run(
    'ecs',
    'query',
    '--entity-index',
    String(entityIndex),
  ).data.components.find((c) => c.componentId === 'Spin').values.angle;
}

before(() => {
  if (skip) return;
  app = mkdtempSync(path.join(tmpdir(), 'iwsdk-hot-e2e-'));
  cpSync(source, app, {
    recursive: true,
    filter: (file) =>
      !['node_modules', '.iwsdk', 'dist'].includes(
        path.relative(source, file).split(path.sep)[0],
      ),
  });
  symlinkSync(
    path.join(source, 'node_modules'),
    path.join(app, 'node_modules'),
  );
  const config = JSON.parse(
    readFileSync(path.join(app, 'iwsdk.config.json'), 'utf8'),
  );
  config.dev = { ...config.dev, hotSystems: true };
  write('iwsdk.config.json', JSON.stringify(config));
  write('src/spin-component.ts', COMPONENT);
  write(
    'src/components.ts',
    `import { defineComponents } from '@iwsdk/core';
import { Spin } from './spin-component.js';
export default defineComponents([Spin]);`,
  );
  write('src/factor.ts', 'export const factor = () => 1;');
  write('src/spin.ts', system());
  write('src/index.ts', index());
});

after(() => {
  if (skip) return;
  run('stop', '--force');
  rmSync(app, { recursive: true, force: true });
});

test(
  'systems are replaced on the same page; other edits load a fresh one',
  { skip },
  () => {
    const started = advance('1s');
    assert.equal(started.ok, true, started.summary);
    let { page } = started.session;
    const inPlace = (answer) => {
      assert.equal(answer.session?.event, 'updated', JSON.stringify(answer));
      assert.equal(answer.session.page, page);
    };
    const first = angle();

    write('src/spin.ts', system({ speed: 10 }));
    inPlace(advance('1s'));
    const second = angle();
    assert.ok(Math.abs(second - first - 10) < 0.5, `${first} then ${second}`);

    write('src/factor.ts', 'export const factor = () => 0;');
    inPlace(advance('1s'));
    assert.equal(angle(), second, 'a helper only this system imports');

    const clean = run('ecs', 'check-reload').data;
    assert.equal(clean.clean, true, clean.verdict);
    assert.equal(lastExit, 0);
    assert.deepEqual(clean.notes, [], 'the image was compared too');

    write('src/spin.ts', system({ init: `throw new Error('no panel');` }));
    const failed = advance('1f');
    assert.equal(failed.error.code, 'app_update_failed');
    assert.match(failed.summary, /no panel/);

    // Two files at once, the second broken: the first already runs its new version, so a fresh page is loaded.
    write('src/spin.ts', system());
    inPlace(advance('1f'));
    write('src/top.ts', topSystem());
    write(
      'src/index.ts',
      index(
        `import { TopSystem } from './top.js';`,
        'world.registerSystem(TopSystem);',
      ),
    );
    const withTwo = advance('1f');
    assert.equal(withTwo.session.event, 'reloaded');
    page = withTwo.session.page;
    write('src/top.ts', topSystem(`throw new Error('no second panel');`));
    write('src/spin.ts', system({ speed: 3 }));
    const mixed = advance('1f');
    assert.doesNotMatch(JSON.stringify(mixed), /previous version still runs/);
    assert.match(JSON.stringify(mixed), /no second panel/);
    write('src/top.ts', topSystem());
    const fixed = advance('1f');
    assert.equal(fixed.ok, true, fixed.summary);
    page = fixed.session.page;

    write(
      'src/spin.ts',
      system({
        init: `window.addEventListener('keydown', () => {});
        this.scene.add(new Mesh());`,
      }),
    );
    inPlace(advance('1f'));
    const leaky = run('ecs', 'check-reload').data.systems[0].findings;
    assert.equal(lastExit, 1, 'a check that found a problem fails');
    assert.match(
      leaky.map((f) => f.message).join('\n'),
      /"keydown" listener on window/,
    );
    assert.match(
      leaky.map((f) => f.message).join('\n'),
      /2 more scene objects/,
    );

    write(
      'src/spin-component.ts',
      COMPONENT.replace('default: 0', 'default: 5'),
    );
    const reloaded = advance('1f');
    assert.equal(reloaded.session.event, 'reloaded');
    assert.notEqual(reloaded.session.page, page);
  },
);
