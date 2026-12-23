/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

/**
 * `dev.hotSystems`: replace edited systems in the running app instead of reloading the page.
 *
 * Works like React Fast Refresh. A source file whose exports are all system classes accepts its own update: Vite
 * evaluates the new file, and a footer added here hands the new classes to @iwsdk/dev-runtime, which swaps them for
 * the registered ones. Every other file (components, constants, app startup) reloads the page as before. The app's
 * code does not change: it still calls `world.registerSystem(MySystem)`.
 */

import path from 'node:path';

/** The page global the footer reports to. @iwsdk/dev-runtime takes it over (dev-runtime/src/hot-systems.ts). */
const PAGE_GLOBAL = '__IWSDK_HOT_SYSTEMS__';

/** The ESTree nodes used here (Rollup's `this.parse`). */
interface Node {
  type: string;
  [key: string]: any;
}

export interface SystemModule {
  /** Exported name to local binding, when edits to this file can be applied in place. */
  systems: Record<string, string> | null;
  /** Why this file, which has systems, needs a page reload. */
  reason?: string;
  /** It calls createComponent. Component ids are unique per page, so such a file can only run once. */
  definesComponents: boolean;
}

/** What a compiled source file exports. Null when it has no systems and defines no components. */
export function inspectSystemModule(program: Node): SystemModule | null {
  const factories = { createSystem: new Set(), createComponent: new Set() };
  const namespaces = new Set<string>();
  const bindings = new Map<string, Node | null>();
  for (const statement of program.body as Node[]) {
    if (statement.type === 'ImportDeclaration') {
      if (statement.source.value !== '@iwsdk/core') {
        continue;
      }
      for (const specifier of statement.specifiers as Node[]) {
        if (specifier.type === 'ImportNamespaceSpecifier') {
          namespaces.add(specifier.local.name);
        } else if (specifier.type === 'ImportSpecifier') {
          const imported = specifier.imported.name ?? specifier.imported.value;
          if (imported === 'createSystem' || imported === 'createComponent') {
            factories[imported as keyof typeof factories].add(
              specifier.local.name,
            );
          }
        }
      }
      continue;
    }
    const declaration = statement.type.startsWith('Export')
      ? statement.declaration
      : statement;
    if (declaration?.type === 'ClassDeclaration') {
      bindings.set(declaration.id?.name ?? '*default*', declaration);
    } else if (declaration?.type === 'VariableDeclaration') {
      for (const declarator of declaration.declarations as Node[]) {
        if (declarator.id.type === 'Identifier') {
          bindings.set(declarator.id.name, declarator.init);
        }
      }
    }
  }

  const calls = (node: Node, factory: keyof typeof factories): boolean => {
    const callee = node.type === 'CallExpression' ? node.callee : null;
    return (
      callee != null &&
      (callee.type === 'Identifier'
        ? factories[factory].has(callee.name)
        : callee.type === 'MemberExpression' &&
          callee.object.type === 'Identifier' &&
          namespaces.has(callee.object.name) &&
          callee.property.name === factory)
    );
  };
  // `class A extends createSystem(...)`, `class B extends A`, and the `let A = _A` esbuild writes for static fields.
  const isSystem = (node: Node | null | undefined, depth = 0): boolean => {
    if (!node || depth > 8) {
      return false;
    }
    if (node.type === 'Identifier') {
      return isSystem(bindings.get(node.name), depth + 1);
    }
    return (
      calls(node, 'createSystem') ||
      ((node.type === 'ClassDeclaration' || node.type === 'ClassExpression') &&
        isSystem(node.superClass, depth + 1))
    );
  };

  const definesComponents = some(program, (node) =>
    calls(node, 'createComponent'),
  );
  if (![...bindings.values()].some((node) => isSystem(node))) {
    return definesComponents ? { systems: null, definesComponents } : null;
  }
  const cold = (reason: string): SystemModule => ({
    systems: null,
    reason,
    definesComponents,
  });
  if (definesComponents) {
    return cold('it defines components; move them to their own file');
  }

  if (awaits(program)) {
    return cold('it awaits when it loads');
  }

  const systems: Record<string, string> = {};
  for (const statement of program.body as Node[]) {
    switch (statement.type) {
      case 'ExportAllDeclaration':
        return cold('it re-exports another file');
      case 'ExportDefaultDeclaration': {
        const { declaration } = statement;
        const name =
          declaration.type === 'Identifier'
            ? declaration.name
            : declaration.id?.name;
        if (!name || !isSystem(bindings.get(name))) {
          return cold('its default export is not a named system class');
        }
        systems.default = name;
        break;
      }
      case 'ExportNamedDeclaration': {
        if (statement.source) {
          return cold('it re-exports another file');
        }
        const names: Array<[string, string]> = statement.declaration
          ? (statement.declaration.declarations ?? [statement.declaration]).map(
              (d: Node) => [d.id.name, d.id.name],
            )
          : statement.specifiers.map((s: Node) => [
              s.exported.name ?? s.exported.value,
              s.local.name,
            ]);
        for (const [exported, local] of names) {
          if (!isSystem(bindings.get(local))) {
            return cold(
              `it also exports ${exported ?? 'a value'}, which is not a system`,
            );
          }
          systems[exported] = local;
        }
        break;
      }
      case 'ExpressionStatement':
        // Running the file again must do nothing but define classes. `X.field = …` and esbuild's `__name(X, …)` do.
        if (!definesOnly(statement.expression)) {
          return cold('it runs code when it loads');
        }
        break;
      case 'ImportDeclaration':
      case 'ClassDeclaration':
      case 'FunctionDeclaration':
      case 'VariableDeclaration':
      case 'EmptyStatement':
        break;
      default:
        return cold('it runs code when it loads');
    }
  }
  return Object.keys(systems).length > 0
    ? { systems, definesComponents }
    : cold('it does not export its systems');
}

function definesOnly(expression: Node): boolean {
  return (
    expression.type === 'Literal' ||
    (expression.type === 'AssignmentExpression' &&
      expression.left.type === 'MemberExpression' &&
      expression.left.object.type === 'Identifier') ||
    (expression.type === 'CallExpression' &&
      ['__publicField', '__name'].includes(expression.callee.name))
  );
}

/** Top-level await: the new classes would arrive at a later time than the edit. */
function awaits(node: unknown): boolean {
  if (Array.isArray(node)) {
    return node.some(awaits);
  }
  const type = (node as Node | null)?.type;
  if (typeof type !== 'string' || /Function|MethodDefinition/.test(type)) {
    return false;
  }
  return (
    type === 'AwaitExpression' ||
    Object.values(node as Node).some(
      (value) => typeof value === 'object' && awaits(value),
    )
  );
}

function some(node: unknown, test: (node: Node) => boolean): boolean {
  if (Array.isArray(node)) {
    return node.some((item) => some(item, test));
  }
  if (node == null || typeof (node as Node).type !== 'string') {
    return false;
  }
  return (
    test(node as Node) ||
    Object.values(node as Node).some(
      (value) => typeof value === 'object' && some(value, test),
    )
  );
}

/** The part of Vite's module graph used here. */
export interface GraphModule {
  id: string | null;
  url: string;
  file: string | null;
  importers: Set<GraphModule>;
  isSelfAccepting?: boolean;
}

/** What to evaluate again to apply an edit in place. */
export interface HotUpdate {
  /** Root-relative system files, which report their new classes to the page. */
  files: string[];
  /** Their module URLs, in the same order. */
  urls: string[];
  /** Every module URL that must be loaded again: the edited files and what lies between them and `urls`. */
  stale: string[];
}

/** One dev server's record of which source files have systems, and the edits it can apply in place. */
export class HotSystemModules {
  /** Root-relative file to what it exported when it was last served. */
  private readonly modules = new Map<string, SystemModule>();
  /** Files the page may have loaded with replaceable systems. */
  private readonly served = new Set<string>();

  constructor(private readonly root: string) {}

  /** The footer for a compiled source file, or null when it needs none. */
  footer(id: string, parse: () => Node, code: string): string | null {
    const file = this.fileOf(id);
    if (file == null) {
      return null;
    }
    const module = /\bcreate(System|Component)\b/.test(code)
      ? inspectSystemModule(parse())
      : null;
    if (module) {
      this.modules.set(file, module);
    } else {
      this.modules.delete(file);
    }
    if (!module?.systems && !module?.reason && !this.served.has(file)) {
      return null;
    }
    const reason = module?.reason ?? 'it no longer has systems';
    // A file that stops being replaceable still accepts its update, so that the page hears about it and reloads.
    const accepts = module?.systems != null || this.served.has(file);
    if (module?.systems) {
      this.served.add(file);
    }
    const entry = module?.systems
      ? `systems: { ${Object.entries(module.systems)
          .map(([exported, local]) => `${JSON.stringify(exported)}: ${local}`)
          .join(', ')} }`
      : `reason: ${JSON.stringify(reason)}`;
    // Without the dev runtime nothing would take the new classes: reload instead of keeping old code.
    return `
;{
  const __iwsdkEntry = { file: ${JSON.stringify(file)}, ${entry} };
  const __iwsdkPage = (globalThis.${PAGE_GLOBAL} ??= []);
  if (Array.isArray(__iwsdkPage) && __iwsdkPage.some((seen) => seen.file === __iwsdkEntry.file)) location.reload();
  else __iwsdkPage.push(__iwsdkEntry);
}${accepts ? '\nif (import.meta.hot) import.meta.hot.accept();' : ''}
`;
  }

  /**
   * How to apply these edits in place, or null when they need a fresh page: every path from an edited file to the
   * page has to end at a file with replaceable systems, without running a component definition twice.
   */
  plan(changed: Iterable<GraphModule>): HotUpdate | null {
    const stale = new Set<GraphModule>();
    const boundaries = new Map<string, GraphModule>();
    const queue = [...changed];
    if (queue.length === 0) {
      return null;
    }
    for (const module of queue) {
      if (stale.has(module)) {
        continue;
      }
      stale.add(module);
      const file = module.file && this.fileOf(module.file);
      const known = file ? this.modules.get(file) : undefined;
      if (!file || known?.definesComponents) {
        return null;
      }
      if (known?.systems && module.isSelfAccepting) {
        boundaries.set(file, module);
        continue;
      }
      if (module.importers.size === 0 || module.isSelfAccepting) {
        return null;
      }
      queue.push(...module.importers);
    }
    return {
      files: [...boundaries.keys()],
      urls: [...boundaries.values()].map((module) => module.url),
      stale: [...stale].map((module) => module.url),
    };
  }

  /** Whether Vite would deliver an update for this module to a file with systems. */
  reaches(module: GraphModule, seen = new Set<GraphModule>()): boolean {
    if (seen.has(module)) {
      return false;
    }
    seen.add(module);
    const file = module.file && this.fileOf(module.file);
    return (
      (!!file && this.served.has(file)) ||
      [...module.importers].some((importer) => this.reaches(importer, seen))
    );
  }

  /** Root-relative path of an app source file; null for anything else. */
  private fileOf(id: string): string | null {
    const [file, query] = id.split('?');
    if (
      !file ||
      (query && !/^[tv]=/.test(query)) ||
      !/\.[cm]?[jt]sx?$/.test(file) ||
      !path.isAbsolute(file)
    ) {
      return null;
    }
    const relative = path.relative(this.root, file).split(path.sep).join('/');
    return relative.startsWith('../') ||
      path.isAbsolute(relative) ||
      relative.split('/').includes('node_modules')
      ? null
      : relative;
  }
}
