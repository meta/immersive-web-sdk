/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import {
  FileTracker,
  isInside,
  nextGeneration,
  recentServerLines,
  trackPublicRequest,
} from '../src/managed-browser/file-tracker.js';

let dir: string;
let root: string;
const write = (rel: string, text: string) => {
  const file = path.join(dir, rel);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
  return file;
};
/** A later mtime than the baseline's, whatever the filesystem's granularity. */
const touch = (file: string) => {
  const t = statSync(file).mtimeMs / 1000 + 5;
  utimesSync(file, t, t);
};
const tracker = () =>
  new FileTracker({
    root,
    mode: 'development',
    configFile: path.join(root, 'vite.config.ts'),
    configFileDependencies: [path.join(root, 'config/helper.ts')],
    cacheDir: path.join(root, 'node_modules/.vite'),
  });

beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'iwsdk-tracker-'));
  root = path.join(dir, 'app');
  write('app/index.html', '<html></html>');
  write('app/tsconfig.json', '{}');
  write('app/vite.config.ts', 'export default {}');
  write('app/config/helper.ts', 'export const a = 1');
  write('app/iwsdk.config.json', '{}');
  write('app/package-lock.json', '{}');
  write('app/src/game.ts', 'export const speed = 1;');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

test('a file on another Windows drive is not inside a directory', () => {
  const cache = 'C:\\app\\node_modules\\.vite';
  expect(isInside(cache, `${cache}\\deps\\three.js`, path.win32)).toBe(true);
  expect(isInside(cache, 'C:\\app\\src\\a.ts', path.win32)).toBe(false);
  expect(isInside(cache, 'D:\\lib\\src\\a.ts', path.win32)).toBe(false);
});

describe('FileTracker', () => {
  test('an edit to a module Vite read is seen without any watcher event', () => {
    const t = tracker();
    const game = path.join(root, 'src/game.ts');
    t.read(`${game}?import`);
    expect(t.check()).toEqual({ changed: [], because: [] });
    writeFileSync(game, 'export const speed = 22;');
    expect(t.check()).toEqual({
      changed: ['src/game.ts'],
      because: ['src/game.ts'],
    });
    expect(t.pending()).toEqual(['src/game.ts']);
    t.accept(['src/game.ts']);
    expect(t.check().changed).toEqual([]);
  });

  test("a file is accepted by its path, however Vite wrote it (on Windows its ids are not the system's paths)", () => {
    const t = tracker();
    const game = path.join(root, 'src/game.ts');
    const map = write('app/public/map.json', '1');
    t.read(`${root}//src/./game.ts`);
    t.served(`${root}/public//map.json`);
    writeFileSync(game, 'export const speed = 22;');
    writeFileSync(map, '22');
    const { changed } = t.check();
    expect(changed).toEqual(['src/game.ts', 'public/map.json']);
    t.accept(changed);
    expect(t.check().changed).toEqual([]);
    writeFileSync(game, 'export const speed = 333;');
    t.prepare(['src/game.ts'])();
    expect(t.check().changed).toEqual([]);
  });

  test('keeps the read-time baseline when Vite reads the file again before the page reloads', () => {
    const t = tracker();
    const game = path.join(root, 'src/game.ts');
    t.read(game);
    writeFileSync(game, 'export const speed = 3;');
    t.read(game); // another client re-fetched it
    expect(t.check().changed).toEqual(['src/game.ts']);
  });

  test('a linked workspace package counts; installed packages and optimized deps do not', () => {
    const linked = write('packages/lib/src/index.ts', 'export const x = 1;');
    mkdirSync(path.join(root, 'node_modules'), { recursive: true });
    symlinkSync(
      path.join(dir, 'packages/lib'),
      path.join(root, 'node_modules/lib'),
    );
    const installed = write('app/node_modules/three/build/three.js', 'x');
    const optimized = write('app/node_modules/.vite/deps/three.js', 'x');
    const t = tracker();
    t.read(linked);
    t.read(installed);
    t.read(`${optimized}?v=abc`);
    t.read('\0virtual:iwsdk');
    writeFileSync(linked, 'export const x = 22;');
    writeFileSync(installed, 'yy');
    writeFileSync(optimized, 'yy');
    expect(t.check().changed).toEqual(['../packages/lib/src/index.ts']);
  });

  test('a public scene JSON is tracked once served', () => {
    const scene = write('app/public/scenes/main.json', '{"a":1}');
    const t = tracker();
    const publicDir = path.join(root, 'public');
    trackPublicRequest(t, publicDir, {
      method: 'GET',
      url: '/scenes/main.json?x=1',
    });
    trackPublicRequest(t, publicDir, {
      method: 'GET',
      url: '/../vite.config.ts',
    });
    trackPublicRequest(t, publicDir, { method: 'GET', url: '/missing.json' });
    writeFileSync(scene, '{"a":22}');
    expect(t.check().changed).toEqual(['public/scenes/main.json']);
  });

  test('index.html and tsconfig.json are the reload set', () => {
    const t = tracker();
    writeFileSync(path.join(root, 'index.html'), '<html><body></body></html>');
    writeFileSync(path.join(root, 'tsconfig.json'), '{"strict":true}');
    expect(t.check()).toEqual({
      changed: ['index.html', 'tsconfig.json'],
      because: ['index.html', 'tsconfig.json'],
    });
  });

  test('a touch that keeps the content is not a change', () => {
    const t = tracker();
    const game = path.join(root, 'src/game.ts');
    t.read(game);
    touch(game);
    expect(t.check().changed).toEqual([]);
    // An atomic save (new inode, same bytes) neither.
    rmSync(game);
    writeFileSync(game, 'export const speed = 1;');
    touch(game);
    expect(t.check().changed).toEqual([]);
  });

  test('.env (created) and a file vite.config imports ask for a config restart', () => {
    const t = tracker();
    write('app/.env', 'VITE_X=1');
    expect(t.check()).toMatchObject({
      restart: 'config',
      because: ['.env'],
    });
    const t2 = tracker();
    writeFileSync(path.join(root, 'config/helper.ts'), 'export const a = 22');
    expect(t2.check()).toMatchObject({
      restart: 'config',
      because: ['config/helper.ts'],
    });
  });

  test('a generation after an in-process restart knows the config files behind it', () => {
    nextGeneration(tracker());
    const old = tracker();
    expect(nextGeneration(old)).toEqual([]);
    writeFileSync(path.join(root, 'vite.config.ts'), 'export default {} // x');
    expect(nextGeneration(tracker())).toEqual(['vite.config.ts']);
  });

  test('a failed restart is reported until the config changes again', () => {
    const t = tracker();
    writeFileSync(path.join(root, 'vite.config.ts'), 'export default {');
    expect(t.check().restartFailed).toBeUndefined();
    t.restartFailed('vite.config.ts', ['server restart failed']);
    expect(t.check().restartFailed).toEqual({
      file: 'vite.config.ts',
      log: ['server restart failed'],
    });
    // The fix differs from the config the server runs (restoring that exact file needs no restart at all).
    writeFileSync(path.join(root, 'vite.config.ts'), 'export default { x: 1 }');
    expect(t.check()).toMatchObject({ restart: 'config' });
    expect(t.check().restartFailed).toBeUndefined();
  });

  test('the lockfile asks for a dependencies restart', () => {
    const t = tracker();
    writeFileSync(
      path.join(root, 'package-lock.json'),
      '{"lockfileVersion":3}',
    );
    writeFileSync(path.join(root, 'vite.config.ts'), 'export default { a }');
    expect(t.check()).toMatchObject({
      restart: 'dependencies',
      because: ['vite.config.ts', 'package-lock.json'],
    });
  });

  test('waits for the watcher after a tsconfig change, bounded', async () => {
    const t = tracker();
    writeFileSync(path.join(root, 'tsconfig.json'), '{"strict":true}');
    const started = Date.now();
    await t.waitForWatcher(['tsconfig.json'], 200);
    expect(Date.now() - started).toBeGreaterThanOrEqual(190);
    t.noteWatcher(path.join(root, 'tsconfig.json'));
    const again = Date.now();
    await t.waitForWatcher(['tsconfig.json', 'src/game.ts'], 2000);
    expect(Date.now() - again).toBeLessThan(100);
  });

  test('keeps the last server log lines', () => {
    const printed: string[] = [];
    const logger = {
      info: (m: string) => printed.push(m),
      warn: (m: string) => printed.push(m),
      error: (m: string) => printed.push(m),
    };
    const lines = recentServerLines(logger, 3);
    logger.info('one');
    logger.error('\x1b[31mserver restart failed\x1b[39m', {
      error: new Error('Unexpected token'),
    });
    logger.warn('three');
    expect(lines()).toEqual([
      'server restart failed',
      'Unexpected token',
      'three',
    ]);
    expect(printed).toHaveLength(3);
  });
});
