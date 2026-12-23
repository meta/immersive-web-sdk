/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NodeDocuments } from '../src/managed-browser/node-documents.js';
import { comboKeys } from '../src/managed-browser/node-page-commands.js';

let root: string;
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'iwsdk-node-documents-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('NodeDocuments', () => {
  it('keeps a document until a file changes, also one that changes while it is transformed', async () => {
    const index = path.join(root, 'index.html');
    writeFileSync(index, 'old');
    let transforms = 0;
    let wait: Promise<void> | null = null;
    const documents = new NodeDocuments(
      {
        transformIndexHtml: async (_url: string, html: string) => {
          transforms++;
          await wait;
          return `<${html}>`;
        },
      },
      root,
    );
    const get = (userAgent = 'IWSDK-NodeRuntime/1') =>
      new Promise<string | false>((resolve, reject) => {
        const served = documents.serve(
          {
            method: 'GET',
            url: '/',
            headers: { 'user-agent': userAgent },
          } as unknown as IncomingMessage,
          {
            setHeader: () => {},
            end: (html: string) => resolve(html),
          } as unknown as ServerResponse,
          reject,
        );
        if (!served) {
          resolve(false);
        }
      });
    expect(await get('Chrome')).toBe(false);
    expect(await get()).toBe('<old>');
    expect(await get()).toBe('<old>');
    expect(transforms).toBe(1);

    documents.forget();
    let done!: () => void;
    wait = new Promise((resolve) => (done = resolve));
    const during = get();
    writeFileSync(index, 'new');
    documents.forget();
    done();
    expect(await during).toBe('<old>');
    expect(await get()).toBe('<new>');
  });
});

describe('comboKeys', () => {
  it('splits a combination and keeps the + key', () => {
    expect(comboKeys('Control+Shift+A')).toEqual(['Control', 'Shift', 'A']);
    expect(comboKeys('+')).toEqual(['+']);
    expect(comboKeys('Shift++')).toEqual(['Shift', '+']);
  });
});
