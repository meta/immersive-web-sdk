/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from 'node:path';
import { parse } from 'acorn';
import { transformWithEsbuild } from 'vite';
import { describe, expect, it } from 'vitest';
import {
  HotSystemModules,
  inspectSystemModule,
  type GraphModule,
} from '../src/hot-systems.js';

const ROOT = path.resolve('/app');
const js = async (code: string) =>
  (await transformWithEsbuild(code, 'x.ts', { target: 'esnext' })).code;
const ast = (code: string) =>
  parse(code, { ecmaVersion: 'latest', sourceType: 'module' }) as any;
const inspect = async (code: string) =>
  inspectSystemModule(
    ast(
      await js(
        `import { createSystem, createComponent, World } from '@iwsdk/core';\n${code}`,
      ),
    ),
  );

describe('inspectSystemModule', () => {
  it.each([
    ['a named class', `export class A extends createSystem({}) {}`, { A: 'A' }],
    [
      'an export list, a rename and a local base class',
      `class A extends createSystem({}) {}\nclass B extends A {}\nexport { A, B as C };`,
      { A: 'A', C: 'B' },
    ],
    [
      'a default class',
      `export default class A extends createSystem({}) {}`,
      { default: 'A' },
    ],
    [
      'types and private helpers',
      `export type Speed = number;\nconst speed: Speed = 1;\nfunction f() { return speed; }\nexport class A extends createSystem({}) { static n = f(); }`,
      { A: 'A' },
    ],
    [
      'a class that names itself in a static field',
      `export class A extends createSystem({}) { static all = [A]; static x = A.all; }`,
      { A: expect.any(String) },
    ],
  ])('replaces %s', async (_name, code, systems) => {
    expect(await inspect(code)).toEqual({ systems, definesComponents: false });
  });

  it.each([
    [
      `export const SPEED = 1; export class A extends createSystem({}) {}`,
      'SPEED',
    ],
    [
      `export const T = createComponent('T', {}); export class A extends createSystem({}) {}`,
      'defines components',
    ],
    [
      `class A extends createSystem({}) {}\nWorld.create(document.body).then((w) => w.registerSystem(A));`,
      'runs code',
    ],
    [`class A extends createSystem({}) {}`, 'does not export'],
    [`export default class extends createSystem({}) {}`, 'default export'],
    [
      `export * from './b.js'; export class A extends createSystem({}) {}`,
      're-exports',
    ],
    [
      `const x = await fetch('/x'); export class A extends createSystem({}) { x = x; }`,
      'awaits',
    ],
  ])('reloads for %s', async (code, reason) => {
    const module = await inspect(code);
    expect(module?.systems).toBeNull();
    expect(module?.reason).toContain(reason);
  });

  it('ignores files without systems, and classes that only look like one', async () => {
    expect(await inspect(`export const a = 1;`)).toBeNull();
    expect(
      inspectSystemModule(
        ast(
          `import { createSystem } from './mine.js'; export class A extends createSystem() {}`,
        ),
      ),
    ).toBeNull();
  });
});

describe('HotSystemModules', () => {
  const SYSTEM = `import { createSystem } from '@iwsdk/core';\nexport class A extends createSystem({}) {}\n`;
  const COMPONENT = `import { createComponent } from '@iwsdk/core';\nexport const T = createComponent('T', {});\n`;

  function app() {
    const modules = new HotSystemModules(ROOT);
    const graph = new Map<string, GraphModule>();
    const serve = (file: string, code: string) => {
      const id = path.join(ROOT, file);
      const footer = modules.footer(id, () => ast(code), code);
      const module = graph.get(file) ?? {
        id,
        file: id,
        url: `/${file}`,
        importers: new Set<GraphModule>(),
      };
      module.isSelfAccepting = footer?.includes('hot.accept()') ?? false;
      graph.set(file, module);
      return footer;
    };
    const link = (from: string, to: string) =>
      graph.get(to)!.importers.add(graph.get(from)!);
    const plan = (...files: string[]) =>
      modules.plan(files.map((file) => graph.get(file)!));
    return { modules, graph, serve, link, plan };
  }

  it('hands the new classes to the page and accepts the update', () => {
    const footer = app().serve('src/a.ts', SYSTEM)!;
    expect(footer).toContain('file: "src/a.ts", systems: { "A": A }');
    expect(footer).toContain('import.meta.hot.accept()');
    expect(() => ast(`${SYSTEM}${footer}`)).not.toThrow();
  });

  it('leaves other files alone, and only reports files that need a reload', () => {
    const { serve, modules } = app();
    expect(serve('src/math.ts', 'export const a = 1;')).toBeNull();
    expect(serve('node_modules/x/a.js', SYSTEM)).toBeNull();
    expect(modules.footer('\0virtual', () => ast(''), SYSTEM)).toBeNull();
    expect(serve('../lib/a.js', SYSTEM)).toBeNull();
    expect(serve('src/scene.ts', COMPONENT)).toBeNull();
    const both = serve('src/both.ts', `${SYSTEM}export const SPEED = 1;`)!;
    expect(both).toContain('reason: "it also exports SPEED');
    expect(both).not.toContain('accept');
  });

  it('tells the page when a file stops being replaceable', () => {
    const { serve } = app();
    serve('src/a.ts', SYSTEM);
    const footer = serve('src/a.ts', 'export const a = 1;')!;
    expect(footer).toContain('reason: "it no longer has systems"');
    expect(footer).toContain('accept');
    // Also when only a component is left: running it again on the same page would define it twice.
    serve('src/b.ts', SYSTEM);
    expect(serve('src/b.ts', COMPONENT)).toContain('no longer has systems');
  });

  it('plans an update for a system file and for a helper only systems use', () => {
    const { serve, link, plan } = app();
    serve('src/index.ts', 'x();');
    serve('src/a.ts', SYSTEM);
    serve('src/b.ts', SYSTEM);
    serve('src/math.ts', 'export const a = 1;');
    link('src/index.ts', 'src/a.ts');
    link('src/index.ts', 'src/b.ts');
    link('src/a.ts', 'src/math.ts');
    link('src/b.ts', 'src/math.ts');
    expect(plan('src/a.ts')).toEqual({
      files: ['src/a.ts'],
      urls: ['/src/a.ts'],
      stale: ['/src/a.ts'],
    });
    expect(plan('src/math.ts')).toEqual({
      files: ['src/a.ts', 'src/b.ts'],
      urls: ['/src/a.ts', '/src/b.ts'],
      stale: ['/src/math.ts', '/src/a.ts', '/src/b.ts'],
    });
    expect(plan('src/index.ts')).toBeNull();
    expect(plan('src/a.ts', 'src/index.ts')).toBeNull();
    link('src/index.ts', 'src/math.ts');
    expect(plan('src/math.ts')).toBeNull();
  });

  it('reloads for a component file, even when only a system file imports it', () => {
    const { serve, link, plan, modules, graph } = app();
    serve('src/index.ts', 'x();');
    serve('src/a.ts', SYSTEM);
    serve('src/t.ts', COMPONENT);
    link('src/index.ts', 'src/a.ts');
    link('src/a.ts', 'src/t.ts');
    expect(plan('src/t.ts')).toBeNull();
    // Vite alone would deliver this edit to a.ts and define T a second time.
    expect(modules.reaches(graph.get('src/t.ts')!)).toBe(true);
    expect(modules.reaches(graph.get('src/index.ts')!)).toBe(false);
  });
});
