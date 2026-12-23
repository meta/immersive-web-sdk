/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LocalFiles } from '../src/managed-browser/local-files.js';

const REPOSITORY = path.resolve(import.meta.dirname, '../../..');
const models = mkdtempSync(path.join(tmpdir(), 'iwsdk-models-'));
let files: LocalFiles;
let server: http.Server;
let origin = '';

beforeAll(async () => {
  mkdirSync(path.join(models, 'generic-hand'));
  writeFileSync(path.join(models, 'generic-hand/left.glb'), 'left hand');
  writeFileSync(path.join(models, 'secret.txt'), 'secret');
  // A directory that resolves @iwsdk/core, as an app does.
  files = new LocalFiles(path.join(REPOSITORY, 'packages/dev-runtime'), models);
  server = http.createServer((request, response) => {
    if (!files.serve(request, response)) {
      response.statusCode = 404;
      response.end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  rmSync(models, { recursive: true, force: true });
});

/** Where the page asks for `url` instead. */
const redirect = (url: string) =>
  files.redirects.find(([pattern]) => new RegExp(pattern).test(url))?.[1];

describe('LocalFiles', () => {
  it("serves the decoders of the app's three for the SDK's default URLs", async () => {
    const libs = 'https://unpkg.com/three@0.185.0/examples/jsm/libs';
    for (const [file, type] of [
      ['draco/gltf/draco_wasm_wrapper.js', 'text/javascript'],
      ['draco/gltf/draco_decoder.wasm', 'application/wasm'],
      ['draco/gltf/draco_decoder.js', 'text/javascript'],
      ['basis/basis_transcoder.js', 'text/javascript'],
      ['basis/basis_transcoder.wasm', 'application/wasm'],
    ]) {
      const response = await fetch(origin + redirect(`${libs}/${file}`));
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe(type);
      expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(10_000);
    }
  });

  it('redirects only the models it has', async () => {
    const profiles =
      'https://cdn.jsdelivr.net/npm/@webxr-input-profiles/assets@1.0/dist/profiles';
    const hand = redirect(`${profiles}/generic-hand/left.glb`);
    expect(await (await fetch(origin + hand)).text()).toBe('left hand');
    for (const url of [
      `${profiles}/generic-hand/right.glb`,
      `${profiles}/meta-quest-touch-pro/left.glb`,
      `${profiles}/generic-hand/left.glb?x`,
      `https://example.com/?${profiles}/generic-hand/left.glb`,
    ]) {
      expect(redirect(url)).toBeUndefined();
    }
  });

  it('serves nothing else', async () => {
    for (const route of [
      '/@iwsdk-local/input-profiles/secret.txt',
      '/@iwsdk-local/input-profiles/../secret.txt',
      '/@iwsdk-local/input-profiles/generic-hand/%2e%2e/secret.txt',
      '/@iwsdk-local/three/../package.json',
      '/@iwsdk-local/',
    ]) {
      expect((await fetch(origin + route)).status).toBe(404);
    }
    const hand = `${origin}/@iwsdk-local/input-profiles/generic-hand/left.glb`;
    expect((await fetch(hand, { method: 'POST' })).status).toBe(404);
  });
});
