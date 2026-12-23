/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { EventEmitter } from 'node:events';
import type { Page } from 'playwright';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { attachPlaywrightConsole } from '../src/managed-browser/chromium-console.js';
import { ManagedBrowserConsole } from '../src/managed-browser/console-capture.js';

afterEach(() => vi.restoreAllMocks());

const message = (type: string, text: string) => ({
  type: () => type,
  text: () => text,
  location: () => ({ url: '', lineNumber: 0, columnNumber: 0 }),
  args: () => [],
});

function printed(verbose: boolean) {
  const lines: unknown[][] = [];
  vi.spyOn(console, 'log').mockImplementation((...a) => void lines.push(a));
  vi.spyOn(console, 'error').mockImplementation((...a) => void lines.push(a));
  const page = new EventEmitter();
  const log = new ManagedBrowserConsole(verbose, ['secret']);
  attachPlaywrightConsole(log, page as unknown as Page);
  return { lines, page, log };
}

describe('the browser console in the dev server terminal', () => {
  it("names Chromium's own console types, also those the log does not keep", () => {
    const { lines, page } = printed(true);
    page.emit('console', message('warning', 'low battery'));
    page.emit('console', message('dir', 'an object, secret'));
    page.emit('console', message('error', 'broken'));
    expect(lines).toEqual([
      ['[browser:warning]', 'low battery'],
      ['[browser:dir]', 'an object, [redacted]'],
      ['[browser]', 'broken'],
    ]);
  });

  it('prints only errors and traced lines unless verbose, and names a worker', () => {
    const { lines, page, log } = printed(false);
    page.emit('console', message('warning', 'low battery'));
    page.emit('console', message('dir', 'an object'));
    page.emit('console', message('log', '[IWSDK-MCP-TRACE] step'));
    log.recordConsole({
      level: 'error',
      text: 'broken',
      args: [],
      source: "worker 2 'physics'",
    });
    expect(lines).toEqual([
      ['[browser:log]', '[IWSDK-MCP-TRACE] step'],
      ["[browser:worker 2 'physics']", 'broken'],
    ]);
  });
});
