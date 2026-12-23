/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { describe, expect, it } from 'vitest';
import { gcObserverScript } from '../src/child/agent-clock.js';
import { displayUrl, levelName, pageFrames } from '../src/child/environment.js';
import {
  decodeDataUrl,
  reasonLine,
  resolveSpecifier,
} from '../src/child/realm.js';
import { SourceMapRegistry } from '../src/child/source-maps.js';
import { firstLocation } from '../src/clock-protocol.js';

describe('module specifiers', () => {
  it('resolves URLs and relative paths, refuses bare specifiers like a browser', () => {
    expect(resolveSpecifier('./a.js', 'https://h/src/b.ts')).toBe(
      'https://h/src/a.js',
    );
    expect(resolveSpecifier('/@vite/client', 'https://h/src/b.ts')).toBe(
      'https://h/@vite/client',
    );
    expect(resolveSpecifier('https://cdn/x.js', 'https://h/')).toBe(
      'https://cdn/x.js',
    );
    expect(() => resolveSpecifier('three', 'https://h/')).toThrow(
      /Failed to resolve module specifier/,
    );
  });

  it('decodes data: URLs', () => {
    expect(decodeDataUrl('data:text/javascript,export%20default%201')).toBe(
      'export default 1',
    );
    expect(
      decodeDataUrl(
        `data:text/javascript;base64,${Buffer.from('x=1').toString('base64')}`,
      ),
    ).toBe('x=1');
  });
});

describe('stacks and logs', () => {
  it('keeps only page frames', () => {
    const stack = [
      'Error: boom',
      '    at tick (https://h/src/app.ts:10:5)',
      '    at Realm.call (file:///x/runtime-node/dist/child/realm.js:81:20)',
      '    at Object.timer (iwn-runtime:///core/bootstrap.js:818:7)',
      '    at process.processTicksAndRejections (node:internal/process/task_queues:105:5)',
    ].join('\n');
    expect(pageFrames(stack)).toBe(
      'Error: boom\n    at tick (https://h/src/app.ts:10:5)',
    );
  });

  it('maps generated positions through an inline source map', async () => {
    // a.ts line 1 `const x = 1;` emitted at line 2 of the generated file.
    const map = {
      version: 3,
      sources: ['a.ts'],
      names: [],
      mappings: ';AAAA',
      file: 'a.js',
    };
    const source = `\n// generated\n//# sourceMappingURL=data:application/json;base64,${Buffer.from(JSON.stringify(map)).toString('base64')}`;
    const registry = new SourceMapRegistry(async () => null);
    registry.register('https://h/src/a.ts', source);
    expect(registry.map('https://h/src/a.ts', 2, 1)).toMatchObject({
      url: 'https://h/src/a.ts',
      line: 1,
      column: 1,
    });
    const mapped = registry.mapStack(
      'Error: x\n    at f (https://h/src/a.ts:2:1)',
    );
    expect(mapped).toBe('Error: x\n    at f (https://h/src/a.ts:1:1)');
  });

  it('names console levels and shortens data URLs', () => {
    expect([0, 1, 2, 3].map(levelName)).toEqual([
      'debug',
      'log',
      'warn',
      'error',
    ]);
    const long = `data:text/javascript;base64,${'A'.repeat(500)}`;
    expect(displayUrl(long).length).toBeLessThan(80);
    expect(displayUrl('https://h/a.js')).toBe('https://h/a.js');
  });
});

describe('firstLocation (errors[].at, stop.fired[].at)', () => {
  it('skips the message line and node_modules frames, strips the server origin', () => {
    expect(
      firstLocation(
        'TypeError: x\n    at update (http://localhost:8081/node_modules/.vite/deps/three.js:1:2)\n    at update (http://localhost:8081/src/drums.ts:42:17)',
      ),
    ).toBe('src/drums.ts:42:17');
    expect(firstLocation('Error: y\n    at x (src/a.ts:3:4)')).toBe(
      'src/a.ts:3:4',
    );
    expect(firstLocation('Error: no frames')).toBeNull();
  });
});

describe('a server error reason (a broken reload names the error)', () => {
  it("keeps the line after one that only announces it (Vite's esbuild failure)", () => {
    expect(
      reasonLine(
        'Transform failed with 1 error:\n/app/src/index.ts:12:15: ERROR: Unexpected ";"\n    at failureErrorWithLog',
      ),
    ).toBe(
      'Transform failed with 1 error: /app/src/index.ts:12:15: ERROR: Unexpected ";"',
    );
    expect(reasonLine('Failed to load url /src/x.ts\nmore')).toBe(
      'Failed to load url /src/x.ts',
    );
  });
});

describe('failed resources', () => {
  it('names Node network errors as Chromium does', async () => {
    const { chromeNetError } = await import('../src/child/page-host.js');
    expect(chromeNetError('getaddrinfo ENOTFOUND cdn.example')).toBe(
      'net::ERR_NAME_NOT_RESOLVED',
    );
    expect(chromeNetError('connect ECONNREFUSED 127.0.0.1:1')).toBe(
      'net::ERR_CONNECTION_REFUSED',
    );
    expect(chromeNetError('request timed out after 5 ms')).toBe(
      'net::ERR_TIMED_OUT',
    );
    expect(chromeNetError('weird')).toBe('net::ERR_FAILED');
  });
});

describe('held xr buttons (clock status held.xr)', () => {
  it('reads IWER controllers through inputSource.gamepad.buttons', async () => {
    const { heldXrButtons } = await import('../src/child/held-input.js');
    const pad = (values: number[]) => ({
      inputSource: { gamepad: { buttons: values.map((value) => ({ value })) } },
    });
    const device = {
      controllers: {
        left: pad([0, 0, 0, 0, 0]),
        right: pad([0, 1, 0, 0, 0.5]),
      },
    };
    expect(heldXrButtons(device)).toEqual([
      { device: 'controller-right', index: 1, name: 'squeeze', value: 1 },
      { device: 'controller-right', index: 3, name: 'a/x', value: 0.5 },
    ]);
    expect(heldXrButtons(undefined)).toEqual([]);
    expect(heldXrButtons({ controllers: {} })).toEqual([]);
  });
});

describe('gcObserverScript', () => {
  it("names the app's own scripts and exempts dependencies, vendored framework files and the runtime", () => {
    expect(gcObserverScript('http://localhost:5173/src/index.ts?t=1')).toBe(
      '/src/index.ts',
    );
    for (const url of [
      'http://localhost:5173/node_modules/.vite/deps/three.js?v=1',
      'http://localhost:5173/@fs/app/node_modules/@iwsdk/core/dist/vendor/basis/basis_transcoder.js',
      'http://localhost:5173/@fs/repo/packages/core/dist/vendor/basis/basis_transcoder.js',
      'iwn-runtime:///web/workers.js',
    ]) {
      expect(gcObserverScript(url)).toBeNull();
    }
    // A blob: worker is attributed to the script that created it.
    expect(
      gcObserverScript(
        'blob:http://localhost:5173/1d2c',
        'http://localhost:5173/node_modules/.vite/deps/three.js',
      ),
    ).toBeNull();
    expect(
      gcObserverScript(
        'blob:http://localhost:5173/1d2c',
        'http://localhost:5173/src/worker-host.ts',
      ),
    ).toBe('/src/worker-host.ts');
    expect(gcObserverScript('blob:http://localhost:5173/1d2c')).toBe(
      'a blob: script',
    );
  });
});
