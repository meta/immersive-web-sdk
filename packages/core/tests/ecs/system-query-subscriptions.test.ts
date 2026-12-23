/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { describe, expect, it, vi } from 'vitest';

// world.ts -> @iwsdk/xr-input -> cursor-visual.ts touches `document` at module
// load; provide a minimal canvas stub before importing.
vi.hoisted(() => {
  (globalThis as any).document = {
    createElement: () => ({
      getContext: () => ({
        arc: () => {},
        beginPath: () => {},
        clearRect: () => {},
        fill: () => {},
        fillStyle: '',
        lineWidth: 0,
        stroke: () => {},
        strokeStyle: '',
      }),
      height: 0,
      width: 0,
    }),
  };
});

const core = await import('../../src/index.js');

const Item = core.createComponent('SubscriptionTestItem', {});

function setup() {
  const world = new core.World();
  world.registerComponent(Item);
  const seen: string[] = [];
  const add = () => world.createEntity().addComponent(Item);
  return { world, seen, add };
}

describe('query subscriptions made in init()', () => {
  it.each([
    ['with the default destroy()', false],
    ['when destroy() does not call super', true],
  ])('end with the system, %s', (_name, custom) => {
    const { world, seen, add } = setup();
    const make = (version: string) => {
      class Watcher extends core.createSystem({ items: { required: [Item] } }) {
        init() {
          this.queries.items.subscribe('qualify', () => seen.push(version));
        }
      }
      if (custom) {
        Watcher.prototype.destroy = () => {};
      }
      return Watcher;
    };
    const [first, second] = [make('v1'), make('v2')];
    world.registerSystem(first);
    add();
    world.unregisterSystem(first);
    world.registerSystem(second);
    add();
    expect(seen).toEqual(['v1', 'v2']);
  });

  it('stay with the system that made them when init() registers another', () => {
    const { world, seen, add } = setup();
    class Inner extends core.createSystem({ items: { required: [Item] } }) {
      init() {
        this.queries.items.subscribe('qualify', () => seen.push('inner'));
      }
    }
    class Outer extends core.createSystem({ items: { required: [Item] } }) {
      init() {
        this.world.registerSystem(Inner);
        this.queries.items.subscribe('qualify', () => seen.push('outer'));
      }
    }
    world.registerSystem(Outer);
    world.unregisterSystem(Outer);
    add();
    expect(seen).toEqual(['inner']);
  });

  it('end when init() throws', () => {
    const { world, seen, add } = setup();
    class Broken extends core.createSystem({ items: { required: [Item] } }) {
      init() {
        this.queries.items.subscribe('qualify', () => seen.push('broken'));
        throw new Error('init failed');
      }
    }
    expect(() => world.registerSystem(Broken)).toThrow('init failed');
    add();
    expect(seen).toEqual([]);
  });

  it('leave subscriptions made outside a system alone', () => {
    const { world, seen, add } = setup();
    class Plain extends core.createSystem({ items: { required: [Item] } }) {}
    world.registerSystem(Plain);
    world
      .getSystem(Plain)!
      .queries.items.subscribe('qualify', () => seen.push('app'));
    world.unregisterSystem(Plain);
    add();
    expect(seen).toEqual(['app']);
  });
});
