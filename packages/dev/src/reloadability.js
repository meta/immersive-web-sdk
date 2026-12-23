/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

// Stay off the startup path for commands that run every frame. Parse syntax only,
// without evaluating app modules, following imports or loading tsconfig plugins.
export function inspectReloadability(root) {
  const ts = createRequire(import.meta.url)('typescript');
  const result = {
    ran: false,
    files: 0,
    systems: 0,
    total: 0,
    warnings: [],
  };
  function visit(dir) {
    for (const entry of readdirSync(path.join(root, dir), {
      withFileTypes: true,
    })) {
      const file = dir + '/' + entry.name;
      if (entry.isDirectory()) {
        if (
          !['node_modules', 'dist', 'build'].includes(entry.name) &&
          !entry.name.startsWith('.')
        )
          visit(file);
      } else if (
        entry.isFile() &&
        /\.[cm]?[jt]sx?$/iu.test(file) &&
        !/\.d\.[cm]?ts$/iu.test(file)
      ) {
        const source = ts.createSourceFile(
          file,
          readFileSync(path.join(root, file), 'utf8'),
          ts.ScriptTarget.Latest,
          true,
        );
        if (source.parseDiagnostics.length) {
          result.note ??=
            'Incomplete scan. Fix syntax errors in ' + file + ' and retry.';
          continue;
        }
        result.files++;
        for (const system of systemsIn(ts, source)) {
          result.systems++;
          inspectSystem(ts, system, (node, rule, what, fix) => {
            result.total++;
            if (result.total > 20) return;
            const { line, character } = source.getLineAndCharacterOfPosition(
              node.getStart(),
            );
            result.warnings.push({
              system:
                system.name?.text ?? system.parent.name?.text ?? '(anonymous)',
              where: file + ':' + (line + 1) + ':' + (character + 1),
              rule,
              what,
              fix,
            });
          });
        }
      }
    }
  }
  try {
    if (
      lstatSync(path.join(root, 'src'), {
        throwIfNoEntry: false,
      })?.isDirectory()
    )
      visit('src');
    result.ran = result.files > 0;
    if (!result.ran)
      result.note ??= 'No JavaScript or TypeScript sources found in src/.';
    else if (!result.systems)
      result.note ??=
        'No classes directly extending createSystem from @iwsdk/core found in src/.';
  } catch (error) {
    result.note =
      'Incomplete scan. Could not inspect src/ (' +
      (error.code ?? error.name) +
      ').';
  }
  return result;
}

function systemsIn(ts, source) {
  const factories = new Set();
  for (const statement of source.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      statement.moduleSpecifier.text !== '@iwsdk/core'
    )
      continue;
    const bindings = statement.importClause?.namedBindings;
    if (!bindings) continue;
    if (ts.isNamespaceImport(bindings)) {
      factories.add(bindings.name.text + '.createSystem');
    } else {
      for (const spec of bindings.elements) {
        const name = (spec.propertyName ?? spec.name).text;
        if (name === 'createSystem') factories.add(spec.name.text);
      }
    }
  }
  const systems = [];
  function walk(node) {
    if (ts.isClassLike(node)) {
      const base = node.heritageClauses?.find(
        (c) => c.token === ts.SyntaxKind.ExtendsKeyword,
      )?.types[0].expression;
      if (
        base &&
        ts.isCallExpression(base) &&
        factories.has(base.expression.getText())
      )
        systems.push(node);
    }
    ts.forEachChild(node, walk);
  }
  if (factories.size) walk(source);
  return systems;
}

// These are review prompts, not a proof. Match simple teardown pairs in either
// order and report each field once. Do not infer ownership of nested objects.
function inspectSystem(ts, system, warn) {
  const k = ts.SyntaxKind;
  const field = (n) =>
    ts.isPropertyAccessExpression(n) && n.expression.kind === k.ThisKeyword
      ? n.name.text
      : undefined;
  const text = (n) => n.getText().replaceAll('?.', '.');
  const writes = new Map();
  const reads = new Set();
  const collections = new Set();
  const resources = new Set();
  const needed = [];
  const cleanup = new Set();
  let method,
    destroy,
    usesCleanup = false,
    callsSuper = false;
  for (const member of system.members) {
    if (!ts.isPropertyDeclaration(member) || !member.initializer) continue;
    const init = member.initializer;
    if (
      ts.isArrayLiteralExpression(init) ||
      (ts.isNewExpression(init) &&
        ['Map', 'Set', 'Array'].includes(text(init.expression)))
    ) {
      collections.add(member.name.getText());
    }
  }
  function write(target, read, value) {
    const name = field(target);
    if (!name || name === 'cleanupFuncs') return;
    // Outside update, a single assignment in a helper is often just a
    // reference to a view. Prioritize repeated writes and scalar transitions.
    const previous = writes.get(name);
    const likelyState =
      read ||
      method === 'update' ||
      previous !== undefined ||
      ts.isLiteralExpression(value) ||
      [k.TrueKeyword, k.FalseKeyword, k.BinaryExpression].includes(value.kind);
    writes.set(name, { target: previous?.target ?? target, likelyState });
    if (read) reads.add(name);
  }
  function handle(node) {
    const p = node.parent;
    if (ts.isVariableDeclaration(p)) return text(p.name);
    if (ts.isPropertyDeclaration(p)) return 'this.' + p.name.getText();
    if (ts.isBinaryExpression(p) && p.operatorToken.kind === k.EqualsToken)
      return text(p.left);
  }
  function listenerKey(call) {
    const [event, fn, options] = call.arguments;
    if (
      !event ||
      !fn ||
      !(ts.isIdentifier(fn) || ts.isPropertyAccessExpression(fn))
    )
      return;
    const capture =
      options?.kind === k.TrueKeyword ||
      (options &&
        ts.isObjectLiteralExpression(options) &&
        options.properties.some(
          (p) =>
            p.name?.getText() === 'capture' &&
            p.initializer?.kind === k.TrueKeyword,
        ));
    return JSON.stringify([
      ts.isPropertyAccessExpression(call.expression)
        ? text(call.expression.expression)
        : 'window',
      event.text ?? text(event),
      text(fn),
      !!capture,
    ]);
  }
  function inspectCall(call, teardown) {
    const expr = call.expression;
    const name = ts.isPropertyAccessExpression(expr)
      ? expr.name.text
      : text(expr);
    const target = ts.isPropertyAccessExpression(expr) ? expr.expression : null;
    const [arg] = call.arguments;
    if (text(expr) === 'this.cleanupFuncs.push') {
      usesCleanup = true;
      for (const fn of call.arguments) {
        if (ts.isIdentifier(fn) || ts.isPropertyAccessExpression(fn))
          cleanup.add(text(fn));
        if (ts.isArrowFunction(fn) || ts.isFunctionExpression(fn))
          walk(fn, true, false);
        else walk(fn, false, false);
      }
      return;
    }
    if (teardown) {
      if (text(expr) === 'super.destroy') callsSuper = true;
      if (name === 'removeEventListener') {
        const key = listenerKey(call);
        if (key) cleanup.add(key);
      }
      if (
        arg &&
        ['clearInterval', 'clearTimeout', 'cancelAnimationFrame'].includes(name)
      )
        cleanup.add(name + ':' + text(arg));
      cleanup.add(text(expr));
    } else if (name === 'addEventListener') {
      needed.push([
        call,
        listenerKey(call),
        'listener',
        'Remove the same listener with the same capture flag in cleanupFuncs.',
      ]);
    } else if (target && name === 'subscribe') {
      if (
        !ts.isCallExpression(call.parent) ||
        text(call.parent.expression) !== 'this.cleanupFuncs.push'
      )
        needed.push([
          call,
          handle(call),
          'subscription',
          'Push the unsubscribe function into this.cleanupFuncs.',
        ]);
    } else if (
      ['setInterval', 'setTimeout', 'requestAnimationFrame'].includes(name)
    ) {
      const cancel =
        name === 'requestAnimationFrame'
          ? 'cancelAnimationFrame'
          : name.replace('set', 'clear');
      const ref = handle(call);
      needed.push([
        call,
        ref && cancel + ':' + ref,
        'timer',
        'Save the handle and call ' + cancel + ' in cleanupFuncs.',
      ]);
    } else if (
      target &&
      collections.has(field(target)) &&
      method === 'update' &&
      ['push', 'splice', 'set', 'add', 'delete'].includes(name)
    ) {
      write(target, true);
    }
    return true;
  }
  function walk(node, teardown, setup) {
    if (ts.isClassLike(node)) return;
    if (ts.isCallExpression(node) && !inspectCall(node, teardown)) return;
    if (!teardown && ts.isNewExpression(node)) {
      const ref = handle(node);
      const type = text(node.expression).split('.').at(-1);
      const release =
        type === 'Worker'
          ? 'terminate'
          : type === 'AudioContext'
            ? 'close'
            : /(?:Material|Geometry|Texture|RenderTarget)$/u.test(type)
              ? 'dispose'
              : null;
      if (release && ref && (setup || release !== 'dispose')) {
        resources.add(ref);
        needed.push([
          node,
          ref + '.' + release,
          'resource',
          'If this system owns ' +
            ref +
            ', call its ' +
            release +
            '() on unload.',
        ]);
      }
    }
    if (!teardown && !setup) {
      if (ts.isBinaryExpression(node)) {
        const op = node.operatorToken.kind;
        if (
          op >= k.FirstAssignment &&
          op <= k.LastAssignment &&
          field(node.left)
        ) {
          write(node.left, op !== k.EqualsToken, node.right);
          walk(node.right, teardown, setup);
          return;
        }
      }
      if (
        (ts.isPostfixUnaryExpression(node) ||
          ts.isPrefixUnaryExpression(node)) &&
        [k.PlusPlusToken, k.MinusMinusToken].includes(node.operator)
      )
        write(node.operand, true);
      if (field(node)) {
        // A field only compared for equality often caches the last UI value.
        const op = node.parent.operatorToken?.kind;
        if (
          ![k.EqualsEqualsEqualsToken, k.ExclamationEqualsEqualsToken].includes(
            op,
          )
        )
          reads.add(field(node));
      }
    }
    const inSetup =
      setup && !ts.isArrowFunction(node) && !ts.isFunctionExpression(node);
    ts.forEachChild(node, (child) => walk(child, teardown, inSetup));
  }
  for (const member of system.members) {
    method = member.name?.getText();
    if (method === 'destroy') destroy = member;
    if (
      ['init', 'destroy'].includes(method) &&
      member.modifiers?.some((m) => m.kind === k.AsyncKeyword)
    )
      warn(
        member,
        'lifecycle',
        method + ' is async.',
        'System replacement is synchronous. Finish async work separately and cancel it on unload.',
      );
    walk(
      member,
      method === 'destroy',
      method === 'init' ||
        ts.isConstructorDeclaration(member) ||
        ts.isPropertyDeclaration(member),
    );
  }
  if (destroy && usesCleanup && !callsSuper)
    warn(
      destroy,
      'lifecycle',
      'destroy overrides the cleanup handler.',
      'Call super.destroy() to run cleanupFuncs.',
    );
  for (const [name, { target, likelyState }] of writes) {
    if (likelyState && reads.has(name) && !resources.has('this.' + name))
      warn(
        target,
        'state',
        'Review mutable field this.' + name + '.',
        'If it affects future behavior, store it in a component. A cache rebuilt from components is fine.',
      );
  }
  for (const [node, key, rule, fix] of needed) {
    if (!key || !cleanup.has(key))
      warn(node, rule, 'No matching cleanup found for this ' + rule + '.', fix);
  }
}
