/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import type { ViteDevServer } from 'vite';

interface NodeDocument {
  html: string;
  etag: string;
}

/**
 * The HTML documents of the Node runtime. It boots every page load in a fresh child, which fetches the document each
 * time: the transformed index.html is kept until any watched file changes, and served with an ETag (the child's HTTP
 * cache then revalidates it with a 304). Chromium's requests take Vite's own path.
 */
export class NodeDocuments {
  private readonly documents = new Map<string, NodeDocument>();
  private generation = 0;

  constructor(
    private readonly server: Pick<ViteDevServer, 'transformIndexHtml'>,
    private readonly root: string,
  ) {}

  /** A file changed: the next page gets a new document. */
  forget(): void {
    this.documents.clear();
    this.generation++;
  }

  /** Answers a Node runtime page's document request; false when the request is another one. */
  serve(
    request: IncomingMessage & { originalUrl?: string },
    response: ServerResponse,
    next: (error?: unknown) => void,
  ): boolean {
    const url = request.url ?? '/';
    const pathname = new URL(url, 'http://localhost').pathname;
    if (
      request.method !== 'GET' ||
      !/IWSDK-NodeRuntime/.test(String(request.headers['user-agent'])) ||
      !(pathname === '/' || pathname.endsWith('.html')) ||
      process.env.IWSDK_NODE_HTML_CACHE === '0'
    ) {
      return false;
    }
    const file = path.join(
      this.root,
      pathname === '/' ? 'index.html' : decodeURIComponent(pathname),
    );
    if (path.relative(this.root, file).startsWith('..') || !existsSync(file)) {
      return false;
    }
    const send = (document: NodeDocument) => {
      response.setHeader('ETag', document.etag);
      response.setHeader('Cache-Control', 'no-cache');
      if (request.headers['if-none-match'] === document.etag) {
        response.statusCode = 304;
        response.end();
        return;
      }
      response.setHeader('Content-Type', 'text/html');
      response.end(document.html);
    };
    const kept = this.documents.get(url);
    if (kept) {
      send(kept);
      return true;
    }
    const generation = this.generation;
    this.server
      .transformIndexHtml(url, readFileSync(file, 'utf8'), request.originalUrl)
      .then((html) => {
        const document = {
          html,
          etag: `"${createHash('sha1').update(html).digest('hex')}"`,
        };
        // A file that changed meanwhile: this page gets what was read, the next one a new document.
        if (generation === this.generation) {
          this.documents.set(url, document);
        }
        send(document);
      }, next);
    return true;
  }
}
