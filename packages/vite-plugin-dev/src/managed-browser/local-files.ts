/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createReadStream, existsSync, realpathSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';

const ROUTE = '/@iwsdk-local/';

const TYPES: Record<string, string> = {
  '.js': 'text/javascript',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
};

/** A CDN URL the SDK loads by default, as a pattern, and the dev-server path that has the same file. */
export type LocalFile = [pattern: string, path: string];

/**
 * The files the SDK loads from a CDN by default, served from installed packages. The Node runtime loads only from the
 * dev server, so its page asks for these instead (@iwsdk/dev-runtime's local-files.ts). Browsers keep the CDN.
 */
export class LocalFiles {
  /** Exactly the files that can be served, by URL path. */
  private readonly files = new Map<string, string>();
  /** For the page (`window.__IWSDK_LOCAL_FILES`). */
  readonly redirects: LocalFile[] = [];

  /** `inputProfiles` is the directory with the controller and hand models that @iwsdk/runtime-node ships. */
  constructor(root: string, inputProfiles: string) {
    this.add(
      'three',
      threeLibs(root),
      [
        'draco/gltf/draco_decoder.js',
        'draco/gltf/draco_decoder.wasm',
        'draco/gltf/draco_wasm_wrapper.js',
        'basis/basis_transcoder.js',
        'basis/basis_transcoder.wasm',
      ],
      'https://unpkg\\.com/three@[^/]+/examples/jsm/libs',
    );
    this.add(
      'input-profiles',
      inputProfiles,
      ['meta-quest-touch-plus', 'generic-hand'].flatMap((profile) => [
        `${profile}/left.glb`,
        `${profile}/right.glb`,
      ]),
      'https://cdn\\.jsdelivr\\.net/npm/@webxr-input-profiles/assets@[^/]+/dist/profiles',
    );
  }

  private add(
    name: string,
    directory: string | null,
    files: string[],
    from: string,
  ): void {
    for (const file of files) {
      const source = directory && path.join(directory, file);
      if (source && existsSync(source)) {
        this.files.set(`${ROUTE}${name}/${file}`, source);
        this.redirects.push([
          `^${from}/${file.replace(/\./g, '\\.')}$`,
          `${ROUTE}${name}/${file}`,
        ]);
      }
    }
  }

  /** Answers a request for one of the files; false for any other request. */
  serve(request: IncomingMessage, response: ServerResponse): boolean {
    const file = this.files.get(request.url?.split('?')[0] ?? '');
    if (!file || (request.method !== 'GET' && request.method !== 'HEAD')) {
      return false;
    }
    response.setHeader('content-type', TYPES[path.extname(file)]!);
    if (request.method === 'HEAD') {
      response.end();
      return true;
    }
    createReadStream(file)
      .on('error', () => {
        response.statusCode = 500;
        response.end();
      })
      .pipe(response);
    return true;
  }
}

/** The decoders of the three that the app's @iwsdk/core uses (they have to match its loaders). */
function threeLibs(root: string): string | null {
  const core = installed(root, '@iwsdk/core');
  const three = core && installed(core, 'three');
  return three && path.join(three, 'examples/jsm/libs');
}

/** The directory of package `name` as code in `from` finds it. */
function installed(from: string, name: string): string | null {
  for (let dir = path.resolve(from); ; dir = path.dirname(dir)) {
    const found = path.join(dir, 'node_modules', name);
    if (existsSync(found)) {
      return realpathSync(found);
    }
    if (path.dirname(dir) === dir) {
      return null;
    }
  }
}
